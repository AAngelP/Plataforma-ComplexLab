'use strict';

/* =========================================================
   UsuarioModelo · tabla usuario
   Operaciones: buscar(nombre), existe(nombre, huella),
   activar(pendiente).
   ========================================================= */

class UsuarioModelo {
    #bd;

    constructor(baseDatos) {
        this.#bd = baseDatos;
    }

    /** Busca una cuenta por nombre sin distinguir mayúsculas. */
    async buscar(nombre) {
        const filas = await this.#bd.consultar(
            `SELECT id, nombre, password_hash, password_sal
               FROM usuario
              WHERE lower(nombre) = lower($1)`,
            [nombre]
        );
        return filas[0] || null;
    }

    /**
     * Indica qué dato ya está ocupado por una cuenta activa.
     * @returns {{ nombre: boolean, correo: boolean }}
     */
    async existe(nombre, huella) {
        const filas = await this.#bd.consultar(
            `SELECT
                 EXISTS (SELECT 1 FROM usuario WHERE lower(nombre) = lower($1)) AS nombre,
                 EXISTS (SELECT 1 FROM usuario WHERE correo_huella = $2)        AS correo`,
            [nombre, huella]
        );
        return { nombre: filas[0].nombre, correo: filas[0].correo };
    }

    /**
     * Crea la cuenta a partir del registro pendiente y elimina el
     * pendiente (y sus códigos por ON DELETE CASCADE) en la misma
     * transacción. Si el nombre o el correo se ocuparon mientras
     * tanto, PostgreSQL lanza 23505 y nada se guarda.
     */
    async activar(pendiente, cliente = null) {
        const ejecutar = async c => {
            const filas = await c.consultar(
                `INSERT INTO usuario
                     (nombre, correo_cifrado, correo_huella, password_hash, password_sal)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING id, nombre`,
                [
                    pendiente.nombre,
                    pendiente.correo_cifrado,
                    pendiente.correo_huella,
                    pendiente.password_hash,
                    pendiente.password_sal
                ]
            );

            await c.consultar('DELETE FROM registro_pendiente WHERE id = $1', [pendiente.id]);
            return filas[0];
        };

        return cliente ? ejecutar(cliente) : this.#bd.transaccion(ejecutar);
    }
}

module.exports = UsuarioModelo;
