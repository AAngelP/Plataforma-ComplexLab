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


    /* =====================================================
       CONFIGURACIÓN
    ===================================================== */

    const TOTAL_PREGUNTAS = 10;

    let preguntas = [];

    let examenEvaluado = false;

    let puntuacion = 0;

    /* =====================================================
       INTENTO ACTUAL
       Cada examen generado recibe un intentoId (UUID) para que
       el servidor lo guarde una sola vez en Mi progreso.
    ===================================================== */

    const MODULO = "algebra";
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




    /* =====================================================
       UTILIDADES
    ===================================================== */

    function aleatorio(min, max) {

        return Math.floor(
            Math.random() * (max - min + 1)
        ) + min;
    }


    function elegir(arreglo) {

        return arreglo[
            aleatorio(0, arreglo.length - 1)
        ];
    }


    function mezclar(arreglo) {

        return arreglo
            .map(valor => ({
                valor: valor,
                orden: Math.random()
            }))
            .sort((a, b) => a.orden - b.orden)
            .map(elemento => elemento.valor);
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

        return String(texto)
            .replace(/\s+/g, "")
            .replace(/−/g, "-");
    }


    /* =====================================================
       FORMATO DE NÚMERO COMPLEJO
    ===================================================== */

 function complejo(a, b) {

    // Convertimos a string para poder analizar sus caracteres de forma segura
    let strA = String(a);
    let strB = String(b);

    if (strA === "0" && strB === "0") {
        return "0";
    }

    if (strB === "0") {
        return strA;
    }

    if (strA === "0") {
        if (strB === "1") return "i";
        if (strB === "-1") return "-i";
        return `${strB}i`;
    }

    // Detectamos el signo analizando si la cadena empieza con "-"
    const esNegativo = strB.startsWith("-");
    const signo = esNegativo ? "-" : "+";

    // Obtenemos el valor absoluto quitando el signo "-" si lo tiene
    const valor = esNegativo ? strB.substring(1) : strB;

    // Evaluamos si el valor de la parte imaginaria es 1
    const parteImaginaria = valor === "1" ? "i" : `${valor}i`;

    return `${strA} ${signo} ${parteImaginaria}`;
}



    /* =====================================================
       ÁNGULOS
       
       Internamente:
       
       k = múltiplos de π/12

       π/6  = 2
       π/4  = 3
       π/3  = 4
       π/2  = 6
       π    = 12
    ===================================================== */

    function normalizarAngulo(k) {

        k %= 24;

        if (k < 0) {
            k += 24;
        }

        return k;
    }


    function mcd(a, b) {

        a = Math.abs(a);
        b = Math.abs(b);

        while (b !== 0) {

            const temporal = b;

            b = a % b;

            a = temporal;
        }

        return a;
    }


    function formatoAngulo(k) {

        k = normalizarAngulo(k);

        if (k === 0) {
            return "0";
        }

        const divisor =
            mcd(k, 12);

        const numerador =
            k / divisor;

        const denominador =
            12 / divisor;

        if (denominador === 1) {

            if (numerador === 1) {
                return "π";
            }

            return `${numerador}π`;
        }

        if (numerador === 1) {

            return `π/${denominador}`;
        }

        return `${numerador}π/${denominador}`;
    }


    /* =====================================================
       ÁNGULOS EXACTOS UTILIZADOS
    ===================================================== */

    const ANGULOS = [

        0,      // 0
        2,      // π/6
        3,      // π/4
        4,      // π/3
        6,      // π/2
        8,      // 2π/3
        9,      // 3π/4
        10,     // 5π/6
        12,     // π
        14,     // 7π/6
        15,     // 5π/4
        16,     // 4π/3
        18,     // 3π/2
        20,     // 5π/3
        21,     // 7π/4
        22      // 11π/6

    ];


    /* =====================================================
       FORMA POLAR

       re^(iθ)
    ===================================================== */

    function polar(r, k) {

        return `${r}e^(i${formatoAngulo(k)})`;
    }


    /* =====================================================
       COORDENADAS EXACTAS PARA RADIO 2

       Esto evita resultados decimales.

       Por ejemplo:

       2 cis(π/6)
       =
       √3 + i
    ===================================================== */

    const COORDENADAS_RADIO_2 = {

        0:  ["2", "0"],

        2:  ["√3", "1"],

        3:  ["√2", "√2"],

        4:  ["1", "√3"],

        6:  ["0", "2"],

        8:  ["-1", "√3"],

        9:  ["-√2", "√2"],

        10: ["-√3", "1"],

        12: ["-2", "0"],

        14: ["-√3", "-1"],

        15: ["-√2", "-√2"],

        16: ["-1", "-√3"],

        18: ["0", "-2"],

        20: ["1", "-√3"],

        21: ["√2", "-√2"],

        22: ["√3", "-1"]

    };


    function escalarRadical(valor, factor) {

        if (valor === "0") {
            return "0";
        }

        if (factor === 1) {
            return valor;
        }

        /*
         * Valores enteros ("1", "-1", "2", "-2"): se multiplican.
         * Antes se concatenaban, y con radio 4 los ángulos
         * 0, π/2, π y 3π/2 daban "22" en lugar de "4".
         */
        if (/^-?\d+$/.test(valor)) {
            return String(Number(valor) * factor);
        }

        if (valor.startsWith("-")) {

            return `-${factor}${valor.substring(1)}`;
        }

        return `${factor}${valor}`;
    }


    function coordenadasPolar(r, k) {

        k = normalizarAngulo(k);

        /*
         * Radio 2:
         *
         * factor = 1
         *
         * Radio 4:
         *
         * factor = 2
         */

        const factor = r / 2;

        const base =
            COORDENADAS_RADIO_2[k];

        return {

            a: escalarRadical(
                base[0],
                factor
            ),

            b: escalarRadical(
                base[1],
                factor
            )
        };
    }


    function rectangularDesdePolar(r, k) {

        const coordenadas =
            coordenadasPolar(r, k);

        return complejo(
            coordenadas.a,
            coordenadas.b
        );
    }


    /* =====================================================
       PREGUNTA 1/2
       SUMA DE COMPLEJOS
    ===================================================== */

    function generarSuma() {

        let a;
        let b;
        let c;
        let d;

        let resultadoA;
        let resultadoB;

        let opciones;


        do {

            a = aleatorio(-8, 8);
            b = aleatorio(-8, 8);

            c = aleatorio(-8, 8);
            d = aleatorio(-8, 8);

            // Ningún sumando puede ser 0 + 0i.
            if ((a === 0 && b === 0) || (c === 0 && d === 0)) {
                opciones = [];
                continue;
            }

            resultadoA =
                a + c;

            resultadoB =
                b + d;


            const correcta =
                complejo(
                    resultadoA,
                    resultadoB
                );


            opciones = [

                correcta,

                complejo(
                    a - c,
                    b + d
                ),

                complejo(
                    a + c,
                    b - d
                ),

                complejo(
                    a - c,
                    b - d
                )

            ];

            opciones =
                sinDuplicados(opciones);

        } while (opciones.length < 4);


        const correcta =
            complejo(
                resultadoA,
                resultadoB
            );


        return {

            tipo: "Suma de números complejos",

            enunciado:
                "Calcula la siguiente suma:",

            expresion:
                `(${complejo(a, b)}) + (${complejo(c, d)})`,

            correcta: correcta,

            opciones:
                mezclar(opciones)

        };
    }


    /* =====================================================
       MULTIPLICACIÓN RECTANGULAR
    ===================================================== */

    function generarMultiplicacionRectangular() {

        let a;
        let b;
        let c;
        let d;

        let correcta;
        let opciones;


        do {

            a = aleatorio(-5, 5);
            b = aleatorio(-5, 5);

            c = aleatorio(-5, 5);
            d = aleatorio(-5, 5);

            // Ningún factor puede ser 0 + 0i.
            if ((a === 0 && b === 0) || (c === 0 && d === 0)) {
                opciones = [];
                continue;
            }

            const real =
                a * c - b * d;

            const imaginaria =
                a * d + b * c;


            correcta =
                complejo(
                    real,
                    imaginaria
                );


            opciones = [

                correcta,

                /*
                 * Error frecuente:
                 * cambiar el signo de la parte real
                 */
                complejo(
                    a * c + b * d,
                    imaginaria
                ),

                /*
                 * Error frecuente:
                 * error de signo en la parte imaginaria
                 */
                complejo(
                    real,
                    a * d - b * c
                ),

                /*
                 * Error frecuente:
                 * sumar ambas partes
                 */
                complejo(
                    a * c + b * d,
                    a * d - b * c
                )

            ];

            opciones =
                sinDuplicados(opciones);

        } while (opciones.length < 4);


        return {

            tipo:
                "Multiplicación rectangular",

            enunciado:
                "Multiplica los siguientes números complejos:",

            expresion:
                `(${complejo(a, b)})(${complejo(c, d)})`,

            correcta: correcta,

            opciones:
                mezclar(opciones)

        };
    }


    /* =====================================================
       MULTIPLICACIÓN POLAR
    ===================================================== */

    function generarMultiplicacionPolar() {

        const r1 =
            elegir([2, 4]);

        const r2 =
            elegir([2, 4]);

        const k1 =
            elegir(ANGULOS);

        const k2 =
            elegir(ANGULOS);


        const radioCorrecto =
            r1 * r2;

        const anguloCorrecto =
            normalizarAngulo(
                k1 + k2
            );


        const correcta =
            polar(
                radioCorrecto,
                anguloCorrecto
            );


        let opciones = [

            correcta,

            /*
             * Error: sumar módulos
             */
            polar(
                r1 + r2,
                anguloCorrecto
            ),

            /*
             * Error: restar argumentos
             */
            polar(
                radioCorrecto,
                normalizarAngulo(k1 - k2)
            ),

            /*
             * Error: no elevar correctamente
             * el módulo del resultado
             */
            polar(
                r1,
                anguloCorrecto
            )

        ];


        opciones =
            sinDuplicados(opciones);


        /*
         * En caso de coincidencia,
         * generamos distractores nuevos.
         */

        while (opciones.length < 4) {

            const nuevoRadio =
                radioCorrecto +
                elegir([-4, -2, 2, 4]);

            const nuevoAngulo =
                normalizarAngulo(
                    anguloCorrecto +
                    elegir([2, 3, 4, 6])
                );

            opciones.push(
                polar(
                    Math.max(1, nuevoRadio),
                    nuevoAngulo
                )
            );

            opciones =
                sinDuplicados(opciones);
        }


        return {

            tipo:
                "Multiplicación en forma polar",

            enunciado:
                "Multiplica utilizando la forma polar:",

            expresion:
                `(${polar(r1, k1)})(${polar(r2, k2)})`,

            correcta: correcta,

            opciones:
                mezclar(opciones)

        };
    }


    /* =====================================================
       POLAR → RECTANGULAR
    ===================================================== */

    function generarPolarRectangular() {

        const r =
            elegir([2, 4]);

        const k =
            elegir(ANGULOS);


        const coordenadas =
            coordenadasPolar(r, k);


        const correcta =
            complejo(
                coordenadas.a,
                coordenadas.b
            );


        let opciones = [

            correcta,

            /*
             * Error de cuadrante:
             * cambia el signo imaginario.
             */
            complejo(
                coordenadas.a,
                cambiarSignoExacto(
                    coordenadas.b
                )
            ),

            /*
             * Error de signo real.
             */
            complejo(
                cambiarSignoExacto(
                    coordenadas.a
                ),
                coordenadas.b
            ),

            /*
             * Confundir módulo con componentes.
             */
            complejo(
                r,
                r
            )

        ];


        opciones =
            sinDuplicados(opciones);


        while (opciones.length < 4) {

            const otroK =
                elegir(
                    ANGULOS.filter(
                        angulo => angulo !== k
                    )
                );

            opciones.push(
                rectangularDesdePolar(
                    r,
                    otroK
                )
            );

            opciones =
                sinDuplicados(opciones);
        }


        return {

            tipo:
                "Conversión polar → rectangular",

            enunciado:
                "Convierte el siguiente número complejo a forma rectangular:",

            expresion:
                polar(r, k),

            correcta: correcta,

            opciones:
                mezclar(opciones)

        };
    }


    function cambiarSignoExacto(valor) {

        if (valor === "0") {
            return "0";
        }

        if (valor.startsWith("-")) {
            return valor.substring(1);
        }

        return `-${valor}`;
    }


    /* =====================================================
       RECTANGULAR → POLAR
    ===================================================== */

    function generarRectangularPolar() {

        const r =
            elegir([2, 4]);

        const k =
            elegir(ANGULOS);


        const rectangular =
            rectangularDesdePolar(
                r,
                k
            );


        const correcta =
            polar(
                r,
                k
            );


        let opciones = [

            correcta,

            /*
             * Error de módulo.
             */
            polar(
                r / 2,
                k
            ),

            /*
             * Error de cuadrante.
             */
            polar(
                r,
                normalizarAngulo(-k)
            ),

            /*
             * Error de ángulo.
             */
            polar(
                r,
                normalizarAngulo(k + 12)
            )

        ];


        opciones =
            sinDuplicados(opciones);


        while (opciones.length < 4) {

            const otroK =
                elegir(
                    ANGULOS.filter(
                        angulo => angulo !== k
                    )
                );

            opciones.push(
                polar(
                    r,
                    otroK
                )
            );

            opciones =
                sinDuplicados(opciones);
        }


        return {

            tipo:
                "Conversión rectangular → polar",

            enunciado:
                "Convierte el siguiente número complejo a forma polar:",

            expresion:
                `z = ${rectangular}`,

            correcta: correcta,

            opciones:
                mezclar(opciones)

        };
    }


    /* =====================================================
       DE MOIVRE
       
       (re^(iθ))^n =
       r^n e^(inθ)
    ===================================================== */

    function generarDeMoivre() {

        const r =
            elegir([2, 4]);

        const k =
            elegir([
                2, 3, 4,
                6, 8, 9,
                10, 12
            ]);

        const n =
            elegir([2, 3, 4]);


        const radioCorrecto =
            Math.pow(r, n);

        const anguloCorrecto =
            normalizarAngulo(
                k * n
            );


        const correcta =
            polar(
                radioCorrecto,
                anguloCorrecto
            );


        let opciones = [

            correcta,

            /*
             * Error: no elevar el módulo.
             */
            polar(
                r,
                anguloCorrecto
            ),

            /*
             * Error: no multiplicar el argumento.
             */
            polar(
                radioCorrecto,
                k
            ),

            /*
             * Error combinado.
             */
            polar(
                Math.pow(r, n - 1),
                normalizarAngulo(k * (n - 1))
            )

        ];


        opciones =
            sinDuplicados(opciones);


        while (opciones.length < 4) {

            opciones.push(

                polar(
                    radioCorrecto,
                    normalizarAngulo(
                        anguloCorrecto +
                        elegir([2, 3, 4, 6])
                    )
                )

            );

            opciones =
                sinDuplicados(opciones);
        }


        return {

            tipo:
                "Teorema de De Moivre",

            enunciado:
                "Aplica el teorema de De Moivre para calcular:",

            expresion:
                `(${polar(r, k)})^${n}`,

            correcta: correcta,

            opciones:
                mezclar(opciones)

        };
    }


    /* =====================================================
       VALIDACIÓN DE CADA PREGUNTA
       Una pregunta solo entra al examen si:
       - tiene exactamente 4 opciones distintas,
       - la respuesta correcta aparece exactamente una vez,
       - ningún texto contiene NaN, undefined o Infinity.
       Si un generador produce algo inválido, se genera otra.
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
            typeof t === "string" &&
            t.trim() !== "" &&
            !/NaN|undefined|Infinity/.test(t)
        );
    }


    function generarPreguntaValida(generador) {

        for (let intento = 0; intento < 50; intento++) {
            const pregunta = generador();
            if (validarPregunta(pregunta)) return pregunta;
        }

        throw new Error(`El generador ${generador.name} no produjo una pregunta válida.`);
    }


    /* =====================================================
       GENERAR EXAMEN
       
       Importante:
       No se seleccionan 10 preguntas completamente
       al azar de un solo arreglo.

       Se garantiza que estén representados
       todos los temas.
    ===================================================== */

    const GENERADORES = [

        generarSuma,
        generarSuma,

        generarMultiplicacionRectangular,
        generarMultiplicacionRectangular,

        generarMultiplicacionPolar,
        generarMultiplicacionPolar,

        generarPolarRectangular,

        generarRectangularPolar,

        generarDeMoivre,
        generarDeMoivre

    ];


    // Acceso para las pruebas automáticas (pruebas/verificar-examenes.js).
    window.ComplexLabExamenes = window.ComplexLabExamenes || {};
    window.ComplexLabExamenes[MODULO] = {
        generadores: [...new Set(GENERADORES)],
        validarPregunta
    };


    function generarExamen() {
        nuevoIntento();

        /*
         * Una pregunta válida por cada posición temática;
         * después se mezcla el orden.
         */

        preguntas = mezclar(
            GENERADORES.map(generarPreguntaValida)
        );

        examenEvaluado = false;

        puntuacion = 0;

        renderizarExamen();
    }


    /* =====================================================
       RENDERIZAR
    ===================================================== */

    function renderizarExamen() {

        const contenedor =
            document.getElementById(
                "contenedorPreguntas"
            );


        contenedor.innerHTML = "";


        preguntas.forEach(
            (pregunta, indice) => {

                const tarjeta =
                    document.createElement("div");


                tarjeta.className =
                    "tarjeta-pregunta";


                tarjeta.dataset.numero =
                    indice;

                tarjeta.setAttribute("role", "radiogroup");
                tarjeta.setAttribute("aria-labelledby", `enunciado-${indice}`);


                const opciones =
                    pregunta.opciones
                        .map(
                            (opcion, indiceOpcion) => {

                                const letra =
                                    String.fromCharCode(
                                        65 + indiceOpcion
                                    );


                                return `

                                    <label
                                        class="opcion-respuesta"
                                    >

                                        <input
                                            type="radio"
                                            name="pregunta-${indice}"
                                            value="${escaparHTML(opcion)}"
                                            aria-label="Opción ${letra}"
                                        >

                                        <span class="letra-opcion">
                                            ${letra}
                                        </span>

                                        <span class="texto-opcion">${ecuacion(opcion)}</span>

                                    </label>

                                `;
                            }
                        )
                        .join("");


                tarjeta.innerHTML = `

                    <div>

                        <span
                            class="numero-pregunta"
                        >
                            ${indice + 1}
                        </span>

                        <span
                            class="texto-pregunta"
                            id="enunciado-${indice}"
                        >
                            ${textoConEcuaciones(pregunta.enunciado)}
                        </span>

                    </div>

                    <div class="tipo-pregunta">

                        ${pregunta.tipo}

                    </div>

                    <div
                        class="expresion-matematica"
                    >

                        ${ecuacion(pregunta.expresion)}

                    </div>

                    <div
                        class="opciones-pregunta"
                    >

                        ${opciones}

                    </div>

                `;


                contenedor.appendChild(
                    tarjeta
                );
            }
        );


        agregarEventosOpciones();

        actualizarProgreso();
    }


    /* =====================================================
       EVENTOS DE OPCIONES
       Se usa "change" del radio: funciona con clic, con las
       flechas del teclado y con las teclas A–D / 1–4.
    ===================================================== */

    function agregarEventosOpciones() {

        document
            .querySelectorAll(".opcion-respuesta input")
            .forEach(input => {

                input.addEventListener("change", () => {

                    if (examenEvaluado) {
                        return;
                    }

                    const tarjeta =
                        input.closest(".tarjeta-pregunta");

                    tarjeta
                        .querySelectorAll(".opcion-respuesta")
                        .forEach(opcion => {
                            opcion.classList.toggle(
                                "seleccionada",
                                opcion.querySelector("input").checked
                            );
                        });

                    actualizarProgreso();
                });
            });
    }


    /* =====================================================
       PROGRESO
    ===================================================== */

    function actualizarProgreso() {

        let respondidas = 0;


        for (
            let i = 0;
            i < TOTAL_PREGUNTAS;
            i++
        ) {

            const respuesta =
                document.querySelector(
                    `input[name="pregunta-${i}"]:checked`
                );


            if (respuesta) {
                respondidas++;
            }
        }


        const porcentaje =
            (respondidas /
                TOTAL_PREGUNTAS) *
            100;


        document.getElementById(
            "contadorPregunta"
        ).textContent =
            `${respondidas} de ${TOTAL_PREGUNTAS} respondidas`;


        document.getElementById(
            "barraProgreso"
        ).style.width =
            `${porcentaje}%`;
    }


    /* =====================================================
       EVALUACIÓN
    ===================================================== */

    function evaluarExamen() {

        /*
         * Ya evaluado: el botón vuelve a mostrar la puntuación.
         */

        if (examenEvaluado) {
            mostrarResultado();
            return;
        }


        /*
         * No permitimos evaluar si faltan preguntas.
         */

        const sinResponder = [];


        preguntas.forEach(
            (pregunta, indice) => {

                const seleccionada =
                    document.querySelector(
                        `input[name="pregunta-${indice}"]:checked`
                    );


                if (!seleccionada) {
                    sinResponder.push(indice);
                }
            }
        );


        if (sinResponder.length > 0) {

            alert(
                `Aún tienes ${sinResponder.length} pregunta(s) sin responder.`
            );

            // Lleva el foco a la primera pregunta sin responder.
            if (window.ExamenInterfaz) {
                window.ExamenInterfaz.enfocarPregunta(sinResponder[0]);
            }

            return;
        }


        puntuacion = 0;


        preguntas.forEach(
            (pregunta, indice) => {

                const tarjeta =
                    document.querySelector(
                        `.tarjeta-pregunta[data-numero="${indice}"]`
                    );


                const seleccionada =
                    tarjeta.querySelector(
                        "input:checked"
                    );


                const opciones =
                    tarjeta.querySelectorAll(
                        ".opcion-respuesta"
                    );


                opciones.forEach(
                    opcion => {

                        const input =
                            opcion.querySelector(
                                "input"
                            );


                        const valor =
                            input.value;


                        opcion.classList.remove(
                            "correcta",
                            "incorrecta"
                        );


                        /*
                         * Siempre marcamos
                         * la correcta en verde.
                         */

                        if (
                            normalizar(valor) ===
                            normalizar(
                                pregunta.correcta
                            )
                        ) {

                            opcion.classList.add(
                                "correcta"
                            );
                        }

                    }
                );


                const respuestaUsuario =
                    seleccionada.value;


                if (
                    normalizar(
                        respuestaUsuario
                    ) ===
                    normalizar(
                        pregunta.correcta
                    )
                ) {

                    puntuacion++;

                } else {

                    const opcionIncorrecta =
                        seleccionada.closest(
                            ".opcion-respuesta"
                        );


                    opcionIncorrecta.classList.add(
                        "incorrecta"
                    );
                }

            }
        );


        examenEvaluado =
            true;


        /*
         * Deshabilitamos las respuestas.
         */

        document
            .querySelectorAll(
                ".opcion-respuesta input"
            )
            .forEach(
                input => {
                    input.disabled = true;
                }
            );


        document.getElementById("btnEvaluar").textContent =
            "Ver mi puntuación";


        mostrarResultado();
    }


    /* =====================================================
       RESULTADO
    ===================================================== */

    function mostrarResultado() {

        const modal =
            document.getElementById(
                "modalResultado"
            );


        const contenido =
            document.getElementById(
                "resultadoContenido"
            );


        const puntuacionElemento =
            document.getElementById(
                "puntuacionFinal"
            );


        const mensaje =
            document.getElementById(
                "mensajeResultado"
            );


        contenido.classList.remove(
            "resultado-rojo",
            "resultado-amarillo",
            "resultado-verde"
        );


        /*
         * Menor que 6:
         * rojo
         */

        if (puntuacion < 6) {

            contenido.classList.add(
                "resultado-rojo"
            );


            mensaje.textContent =
                "Necesitas reforzar algunos conceptos. ¡Sigue practicando!";

        }

        /*
         * 6 o 7:
         * amarillo
         */

        else if (puntuacion <= 7) {

            contenido.classList.add(
                "resultado-amarillo"
            );


            mensaje.textContent =
                "Buen trabajo. Aún puedes mejorar tu dominio del tema.";

        }

        /*
         * 8, 9 o 10:
         * verde
         */

        else {

            contenido.classList.add(
                "resultado-verde"
            );


            mensaje.textContent =
                "¡Excelente trabajo! Tienes un buen dominio del Álgebra Compleja.";

        }


        puntuacionElemento.textContent =
            `${puntuacion}/10`;


        document.getElementById("iconoResultado").textContent =
            puntuacion < 6 ? "✗" : puntuacion <= 7 ? "!" : "✓";


        abrirModal(
            modal.id,
            cerrarResultado
        );
    }


    /* =====================================================
       VER RESPUESTAS
    ===================================================== */

    function mostrarRespuestas() {

        const resumen =
            document.getElementById(
                "resumenRespuestas"
            );


        resumen.innerHTML = "";


        preguntas.forEach(
            (pregunta, indice) => {

                const tarjeta =
                    document.querySelector(
                        `.tarjeta-pregunta[data-numero="${indice}"]`
                    );


                const seleccionada =
                    tarjeta.querySelector(
                        "input:checked"
                    );


                const respuestaUsuario =
                    seleccionada
                        ? seleccionada.value
                        : "Sin responder";


                const correcta =
                    seleccionada &&
                    normalizar(
                        seleccionada.value
                    ) ===
                    normalizar(
                        pregunta.correcta
                    );


                const bloque =
                    document.createElement(
                        "div"
                    );


                bloque.className =
                    correcta
                        ? "resumen-pregunta correcta"
                        : "resumen-pregunta incorrecta";


                bloque.innerHTML = `

                    <h4>
                        Pregunta ${indice + 1}
                    </h4>

                    <p>
                        <strong>
                            Tipo:
                        </strong>

                        ${escaparHTML(
                            pregunta.tipo
                        )}
                    </p>

                    <p>
                        ${textoConEcuaciones(pregunta.enunciado)}
                    </p>

                    <div
                        class="expresion-matematica"
                    >
                        ${ecuacion(pregunta.expresion)}
                    </div>

                    <p
                        class="${
                            correcta
                                ? "respuesta-correcta"
                                : "respuesta-usuario"
                        }"
                    >

                        Tu respuesta:

                        ${seleccionada ? ecuacion(respuestaUsuario) : escaparHTML(respuestaUsuario)}

                    </p>

                    <p
                        class="respuesta-correcta"
                    >

                        Respuesta correcta:

                        ${ecuacion(pregunta.correcta)}

                    </p>

                `;


                resumen.appendChild(
                    bloque
                );
            }
        );


        abrirModal(
            "modalRespuestas",
            regresarResultado
        );
    }


    /* =====================================================
       VOLVER A PUNTUACIÓN
    ===================================================== */

    function regresarResultado() {

        abrirModal(
            "modalResultado",
            cerrarResultado
        );
    }


    /* =====================================================
       CERRAR PUNTUACIÓN
       Permite revisar en la página el examen calificado.
    ===================================================== */

    function cerrarResultado() {

        cerrarModal("modalResultado");
    }


    /* =====================================================
       NUEVO EXAMEN
    ===================================================== */

    function nuevoExamen() {

        cerrarModal("modalResultado");


        document.getElementById("btnEvaluar").textContent =
            "Evaluar examen";


        generarExamen();


        window.scrollTo({

            top: 0,

            behavior: "smooth"

        });


        if (window.ExamenInterfaz) {
            window.ExamenInterfaz.enfocarPregunta(0);
        }
    }


    /* =====================================================
       REGRESAR A ÁLGEBRA
    ===================================================== */

    async function regresarAlgebra() {

        if (window.ExamenInterfaz) {
            window.ExamenInterfaz.limpiar();
        }

        try {

            const respuesta =
                await fetch(
                    (window.COMPLEXLAB_API || "") + "/api/variable-compleja/algebra"
                );


            const datos =
                await respuesta.json();


            const heroContent =
                document.querySelector(
                    ".hero-content"
                );


            /*
             * Eliminar CSS del examen.
             */

            const cssAnterior =
                document.getElementById(
                    "css-dinamico"
                );


            if (cssAnterior) {

                cssAnterior.remove();

            }


            /*
             * Cargar nuevamente
             * el CSS de Álgebra.
             */

            const css =
                document.createElement(
                    "link"
                );


            css.id =
                "css-dinamico";

            css.rel =
                "stylesheet";

            css.href =
                datos.cssUrl;


            document.head.appendChild(
                css
            );


            /*
             * Restaurar HTML.
             */

            heroContent.innerHTML =
                datos.html;


            /*
             * Ejecutar scripts.
             */

            heroContent
                .querySelectorAll("script")
                .forEach(
                    scriptViejo => {

                        const scriptNuevo =
                            document.createElement(
                                "script"
                            );


                        scriptNuevo.text =
                            scriptViejo.text;


                        document.body.appendChild(
                            scriptNuevo
                        );


                        scriptNuevo.remove();
                    }
                );


        } catch (error) {

            console.error(
                "Error al regresar a Álgebra:",
                error
            );
        }
    }


    /* =====================================================
       EVENTOS
    ===================================================== */

    document
        .getElementById(
            "btnEvaluar"
        )
        .addEventListener(
            "click",
            evaluarExamen
        );


    document
        .getElementById(
            "btnVerRespuestas"
        )
        .addEventListener(
            "click",
            mostrarRespuestas
        );


    document
        .getElementById(
            "btnVolverIntentar"
        )
        .addEventListener(
            "click",
            nuevoExamen
        );


    document
        .getElementById(
            "btnGuardarPuntuacion"
        )
        .addEventListener(
            "click",
            guardarPuntuacion
        );


    document
        .getElementById(
            "btnCerrarResultado"
        )
        .addEventListener(
            "click",
            cerrarResultado
        );


    document
        .getElementById(
            "btnCerrarRespuestas"
        )
        .addEventListener(
            "click",
            regresarResultado
        );


    document
        .getElementById(
            "btnRegresarResultado"
        )
        .addEventListener(
            "click",
            regresarResultado
        );


    document
        .getElementById(
            "btnRegresarAlgebra"
        )
        .addEventListener(
            "click",
            regresarAlgebra
        );


    /* =====================================================
       PRIMER EXAMEN
    ===================================================== */

    cargarDependencias().then(() => {

        if (window.ExamenInterfaz) {
            window.ExamenInterfaz.preparar();
        }

        generarExamen();
    });

})();