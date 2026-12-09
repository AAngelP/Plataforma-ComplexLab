import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "./App.css";

/* =====================================================================
   Operaciones básicas con números complejos
   ---------------------------------------------------------------------
   z₁ = a + bi,  z₂ = c + di
     suma            z₁ + z₂ = (a + c) + (b + d)i          (paralelogramo)
     resta           z₁ − z₂ = (a − c) + (b − d)i          (z₁ + (−z₂))
     multiplicación  z₁z₂ = (ac − bd) + (ad + bc)i         (módulos ×, argumentos +)
     división        z₁/z₂ = [(ac + bd) + (bc − ad)i]/(c² + d²)   (módulos ÷, argumentos −)
   ===================================================================== */

const TUTORIAL_KEY = "complexlab-operaciones-tutorial-visto";
const DEG = Math.PI / 180;
const ANIM_SECONDS = 2.2;

const OPS = {
  suma: { sym: "+", tex: "+", name: "Suma", verb: "sumar", color: "#70d9d0" },
  resta: { sym: "−", tex: "-", name: "Resta", verb: "restar", color: "#ffd166" },
  mult: { sym: "×", tex: "\\cdot", name: "Multiplicación", verb: "multiplicar", color: "#fb7aa0" },
  div: { sym: "÷", tex: "/", name: "División", verb: "dividir", color: "#c8a8ff" }
};
const OP_IDS = ["suma", "resta", "mult", "div"];

const PRESETS = [
  { id: "basico", name: "3 + 2i y 1 + 4i", z1: [3, 2], z2: [1, 4] },
  { id: "i", name: "Multiplicar por i", z1: [3, 1], z2: [0, 1], op: "mult" },
  { id: "conj", name: "z por su conjugado", z1: [2, 3], z2: [2, -3], op: "mult" },
  { id: "opuestos", name: "Opuestos", z1: [2, 1.5], z2: [-2, -1.5], op: "suma" },
  { id: "div", name: "(4 + 2i) / (1 − i)", z1: [4, 2], z2: [1, -1], op: "div" },
  { id: "reales", name: "Solo reales", z1: [3, 0], z2: [-2, 0] }
];

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const fmt = (n, d = 4) => (Number.isFinite(n) ? n.toFixed(d) : "—");

/* ---------------------------------------------------------------------
   Aritmética compleja
   --------------------------------------------------------------------- */
const cx = (re, im = 0) => ({ re, im });
const cadd = (a, b) => cx(a.re + b.re, a.im + b.im);
const csub = (a, b) => cx(a.re - b.re, a.im - b.im);
const cmul = (a, b) => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const cdiv = (a, b) => { const d = b.re * b.re + b.im * b.im; return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
const conj = a => cx(a.re, -a.im);
const cabs = a => Math.hypot(a.re, a.im);
const cargDeg = a => (a.re === 0 && a.im === 0 ? 0 : Math.atan2(a.im, a.re) / DEG);
const cscale = (a, k) => cx(a.re * k, a.im * k);
const polar = (r, aDeg) => cx(r * Math.cos(aDeg * DEG), r * Math.sin(aDeg * DEG));
const wrapDeg = a => { const w = ((a % 360) + 540) % 360 - 180; return w === -180 ? 180 : w; };
const isZero = z => Math.abs(z.re) < 1e-12 && Math.abs(z.im) < 1e-12;

function operate(op, z1, z2) {
  if (op === "suma") return cadd(z1, z2);
  if (op === "resta") return csub(z1, z2);
  if (op === "mult") return cmul(z1, z2);
  return isZero(z2) ? null : cdiv(z1, z2);
}

/* Camino animado de z₁ al resultado: traslación (±) o giro con escala (×, ÷). */
function pathPoint(op, z1, z2, t) {
  if (op === "suma") return cadd(z1, cscale(z2, t));
  if (op === "resta") return csub(z1, cscale(z2, t));
  const r = cabs(z2), a = cargDeg(z2);
  if (op === "mult") return cmul(z1, polar(r ** t, a * t));
  if (r === 0) return z1;
  return cmul(z1, polar(r ** -t, -a * t));
}

function quadrant(z) {
  if (isZero(z)) return "el origen (argumento no definido; se toma 0°)";
  if (z.im === 0) return z.re > 0 ? "el eje real positivo" : "el eje real negativo";
  if (z.re === 0) return z.im > 0 ? "el eje imaginario positivo" : "el eje imaginario negativo";
  if (z.re > 0) return z.im > 0 ? "el cuadrante I" : "el cuadrante IV";
  return z.im > 0 ? "el cuadrante II" : "el cuadrante III";
}
function nf(v, d = 4) {
  if (!Number.isFinite(v)) return "\\infty";
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e6 || a < 1e-4)) {
    const e = Math.floor(Math.log10(a));
    return `${(v / 10 ** e).toFixed(3)}\\times10^{${e}}`;
  }
  const r = Number(v.toFixed(d));
  return Object.is(r, -0) ? "0" : String(r);
}
const sg = v => (v < 0 ? `- ${nf(-v)}` : `+ ${nf(v)}`);
const pz = v => (v < 0 ? `(${nf(v)})` : nf(v));
const cnum = (z, d = 4) => {
  if (Math.abs(z.im) < 1e-12 * Math.max(1, Math.abs(z.re))) return nf(z.re, d);
  const co = v => (nf(v, d) === "1" ? "" : `${nf(v, d)}\\,`);
  if (Math.abs(z.re) < 1e-12 * Math.max(1, Math.abs(z.im))) return z.im < 0 ? `-${co(-z.im)}i` : `${co(z.im)}i`;
  return `${nf(z.re, d)} ${z.im < 0 ? "-" : "+"} ${co(Math.abs(z.im))}i`;
};
const ctext = (z, d = 3) => {
  if (Math.abs(z.im) < 5e-13 * Math.max(1, Math.abs(z.re))) return fmt(z.re, d);
  return `${fmt(z.re, d)} ${z.im < 0 ? "−" : "+"} ${fmt(Math.abs(z.im), d)}i`;
};
const deg = (v, d = 1) => `${nf(v, d)}^{\\circ}`;
const TEX_SYMBOLS = {
  alpha: "α", beta: "β", theta: "θ", pi: "π", phi: "φ", varphi: "φ", psi: "ψ", lambda: "λ", rho: "ρ", kappa: "κ", gamma: "γ", Gamma: "Γ", zeta: "ζ", mu: "μ", omega: "ω",
  Omega: "Ω", Delta: "Δ", sigma: "σ", tau: "τ", infty: "∞", partial: "∂", nabla: "∇"
};
const TEX_IDENT = new Set(["infty", "partial", "nabla"]);
const TEX_OPS = {
  cdot: "·", times: "×", approx: "≈", to: "→", Rightarrow: "⇒", le: "≤", ge: "≥", neq: "≠", ne: "≠",
  pm: "±", in: "∈", ldots: "…", cdots: "⋯", equiv: "≡", mid: "|", "|": "‖", implies: "⟹", longleftrightarrow: "⟷", checkmark: "✓", mapsto: "↦", circ: "°"
};
const TEX_FUNCS = new Set(["sen", "cos", "tan", "Re", "Im", "ln", "exp", "arg", "Res"]);
const TEX_CAL = { H: "ℋ", F: "ℱ", L: "ℒ" };
const TEX_SPACES = { ",": "0.17em", ";": "0.28em", quad: "1em", qquad: "2em" };
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function texTokens(src) {
  const t = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "\\") {
      const m = /^\\([A-Za-z]+|.)/.exec(src.slice(i));
      const name = m[1];
      i += m[0].length;
      if (["text", "mathcal", "mathrm"].includes(name) && src[i] === "{") {
        const end = src.indexOf("}", i);
        t.push({ k: "raw", n: name, v: src.slice(i + 1, end) });
        i = end + 1;
      } else t.push({ k: "cmd", v: name });
    } else if (/[0-9.]/.test(c)) {
      const m = /^[0-9]*\.?[0-9]+/.exec(src.slice(i)) || [c];
      t.push({ k: "num", v: m[0] }); i += m[0].length;
    } else if ("{}^_".includes(c)) { t.push({ k: c }); i++; }
    else if (/[A-Za-z]/.test(c)) { t.push({ k: "id", v: c }); i++; }
    else { t.push({ k: "op", v: c }); i++; }
  }
  return t;
}

