/* =========================================================
   ClienteAuth · ComplexLab (Prototipo 3)
   Vistas de cuenta, registro con verificación de correo,
   sesión con token y progreso guardado en el servidor.

   sessionStorage:
     complexlab_usuario   nombre visible del usuario
     complexlab_token     token firmado (Authorization: Bearer)
     complexlab_solicitud registro pendiente de verificar { id, correo }
   ========================================================= */

// URL base del backend. Prioridad:
// 1) window.COMPLEXLAB_API_URL definida en index.html;
// 2) el origen desde el que se descargó este script.
window.COMPLEXLAB_API = (
    window.COMPLEXLAB_API_URL ||
    window.COMPLEXLAB_API ||
    ((document.currentScript && document.currentScript.src)
        ? new URL(document.currentScript.src).origin
        : window.location.origin)
).replace(/\/+$/, '');

const AUTH_API = window.COMPLEXLAB_API + '/api';

const CLAVE_USUARIO = 'complexlab_usuario';
const CLAVE_TOKEN = 'complexlab_token';
const CLAVE_SOLICITUD = 'complexlab_solicitud';

const VISTAS_AUTH = ['inicio-sesion', 'registro', 'verificar-correo'];

let vistaAuthActual = null;
let navegacionAuthConfigurada = false;

/* =========================================
   SESIÓN (sessionStorage)
========================================= */

function leerAlmacen(clave) {
    try {
        return sessionStorage.getItem(clave);
    } catch {
        return null;
    }
}

function escribirAlmacen(clave, valor) {
    try {
        if (valor === null || valor === undefined) sessionStorage.removeItem(clave);
        else sessionStorage.setItem(clave, valor);
    } catch {
        /* almacenamiento no disponible: la sesión dura lo que la página */
    }
}

/** Lee la fecha de vencimiento del token (no valida la firma: eso lo hace el servidor). */
function tokenVencido(token) {
    try {
        const cuerpo = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
        const carga = JSON.parse(atob(cuerpo));
        return !carga.exp || carga.exp * 1000 <= Date.now();
    } catch {
        return true;
    }
}

function obtenerTokenActual() {
    const token = leerAlmacen(CLAVE_TOKEN);
    if (!token) return null;
    if (tokenVencido(token)) {
        borrarSesion();
        return null;
    }
    return token;
}

/** Solo hay usuario activo si también hay token vigente. */
function obtenerUsuarioActual() {
    return obtenerTokenActual() ? leerAlmacen(CLAVE_USUARIO) : null;
}

function guardarSesion(usuario, token) {
    escribirAlmacen(CLAVE_USUARIO, usuario);
    escribirAlmacen(CLAVE_TOKEN, token);
    escribirAlmacen(CLAVE_SOLICITUD, null);
}

function borrarSesion() {
    escribirAlmacen(CLAVE_USUARIO, null);
    escribirAlmacen(CLAVE_TOKEN, null);
}

function obtenerSolicitud() {
    try {
        return JSON.parse(leerAlmacen(CLAVE_SOLICITUD) || 'null');
    } catch {
        return null;
    }
}

function guardarSolicitud(id, correo) {
    escribirAlmacen(CLAVE_SOLICITUD, JSON.stringify({ id, correo }));
}

/* =========================================
   PETICIONES A LA API
========================================= */

async function obtenerRespuesta(ruta, opciones = {}) {
    const cabeceras = {
        'Content-Type': 'application/json',
        ...(opciones.headers || {})
    };

    if (opciones.conToken) {
        const token = obtenerTokenActual();
        if (!token) {
            const error = new Error('Tu sesión venció. Inicia sesión de nuevo.');
            error.status = 401;
            throw error;
        }
        cabeceras.Authorization = `Bearer ${token}`;
    }

    let respuesta;
    try {
        respuesta = await fetch(`${AUTH_API}${ruta}`, {
            method: opciones.method || 'GET',
            body: opciones.body,
            headers: cabeceras,
            cache: 'no-store'
        });
    } catch {
        throw new Error('No hay conexión con el servidor. Si es la primera visita, espera unos segundos a que despierte e inténtalo de nuevo.');
    }

    let datos = {};
    try {
        datos = await respuesta.json();
    } catch {
        /* respuesta sin JSON */
    }

    if (!respuesta.ok) {
        if (respuesta.status === 401 && opciones.conToken) {
            borrarSesion();
            actualizarNavegacionUsuario();
        }
        const error = new Error(datos.error || `No se pudo completar la solicitud (HTTP ${respuesta.status}).`);
        error.status = respuesta.status;
        error.datos = datos;
        throw error;
    }

    return datos;
}

