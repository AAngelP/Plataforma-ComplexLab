import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "./App.css";

/* =====================================================================
   Teorema de De Moivre aplicado a la rotación en videojuegos
   ---------------------------------------------------------------------
   Cada punto de un sprite es un número complejo p = x + iy.
   Girar un ángulo θ alrededor del pivote c es multiplicar:

       p' = c + q·(p − c),     q = cos θ + i sen θ = e^{iθ}

   Si el objeto gira θ en cada frame, después de n frames:

       qⁿ = (cos θ + i sen θ)ⁿ = cos nθ + i sen nθ      (De Moivre)

   Con un factor de escala r por frame: (r e^{iθ})ⁿ = rⁿ e^{inθ}.
   Las raíces n-ésimas de la unidad dan m direcciones igualmente
   espaciadas (ráfagas de disparo).
   ===================================================================== */

const TUTORIAL_KEY = "complexlab-demoivre-tutorial-visto";
const FPS = 30;                 // frames del juego por segundo en la animación
const DEG = Math.PI / 180;
const DRIFT_FRAMES = 20000;     // frames simulados para el estudio de precisión

const PRESETS = [
  { id: "lento", name: "Giro lento 1°", theta: 1, r: 1, hint: "Una vuelta completa cada 360 frames" },
  { id: "torreta", name: "Torreta 6°", theta: 6, r: 1, hint: "Una vuelta cada 60 frames (2 s a 30 fps)" },
  { id: "horario", name: "Horario −3°", theta: -3, r: 1, hint: "Ángulo negativo: giro en sentido de las manecillas" },
  { id: "zoom", name: "Espiral (zoom)", theta: 5, r: 1.01, hint: "Gira y crece 1 % por frame: rⁿ" },
  { id: "agujero", name: "Agujero negro", theta: 8, r: 0.985, hint: "Gira y se encoge 1.5 % por frame" }
];

/* Nave (coordenadas locales, la punta mira hacia +x) y pivote en el mundo. */
const PIVOT = { re: -2.4, im: 0 };
const SHIP = [{ re: 1.3, im: 0 }, { re: -0.85, im: 0.75 }, { re: -0.45, im: 0 }, { re: -0.85, im: -0.75 }];
const VERTEX_NAMES = ["P₁ (punta)", "P₂ (ala izq.)", "P₃ (cola)", "P₄ (ala der.)"];
const DRONE_OFFSET = { re: 3.6, im: 0 };

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const fmt = (n, d = 4) => (Number.isFinite(n) ? n.toFixed(d) : "—");

/* ---------------------------------------------------------------------
   Aritmética compleja
   --------------------------------------------------------------------- */
const cx = (re, im = 0) => ({ re, im });
const cadd = (a, b) => cx(a.re + b.re, a.im + b.im);
const csub = (a, b) => cx(a.re - b.re, a.im - b.im);
const cmul = (a, b) => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const cabs = a => Math.hypot(a.re, a.im);
const carg = a => Math.atan2(a.im, a.re);
const cscale = (a, k) => cx(a.re * k, a.im * k);
const polar = (r, a) => cx(r * Math.cos(a), r * Math.sin(a));
const rotor = (thetaDeg, r = 1) => polar(r, thetaDeg * DEG);
/* De Moivre: (r(cos θ + i sen θ))ⁿ = rⁿ(cos nθ + i sen nθ) */
const demoivre = (thetaDeg, r, n) => polar(r ** n, n * thetaDeg * DEG);
const rotateAbout = (c, q, p) => cadd(c, cmul(q, csub(p, c)));
const shipWorld = v => cadd(PIVOT, v);
const wrapDeg = a => { const w = ((a % 360) + 540) % 360 - 180; return w === -180 ? 180 : w; };   // (−180°, 180°]
const norm360 = a => ((a % 360) + 360) % 360;
/* Ángulo para dibujar el arco: conserva el sentido de giro y lo reduce a una vuelta. */
const arcAngle = a => (a >= 0 ? norm360(a) : -norm360(-a));

/* Multiplicación repetida en doble precisión: qⁿ = q·q·…·q */
function repeatedPower(q, n) { let z = cx(1, 0); for (let k = 0; k < n; k++) z = cmul(z, q); return z; }

/* ---------------------------------------------------------------------
   Precisión: un motor de juego guarda la orientación en float32.
   Comparamos acumular q frame a frame contra calcular cos nθ, sen nθ.
   --------------------------------------------------------------------- */
