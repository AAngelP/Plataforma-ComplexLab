import React, { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

/* =====================================================================
   Reconstrucción de audio mediante funciones complejas
   ---------------------------------------------------------------------
   Cada muestra de la canción s_n se coloca en el semiplano superior:

       z_n = x_n + i y_n,   x_n = σ_n s_n,   y_n > 0

   donde la clave del archivo genera la altura y_n (entre 1 y 3) y un
   signo σ_n = ±1 que revuelve la señal. Después se aplica la función
   analítica

       f(z) = a z² + b z + iC   →   u = a(x² − y²) + b x,   v = 2a x y + b y + C

   u.wav guarda u_n y v.wav guarda v_n. Ninguna suena como la canción:
   los términos con la canción van multiplicados por el signo aleatorio
   o quedan tapados por −a y². Solo al juntar w = u + iv e invertir f
   se obtiene z_n y con él la canción: s_n = σ_n · Re(z_n).

   Con una sola parte, la otra se reconstruye con Cauchy-Riemann
   (integración parcial), como en el desarrollo que muestra la app.
   ===================================================================== */

const SIMULATION_NAME = "Reconstrucción de audio mediante funciones complejas";
const MAX_SECONDS = 300;
const Y_MIN = 1, Y_MAX = 3;
const DEFAULT_FN = { a: 1, b: 2, C: 0 };
const DEBOUNCE_MS = 220;

const fmt = (v, n = 5) => Number.isFinite(v) ? Number(v).toFixed(n) : "—";

/* ---------------------------------------------------------------------
   Clave: generador pseudoaleatorio determinista (mulberry32)
   --------------------------------------------------------------------- */
function makeKey(seed, length) {
  let t = seed >>> 0;
  const rand = () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const sign = new Int8Array(length), y = new Float32Array(length);
  for (let n = 0; n < length; n++) {
    sign[n] = rand() < 0.5 ? -1 : 1;
    y[n] = Y_MIN + (Y_MAX - Y_MIN) * rand();
  }
  return { sign, y };
}

/* ---------------------------------------------------------------------
   Codificación y recuperación (muestra por muestra)
   --------------------------------------------------------------------- */
function encode(song, key, { a, b, C }) {
  const n = song.length, u = new Float32Array(n), v = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-0.999, Math.min(0.999, song[i]));
    const x = key.sign[i] * s, y = key.y[i];
    u[i] = a * (x * x - y * y) + b * x;
    v[i] = 2 * a * x * y + b * y + C;
  }
  return { u, v };
}

/* Paso de Cauchy-Riemann aplicado a las muestras: con la parte conocida
   y la altura y_n se despeja x_n y se evalúa la otra parte. */
/* x_n a partir de la parte conocida (u: ecuación cuadrática; v: lineal). */
function solveX(value, role, y, { a, b, C }) {
  if (role === "u") {
    // a x² + b x − (a y² + u) = 0  →  raíz con x > −b/(2a)
    const disc = b * b + 4 * a * (a * y * y + value);
    return { x: (-b + Math.sqrt(Math.max(0, disc))) / (2 * a), ok: disc >= 0 };
  }
  // v = 2a x y + b y + C  →  x = (v − C − b y) / (2a y)
  return { x: (value - C - b * y) / (2 * a * y), ok: true };
}

function recoverOther(known, role, key, fn) {
  const { a, b, C } = fn;
  const n = known.length, other = new Float32Array(n);
  let imposibles = 0;
  for (let i = 0; i < n; i++) {
    const y = key.y[i];
    const { x, ok } = solveX(known[i], role, y, fn);
    if (!ok) imposibles++;
    other[i] = role === "u" ? 2 * a * x * y + b * y + C : a * (x * x - y * y) + b * x;
  }
  return { other, imposibles };
}

/* Canción recuperada con la función del archivo, comparada muestra a muestra
   con la canción actual (sin guardar otro arreglo completo). */
function differenceWithFile(known, role, key, fileFn, song) {
  let e = 0, r = 0;
  for (let i = 0; i < known.length; i++) {
    const ref = key.sign[i] * solveX(known[i], role, key.y[i], fileFn).x;
    const d = song[i] - ref;
    e += d * d; r += ref * ref;
  }
  return r > 0 ? Math.sqrt(e / r) : 0;
}

/* Juntar las dos partes: w = u + iv = f(z)  →  z = (−b + √(b² + 4a(w − iC))) / (2a), Im z > 0. */
function combine(u, v, key, { a, b, C }) {
  const n = u.length, song = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // q = b² + 4a(w − iC)
    const qr = b * b + 4 * a * u[i], qi = 4 * a * (v[i] - C);
    const m = Math.hypot(qr, qi);
    let rr = Math.sqrt((m + qr) / 2), ri = Math.sign(qi || 1) * Math.sqrt(Math.max(0, (m - qr) / 2));
    // De las dos raíces (−b ± r)/(2a) se elige la del semiplano superior.
    if (ri / a < 0) { rr = -rr; ri = -ri; }
    const xr = (-b + rr) / (2 * a);
    song[i] = key.sign[i] * xr;
  }
  return song;
}

const sameFn = (p, q) => p.a === q.a && p.b === q.b && p.C === q.C;

function relativeDifference(p, q) {
  let e = 0, r = 0;
  for (let i = 0; i < p.length; i++) { const d = p[i] - q[i]; e += d * d; r += q[i] * q[i]; }
  return r > 0 ? Math.sqrt(e / r) : 0;
}

function loudestIndex(samples) {
  let best = 0, max = -1;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > max) { max = a; best = i; } }
  return best;
}

/* ---------------------------------------------------------------------
   Audio y WAV
   --------------------------------------------------------------------- */
function monoFromBuffer(buffer) {
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += channel[i] / buffer.numberOfChannels;
  }
  return out;
}

function peakOf(samples) {
  let p = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > p) p = a; }
  return p;
}

/* WAV de 32 bits flotante, mono, con un bloque "clab" de metadatos
   (componente, función y clave). Si la señal pasa de ±1 se escala y el
   factor queda guardado para restaurar los valores exactos. */
function makeWav(samples, sampleRate, metadata = {}) {
  const peak = peakOf(samples);
  const escala = peak > 1 ? peak : 1;
  const meta = new TextEncoder().encode(JSON.stringify({ app: "COMPLEXLAB_AUDIO_COMPLEX", escala, ...metadata }));
  const pad = meta.length % 2, dataBytes = samples.length * 4;
  const total = 12 + 8 + 16 + 8 + dataBytes + 8 + meta.length + pad;
  const buffer = new ArrayBuffer(total), view = new DataView(buffer);
  const write = (off, value) => { for (let i = 0; i < value.length; i++) view.setUint8(off + i, value.charCodeAt(i)); };
  write(0, "RIFF"); view.setUint32(4, total - 8, true); write(8, "WAVE");
  write(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 3, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true); view.setUint16(34, 32, true);
  write(36, "data"); view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) view.setFloat32(44 + i * 4, samples[i] / escala, true);
  const at = 44 + dataBytes;
  write(at, "clab"); view.setUint32(at + 4, meta.length, true);
  new Uint8Array(buffer, at + 8, meta.length).set(meta);
  return new Blob([buffer], { type: "audio/wav" });
}

