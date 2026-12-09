'use strict';

/* =========================================================
   CodigoModelo · tabla codigo_verificacion
   Operaciones: crear(id, huella, minutos), validar(id, huella).
   El código en claro nunca se guarda: solo su huella HMAC.
   ========================================================= */

const MAX_INTENTOS = 5;            // intentos fallidos por código
const SEGUNDOS_ENTRE_ENVIOS = 60;  // espera mínima para reenviar
const MAX_CODIGOS = 5;             // códigos por solicitud de registro

class CodigoModelo {
    #bd;

    constructor(baseDatos) {
        this.#bd = baseDatos;
    }

    static get MAX_INTENTOS() { return MAX_INTENTOS; }
    static get SEGUNDOS_ENTRE_ENVIOS() { return SEGUNDOS_ENTRE_ENVIOS; }

    /**
     * Invalida los códigos anteriores de la solicitud y crea uno nuevo.
     * @returns {'creado'|'espera'|'limite'}
     */
    async crear(id, huella, minutos) {
        return this.#bd.transaccion(async c => {
            // Bloquea la solicitud para que dos reenvíos simultáneos no se crucen.
            await c.consultar('SELECT id FROM registro_pendiente WHERE id = $1 FOR UPDATE', [id]);

            const [estado] = await c.consultar(
                `SELECT count(*)::int AS total,
                        COALESCE(EXTRACT(EPOCH FROM (now() - max(creado_en))), 1e9)::float AS segundos
                   FROM codigo_verificacion
                  WHERE registro_pendiente_id = $1`,
                [id]
            );

            if (estado.total >= MAX_CODIGOS) return 'limite';
            if (estado.total > 0 && estado.segundos < SEGUNDOS_ENTRE_ENVIOS) return 'espera';

            await c.consultar(
                `UPDATE codigo_verificacion SET usado = true
                  WHERE registro_pendiente_id = $1 AND usado = false`,
                [id]
            );

            await c.consultar(
                `INSERT INTO codigo_verificacion (registro_pendiente_id, codigo_huella, expira_en)
                 VALUES ($1, $2, now() + make_interval(mins => $3))`,
                [id, huella, minutos]
            );

            return 'creado';
        });
    }

    /**
     * Comprueba el código vigente de la solicitud.
     * Si es correcto lo marca como usado y ejecuta alValidar(cliente)
     * dentro de la misma transacción (para activar la cuenta).
     * @returns {Promise<{estado: 'valido'|'incorrecto'|'expirado'|'bloqueado'|'inexistente',
     *                    restantes?: number, resultado?: any}>}
     */
    async validar(id, huella, alValidar = null) {
        return this.#bd.transaccion(async c => {
            const [codigo] = await c.consultar(
                `SELECT id, codigo_huella, intentos, (expira_en < now()) AS vencido
                   FROM codigo_verificacion
                  WHERE registro_pendiente_id = $1 AND usado = false
                  ORDER BY creado_en DESC
                  LIMIT 1
                  FOR UPDATE`,
                [id]
            );

            if (!codigo) return { estado: 'inexistente' };
            if (codigo.vencido) return { estado: 'expirado' };
            if (codigo.intentos >= MAX_INTENTOS) return { estado: 'bloqueado' };

            if (codigo.codigo_huella !== huella) {
                const intentos = codigo.intentos + 1;
                await c.consultar(
                    'UPDATE codigo_verificacion SET intentos = $2 WHERE id = $1',
                    [codigo.id, intentos]
                );
                return intentos >= MAX_INTENTOS
                    ? { estado: 'bloqueado' }
                    : { estado: 'incorrecto', restantes: MAX_INTENTOS - intentos };
            }

            await c.consultar('UPDATE codigo_verificacion SET usado = true WHERE id = $1', [codigo.id]);
            const resultado = alValidar ? await alValidar(c) : null;
            return { estado: 'valido', resultado };
        });
    }
}

module.exports = CodigoModelo;
