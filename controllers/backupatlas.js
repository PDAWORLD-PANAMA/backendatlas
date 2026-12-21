// backupService.js
require('dotenv').config();
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Dropbox } = require('dropbox');
const fetch = require('node-fetch');

// 1. Configuración de variables (Ahora leídas limpiamente desde Render o .env local)
const DROPBOX_TOKEN = process.env.DROPBOX_TOKEN;
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

if (!DROPBOX_TOKEN) {
    console.error('❌ ERROR: Falta la variable de entorno DROPBOX_TOKEN.');
    process.exit(1);
}
if (!MONGO_URI) {
    console.error('❌ ERROR: Falta la variable de entorno MONGO_URI o MONGODB_URI.');
    process.exit(1);
}

const dbx = new Dropbox({ accessToken: DROPBOX_TOKEN, fetch });

// 2. Detección inteligente del comando mongodump (Compatible con Windows y Render/Linux)
// Si estamos en Windows y el archivo está en la carpeta local, lo usa. Si no, usa el del sistema.
const localMongodump = path.join(__dirname, 'mongodump.exe');
const mongodumpCmd = (process.platform === 'win32' && fs.existsSync(localMongodump)) 
    ? `"${localMongodump}"` 
    : 'mongodump';

console.log(`✅ Usando comando de respaldo: ${mongodumpCmd}`);

async function performBackup() {
    console.log('🚀 Iniciando proceso de respaldo...');
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `backup-${timestamp}.gz`;
    const tempFilePath = path.join(__dirname, fileName);

    console.log(`📦 Generando respaldo: ${fileName}`);

    // 3. Ejecutar mongodump
    const dumpCommand = `${mongodumpCmd} --uri="${MONGO_URI}" --archive="${tempFilePath}" --gzip`;
    
    await new Promise((resolve, reject) => {
        exec(dumpCommand, (error) => {
            if (error) {
                console.error(`❌ ERROR en mongodump: ${error.message}`);
                return reject(error);
            }
            resolve();
        });
    });

    // 4. Verificar el archivo creado
    const stats = fs.statSync(tempFilePath);
    const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
    console.log(`✅ Respaldo creado en disco. Tamaño: ${sizeMB} MB`);

    // 5. Subir a Dropbox
    console.log('📤 Subiendo archivo a Dropbox...');
    const fileContent = fs.readFileSync(tempFilePath);
    
    try {
        await dbx.filesUpload({
            path: `/MongoBackups/${fileName}`,
            contents: fileContent,
            mode: 'add',
            autorename: true
        });

        console.log('🎉 ¡ÉXITO TOTAL! El archivo se subió correctamente a tu Dropbox.');
        console.log('📁 Ruta en Dropbox: /MongoBackups');

        // 6. Limpieza: borrar archivo temporal para ahorrar espacio en disco
        fs.unlinkSync(tempFilePath);
        console.log('🧹 Archivo temporal local eliminado.');
        
        return { success: true, fileName, sizeMB };

    } catch (dropboxError) {
        console.error(`❌ ERROR al subir a Dropbox: ${dropboxError.error}`);
        if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);
        throw dropboxError;
    }
}

// Permitir ejecución independiente para pruebas locales
if (require.main === module) {
    performBackup()
        .then(r => { console.log('✅ Prueba completada:', r); process.exit(0); })
        .catch(e => { console.error('❌ Prueba fallida:', e); process.exit(1); });
}

module.exports = { performBackup };