function tex(src, block = false) {
  const tk = texTokens(src);
  let p = 0;
  const peek = () => tk[p] || {};
  const take = () => tk[p++];

  const list = () => {
    const parts = [];
    for (;;) {
      const t = peek();
      if (!t.k || t.k === "}" || (t.k === "cmd" && t.v === "right")) break;
      if (t.k === "op" && (t.v === "-" || t.v === "+") && isPrefix(parts)) {
        take(); parts.push(`<mo form="prefix">${t.v === "-" ? "−" : "+"}</mo>`); continue;
      }
      parts.push(scripted());
    }
    return parts.join("");
  };
  const isPrefix = parts => {
    if (!parts.length) return true;
    const last = parts[parts.length - 1];
    if (!last.startsWith("<mo")) return false;
    const m = />([^<]*)<\/mo>$/.exec(last);
    return !(m && [")", "]", "|", "′"].includes(m[1]));
  };
  const group = () => {
    if (peek().k === "{") { take(); const inner = list(); take(); return `<mrow>${inner}</mrow>`; }
    return atom();
  };
  const scripted = () => {
    const t = peek();
    const big = t.k === "cmd" && ["int", "oint", "sum", "lim", "underbrace"].includes(t.v);
    const base = atom();
    let sub = null, sup = null;
    while (peek().k === "_" || peek().k === "^") {
      if (take().k === "_") sub = group(); else sup = group();
    }
    if (big && t.v !== "int" && t.v !== "oint") {
      if (sub && sup) return `<munderover>${base}${sub}${sup}</munderover>`;
      if (sub) return `<munder>${base}${sub}</munder>`;
    }
    if (sub && sup) return `<msubsup>${base}${sub}${sup}</msubsup>`;
    if (sub) return `<msub>${base}${sub}</msub>`;
    if (sup) return `<msup>${base}${sup}</msup>`;
    return base;
  };
  const atom = () => {
    const t = take();
    if (!t) return "";
    if (t.k === "num") return `<mn>${t.v}</mn>`;
    if (t.k === "id") return `<mi>${t.v}</mi>`;
    if (t.k === "{") { const inner = list(); take(); return `<mrow>${inner}</mrow>`; }
    if (t.k === "raw") {
      if (t.n === "text") return `<mtext>${esc(t.v).replace(/^ +| +$/g, m => "\u00a0".repeat(m.length))}</mtext>`;
      if (t.n === "mathcal") return `<mi mathvariant="normal">${TEX_CAL[t.v] || esc(t.v)}</mi>`;
      return `<mi mathvariant="normal">${esc(t.v)}</mi>`;
    }
    if (t.k === "op") {
      if (t.v === "-") return "<mo>−</mo>";
      if (t.v === "'") return "<mo>′</mo>";
      if (t.v === "|") return `<mo stretchy="false" lspace="0" rspace="0">|</mo>`;
      if ("()[]".includes(t.v)) return `<mo stretchy="false">${t.v}</mo>`;
      if (t.v === "/") return `<mo lspace="0.05em" rspace="0.05em">/</mo>`;
      return `<mo>${esc(t.v)}</mo>`;
    }
    const n = t.v;
    if (TEX_SYMBOLS[n]) return TEX_IDENT.has(n) ? `<mi mathvariant="normal">${TEX_SYMBOLS[n]}</mi>` : `<mi>${TEX_SYMBOLS[n]}</mi>`;
    if (TEX_OPS[n]) return `<mo>${esc(TEX_OPS[n])}</mo>`;
    if (TEX_FUNCS.has(n)) {
      const next = peek();
      const space = next.k === "op" && "([".includes(next.v) ? "" : `<mspace width="0.17em"/>`;
      return `<mi mathvariant="normal">${n}</mi><mo>&#x2061;</mo>${space}`;
    }
    if (TEX_SPACES[n]) return `<mspace width="${TEX_SPACES[n]}"/>`;
    if (n === "int") return `<mo largeop="true" movablelimits="false">∫</mo>`;
    if (n === "oint") return `<mo largeop="true" movablelimits="false">∮</mo>`;
    if (n === "sum") return `<mo largeop="true" movablelimits="false">∑</mo>`;
    if (n === "lim") return `<mo movablelimits="false">lim</mo>`;
    if (n === "frac") { const a = group(), b = group(); return `<mfrac>${a}${b}</mfrac>`; }
    if (n === "sqrt") return `<msqrt>${group()}</msqrt>`;
    if (n === "underbrace") return `<munder><mrow>${group()}</mrow><mo stretchy="true">⏟</mo></munder>`;
    if (n === "bar" || n === "overline") return `<mover accent="true">${group()}<mo stretchy="true">¯</mo></mover>`;
    if (n === "big" || n === "Big") return "";
    if (n === "hat") return `<mover accent="true">${group()}<mo>^</mo></mover>`;
    if (n === "hl" || n === "ok") return `<mrow class="ra-m-${n}">${group()}</mrow>`;
    if (n === "left") {
      const open = take(), inner = list(); take(); const close = take();
      const d = x => (x.k === "op" && x.v === "." ? "" : `<mo>${esc(x.v)}</mo>`);
      return `<mrow>${d(open)}${inner}${d(close)}</mrow>`;
    }
    if (n === "{" || n === "}") return `<mo stretchy="false">${n}</mo>`;
    return `<mi>${esc(n)}</mi>`;
  };

  return `<math${block ? ' display="block"' : ""}>${list()}</math>`;
}

/* Fórmula larga partida en renglones alineados a la izquierda. */
function TexLines({ lines, accent = false }) {
  const html = useMemo(() => lines.map(l => tex(l, true)).join(""), [lines]);
  return <div className={`ra-math ra-math-lines ${accent ? "ra-math-accent" : ""}`} dangerouslySetInnerHTML={{ __html: html }}/>;
}


