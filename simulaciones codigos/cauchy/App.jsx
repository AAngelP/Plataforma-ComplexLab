import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "./App.css";

/* =====================================================================
   Túnel de flujo potencial: corriente uniforme + fuentes, sumideros
   y vórtices. Velocidades con las ecuaciones de Cauchy-Riemann.
   ---------------------------------------------------------------------
   Potencial complejo  F(z) = φ + iψ   (φ: potencial de velocidad,
                                        ψ: función de corriente)
     corriente uniforme   U e^{−iα} z
     fuente (caudal m)    (m / 2π) ln(z − z₀)
     sumidero             −(m / 2π) ln(z − z₀)
     vórtice (Γ, antihorario > 0)   −(iΓ / 2π) ln(z − z₀)

   Cauchy-Riemann:  φ_x = ψ_y,  φ_y = −ψ_x
     u = φ_x = ψ_y,   v = φ_y = −ψ_x,   F'(z) = u − iv
   ===================================================================== */

const TUTORIAL_KEY = "complexlab-tunel-tutorial-visto";
const DOM = { x0: -4, x1: 4, y0: -2, y1: 2 };          // sección de prueba del túnel [m]
const CW = 960, CH = 480;                              // lienzo: 120 px por metro
const PX = CW / (DOM.x1 - DOM.x0);
const TWO_PI = 2 * Math.PI;
const N_PARTICLES = 650;

const TYPES = {
  fuente: { name: "Fuente", sym: "+", color: "#70d9d0", param: "m", label: "Caudal m", min: 0.5, max: 20, step: 0.5, def: 6, hint: "Emite fluido en todas direcciones" },
  sumidero: { name: "Sumidero", sym: "−", color: "#fb7aa0", param: "m", label: "Caudal m", min: 0.5, max: 20, step: 0.5, def: 6, hint: "Absorbe fluido" },
  vortice: { name: "Vórtice", sym: "↺", color: "#ffd166", param: "Γ", label: "Circulación Γ", min: -20, max: 20, step: 0.5, def: 8, hint: "Hace girar el fluido (Γ > 0 antihorario)" }
};

let nextId = 1;
const el = (type, x, y, s) => ({ id: nextId++, type, x, y, s: s ?? TYPES[type].def });
const PRESETS = [
  { id: "rankine", name: "Óvalo de Rankine", U: 2, alpha: 0, make: () => [el("fuente", -1, 0, 8), el("sumidero", 1, 0, 8)], hint: "Corriente + fuente + sumidero: el fluido rodea un cuerpo ovalado" },
  { id: "semicuerpo", name: "Semicuerpo", U: 2, alpha: 0, make: () => [el("fuente", -1.5, 0, 6)], hint: "Corriente + fuente: la nariz de un cuerpo" },
  { id: "sustentacion", name: "Cuerpo con circulación", U: 2, alpha: 0, make: () => [el("fuente", -0.7, 0, 7), el("sumidero", 0.7, 0, 7), el("vortice", 0, 0, -9)], hint: "Agregar un vórtice rompe la simetría: hay sustentación" },
  { id: "dipolo", name: "Fuente y sumidero", U: 0, alpha: 0, make: () => [el("fuente", -0.8, 0, 6), el("sumidero", 0.8, 0, 6)], hint: "Sin corriente: el fluido va de la fuente al sumidero" },
  { id: "vortice", name: "Vórtice en corriente", U: 1.5, alpha: 0, make: () => [el("vortice", 0, 0, 10)], hint: "El vórtice acelera el flujo de un lado y lo frena del otro" },
  { id: "desague", name: "Desagüe en espiral", U: 0, alpha: 0, make: () => [el("sumidero", 0, 0, 6), el("vortice", 0, 0, 12)], hint: "Sumidero + vórtice en el mismo punto: espiral" },
  { id: "uniforme", name: "Solo corriente", U: 2, alpha: 0, make: () => [], hint: "Flujo uniforme del túnel" }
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
const cabs = a => Math.hypot(a.re, a.im);

/* Coeficiente c del término c·ln(z − z₀) de cada elemento */
function coef(e) {
  if (e.type === "fuente") return cx(e.s / TWO_PI, 0);
  if (e.type === "sumidero") return cx(-e.s / TWO_PI, 0);
  return cx(0, -e.s / TWO_PI);                       // vórtice: −iΓ/2π
}
const streamC = (U, alpha) => cx(U * Math.cos(alpha), -U * Math.sin(alpha));   // U e^{−iα}

/* Velocidad compleja conjugada W(z) = F'(z) = u − iv */
function W(model, z) {
  let w = streamC(model.U, model.alpha);
  for (const e of model.elements) {
    const c = coef(e), dz = cx(z.re - e.x, z.im - e.y);
    const r2 = dz.re * dz.re + dz.im * dz.im;
    if (r2 < 1e-12) continue;
    w = cadd(w, cdiv(c, dz));
  }
  return w;
}
function velocity(model, x, y) { const w = W(model, cx(x, y)); return { u: w.re, v: -w.im }; }

/* Aporte de un elemento a (u, v) */
function contribution(e, z) {
  const dz = cx(z.re - e.x, z.im - e.y);
  if (dz.re * dz.re + dz.im * dz.im < 1e-12) return { u: NaN, v: NaN };
  const w = cdiv(coef(e), dz);
  return { u: w.re, v: -w.im };
}

/* Potencial complejo F(z) = φ + iψ (rama principal del logaritmo) */
function potential(model, x, y) {
  const s = streamC(model.U, model.alpha);
  let phi = s.re * x - s.im * y, psi = s.re * y + s.im * x;
  for (const e of model.elements) {
    const dx = x - e.x, dy = y - e.y;
    const lr = 0.5 * Math.log(dx * dx + dy * dy + 1e-300), th = Math.atan2(dy, dx);
    const c = coef(e);
    phi += c.re * lr - c.im * th;
    psi += c.re * th + c.im * lr;
  }
  return { phi, psi };
}

/* Puntos de estancamiento: W(z) = 0, por Newton desde una malla de semillas */
function stagnationPoints(model) {
  const found = [];
  const Wp = z => { let d = cx(0); for (const e of model.elements) { const dz = cx(z.re - e.x, z.im - e.y); d = csub(d, cdiv(coef(e), cmul(dz, dz))); } return d; };
  for (let i = 0; i < 17; i++) for (let j = 0; j < 9; j++) {
    let z = cx(DOM.x0 + (i + 0.5) * 8 / 17, DOM.y0 + (j + 0.5) * 4 / 9);
    let ok = false;
    for (let k = 0; k < 40; k++) {
      const w = W(model, z), d = Wp(z);
      if (cabs(d) < 1e-14) break;
      const step = cdiv(w, d);
      z = csub(z, step);
      if (!Number.isFinite(z.re) || Math.abs(z.re) > 50) break;
      if (cabs(step) < 1e-11) { ok = cabs(W(model, z)) < 1e-8 * Math.max(1, model.U); break; }
    }
    if (!ok) continue;
    if (z.re < DOM.x0 || z.re > DOM.x1 || z.im < DOM.y0 || z.im > DOM.y1) continue;
    if (model.elements.some(e => Math.hypot(z.re - e.x, z.im - e.y) < 1e-3)) continue;
    if (!found.some(p => Math.hypot(p.re - z.re, p.im - z.im) < 1e-4)) found.push(z);
  }
  return found;
}

/* Derivadas numéricas (diferencias centradas) para comprobar Cauchy-Riemann */
function numericDerivatives(model, x, y, h = 1e-5) {
  const P = (a, b) => potential(model, a, b);
  const px1 = P(x + h, y), px0 = P(x - h, y), py1 = P(x, y + h), py0 = P(x, y - h), p = P(x, y);
  const H = 1e-3, q = (a, b) => potential(model, a, b).phi;
  return {
    phi_x: (px1.phi - px0.phi) / (2 * h), phi_y: (py1.phi - py0.phi) / (2 * h),
    psi_x: (px1.psi - px0.psi) / (2 * h), psi_y: (py1.psi - py0.psi) / (2 * h),
    lap: (q(x + H, y) + q(x - H, y) + q(x, y + H) + q(x, y - H) - 4 * p.phi) / (H * H)
  };
}

/* Escala de referencia de rapidez */
const vRef = model => (model.U > 0.05 ? model.U : Math.max(0.5, model.elements.reduce((s, e) => s + Math.abs(e.s), 0) / (TWO_PI * 1.2)));

/* ---------------------------------------------------------------------
   Curvas de nivel (marching squares) sin dibujar los cortes de rama
   --------------------------------------------------------------------- */
function contourSegments(model, field, spacing, box = DOM, nx = 200, ny = 100) {
  const dx = (box.x1 - box.x0) / nx, dy = (box.y1 - box.y0) / ny;
  const vals = new Float64Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const p = potential(model, box.x0 + i * dx, box.y0 + j * dy);
    vals[j * (nx + 1) + i] = field === "psi" ? p.psi : p.phi;
  }
  // Salto de cada elemento al cruzar su corte (semirrecta hacia la izquierda, θ = ±π)
  const jumps = model.elements.map(e => { const c = coef(e); return { e, j: TWO_PI * (field === "psi" ? c.re : c.im) }; }).filter(o => Math.abs(o.j) > 1e-12);
  const segs = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const xa = box.x0 + i * dx, ya = box.y0 + j * dy, xb = xa + dx, yb = ya + dy;
    if (model.elements.some(e => e.x >= xa - dx && e.x <= xb + dx && e.y >= ya - dy && e.y <= yb + dy)) continue;   // singularidad
    let net = 0;
    for (const { e, j: jj } of jumps) if (e.y >= ya - 1e-9 && e.y <= yb + 1e-9 && xa < e.x) net += jj;
    if (Math.abs(net) > 1e-9) continue;                                                                              // corte de rama
    const a = vals[j * (nx + 1) + i], b = vals[j * (nx + 1) + i + 1], c = vals[(j + 1) * (nx + 1) + i + 1], d = vals[(j + 1) * (nx + 1) + i];
    const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
    if (hi - lo > 40 * spacing) continue;
    for (let k = Math.ceil(lo / spacing); k * spacing <= hi; k++) {
      const L = k * spacing;
      const pts = [];
      const edge = (v1, v2, x1, y1, x2, y2) => { if ((v1 < L) !== (v2 < L)) { const t = (L - v1) / (v2 - v1); pts.push([x1 + t * (x2 - x1), y1 + t * (y2 - y1)]); } };
      edge(a, b, xa, ya, xb, ya); edge(b, c, xb, ya, xb, yb); edge(c, d, xb, yb, xa, yb); edge(d, a, xa, yb, xa, ya);
      if (pts.length >= 2) segs.push(pts[0][0], pts[0][1], pts[1][0], pts[1][1]);
      if (pts.length === 4) segs.push(pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
    }
  }
  return segs;
}

