// backupatlas.js
require('dotenv').config();
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

// 1. Definir la ruta de la carpeta local de respaldos
const BACKUP_DIR = path.join(__dirname, 'backups');

// Crear la carpeta si no existe
if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    console.log(`✅ Carpeta creada exitosamente en: ${BACKUP_DIR}`);
}

// 2. Obtener la URI de MongoDB del archivo .env
const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;

if (!mongoUri) {
    console.error('❌ ERROR: Falta MONGO_URI (o MONGODB_URI) en el archivo .env');
    process.exit(1);
}

// 3. RUTA EXPLÍCITA al mongodump.exe que copiaste en esta misma carpeta
// Esto evita por completo los problemas de "Variables de Entorno" (PATH) de Windows.
const mongodumpPath = path.join(__dirname, 'mongodump.exe');

// Verificar que el archivo exista antes de intentar ejecutarlo
if (!fs.existsSync(mongodumpPath)) {
    console.error('❌ ERROR: No se encontró mongodump.exe en la carpeta del proyecto.');
    console.error('💡 SOLUCIÓN: Copia el archivo mongodump.exe directamente en C:\\backendatlas');
    process.exit(1);
}

async function performBackup() {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `backup-${timestamp}.gz`;
    const tempFilePath = path.join(BACKUP_DIR, fileName);

    console.log(`\n🔄 [BACKUP] Iniciando respaldo de MongoDB Atlas...`);
    console.log(`📁 Destino: ${tempFilePath}`);

    // 4. Construir el comando usando la ruta explícita
    // Las comillas dobles alrededor de ${mongodumpPath} son importantes por si la ruta tiene espacios
    const dumpCommand = `"${mongodumpPath}" --uri="${mongoUri}" --archive="${tempFilePath}" --gzip`;
    
    console.log(`⚙️ Ejecutando comando...`);

    // 5. Ejecutar el respaldo
    exec(dumpCommand, (error, stdout, stderr) => {
        if (error) {
            console.error(`\n❌ [BACKUP] Falló: ${error.message}`);
            if (stderr) console.error('Detalles del error:', stderr);
            return;
        }

        // 6. Verificar el archivo creado
        const stats = fs.statSync(tempFilePath);
        const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
        
        console.log(`\n✅ [BACKUP] ¡ÉXITO TOTAL!`);
        console.log(`📁 Archivo guardado en: ${tempFilePath}`);
        console.log(`💾 Tamaño del respaldo: ${sizeMB} MB`);
        console.log(`🌐 Ahora puedes copiar este archivo manualmente a Dropbox, Google Drive o tu servidor.\n`);
    });
}

// Ejecutar la función
performBackup();