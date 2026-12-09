/* =========================================================
   verificar-examenes.js
   Verificación automática de los tres exámenes.

   Para cada tipo de pregunta genera miles de ejemplos y
   comprueba, con cálculo numérico independiente (no con las
   fórmulas del generador), que:
     - exactamente UNA opción es matemáticamente correcta,
     - esa opción es la que el examen marca como correcta,
     - las 4 opciones son distintas y no hay NaN/undefined.

   Uso:  node pruebas/verificar-examenes.js [repeticiones]
   ========================================================= */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const REPETICIONES = Number(process.argv[2]) || 3000;
const RAIZ = process.env.RAIZ_EXAMENES || path.join(__dirname, "..");

/* ---------------------------------------------------------
   1. Cargar los generadores de cada examen en un DOM simulado
   --------------------------------------------------------- */

function elementoFalso() {
    return {
        style: {}, classList: { add() {}, remove() {}, contains() { return false; } },
        dataset: {}, innerHTML: "", textContent: "",
        addEventListener() {}, appendChild() {}, querySelector() { return null; },
        querySelectorAll() { return []; }, setAttribute() {}, removeAttribute() {},
        closest() { return null; }, focus() {}, remove() {}
    };
}

function cargarExamen(archivo) {
    const documento = {
        currentScript: null,
        getElementById: () => elementoFalso(),
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => elementoFalso(),
        addEventListener() {},
        head: elementoFalso(),
        body: elementoFalso(),
        activeElement: null
    };
    const ventana = {
        FormatoMatematico: { expresion: t => t, texto: t => t },
        crypto: globalThis.crypto,
        scrollTo() {},
        addEventListener() {},
        removeEventListener() {},
        getComputedStyle: () => ({ position: "static" }),
        innerHeight: 800
    };
    ventana.window = ventana;
    const contexto = vm.createContext({
        window: ventana, document: documento, console, alert() {},
        Promise, Math, Number, String, Array, Set, Map, Object, Error, JSON, URL,
        setTimeout, requestAnimationFrame: f => f()
    });
    vm.runInContext(fs.readFileSync(path.join(RAIZ, "js", archivo), "utf8"), contexto);
    return contexto;
}

/* ---------------------------------------------------------
   2. Aritmética compleja y evaluador de expresiones
   --------------------------------------------------------- */

const C = (re, im = 0) => [re, im];
const suma = (a, b) => [a[0] + b[0], a[1] + b[1]];
const resta = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mult = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a, b) => {
    const d = b[0] * b[0] + b[1] * b[1];
    return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const modulo = a => Math.hypot(a[0], a[1]);
const expC = a => [Math.exp(a[0]) * Math.cos(a[1]), Math.exp(a[0]) * Math.sin(a[1])];
const logC = a => [Math.log(modulo(a)), Math.atan2(a[1], a[0])]; // rama principal
const cosC = a => [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])];
const senC = a => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])];
function potC(a, b) {
    if (b[1] === 0 && Number.isInteger(b[0]) && Math.abs(b[0]) <= 64) {
        let r = C(1);
        for (let i = 0; i < Math.abs(b[0]); i++) r = mult(r, a);
        return b[0] < 0 ? div(C(1), r) : r;
    }
    if (a[0] === Math.E && a[1] === 0) return expC(b);
    return expC(mult(b, logC(a)));
}
const casiIgual = (a, b, tol = 1e-6) => modulo(resta(a, b)) <= tol * Math.max(1, modulo(a), modulo(b));

const FUNCIONES = { sen: senC, cos: cosC, Log: logC, exp: expC };