function TutorialOverlay({ index, onSkip, onNext, onPrev }) {
  const step = TOUR_STEPS[index];
  const cardRef = useRef(null);
  const [position, setPosition] = useState(null);

  useLayoutEffect(() => {
    if (!step) return undefined;
    let frame = 0;
    const place = () => {
      const card = cardRef.current;
      if (!card) return;
      const width = card.offsetWidth, height = card.offsetHeight, gap = 14;
      const target = step.target && document.querySelector(`[data-tour="${step.target}"]`);
      if (!target) { setPosition({ left: (window.innerWidth - width) / 2, top: (window.innerHeight - height) / 2 }); return; }
      const r = target.getBoundingClientRect();
      const options = [
        { left: r.right + gap, top: r.top }, { left: r.left - width - gap, top: r.top },
        { left: r.left, top: r.bottom + gap }, { left: r.left, top: r.top - height - gap }
      ].map(p => ({ left: clamp(p.left, 10, window.innerWidth - width - 10), top: clamp(p.top, 10, window.innerHeight - height - 10), raw: p }));
      const fits = p => p.raw.left >= 10 && p.raw.left + width <= window.innerWidth - 10 && p.raw.top + height <= window.innerHeight - 10 && p.raw.top >= 10;
      const chosen = options.find(fits) || { left: clamp(window.innerWidth - width - 16, 10, window.innerWidth), top: window.innerHeight - height - 16 };
      setPosition({ left: chosen.left, top: chosen.top });
    };
    const target = step.target && document.querySelector(`[data-tour="${step.target}"]`);
    if (target) target.scrollIntoView({ block: "center", behavior: "smooth" });
    const tick = () => { place(); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    const stop = setTimeout(() => cancelAnimationFrame(frame), 900);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { passive: true });
    return () => { cancelAnimationFrame(frame); clearTimeout(stop); window.removeEventListener("resize", place); window.removeEventListener("scroll", place); };
  }, [index, step]);

  useEffect(() => {
    const key = e => { if (e.key === "Escape") onSkip(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onSkip]);

  if (!step) return null;
  const total = TOUR_STEPS.length - 1;
  return <div className={`tutorial-layer ${step.target ? "" : "tutorial-dim"}`}>
    <section ref={cardRef} className={`tutorial-card ${step.intro ? "tutorial-intro" : ""}`} style={position ? { left: position.left, top: position.top } : { visibility: "hidden" }} role="dialog" aria-modal="false" aria-labelledby="tutorial-title">
      <button className="tutorial-close" type="button" onClick={onSkip} aria-label="Cerrar la guía">×</button>
      <div className="tutorial-progress"><span>{step.intro ? "INTRODUCCIÓN" : `GUÍA · ${index} DE ${total}`}</span><div className="tutorial-track"><div style={{ width: `${index / total * 100}%` }}/></div></div>
      <h2 id="tutorial-title">{step.title}</h2>
      <p>{step.body}</p>
      {step.detail && <div className="tutorial-detail">{step.detail}</div>}
      <div className="tutorial-actions">
        {step.intro ? <button className="ghost-button" type="button" onClick={onSkip}>Saltar guía</button> : <button className="ghost-button" type="button" onClick={onPrev}>← Anterior</button>}
        <button className="primary-button" type="button" onClick={onNext} autoFocus>{step.intro ? "Comenzar" : index === total ? "Finalizar" : "Siguiente"} →</button>
      </div>
    </section>
  </div>;
}
function HelpPanel({ tab, open, onToggle }) {
  const help = HELP[tab];
  return <section className={`help-panel ${open ? "open" : ""}`}>
    <button className="help-toggle" type="button" onClick={onToggle} aria-expanded={open}>
      <span className="help-icon">?</span>{help.title}<span className="help-caret">{open ? "Ocultar" : "Mostrar"}</span>
    </button>
    {open && <ul>{help.items.map(([k, v]) => <li key={k}><b>{k}:</b> {v}</li>)}</ul>}
  </section>;
}
function Slider({ label, unit, value, min, max, step, onChange, digits = 2 }) {
  return <label className="slider">
    <span className="slider-top"><span>{label}</span><b>{fmt(value, digits)} {unit}</b></span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))}/>
  </label>;
}
function Tex({ t, block = false, className = "" }) {
  const html = useMemo(() => tex(t, block), [t, block]);
  return block
    ? <div className={`eq ${className}`} dangerouslySetInnerHTML={{ __html: html }}/>
    : <span className="eq-inline" dangerouslySetInnerHTML={{ __html: html }}/>;
}

/* ---------------------------------------------------------------------
   Plano complejo con la construcción geométrica de cada operación
   --------------------------------------------------------------------- */
/* Extensión "redonda" del plano: 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8 × 10ᵏ */
const niceExtent = v => {
  const p = 10 ** Math.floor(Math.log10(Math.max(v, 1e-9)));
  return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(m => m * p).find(s => s >= v - 1e-9);
};
/* Paso de la cuadrícula: 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500… según el tamaño visible,
   para que haya a lo más `max` divisiones por semieje y las etiquetas no se encimen. */
const niceStep = (extent, max = 5) => {
  const p = 10 ** Math.floor(Math.log10(Math.max(extent / max, 1e-9)));
  return (p >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10]).map(m => m * p).find(s => extent / s <= max) || 10 * p;
};
/* Con pasos de 1000 o más se abrevia con k (5k = 5000) para que las etiquetas no se encimen. */
const tickText = (v, step = v) => (Math.abs(step) >= 1000 ? `${Number((v / 1000).toPrecision(6))}k` : Number(v.toPrecision(6)).toString());
const SUBS = { 1: "₁", 2: "₂" };

