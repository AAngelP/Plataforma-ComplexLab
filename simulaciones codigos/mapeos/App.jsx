import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "./App.css";

/* =====================================================================
   Mapeo conformal de la Tierra
   Esfera (λ, φ) → R³ (X, Y, Z) → plano complejo z (estereográfica)
   → w = −i·ln z (logaritmo) → Mercator (x, y) = R·(u, v)
   ===================================================================== */

const GLOBE_SIZE = 720;
const GLOBE_RADIUS = 285;
const EARTH_RADIUS_KM = 6371;
const DEG = Math.PI / 180;
const MAP_LAT_LIMIT = 80;           // el mapa se corta en ±80° (Mercator crece sin límite)
const MAP_WIDTH = 1600;
const MAP_PAD = { x: 46, y: 30 };
const TUTORIAL_KEY = "complexlab-mercator-tutorial-visto";

const LAND = [
  { name: "América del Norte", points: [[-168,70],[-145,72],[-125,58],[-112,50],[-95,49],[-82,25],[-97,8],[-110,20],[-125,32],[-130,48],[-155,58]] },
  { name: "América del Sur", points: [[-81,12],[-68,8],[-50,-5],[-44,-22],[-58,-55],[-72,-40],[-78,-15]] },
  { name: "Europa", points: [[-10,72],[20,70],[42,55],[32,38],[15,35],[5,5],[-15,15],[-20,38]] },
  { name: "África", points: [[-18,35],[12,37],[42,12],[35,-35],[18,-35],[0,-5],[-15,10]] },
  { name: "Asia", points: [[30,70],[65,72],[100,58],[135,50],[160,60],[178,48],[150,35],[125,10],[105,5],[80,22],[60,8],[45,35]] },
  { name: "Australia", points: [[112,-12],[153,-10],[154,-40],[130,-44],[114,-30]] },
  { name: "Groenlandia", points: [[-52,60],[-28,58],[-35,80],[-55,82],[-64,72]] },
  { name: "Madagascar", points: [[47,-13],[51,-17],[49,-25],[44,-20]] },
  { name: "Reino Unido", points: [[-8,58],[2,58],[0,50],[-6,51]] }
];

const PLACES = [
  { name: "Ciudad de México", lon: -99.1332, lat: 19.4326 },
  { name: "Quito (ecuador)", lon: -78.4678, lat: -0.1807 },
  { name: "Londres", lon: -0.1276, lat: 51.5072 },
  { name: "Tokio", lon: 139.6917, lat: 35.6895 },
  { name: "Sídney", lon: 151.2093, lat: -33.8688 },
  { name: "Reikiavik", lon: -21.8174, lat: 64.1265 }
];

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const toRad = n => n * DEG;
const toDeg = n => n / DEG;
const fmt = (n, digits = 6) => Number.isFinite(n) ? n.toFixed(digits) : "—";
const mercatorY = phi => Math.log(Math.tan(Math.PI / 4 + phi / 2));

function normalizeLongitude(lon) {
  const value = ((lon + 180) % 360 + 360) % 360 - 180;
  return value === -180 && lon > 0 ? 180 : value;
}

/* ---------------------------------------------------------------------
   Geometría de la esfera
   --------------------------------------------------------------------- */
function geoToVector(lon, lat) {
  const l = toRad(lon), p = toRad(lat);
  return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)];
}

function vectorToGeo([x, y, z]) {
  return { lon: normalizeLongitude(toDeg(Math.atan2(y, x))), lat: toDeg(Math.asin(clamp(z, -1, 1))) };
}

/* Rumbo inicial (azimut) de la geodésica que va de «from» a «to». */
function initialBearing(from, to) {
  const p1 = toRad(from[1]), p2 = toRad(to[1]), dl = toRad(to[0] - from[0]);
  return Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl));
}

/* Punto a distancia angular δ (radianes) siguiendo el rumbo β. */
function destination([lon, lat], bearing, delta) {
  const p1 = toRad(lat), l1 = toRad(lon);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(delta) + Math.cos(p1) * Math.sin(delta) * Math.cos(bearing));
  const l2 = l1 + Math.atan2(Math.sin(bearing) * Math.sin(delta) * Math.cos(p1), Math.cos(delta) - Math.sin(p1) * Math.sin(p2));
  return [toDeg(l2), toDeg(p2)];
}

/* Puntos intermedios del arco de círculo máximo entre a y b (lados de las figuras). */
function greatCircle(a, b, steps = 16) {
  const va = geoToVector(a[0], a[1]), vb = geoToVector(b[0], b[1]);
  const dot = clamp(va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2], -1, 1);
  const omega = Math.acos(dot);
  if (omega < 1e-9) return [a, b];
  const out = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps, k1 = Math.sin((1 - t) * omega) / Math.sin(omega), k2 = Math.sin(t * omega) / Math.sin(omega);
    const g = vectorToGeo([k1 * va[0] + k2 * vb[0], k1 * va[1] + k2 * vb[1], k1 * va[2] + k2 * vb[2]]);
    out.push([g.lon, g.lat]);
  }
  return out;
}

/* Vista del globo: «view» = { lon, lat } es el punto que queda al centro.
   1) giro alrededor del eje polar Z por −lon  (el centro pasa al meridiano 0)
   2) giro alrededor del eje Y por lat        (el centro baja al ecuador)
   El observador mira desde +X: en pantalla, Y es la horizontal y Z la vertical. */
function rotateVector([x, y, z], view) {
  const L = toRad(view.lon), P = toRad(view.lat);
  const x1 = x * Math.cos(L) + y * Math.sin(L), y1 = -x * Math.sin(L) + y * Math.cos(L);
  return [x1 * Math.cos(P) + z * Math.sin(P), y1, -x1 * Math.sin(P) + z * Math.cos(P)];
}

function inverseRotateVector([x2, y2, z2], view) {
  const L = toRad(view.lon), P = toRad(view.lat);
  const x1 = x2 * Math.cos(P) - z2 * Math.sin(P), z = x2 * Math.sin(P) + z2 * Math.cos(P);
  return [x1 * Math.cos(L) - y2 * Math.sin(L), x1 * Math.sin(L) + y2 * Math.cos(L), z];
}

/* Ángulo (en grados, entre 0 y 180) en cada vértice de cada figura. */
function getAllAngles(landShapes) {
  return landShapes.flatMap(continent => continent.points.map((vertex, index) => {
    const prev = continent.points[(index - 1 + continent.points.length) % continent.points.length];
    const next = continent.points[(index + 1) % continent.points.length];
    const bearingA = initialBearing(vertex, prev), bearingB = initialBearing(vertex, next);
    let angle = Math.abs(toDeg(bearingB - bearingA)) % 360;
    if (angle > 180) angle = 360 - angle;
    return { name: continent.name, vertex, bearingA, bearingB, angle, vertexIndex: index };
  }));
}

/* ---------------------------------------------------------------------
   Transformaciones complejas
   --------------------------------------------------------------------- */
function calculateComplex(lonDegrees, latDegrees) {
  const lambda = toRad(lonDegrees), phi = toRad(latDegrees);
  const X = Math.cos(phi) * Math.cos(lambda), Y = Math.cos(phi) * Math.sin(lambda), Z = Math.sin(phi);
  const sx = X / (1 + Z), sy = Y / (1 + Z);
  const radius = Math.cos(phi) / (1 + Math.sin(phi));
  const v = -Math.log(radius);
  const stereoScale = 1 / (1 + Math.sin(phi));   // |dz| / ds en la esfera unitaria
  const derivative = 1 / radius;                  // |f'(z)| = |−i/z|
  return {
    lambda, phi, X, Y, Z, sx, sy, radius,
    real: sx, imag: sy, lnR: Math.log(radius),
    wReal: lambda, wImag: v,
    mercatorXKm: EARTH_RADIUS_KM * lambda, mercatorYKm: EARTH_RADIUS_KM * v,
    stereoScale, derivative, scale: stereoScale * derivative, areaScale: (stereoScale * derivative) ** 2
  };
}