function float32Drift(thetaDeg, N = DRIFT_FRAMES, every = 100) {
  const f = Math.fround;
  const qr = f(Math.cos(thetaDeg * DEG)), qi = f(Math.sin(thetaDeg * DEG));
  let a = 1, b = 0, a2 = 1, b2 = 0;
  const pts = [];
  const err = (re, im, k) => ({ mod: Math.abs(Math.hypot(re, im) - 1), ang: Math.abs(wrapDeg(Math.atan2(im, re) / DEG - k * thetaDeg)) });
  let last = null;
  for (let k = 1; k <= N; k++) {
    const na = f(f(a * qr) - f(b * qi)), nb = f(f(a * qi) + f(b * qr)); a = na; b = nb;
    const ma = f(f(a2 * qr) - f(b2 * qi)), mb = f(f(a2 * qi) + f(b2 * qr));
    const m = f(Math.hypot(ma, mb)); a2 = f(ma / m); b2 = f(mb / m);
    if (k % every === 0 || k === N) {
      const ang = f(norm360(k * thetaDeg) * DEG);   // De Moivre: se guarda n (entero) y se reduce nθ módulo 360°
      const dr = f(Math.cos(ang)), di = f(Math.sin(ang));
      last = { k, iter: err(a, b, k), renorm: err(a2, b2, k), direct: err(dr, di, k) };
      pts.push(last);
    }
  }
  return { pts, last };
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
  pm: "±", in: "∈", ldots: "…", cdots: "⋯", equiv: "≡", mid: "|", "|": "‖", implies: "⟹", longleftrightarrow: "⟷", mapsto: "↦", circ: "°"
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
   Escenario del juego: nave que gira sobre su pivote, dron en órbita
   y ráfagas de disparo
   --------------------------------------------------------------------- */
const STARS = Array.from({ length: 70 }, (_, k) => {
  const a = Math.sin(k * 12.9898) * 43758.5453, b = Math.sin(k * 78.233) * 12543.123;
  return [(a - Math.floor(a)) * 720, (b - Math.floor(b)) * 420, k % 5 === 0 ? 1.6 : 0.9];
});

function Arena({ thetaDeg, r, n, bullets, now, onStep, onFire, showTrail }) {
  const W = 720, H = 420, S = 44;
  const X = z => W / 2 + z.re * S, Y = z => H / 2 - z.im * S;
  const P = z => `${X(z)},${Y(z)}`;
  const qn = demoivre(thetaDeg, r, n);
  const ship = SHIP.map(v => rotateAbout(PIVOT, qn, shipWorld(v)));
  const drone = rotateAbout(PIVOT, qn, cadd(PIVOT, DRONE_OFFSET));
  const total = n * thetaDeg;
  const shown = arcAngle(total);
  const arcR = 1.9 * S;
  const arcEnd = polar(1, shown * DEG);
  const trailFrom = Math.max(0, n - 90);
  const trail = showTrail ? Array.from({ length: n - trailFrom + 1 }, (_, i) => rotateAbout(PIVOT, demoivre(thetaDeg, r, trailFrom + i), shipWorld(SHIP[0]))) : [];
  const orbitR = cabs(DRONE_OFFSET) * r ** n * S;

  const key = e => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); onStep(1); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); onStep(-1); }
    else if (e.key === " " || e.key === "Enter") { e.preventDefault(); onFire(); }
  };

  return <svg viewBox={`0 0 ${W} ${H}`} className="arena" tabIndex={0} onKeyDown={key} role="application"
    aria-label={`Escenario del juego. Frame ${n}, ángulo total ${fmt(total, 1)} grados. Flechas: avanzar o retroceder un frame. Espacio: ráfaga.`}>
    <rect x="0" y="0" width={W} height={H} className="space"/>
    {STARS.map(([x, y, s], k) => <circle key={k} cx={x} cy={y} r={s} className="star"/>)}
    <line x1="0" x2={W} y1={Y(PIVOT)} y2={Y(PIVOT)} className="axis-faint"/>
    <line x1={X(PIVOT)} x2={X(PIVOT)} y1="0" y2={H} className="axis-faint"/>

    {/* órbita del dron */}
    <circle cx={X(PIVOT)} cy={Y(PIVOT)} r={orbitR} className="orbit"/>

    {/* arco del ángulo acumulado nθ */}
    {Math.abs(shown) > 0.01 && <path className="angle-arc" d={`M ${X(PIVOT) + arcR} ${Y(PIVOT)} A ${arcR} ${arcR} 0 ${Math.abs(shown) > 180 ? 1 : 0} ${shown >= 0 ? 0 : 1} ${X(PIVOT) + arcR * arcEnd.re} ${Y(PIVOT) - arcR * arcEnd.im}`}/>}
    <text x={X(PIVOT) + arcR + 6} y={Y(PIVOT) - 6} className="a-label">nθ = {fmt(total, 1)}°</text>

    {/* estela de la punta */}
    {trail.map((p, k) => <circle key={k} cx={X(p)} cy={Y(p)} r="2.2" className="trail" style={{ opacity: 0.12 + 0.6 * k / Math.max(1, trail.length - 1) }}/>)}

    {/* balas */}
    {bullets.map(b => {
      const age = (now - b.t0) / 1000;
      return b.dirs.map((d, k) => { const p = cadd(PIVOT, cscale(d, 1.5 + 7.5 * age)); return <circle key={`${b.id}-${k}`} cx={X(p)} cy={Y(p)} r="4" className="bullet"/>; });
    })}

    {/* dirección de la nave */}
    <line x1={X(PIVOT)} y1={Y(PIVOT)} x2={X(rotateAbout(PIVOT, qn, cadd(PIVOT, cx(2.4, 0))))} y2={Y(rotateAbout(PIVOT, qn, cadd(PIVOT, cx(2.4, 0))))} className="heading"/>

    {/* nave */}
    <polygon points={ship.map(P).join(" ")} className="ship"/>
    <circle cx={X(ship[0])} cy={Y(ship[0])} r="4.5" className="nose"/>
    <text x={X(ship[0]) + 8} y={Y(ship[0]) - 8} className="v-label">P₁</text>
    <circle cx={X(PIVOT)} cy={Y(PIVOT)} r="3.5" className="pivot"/>
    <text x={X(PIVOT) - 28} y={Y(PIVOT) + 50} className="v-label">pivote c</text>

    {/* dron */}
    <g transform={`translate(${X(drone)} ${Y(drone)}) rotate(${-total})`}>
      <rect x="-11" y="-11" width="22" height="22" rx="5" className="drone"/>
      <line x1="0" y1="0" x2="15" y2="0" className="drone-eye"/>
    </g>
    <text x={X(drone) + 15} y={Y(drone) - 14} className="v-label">dron</text>

    <text x="14" y="24" className="hud">FRAME {n}</text>
    <text x="14" y="44" className="hud-small">q = cos {fmt(thetaDeg, 1)}° + i sen {fmt(thetaDeg, 1)}°{r !== 1 ? ` (r = ${fmt(r, 3)})` : ""}</text>
    <text x="14" y="62" className="hud-small">qⁿ = {ctext(qn, 4)}</text>
    <text x={W - 14} y={H - 14} className="hud-small" textAnchor="end">← → un frame · espacio: ráfaga</text>
  </svg>;
}

/* ---------------------------------------------------------------------
   Plano complejo: potencias qᵏ y raíces de la unidad
   --------------------------------------------------------------------- */
