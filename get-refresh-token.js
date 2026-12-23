const fetch = require('node-fetch');

// .trim() elimina cualquier espacio invisible al inicio o al final
const APP_KEY = 'jwgmxyo5ys0xjcw'.trim();           
const APP_SECRET = 'l1qj4oh9lrd34zm'.trim();      
const AUTH_CODE = 'Evn0F6pZPKkAAAAAAABhTCMIREfDMiEVPFQ6TaRsm2g'.trim(); 

// PRUEBA A: Sin barra al final
let REDIRECT_URI = 'http://localhost';

async function getRefreshToken() {
    console.log('🔄 Enviando solicitud a Dropbox...\n');
    console.log('📋 Longitudes reales que se enviarán:');
    console.log(`   - App Key: ${APP_KEY.length} caracteres`);
    console.log(`   - App Secret: ${APP_SECRET.length} caracteres`);
    console.log(`   - Auth Code: ${AUTH_CODE.length} caracteres`);
    console.log(`   - Redirect URI: "${REDIRECT_URI}"\n`);

    const response = await fetch('https://api.dropbox.com/oauth2/token', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
            code: AUTH_CODE,
            grant_type: 'authorization_code',
            client_id: APP_KEY,
            client_secret: APP_SECRET,
            redirect_uri: REDIRECT_URI
        })
    });

    const data = await response.json();
    
    if (data.access_token) {
        console.log('✅ ¡ÉXITO TOTAL!\n');
        console.log('═══════════════════════════════════════════════════════');
        console.log('COPIA ESTOS VALORES A TU .env:');
        console.log('═══════════════════════════════════════════════════════');
        console.log(`DROPBOX_APP_KEY=${APP_KEY}`);
        console.log(`DROPBOX_APP_SECRET=${APP_SECRET}`);
        console.log(`DROPBOX_REFRESH_TOKEN=${data.refresh_token}`);
        console.log(`DROPBOX_ACCESS_TOKEN=${data.access_token}`);
        console.log('═══════════════════════════════════════════════════════\n');
    } else {
        console.error('❌ Error de Dropbox:', JSON.stringify(data, null, 2));
        
        // Si falla, intentamos automáticamente con la barra al final
        console.log('\n⚠️ Intentando con barra al final en Redirect URI...');
        REDIRECT_URI = 'http://localhost/';
        
        const response2 = await fetch('https://api.dropbox.com/oauth2/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                code: AUTH_CODE,
                grant_type: 'authorization_code',
                client_id: APP_KEY,
                client_secret: APP_SECRET,
                redirect_uri: REDIRECT_URI
            })
        });
        
        const data2 = await response2.json();
        if (data2.access_token) {
            console.log('✅ ¡ÉXITO! El problema era la barra (/) en el Redirect URI.\n');
            console.log(`DROPBOX_REFRESH_TOKEN=${data2.refresh_token}`);
            console.log(`DROPBOX_ACCESS_TOKEN=${data2.access_token}`);
        } else {
            console.error('❌ Sigue fallando. El problema son las claves (App Key o App Secret).');
        }
    }
}

getRefreshToken();