const toZ = ([lon, lat]) => { const c = calculateComplex(lon, lat); return [c.real, c.imag]; };
const toW = ([lon, lat]) => [toRad(lon), mercatorY(toRad(lat))];

/* Ángulo entre dos direcciones del vértice, medido después de transformar
   dos puntos muy cercanos (a 10⁻⁷ rad) por cada geodésica. Es una
   comprobación numérica real, no una cuenta con la misma escala. */
function angleAfter(transform, vertex, bearingA, bearingB) {
  const d = 1e-7, p0 = transform(vertex);
  const pa = transform(destination(vertex, bearingA, d)), pb = transform(destination(vertex, bearingB, d));
  let ax = pa[0] - p0[0], bx = pb[0] - p0[0];
  if (Math.abs(ax) > Math.PI) ax -= Math.sign(ax) * 2 * Math.PI;   // cruce del meridiano 180°
  if (Math.abs(bx) > Math.PI) bx -= Math.sign(bx) * 2 * Math.PI;
  const ay = pa[1] - p0[1], by = pb[1] - p0[1];
  const cos = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by));
  return { angle: toDeg(Math.acos(clamp(cos, -1, 1))), stretch: Math.hypot(ax, ay) / d };
}

/* ---------------------------------------------------------------------
   Dibujo
   --------------------------------------------------------------------- */
function drawAngleGlyph(ctx, x, y, dirA, dirB, label) {
  const a = Math.atan2(dirA.y, dirA.x), b = Math.atan2(dirB.y, dirB.x);
  const delta = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  ctx.save();
  ctx.strokeStyle = "#ffd166"; ctx.fillStyle = "#fff0bd"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18);
  ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(b) * 18, y + Math.sin(b) * 18); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 9, a, a + delta, delta < 0); ctx.stroke();
  ctx.font = "600 11px Inter, sans-serif"; ctx.fillText(label, x + 10, y - 9);
  ctx.restore();
}

/* Alto del mapa con la MISMA escala horizontal y vertical: si no,
   Mercator dejaría de conservar los ángulos en pantalla. */
const MAP_SCALE = (MAP_WIDTH - 2 * MAP_PAD.x) / (2 * Math.PI);
const MAP_Y_LIMIT = mercatorY(toRad(MAP_LAT_LIMIT));
const MAP_HEIGHT = Math.round(2 * MAP_Y_LIMIT * MAP_SCALE + 2 * MAP_PAD.y);

function projectMap(lon, lat) {
  const x = MAP_PAD.x + (toRad(lon) + Math.PI) * MAP_SCALE;
  const y = MAP_PAD.y + (MAP_Y_LIMIT - mercatorY(toRad(clamp(lat, -MAP_LAT_LIMIT, MAP_LAT_LIMIT)))) * MAP_SCALE;
  return [x, y];
}

const TEX_SYMBOLS = {
  alpha: "α", beta: "β", theta: "θ", pi: "π", phi: "φ", varphi: "φ", psi: "ψ", lambda: "λ", rho: "ρ", kappa: "κ", omega: "ω",
  Omega: "Ω", Delta: "Δ", sigma: "σ", tau: "τ", infty: "∞", partial: "∂", nabla: "∇"
};
const TEX_IDENT = new Set(["infty", "partial", "nabla"]);
const TEX_OPS = {
  cdot: "·", times: "×", approx: "≈", to: "→", Rightarrow: "⇒", le: "≤", ge: "≥", neq: "≠", ne: "≠",
  pm: "±", in: "∈", ldots: "…", cdots: "⋯", equiv: "≡", mid: "|", "|": "‖", implies: "⟹", mapsto: "↦", circ: "°"
};
const TEX_FUNCS = new Set(["sen", "cos", "tan", "sec", "Re", "Im", "ln", "exp", "arg", "arcsen", "atan2"]);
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
    ? <div className={`eq ${className}`} dangerouslySetInnerHTML={{ __html: html }}/>
    : <span className="eq-inline" dangerouslySetInnerHTML={{ __html: html }}/>;
}

/* Número para fórmulas: 6 decimales sin ceros sobrantes. */
const n6 = (v, d = 6) => {
  if (!Number.isFinite(v)) return "\\infty";
  const r = Number(v.toFixed(d));
  return Object.is(r, -0) ? "0" : String(r);
};
const sgn = v => (v < 0 ? `- ${n6(-v)}` : `+ ${n6(v)}`);
const pz = v => (v < 0 ? `(${n6(v)})` : n6(v));

/* ---------------------------------------------------------------------
   Globo
   --------------------------------------------------------------------- */
