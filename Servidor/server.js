'use strict';

/* =========================================================
   server.js
   Punto de entrada: valida el entorno, inicia Express en el
   puerto que asigna Render y cierra el Pool al apagarse.
   ========================================================= */

const entorno = require('./config/entorno');
const baseDatos = require('./config/baseDatos');

const errores = entorno.validar();
if (errores.length > 0) {
    console.error('Configuración incompleta:\n - ' + errores.join('\n - '));
    process.exit(1);
}

const crearApp = require('./app');
const app = crearApp();

const servidor = app.listen(entorno.puerto, '0.0.0.0', () => {
    console.log(`ComplexLab API (Prototipo 3) en el puerto ${entorno.puerto} · ${entorno.baseUrl}`);
    if (!entorno.baseDatos) console.warn('Aviso: DATABASE_URL no está definida; las cuentas y el progreso no funcionarán.');
    if (!entorno.brevoApiKey) console.warn('Aviso: sin BREVO_API_KEY los códigos se muestran en esta consola (solo desarrollo).');
});

async function apagar(senal) {
    console.log(`${senal} recibido: cerrando el servidor...`);
    servidor.close(async () => {
        await baseDatos.cerrar().catch(() => {});
        process.exit(0);
    });
    setTimeout(() => process.exit(0), 10000).unref();
}

process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));