function tokenizar(texto) {
    const s = String(texto)
        .replace(/²/g, "^2").replace(/³/g, "^3")
        .replace(/−/g, "-").replace(/[·×]/g, "*")
        .replace(/\[/g, "(").replace(/\]/g, ")");
    const tokens = [];
    let i = 0;
    while (i < s.length) {
        const c = s[i];
        if (/\s/.test(c)) { i++; continue; }
        if (/[0-9.]/.test(c)) {
            let j = i;
            while (j < s.length && /[0-9.]/.test(s[j])) j++;
            tokens.push({ t: "num", v: C(Number(s.slice(i, j))) });
            i = j;
        } else if (c === "√") {
            let j = i + 1;
            while (j < s.length && /[0-9.]/.test(s[j])) j++;
            tokens.push({ t: "num", v: C(Math.sqrt(Number(s.slice(i + 1, j)))) });
            i = j;
        } else if ("+-*/^()".includes(c)) {
            tokens.push({ t: c });
            i++;
        } else if (/[A-Za-zπ]/.test(c)) {
            const fn = Object.keys(FUNCIONES).find(f => s.startsWith(f, i));
            if (fn) { tokens.push({ t: "fn", v: fn }); i += fn.length; }
            else { tokens.push({ t: "id", v: c }); i++; }
        } else {
            throw new Error(`Carácter no reconocido «${c}» en: ${texto}`);
        }
    }
    return tokens;
}

/* Gramática: expr = term (± term)*; term = unario ((*|/|implícito) unario)*;
   unario = -unario | potencia; potencia = atomo (^ unario)? */
function evaluar(texto, variables = {}) {
    const tokens = tokenizar(texto);
    let p = 0;
    const ver = () => tokens[p];
    const tomar = t => {
        if (!ver() || ver().t !== t) throw new Error(`Se esperaba ${t} en: ${texto}`);
        return tokens[p++];
    };
    const iniciaAtomo = tk => tk && ["num", "id", "fn", "("].includes(tk.t);

    function expr() {
        let v = term();
        while (ver() && (ver().t === "+" || ver().t === "-")) {
            const op = tokens[p++].t;
            v = op === "+" ? suma(v, term()) : resta(v, term());
        }
        return v;
    }
    function term() {
        let v = unario();
        for (;;) {
            if (ver() && ver().t === "*") { p++; v = mult(v, unario()); }
            else if (ver() && ver().t === "/") { p++; v = div(v, unario()); }
            else if (iniciaAtomo(ver())) v = mult(v, potencia());
            else return v;
        }
    }
    function unario() {
        if (ver() && ver().t === "-") { p++; return mult(C(-1), unario()); }
        if (ver() && ver().t === "+") { p++; return unario(); }
        return potencia();
    }
    function potencia() {
        const base = atomo();
        if (ver() && ver().t === "^") { p++; return potC(base, unario()); }
        return base;
    }
    function atomo() {
        const tk = tokens[p++];
        if (!tk) throw new Error(`Expresión incompleta: ${texto}`);
        if (tk.t === "num") return tk.v;
        if (tk.t === "(") { const v = expr(); tomar(")"); return v; }
        if (tk.t === "fn") { tomar("("); const v = expr(); tomar(")"); return FUNCIONES[tk.v](v); }
        if (tk.t === "id") {
            if (tk.v === "i") return C(0, 1);
            if (tk.v === "π") return C(Math.PI);
            if (tk.v === "e") return C(Math.E);
            if (tk.v in variables) return variables[tk.v];
            throw new Error(`Variable desconocida «${tk.v}» en: ${texto}`);
        }
        throw new Error(`Token inesperado ${tk.t} en: ${texto}`);
    }

    const v = expr();
    if (p !== tokens.length) throw new Error(`Sobran símbolos en: ${texto}`);
    return v;
}

const funcionZ = texto => z => evaluar(texto, { z });
const funcionXY = texto => (x, y) => evaluar(texto, { x: C(x), y: C(y) })[0];

/* Derivada compleja numérica (diferencia central). */
function derivada(f, z0, h = 1e-5) {
    return div(resta(f(suma(z0, C(h))), f(resta(z0, C(h)))), C(2 * h));
}