function Globe({ point, onSelect, rotation, onRotationChange, angleSamples, landShapes }) {
  const canvasRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const size = GLOBE_SIZE, cx = size / 2, cy = size / 2, radius = GLOBE_RADIUS;
    const screen = v => [cx + v[1] * radius, cy - v[2] * radius];
    ctx.clearRect(0, 0, size, size);

    const sphere = ctx.createRadialGradient(cx - 78, cy - 92, 12, cx + 5, cy + 12, radius + 30);
    sphere.addColorStop(0, "#27618a"); sphere.addColorStop(.55, "#123653"); sphere.addColorStop(1, "#061321");
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fillStyle = sphere; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.clip();

    const polyline = (pts, style) => {
      ctx.beginPath();
      let started = false;
      pts.forEach(([lon, lat]) => {
        const v = rotateVector(geoToVector(lon, lat), rotation);
        if (v[0] <= 0) { started = false; return; }
        const [px, py] = screen(v);
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      });
      Object.assign(ctx, style); ctx.stroke();
    };

    // Retícula: meridianos cada 30°, paralelos cada 30° y el ecuador más marcado.
    for (let lon = -180; lon < 180; lon += 30) {
      const pts = []; for (let lat = -89; lat <= 89; lat += 2) pts.push([lon, lat]);
      polyline(pts, { strokeStyle: "rgba(125,190,225,.25)", lineWidth: 1 });
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const pts = []; for (let lon = -180; lon <= 180; lon += 2) pts.push([lon, lat]);
      polyline(pts, lat === 0 ? { strokeStyle: "rgba(112,217,208,.6)", lineWidth: 1.6 } : { strokeStyle: "rgba(125,190,225,.25)", lineWidth: 1 });
    }

    // Continentes: lados como arcos de círculo máximo (geodésicas).
    landShapes.forEach((continent, index) => {
      const pts = continent.points.flatMap((p, i) => greatCircle(p, continent.points[(i + 1) % continent.points.length]).slice(i ? 1 : 0));
      ctx.beginPath();
      let started = false, visible = 0;
      pts.forEach(([lon, lat]) => {
        const v = rotateVector(geoToVector(lon, lat), rotation);
        if (v[0] > 0) visible++;
        // Detrás del globo se aplasta sobre el borde para que el relleno no se rompa.
        const k = v[0] > 0 ? 1 : 1 / Math.max(1e-6, Math.hypot(v[1], v[2]));
        const px = cx + v[1] * k * radius, py = cy - v[2] * k * radius;
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      });
      if (!visible) return;
      ctx.closePath();
      ctx.fillStyle = index % 2 ? "rgba(68,139,115,.78)" : "rgba(75,157,126,.82)";
      ctx.strokeStyle = "rgba(173,231,194,.85)"; ctx.lineWidth = 1.1;
      ctx.fill(); ctx.stroke();
    });

    // Ángulos en los vértices (dirección real de cada lado sobre la esfera).
    angleSamples.forEach(sample => {
      const [lon, lat] = sample.vertex;
      const center = rotateVector(geoToVector(lon, lat), rotation);
      if (center[0] <= 0.15) return;
      const l = toRad(lon), p = toRad(lat);
      const east = [-Math.sin(l), Math.cos(l), 0];
      const north = [-Math.sin(p) * Math.cos(l), -Math.sin(p) * Math.sin(l), Math.cos(p)];
      const dir = bearing => {
        const tangent = north.map((v, i) => v * Math.cos(bearing) + east[i] * Math.sin(bearing));
        const r = rotateVector(tangent, rotation);
        return { x: r[1], y: -r[2] };
      };
      const [px, py] = screen(center);
      drawAngleGlyph(ctx, px, py, dir(sample.bearingA), dir(sample.bearingB), `${sample.angle.toFixed(0)}°`);
    });

    const pv = rotateVector(geoToVector(point.lon, point.lat), rotation);
    if (pv[0] > 0) {
      const [px, py] = screen(pv);
      ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2); ctx.fillStyle = "rgba(244,63,94,.25)"; ctx.fill();
      ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fillStyle = "#fb5475"; ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(112,205,245,.8)"; ctx.lineWidth = 2; ctx.stroke();
    const glow = ctx.createRadialGradient(cx - 75, cy - 90, 5, cx - 75, cy - 90, 210);
    glow.addColorStop(0, "rgba(255,255,255,.10)"); glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill();

    // Aviso si el punto queda del otro lado.
    if (pv[0] <= 0) {
      ctx.fillStyle = "rgba(251,84,117,.95)"; ctx.font = "600 15px Inter, sans-serif"; ctx.textAlign = "center";
      ctx.fillText("El punto seleccionado está del otro lado del globo", cx, size - 14);
    }
  }, [point, rotation, landShapes, angleSamples]);

  const selectAt = (nx, ny) => {
    const depth = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    onSelect(vectorToGeo(inverseRotateVector([depth, nx, ny], rotation)));
  };

  const pointerDown = e => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    dragRef.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const pointerMove = e => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) drag.moved = true;
    if (drag.moved) {
      const dx = e.clientX - drag.lastX, dy = e.clientY - drag.lastY;
      onRotationChange(old => ({ lon: normalizeLongitude(old.lon - dx * 0.35), lat: clamp(old.lat + dy * 0.35, -85, 85) }));
      drag.lastX = e.clientX; drag.lastY = e.clientY;
    }
  };

  const pointerUp = e => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (!drag.moved) {
      const rect = e.currentTarget.getBoundingClientRect();
      const dx = (e.clientX - rect.left) * GLOBE_SIZE / rect.width - GLOBE_SIZE / 2;
      const dy = (e.clientY - rect.top) * GLOBE_SIZE / rect.height - GLOBE_SIZE / 2;
      if (dx * dx + dy * dy <= GLOBE_RADIUS * GLOBE_RADIUS) selectAt(dx / GLOBE_RADIUS, -dy / GLOBE_RADIUS);
    }
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const keyDown = e => {
    const step = e.shiftKey ? 15 : 5;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dLon, dLat] = moves[e.key];
      onRotationChange(old => ({ lon: normalizeLongitude(old.lon + dLon), lat: clamp(old.lat + dLat, -85, 85) }));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      selectAt(0, 0);   // el punto que está al centro de la vista
    }
  };

  return <canvas
    ref={canvasRef} width={GLOBE_SIZE} height={GLOBE_SIZE} className="globe-canvas" tabIndex={0}
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onKeyDown={keyDown}
    aria-label="Globo terráqueo. Clic para elegir un punto, arrastra para girar. Con el teclado: flechas para girar y Enter para elegir el punto del centro."
  />;
}

/* ---------------------------------------------------------------------
   Mapa de Mercator
   --------------------------------------------------------------------- */
function MercatorMap({ point, angleSamples, landShapes, showTissot }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = MAP_WIDTH, h = MAP_HEIGHT;
    const left = MAP_PAD.x, top = MAP_PAD.y, right = w - MAP_PAD.x, bottom = h - MAP_PAD.y;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#071321"; ctx.fillRect(0, 0, w, h);

    // Retícula con etiquetas.
    ctx.strokeStyle = "rgba(84,139,178,.32)"; ctx.lineWidth = 1;
    ctx.fillStyle = "#86a3bb"; ctx.font = "12px Inter, sans-serif";
    for (let lon = -180; lon <= 180; lon += 30) {
      const [x] = projectMap(lon, 0);
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
      ctx.textAlign = "center"; ctx.fillText(`${lon}°`, x, h - 9);
    }
    [-80, -60, -40, -20, 0, 20, 40, 60, 80].forEach(lat => {
      const [, y] = projectMap(0, lat);
      ctx.strokeStyle = lat === 0 ? "rgba(112,217,208,.55)" : "rgba(84,139,178,.32)";
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      ctx.textAlign = "right"; ctx.fillText(`${lat}°`, left - 6, y + 4);
    });

    // Círculos de Tissot: círculos iguales en la esfera (radio 4°).
    // En Mercator siguen siendo círculos (conformal) pero crecen con sec φ.
    if (showTissot) {
      ctx.strokeStyle = "rgba(200,168,255,.75)"; ctx.fillStyle = "rgba(200,168,255,.12)";
      for (let lat = -60; lat <= 60; lat += 30) {
        for (let lon = -150; lon <= 150; lon += 60) {
          const [x, y] = projectMap(lon, lat);
          const r = toRad(4) / Math.cos(toRad(lat)) * MAP_SCALE;
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
    }

    // Continentes con lados geodésicos.
    ctx.save();
    ctx.beginPath(); ctx.rect(left, top, right - left, bottom - top); ctx.clip();
    landShapes.forEach(continent => {
      const pts = continent.points.flatMap((p, i) => greatCircle(p, continent.points[(i + 1) % continent.points.length], 24).slice(i ? 1 : 0));
      ctx.beginPath();
      let prevX = null;
      pts.forEach(([lon, lat], i) => {
        const [x, y] = projectMap(lon, lat);
        if (i === 0 || (prevX !== null && Math.abs(x - prevX) > (right - left) / 2)) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        prevX = x;
      });
      ctx.closePath();
      ctx.fillStyle = "#19445a"; ctx.strokeStyle = "#4d9ab0"; ctx.lineWidth = 1.3;
      ctx.fill(); ctx.stroke();
    });
    angleSamples.forEach(sample => {
      const [lon, lat] = sample.vertex;
      if (Math.abs(lat) > MAP_LAT_LIMIT) return;
      const [ax, ay] = projectMap(lon, lat);
      const direction = bearing => ({ x: Math.sin(bearing), y: -Math.cos(bearing) });
      drawAngleGlyph(ctx, ax, ay, direction(sample.bearingA), direction(sample.bearingB), `${sample.angle.toFixed(0)}°`);
    });
    ctx.restore();

    const [px, py] = projectMap(point.lon, point.lat);
    ctx.beginPath(); ctx.arc(px, py, 12, 0, Math.PI * 2); ctx.fillStyle = "rgba(244,63,94,.25)"; ctx.fill();
    ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fillStyle = "#fb5475"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#f1f7fc"; ctx.font = "600 14px ui-monospace, monospace"; ctx.textAlign = "left";
    ctx.fillText(`λ = ${point.lon.toFixed(2)}°, φ = ${point.lat.toFixed(2)}°`, clamp(px + 14, 8, w - 230), clamp(py - 14, 20, h - 10));
    if (Math.abs(point.lat) > MAP_LAT_LIMIT) {
      ctx.fillStyle = "#ffd27a"; ctx.fillText("(fuera del mapa: |φ| > 80°)", clamp(px + 14, 8, w - 230), clamp(py + 6, 20, h - 10));
    }
    ctx.strokeStyle = "#38516e"; ctx.lineWidth = 1.2; ctx.strokeRect(left, top, right - left, bottom - top);
  }, [point, landShapes, angleSamples, showTissot]);

  return <canvas ref={canvasRef} width={MAP_WIDTH} height={MAP_HEIGHT} className="map-canvas" aria-label="Mapa de Mercator con el punto seleccionado"/>;
}