/* Lectura exacta de un WAV generado por la simulación (sin remuestrear:
   cada muestra debe coincidir con su clave). */
function parseSimulationWav(buffer) {
  const view = new DataView(buffer);
  const tag = off => String.fromCharCode(...new Uint8Array(buffer, off, 4));
  if (buffer.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let offset = 12, format = null, data = null, meta = null;
  while (offset + 8 <= view.byteLength) {
    const id = tag(offset), size = view.getUint32(offset + 4, true), body = offset + 8;
    if (id === "fmt ") format = { code: view.getUint16(body, true), channels: view.getUint16(body + 2, true), rate: view.getUint32(body + 4, true), bits: view.getUint16(body + 14, true) };
    else if (id === "data") data = { body, size };
    else if (id === "clab") { try { meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, body, size))); } catch { meta = null; } }
    offset = body + size + (size % 2);
  }
  if (!format || !data || !meta || meta.app !== "COMPLEXLAB_AUDIO_COMPLEX") return null;
  if (format.code !== 3 || format.bits !== 32 || format.channels !== 1) return null;
  const count = Math.floor(data.size / 4), samples = new Float32Array(count), escala = Number(meta.escala) || 1;
  for (let i = 0; i < count; i++) samples[i] = view.getFloat32(data.body + i * 4, true) * escala;
  return { samples, sampleRate: format.rate, duration: count / format.rate, meta };
}

/* Copia para escuchar: sin componente continua y normalizada. */
function previewWav(samples, sampleRate) {
  let mean = 0;
  for (let i = 0; i < samples.length; i++) mean += samples[i];
  mean /= Math.max(1, samples.length);
  const out = new Float32Array(samples.length);
  let peak = 0;
  for (let i = 0; i < out.length; i++) { out[i] = samples[i] - mean; peak = Math.max(peak, Math.abs(out[i])); }
  if (peak > 0.99) { const k = 0.99 / peak; for (let i = 0; i < out.length; i++) out[i] *= k; }
  return makeWav(out, sampleRate, { role: "preview" });
}

async function readAudioFile(file) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw new Error("Este navegador no permite procesar audio. Prueba con Chrome o Edge actualizado.");
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData((await file.arrayBuffer()).slice(0));
    if (decoded.duration > MAX_SECONDS) throw new Error("El audio supera el límite permitido de 5 minutos.");
    return { samples: monoFromBuffer(decoded), sampleRate: decoded.sampleRate, duration: decoded.duration };
  } finally { await ctx.close().catch(() => {}); }
}

