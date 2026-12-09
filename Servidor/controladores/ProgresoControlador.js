'use strict';

/* =========================================================
   ProgresoControlador
   Vista "Mi progreso" y API del historial del usuario.
   guardar() y consultar() solo se alcanzan después de que
   Autenticador validó el token (req.usuario = { id, nombre }).
   ========================================================= */

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class ProgresoControlador {
    #progreso;
    #catalogo;
    #plantilla;

    constructor({ progreso, catalogo, plantilla }) {
        this.#progreso = progreso;
        this.#catalogo = catalogo;
        this.#plantilla = plantilla;
    }

    /** GET /api/mi-progreso */
    vista = async (req, res) => {
        res.set('Cache-Control', 'no-store');
        res.json(await this.#plantilla.vista('mi-progreso.html', 'mi-progreso.css'));
    };

    /** POST /api/progreso  { modulo, puntuacion, total, intentoId } */
    guardar = async (req, res) => {
        const { modulo, puntuacion, total, intentoId } = req.body || {};
        const examen = typeof modulo === 'string' ? this.#catalogo.modulosExamen(modulo) : null;

        if (!examen) {
            return res.status(400).json({ error: 'Módulo de examen no válido.' });
        }
        if (total !== examen.totalPreguntas) {
            return res.status(400).json({ error: `El examen debe tener ${examen.totalPreguntas} preguntas.` });
        }
        if (!Number.isInteger(puntuacion) || puntuacion < 0 || puntuacion > total) {
            return res.status(400).json({ error: 'Puntuación fuera de rango.' });
        }
        if (typeof intentoId !== 'string' || !RE_UUID.test(intentoId)) {
            return res.status(400).json({ error: 'Identificador de intento no válido.' });
        }

        const guardado = await this.#progreso.agregar(req.usuario.id, {
            modulo, puntuacion, total, intentoId
        });

        if (!guardado) {
            return res.status(200).json({ guardado: false, mensaje: 'Este intento ya estaba guardado.' });
        }
        res.status(201).json({ guardado: true, mensaje: 'Puntuación guardada en Mi progreso.' });
    };

    /** GET /api/progreso → { usuario, historial, estadisticas } */
    consultar = async (req, res) => {
        const titulo = id => this.#catalogo.modulosExamen(id)?.titulo || id;

        const [historial, estadisticas] = await Promise.all([
            this.#progreso.listar(req.usuario.id),
            this.#progreso.estadisticas(req.usuario.id)
        ]);

        res.set('Cache-Control', 'no-store');
        res.json({
            usuario: req.usuario.nombre,
            historial: historial.map(h => ({ ...h, titulo: titulo(h.modulo) })),
            estadisticas: {
                ...estadisticas,
                porModulo: estadisticas.porModulo.map(m => ({ ...m, titulo: titulo(m.modulo) }))
            }
        });
    };
}

module.exports = ProgresoControlador;
