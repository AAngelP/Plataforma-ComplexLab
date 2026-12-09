'use strict';

/* =========================================================
   CuentaControlador
   Vistas de cuenta, registro con verificación de correo,
   reenvío del código e inicio de sesión.
   Operaciones: vista, registrar, verificar, reenviar, entrar
   y la privada enviarCodigo.
   ========================================================= */

const VISTAS_CUENTA = new Set(['inicio-sesion', 'registro', 'verificar-correo']);

const RE_USUARIO = /^[a-zA-Z0-9_.-]{3,30}$/;
const RE_CORREO = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@gmail\.com$/i;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_CODIGO = /^\d{6}$/;

function passwordValida(password) {
    return typeof password === 'string' &&
        password.length >= 10 &&
        password.length <= 128 &&
        /[A-Z]/.test(password) &&
        /[a-z]/.test(password) &&
        /[0-9]/.test(password) &&
        /[^A-Za-z0-9]/.test(password);
}

function texto(valor) {
    return typeof valor === 'string' ? valor.trim() : '';
}

/** Muestra el correo parcialmente: an***@gmail.com */
function ocultarCorreo(correo) {
    const [local, dominio] = correo.split('@');
    return `${local.slice(0, 2)}${'*'.repeat(Math.max(local.length - 2, 3))}@${dominio}`;
}

class CuentaControlador {
    #usuarios;
    #pendientes;
    #codigos;
    #seguridad;
    #correo;
    #plantilla;
    #minutosCodigo;

    constructor({ usuarios, pendientes, codigos, seguridad, correo, plantilla, minutosCodigo }) {
        this.#usuarios = usuarios;
        this.#pendientes = pendientes;
        this.#codigos = codigos;
        this.#seguridad = seguridad;
        this.#correo = correo;
        this.#plantilla = plantilla;
        this.#minutosCodigo = minutosCodigo;
    }

    /** GET /api/vistas/:vista  (inicio-sesion | registro | verificar-correo) */
    vista = async (req, res) => {
        const nombre = req.params.vista;
        if (!VISTAS_CUENTA.has(nombre)) return res.status(404).json({ error: 'Vista no encontrada.' });

        res.set('Cache-Control', 'no-store');
        res.json(await this.#plantilla.vista(`${nombre}.html`, 'auth.css'));
    };

    /** POST /api/registro  → 201 { solicitud, correo } */
    registrar = async (req, res) => {
        const usuario = texto(req.body?.usuario);
        const correo = texto(req.body?.correo).toLowerCase();
        const password = req.body?.password;

        if (!usuario || !correo || typeof password !== 'string' || !password) {
            return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
        }
        if (!RE_USUARIO.test(usuario)) {
            return res.status(400).json({
                error: 'El usuario debe tener entre 3 y 30 caracteres. Solo se permiten letras, números, punto, guion y guion bajo.'
            });
        }
        if (correo.length > 254 || !RE_CORREO.test(correo)) {
            return res.status(400).json({ error: 'Ingresa un correo válido que termine en @gmail.com.' });
        }
        if (!passwordValida(password)) {
            return res.status(400).json({
                error: 'La contraseña debe tener al menos 10 caracteres, una mayúscula, una minúscula, un número y un carácter especial.'
            });
        }

        const huella = this.#seguridad.huella(correo);
        const ocupado = await this.#usuarios.existe(usuario, huella);

        if (ocupado.nombre) return res.status(409).json({ error: 'Ese nombre de usuario ya está registrado.' });
        if (ocupado.correo) return res.status(409).json({ error: 'Ese correo ya está registrado.' });

        const { hash, sal } = this.#seguridad.hash(password);
        const solicitud = await this.#pendientes.guardar({
            nombre: usuario,
            correo_cifrado: this.#seguridad.cifrar(correo),
            correo_huella: huella,
            password_hash: hash,
            password_sal: sal
        });

        try {
            await this.#enviarCodigo(solicitud, correo);
        } catch (error) {
            console.error('[CORREO] No se pudo enviar el código:', error.message);
            await this.#pendientes.eliminar(solicitud).catch(() => {});
            return res.status(502).json({
                error: 'No se pudo enviar el correo de verificación. Intenta de nuevo en unos minutos.'
            });
        }

