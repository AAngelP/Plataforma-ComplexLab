(function () {
    "use strict";

    /* =====================================================
       DISEÑO DE ECUACIONES
       formato-matematico.js convierte las expresiones de texto
       en HTML con diseño matemático. Se carga junto a este
       script; si no está disponible, se muestra el texto plano.
       El valor de cada opción sigue siendo el texto original,
       así que la calificación no cambia.
    ===================================================== */

    const SCRIPT_EXAMEN = document.currentScript;

    /* Carga un script hermano (misma carpeta que este) si aún no existe. */
    function cargarScript(archivo, global) {
        if (window[global]) return Promise.resolve();

        return new Promise(resolve => {
            let url;
            try {
                url = new URL(archivo, SCRIPT_EXAMEN && SCRIPT_EXAMEN.src ? SCRIPT_EXAMEN.src : undefined).href;
            } catch (error) {
                resolve();
                return;
            }

            const script = document.createElement("script");
            script.src = url;
            script.onload = resolve;
            script.onerror = resolve;
            document.head.appendChild(script);
        });
    }

    /* formato-matematico.js: diseño de ecuaciones.
       examen-interfaz.js: teclado y ventanas de resultado. */
    function cargarDependencias() {
        return Promise.all([
            cargarScript("formato-matematico.js", "FormatoMatematico"),
            cargarScript("examen-interfaz.js", "ExamenInterfaz")
        ]);
    }

    /* Ventanas: con examen-interfaz.js se ajustan a la barra de
       navegación, atrapan el foco y se cierran con Esc. */
    function abrirModal(id, alEscape) {
        if (window.ExamenInterfaz) window.ExamenInterfaz.abrir(id, alEscape);
        else document.getElementById(id).classList.add("visible");
    }

    function cerrarModal(id) {
        if (window.ExamenInterfaz) window.ExamenInterfaz.cerrar(id);
        else document.getElementById(id).classList.remove("visible");
    }

    function ecuacion(texto) {
        return window.FormatoMatematico
            ? window.FormatoMatematico.expresion(texto)
            : escaparHTML(texto);
    }

    function textoConEcuaciones(texto) {
        return window.FormatoMatematico
            ? window.FormatoMatematico.texto(texto)
            : escaparHTML(texto);
    }

    const TOTAL_PREGUNTAS = 10;
    let preguntas = [];
    let examenEvaluado = false;
    let puntuacion = 0;


    /* =====================================================
       INTENTO ACTUAL
       Cada examen generado recibe un intentoId (UUID) para que
       el servidor lo guarde una sola vez en Mi progreso.
    ===================================================== */

    const MODULO = "derivacion";
    let intentoId = null;
    let intentoGuardado = false;

    function crearUuid() {
        if (window.crypto && typeof window.crypto.randomUUID === "function") {
            return window.crypto.randomUUID();
        }
        const b = window.crypto.getRandomValues(new Uint8Array(16));
        b[6] = (b[6] & 0x0f) | 0x40;
        b[8] = (b[8] & 0x3f) | 0x80;
        const h = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    }

    function nuevoIntento() {
        intentoId = crearUuid();
        intentoGuardado = false;
        const btn = document.getElementById("btnGuardarPuntuacion");
        if (btn) {
            btn.disabled = false;
            btn.textContent = "Guardar puntuación";
        }
    }

    async function guardarPuntuacion() {
        const btn = document.getElementById("btnGuardarPuntuacion");

        if (typeof guardarPuntuacionServidor !== "function" ||
            typeof obtenerUsuarioActual !== "function" ||
            !obtenerUsuarioActual()) {
            alert("Debes iniciar sesión para guardar tu puntuación en Mi progreso.");
            return;
        }

        if (intentoGuardado) {
            alert("Este intento ya fue guardado en tu historial.");
            return;
        }

        if (btn) {
            btn.disabled = true;
            btn.textContent = "Guardando...";
        }

        try {
            const r = await guardarPuntuacionServidor(MODULO, puntuacion, TOTAL_PREGUNTAS, intentoId);
            intentoGuardado = true;
            if (btn) btn.textContent = "✓ Guardado";
            alert(r.guardado
                ? `¡Puntuación (${puntuacion}/${TOTAL_PREGUNTAS}) guardada en Mi progreso!`
                : r.mensaje);
        } catch (error) {
            if (btn) {
                btn.disabled = false;
                btn.textContent = "Guardar puntuación";
            }
            alert(error.message);
        }
    }


    function aleatorio(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function elegir(arreglo) {
        return arreglo[aleatorio(0, arreglo.length - 1)];
    }

    function mezclar(arreglo) {
        return arreglo
            .map(valor => ({ valor, orden: Math.random() }))
            .sort((a, b) => a.orden - b.orden)
            .map(el => el.valor);
    }

    function sinDuplicados(arreglo) {
        return [...new Set(arreglo)];
    }

    function escaparHTML(texto) {
        return String(texto)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function normalizar(texto) {
        return String(texto).replace(/\s+/g, "").replace(/−/g, "-");
    }

    function complejo(a, b) {
        let strA = String(a);
        let strB = String(b);
        if (strA === "0" && strB === "0") return "0";
        if (strB === "0") return strA;
        if (strA === "0") {
            if (strB === "1") return "i";
            if (strB === "-1") return "-i";
            return `${strB}i`;
        }
        const esNegativo = strB.startsWith("-");
        const signo = esNegativo ? "-" : "+";
        const valor = esNegativo ? strB.substring(1) : strB;
        const parteImaginaria = valor === "1" ? "i" : `${valor}i`;
        return `${strA} ${signo} ${parteImaginaria}`;
    }

    /* Escribe a·var omitiendo coeficientes 1 y -1 ("z", "-y²"). */
    function termino(coef, variable) {
        if (!variable) return String(coef);
        if (coef === 1) return variable;
        if (coef === -1) return `-${variable}`;
        return `${coef}${variable}`;
    }

    /* Une términos [[coef, var], ...] con signos y sin términos nulos. */
    function polinomio(terminos) {
        const partes = terminos.filter(([coef]) => coef !== 0);
        if (partes.length === 0) return "0";
        return partes.map(([coef, variable], i) => {
            if (i === 0) return termino(coef, variable);
            const signo = coef < 0 ? " - " : " + ";
            return signo + termino(Math.abs(coef), variable);
        }).join("");
    }

    /* z^n escrito como "z" cuando n = 1. */
    function potenciaZ(n) {
        return n === 1 ? "z" : `z^${n}`;
    }

    function generarDerivadaPolinomioPunto() {
        const a = elegir([-3, -2, 2, 3, 4]);
        const b = elegir([-5, -4, -3, 3, 4, 5]);
        const c = aleatorio(-6, 6);
        const x0 = elegir([-2, -1, 1, 2]);
        const y0 = elegir([-2, -1, 1, 2]);

        const real = 2 * a * x0 + b;
        const imag = 2 * a * y0;
        const correcta = complejo(real, imag);

        let opciones = sinDuplicados([
            correcta,
            complejo(a * x0 + b, a * y0),
            complejo(2 * a * x0 + b + c, 2 * a * y0),
            complejo(2 * a * x0 - b, -2 * a * y0)
        ]);

        while (opciones.length < 4) {
            opciones.push(complejo(real + aleatorio(-4, 4), imag + elegir([-2, 2, 4])));
            opciones = sinDuplicados(opciones);
        }

        return {
            tipo: "Bases de Derivación Compleja",
            enunciado: `Calcula f'(z₀) para z₀ = ${complejo(x0, y0)} dada la función:`,
            expresion: `f(z) = ${polinomio([[a, "z²"], [b, "z"], [c, ""]])}`,
            correcta,
            opciones: mezclar(opciones)
        };
    }

    function generarConceptoDerivabilidad() {
        const banco = [
            {
                enunciado: "¿Cuál de las siguientes funciones NO es derivable en ningún punto del plano complejo ℂ?",
                expresion: "Selecciona la función no compleja-diferenciable:",
                correcta: "f(z) = z̄ (conjugado de z)",
                opciones: [
                    "f(z) = z̄ (conjugado de z)",
                    "f(z) = z³ - 4iz + 1",
                    "f(z) = e^(2z) + cos(z)",
                    "f(z) = (z + 1) / (z - 2) para z ≠ 2"
                ]
            },
            {
                enunciado: "¿En qué puntos del plano complejo es derivable la función módulo al cuadrado?",
                expresion: "f(z) = |z|² = z · z̄",
                correcta: "Únicamente en z₀ = 0 (con f'(0) = 0)",
                opciones: [
                    "Únicamente en z₀ = 0 (con f'(0) = 0)",
                    "En todo el plano complejo ℂ",
                    "Sobre todo el eje real y = 0",
                    "En ningún punto de ℂ"
                ]
            },
            {
                enunciado: "Para que exista f'(z₀) en el plano complejo, el límite del cociente incremental cuando Δz → 0 debe:",
                expresion: "lim (Δz → 0) [f(z₀ + Δz) - f(z₀)] / Δz",
                correcta: "Ser idéntico por cualquier trayectoria de acercamiento",
                opciones: [
                    "Ser idéntico por cualquier trayectoria de acercamiento",
                    "Existir únicamente sobre el eje real Δx → 0",
                    "Ser siempre un número real puro",
                    "Tener módulo igual a 1"
                ]
            }
        ];

        const item = elegir(banco);
        return {
            tipo: "Bases y Definición de Derivada",
            enunciado: item.enunciado,
            expresion: item.expresion,
            correcta: item.correcta,
            opciones: mezclar(item.opciones)
        };
    }
    function generarReglaCadenaTrascendentes() {
        const k = elegir([2, 3, 4, 5]);
        const tipoFunc = aleatorio(1, 3);

        if (tipoFunc === 1) {
            const correcta = `${2 * k}iz · e^(i${k}z²)`;
            const opciones = mezclar([
                correcta,
                `${k}iz · e^(i${k}z²)`,
                `${2 * k}z · e^(i${k}z²)`,
                `i${k}z² · e^(i${k}z²)`
            ]);
            return {
                tipo: "Derivación Nivel Medio (Regla de la Cadena)",
                enunciado: "Obtén la derivada f'(z) de la siguiente función exponencial:",
                expresion: `f(z) = e^(i${k}z²)`,
                correcta,
                opciones
            };
        } else if (tipoFunc === 2) {
            const correcta = `-${k}sen(${k}z) + i${k}cos(${k}z)`;
            const opciones = mezclar([
                correcta,
                `${k}sen(${k}z) - i${k}cos(${k}z)`,
                `-sen(${k}z) + icos(${k}z)`,
                `${k}cos(${k}z) - i${k}sen(${k}z)`
            ]);
            return {
                tipo: "Derivación Nivel Medio (Trigonométricas)",
                enunciado: "Calcula la derivada f'(z) aplicando reglas trigonométricas:",
                expresion: `f(z) = cos(${k}z) + i·sen(${k}z)`,
                correcta,
                opciones
            };
        } else {
            const correcta = `${k}${potenciaZ(k - 1)} / (z^${k} + 1)`;
            const opciones = mezclar([
                correcta,
                `1 / (z^${k} + 1)`,
                `${k}z^${k} / (z^${k} + 1)`,
                `${potenciaZ(k - 1)} / (z^${k} + 1)`
            ]);
            return {
                tipo: "Derivación Nivel Medio (Logaritmo Principal)",
                enunciado: "Calcula f'(z) en el dominio donde está definida la rama principal:",
                expresion: `f(z) = Log(z^${k} + 1)`,
                correcta,
                opciones
            };
        }
    }

    function generarCauchyRiemannConstante() {
        const a = elegir([-4, -3, -2, 2, 3, 4]);
        const b = elegir([-5, -3, -2, 2, 3, 5]);
        const c = -b;
        const kCorrecta = a;

        const correcta = `k = ${kCorrecta}`;
        let opciones = sinDuplicados([
            correcta,
            `k = ${-kCorrecta}`,
            `k = ${b}`,
            `k = ${c}`
        ]);

        while (opciones.length < 4) {
            opciones.push(`k = ${aleatorio(-8, 8)}`);
            opciones = sinDuplicados(opciones);
        }

        const signoB = b >= 0 ? `+ ${b}y` : `- ${Math.abs(b)}y`;
        const signoC = c >= 0 ? `${c}x` : `-${Math.abs(c)}x`;

        return {
            tipo: "Ecuaciones de Cauchy-Riemann",
            enunciado: "Determina el valor de k para que f(z) sea analítica en todo ℂ:",
            expresion: `f(x + iy) = (${a}x ${signoB}) + i(${signoC} + ky)`,
            correcta,
            opciones: mezclar(opciones)
        };
    }

    function generarDerivadaDesdeUV() {
        const a = elegir([2, 3, 4]);
        const x0 = elegir([-2, -1, 1, 2]);
        const y0 = elegir([-2, -1, 1, 2]);

        const ux = 2 * a * x0;
        const vx = 2 * a * y0;
        const correcta = complejo(ux, vx);

        let opciones = sinDuplicados([
            correcta,
            complejo(ux, -vx),
            complejo(vx, ux),
            complejo(a * x0, a * y0)
        ]);

        while (opciones.length < 4) {
            opciones.push(complejo(ux + elegir([-2, 2]), vx + elegir([-2, 2])));
            opciones = sinDuplicados(opciones);
        }

        return {
            tipo: "Analiticidad y Fórmula f'(z) = uₓ + ivₓ",
            enunciado: `Dada la función analítica f(x+iy) = ${a}(x² - y²) + i(${2 * a}xy), calcula f'(${complejo(x0, y0)}):`,
            expresion: `u(x,y) = ${a}(x² - y²),   v(x,y) = ${2 * a}xy`,
            correcta,
            opciones: mezclar(opciones)
        };
    }

    function generarLaplaceYArmonica() {
        const caso = aleatorio(1, 2);

        if (caso === 1) {
            const a = elegir([2, 3, 4, 5]);
            const correcta = `u(x, y) = ${a}x² - ${a}y² + 2x`;
            const opciones = mezclar([
                correcta,
                `u(x, y) = ${a}x² + ${a}y²`,
                `u(x, y) = x³ + y³`,
                `u(x, y) = e^(x) + e^(y)`
            ]);
            return {
                tipo: "Ecuación de Laplace (∇²u = 0)",
                enunciado: "¿Cuál de las siguientes funciones satisface la ecuación de Laplace y es armónica en ℝ²?",
                expresion: "∂²u/∂x² + ∂²u/∂y² = 0",
                correcta,
                opciones
            };
        } else {
            const k = elegir([2, 4, 6, 8]);
            const mitad = k / 2;
            const correcta = `v(x, y) = ${polinomio([[mitad, "y²"], [-mitad, "x²"]])} + C`;
            const opciones = mezclar([
                correcta,
                `v(x, y) = ${polinomio([[mitad, "x²"], [-mitad, "y²"]])} + C`,
                `v(x, y) = ${polinomio([[k, "x²"], [k, "y²"]])} + C`,
                `v(x, y) = ${polinomio([[-mitad, "y²"], [-mitad, "x²"]])} + C`
            ]);
            return {
                tipo: "Función Armónica Conjugada",
                enunciado: `Si u(x, y) = ${k}xy es la parte real de una función analítica, ¿cuál es su armónica conjugada v(x, y)?`,
                expresion: `u(x, y) = ${k}xy`,
                correcta,
                opciones
            };
        }
    }
    /* =====================================================
       VALIDACIÓN DE CADA PREGUNTA
       Una pregunta solo entra al examen si tiene 4 opciones
       distintas, la correcta aparece exactamente una vez y
       ningún texto contiene NaN, undefined o Infinity.
    ===================================================== */

    function validarPregunta(pregunta) {
        if (!pregunta || !Array.isArray(pregunta.opciones)) return false;
        if (pregunta.opciones.length !== 4) return false;

        const normalizadas = pregunta.opciones.map(normalizar);
        if (new Set(normalizadas).size !== 4) return false;

        const correcta = normalizar(pregunta.correcta);
        if (normalizadas.filter(o => o === correcta).length !== 1) return false;

        const textos = [pregunta.enunciado, pregunta.expresion, ...pregunta.opciones];
        return textos.every(t =>
            typeof t === "string" && t.trim() !== "" && !/NaN|undefined|Infinity/.test(t)
        );
    }

    function generarPreguntaValida(generador) {
        for (let intento = 0; intento < 50; intento++) {
            const pregunta = generador();
            if (validarPregunta(pregunta)) return pregunta;
        }
        throw new Error(`El generador ${generador.name} no produjo una pregunta válida.`);
    }

    const GENERADORES = [
        generarDerivadaPolinomioPunto,
        generarConceptoDerivabilidad,
        generarReglaCadenaTrascendentes,
        generarReglaCadenaTrascendentes,
        generarCauchyRiemannConstante,
        generarCauchyRiemannConstante,
        generarDerivadaDesdeUV,
        generarDerivadaDesdeUV,
        generarLaplaceYArmonica,
        generarLaplaceYArmonica
    ];

    // Acceso para las pruebas automáticas (pruebas/verificar-examenes.js).
    window.ComplexLabExamenes = window.ComplexLabExamenes || {};
    window.ComplexLabExamenes[MODULO] = {
        generadores: [...new Set(GENERADORES)],
        validarPregunta
    };

    function generarExamen() {
        nuevoIntento();
        preguntas = mezclar(GENERADORES.map(generarPreguntaValida));
        examenEvaluado = false;
        puntuacion = 0;
        renderizarExamen();
    }

    function renderizarExamen() {
        const contenedor = document.getElementById("contenedorPreguntas");
        contenedor.innerHTML = "";

        preguntas.forEach((pregunta, indice) => {
            const tarjeta = document.createElement("div");
            tarjeta.className = "tarjeta-pregunta";
            tarjeta.dataset.numero = indice;
            tarjeta.setAttribute("role", "radiogroup");
            tarjeta.setAttribute("aria-labelledby", `enunciado-${indice}`);

            const opciones = pregunta.opciones.map((opcion, idxOp) => {
                const letra = String.fromCharCode(65 + idxOp);
                return `
                    <label class="opcion-respuesta">
                        <input type="radio" name="pregunta-${indice}" value="${escaparHTML(opcion)}" aria-label="Opción ${letra}">
                        <span class="letra-opcion">${letra}</span>
                        <span class="texto-opcion">${ecuacion(opcion)}</span>
                    </label>
                `;
            }).join("");

            tarjeta.innerHTML = `
                <div>
                    <span class="numero-pregunta">${indice + 1}</span>
                    <span class="texto-pregunta" id="enunciado-${indice}">${textoConEcuaciones(pregunta.enunciado)}</span>
                </div>
                <div class="tipo-pregunta">${escaparHTML(pregunta.tipo)}</div>
                <div class="expresion-matematica">${ecuacion(pregunta.expresion)}</div>
                <div class="opciones-pregunta">${opciones}</div>
            `;
            contenedor.appendChild(tarjeta);
        });

        agregarEventosOpciones();
        actualizarProgreso();
    }

    /* Se usa "change" del radio: funciona con clic, con las
       flechas del teclado y con las teclas A–D / 1–4. */
    function agregarEventosOpciones() {
        document.querySelectorAll(".opcion-respuesta input").forEach(input => {
            input.addEventListener("change", () => {
                if (examenEvaluado) return;
                const tarjeta = input.closest(".tarjeta-pregunta");
                tarjeta.querySelectorAll(".opcion-respuesta").forEach(opcion => {
                    opcion.classList.toggle("seleccionada", opcion.querySelector("input").checked);
                });
                actualizarProgreso();
            });
        });
    }

    function actualizarProgreso() {
        let respondidas = 0;
        for (let i = 0; i < TOTAL_PREGUNTAS; i++) {
            if (document.querySelector(`input[name="pregunta-${i}"]:checked`)) respondidas++;
        }
        const porcentaje = (respondidas / TOTAL_PREGUNTAS) * 100;
        document.getElementById("contadorPregunta").textContent = `${respondidas} de ${TOTAL_PREGUNTAS} respondidas`;
        document.getElementById("barraProgreso").style.width = `${porcentaje}%`;
    }

    function evaluarExamen() {
        // Ya evaluado: el botón vuelve a mostrar la puntuación.
        if (examenEvaluado) {
            mostrarResultado();
            return;
        }
        const sinResponder = [];
        preguntas.forEach((_, i) => {
            if (!document.querySelector(`input[name="pregunta-${i}"]:checked`)) sinResponder.push(i);
        });
        if (sinResponder.length > 0) {
            alert(`Aún tienes ${sinResponder.length} pregunta(s) sin responder.`);
            // Lleva el foco a la primera pregunta sin responder.
            if (window.ExamenInterfaz) window.ExamenInterfaz.enfocarPregunta(sinResponder[0]);
            return;
        }

        puntuacion = 0;
        preguntas.forEach((pregunta, indice) => {
            const tarjeta = document.querySelector(`.tarjeta-pregunta[data-numero="${indice}"]`);
            const seleccionada = tarjeta.querySelector("input:checked");
            tarjeta.querySelectorAll(".opcion-respuesta").forEach(opcion => {
                const valor = opcion.querySelector("input").value;
                opcion.classList.remove("correcta", "incorrecta");
                if (normalizar(valor) === normalizar(pregunta.correcta)) {
                    opcion.classList.add("correcta");
                }
            });

            if (normalizar(seleccionada.value) === normalizar(pregunta.correcta)) {
                puntuacion++;
            } else {
                seleccionada.closest(".opcion-respuesta").classList.add("incorrecta");
            }
        });

        examenEvaluado = true;
        document.querySelectorAll(".opcion-respuesta input").forEach(input => input.disabled = true);
        document.getElementById("btnEvaluar").textContent = "Ver mi puntuación";
        mostrarResultado();
    }

    function mostrarResultado() {
        const modal = document.getElementById("modalResultado");
        const contenido = document.getElementById("resultadoContenido");
        const puntuacionElemento = document.getElementById("puntuacionFinal");
        const mensaje = document.getElementById("mensajeResultado");

        contenido.classList.remove("resultado-rojo", "resultado-amarillo", "resultado-verde");
        if (puntuacion < 6) {
            contenido.classList.add("resultado-rojo");
            mensaje.textContent = "Necesitas reforzar las ecuaciones de Cauchy-Riemann y reglas de derivación.";
        } else if (puntuacion <= 7) {
            contenido.classList.add("resultado-amarillo");
            mensaje.textContent = "Buen trabajo. Repasa los detalles de analiticidad y funciones armónicas.";
        } else {
            contenido.classList.add("resultado-verde");
            mensaje.textContent = "¡Excelente trabajo! Dominas la Derivación en Variable Compleja.";
        }

        puntuacionElemento.textContent = `${puntuacion}/10`;
        document.getElementById("iconoResultado").textContent =
            puntuacion < 6 ? "✗" : puntuacion <= 7 ? "!" : "✓";
        abrirModal(modal.id, cerrarResultado);
    }

    function mostrarRespuestas() {
        const resumen = document.getElementById("resumenRespuestas");
        resumen.innerHTML = "";
        preguntas.forEach((pregunta, indice) => {
            const tarjeta = document.querySelector(`.tarjeta-pregunta[data-numero="${indice}"]`);
            const seleccionada = tarjeta.querySelector("input:checked");
            const respuestaUsuario = seleccionada ? seleccionada.value : "Sin responder";
            const correcta = seleccionada && normalizar(seleccionada.value) === normalizar(pregunta.correcta);

            const bloque = document.createElement("div");
            bloque.className = correcta ? "resumen-pregunta correcta" : "resumen-pregunta incorrecta";
            bloque.innerHTML = `
                <h4>Pregunta ${indice + 1}</h4>
                <p><strong>Tipo:</strong> ${escaparHTML(pregunta.tipo)}</p>
                <p>${textoConEcuaciones(pregunta.enunciado)}</p>
                <div class="expresion-matematica">${ecuacion(pregunta.expresion)}</div>
                <p class="${correcta ? "respuesta-correcta" : "respuesta-usuario"}">Tu respuesta: ${seleccionada ? ecuacion(respuestaUsuario) : escaparHTML(respuestaUsuario)}</p>
                <p class="respuesta-correcta">Respuesta correcta: ${ecuacion(pregunta.correcta)}</p>
            `;
            resumen.appendChild(bloque);
        });
        abrirModal("modalRespuestas", regresarResultado);
    }

    function regresarResultado() {
        abrirModal("modalResultado", cerrarResultado);
    }

    /* Cierra la puntuación para revisar el examen calificado en la página. */
    function cerrarResultado() {
        cerrarModal("modalResultado");
    }

    function nuevoExamen() {
        cerrarModal("modalResultado");
        document.getElementById("btnEvaluar").textContent = "Evaluar examen";
        generarExamen();
        window.scrollTo({ top: 0, behavior: "smooth" });
        if (window.ExamenInterfaz) window.ExamenInterfaz.enfocarPregunta(0);
    }

    async function regresarDerivacion() {
        if (window.ExamenInterfaz) window.ExamenInterfaz.limpiar();
        try {
            const respuesta = await fetch((window.COMPLEXLAB_API || "") + "/api/variable-compleja/derivacion");
            const datos = await respuesta.json();
            const heroContent = document.querySelector(".hero-content");

            const cssAnterior = document.getElementById("css-dinamico");
            if (cssAnterior) cssAnterior.remove();

            const css = document.createElement("link");
            css.id = "css-dinamico";
            css.rel = "stylesheet";
            css.href = datos.cssUrl;
            document.head.appendChild(css);

            heroContent.innerHTML = datos.html;
            heroContent.querySelectorAll("script").forEach(scriptViejo => {
                const scriptNuevo = document.createElement("script");
                scriptNuevo.text = scriptViejo.text;
                document.body.appendChild(scriptNuevo);
                scriptNuevo.remove();
            });
        } catch (error) {
            console.error("Error al regresar a Derivación:", error);
        }
    }

    document.getElementById("btnEvaluar").addEventListener("click", evaluarExamen);
    document.getElementById("btnVerRespuestas").addEventListener("click", mostrarRespuestas);
    document.getElementById("btnVolverIntentar").addEventListener("click", nuevoExamen);
    document.getElementById("btnGuardarPuntuacion").addEventListener("click", guardarPuntuacion);
    document.getElementById("btnCerrarResultado").addEventListener("click", cerrarResultado);
    document.getElementById("btnCerrarRespuestas").addEventListener("click", regresarResultado);
    document.getElementById("btnRegresarResultado").addEventListener("click", regresarResultado);
    document.getElementById("btnRegresarDerivacion").addEventListener("click", regresarDerivacion);

    cargarDependencias().then(() => {
        if (window.ExamenInterfaz) window.ExamenInterfaz.preparar();
        generarExamen();
    });
})();
