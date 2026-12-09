'use strict';

/* =========================================================
   Entorno
   Lee y valida las variables de entorno una sola vez.
   Atributos del diagrama de clases: puerto, baseDatos,
   claveMaestra, minutosCodigo, horasToken.
   ========================================================= */

function entero(valor, porDefecto, minimo, maximo) {
    const n = Number.parseInt(valor, 10);
    if (Number.isNaN(n)) return porDefecto;
    return Math.min(Math.max(n, minimo), maximo);
}

function lista(valor) {
    return String(valor || '')
        .split(',')
        .map(origen => origen.trim().replace(/\/+$/, ''))
        .filter(Boolean);
}

class Entorno {
    constructor(variables = process.env) {
        this.produccion = variables.NODE_ENV === 'production';
        this.puerto = entero(variables.PORT, 5000, 1, 65535);

        // Cadena de conexión de Neon (usar la variante -pooler).
        this.baseDatos = variables.DATABASE_URL || '';

        // 32 bytes en hexadecimal (64 caracteres). No debe cambiar
        // después de registrar usuarios: de ella se derivan las claves
        // que cifran el correo y firman los tokens.
        this.claveMaestra = variables.CLAVE_MAESTRA || '';

        this.minutosCodigo = entero(variables.MINUTOS_CODIGO, 10, 1, 60);
        this.horasToken = entero(variables.HORAS_TOKEN, 8, 1, 72);

        // URL pública del servidor; Render define RENDER_EXTERNAL_URL.
        this.baseUrl = (
            variables.BASE_URL ||
            variables.RENDER_EXTERNAL_URL ||
            `http://localhost:${this.puerto}`
        ).replace(/\/+$/, '');

        this.origenesPermitidos = lista(variables.ORIGENES_PERMITIDOS);
        this.brevoApiKey = variables.BREVO_API_KEY || '';
        this.correoRemitente = variables.CORREO_REMITENTE || '';
    }

    /** Devuelve la lista de variables faltantes o inválidas. */
    validar() {
        const errores = [];

        if (!/^[0-9a-fA-F]{64}$/.test(this.claveMaestra)) {
            errores.push('CLAVE_MAESTRA debe tener 64 caracteres hexadecimales (npm run clave).');
        }

        if (this.produccion) {
            if (!this.baseDatos) errores.push('Falta DATABASE_URL (cadena -pooler de Neon).');
            if (!this.brevoApiKey) errores.push('Falta BREVO_API_KEY.');
            if (!this.correoRemitente) errores.push('Falta CORREO_REMITENTE (remitente verificado en Brevo).');
            if (this.origenesPermitidos.length === 0) {
                errores.push('Falta ORIGENES_PERMITIDOS (p. ej. https://tu-usuario.github.io).');
            }
        }

        return errores;
    }
}

module.exports = new Entorno();
module.exports.Entorno = Entorno;
