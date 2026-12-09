/* =========================================================
   formato-matematico.js
   Convierte las expresiones en texto plano que generan los
   exámenes (p. ej. "2e^(iπ/3)", "(3z + 1) / [(z - 1)(z + 2)]",
   "lim (Δz → 0) ...") en HTML con diseño matemático:
   variables en cursiva, funciones rectas, exponentes, subíndices,
   fracciones apiladas y operadores con espaciado.

   - No modifica el texto original: el valor de cada opción
     (con el que se califica) sigue siendo el texto plano.
   - Todo el texto se escapa antes de insertarse.
   - Las clases .mat-* tienen estilo en /cssvistas/matematicas.css,
     acotado a las vistas de examen y teoría.

   API (window.FormatoMatematico):
     expresion(texto) → HTML de una expresión (fracciones apiladas)
     texto(texto)     → HTML de una frase con matemáticas en línea
   ========================================================= */
(function (global) {
    "use strict";

    const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

    function escapar(valor) {
        return String(valor ?? "").replace(/[&<>"']/g, c => ESCAPES[c]);
    }

    /* ---------------- Vocabulario ---------------- */

    // Funciones y operadores con nombre: se escriben en letra recta.
    const FUNCIONES = [
        "senh", "cosh", "tanh", "sen", "cos", "tan", "cot", "sec", "csc",
        "Log", "log", "Ln", "ln", "exp", "lim", "Res", "Arg", "arg", "Re", "Im"
    ];

    // Palabras cortas del español que nunca son variables.
    const PALABRAS = new Set([
        "a", "al", "de", "del", "el", "en", "es", "la", "las", "lo", "los", "no",
        "o", "por", "que", "se", "sea", "si", "su", "un", "una", "y", "e", "u", "ni", "con"
    ]);

    // Letras sueltas que también son palabras en español ("y", "a", "o"...).
    const LETRAS_AMBIGUAS = new Set(["a", "e", "o", "u", "y", "A", "E", "O", "U", "Y"]);

    const BINARIOS = new Set(["+", "-", "−", "=", "≤", "≥", "≠", "<", ">", "→", "·", "×", "≈", "⇒", "∈"]);
    const SUBINDICES = "₀₁₂₃₄₅₆₇₈₉ₓₐₑₒₙₖ";

    /* ---------------- Analizador léxico ---------------- */

    const RE_LETRA = /[\p{L}]/u;
    const RE_MARCA = /[\p{M}]/u;

    function tokenizar(texto) {
        const tokens = [];
        const s = String(texto ?? "");
        let i = 0;

        while (i < s.length) {
            const c = s[i];

            if (/\s/.test(c)) {
                let j = i;
                while (j < s.length && /\s/.test(s[j])) j++;
                tokens.push({ t: "ws", v: s.slice(i, j) });
                i = j;
            } else if (/[0-9]/.test(c)) {
                let j = i;
                while (j < s.length && /[0-9.]/.test(s[j])) j++;
                // Un punto final es puntuación, no decimal.
                if (s[j - 1] === ".") j--;
                tokens.push({ t: "num", v: s.slice(i, j) });
                i = j;
            } else if (RE_LETRA.test(c) && !SUBINDICES.includes(c)) {
                let j = i;
                while (j < s.length && (RE_LETRA.test(s[j]) || RE_MARCA.test(s[j]) || SUBINDICES.includes(s[j]))) j++;
                tokens.push({ t: "id", v: s.slice(i, j) });
                i = j;
            } else if (c === "'" || c === "′") {
                let j = i;
                while (j < s.length && (s[j] === "'" || s[j] === "′")) j++;
                tokens.push({ t: "prima", v: "′".repeat(j - i) });
                i = j;
            } else if (c === "(" || c === "[" || c === "{") {
                tokens.push({ t: "abre", v: c });
                i++;
            } else if (c === ")" || c === "]" || c === "}") {
                tokens.push({ t: "cierra", v: c });
                i++;
            } else if (c === "^" || c === "_" || c === "/") {
                tokens.push({ t: c, v: c });
                i++;
            } else if (BINARIOS.has(c)) {
                tokens.push({ t: "op", v: c });
                i++;
            } else {
                tokens.push({ t: "sim", v: c });
                i++;
            }
        }

        return tokens;
    }

    /* ---------------- Analizador sintáctico ----------------
       Nodos:
         { k: "tok", tok }                 token simple
         { k: "grupo", abre, cierra, seq } (...) o [...]
         { k: "script", base, sup, sub }   exponente / subíndice
         { k: "frac", num, den }           fracción apilada
         { k: "lim", debajo }              lim con subíndice
    -------------------------------------------------------- */

    const PAREJAS = { "(": ")", "[": "]", "{": "}" };

    function analizar(tokens) {
        let pos = 0;

        function secuencia(cierre) {
            const seq = [];
            while (pos < tokens.length) {
                const tok = tokens[pos];
                if (tok.t === "cierra") {
                    if (tok.v === cierre) break;
                    // Cierre sin pareja: se trata como símbolo.
                    pos++;
                    seq.push({ k: "tok", tok: { t: "sim", v: tok.v } });
                    continue;
                }
                const atomo = postfijos(primario());
                if (atomo) seq.push(atomo);
            }
            return seq;
        }

        function primario() {
            const tok = tokens[pos];
            if (!tok) return null;

            if (tok.t === "abre") {
                pos++;
                const cierre = PAREJAS[tok.v];
                const seq = secuencia(cierre);
                const cerrado = tokens[pos] && tokens[pos].v === cierre;
                if (cerrado) pos++;
                return { k: "grupo", abre: tok.v, cierra: cerrado ? cierre : "", seq };
            }

            pos++;
            return { k: "tok", tok };
        }

        function postfijos(nodo) {
            if (!nodo || nodo.k === "tok" && nodo.tok.t === "ws") return nodo;

            while (pos < tokens.length && (tokens[pos].t === "^" || tokens[pos].t === "_")) {
                const tipo = tokens[pos].t;
                pos++;
                const script = primario();
                if (!script) break;
                const actual = nodo.k === "script" ? nodo : { k: "script", base: nodo, sup: null, sub: null };
                if (tipo === "^") actual.sup = script;
                else actual.sub = script;
                nodo = actual;
            }

            return nodo;
        }

        const seq = secuencia(null);
        // Si quedó un cierre sobrante en el nivel superior, se continúa.
        while (pos < tokens.length) {
            seq.push({ k: "tok", tok: { t: "sim", v: tokens[pos].v } });
            pos++;
            seq.push(...secuencia(null));
        }
        return seq;
    }

    /* ---------------- Transformaciones ---------------- */

    const esEspacio = n => n && n.k === "tok" && n.tok.t === "ws";
    const esOperador = n => n && n.k === "tok" && (n.tok.t === "op" || n.tok.t === "/" ||
        (n.tok.t === "sim" && /[,;:|]/.test(n.tok.v)));

    // "lim (Δz → 0)" → lim con el límite debajo.
    function agruparLimites(seq) {
        const salida = [];
        for (let i = 0; i < seq.length; i++) {
            const n = seq[i];
            if (n.k === "tok" && n.tok.t === "id" && n.tok.v === "lim") {
                let j = i + 1;
                while (esEspacio(seq[j])) j++;
                const g = seq[j];
                if (g && g.k === "grupo" && g.abre === "(" && g.seq.some(x => x.k === "tok" && x.tok.v === "→")) {
                    salida.push({ k: "lim", debajo: g.seq });
                    i = j;
                    continue;
                }
            }
            salida.push(n);
        }
        return salida;
    }

    // Quita los paréntesis o corchetes externos de un operando de un solo grupo.
    function contenidoOperando(nodos) {
        if (nodos.length === 1 && nodos[0].k === "grupo" && nodos[0].abre !== "{") return nodos[0].seq;
        return nodos;
    }

    // "A / B" → fracción, donde A y B son los términos pegados al "/".
    function agruparFracciones(seq) {
        const salida = [...seq];

        for (let i = 0; i < salida.length; i++) {
            const n = salida[i];
            if (!(n.k === "tok" && n.tok.t === "/")) continue;

            let ini = i - 1;
            while (esEspacio(salida[ini])) ini--;
            let fin = ini;
            while (fin - 1 >= 0 && !esEspacio(salida[fin - 1]) && !esOperador(salida[fin - 1])) fin--;

            let dIni = i + 1;
            while (esEspacio(salida[dIni])) dIni++;
            let dFin = dIni;
            while (dFin + 1 < salida.length && !esEspacio(salida[dFin + 1]) && !esOperador(salida[dFin + 1])) dFin++;

            const numerador = ini >= 0 ? salida.slice(fin, ini + 1) : [];
            const denominador = dIni < salida.length ? salida.slice(dIni, dFin + 1) : [];

            if (!numerador.length || !denominador.length ||
                numerador.some(esOperador) || denominador.some(esOperador)) continue;

            const frac = { k: "frac", num: contenidoOperando(numerador), den: contenidoOperando(denominador) };
            salida.splice(fin, dFin - fin + 1, frac);
            i = fin;
        }

        return salida;
    }

    function transformar(seq, opciones) {
        let resultado = agruparLimites(seq).map(n => {
            if (n.k === "grupo") return { ...n, seq: transformar(n.seq, opciones) };
            if (n.k === "script") {
                const sub = opciones.enScript ? opciones : { ...opciones, fracciones: false, enScript: true };
                return {
                    ...n,
                    base: transformar([n.base], opciones)[0],
                    sup: n.sup ? transformarScript(n.sup, sub) : null,
                    sub: n.sub ? transformarScript(n.sub, sub) : null
                };
            }
            if (n.k === "lim") return { ...n, debajo: transformar(n.debajo, { ...opciones, fracciones: false }) };
            return n;
        });

        if (opciones.fracciones) resultado = agruparFracciones(resultado);
        return resultado;
    }

    // En un exponente "^(iπ/3)" los paréntesis solo agrupan: se quitan.
    function transformarScript(nodo, opciones) {
        const seq = nodo.k === "grupo" && nodo.abre === "(" ? nodo.seq : [nodo];
        return transformar(seq, opciones);
    }

    /* ---------------- Clasificación de palabras ---------------- */

    // Divide un identificador en funciones y letras sueltas.
    function piezas(id) {
        const salida = [];
        let i = 0;
        while (i < id.length) {
            const funcion = FUNCIONES.find(f => id.startsWith(f, i) &&
                !(f === "Re" && /[s]/.test(id[i + 2] || "")));
            if (funcion) {
                salida.push({ tipo: "fn", v: funcion });
                i += funcion.length;
                continue;
            }
            let j = i + 1;
            while (j < id.length && (RE_MARCA.test(id[j]) || SUBINDICES.includes(id[j]))) j++;
            salida.push({ tipo: "letra", v: id.slice(i, j) });
            i = j;
        }
        return salida;
    }

    function esPalabra(id) {
        if (/[áéíóúüñÁÉÍÓÚÜÑ¿¡]/.test(id)) return true;
        if (PALABRAS.has(id.toLowerCase()) && id.length > 1) return true;
        const partes = piezas(id);
        // Una función seguida de letras ("cota", "Real") es una palabra; "icos" no.
        if (partes.some((p, i) => p.tipo === "fn" && partes[i + 1] && partes[i + 1].tipo === "letra")) return true;
        const sueltas = partes.filter(p => p.tipo === "letra" && /[A-Za-z]/.test(p.v[0])).length;
        return sueltas >= 3;
    }

    /* ---------------- Generación de HTML ---------------- */

    // Letras que van rectas: griegas mayúsculas, π y conjuntos (ℂ, ℝ...).
    const LETRAS_RECTAS = /[ΓΔΘΛΞΠΣΦΨΩπℂℝℤℕℚ]/;

    function letra(v, recta) {
        const base = v[0];
        if (recta || LETRAS_RECTAS.test(base)) {
            return `<span class="mat-recta">${escapar(v)}</span>`;
        }
        return `<i class="mat-var">${escapar(v)}</i>`;
    }

    function identificador(nodo, contexto) {
        const id = nodo.tok.v;

        if (contexto.palabra) return escapar(id);

        // Diferencial de una integral: dz, dx, dy, dθ.
        if (/^d[xyzθtw]$/.test(id) && contexto.integral) {
            return `<span class="mat-recta">d</span>${letra(id.slice(1))}`;
        }

        return piezas(id).map((p, idx, todas) => {
            if (p.tipo === "fn") return `<span class="mat-fn">${escapar(p.v)}</span>`;
            // La constante e (base de exp) va recta cuando lleva exponente.
            const ultima = idx === todas.length - 1;
            const recta = p.v === "e" && ultima && contexto.conExponente;
            return letra(p.v, recta);
        }).join("");
    }

    function renderizarSeq(seq, opciones) {
        // Clasifica identificadores como palabras de prosa o matemáticas.
        const prosa = seq.map(n => n.k === "tok" && n.tok.t === "id" && esPalabra(n.tok.v));
        const vecino = (i, paso) => {
            let j = i + paso;
            while (esEspacio(seq[j])) j += paso;
            return j;
        };

        // Las letras ambiguas ("y", "a") son prosa si están entre palabras.
        seq.forEach((n, i) => {
            if (!(n.k === "tok" && n.tok.t === "id" && LETRAS_AMBIGUAS.has(n.tok.v))) return;
            if (!opciones.prosa) return;
            const a = vecino(i, -1);
            const d = vecino(i, 1);
            const izquierdaProsa = a < 0 || prosa[a] === true;
            const derechaOperador = seq[d] && seq[d].k === "tok" && (seq[d].tok.t === "op" || seq[d].tok.t === "^");
            if (izquierdaProsa && !derechaOperador) prosa[i] = true;
        });

        let html = "";
        let anterior = null; // último nodo que no es espacio

        for (let i = 0; i < seq.length; i++) {
            const n = seq[i];

            if (esEspacio(n)) {
                const a = seq[i - 1];
                const d = seq[i + 1];
                const juntoOperador = [a, d].some(x => x && x.k === "tok" && x.tok.t === "op" && !esGuion(seq, i - 1, prosa) && !esGuion(seq, i + 1, prosa));
                if (!a || !d) continue;
                if (n.tok.v.length >= 2 && !opciones.prosa) html += '<span class="mat-hueco"></span>';
                else if (!juntoOperador || opciones.prosa && (prosa[i - 1] || prosa[i + 1])) html += " ";
                continue;
            }

            if (n.k === "tok") {
                const tok = n.tok;
                if (tok.t === "id") {
                    html += identificador(n, {
                        palabra: prosa[i],
                        conExponente: false,
                        integral: opciones.integral
                    });
                } else if (tok.t === "op") {
                    html += operador(seq, i, anterior, prosa);
                } else if (tok.t === "prima") {
                    html += `<span class="mat-prima">${tok.v}</span>`;
                } else if (tok.t === "num") {
                    html += `<span class="mat-num">${escapar(tok.v)}</span>`;
                } else if (tok.t === "/") {
                    html += `<span class="mat-barra">/</span>`;
                } else if (tok.v === "∮" || tok.v === "∫" || tok.v === "∑" || tok.v === "∏") {
                    html += `<span class="mat-grande">${escapar(tok.v)}</span>`;
                } else {
                    html += escapar(tok.v);
                }
            } else {
                html += nodoCompuesto(n, opciones);
            }

            anterior = n;
        }

        return html;
    }

    function esGuion(seq, i, prosa) {
        const n = seq[i];
        if (!(n && n.k === "tok" && n.tok.t === "op" && n.tok.v === "-")) return false;
        return prosa[i - 1] === true && prosa[i + 1] === true;
    }

    function operador(seq, i, anterior, prosa) {
        const v = seq[i].tok.v;

        // Guion entre palabras: "compleja-diferenciable".
        if (esGuion(seq, i, prosa)) return "-";

        const simbolo = v === "-" ? "−" : v;
        const unario = (v === "-" || v === "+" || v === "−") &&
            (!anterior || (anterior.k === "tok" && (anterior.tok.t === "op" || anterior.tok.t === "sim" && /[,;:|]/.test(anterior.tok.v))));

        if (unario) return `<span class="mat-op mat-unario">${escapar(simbolo)}</span>`;
        return `<span class="mat-op">${escapar(simbolo)}</span>`;
    }

    function contieneFraccion(seq) {
        return seq.some(n => n.k === "frac" || n.k === "grupo" && contieneFraccion(n.seq));
    }

    function nodoCompuesto(n, opciones) {
        switch (n.k) {
            case "grupo": {
                const grande = contieneFraccion(n.seq) ? " mat-delim-grande" : "";
                const abre = n.abre ? `<span class="mat-delim${grande}">${escapar(n.abre)}</span>` : "";
                const cierra = n.cierra ? `<span class="mat-delim${grande}">${escapar(n.cierra)}</span>` : "";
                return `${abre}${renderizarSeq(n.seq, opciones)}${cierra}`;
            }
            case "script": {
                let base;
                if (n.base.k === "tok" && n.base.tok.t === "id") {
                    base = identificador(n.base, { palabra: false, conExponente: !!n.sup });
                } else {
                    base = nodoCompuesto(n.base.k === "tok" ? { k: "seq", seq: [n.base] } : n.base, opciones);
                }
                const sub = n.sub ? `<sub class="mat-sub">${renderizarSeq(n.sub, opciones)}</sub>` : "";
                const sup = n.sup ? `<sup class="mat-sup">${renderizarSeq(n.sup, opciones)}</sup>` : "";
                return `<span class="mat-script">${base}${sub}${sup}</span>`;
            }
            case "frac":
                return '<span class="mat-frac">' +
                    `<span class="mat-num-frac">${renderizarSeq(n.num, opciones)}</span>` +
                    `<span class="mat-den-frac">${renderizarSeq(n.den, opciones)}</span>` +
                    "</span>";
            case "lim":
                return '<span class="mat-lim">' +
                    '<span class="mat-fn">lim</span>' +
                    `<span class="mat-lim-debajo">${renderizarSeq(n.debajo, opciones)}</span>` +
                    "</span>";
            case "seq":
                return renderizarSeq(n.seq, opciones);
            default:
                return "";
        }
    }

    /* ---------------- API pública ---------------- */

    function formatear(texto, opciones) {
        opciones = { ...opciones, integral: /[∫∮]/.test(String(texto)) };
        const arbol = transformar(analizar(tokenizar(texto)), opciones);
        return renderizarSeq(arbol, opciones);
    }

    /** Expresión matemática de bloque (fracciones apiladas). */
    function expresion(texto) {
        const prosa = /[áéíóúñ¿¡]/i.test(String(texto)) || /\b(de|en|la|el|para|con|por)\b/i.test(String(texto));
        return `<span class="mat">${formatear(texto, { fracciones: true, prosa })}</span>`;
    }

    /** Frase con matemáticas en línea (sin fracciones apiladas). */
    function texto(valor) {
        return `<span class="mat-texto">${formatear(valor, { fracciones: false, prosa: true })}</span>`;
    }

    const api = { expresion, texto, escapar };

    if (typeof module === "object" && module.exports) module.exports = api;
    if (global) global.FormatoMatematico = api;

})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
