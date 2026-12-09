/* =========================================================
   examen-interfaz.js
   Comportamiento común de los tres exámenes (álgebra,
   derivación e integración):

   - Navegación por teclado en las preguntas:
       Tab / Shift+Tab   pasar de una pregunta a otra
       ↑ ↓ ← →           cambiar de opción dentro de la pregunta
       A–D o 1–4         elegir directamente una opción
       Enter             ir a la siguiente pregunta (en la última,
                         al botón «Evaluar examen»)
   - Ventanas de resultado y de respuestas:
       se mueven a <body> para que ningún contenedor de la página
       las recorte, se colocan debajo de la barra de navegación
       principal, atrapan el foco (Tab no se sale de la ventana),
       Esc las cierra y al cerrarlas el foco vuelve a donde estaba.

   API (window.ExamenInterfaz):
     preparar()          mueve las ventanas a <body> y activa el teclado
     abrir(id, alEscape) muestra una ventana (cierra la que estuviera abierta)
     cerrar(id)          oculta una ventana
     enfocarPregunta(i)  lleva el foco a la pregunta i
     limpiar()           quita las ventanas al salir del examen
   ========================================================= */
(function (global) {
    "use strict";

    const ENFOCABLES = [
        "button:not([disabled])",
        "[href]",
        "input:not([disabled])",
        "select:not([disabled])",
        "textarea:not([disabled])",
        "[tabindex]:not([tabindex='-1'])"
    ].join(",");

    const TECLAS_OPCION = { a: 0, b: 1, c: 2, d: 3, 1: 0, 2: 1, 3: 2, 4: 3 };

    let modalActivo = null;
    let focoAnterior = null;
    let alEscapeActivo = null;
    let tecladoActivo = false;

    /* ---------------- Barra de navegación ---------------- */

    /* Alto de la barra fija/pegajosa de la parte superior de la página. */
    function altoBarraNavegacion() {
        let alto = 0;
        const candidatos = document.querySelectorAll(
            "header, nav, [role='navigation'], .navbar, .barra-navegacion, [class*='nav']"
        );

        candidatos.forEach(el => {
            if (el.closest(".modal-examen")) return;
            const estilo = global.getComputedStyle(el);
            if (estilo.position !== "fixed" && estilo.position !== "sticky") return;
            if (estilo.display === "none" || estilo.visibility === "hidden") return;

            const caja = el.getBoundingClientRect();
            if (caja.height === 0 || caja.top > 4 || caja.height > global.innerHeight / 2) return;
            alto = Math.max(alto, caja.bottom);
        });

        return Math.ceil(alto);
    }

    function ajustarABarra(modal) {
        modal.style.setProperty("--alto-barra-nav", `${altoBarraNavegacion()}px`);
    }

    /* ---------------- Ventanas ---------------- */

    function preparar() {
        // Ventanas de un examen anterior que quedaron en <body>.
        limpiar();

        document.querySelectorAll(".modal-examen").forEach(modal => {
            modal.dataset.examenPortal = "";
            modal.setAttribute("aria-hidden", "true");

            const panel = modal.firstElementChild;
            if (panel) {
                panel.setAttribute("role", "dialog");
                panel.setAttribute("aria-modal", "true");
                panel.setAttribute("tabindex", "-1");
                const titulo = panel.querySelector("h2");
                if (titulo) {
                    if (!titulo.id) titulo.id = `${modal.id}-titulo`;
                    panel.setAttribute("aria-labelledby", titulo.id);
                }
            }

            // Clic en el fondo oscuro = Esc.
            modal.addEventListener("mousedown", evento => {
                if (evento.target === modal && modal === modalActivo && alEscapeActivo) {
                    alEscapeActivo();
                }
            });

            document.body.appendChild(modal);
        });

        if (!tecladoActivo) {
            document.addEventListener("keydown", manejarTeclado, true);
            global.addEventListener("resize", () => modalActivo && ajustarABarra(modalActivo));
            tecladoActivo = true;
        }
    }

    function abrir(id, alEscape) {
        const modal = document.getElementById(id);
        if (!modal) return;

        if (!modalActivo) {
            focoAnterior = document.activeElement;
        } else if (modalActivo !== modal) {
            ocultar(modalActivo);
        }

        ajustarABarra(modal);
        modal.classList.add("visible");
        modal.setAttribute("aria-hidden", "false");
        modalActivo = modal;
        alEscapeActivo = typeof alEscape === "function" ? alEscape : null;
        document.documentElement.classList.add("examen-modal-abierto");

        const panel = modal.firstElementChild;
        if (panel) panel.scrollTop = 0;

        // El primer botón recibe el foco; si es una lista larga, el panel.
        const primerBoton = modal.querySelector(".botones-resultado button:not([disabled])");
        (primerBoton || panel || modal).focus({ preventScroll: true });
    }

    function ocultar(modal) {
        modal.classList.remove("visible");
        modal.setAttribute("aria-hidden", "true");
    }

    function cerrar(id) {
        const modal = id ? document.getElementById(id) : modalActivo;
        if (!modal) return;
        ocultar(modal);

        if (modal === modalActivo) {
            modalActivo = null;
            alEscapeActivo = null;
            document.documentElement.classList.remove("examen-modal-abierto");
            if (focoAnterior && document.contains(focoAnterior)) {
                focoAnterior.focus({ preventScroll: true });
            }
            focoAnterior = null;
        }
    }

    function limpiar() {
        document.querySelectorAll("body > .modal-examen[data-examen-portal]").forEach(m => m.remove());
        modalActivo = null;
        alEscapeActivo = null;
        document.documentElement.classList.remove("examen-modal-abierto");
    }

    /* ---------------- Teclado ---------------- */

    function manejarTeclado(evento) {
        if (modalActivo) {
            manejarTecladoModal(evento);
            return;
        }

        const input = evento.target;
        if (!input || !input.matches || !input.matches(".opcion-respuesta input[type='radio']")) return;
        if (evento.ctrlKey || evento.metaKey || evento.altKey) return;

        const tarjeta = input.closest(".tarjeta-pregunta");
        const tecla = evento.key.toLowerCase();

        if (tecla in TECLAS_OPCION) {
            const radios = tarjeta.querySelectorAll("input[type='radio']");
            const elegido = radios[TECLAS_OPCION[tecla]];
            if (elegido && !elegido.disabled) {
                evento.preventDefault();
                elegido.checked = true;
                elegido.dispatchEvent(new Event("change", { bubbles: true }));
                elegido.focus();
            }
            return;
        }

        if (evento.key === "Enter") {
            evento.preventDefault();
            const tarjetas = Array.from(document.querySelectorAll(".tarjeta-pregunta"));
            const siguiente = tarjetas.indexOf(tarjeta) + 1;
            if (siguiente < tarjetas.length) {
                enfocarPregunta(siguiente);
            } else {
                const evaluar = document.getElementById("btnEvaluar");
                if (evaluar) {
                    evaluar.focus();
                    evaluar.scrollIntoView({ block: "center", behavior: "smooth" });
                }
            }
        }
    }

    function manejarTecladoModal(evento) {
        if (evento.key === "Escape") {
            evento.preventDefault();
            evento.stopPropagation();
            if (alEscapeActivo) alEscapeActivo();
            return;
        }

        if (evento.key !== "Tab") return;

        // Mantener el foco dentro de la ventana abierta.
        const enfocables = Array.from(modalActivo.querySelectorAll(ENFOCABLES))
            .filter(el => el.offsetParent !== null || el === document.activeElement);
        if (enfocables.length === 0) {
            evento.preventDefault();
            return;
        }

        const primero = enfocables[0];
        const ultimo = enfocables[enfocables.length - 1];
        const dentro = modalActivo.contains(document.activeElement);

        if (evento.shiftKey && (document.activeElement === primero || !dentro || document.activeElement === modalActivo.firstElementChild)) {
            evento.preventDefault();
            ultimo.focus();
        } else if (!evento.shiftKey && (document.activeElement === ultimo || !dentro)) {
            evento.preventDefault();
            primero.focus();
        }
    }

    /* Foco en la pregunta i: la opción marcada o, si no hay, la primera. */
    function enfocarPregunta(indice) {
        const tarjeta = document.querySelector(`.tarjeta-pregunta[data-numero="${indice}"]`);
        if (!tarjeta) return;
        const destino = tarjeta.querySelector("input:checked:not([disabled])") ||
            tarjeta.querySelector("input:not([disabled])");
        tarjeta.scrollIntoView({ block: "center", behavior: "smooth" });
        if (destino) destino.focus({ preventScroll: true });
    }

    global.ExamenInterfaz = { preparar, abrir, cerrar, enfocarPregunta, limpiar };
})(window);