/* ---------------------------------------------------------------------
   Editor de una figura (los límites se congelan al empezar a arrastrar,
   así el nodo sigue al cursor sin «escaparse»)
   --------------------------------------------------------------------- */
function ContinentShapeEditor({ continent, onChange }) {
  const width = 340, height = 210, pad = 26;
  const [dragIndex, setDragIndex] = useState(null);
  const frozen = useRef(null);
  const computeBounds = () => {
    const lons = continent.points.map(p => p[0]), lats = continent.points.map(p => p[1]);
    return { minLon: Math.min(...lons) - 8, maxLon: Math.max(...lons) + 8, minLat: Math.min(...lats) - 8, maxLat: Math.max(...lats) + 8 };
  };
  const b = dragIndex !== null && frozen.current ? frozen.current : computeBounds();
  const xy = ([lon, lat]) => [pad + (lon - b.minLon) / (b.maxLon - b.minLon) * (width - 2 * pad), height - pad - (lat - b.minLat) / (b.maxLat - b.minLat) * (height - 2 * pad)];
  const geo = (x, y) => [clamp(b.minLon + (x - pad) / (width - 2 * pad) * (b.maxLon - b.minLon), -180, 180), clamp(b.minLat + (height - pad - y) / (height - 2 * pad) * (b.maxLat - b.minLat), -89.9, 89.9)];
  const angles = continent.points.map((v, i) => {
    const prev = continent.points[(i - 1 + continent.points.length) % continent.points.length], next = continent.points[(i + 1) % continent.points.length];
    let a = Math.abs(toDeg(initialBearing(v, prev) - initialBearing(v, next))) % 360;
    return a > 180 ? 360 - a : a;
  });
  const move = e => {
    if (dragIndex === null) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) * width / r.width, y = (e.clientY - r.top) * height / r.height;
    const next = continent.points.map(p => [...p]);
    next[dragIndex] = geo(x, y).map(v => Number(v.toFixed(2)));
    onChange({ ...continent, points: next });
  };
  const end = () => { setDragIndex(null); frozen.current = null; };
  const coords = continent.points.map(xy);
  return <div className="shape-editor">
    <svg viewBox={`0 0 ${width} ${height}`} onPointerMove={move} onPointerUp={end} onPointerCancel={end} role="img" aria-label={`Contorno editable de ${continent.name}`}>
      <polygon points={coords.map(p => p.join(",")).join(" ")}/>
      {coords.map(([x, y], i) => <g key={i}>
        <circle cx={x} cy={y} r="12" className="vertex-hit" onPointerDown={e => { e.preventDefault(); frozen.current = computeBounds(); e.currentTarget.ownerSVGElement.setPointerCapture(e.pointerId); setDragIndex(i); }}/>
        <circle cx={x} cy={y} r="5" className={`vertex-dot ${dragIndex === i ? "active" : ""}`}/>
        <text x={x + 8} y={y - 8}>{angles[i].toFixed(0)}°</text>
      </g>)}
    </svg>
    <p className="shape-angle-line">{continent.points.length} vértices · ángulos: {angles.map(a => `${a.toFixed(1)}°`).join(" · ")}</p>
  </div>;
}

/* ---------------------------------------------------------------------
   Diagramas del desarrollo
   --------------------------------------------------------------------- */
function StereoDiagram({ phi, radius }) {
  const R = 95, cx = 150, cy = 120;
  const P = [cx + R * Math.cos(phi), cy - R * Math.sin(phi)];
  const S = [cx, cy + R];
  const rr = Math.min(radius, 1.45);
  const Q = [cx + R * rr, cy];
  const far = radius > 1.45;
  // Recta S → P → z; si z queda fuera del dibujo se corta en el borde derecho.
  const Qtrue = [cx + R * radius, cy];
  const k = far ? (295 - S[0]) / (Qtrue[0] - S[0]) : 1;
  const rayEnd = far ? [295, S[1] + k * (cy - S[1])] : Q;
  return <svg viewBox="0 0 300 240" className="diagram" role="img" aria-label="Corte de la proyección estereográfica desde el polo sur">
    <line x1="10" y1={cy} x2="295" y2={cy} className="d-axis"/>
    <text x="12" y={cy - 6} className="d-small">plano z (Z = 0)</text>
    <circle cx={cx} cy={cy} r={R} className="d-sphere"/>
    <line x1={S[0]} y1={S[1]} x2={rayEnd[0]} y2={rayEnd[1]} className="d-ray"/>
    <line x1={S[0]} y1={S[1]} x2={P[0]} y2={P[1]} className="d-ray"/>
    <line x1={cx} y1={cy} x2={P[0]} y2={P[1]} className="d-guide"/>
    <path d={`M ${cx + 28} ${cy} A 28 28 0 0 ${phi >= 0 ? 0 : 1} ${cx + 28 * Math.cos(phi)} ${cy - 28 * Math.sin(phi)}`} className="d-arc"/>
    <text x={cx + 32} y={cy - (phi >= 0 ? 8 : -16)} className="d-label">φ</text>
    <circle cx={S[0]} cy={S[1]} r="5" className="d-pole"/><text x={S[0] + 8} y={S[1] + 4} className="d-label">S (polo sur)</text>
    <circle cx={P[0]} cy={P[1]} r="6" className="d-point"/><text x={P[0] + 8} y={P[1] - 6} className="d-label">P</text>
    {!far && <><circle cx={Q[0]} cy={Q[1]} r="6" className="d-z"/><text x={Q[0] - 6} y={cy + 20} className="d-label">z</text></>}
    <line x1={cx} y1={cy + 34} x2={Q[0]} y2={cy + 34} className="d-measure"/>
    <text x={(cx + Q[0]) / 2 - 18} y={cy + 50} className="d-small">|z| = {radius.toFixed(3)}{far ? " →" : ""}</text>
  </svg>;
}

function ZPlaneDiagram({ lambda, radius }) {
  const c = 120, unit = 60, shown = Math.min(radius, 1.7);
  const x = c + unit * shown * Math.cos(lambda), y = c - unit * shown * Math.sin(lambda);
  return <svg viewBox="0 0 240 240" className="diagram" role="img" aria-label="Plano complejo z">
    <line x1="10" y1={c} x2="230" y2={c} className="d-axis"/><line x1={c} y1="230" x2={c} y2="10" className="d-axis"/>
    <text x="214" y={c - 6} className="d-small">Re</text><text x={c + 6} y="20" className="d-small">Im</text>
    <circle cx={c} cy={c} r={unit} className="d-equator"/><text x={c + unit * .72} y={c + unit * .9} className="d-small">ecuador |z| = 1</text>
    <line x1={c} y1={c} x2={x} y2={y} className="d-ray"/>
    <path d={`M ${c + 22} ${c} A 22 22 0 ${Math.abs(lambda) > Math.PI ? 1 : 0} ${lambda >= 0 ? 0 : 1} ${c + 22 * Math.cos(lambda)} ${c - 22 * Math.sin(lambda)}`} className="d-arc"/>
    <text x={c + 26} y={c - 8} className="d-label">λ</text>
    <circle cx={x} cy={y} r="6" className="d-z"/><text x={x + 8} y={y - 6} className="d-label">z{radius > 1.7 ? " (lejos)" : ""}</text>
  </svg>;
}

function WPlaneDiagram({ u, v }) {
  const w = 280, h = 240, sx = (w - 40) / (2 * Math.PI), sy = 30;
  const X = 20 + (u + Math.PI) * sx, Y = h / 2 - clamp(v, -3.6, 3.6) * sy;
  return <svg viewBox={`0 0 ${w} ${h}`} className="diagram" role="img" aria-label="Plano w con u = λ y v = latitud de Mercator">
    <rect x="20" y="12" width={w - 40} height={h - 24} className="d-strip"/>
    <line x1="10" y1={h / 2} x2={w - 8} y2={h / 2} className="d-axis"/><line x1={20 + Math.PI * sx} y1="8" x2={20 + Math.PI * sx} y2={h - 8} className="d-axis"/>
    <text x="22" y={h - 16} className="d-small">u = −π</text><text x={w - 58} y={h - 16} className="d-small">u = π</text>
    <text x={20 + Math.PI * sx + 6} y="24" className="d-small">v</text><text x={w - 20} y={h / 2 - 6} className="d-small">u</text>
    <line x1={X} y1={h / 2} x2={X} y2={Y} className="d-guide"/><line x1={20 + Math.PI * sx} y1={Y} x2={X} y2={Y} className="d-guide"/>
    <circle cx={X} cy={Y} r="6" className="d-w"/><text x={X + 8} y={Y - 6} className="d-label">w</text>
  </svg>;
}