        res.status(201).json({
            mensaje: 'Te enviamos un código de verificación.',
            solicitud,
            correo: ocultarCorreo(correo),
            minutos: this.#minutosCodigo
        });
    };

    /** POST /api/verificar-correo  { solicitud, codigo } → 201 { usuario, token } */
    verificar = async (req, res) => {
        const solicitud = texto(req.body?.solicitud);
        const codigo = texto(req.body?.codigo);

        if (!RE_UUID.test(solicitud)) {
            return res.status(400).json({ error: 'La solicitud de registro no es válida. Regístrate de nuevo.' });
        }
        if (!RE_CODIGO.test(codigo)) {
            return res.status(400).json({ error: 'El código debe tener 6 dígitos.' });
        }

        const pendiente = await this.#pendientes.obtener(solicitud);
        if (!pendiente) {
            return res.status(410).json({
                error: 'La solicitud de registro venció o ya fue usada. Regístrate de nuevo.',
                reiniciar: true
            });
        }

        let resultado;
        try {
            resultado = await this.#codigos.validar(
                solicitud,
                this.#seguridad.huella(`${solicitud}:${codigo}`),
                cliente => this.#usuarios.activar(pendiente, cliente)
            );
        } catch (error) {
            if (error.code === '23505') {
                return res.status(409).json({
                    error: 'El usuario o el correo se registraron mientras verificabas. Regístrate con otros datos.',
                    reiniciar: true
                });
            }
            throw error;
        }

        switch (resultado.estado) {
            case 'valido': {
                const cuenta = resultado.resultado;
                return res.status(201).json({
                    mensaje: 'Correo verificado. Tu cuenta está activa.',
                    usuario: cuenta.nombre,
                    token: this.#seguridad.token(cuenta.id, cuenta.nombre)
                });
            }
            case 'incorrecto':
                return res.status(400).json({
                    error: `Código incorrecto. Te quedan ${resultado.restantes} intento(s).`
                });
            case 'bloqueado':
                return res.status(429).json({
                    error: 'Demasiados intentos fallidos. Solicita un código nuevo.',
                    reenviar: true
                });
            case 'expirado':
                return res.status(410).json({ error: 'El código venció. Solicita uno nuevo.', reenviar: true });
            default:
                return res.status(410).json({ error: 'No hay un código vigente. Solicita uno nuevo.', reenviar: true });
        }
    };

    /** POST /api/reenviar-codigo  { solicitud } → 200 */
    reenviar = async (req, res) => {
        const solicitud = texto(req.body?.solicitud);

        if (!RE_UUID.test(solicitud)) {
            return res.status(400).json({ error: 'La solicitud de registro no es válida. Regístrate de nuevo.' });
        }

        const pendiente = await this.#pendientes.obtener(solicitud);
        if (!pendiente) {
            return res.status(410).json({
                error: 'La solicitud de registro venció o ya fue usada. Regístrate de nuevo.',
                reiniciar: true
            });
        }

        const correo = this.#seguridad.descifrar(pendiente.correo_cifrado);
        let estado;

        try {
            estado = await this.#enviarCodigo(solicitud, correo);
        } catch (error) {
            console.error('[CORREO] No se pudo reenviar el código:', error.message);
            return res.status(502).json({ error: 'No se pudo enviar el correo. Intenta más tarde.' });
        }

        if (estado === 'espera') {
            return res.status(429).json({ error: 'Espera un minuto antes de pedir otro código.' });
        }
        if (estado === 'limite') {
            return res.status(429).json({
                error: 'Se alcanzó el máximo de códigos para este registro. Regístrate de nuevo.',
                reiniciar: true
            });
        }

        res.json({
            mensaje: 'Te enviamos un código nuevo.',
            correo: ocultarCorreo(correo),
            minutos: this.#minutosCodigo
        });
    };

    /** POST /api/iniciar-sesion  { usuario, password } → 200 { usuario, token } */
    entrar = async (req, res) => {
        const usuario = texto(req.body?.usuario);
        const password = req.body?.password;

        if (!usuario || typeof password !== 'string' || !password) {
            return res.status(400).json({ error: 'Ingresa el usuario y la contraseña.' });
        }

        const cuenta = RE_USUARIO.test(usuario) ? await this.#usuarios.buscar(usuario) : null;

        // Mismo mensaje si el usuario no existe o la contraseña no coincide.
        if (!cuenta || !this.#seguridad.comparar(password, cuenta.password_hash, cuenta.password_sal)) {
            return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        }

        res.json({
            mensaje: 'Inicio de sesión correcto.',
            usuario: cuenta.nombre,
            token: this.#seguridad.token(cuenta.id, cuenta.nombre)
        });
    };

    /**
     * Genera un código, guarda su huella y lo envía por correo.
     * @returns {Promise<'creado'|'espera'|'limite'>}
     */
    async #enviarCodigo(solicitud, correo) {
        const codigo = this.#seguridad.codigo();
        const estado = await this.#codigos.crear(
            solicitud,
            this.#seguridad.huella(`${solicitud}:${codigo}`),
            this.#minutosCodigo
        );

        if (estado === 'creado') {
            await this.#correo.enviar(correo, codigo, this.#minutosCodigo);
        }
        return estado;
    }
}

module.exports = CuentaControlador;
