'use strict';

/* =========================================================
   Correo
   Envía el código de verificación mediante la API HTTPS de
   Brevo (Render gratuito bloquea los puertos SMTP).
   Operación: enviar(destino, codigo, minutos).
   ========================================================= */

const URL_BREVO = 'https://api.brevo.com/v3/smtp/email';

class Correo {
    #apiKey;
    #remitente;
    #plantilla;
    #produccion;

    constructor({ apiKey, remitente, plantilla, produccion }) {
        this.#apiKey = apiKey;
        this.#remitente = remitente;
        this.#plantilla = plantilla;
        this.#produccion = produccion;
    }

    async enviar(destino, codigo, minutos) {
        const { html } = await this.#plantilla.vista('correo/codigo-verificacion.html', '', {
            codigo,
            minutos: String(minutos)
        });

        const texto =
            `Tu código de verificación de ComplexLab es ${codigo}. ` +
            `Vence en ${minutos} minutos. Si no solicitaste una cuenta, ignora este mensaje.`;

        // Modo local sin clave: el código se muestra en la consola para probar el flujo.
        if (!this.#apiKey) {
            if (this.#produccion) throw new Error('BREVO_API_KEY no está configurada.');
            console.log(`[CORREO · modo local] Para ${destino}: código ${codigo} (vence en ${minutos} min)`);
            return;
        }

        const controlador = new AbortController();
        const temporizador = setTimeout(() => controlador.abort(), 10000);

        try {
            const respuesta = await fetch(URL_BREVO, {
                method: 'POST',
                headers: {
                    'accept': 'application/json',
                    'content-type': 'application/json',
                    'api-key': this.#apiKey
                },
                body: JSON.stringify({
                    sender: { name: 'ComplexLab', email: this.#remitente },
                    to: [{ email: destino }],
                    subject: `${codigo} es tu código de verificación de ComplexLab`,
                    htmlContent: html,
                    textContent: texto
                }),
                signal: controlador.signal
            });

            if (!respuesta.ok) {
                const detalle = await respuesta.text().catch(() => '');
                throw new Error(`Brevo respondió ${respuesta.status}: ${detalle.slice(0, 200)}`);
            }
        } finally {
            clearTimeout(temporizador);
        }
    }
}

module.exports = Correo;
