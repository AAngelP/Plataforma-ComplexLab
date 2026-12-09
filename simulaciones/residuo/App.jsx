import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "./App.css";

/* =====================================================================
   Circuito RLC y Teorema del Residuo
   ---------------------------------------------------------------------
   Circuito RLC en serie con una fuente V₀ que se conecta en t = 0
   (condiciones iniciales nulas).

   Ley de Kirchhoff → Laplace → F(s) racional → polos → residuos.
   La respuesta en el tiempo es la integral de Bromwich, y al cerrar el
   contorno hacia la izquierda el Teorema del Residuo la convierte en

       f(t) = Σ Res[ F(s)·e^{st}, s_k ]

   i(t):    F(s) = (V₀/L) / (s² + 2αs + ω₀²)
   v_C(t):  F(s) = V₀ω₀² / (s (s² + 2αs + ω₀²))
   con α = R/(2L) y ω₀ = 1/√(LC).
   ===================================================================== */

const TUTORIAL_KEY = "complexlab-rlc-tutorial-visto";
const PLAYBACK_SECONDS = 7;            // la animación recorre la ventana en ~7 s

const PRESETS = [
  { id: "sub", name: "Subamortiguado", R: 20, L: 0.5, C: 100, V0: 12, hint: "Polos complejos conjugados: oscila mientras se apaga." },
  { id: "crit", name: "Crítico", R: null, L: 0.5, C: 100, V0: 12, hint: "Un polo doble: la respuesta más rápida sin oscilar." },
  { id: "sobre", name: "Sobreamortiguado", R: 300, L: 0.5, C: 100, V0: 12, hint: "Dos polos reales: se apaga lentamente, sin oscilar." },
  { id: "lc", name: "Sin resistencia (LC)", R: 0, L: 0.5, C: 100, V0: 12, hint: "Polos sobre el eje imaginario: oscila para siempre." }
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
const cexp = a => { const m = Math.exp(a.re); return cx(m * Math.cos(a.im), m * Math.sin(a.im)); };
const cabs = a => Math.hypot(a.re, a.im);
const cscale = (a, k) => cx(a.re * k, a.im * k);

/* ---------------------------------------------------------------------
   Modelo del circuito
   --------------------------------------------------------------------- */
function buildModel({ R, L, C, V0 }) {
  const Cf = C * 1e-6;                         // µF → F
  const alpha = R / (2 * L);
  const w0 = 1 / Math.sqrt(L * Cf);
  const disc = alpha * alpha - w0 * w0;        // discriminante (dividido entre 4)
  const tol = 1e-4 * w0 * w0;
  let type, poles;
  if (Math.abs(disc) <= tol) {
    type = "crit";
    poles = [{ s: cx(-alpha), order: 2 }];
  } else if (disc < 0) {
    type = "sub";
    const wd = Math.sqrt(-disc);
    poles = [{ s: cx(-alpha, wd), order: 1 }, { s: cx(-alpha, -wd), order: 1 }];
  } else {
    type = "sobre";
    const r = Math.sqrt(disc);
    poles = [{ s: cx(-alpha + r), order: 1 }, { s: cx(-alpha - r), order: 1 }];
  }
  const wd = type === "sub" ? Math.sqrt(-disc) : 0;
  const Rcrit = 2 * Math.sqrt(L / Cf);
  const zeta = alpha / w0;

  // Ventana de tiempo: unas 6 constantes de tiempo del polo más lento,
  // al menos dos periodos y como máximo 12 si casi no hay amortiguamiento.
  const slow = Math.min(...poles.map(p => Math.abs(p.s.re)));
  let T = slow > 1e-9 ? 6 / slow : 4 * 2 * Math.PI / w0;
  if (type === "sub") T = clamp(T, 2 * 2 * Math.PI / wd, 12 * 2 * Math.PI / wd);
  return { R, L, C, Cf, V0, alpha, w0, wd, disc, type, poles, Rcrit, zeta, T };
}

/* Polos de F(s) según la salida (v_C agrega el polo s = 0). */
function polesFor(model, output) {
  return output === "vc" ? [{ s: cx(0), order: 1 }, ...model.poles] : model.poles;
}

/* F(s) evaluada en un complejo (para la integral de contorno). */
function evalF(model, output, s) {
  const { V0, L, alpha, w0 } = model;
  const den = cadd(cadd(cmul(s, s), cscale(s, 2 * alpha)), cx(w0 * w0));
  return output === "vc" ? cdiv(cx(V0 * w0 * w0), cmul(s, den)) : cdiv(cx(V0 / L), den);
}

/* Residuo de F(s)·e^{st} en cada polo, en el instante t. */
function residuesAt(model, output, t) {
  const { V0, L, alpha, w0 } = model;
  return polesFor(model, output).map(p => {
    const s = p.s;
    let value;
    if (p.order === 2) {
      value = output === "vc"
        ? cx(-V0 * Math.exp(-alpha * t) * (1 + alpha * t))      // d/ds[V₀ω₀² e^{st}/s] en s = −α
        : cx((V0 / L) * t * Math.exp(-alpha * t));               // d/ds[(V₀/L) e^{st}] en s = −α
    } else if (output === "vc" && s.re === 0 && s.im === 0) {
      value = cx(V0);                                            // V₀ω₀²/ω₀²
    } else {
      // N(s_k)·e^{s_k t} / D'(s_k)
      const est = cexp(cscale(s, t));
      if (output === "vc") {
        const dprime = cadd(cadd(cscale(cmul(s, s), 3), cscale(s, 4 * alpha)), cx(w0 * w0));
        value = cdiv(cscale(est, V0 * w0 * w0), dprime);
      } else {
        const dprime = cadd(cscale(s, 2), cx(2 * alpha));
        value = cdiv(cscale(est, V0 / L), dprime);
      }
    }
    return { ...p, value };
  });
}

const responseAt = (model, output, t) => residuesAt(model, output, t).reduce((sum, r) => sum + r.value.re, 0);

/* Comprobación independiente: Runge-Kutta 4 de L di/dt = V₀ − R i − q/C, dq/dt = i. */
function rk4Check(model) {
  const { R, L, Cf, V0, T } = model;
  const steps = 20000, h = T / steps;
  let q = 0, i = 0, maxErrI = 0, maxErrV = 0, maxI = 1e-12, maxV = 1e-12;
  const f = (qq, ii) => [ii, (V0 - R * ii - qq / Cf) / L];
  for (let n = 1; n <= steps; n++) {
    const k1 = f(q, i), k2 = f(q + h / 2 * k1[0], i + h / 2 * k1[1]);
    const k3 = f(q + h / 2 * k2[0], i + h / 2 * k2[1]), k4 = f(q + h * k3[0], i + h * k3[1]);
    q += h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
    i += h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
    if (n % 50 === 0) {
      const t = n * h, iRes = responseAt(model, "i", t), vRes = responseAt(model, "vc", t);
      maxErrI = Math.max(maxErrI, Math.abs(i - iRes)); maxErrV = Math.max(maxErrV, Math.abs(q / Cf - vRes));
      maxI = Math.max(maxI, Math.abs(iRes)); maxV = Math.max(maxV, Math.abs(vRes));
    }
  }
  return { relI: maxErrI / maxI, relV: maxErrV / maxV };
}

/* (1/2πi)∮ F(s)e^{st} ds sobre la circunferencia |s − c| = ρ (regla del trapecio). */
function contourIntegral(model, output, t, center, radius, n = 4096) {
  let sum = cx(0);
  for (let k = 0; k < n; k++) {
    const th = 2 * Math.PI * k / n;
    const dir = cx(Math.cos(th), Math.sin(th));
    const s = cadd(center, cscale(dir, radius));
    // ds = i ρ e^{iθ} dθ  ⇒  (1/2πi)·ds = (1/2π)·ρ e^{iθ} dθ
    sum = cadd(sum, cmul(cmul(evalF(model, output, s), cexp(cscale(s, t))), cscale(dir, radius)));
  }
  return cscale(sum, 1 / n);
}

/* ---------------------------------------------------------------------
   Formato de números para fórmulas
   --------------------------------------------------------------------- */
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
  if (Math.abs(z.re) < 1e-12 * Math.max(1, Math.abs(z.im))) return `${nf(z.im, d)}\\,i`;
  return `${nf(z.re, d)} ${z.im < 0 ? "-" : "+"} ${nf(Math.abs(z.im), d)}\\,i`;
};
const ctext = (z, d = 3) => {
  if (Math.abs(z.im) < 1e-12 * Math.max(1, Math.abs(z.re))) return fmt(z.re, d);
  return `${fmt(z.re, d)} ${z.im < 0 ? "−" : "+"} ${fmt(Math.abs(z.im), d)}i`;
};