function ComplexPlane({ thetaDeg, r, n, m, showRoots, onTheta }) {
  const W = 520, H = 440;
  const dragging = useRef(false);
  const maxMod = Math.max(1, r ** n);
  const S = (Math.min(W, H) / 2 - 34) / (maxMod * 1.08);
  const X = z => W / 2 + z.re * S, Y = z => H / 2 - z.im * S;
  const step = Math.max(1, Math.ceil(n / 140));
  const ks = []; for (let k = 0; k <= n; k += step) ks.push(k); if (ks[ks.length - 1] !== n) ks.push(n);
  const pts = ks.map(k => demoivre(thetaDeg, r, k));
  const q = rotor(thetaDeg, r), qn = demoivre(thetaDeg, r, n);
  const qnUnit = polar(1, n * thetaDeg * DEG);
  const roots = Array.from({ length: m }, (_, k) => cmul(qnUnit, polar(1, 2 * Math.PI * k / m)));
  const small = 0.32 * S, big = 0.52 * S * Math.max(1, Math.min(maxMod, 1.6));
  const arc = (rad, a) => { const e = polar(1, a * DEG); const sweep = a >= 0 ? 0 : 1; const large = Math.abs(a) > 180 ? 1 : 0; return `M ${W / 2 + rad} ${H / 2} A ${rad} ${rad} 0 ${large} ${sweep} ${W / 2 + rad * e.re} ${H / 2 - rad * e.im}`; };
  const totalShown = arcAngle(n * thetaDeg);

  const fromPointer = e => {
    const b = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - b.left) * W / b.width, py = (e.clientY - b.top) * H / b.height;
    const a = Math.atan2(-(py - H / 2), px - W / 2) / DEG;
    onTheta(clamp(Math.round(wrapDeg(a) * 2) / 2, -30, 30));
  };

  return <svg viewBox={`0 0 ${W} ${H}`} className="cplane" role="img" aria-label="Plano complejo con las potencias de q"
    onPointerDown={e => { if (e.target.dataset.handle) { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); } }}
    onPointerMove={e => dragging.current && fromPointer(e)} onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }}>
    <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="axis"/>
    <line x1={W / 2} x2={W / 2} y1="0" y2={H} className="axis"/>
    <text x={W - 26} y={H / 2 - 8} className="tick">Re</text>
    <text x={W / 2 + 8} y="16" className="tick">Im</text>
    <circle cx={W / 2} cy={H / 2} r={S} className="unit"/>
    <text x={W / 2 + S * 0.72 + 4} y={H / 2 + S * 0.72 + 14} className="tick">|z| = 1</text>

    {showRoots && <>
      <polygon points={roots.map(z => `${X(z)},${Y(z)}`).join(" ")} className="roots-poly"/>
      {roots.map((z, k) => <g key={k}><line x1={W / 2} y1={H / 2} x2={X(z)} y2={Y(z)} className="root-ray"/><circle cx={X(z)} cy={Y(z)} r="5" className="root"/>
        {k > 0 && <text x={X(cscale(z, 1.13)) - 8} y={Y(cscale(z, 1.13)) + 4} className="root-label">{`d${k < 10 ? "₀₁₂₃₄₅₆₇₈₉"[k] : k}`}</text>}</g>)}
    </>}

    <polyline points={pts.map(z => `${X(z)},${Y(z)}`).join(" ")} className="power-path"/>
    {pts.map((z, i) => <circle key={i} cx={X(z)} cy={Y(z)} r={i === pts.length - 1 ? 0 : 2.6} className="power-dot"/>)}

    <path d={arc(small, thetaDeg)} className="arc-theta"/>
    {n > 1 && <path d={arc(big, totalShown)} className="arc-total"/>}

    <line x1={W / 2} y1={H / 2} x2={X(q)} y2={Y(q)} className="vec-q"/>
    <line x1={W / 2} y1={H / 2} x2={X(qn)} y2={Y(qn)} className="vec-qn"/>
    <circle cx={X(qn)} cy={Y(qn)} r="6" className="qn-dot"/>
    <text x={X(qn) > W - 170 ? X(qn) - 9 : X(qn) + 9} y={Y(qn) - 9} textAnchor={X(qn) > W - 170 ? "end" : "start"} className="qn-label">qⁿ (n = {n}){showRoots ? " · d₀" : ""}</text>
    <circle cx={X(q)} cy={Y(q)} r="9" className="q-handle" data-handle="1"/>
    <text x={X(q) + 11} y={Y(q) + 18} className="q-label">q</text>
  </svg>;
}

/* ---------------------------------------------------------------------
   Gráfica de error acumulado (escala logarítmica)
   --------------------------------------------------------------------- */
function DriftChart({ data, field }) {
  const W = 560, H = 250, pad = { l: 58, r: 14, t: 14, b: 34 };
  const lo = -9, hi = field === "mod" ? -2 : 1;
  const X = k => pad.l + k / DRIFT_FRAMES * (W - pad.l - pad.r);
  const Y = v => { const l = clamp(Math.log10(Math.max(v, 10 ** lo)), lo, hi); return pad.t + (hi - l) / (hi - lo) * (H - pad.t - pad.b); };
  const path = key => data.pts.map((p, i) => `${i ? "L" : "M"} ${X(p.k).toFixed(1)} ${Y(p[key][field]).toFixed(1)}`).join(" ");
  const series = [["iter", "Multiplicar q cada frame (float32)", "#fb7aa0"], ["renorm", "Multiplicar y renormalizar |z| = 1", "#ffd166"], ["direct", "De Moivre: cos nθ + i sen nθ", "#70d9d0"]];
  return <div className="plot-wrap">
    <svg viewBox={`0 0 ${W} ${H}`} className="plot" role="img" aria-label="Error acumulado contra número de frames">
      {Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map(e => <g key={e}><line x1={pad.l} x2={W - pad.r} y1={Y(10 ** e)} y2={Y(10 ** e)} className="grid"/><text x={pad.l - 6} y={Y(10 ** e) + 4} className="tick" textAnchor="end">1e{e}</text></g>)}
      {[0, 5000, 10000, 15000, 20000].map(k => <text key={k} x={X(k)} y={H - 12} className="tick" textAnchor="middle">{k}</text>)}
      {series.map(([k, , c]) => <path key={k} d={path(k)} className="series" style={{ stroke: c }}/>)}
    </svg>
    <div className="plot-legend">{series.map(([k, label, c]) => <span key={k}><i className="swatch" style={{ background: c }}/>{label}</span>)}</div>
  </div>;
}

/* ---------------------------------------------------------------------
   Guía, ayuda y ruta del proceso
   --------------------------------------------------------------------- */