/* ---------------------------------------------------------------------
   Guía interactiva
   --------------------------------------------------------------------- */
const TOUR_STEPS = [
  { tab: null, target: null, title: "La Tierra y los números complejos", body: "Vas a seguir un punto del planeta por cuatro transformaciones hasta llegar al mapa de Mercator, y comprobarás que los ángulos no cambian.", detail: "La guía cambia de pestaña sola y resalta cada control. Puedes saltarla y volver a abrirla con «Ver guía».", intro: true },
  { tab: null, target: "process", title: "Ruta del mapeo", body: "Esta barra resume el proceso: coordenadas → esfera 3D → número complejo z → logaritmo w → Mercator. Muestra los valores del punto actual.", detail: "Haz clic en cualquier etapa para ver su desarrollo." },
  { tab: "globo", target: "globe", title: "Globo terráqueo", body: "Clic para elegir un punto. Mantén presionado y arrastra para girar. Las marcas doradas son los ángulos en los vértices de los continentes.", detail: "Teclado: selecciona el globo con Tab, gira con las flechas (Mayús para más rápido) y elige el punto del centro con Enter." },
  { tab: "globo", target: "view-controls", title: "Controles de la vista", body: "Centra el globo en el punto elegido o vuelve a la vista inicial.", detail: "Útil cuando el punto queda del otro lado del globo." },
  { tab: "globo", target: "coordinates", title: "Coordenadas manuales", body: "Escribe la longitud λ (−180° a 180°) y la latitud φ (−89.9° a 89.9°) y pulsa «Aplicar». También puedes elegir un lugar de ejemplo.", detail: "Longitud: oeste negativo, este positivo. Latitud: sur negativa, norte positiva." },
  { tab: "globo", target: "shape-editor", title: "Editar los continentes", body: "Elige una figura y arrastra sus vértices. Los ángulos se recalculan y se ven en el globo y en Mercator.", detail: "Sirve para comprobar que la proyección conserva cualquier ángulo, no solo los de las figuras originales." },
  { tab: "mapa", target: "mercator", title: "Mapa de Mercator", body: "El mismo punto y las mismas figuras en Mercator. Los ángulos dorados valen lo mismo que en el globo.", detail: "Activa los círculos de Tissot: siguen siendo círculos (se conservan las formas locales) pero crecen hacia los polos." },
  { tab: "mapa", target: "map-results", title: "Resultado numérico", body: "z es el punto en el plano complejo y w = u + iv sus coordenadas de Mercator; x, y son las distancias en km.", detail: "u es la longitud en radianes y v la latitud «estirada»." },
  { tab: "mapa", target: "angle-demo", title: "Comprobación de ángulos", body: "Elige un continente y un vértice. Se transforman dos puntos muy cercanos por cada lado y se mide el ángulo en la esfera, en el plano z y en Mercator.", detail: "Las tres medidas coinciden: la transformación es conformal." },
  { tab: "desarrollo", target: "math-steps", title: "Desarrollo matemático", body: "Cada etapa con su fórmula, la sustitución con los números del punto y un diagrama.", detail: "Al cambiar el punto, todo el desarrollo se recalcula." }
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
        { left: r.right + gap, top: r.top },
        { left: r.left - width - gap, top: r.top },
        { left: r.left, top: r.bottom + gap },
        { left: r.left, top: r.top - height - gap }
      ].map(p => ({ left: clamp(p.left, 10, window.innerWidth - width - 10), top: clamp(p.top, 10, window.innerHeight - height - 10), raw: p }));
      const fits = p => p.raw.left >= 10 && p.raw.left + width <= window.innerWidth - 10 && p.raw.top + height <= window.innerHeight - 10 && p.raw.top >= 10;
      const chosen = options.find(fits) || { left: clamp(window.innerWidth - width - 16, 10, window.innerWidth), top: window.innerHeight - height - 16 };
      setPosition({ left: chosen.left, top: chosen.top });
    };
    const target = step.target && document.querySelector(`[data-tour="${step.target}"]`);
    if (target) target.scrollIntoView({ block: "center", behavior: "smooth" });
    const tick = () => { place(); frame = requestAnimationFrame(tick); };   // sigue al elemento mientras se desplaza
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

