'use strict';

/* =========================================================
   PendienteModelo · tabla registro_pendiente
   Operaciones: guardar(datos), obtener(id).
   ========================================================= */

const crypto = require('crypto');

const HORAS_VIGENCIA_PENDIENTE = 24;

class PendienteModelo {
    #bd;

    constructor(baseDatos) {
        this.#bd = baseDatos;
    }

    /**
     * Guarda un registro pendiente y devuelve su id (UUID), que el
     * cliente conserva como "solicitud" para verificar o reenviar.
     * Antes elimina los pendientes vencidos y cualquier pendiente
     * anterior con el mismo nombre o correo.
     */
    async guardar(datos) {
        const id = crypto.randomUUID();

        await this.#bd.transaccion(async c => {
            await c.consultar('DELETE FROM registro_pendiente WHERE expira_en < now()');
            await c.consultar(
                `DELETE FROM registro_pendiente
                  WHERE lower(nombre) = lower($1) OR correo_huella = $2`,
                [datos.nombre, datos.correo_huella]
            );
            await c.consultar(
                `INSERT INTO registro_pendiente
                     (id, nombre, correo_cifrado, correo_huella, password_hash, password_sal, expira_en)
                 VALUES ($1, $2, $3, $4, $5, $6, now() + make_interval(hours => $7))`,
                [
                    id,
                    datos.nombre,
                    datos.correo_cifrado,
                    datos.correo_huella,
                    datos.password_hash,
                    datos.password_sal,
                    HORAS_VIGENCIA_PENDIENTE
                ]
            );
        });

        return id;
    }

    /** Devuelve el pendiente vigente o null si no existe o ya venció. */
    async obtener(id) {
        const filas = await this.#bd.consultar(
            `SELECT id, nombre, correo_cifrado, correo_huella, password_hash, password_sal
               FROM registro_pendiente
              WHERE id = $1 AND expira_en > now()`,
            [id]
        );
        return filas[0] || null;
    }

    /** Elimina un pendiente (por ejemplo, si el correo no pudo enviarse). */
    async eliminar(id) {
        await this.#bd.consultar('DELETE FROM registro_pendiente WHERE id = $1', [id]);
    }
}

module.exports = PendienteModelo;
