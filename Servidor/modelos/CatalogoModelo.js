'use strict';

/* =========================================================
   CatalogoModelo
   Contenido académico fijo de la plataforma: módulos, temas,
   simulaciones, exámenes y la sección "Sobre nosotros".
   No usa la base de datos (no cambia entre usuarios).
   Las rutas son relativas al servidor; el controlador las
   convierte en URL absolutas con Plantilla.url().
   ========================================================= */

const MODULOS = [
    { id: 'algebra', titulo: 'Álgebra Compleja', imagen: '/imagenes/algebra.png', activo: true },
    { id: 'derivacion', titulo: 'Derivación Compleja', imagen: '/imagenes/derivacion.png', activo: false },
    { id: 'integracion', titulo: 'Integración Compleja', imagen: '/imagenes/integracion.png', activo: false }
];

const TEMAS = {
    algebra: [
        {
            id: 'suma-compleja',
            titulo: 'Números Complejos y Suma',
            color: 'rgba(74, 189, 172, 0.2)',
            descripcion: 'Desde cero: qué es i, la forma a + bi, el plano complejo y cómo sumar y restar sin equivocarte con los signos.',
            simulacion: 'cazador',
            archivo: 'tema-suma.html'
        },
        {
            id: 'multiplicacion-compleja',
            titulo: 'Multiplicación y Forma Polar',
            color: 'rgba(52, 152, 219, 0.2)',
            descripcion: 'Multiplica en forma a + bi, calcula módulo y argumento, convierte entre forma rectangular y polar, y multiplica en polar sumando ángulos.',
            simulacion: null,
            archivo: 'tema-multiplicacion.html'
        },
        {
            id: 'teorema-demoivre',
            titulo: 'Teorema de De Moivre',
            color: 'rgba(241, 196, 15, 0.2)',
            descripcion: 'Eleva un complejo a cualquier potencia en dos pasos: eleva el módulo y multiplica el ángulo. Incluye raíces n-ésimas.',
            simulacion: 'demoivre',
            archivo: 'tema-demoivre.html'
        }
    ],
    derivacion: [
        {
            id: 'bases-derivacion',
            titulo: 'Bases de Derivación Compleja',
            color: 'rgba(74, 189, 172, 0.2)',
            descripcion: 'La derivada compleja, por qué el límite debe coincidir por todos los caminos, reglas de derivación y funciones que no son derivables.',
            simulacion: 'cauchy',
            archivo: 'tema-bases-derivacion.html'
        },
        {
            id: 'derivacion-nivel-medio',
            titulo: 'Derivación Nivel Medio',
            color: 'rgba(52, 152, 219, 0.2)',
            descripcion: 'Tabla de derivadas y regla de la cadena aplicada a exponenciales, senos, cosenos y el logaritmo principal.',
            simulacion: 'mapeos',
            archivo: 'tema-derivacion-medio.html'
        },
        {
            id: 'cauchy-riemann-laplace',
            titulo: 'Cauchy-Riemann, Analiticidad y Laplace',
            color: 'rgba(241, 196, 15, 0.2)',
            descripcion: 'Ecuaciones de Cauchy-Riemann, criterios para comprobar funciones analíticas y verificación de funciones armónicas con la ecuación de Laplace.',
            simulacion: 'armonicos',
            archivo: 'tema-cauchy-riemann.html'
        }
    ],
    integracion: [
        {
            id: 'bases-integracion',
            titulo: 'Bases de Integración Compleja',
            color: 'rgba(74, 189, 172, 0.2)',
            descripcion: 'Contornos y su parametrización, la integral clave ∮ k/(z − z₀)ⁿ dz y la acotación con la desigualdad ML.',
            simulacion: null,
            archivo: 'tema-bases-integracion.html'
        },
        {
            id: 'integral-cauchy',
            titulo: 'Integral de Cauchy',
            color: 'rgba(52, 152, 219, 0.2)',
            descripcion: 'Teorema de Cauchy-Goursat, independencia de la trayectoria y Fórmula Integral de Cauchy para derivadas de orden superior.',
            simulacion: null,
            archivo: 'tema-integral-cauchy.html'
        },
        {
            id: 'teorema-residuo',
            titulo: 'Teorema del Residuo',
            color: 'rgba(241, 196, 15, 0.2)',
            descripcion: 'Clasificación de singularidades aisladas, cálculo de residuos y evaluación de integrales cerradas mediante el Teorema de los Residuos.',
            simulacion: 'residuo',
            archivo: 'tema-teorema-residuo.html'
        }
    ]
};

