# Simulaciones de ComplexLab

Código fuente de las seis simulaciones interactivas. Cada carpeta contiene el componente principal de una aplicación de React (`App.jsx` o `App.js`) y su hoja de estilos (`App.css`). Las versiones ya compiladas que usa la plataforma están en `Servidor/simulaciones/`.

| Carpeta | Simulación | Carpeta compilada en `Servidor/simulaciones/` |
|---|---|---|
| `cazadorcomplejo/` | Suma, resta, multiplicación y división | `cazador-complejo/` |
| `dmoivre/` | Teorema de De Moivre: rotaciones en un videojuego | `demoivre-rotaciones/` |
| `mapeos/` | Mapeo conformal de la Tierra | `mapeos/` |
| `armonicos/` | Reconstrucción de audio mediante funciones complejas | `armonicos/` |
| `cauchy/` | Túnel de flujo: fuentes, sumideros y vórtices | `cauchy/` |
| `residuo/` | Circuito RLC y teorema del residuo | `residuo/` |

Las simulaciones solo dependen de `react` y `react-dom`.

## Ejecutar una simulación

Las simulaciones se crearon con Create React App. Para ejecutar una, por ejemplo `cauchy`:

```
npx create-react-app cauchy
cd cauchy
```

1. Reemplaza `src/App.js` y `src/App.css` por los archivos de la carpeta `cauchy/` de este repositorio (si el archivo es `App.jsx`, borra `src/App.js` y copia `App.jsx` en su lugar).
2. Ejecuta `npm start` y abre http://localhost:3000.

## Compilar para la plataforma

1. En el `package.json` del proyecto agrega `"homepage": "."`, para que la compilación use rutas relativas.
2. Ejecuta `npm run build`.
3. Copia el contenido de la carpeta `build/` a la carpeta correspondiente de `Servidor/simulaciones/` (ver la tabla).

## Licencia

MIT, igual que el resto del repositorio (ver [LICENSE](../LICENSE)).
