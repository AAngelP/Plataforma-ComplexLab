'use strict';

/* =========================================================
   Enrutador
   Asocia cada endpoint de la API con la operación de su
   controlador (Tabla de endpoints del Prototipo 3).
   Express 5 envía al manejador de errores cualquier promesa
   rechazada, por eso los controladores no repiten try/catch.
   ========================================================= */

const express = require('express');
const path = require('path');

function crearEnrutador({ contenido, cuenta, progreso, autenticar, carpetaJs }) {
    const r = express.Router();

    /* -------- Contenido público (RN1: sin cuenta) -------- */
    r.get('/api/configuracion', contenido.configuracion);
    r.get('/api/variable-compleja', contenido.modulos);
    r.get('/api/variable-compleja/:modulo', contenido.temas);
    r.get('/api/contenido-tema/:id', contenido.teoria);
    r.get('/api/simulaciones', contenido.catalogoSim);
    r.get('/api/sobre-nosotros', contenido.nosotros);
    r.get('/api/cargar-juego/:id', contenido.juego);
    r.get('/api/examen-:modulo', contenido.examen);

    /* -------- Cuentas -------- */
    r.get('/api/vistas/:vista', cuenta.vista);
    r.post('/api/iniciar-sesion', cuenta.entrar);
    r.post('/api/registro', cuenta.registrar);
    r.post('/api/verificar-correo', cuenta.verificar);
    r.post('/api/reenviar-codigo', cuenta.reenviar);

    /* -------- Progreso (requiere token) -------- */
    r.get('/api/mi-progreso', progreso.vista);
    r.post('/api/progreso', autenticar, progreso.guardar);
    r.get('/api/progreso', autenticar, progreso.consultar);

    /* -------- Script del cliente de autenticación -------- */
    r.get('/api/scripts/auth', (req, res) => {
        res.set('Content-Type', 'application/javascript; charset=utf-8');
        res.set('Cache-Control', 'no-store');
        res.sendFile(path.join(carpetaJs, 'auth.js'));
    });

    return r;
}

module.exports = crearEnrutador;
