'use strict';

/* =========================================================
   Plantilla
   Lee archivos HTML de /vistas y sustituye marcas {{nombre}}.
   Los controladores nunca escriben HTML: solo indican qué
   archivo usar y con qué datos.
   Operaciones: leer, vista(archivo, css, marcas), url(ruta).
   ========================================================= */

const fs = require('fs/promises');
const path = require('path');

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapar(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);
}

class Plantilla {
    #carpeta;
    #baseUrl;
    #cache = new Map();
    #usarCache;

    constructor({ carpeta, baseUrl, usarCache = false }) {
        this.#carpeta = carpeta;
        this.#baseUrl = baseUrl.replace(/\/+$/, '');
        this.#usarCache = usarCache;
    }

    /** Devuelve el contenido de un archivo dentro de /vistas. */
    async leer(archivo) {
        const ruta = path.resolve(this.#carpeta, archivo);

        // Evita leer fuera de la carpeta de vistas.
        if (!ruta.startsWith(path.resolve(this.#carpeta) + path.sep)) {
            throw new Error(`Ruta de plantilla no permitida: ${archivo}`);
        }

        if (this.#usarCache && this.#cache.has(ruta)) return this.#cache.get(ruta);

        const contenido = await fs.readFile(ruta, 'utf8');
        if (this.#usarCache) this.#cache.set(ruta, contenido);
        return contenido;
    }

    /**
     * Construye la respuesta { cssUrl, html } de una vista.
     * Cada marca puede ser:
     *   - un texto: se inserta escapado;
     *   - { html: '...' }: se inserta sin escapar (ya generado por una plantilla);
     *   - { fragmento, elementos }: repite un fragmento por cada elemento.
     *     fragmento puede ser un nombre de archivo o una función(elemento) → nombre.
     */
    async vista(archivo, css = '', marcas = {}) {
        const html = await this.#rellenar(await this.leer(archivo), marcas);
        return {
            cssUrl: css ? this.url(`/cssvistas/${css}`) : '',
            html
        };
    }

    /** Convierte una ruta del servidor en URL absoluta pública. */
    url(ruta) {
        if (/^https?:\/\//i.test(ruta)) return ruta;
        return `${this.#baseUrl}${ruta.startsWith('/') ? '' : '/'}${ruta}`;
    }

    async #rellenar(texto, marcas) {
        let resultado = texto;

        for (const [nombre, valor] of Object.entries(marcas)) {
            const contenido = await this.#valorMarca(valor);
            resultado = resultado.split(`{{${nombre}}}`).join(contenido);
        }

        return resultado;
    }

    async #valorMarca(valor) {
        if (valor && typeof valor === 'object' && 'html' in valor) return String(valor.html);

        if (valor && typeof valor === 'object' && 'fragmento' in valor) {
            const partes = [];
            for (const elemento of valor.elementos || []) {
                const archivo = typeof valor.fragmento === 'function'
                    ? valor.fragmento(elemento)
                    : valor.fragmento;
                partes.push(await this.#rellenar(await this.leer(archivo), elemento));
            }
            return partes.join('\n');
        }

        return escapar(valor);
    }
}

module.exports = Plantilla;
module.exports.escapar = escapar;
