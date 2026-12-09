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

    const MODULO = "integracion";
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

    function formatoPiI(coef) {
        if (coef === 0) return "0";
        if (coef === 1) return "πi";
        if (coef === -1) return "-πi";
        return `${coef}πi`;
    }

    function mcd(a, b) {
        a = Math.abs(a);
        b = Math.abs(b);
        while (b !== 0) [a, b] = [b, a % b];
        return a;
    }

    /* (num/den)·π simplificado: "3π/2", "π/4", "2π". */
    function fraccionPi(num, den) {
        const g = mcd(num, den);
        const n = num / g;
        const d = den / g;
        const coef = n === 1 ? "π" : `${n}π`;
        return d === 1 ? coef : `${coef}/${d}`;
    }

    function generarIntegralContornoBasica() {
        const k = elegir([-4, -3, -2, 2, 3, 4, 5]);
        const n = elegir([1, 2, 3]);
        const z0 = elegir([1, 2, 3]);

        const correcta = n === 1 ? formatoPiI(2 * k) : "0";
        const opciones = mezclar([
            correcta,
            n === 1 ? "0" : formatoPiI(2 * k),
            formatoPiI(k),
            formatoPiI(-2 * k)
        ]);

        const denom = n === 1 ? `(z - ${z0})` : `(z - ${z0})^${n}`;

        return {
            tipo: "Bases de Integración Compleja",
            enunciado: `Evalúa la integral sobre el contorno cerrado positivo C: |z - ${z0}| = 1:`,
            expresion: `∮_C [ ${k} / ${denom} ] dz`,
            correcta,
            opciones
        };
    }

    function generarAcotacionML() {
        const R = elegir([2, 3, 4]);
        const k = elegir([4, 6, 8, 12]);
        // M = k/R², L = πR  ⇒  ML = kπ/R (fracción simplificada)
        const correcta = fraccionPi(k, R);
        let opciones = sinDuplicados([
            correcta,
            fraccionPi(k * R, 1),       // usar M = k·R
            fraccionPi(k, R * R),       // olvidar multiplicar por L
            fraccionPi(2 * k, R)        // usar L = 2πR (circunferencia completa)
        ]);

        while (opciones.length < 4) {
            opciones.push(`${aleatorio(2, 9)}π`);
            opciones = sinDuplicados(opciones);
        }

        return {
            tipo: "Acotación por Desigualdad ML",
            enunciado: `Halla la cota superior ML para |∫_C (${k} / z²) dz| donde C es la semicircunferencia superior |z| = ${R}:`,
            expresion: `|∫_C f(z) dz| ≤ M · L   (L = πR)`,
            correcta,
            opciones: mezclar(opciones)
        };
    }

    function generarCauchyGoursatFuera() {
        const R = elegir([1, 2, 3]);
        const polo = R + elegir([2, 3, 4]);

        const correcta = "0";
        const opciones = mezclar([
            "0",
            formatoPiI(2),
            formatoPiI(2 * polo),
            formatoPiI(-2)
        ]);

        return {
            tipo: "Teorema de Cauchy-Goursat",
            enunciado: `Evalúa la integral cerrada sobre C: |z| = ${R} (sentido antihorario):`,
            expresion: `∮_C [ e^z / (z - ${polo}) ] dz`,
            correcta,
            opciones
        };
    }
    function generarFormulaCauchySimple() {
        const a = elegir([-3, -2, 2, 3]);
        const b = elegir([-4, -1, 1, 4]);
        const z0 = elegir([-2, -1, 1, 2]);

        const fz0 = a * z0 + b;
        // Si f(z₀) = 0 la respuesta sería 0 y se confundiría con el distractor "0".
        if (fz0 === 0) return generarFormulaCauchySimple();
        const correcta = formatoPiI(2 * fz0);

        let opciones = sinDuplicados([
            correcta,
            formatoPiI(fz0),
            formatoPiI(-2 * fz0),
            "0"
        ]);

        while (opciones.length < 4) {
            opciones.push(formatoPiI(2 * (fz0 + elegir([-2, 2, 3]))));
            opciones = sinDuplicados(opciones);
        }

        const signoB = b >= 0 ? `+ ${b}` : `- ${Math.abs(b)}`;
        const factorDen = z0 >= 0 ? `(z - ${z0})` : `(z + ${Math.abs(z0)})`;

        return {
            tipo: "Fórmula Integral de Cauchy",
            enunciado: "Aplica la Fórmula Integral de Cauchy sobre el círculo C: |z| = 3 (antihorario):",
            expresion: `∮_C [ (${a}z ${signoB}) / ${factorDen} ] dz`,
            correcta,
            opciones: mezclar(opciones)
        };
    }

    function generarFormulaCauchyDerivada() {
        const m = elegir([2, 3, 4]);
        const z0 = elegir([-1, 1, 2]);

        const fPrima = m * Math.pow(z0, m - 1);
        const correcta = formatoPiI(2 * fPrima);

        let opciones = sinDuplicados([
            correcta,
            formatoPiI(2 * Math.pow(z0, m)),
            formatoPiI(fPrima),
            "0"
        ]);

        while (opciones.length < 4) {
            opciones.push(formatoPiI(2 * (fPrima + elegir([-3, 3, 4]))));
            opciones = sinDuplicados(opciones);
        }

        const factorDen = z0 >= 0 ? `(z - ${z0})²` : `(z + ${Math.abs(z0)})²`;

        return {
            tipo: "Fórmula de Cauchy para Derivadas",
            enunciado: "Evalúa la integral sobre C: |z| = 3 utilizando derivadas de orden superior:",
            expresion: `∮_C [ z^${m} / ${factorDen} ] dz`,
            correcta,
            opciones: mezclar(opciones)
        };
    }

    function generarCalculoResiduo() {
        const caso = aleatorio(1, 2);

        if (caso === 1) {
            /*
             * f(z) = (az + b) / [(z - p1)(z - p2)],  Res(f, p1) = (a·p1 + b) / (p1 - p2).
             * Se elige primero el residuo (entero) y se despeja b.
             * Antes b = -a·p2, el numerador se cancelaba con (z - p2)
             * y la función quedaba a/(z - p1): no había dos polos.
             * Con res ≠ a el numerador nunca se anula en p2.
             */
            const p1 = elegir([1, 2, 3]);
            const p2 = elegir([-2, -1]);
            const a = elegir([2, 3, 4]);
            const d = p1 - p2;
            const res = elegir([-3, -2, -1, 1, 2, 3, 4, 5].filter(r => r !== a));
            const b = res * d - a * p1;

            const correcta = `${res}`;
            let opciones = sinDuplicados([
                correcta,
                `${-res}`,                 // signo invertido
                `${a * p1 + b}`,           // olvidar dividir entre (p1 - p2)
                `${(a * p2 + b) / (p2 - p1)}`  // residuo en el otro polo
            ]).filter(o => Number.isInteger(Number(o)));

            while (opciones.length < 4) {
                opciones.push(`${aleatorio(-6, 8)}`);
                opciones = sinDuplicados(opciones);
            }

            const numerador = b === 0 ? `${a}z` : `${a}z ${b > 0 ? "+" : "-"} ${Math.abs(b)}`;
            return {
                tipo: "Cálculo de Residuos (Polo Simple)",
                enunciado: `Calcula el residuo Res(f, ${p1}) de la siguiente función:`,
                expresion: `f(z) = (${numerador}) / [(z - ${p1})(z + ${Math.abs(p2)})]`,
                correcta,
                opciones: mezclar(opciones)
            };
        } else {
            const k = elegir([2, 3, 4, 5]);
            // e^(k/z) = 1 + k/z + k²/(2!z²) + …  ⇒  coeficiente de 1/z = k
            const correcta = `${k}`;
            const opciones = mezclar(sinDuplicados([
                correcta,
                "0",            // creer que es analítica
                "1",            // tomar el término constante
                `${k * k}`      // tomar k² del siguiente término
            ]));
            return {
                tipo: "Singularidad Esencial y Serie de Laurent",
                enunciado: "A partir del desarrollo de Laurent alrededor de z₀ = 0, obtén Res(f, 0):",
                expresion: `f(z) = e^(${k}/z)`,
                correcta,
                opciones
            };
        }
    }

    function generarTeoremaResiduoDosPolos() {
        const a = elegir([3, 6, 9, 12]);
        const correcta = formatoPiI(2 * a);

        let opciones = sinDuplicados([
            correcta,
            "0",
            formatoPiI(a),
            formatoPiI(-2 * a)
        ]);

        while (opciones.length < 4) {
            opciones.push(formatoPiI(2 * (a + elegir([-2, 2, 3]))));
            opciones = sinDuplicados(opciones);
        }

        return {
            tipo: "Teorema del Residuo de Cauchy",
            enunciado: "Evalúa la integral sobre el contorno cerrado positivo C: |z| = 4 (contiene ambos polos):",
            expresion: `∮_C [ ${a}z / ((z - 1)(z + 2)) ] dz`,
            correcta,
            opciones: mezclar(opciones)
        };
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
        generarIntegralContornoBasica,
        generarAcotacionML,
        generarCauchyGoursatFuera,
        generarFormulaCauchySimple,
        generarFormulaCauchySimple,
        generarFormulaCauchyDerivada,
        generarFormulaCauchyDerivada,
        generarCalculoResiduo,
        generarCalculoResiduo,
        generarTeoremaResiduoDosPolos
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
            mensaje.textContent = "Necesitas repasar la Fórmula Integral de Cauchy y el cálculo de residuos.";
        } else if (puntuacion <= 7) {
            contenido.classList.add("resultado-amarillo");
            mensaje.textContent = "Buen trabajo. Revisa los polos interiores y el orden de derivación.";
        } else {
            contenido.classList.add("resultado-verde");
            mensaje.textContent = "¡Excelente trabajo! Dominas la Integración Compleja y el Teorema del Residuo.";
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

    async function regresarIntegracion() {
        if (window.ExamenInterfaz) window.ExamenInterfaz.limpiar();
        try {
            const respuesta = await fetch((window.COMPLEXLAB_API || "") + "/api/variable-compleja/integracion");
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
            console.error("Error al regresar a Integración:", error);
        }
    }

    document.getElementById("btnEvaluar").addEventListener("click", evaluarExamen);
    document.getElementById("btnVerRespuestas").addEventListener("click", mostrarRespuestas);
    document.getElementById("btnVolverIntentar").addEventListener("click", nuevoExamen);
    document.getElementById("btnGuardarPuntuacion").addEventListener("click", guardarPuntuacion);
    document.getElementById("btnCerrarResultado").addEventListener("click", cerrarResultado);
    document.getElementById("btnCerrarRespuestas").addEventListener("click", regresarResultado);
    document.getElementById("btnRegresarResultado").addEventListener("click", regresarResultado);
    document.getElementById("btnRegresarIntegracion").addEventListener("click", regresarIntegracion);

    cargarDependencias().then(() => {
        if (window.ExamenInterfaz) window.ExamenInterfaz.preparar();
        generarExamen();
    });
})();
