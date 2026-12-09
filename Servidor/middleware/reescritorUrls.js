'use strict';

/* =========================================================
   ReescritorUrls
   Las vistas HTML y los scripts usan http://localhost:5000 como
   origen. Antes de responder, ese texto se reemplaza por la URL
   pública del servidor (BASE_URL o RENDER_EXTERNAL_URL), así el
   mismo código funciona en local y en Render.
   ========================================================= */

const URL_LOCAL = 'http://localhost:5000';

function crearReescritorUrls(baseUrl) {
    const destino = baseUrl.replace(/\/+$/, '');

    return function reescribirUrls(req, res, next) {
        if (destino === URL_LOCAL) return next();

        const reemplazar = texto => texto.split(URL_LOCAL).join(destino);
        const enviar = res.send.bind(res);
        const json = res.json.bind(res);

        res.send = cuerpo => enviar(
            typeof cuerpo === 'string' && cuerpo.includes(URL_LOCAL) ? reemplazar(cuerpo) : cuerpo
        );

        res.json = datos => {
            const texto = JSON.stringify(datos);
            if (!texto || !texto.includes(URL_LOCAL)) return json(datos);
            return json(JSON.parse(reemplazar(texto)));
        };

        next();
    };
}

module.exports = crearReescritorUrls;
