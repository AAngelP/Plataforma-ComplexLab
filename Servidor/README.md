# ComplexLab · Servidor (Prototipo 3)

API REST en **Node.js 20 + Express 5**, organizada en **MVC**. Corre en **Render**, guarda los datos en **Neon (PostgreSQL)** y envía los correos de verificación con la **API HTTPS de Brevo**. El cliente (SPA) se publica por separado en GitHub Pages.

## Estructura

| Carpeta / archivo | Contenido |
|---|---|
| `server.js` | Valida el entorno, inicia Express en el puerto de Render y cierra el Pool al apagarse |
| `app.js` | CORS, `express.json({limit:'20kb'})`, reescritura de URL, estáticos, rutas y manejo de errores; crea e inyecta servicios, modelos y controladores |
| `config/` | `entorno.js` (variables de entorno) y `baseDatos.js` (Pool de `pg` con TLS: `consultar`, `transaccion`, `cerrar`) |
| `modelos/` | `CatalogoModelo`, `UsuarioModelo`, `PendienteModelo`, `CodigoModelo`, `ProgresoModelo` (todo el SQL está aquí) |
| `controladores/` | `ContenidoControlador`, `CuentaControlador`, `ProgresoControlador` (sin HTML ni SQL) |
| `rutas/index.js` | Enrutador: endpoint → operación del controlador |
| `middleware/` | `autenticador.js` (Bearer) y `reescritorUrls.js` |
| `servicios/` | `seguridad.js` (scrypt, AES-256-GCM, HMAC, token, HKDF), `correo.js` (Brevo), `plantilla.js` |
| `vistas/` | Vistas HTML; `fragmentos/` (tarjetas) y `correo/` (plantilla del correo) |
| `CSSvistas/`, `js/`, `simulaciones/`, `imagenes/`, `fondos/` | Recursos estáticos |
| `sql/esquema.sql` | Tablas `usuario`, `registro_pendiente`, `codigo_verificacion`, `progreso` |
| `render.yaml` | Blueprint del Web Service |

## Endpoints

| Método y ruta | Operación |
|---|---|
| GET `/health` | Health check de Render |
| GET `/api/configuracion` | `ContenidoControlador.configuracion()` |
| GET `/api/variable-compleja` | `modulos()` |
| GET `/api/variable-compleja/:modulo` | `temas()` |
| GET `/api/contenido-tema/:id` | `teoria()` |
| GET `/api/simulaciones` | `catalogoSim()` |
| GET `/api/sobre-nosotros` | `nosotros()` |
| GET `/api/cargar-juego/:id` | `juego()` |
| GET `/api/examen-algebra`, `-derivacion`, `-integracion` | `examen()` |
| GET `/api/vistas/:vista` | `CuentaControlador.vista()` (inicio-sesion, registro, verificar-correo; sin caché) |
| POST `/api/registro` | `registrar()` → 201 `{ solicitud, correo }` · 400 · 409 · 502 |
| POST `/api/verificar-correo` | `verificar()` → 201 `{ usuario, token }` · 400 · 409 · 410 · 429 |
| POST `/api/reenviar-codigo` | `reenviar()` → 200 · 410 · 429 · 502 |
| POST `/api/iniciar-sesion` | `entrar()` → 200 `{ usuario, token }` · 401 |
| GET `/api/mi-progreso` | `ProgresoControlador.vista()` |
| POST `/api/progreso` | `autenticar` + `guardar()` → 201 · 200 (intento ya guardado) · 400 · 401 |
| GET `/api/progreso` | `autenticar` + `consultar()` → `{ usuario, historial, estadisticas }` |
| GET `/api/scripts/auth` | Script del cliente de autenticación |

## Variables de entorno

| Variable | Ejemplo | Uso |
|---|---|---|
| `NODE_ENV` | `production` | Activa validaciones estrictas y caché de plantillas |
| `DATABASE_URL` | `postgresql://…-pooler….neon.tech/neondb?sslmode=require` | Cadena **-pooler** de Neon |
| `CLAVE_MAESTRA` | 64 caracteres hex | Deriva las claves AES, HMAC y de token. **No se cambia después de registrar usuarios** |
| `BASE_URL` | `https://complexlab-servidor.onrender.com` | URL pública (si falta se usa `RENDER_EXTERNAL_URL`) |
| `ORIGENES_PERMITIDOS` | `https://complexlab.github.io` | Orígenes del cliente, separados por coma, sin `/` final |
| `BREVO_API_KEY` | `xkeysib-…` | Clave de API de Brevo |
| `CORREO_REMITENTE` | `tu.correo@gmail.com` | Remitente verificado en Brevo |
| `MINUTOS_CODIGO` | `10` | Vigencia del código (opcional) |
| `HORAS_TOKEN` | `8` | Vigencia de la sesión (opcional) |

Genera la clave maestra con `npm run clave` (o `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).

## Ejecución local

```bash
cp .env.ejemplo .env      # y rellena los valores
npm install
npm run dev               # node --env-file=.env server.js → http://localhost:5000
```

Sin `BREVO_API_KEY` (y con `NODE_ENV=development`) el código de verificación se imprime en la consola del servidor. En el cliente, cambia `window.COMPLEXLAB_API_URL` a `http://localhost:5000` en `index.html` y agrega su origen (p. ej. `http://127.0.0.1:5500`) a `ORIGENES_PERMITIDOS`.

## Despliegue

1. **Neon:** crea el proyecto, ejecuta `sql/esquema.sql` en *SQL Editor* y copia la cadena de *Connect* con *Connection pooling* activado.
2. **Brevo:** verifica el remitente, genera una clave de API y desactiva el bloqueo de IP desconocidas para claves de API (*Security → Authorized IPs*), porque Render no tiene IP fija.
3. **Render:** Web Service desde este repositorio, Build `npm install`, Start `npm start`, Health check `/health` y las variables anteriores.
4. **GitHub Pages:** publica el repositorio del cliente desde `main`. Antes de una revisión, abre `/health` para despertar el servicio.

## Contenido teórico de los temas

Las vistas `vistas/tema-*.html` se generan a partir de `herramientas/teoria/fuentes/`.
Las fuentes son HTML normal donde las fórmulas se escriben en LaTeX entre `$...$`
(en línea) o `$$...$$` (centradas). Para editar una lección:

1. Cambia el archivo en `herramientas/teoria/fuentes/`.
2. Ejecuta `npm run construir-teoria` (solo necesita Python 3, sin dependencias).
3. El script convierte las fórmulas a MathML y escribe `vistas/tema-*.html`.

El diseño de las lecciones está en `CSSvistas/teoria.css`.
