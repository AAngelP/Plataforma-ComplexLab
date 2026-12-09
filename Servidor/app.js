'use strict';

/* =========================================================
   app.js
   Configura Express: CORS restringido, JSON de 20 KB,
   reescritura de URL, archivos estáticos y rutas. Aquí se
   crean los servicios, modelos y controladores (MVC) y se
   inyectan sus dependencias.
   ========================================================= */

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const entorno = require('./config/entorno');
const baseDatos = require('./config/baseDatos');

const Seguridad = require('./servicios/seguridad');
const Correo = require('./servicios/correo');
const Plantilla = require('./servicios/plantilla');

const CatalogoModelo = require('./modelos/CatalogoModelo');
const UsuarioModelo = require('./modelos/UsuarioModelo');
const PendienteModelo = require('./modelos/PendienteModelo');
const CodigoModelo = require('./modelos/CodigoModelo');
const ProgresoModelo = require('./modelos/ProgresoModelo');

const ContenidoControlador = require('./controladores/ContenidoControlador');
const CuentaControlador = require('./controladores/CuentaControlador');
const ProgresoControlador = require('./controladores/ProgresoControlador');

const crearAutenticador = require('./middleware/autenticador');
const crearReescritorUrls = require('./middleware/reescritorUrls');
const crearEnrutador = require('./rutas');

function crearApp({ bd = baseDatos, correo = null } = {}) {
    const raiz = __dirname;

    /* ---------------- Servicios ---------------- */
    const plantilla = new Plantilla({
        carpeta: path.join(raiz, 'vistas'),
        baseUrl: entorno.baseUrl,
        usarCache: entorno.produccion
    });

    const seguridad = new Seguridad(Seguridad.derivar(entorno.claveMaestra), entorno.horasToken);

    const servicioCorreo = correo || new Correo({
        apiKey: entorno.brevoApiKey,
        remitente: entorno.correoRemitente,
        plantilla,
        produccion: entorno.produccion
    });

    /* ---------------- Modelos ---------------- */
    const catalogo = new CatalogoModelo();
    const usuarios = new UsuarioModelo(bd);
    const pendientes = new PendienteModelo(bd);
    const codigos = new CodigoModelo(bd);
    const progresoModelo = new ProgresoModelo(bd);

    /* ---------------- Controladores ---------------- */
    const contenido = new ContenidoControlador({ catalogo, plantilla });
    const cuenta = new CuentaControlador({
        usuarios, pendientes, codigos, seguridad,
        correo: servicioCorreo, plantilla,
        minutosCodigo: entorno.minutosCodigo
    });
    const progreso = new ProgresoControlador({ progreso: progresoModelo, catalogo, plantilla });

    /* ---------------- Express ---------------- */
    const app = express();

    app.set('trust proxy', 1);          // Render está detrás de un proxy HTTPS
    app.disable('x-powered-by');

    // CORS: solo los orígenes de ORIGENES_PERMITIDOS (p. ej. GitHub Pages).
    // En desarrollo, si la lista está vacía, se permite cualquier origen.
    const origenes = entorno.origenesPermitidos;
    app.use(cors({
        origin(origen, listo) {
            if (!origen) return listo(null, true);                 // curl, health check
            if (origenes.length === 0 && !entorno.produccion) return listo(null, true);
            return listo(null, origenes.includes(origen));
        },
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        maxAge: 600
    }));

    app.use(express.json({ limit: '20kb' }));
    app.use(crearReescritorUrls(entorno.baseUrl));

    // Health check de Render (no consulta la base de datos).
    app.get('/health', (req, res) => res.status(200).send('ok'));

    /* ---------------- Archivos estáticos ---------------- */
    const carpetaCss = fs.existsSync(path.join(raiz, 'CSSvistas')) ? 'CSSvistas' : 'cssvistas';
    app.use('/imagenes', express.static(path.join(raiz, 'imagenes')));
    app.use('/fondos', express.static(path.join(raiz, 'fondos')));
    app.use('/cssvistas', express.static(path.join(raiz, carpetaCss)));
    app.use('/js', express.static(path.join(raiz, 'js')));

    for (const sim of catalogo.simulaciones()) {
        app.use(`/juegos/${sim.id}`, express.static(path.join(raiz, 'simulaciones', sim.carpeta)));
    }

    /* ---------------- API ---------------- */
    app.use(crearEnrutador({
        contenido,
        cuenta,
        progreso,
        autenticar: crearAutenticador(seguridad),
        carpetaJs: path.join(raiz, 'js')
    }));

    /* ---------------- 404 y errores ---------------- */
    app.use('/juegos', (req, res) => {
        res.status(404).type('text/plain').send(`No se encontró el recurso de simulación: ${req.originalUrl}`);
    });

    app.use((req, res) => {
        res.status(404).json({ error: 'Recurso no encontrado.' });
    });

    // eslint-disable-next-line no-unused-vars
    app.use((error, req, res, next) => {
        if (error.type === 'entity.too.large') {
            return res.status(413).json({ error: 'La solicitud es demasiado grande.' });
        }
        if (error.type === 'entity.parse.failed') {
            return res.status(400).json({ error: 'JSON no válido.' });
        }
        if (error.code === 'ENOENT') {
            console.error('[VISTA] Archivo no encontrado:', error.path);
            return res.status(500).json({ error: 'No se pudo cargar la vista solicitada.' });
        }

        console.error('[ERROR]', req.method, req.originalUrl, error);
        const status = error.status && error.status >= 400 && error.status < 600 ? error.status : 500;
        res.status(status).json({
            error: status === 503
                ? 'El servicio de datos no está disponible. Intenta más tarde.'
                : 'Ocurrió un error interno. Intenta más tarde.'
        });
    });

    return app;
}

module.exports = crearApp;
