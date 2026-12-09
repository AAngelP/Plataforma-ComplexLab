# ComplexLab

Aplicación web educativa para aprender variable compleja. Reúne la teoría de nueve temas de álgebra, derivación e integración compleja, seis simulaciones interactivas aplicadas a sistemas computacionales, exámenes de autoevaluación y el seguimiento del progreso de cada estudiante.

**Sitio:** https://aangelp.github.io/ComplexLab.github.io/

Trabajo Terminal 2026-B090 · Escuela Superior de Cómputo, Instituto Politécnico Nacional.

## Simulaciones

| Simulación | Concepto |
|---|---|
| Suma, resta, multiplicación y división | Operaciones en el plano de Argand |
| Rotaciones en un videojuego | Teorema de De Moivre |
| Mapeo conformal de la Tierra | Proyección de Mercator, w = −i ln z |
| Reconstrucción de audio | Ecuaciones de Cauchy-Riemann y funciones armónicas |
| Túnel de flujo | Potencial complejo, fuentes, sumideros y vórtices |
| Circuito RLC | Teorema del residuo |

## Estructura

| Carpeta | Contenido |
|---|---|
| `Cliente/` | Interfaz (HTML, CSS y JavaScript), publicada en GitHub Pages. |
| `Servidor/` | API REST en Node.js 20 con Express 5 (arquitectura MVC), desplegada en Render. Incluye las vistas, los exámenes y las simulaciones ya compiladas en `Servidor/simulaciones/`. Ver [Servidor/README.md](Servidor/README.md). |
| `Servidor/sql/esquema.sql` | Tablas `usuario`, `registro_pendiente`, `codigo_verificacion` y `progreso`. |
| `simulaciones/` | Código fuente de las seis simulaciones en React. Ver [simulaciones/README.md](simulaciones/README.md). |

Base de datos: PostgreSQL en Neon. Correo de verificación: API HTTPS de Brevo.

## Ejecución local

1. Instala Node.js 20 o superior.
2. Crea una base de datos PostgreSQL (por ejemplo, en Neon) y ejecuta `Servidor/sql/esquema.sql` en su editor SQL.
3. En `Servidor/`, crea un archivo `.env` con las variables que se describen en [Servidor/README.md](Servidor/README.md). El archivo `.env` nunca se sube al repositorio.
4. En `Servidor/` ejecuta:
   ```
   npm install
   npm run dev
   ```
   `npm run dev` lee el archivo `.env`; `npm start` es el comando que usa Render, donde las variables se configuran en el panel del servicio.
5. Sirve la carpeta `Cliente/` con un servidor local, por ejemplo `npx serve Cliente`. Por defecto el cliente usa la API publicada en Render; para usar la local (puerto 5000), define `window.COMPLEXLAB_API_URL = 'http://localhost:5000'` antes de cargar `JS/scriptprincipal.js` y agrega el origen local a `ORIGENES_PERMITIDOS`.

## Licencia

El código fuente se distribuye bajo la licencia MIT (ver [LICENSE](LICENSE)).

Esta licencia no aplica al documento técnico del Trabajo Terminal, que se rige por la Advertencia de ESCOM y, en el Repositorio Institucional de Tesis del IPN, por la licencia CC BY-NC-ND 4.0.
