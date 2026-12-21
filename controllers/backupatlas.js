// backupService.js
require('dotenv').config();
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Dropbox } = require('dropbox');
const fetch = require('node-fetch');

// 1. Configuración de variables (con fallback por si el .env sigue fallando)
// ⚠️ IMPORTANTE: Reemplaza "sl.tu_token..." con tu token REAL de Dropbox aquí abajo
// si tu archivo .env no está cargando las variables correctamente.
const DROPBOX_TOKEN = process.env.DROPBOX_TOKEN || "sl.u.AG_LnXKCRnhvkfiug7OelGj77Z6KtJZyVRk_4S0gih4zkMpCKhyhH9xac7JkUzbjUA2aE-lq4bQ7g6SnudTyJZbfjtS0XtKarUThDO1f0m98l6lbz186o1mXYVDGqorIGlwfBMXhCBfw1jczg70GERMBA0-IViTjWgHE8Re090qijcgZ0a5-dloptKjHUmxb5NLSv6if93v-yND7uN6fCt71qMzBFkQUC3GmmnwdnR3B8azDfIxQe8b9TkYB_heXSilseLRUuYGX0obNtGTnVrajZEJihnyBUcl0kFWrKnHEH0OGMAX8Vw0G-pp4_sDsUlxbRaW92EOIzcpBuv7LgpM_u_3rIVYqLJDx3tuqRaANWeDyOEzKBiPjhav__MMWvP2Uvxggfl6LCe7yGq3sEN8_gXtlq0IVI55C3tdcoLETGzBHJ0UWlyV4VJoCWRNsZt3dbP5QEzgaqedLnVoMfmJK9B0BzzIAJMRmChhA-LZBXSkflvsO4nrH-MBJuCvAFKZTuh8L-l5XP6uLu6UkBndaUmKuecPqs7-zI5Z-CrLVhCR-I_YS3bSBLs45Ftkf_h1tQNgrL98OnNdaAHXzA7D_tCMr63sNLg-dVv5kWvu0NQvkU-qt3LiNGghUDLs47ZVzZm48pywZM8nfP26uKm6RPlLg1MZiBak7w57y8BkHAO1JOiwcHaXvbuViMtLYuxZm0Gqqxf5PvjJbhwEtS2PDzIG0BxlbREE1_TRs7Hu5yG_f7dkxuc0elaLYvKgwGfRs8CgtA0AJpVZhyRQSZKpA9feinNq9sgGUpPilclpABx2_DYlcDQFF0xVC2vCtrg5I0E8gAXtJTmFSGTiXJOz-SihkxBh3XaAfSSH_7LRDNGYdWrdE9mUiHPDjGQT8i6j0DNR1w5ITzigTmZzbJMe_vuF05bHiwg4m9IjSff4zHj1ImnY_YvMCNducy5UD4ftjtNOD39oJxiehm-QORYa2HgEiMJF1T2VHqEh7l7A5BARa6HUik-sdJqwPbPoQ94p9vIyh6icv3jeTeTkB7nqcLl7AfcQZZcI01HfNtQM9HTPYrQWd5-7_MvukaRGH6opmyWAm8TP_JmpU3_OqR3u448HZ2ucJ2pLaz4nnHnaos_l_4eS48AZG6xursz6nd1QAvSBTPk_2z6t7YVApuIhP6Nq6ea1Hx4KbEnqZDIjpfKJ3s2_ZaSUkB7U_wENjWkcWnHzGSsFxUEh4J3UUogrALV8UIMq7MpMPgXM9T97fe2WJYrl1f8TyqHO7zOIgx-ZJS8VFF4G9gdWigEU8G_KfGF2k1ZKO9ytscN0Ln2T55IfmGWdq8EZrNGWDWjwefz8"
const MONGO_URI = process.env.MONGO_URI; 

