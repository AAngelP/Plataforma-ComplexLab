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

- `cliente/` — interfaz (HTML, CSS y JavaScript), publicada en GitHub Pages.
- `servidor/` — API en Node.js con Express (arquitectura MVC), desplegada en Render.
- `simulaciones/` — código fuente de las seis simulaciones en React.

Base de datos: PostgreSQL en Neon. Correo de verificación: API de Brevo.

## Ejecución local

1. Instala Node.js.
2. En `servidor/`, copia `.env.example` a `.env` y llena las variables.
3. Ejecuta `npm install` y después `npm start`.
4. Crea las tablas con `servidor/sql/esquema.sql`.

## Licencia

El código fuente se distribuye bajo la licencia MIT (ver [LICENSE](LICENSE)).
Esta licencia no aplica al documento técnico del Trabajo Terminal, que se rige por la Advertencia de ESCOM y, en el Repositorio Institucional de Tesis del IPN, por la licencia CC BY-NC-ND 4.0.