// carpeta: subcarpeta dentro de /simulaciones con el build de React.
const SIMULACIONES = [
    { id: 'cazador', titulo: 'Suma, resta, multiplicación y división', imagen: '/imagenes/imgcazador-complejo.png', carpeta: 'cazador-complejo' },
    { id: 'demoivre', titulo: 'Teorema de De Moivre: rotaciones en un videojuego', imagen: '/imagenes/demoivre-rotaciones.png', carpeta: 'demoivre-rotaciones' },
    { id: 'mapeos', titulo: 'Mapeo conformal de la Tierra', imagen: '/imagenes/mapeos.png', carpeta: 'mapeos' },
    { id: 'armonicos', titulo: 'Reconstrucción de audio mediante funciones complejas', imagen: '/imagenes/armonicos.png', carpeta: 'armonicos' },
    { id: 'cauchy', titulo: 'Túnel de flujo: fuentes, sumideros y vórtices', imagen: '/imagenes/cauchy.png', carpeta: 'cauchy' },
    { id: 'residuo', titulo: 'Circuito RLC y Teorema del Residuo', imagen: '/imagenes/residuo.png', carpeta: 'residuo' }
];

// Ids anteriores que siguen funcionando (enlaces guardados antes del cambio de nombre).
const ALIAS_SIMULACIONES = { raicesypotencias: 'demoivre' };

// Módulos con examen de 10 preguntas aleatorias.
const EXAMENES = {
    algebra: { titulo: 'Álgebra Compleja', archivo: 'examen-algebra.html', totalPreguntas: 10 },
    derivacion: { titulo: 'Derivación Compleja', archivo: 'examen-derivacion.html', totalPreguntas: 10 },
    integracion: { titulo: 'Integración Compleja', archivo: 'examen-integracion.html', totalPreguntas: 10 }
};

const NOSOTROS = {
    mision: 'Proveer a los estudiantes de la Escuela Superior de Cómputo (ESCOM) una herramienta interactiva y visual que facilite la comprensión profunda de la Variable Compleja, conectando la teoría matemática con aplicaciones reales en sistemas computacionales.',
    vision: 'Ser la plataforma de simulación matemática referente dentro de la ESCOM, impulsando el rendimiento académico y el desarrollo de software basado en modelos analíticos complejos.',
    objetivos: [
        'Desarrollar módulos interactivos de mapeo conformal aplicados a procesamiento de señales.',
        'Facilitar la visualización de series de Laurent y residuos para el análisis de sistemas estables.',
        'Integrar herramientas de simulación accesibles desde cualquier navegador para la comunidad estudiantil.'
    ]
};

class CatalogoModelo {
    modulos() {
        return MODULOS.map(m => ({ ...m }));
    }

    modulo(id) {
        const m = MODULOS.find(x => x.id === id);
        return m ? { ...m } : null;
    }

    temas(idModulo) {
        return TEMAS[idModulo] ? TEMAS[idModulo].map(t => ({ ...t })) : null;
    }

    tema(id) {
        for (const lista of Object.values(TEMAS)) {
            const t = lista.find(x => x.id === id);
            if (t) return { ...t };
        }
        return null;
    }

    simulaciones() {
        return SIMULACIONES.map(s => ({ ...s }));
    }

    simulacion(id) {
        const real = ALIAS_SIMULACIONES[id] || id;
        const s = SIMULACIONES.find(x => x.id === real);
        return s ? { ...s } : null;
    }

    nosotros() {
        return { ...NOSOTROS, objetivos: [...NOSOTROS.objetivos] };
    }

    /** Sin argumento: lista de ids. Con id: datos del examen o null. */
    modulosExamen(id) {
        if (id === undefined) return Object.keys(EXAMENES);
        return EXAMENES[id] ? { id, ...EXAMENES[id] } : null;
    }
}

module.exports = CatalogoModelo;