if (!DROPBOX_TOKEN || DROPBOX_TOKEN.includes("sl.u.AG_LnXKCRnhvkfiug7OelGj77Z6KtJZyVRk_4S0gih4zkMpCKhyhH9xac7JkUzbjUA2aE-lq4bQ7g6SnudTyJZbfjtS0XtKarUThDO1f0m98l6lbz186o1mXYVDGqorIGlwfBMXhCBfw1jczg70GERMBA0-IViTjWgHE8Re090qijcgZ0a5-dloptKjHUmxb5NLSv6if93v-yND7uN6fCt71qMzBFkQUC3GmmnwdnR3B8azDfIxQe8b9TkYB_heXSilseLRUuYGX0obNtGTnVrajZEJihnyBUcl0kFWrKnHEH0OGMAX8Vw0G-pp4_sDsUlxbRaW92EOIzcpBuv7LgpM_u_3rIVYqLJDx3tuqRaANWeDyOEzKBiPjhav__MMWvP2Uvxggfl6LCe7yGq3sEN8_gXtlq0IVI55C3tdcoLETGzBHJ0UWlyV4VJoCWRNsZt3dbP5QEzgaqedLnVoMfmJK9B0BzzIAJMRmChhA-LZBXSkflvsO4nrH-MBJuCvAFKZTuh8L-l5XP6uLu6UkBndaUmKuecPqs7-zI5Z-CrLVhCR-I_YS3bSBLs45Ftkf_h1tQNgrL98OnNdaAHXzA7D_tCMr63sNLg-dVv5kWvu0NQvkU-qt3LiNGghUDLs47ZVzZm48pywZM8nfP26uKm6RPlLg1MZiBak7w57y8BkHAO1JOiwcHaXvbuViMtLYuxZm0Gqqxf5PvjJbhwEtS2PDzIG0BxlbREE1_TRs7Hu5yG_f7dkxuc0elaLYvKgwGfRs8CgtA0AJpVZhyRQSZKpA9feinNq9sgGUpPilclpABx2_DYlcDQFF0xVC2vCtrg5I0E8gAXtJTmFSGTiXJOz-SihkxBh3XaAfSSH_7LRDNGYdWrdE9mUiHPDjGQT8i6j0DNR1w5ITzigTmZzbJMe_vuF05bHiwg4m9IjSff4zHj1ImnY_YvMCNducy5UD4ftjtNOD39oJxiehm-QORYa2HgEiMJF1T2VHqEh7l7A5BARa6HUik-sdJqwPbPoQ94p9vIyh6icv3jeTeTkB7nqcLl7AfcQZZcI01HfNtQM9HTPYrQWd5-7_MvukaRGH6opmyWAm8TP_JmpU3_OqR3u448HZ2ucJ2pLaz4nnHnaos_l_4eS48AZG6xursz6nd1QAvSBTPk_2z6t7YVApuIhP6Nq6ea1Hx4KbEnqZDIjpfKJ3s2_ZaSUkB7U_wENjWkcWnHzGSsFxUEh4J3UUogrALV8UIMq7MpMPgXM9T97fe2WJYrl1f8TyqHO7zOIgx-ZJS8VFF4G9gdWigEU8G_KfGF2k1ZKO9ytscN0Ln2T55IfmGWdq8EZrNGWDWjwefz8")) {
    console.error('❌ ERROR: Falta el DROPBOX_TOKEN real. Revisa tu archivo .env o ponlo directamente en esta línea del código.');
    process.exit(1);
}
if (!MONGO_URI ) {
    console.error('❌ ERROR: Falta el MONGO_URI real. Revisa tu archivo .env o ponlo directamente en esta línea del código.');
    process.exit(1);
}

const dbx = new Dropbox({ accessToken: DROPBOX_TOKEN, fetch });

// 2. RUTA EXPLÍCITA al mongodump.exe en tu carpeta local
const mongodumpPath = path.join(__dirname, 'mongodump.exe');

if (!fs.existsSync(mongodumpPath)) {
    console.error('❌ ERROR: No se encontró mongodump.exe en la carpeta del proyecto.');
    console.error('💡 SOLUCIÓN: Asegúrate de que el archivo mongodump.exe esté en: ' + __dirname);
    process.exit(1);
}

console.log('✅ mongodump.exe encontrado correctamente en:', mongodumpPath);

async function performBackup() {
    console.log('🚀 Iniciando proceso de respaldo...');
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `backup-${timestamp}.gz`;
    const tempFilePath = path.join(__dirname, fileName);

    console.log(`📦 Generando respaldo: ${fileName}`);

    // 3. Ejecutar mongodump usando la ruta local explícita (entre comillas por seguridad)
    const dumpCommand = `"${mongodumpPath}" --uri="${MONGO_URI}" --archive="${tempFilePath}" --gzip`;
    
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

        // 6. Limpieza: borrar archivo temporal de tu PC para ahorrar espacio
        fs.unlinkSync(tempFilePath);
        console.log('🧹 Archivo temporal local eliminado.');
        
        return { success: true, fileName, sizeMB };

    } catch (dropboxError) {
        console.error(`❌ ERROR al subir a Dropbox: ${dropboxError.error}`);
        if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);
        throw dropboxError;
    }
}

// Permitir ejecución independiente para pruebas
if (require.main === module) {
    performBackup()
        .then(r => { console.log('✅ Prueba completada:', r); process.exit(0); })
        .catch(e => { console.error('❌ Prueba fallida:', e); process.exit(1); });
}

module.exports = { performBackup };