const { makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const mongoose = require('mongoose'); // 👈 AGREGA ESTA LÍNEA
const Conversacion = require('./Conversacionschema');
const Cliente = require('./Clienteschema');
const InventoryItem = require('./InventoryItemschema'); 
const Adicional = require('./Adicionalschema'); // ✅ AGREGAR ESTA LÍNEA

class WhatsAppService {
  constructor() {
    this.sock = null;
    this.qrCode = null;
    this.connected = false;
    this.connecting = false;
    this.authFolder = path.join(__dirname, '../auth_info');

    if (!fs.existsSync(this.authFolder)) {
      fs.mkdirSync(this.authFolder, { recursive: true });
    }

    const uploadDir = path.join(__dirname, '../uploads/media');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    this.storage = multer.diskStorage({
      destination: (req, file, cb) => cb(null, uploadDir),
      filename: (req, file, cb) => {
        const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}${path.extname(file.originalname)}`;
        cb(null, uniqueName);
      }
    });

    this.upload = multer({
      storage: this.storage,
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif|webp|mp3|wav|ogg|m4a/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        if (extname && mimetype) cb(null, true);
        else cb(new Error('Solo se permiten imágenes o audios'));
      }
    });
  }

  async connect() {
    if (this.connecting) {
      console.log('⚠️ [BAILEYS] Ya se está intentando conectar, esperando...');
      return;
    }
    this.connecting = true;

    try {
      const { state, saveCreds } = await useMultiFileAuthState(this.authFolder);

      this.sock = makeWASocket({
        auth: state,
        printQRInTerminal: true,
        logger: pino({ level: 'silent' }),
        browser: ['ERP BIPYMES', 'Chrome', '10.0'],
        syncFullHistory: false,
        markOnlineOnConnect: false,
        defaultQueryTimeoutMs: 30000
      });

      this.sock.ev.on('creds.update', saveCreds);

      this.sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;
        console.log('📱 WhatsApp Connection:', connection);

        if (qr) {
          this.qrCode = qr;
          console.log('🔐 New QR Code generated - scan with WhatsApp');
        }

        if (connection === 'open') {
          this.connected = true;
          this.connecting = false;
          this.qrCode = null;
          console.log('✅ WhatsApp connected successfully');
        }

        if (connection === 'close') {
          this.connected = false;
          this.connecting = false;
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          console.log('❌ WhatsApp closed. Reason code:', statusCode);

          if (statusCode === DisconnectReason.loggedOut) {
            console.log('❌ Logged out. Deleting auth_info folder...');
            fs.rmSync(this.authFolder, { recursive: true, force: true });
            setTimeout(() => this.connect(), 3000);
          } else if (statusCode === DisconnectReason.connectionReplaced) {
            console.log('❌ Connection replaced. Deleting auth...');
            fs.rmSync(this.authFolder, { recursive: true, force: true });
            setTimeout(() => this.connect(), 3000);
          } else {
            console.log('🔄 Reconnecting in 3 seconds...');
            setTimeout(() => this.connect(), 3000);
          }
        }
      });

      this.sock.ev.on('messages.upsert', async (m) => {
        if (m.type === 'notify' && m.messages[0]) {
          const msg = m.messages[0];
          console.log('📥 [BAILEYS] messages.upsert event recibido');

          if (!msg.message) {
            console.log('⚠️ [BAILEYS] Mensaje sin contenido, ignorando');
            return;
          }

          console.log(`🔍 [DEBUG] Remitente: ${msg.key.remoteJid} | fromMe: ${msg.key.fromMe}`);

          if (msg.key.fromMe) {
            console.log('⚠️ [BAILEYS] Mensaje propio, ignorando');
            return;
          }

          console.log('✅ [BAILEYS] Procesando mensaje entrante...');
          await this.handleIncomingMessage(msg);
        }
      });

      this.sock.ev.on('presence.update', async ({ id, presences }) => {
        const numeroLimpio = id.split('@')[0];
        const presence = presences[id]?.type;

        if (presence === 'composing') {
          await Conversacion.updateOne(
            { telefono: numeroLimpio },
            { $set: { 'metadata.clienteEscribiendo': true, 'metadata.ultimoTyping': new Date() } }
          );
        } else {
          await Conversacion.updateOne(
            { telefono: numeroLimpio },
            { $set: { 'metadata.clienteEscribiendo': false } }
          );
        }
      });

    } catch (error) {
      console.error('❌ Error crítico en connect():', error);
      this.connecting = false;
    }
  }

  async enviarImagen(numero, imagePath, caption = '') {
    if (!this.connected || !this.sock) throw new Error('WhatsApp not connected');
    const jid = numero.includes('@') ? numero : `${numero}@s.whatsapp.net`;
    await this.sock.sendMessage(jid, { image: { url: imagePath }, caption });
    console.log(`✅ Image sent to ${numero}`);
  }

  async enviarAudio(numero, audioPath) {
    if (!this.connected || !this.sock) throw new Error('WhatsApp not connected');
    const jid = numero.includes('@') ? numero : `${numero}@s.whatsapp.net`;
    await this.sock.sendMessage(jid, {
      audio: { url: audioPath },
      mimetype: 'audio/ogg; codecs=opus',
      ptt: true
    });
    console.log(`✅ Audio sent to ${numero}`);
  }

  async sendTypingStatus(numero, isTyping) {
    if (!this.connected || !this.sock) return;
    const jid = numero.includes('@') ? numero : `${numero}@s.whatsapp.net`;
    if (isTyping) {
      await this.sock.sendPresenceUpdate('composing', jid);
    } else {
      await this.sock.sendPresenceUpdate('available', jid);
    }
  }

  async handleIncomingMessage(msg) {
    console.log('🎯 [HANDLE] Iniciando handleIncomingMessage');
    try {
      const telefono = msg.key.remoteJid;
      const numeroLimpio = telefono.split('@')[0];

      let texto = '';
      let tipo = 'texto';
      let mediaUrl = null;

      if (msg.message.imageMessage) {
        tipo = 'imagen';
        texto = msg.message.imageMessage.caption || '';
        const buffer = await this.sock.downloadMediaMessage(msg);
        const fileName = `${Date.now()}-client.jpg`;
        const filePath = path.join(__dirname, '../uploads/media', fileName);
        fs.writeFileSync(filePath, buffer);
        mediaUrl = `/uploads/media/${fileName}`;
      } else if (msg.message.audioMessage) {
        tipo = 'audio';
        const buffer = await this.sock.downloadMediaMessage(msg);
        const fileName = `${Date.now()}-client.ogg`;
        const filePath = path.join(__dirname, '../uploads/media', fileName);
        fs.writeFileSync(filePath, buffer);
        mediaUrl = `/uploads/media/${fileName}`;
      } else {
        texto = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
      }

      console.log(`📩 Message from ${numeroLimpio}: ${texto}`);

      // 1. Find or create conversation
      let conversacion = await Conversacion.findOne({ telefono: numeroLimpio });

      if (!conversacion) {
        const cliente = await Cliente.findOne({
          $or: [
            { telcliente: numeroLimpio },
            { celular: numeroLimpio }
          ]
        });

        conversacion = new Conversacion({
          telefono: numeroLimpio,
          clienteId: cliente?.idcliente || null,
          nombreCliente: cliente?.clientenombre || 'Cliente Nuevo',
          vendedorAsignado: cliente?.vendedorcliente || '',
          estado: 'nuevo',
          metadata: {
            clienteEscribiendo: false,
            flujoCotizacion: null
          }
        });
        await conversacion.save();
      }

      // 2. Save the message
      conversacion.mensajes.push({
        de: 'cliente',
        texto: texto,
        tipo: tipo,
        mediaUrl: mediaUrl,
        timestamp: new Date()
      });
      conversacion.ultimoMensaje = new Date();
      conversacion.estado = 'activo';

      // 3. 🔥 CRÍTICO: Verificar si hay un flujo de cotización activo
      const respuesta = await this.generarRespuestaARM(conversacion, texto);

      if (respuesta) {
        await this.enviarMensaje(telefono, respuesta);
        conversacion.mensajes.push({
          de: 'sistema',
          texto: respuesta,
          timestamp: new Date()
        });
      }

      await conversacion.save();

      // 4. Notificación push (cuando firebase esté listo)
      if (conversacion.vendedorFcmToken) {
        console.log('🔔 Push notification ready for token:', conversacion.vendedorFcmToken);
      }

    } catch (error) {
      console.error('❌ Error handling message:', error);
    }
  }

  // ============================================================================
  // 🧠 EL CEREBRO: Lógica ARM con Flujo Conversacional
  // ============================================================================
  async generarRespuestaARM(conversacion, mensaje) {
    const texto = mensaje.toLowerCase().trim();
    // Paso A: Intentar buscar el cliente por el ID guardado en la conversación
    let cliente = null;
    if (conversacion.clienteId) {
      cliente = await Cliente.findOne({ idcliente: conversacion.clienteId });
    }
    
    // Paso B: Si no se encontró por ID, intentar buscar por número de teléfono (Fallback)
    if (!cliente && conversacion.telefono) {
      cliente = await Cliente.findOne({ 
        $or: [
          { telcliente: conversacion.telefono },
          { celular: conversacion.telefono } // Por compatibilidad con otros sistemas
        ]
      });
    }

    // Paso C: Determinar el nombre de manera estricta (evitar nulos, vacíos o "Cliente Nuevo")
    let nombreCliente = "Estimado cliente"; // Valor por defecto seguro
    
    if (cliente?.clientenombre && typeof cliente.clientenombre === 'string' && cliente.clientenombre.trim() !== "") {
      nombreCliente = cliente.clientenombre.trim();
    } else if (conversacion.nombreCliente && typeof conversacion.nombreCliente === 'string' && conversacion.nombreCliente.trim() !== "" && conversacion.nombreCliente !== "Cliente Nuevo") {
      nombreCliente = conversacion.nombreCliente.trim();
    } else if (conversacion.telefono) {
      // Si no hay ningún nombre válido, usar el número formateado amigablemente (mucho mejor que "Estimado cliente")
      nombreCliente = `Cliente ${conversacion.telefono}`;
    }

    // ========================================================================
    // 2. LÓGICA DEL FLUJO CONVERSACIONAL Y RESPUESTAS
    // ========================================================================

    // 🔥 PASO 0: Verificar si hay un flujo de cotización activo
    if (conversacion.metadata?.flujoCotizacion?.activo) {
      return await this.procesarFlujoCotizacion(conversacion, mensaje);
    }

    // 1. SALUDOS
    if (texto.match(/^(hola|buenos|buenas|hey|saludos|hi|hello|buen día|buenas tardes|buenas noches)/)) {
      return `¡Hola ${nombreCliente}! 👋 Soy el asistente virtual de ERP Bipymes. ¿En qué puedo ayudarte hoy?\n\nPuedo ayudarte con:\n• 💰 *Precios* de productos\n• 📋 *Cotizaciones* formales\n• 🕒 *Horario* de atención\n• 📍 *Ubicación* de la tienda\n• 💳 *Métodos de pago*\n\nO simplemente escribe tu pregunta.`;
    }

    // 2. HORARIO DE ATENCIÓN
    if (texto.includes('horario') || texto.includes('hora') || texto.includes('abierto') || texto.includes('cierra') || texto.includes('atienden') || texto.includes('atencion')) {
      return `🕒 *Nuestro Horario de Atención*:\n\n📅 Lunes a Viernes: 9:00 AM - 6:00 PM\n📅 Sábados: 9:00 AM - 1:00 PM\n📅 Domingos y Festivos: Cerrado\n\n¡Te esperamos! ¿Necesitas algo más?`;
    }

    // 3. UBICACIÓN
      if (texto.includes('ubicacion') || texto.includes('direccion') || texto.includes('donde') || texto.includes('queda') || texto.includes('localizacion')) {
      try {
        // Obtenemos el modelo que ya registraste en server.js
        const EmpresaConfig = mongoose.model('EmpresaConfig');
        const empresa = await EmpresaConfig.findOne();

        // Extraemos los datos con valores por defecto por si aún no se han configurado
        const nombreEmpresa = empresa?.empresa || 'Nuestra Empresa';
        const direccion1 = empresa?.dir1empresa || 'Dirección no configurada en el sistema';
        const direccion2 = empresa?.dir2empresa ? `\n${empresa.dir2empresa}` : '';
        const telefono = empresa?.telefonoempresa ? `\n📞 Teléfono: ${empresa.telefonoempresa}` : '';
        const web = empresa?.webempresa ? `\n🌐 Web: ${empresa.webempresa}` : '';

        // Creamos un enlace dinámico a Google Maps basado en la dirección guardada
        const direccionParaMapa = encodeURIComponent(`${direccion1} ${direccion2}`);
        const linkMapa = `https://www.google.com/maps/search/?api=1&query=${direccionParaMapa}`;

        return `📍 *Nuestra Ubicación*:\n\n🏢 *${nombreEmpresa}*\n🗺️ ${direccion1}${direccion2}${telefono}${web}\n\n🔗 Ver en Google Maps:\n${linkMapa}\n\n¿Necesitas indicaciones para llegar?`;
        
      } catch (error) {
        console.error('❌ Error al obtener datos de la empresa para ubicación:', error);
        // Fallback por si hay un error de base de datos
        return `📍 *Nuestra Ubicación*:\n\n🏢 ERP Bipymes\n🗺️ Dirección no disponible en este momento.\n\nPor favor, intenta de nuevo más tarde o contacta a soporte.`;
      }
    }
    // 4. MÉTODOS DE PAGO
    if (texto.includes('pago') || texto.includes('tarjeta') || texto.includes('efectivo') || texto.includes('transferencia') || texto.includes('yappy') || texto.includes('como pago')) {
      return `💳 *Métodos de Pago Aceptados*:\n\n✅ Efectivo (Balboas y Dólares)\n✅ Tarjetas de Crédito/Débito (Visa, Mastercard)\n✅ Yappy\n✅ Transferencia Bancaria (Banco General, BAC, Banistmo)\n✅ Cheque certificado\n\n📝 *Nota*: Para pagos por transferencia, envía el comprobante por este medio para procesar tu pedido.`;
    }

       // 5. COTIZACIONES - INICIAR FLUJO CONVERSACIONAL
    if (texto.includes('cotizacion') || texto.includes('cotizar') || texto.includes('presupuesto') || texto.includes('precio formal') || texto.includes('oferta')) {
      conversacion.metadata = conversacion.metadata || {};
      conversacion.metadata.flujoCotizacion = {
        activo: true,
        paso: 1,
        datos: {
          empresa: '',
          persona: '',
          correo: '',
          whatsapp: '',
          productos: '' // ✅ NUEVO: Campo para los productos
        },
        fechaInicio: new Date()
      };
      await conversacion.save();

      return `📋 *¡Perfecto! Vamos a preparar tu cotización formal.*\n\nPara generarla correctamente, necesito algunos datos:\n\n*Paso 1 de 5:* 🏢 ¿Cuál es el *nombre de tu empresa*?\n\n(Escribe el nombre completo o "Consumidor Final" si es personal)`;
    }
    // 6. CONSULTA DE PRECIOS O PRODUCTOS
    if (texto.includes('precio') || texto.includes('cuanto') || texto.includes('cuesta') || texto.includes('valor') || texto.includes('disponible') || texto.includes('tienen') || texto.includes('tenes')) {
      const producto = await this.buscarProducto(texto);
      if (producto) {
        const stockMsg = producto.cantidispo > 0
          ? `✅ *Disponible*: ${producto.cantidispo} unidades`
          : `❌ *Agotado* por el momento`;

        return `📦 *${producto.inventarionombre}*\n💰 Precio: B/. ${producto.precio1.toFixed(2)}\n📊 ${stockMsg}\n\n¿Deseas una *cotización formal*? Responde "COTIZAR" y te guiaré en el proceso.`;
      }
      return `🔍 No encontré ese producto en mi inventario. ¿Podrías decirme el *nombre exacto* o el *código* del producto?\n\nEjemplo: "precio del martillo Stanley" o "código FERR-001"`;
    }

    // 7. SOLICITUD DE VENDEDOR HUMANO
    if (texto.includes('vendedor') || texto.includes('humano') || texto.includes('persona') || texto.includes('ayuda') || texto.includes('asesor') || texto.includes('atencion humana')) {
      conversacion.estado = 'atendido';
      await conversacion.save();

      return `✅ Entendido, ${nombreCliente}. He notificado a tu vendedor asignado (${conversacion.vendedorAsignado || 'nuestro equipo'}). Te contactará por este medio en los próximos minutos.\n\n¿Hay algo más en lo que pueda ayudarte mientras tanto?`;
    }

    // 8. CATÁLOGO GENERAL
    if (texto.includes('catalogo') || texto.includes('productos') || texto.includes('ver productos')) {
  try {
    // Consultar la URL del catálogo desde la configuración adicional
    const configAdicional = await Adicional.findOne({});
    const urlCatalogo = configAdicional?.parm2 || '';
    
    if (urlCatalogo && urlCatalogo !== '1') { // Verificar que tenga un valor real
      return `📚 *Nuestro Catálogo en Línea*\n\n🔗 Accede a nuestro catálogo completo aquí:\n${urlCatalogo}\n\n💡 *Consejos:*\n• Usa el buscador para encontrar productos específicos\n• Filtra por categoría, marca o precio\n• Los precios incluyen ITBMS\n\n¿Necesitas ayuda con algún producto en particular?`;
    } else {
      // Fallback si no hay URL configurada
      return `📚 *Nuestras Categorías Principales:*\n\n🔹 Ferretería\n🔹 Construcción\n🔹 Herramientas Eléctricas\n🔹 Materiales de Acabado\n🔹 Eléctricos\n🔹 Plomería\n\nEscribe el nombre de lo que buscas (ej: "cemento", "taladro") y te daré el precio y existencia al instante.\n\n⚠️ *Nota:* El catálogo en línea aún no está configurado. Contacta a tu vendedor para más información.`;
    }
  } catch (error) {
    console.error('❌ Error al obtener URL del catálogo:', error);
    return `📚 *Nuestras Categorías Principales:*\n\n🔹 Ferretería\n🔹 Construcción\n🔹 Herramientas Eléctricas\n🔹 Materiales de Acabado\n\nEscribe el nombre de lo que buscas y te daré el precio y existencia al instante.`;
  }
}
    // 9. CANCELAR FLUJO
    if (texto.includes('cancelar') || texto.includes('salir') || texto.includes('no gracias') || texto.includes('menu')) {
      conversacion.metadata = conversacion.metadata || {};
      conversacion.metadata.flujoCotizacion = null;
      await conversacion.save();
      return `✅ Entendido. He cancelado el proceso. ¿En qué más puedo ayudarte?`;
    }

    // 10. RESPUESTA POR DEFECTO
    return `Gracias por tu mensaje, ${nombreCliente}. 👋\n\nPuedo ayudarte con:\n• 💰 *Precios* de productos\n• 📋 *Cotizaciones* formales\n• 🕒 *Horarios* y ubicación\n• 💳 *Métodos de pago*\n\nSi necesitas algo más específico, escribe "vendedor" y un asesor humano te atenderá.`;
  }

  // ============================================================================
  // 🔄 FLUJO CONVERSACIONAL: Procesa los pasos de la cotización
  // ============================================================================
   async procesarFlujoCotizacion(conversacion, mensaje) {
    const flujo = conversacion.metadata.flujoCotizacion;
    const texto = mensaje.trim();

    // Permitir cancelar en cualquier momento
    if (texto.toLowerCase().match(/^(cancelar|salir|no|menu|atrás)/)) {
      conversacion.metadata.flujoCotizacion = null;
      await conversacion.save();
      return `❌ Proceso de cotización cancelado. ¿En qué más puedo ayudarte?`;
    }

    // Validar que no esté vacío
    if (!texto || texto.length < 2) {
      return `⚠️ Por favor ingresa un dato válido para continuar.`;
    }

    switch (flujo.paso) {
      case 1: // Nombre de la empresa
        flujo.datos.empresa = texto.toUpperCase();
        flujo.paso = 2;
        await conversacion.save();
        return `✅ *Empresa:* ${flujo.datos.empresa}\n\n*Paso 2 de 5:* 👤 ¿Cuál es tu *nombre completo*?`;

      case 2: // Nombre de la persona
        flujo.datos.persona = texto.toUpperCase();
        flujo.paso = 3;
        await conversacion.save();
        return `✅ *Persona:* ${flujo.datos.persona}\n\n*Paso 3 de 5:* 📧 ¿Cuál es tu *correo electrónico*?`;

      case 3: // Correo electrónico
        // Validación básica de correo
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(texto)) {
          return `⚠️ El correo electrónico no parece válido. Por favor ingresa un correo correcto (ejemplo: cliente@empresa.com)`;
        }
        flujo.datos.correo = texto.toLowerCase();
        flujo.paso = 4;
        await conversacion.save();
        return `✅ *Correo:* ${flujo.datos.correo}\n\n*Paso 4 de 5:* 📱 Confirma tu *número de WhatsApp* (con código de país, ej: 50760000000)`;

      case 4: // WhatsApp
        // Validación básica: solo números y mínimo 8 dígitos
        const whatsappLimpio = texto.replace(/\D/g, '');
        if (whatsappLimpio.length < 8) {
          return `⚠️ El número de WhatsApp no parece válido. Ingresa solo números con código de país (ej: 50760000000)`;
        }
        flujo.datos.whatsapp = whatsappLimpio;
        flujo.paso = 5; // Avanzamos al paso de productos
        await conversacion.save();
        return `✅ *WhatsApp:* ${flujo.datos.whatsapp}\n\n*Paso 5 de 5:* 📦 ¿Qué *productos o cantidades* necesitas cotizar?\n\n💡 *Puedes escribirlo libremente.* \nEj: "5 martillos, 2 taladros DeWalt y el código FERR-001"`;

      case 5: // Productos a cotizar
        if (texto.length < 5) {
          return `⚠️ Por favor, describe al menos brevemente qué productos necesitas cotizar para poder ayudarte.`;
        }
        // ✅ AQUÍ SE GUARDA EXACTAMENTE LO QUE EL CLIENTE ESCRIBIÓ
        flujo.datos.productos = texto.trim();
        flujo.paso = 6; // Flujo completado
        flujo.fechaCompletado = new Date();
        await conversacion.save();

        // Generar resumen final
        return this.generarResumenCotizacion(conversacion);

      default:
        conversacion.metadata.flujoCotizacion = null;
        await conversacion.save();
        return `¿En qué más puedo ayudarte?`;
    }
  }

  // ============================================================================
  // 📋 Genera el resumen final de la cotización y escala al vendedor
  // ============================================================================
  async generarResumenCotizacion(conversacion) {
    const datos = conversacion.metadata.flujoCotizacion.datos;
    const vendedor = conversacion.vendedorAsignado || 'nuestro equipo de ventas';

    // Marcar la conversación como "atendido" para que el vendedor la priorice
    conversacion.estado = 'atendido';
    await conversacion.save();
    // Mensaje de confirmación para el cliente
    const mensajeConfirmacion = `✅ *¡Cotización Registrada Exitosamente!*\n\n📋 *Resumen de tus datos:*\n🏢 Empresa: ${datos.empresa}\n👤 Persona: ${datos.persona}\n📧 Correo: ${datos.correo}\n📱 WhatsApp: ${datos.whatsapp}\n\n🎯 Tu solicitud ha sido enviada a *${vendedor}*, quien te contactará en las próximas *2 horas hábiles* con tu cotización formal.\n\n¡Gracias por confiar en nosotros! 🙏\n\n¿Hay algo más en lo que pueda ayudarte?`; 
    return mensajeConfirmacion;
  }

  // ============================================================================
  // 🔍 BÚSQUEDA INTELIGENTE DE PRODUCTOS
  // ============================================================================
  async buscarProducto(texto) {
    const palabrasClave = texto
      .toLowerCase()
      .replace(/precio|precios|cuanto|cuanto cuesta|cuesta|valor|vale|disponible|tenes|tienen|hay/gi, '')
      .replace(/\b(de|la|el|un|una|unos|unas|los|las|por|para|con|sin|y|o)\b/gi, '')
      .replace(/[¿?¡!,.]/g, '')
      .trim()
      .split(/\s+/)
      .filter(p => p.length > 2);

    console.log(`🔍 [BUSCAR PRODUCTO] Palabras clave:`, palabrasClave);

    if (palabrasClave.length === 0) return null;

    const regexConditions = palabrasClave.map(palabra => ({
      $or: [
        { idinventario: { $regex: palabra, $options: 'i' } },
        { inventarionombre: { $regex: palabra, $options: 'i' } },
        { categoria: { $regex: palabra, $options: 'i' } },
        { marca: { $regex: palabra, $options: 'i' } },
        { modelo: { $regex: palabra, $options: 'i' } }
      ]
    }));

    try {
      // Búsqueda estricta (AND)
      const producto = await InventoryItem.findOne({ $and: regexConditions })
        .sort({ cantidispo: -1 })
        .limit(1);

      if (producto) {
        console.log(`✅ [BUSCAR PRODUCTO] Encontrado (estricta): ${producto.inventarionombre}`);
        return producto;
      }

      // Búsqueda flexible (OR)
      const productoFlexible = await InventoryItem.findOne({ $or: regexConditions })
        .sort({ cantidispo: -1 })
        .limit(1);

      if (productoFlexible) {
        console.log(`✅ [BUSCAR PRODUCTO] Encontrado (flexible): ${productoFlexible.inventarionombre}`);
        return productoFlexible;
      }

      return null;
    } catch (error) {
      console.error('❌ [BUSCAR PRODUCTO] Error:', error.message);
      return null;
    }
  }

  async enviarMensaje(numero, texto) {
    if (!this.connected || !this.sock) throw new Error('WhatsApp not connected');
    const jid = numero.includes('@') ? numero : `${numero}@s.whatsapp.net`;
    await this.sock.sendMessage(jid, { text: texto });
    console.log(`✅ Message sent to ${numero}`);
  }

  // ============================================================================
  // 🔹 RESET AUTH
  // ============================================================================
  async resetAuth() {
    console.log('🔄 [RESET AUTH] Iniciando reseteo...');
    try {
      if (this.sock) {
        try { await this.sock.end(); } catch (err) {}
        this.sock = null;
      }
      this.connected = false;
      this.qrCode = null;

      if (fs.existsSync(this.authFolder)) {
        fs.rmSync(this.authFolder, { recursive: true, force: true });
      }
      fs.mkdirSync(this.authFolder, { recursive: true });

      return { success: true, message: 'Autenticación reseteada.' };
    } catch (error) {
      console.error('❌ [RESET AUTH] Error:', error);
      throw error;
    }
  }

  getQRCode() { return this.qrCode; }
  isConnected() { return this.connected; }
}

const whatsappService = new WhatsAppService();

module.exports = {
  whatsappService,
  uploadMiddleware: whatsappService.upload
};