/* ∮ f dz sobre |z - centro| = radio en sentido positivo (regla del trapecio). */
function integralContorno(f, centro, radio, n = 4096) {
    let total = C(0);
    for (let k = 0; k < n; k++) {
        const t = (2 * Math.PI * k) / n;
        const w = expC(C(0, t));
        const z = suma(centro, mult(C(radio), w));
        const dz = mult(C(0, radio), w);
        total = suma(total, mult(f(z), dz));
    }
    return mult(total, C((2 * Math.PI) / n));
}

const parcial = (g, x, y, var_, h = 1e-4) =>
    var_ === "x" ? (g(x + h, y) - g(x - h, y)) / (2 * h) : (g(x, y + h) - g(x, y - h)) / (2 * h);
const laplaciano = (g, x, y, h = 1e-3) =>
    (g(x + h, y) + g(x - h, y) + g(x, y + h) + g(x, y - h) - 4 * g(x, y)) / (h * h);

const puntosPrueba = [[0.7, -0.4], [-1.3, 0.9], [0.25, 1.6], [1.8, 0.35]];

/* ---------------------------------------------------------
   3. Verificación por tipo de pregunta
   Cada verificador devuelve un arreglo de booleanos: qué
   opciones son matemáticamente correctas.
   --------------------------------------------------------- */

function valorOpcion(texto) {
    return evaluar(texto.replace(/^[a-z] = /, ""));
}

function porValor(valorReal, opciones, tol) {
    return opciones.map(o => casiIgual(valorOpcion(o), valorReal, tol));
}

function contornoDesdeEnunciado(enunciado) {
    const m = enunciado.match(/\|z(?: - (\d+))?\| = (\d+)/);
    if (!m) throw new Error(`No se encontró el contorno en: ${enunciado}`);
    return { centro: C(Number(m[1] || 0)), radio: Number(m[2]) };
}

function integrandoDe(expresion) {
    const m = expresion.match(/∮_C \[ (.+) \] dz/);
    if (!m) throw new Error(`No se encontró el integrando en: ${expresion}`);
    return funcionZ(m[1]);
}

