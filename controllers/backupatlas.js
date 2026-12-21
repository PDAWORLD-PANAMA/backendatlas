// backupService.js
require('dotenv').config();
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Dropbox } = require('dropbox');
const fetch = require('node-fetch');

const DROPBOX_TOKEN = process.env.DROPBOX_TOKEN;
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

if (!DROPBOX_TOKEN) {
    console.error('❌ ERROR: Falta DROPBOX_TOKEN en el archivo .env');
    process.exit(1);
}
if (!MONGO_URI) {
    console.error('❌ ERROR: Falta MONGO_URI en el archivo .env');
    process.exit(1);
}

// Inicializar cliente de Dropbox
const dbx = new Dropbox({ accessToken: DROPBOX_TOKEN, fetch });

async function performBackup() {
    console.log('🚀 Iniciando proceso de respaldo...');
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `backup-${timestamp}.gz`;
    const tempFilePath = path.join(__dirname, fileName);

    console.log(`📦 Generando respaldo: ${fileName}`);

    // 1. Ejecutar mongodump
    const dumpCommand = `mongodump --uri="${MONGO_URI}" --archive="${tempFilePath}" --gzip`;
    
    await new Promise((resolve, reject) => {
        exec(dumpCommand, (error) => {
            if (error) {
                console.error(`❌ ERROR en mongodump: ${error.message}`);
                return reject(error);
            }
            resolve();
        });
    });

    // 2. Verificar el archivo creado
    const stats = fs.statSync(tempFilePath);
    const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
    console.log(`✅ Respaldo creado en disco. Tamaño: ${sizeMB} MB`);

    // 3. Subir a Dropbox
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

        // 4. Limpieza: borrar archivo temporal de tu PC para ahorrar espacio
        fs.unlinkSync(tempFilePath);
        console.log('🧹 Archivo temporal local eliminado.');
        
        return { success: true, fileName, sizeMB };

    } catch (dropboxError) {
        console.error(`❌ ERROR al subir a Dropbox: ${dropboxError.error}`);
        if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);
        throw dropboxError;
    }
}

// Permitir ejecución independiente para pruebas: node backupService.js
if (require.main === module) {
    performBackup()
        .then(r => { console.log('✅ Prueba completada:', r); process.exit(0); })
        .catch(e => { console.error('❌ Prueba fallida:', e); process.exit(1); });
}

module.exports = { performBackup };