function Plane({ z1, z2, op, w, t = null, onChange, snap = true, mini = false }) {
  const W = 560, H = 480;
  const uid = React.useId().replace(/:/g, "");
  const drag = useRef(null);
  const svgRef = useRef(null);
  const needed = Math.max(3, cabs(z1), cabs(z2), w ? cabs(w) : 0, op === "mult" || op === "div" ? 1 : 0) * 1.08;
  const fitE = niceExtent(needed);
  const E = drag.current ? Math.max(drag.current.E, fitE) : fitE;
  const S = (Math.min(W, H) / 2 - 18) / E;
  const X = z => W / 2 + z.re * S, Y = z => H / 2 - z.im * S;
  const P = z => `${X(z)},${Y(z)}`;
  const Ex = (W / 2) / S, Ey = (H / 2) / S;             // lo que realmente cabe en cada eje
  const gstep = niceStep(Math.max(Ex, Ey), mini ? 4 : 6);
  const range = lim => { const out = []; for (let k = -Math.floor(lim / gstep) * gstep; k <= lim + 1e-9; k += gstep) if (Math.abs(k) > 1e-9) out.push(Number(k.toPrecision(12))); return out; };
  const gx = range(Ex), gy = range(Ey);
  const color = OPS[op].color;

  const toZ = e => {
    const b = svgRef.current.getBoundingClientRect();
    const px = (e.clientX - b.left) * W / b.width, py = (e.clientY - b.top) * H / b.height;
    let re = (px - W / 2) / S, im = -(py - H / 2) / S;
    const q = snap ? 0.5 : 0.01;
    re = Math.round(re / q) * q; im = Math.round(im / q) * q;
    return cx(clamp(re, -Ex, Ex), clamp(im, -Ey, Ey));
  };
  const down = (which, e) => { if (!onChange) return; e.preventDefault(); svgRef.current.setPointerCapture(e.pointerId); drag.current = { which, E }; };
  const move = e => { if (drag.current) onChange(drag.current.which, toZ(e)); };
  const up = () => { drag.current = null; };
  const key = (which, z, e) => {
    const d = e.shiftKey ? 0.1 : 0.5;
    const moves = { ArrowRight: [d, 0], ArrowLeft: [-d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
    if (!moves[e.key]) return;
    e.preventDefault();
    onChange(which, cx(Number((z.re + moves[e.key][0]).toFixed(2)), Number((z.im + moves[e.key][1]).toFixed(2))));
  };

  const arc = (rad, aDeg, cls) => {
    if (Math.abs(aDeg) < 0.5) return null;
    const e = polar(1, aDeg);
    return <path className={cls} d={`M ${W / 2 + rad} ${H / 2} A ${rad} ${rad} 0 ${Math.abs(aDeg) > 180 ? 1 : 0} ${aDeg >= 0 ? 0 : 1} ${W / 2 + rad * e.re} ${H / 2 - rad * e.im}`}/>;
  };
  const vec = (z, cls, marker) => <line x1={W / 2} y1={H / 2} x2={X(z)} y2={Y(z)} className={cls} markerEnd={`url(#${uid}-${marker})`}/>;
  const label = (z, text, cls) => {
    const len = cabs(z) || 1, off = cscale(z, 1 / len);
    const width = text.length * (mini ? 15 : 8.2);
    let left = off.re < -0.3;
    if (!left && X(z) + 18 + width > W - 4) left = true;        // no salir por la derecha
    if (left && X(z) - 18 - width < 4) left = false;            // ni por la izquierda
    const lx = X(z) + off.re * 14 + (left ? -6 : 6), ly = clamp(Y(z) - off.im * 14 + (off.im > 0 ? -4 : 14), 16, H - 8);
    return <text x={lx} y={ly} textAnchor={left ? "end" : "start"} className={`p-label ${cls}`}>{text}</text>;
  };

  /* Construcción auxiliar */
  let construction = null;
  if (w && op === "suma") construction = <>
    <polygon points={[cx(0), z1, w, z2].map(P).join(" ")} className="para" style={{ fill: color }}/>
    <line x1={X(z1)} y1={Y(z1)} x2={X(w)} y2={Y(w)} className="guide g2"/>
    <line x1={X(z2)} y1={Y(z2)} x2={X(w)} y2={Y(w)} className="guide g1"/>
  </>;
  if (w && op === "resta") { const m = cscale(z2, -1); construction = <>
    <polygon points={[cx(0), z1, w, m].map(P).join(" ")} className="para" style={{ fill: color }}/>
    {vec(m, "v-neg", "neg")}
    {!mini && label(m, "−z₂", "l-neg")}
    <line x1={X(z1)} y1={Y(z1)} x2={X(w)} y2={Y(w)} className="guide g2"/>
    <line x1={X(z2)} y1={Y(z2)} x2={X(z1)} y2={Y(z1)} className="guide gw" markerEnd={`url(#${uid}-w)`}/>
  </>; }
  if (w && (op === "mult" || op === "div")) {
    const one = cx(1, 0);
    const [ta, tb] = op === "mult" ? [[cx(0), one, z1], [cx(0), z2, w]] : [[cx(0), one, w], [cx(0), z2, z1]];
    const base = Math.min(W, H) / 2;
    construction = <>
      <polygon points={ta.map(P).join(" ")} className="tri t1"/>
      <polygon points={tb.map(P).join(" ")} className="tri t2" style={{ fill: color }}/>
      <circle cx={X(one)} cy={Y(one)} r="4" className="one"/>
      {!mini && <text x={X(one) + 5} y={Y(one) + 16} className="p-label l-one">1</text>}
      {arc(base * 0.16, cargDeg(z1), "arc a1")}
      {arc(base * 0.24, cargDeg(z2), "arc a2")}
      {arc(base * 0.32, op === "mult" ? cargDeg(z1) + cargDeg(z2) : cargDeg(z1) - cargDeg(z2), "arc aw")}
    </>;
  }

  /* Animación: camino de z₁ al resultado */
  let animPath = null;
  if (t !== null && w) {
    const pts = Array.from({ length: 61 }, (_, k) => pathPoint(op, z1, z2, t * k / 60));
    const now = pts[pts.length - 1];
    animPath = <><polyline points={pts.map(P).join(" ")} className="anim-path" style={{ stroke: color }}/><circle cx={X(now)} cy={Y(now)} r="7" className="anim-dot" style={{ fill: color }}/></>;
  }

  return <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className={`plane ${mini ? "mini" : ""}`} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
    role={mini ? "img" : "application"} aria-label={`Plano complejo: z₁ = ${ctext(z1, 2)}, z₂ = ${ctext(z2, 2)}${w ? `, resultado ${ctext(w, 3)}` : ""}`}>
    <defs>
      {[["z1", "#70d9d0"], ["z2", "#c8a8ff"], ["w", color], ["neg", "#ffd166"]].map(([id, c]) => <marker key={id} id={`${uid}-${id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill={c}/></marker>)}
    </defs>
    {gx.map(k => <g key={`x${k}`}><line x1={X(cx(k))} x2={X(cx(k))} y1="0" y2={H} className="gridline"/>
      {!mini && X(cx(k)) > 22 && X(cx(k)) < W - 22 && <text x={X(cx(k))} y={H / 2 + 15} className="tick" textAnchor="middle">{tickText(k, gstep)}</text>}</g>)}
    {gy.map(k => <g key={`y${k}`}><line x1="0" x2={W} y1={Y(cx(0, k))} y2={Y(cx(0, k))} className="gridline"/>
      {!mini && Y(cx(0, k)) > 12 && Y(cx(0, k)) < H - 12 && <text x={W / 2 - 6} y={Y(cx(0, k)) + 4} className="tick" textAnchor="end">{tickText(k, gstep)}i</text>}</g>)}
    {!mini && <text x={W - 8} y={H - 8} className="tick scale-note" textAnchor="end">cuadrícula: {tickText(gstep)} en {tickText(gstep)}</text>}
    <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="axis"/>
    <line x1={W / 2} x2={W / 2} y1="0" y2={H} className="axis"/>
    {!mini && <><text x={W - 8} y={H / 2 - 8} className="tick" textAnchor="end">Re</text><text x={W / 2 + 8} y="16" className="tick">Im</text></>}

    {construction}
    {vec(z1, "v-z1", "z1")}
    {vec(z2, "v-z2", "z2")}
    {w && vec(w, "v-w", "w")}
    {animPath}

    {label(z1, mini ? "z₁" : `z₁ = ${ctext(z1, 2)}`, "l-z1")}
    {label(z2, mini ? "z₂" : `z₂ = ${ctext(z2, 2)}`, "l-z2")}
    {w && label(w, mini ? "w" : `w = ${ctext(w, 2)}`, "l-w")}

    {onChange && <>
      <circle cx={X(z1)} cy={Y(z1)} r="10" className="handle h1" tabIndex={0} role="slider" aria-label={`Mover z₁, ahora ${ctext(z1, 2)}`} aria-valuetext={ctext(z1, 2)}
        onPointerDown={e => down(1, e)} onKeyDown={e => key(1, z1, e)}/>
      <circle cx={X(z2)} cy={Y(z2)} r="10" className="handle h2" tabIndex={0} role="slider" aria-label={`Mover z₂, ahora ${ctext(z2, 2)}`} aria-valuetext={ctext(z2, 2)}
        onPointerDown={e => down(2, e)} onKeyDown={e => key(2, z2, e)}/>
    </>}
  </svg>;
}

/* ---------------------------------------------------------------------
   Guía, ayuda y ruta del proceso
   --------------------------------------------------------------------- */
const TOUR_STEPS = [
  { tab: null, target: null, title: "Operaciones con números complejos", body: "Vas a sumar, restar, multiplicar y dividir números complejos y a ver qué significa cada operación en el plano.", detail: "La guía cambia de pestaña sola y resalta cada control. Puedes saltarla y volver a abrirla con «Ver guía».", intro: true },
  { tab: null, target: "process", title: "Ruta del proceso", body: "z₁ y z₂ en forma binómica y polar → operación → resultado w en forma binómica → resultado en forma polar.", detail: "Haz clic en una etapa para ver su desarrollo paso a paso." },
  { tab: "operar", target: "ops", title: "Elige la operación", body: "Suma, resta, multiplicación o división. El plano dibuja la construcción geométrica de la que elijas.", detail: "Teclas 1, 2, 3 y 4 cambian la operación (fuera de los campos de texto)." },
  { tab: "operar", target: "plane", title: "El plano complejo", body: "Arrastra los puntos z₁ (turquesa) y z₂ (morado). El vector w es el resultado.", detail: "Con el teclado: Tab hasta un punto y flechas para moverlo (Mayús + flecha: pasos de 0.1)." },
  { tab: "operar", target: "inputs", title: "Valores exactos", body: "Escribe las partes real e imaginaria o usa un ejemplo: multiplicar por i, un número por su conjugado, una división…", detail: "«Ajustar a la cuadrícula» hace que al arrastrar los puntos caigan en múltiplos de 0.5." },
  { tab: "operar", target: "result", title: "Resultado", body: "w en forma binómica y polar, con su módulo y argumento.", detail: "«Animar» muestra el camino de z₁ a w: traslación en la suma y resta, giro con escala en la multiplicación y división." },
  { tab: "todas", target: "all", title: "Las cuatro a la vez", body: "Con los mismos z₁ y z₂, compara las cuatro operaciones en el plano y en una tabla.", detail: "Abajo se comprueban propiedades como la conmutativa o |z₁z₂| = |z₁||z₂|." },
  { tab: "desarrollo", target: "math-steps", title: "Desarrollo", body: "Seis pasos con fórmulas y tus números: forma polar, operación algebraica, interpretación geométrica, resultado y comprobación.", detail: "El desarrollo cambia según la operación elegida." }
];

const HELP = {
  operar: {
    title: "¿Qué hago en esta pestaña?",
    items: [
      ["Mover los números", "arrastra z₁ o z₂ en el plano, o escribe sus partes real e imaginaria."],
      ["Operar", "elige +, −, × o ÷; el plano dibuja la construcción geométrica."],
      ["Animar", "▶ muestra cómo z₁ se convierte en el resultado w."],
      ["Leer", "en × y ÷ los arcos son los argumentos y los triángulos sombreados son semejantes."]
    ]
  },
  todas: {
    title: "¿Qué hago en esta pestaña?",
    items: [
      ["Comparar", "los cuatro planos usan los mismos z₁ y z₂ de la pestaña «Operar»."],
      ["Tabla", "cada resultado en forma binómica y polar."],
      ["Propiedades", "se verifican con tus números: conmutativa, inversas, conjugado y módulos."]
    ]
  },
  desarrollo: {
    title: "¿Cómo leer el desarrollo?",
    items: [
      ["Seis pasos", "de los datos al resultado y su comprobación."],
      ["Fórmula y números", "cada paso muestra la regla general y debajo la sustitución con z₁ y z₂."],
      ["Otra operación", "cámbiala con los botones de arriba del desarrollo."]
    ]
  }
};

function ProcessStrip({ z1, z2, op, w, onGo }) {
  const stages = [
    { id: "paso-1", label: "z₁", value: <>{ctext(z1, 2)}<br/>|z₁| = {fmt(cabs(z1), 3)}, {fmt(cargDeg(z1), 1)}°</> },
    { id: "paso-2", label: "z₂", value: <>{ctext(z2, 2)}<br/>|z₂| = {fmt(cabs(z2), 3)}, {fmt(cargDeg(z2), 1)}°</> },
    { id: "paso-3", label: `Operación ${OPS[op].sym}`, value: <>{OPS[op].name}<br/>w = z₁ {OPS[op].sym} z₂</> },
    { id: "paso-5", label: "w binómica", value: w ? <>{ctext(w, 3)}</> : <>no definida<br/>(z₂ = 0)</> },
    { id: "paso-4", label: "w polar", value: w ? <>|w| = {fmt(cabs(w), 3)}<br/>arg w = {fmt(cargDeg(w), 1)}°</> : <>—</> }
  ];
  return <nav className="process-strip" data-tour="process" aria-label="Ruta del proceso">
    {stages.map((s, i) => <React.Fragment key={s.id}>
      {i > 0 && <span className="process-arrow" aria-hidden="true">→</span>}
      <button type="button" className="process-stage" onClick={() => onGo(s.id)} title="Ver el desarrollo de esta etapa">
        <span className="process-index">{i + 1}</span><span className="process-label">{s.label}</span><span className="process-value">{s.value}</span>
      </button>
    </React.Fragment>)}
  </nav>;
}

function OpButtons({ op, setOp, compact = false }) {
  return <div className={`op-buttons ${compact ? "compact" : ""}`} role="radiogroup" aria-label="Operación">
    {OP_IDS.map((id, k) => <button key={id} type="button" role="radio" aria-checked={op === id} className={op === id ? "active" : ""} style={op === id ? { borderColor: OPS[id].color, color: "#fff", background: `${OPS[id].color}22` } : undefined} onClick={() => setOp(id)}>
      <span className="op-sym" style={{ color: OPS[id].color }}>{OPS[id].sym}</span>{!compact && <span>{OPS[id].name}</span>}{!compact && <kbd>{k + 1}</kbd>}
    </button>)}
  </div>;
}

function ComplexInput({ label, z, onChange, cls }) {
  const field = (part, text) => <label>{text}
    <input type="number" step="0.5" value={Number(z[part].toFixed(3))} onChange={e => { const v = e.target.value === "" || e.target.value === "-" ? 0 : Number(e.target.value); if (Number.isFinite(v)) onChange({ ...z, [part]: clamp(v, -100, 100) }); }}/>
  </label>;
  return <fieldset className={`cinput ${cls}`}>
    <legend>{label}</legend>
    {field("re", "Parte real")}
    <span className="plus">+</span>
    {field("im", "Parte imaginaria")}
    <span className="i-unit">i</span>
  </fieldset>;
}

/* ---------------------------------------------------------------------
   Aplicación
   --------------------------------------------------------------------- */
function readTutorialSeen() { try { return window.localStorage.getItem(TUTORIAL_KEY) === "1"; } catch { return false; } }
function saveTutorialSeen() { try { window.localStorage.setItem(TUTORIAL_KEY, "1"); } catch { /* sin almacenamiento */ } }
const ptex = z => `${nf(cabs(z), 4)}\\left(\\cos ${deg(cargDeg(z), 2)} + i\\,\\sen ${deg(cargDeg(z), 2)}\\right)`;
const close = (a, b) => cabs(csub(a, b)) < 1e-9 * Math.max(1, cabs(a), cabs(b));

export default function App() {
  const [z1, setZ1] = useState(cx(3, 2));
  const [z2, setZ2] = useState(cx(1, 4));
  const [op, setOp] = useState("suma");
  const [snap, setSnap] = useState(true);
  const [t, setT] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [activeTab, setActiveTab] = useState("operar");
  const [helpOpen, setHelpOpen] = useState(true);
  const [tourIndex, setTourIndex] = useState(() => (readTutorialSeen() ? -1 : 0));
  const pendingScroll = useRef(null);

  const w = operate(op, z1, z2);
  const info = OPS[op];
  const { re: a, im: b } = z1, { re: c, im: d } = z2;

  const setZ = (which, z) => { setPlaying(false); setT(null); (which === 1 ? setZ1 : setZ2)(z); };
  const chooseOp = id => { setPlaying(false); setT(null); setOp(id); };
  const applyPreset = p => { setPlaying(false); setT(null); setZ1(cx(...p.z1)); setZ2(cx(...p.z2)); if (p.op) setOp(p.op); };

  /* Animación de z₁ → w */
  useEffect(() => {
    if (!playing) return undefined;
    let frame; const start = performance.now();
    const loop = now => {
      const k = Math.min(1, (now - start) / 1000 / ANIM_SECONDS);
      setT(k * k * (3 - 2 * k));
      if (k < 1) frame = requestAnimationFrame(loop); else setPlaying(false);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  /* Atajos 1-4 */
  useEffect(() => {
    const key = e => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = Number(e.key);
      if (k >= 1 && k <= 4) chooseOp(OP_IDS[k - 1]);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  /* Guía */
  useEffect(() => {
    document.querySelectorAll(".tour-highlight").forEach(el => el.classList.remove("tour-highlight"));
    const step = TOUR_STEPS[tourIndex];
    if (!step) return undefined;
    if (step.tab && step.tab !== activeTab) { setActiveTab(step.tab); return undefined; }
    if (!step.target) return undefined;
    const target = document.querySelector(`[data-tour="${step.target}"]`);
    target?.classList.add("tour-highlight");
    return () => target?.classList.remove("tour-highlight");
  }, [tourIndex, activeTab]);
  const closeTour = useCallback(() => { setTourIndex(-1); saveTutorialSeen(); }, []);
  const nextTour = useCallback(() => setTourIndex(i => { if (i >= TOUR_STEPS.length - 1) { saveTutorialSeen(); return -1; } return i + 1; }), []);
  const prevTour = useCallback(() => setTourIndex(i => Math.max(0, i - 1)), []);

  const goToStep = id => { pendingScroll.current = id; setActiveTab("desarrollo"); };
  useEffect(() => {
    if (activeTab !== "desarrollo" || !pendingScroll.current) return;
    const el = document.getElementById(pendingScroll.current);
    pendingScroll.current = null;
    if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  }, [activeTab]);

  /* Valores del desarrollo */
  const r1 = cabs(z1), r2 = cabs(z2), t1 = cargDeg(z1), t2 = cargDeg(z2);
  const z1t = cnum(z1, 3), z2t = cnum(z2, 3);
  const all = OP_IDS.map(id => ({ id, w: operate(id, z1, z2) }));
  const props = [
    ["Conmutativa de la suma", "z_1 + z_2 = z_2 + z_1", cnum(cadd(z1, z2), 4), cnum(cadd(z2, z1), 4), true],
    ["Conmutativa del producto", "z_1 z_2 = z_2 z_1", cnum(cmul(z1, z2), 4), cnum(cmul(z2, z1), 4), true],
    ["La resta deshace la suma", "(z_1 - z_2) + z_2 = z_1", cnum(cadd(csub(z1, z2), z2), 4), z1t, close(cadd(csub(z1, z2), z2), z1)],
    ...(isZero(z2) ? [] : [["La división deshace el producto", "\\frac{z_1}{z_2}\\,z_2 = z_1", cnum(cmul(cdiv(z1, z2), z2), 4), z1t, close(cmul(cdiv(z1, z2), z2), z1)]]),
    ["Número por su conjugado", "z_1\\,\\bar{z}_1 = |z_1|^2", cnum(cmul(z1, conj(z1)), 4), nf(r1 * r1, 4), close(cmul(z1, conj(z1)), cx(r1 * r1))],
    ["Módulo del producto", "|z_1 z_2| = |z_1|\\,|z_2|", nf(cabs(cmul(z1, z2)), 4), nf(r1 * r2, 4), Math.abs(cabs(cmul(z1, z2)) - r1 * r2) < 1e-9 * Math.max(1, r1 * r2)],
    ["Desigualdad del triángulo", "|z_1 + z_2| \\le |z_1| + |z_2|", nf(cabs(cadd(z1, z2)), 4), nf(r1 + r2, 4), cabs(cadd(z1, z2)) <= r1 + r2 + 1e-12]
  ];

  return <main className="complex-lab">
    <header className="hero">
      <div>
        <span className="eyebrow">COMPLEXLAB · ÁLGEBRA DE NÚMEROS COMPLEJOS</span>
        <h1>Suma, resta, multiplicación y división</h1>
        <p>Cada operación con números complejos tiene un significado geométrico: sumar es trasladar; multiplicar es girar y escalar.</p>
      </div>
      <div className="hero-actions">
        <button className="ghost-button" type="button" onClick={() => setTourIndex(0)}>ⓘ Ver guía</button>
        <span className="hero-chip"><span className="live-dot" style={{ background: info.color, boxShadow: `0 0 10px ${info.color}` }}/>{info.name}</span>
      </div>
    </header>

    <ProcessStrip z1={z1} z2={z2} op={op} w={w} onGo={goToStep}/>

    <nav className="tabs" aria-label="Secciones de la simulación">
      {[["operar", "±", "1 · Operar en el plano"], ["todas", "⊞", "2 · Las cuatro operaciones"], ["desarrollo", "∑", "3 · Desarrollo"]].map(([id, icon, label]) =>
        <button key={id} type="button" className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined}><span aria-hidden="true">{icon}</span> {label}</button>)}
    </nav>

    <HelpPanel tab={activeTab} open={helpOpen} onToggle={() => setHelpOpen(o => !o)}/>

    {/* ===================== Pestaña 1 ===================== */}
    {activeTab === "operar" && <section className="op-page">
      <div className="main-column">
        <section className="panel" data-tour="ops">
          <OpButtons op={op} setOp={chooseOp}/>
        </section>
        <section className="panel" data-tour="plane">
          <div className="panel-heading">
            <div><span className="section-kicker">PLANO COMPLEJO · w = z₁ {info.sym} z₂</span><h2>{info.name} en el plano</h2></div>
            <div className="toolbar-buttons">
              <button className="primary-button small" type="button" onClick={() => { setT(0); setPlaying(true); }} disabled={!w}>{playing ? "Animando…" : "▶ Animar z₁ → w"}</button>
              {t !== null && !playing && <button className="ghost-button small" type="button" onClick={() => setT(null)}>Quitar camino</button>}
            </div>
          </div>
          <Plane z1={z1} z2={z2} op={op} w={w} t={t} onChange={setZ} snap={snap}/>
          <p className="caption">{{
            suma: "Regla del paralelogramo: w es la diagonal. Llegas a w poniendo z₂ a continuación de z₁ (líneas punteadas).",
            resta: "Restar es sumar el opuesto −z₂ (amarillo). La flecha punteada de z₂ a z₁ es el mismo vector w trasladado: |z₁ − z₂| es la distancia entre los dos puntos.",
            mult: "Los módulos se multiplican y los argumentos se suman (arcos). El triángulo 0-1-z₁ y el triángulo 0-z₂-w son semejantes: multiplicar por z₂ gira y escala.",
            div: "Los módulos se dividen y los argumentos se restan. El triángulo 0-1-w es semejante al triángulo 0-z₂-z₁: dividir entre z₂ deshace el giro y la escala de z₂."
          }[op]}</p>
        </section>
      </div>

      <div className="side-column">
        <section className="panel" data-tour="inputs">
          <span className="section-kicker">DATOS</span>
          <h3>Los dos números</h3>
          <div className="chips">{PRESETS.map(p => <button key={p.id} type="button" className="chip" onClick={() => applyPreset(p)}>{p.name}</button>)}</div>
          <ComplexInput label="z₁" z={z1} onChange={z => setZ(1, z)} cls="c1"/>
          <ComplexInput label="z₂" z={z2} onChange={z => setZ(2, z)} cls="c2"/>
          <div className="input-actions">
            <label className="switch"><input type="checkbox" checked={snap} onChange={e => setSnap(e.target.checked)}/>Ajustar a la cuadrícula (0.5)</label>
            <button className="ghost-button small" type="button" onClick={() => { setZ1(z2); setZ2(z1); setT(null); }}>⇄ Intercambiar</button>
          </div>
          <div className="mini-grid">
            <div><span>|z₁|, arg z₁</span><b className="c-teal">{fmt(r1, 3)}, {fmt(t1, 1)}°</b></div>
            <div><span>|z₂|, arg z₂</span><b className="c-violet">{fmt(r2, 3)}, {fmt(t2, 1)}°</b></div>
          </div>
        </section>

        <section className="panel result-panel" data-tour="result" style={{ borderColor: info.color }}>
          <span className="section-kicker">RESULTADO</span>
          <h3>w = z₁ {info.sym} z₂</h3>
          {w ? <>
            <Tex block className="eq-result" t={`w = (${z1t}) ${info.tex} (${z2t}) = ${cnum(w, 4)}`}/>
            <div className="mini-grid">
              <div><span>Parte real</span><b>{fmt(w.re, 4)}</b></div>
              <div><span>Parte imaginaria</span><b>{fmt(w.im, 4)}</b></div>
              <div><span>Módulo |w|</span><b>{fmt(cabs(w), 4)}</b></div>
              <div><span>Argumento</span><b>{fmt(cargDeg(w), 2)}°</b></div>
            </div>
            <Tex block className="eq-num" t={`w = ${ptex(w)}`}/>
            <button className="ghost-button wide" type="button" onClick={() => goToStep("paso-3")}>Ver el procedimiento →</button>
          </> : <p className="warn-text">⚠ No se puede dividir entre z₂ = 0: no existe un número w tal que w · 0 = z₁{isZero(z1) ? " (y 0/0 está indeterminado)" : ""}. Mueve z₂.</p>}
        </section>
      </div>
    </section>}

    {/* ===================== Pestaña 2 ===================== */}
    {activeTab === "todas" && <section className="all-page">
      <section className="panel" data-tour="all">
        <div className="panel-heading">
          <div><span className="section-kicker">MISMOS DATOS · z₁ = {ctext(z1, 2)}, z₂ = {ctext(z2, 2)}</span><h2>Las cuatro operaciones</h2></div>
          <button className="ghost-button small" type="button" onClick={() => setActiveTab("operar")}>Cambiar z₁ y z₂</button>
        </div>
        <div className="quad">{all.map(({ id, w: ww }) => <button type="button" key={id} className={`quad-cell ${op === id ? "active" : ""}`} style={{ "--op": OPS[id].color }} onClick={() => { chooseOp(id); setActiveTab("operar"); }} title={`Abrir ${OPS[id].name.toLowerCase()} en el plano`}>
          <div className="quad-head"><span className="op-sym" style={{ color: OPS[id].color }}>{OPS[id].sym}</span>{OPS[id].name}<b>{ww ? ctext(ww, 3) : "no definida"}</b></div>
          <Plane z1={z1} z2={z2} op={id} w={ww} mini/>
        </button>)}</div>
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Operación</th><th>Forma binómica</th><th>Módulo</th><th>Argumento</th><th>Cómo se obtiene</th></tr></thead>
          <tbody>{all.map(({ id, w: ww }) => <tr key={id}><td style={{ color: OPS[id].color }}>{OPS[id].sym} {OPS[id].name}</td><td>{ww ? ctext(ww, 4) : "—"}</td><td>{ww ? fmt(cabs(ww), 4) : "—"}</td><td>{ww ? `${fmt(cargDeg(ww), 2)}°` : "—"}</td>
            <td className="how">{{ suma: "sumar partes reales e imaginarias", resta: "restar partes reales e imaginarias", mult: `|z₁||z₂| = ${fmt(r1 * r2, 3)}; ${fmt(t1, 1)}° + ${fmt(t2, 1)}°`, div: isZero(z2) ? "z₂ = 0" : `|z₁|/|z₂| = ${fmt(r1 / r2, 3)}; ${fmt(t1, 1)}° − ${fmt(t2, 1)}°` }[id]}</td></tr>)}</tbody>
        </table></div>
      </section>

      <section className="panel" data-tour="props">
        <span className="section-kicker">PROPIEDADES COMPROBADAS CON TUS NÚMEROS</span>
        <h3>Reglas del álgebra compleja</h3>
        <div className="props">{props.map(([name, rule, left, right, ok]) => <div key={name} className={`prop ${ok ? "ok" : "bad"}`}>
          <div className="prop-head"><b>{name}</b><span>{ok ? "✓ se cumple" : "✗"}</span></div>
          <Tex block t={rule}/>
          <p><Tex t={`${left} \\quad\\text{y}\\quad ${right}`}/></p>
        </div>)}</div>
      </section>
    </section>}

    {/* ===================== Pestaña 3 ===================== */}
    {activeTab === "desarrollo" && <section className="math-page" data-tour="math-steps">
      <section className="panel math-intro">
        <span className="section-kicker">PROCEDIMIENTO PASO A PASO</span>
        <h2>{info.name}: w = z₁ {info.sym} z₂</h2>
        <OpButtons op={op} setOp={chooseOp} compact/>
        <p>Datos actuales: <Tex t={`z_1 = ${z1t}, \\quad z_2 = ${z2t}`}/>. Cámbialos en la pestaña «Operar en el plano».</p>
      </section>

      <article className="panel step" id="paso-1">
        <div className="step-head"><span className="step-num">1</span><div><h3>Forma binómica</h3><p>Un número complejo tiene parte real y parte imaginaria. La unidad imaginaria cumple i² = −1.</p></div></div>
        <Tex block t={"z = a + bi, \\qquad a = \\Re(z), \\quad b = \\Im(z), \\qquad i^2 = -1"}/>
        <Tex block className="eq-num" t={`z_1 = ${z1t} \\;(a = ${nf(a)},\\; b = ${nf(b)}), \\qquad z_2 = ${z2t} \\;(c = ${nf(c)},\\; d = ${nf(d)})`}/>
      </article>

      <article className="panel step" id="paso-2">
        <div className="step-head"><span className="step-num">2</span><div><h3>Forma polar: módulo y argumento</h3><p>El módulo es la distancia al origen; el argumento, el ángulo desde el eje real positivo. Se usa atan2 para tomar en cuenta el cuadrante.</p></div></div>
        <Tex block t={"|z| = \\sqrt{a^2 + b^2}, \\qquad \\theta = \\arg z, \\qquad z = |z|\\left(\\cos\\theta + i\\,\\sen\\theta\\right)"}/>
        <Tex block className="eq-num" t={`|z_1| = \\sqrt{${pz(a)}^2 + ${pz(b)}^2} = ${nf(r1)}, \\qquad \\theta_1 = ${deg(t1, 2)}`}/>
        <Tex block className="eq-num" t={`|z_2| = \\sqrt{${pz(c)}^2 + ${pz(d)}^2} = ${nf(r2)}, \\qquad \\theta_2 = ${deg(t2, 2)}`}/>
        <p>z₁ está en {quadrant(z1)} y z₂ en {quadrant(z2)}.</p>
      </article>

      <article className="panel step" id="paso-3">
        <div className="step-head"><span className="step-num">3</span><div><h3>La operación en forma binómica</h3><p>{{
          suma: "Se suman las partes reales entre sí y las imaginarias entre sí.",
          resta: "Se restan las partes reales entre sí y las imaginarias entre sí.",
          mult: "Se aplica la propiedad distributiva (cada término por cada término) y se sustituye i² = −1.",
          div: "Se multiplica numerador y denominador por el conjugado del denominador, c − di, para que el denominador quede real."
        }[op]}</p></div></div>
        {op === "suma" && <>
          <Tex block t={"(a + bi) + (c + di) = (a + c) + (b + d)\\,i"}/>
          <Tex block className="eq-num" t={`(${z1t}) + (${z2t}) = (${nf(a)} + ${pz(c)}) + (${nf(b)} + ${pz(d)})\\,i`}/>
        </>}
        {op === "resta" && <>
          <Tex block t={"(a + bi) - (c + di) = (a - c) + (b - d)\\,i"}/>
          <Tex block className="eq-num" t={`(${z1t}) - (${z2t}) = (${nf(a)} - ${pz(c)}) + (${nf(b)} - ${pz(d)})\\,i`}/>
        </>}
        {op === "mult" && <>
          <Tex block t={"(a + bi)(c + di) = ac + adi + bci + bd\\,i^2 = (ac - bd) + (ad + bc)\\,i"}/>
          <Tex block className="eq-num" t={`(${z1t})(${z2t}) = (${nf(a)})(${nf(c)}) + (${nf(a)})(${nf(d)})i + (${nf(b)})(${nf(c)})i + (${nf(b)})(${nf(d)})i^2`}/>
          <Tex block className="eq-num" t={`= (${nf(a * c)} - ${pz(b * d)}) + (${nf(a * d)} + ${pz(b * c)})\\,i`}/>
        </>}
        {op === "div" && (isZero(z2) ? <p className="warn-text">⚠ z₂ = 0: el denominador c² + d² vale 0 y la división no está definida.</p> : <>
          <Tex block t={"\\frac{a + bi}{c + di} = \\frac{a + bi}{c + di}\\cdot\\frac{c - di}{c - di} = \\frac{(ac + bd) + (bc - ad)\\,i}{c^2 + d^2}"}/>
          <Tex block className="eq-num" t={`\\frac{${z1t}}{${z2t}}\\cdot\\frac{${cnum(conj(z2), 3)}}{${cnum(conj(z2), 3)}} = \\frac{((${nf(a)})(${nf(c)}) + (${nf(b)})(${nf(d)})) + ((${nf(b)})(${nf(c)}) - (${nf(a)})(${nf(d)}))\\,i}{${pz(c)}^2 + ${pz(d)}^2}`}/>
          <Tex block className="eq-num" t={`= \\frac{${nf(a * c + b * d)} ${sg(b * c - a * d)}\\,i}{${nf(c * c + d * d)}} = \\frac{${nf(a * c + b * d)}}{${nf(c * c + d * d)}} + \\frac{${nf(b * c - a * d)}}{${nf(c * c + d * d)}}\\,i`}/>
        </>)}
        {w && <Tex block className="eq-result" t={`w = ${cnum(w, 4)}`}/>}
      </article>

      <article className="panel step" id="paso-4">
        <div className="step-head"><span className="step-num">4</span><div><h3>Interpretación geométrica</h3><p>{{
          suma: "Los complejos se suman como vectores: regla del paralelogramo.",
          resta: "z₁ − z₂ = z₁ + (−z₂). Su módulo es la distancia entre los puntos z₁ y z₂.",
          mult: "En forma polar, multiplicar es multiplicar los módulos y sumar los argumentos: se escala y se gira.",
          div: "En forma polar, dividir es dividir los módulos y restar los argumentos."
        }[op]}</p></div></div>
        {op === "suma" && w && <>
          <Tex block t={"|z_1 + z_2| \\le |z_1| + |z_2| \\qquad (\\text{desigualdad del triángulo})"}/>
          <Tex block className="eq-num" t={`|w| = ${nf(cabs(w))} \\le ${nf(r1)} + ${nf(r2)} = ${nf(r1 + r2)}`}/>
        </>}
        {op === "resta" && w && <>
          <Tex block t={"|z_1 - z_2| = \\sqrt{(a - c)^2 + (b - d)^2} = \\text{distancia entre } z_1 \\text{ y } z_2"}/>
          <Tex block className="eq-num" t={`|w| = \\sqrt{${pz(a - c)}^2 + ${pz(b - d)}^2} = ${nf(cabs(w))}`}/>
        </>}
        {op === "mult" && <>
          <Tex block t={"z_1 z_2 = |z_1||z_2|\\left[\\cos(\\theta_1 + \\theta_2) + i\\,\\sen(\\theta_1 + \\theta_2)\\right]"}/>
          <Tex block className="eq-num" t={`|w| = ${nf(r1)} \\cdot ${nf(r2)} = ${nf(r1 * r2)}, \\qquad \\arg w = ${deg(t1, 2)} + ${t2 < 0 ? `(${deg(t2, 2)})` : deg(t2, 2)} = ${deg(t1 + t2, 2)}${Math.abs(t1 + t2) > 180 ? ` \\equiv ${deg(wrapDeg(t1 + t2), 2)}` : ""}`}/>
        </>}
        {op === "div" && w && <>
          <Tex block t={"\\frac{z_1}{z_2} = \\frac{|z_1|}{|z_2|}\\left[\\cos(\\theta_1 - \\theta_2) + i\\,\\sen(\\theta_1 - \\theta_2)\\right]"}/>
          <Tex block className="eq-num" t={`|w| = \\frac{${nf(r1)}}{${nf(r2)}} = ${nf(r1 / r2)}, \\qquad \\arg w = ${deg(t1, 2)} - ${t2 < 0 ? `(${deg(t2, 2)})` : deg(t2, 2)} = ${deg(t1 - t2, 2)}${Math.abs(t1 - t2) > 180 ? ` \\equiv ${deg(wrapDeg(t1 - t2), 2)}` : ""}`}/>
        </>}
      </article>

      <article className="panel step" id="paso-5">
        <div className="step-head"><span className="step-num">5</span><div><h3>Resultado en las dos formas</h3><p>La misma w escrita en forma binómica y en forma polar.</p></div></div>
        {w ? <>
          <Tex block className="eq-result" t={`w = ${cnum(w, 4)} = ${ptex(w)}`}/>
          {(op === "mult" || op === "div") && <p className="check">La forma polar del paso 4 da <Tex t={cnum(polar(op === "mult" ? r1 * r2 : r1 / r2, op === "mult" ? t1 + t2 : t1 - t2), 4)}/>: el mismo número que la forma binómica del paso 3.</p>}
          {(op === "suma" || op === "resta") && <p className="check">En la suma y la resta conviene la forma binómica; en la multiplicación y la división, la polar.</p>}
        </> : <p className="warn-text">⚠ Sin resultado: la división entre 0 no está definida.</p>}
      </article>

      <article className="panel step" id="paso-6">
        <div className="step-head"><span className="step-num">6</span><div><h3>Comprobación</h3><p>Se aplica la operación inversa y debe regresar z₁.</p></div></div>
        {w && op === "suma" && <Tex block className="eq-num" t={`w - z_2 = (${cnum(w, 4)}) - (${z2t}) = ${cnum(csub(w, z2), 4)} = z_1 \\;\\checkmark`}/>}
        {w && op === "resta" && <Tex block className="eq-num" t={`w + z_2 = (${cnum(w, 4)}) + (${z2t}) = ${cnum(cadd(w, z2), 4)} = z_1 \\;\\checkmark`}/>}
        {w && op === "mult" && (isZero(z2) ? <p>z₂ = 0, así que w = 0 para cualquier z₁ y no se puede regresar dividiendo.</p> : <Tex block className="eq-num" t={`\\frac{w}{z_2} = \\frac{${cnum(w, 4)}}{${z2t}} = ${cnum(cdiv(w, z2), 4)} = z_1 \\;\\checkmark`}/>)}
        {w && op === "div" && <Tex block className="eq-num" t={`w \\cdot z_2 = (${cnum(w, 4)})(${z2t}) = ${cnum(cmul(w, z2), 4)} = z_1 \\;\\checkmark`}/>}
        {!w && <p>No hay resultado que comprobar.</p>}
      </article>
    </section>}

    <footer className="lab-footer">COMPLEXLAB · Simulación educativa de las operaciones básicas con números complejos.</footer>

    {tourIndex >= 0 && tourIndex < TOUR_STEPS.length && <TutorialOverlay index={tourIndex} onSkip={closeTour} onNext={nextTour} onPrev={prevTour}/>}
  </main>;
}
