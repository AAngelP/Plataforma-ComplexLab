'use strict';

/* =========================================================
   BaseDatos
   Único punto de acceso a PostgreSQL (Neon) mediante un Pool
   de pg con TLS. Operaciones: consultar, transaccion, cerrar.
   ========================================================= */

const entorno = require('./entorno');

class BaseDatos {
    #pool = null;

    #obtenerPool() {
        if (this.#pool) return this.#pool;

        if (!entorno.baseDatos) {
            const error = new Error('DATABASE_URL no está configurada.');
            error.status = 503;
            throw error;
        }

        // Se carga aquí para que las vistas de contenido funcionen
        // aunque la base de datos todavía no esté configurada.
        const { Pool } = require('pg');

        this.#pool = new Pool({
            connectionString: entorno.baseDatos,
            ssl: { rejectUnauthorized: true },
            max: 5,                         // plan gratuito: pocas conexiones
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 10000
        });

        this.#pool.on('error', error => {
            console.error('[BD] Error en una conexión inactiva:', error.message);
        });

        return this.#pool;
    }

    /** Ejecuta una sentencia parametrizada y devuelve sus filas. */
    async consultar(sql, parametros = []) {
        const resultado = await this.#obtenerPool().query(sql, parametros);
        return resultado.rows;
    }

    /**
     * Ejecuta fn(cliente) dentro de BEGIN/COMMIT.
     * El cliente expone consultar(sql, parametros) igual que esta clase.
     */
    async transaccion(fn) {
        const conexion = await this.#obtenerPool().connect();
        const cliente = {
            consultar: async (sql, parametros = []) =>
                (await conexion.query(sql, parametros)).rows
        };

        try {
            await conexion.query('BEGIN');
            const resultado = await fn(cliente);
            await conexion.query('COMMIT');
            return resultado;
        } catch (error) {
            await conexion.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            conexion.release();
        }
    }

    async cerrar() {
        if (this.#pool) {
            await this.#pool.end();
            this.#pool = null;
        }
    }
}

module.exports = new BaseDatos();
module.exports.BaseDatos = BaseDatos;