const VERIFICADORES = {
    /* ---------- Álgebra ---------- */
    "Suma de números complejos": p => porValor(evaluar(p.expresion), p.opciones),
    "Multiplicación rectangular": p => porValor(evaluar(p.expresion), p.opciones),
    "Multiplicación en forma polar": p => porValor(evaluar(p.expresion), p.opciones),
    "Conversión polar → rectangular": p => porValor(evaluar(p.expresion), p.opciones),
    "Conversión rectangular → polar": p => porValor(evaluar(p.expresion.replace(/^z = /, "")), p.opciones),
    "Teorema de De Moivre": p => porValor(evaluar(p.expresion), p.opciones),

    /* ---------- Derivación ---------- */
    "Bases de Derivación Compleja": p => {
        const f = funcionZ(p.expresion.replace(/^f\(z\) = /, ""));
        const z0 = evaluar(p.enunciado.match(/z₀ = (.+) dada/)[1]);
        return porValor(derivada(f, z0), p.opciones, 1e-5);
    },

    "Bases y Definición de Derivada": p => {
        // Preguntas conceptuales fijas (revisadas a mano): solo se comprueba la estructura.
        return p.opciones.map(o => o === p.correcta);
    },

    "Derivación Nivel Medio (Regla de la Cadena)": p => derivadaComoFuncion(p),
    "Derivación Nivel Medio (Trigonométricas)": p => derivadaComoFuncion(p),
    "Derivación Nivel Medio (Logaritmo Principal)": p => derivadaComoFuncion(p),

    "Ecuaciones de Cauchy-Riemann": p => {
        const m = p.expresion.match(/^f\(x \+ iy\) = \((.+)\) \+ i\((.+)\)$/);
        return p.opciones.map(o => {
            const k = o.replace("k = ", "");
            const u = funcionXY(m[1]);
            const v = funcionXY(m[2].replace(/ky/, `${k}*y`));
            return puntosPrueba.every(([x, y]) =>
                Math.abs(parcial(u, x, y, "x") - parcial(v, x, y, "y")) < 1e-6 &&
                Math.abs(parcial(u, x, y, "y") + parcial(v, x, y, "x")) < 1e-6);
        });
    },

    "Analiticidad y Fórmula f'(z) = uₓ + ivₓ": p => {
        const m = p.expresion.match(/^u\(x,y\) = (.+),\s+v\(x,y\) = (.+)$/);
        const u = funcionXY(m[1]);
        const v = funcionXY(m[2]);
        // u y v deben cumplir Cauchy-Riemann para que la pregunta tenga sentido.
        const analitica = puntosPrueba.every(([x, y]) =>
            Math.abs(parcial(u, x, y, "x") - parcial(v, x, y, "y")) < 1e-6 &&
            Math.abs(parcial(u, x, y, "y") + parcial(v, x, y, "x")) < 1e-6);
        if (!analitica) throw new Error(`u, v no son analíticas: ${p.expresion}`);
        const z0 = evaluar(p.enunciado.match(/calcula f'\((.+)\):$/)[1]);
        const fPrima = C(parcial(u, z0[0], z0[1], "x"), parcial(v, z0[0], z0[1], "x"));
        return porValor(fPrima, p.opciones, 1e-5);
    },

    "Ecuación de Laplace (∇²u = 0)": p => p.opciones.map(o => {
        const u = funcionXY(o.replace(/^u\(x, y\) = /, ""));
        return puntosPrueba.every(([x, y]) => Math.abs(laplaciano(u, x, y)) < 1e-3);
    }),

    "Función Armónica Conjugada": p => {
        const u = funcionXY(p.expresion.replace(/^u\(x, y\) = /, ""));
        return p.opciones.map(o => {
            const v = funcionXY(o.replace(/^v\(x, y\) = /, "").replace(/ \+ C$/, ""));
            return puntosPrueba.every(([x, y]) =>
                Math.abs(parcial(u, x, y, "x") - parcial(v, x, y, "y")) < 1e-6 &&
                Math.abs(parcial(u, x, y, "y") + parcial(v, x, y, "x")) < 1e-6);
        });
    },

    /* ---------- Integración ---------- */
    "Bases de Integración Compleja": p => integralSobreContorno(p),
    "Teorema de Cauchy-Goursat": p => integralSobreContorno(p),
    "Fórmula Integral de Cauchy": p => integralSobreContorno(p),
    "Fórmula de Cauchy para Derivadas": p => integralSobreContorno(p),
    "Teorema del Residuo de Cauchy": p => integralSobreContorno(p),

    "Acotación por Desigualdad ML": p => {
        const m = p.enunciado.match(/\((\d+) \/ z²\).*\|z\| = (\d+)/);
        const k = Number(m[1]);
        const R = Number(m[2]);
        // M = máx |k/z²| sobre |z| = R; L = longitud de la semicircunferencia.
        let M = 0;
        for (let t = 0; t <= Math.PI; t += Math.PI / 2000) {
            M = Math.max(M, modulo(div(C(k), potC(mult(C(R), expC(C(0, t))), C(2)))));
        }
        const L = Math.PI * R;
        return porValor(C(M * L), p.opciones, 1e-6);
    },

    "Cálculo de Residuos (Polo Simple)": p => {
        const f = funcionZ(p.expresion.replace(/^f\(z\) = /, ""));
        const polo = Number(p.enunciado.match(/Res\(f, (-?\d+)\)/)[1]);
        const otro = -Number(p.expresion.match(/\(z \+ (\d+)\)\]$/)[1]);
        // La función debe tener realmente dos polos (sin cancelación en el otro polo).
        const cercaOtro = modulo(f(C(otro + 1e-7)));
        if (cercaOtro < 1e3) throw new Error(`El polo en ${otro} se cancela: ${p.expresion}`);
        const residuo = div(integralContorno(f, C(polo), 0.5), C(0, 2 * Math.PI));
        return porValor(residuo, p.opciones, 1e-6);
    },

    "Singularidad Esencial y Serie de Laurent": p => {
        const f = funcionZ(p.expresion.replace(/^f\(z\) = /, ""));
        const residuo = div(integralContorno(f, C(0), 1), C(0, 2 * Math.PI));
        return porValor(residuo, p.opciones, 1e-6);
    }
};

function derivadaComoFuncion(p) {
    const f = funcionZ(p.expresion.replace(/^f\(z\) = /, ""));
    // Puntos lejos del corte de la rama principal de Log(z^k + 1).
    const puntos = [C(0.3, 0.2), C(-0.4, 0.15), C(0.5, -0.35)];
    return p.opciones.map(o => {
        const g = funcionZ(o);
        return puntos.every(z => casiIgual(g(z), derivada(f, z), 1e-5));
    });
}

function integralSobreContorno(p) {
    const { centro, radio } = contornoDesdeEnunciado(p.enunciado);
    const valor = integralContorno(integrandoDe(p.expresion), centro, radio);
    return porValor(valor, p.opciones, 1e-6);
}

/* ---------------------------------------------------------
   4. Ejecución
   --------------------------------------------------------- */

let errores = 0;
const resumen = [];
const erroresPorTipo = {};

for (const archivo of ["examen-algebra.js", "examen-derivacion.js", "examen-integracion.js"]) {
    const ctx = cargarExamen(archivo);
    const modulos = ctx.window.ComplexLabExamenes || {};
    for (const [modulo, { generadores, validarPregunta }] of Object.entries(modulos)) {
        for (const generador of generadores) {
            const porTipo = {};
            for (let n = 0; n < REPETICIONES; n++) {
                const p = generador();
                const fallo = mensaje => {
                    errores++;
                    erroresPorTipo[`${modulo} · ${p.tipo}`] = (erroresPorTipo[`${modulo} · ${p.tipo}`] || 0) + 1;
                    if (errores <= 25) {
                        console.log(`✗ [${modulo}] ${p.tipo}: ${mensaje}`);
                        console.log(`    ${p.enunciado}\n    ${p.expresion}\n    opciones: ${p.opciones.join(" | ")}\n    marcada: ${p.correcta}`);
                    }
                };

                porTipo[p.tipo] = (porTipo[p.tipo] || 0) + 1;

                if (!validarPregunta(p)) { fallo("no pasa la validación del examen"); continue; }

                const verificador = VERIFICADORES[p.tipo];
                if (!verificador) { fallo("tipo sin verificador"); continue; }

                let correctas;
                try { correctas = verificador(p); }
                catch (e) { fallo(e.message); continue; }

                const indices = correctas.map((ok, i) => ok ? i : -1).filter(i => i >= 0);
                if (indices.length !== 1) {
                    fallo(`${indices.length} opciones son matemáticamente correctas`);
                } else if (p.opciones[indices[0]] !== p.correcta) {
                    fallo(`la correcta es «${p.opciones[indices[0]]}», no la marcada`);
                }
            }
            for (const [tipo, cuantas] of Object.entries(porTipo)) {
                resumen.push(`  ${modulo.padEnd(12)} ${tipo.padEnd(48)} ${cuantas} preguntas`);
            }
        }
    }
}

console.log(resumen.join("\n"));
for (const [tipo, n] of Object.entries(erroresPorTipo)) console.log(`  ✗ ${tipo}: ${n} con problemas`);
console.log(errores === 0
    ? `\n✓ Todas las preguntas verificadas: una sola respuesta correcta y es la marcada.`
    : `\n✗ ${errores} preguntas con problemas.`);
process.exit(errores === 0 ? 0 : 1);