const TOUR_STEPS = [
  { tab: null, target: null, title: "De Moivre y la rotación en videojuegos", body: "Los motores de juego giran sprites, cámaras y torretas multiplicando por números complejos de módulo 1. Aquí verás por qué girar n frames es elevar a la n, y cómo lo resuelve De Moivre.", detail: "La guía cambia de pestaña sola y resalta cada control. Puedes saltarla y volver a abrirla con «Ver guía».", intro: true },
  { tab: null, target: "process", title: "Ruta del proceso", body: "Vértice como complejo → rotor q = cos θ + i sen θ → qⁿ por De Moivre → posición en pantalla → ráfaga con raíces de la unidad.", detail: "Haz clic en una etapa para ver su desarrollo." },
  { tab: "juego", target: "arena", title: "El escenario", body: "La nave gira θ grados en cada frame alrededor de su pivote c. El dron orbita con la misma rotación. El arco amarillo es el ángulo acumulado nθ.", detail: "Haz clic en el escenario y usa ← → para avanzar frame por frame; espacio dispara una ráfaga." },
  { tab: "juego", target: "controls", title: "Controles de rotación", body: "θ es el giro por frame y r el factor de escala por frame. Los ejemplos muestran una torreta, un giro horario y espirales de zoom.", detail: "Con r ≠ 1 el tamaño cambia como rⁿ: también lo predice De Moivre." },
  { tab: "juego", target: "frames", title: "Frames", body: "Reproduce a 30 frames por segundo o mueve el contador n. La posición se calcula directamente con qⁿ, sin repetir n multiplicaciones.", detail: "Ráfaga: elige cuántas balas y dispara; salen en direcciones igualmente espaciadas." },
  { tab: "plano", target: "plane", title: "Plano complejo", body: "Los puntos son q, q², q³, … qⁿ. Cada potencia suma θ al argumento y multiplica el módulo por r.", detail: "Arrastra el punto q para cambiar el ángulo por frame. Los rayos d₀, d₁, … son las direcciones de la ráfaga." },
  { tab: "plano", target: "precision", title: "Precisión en el motor", body: "Multiplicar q frame tras frame en float32 acumula error: la nave se deforma y se desvía. Con De Moivre se guarda solo el ángulo total y el error no crece.", detail: "La gráfica simula 20 000 frames (unos 11 minutos a 30 fps)." },
  { tab: "desarrollo", target: "math-steps", title: "Desarrollo matemático", body: "Siete pasos con fórmula y sustitución numérica: del vértice como complejo hasta las raíces de la unidad y la precisión.", detail: "Todo se recalcula con θ, r, n y el número de balas actuales." }
];

const HELP = {
  juego: {
    title: "¿Qué hago en esta pestaña?",
    items: [
      ["Girar", "elige el ángulo θ por frame (o un ejemplo) y pulsa ▶; también puedes mover el contador de frames."],
      ["Teclado", "haz clic en el escenario: ← → avanzan o retroceden un frame, espacio dispara una ráfaga."],
      ["Escalar", "el factor r por frame hace crecer (r > 1) o encoger (r < 1) la nave como rⁿ."],
      ["Leer", "el arco amarillo es nθ; la estela muestra por dónde pasó la punta P₁."]
    ]
  },
  plano: {
    title: "¿Qué hago en esta pestaña?",
    items: [
      ["Potencias", "cada punto es qᵏ: el argumento crece θ en cada paso y el módulo se multiplica por r."],
      ["Arrastrar q", "mueve el punto q sobre el círculo para cambiar el ángulo por frame."],
      ["Ráfaga", "los rayos d₀ … d₍ₘ₋₁₎ son las raíces m-ésimas de la unidad giradas por qⁿ."],
      ["Precisión", "compara el error de multiplicar q en cada frame contra calcular qⁿ directamente."]
    ]
  },
  desarrollo: {
    title: "¿Cómo leer el desarrollo?",
    items: [
      ["Siete pasos", "del vértice como número complejo hasta la ráfaga y la precisión numérica."],
      ["Fórmula y números", "cada paso muestra la fórmula general y debajo la sustitución con tus valores."],
      ["Cambiar valores", "vuelve a «Juego» y cambia θ, r o n: todo se recalcula."]
    ]
  }
};

