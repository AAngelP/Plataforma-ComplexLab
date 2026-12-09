'use strict';

/* =========================================================
   ContenidoControlador
   Atiende las vistas públicas (sin cuenta, RN1): configuración,
   módulos, temas, teoría, catálogo de simulaciones, juego,
   "Sobre nosotros" y exámenes. Pide los datos a CatalogoModelo
   y arma la respuesta { cssUrl, html } con Plantilla.
   ========================================================= */

class ContenidoControlador {
    #catalogo;
    #plantilla;

    constructor({ catalogo, plantilla }) {
        this.#catalogo = catalogo;
        this.#plantilla = plantilla;
    }

    /** GET /api/configuracion */
    configuracion = async (req, res) => {
        res.json({ fondoAnimado: this.#plantilla.url('/fondos/complejo.html') });
    };

    /** GET /api/variable-compleja */
    modulos = async (req, res) => {
        const cursos = this.#catalogo.modulos().map(m => ({
            id: m.id,
            titulo: m.titulo,
            imagen: this.#plantilla.url(m.imagen),
            clase: m.activo ? 'activo' : ''
        }));

        res.json(await this.#plantilla.vista('caps-de-var-compleja.html', 'caps-de-var-complejacss.css', {
            tarjetas_cursos: { fragmento: 'fragmentos/tarjeta-curso.html', elementos: cursos }
        }));
    };

    /** GET /api/variable-compleja/:modulo */
    temas = async (req, res) => {
        const id = req.params.modulo;
        const temas = this.#catalogo.temas(id);

        if (!temas) return res.status(404).json({ error: 'Módulo no encontrado.' });

        const elementos = temas.map(t => ({
            id: t.id,
            titulo: t.titulo,
            color: t.color,
            descripcion: t.descripcion,
            urlSimulacion: t.simulacion ? `/api/cargar-juego/${t.simulacion}` : ''
        }));

        res.json(await this.#plantilla.vista(`temas-${id}.html`, 'temas-algebra.css', {
            tarjetas_temas: {
                fragmento: t => t.urlSimulacion
                    ? 'fragmentos/tarjeta-tema-simulacion.html'
                    : 'fragmentos/tarjeta-tema.html',
                elementos
            }
        }));
    };

    /** GET /api/contenido-tema/:id */
    teoria = async (req, res) => {
        const tema = this.#catalogo.tema(req.params.id);
        if (!tema) return res.status(404).json({ error: 'Tema no encontrado.' });

        const { html } = await this.#plantilla.vista(tema.archivo);
        res.json({ html });
    };

    /** GET /api/simulaciones */
    catalogoSim = async (req, res) => {
        const tarjetas = this.#catalogo.simulaciones().map(s => ({
            titulo: s.titulo,
            imagen: this.#plantilla.url(s.imagen),
            url: `/api/cargar-juego/${s.id}`
        }));

        res.json(await this.#plantilla.vista('simulaciones.html', 'simulaciones.css', {
            tarjetas: { fragmento: 'fragmentos/tarjeta-simulacion.html', elementos: tarjetas }
        }));
    };

    /** GET /api/cargar-juego/:id */
    juego = async (req, res) => {
        const sim = this.#catalogo.simulacion(req.params.id);
        if (!sim) return res.status(404).json({ error: 'Simulación no encontrada.' });

        const { html } = await this.#plantilla.vista('fragmentos/juego.html', '', {
            url: this.#plantilla.url(`/juegos/${sim.id}/index.html`),
            titulo: sim.titulo
        });

        res.json({ cssUrl: '', html });
    };

    /** GET /api/sobre-nosotros */
    nosotros = async (req, res) => {
        const datos = this.#catalogo.nosotros();

        res.json(await this.#plantilla.vista('sobrenosotros.html', 'sobrenosotros.css', {
            mision: datos.mision,
            vision: datos.vision,
            objetivos: {
                fragmento: 'fragmentos/objetivo.html',
                elementos: datos.objetivos.map(texto => ({ texto }))
            }
        }));
    };

    /** GET /api/examen-algebra | -derivacion | -integracion */
    examen = async (req, res) => {
        const examen = this.#catalogo.modulosExamen(req.params.modulo);
        if (!examen) return res.status(404).json({ error: 'Examen no encontrado.' });

        res.json(await this.#plantilla.vista(examen.archivo, 'examen-algebra.css'));
    };
}

module.exports = ContenidoControlador;