function contourSpacing(model) {
  const s = model.U * (DOM.y1 - DOM.y0) / 22;
  if (s > 0.01) return s;
  return Math.max(0.05, model.elements.reduce((t, e) => t + Math.abs(e.s), 0) / 36);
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
const TEX_FUNCS = new Set(["sen", "cos", "tan", "Re", "Im", "ln", "exp", "arg", "Res", "arctan", "Log"]);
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
    if (n === "vec") return `<mover accent="true">${group()}<mo stretchy="false">→</mo></mover>`;
    if (n === "tfrac") { const a = group(), b = group(); return `<mfrac>${a}${b}</mfrac>`; }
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
   Dibujo del campo (mapa de color + líneas de corriente y equipotenciales)
   --------------------------------------------------------------------- */
const SPEED_STOPS = [[0, [7, 26, 46]], [0.22, [13, 74, 107]], [0.42, [31, 138, 138]], [0.6, [108, 197, 138]], [0.8, [242, 209, 107]], [1, [255, 243, 196]]];
const PRESS_STOPS = [[0, [80, 150, 255]], [0.45, [32, 78, 150]], [0.75, [12, 24, 40]], [0.88, [120, 45, 85]], [1, [240, 90, 122]]];   // Cp de −3 a 1; Cp = 0 (corriente libre) oscuro
function ramp(stops, t) {
  t = clamp(t, 0, 1);
  for (let k = 1; k < stops.length; k++) if (t <= stops[k][0]) {
    const [t0, c0] = stops[k - 1], [t1, c1] = stops[k], f = (t - t0) / (t1 - t0);
    return [c0[0] + f * (c1[0] - c0[0]), c0[1] + f * (c1[1] - c0[1]), c0[2] + f * (c1[2] - c0[2])];
  }
  return stops[stops.length - 1][1];
}
const toPx = (x, y) => [(x - DOM.x0) * PX, (DOM.y1 - y) * PX];

function drawField(canvas, model, opts) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, CW, CH);
  const ref = vRef(model);
  if (opts.map !== "ninguno") {
    const nx = 240, ny = 120, img = new ImageData(nx, ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = DOM.x0 + (i + 0.5) * 8 / nx, y = DOM.y1 - (j + 0.5) * 4 / ny;
      const { u, v } = velocity(model, x, y), V = Math.hypot(u, v);
      const col = opts.map === "rapidez" ? ramp(SPEED_STOPS, V / (2.5 * ref)) : ramp(PRESS_STOPS, (1 - (V / ref) ** 2 + 3) / 4);
      const k = 4 * (j * nx + i);
      img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
    }
    const tmp = document.createElement("canvas"); tmp.width = nx; tmp.height = ny;
    tmp.getContext("2d").putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(tmp, 0, 0, CW, CH);
  } else { ctx.fillStyle = "#07101d"; ctx.fillRect(0, 0, CW, CH); }

  const spacing = contourSpacing(model);
  const stroke = (segs, style, width, dash) => {
    ctx.beginPath();
    for (let k = 0; k < segs.length; k += 4) { const [a, b] = toPx(segs[k], segs[k + 1]), [c, d] = toPx(segs[k + 2], segs[k + 3]); ctx.moveTo(a, b); ctx.lineTo(c, d); }
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
  };
  if (opts.phi) stroke(contourSegments(model, "phi", spacing), "rgba(200,168,255,.55)", 1, [4, 4]);
  if (opts.psi) stroke(contourSegments(model, "psi", spacing), "rgba(255,255,255,.75)", 1.3, []);
  if (opts.arrows) {
    ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1.2;
    for (let i = 0; i < 24; i++) for (let j = 0; j < 12; j++) {
      const x = DOM.x0 + (i + 0.5) * 8 / 24, y = DOM.y0 + (j + 0.5) * 4 / 12;
      if (model.elements.some(e => Math.hypot(x - e.x, y - e.y) < 0.15)) continue;
      const { u, v } = velocity(model, x, y), V = Math.hypot(u, v);
      if (V < 1e-9) continue;
      const L = Math.min(26, 14 * V / ref), [px, py] = toPx(x, y), ux = u / V, uy = -v / V;
      ctx.beginPath(); ctx.moveTo(px - ux * L / 2, py - uy * L / 2); ctx.lineTo(px + ux * L / 2, py + uy * L / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px + ux * L / 2, py + uy * L / 2); ctx.lineTo(px + ux * L / 2 - ux * 5 - uy * 3, py + uy * L / 2 - uy * 5 + ux * 3); ctx.lineTo(px + ux * L / 2 - ux * 5 + uy * 3, py + uy * L / 2 - uy * 5 - ux * 3); ctx.fill();
    }
  }
}

/* ---------------------------------------------------------------------
   Túnel: lienzo del campo + partículas + capa interactiva
   --------------------------------------------------------------------- */
function spawnParticle(P, k, model) {
  const sources = model.elements.filter(e => e.type === "fuente");
  const stream = model.U > 0.05;
  if (sources.length && (!stream || Math.random() < 0.3)) {
    const e = sources[Math.floor(Math.random() * sources.length)], a = Math.random() * TWO_PI;
    P.x[k] = e.x + 0.1 * Math.cos(a); P.y[k] = e.y + 0.1 * Math.sin(a);
  } else if (stream) {
    const ca = Math.cos(model.alpha), sa = Math.sin(model.alpha);
    if (Math.abs(sa) > 0.05 && Math.random() < Math.abs(sa) * 2 / (Math.abs(sa) * 2 + ca * 4)) { P.x[k] = DOM.x0 + Math.random() * 8; P.y[k] = sa > 0 ? DOM.y0 + 0.02 : DOM.y1 - 0.02; }
    else { P.x[k] = DOM.x0 + Math.random() * 0.15; P.y[k] = DOM.y0 + Math.random() * 4; }
  } else { P.x[k] = DOM.x0 + Math.random() * 8; P.y[k] = DOM.y0 + Math.random() * 4; }
  P.age[k] = 0; P.life[k] = stream ? 40 : 4 + Math.random() * 6;
}

