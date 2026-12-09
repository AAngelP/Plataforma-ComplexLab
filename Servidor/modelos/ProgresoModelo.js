'use strict';

/* =========================================================
   ProgresoModelo · tabla progreso
   Operaciones: agregar(usuarioId, r): Boolean, listar(usuarioId),
   estadisticas(usuarioId).
   ========================================================= */

class ProgresoModelo {
    #bd;

    constructor(baseDatos) {
        this.#bd = baseDatos;
    }

    /**
     * Guarda un intento. Devuelve false si ese intento_id ya existía
     * para el usuario (cada intento se guarda una sola vez).
     */
    async agregar(usuarioId, r) {
        const filas = await this.#bd.consultar(
            `INSERT INTO progreso (usuario_id, intento_id, modulo, puntuacion, total)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (usuario_id, intento_id) DO NOTHING
             RETURNING id`,
            [usuarioId, r.intentoId, r.modulo, r.puntuacion, r.total]
        );
        return filas.length === 1;
    }

    /** Historial del usuario, del intento más reciente al más antiguo. */
    async listar(usuarioId) {
        return this.#bd.consultar(
            `SELECT intento_id AS "intentoId", modulo, puntuacion, total, fecha
               FROM progreso
              WHERE usuario_id = $1
              ORDER BY fecha DESC
              LIMIT 200`,
            [usuarioId]
        );
    }

    /** Totales generales y por módulo. */
    async estadisticas(usuarioId) {
        const [general] = await this.#bd.consultar(
            `SELECT count(*)::int                                  AS intentos,
                    COALESCE(round(avg(puntuacion), 1), 0)::float  AS promedio,
                    COALESCE(max(puntuacion), 0)::int              AS mejor
               FROM progreso
              WHERE usuario_id = $1`,
            [usuarioId]
        );

        const porModulo = await this.#bd.consultar(
            `SELECT modulo,
                    count(*)::int                       AS intentos,
                    round(avg(puntuacion), 1)::float    AS promedio,
                    max(puntuacion)::int                AS mejor
               FROM progreso
              WHERE usuario_id = $1
              GROUP BY modulo
              ORDER BY modulo`,
            [usuarioId]
        );

        return { ...general, porModulo };
    }
}

module.exports = ProgresoModelo;