/* Ayuda de cada pestaña */
const HELP = {
  globo: {
    title: "¿Qué hago en esta pestaña?",
    items: [
      ["Elegir un punto", "clic sobre el globo, escribe λ y φ, o usa un lugar de ejemplo."],
      ["Girar el globo", "arrastra con el ratón o el dedo. Con teclado: flechas (Mayús = más rápido)."],
      ["Punto del centro", "con el globo enfocado, Enter elige el punto que está al centro de la vista."],
      ["Editar continentes", "elige una figura y arrastra sus vértices; los ángulos se recalculan."]
    ]
  },
  mapa: {
    title: "¿Qué hago en esta pestaña?",
    items: [
      ["Ver el resultado", "el punto rosa y las figuras ya proyectadas con Mercator."],
      ["Círculos de Tissot", "actívalos para ver que las formas pequeñas se conservan y el tamaño crece hacia los polos."],
      ["Comprobar un ángulo", "elige continente y vértice; compara el ángulo en la esfera, en z y en Mercator."]
    ]
  },
  desarrollo: {
    title: "¿Cómo leer el desarrollo?",
    items: [
      ["Una etapa por tarjeta", "fórmula general arriba y, debajo, la sustitución con los números del punto actual."],
      ["Diagramas", "muestran dónde cae el punto en cada etapa: esfera, plano z y plano w."],
      ["Cambiar el punto", "vuelve a «Globo» o usa la barra de la ruta; el desarrollo se recalcula."]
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

/* Barra con la ruta completa del mapeo */
function ProcessStrip({ point, math, onGo }) {
  const stages = [
    { id: "paso-1", label: "Coordenadas", value: <>λ = {fmt(point.lon, 2)}°<br/>φ = {fmt(point.lat, 2)}°</> },
    { id: "paso-2", label: "Esfera 3D", value: <>({fmt(math.X, 3)}, {fmt(math.Y, 3)},<br/>{fmt(math.Z, 3)})</> },
    { id: "paso-3", label: "Plano complejo z", value: <>{fmt(math.real, 3)} {math.imag < 0 ? "−" : "+"} {fmt(Math.abs(math.imag), 3)}i</> },
    { id: "paso-5", label: "w = −i ln z", value: <>{fmt(math.wReal, 3)} {math.wImag < 0 ? "−" : "+"} {fmt(Math.abs(math.wImag), 3)}i</> },
    { id: "paso-6", label: "Mercator (km)", value: <>x = {fmt(math.mercatorXKm, 0)}<br/>y = {fmt(math.mercatorYKm, 0)}</> }
  ];
  return <nav className="process-strip" data-tour="process" aria-label="Ruta del mapeo">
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
const INITIAL_ROTATION = { lon: -70, lat: 15 };

function readTutorialSeen() {
  try { return window.localStorage.getItem(TUTORIAL_KEY) === "1"; } catch { return false; }
}
function saveTutorialSeen() {
  try { window.localStorage.setItem(TUTORIAL_KEY, "1"); } catch { /* sin almacenamiento */ }
}

export default function App() {
  const [point, setPoint] = useState({ lon: -99.1332, lat: 19.4326, name: "Ciudad de México" });
  const [rotation, setRotation] = useState(INITIAL_ROTATION);
  const [activeTab, setActiveTab] = useState("globo");
  const [landShapes, setLandShapes] = useState(LAND);
  const [editIndex, setEditIndex] = useState(0);
  const [manualLon, setManualLon] = useState("-99.1332");
  const [manualLat, setManualLat] = useState("19.4326");
  const [showTissot, setShowTissot] = useState(true);
  const [helpOpen, setHelpOpen] = useState(true);
  const [tourIndex, setTourIndex] = useState(() => (readTutorialSeen() ? -1 : 0));
  const [angleContinent, setAngleContinent] = useState(LAND[0].name);
  const [angleVertex, setAngleVertex] = useState(1);
  const pendingScroll = useRef(null);

  const angleSamples = useMemo(() => getAllAngles(landShapes), [landShapes]);
  const math = useMemo(() => calculateComplex(point.lon, point.lat), [point]);

  /* ---------- Comprobación de ángulos ---------- */
  const continentVertices = angleSamples.filter(a => a.name === angleContinent);
  const angleData = continentVertices[Math.min(angleVertex, continentVertices.length - 1)] || angleSamples[0];
  const angleCheck = useMemo(() => {
    const z = angleAfter(toZ, angleData.vertex, angleData.bearingA, angleData.bearingB);
    const w = angleAfter(toW, angleData.vertex, angleData.bearingA, angleData.bearingB);
    const phi = toRad(angleData.vertex[1]);
    return { z, w, theory: 1 / Math.cos(phi), stereo: 1 / (1 + Math.sin(phi)) };
  }, [angleData]);

  /* ---------- Guía ---------- */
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

  /* ---------- Punto ---------- */
  const validManual = manualLon.trim() !== "" && manualLat.trim() !== "" &&
    Number.isFinite(Number(manualLon)) && Number.isFinite(Number(manualLat)) &&
    Number(manualLon) >= -180 && Number(manualLon) <= 180 && Number(manualLat) >= -89.9 && Number(manualLat) <= 89.9;

  const choosePoint = useCallback((coords, name = "Punto elegido en el globo") => {
    const next = { lon: normalizeLongitude(coords.lon), lat: clamp(coords.lat, -89.9, 89.9), name };
    setPoint(next);
    setManualLon(String(Number(next.lon.toFixed(4))));
    setManualLat(String(Number(next.lat.toFixed(4))));
  }, []);

  const centerOn = (lon, lat) => setRotation({ lon, lat: clamp(lat, -85, 85) });

  const applyManual = () => {
    if (!validManual) return;
    choosePoint({ lon: Number(manualLon), lat: Number(manualLat) }, "Coordenadas escritas");
    centerOn(Number(manualLon), Number(manualLat));
  };

  const choosePlace = place => { choosePoint(place, place.name); centerOn(place.lon, place.lat); };

  /* Ir a una etapa del desarrollo desde la barra de la ruta */
  const goToStep = id => {
    pendingScroll.current = id;
    setActiveTab("desarrollo");
  };
  useEffect(() => {
    if (activeTab !== "desarrollo" || !pendingScroll.current) return;
    const el = document.getElementById(pendingScroll.current);
    pendingScroll.current = null;
    if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  }, [activeTab]);

  const editing = landShapes[editIndex];
  const zText = `${n6(math.real)} ${sgn(math.imag)}\\,i`;
  const wText = `${n6(math.wReal)} ${sgn(math.wImag)}\\,i`;
  const { lambda, phi } = math;

  return <main className="complex-lab">
    <header className="hero">
      <div>
        <span className="eyebrow">COMPLEXLAB · VARIABLE COMPLEJA Y CARTOGRAFÍA</span>
        <h1>Mapeo conformal de la Tierra</h1>
        <p>Sigue un punto del planeta desde la esfera hasta el mapa de Mercator usando la proyección estereográfica y el logaritmo complejo.</p>
      </div>
      <div className="hero-actions">
        <button className="ghost-button" type="button" onClick={() => setTourIndex(0)}>ⓘ Ver guía</button>
        <span className="hero-chip"><span className="live-dot"/>{point.name}</span>
      </div>
    </header>

    <ProcessStrip point={point} math={math} onGo={goToStep}/>

    <nav className="tabs" aria-label="Secciones de la simulación">
      {[["globo", "🌍", "1 · Globo y punto"], ["mapa", "🗺️", "2 · Mapa de Mercator"], ["desarrollo", "∑", "3 · Desarrollo matemático"]].map(([id, icon, label]) =>
        <button key={id} type="button" className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined}><span aria-hidden="true">{icon}</span> {label}</button>)}
    </nav>

    <HelpPanel tab={activeTab} open={helpOpen} onToggle={() => setHelpOpen(o => !o)}/>

    {activeTab === "globo" && <section className="globe-page">
      <section className="panel globe-panel" data-tour="globe">
        <div className="panel-heading">
          <div><span className="section-kicker">PASO 1 · ELIGE UN PUNTO</span><h2>Globo terráqueo</h2></div>
          <div className="legend"><span className="key key-point"/>Punto<span className="key key-angle"/>Ángulo<span className="key key-equator"/>Ecuador</div>
        </div>
        <Globe point={point} onSelect={coords => choosePoint(coords)} rotation={rotation} onRotationChange={setRotation} angleSamples={angleSamples} landShapes={landShapes}/>
        <div className="globe-toolbar" data-tour="view-controls">
          <span className="hint">🖱️ Clic: elegir · Arrastrar: girar · ⌨️ Flechas + Enter</span>
          <span className="toolbar-buttons">
            <button className="ghost-button" type="button" onClick={() => centerOn(point.lon, point.lat)}>◎ Centrar en el punto</button>
            <button className="ghost-button" type="button" onClick={() => setRotation(INITIAL_ROTATION)}>↺ Vista inicial</button>
          </span>
        </div>
      </section>

      <div className="side-column">
        <section className="panel" data-tour="coordinates">
          <span className="section-kicker">COORDENADAS</span>
          <h3>Escribe o elige un lugar</h3>
          <div className="coordinate-fields">
            <label>Longitud λ (°)<input type="number" min="-180" max="180" step="0.0001" value={manualLon} onChange={e => setManualLon(e.target.value)} onKeyDown={e => e.key === "Enter" && applyManual()}/><small>−180 (oeste) a 180 (este)</small></label>
            <label>Latitud φ (°)<input type="number" min="-89.9" max="89.9" step="0.0001" value={manualLat} onChange={e => setManualLat(e.target.value)} onKeyDown={e => e.key === "Enter" && applyManual()}/><small>−89.9 (sur) a 89.9 (norte)</small></label>
          </div>
          {!validManual && <p className="error-text">Revisa los valores: longitud entre −180° y 180°, latitud entre −89.9° y 89.9°.</p>}
          <button className="primary-button wide" type="button" disabled={!validManual} onClick={applyManual}>Aplicar coordenadas</button>
          <div className="places" aria-label="Lugares de ejemplo">
            {PLACES.map(p => <button key={p.name} type="button" className={`chip ${point.name === p.name ? "active" : ""}`} onClick={() => choosePlace(p)}>{p.name}</button>)}
          </div>
          <div className="current-point">
            <span className="section-kicker">PUNTO ACTUAL</span>
            <strong>{point.name}</strong>
            <span>λ = {fmt(point.lon, 4)}° · φ = {fmt(point.lat, 4)}°</span>
            <span className="muted">z = {fmt(math.real, 4)} {math.imag < 0 ? "−" : "+"} {fmt(Math.abs(math.imag), 4)}i → w = {fmt(math.wReal, 4)} {math.wImag < 0 ? "−" : "+"} {fmt(Math.abs(math.wImag), 4)}i</span>
          </div>
        </section>

        <section className="panel" data-tour="shape-editor">
          <div className="panel-heading compact">
            <div><span className="section-kicker">GEOMETRÍA EDITABLE</span><h3>Contorno de un continente</h3></div>
            <button className="ghost-button small" type="button" onClick={() => setLandShapes(LAND)}>Restablecer todo</button>
          </div>
          <div className="chips" role="tablist" aria-label="Figura a editar">
            {landShapes.map((c, i) => <button key={c.name} type="button" role="tab" aria-selected={editIndex === i} className={`chip ${editIndex === i ? "active" : ""}`} onClick={() => setEditIndex(i)}>{c.name}</button>)}
          </div>
          <ContinentShapeEditor key={editing.name} continent={editing} onChange={next => setLandShapes(old => old.map((item, i) => (i === editIndex ? next : item)))}/>
          <p className="muted small-text">Arrastra los puntos blancos. Los ángulos se recalculan y se actualizan en el globo y en el mapa.</p>
        </section>
      </div>
    </section>}

    {activeTab === "mapa" && <section className="map-page">
      <section className="panel" data-tour="mercator">
        <div className="panel-heading">
          <div><span className="section-kicker">PASO 2 · RESULTADO CARTOGRÁFICO</span><h2>Proyección de Mercator</h2></div>
          <label className="switch"><input type="checkbox" checked={showTissot} onChange={e => setShowTissot(e.target.checked)}/><span>Círculos de Tissot</span></label>
        </div>
        <MercatorMap point={point} angleSamples={angleSamples} landShapes={landShapes} showTissot={showTissot}/>
        <p className="caption">Misma escala horizontal y vertical, así que los ángulos se ven tal cual. Los círculos de Tissot son círculos iguales en la esfera (radio 4°): siguen siendo círculos, pero su tamaño se multiplica por <Tex t={"\\sec\\varphi"}/>. El mapa se corta en ±80° porque Mercator crece sin límite hacia los polos.</p>
      </section>

      <div className="map-grid">
        <section className="panel" data-tour="map-results">
          <span className="section-kicker">PASO 3 · NÚMEROS COMPLEJOS DEL PUNTO</span>
          <h3>{point.name}</h3>
          <div className="result-grid">
            <div><span>Número complejo z</span><Tex t={`z = ${zText}`}/></div>
            <div><span>Resultado w = −i ln z</span><Tex t={`w = ${wText}`}/></div>
            <div><span>u = Re w (longitud)</span><strong>{fmt(math.wReal, 6)} rad</strong></div>
            <div><span>v = Im w (latitud estirada)</span><strong>{fmt(math.wImag, 6)}</strong></div>
            <div><span>Este · x = R u</span><strong>{fmt(math.mercatorXKm, 2)} km</strong></div>
            <div><span>Norte · y = R v</span><strong>{fmt(math.mercatorYKm, 2)} km</strong></div>
            <div><span>Escala local sec φ</span><strong>{fmt(math.scale, 4)}×</strong></div>
            <div><span>Escala de área sec² φ</span><strong>{fmt(math.areaScale, 4)}×</strong></div>
          </div>
          <button className="ghost-button" type="button" onClick={() => setActiveTab("desarrollo")}>Ver el desarrollo paso a paso →</button>
        </section>

        <section className="panel" data-tour="angle-demo">
          <span className="section-kicker">PASO 4 · CONSERVACIÓN DE ÁNGULOS</span>
          <h3>Compara un ángulo antes y después</h3>
          <div className="selects">
            <label>Continente<select value={angleContinent} onChange={e => { setAngleContinent(e.target.value); setAngleVertex(0); }}>{landShapes.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
            <label>Vértice<select value={Math.min(angleVertex, continentVertices.length - 1)} onChange={e => setAngleVertex(Number(e.target.value))}>{continentVertices.map((v, i) => <option key={i} value={i}>{i + 1} · ({v.vertex[0].toFixed(1)}°, {v.vertex[1].toFixed(1)}°)</option>)}</select></label>
          </div>
          <div className="table-wrap"><table className="angle-table">
            <thead><tr><th>Dónde se mide</th><th>Ángulo</th><th>Diferencia</th><th>Estiramiento local</th></tr></thead>
            <tbody>
              <tr><td>Esfera (geodésicas)</td><td>{angleData.angle.toFixed(6)}°</td><td>—</td><td>1</td></tr>
              <tr><td>Plano z (estereográfica)</td><td>{angleCheck.z.angle.toFixed(6)}°</td><td>{Math.abs(angleCheck.z.angle - angleData.angle).toExponential(1)}°</td><td>{angleCheck.z.stretch.toFixed(5)} <small>(teoría {angleCheck.stereo.toFixed(5)})</small></td></tr>
              <tr><td>Mercator w</td><td>{angleCheck.w.angle.toFixed(6)}°</td><td>{Math.abs(angleCheck.w.angle - angleData.angle).toExponential(1)}°</td><td>{angleCheck.w.stretch.toFixed(5)} <small>(teoría sec φ = {angleCheck.theory.toFixed(5)})</small></td></tr>
            </tbody>
          </table></div>
          <p className="muted small-text">Desde el vértice se avanzan 10⁻⁷ rad por cada lado (geodésica), se transforman los puntos y se mide el ángulo entre los dos desplazamientos. Las distancias se estiran, pero igual en todas las direcciones: por eso el ángulo no cambia.</p>
        </section>
      </div>
    </section>}

    {activeTab === "desarrollo" && <section className="math-page" data-tour="math-steps">
      <section className="panel math-intro">
        <span className="section-kicker">DEDUCCIÓN DE MERCATOR CON VARIABLE COMPLEJA</span>
        <h2>La ruta completa del punto</h2>
        <Tex block className="eq-hero" t={"(\\lambda, \\varphi) \\;\\mapsto\\; (X, Y, Z) \\;\\mapsto\\; z = \\frac{X + iY}{1 + Z} \\;\\mapsto\\; w = -i\\ln z \\;\\mapsto\\; (x, y) = R\\,(u, v)"}/>
        <p>Punto actual: <b>{point.name}</b>, <Tex t={`\\lambda = ${n6(point.lon, 4)}^{\\circ},\\; \\varphi = ${n6(point.lat, 4)}^{\\circ}`}/>. Cada etapa muestra la fórmula y, debajo, la sustitución con estos valores.</p>
      </section>

      <article className="panel step" id="paso-1">
        <div className="step-head"><span className="step-num">1</span><div><h3>Grados a radianes</h3><p>Las funciones trigonométricas y el logaritmo trabajan en radianes.</p></div></div>
        <Tex block t={"\\lambda_{\\text{rad}} = \\lambda \\cdot \\frac{\\pi}{180}, \\qquad \\varphi_{\\text{rad}} = \\varphi \\cdot \\frac{\\pi}{180}"}/>
        <Tex block className="eq-num" t={`\\lambda = ${n6(point.lon, 4)} \\cdot \\frac{\\pi}{180} = ${n6(lambda)}, \\qquad \\varphi = ${n6(point.lat, 4)} \\cdot \\frac{\\pi}{180} = ${n6(phi)}`}/>
      </article>

      <article className="panel step" id="paso-2">
        <div className="step-head"><span className="step-num">2</span><div><h3>De la esfera a coordenadas cartesianas</h3><p>En una esfera de radio 1, cada punto (λ, φ) tiene coordenadas (X, Y, Z).</p></div></div>
        <Tex block t={"X = \\cos\\varphi\\cos\\lambda, \\qquad Y = \\cos\\varphi\\,\\sen\\lambda, \\qquad Z = \\sen\\varphi"}/>
        <Tex block className="eq-num" t={`X = \\cos(${n6(phi)})\\cos(${n6(lambda)}) = ${n6(math.X)}`}/>
        <Tex block className="eq-num" t={`Y = \\cos(${n6(phi)})\\,\\sen(${n6(lambda)}) = ${n6(math.Y)}`}/>
        <Tex block className="eq-num" t={`Z = \\sen(${n6(phi)}) = ${n6(math.Z)}`}/>
        <p className="check">Comprobación: <Tex t={`X^2 + Y^2 + Z^2 = ${n6(math.X ** 2 + math.Y ** 2 + math.Z ** 2, 8)}`}/> (el punto está sobre la esfera).</p>
      </article>

      <article className="panel step with-figure" id="paso-3">
        <div className="step-body">
          <div className="step-head"><span className="step-num">3</span><div><h3>Proyección estereográfica: el número complejo z</h3><p>Se traza la recta desde el polo sur S hasta el punto P; donde corta el plano del ecuador (Z = 0) está z.</p></div></div>
          <Tex block t={"x = \\frac{X}{1 + Z}, \\qquad y = \\frac{Y}{1 + Z}, \\qquad z = x + iy"}/>
          <Tex block className="eq-num" t={`x = \\frac{${n6(math.X)}}{1 ${sgn(math.Z)}} = ${n6(math.sx)}, \\qquad y = \\frac{${n6(math.Y)}}{1 ${sgn(math.Z)}} = ${n6(math.sy)}`}/>
          <Tex block className="eq-result" t={`z = ${zText}`}/>
          <p>Simplificando con identidades trigonométricas, su módulo y su argumento quedan muy simples:</p>
          <Tex block t={"|z| = \\frac{\\cos\\varphi}{1 + \\sen\\varphi} = \\tan\\left(\\frac{\\pi}{4} - \\frac{\\varphi}{2}\\right), \\qquad \\arg z = \\lambda"}/>
        </div>
        <figure><StereoDiagram phi={phi} radius={math.radius}/><figcaption>Corte por el meridiano del punto. Puntos del norte caen dentro del círculo unitario; del sur, fuera.</figcaption></figure>
      </article>

      <article className="panel step with-figure" id="paso-4">
        <div className="step-body">
          <div className="step-head"><span className="step-num">4</span><div><h3>Forma polar y fórmula de Euler</h3><p>z se describe con su distancia al origen y su ángulo.</p></div></div>
          <Tex block t={"z = |z|\\,e^{i\\lambda} = |z|\\,(\\cos\\lambda + i\\,\\sen\\lambda)"}/>
          <Tex block className="eq-num" t={`|z| = \\tan\\left(\\frac{\\pi}{4} - \\frac{${n6(phi)}}{2}\\right) = ${n6(math.radius)}`}/>
          <Tex block className="eq-num" t={`z = ${n6(math.radius)}\\,e^{i(${n6(lambda)})} = ${n6(math.radius)}\\,(${n6(Math.cos(lambda))} ${sgn(Math.sin(lambda))}\\,i)`}/>
          <p className="check">El ecuador (φ = 0) va a la circunferencia <Tex t={"|z| = 1"}/>; el polo norte, al origen.</p>
        </div>
        <figure><ZPlaneDiagram lambda={lambda} radius={math.radius}/><figcaption>Plano z: la longitud λ es el ángulo y la latitud decide la distancia al origen.</figcaption></figure>
      </article>

      <article className="panel step with-figure" id="paso-5">
        <div className="step-body">
          <div className="step-head"><span className="step-num">5</span><div><h3>Logaritmo complejo: w = −i ln z</h3><p>El logaritmo convierte el ángulo en una coordenada horizontal y la distancia en una vertical.</p></div></div>
          <Tex block t={"\\ln z = \\ln|z| + i\\arg z \\;\\implies\\; w = -i\\ln z = \\arg z - i\\ln|z|"}/>
          <Tex block className="eq-num" t={`\\ln|z| = \\ln(${n6(math.radius)}) = ${n6(math.lnR)}`}/>
          <Tex block className="eq-num" t={`u = \\Re(w) = \\arg z = \\lambda = ${n6(math.wReal)}`}/>
          <Tex block className="eq-num" t={`v = \\Im(w) = -\\ln|z| = ${n6(math.wImag)}`}/>
          <Tex block className="eq-result" t={`w = ${wText}`}/>
          <p>Como <Tex t={"-\\ln\\tan\\left(\\frac{\\pi}{4} - \\frac{\\varphi}{2}\\right) = \\ln\\tan\\left(\\frac{\\pi}{4} + \\frac{\\varphi}{2}\\right)"}/>, aparece la fórmula clásica de Mercator:</p>
          <Tex block t={`v = \\ln\\tan\\left(\\frac{\\pi}{4} + \\frac{\\varphi}{2}\\right) = ${n6(math.wImag)}`}/>
        </div>
        <figure><WPlaneDiagram u={math.wReal} v={math.wImag}/><figcaption>Plano w: una franja de ancho 2π. Cada meridiano es una recta vertical y cada paralelo, una horizontal.</figcaption></figure>
      </article>

      <article className="panel step" id="paso-6">
        <div className="step-head"><span className="step-num">6</span><div><h3>Coordenadas del mapa en kilómetros</h3><p>Se multiplica por el radio de la Tierra, R = {EARTH_RADIUS_KM} km.</p></div></div>
        <Tex block t={"x = R\\,u, \\qquad y = R\\,v"}/>
        <Tex block className="eq-num" t={`x = ${EARTH_RADIUS_KM} \\times ${pz(math.wReal)} = ${n6(math.mercatorXKm, 2)}\\text{ km}`}/>
        <Tex block className="eq-num" t={`y = ${EARTH_RADIUS_KM} \\times ${pz(math.wImag)} = ${n6(math.mercatorYKm, 2)}\\text{ km}`}/>
      </article>

      <article className="panel step" id="paso-7">
        <div className="step-head"><span className="step-num">7</span><div><h3>¿Por qué conserva los ángulos?</h3><p>Las dos transformaciones son conformales, y la composición de transformaciones conformales también lo es.</p></div></div>
        <p><b>a)</b> <Tex t={"f(z) = -i\\ln z"}/> es analítica para <Tex t={"z \\ne 0"}/> y su derivada nunca se anula:</p>
        <Tex block t={"f'(z) = -\\frac{i}{z} \\ne 0, \\qquad |f'(z)| = \\frac{1}{|z|}"}/>
        <p>Una función analítica con <Tex t={"f'(z) \\ne 0"}/> multiplica todas las direcciones por el mismo número <Tex t={"|f'(z)|"}/> y las gira el mismo ángulo <Tex t={"\\arg f'(z)"}/>: el ángulo entre dos curvas no cambia.</p>
        <p><b>b)</b> La proyección estereográfica también es conformal; estira por <Tex t={"\\frac{1}{1 + \\sen\\varphi}"}/> en todas las direcciones.</p>
        <p><b>c)</b> Multiplicando ambas escalas se obtiene la escala de Mercator:</p>
        <Tex block t={"k = \\frac{1}{1 + \\sen\\varphi} \\cdot \\frac{1}{|z|} = \\frac{1}{1 + \\sen\\varphi} \\cdot \\frac{1 + \\sen\\varphi}{\\cos\\varphi} = \\sec\\varphi"}/>
        <Tex block className="eq-num" t={`k = ${n6(math.stereoScale)} \\times ${n6(math.derivative)} = ${n6(math.scale)}, \\qquad k^2 = ${n6(math.areaScale)}`}/>
        <p className="check">Las longitudes se multiplican por <Tex t={"k"}/> y las áreas por <Tex t={"k^2"}/>: por eso Groenlandia se ve enorme en Mercator, aunque su forma local y sus ángulos se conservan. La comprobación numérica está en la pestaña «Mapa de Mercator».</p>
      </article>
    </section>}

    <footer className="lab-footer">COMPLEXLAB · Simulación educativa de variable compleja, proyección estereográfica y Mercator. Los contornos continentales son esquemáticos.</footer>

    {tourIndex >= 0 && tourIndex < TOUR_STEPS.length && <TutorialOverlay index={tourIndex} onSkip={closeTour} onNext={nextTour} onPrev={prevTour}/>}
  </main>;
}