const TEX_SYMBOLS = {
  alpha: "α", beta: "β", theta: "θ", pi: "π", phi: "φ", varphi: "φ", psi: "ψ", lambda: "λ", rho: "ρ", kappa: "κ", gamma: "γ", Gamma: "Γ", zeta: "ζ", mu: "μ", omega: "ω",
  Omega: "Ω", Delta: "Δ", sigma: "σ", tau: "τ", infty: "∞", partial: "∂", nabla: "∇"
};
const TEX_IDENT = new Set(["infty", "partial", "nabla"]);
const TEX_OPS = {
  cdot: "·", times: "×", approx: "≈", to: "→", Rightarrow: "⇒", le: "≤", ge: "≥", neq: "≠", ne: "≠",
  pm: "±", in: "∈", ldots: "…", cdots: "⋯", equiv: "≡", mid: "|", "|": "‖", implies: "⟹", mapsto: "↦", circ: "°"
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
    const big = t.k === "cmd" && ["int", "oint", "sum", "lim"].includes(t.v);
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



function Tex({ t, block = false, className = "" }) {
  const html = useMemo(() => tex(t, block), [t, block]);
  return block
    ? <div className={`eq ${className}`} dangerouslySetInnerHTML={{ __html: html }}/>
    : <span className="eq-inline" dangerouslySetInnerHTML={{ __html: html }}/>;
}

const TYPE_INFO = {
  sub: { label: "Subamortiguado", color: "#70d9d0", text: "Polos complejos conjugados" },
  crit: { label: "Amortiguamiento crítico", color: "#ffd166", text: "Un polo real doble" },
  sobre: { label: "Sobreamortiguado", color: "#c8a8ff", text: "Dos polos reales distintos" }
};
const POLE_COLORS = ["#70d9d0", "#fb7aa0", "#ffd166"];

/* ---------------------------------------------------------------------
   Diagrama del circuito animado
   --------------------------------------------------------------------- */
function CircuitDiagram({ model, t, current, vc, maxCurrent }) {
  const left = 80, right = 560, top = 70, bottom = 290;
  const P = 2 * (right - left) + 2 * (bottom - top);
  // Posición a lo largo del lazo, en sentido horario desde la esquina superior izquierda.
  const along = d => {
    d = ((d % P) + P) % P;
    const w = right - left, h = bottom - top;
    if (d < w) return [left + d, top];
    if (d < w + h) return [right, top + d - w];
    if (d < 2 * w + h) return [right - (d - w - h), bottom];
    return [left, bottom - (d - 2 * w - h)];
  };
  // Los portadores se desplazan en proporción a la carga q = C·v_C que ya pasó.
  const shift = clamp(vc / Math.max(model.V0, 1e-9), -2, 2) * 140;
  const dots = Array.from({ length: 28 }, (_, k) => along(k * P / 28 + shift));
  const vR = model.R * current, vL = model.V0 - vR - vc;
  const level = clamp(Math.abs(current) / Math.max(maxCurrent, 1e-12), 0, 1);
  const arrowDir = current >= 0 ? 1 : -1;
  const charge = clamp(vc / Math.max(model.V0, 1e-9), -1.5, 1.5);
  const zig = Array.from({ length: 9 }, (_, k) => `${235 + k * 15},${top + (k === 0 || k === 8 ? 0 : k % 2 ? -11 : 11)}`).join(" ");
  const coil = Array.from({ length: 5 }, (_, k) => `M ${right} ${130 + k * 22} a 12 11 0 0 1 0 22`).join(" ");

  return <svg viewBox="0 0 700 372" className="circuit" role="img" aria-label={`Circuito RLC en serie. Corriente ${fmt(current * 1000, 2)} miliamperios, voltaje del capacitor ${fmt(vc, 2)} voltios.`}>
    {/* cables (con huecos donde van los elementos) */}
    <path className="wire" d={`M ${left} 150 V ${top} H 235 M 355 ${top} H ${right} V 130 M ${right} 240 V ${bottom} H 345 M 335 ${bottom} H ${left} V 210`}/>
    <path className="wire-glow" style={{ opacity: 0.15 + 0.85 * level }} d={`M ${left} 150 V ${top} H 235 M 355 ${top} H ${right} V 130 M ${right} 240 V ${bottom} H 345 M 335 ${bottom} H ${left} V 210`}/>

    {/* fuente */}
    <line x1={left - 22} y1="155" x2={left + 22} y2="155" className="el-strong"/>
    <line x1={left - 12} y1="167" x2={left + 12} y2="167" className="el-strong"/>
    <line x1={left - 22} y1="181" x2={left + 22} y2="181" className="el-strong"/>
    <line x1={left - 12} y1="193" x2={left + 12} y2="193" className="el-strong"/>
    <line x1={left} y1="193" x2={left} y2="210" className="wire"/>
    <line x1={left} y1="150" x2={left} y2="155" className="wire"/>
    <text x={left - 50} y="150" className="c-sign">+</text>
    <text x={left - 50} y="204" className="c-sign">−</text>
    <text x={left + 30} y="178" className="c-label">V₀ = {fmt(model.V0, 1)} V</text>
    <text x={left + 6} y={top - 12} className="c-small">interruptor cerrado en t = 0</text>

    {/* resistencia */}
    <polyline points={zig} className="el"/>
    <text x="270" y={top - 22} className="c-label">R = {fmt(model.R, 1)} Ω</text>
    <text x="270" y={top + 34} className="c-value">v_R = {fmt(vR, 2)} V</text>

    {/* bobina */}
    <path d={coil} className="el"/>
    <text x={right + 24} y="180" className="c-label">L = {fmt(model.L, 2)} H</text>
    <text x={right + 24} y="200" className="c-value">v_L = {fmt(vL, 2)} V</text>

    {/* capacitor con su carga */}
    <rect x="333" y={bottom - 30} width="4" height="60" className="plate" style={{ fill: charge >= 0 ? "#fb7aa0" : "#70d9d0", opacity: 0.35 + 0.65 * Math.min(1, Math.abs(charge)) }}/>
    <rect x="343" y={bottom - 30} width="4" height="60" className="plate" style={{ fill: charge >= 0 ? "#70d9d0" : "#fb7aa0", opacity: 0.35 + 0.65 * Math.min(1, Math.abs(charge)) }}/>
    <text x="300" y={bottom + 50} className="c-label">C = {fmt(model.C, 0)} µF</text>
    <text x="300" y={bottom - 42} className="c-value">v_C = {fmt(vc, 2)} V</text>

    {/* portadores de carga */}
    {dots.map(([x, y], k) => <circle key={k} cx={x} cy={y} r="3.4" className="carrier"/>)}

    {/* flecha de corriente */}
    <g transform={`translate(160 ${top + 26}) scale(${arrowDir} 1)`} style={{ opacity: 0.25 + 0.75 * level }}>
      <line x1="-26" y1="0" x2="22" y2="0" className="arrow"/>
      <polygon points="22,-7 34,0 22,7" className="arrow-head"/>
    </g>
    <text x="118" y={top + 52} className="c-value">i = {fmt(current * 1000, 2)} mA</text>

    <text x="350" y="364" className="c-small" textAnchor="middle">t = {fmt(t * 1000, 1)} ms · los puntos se desplazan según la carga q(t) = C·v_C(t)</text>
  </svg>;
}

/* ---------------------------------------------------------------------
   Gráfica de la respuesta y de la contribución de cada polo
   --------------------------------------------------------------------- */
function ResponsePlot({ model, output, t, onSeek }) {
  const W = 680, H = 270, pad = { l: 58, r: 16, t: 16, b: 34 };
  const samples = 360;
  const data = useMemo(() => {
    const series = { total: [], parts: [] };
    const poles = polesFor(model, output);
    // Polos conjugados se agrupan: su suma es 2·Re(K e^{st}).
    const groups = [];
    poles.forEach((p, idx) => {
      if (p.s.im < 0) return;
      groups.push({ idx, label: p.s.im > 0 ? "par conjugado s₁, s₂" : p.order === 2 ? "polo doble" : (output === "vc" && p.s.re === 0 && p.s.im === 0) ? "polo s = 0" : `polo s = ${fmt(p.s.re, 1)}`, conj: p.s.im > 0 });
    });
    groups.forEach(() => series.parts.push([]));
    for (let k = 0; k <= samples; k++) {
      const tt = model.T * k / samples;
      const res = residuesAt(model, output, tt);
      series.total.push([tt, res.reduce((a, r) => a + r.value.re, 0)]);
      groups.forEach((g, gi) => series.parts[gi].push([tt, (g.conj ? 2 : 1) * res[g.idx].value.re]));
    }
    return { ...series, groups };
  }, [model, output]);

  let yMin = 0, yMax = 0;
  [data.total, ...data.parts].forEach(s => s.forEach(([, y]) => { yMin = Math.min(yMin, y); yMax = Math.max(yMax, y); }));
  const span = yMax - yMin || 1; yMin -= span * 0.08; yMax += span * 0.08;
  const X = tt => pad.l + tt / model.T * (W - pad.l - pad.r);
  const Y = v => pad.t + (yMax - v) / (yMax - yMin) * (H - pad.t - pad.b);
  const path = s => s.map(([a, b], i) => `${i ? "L" : "M"}${X(a).toFixed(1)} ${Y(b).toFixed(1)}`).join(" ");
  const scale = output === "i" ? 1000 : 1;
  const unit = output === "i" ? "mA" : "V";
  const now = responseAt(model, output, t);
  const ticks = Array.from({ length: 5 }, (_, k) => yMin + (yMax - yMin) * k / 4);

  const seek = e => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) * W / r.width;
    onSeek(clamp((x - pad.l) / (W - pad.l - pad.r), 0, 1) * model.T);
  };

  return <div className="plot-wrap">
    <svg viewBox={`0 0 ${W} ${H}`} className="plot" onPointerDown={seek} onPointerMove={e => e.buttons === 1 && seek(e)} role="img" aria-label={`Gráfica de ${output === "i" ? "la corriente" : "el voltaje del capacitor"} contra el tiempo`}>
      {ticks.map((v, k) => <g key={k}><line x1={pad.l} x2={W - pad.r} y1={Y(v)} y2={Y(v)} className="grid"/><text x={pad.l - 8} y={Y(v) + 4} className="tick" textAnchor="end">{fmt(v * scale, Math.abs(v * scale) < 10 ? 2 : 1)}</text></g>)}
      {Array.from({ length: 6 }, (_, k) => k * model.T / 5).map((tt, k) => <text key={k} x={X(tt)} y={H - 12} className="tick" textAnchor="middle">{fmt(tt * 1000, 0)} ms</text>)}
      <line x1={pad.l} x2={W - pad.r} y1={Y(0)} y2={Y(0)} className="zero"/>
      {data.parts.length > 1 && data.parts.map((s, i) => <path key={i} d={path(s)} className="part" style={{ stroke: POLE_COLORS[i % 3] }}/>)}
      <path d={path(data.total)} className="total"/>
      <line x1={X(t)} x2={X(t)} y1={pad.t} y2={H - pad.b} className="cursor"/>
      <circle cx={X(t)} cy={Y(now)} r="5" className="cursor-dot"/>
      <text x={pad.l + 6} y={pad.t + 12} className="tick">{output === "i" ? "i(t)" : "v_C(t)"} [{unit}]</text>
    </svg>
    <div className="plot-legend">
      <span><i className="swatch total-swatch"/>Respuesta = suma de residuos</span>
      {data.parts.length > 1 && data.groups.map((g, i) => <span key={i}><i className="swatch" style={{ background: POLE_COLORS[i % 3] }}/>Aporte del {g.label}</span>)}
    </div>
  </div>;
}