function mostrarMensaje(id, mensaje, correcto = false) {
    const elemento = document.getElementById(id);
    if (!elemento) return;

    elemento.textContent = mensaje;
    elemento.classList.toggle('success', correcto);
}

function escaparHTML(texto) {
    return String(texto).replace(/[&<>"']/g, caracter => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[caracter]);
}

/* =========================================
   PROGRESO EN EL SERVIDOR
========================================= */

/**
 * Guarda el resultado de un examen.
 * @param {string} modulo      'algebra' | 'derivacion' | 'integracion'
 * @param {number} puntuacion  aciertos
 * @param {number} total       preguntas del examen (10)
 * @param {string} intentoId   UUID del intento (evita guardarlo dos veces)
 */
async function guardarPuntuacionServidor(modulo, puntuacion, total, intentoId) {
    return obtenerRespuesta('/progreso', {
        method: 'POST',
        conToken: true,
        body: JSON.stringify({ modulo, puntuacion, total, intentoId })
    });
}

/** Devuelve { usuario, historial, estadisticas } del dueño del token. */
async function obtenerProgresoServidor() {
    return obtenerRespuesta('/progreso', { conToken: true });
}

/* =========================================
   CARGA DE VISTAS DESDE LA API REST
========================================= */

async function cargarVistaAuth(vista, agregarHistorial = true) {
    if (obtenerUsuarioActual()) {
        mostrarInicioPrincipal(false);
        return;
    }

    if (!VISTAS_AUTH.includes(vista)) return;

    const main = document.getElementById('main-content');
    if (!main) return;

    try {
        const datos = await obtenerRespuesta(`/vistas/${vista}`);

        if (datos.cssUrl) {
            const idCss = 'css-autenticacion';
            let enlace = document.getElementById(idCss);

            if (!enlace) {
                enlace = document.createElement('link');
                enlace.id = idCss;
                enlace.rel = 'stylesheet';
                document.head.appendChild(enlace);
            }

            enlace.href = datos.cssUrl;
        }

        main.innerHTML = datos.html;
        vistaAuthActual = vista;

        if (agregarHistorial) {
            history.pushState({ pagina: vista }, '', `#${vista}`);
        } else {
            history.replaceState({ pagina: vista }, '', `#${vista}`);
        }

        if (vista === 'inicio-sesion') prepararLogin();
        else if (vista === 'registro') prepararRegistro();
        else if (vista === 'verificar-correo') prepararVerificacion();

        configurarNavegacionAutenticacion();
        actualizarNavegacionUsuario();
        window.scrollTo(0, 0);

        const primerCampo = main.querySelector('input');
        if (primerCampo) primerCampo.focus();
    } catch (error) {
        main.innerHTML = `
            <section class="auth-page">
                <div class="auth-card">
                    <h1>No se pudo cargar la vista</h1>
                    <p class="auth-subtitle">
                        ${escaparHTML(error.message)}
                    </p>
                    <button class="auth-button"
                        onclick="mostrarInicioPrincipal()">
                        Volver al inicio
                    </button>
                </div>
            </section>
        `;
    }
}

// Nombre usado por versiones anteriores.
const cargarVistaAutenticacion = cargarVistaAuth;

function abrirInicioSesion() {
    cargarVistaAuth('inicio-sesion');
}

function abrirRegistro() {
    cargarVistaAuth('registro');
}

function volverAlInicio(event) {
    if (event) event.preventDefault();
    mostrarInicioPrincipal(true);
}

/** Tras iniciar sesión o verificar el correo. */
function entrarConSesion(usuario, token) {
    guardarSesion(usuario, token);

    // Evita regresar con "Atrás" a una vista de autenticación.
    history.replaceState(
        { pagina: 'principal', autenticado: true },
        '',
        location.pathname + location.search
    );

    mostrarInicioPrincipal(false);
}

/* =========================================
   INICIO DE SESIÓN
========================================= */

function prepararLogin() {
    const formulario = document.getElementById('form-login');
    const botonRegistro = document.getElementById('ir-registro');

    if (botonRegistro) {
        botonRegistro.addEventListener('click', abrirRegistro);
    }

    if (!formulario) return;

    formulario.addEventListener('submit', async event => {
        event.preventDefault();

        const usuario = document.getElementById('login-usuario').value.trim();
        const password = document.getElementById('login-password').value;

        if (!usuario || !password) {
            mostrarMensaje('login-mensaje', 'Completa el usuario y la contraseña.');
            return;
        }

        const boton = formulario.querySelector('[type="submit"]');
        boton.disabled = true;
        boton.textContent = 'Verificando...';

        try {
            const resultado = await obtenerRespuesta('/iniciar-sesion', {
                method: 'POST',
                body: JSON.stringify({ usuario, password })
            });

            entrarConSesion(resultado.usuario, resultado.token);
        } catch (error) {
            mostrarMensaje('login-mensaje', error.message);
        } finally {
            boton.disabled = false;
            boton.textContent = 'Iniciar sesión';
        }
    });
}

/* =========================================
   VALIDACIONES DEL REGISTRO
========================================= */

function validarCorreoGmail(correo) {
    // Acepta direcciones como nombre.apellido@gmail.com.
    return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@gmail\.com$/i.test(correo);
}

function validarPassword(password) {
    const errores = [];

    if (password.length < 10) errores.push('Debe tener al menos 10 caracteres.');
    if (!/[A-Z]/.test(password)) errores.push('Debe incluir una letra mayúscula.');
    if (!/[a-z]/.test(password)) errores.push('Debe incluir una letra minúscula.');
    if (!/[0-9]/.test(password)) errores.push('Debe incluir un número.');
    if (!/[^A-Za-z0-9]/.test(password)) errores.push('Debe incluir un carácter especial.');

    return errores;
}

/* =========================================
   REGISTRO → CÓDIGO POR CORREO
========================================= */

function prepararRegistro() {
    const formulario = document.getElementById('form-registro');
    const botonLogin = document.getElementById('ir-login');

    if (botonLogin) {
        botonLogin.addEventListener('click', abrirInicioSesion);
    }

    if (!formulario) return;

    formulario.addEventListener('submit', async event => {
        event.preventDefault();

        const usuario = document.getElementById('registro-usuario').value.trim();
        const correo = document.getElementById('registro-correo').value.trim();
        const password = document.getElementById('registro-password').value;
        const confirmar = document.getElementById('registro-confirmar').value;

        if (!usuario || !correo || !password || !confirmar) {
            mostrarMensaje('registro-mensaje', 'Todos los campos son obligatorios.');
            return;
        }

        if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(usuario)) {
            mostrarMensaje(
                'registro-mensaje',
                'El usuario debe tener entre 3 y 30 caracteres y solo puede contener letras, números, punto, guion o guion bajo.'
            );
            return;
        }

        if (!validarCorreoGmail(correo)) {
            mostrarMensaje('registro-mensaje', 'Ingresa un correo válido con el dominio @gmail.com.');
            return;
        }

        const erroresPassword = validarPassword(password);
        if (erroresPassword.length > 0) {
            mostrarMensaje('registro-mensaje', erroresPassword.join(' '));
            return;
        }

        if (password !== confirmar) {
            mostrarMensaje('registro-mensaje', 'Las contraseñas no coinciden.');
            return;
        }

        const boton = formulario.querySelector('[type="submit"]');
        boton.disabled = true;
        boton.textContent = 'Enviando código...';

        try {
            const resultado = await obtenerRespuesta('/registro', {
                method: 'POST',
                body: JSON.stringify({ usuario, correo, password })
            });

            // La cuenta todavía no existe: queda pendiente hasta verificar el correo.
            guardarSolicitud(resultado.solicitud, resultado.correo);
            await cargarVistaAuth('verificar-correo', false);
        } catch (error) {
            mostrarMensaje('registro-mensaje', error.message);
        } finally {
            boton.disabled = false;
            boton.textContent = 'Registrar cuenta';
        }
    });
}

/* =========================================
   VERIFICACIÓN DEL CORREO
========================================= */

function prepararVerificacion() {
    const solicitud = obtenerSolicitud();
    const formulario = document.getElementById('form-verificar');
    const campo = document.getElementById('verificar-codigo');
    const botonReenviar = document.getElementById('btn-reenviar-codigo');
    const botonVolver = document.getElementById('btn-volver-registro');
    const destino = document.getElementById('verificar-destino');

    if (botonVolver) {
        botonVolver.addEventListener('click', () => {
            escribirAlmacen(CLAVE_SOLICITUD, null);
            cargarVistaAuth('registro', false);
        });
    }

    if (!solicitud) {
        mostrarMensaje('verificar-mensaje', 'No hay un registro pendiente. Regístrate primero.');
        if (formulario) formulario.querySelector('[type="submit"]').disabled = true;
        if (botonReenviar) botonReenviar.disabled = true;
        return;
    }

    if (destino && solicitud.correo) {
        destino.textContent = `Escribe el código de 6 dígitos que enviamos a ${solicitud.correo}.`;
    }

    // Solo dígitos, máximo 6.
    if (campo) {
        campo.addEventListener('input', () => {
            campo.value = campo.value.replace(/\D/g, '').slice(0, 6);
        });
    }

    function reiniciarSiHaceFalta(error) {
        if (error.datos && error.datos.reiniciar) {
            escribirAlmacen(CLAVE_SOLICITUD, null);
            if (formulario) formulario.querySelector('[type="submit"]').disabled = true;
            if (botonReenviar) botonReenviar.disabled = true;
        }
    }

    if (formulario) {
        formulario.addEventListener('submit', async event => {
            event.preventDefault();

            const codigo = campo.value.trim();
            if (!/^\d{6}$/.test(codigo)) {
                mostrarMensaje('verificar-mensaje', 'El código debe tener 6 dígitos.');
                return;
            }

            const boton = formulario.querySelector('[type="submit"]');
            boton.disabled = true;
            boton.textContent = 'Verificando...';

            try {
                const resultado = await obtenerRespuesta('/verificar-correo', {
                    method: 'POST',
                    body: JSON.stringify({ solicitud: solicitud.id, codigo })
                });

                entrarConSesion(resultado.usuario, resultado.token);
            } catch (error) {
                mostrarMensaje('verificar-mensaje', error.message);
                campo.select();
                boton.disabled = false;
                reiniciarSiHaceFalta(error);
            } finally {
                boton.textContent = 'Verificar y activar cuenta';
            }
        });
    }

    if (botonReenviar) {
        botonReenviar.addEventListener('click', async () => {
            botonReenviar.disabled = true;

            try {
                const resultado = await obtenerRespuesta('/reenviar-codigo', {
                    method: 'POST',
                    body: JSON.stringify({ solicitud: solicitud.id })
                });

                mostrarMensaje('verificar-mensaje', `${resultado.mensaje} Vence en ${resultado.minutos} minutos.`, true);
                campo.value = '';
                campo.focus();
            } catch (error) {
                mostrarMensaje('verificar-mensaje', error.message);
                reiniciarSiHaceFalta(error);
            } finally {
                // Evita reenvíos seguidos; el servidor exige 60 s entre códigos.
                if (obtenerSolicitud()) {
                    setTimeout(() => { botonReenviar.disabled = false; }, 60000);
                }
            }
        });
    }
}

/* =========================================
   BARRA DE NAVEGACIÓN
========================================= */

function configurarNavegacionAutenticacion() {
    if (navegacionAuthConfigurada) return;

    const login = document.querySelector('.login-btn');

    if (login) {
        login.addEventListener('click', event => {
            event.preventDefault();
            abrirInicioSesion();
        });
    }

    navegacionAuthConfigurada = true;
}

function actualizarNavegacionUsuario() {
    const lista = document.querySelector('.nav-links');
    if (!lista) return;

    let elementoUsuario = document.getElementById('nav-usuario');
    const login = lista.querySelector('.login-btn');
    const usuario = obtenerUsuarioActual();

    if (!usuario) {
        if (elementoUsuario) elementoUsuario.remove();
        if (login) login.closest('li').style.display = '';
        return;
    }

    if (login) login.closest('li').style.display = 'none';

    if (!elementoUsuario) {
        elementoUsuario = document.createElement('li');
        elementoUsuario.id = 'nav-usuario';
        elementoUsuario.className = 'dropdown';

        elementoUsuario.innerHTML = `
            <a href="#" id="nav-usuario-btn" aria-haspopup="true" aria-expanded="false"></a>
            <ul class="dropdown-menu" id="menu-usuario" style="display:none">
                <li>
                    <a href="#" id="btn-cerrar-sesion">Cerrar sesión</a>
                </li>
            </ul>
        `;

        lista.appendChild(elementoUsuario);

        const botonUsuario = elementoUsuario.querySelector('#nav-usuario-btn');
        const menuUsuario = elementoUsuario.querySelector('#menu-usuario');

        botonUsuario.addEventListener('click', event => {
            event.preventDefault();
            const abierto = menuUsuario.style.display !== 'none';
            menuUsuario.style.display = abierto ? 'none' : 'block';
            botonUsuario.setAttribute('aria-expanded', String(!abierto));
        });

        elementoUsuario.querySelector('#btn-cerrar-sesion').addEventListener('click', event => {
            event.preventDefault();
            cerrarSesion();
        });

        document.addEventListener('click', event => {
            if (!elementoUsuario.contains(event.target)) {
                menuUsuario.style.display = 'none';
                botonUsuario.setAttribute('aria-expanded', 'false');
            }
        });
    }

    elementoUsuario.querySelector('#nav-usuario-btn').textContent = usuario + ' ▾';
}

/* =========================================
   INICIO PRINCIPAL Y CIERRE DE SESIÓN
========================================= */

function mostrarInicioPrincipal(limpiarHistorial = false) {
    const main = document.getElementById('main-content');
    if (!main) return;

    document.getElementById('css-autenticacion')?.remove();

    main.innerHTML = `
        <section class="hero">
            <iframe id="frame-fondo" class="fondo-animado" title="Fondo animado"></iframe>
            <div class="hero-content">
                <h1>Explora la Variable Compleja</h1>
                <p>
                    Aprende, visualiza y domina los conceptos avanzados
                    de variable compleja mediante simulaciones interactivas.
                </p>
            </div>
        </section>
    `;

    vistaAuthActual = null;

    if (limpiarHistorial) {
        history.replaceState(
            { pagina: 'principal', autenticado: Boolean(obtenerUsuarioActual()) },
            '',
            location.pathname + location.search
        );
    }

    actualizarNavegacionUsuario();
    configurarNavegacionAutenticacion();

    const frame = document.getElementById('frame-fondo');
    if (frame) frame.src = window.COMPLEXLAB_API + '/fondos/complejo.html';

    window.scrollTo(0, 0);
}

function cerrarSesion() {
    borrarSesion();

    history.replaceState(
        { pagina: 'principal', autenticado: false },
        '',
        location.pathname + location.search
    );

    mostrarInicioPrincipal(false);
}

/* =========================================
   BOTÓN ATRÁS DEL NAVEGADOR
========================================= */

window.addEventListener('popstate', () => {
    if (obtenerUsuarioActual()) {
        if (vistaAuthActual) mostrarInicioPrincipal(false);
        return;
    }

    const vista = location.hash.slice(1);

    if (VISTAS_AUTH.includes(vista)) {
        cargarVistaAuth(vista, false);
    } else if (vistaAuthActual) {
        mostrarInicioPrincipal(false);
    }
});

/* =========================================
   INICIALIZACIÓN
========================================= */

function inicializarAuth() {
    configurarNavegacionAutenticacion();
    actualizarNavegacionUsuario();

    const vista = location.hash.slice(1);

    if (obtenerUsuarioActual()) {
        if (VISTAS_AUTH.includes(vista)) mostrarInicioPrincipal(true);
    } else if (vista === 'verificar-correo' && obtenerSolicitud()) {
        // Recarga durante la verificación: se conserva la solicitud.
        cargarVistaAuth('verificar-correo', false);
    } else if (VISTAS_AUTH.includes(vista)) {
        cargarVistaAuth(vista === 'verificar-correo' ? 'registro' : vista, false);
    }
}

// El script puede cargarse después de DOMContentLoaded (inserción dinámica).
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializarAuth, { once: true });
} else {
    inicializarAuth();
}
