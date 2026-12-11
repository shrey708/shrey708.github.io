// The landscape picture, shared by the home page background and the
// walkthrough on the optimization page.
//
// A landscape of valleys, lower is better, one valley deepest. Searchers:
//   - descend the slope with momentum (real gradient descent), and
//   - in the "quantum" phase, a searcher stuck in a shallower valley may jump
//     through a narrow ridge to a deeper one. That jump is an illustration of
//     tunnelling: a simple rule, nothing quantum runs or is simulated.
// The visitor's cursor raises a hill that the searchers reroute around.
//
// Rendering: the landscape is computed on the graphics card (WebGL 2) at the
// screen's full resolution, one evaluation per device pixel, so it stays
// sharp on high-density displays. Without WebGL 2 it falls back to a
// lower-resolution picture computed on the CPU and scaled up. The searchers
// are drawn on a second canvas on top.
import { makeWells, descend, basin, blend } from '../lib/landscape.js';

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = (s) => { const n = parseInt(s.trim().slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const MAX_WELLS = 8;

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

// The same height and colour rules as the CPU path below, per pixel.
const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uAr;
uniform vec4 uW[${MAX_WELLS}];
uniform int uN;
uniform vec4 uHill;
uniform vec3 uS1, uS2, uS3, uP;
out vec4 outColor;
float heightAt(vec2 p) {
  float f = 0.0;
  for (int i = 0; i < ${MAX_WELLS}; i++) {
    if (i >= uN) break;
    vec4 w = uW[i];
    vec2 d = p - w.xy;
    f -= w.z * exp(-dot(d, d) / (2.0 * w.w * w.w));
  }
  if (uHill.z > 0.0) {
    vec2 d = p - uHill.xy;
    f += uHill.z * exp(-dot(d, d) / (2.0 * uHill.w * uHill.w));
  }
  return f;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = vec2(uv.x * uAr, 1.0 - uv.y);
  float v = clamp((heightAt(p) + 1.05) / 1.6, 0.0, 1.0);
  float u = clamp(v / 0.62, 0.0, 1.0);
  vec3 col = u < 0.5 ? mix(uS1, uS2, u * 2.0) : mix(uS2, uS3, u * 2.0 - 1.0);
  col = mix(col, uP, smoothstep(0.08, 0.7, v));
  // Contour lines every 1/13 of the height range, about 1.3 device pixels
  // wide and anti-aliased at any resolution.
  float c = v * 13.0;
  float dist = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 1e-5);
  float line = v < 0.66 ? 1.0 - 0.2 * (1.0 - smoothstep(0.0, 1.3, dist)) : 1.0;
  outColor = vec4(col * line, 1.0);
}`;

// ASCII style: the same landscape, sampled once per character cell and drawn
// as a glyph from a brightness ramp. Deep valleys get dense glyphs (@ % #),
// slopes get lighter ones (* + =), and flat ground fades to dots and blanks.
// A slow, faint flicker at the edges of each band gives it a live feel.
export const RAMP = ' .:-=+*#%@';
const FRAG_ASCII = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uAr;
uniform vec4 uW[${MAX_WELLS}];
uniform int uN;
uniform vec4 uHill;
uniform vec3 uS1, uS2, uS3, uP;
uniform vec2 uCell;
uniform float uTime;
uniform sampler2D uAtlas;
uniform vec4 uQuiet[4];
uniform vec4 uQuietLv;
uniform int uNQ;
out vec4 outColor;
float heightAt(vec2 p) {
  float f = 0.0;
  for (int i = 0; i < ${MAX_WELLS}; i++) {
    if (i >= uN) break;
    vec4 w = uW[i];
    vec2 d = p - w.xy;
    f -= w.z * exp(-dot(d, d) / (2.0 * w.w * w.w));
  }
  if (uHill.z > 0.0) {
    vec2 d = p - uHill.xy;
    f += uHill.z * exp(-dot(d, d) / (2.0 * uHill.w * uHill.w));
  }
  return f;
}
float hash(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 cell = floor(px / uCell);
  vec2 centre = (cell + 0.5) * uCell / uRes;
  vec2 p = vec2(centre.x * uAr, centre.y);
  float v = clamp((heightAt(p) + 1.05) / 1.6, 0.0, 1.0);
  float u = clamp(v / 0.62, 0.0, 1.0);
  vec3 col = u < 0.5 ? mix(uS1, uS2, u * 2.0) : mix(uS2, uS3, u * 2.0 - 1.0);
  // Wider ramp than the smooth style, so the high ground still carries
  // light characters instead of going blank.
  float b = 1.0 - smoothstep(0.04, 0.96, v);
  b += (hash(cell + floor(uTime * 6.0)) - 0.5) * 0.06;
  float n = ${RAMP.length}.0;
  float idx = clamp(floor(b * (n - 1.0) + 0.5), 0.0, n - 1.0);
  vec2 local = fract(px / uCell);
  float glyph = texture(uAtlas, vec2((idx + local.x) / n, local.y)).a;
  // Lift the colours toward white a little and keep even the faintest
  // characters clearly visible on the dark ground.
  vec3 ink = mix(col, vec3(1.0), 0.12 + 0.10 * b) * (0.85 + 0.35 * b);
  // Behind the headline and the link the characters fade almost away, so
  // the text always sits on near-plain ground. The fade is per cell, with a
  // soft border two cells wide.
  float quiet = 1.0;
  vec2 cc = (cell + 0.5) * uCell;
  for (int i = 0; i < 4; i++) {
    if (i >= uNQ) break;
    vec4 r = uQuiet[i];
    vec2 d = max(max(r.xy - cc, cc - r.zw), 0.0);
    float edge = length(d) / uCell.y;
    quiet = min(quiet, mix(uQuietLv[i], 1.0, smoothstep(0.0, 1.0, edge)));
  }
  outColor = vec4(mix(uP, clamp(ink, 0.0, 1.0), glyph * (0.6 + 0.4 * b) * quiet), 1.0);
}`;
const FRAG_HALF = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uAr;
uniform vec4 uW[${MAX_WELLS}];
uniform int uN;
uniform vec4 uHill;
uniform vec3 uS1, uS2, uS3, uP;
uniform vec2 uCell;
uniform float uTime;
uniform sampler2D uAtlas;
uniform vec4 uQuiet[4];
uniform vec4 uQuietLv;
uniform int uNQ;
out vec4 outColor;
float heightAt(vec2 p) {
  float f = 0.0;
  for (int i = 0; i < ${MAX_WELLS}; i++) {
    if (i >= uN) break;
    vec4 w = uW[i];
    vec2 d = p - w.xy;
    f -= w.z * exp(-dot(d, d) / (2.0 * w.w * w.w));
  }
  if (uHill.z > 0.0) {
    vec2 d = p - uHill.xy;
    f += uHill.z * exp(-dot(d, d) / (2.0 * uHill.w * uHill.w));
  }
  return f;
}
float hash(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 cell = floor(px / uCell);
  vec2 centre = (cell + 0.5) * uCell / uRes;
  vec2 p = vec2(centre.x * uAr, centre.y);
  float v = clamp((heightAt(p) + 1.05) / 1.6, 0.0, 1.0);
  float u = clamp(v / 0.62, 0.0, 1.0);
  vec3 col = u < 0.5 ? mix(uS1, uS2, u * 2.0) : mix(uS2, uS3, u * 2.0 - 1.0);
  // Keep real empty space on the high ground, like a printed halftone.
  float b = 1.0 - smoothstep(0.12, 0.82, v);
  b = clamp(b + (hash(cell + floor(uTime * 4.0)) - 0.5) * 0.04, 0.0, 1.0);
  if (b < 0.1) { outColor = vec4(uP, 1.0); return; }
  // Halftone: each square cell holds one shape, chosen and sized by depth.
  // High ground is a tiny dot, then a ring, a disc, and in the deepest
  // valleys a rounded square. Distances are in device pixels, so the edge
  // is anti-aliased over one pixel.
  float s = uCell.x;
  vec2 q = (fract(px / uCell) - 0.5) * s;
  float d;
  if (b < 0.3) {
    d = length(q) - mix(0.05, 0.13, (b - 0.1) / 0.2) * s;
  } else if (b < 0.55) {
    float r = mix(0.22, 0.32, (b - 0.3) / 0.25) * s;
    d = abs(length(q) - r) - max(0.6, 0.055 * s);
  } else if (b < 0.8) {
    d = length(q) - mix(0.30, 0.40, (b - 0.55) / 0.25) * s;
  } else {
    float r = mix(0.34, 0.43, (b - 0.8) / 0.2) * s, k = 0.12 * s;
    vec2 e = abs(q) - vec2(r - k);
    d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - k;
  }
  float cov = clamp(0.5 - d, 0.0, 1.0);
  vec3 ink = mix(col, vec3(1.0), 0.12 + 0.10 * b) * (0.85 + 0.35 * b);
  float quiet = 1.0;
  vec2 cc = (cell + 0.5) * uCell;
  for (int i = 0; i < 4; i++) {
    if (i >= uNQ) break;
    vec4 r = uQuiet[i];
    vec2 d = max(max(r.xy - cc, cc - r.zw), 0.0);
    float edge = length(d) / uCell.y;
    quiet = min(quiet, mix(uQuietLv[i], 1.0, smoothstep(0.0, 1.0, edge)));
  }
  outColor = vec4(mix(uP, clamp(ink, 0.0, 1.0), cov * (0.3 + 0.7 * b * b) * quiet), 1.0);
}`;


function makeGL(canvas, style) {
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, style === 'ascii' ? FRAG_ASCII : style === 'halftone' ? FRAG_HALF : FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = (n) => gl.getUniformLocation(prog, n);
  return { gl, U: { res: u('uRes'), ar: u('uAr'), w: u('uW'), n: u('uN'), hill: u('uHill'), s1: u('uS1'), s2: u('uS2'), s3: u('uS3'), p: u('uP'), cell: u('uCell'), time: u('uTime'), atlas: u('uAtlas'), quiet: u('uQuiet'), lv: u('uQuietLv'), nq: u('uNQ') } };
}

// container: an element with position set. Two canvases are added inside it.
export function createLandscape(container, opts = {}) {
  const make = () => {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    container.append(c);
    return c;
  };
  const glCanvas = make();
  const canvas = make();
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const ascii = opts.style === 'ascii';
  const half = opts.style === 'halftone';
  const grid = ascii || half;
  let G = null;
  try { G = makeGL(glCanvas, opts.style); } catch { G = null; }
  if (!G) glCanvas.remove();
  // CPU fallback only.
  const heat = document.createElement('canvas');
  const hctx = heat.getContext('2d');

  const tokens = opts.tokens || document.documentElement;
  const count = opts.count || ((w) => (w < 700 ? 150 : 280));
  const TRAIL = 7;
  const g = [0, 0];

  let W = 0, H = 0, ar = 1, lastW = 0, dpr = 1, img = null, pal = null;
  let wells = null, from = null, to = null;
  let hill = null, hillTarget = null, lastHill = '';
  let P = [];
  let phase = 'problem';
  let dirty = true;
  let base = null;
  let paintedHill = null;
  // Adaptive sharpness: start at the screen's full resolution, and step down
  // only if this device cannot keep a smooth frame rate.
  let glScale = 1, ema = 16, slow = 0, lastT = 0;
  // Character cell size in CSS pixels, for the ASCII style.
  const cellCSS = () => (half ? (W < 700 ? [10, 10] : [12, 12]) : W < 700 ? [8, 14] : [10, 18]);
  const glyphFont = (h) => `600 ${Math.round(h * 0.74)}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;

  const wide = () => ar > 1.25;
  const box = () => (wide() ? { x0: 0.06, x1: 0.94, y0: 0.12, y1: 0.88 } : { x0: 0.1, x1: 0.9, y0: 0.12, y1: 0.9 });
  const scale = () => (wide() ? 1 : 0.5);
  const fresh = () => makeWells((Math.random() * 2 ** 31) | 0, ar, box(), wide() ? 7 : 5, scale());

  function readPalette() {
    const cs = getComputedStyle(tokens);
    const v = (n) => cs.getPropertyValue(n).trim();
    pal = { ink: v('--ink'), quantum: v('--quantum'), paperCss: v('--paper-hex'), stops: [hex(v('--splash-1')), hex(v('--splash-2')), hex(v('--splash-3'))], paper: hex(v('--paper-hex')) };
    if (G) {
      const { gl, U } = G;
      const f = (c) => c.map((x) => x / 255);
      gl.uniform3fv(U.s1, f(pal.stops[0]));
      gl.uniform3fv(U.s2, f(pal.stops[1]));
      gl.uniform3fv(U.s3, f(pal.stops[2]));
      gl.uniform3fv(U.p, f(pal.paper));
    }
    dirty = true;
  }

  function scatter() {
    const n = count(W);
    P = Array.from({ length: n }, () => ({ x: Math.random() * ar, y: Math.random(), vx: 0, vy: 0, hop: null, hist: [] }));
  }

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = container.clientWidth;
    H = container.clientHeight;
    if (!W || !H) return false;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const newAr = W / H;
    if (G) {
      glScale = dpr;
      sizeGL();
    } else {
      heat.width = Math.round(clamp(W / 4, 120, 360));
      heat.height = Math.max(40, Math.round(heat.width / newAr));
      img = hctx.createImageData(heat.width, heat.height);
      base = new Float32Array(heat.width * heat.height);
    }
    dirty = true;
    // Phones change height as the address bar moves, so only a change of
    // width starts a new landscape.
    if (!wells || W !== lastW) {
      lastW = W;
      ar = newAr;
      wells = fresh();
      from = to = wells;
      scatter();
    }
    return true;
  }

  const share = () => (P.length ? Math.round((100 * P.filter((p) => !p.hop && basin(to, p.x, p.y) === 0).length) / P.length) : 0);

  function setPhase(id) {
    phase = id;
    if (id === 'problem') {
      from = wells;
      to = fresh();
      scatter();
    }
  }

  // u is how far through the current phase we are, from 0 to 1.
  function step(dt, u) {
    if (hillTarget) {
      if (!hill) hill = { x: hillTarget.x, y: hillTarget.y, a: 0, s: 0.11 * scale() };
      hill.x += (hillTarget.x - hill.x) * 0.25;
      hill.y += (hillTarget.y - hill.y) * 0.25;
      hill.a += (0.6 - hill.a) * 0.15;
    } else if (hill) {
      hill.a *= 0.9;
      if (hill.a < 0.01) hill = null;
    }

    if (phase === 'problem') {
      wells = blend(from, to, smooth(0, 0.85, u));
      dirty = true;
      return;
    }
    if (wells !== to) { wells = to; dirty = true; }
    const noise = phase === 'nn' ? 0.0009 * (1 - u) : 0;
    for (const p of P) {
      if (p.hop) {
        p.hop.u = Math.min(1, p.hop.u + dt / 420);
        const e = smooth(0, 1, p.hop.u);
        p.x = p.hop.x0 + (p.hop.x1 - p.hop.x0) * e;
        p.y = p.hop.y0 + (p.hop.y1 - p.hop.y0) * e;
        if (p.hop.u >= 1) { p.hop = null; p.vx = p.vy = 0; }
      } else {
        descend(wells, p, hill, g);
        if (noise) { p.x += (Math.random() - 0.5) * noise; p.y += (Math.random() - 0.5) * noise; }
        p.x = clamp(p.x, 0.005, ar - 0.005);
        p.y = clamp(p.y, 0.005, 0.995);
        // Tunnelling rule (illustration): only from a shallower valley to a
        // deeper one, and less likely the wider the ridge between them.
        if (phase === 'quantum' && Math.random() < 0.02) {
          const here = basin(wells, p.x, p.y);
          if (here > 0) {
            const k = (Math.random() * wells.length) | 0;
            const w = wells[k];
            const d = Math.hypot(w.x - p.x, w.y - p.y);
            if (k !== here && w.a > wells[here].a + 0.05 && Math.random() < Math.exp(-d / (0.3 * scale()))) {
              const a = Math.random() * 6.283, r = Math.random() * w.s * 0.35;
              p.hop = { x0: p.x, y0: p.y, x1: w.x + Math.cos(a) * r, y1: w.y + Math.sin(a) * r, u: 0 };
            }
          }
        }
      }
      p.hist.push(p.x, p.y);
      if (p.hist.length > TRAIL * 2) p.hist.splice(0, 2);
    }
  }

  /* ---- GPU path ---- */
  function sizeGL() {
    glCanvas.width = Math.round(W * glScale);
    glCanvas.height = Math.round(H * glScale);
    G.gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    if (ascii) buildAtlas();
    if (half) G.gl.uniform2f(G.U.cell, ...cellCSS().map((v) => Math.round(v * glScale)));
  }
  // Draw the ramp's characters once, white on clear, into a texture.
  function buildAtlas() {
    const { gl, U } = G;
    const [cw, ch] = cellCSS().map((v) => Math.round(v * glScale));
    const a = document.createElement('canvas');
    a.width = cw * RAMP.length;
    a.height = ch;
    const c = a.getContext('2d');
    c.fillStyle = '#fff';
    c.font = glyphFont(ch);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    [...RAMP].forEach((g, i) => c.fillText(g, i * cw + cw / 2, ch / 2 + 0.5));
    if (!G.tex) G.tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, G.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, a);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.atlas, 0);
    gl.uniform2f(U.cell, cw, ch);
  }
  function watchSpeed() {
    const now = performance.now();
    const dt = now - lastT;
    lastT = now;
    if (dt <= 0 || dt > 200) return; // paused, hidden or scrolled away
    ema = ema * 0.9 + dt * 0.1;
    slow = ema > 28 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 45 && glScale > 1) {
      glScale = Math.max(1, glScale * 0.75);
      slow = 0;
      sizeGL();
      dirty = true;
    }
  }
  let quietRects = [];
  function paintGL() {
    const { gl, U } = G;
    if (grid) {
      const k = glCanvas.width / W, q = new Float32Array(16);
      quietRects.slice(0, 4).forEach((r, i) => q.set([r.left * k, r.top * k, r.right * k, r.bottom * k], i * 4));
      gl.uniform4fv(U.quiet, q);
      const lv = [0, 1, 2, 3].map((i) => (quietRects[i] && quietRects[i].level != null ? quietRects[i].level : 0.12));
      gl.uniform4f(U.lv, ...lv);
      gl.uniform1i(U.nq, Math.min(4, quietRects.length));
    }
    gl.uniform2f(U.res, glCanvas.width, glCanvas.height);
    gl.uniform1f(U.ar, ar);
    const arr = new Float32Array(MAX_WELLS * 4);
    wells.slice(0, MAX_WELLS).forEach((w, i) => arr.set([w.x, w.y, w.a, w.s], i * 4));
    gl.uniform4fv(U.w, arr);
    gl.uniform1i(U.n, Math.min(MAX_WELLS, wells.length));
    gl.uniform4f(U.hill, hill ? hill.x : 0, hill ? hill.y : 0, hill ? hill.a : 0, hill ? hill.s : 1);
    if (grid) gl.uniform1f(U.time, performance.now() / 1000);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /* ---- CPU fallback: cached field, repaint only near the hill ---- */
  function valleys(x, y) {
    let f = 0;
    for (const w of wells) {
      const d2 = (x - w.x) ** 2 + (y - w.y) ** 2;
      const r2 = 2 * w.s * w.s;
      if (d2 < 6 * r2) f -= w.a * Math.exp(-d2 / r2);
    }
    return f;
  }
  const hillAt = (hl, x, y) => {
    if (!hl) return 0;
    const d2 = (x - hl.x) ** 2 + (y - hl.y) ** 2, r2 = 2 * hl.s * hl.s;
    return d2 < 6 * r2 ? hl.a * Math.exp(-d2 / r2) : 0;
  };
  function colour(o, h) {
    const [s1, s2, s3] = pal.stops, pp = pal.paper, data = img.data;
    const v = clamp((h + 1.05) / 1.6);
    const u = clamp(v / 0.62);
    const a = u < 0.5 ? s1 : s2, b = u < 0.5 ? s2 : s3, k = u < 0.5 ? u * 2 : u * 2 - 1;
    const fade = smooth(0.08, 0.7, v);
    const c = (v * 13) % 1;
    const line = v < 0.66 ? 1 - 0.18 * (1 - smooth(0, 0.07, Math.min(c, 1 - c))) : 1;
    for (let ch = 0; ch < 3; ch++) {
      const col = a[ch] + (b[ch] - a[ch]) * k;
      data[o + ch] = (col + (pp[ch] - col) * fade) * line;
    }
    data[o + 3] = 255;
  }
  function hillBox(hl) {
    const gw = heat.width, gh = heat.height, r = hl.s * 2.5;
    return [Math.max(0, Math.floor(((hl.x - r) / ar) * gw)), Math.max(0, Math.floor((hl.y - r) * gh)),
      Math.min(gw, Math.ceil(((hl.x + r) / ar) * gw)), Math.min(gh, Math.ceil((hl.y + r) * gh))];
  }
  function paintBox(i0, j0, i1, j1, hl) {
    const gw = heat.width, gh = heat.height;
    for (let j = j0; j < j1; j++) {
      const y = (j + 0.5) / gh;
      for (let i = i0; i < i1; i++) {
        const n = j * gw + i;
        colour(n * 4, base[n] + hillAt(hl, ((i + 0.5) / gw) * ar, y));
      }
    }
  }
  function paintCPU() {
    const gw = heat.width, gh = heat.height;
    if (dirty) {
      for (let j = 0; j < gh; j++) {
        const y = (j + 0.5) / gh;
        for (let i = 0; i < gw; i++) base[j * gw + i] = valleys(((i + 0.5) / gw) * ar, y);
      }
      paintBox(0, 0, gw, gh, hill);
      hctx.putImageData(img, 0, 0);
    } else {
      const boxes = [paintedHill, hill].filter(Boolean).map(hillBox);
      if (boxes.length) {
        const i0 = Math.min(...boxes.map((b) => b[0])), j0 = Math.min(...boxes.map((b) => b[1]));
        const i1 = Math.max(...boxes.map((b) => b[2])), j1 = Math.max(...boxes.map((b) => b[3]));
        paintBox(i0, j0, i1, j1, hill);
        hctx.putImageData(img, 0, 0, i0, j0, i1 - i0, j1 - j0);
      }
    }
    paintedHill = hill ? { ...hill } : null;
  }

  // dimRect: one box, or a list of boxes, where searchers are drawn faintly.
  function draw(dimRect) {
    quietRects = dimRect ? [].concat(dimRect) : [];
    const hk = hill ? `${hill.x.toFixed(4)},${hill.y.toFixed(4)},${hill.a.toFixed(3)}` : '';
    const changed = dirty || hk !== lastHill;
    lastHill = hk;
    if (G) {
      watchSpeed();
      if (changed || dirty || grid) paintGL();
      ctx.clearRect(0, 0, W, H);
    } else {
      if (changed) paintCPU();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(heat, 0, 0, W, H);
    }
    dirty = false;

    const X = (x) => (x / ar) * W, Y = (y) => y * H;
    const pad = 14;
    const rects = dimRect ? [].concat(dimRect) : [];
    // Boxes with a level only dim the ground; searchers cross them unless
    // the box says skip.
    const behind = (x, y) => rects.some((r) => (r.level == null || r.skip) && x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad);
    if (half && G) {
      // Searchers sit on the halftone grid: a bright white square, a faint
      // dot where it just was, and a blue ring while it tunnels.
      const [cw] = cellCSS();
      const at = (x, y) => [Math.floor(X(x) / cw) * cw, Math.floor(Y(y) / cw) * cw];
      for (const p of P) {
        const [cx, cy] = at(p.x, p.y);
        if (behind(cx + cw / 2, cy + cw / 2)) continue;
        // Trail: the cells it passed through, as small squares that fade
        // with age, so each searcher leaves a visible path down the slope.
        const h = p.hist, seen = new Set([cx + ',' + cy]);
        for (let k = h.length - 2; k >= 0; k -= 2) {
          const [tx, ty] = at(h[k], h[k + 1]);
          const key = tx + ',' + ty;
          if (seen.has(key) || behind(tx + cw / 2, ty + cw / 2)) continue;
          seen.add(key);
          ctx.globalAlpha = 0.12 + 0.5 * (k / h.length);
          ctx.fillStyle = p.hop ? pal.quantum : pal.ink;
          ctx.fillRect(tx + cw * 0.34, ty + cw * 0.34, cw * 0.32, cw * 0.32);
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = pal.paperCss;
        ctx.fillRect(cx, cy, cw, cw);
        if (p.hop) {
          ctx.strokeStyle = pal.quantum;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(cx + cw / 2, cy + cw / 2, cw * 0.36, 0, 6.283);
          ctx.stroke();
          ctx.fillStyle = pal.quantum;
          ctx.beginPath();
          ctx.arc(cx + cw / 2, cy + cw / 2, cw * 0.12, 0, 6.283);
          ctx.fill();
        } else {
          ctx.fillStyle = pal.ink;
          ctx.beginPath();
          ctx.roundRect(cx + cw * 0.22, cy + cw * 0.22, cw * 0.56, cw * 0.56, cw * 0.1);
          ctx.fill();
        }
      }
      return;
    }
    if (ascii && G) {
      // Searchers snap to the character grid: a bright + for each, a fading
      // dot where it just was, and a blue ψ while it tunnels.
      const [cw, chh] = cellCSS();
      const at = (x, y) => [Math.floor(X(x) / cw) * cw, Math.floor(Y(y) / chh) * chh];
      ctx.font = glyphFont(chh);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const p of P) {
        const [cx, cy] = at(p.x, p.y);
        // Behind text, a searcher is not drawn at all: a bright glyph there
        // would compete with the letters.
        if (behind(cx + cw / 2, cy + chh / 2)) continue;
        const dim = 1;
        const h = p.hist;
        if (h.length >= 6 && !p.hop) {
          const [tx, ty] = at(h[0], h[1]);
          if (tx !== cx || ty !== cy) {
            ctx.globalAlpha = 0.35 * dim;
            ctx.fillStyle = pal.ink;
            ctx.fillText('.', tx + cw / 2, ty + chh / 2);
          }
        }
        ctx.globalAlpha = dim;
        ctx.fillStyle = pal.paperCss;
        ctx.fillRect(cx, cy, cw, chh);
        ctx.fillStyle = p.hop ? pal.quantum : pal.ink;
        ctx.fillText(p.hop ? 'ψ' : '+', cx + cw / 2, cy + chh / 2 + 0.5);
      }
      ctx.globalAlpha = 1;
      return;
    }
    ctx.lineCap = 'round';
    for (const p of P) {
      const dim = behind(X(p.x), Y(p.y)) ? 0.3 : 1;
      const h = p.hist;
      if (h.length >= 4) {
        ctx.strokeStyle = p.hop ? pal.quantum : pal.ink;
        ctx.globalAlpha = (p.hop ? 0.9 : 0.28) * dim;
        ctx.lineWidth = p.hop ? 2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(X(h[0]), Y(h[1]));
        for (let k = 2; k < h.length; k += 2) ctx.lineTo(X(h[k]), Y(h[k + 1]));
        ctx.stroke();
      }
      ctx.globalAlpha = dim;
      ctx.fillStyle = p.hop ? pal.quantum : pal.ink;
      ctx.beginPath();
      ctx.arc(X(p.x), Y(p.y), p.hop ? 3.2 : 1.9, 0, 6.283);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Pointer position, given in viewport pixels, as landscape coordinates.
  function point(clientX, clientY) {
    const r = container.getBoundingClientRect();
    return { x: clamp((clientX - r.left) / r.width) * ar, y: clamp((clientY - r.top) / r.height) };
  }

  readPalette();
  return {
    resize, setPhase, step, draw, share, point, readPalette,
    setHill: (p) => (hillTarget = p),
    mode: G ? (ascii ? 'ascii' : half ? 'halftone' : 'webgl') : 'cpu',
    get sharpness() { return G ? +(glScale / dpr).toFixed(2) : 0; },
    get size() { return { W, H }; },
    get count() { return P.length; },
  };
}