/* ---------------------------------------------------------------------
   Plano s: polos, lugar de las raíces y contorno arrastrable
   --------------------------------------------------------------------- */
function SPlane({ model, output, contour, onContour, residues }) {
  const W = 620, H = 440;
  const drag = useRef(null);
  const poles = polesFor(model, output);
  const fitView = () => {
    const xs = [0, ...poles.map(p => p.s.re), contour.c.re - contour.r, contour.c.re + contour.r];
    const ys = [0, ...poles.map(p => p.s.im), contour.c.im - contour.r, contour.c.im + contour.r, model.w0, -model.w0];
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const scale = Math.min((W - 60) / ((x1 - x0) || 1), (H - 60) / ((y1 - y0) || 1));
    return { scale, cxv: (x0 + x1) / 2, cyv: (y0 + y1) / 2 };
  };
  const view = drag.current?.view || fitView();
  const sx = re => W / 2 + (re - view.cxv) * view.scale;
  const sy = im => H / 2 - (im - view.cyv) * view.scale;
  const toS = (px, py) => cx(view.cxv + (px - W / 2) / view.scale, view.cyv - (py - H / 2) / view.scale);

  // Lugar de las raíces al variar R (L y C fijos): semicircunferencia de radio ω₀ y eje real.
  const locus = useMemo(() => {
    const pts = [];
    for (let k = 0; k <= 60; k++) { const a = Math.PI / 2 + Math.PI * k / 60; pts.push([model.w0 * Math.cos(a), model.w0 * Math.sin(a)]); }
    return pts;
  }, [model.w0]);

  const pointer = e => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
  };
  const down = (mode, e) => {
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.ownerSVGElement.setPointerCapture(e.pointerId);
    const [px, py] = pointer({ clientX: e.clientX, clientY: e.clientY, currentTarget: e.currentTarget.ownerSVGElement });
    drag.current = { mode, view, start: toS(px, py), c0: contour.c };
  };
  const move = e => {
    if (!drag.current) return;
    const [px, py] = pointer(e);
    const s = cx(drag.current.view.cxv + (px - W / 2) / drag.current.view.scale, drag.current.view.cyv - (py - H / 2) / drag.current.view.scale);
    if (drag.current.mode === "center") onContour({ ...contour, c: cadd(drag.current.c0, csub(s, drag.current.start)), auto: false });
    else onContour({ ...contour, r: Math.max(cabs(csub(s, contour.c)), 1e-3 * model.w0), auto: false });
  };
  const up = () => { drag.current = null; };

  const ccx = sx(contour.c.re), ccy = sy(contour.c.im), cr = contour.r * view.scale;
  const gamma = Math.max(...poles.map(p => p.s.re)) + 0.25 * model.w0;

  return <svg viewBox={`0 0 ${W} ${H}`} className="splane" onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="img" aria-label="Plano complejo s con los polos y el contorno de integración">
    <rect x="0" y="0" width={Math.max(0, sx(0))} height={H} className="stable-zone"/>
    <text x="10" y="20" className="tick">semiplano izquierdo: polos estables</text>
    <line x1="0" x2={W} y1={sy(0)} y2={sy(0)} className="axis"/>
    <line x1={sx(0)} x2={sx(0)} y1="0" y2={H} className="axis"/>
    <text x={W - 22} y={sy(0) - 8} className="tick">σ</text>
    <text x={sx(0) + 8} y="16" className="tick">jω</text>
    <polyline points={locus.map(([a, b]) => `${sx(a)},${sy(b)}`).join(" ")} className="locus"/>
    <line x1={sx(gamma)} x2={sx(gamma)} y1="0" y2={H} className="bromwich"/>
    <text x={sx(gamma) + 6} y={H - 10} className="tick">Re s = γ (Bromwich)</text>

    <circle cx={ccx} cy={ccy} r={cr} className="contour"/>
    {/* flechas de sentido positivo (antihorario) */}
    {[0.25, 0.75].map(f => { const a = 2 * Math.PI * f; const x = ccx + cr * Math.cos(a), y = ccy - cr * Math.sin(a); const dx = -Math.sin(a), dy = -Math.cos(a); return <polygon key={f} className="contour-arrow" points={`${x + dx * 9},${y + dy * 9} ${x - dx * 5 + dy * 6},${y - dy * 5 - dx * 6} ${x - dx * 5 - dy * 6},${y - dy * 5 + dx * 6}`}/>; })}
    <circle cx={ccx} cy={ccy} r={Math.max(cr - 6, 0)} className="contour-hit" onPointerDown={e => down("center", e)}/>
    <circle cx={ccx} cy={ccy} r="7" className="handle-center" onPointerDown={e => down("center", e)}/>
    <circle cx={ccx + cr} cy={ccy} r="9" className="handle-radius" onPointerDown={e => down("radius", e)}/>

    {residues.map((r, k) => {
      const x = sx(r.s.re), y = sy(r.s.im), inside = cabs(csub(r.s, contour.c)) < contour.r;
      return <g key={k} className={inside ? "pole inside" : "pole"}>
        <line x1={x - 8} y1={y - 8} x2={x + 8} y2={y + 8}/><line x1={x - 8} y1={y + 8} x2={x + 8} y2={y - 8}/>
        {r.order === 2 && <circle cx={x} cy={y} r="12" className="double"/>}
        <text x={x + 12} y={y - 10}>{r.label}</text>
      </g>;
    })}
  </svg>;
}