function downloadWav(samples, rate, name, metadata) {
  const url = URL.createObjectURL(makeWav(samples, rate, { simulation: SIMULATION_NAME, ...metadata }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

/* ---------------------------------------------------------------------
   Escritura de fórmulas con los valores de la función
   --------------------------------------------------------------------- */
function num(v) {
  if (!Number.isFinite(v)) return "\\text{—}";
  const r = Math.round(v * 10000) / 10000;
  return Object.is(r, -0) ? "0" : String(r);
}

/* Polinomio a partir de [[coef, "x^2"], ...]: omite ceros y coeficientes 1. */
function poly(terms, empty = "0") {
  const parts = terms.filter(([c]) => Math.abs(c) > 1e-12);
  if (!parts.length) return empty;
  return parts.map(([c, v], i) => {
    const abs = Math.abs(c);
    const body = v ? `${abs === 1 ? "" : num(abs)}${v}` : num(abs);
    if (i === 0) return c < 0 ? `-${body}` : body;
    return c < 0 ? `- ${body}` : `+ ${body}`;
  }).join(" ");
}
const paren = s => (/^[^+-]*$/.test(s.trim().replace(/^-/, "")) ? s : `(${s})`);
/* « + 2i», « - 1.5i» o nada si C = 0 */
const iTerm = C => (Math.abs(C) > 1e-12 ? ` ${C < 0 ? "-" : "+"} ${num(Math.abs(C))}i` : "");
/* número entre paréntesis si es negativo */
const pn = v => (v < 0 ? `(${num(v)})` : num(v));

const TEX_SYMBOLS = {
  alpha: "α", beta: "β", theta: "θ", pi: "π", phi: "φ", varphi: "φ", psi: "ψ", omega: "ω",
  Omega: "Ω", Delta: "Δ", sigma: "σ", tau: "τ", infty: "∞", partial: "∂", nabla: "∇"
};
const TEX_IDENT = new Set(["infty", "partial", "nabla"]);
const TEX_OPS = {
  cdot: "·", times: "×", approx: "≈", to: "→", Rightarrow: "⇒", le: "≤", ge: "≥", neq: "≠",
  pm: "±", in: "∈", ldots: "…", cdots: "⋯", equiv: "≡", mid: "|", "|": "‖", implies: "⟹"
};
const TEX_FUNCS = new Set(["sen", "cos", "Re", "Im", "sgn", "ln", "exp", "arg"]);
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
    const big = t.k === "cmd" && ["int", "sum", "lim"].includes(t.v);
    const base = atom();
    let sub = null, sup = null;
    while (peek().k === "_" || peek().k === "^") {
      if (take().k === "_") sub = group(); else sup = group();
    }
    if (big && t.v !== "int") {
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
    if (n === "sum") return `<mo largeop="true" movablelimits="false">∑</mo>`;
    if (n === "lim") return `<mo movablelimits="false">lim</mo>`;
    if (n === "frac") { const a = group(), b = group(); return `<mfrac>${a}${b}</mfrac>`; }
    if (n === "sqrt") return `<msqrt>${group()}</msqrt>`;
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
    ? <div className={`ra-math ${className}`} dangerouslySetInnerHTML={{ __html: html }}/>
    : <span className="ra-inline-math" dangerouslySetInnerHTML={{ __html: html }}/>;
}

/* ---------------------------------------------------------------------
   Componentes visuales
   --------------------------------------------------------------------- */
/* Envolvente de 720 columnas (mínimo y máximo, sin la componente continua).
   Se calcula una vez por señal; el componente recibe solo este resumen
   pequeño y no el arreglo de millones de muestras. */
const WAVE_COLUMNS = 720;
function envelope(samples) {
  if (!samples?.length) return null;
  let mean = 0;
  for (let i = 0; i < samples.length; i += 16) mean += samples[i];
  mean /= Math.ceil(samples.length / 16);
  const count = Math.min(WAVE_COLUMNS, samples.length), lo = new Float32Array(count), hi = new Float32Array(count);
  let peak = 1e-9;
  for (let c = 0; c < count; c++) {
    const a = Math.floor(c * samples.length / count), b = Math.max(a + 1, Math.floor((c + 1) * samples.length / count));
    const step = Math.max(1, Math.floor((b - a) / 256));
    let mn = Infinity, mx = -Infinity;
    for (let j = a; j < b; j += step) { const v = samples[j] - mean; if (v < mn) mn = v; if (v > mx) mx = v; }
    lo[c] = mn; hi[c] = mx; peak = Math.max(peak, Math.abs(mn), Math.abs(mx));
  }
  for (let c = 0; c < count; c++) { lo[c] /= peak; hi[c] /= peak; }
  return { lo, hi };
}

function Waveform({ env, color = "#67d8ce" }) {
  const path = useMemo(() => {
    if (!env) return "";
    const width = 720, height = 66, count = env.lo.length, parts = [];
    for (let i = 0; i < count; i++) {
      const x = i / Math.max(1, count - 1) * width;
      parts.push(`M${x.toFixed(1)} ${(height / 2 - env.hi[i] * height * .46).toFixed(1)}L${x.toFixed(1)} ${(height / 2 - env.lo[i] * height * .46).toFixed(1)}`);
    }
    return parts.join(" ");
  }, [env]);
  return <svg className="ra-wave" viewBox="0 0 720 66" preserveAspectRatio="none" role="img" aria-label="Forma de onda"><line x1="0" y1="33" x2="720" y2="33" stroke="#344760"/><path d={path} fill="none" stroke={color} strokeWidth="1.4"/></svg>;
}

function Step({ n, title, children }) {
  return <section className="ra-derivation-block"><h3><span className="ra-step-mini">{n}</span>{title}</h3>{children}</section>;
}

function Done({ t }) {
  return <div className="ra-result-line"><span>✅</span><Tex t={t}/></div>;
}

/* Controles de la función f(z) = a z² + b z + iC */
function FunctionControls({ fn, onChange, reference }) {
  const set = (k, v) => {
    const next = { ...fn, [k]: v };
    onChange(next);
  };
  const row = (k, label, min, max, step) => (
    <label className="ra-control" key={k}>
      <span>{label}<b>{fmt(fn[k], 2)}{reference && reference[k] !== fn[k] ? <em className="ra-changed"> (archivo: {fmt(reference[k], 2)})</em> : null}</b></span>
      <input type="range" min={min} max={max} step={step} value={fn[k]} onChange={e => set(k, Number(e.target.value))}/>
    </label>
  );
  return <>
    {row("a", "a (coeficiente de z²)", 0.5, 3, 0.05)}
    {row("b", "b (coeficiente de z)", 1, 8, 0.05)}
    {row("C", "C (constante imaginaria)", -3, 3, 0.05)}
  </>;
}

/* ---------------------------------------------------------------------
   Desarrollo: recuperar la parte que falta con Cauchy-Riemann
   --------------------------------------------------------------------- */
function Development({ role, fn, fileFn, sample, difference, imposibles }) {
  const { a, b, C } = fn;
  const k = v => (Math.abs(v - 1) < 1e-12 ? "" : num(v));         // coeficiente delante de un paréntesis
  const uExpr = poly([[a, "x^2"], [-a, "y^2"], [b, "x"]]);
  const vExpr = poly([[2 * a, "xy"], [b, "y"]]);
  const vFull = poly([[2 * a, "xy"], [b, "y"], [C, ""]]);
  const fz = `${poly([[a, "z^2"], [b, "z"]])}${iTerm(C)}`;
  const ux = poly([[2 * a, "x"], [b, ""]]);
  const uy = poly([[-2 * a, "y"]]);
  const vx = poly([[2 * a, "y"]]);
  const { n, t, y, sigma, known, x, other, zr, zi, song } = sample;

  return <>
    {role === "u" ? <>
      <Step n="1" title="Problema">
        <p>Para recuperar una función analítica <Tex t={"f(z) = u(x,y) + i\\,v(x,y)"}/> a partir de una de sus partes se usan las
          ecuaciones de Cauchy-Riemann mediante integración parcial:</p>
        <Tex block t={"\\frac{\\partial u}{\\partial x} = \\frac{\\partial v}{\\partial y} \\quad \\text{y} \\quad \\frac{\\partial u}{\\partial y} = -\\frac{\\partial v}{\\partial x}"}/>
        <p>Cargaste <b>u.wav</b>. Su parte real es:</p>
        <Tex block className="ra-math-accent" t={`u(x,y) = ${uExpr}`}/>
        <p>Hay que encontrar su armónica conjugada <Tex t={"v(x,y)"}/> y construir <Tex t={"f(z)"}/>.</p>
      </Step>

      <Step n="2" title="Paso 1: verificar que u(x, y) es armónica">
        <p>Una función es armónica si cumple la ecuación de Laplace <Tex t={"\\frac{\\partial^2 u}{\\partial x^2} + \\frac{\\partial^2 u}{\\partial y^2} = 0"}/>.</p>
        <ol>
          <li>Derivadas de primer orden:
            <Tex block t={`\\frac{\\partial u}{\\partial x} = ${ux} \\qquad \\text{y} \\qquad \\frac{\\partial u}{\\partial y} = ${uy}`}/></li>
          <li>Derivadas de segundo orden:
            <Tex block t={`\\frac{\\partial^2 u}{\\partial x^2} = ${num(2 * a)} \\qquad \\text{y} \\qquad \\frac{\\partial^2 u}{\\partial y^2} = ${num(-2 * a)}`}/></li>
          <li>Sumamos: <Tex t={`${num(2 * a)} + (${num(-2 * a)}) = 0`}/>. Como es armónica, existe <Tex t={"v(x,y)"}/>.</li>
        </ol>
      </Step>

      <Step n="3" title="Paso 2: primera ecuación de Cauchy-Riemann e integrar">
        <p>Sabemos que <Tex t={"\\frac{\\partial v}{\\partial y} = \\frac{\\partial u}{\\partial x}"}/>. Sustituimos:</p>
        <Tex block t={`\\frac{\\partial v}{\\partial y} = ${ux}`}/>
        <p>Integramos respecto a <Tex t={"y"}/> (tratando a <Tex t={"x"}/> como constante):</p>
        <Tex block t={`v(x,y) = \\int (${ux})\\,dy = ${vExpr} + g(x)`}/>
        <p className="ra-subtle">En lugar de una constante se agrega una función <Tex t={"g(x)"}/> que depende solo de <Tex t={"x"}/>.</p>
      </Step>

      <Step n="4" title="Paso 3: segunda ecuación para hallar g(x)">
        <p>Derivamos <Tex t={"v(x,y)"}/> respecto a <Tex t={"x"}/>:</p>
        <Tex block t={`\\frac{\\partial v}{\\partial x} = ${vx} + g'(x)`}/>
        <p>Por Cauchy-Riemann, <Tex t={"\\frac{\\partial v}{\\partial x} = -\\frac{\\partial u}{\\partial y}"}/>:</p>
        <Tex block t={`${vx} + g'(x) = -(${uy})`}/>
        <Tex block t={`${vx} + g'(x) = ${vx} \\implies g'(x) = 0`}/>
        <Tex block t={"g(x) = \\int 0\\,dx = C"}/>
        <p className="ra-subtle"><Tex t={"C"}/> es una constante real. No se puede deducir de <Tex t={"u"}/>: el archivo la trae guardada (<Tex t={`C = ${num(fileFn.C)}`}/>) y en la simulación vale <Tex t={`C = ${num(C)}`}/>.</p>
      </Step>

      <Step n="5" title="Paso 4: escribir v(x, y) y reconstruir f(z)">
        <Done t={`v(x,y) = ${vExpr} + C = ${vFull}`}/>
        <p>Formamos <Tex t={"f(z) = u(x,y) + i\\,v(x,y)"}/>:</p>
        <Tex block t={`f(z) = (${uExpr}) + i(${vFull})`}/>
        <p>Agrupamos para escribirla con <Tex t={"z = x + iy"}/>:</p>
        <Tex block t={`f(z) = ${k(a)}(x^2 + 2ixy - y^2) ${b < 0 ? "-" : "+"} ${k(Math.abs(b))}(x + iy)${iTerm(C)}`}/>
        <Tex block t={`f(z) = ${k(a)}(x + iy)^2 ${b < 0 ? "-" : "+"} ${k(Math.abs(b))}(x + iy)${iTerm(C)}`}/>
        <Done t={`f(z) = ${fz}`}/>
      </Step>
    </> : <>
      <Step n="1" title="Problema">
        <p>Para recuperar una función analítica <Tex t={"f(z) = u(x,y) + i\\,v(x,y)"}/> a partir de una de sus partes se usan las
          ecuaciones de Cauchy-Riemann mediante integración parcial:</p>
        <Tex block t={"\\frac{\\partial u}{\\partial x} = \\frac{\\partial v}{\\partial y} \\quad \\text{y} \\quad \\frac{\\partial u}{\\partial y} = -\\frac{\\partial v}{\\partial x}"}/>
        <p>Cargaste <b>v.wav</b>. Su parte imaginaria es:</p>
        <Tex block className="ra-math-accent" t={`v(x,y) = ${vFull}`}/>
        <p>Hay que encontrar la parte real <Tex t={"u(x,y)"}/> y construir <Tex t={"f(z)"}/>.</p>
      </Step>

      <Step n="2" title="Paso 1: verificar que v(x, y) es armónica">
        <ol>
          <li>Derivadas de primer orden:
            <Tex block t={`\\frac{\\partial v}{\\partial x} = ${vx} \\qquad \\text{y} \\qquad \\frac{\\partial v}{\\partial y} = ${ux}`}/></li>
          <li>Derivadas de segundo orden:
            <Tex block t={"\\frac{\\partial^2 v}{\\partial x^2} = 0 \\qquad \\text{y} \\qquad \\frac{\\partial^2 v}{\\partial y^2} = 0"}/></li>
          <li>Sumamos: <Tex t={"0 + 0 = 0"}/>. Como es armónica, existe <Tex t={"u(x,y)"}/>.</li>
        </ol>
      </Step>

      <Step n="3" title="Paso 2: primera ecuación de Cauchy-Riemann e integrar">
        <p>Sabemos que <Tex t={"\\frac{\\partial u}{\\partial x} = \\frac{\\partial v}{\\partial y}"}/>. Sustituimos:</p>
        <Tex block t={`\\frac{\\partial u}{\\partial x} = ${ux}`}/>
        <p>Integramos respecto a <Tex t={"x"}/> (tratando a <Tex t={"y"}/> como constante):</p>
        <Tex block t={`u(x,y) = \\int (${ux})\\,dx = ${poly([[a, "x^2"], [b, "x"]])} + h(y)`}/>
        <p className="ra-subtle">En lugar de una constante se agrega una función <Tex t={"h(y)"}/> que depende solo de <Tex t={"y"}/>.</p>
      </Step>

      <Step n="4" title="Paso 3: segunda ecuación para hallar h(y)">
        <p>Derivamos <Tex t={"u(x,y)"}/> respecto a <Tex t={"y"}/>:</p>
        <Tex block t={"\\frac{\\partial u}{\\partial y} = h'(y)"}/>
        <p>Por Cauchy-Riemann, <Tex t={"\\frac{\\partial u}{\\partial y} = -\\frac{\\partial v}{\\partial x}"}/>:</p>
        <Tex block t={`h'(y) = -(${vx}) = ${uy}`}/>
        <Tex block t={`h(y) = \\int ${paren(uy)}\\,dy = ${poly([[-a, "y^2"]])} + K`}/>
        <p className="ra-subtle"><Tex t={"K"}/> es una constante real que no se puede deducir de <Tex t={"v"}/>. La función del archivo no tiene constante real, así que <Tex t={"K = 0"}/>.</p>
      </Step>

      <Step n="5" title="Paso 4: escribir u(x, y) y reconstruir f(z)">
        <Done t={`u(x,y) = ${uExpr} + K = ${uExpr}`}/>
        <p>Formamos <Tex t={"f(z) = u(x,y) + i\\,v(x,y)"}/>:</p>
        <Tex block t={`f(z) = (${uExpr}) + i(${vFull})`}/>
        <p>Agrupamos para escribirla con <Tex t={"z = x + iy"}/>:</p>
        <Tex block t={`f(z) = ${k(a)}(x^2 + 2ixy - y^2) ${b < 0 ? "-" : "+"} ${k(Math.abs(b))}(x + iy)${iTerm(C)}`}/>
        <Tex block t={`f(z) = ${k(a)}(x + iy)^2 ${b < 0 ? "-" : "+"} ${k(Math.abs(b))}(x + iy)${iTerm(C)}`}/>
        <Done t={`f(z) = ${fz}`}/>
      </Step>
    </>}

    <Step n="6" title="Paso 5: aplicar la función a las muestras del audio">
      <p>Cada muestra <Tex t={"n"}/> del archivo es un punto <Tex t={"z_n = x_n + i\\,y_n"}/> del semiplano superior. La <b>clave</b> del
        archivo da su altura <Tex t={"y_n"}/> (entre {Y_MIN} y {Y_MAX}) y un signo <Tex t={"\\sigma_n = \\pm 1"}/>; la canción está
        escondida en <Tex t={"x_n = \\sigma_n s_n"}/>.</p>
      <p>Ejemplo con la muestra más intensa, <Tex t={`n = ${n.toLocaleString("es-MX").replace(/,/g, "\\,")}`}/> (<Tex t={`t = ${num(t)}\\text{ s}`}/>):</p>
      {role === "u" ? <>
        <Tex block t={`u_n = ${num(known)}, \\qquad y_n = ${num(y)}`}/>
        <p>Se despeja <Tex t={"x_n"}/> de <Tex t={`u(x_n, y_n) = u_n`}/>, que es una ecuación cuadrática:</p>
        <Tex block t={`${poly([[a, "x_n^2"], [b, "x_n"]])} - (${k(a)}y_n^2 + u_n) = 0`}/>
        <Tex block t={"x_n = \\frac{-b + \\sqrt{b^2 + 4a(a\\,y_n^2 + u_n)}}{2a}"}/>
        <Tex block t={`x_n = \\frac{-${pn(b)} + \\sqrt{${pn(b)}^2 + 4(${num(a)})\\left(${k(a)}(${num(y)})^2 ${known < 0 ? "-" : "+"} ${num(Math.abs(known))}\\right)}}{2(${num(a)})} = ${num(x)}`}/>
        <p>Y con la <Tex t={"v"}/> obtenida por Cauchy-Riemann se calcula la parte que faltaba:</p>
        <Tex block className="ra-math-accent" t={`v_n = ${poly([[2 * a, "x_n y_n"], [b, "y_n"], [C, ""]])} = ${num(other)}`}/>
        <p className="ra-subtle">Se toma la raíz con signo «+» porque <Tex t={"b \\ge 2a"}/> asegura que <Tex t={"x_n > -b/(2a)"}/> para cualquier muestra de audio.</p>
      </> : <>
        <Tex block t={`v_n = ${num(known)}, \\qquad y_n = ${num(y)}`}/>
        <p>Se despeja <Tex t={"x_n"}/> de <Tex t={"v(x_n, y_n) = v_n"}/>, que es lineal en <Tex t={"x_n"}/>:</p>
        <Tex block t={"x_n = \\frac{v_n - C - b\\,y_n}{2a\\,y_n}"}/>
        <Tex block t={`x_n = \\frac{${num(known)}${Math.abs(C) > 1e-12 ? ` - ${pn(C)}` : ""} - ${num(b)}(${num(y)})}{2(${num(a)})(${num(y)})} = ${num(x)}`}/>
        <p>Y con la <Tex t={"u"}/> obtenida por Cauchy-Riemann se calcula la parte que faltaba:</p>
        <Tex block className="ra-math-accent" t={`u_n = ${uExpr.replace(/x/g, "x_n").replace(/y/g, "y_n")} = ${num(other)}`}/>
      </>}
      {imposibles > 0 && <p className="ra-warn-text">⚠ {imposibles.toLocaleString()} muestras no tienen solución real con estos valores (raíz de un número negativo): se usó 0.</p>}
    </Step>

    <Step n="7" title="Paso 6: juntar las dos partes y recuperar el audio">
      <p>Con las dos partes se forma <Tex t={"w_n = u_n + i\\,v_n = f(z_n)"}/> y se invierte <Tex t={"f"}/>. Es la fórmula general de segundo grado,
        tomando la raíz del semiplano superior (<Tex t={"\\Im z > 0"}/>):</p>
      <Tex block t={`z_n = \\frac{-b + \\sqrt{b^2 + 4a(w_n - iC)}}{2a} = ${num(zr)} ${zi < 0 ? "-" : "+"} ${num(Math.abs(zi))}\\,i`}/>
      <p>La parte imaginaria coincide con la altura de la clave (<Tex t={`y_n = ${num(y)}`}/>) y la canción es la parte real con el signo de la clave:</p>
      <Tex block className="ra-math-accent" t={`s_n = \\sigma_n\\,\\Re(z_n) = (${sigma > 0 ? "+1" : "-1"})(${num(zr)}) = ${num(song)}`}/>
      <div className="ra-note">
        <b>¿Por qué u y v solas no suenan como la canción?</b> En <Tex t={`u = ${uExpr}`}/> el término <Tex t={"bx = b\\,\\sigma_n s_n"}/> cambia de
        signo al azar en cada muestra (suena a ruido) y <Tex t={"-ay^2"}/> es ruido fuerte. En <Tex t={`v = ${vFull}`}/> pasa lo mismo con
        <Tex t={"2axy"}/> y <Tex t={"by"}/>. Solo al juntar <Tex t={"u + iv"}/> e invertir <Tex t={"f"}/> se cancela el ruido y aparece la canción.
      </div>
    </Step>

    <Step n="8" title="Efecto de modificar la función">
      <div className="ra-check-card ra-num-grid">
        <span>Función del archivo</span><b><Tex t={`f(z) = ${poly([[fileFn.a, "z^2"], [fileFn.b, "z"]])}${iTerm(fileFn.C)}`}/></b>
        <span>Función usada</span><b><Tex t={`f(z) = ${fz}`}/></b>
        <span>Diferencia con el audio correcto</span><b className={difference < 1e-4 ? "ra-ok" : "ra-bad"}>{fmt(difference * 100, 3)} %</b>
      </div>
      <ul className="ra-effects">
        <li>Con la función del archivo la recuperación es exacta.</li>
        {role === "u"
          ? <><li><b>a</b> o <b>b</b> distintos: al despejar <Tex t={"x_n"}/> queda un residuo de <Tex t={"y_n^2"}/>, que es ruido; el audio se distorsiona y se llena de ruido.</li>
              <li><b>C</b> no cambia el audio: al calcular <Tex t={"v_n"}/> se suma <Tex t={"C"}/> y al invertir <Tex t={"f"}/> se resta el mismo <Tex t={"C"}/>.</li></>
          : <><li><b>C</b> distinto: <Tex t={"x_n"}/> recibe un error <Tex t={"\\Delta C / (2a\\,y_n)"}/> que cambia en cada muestra, así que se oye ruido.</li>
              <li><b>a</b> distinto: el audio sale con otro volumen (se multiplica por <Tex t={"a_{\\text{archivo}}/a"}/>).</li>
              <li><b>b</b> distinto: aparece <Tex t={"\\Delta b/(2a)"}/> multiplicado por el signo aleatorio <Tex t={"\\sigma_n"}/>, que también suena a ruido.</li></>}
      </ul>
    </Step>
  </>;
}

/* ---------------------------------------------------------------------
   Aplicación
   --------------------------------------------------------------------- */
export default function App() {
  const [tab, setTab] = useState("encode");
  const [help, setHelp] = useState(false);
  const [source, setSource] = useState(null);
  const [encodeFn, setEncodeFn] = useState(DEFAULT_FN);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 90000) + 10000);
  const [encoded, setEncoded] = useState(null);
  const [recoveryFile, setRecoveryFile] = useState(null);
  const [recoverFn, setRecoverFn] = useState(DEFAULT_FN);
  const [recovery, setRecovery] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [player, setPlayer] = useState({ title: "Reproductor listo", url: "" });
  const [dragging, setDragging] = useState(false);
  const sourceInput = useRef(null);
  const recoveryInput = useRef(null);
  const playerRef = useRef(null);

  useEffect(() => () => { if (player.url) URL.revokeObjectURL(player.url); }, [player.url]);

  const play = (samples, rate, title) => {
    const url = URL.createObjectURL(previewWav(samples, rate));
    setPlayer({ title, url });
    setTimeout(() => playerRef.current?.play().catch(() => {}), 80);
  };

  /* ---------- Pestaña 1: codificar ---------- */
  const handleSourceFile = async file => {
    if (!file) return;
    setBusy(true); setError(""); setNotice("");
    try {
      if (!/\.(mp3|wav|mpeg|ogg|m4a|aac|flac)$/i.test(file.name) && !file.type.startsWith("audio/")) {
        throw new Error("Selecciona un archivo de audio MP3, WAV, M4A u otro formato compatible.");
      }
      const decoded = await readAudioFile(file);
      setSource({ ...decoded, name: file.name, env: envelope(decoded.samples) });
      setEncoded(null);
      setNotice(`Audio cargado: ${fmt(decoded.duration, 1)} segundos. Elige la función y pulsa “Separar en u y v”.`);
    } catch (e) { setError(e.message || "No se pudo cargar el audio."); }
    finally { setBusy(false); if (sourceInput.current) sourceInput.current.value = ""; }
  };

  const changeEncodeFn = next => {
    // b ≥ 2a garantiza que desde u se pueda despejar x sin ambigüedad.
    setEncodeFn({ ...next, b: Math.max(next.b, 2 * next.a) });
    setEncoded(null);
  };

  const separate = () => {
    if (!source) return;
    setBusy(true); setError(""); setNotice("");
    setTimeout(() => {
      try {
        const key = makeKey(seed, source.samples.length);
        const { u, v } = encode(source.samples, key, encodeFn);
        const check = combine(u, v, key, encodeFn);
        setEncoded({ u, v, check, key, fn: encodeFn, seed, sampleRate: source.sampleRate, envU: envelope(u), envV: envelope(v), envCheck: envelope(check), error: relativeDifference(check, source.samples) });
        setNotice("Separación terminada. Escucha u y v por separado (suenan a ruido) y después juntas. Descarga u.wav o v.wav para la pestaña Recuperación.");
      } catch (e) { setError(e.message || "No fue posible separar el audio."); }
      finally { setBusy(false); }
    }, 30);
  };

  const clearSource = () => {
    setSource(null); setEncoded(null); setError(""); setNotice("");
    if (sourceInput.current) sourceInput.current.value = "";
  };

  const metaFor = role => ({ role, funcion: encoded.fn, semilla: encoded.seed, yMin: Y_MIN, yMax: Y_MAX });

  /* ---------- Pestaña 2: recuperar ---------- */
  const handleRecoveryFile = async file => {
    if (!file) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const parsed = parseSimulationWav(await file.arrayBuffer());
      if (!parsed) throw new Error("Este archivo no fue generado por la simulación: le falta la clave y la función. Usa u.wav o v.wav descargados en la pestaña 01 (sin convertirlos a MP3).");
      const { meta } = parsed;
      if (meta.role !== "u" && meta.role !== "v") throw new Error("El archivo no indica si es la parte u o la parte v.");
      if (parsed.duration > MAX_SECONDS) throw new Error("El audio supera el límite permitido de 5 minutos.");
      const fileFn = { a: Number(meta.funcion?.a), b: Number(meta.funcion?.b), C: Number(meta.funcion?.C) };
      if (![fileFn.a, fileFn.b, fileFn.C].every(Number.isFinite) || fileFn.a === 0) throw new Error("La función guardada en el archivo no es válida.");
      const key = makeKey(Number(meta.semilla) >>> 0, parsed.samples.length);
      setRecoveryFile({ ...parsed, name: file.name, role: meta.role, fileFn, key, env: envelope(parsed.samples) });
      setRecoverFn(fileFn);
      setRecovery(null);
      setNotice(`Parte ${meta.role}(x, y) cargada con su clave. La otra parte se reconstruye con Cauchy-Riemann.`);
    } catch (e) { setError(e.message || "No se pudo leer el WAV."); }
    finally { setBusy(false); if (recoveryInput.current) recoveryInput.current.value = ""; }
  };

  // Recalcular al cambiar el archivo o la función (con una pequeña espera
  // para no repetir el cálculo en cada paso del control).
  useEffect(() => {
    if (!recoveryFile) return undefined;
    const timer = setTimeout(() => {
      const { samples, role, key, fileFn } = recoveryFile;
      const { other, imposibles } = recoverOther(samples, role, key, recoverFn);
      const u = role === "u" ? samples : other;
      const v = role === "u" ? other : samples;
      const song = combine(u, v, key, recoverFn);
      const difference = sameFn(recoverFn, fileFn) ? 0 : differenceWithFile(samples, role, key, fileFn, song);
      setRecovery({ other, u, v, imposibles, song, fn: recoverFn, difference, envOther: envelope(other), envSong: envelope(song) });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [recoveryFile, recoverFn]);

  const sample = useMemo(() => {
    if (!recovery || !recoveryFile) return null;
    const n = loudestIndex(recovery.song);
    const { key, samples, sampleRate } = recoveryFile;
    const { a, b, C } = recovery.fn;
    const qr = b * b + 4 * a * recovery.u[n], qi = 4 * a * (recovery.v[n] - C);
    const m = Math.hypot(qr, qi);
    let rr = Math.sqrt((m + qr) / 2), ri = Math.sign(qi || 1) * Math.sqrt(Math.max(0, (m - qr) / 2));
    if (ri / a < 0) { rr = -rr; ri = -ri; }
    return {
      n, t: n / sampleRate, y: key.y[n], sigma: key.sign[n], known: samples[n],
      x: solveX(samples[n], recoveryFile.role, key.y[n], recovery.fn).x, other: recovery.other[n],
      zr: (-b + rr) / (2 * a), zi: ri / (2 * a), song: recovery.song[n]
    };
  }, [recovery, recoveryFile]);

  const removeRecovery = () => { setRecoveryFile(null); setRecovery(null); setNotice(""); };

  const onDrop = e => { e.preventDefault(); setDragging(false); handleSourceFile(e.dataTransfer.files?.[0]); };
  const durationLabel = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  const otherRole = recoveryFile?.role === "u" ? "v" : "u";
  const fnTex = fn => `f(z) = ${poly([[fn.a, "z^2"], [fn.b, "z"]])}${iTerm(fn.C)}`;

  return <main className="ra-app">
    <header className="ra-topbar">
      <div className="ra-heading"><span className="ra-kicker">COMPLEXLAB · VARIABLE COMPLEJA Y AUDIO</span><h1>{SIMULATION_NAME}</h1><p>Esconde una canción en las partes real e imaginaria de una función analítica y recupérala con Cauchy-Riemann.</p></div>
      <div className="ra-help"><label htmlFor="ra-help-toggle">Ayuda de la simulación</label><button id="ra-help-toggle" className={help ? "active" : ""} onClick={() => setHelp(v => !v)} aria-expanded={help}>ⓘ {help ? "Ocultar ayuda" : "Mostrar ayuda"}</button></div>
    </header>

    {help && <aside className="ra-help-panel">
      <b>¿Cómo se utiliza?</b>
      <p><strong>01 · Carga de MP3:</strong> carga un audio de 5 minutos o menos, elige los valores de la función f(z) = az² + bz + iC y pulsa “Separar en u y v”. Escucha cada parte: suenan a ruido. Solo juntas suenan como la canción.</p>
      <p><strong>02 · Recuperación:</strong> carga u.wav o v.wav. El desarrollo reconstruye la otra parte con las ecuaciones de Cauchy-Riemann, junta las dos e invierte f para recuperar la canción.</p>
      <p><strong>Modificar la función:</strong> en el paso 0 del desarrollo cambia a, b o C y escucha cómo se daña el audio recuperado cuando no coinciden con los del archivo.</p>
      <p><strong>Importante:</strong> guarda u.wav y v.wav tal cual; si los conviertes a MP3 se pierden las muestras exactas y la clave ya no coincide.</p>
    </aside>}

    <nav className="ra-tabs" aria-label="Secciones de la simulación">
      <button className={tab === "encode" ? "active" : ""} onClick={() => { setTab("encode"); setError(""); }}>01 · Carga de MP3</button>
      <button className={tab === "recover" ? "active" : ""} onClick={() => { setTab("recover"); setError(""); }}>02 · Recuperación del audio</button>
    </nav>

    {(error || notice) && <div className={`ra-message ${error ? "error" : "notice"}`} role={error ? "alert" : "status"}>{error || notice}</div>}
    {busy && <div className="ra-message busy">Procesando señal de audio… no cierres esta pestaña.</div>}

    {tab === "encode" && <section className="ra-workspace">
      <div className="ra-left">
        <section className="ra-panel ra-load-panel">
          <div className="ra-section-title"><div><span className="ra-step">01</span><div><h2>Carga tu canción</h2><p>Selecciona un MP3 o arrástralo a la zona de carga.</p></div></div></div>
          {!source ? <div className={`ra-dropzone ${dragging ? "dragging" : ""}`} onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
            <span className="ra-upload-icon">♫</span><b>Arrastra y suelta tu archivo aquí</b><small>MP3, WAV, M4A · máximo 5 minutos</small>
            <button className="ra-primary" onClick={() => sourceInput.current?.click()} disabled={busy}>Seleccionar audio</button>
            <input ref={sourceInput} type="file" accept="audio/*,.mp3,.wav" hidden onChange={e => handleSourceFile(e.target.files?.[0])}/>
          </div> : <div className="ra-loaded-file">
            <div className="ra-file-symbol">♫</div><div className="ra-file-info"><b>{source.name}</b><small>{durationLabel(source.duration)} · {source.sampleRate.toLocaleString()} Hz · mono</small></div>
            <button className="ra-icon-button" title="Eliminar audio y cargar otro" onClick={clearSource}>✕</button>
            <Waveform env={source.env}/>
            <div className="ra-file-actions"><button className="ra-primary" onClick={separate} disabled={busy}>{busy ? "Procesando…" : "Separar en u y v"}</button><button className="ra-secondary" onClick={() => play(source.samples, source.sampleRate, "Audio original")}>▶ Escuchar original</button><button className="ra-text-button" onClick={clearSource}>Eliminar y cambiar archivo</button></div>
          </div>}
        </section>
        <section className="ra-panel ra-info-panel ra-scroll-panel">
          <h3>Función analítica que esconde la canción</h3>
          <Tex block t={fnTex(encodeFn)}/>
          <Tex block t={`u = ${poly([[encodeFn.a, "x^2"], [-encodeFn.a, "y^2"], [encodeFn.b, "x"]])}, \\qquad v = ${poly([[2 * encodeFn.a, "xy"], [encodeFn.b, "y"], [encodeFn.C, ""]])}`}/>
          <FunctionControls fn={encodeFn} onChange={changeEncodeFn}/>
          <label className="ra-control ra-seed"><span>Clave (semilla)<b>{seed}</b></span><span className="ra-seed-row"><input type="number" min="1" max="4294967295" value={seed} onChange={e => { setSeed(Math.max(1, Math.floor(Number(e.target.value) || 1))); setEncoded(null); }}/><button className="ra-secondary" onClick={() => { setSeed(Math.floor(Math.random() * 90000) + 10000); setEncoded(null); }}>Nueva clave</button></span></label>
          <div className="ra-note">Cada muestra <Tex t={"s_n"}/> se coloca en <Tex t={"z_n = \\sigma_n s_n + i\\,y_n"}/> (la clave da <Tex t={"y_n"}/> y el signo <Tex t={"\\sigma_n"}/>) y se guardan <Tex t={"u_n = \\Re f(z_n)"}/> y <Tex t={"v_n = \\Im f(z_n)"}/>. Se mantiene <Tex t={"b \\ge 2a"}/> para que desde <Tex t={"u"}/> se pueda despejar <Tex t={"x"}/> sin ambigüedad.</div>
        </section>
      </div>

      <div className="ra-right">
        <section className="ra-panel ra-results-panel">
          <div className="ra-section-title"><div><span className="ra-step">02</span><div><h2>Partes obtenidas</h2><p>Escúchalas por separado y después juntas.</p></div></div></div>
          {!encoded ? <div className="ra-empty"><span>∿</span><b>Esperando la separación</b><small>Al procesar la canción aparecerán aquí u, v y sus archivos WAV.</small></div> : <div className="ra-scroll">
            <div className="ra-function-card"><small>FUNCIÓN USADA</small><Tex block t={fnTex(encoded.fn)}/><p>Clave: {encoded.seed} · u = Re f(z), v = Im f(z)</p></div>
            <article className="ra-component-card"><div className="ra-component-heading"><div><b>u · Parte real</b><small>Sola suena a ruido</small></div><button onClick={() => downloadWav(encoded.u, encoded.sampleRate, "u_componente.wav", metaFor("u"))}>↓ Descargar u.wav</button></div><Waveform env={encoded.envU} color="#67a8ff"/><button className="ra-play-button" onClick={() => play(encoded.u, encoded.sampleRate, "Parte real u (sola)")}>▶ Escuchar solo u</button></article>
            <article className="ra-component-card"><div className="ra-component-heading"><div><b>v · Parte imaginaria</b><small>Sola suena a ruido</small></div><button onClick={() => downloadWav(encoded.v, encoded.sampleRate, "v_componente.wav", metaFor("v"))}>↓ Descargar v.wav</button></div><Waveform env={encoded.envV} color="#b49aff"/><button className="ra-play-button" onClick={() => play(encoded.v, encoded.sampleRate, "Parte imaginaria v (sola)")}>▶ Escuchar solo v</button></article>
            <article className="ra-audio-result ra-original-result"><b>u + iv juntas → canción</b><Waveform env={encoded.envCheck} color="#62d8ca"/><button className="ra-primary" onClick={() => play(encoded.check, encoded.sampleRate, "u + iv juntas (canción)")}>▶ Escuchar u y v juntas</button><small>Se invierte f con las dos partes: s = σ · Re(z). Diferencia con el original: {fmt(encoded.error * 100, 4)} %</small></article>
          </div>}
        </section>
      </div>
    </section>}

    {tab === "recover" && <section className="ra-workspace">
      <div className="ra-left">
        <section className="ra-panel ra-load-panel ra-load-compact">
          <div className="ra-section-title"><div><span className="ra-step">01</span><div><h2>Cargar una parte (WAV)</h2><p>No necesitas haber utilizado la pestaña anterior.</p></div></div></div>
          {!recoveryFile ? <div className="ra-dropzone ra-compact-drop">
            <span className="ra-upload-icon">♫</span><b>Selecciona u.wav o v.wav</b><small>El archivo trae la función y la clave.</small>
            <button className="ra-primary" onClick={() => recoveryInput.current?.click()} disabled={busy}>Seleccionar archivo WAV</button>
          </div> : <div className="ra-loaded-summary">
            <b>Archivo listo: {recoveryFile.name}</b>
            <small>{durationLabel(recoveryFile.duration)} · {recoveryFile.sampleRate.toLocaleString()} Hz · parte {recoveryFile.role}(x, y) · clave {recoveryFile.meta.semilla}</small>
            <button className="ra-secondary" onClick={() => recoveryInput.current?.click()} disabled={busy}>Cambiar archivo</button>
            <button className="ra-text-button" onClick={removeRecovery}>Quitar archivo</button>
          </div>}
          <input ref={recoveryInput} type="file" accept=".wav,audio/wav" hidden onChange={e => handleRecoveryFile(e.target.files?.[0])}/>
        </section>

        <section className="ra-panel ra-recovered-panel">
          <div className="ra-section-title"><div><span className="ra-step">02</span><div><h2>Resultado de la recuperación</h2><p>Se recalcula al cambiar los valores de la función.</p></div></div></div>
          {!recovery ? <div className="ra-empty"><span>↗</span><b>{recoveryFile ? "Calculando…" : "Aún no hay una parte cargada"}</b><small>Carga u.wav o v.wav para reconstruir la otra parte y la canción.</small></div> : <div className="ra-scroll">
            <article className="ra-audio-result"><b>Parte cargada · {recoveryFile.role} (sola suena a ruido)</b><Waveform env={recoveryFile.env} color="#69a8ff"/><button className="ra-play-button" onClick={() => play(recoveryFile.samples, recoveryFile.sampleRate, `Parte ${recoveryFile.role} (sola)`)}>▶ Escuchar parte cargada</button></article>
            <article className="ra-audio-result"><b>Parte reconstruida con Cauchy-Riemann · {otherRole}</b><Waveform env={recovery.envOther} color="#b49aff"/><button className="ra-play-button" onClick={() => play(recovery.other, recoveryFile.sampleRate, `Parte ${otherRole} reconstruida`)}>▶ Escuchar parte reconstruida</button></article>
            <article className="ra-audio-result ra-original-result"><b>Canción recuperada · u + iv juntas</b><Waveform env={recovery.envSong} color="#62d8ca"/>
              <div className="ra-file-actions"><button className="ra-primary" onClick={() => play(recovery.song, recoveryFile.sampleRate, "Canción recuperada")}>▶ Escuchar canción recuperada</button><button className="ra-download-button" onClick={() => downloadWav(recovery.song, recoveryFile.sampleRate, "cancion_recuperada.wav", { role: "cancion" })}>↓ Descargar</button></div>
              <small className={recovery.difference < 1e-4 ? "ra-ok" : "ra-bad"}>{recovery.difference >= 1e-4
                ? `⚠ La función no coincide con la del archivo: ${fmt(recovery.difference * 100, 2)} % de diferencia con la canción.`
                : sameFn(recovery.fn, recoveryFile.fileFn)
                  ? "✓ La función coincide con la del archivo: recuperación exacta."
                  : "✓ La función cambió, pero el audio no: este cambio no afecta al partir de esta parte."}</small></article>
          </div>}
        </section>
      </div>

      <div className="ra-right ra-development-column">
        <section className="ra-panel ra-development" aria-label="Desarrollo matemático">
          <div className="ra-development-heading"><div><span className="ra-step">03</span><div><h2>Desarrollo matemático</h2><p>Recuperar la parte que falta con Cauchy-Riemann e integración parcial.</p></div></div></div>
          {!recoveryFile ? <div className="ra-empty"><span>∫</span><b>Desarrollo pendiente</b><small>Cuando cargues el WAV aparecerán aquí la ecuación de Laplace, la integración de Cauchy-Riemann y la recuperación del audio.</small></div> : <>
            <Step n="0" title="Valores de la función (puedes modificarlos)">
              <p>El archivo trae la función con la que se codificó. Cambia los valores y escucha cómo afecta a la canción recuperada.</p>
              <FunctionControls fn={recoverFn} onChange={setRecoverFn} reference={recoveryFile.fileFn}/>
              <Tex block t={fnTex(recoverFn)}/>
              <button className="ra-text-button" onClick={() => setRecoverFn(recoveryFile.fileFn)}>Restablecer los valores del archivo</button>
            </Step>
            {recovery && sample
              ? <Development role={recoveryFile.role} fn={recovery.fn} fileFn={recoveryFile.fileFn} sample={sample} difference={recovery.difference} imposibles={recovery.imposibles}/>
              : <div className="ra-empty"><span>…</span><b>Calculando</b></div>}
          </>}
        </section>
      </div>
    </section>}

    <footer className="ra-footer">COMPLEXLAB · FUNCIONES ANALÍTICAS · CAUCHY-RIEMANN · ARMÓNICA CONJUGADA</footer>
    <div className="ra-player-dock"><div className="ra-player-label"><span className="ra-player-dot"/><div><b>REPRODUCTOR</b><small>{player.title}</small></div></div><audio ref={playerRef} src={player.url || undefined} controls preload="none"/><span className="ra-player-tip">Compara cada parte con la canción</span></div>
  </main>;
}
