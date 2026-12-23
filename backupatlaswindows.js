// backupatlaswindows.js
require('dotenv').config();
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Dropbox } = require('dropbox');
const fetch = require('node-fetch');

// 1. Cargar variables desde .env
const APP_KEY = process.env.DROPBOX_APP_KEY;
const APP_SECRET = process.env.DROPBOX_APP_SECRET;
const REFRESH_TOKEN = process.env.DROPBOX_REFRESH_TOKEN;
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

if (!APP_KEY || !APP_SECRET || !REFRESH_TOKEN) {
    console.error('❌ ERROR: Faltan variables de Dropbox en el archivo .env');
    process.exit(1);
}
if (!MONGO_URI) {
    console.error('❌ ERROR: Falta MONGO_URI en el archivo .env');
    process.exit(1);
}

// 2. Función para renovar el token automáticamente
async function getNewAccessToken() {
    console.log('🔄 Renovando access token de Dropbox...');
    const response = await fetch('https://api.dropbox.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: REFRESH_TOKEN,
            client_id: APP_KEY,
            client_secret: APP_SECRET
        })
    });

    const data = await response.json();
    if (data.access_token) {
        console.log('✅ Access token renovado exitosamente');
        return data.access_token;
    } else {
        throw new Error('Error al renovar token: ' + JSON.stringify(data));
    }
}

// 3. Ruta a mongodump.exe
const mongodumpPath = path.join(__dirname, 'mongodump.exe');
if (!fs.existsSync(mongodumpPath)) {
    console.error('❌ ERROR: No se encontró mongodump.exe en: ' + __dirname);
    process.exit(1);
}

// 4. Proceso principal de respaldo
async function performBackup() {
    console.log('🚀 Iniciando respaldo programado...');
    
    // Obtener token fresco
    const accessToken = await getNewAccessToken();
    const dbx = new Dropbox({ accessToken, fetch });
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `backup-${timestamp}.gz`;
    const tempFilePath = path.join(__dirname, fileName);

    console.log(`📦 Generando respaldo: ${fileName}`);

    // Ejecutar mongodump
    const dumpCommand = `"${mongodumpPath}" --uri="${MONGO_URI}" --archive="${tempFilePath}" --gzip`;
    
    await new Promise((resolve, reject) => {
        exec(dumpCommand, (error) => {
            if (error) return reject(error);
            resolve();
        });
    });

    const stats = fs.statSync(tempFilePath);
    const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
    console.log(`✅ Respaldo creado en disco: ${sizeMB} MB. Subiendo a Dropbox...`);

    try {
        // Subir a Dropbox
        await dbx.filesUpload({
            path: `/MongoBackups/${fileName}`,
            contents: fs.readFileSync(tempFilePath),
            mode: 'add',
            autorename: true
        });

        console.log('🎉 ¡ÉXITO! El archivo se subió correctamente a Dropbox.');
        console.log('📁 Ruta en Dropbox: /MongoBackups');

        // Limpiar archivo local
        fs.unlinkSync(tempFilePath);
        console.log('🧹 Archivo temporal local eliminado.');
        
    } catch (error) {
        console.error('❌ Error al subir a Dropbox:', error.message);
        if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);
        throw error;
    }
}

// Ejecutar
performBackup()
    .then(() => { 
        console.log('✅ Proceso de respaldo finalizado correctamente.'); 
        process.exit(0); 
    })
    .catch((e) => { 
        console.error('❌ El respaldo falló:', e.message); 
        process.exit(1); 
    });