/* ---------------------------------------------------------------------
   Guía, ayuda y ruta del proceso
   --------------------------------------------------------------------- */
const TOUR_STEPS = [
  { tab: null, target: null, title: "Circuito RLC y Teorema del Residuo", body: "Vas a ver cómo la respuesta de un circuito se obtiene sumando los residuos de una función compleja en sus polos.", detail: "La guía cambia de pestaña sola y resalta cada control. Puedes saltarla y volver a abrirla con «Ver guía».", intro: true },
  { tab: null, target: "process", title: "Ruta del proceso", body: "Circuito → ecuación diferencial → transformada de Laplace F(s) → polos → suma de residuos = respuesta en el tiempo.", detail: "Haz clic en una etapa para ver su desarrollo." },
  { tab: "circuito", target: "circuit", title: "El circuito", body: "Resistencia, bobina y capacitor en serie con una fuente que se conecta en t = 0. Los puntos son las cargas: se mueven según la carga acumulada en el capacitor.", detail: "La flecha indica el sentido de la corriente y su brillo, la intensidad." },
  { tab: "circuito", target: "params", title: "Valores del circuito", body: "Mueve R, L, C y V₀. Los botones de ejemplo llevan a cada tipo de respuesta; «R crítica» ajusta R para un polo doble.", detail: "Elige también qué observar: la corriente i(t) o el voltaje del capacitor v_C(t)." },
  { tab: "circuito", target: "time", title: "Tiempo", body: "Reproduce la respuesta o mueve el tiempo a mano. El circuito y los medidores muestran el instante elegido.", detail: "Teclado: barra espaciadora para reproducir o pausar cuando el botón tiene el foco." },
  { tab: "circuito", target: "plot", title: "Respuesta en el tiempo", body: "La curva blanca es la suma de los residuos. Las de color son el aporte de cada polo (o par de polos conjugados).", detail: "Haz clic o arrastra sobre la gráfica para cambiar el instante." },
  { tab: "plano", target: "splane", title: "Plano complejo s", body: "Las × son los polos de F(s). El círculo morado es un contorno: arrástralo desde el centro y cambia su radio con el punto del borde.", detail: "La línea punteada es el camino que siguen los polos al aumentar R." },
  { tab: "plano", target: "residues", title: "Teorema del residuo en vivo", body: "Se calcula numéricamente la integral sobre tu contorno y se compara con la suma de los residuos que quedan dentro.", detail: "Si encierras todos los polos, el resultado es exactamente la respuesta del circuito." },
  { tab: "desarrollo", target: "math-steps", title: "Desarrollo matemático", body: "Cada paso con su fórmula y la sustitución con los valores actuales del circuito.", detail: "Al cambiar R, L, C o el tiempo, todo se recalcula." }
];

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

const HELP = {
  circuito: {
    title: "¿Qué hago en esta pestaña?",
    items: [
      ["Cambiar el circuito", "mueve R, L, C y V₀, o usa un ejemplo (subamortiguado, crítico, sobreamortiguado, LC)."],
      ["Elegir la salida", "corriente i(t) o voltaje del capacitor v_C(t); cambia F(s) y sus polos."],
      ["Mover el tiempo", "▶ reproduce; también puedes arrastrar el control de tiempo o hacer clic en la gráfica."],
      ["Leer la gráfica", "la curva blanca es la suma de residuos; las de color, el aporte de cada polo."]
    ]
  },
  plano: {
    title: "¿Qué hago en esta pestaña?",
    items: [
      ["Mover el contorno", "arrastra el punto central del círculo morado; cambia el radio con el punto del borde."],
      ["Atajos", "«Encerrar todos los polos» o encierra un polo a la vez con sus botones."],
      ["Comprobar el teorema", "compara la integral numérica sobre el contorno con la suma de residuos encerrados."],
      ["Lugar de las raíces", "la línea punteada muestra cómo se mueven los polos al aumentar R."]
    ]
  },
  desarrollo: {
    title: "¿Cómo leer el desarrollo?",
    items: [
      ["Siete pasos", "de la ley de Kirchhoff a la respuesta i(t) o v_C(t), pasando por Laplace y el teorema del residuo."],
      ["Fórmula y números", "cada paso muestra la fórmula general y, debajo, la sustitución con los valores actuales."],
      ["Cambiar el caso", "vuelve a «Circuito» y cambia R: el desarrollo cambia entre polos simples y polo doble."]
    ]
  }
};

function HelpPanel({ tab, open, onToggle }) {
  const help = HELP[tab];
  return <section className={`help-panel ${open ? "open" : ""}`}>
    <button className="help-toggle" type="button" onClick={onToggle} aria-expanded={open}>
      <span className="help-icon">?</span>{help.title}<span className="help-caret">{open ? "Ocultar" : "Mostrar"}</span>
    </button>
    {open && <ul>{help.items.map(([k, v]) => <li key={k}><b>{k}:</b> {v}</li>)}</ul>}
  </section>;
}

function ProcessStrip({ model, output, t, value, onGo }) {
  const poles = polesFor(model, output);
  const stages = [
    { id: "paso-1", label: "Circuito", value: <>R = {fmt(model.R, 0)} Ω, L = {fmt(model.L, 2)} H<br/>C = {fmt(model.C, 0)} µF</> },
    { id: "paso-2", label: "Ecuación + Laplace", value: <>α = {fmt(model.alpha, 2)}<br/>ω₀ = {fmt(model.w0, 2)}</> },
    { id: "paso-3", label: "Polos de F(s)", value: <>{poles.slice(0, 3).map((p, i) => <React.Fragment key={i}>{ctext(p.s, 2)}{p.order === 2 ? " (doble)" : ""}<br/></React.Fragment>)}</> },
    { id: "paso-5", label: "Residuos", value: <>{poles.length} {poles.length === 1 ? "residuo" : "residuos"}<br/>en t = {fmt(t * 1000, 1)} ms</> },
    { id: "paso-6", label: output === "i" ? "Respuesta i(t)" : "Respuesta v_C(t)", value: <>{output === "i" ? `${fmt(value * 1000, 3)} mA` : `${fmt(value, 3)} V`}</> }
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

function Slider({ label, unit, value, min, max, step, onChange, digits = 2 }) {
  return <label className="slider">
    <span className="slider-top"><span>{label}</span><b>{fmt(value, digits)} {unit}</b></span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))}/>
  </label>;
}


/* ---------------------------------------------------------------------
   Aplicación
   --------------------------------------------------------------------- */
