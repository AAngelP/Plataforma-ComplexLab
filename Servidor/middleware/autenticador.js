'use strict';

/* =========================================================
   Autenticador
   Exige "Authorization: Bearer <token>" válido y vigente.
   Deja en req.usuario el { id, nombre } del dueño del token,
   de modo que cada quien solo consulta y guarda su progreso.
   ========================================================= */

function crearAutenticador(seguridad) {
    return function autenticar(req, res, next) {
        const cabecera = req.get('authorization') || '';
        const [tipo, token] = cabecera.split(' ');

        const carga = tipo === 'Bearer' ? seguridad.leerToken(token) : null;

        if (!carga) {
            return res.status(401).json({ error: 'Tu sesión no es válida o venció. Inicia sesión de nuevo.' });
        }

        req.usuario = { id: carga.sub, nombre: carga.nom };
        next();
    };
}

module.exports = crearAutenticador;