function TunnelView({ model, opts, probe, onProbe, onMove, selected, onSelect, onRemove, stag, particles, animSpeed }) {
  const fieldRef = useRef(null), partRef = useRef(null), svgRef = useRef(null);
  const modelRef = useRef(model); modelRef.current = model;
  const speedRef = useRef(animSpeed); speedRef.current = animSpeed;
  const drag = useRef(null);
  const P = useRef(null);
  /* En pantallas angostas el lienzo se reduce: agrandamos marcadores y textos para que sigan siendo fáciles de tocar. */
  const [k, setK] = useState(1);
  useEffect(() => {
    const node = svgRef.current;
    const ro = new ResizeObserver(() => { const w = node.getBoundingClientRect().width; if (w > 0) setK(clamp(CW / w * 0.62, 1, 2.4)); });
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  useEffect(() => { drawField(fieldRef.current, model, opts); }, [model, opts.map, opts.psi, opts.phi, opts.arrows]);

  useEffect(() => {
    const ctx = partRef.current.getContext("2d");
    if (!particles) { ctx.clearRect(0, 0, CW, CH); return undefined; }
    if (!P.current) {
      P.current = { x: new Float32Array(N_PARTICLES), y: new Float32Array(N_PARTICLES), age: new Float32Array(N_PARTICLES), life: new Float32Array(N_PARTICLES) };
      for (let k = 0; k < N_PARTICLES; k++) { spawnParticle(P.current, k, modelRef.current); P.current.x[k] = DOM.x0 + Math.random() * 8; P.current.age[k] = Math.random() * 3; }
    }
    let frame, last = performance.now();
    const loop = now => {
      const dt = Math.min(0.05, (now - last) / 1000) * speedRef.current; last = now;
      const m = modelRef.current, p = P.current, ref = vRef(m);
      ctx.clearRect(0, 0, CW, CH);
      ctx.beginPath();
      for (let k = 0; k < N_PARTICLES; k++) {
        let x = p.x[k], y = p.y[k];
        const v1 = velocity(m, x, y);
        const xm = x + 0.5 * dt * v1.u, ym = y + 0.5 * dt * v1.v;
        const v2 = velocity(m, xm, ym);
        let dx = dt * v2.u, dy = dt * v2.v;
        const L = Math.hypot(dx, dy);
        if (L > 0.06) { dx *= 0.06 / L; dy *= 0.06 / L; }
        x += dx; y += dy; p.age[k] += Math.abs(dt);
        const dead = !(x > DOM.x0 - 0.05 && x < DOM.x1 + 0.05 && y > DOM.y0 - 0.05 && y < DOM.y1 + 0.05) || p.age[k] > p.life[k] ||
          m.elements.some(e => e.type === "sumidero" && Math.hypot(x - e.x, y - e.y) < 0.09) || !Number.isFinite(x);
        if (dead) { spawnParticle(p, k, m); continue; }
        p.x[k] = x; p.y[k] = y;
        const V = Math.hypot(v2.u, v2.v), tail = Math.min(0.16, 0.05 * V / ref * 1.4) / Math.max(V, 1e-9);
        const [a, b] = toPx(x, y), [c, d] = toPx(x - v2.u * tail, y - v2.v * tail);
        ctx.moveTo(a, b); ctx.lineTo(c, d);
      }
      ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.6; ctx.lineCap = "round"; ctx.stroke();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [particles]);

  const toM = e => {
    const b = svgRef.current.getBoundingClientRect();
    const px = (e.clientX - b.left) * CW / b.width, py = (e.clientY - b.top) * CH / b.height;
    return { x: clamp(DOM.x0 + px / PX, DOM.x0 + 0.02, DOM.x1 - 0.02), y: clamp(DOM.y1 - py / PX, DOM.y0 + 0.02, DOM.y1 - 0.02) };
  };
  const round = v => Math.round(v * 100) / 100;
  const down = (what, e) => {
    e.preventDefault(); e.stopPropagation();
    svgRef.current.setPointerCapture(e.pointerId);
    drag.current = what;
    if (typeof what === "number") onSelect(what);
    if (what === "probe-bg") { const m = toM(e); onProbe({ x: round(m.x), y: round(m.y) }); drag.current = "probe"; }
  };
  const move = e => {
    if (!drag.current) return;
    const m = toM(e);
    if (drag.current === "probe") onProbe({ x: round(m.x), y: round(m.y) });
    else onMove(drag.current, { x: round(m.x), y: round(m.y) });
  };
  const up = () => { drag.current = null; };
  const key = (id, e) => {
    const d = e.shiftKey ? 0.01 : 0.05;
    const moves = { ArrowRight: [d, 0], ArrowLeft: [-d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
    if (moves[e.key]) {
      e.preventDefault();
      if (id === "probe") onProbe({ x: round(clamp(probe.x + moves[e.key][0], DOM.x0, DOM.x1)), y: round(clamp(probe.y + moves[e.key][1], DOM.y0, DOM.y1)) });
      else { const it = model.elements.find(o => o.id === id); onMove(id, { x: round(clamp(it.x + moves[e.key][0], DOM.x0, DOM.x1)), y: round(clamp(it.y + moves[e.key][1], DOM.y0, DOM.y1)) }); }
    } else if ((e.key === "Delete" || e.key === "Backspace") && id !== "probe") { e.preventDefault(); onRemove(id); }
  };

  const ref = vRef(model);
  const [px, py] = toPx(probe.x, probe.y);
  const vel = velocity(model, probe.x, probe.y);
  const scaleA = 55 / ref;
  const lim = L => clamp(L, -150, 150);
  const ux = lim(vel.u * scaleA), vy = lim(vel.v * scaleA);
  const VL = Math.hypot(vel.u, vel.v) * scaleA, ka = VL > 150 ? 150 / VL : 1;

  return <div className="tunnel">
    <div className="tunnel-wall top" aria-hidden="true"><span>PARED DEL TÚNEL</span></div>
    <div className="tunnel-stage">
      <canvas ref={fieldRef} width={CW} height={CH} className="layer"/>
      <canvas ref={partRef} width={CW} height={CH} className="layer"/>
      <svg ref={svgRef} viewBox={`0 0 ${CW} ${CH}`} className="layer overlay" onPointerDown={e => down("probe-bg", e)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        role="application" aria-label="Sección de prueba del túnel. Clic para mover la sonda; arrastra fuentes, sumideros y vórtices.">
        <defs>
          <marker id="ah-v" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#fff"/></marker>
          <marker id="ah-u" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#ff8fa3"/></marker>
          <marker id="ah-w" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#7cc4ff"/></marker>
        </defs>
        {/* ejes */}
        {[-3, -2, -1, 1, 2, 3].map(x => <text key={x} x={toPx(x, 0)[0]} y={CH - 6} className="t-tick" textAnchor="middle" style={{ fontSize: 12 * k }}>{x} m</text>)}
        {[-1, 1].map(y => <text key={y} x="6" y={toPx(0, y)[1] + 4} className="t-tick" style={{ fontSize: 12 * k }}>{y} m</text>)}
        <text x={CW - 8} y={8 + 12 * k} className="t-flow" textAnchor="end" style={{ fontSize: 14 * k }}>{model.U > 0.05 ? `corriente U = ${fmt(model.U, 2)} m/s →` : "sin corriente"}</text>

        {stag.map((s, i) => { const [x, y] = toPx(s.re, s.im); return <g key={i} className="stag" style={{ strokeWidth: 2.6 * k }}><path d={`M${x - 6} ${y - 6}L${x + 6} ${y + 6}M${x - 6} ${y + 6}L${x + 6} ${y - 6}`}/><circle cx={x} cy={y} r="9"/></g>; })}

        {model.elements.map(e => { const [x, y] = toPx(e.x, e.y), t = TYPES[e.type];
          const offset = model.elements.filter(o => o.id < e.id && Math.hypot(o.x - e.x, o.y - e.y) < 0.05).length * 22;
          return <g key={e.id} className={`marker ${selected === e.id ? "sel" : ""}`} transform={`translate(${x + offset * k} ${y}) scale(${k})`} tabIndex={0} role="button"
            aria-label={`${t.name} en (${fmt(e.x, 2)}, ${fmt(e.y, 2)}). Flechas para mover, Suprimir para quitar.`}
            onPointerDown={ev => down(e.id, ev)} onKeyDown={ev => key(e.id, ev)} onFocus={() => onSelect(e.id)}>
            <circle r="16" className="m-hit"/>
            <circle r="12" className="m-body" style={{ stroke: t.color }}/>
            {e.type === "vortice" ? <path d={e.s >= 0 ? "M 6 -6 A 8 8 0 1 0 8 2" : "M -6 -6 A 8 8 0 1 1 -8 2"} className="m-swirl" style={{ stroke: t.color }} markerEnd=""/> : <text y="6" textAnchor="middle" className="m-sym" style={{ fill: t.color }}>{t.sym}</text>}
            {e.type === "vortice" && <path d={e.s >= 0 ? "M 8 2 l 3 -6 l -7 1 z" : "M -8 2 l -3 -6 l 7 1 z"} style={{ fill: t.color }}/>}
          </g>; })}

        {/* sonda */}
        <g className="probe" transform={`translate(${px} ${py})`} tabIndex={0} role="button" aria-label={`Sonda en (${fmt(probe.x, 2)}, ${fmt(probe.y, 2)}): u = ${fmt(vel.u, 3)}, v = ${fmt(vel.v, 3)} metros por segundo`}
          onPointerDown={e => down("probe", e)} onKeyDown={e => key("probe", e)}>
          <line x1="0" y1="0" x2={ux * ka} y2="0" className="a-u" markerEnd={Math.abs(ux) > 6 ? "url(#ah-u)" : undefined}/>
          <line x1={ux * ka} y1="0" x2={ux * ka} y2={-vy * ka} className="a-v" markerEnd={Math.abs(vy) > 6 ? "url(#ah-w)" : undefined}/>
          <line x1="0" y1="0" x2={ux * ka} y2={-vy * ka} className="a-V" markerEnd={VL > 6 ? "url(#ah-v)" : undefined}/>
          <g transform={`scale(${k})`}>
            <circle r="16" className="p-hit"/>
            <circle r="7" className="p-ring"/>
            <path d="M -13 0 H -8 M 8 0 H 13 M 0 -13 V -8 M 0 8 V 13" className="p-cross"/>
            <text x="12" y="-14" className="p-text">sonda</text>
          </g>
        </g>
      </svg>
    </div>
    <div className="tunnel-wall bottom" aria-hidden="true"><span>PARED DEL TÚNEL</span></div>
  </div>;
}

/* ---------------------------------------------------------------------
   Perfil de velocidad u(y), v(y) a lo largo de una vertical
   --------------------------------------------------------------------- */
function ProfilePlot({ model, probe, onPick }) {
  const W = 540, H = 330, pad = { l: 52, r: 14, t: 14, b: 38 };
  const ref = vRef(model);
  const ys = Array.from({ length: 241 }, (_, k) => DOM.y0 + 4 * k / 240);
  const data = ys.map(y => { const v = velocity(model, probe.x, y); return { y, u: v.u, v: v.v }; });
  const vmax = clamp(Math.max(ref * 1.2, ...data.map(d => Math.max(Math.abs(d.u), Math.abs(d.v))).filter(Number.isFinite)), ref, ref * 4);
  const X = v => pad.l + (clamp(v, -vmax, vmax) + vmax) / (2 * vmax) * (W - pad.l - pad.r);
  const Y = y => pad.t + (DOM.y1 - y) / 4 * (H - pad.t - pad.b);
  const path = key => { let d = "", pen = false; for (const p of data) { const val = p[key]; if (!Number.isFinite(val) || Math.abs(val) > vmax * 1.5) { pen = false; continue; } d += `${pen ? "L" : "M"}${X(val).toFixed(1)} ${Y(p.y).toFixed(1)} `; pen = true; } return d; };
  const pick = e => { const b = e.currentTarget.getBoundingClientRect(); const py = (e.clientY - b.top) * H / b.height; onPick(Math.round(clamp(DOM.y1 - (py - pad.t) / (H - pad.t - pad.b) * 4, DOM.y0 + 0.02, DOM.y1 - 0.02) * 100) / 100); };
  const ticks = [-1, -0.5, 0, 0.5, 1].map(f => f * vmax);
  const vel = velocity(model, probe.x, probe.y);
  return <div className="plot-wrap">
    <svg viewBox={`0 0 ${W} ${H}`} className="plot" onPointerDown={pick} onPointerMove={e => e.buttons === 1 && pick(e)} role="img" aria-label={`Perfil de velocidad en x = ${fmt(probe.x, 2)} m`}>
      {ticks.map((t, i) => <g key={i}><line x1={X(t)} x2={X(t)} y1={pad.t} y2={H - pad.b} className={t === 0 ? "zero" : "grid"}/><text x={X(t)} y={H - 20} className="tick" textAnchor="middle">{fmt(t, 1)}</text></g>)}
      {[-2, -1, 0, 1, 2].map(y => <g key={y}><line x1={pad.l} x2={W - pad.r} y1={Y(y)} y2={Y(y)} className="grid"/><text x={pad.l - 6} y={Y(y) + 4} className="tick" textAnchor="end">{y} m</text></g>)}
      <text x={(W + pad.l) / 2} y={H - 4} className="tick" textAnchor="middle">velocidad [m/s]</text>
      <path d={path("u")} className="series" style={{ stroke: "#ff8fa3" }}/>
      <path d={path("v")} className="series" style={{ stroke: "#7cc4ff" }}/>
      <line x1={pad.l} x2={W - pad.r} y1={Y(probe.y)} y2={Y(probe.y)} className="cursor"/>
      {Number.isFinite(vel.u) && <circle cx={X(vel.u)} cy={Y(probe.y)} r="5" fill="#ff8fa3" stroke="#fff" strokeWidth="1.5"/>}
      {Number.isFinite(vel.v) && <circle cx={X(vel.v)} cy={Y(probe.y)} r="5" fill="#7cc4ff" stroke="#fff" strokeWidth="1.5"/>}
    </svg>
    <div className="plot-legend"><span><i className="swatch" style={{ background: "#ff8fa3" }}/>u (horizontal)</span><span><i className="swatch" style={{ background: "#7cc4ff" }}/>v (vertical)</span><span>Clic en la gráfica: mover la sonda en y</span></div>
  </div>;
}

/* ---------------------------------------------------------------------
   Red local de φ y ψ alrededor de la sonda (ortogonalidad)
   --------------------------------------------------------------------- */
function LocalNet({ model, probe }) {
  const S = 300, R = 0.4;
  const box = { x0: probe.x - R, x1: probe.x + R, y0: probe.y - R, y1: probe.y + R };
  const vel = velocity(model, probe.x, probe.y), V = Math.hypot(vel.u, vel.v);
  const spacing = Math.max(V, 1e-6) * 2 * R / 9;
  const near = model.elements.some(e => Math.hypot(e.x - probe.x, e.y - probe.y) < 0.06);
  const segsPsi = useMemo(() => near ? [] : contourSegments(model, "psi", spacing, box, 60, 60), [model, probe.x, probe.y]);
  const segsPhi = useMemo(() => near ? [] : contourSegments(model, "phi", spacing, box, 60, 60), [model, probe.x, probe.y]);
  const T = (x, y) => [(x - box.x0) / (2 * R) * S, (box.y1 - y) / (2 * R) * S];
  const toD = segs => { let d = ""; for (let k = 0; k < segs.length; k += 4) { const [a, b] = T(segs[k], segs[k + 1]), [c, e] = T(segs[k + 2], segs[k + 3]); d += `M${a.toFixed(1)} ${b.toFixed(1)}L${c.toFixed(1)} ${e.toFixed(1)}`; } return d; };
  const L = 70, ux = V ? vel.u / V : 0, uy = V ? vel.v / V : 0;
  return <svg viewBox={`0 0 ${S} ${S}`} className="localnet" role="img" aria-label="Red local de líneas de corriente y equipotenciales alrededor de la sonda">
    <defs><marker id="ah-ln" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#fff"/></marker></defs>
    <rect width={S} height={S} className="ln-bg"/>
    <path d={toD(segsPhi)} className="ln-phi"/>
    <path d={toD(segsPsi)} className="ln-psi"/>
    {V > 1e-9 && <line x1={S / 2} y1={S / 2} x2={S / 2 + ux * L} y2={S / 2 - uy * L} className="ln-v" markerEnd="url(#ah-ln)"/>}
    <circle cx={S / 2} cy={S / 2} r="4.5" className="ln-dot"/>
    <rect x="4" y={S - 24} width="150" height="18" rx="4" fill="rgba(8,18,33,.85)"/><text x="8" y={S - 11} className="tick">ventana de {fmt(2 * R, 1)} m × {fmt(2 * R, 1)} m</text>
    {near && <text x={S / 2} y={S / 2 - 14} className="tick" textAnchor="middle">sonda sobre un elemento</text>}
  </svg>;
}

/* ---------------------------------------------------------------------
   Guía, ayuda y ruta del proceso
   --------------------------------------------------------------------- */
const TOUR_STEPS = [
  { tab: null, target: null, title: "Túnel de flujo y Cauchy-Riemann", body: "En la sección de prueba de un túnel el fluido avanza con velocidad U. Agregas fuentes, sumideros y vórtices, y la sonda mide la velocidad horizontal u y la vertical v en cualquier punto.", detail: "El flujo se describe con un potencial complejo F(z) = φ + iψ. Las ecuaciones de Cauchy-Riemann dan u y v a partir de φ y ψ.", intro: true },
  { tab: null, target: "process", title: "Ruta del proceso", body: "Elementos → potencial complejo F(z) → Cauchy-Riemann → u y v en la sonda → rapidez y presión.", detail: "Haz clic en una etapa para ver su desarrollo." },
  { tab: "tunel", target: "tunnel", title: "La sección de prueba", body: "Las partículas blancas son el fluido. Las líneas blancas son líneas de corriente (ψ constante) y las moradas punteadas, equipotenciales (φ constante). El color es la rapidez.", detail: "Arrastra las fuentes (+), sumideros (−) y vórtices (↺). Haz clic en cualquier lugar para mover la sonda. Las ✕ son puntos de estancamiento (velocidad cero)." },
  { tab: "tunel", target: "elements", title: "Elementos del flujo", body: "Elige un ejemplo o agrega elementos. Selecciona uno para cambiar su caudal m o su circulación Γ.", detail: "Con el teclado: Tab hasta un elemento, flechas para moverlo, Suprimir para quitarlo." },
  { tab: "tunel", target: "stream", title: "Corriente del túnel y vista", body: "U es la velocidad del ventilador o la bomba y α su inclinación. Abajo eliges qué dibujar: rapidez o presión, líneas, flechas y partículas.", detail: "Con «Presión» se ve Bernoulli: donde el fluido va rápido la presión baja (azul)." },
  { tab: "tunel", target: "probe", title: "La sonda", body: "Muestra u y v en el punto elegido, calculadas con F'(z) = u − iv, y las compara con las derivadas parciales de φ y ψ.", detail: "Flecha rosa: u (horizontal). Flecha azul: v (vertical). Flecha blanca: la velocidad total." },
  { tab: "analisis", target: "superposicion", title: "Superposición", body: "La velocidad en la sonda es la suma de lo que aporta cada elemento: el flujo potencial es lineal.", detail: "La tabla también muestra la comprobación de Cauchy-Riemann con diferencias finitas." },
  { tab: "analisis", target: "profile", title: "Perfil y red local", body: "El perfil muestra u(y) y v(y) a lo largo de una vertical del túnel. La red local muestra que las líneas φ y ψ se cruzan en ángulo recto.", detail: "La ortogonalidad es consecuencia directa de Cauchy-Riemann." },
  { tab: "desarrollo", target: "math-steps", title: "Desarrollo", body: "Siete pasos: potencial complejo de cada elemento, Cauchy-Riemann, derivación de u y v, suma en la sonda, comprobaciones y Bernoulli.", detail: "Todo con los valores actuales de tu túnel." }
];

const HELP = {
  tunel: {
    title: "¿Qué hago en esta pestaña?",
    items: [
      ["Armar el flujo", "elige un ejemplo o agrega fuentes, sumideros y vórtices; arrástralos dentro del túnel."],
      ["Medir", "haz clic en cualquier punto para poner la sonda: verás u, v, la rapidez y la presión ahí."],
      ["Ajustar", "selecciona un elemento para cambiar su intensidad; U y α controlan la corriente del túnel."],
      ["Leer", "líneas blancas: ψ constante (trayectorias); moradas: φ constante; ✕: estancamiento."]
    ]
  },
  analisis: {
    title: "¿Qué hago en esta pestaña?",
    items: [
      ["Superposición", "la tabla separa el aporte de cada elemento a u y v y los suma."],
      ["Cauchy-Riemann", "compara φ_x con ψ_y y φ_y con −ψ_x calculadas numéricamente."],
      ["Perfil", "u(y) y v(y) a lo largo de la vertical de la sonda; haz clic para mover la sonda."],
      ["Red local", "zoom alrededor de la sonda: φ y ψ se cortan a 90°."]
    ]
  },
  desarrollo: {
    title: "¿Cómo leer el desarrollo?",
    items: [
      ["Siete pasos", "del potencial complejo a la velocidad en la sonda, con comprobaciones."],
      ["Fórmula y números", "cada paso muestra la regla general y debajo tus valores."],
      ["Cambiar el flujo", "vuelve a «Túnel» y mueve elementos o la sonda: todo se recalcula."]
    ]
  }
};

function ProcessStrip({ model, probe, vel, onGo }) {
  const counts = ["fuente", "sumidero", "vortice"].map(t => model.elements.filter(e => e.type === t).length);
  const V = Math.hypot(vel.u, vel.v), ref = vRef(model);
  const stages = [
    { id: "paso-1", label: "Elementos", value: <>U = {fmt(model.U, 2)} m/s<br/>{counts[0]} fuente(s), {counts[1]} sumidero(s), {counts[2]} vórtice(s)</> },
    { id: "paso-2", label: "F(z) = φ + iψ", value: <>{1 + model.elements.length} términos<br/>superpuestos</> },
    { id: "paso-3", label: "Cauchy-Riemann", value: <>u = φₓ = ψᵧ<br/>v = φᵧ = −ψₓ</> },
    { id: "paso-5", label: "Sonda", value: <>({fmt(probe.x, 2)}, {fmt(probe.y, 2)})<br/>u = {fmt(vel.u, 3)}, v = {fmt(vel.v, 3)}</> },
    { id: "paso-7", label: "Rapidez y presión", value: <>|V| = {fmt(V, 3)} m/s<br/>{model.U > 0.05 ? `Cp = ${fmt(1 - (V / ref) ** 2, 3)}` : `V²/2 = ${fmt(V * V / 2, 3)}`}</> }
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

/* ---------------------------------------------------------------------
   Aplicación
   --------------------------------------------------------------------- */
function readTutorialSeen() { try { return window.localStorage.getItem(TUTORIAL_KEY) === "1"; } catch { return false; } }
function saveTutorialSeen() { try { window.localStorage.setItem(TUTORIAL_KEY, "1"); } catch { /* sin almacenamiento */ } }
const DEG = Math.PI / 180;
const zt = (x, y) => cnum(cx(x, y), 2);
/* z − z₀ simplificado: z + 1, z − 1.5i, z − (1 + 0.5i)… */
function zMinus(x, y) {
  if (Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12) return "z";
  if (Math.abs(y) < 1e-12) return `z ${x < 0 ? "+" : "-"} ${nf(Math.abs(x), 2)}`;
  if (Math.abs(x) < 1e-12) return `z ${y < 0 ? "+" : "-"} ${cnum(cx(0, Math.abs(y)), 2)}`;
  return `z - (${zt(x, y)})`;
}
const ELEMENT_NAMES = { fuente: "Fuente", sumidero: "Sumidero", vortice: "Vórtice" };

export default function App() {
  const first = PRESETS[0];
  const [U, setU] = useState(first.U);
  const [alphaDeg, setAlphaDeg] = useState(0);
  const [elements, setElements] = useState(() => first.make());
  const [probe, setProbe] = useState({ x: 0, y: 1 });
  const [selected, setSelected] = useState(null);
  const [opts, setOpts] = useState({ map: "rapidez", psi: true, phi: false, arrows: false });
  const [particles, setParticles] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1);
  const [activeTab, setActiveTab] = useState("tunel");
  const [helpOpen, setHelpOpen] = useState(true);
  const [tourIndex, setTourIndex] = useState(() => (readTutorialSeen() ? -1 : 0));
  const pendingScroll = useRef(null);

  const model = useMemo(() => ({ U, alpha: alphaDeg * DEG, elements }), [U, alphaDeg, elements]);
  const stag = useMemo(() => stagnationPoints(model), [model]);
  const vel = velocity(model, probe.x, probe.y);
  const V = Math.hypot(vel.u, vel.v);
  const ref = vRef(model);
  const der = numericDerivatives(model, probe.x, probe.y);
  const pot = potential(model, probe.x, probe.y);
  const sel = elements.find(e => e.id === selected);
  const onElement = elements.some(e => Math.hypot(e.x - probe.x, e.y - probe.y) < 1e-6);

  const applyPreset = p => { setU(p.U); setAlphaDeg(p.alpha); setElements(p.make()); setSelected(null); };
  const addElement = type => {
    const taken = elements.length;
    const e = el(type, clamp(-1.5 + (taken % 4) * 1, -3, 3), taken % 2 ? -0.8 : 0.8);
    setElements(list => [...list, e]); setSelected(e.id);
  };
  const moveElement = (id, pos) => setElements(list => list.map(e => (e.id === id ? { ...e, ...pos } : e)));
  const patchElement = (id, patch) => setElements(list => list.map(e => (e.id === id ? { ...e, ...patch } : e)));
  const removeElement = id => { setElements(list => list.filter(e => e.id !== id)); setSelected(null); };

  /* Guía */
  useEffect(() => {
    document.querySelectorAll(".tour-highlight").forEach(n => n.classList.remove("tour-highlight"));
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
    const n = document.getElementById(pendingScroll.current);
    pendingScroll.current = null;
    if (n) setTimeout(() => n.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  }, [activeTab]);

  /* Superposición en la sonda */
  const z = cx(probe.x, probe.y);
  const sc = streamC(U, alphaDeg * DEG);
  const rows = [{ key: "U", name: "Corriente del túnel", color: "#a9e6ff", u: sc.re, v: -sc.im, formula: "U\\cos\\alpha,\\; U\\sen\\alpha" },
    ...elements.map((e, k) => ({ key: e.id, name: `${ELEMENT_NAMES[e.type]} ${k + 1}`, color: TYPES[e.type].color, e, ...contribution(e, z) }))];
  const cpText = U > 0.05 ? fmt(1 - (V / U) ** 2, 4) : "—";
  const crOk = Math.abs(der.phi_x - der.psi_y) < 1e-5 * Math.max(1, V) && Math.abs(der.phi_y + der.psi_x) < 1e-5 * Math.max(1, V);

  /* Términos de F(z) para el desarrollo */
  const terms = [U > 0 ? `${nf(U, 2)}${alphaDeg ? `\\,e^{-i\\,${nf(alphaDeg, 1)}^{\\circ}}` : ""}\\,z` : null,
    ...elements.map(e => {
      const arg = zMinus(e.x, e.y);
      if (e.type === "fuente") return `\\frac{${nf(e.s, 2)}}{2\\pi}\\ln\\left(${arg}\\right)`;
      if (e.type === "sumidero") return `-\\frac{${nf(e.s, 2)}}{2\\pi}\\ln\\left(${arg}\\right)`;
      return `${e.s < 0 ? "+" : "-"}\\frac{${nf(Math.abs(e.s), 2)}\\,i}{2\\pi}\\ln\\left(${arg}\\right)`;
    })].filter(Boolean);
  const Fz = `F(z) = ${terms.length ? terms.join(" + ").replace(/\+ -/g, "- ").replace(/\+ \+/g, "+ ") : "0"}`;

  const toggle = key => setOpts(o => ({ ...o, [key]: !o[key] }));

  return <main className="complex-lab">
    <header className="hero">
      <div>
        <span className="eyebrow">COMPLEXLAB · VARIABLE COMPLEJA Y MECÁNICA DE FLUIDOS</span>
        <h1>Túnel de flujo: fuentes, sumideros y vórtices</h1>
        <p>Calcula la velocidad horizontal u y vertical v en cualquier punto del túnel con las ecuaciones de Cauchy-Riemann aplicadas al potencial complejo F(z) = φ + iψ.</p>
      </div>
      <div className="hero-actions">
        <button className="ghost-button" type="button" onClick={() => setTourIndex(0)}>ⓘ Ver guía</button>
        <span className="hero-chip"><span className="live-dot" style={particles ? undefined : { background: "#94a9c0", boxShadow: "none" }}/>{particles ? "Flujo animado" : "Animación detenida"}</span>
      </div>
    </header>

    <ProcessStrip model={model} probe={probe} vel={vel} onGo={goToStep}/>

    <nav className="tabs" aria-label="Secciones de la simulación">
      {[["tunel", "≋", "1 · Túnel"], ["analisis", "∂", "2 · Cauchy-Riemann en la sonda"], ["desarrollo", "∑", "3 · Desarrollo"]].map(([id, icon, label]) =>
        <button key={id} type="button" className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined}><span aria-hidden="true">{icon}</span> {label}</button>)}
    </nav>

    <HelpPanel tab={activeTab} open={helpOpen} onToggle={() => setHelpOpen(o => !o)}/>

    {/* ===================== Pestaña 1 ===================== */}
    {activeTab === "tunel" && <section className="tunnel-page">
      <section className="panel" data-tour="tunnel">
        <div className="panel-heading">
          <div><span className="section-kicker">SECCIÓN DE PRUEBA · 8 m × 4 m</span><h2>Flujo en el túnel</h2></div>
          <div className="legend-bar">
            {opts.map !== "ninguno" && <><span>{opts.map === "rapidez" ? "lento" : "Cp = −3 (baja)"}</span><i className={`bar ${opts.map}`}/><span>{opts.map === "rapidez" ? `rápido (≥ ${fmt(2.5 * ref, 1)} m/s)` : "Cp = 1 (alta)"}</span></>}
          </div>
        </div>
        <TunnelView model={model} opts={opts} probe={probe} onProbe={setProbe} onMove={moveElement} selected={selected} onSelect={setSelected} onRemove={removeElement} stag={stag} particles={particles} animSpeed={animSpeed}/>
        <div className="tunnel-legend">
          <span><i className="lk psi"/>línea de corriente (ψ constante)</span>
          {opts.phi && <span><i className="lk phi"/>equipotencial (φ constante)</span>}
          <span><i className="lk stag">✕</i>estancamiento ({stag.length})</span>
          <span><i className="lk u"/>u</span><span><i className="lk v"/>v</span>
          <span className="muted">Clic en el túnel: mover la sonda · arrastra los elementos</span>
        </div>
      </section>

      <div className="control-grid">
        <section className="panel" data-tour="elements">
          <span className="section-kicker">ELEMENTOS</span>
          <h3>Fuentes, sumideros y vórtices</h3>
          <div className="chips">{PRESETS.map(p => <button key={p.id} type="button" className="chip" title={p.hint} onClick={() => applyPreset(p)}>{p.name}</button>)}</div>
          <div className="add-row">{Object.entries(TYPES).map(([t, info]) => <button key={t} type="button" className="ghost-button small add" style={{ borderColor: info.color }} onClick={() => addElement(t)} disabled={elements.length >= 8} title={info.hint}>
            <b style={{ color: info.color }}>{info.sym}</b> {info.name}</button>)}</div>
          <ul className="el-list">{elements.length === 0 && <li className="muted small-text">Sin elementos: solo la corriente uniforme del túnel.</li>}
            {elements.map((e, k) => <li key={e.id}><button type="button" className={`el-item ${selected === e.id ? "active" : ""}`} onClick={() => setSelected(e.id)}>
              <b style={{ color: TYPES[e.type].color }}>{TYPES[e.type].sym}</b>{ELEMENT_NAMES[e.type]} {k + 1}<span>({fmt(e.x, 2)}, {fmt(e.y, 2)}) · {TYPES[e.type].param} = {fmt(e.s, 1)}</span></button></li>)}
          </ul>
          {sel && <div className="el-editor" style={{ borderColor: TYPES[sel.type].color }}>
            <div className="el-editor-head"><b style={{ color: TYPES[sel.type].color }}>{TYPES[sel.type].name} seleccionado</b><button type="button" className="ghost-button small danger" onClick={() => removeElement(sel.id)}>Quitar</button></div>
            <Slider label={TYPES[sel.type].label} unit="m²/s" value={sel.s} min={TYPES[sel.type].min} max={TYPES[sel.type].max} step={TYPES[sel.type].step} digits={1} onChange={v => patchElement(sel.id, { s: v })}/>
            <Slider label="Posición x" unit="m" value={sel.x} min={DOM.x0 + 0.1} max={DOM.x1 - 0.1} step={0.05} digits={2} onChange={v => patchElement(sel.id, { x: v })}/>
            <Slider label="Posición y" unit="m" value={sel.y} min={DOM.y0 + 0.1} max={DOM.y1 - 0.1} step={0.05} digits={2} onChange={v => patchElement(sel.id, { y: v })}/>
            <p className="muted small-text">{sel.type === "vortice" ? "Γ > 0: giro antihorario; Γ < 0: horario." : "m es el caudal por unidad de profundidad: m²/s."}</p>
          </div>}
        </section>

        <section className="panel" data-tour="stream">
          <span className="section-kicker">CORRIENTE Y VISTA</span>
          <h3>Ventilador del túnel</h3>
          <Slider label="Velocidad de la corriente U" unit="m/s" value={U} min={0} max={4} step={0.1} digits={1} onChange={setU}/>
          <Slider label="Ángulo de la corriente α" unit="°" value={alphaDeg} min={-30} max={30} step={1} digits={0} onChange={setAlphaDeg}/>
          <div className="seg" role="radiogroup" aria-label="Mapa de color">
            {[["rapidez", "Rapidez"], ["presion", "Presión"], ["ninguno", "Sin color"]].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={opts.map === k} className={opts.map === k ? "active" : ""} onClick={() => setOpts(o => ({ ...o, map: k }))}>{l}</button>)}
          </div>
          <div className="toggles">
            <label className="switch"><input type="checkbox" checked={opts.psi} onChange={() => toggle("psi")}/>Líneas de corriente ψ</label>
            <label className="switch"><input type="checkbox" checked={opts.phi} onChange={() => toggle("phi")}/>Equipotenciales φ</label>
            <label className="switch"><input type="checkbox" checked={opts.arrows} onChange={() => toggle("arrows")}/>Flechas de velocidad</label>
            <label className="switch"><input type="checkbox" checked={particles} onChange={e => setParticles(e.target.checked)}/>Partículas animadas</label>
          </div>
          <Slider label="Velocidad de la animación" unit="×" value={animSpeed} min={0.1} max={2} step={0.1} digits={1} onChange={setAnimSpeed}/>
        </section>

        <section className="panel probe-panel" data-tour="probe">
          <span className="section-kicker">SONDA · z = {fmt(probe.x, 2)} {probe.y < 0 ? "−" : "+"} {fmt(Math.abs(probe.y), 2)}i m</span>
          <h3>Velocidad en el punto</h3>
          {onElement ? <p className="warn-text">⚠ La sonda está justo sobre un elemento: ahí la velocidad no está definida. Muévela.</p> : <>
            <div className="big-readout">
              <div className="ru"><span>u (horizontal)</span><b>{fmt(vel.u, 4)}</b><small>m/s</small></div>
              <div className="rv"><span>v (vertical)</span><b>{fmt(vel.v, 4)}</b><small>m/s</small></div>
            </div>
            <div className="mini-grid">
              <div><span>Rapidez |V|</span><b>{fmt(V, 4)} m/s</b></div>
              <div><span>Dirección</span><b>{fmt(Math.atan2(vel.v, vel.u) / DEG, 1)}°</b></div>
              <div><span>{U > 0.05 ? "Cp = 1 − (V/U)²" : "V²/2 (energía cinética)"}</span><b>{U > 0.05 ? cpText : fmt(V * V / 2, 4)}</b></div>
              <div><span>φ, ψ</span><b>{fmt(pot.phi, 3)}, {fmt(pot.psi, 3)}</b></div>
            </div>
            <Tex block className="eq-num" t={`F'(z) = u - iv = ${cnum(cx(vel.u, -vel.v), 4)}`}/>
            <div className={`cr-check ${crOk ? "ok" : ""}`}>
              <span className="cr-title">Cauchy-Riemann en la sonda</span>
              <Tex t={`\\phi_x = ${nf(der.phi_x, 4)} \\;=\\; \\psi_y = ${nf(der.psi_y, 4)}`}/>
              <Tex t={`\\phi_y = ${nf(der.phi_y, 4)} \\;=\\; -\\psi_x = ${nf(-der.psi_x, 4)}`}/>
            </div>
            <div className="probe-actions">
              <button type="button" className="ghost-button small" onClick={() => setActiveTab("analisis")}>Ver análisis →</button>
              <button type="button" className="ghost-button small" onClick={() => goToStep("paso-5")}>Ver cálculo →</button>
            </div>
          </>}
        </section>
      </div>
    </section>}

    {/* ===================== Pestaña 2 ===================== */}
    {activeTab === "analisis" && <section className="analysis-page">
      <section className="panel" data-tour="superposicion">
        <div className="panel-heading">
          <div><span className="section-kicker">SONDA EN z = {fmt(probe.x, 2)} {probe.y < 0 ? "−" : "+"} {fmt(Math.abs(probe.y), 2)}i</span><h2>Superposición: cada elemento aporta su parte</h2></div>
          <button type="button" className="ghost-button small" onClick={() => setActiveTab("tunel")}>Mover la sonda en el túnel</button>
        </div>
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Elemento</th><th>Posición</th><th>Intensidad</th><th>u [m/s]</th><th>v [m/s]</th></tr></thead>
          <tbody>
            {rows.map(r => <tr key={r.key}><td style={{ color: r.color }}>{r.name}</td><td>{r.e ? `(${fmt(r.e.x, 2)}, ${fmt(r.e.y, 2)})` : "todo el túnel"}</td><td>{r.e ? `${TYPES[r.e.type].param} = ${fmt(r.e.s, 1)}` : `U = ${fmt(U, 2)}, α = ${fmt(alphaDeg, 0)}°`}</td><td>{fmt(r.u, 5)}</td><td>{fmt(r.v, 5)}</td></tr>)}
            <tr className="sum-row"><td>Total</td><td/><td/><td>{fmt(vel.u, 5)}</td><td>{fmt(vel.v, 5)}</td></tr>
          </tbody>
        </table></div>
        <div className="cr-grid">
          {[["\\phi_x", der.phi_x, "\\psi_y", der.psi_y, "u"], ["\\phi_y", der.phi_y, "-\\psi_x", -der.psi_x, "v"]].map(([a, av, b, bv, name]) => <div key={name} className="cr-card">
            <span>{name === "u" ? "Velocidad horizontal u" : "Velocidad vertical v"}</span>
            <Tex block t={`${name} = ${a} = ${b}`}/>
            <Tex block className="eq-num" t={`${nf(av, 6)} \\;\\text{y}\\; ${nf(bv, 6)}`}/>
            <small>Diferencia: {Math.abs(av - bv).toExponential(1)} · con F'(z): {fmt(name === "u" ? vel.u : vel.v, 6)}</small>
          </div>)}
          <div className="cr-card">
            <span>φ es armónica (ecuación de Laplace)</span>
            <Tex block t={"\\nabla^2\\phi = \\phi_{xx} + \\phi_{yy} = 0"}/>
            <Tex block className="eq-num" t={`\\nabla^2\\phi \\approx ${nf(der.lap, 4)}`}/>
            <small>Diferencias finitas con h = 0.001 m: cero salvo el error numérico.</small>
          </div>
        </div>
      </section>

      <div className="analysis-grid" data-tour="profile">
        <section className="panel">
          <span className="section-kicker">PERFIL DE VELOCIDAD EN x = {fmt(probe.x, 2)} m</span>
          <h3>u(y) y v(y) de pared a pared</h3>
          <ProfilePlot model={model} probe={probe} onPick={y => setProbe(p => ({ ...p, y }))}/>
          <Slider label="Posición x del perfil" unit="m" value={probe.x} min={DOM.x0 + 0.05} max={DOM.x1 - 0.05} step={0.05} digits={2} onChange={x => setProbe(p => ({ ...p, x }))}/>
        </section>
        <section className="panel">
          <span className="section-kicker">RED LOCAL ALREDEDOR DE LA SONDA</span>
          <h3>ψ y φ se cruzan a 90°</h3>
          <LocalNet model={model} probe={probe}/>
          <p className="caption">Líneas blancas: ψ constante (el fluido se mueve a lo largo de ellas). Moradas punteadas: φ constante. Por Cauchy-Riemann, ∇φ · ∇ψ = φₓψₓ + φᵧψᵧ = φₓ(−φᵧ) + φᵧφₓ = 0: los gradientes son perpendiculares.</p>
        </section>
      </div>
    </section>}

    {/* ===================== Pestaña 3 ===================== */}
    {activeTab === "desarrollo" && <section className="math-page" data-tour="math-steps">
      <section className="panel math-intro">
        <span className="section-kicker">DEL POTENCIAL COMPLEJO A LAS VELOCIDADES u Y v</span>
        <h2>La ruta completa</h2>
        <Tex block className="eq-hero" t={"F(z) = \\phi + i\\psi \\;\\to\\; \\text{Cauchy-Riemann} \\;\\to\\; u = \\frac{\\partial\\phi}{\\partial x} = \\frac{\\partial\\psi}{\\partial y}, \\quad v = \\frac{\\partial\\phi}{\\partial y} = -\\frac{\\partial\\psi}{\\partial x}"}/>
        <p>Valores actuales: <Tex t={`U = ${nf(U, 2)}\\,\\text{m/s},\\; \\alpha = ${nf(alphaDeg, 1)}^{\\circ}`}/>, {elements.length} elemento(s), sonda en <Tex t={`z = ${zt(probe.x, probe.y)}`}/>.</p>
      </section>

      <article className="panel step" id="paso-1">
        <div className="step-head"><span className="step-num">1</span><div><h3>Potencial complejo de cada elemento</h3><p>Un flujo plano, incompresible e irrotacional se describe con una función analítica F(z). Los flujos simples se suman (superposición).</p></div></div>
        <Tex block t={"\\text{corriente: } U e^{-i\\alpha} z \\qquad \\text{fuente: } \\frac{m}{2\\pi}\\ln(z - z_0) \\qquad \\text{sumidero: } -\\frac{m}{2\\pi}\\ln(z - z_0) \\qquad \\text{vórtice: } -\\frac{i\\Gamma}{2\\pi}\\ln(z - z_0)"}/>
        <Tex block className="eq-result" t={Fz}/>
      </article>

      <article className="panel step" id="paso-2">
        <div className="step-head"><span className="step-num">2</span><div><h3>Separar en φ (potencial) y ψ (corriente)</h3><p>Escribiendo z − z₀ = r·e<sup>iθ</sup> (distancia r y ángulo θ medidos desde el elemento), el logaritmo es ln(z − z₀) = ln r + iθ. La parte real es φ y la imaginaria es ψ.</p></div></div>
        <Tex block t={"\\text{corriente: } \\phi = U(x\\cos\\alpha + y\\sen\\alpha), \\quad \\psi = U(y\\cos\\alpha - x\\sen\\alpha)"}/>
        <Tex block t={"\\text{fuente: } \\phi = \\frac{m}{2\\pi}\\ln r, \\quad \\psi = \\frac{m}{2\\pi}\\theta \\qquad \\text{vórtice: } \\phi = \\frac{\\Gamma}{2\\pi}\\theta, \\quad \\psi = -\\frac{\\Gamma}{2\\pi}\\ln r"}/>
        <Tex block t={"r = \\sqrt{(x - x_0)^2 + (y - y_0)^2}, \\qquad \\theta = \\arctan\\frac{y - y_0}{x - x_0}"}/>
        <p>El sumidero es una fuente con m negativo. ψ constante son las líneas de corriente y φ constante las equipotenciales. En la sonda: <Tex t={`\\phi = ${nf(pot.phi, 4)},\\; \\psi = ${nf(pot.psi, 4)}`}/>.</p>
      </article>

      <article className="panel step" id="paso-3">
        <div className="step-head"><span className="step-num">3</span><div><h3>Ecuaciones de Cauchy-Riemann</h3><p>Como F es analítica, sus partes real e imaginaria cumplen:</p></div></div>
        <Tex block className="eq-result" t={"\\frac{\\partial\\phi}{\\partial x} = \\frac{\\partial\\psi}{\\partial y}, \\qquad \\frac{\\partial\\phi}{\\partial y} = -\\frac{\\partial\\psi}{\\partial x}"}/>
        <p>La velocidad es el gradiente del potencial, <Tex t={"\\vec V = \\nabla\\phi"}/>. Por Cauchy-Riemann también se obtiene de ψ:</p>
        <Tex block t={"u = \\frac{\\partial\\phi}{\\partial x} = \\frac{\\partial\\psi}{\\partial y}, \\qquad v = \\frac{\\partial\\phi}{\\partial y} = -\\frac{\\partial\\psi}{\\partial x}"}/>
        <Tex block t={"F'(z) = \\frac{\\partial\\phi}{\\partial x} + i\\frac{\\partial\\psi}{\\partial x} = u - iv \\qquad (\\text{velocidad compleja conjugada})"}/>
      </article>

      <article className="panel step" id="paso-4">
        <div className="step-head"><span className="step-num">4</span><div><h3>u y v de cada tipo de elemento</h3><p>Derivando φ y ψ del paso 2 y comprobando que ambas rutas dan lo mismo.</p></div></div>
        <Tex block t={"\\text{fuente: } u = \\frac{\\partial}{\\partial x}\\left(\\frac{m}{2\\pi}\\ln r\\right) = \\frac{m}{2\\pi}\\frac{x - x_0}{r^2} \\quad\\text{y}\\quad u = \\frac{\\partial}{\\partial y}\\left(\\frac{m}{2\\pi}\\theta\\right) = \\frac{m}{2\\pi}\\frac{x - x_0}{r^2} \\;\\checkmark"}/>
        <Tex block t={"\\text{fuente: } v = \\frac{\\partial\\phi}{\\partial y} = \\frac{m}{2\\pi}\\frac{y - y_0}{r^2} = -\\frac{\\partial\\psi}{\\partial x}"}/>
        <Tex block t={"\\text{vórtice: } u = \\frac{\\partial\\psi}{\\partial y} = -\\frac{\\Gamma}{2\\pi}\\frac{y - y_0}{r^2}, \\qquad v = -\\frac{\\partial\\psi}{\\partial x} = \\frac{\\Gamma}{2\\pi}\\frac{x - x_0}{r^2}"}/>
        <Tex block t={"\\text{corriente: } u = U\\cos\\alpha, \\qquad v = U\\sen\\alpha"}/>
        <p className="check">Fuente y sumidero empujan el fluido en dirección radial; el vórtice lo empuja en dirección tangencial. Las dos rapideces decrecen como 1/r.</p>
      </article>

      <article className="panel step" id="paso-5">
        <div className="step-head"><span className="step-num">5</span><div><h3>Velocidad en la sonda</h3><p>Se evalúa cada término en <Tex t={`z = ${zt(probe.x, probe.y)}`}/> y se suman.</p></div></div>
        {onElement ? <p className="warn-text">⚠ La sonda está sobre un elemento (r = 0): la velocidad no está definida.</p> : <>
          <div className="contrib-list">
            {U > 0 && <div className="contrib"><b style={{ color: "#a9e6ff" }}>Corriente</b><Tex t={`u = ${nf(U, 2)}\\cos ${nf(alphaDeg, 1)}^{\\circ} = ${nf(sc.re, 4)}, \\quad v = ${nf(U, 2)}\\sen ${nf(alphaDeg, 1)}^{\\circ} = ${nf(-sc.im, 4)}`}/></div>}
            {elements.map((e, k) => {
              const dx = probe.x - e.x, dy = probe.y - e.y, r2 = dx * dx + dy * dy, c = contribution(e, z);
              const K = e.type === "sumidero" ? -e.s : e.s;
              return <div key={e.id} className="contrib"><b style={{ color: TYPES[e.type].color }}>{ELEMENT_NAMES[e.type]} {k + 1}</b>
                <Tex t={`x - x_0 = ${nf(dx, 3)},\\; y - y_0 = ${nf(dy, 3)},\\; r^2 = ${nf(r2, 4)}`}/>
                {e.type !== "vortice"
                  ? <Tex t={`u = \\frac{${nf(K, 2)}}{2\\pi}\\cdot\\frac{${nf(dx, 3)}}{${nf(r2, 4)}} = ${nf(c.u, 4)}, \\quad v = \\frac{${nf(K, 2)}}{2\\pi}\\cdot\\frac{${nf(dy, 3)}}{${nf(r2, 4)}} = ${nf(c.v, 4)}`}/>
                  : <Tex t={`u = -\\frac{${nf(e.s, 2)}}{2\\pi}\\cdot\\frac{${nf(dy, 3)}}{${nf(r2, 4)}} = ${nf(c.u, 4)}, \\quad v = \\frac{${nf(e.s, 2)}}{2\\pi}\\cdot\\frac{${nf(dx, 3)}}{${nf(r2, 4)}} = ${nf(c.v, 4)}`}/>}
              </div>;
            })}
          </div>
          <Tex block className="eq-result" t={`u = ${rows.map(r => pz(Number(r.u.toFixed(4)))).join(" + ")} = ${nf(vel.u, 4)}\\;\\text{m/s}`}/>
          <Tex block className="eq-result" t={`v = ${rows.map(r => pz(Number(r.v.toFixed(4)))).join(" + ")} = ${nf(vel.v, 4)}\\;\\text{m/s}`}/>
        </>}
      </article>

      <article className="panel step" id="paso-6">
        <div className="step-head"><span className="step-num">6</span><div><h3>Comprobaciones</h3><p>Tres formas independientes de calcular lo mismo.</p></div></div>
        {!onElement && <ul className="checks">
          <li><b>Derivada compleja</b>: <Tex t={`F'(z) = U e^{-i\\alpha} + \\sum_k \\frac{c_k}{z - z_k} = ${cnum(cx(vel.u, -vel.v), 5)}`}/>, de donde u = {fmt(vel.u, 5)} y v = {fmt(vel.v, 5)}.</li>
          <li><b>Derivadas parciales numéricas</b> de φ y ψ (diferencias centradas): φₓ = {fmt(der.phi_x, 5)}, ψᵧ = {fmt(der.psi_y, 5)}, φᵧ = {fmt(der.phi_y, 5)}, −ψₓ = {fmt(-der.psi_x, 5)}. {crOk ? "Cauchy-Riemann se cumple ✓" : "Revisa la posición: muy cerca de un elemento el cálculo numérico pierde precisión."}</li>
          <li><b>Laplace</b>: ∇²φ ≈ {fmt(der.lap, 4)} (debe ser 0: el flujo es incompresible e irrotacional).</li>
        </ul>}
      </article>

      <article className="panel step" id="paso-7">
        <div className="step-head"><span className="step-num">7</span><div><h3>Rapidez, presión y puntos de estancamiento</h3><p>Con u y v se obtiene la rapidez y, con Bernoulli, la presión.</p></div></div>
        <Tex block t={"|V| = \\sqrt{u^2 + v^2}, \\qquad p + \\tfrac{1}{2}\\rho |V|^2 = \\text{constante} \\;\\implies\\; C_p = \\frac{p - p_\\infty}{\\tfrac{1}{2}\\rho U^2} = 1 - \\frac{|V|^2}{U^2}"}/>
        {!onElement && <Tex block className="eq-num" t={`|V| = \\sqrt{${pz(Number(vel.u.toFixed(4)))}^2 + ${pz(Number(vel.v.toFixed(4)))}^2} = ${nf(V, 4)}\\;\\text{m/s}${U > 0.05 ? `, \\qquad C_p = 1 - \\left(\\frac{${nf(V, 4)}}{${nf(U, 2)}}\\right)^2 = ${cpText}` : ""}`}/>}
        <p>Los puntos de estancamiento cumplen <Tex t={"F'(z) = 0"}/> (u = v = 0) y ahí la presión es máxima. Se encontraron {stag.length} dentro del túnel:</p>
        {stag.length > 0 && <div className="stag-list">{stag.map((s, i) => <span key={i}><Tex t={`z = ${cnum(s, 3)}`}/></span>)}</div>}
        {U > 0.05 && stag.length > 0 && <p className="check">En los puntos de estancamiento C<sub>p</sub> = 1: es la presión más alta del flujo, la que mide un tubo de Pitot.</p>}
      </article>
    </section>}

    <footer className="lab-footer">COMPLEXLAB · Simulación educativa de flujo potencial: potencial complejo y ecuaciones de Cauchy-Riemann.</footer>

    {tourIndex >= 0 && tourIndex < TOUR_STEPS.length && <TutorialOverlay index={tourIndex} onSkip={closeTour} onNext={nextTour} onPrev={prevTour}/>}
  </main>;
}