function readTutorialSeen() { try { return window.localStorage.getItem(TUTORIAL_KEY) === "1"; } catch { return false; } }
function saveTutorialSeen() { try { window.localStorage.setItem(TUTORIAL_KEY, "1"); } catch { /* sin almacenamiento */ } }

const SUBSCRIPTS = ["₀", "₁", "₂", "₃"];
function labelPoles(poles) {
  let k = 1;
  return poles.map(p => ({ ...p, label: p.s.re === 0 && p.s.im === 0 ? "s₀ = 0" : `s${SUBSCRIPTS[k++] || ""}${p.order === 2 ? " (doble)" : ""}`, tex: p.s.re === 0 && p.s.im === 0 ? "s_0" : null }));
}

function enclosingContour(poles, w0) {
  const xs = poles.map(p => p.s.re), ys = poles.map(p => p.s.im);
  const c = cx((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
  const r = Math.max(...poles.map(p => cabs(csub(p.s, c)))) * 1.25 + 0.18 * w0;
  return { c, r, auto: true };
}

export default function App() {
  const [params, setParams] = useState({ R: 20, L: 0.5, C: 100, V0: 12 });
  const [output, setOutput] = useState("i");
  const [t, setT] = useState(0.02);
  const [playing, setPlaying] = useState(false);
  const [activeTab, setActiveTab] = useState("circuito");
  const [helpOpen, setHelpOpen] = useState(true);
  const [tourIndex, setTourIndex] = useState(() => (readTutorialSeen() ? -1 : 0));
  const [contour, setContour] = useState(null);
  const pendingScroll = useRef(null);

  const model = useMemo(() => buildModel(params), [params]);
  const poles = useMemo(() => labelPoles(polesFor(model, output)), [model, output]);
  const tt = Math.min(t, model.T);
  const residues = useMemo(() => {
    const res = residuesAt(model, output, tt);
    return res.map((r, k) => ({ ...r, label: poles[k].label, tex: poles[k].tex }));
  }, [model, output, tt, poles]);
  const value = residues.reduce((s, r) => s + r.value.re, 0);
  const current = responseAt(model, "i", tt), vc = responseAt(model, "vc", tt);
  const maxCurrent = useMemo(() => { let m = 0; for (let k = 0; k <= 200; k++) m = Math.max(m, Math.abs(responseAt(model, "i", model.T * k / 200))); return m; }, [model]);
  const check = useMemo(() => rk4Check(model), [model]);

  /* Contorno: sigue a los polos mientras esté en modo automático. */
  const activeContour = contour && !contour.auto ? contour : enclosingContour(poles, model.w0);
  const contourResult = useMemo(() => {
    const inside = residues.filter(r => cabs(csub(r.s, activeContour.c)) < activeContour.r);
    const sum = inside.reduce((s, r) => cadd(s, r.value), cx(0));
    const integral = contourIntegral(model, output, tt, activeContour.c, activeContour.r);
    const nearPole = residues.some(r => Math.abs(cabs(csub(r.s, activeContour.c)) - activeContour.r) < 0.02 * activeContour.r);
    const growth = (activeContour.c.re + activeContour.r) * tt;
    return { inside, sum, integral, nearPole, growth, diff: cabs(csub(integral, sum)) };
  }, [residues, activeContour.c.re, activeContour.c.im, activeContour.r, model, output, tt]);

  /* Animación */
  useEffect(() => {
    if (!playing) return undefined;
    let frame, last = performance.now();
    const loop = now => {
      const dt = (now - last) / 1000; last = now;
      let done = false;
      setT(old => { const next = Math.min(old, model.T) + dt * model.T / PLAYBACK_SECONDS; if (next >= model.T) { done = true; return model.T; } return next; });
      if (done) setPlaying(false); else frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing, model.T]);

  const togglePlay = () => { if (!playing && tt >= model.T) setT(0); setPlaying(p => !p); };
  const setParam = (k, v) => setParams(old => ({ ...old, [k]: v }));
  const applyPreset = p => { setPlaying(false); setT(0); setParams({ R: p.R ?? 2 * Math.sqrt(p.L / (p.C * 1e-6)), L: p.L, C: p.C, V0: p.V0 }); setContour(null); };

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

  const info = model.alpha === 0 ? { label: "Sin amortiguamiento (LC)", color: "#a9e6ff", text: "Polos imaginarios puros ±iω₀" } : TYPE_INFO[model.type];
  const unit = output === "i" ? "A" : "V";
  const { R, L, C, V0, alpha, w0, wd } = model;
  const Fnum = output === "i"
    ? `F(s) = I(s) = \\frac{${nf(V0 / L)}}{s^2 ${sg(2 * alpha)}s ${sg(w0 * w0)}}`
    : `F(s) = V_C(s) = \\frac{${nf(V0 * w0 * w0)}}{s\\,(s^2 ${sg(2 * alpha)}s ${sg(w0 * w0)})}`;
  const fname = output === "i" ? "i(t)" : "v_C(t)";

  return <main className="complex-lab">
    <header className="hero">
      <div>
        <span className="eyebrow">COMPLEXLAB · VARIABLE COMPLEJA Y CIRCUITOS</span>
        <h1>Circuito RLC y Teorema del Residuo</h1>
        <p>La respuesta de un circuito RLC es la suma de los residuos de su función de transferencia en el plano complejo s.</p>
      </div>
      <div className="hero-actions">
        <button className="ghost-button" type="button" onClick={() => setTourIndex(0)}>ⓘ Ver guía</button>
        <span className="hero-chip"><span className="live-dot" style={{ background: info.color, boxShadow: `0 0 10px ${info.color}` }}/>{info.label}</span>
      </div>
    </header>

    <ProcessStrip model={model} output={output} t={tt} value={value} onGo={goToStep}/>

    <nav className="tabs" aria-label="Secciones de la simulación">
      {[["circuito", "⚡", "1 · Circuito y respuesta"], ["plano", "✕", "2 · Plano s y residuos"], ["desarrollo", "∑", "3 · Desarrollo matemático"]].map(([id, icon, label]) =>
        <button key={id} type="button" className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined}><span aria-hidden="true">{icon}</span> {label}</button>)}
    </nav>

    <HelpPanel tab={activeTab} open={helpOpen} onToggle={() => setHelpOpen(o => !o)}/>

    {/* ===================== Pestaña 1 ===================== */}
    {activeTab === "circuito" && <section className="circuit-page">
      <div className="main-column">
        <section className="panel" data-tour="circuit">
          <div className="panel-heading">
            <div><span className="section-kicker">PASO 1 · EL CIRCUITO</span><h2>RLC en serie</h2></div>
            <span className="type-badge" style={{ borderColor: info.color, color: info.color }}>{info.label} · {info.text}</span>
          </div>
          <CircuitDiagram model={model} t={tt} current={current} vc={vc} maxCurrent={maxCurrent}/>
          <div className="meters">
            <div><span>Corriente i</span><strong>{fmt(current * 1000, 3)} mA</strong></div>
            <div><span>v_R = R·i</span><strong>{fmt(R * current, 3)} V</strong></div>
            <div><span>v_L = L·di/dt</span><strong>{fmt(V0 - R * current - vc, 3)} V</strong></div>
            <div><span>v_C = q/C</span><strong>{fmt(vc, 3)} V</strong></div>
          </div>
        </section>

        <section className="panel" data-tour="plot">
          <div className="panel-heading">
            <div><span className="section-kicker">PASO 3 · RESPUESTA EN EL TIEMPO</span><h2>{output === "i" ? "Corriente i(t)" : "Voltaje del capacitor v_C(t)"}</h2></div>
            <span className="value-chip">{fname} = {output === "i" ? `${fmt(value * 1000, 3)} mA` : `${fmt(value, 3)} V`}</span>
          </div>
          <ResponsePlot model={model} output={output} t={tt} onSeek={v => { setPlaying(false); setT(v); }}/>
        </section>
      </div>

      <div className="side-column">
        <section className="panel" data-tour="params">
          <span className="section-kicker">PASO 2 · VALORES</span>
          <h3>Componentes del circuito</h3>
          <div className="chips">{PRESETS.map(p => <button key={p.id} type="button" className="chip" title={p.hint} onClick={() => applyPreset(p)}>{p.name}</button>)}</div>
          <Slider label="Resistencia R" unit="Ω" value={R} min={0} max={400} step={1} digits={1} onChange={v => setParam("R", v)}/>
          <Slider label="Inductancia L" unit="H" value={L} min={0.05} max={2} step={0.01} onChange={v => setParam("L", v)}/>
          <Slider label="Capacitancia C" unit="µF" value={C} min={10} max={500} step={1} digits={0} onChange={v => setParam("C", v)}/>
          <Slider label="Fuente V₀" unit="V" value={V0} min={1} max={24} step={0.5} digits={1} onChange={v => setParam("V0", v)}/>
          <button className="ghost-button wide" type="button" onClick={() => setParam("R", model.Rcrit)}>Usar R crítica = 2√(L/C) = {fmt(model.Rcrit, 2)} Ω</button>
          <div className="output-select" role="radiogroup" aria-label="Salida a observar">
            <label className={output === "i" ? "active" : ""}><input type="radio" name="salida" checked={output === "i"} onChange={() => setOutput("i")}/>Corriente i(t)</label>
            <label className={output === "vc" ? "active" : ""}><input type="radio" name="salida" checked={output === "vc"} onChange={() => setOutput("vc")}/>Voltaje v_C(t)</label>
          </div>
          <div className="mini-grid">
            <div><span>α = R/2L</span><b>{fmt(alpha, 3)} s⁻¹</b></div>
            <div><span>ω₀ = 1/√(LC)</span><b>{fmt(w0, 3)} rad/s</b></div>
            <div><span>ζ = α/ω₀</span><b>{fmt(model.zeta, 4)}</b></div>
            <div><span>{model.type === "sub" ? "ω_d = √(ω₀² − α²)" : "R crítica"}</span><b>{model.type === "sub" ? `${fmt(wd, 3)} rad/s` : `${fmt(model.Rcrit, 2)} Ω`}</b></div>
          </div>
        </section>

        <section className="panel" data-tour="time">
          <span className="section-kicker">TIEMPO</span>
          <h3>Instante observado</h3>
          <div className="time-row">
            <button className="primary-button" type="button" onClick={togglePlay} aria-label={playing ? "Pausar" : "Reproducir"}>{playing ? "❚❚ Pausa" : "▶ Reproducir"}</button>
            <button className="ghost-button" type="button" onClick={() => { setPlaying(false); setT(0); }}>⟲ t = 0</button>
          </div>
          <Slider label="Tiempo t" unit="ms" value={tt * 1000} min={0} max={model.T * 1000} step={model.T / 500 * 1000} digits={1} onChange={v => { setPlaying(false); setT(v / 1000); }}/>
          <p className="muted small-text">La ventana dura {fmt(model.T * 1000, 0)} ms (unas seis constantes de tiempo del polo más lento) y se reproduce en cámara lenta.</p>
        </section>
      </div>
    </section>}

    {/* ===================== Pestaña 2 ===================== */}
    {activeTab === "plano" && <section className="plane-page">
      <section className="panel" data-tour="splane">
        <div className="panel-heading">
          <div><span className="section-kicker">PLANO COMPLEJO s</span><h2>Polos de F(s) y contorno de integración</h2></div>
          <div className="toolbar-buttons">
            <button className="ghost-button small" type="button" onClick={() => setContour(null)}>Encerrar todos los polos</button>
            {residues.map((r, k) => <button key={k} type="button" className="ghost-button small" onClick={() => {
              const others = residues.filter((_, j) => j !== k).map(o => cabs(csub(o.s, r.s)));
              setContour({ c: r.s, r: (others.length ? Math.min(...others) : w0) * 0.35, auto: false });
            }}>Solo {r.label.replace(" (doble)", "")}</button>)}
          </div>
        </div>
        <SPlane model={model} output={output} contour={activeContour} onContour={setContour} residues={residues}/>
        <div className="contour-sliders">
          <Slider label="Centro Re" unit="" value={activeContour.c.re} min={-3 * w0} max={w0} step={w0 / 200} digits={1} onChange={v => setContour({ ...activeContour, c: cx(v, activeContour.c.im), auto: false })}/>
          <Slider label="Centro Im" unit="" value={activeContour.c.im} min={-2 * w0} max={2 * w0} step={w0 / 200} digits={1} onChange={v => setContour({ ...activeContour, c: cx(activeContour.c.re, v), auto: false })}/>
          <Slider label="Radio" unit="" value={activeContour.r} min={w0 / 100} max={4 * w0} step={w0 / 200} digits={1} onChange={v => setContour({ ...activeContour, r: v, auto: false })}/>
        </div>
        <p className="caption">Arrastra el punto central para mover el círculo y el punto blanco para cambiar su radio (o usa los deslizadores). Los polos encerrados se ven en color. La línea punteada es el lugar de las raíces: al aumentar R desde 0, los polos complejos bajan por la semicircunferencia de radio ω₀ = {fmt(w0, 1)} hasta juntarse en −ω₀ (amortiguamiento crítico) y después se separan sobre el eje real.</p>
      </section>

      <section className="panel" data-tour="residues">
        <span className="section-kicker">TEOREMA DEL RESIDUO EN VIVO · t = {fmt(tt * 1000, 2)} ms</span>
        <h3>Integral sobre el contorno = 2πi × (suma de residuos encerrados)</h3>
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Polo</th><th>Ubicación s_k</th><th>Orden</th><th>Residuo en t</th><th>¿Dentro?</th></tr></thead>
          <tbody>{residues.map((r, k) => {
            const inside = cabs(csub(r.s, activeContour.c)) < activeContour.r;
            return <tr key={k} className={inside ? "row-in" : ""}><td>{r.label}</td><td>{ctext(r.s, 3)}</td><td>{r.order}</td><td>{ctext(r.value, 5)}</td><td>{inside ? "✓ sí" : "no"}</td></tr>;
          })}</tbody>
        </table></div>
        <div className="compare">
          <div><span>Suma de residuos encerrados</span><Tex block className="eq-num" t={`\\sum \\Res = ${cnum(contourResult.sum, 6)}`}/></div>
          <div><span>Integral numérica sobre el contorno</span><Tex block className="eq-num" t={`\\frac{1}{2\\pi i}\\oint_C F(s)e^{st}ds = ${cnum(contourResult.integral, 6)}`}/></div>
          <div><span>Diferencia</span><b className={contourResult.diff < 1e-6 * Math.max(1, cabs(contourResult.sum)) ? "ok" : "warn"}>{contourResult.diff.toExponential(2)}</b></div>
        </div>
        {contourResult.nearPole && <p className="warn-text">⚠ Hay un polo casi sobre el contorno: la integral no está definida ahí y el cálculo numérico pierde precisión. Aleja un poco el círculo.</p>}
        {!contourResult.nearPole && contourResult.growth > 25 && <p className="warn-text">⚠ El contorno llega muy a la derecha: e^(st) crece como e^{Math.round(contourResult.growth)} y la integral numérica pierde precisión (el resultado exacto sigue siendo la suma de residuos).</p>}
        <p className="muted small-text">
          {contourResult.inside.length === residues.length
            ? `Con todos los polos dentro, la integral es exactamente la respuesta: ${fname} = ${output === "i" ? `${fmt(value * 1000, 4)} mA` : `${fmt(value, 4)} V`}.`
            : contourResult.inside.length === 0
              ? "Sin polos dentro, F(s)e^(st) es analítica en el disco y la integral vale 0 (teorema de Cauchy-Goursat)."
              : "Solo cuentan los residuos de los polos encerrados: la integral es una parte de la respuesta."}
        </p>
      </section>
    </section>}

    {/* ===================== Pestaña 3 ===================== */}
    {activeTab === "desarrollo" && <section className="math-page" data-tour="math-steps">
      <section className="panel math-intro">
        <span className="section-kicker">DE LA ECUACIÓN DEL CIRCUITO A LA SUMA DE RESIDUOS</span>
        <h2>La ruta completa</h2>
        <Tex block className="eq-hero" t={"\\text{Kirchhoff} \\;\\to\\; F(s) = \\mathcal{L}\\{f(t)\\} \\;\\to\\; \\text{polos } s_k \\;\\to\\; f(t) = \\sum_k \\Res\\left[F(s)e^{st}, s_k\\right]"}/>
        <p>Valores actuales: <Tex t={`R = ${nf(R)}\\,\\Omega,\\; L = ${nf(L)}\\,\\text{H},\\; C = ${nf(C)}\\,\\mu\\text{F},\\; V_0 = ${nf(V0)}\\,\\text{V}`}/>. Salida: <b>{output === "i" ? "corriente i(t)" : "voltaje del capacitor v_C(t)"}</b>. Caso: <b style={{ color: info.color }}>{info.label}</b>.</p>
      </section>

      <article className="panel step" id="paso-1">
        <div className="step-head"><span className="step-num">1</span><div><h3>Ley de voltajes de Kirchhoff</h3><p>En un lazo, la suma de caídas de voltaje es igual a la fuente. Para t &gt; 0, con el capacitor descargado y sin corriente inicial:</p></div></div>
        <Tex block t={"L\\frac{di}{dt} + R\\,i + \\frac{1}{C}\\int_0^t i(\\tau)\\,d\\tau = V_0"}/>
        <Tex block className="eq-num" t={`${nf(L)}\\frac{di}{dt} + ${nf(R)}\\,i + \\frac{1}{${nf(model.Cf)}}\\int_0^t i(\\tau)\\,d\\tau = ${nf(V0)}`}/>
      </article>

      <article className="panel step" id="paso-2">
        <div className="step-head"><span className="step-num">2</span><div><h3>Transformada de Laplace</h3><p>La derivada se convierte en multiplicar por s y la integral en dividir entre s. La ecuación diferencial queda algebraica.</p></div></div>
        <Tex block t={"\\mathcal{L}\\left\\{\\frac{di}{dt}\\right\\} = sI(s), \\qquad \\mathcal{L}\\left\\{\\int_0^t i\\,d\\tau\\right\\} = \\frac{I(s)}{s}, \\qquad \\mathcal{L}\\{V_0\\} = \\frac{V_0}{s}"}/>
        <Tex block t={"L s I(s) + R I(s) + \\frac{I(s)}{Cs} = \\frac{V_0}{s} \\;\\implies\\; I(s) = \\frac{V_0}{L s^2 + R s + 1/C} = \\frac{V_0/L}{s^2 + 2\\alpha s + \\omega_0^2}"}/>
        {output === "vc" && <Tex block t={"V_C(s) = \\frac{I(s)}{Cs} = \\frac{V_0\\,\\omega_0^2}{s\\,(s^2 + 2\\alpha s + \\omega_0^2)}"}/>}
        <Tex block className="eq-num" t={`\\alpha = \\frac{R}{2L} = \\frac{${nf(R)}}{2(${nf(L)})} = ${nf(alpha)}, \\qquad \\omega_0 = \\frac{1}{\\sqrt{LC}} = \\frac{1}{\\sqrt{${nf(L)}\\cdot ${nf(model.Cf)}}} = ${nf(w0)}`}/>
        <Tex block className="eq-result" t={Fnum}/>
      </article>

      <article className="panel step" id="paso-3">
        <div className="step-head"><span className="step-num">3</span><div><h3>Polos de F(s)</h3><p>Son los valores de s que anulan el denominador. Ahí F(s) no está definida y ahí se calcularán los residuos.</p></div></div>
        <Tex block t={"s^2 + 2\\alpha s + \\omega_0^2 = 0 \\;\\implies\\; s = -\\alpha \\pm \\sqrt{\\alpha^2 - \\omega_0^2}"}/>
        <Tex block className="eq-num" t={`\\alpha^2 - \\omega_0^2 = ${nf(alpha * alpha)} - ${nf(w0 * w0)} = ${nf(model.disc)}`}/>
        {model.type === "sub" && <><p>Es negativo: la raíz es imaginaria y aparecen dos <b>polos complejos conjugados</b> (<Tex t={"\\zeta < 1"}/>).</p>
          <Tex block className="eq-result" t={`s_{1,2} = -\\alpha \\pm i\\,\\omega_d = ${nf(-alpha)} \\pm ${nf(wd)}\\,i, \\qquad \\omega_d = \\sqrt{\\omega_0^2 - \\alpha^2}`}/></>}
        {model.type === "sobre" && <><p>Es positivo: hay dos <b>polos reales distintos</b> (<Tex t={"\\zeta > 1"}/>).</p>
          <Tex block className="eq-result" t={`s_1 = ${nf(model.poles[0].s.re)}, \\qquad s_2 = ${nf(model.poles[1].s.re)}`}/></>}
        {model.type === "crit" && <><p>Es cero: hay un <b>polo real doble</b> (<Tex t={"\\zeta = 1"}/>, <Tex t={`R = 2\\sqrt{L/C} = ${nf(model.Rcrit)}`}/>).</p>
          <Tex block className="eq-result" t={`s_1 = s_2 = -\\alpha = ${nf(-alpha)} \\quad (\\text{orden } 2)`}/></>}
        {output === "vc" && <p>Para <Tex t={"V_C(s)"}/> hay además un <b>polo simple en s = 0</b>, que viene del escalón de la fuente.</p>}
      </article>

      <article className="panel step" id="paso-4">
        <div className="step-head"><span className="step-num">4</span><div><h3>Inversa de Laplace y Teorema del Residuo</h3><p>La fórmula de inversión es una integral sobre una recta vertical del plano complejo (integral de Bromwich), a la derecha de todos los polos.</p></div></div>
        <Tex block t={"f(t) = \\frac{1}{2\\pi i}\\int_{\\gamma - i\\infty}^{\\gamma + i\\infty} F(s)\\,e^{st}\\,ds"}/>
        <p>Se cierra el camino con una semicircunferencia muy grande hacia la izquierda. El contorno cerrado <Tex t={"C_\\rho"}/> encierra todos los polos, así que por el Teorema del Residuo:</p>
        <Tex block t={"\\frac{1}{2\\pi i}\\oint_{C_\\rho} F(s)\\,e^{st}\\,ds = \\sum_k \\Res\\left[F(s)e^{st}, s_k\\right]"}/>
        <p>Cuando el radio <Tex t={"\\rho \\to \\infty"}/>, la integral sobre el arco tiende a 0 (lema de Jordan: <Tex t={"|F(s)| \\le M/|s|^2"}/> y, para <Tex t={"t > 0"}/>, <Tex t={"|e^{st}|"}/> está acotada a la izquierda de γ). Solo queda la recta, es decir, <Tex t={"f(t)"}/>:</p>
        <Tex block className="eq-result" t={"f(t) = \\sum_k \\Res\\left[F(s)\\,e^{st},\\; s_k\\right]"}/>
        <p className="check">Puedes comprobarlo en la pestaña «Plano s y residuos»: el contorno morado hace el papel de <Tex t={"C_\\rho"}/>.</p>
      </article>

      <article className="panel step" id="paso-5">
        <div className="step-head"><span className="step-num">5</span><div><h3>Cálculo de cada residuo</h3><p>{model.type === "crit" ? "El polo doble necesita la fórmula de orden 2; los demás son polos simples." : "Todos los polos son simples."}</p></div></div>
        <Tex block t={"\\text{Polo simple: } \\Res = \\lim_{s \\to s_k}(s - s_k)F(s)e^{st} = \\frac{N(s_k)}{D'(s_k)}\\,e^{s_k t}"}/>
        {model.type === "crit" && <Tex block t={"\\text{Polo doble: } \\Res = \\lim_{s \\to s_k}\\frac{d}{ds}\\left[(s - s_k)^2 F(s)\\,e^{st}\\right]"}/>}
        <Tex block className="eq-num" t={output === "i" ? `N(s) = ${nf(V0 / L)}, \\qquad D(s) = s^2 ${sg(2 * alpha)}s ${sg(w0 * w0)}, \\qquad D'(s) = 2s ${sg(2 * alpha)}` : `N(s) = ${nf(V0 * w0 * w0)}, \\qquad D(s) = s^3 ${sg(2 * alpha)}s^2 ${sg(w0 * w0)}s, \\qquad D'(s) = 3s^2 ${sg(4 * alpha)}s ${sg(w0 * w0)}`}/>
        {residues.map((r, k) => {
          const name = r.tex || `s_{${r.label.match(/[₁₂₃]/) ? "₁₂₃".indexOf(r.label.match(/[₁₂₃]/)[0]) + 1 : k + 1}}`;
          if (r.order === 2) {
            return <div key={k} className="residue-card">
              <b>{r.label}: s = {fmt(r.s.re, 3)} (orden 2)</b>
              <Tex block t={output === "i"
                ? `\\Res = \\frac{d}{ds}\\left[${nf(V0 / L)}\\,e^{st}\\right]_{s = ${nf(-alpha)}} = ${nf(V0 / L)}\\,t\\,e^{${nf(-alpha)}t}`
                : `\\Res = \\frac{d}{ds}\\left[\\frac{${nf(V0 * w0 * w0)}\\,e^{st}}{s}\\right]_{s = ${nf(-alpha)}} = -${nf(V0)}\\,e^{${nf(-alpha)}t}\\,(1 ${sg(alpha)}t)`}/>
              <Tex block className="eq-num" t={`\\text{en } t = ${nf(tt)}\\text{ s}: \\quad \\Res = ${cnum(r.value, 6)}`}/>
            </div>;
          }
          if (output === "vc" && r.s.re === 0 && r.s.im === 0) {
            return <div key={k} className="residue-card"><b>{r.label} (polo simple)</b>
              <Tex block t={`\\Res = \\frac{N(0)}{D'(0)}e^{0} = \\frac{${nf(V0 * w0 * w0)}}{${nf(w0 * w0)}} = ${nf(V0)}`}/>
              <p className="muted small-text">Es el valor final: el capacitor termina cargado al voltaje de la fuente.</p></div>;
          }
          const K = cdiv(r.value, cexp(cscale(r.s, tt)));   // N(s_k)/D'(s_k), sin el factor temporal
          return <div key={k} className="residue-card">
            <b>{r.label}: s = {ctext(r.s, 3)} (polo simple)</b>
            <Tex block t={`\\Res = \\frac{N(${name})}{D'(${name})}\\,e^{${name} t} = \\left(${cnum(K, 6)}\\right) e^{(${cnum(r.s, 3)})\\,t}`}/>
            <Tex block className="eq-num" t={`\\text{en } t = ${nf(tt)}\\text{ s}: \\quad \\Res = ${cnum(r.value, 6)}`}/>
          </div>;
        })}
        {model.type === "sub" && <p>Los residuos de <Tex t={"s_1"}/> y <Tex t={"s_2"}/> son conjugados: sus partes imaginarias se cancelan y la suma es real, <Tex t={"K e^{s_1 t} + \\bar{K} e^{\\bar{s}_1 t} = 2\\,\\Re\\left(K e^{s_1 t}\\right)"}/>.</p>}
      </article>

      <article className="panel step" id="paso-6">
        <div className="step-head"><span className="step-num">6</span><div><h3>Suma de residuos: la respuesta del circuito</h3><p>Sumando y simplificando se obtiene la fórmula conocida de cada caso.</p></div></div>
        {output === "i" && model.type === "sub" && <><Tex block t={"i(t) = \\frac{V_0}{L\\,\\omega_d}\\,e^{-\\alpha t}\\,\\sen(\\omega_d t)"}/><Tex block className="eq-num" t={`i(t) = ${nf(V0 / (L * wd), 6)}\\,e^{${nf(-alpha)}t}\\,\\sen(${nf(wd)}\\,t)`}/></>}
        {output === "i" && model.type === "sobre" && <><Tex block t={"i(t) = \\frac{V_0}{L\\,(s_1 - s_2)}\\left(e^{s_1 t} - e^{s_2 t}\\right)"}/><Tex block className="eq-num" t={`i(t) = ${nf(V0 / (L * (model.poles[0].s.re - model.poles[1].s.re)), 6)}\\left(e^{${nf(model.poles[0].s.re)}t} - e^{${nf(model.poles[1].s.re)}t}\\right)`}/></>}
        {output === "i" && model.type === "crit" && <><Tex block t={"i(t) = \\frac{V_0}{L}\\,t\\,e^{-\\alpha t}"}/><Tex block className="eq-num" t={`i(t) = ${nf(V0 / L)}\\,t\\,e^{${nf(-alpha)}t}`}/></>}
        {output === "vc" && model.type === "sub" && <><Tex block t={"v_C(t) = V_0\\left[1 - e^{-\\alpha t}\\left(\\cos\\omega_d t + \\frac{\\alpha}{\\omega_d}\\sen\\omega_d t\\right)\\right]"}/><Tex block className="eq-num" t={`v_C(t) = ${nf(V0)}\\left[1 - e^{${nf(-alpha)}t}\\left(\\cos ${nf(wd)}t + ${nf(alpha / wd, 6)}\\,\\sen ${nf(wd)}t\\right)\\right]`}/></>}
        {output === "vc" && model.type === "sobre" && <><Tex block t={"v_C(t) = V_0\\left[1 + \\frac{s_2 e^{s_1 t} - s_1 e^{s_2 t}}{s_1 - s_2}\\right]"}/><Tex block className="eq-num" t={`v_C(t) = ${nf(V0)}\\left[1 + \\frac{${pz(model.poles[1].s.re)}e^{${nf(model.poles[0].s.re)}t} - ${pz(model.poles[0].s.re)}e^{${nf(model.poles[1].s.re)}t}}{${nf(model.poles[0].s.re - model.poles[1].s.re)}}\\right]`}/></>}
        {output === "vc" && model.type === "crit" && <><Tex block t={"v_C(t) = V_0\\left[1 - e^{-\\alpha t}(1 + \\alpha t)\\right]"}/><Tex block className="eq-num" t={`v_C(t) = ${nf(V0)}\\left[1 - e^{${nf(-alpha)}t}(1 ${sg(alpha)}t)\\right]`}/></>}
        <Tex block className="eq-result" t={`\\text{En } t = ${nf(tt)}\\,\\text{s}: \\quad ${fname} = ${residues.map(r => pz(r.value.re)).join(" + ")} = ${nf(value, 6)}\\,\\text{${unit}}`}/>
      </article>

      <article className="panel step" id="paso-7">
        <div className="step-head"><span className="step-num">7</span><div><h3>Comprobaciones</h3><p>Tres formas independientes de confirmar el resultado.</p></div></div>
        <ul className="checks">
          <li><b>Ecuación diferencial resuelta numéricamente</b> (Runge-Kutta de orden 4, 20 000 pasos): diferencia máxima con la suma de residuos de <b>{check.relI.toExponential(1)}</b> en i(t) y <b>{check.relV.toExponential(1)}</b> en v_C(t), relativa al valor máximo.</li>
          <li><b>Integral de contorno numérica</b> en la pestaña «Plano s»: con todos los polos encerrados coincide con la suma de residuos.</li>
          <li><b>Valor final</b>: {model.alpha > 0 ? <>como todos los polos de <Tex t={"sI(s)"}/> están en el semiplano izquierdo, <Tex t={"i(\\infty) = 0"}/> y <Tex t={`v_C(\\infty) = \\Res_{s=0} = ${nf(V0)}\\,\\text{V}`}/>: el capacitor queda cargado y deja de pasar corriente.</> : <>con R = 0 los polos están sobre el eje imaginario y la respuesta oscila sin apagarse: no hay valor final.</>}</li>
        </ul>
      </article>
    </section>}

    <footer className="lab-footer">COMPLEXLAB · Simulación educativa de circuitos RLC, transformada de Laplace y teorema del residuo.</footer>

    {tourIndex >= 0 && tourIndex < TOUR_STEPS.length && <TutorialOverlay index={tourIndex} onSkip={closeTour} onNext={nextTour} onPrev={prevTour}/>}
  </main>;
}