function ProcessStrip({ thetaDeg, r, n, m, onGo }) {
  const q = rotor(thetaDeg, r), qn = demoivre(thetaDeg, r, n);
  const p = SHIP[1];
  const pn = rotateAbout(PIVOT, qn, shipWorld(SHIP[1]));
  const stages = [
    { id: "paso-1", label: "Vértice P₂", value: <>p − c = {ctext(p, 2)}</> },
    { id: "paso-2", label: "Rotor q", value: <>cos {fmt(thetaDeg, 1)}° + i sen {fmt(thetaDeg, 1)}°<br/>= {ctext(q, 3)}</> },
    { id: "paso-4", label: "De Moivre qⁿ", value: <>n = {n}, nθ = {fmt(n * thetaDeg, 1)}°<br/>= {ctext(qn, 3)}</> },
    { id: "paso-5", label: "Posición P₂'", value: <>c + qⁿ(p − c)<br/>= {ctext(pn, 3)}</> },
    { id: "paso-6", label: "Ráfaga", value: <>{m} balas<br/>cada {fmt(360 / m, 1)}°</> }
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
const SUB = k => String(k).split("").map(d => "₀₁₂₃₄₅₆₇₈₉"[d]).join("");

export default function App() {
  const [thetaDeg, setThetaDeg] = useState(4);
  const [r, setR] = useState(1);
  const [nRaw, setN] = useState(15);
  const [m, setM] = useState(8);
  const [playing, setPlaying] = useState(false);
  const [activeTab, setActiveTab] = useState("juego");
  const [helpOpen, setHelpOpen] = useState(true);
  const [tourIndex, setTourIndex] = useState(() => (readTutorialSeen() ? -1 : 0));
  const [bullets, setBullets] = useState([]);
  const [now, setNow] = useState(() => performance.now());
  const [showTrail, setShowTrail] = useState(true);
  const [showRoots, setShowRoots] = useState(true);
  const [errField, setErrField] = useState("mod");
  const bulletId = useRef(0);
  const pendingScroll = useRef(null);

  const maxFrames = r === 1 ? 360 : 120;
  const n = Math.min(nRaw, maxFrames);
  const q = rotor(thetaDeg, r);
  const qn = demoivre(thetaDeg, r, n);
  const qnRepeated = useMemo(() => repeatedPower(q, n), [q.re, q.im, n]);
  const total = n * thetaDeg;
  const drift = useMemo(() => float32Drift(thetaDeg), [thetaDeg]);

  /* Animación: avanza frames a 30 fps y mueve las balas. */
  const hasBullets = bullets.length > 0;
  useEffect(() => {
    if (!playing && !hasBullets) return undefined;
    let frame, last = performance.now(), acc = 0;
    const loop = t => {
      const dt = Math.min(0.1, (t - last) / 1000); last = t;
      if (playing) {
        acc += dt * FPS;
        const k = Math.floor(acc);
        if (k > 0) { acc -= k; setN(old => (Math.min(old, maxFrames) + k) % (maxFrames + 1)); }
      }
      setNow(t);
      setBullets(bs => { const keep = bs.filter(b => t - b.t0 < 1500); return keep.length === bs.length ? bs : keep; });
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing, hasBullets, maxFrames]);

  const fire = useCallback(() => {
    const qnUnit = polar(1, n * thetaDeg * DEG);
    const dirs = Array.from({ length: m }, (_, k) => cmul(qnUnit, polar(1, 2 * Math.PI * k / m)));
    const t = performance.now();
    setNow(t);
    setBullets(bs => [...bs.slice(-5), { id: bulletId.current++, t0: t, dirs }]);
  }, [n, thetaDeg, m]);
  const stepFrame = d => { setPlaying(false); setN(old => clamp(Math.min(old, maxFrames) + d, 0, maxFrames)); };
  const applyPreset = p => { setThetaDeg(p.theta); setR(p.r); setN(0); setPlaying(true); };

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

  /* Valores para el desarrollo (vértice P₂: tiene x e y distintos de cero) */
  const d = SHIP[1];
  const c = PIVOT;
  const p = shipWorld(d);
  const p1 = rotateAbout(c, q, p);
  const pn = rotateAbout(c, qn, p);
  const th = thetaDeg * DEG;
  const turns = total / 360;
  const qnUnit = polar(1, total * DEG);
  const dirs = Array.from({ length: m }, (_, k) => cmul(qnUnit, polar(1, 2 * Math.PI * k / m)));
  const dirSum = dirs.reduce(cadd, cx(0));
  const L = drift.last;

  return <main className="complex-lab">
    <header className="hero">
      <div>
        <span className="eyebrow">COMPLEXLAB · VARIABLE COMPLEJA EN VIDEOJUEGOS</span>
        <h1>Teorema de De Moivre: rotaciones en un videojuego</h1>
        <p>Girar un sprite es multiplicar por un número complejo; girarlo durante n frames es elevar a la n. De Moivre lo calcula de un solo paso.</p>
      </div>
      <div className="hero-actions">
        <button className="ghost-button" type="button" onClick={() => setTourIndex(0)}>ⓘ Ver guía</button>
        <span className="hero-chip"><span className="live-dot" style={playing ? undefined : { background: "#94a9c0", boxShadow: "none" }}/>{playing ? "Reproduciendo" : "En pausa"} · frame {n}</span>
      </div>
    </header>

    <ProcessStrip thetaDeg={thetaDeg} r={r} n={n} m={m} onGo={goToStep}/>

    <nav className="tabs" aria-label="Secciones de la simulación">
      {[["juego", "🎮", "1 · Juego"], ["plano", "◎", "2 · Plano complejo y precisión"], ["desarrollo", "∑", "3 · Desarrollo matemático"]].map(([id, icon, label]) =>
        <button key={id} type="button" className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined}><span aria-hidden="true">{icon}</span> {label}</button>)}
    </nav>

    <HelpPanel tab={activeTab} open={helpOpen} onToggle={() => setHelpOpen(o => !o)}/>

    {/* ===================== Pestaña 1 ===================== */}
    {activeTab === "juego" && <section className="game-page">
      <div className="main-column">
        <section className="panel" data-tour="arena">
          <div className="panel-heading">
            <div><span className="section-kicker">ESCENARIO · PIVOTE c = {ctext(PIVOT, 1)}</span><h2>Nave, dron y ráfagas</h2></div>
            <div className="toolbar-buttons">
              <label className="switch"><input type="checkbox" checked={showTrail} onChange={e => setShowTrail(e.target.checked)}/>Estela de P₁</label>
            </div>
          </div>
          <Arena thetaDeg={thetaDeg} r={r} n={n} bullets={bullets} now={now} onStep={stepFrame} onFire={fire} showTrail={showTrail}/>
          <div className="meters">
            <div><span>Ángulo total nθ</span><strong>{fmt(total, 1)}°</strong></div>
            <div><span>Vueltas completas</span><strong>{fmt(turns, 3)}</strong></div>
            <div><span>Escala |qⁿ| = rⁿ</span><strong>{fmt(r ** n, 4)}</strong></div>
            <div><span>qⁿ</span><strong>{ctext(qn, 4)}</strong></div>
          </div>
        </section>

        <section className="panel" data-tour="vertices">
          <span className="section-kicker">CADA VÉRTICE SE CALCULA CON EL MISMO qⁿ</span>
          <h3>Vértices de la nave en el frame {n}</h3>
          <div className="table-wrap"><table className="data-table">
            <thead><tr><th>Vértice</th><th>p − c (sin girar)</th><th>qⁿ · (p − c)</th><th>Posición p' = c + qⁿ(p − c)</th></tr></thead>
            <tbody>{SHIP.map((v, k) => <tr key={k}><td>{VERTEX_NAMES[k]}</td><td>{ctext(v, 3)}</td><td>{ctext(cmul(qn, v), 3)}</td><td>{ctext(rotateAbout(c, qn, shipWorld(v)), 3)}</td></tr>)}</tbody>
          </table></div>
          <p className="muted small-text">El dron usa la misma fórmula con p − c = {ctext(DRONE_OFFSET, 1)}: por eso gira alrededor de la nave.</p>
        </section>
      </div>

      <div className="side-column">
        <section className="panel" data-tour="controls">
          <span className="section-kicker">ROTOR POR FRAME</span>
          <h3>q = r(cos θ + i sen θ)</h3>
          <div className="chips">{PRESETS.map(pr => <button key={pr.id} type="button" className="chip" title={pr.hint} onClick={() => applyPreset(pr)}>{pr.name}</button>)}</div>
          <Slider label="Giro por frame θ" unit="°" value={thetaDeg} min={-30} max={30} step={0.5} digits={1} onChange={setThetaDeg}/>
          <Slider label="Escala por frame r" unit="" value={r} min={0.98} max={1.02} step={0.001} digits={3} onChange={v => setR(Math.abs(v - 1) < 0.0005 ? 1 : v)}/>
          <button className="ghost-button wide" type="button" onClick={() => setR(1)} disabled={r === 1}>Solo rotación (r = 1)</button>
          <div className="mini-grid">
            <div><span>θ en radianes</span><b>{fmt(th, 5)}</b></div>
            <div><span>q</span><b>{ctext(q, 5)}</b></div>
            <div><span>Frames por vuelta</span><b>{thetaDeg === 0 ? "∞" : fmt(360 / Math.abs(thetaDeg), 1)}</b></div>
            <div><span>Velocidad a 30 fps</span><b>{fmt(thetaDeg * FPS, 0)} °/s</b></div>
          </div>
        </section>

        <section className="panel" data-tour="frames">
          <span className="section-kicker">TIEMPO Y DISPARO</span>
          <h3>Frame n y ráfaga</h3>
          <div className="time-row">
            <button className="primary-button" type="button" onClick={() => setPlaying(pl => !pl)}>{playing ? "❚❚ Pausa" : "▶ Reproducir"}</button>
            <button className="ghost-button" type="button" onClick={() => { setPlaying(false); setN(0); }}>⟲ n = 0</button>
            <button className="ghost-button" type="button" onClick={() => stepFrame(-1)} aria-label="Frame anterior">−1</button>
            <button className="ghost-button" type="button" onClick={() => stepFrame(1)} aria-label="Frame siguiente">+1</button>
          </div>
          <Slider label="Frame n" unit="" value={n} min={0} max={maxFrames} step={1} digits={0} onChange={v => { setPlaying(false); setN(v); }}/>
          <Slider label="Balas por ráfaga m" unit="" value={m} min={2} max={16} step={1} digits={0} onChange={setM}/>
          <button className="primary-button wide fire" type="button" onClick={fire}>✦ Disparar ráfaga ({m} balas)</button>
          <p className="muted small-text">{r === 1 ? "El contador va de 0 a 360 frames y vuelve a empezar." : "Con r ≠ 1 el contador llega solo a 120 frames para que la nave no salga de la pantalla."} Las balas salen en las direcciones qⁿ·ωₖ, con ωₖ las raíces m-ésimas de 1.</p>
        </section>
      </div>
    </section>}

    {/* ===================== Pestaña 2 ===================== */}
    {activeTab === "plano" && <section className="plane-page">
      <section className="panel" data-tour="plane">
        <div className="panel-heading">
          <div><span className="section-kicker">PLANO COMPLEJO</span><h2>Potencias q, q², …, qⁿ</h2></div>
          <label className="switch"><input type="checkbox" checked={showRoots} onChange={e => setShowRoots(e.target.checked)}/>Direcciones de la ráfaga</label>
        </div>
        <ComplexPlane thetaDeg={thetaDeg} r={r} n={n} m={m} showRoots={showRoots} onTheta={v => { setThetaDeg(v); }}/>
        <div className="contour-sliders">
          <Slider label="θ por frame" unit="°" value={thetaDeg} min={-30} max={30} step={0.5} digits={1} onChange={setThetaDeg}/>
          <Slider label="Frame n" unit="" value={n} min={0} max={maxFrames} step={1} digits={0} onChange={v => { setPlaying(false); setN(v); }}/>
          <Slider label="Balas m" unit="" value={m} min={2} max={16} step={1} digits={0} onChange={setM}/>
        </div>
        <p className="caption">El arco pequeño es θ y el grande el ángulo acumulado nθ (reducido a una vuelta, con su sentido de giro). {r === 1 ? "Con r = 1 todas las potencias quedan sobre el círculo unitario: girar no cambia el tamaño." : r > 1 ? "Con r > 1 los puntos forman una espiral que se abre: el módulo crece como rⁿ." : "Con r < 1 la espiral se cierra hacia el origen: el módulo decrece como rⁿ."} Arrastra el punto q para cambiar el giro.</p>
      </section>

      <div className="side-column">
        <section className="panel">
          <span className="section-kicker">MISMO RESULTADO, DOS CAMINOS</span>
          <h3>Multiplicar n veces contra De Moivre</h3>
          <div className="table-wrap"><table className="data-table">
            <thead><tr><th>k</th><th>q·q·…·q (k veces)</th><th>rᵏ(cos kθ + i sen kθ)</th></tr></thead>
            <tbody>{[...new Set([1, 2, 3, n])].filter(k => k >= 1).map(k => <tr key={k}><td>{k}</td><td>{ctext(repeatedPower(q, k), 6)}</td><td>{ctext(demoivre(thetaDeg, r, k), 6)}</td></tr>)}</tbody>
          </table></div>
          <p className="muted small-text">Diferencia en k = {n} (doble precisión): {cabs(csub(qnRepeated, qn)).toExponential(2)}. Multiplicar requiere {n} productos complejos; De Moivre, un coseno y un seno.</p>
        </section>

        <section className="panel" data-tour="precision">
          <div className="panel-heading compact">
            <div><span className="section-kicker">PRECISIÓN EN UN MOTOR (float32)</span><h3>Error tras {DRIFT_FRAMES.toLocaleString("es-MX")} frames</h3></div>
            <div className="toolbar-buttons">
              <button type="button" className={`chip ${errField === "mod" ? "active" : ""}`} onClick={() => setErrField("mod")}>Error de tamaño</button>
              <button type="button" className={`chip ${errField === "ang" ? "active" : ""}`} onClick={() => setErrField("ang")}>Error de ángulo</button>
            </div>
          </div>
          <DriftChart data={drift} field={errField}/>
          <div className="mini-grid three">
            <div><span>Multiplicar cada frame</span><b className="c-pink">{errField === "mod" ? L.iter.mod.toExponential(1) : `${L.iter.ang.toExponential(1)}°`}</b></div>
            <div><span>Renormalizando</span><b className="c-gold">{errField === "mod" ? L.renorm.mod.toExponential(1) : `${L.renorm.ang.toExponential(1)}°`}</b></div>
            <div><span>De Moivre</span><b className="c-teal">{errField === "mod" ? L.direct.mod.toExponential(1) : `${L.direct.ang.toExponential(1)}°`}</b></div>
          </div>
          <p className="muted small-text">{errField === "mod" ? "Error de tamaño = | |z| − 1 |: si crece, la nave se estira o se encoge sola." : "Error de ángulo: cuánto se desvía la orientación del valor exacto nθ."} Renormalizar corrige el tamaño pero no el ángulo; guardar el ángulo total y aplicar De Moivre corrige ambos.</p>
        </section>
      </div>
    </section>}

    {/* ===================== Pestaña 3 ===================== */}
    {activeTab === "desarrollo" && <section className="math-page" data-tour="math-steps">
      <section className="panel math-intro">
        <span className="section-kicker">DEL SPRITE A LA FÓRMULA DE DE MOIVRE</span>
        <h2>La ruta completa</h2>
        <Tex block className="eq-hero" t={"p' = c + q^n\\,(p - c), \\qquad q^n = \\left(\\cos\\theta + i\\,\\sen\\theta\\right)^n = \\cos n\\theta + i\\,\\sen n\\theta"}/>
        <p>Valores actuales: <Tex t={`\\theta = ${deg(thetaDeg)},\\; r = ${nf(r, 3)},\\; n = ${n},\\; m = ${m}`}/>. Se usa el vértice <b>P₂</b> (ala izquierda) porque tiene parte real e imaginaria distintas de cero.</p>
      </section>

      <article className="panel step" id="paso-1">
        <div className="step-head"><span className="step-num">1</span><div><h3>Cada punto del sprite es un número complejo</h3><p>La pantalla se trata como el plano complejo: la coordenada x es la parte real y la y la parte imaginaria.</p></div></div>
        <Tex block t={"(x, y) \\;\\longleftrightarrow\\; p = x + iy"}/>
        <p>Para girar alrededor del centro de la nave (el pivote <Tex t={"c"}/>) se usa la posición relativa <Tex t={"p - c"}/>:</p>
        <Tex block className="eq-num" t={`c = ${cnum(c, 2)}, \\qquad p_2 = ${cnum(p, 2)}, \\qquad p_2 - c = ${cnum(d, 2)}`}/>
      </article>

      <article className="panel step" id="paso-2">
        <div className="step-head"><span className="step-num">2</span><div><h3>Girar es multiplicar por q = cos θ + i sen θ</h3><p>Al multiplicar complejos, los módulos se multiplican y los argumentos se suman. Como |q| = 1, el punto conserva su distancia y su ángulo aumenta θ.</p></div></div>
        <Tex block t={"q = \\cos\\theta + i\\,\\sen\\theta = e^{i\\theta}, \\qquad |q| = 1, \\qquad \\arg q = \\theta"}/>
        <Tex block t={"(x + iy)(\\cos\\theta + i\\,\\sen\\theta) = (x\\,\\cos\\theta - y\\,\\sen\\theta) + i\\,(x\\,\\sen\\theta + y\\,\\cos\\theta)"}/>
        <p>Es exactamente la matriz de rotación que usan los motores: <Tex t={"x' = x\\,\\cos\\theta - y\\,\\sen\\theta"}/>, <Tex t={"y' = x\\,\\sen\\theta + y\\,\\cos\\theta"}/>. Con los valores actuales:</p>
        <Tex block className="eq-num" t={`q = \\cos ${deg(thetaDeg)} + i\\,\\sen ${deg(thetaDeg)} = ${cnum(rotor(thetaDeg), 6)}${r !== 1 ? `, \\qquad r\\,q = ${cnum(q, 6)}` : ""}`}/>
        <Tex block className="eq-num" t={`(${nf(d.re)} + ${nf(d.im)}i)\\,q = (${pz(d.re)}(${nf(Math.cos(th), 5)}) - ${pz(d.im)}(${nf(Math.sin(th), 5)})) + i\\,(${pz(d.re)}(${nf(Math.sin(th), 5)}) + ${pz(d.im)}(${nf(Math.cos(th), 5)}))${r !== 1 ? "" : ` = ${cnum(cmul(rotor(thetaDeg), d), 5)}`}`}/>
      </article>

      <article className="panel step" id="paso-3">
        <div className="step-head"><span className="step-num">3</span><div><h3>Girar alrededor de un pivote</h3><p>Se traslada el pivote al origen, se gira y se regresa: tres operaciones en una fórmula.</p></div></div>
        <Tex block t={"p' = c + q\\,(p - c)"}/>
        <Tex block className="eq-num" t={`p_2' = ${cnum(c, 2)} + (${cnum(q, 5)})(${cnum(d, 2)}) = ${cnum(p1, 5)}`}/>
        <p className="check">Este es el frame 1. El dron se calcula igual con <Tex t={`p - c = ${cnum(DRONE_OFFSET, 1)}`}/>, por eso orbita alrededor de la nave.</p>
      </article>

      <article className="panel step" id="paso-4">
        <div className="step-head"><span className="step-num">4</span><div><h3>n frames: el Teorema de De Moivre</h3><p>Girar θ en cada uno de n frames es multiplicar n veces por q, es decir, elevar q a la n.</p></div></div>
        <Tex block t={"p_n' = c + \\underbrace{q \\cdot q \\cdots q}_{n}\\,(p - c) = c + q^n\\,(p - c)"}/>
        <Tex block className="eq-result" t={"\\left(\\cos\\theta + i\\,\\sen\\theta\\right)^n = \\cos n\\theta + i\\,\\sen n\\theta"}/>
        <p><b>Demostración por inducción.</b> Para n = 1 es inmediato. Si vale para k, entonces:</p>
        <Tex block t={"q^{k+1} = (\\cos k\\theta + i\\,\\sen k\\theta)(\\cos\\theta + i\\,\\sen\\theta) = (\\cos k\\theta\\,\\cos\\theta - \\sen k\\theta\\,\\sen\\theta) + i\\,(\\sen k\\theta\\,\\cos\\theta + \\cos k\\theta\\,\\sen\\theta)"}/>
        <Tex block t={"= \\cos(k+1)\\theta + i\\,\\sen(k+1)\\theta \\qquad \\text{(fórmulas del coseno y seno de una suma)}"}/>
        <p>Con los valores actuales, en lugar de {n} multiplicaciones basta un coseno y un seno:</p>
        <Tex block className="eq-num" t={`n\\theta = ${n}(${deg(thetaDeg)}) = ${deg(total)}${Math.abs(total) >= 360 || total < 0 ? ` \\equiv ${deg(norm360(total))}\\;(\\text{mód } 360^{\\circ})` : ""}`}/>
        <Tex block className="eq-num" t={`q^{${n}} = \\cos ${deg(total)} + i\\,\\sen ${deg(total)} = ${cnum(qnUnit, 6)}`}/>
        <p className="check">Comprobación: multiplicar q por sí mismo {n} veces da <Tex t={cnum(repeatedPower(rotor(thetaDeg), n), 6)}/>; la diferencia es {cabs(csub(repeatedPower(rotor(thetaDeg), n), qnUnit)).toExponential(1)}.</p>
      </article>

      <article className="panel step" id="paso-5">
        <div className="step-head"><span className="step-num">5</span><div><h3>Posición en el frame n {r !== 1 ? "con escala" : ""}</h3><p>{r !== 1 ? "Si además el sprite se escala r en cada frame, el módulo también se eleva a la n." : "Todos los vértices usan el mismo qⁿ: se calcula una vez por frame y se aplica a cada punto."}</p></div></div>
        {r !== 1 && <Tex block t={"\\left[r(\\cos\\theta + i\\,\\sen\\theta)\\right]^n = r^n\\left(\\cos n\\theta + i\\,\\sen n\\theta\\right)"}/>}
        {r !== 1 && <Tex block className="eq-num" t={`r^n = ${nf(r, 3)}^{${n}} = ${nf(r ** n, 5)}, \\qquad (r q)^{${n}} = ${cnum(qn, 6)}`}/>}
        <Tex block t={"p_n' = c + q^n\\,(p - c)"}/>
        <Tex block className="eq-result" t={`p_2' = ${cnum(c, 2)} + (${cnum(qn, 5)})(${cnum(d, 2)}) = ${cnum(pn, 5)}`}/>
        <p>La tabla de la pestaña «Juego» muestra el mismo cálculo para los cuatro vértices.</p>
      </article>

      <article className="panel step" id="paso-6">
        <div className="step-head"><span className="step-num">6</span><div><h3>Ráfaga: raíces m-ésimas de la unidad</h3><p>Para disparar m balas igualmente espaciadas se necesitan m direcciones que dividan la vuelta en partes iguales. Son las soluciones de ωᵐ = 1.</p></div></div>
        <Tex block t={"\\omega_k = \\cos\\frac{2\\pi k}{m} + i\\,\\sen\\frac{2\\pi k}{m}, \\qquad k = 0, 1, \\ldots, m - 1"}/>
        <p>Por De Moivre, <Tex t={"\\omega_k^m = \\cos 2\\pi k + i\\,\\sen 2\\pi k = 1"}/>. Se giran con la orientación actual de la nave:</p>
        <Tex block t={"d_k = q^n\\,\\omega_k = \\cos\\left(n\\theta + \\frac{360^{\\circ}k}{m}\\right) + i\\,\\sen\\left(n\\theta + \\frac{360^{\\circ}k}{m}\\right)"}/>
        <div className="root-grid">{dirs.slice(0, 8).map((z, k) => <div key={k} className="root-card"><b>d{SUB(k)}</b><Tex t={`${deg(wrapDeg(total + 360 * k / m))} \\to ${cnum(z, 3)}`}/></div>)}</div>
        {m > 8 && <p className="muted small-text">… y {m - 8} direcciones más.</p>}
        <Tex block className="eq-num" t={`\\sum_{k=0}^{${m - 1}} d_k = ${cnum(cx(Math.abs(dirSum.re) < 1e-12 ? 0 : dirSum.re, Math.abs(dirSum.im) < 1e-12 ? 0 : dirSum.im), 3)}`}/>
        <p className="check">La suma es 0: la ráfaga es simétrica y no «empuja» hacia ningún lado.</p>
      </article>

      <article className="panel step" id="paso-7">
        <div className="step-head"><span className="step-num">7</span><div><h3>¿Por qué importa en un motor de juego?</h3><p>Los motores guardan las posiciones en float32 (unos 7 dígitos). Simulamos {DRIFT_FRAMES.toLocaleString("es-MX")} frames con θ = {fmt(thetaDeg, 1)}°.</p></div></div>
        <ul className="checks">
          <li><b>Multiplicar q en cada frame</b>: tras {DRIFT_FRAMES.toLocaleString("es-MX")} frames el módulo se desvía <b>{L.iter.mod.toExponential(1)}</b> y el ángulo <b>{L.iter.ang.toExponential(1)}°</b>. El error se acumula: la nave se deforma y pierde su orientación.</li>
          <li><b>Multiplicar y renormalizar</b> (dividir entre |z| cada frame): el tamaño queda en <b>{L.renorm.mod.toExponential(1)}</b>, pero el ángulo sigue desviándose <b>{L.renorm.ang.toExponential(1)}°</b>.</li>
          <li><b>De Moivre</b>: se guarda el número de frame n (entero), se reduce nθ módulo 360° y se calcula <Tex t={"\\cos n\\theta + i\\,\\sen n\\theta"}/>. Errores de <b>{L.direct.mod.toExponential(1)}</b> y <b>{L.direct.ang.toExponential(1)}°</b>, que no crecen con n.</li>
          <li><b>Saltar a cualquier frame</b>: repeticiones, rebobinado o sincronizar jugadores en red piden la orientación del frame n sin simular los anteriores; De Moivre la da en una operación.</li>
        </ul>
      </article>
    </section>}

    <footer className="lab-footer">COMPLEXLAB · Simulación educativa del Teorema de De Moivre aplicado a rotaciones en videojuegos.</footer>

    {tourIndex >= 0 && tourIndex < TOUR_STEPS.length && <TutorialOverlay index={tourIndex} onSkip={closeTour} onNext={nextTour} onPrev={prevTour}/>}
  </main>;
}
