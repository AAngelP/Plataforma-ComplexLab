'use strict';

/* =========================================================
   Seguridad
   - Contraseñas: scrypt con sal aleatoria de 16 bytes.
   - Correo: AES-256-GCM (cifrar/descifrar) y huella HMAC-SHA256
     para comprobar duplicados sin descifrar.
   - Código de verificación: 6 dígitos; solo se guarda su huella.
   - Token de sesión: carga útil firmada con HMAC-SHA256.
   Las tres claves de 32 bytes se derivan con HKDF de CLAVE_MAESTRA.
   ========================================================= */

const crypto = require('crypto');

class Seguridad {
    #claveAes;
    #claveHuella;
    #claveToken;
    #horasToken;

    constructor(claves, horasToken = 8) {
        this.#claveAes = claves.claveAes;
        this.#claveHuella = claves.claveHuella;
        this.#claveToken = claves.claveToken;
        this.#horasToken = horasToken;
    }

    /** Deriva las tres claves de 32 bytes a partir de la clave maestra. */
    static derivar(claveMaestra) {
        const maestra = Buffer.from(claveMaestra, 'hex');
        const sal = Buffer.from('complexlab-v3', 'utf8');
        const clave = info => Buffer.from(
            crypto.hkdfSync('sha256', maestra, sal, Buffer.from(info, 'utf8'), 32)
        );

        return {
            claveAes: clave('aes-correo'),
            claveHuella: clave('huella'),
            claveToken: clave('token-sesion')
        };
    }

    /* ---------------- Contraseñas ---------------- */

    hash(password) {
        const sal = crypto.randomBytes(16);
        const hash = crypto.scryptSync(password, sal, 64);
        return { hash: hash.toString('hex'), sal: sal.toString('hex') };
    }

    comparar(password, hashGuardado, salGuardada) {
        const calculado = crypto.scryptSync(password, Buffer.from(salGuardada, 'hex'), 64);
        const guardado = Buffer.from(hashGuardado, 'hex');
        return calculado.length === guardado.length &&
            crypto.timingSafeEqual(calculado, guardado);
    }

    /* ---------------- Correo ---------------- */

    /** Devuelve base64(iv | etiqueta | texto cifrado). */
    cifrar(texto) {
        const iv = crypto.randomBytes(12);
        const cifrador = crypto.createCipheriv('aes-256-gcm', this.#claveAes, iv);
        const cifrado = Buffer.concat([cifrador.update(String(texto), 'utf8'), cifrador.final()]);
        const etiqueta = cifrador.getAuthTag();
        return Buffer.concat([iv, etiqueta, cifrado]).toString('base64');
    }

    descifrar(valor) {
        const datos = Buffer.from(valor, 'base64');
        const iv = datos.subarray(0, 12);
        const etiqueta = datos.subarray(12, 28);
        const cifrado = datos.subarray(28);
        const descifrador = crypto.createDecipheriv('aes-256-gcm', this.#claveAes, iv);
        descifrador.setAuthTag(etiqueta);
        return Buffer.concat([descifrador.update(cifrado), descifrador.final()]).toString('utf8');
    }

    /** HMAC-SHA256 en hexadecimal (64 caracteres). */
    huella(texto) {
        return crypto.createHmac('sha256', this.#claveHuella)
            .update(String(texto), 'utf8')
            .digest('hex');
    }

    /** Comparación en tiempo constante de dos huellas hexadecimales. */
    igualdadSegura(a, b) {
        const x = Buffer.from(String(a), 'utf8');
        const y = Buffer.from(String(b), 'utf8');
        return x.length === y.length && crypto.timingSafeEqual(x, y);
    }

    /* ---------------- Código de verificación ---------------- */

    codigo() {
        return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    }

    /* ---------------- Token de sesión ---------------- */

    token(usuarioId, nombre) {
        const carga = {
            sub: usuarioId,
            nom: nombre,
            exp: Math.floor(Date.now() / 1000) + this.#horasToken * 3600
        };
        const cuerpo = Buffer.from(JSON.stringify(carga), 'utf8').toString('base64url');
        return `${cuerpo}.${this.#firmar(cuerpo)}`;
    }

    /** Devuelve la carga útil si la firma es válida y no ha vencido; si no, null. */
    leerToken(token) {
        if (typeof token !== 'string' || token.length > 1024) return null;

        const partes = token.split('.');
        if (partes.length !== 2) return null;

        const [cuerpo, firma] = partes;
        if (!this.igualdadSegura(firma, this.#firmar(cuerpo))) return null;

        try {
            const carga = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8'));
            if (!Number.isInteger(carga.sub) || typeof carga.exp !== 'number') return null;
            if (carga.exp < Math.floor(Date.now() / 1000)) return null;
            return carga;
        } catch {
            return null;
        }
    }

    #firmar(texto) {
        return crypto.createHmac('sha256', this.#claveToken)
            .update(texto, 'utf8')
            .digest('base64url');
    }
}

module.exports = Seguridad;
