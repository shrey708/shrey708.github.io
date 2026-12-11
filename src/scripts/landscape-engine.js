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
uniform float uFlow;
uniform float uIntro;
uniform float uLight;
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
float vnoise(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 x) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(x); x = x * 2.03 + vec2(17.1, 9.3); a *= 0.5; }
  return s;
}
vec2 rot(vec2 d, float a) { float c = cos(a), s = sin(a); return vec2(c * d.x - s * d.y, s * d.x + c * d.y); }
float box(vec2 q, vec2 h) { vec2 e = abs(q) - h; return length(max(e, 0.0)) + min(max(e.x, e.y), 0.0); }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 cell = floor(px / uCell);
  vec2 centre = (cell + 0.5) * uCell / uRes;
  vec2 p = vec2(centre.x * uAr, centre.y);
  float v = clamp((heightAt(p) + 1.05) / 1.6, 0.0, 1.0);
  // On the light ground blue leads: violet and pink only in the deepest
  // valleys.
  float u = clamp(v / mix(0.62, 0.36, uLight), 0.0, 1.0);
  vec3 col = u < 0.5 ? mix(uS1, uS2, u * 2.0) : mix(uS2, uS3, u * 2.0 - 1.0);
  float b0 = 1.0 - smoothstep(0.12, 0.82, v);

  // Flow: a slowly turning vortex around the centre of the screen, with
  // domain-warped noise churning inside it. The cursor twists the flow
  // around itself.
  vec2 c = vec2(0.5 * uAr, 0.5);
  vec2 fp = p;
  if (uHill.z > 0.0) {
    vec2 hd = fp - uHill.xy;
    fp = uHill.xy + rot(hd, uHill.z * 4.0 * exp(-dot(hd, hd) / (2.0 * uHill.w * uHill.w)));
  }
  vec2 d = fp - c;
  vec2 q = c + rot(d, uTime * 0.12 + 0.9 / (length(d) + 0.35));
  vec2 w = vec2(fbm(q * 4.5 + vec2(0.0, uTime * 0.3)), fbm(q * 4.5 + vec2(5.2, -uTime * 0.25)));
  float n = fbm(q * 5.0 + 2.2 * w + uTime * 0.1);
  // Broad patches plus thin bright filaments (ridges of the noise), which
  // give the churning, streaky texture of the reference.
  float ridge = 1.0 - abs(2.0 * n - 1.0);
  float lo = mix(0.36, 0.44, uLight);
  float flow = clamp(0.65 * smoothstep(lo, lo + 0.26, n) + 0.55 * pow(ridge, 4.0), 0.0, 1.0);
  float b = max(b0 * (1.0 - 0.7 * uFlow), mix(b0, flow, uFlow));
  // In flow-led areas the colour follows the flow as well as the depth.
  vec3 fcol = mix(flow > 0.6 ? mix(uS2, uS1, (flow - 0.6) / 0.4) : mix(uS3, uS2, flow / 0.6), mix(uS3, uS2, smoothstep(0.8, 1.0, flow) * 0.5), uLight);
  col = mix(col, fcol, uFlow * mix(0.5, 0.8, uLight) * (1.0 - b0));

  // Halftone shape for this cell. A small per-cell jitter mixes shapes at
  // band edges, as in a printed screen.
  float bs = b + (hash(cell * 1.7 + 3.1) - 0.5) * 0.08;
  float s = uCell.x;
  vec2 lq = (fract(px / uCell) - 0.5) * s;
  float sd = 1e5;
  if (bs < 0.1) sd = 1e5;
  else if (bs < 0.22) sd = length(lq) - mix(0.05, 0.12, (bs - 0.1) / 0.12) * s;
  else if (bs < 0.36) sd = min(box(lq, vec2(0.30, 0.06) * s), box(lq, vec2(0.06, 0.30) * s));
  else if (bs < 0.5) sd = abs(length(lq) - 0.28 * s) - max(0.6, 0.055 * s);
  else if (bs < 0.64) sd = min(abs(box(lq, vec2(0.34 * s))) - max(0.6, 0.05 * s), box(lq, vec2(0.12 * s)));
  else if (bs < 0.8) sd = length(lq) - mix(0.32, 0.40, (bs - 0.64) / 0.16) * s;
  else { float r = mix(0.34, 0.43, (bs - 0.8) / 0.2) * s, k = 0.12 * s; sd = box(lq, vec2(r - k)) - k; }
  float cov = clamp(0.5 - sd, 0.0, 1.0);
  // On a dark ground the shapes are lifted toward white; on a light ground
  // they deepen with depth instead, like ink on paper.
  vec3 ink = mix(mix(col, vec3(1.0), 0.12 + 0.10 * b) * (0.85 + 0.35 * b), col * (1.05 - 0.25 * b), uLight);
  float quiet = 1.0;
  vec2 cc = (cell + 0.5) * uCell;
  for (int i = 0; i < 4; i++) {
    if (i >= uNQ) break;
    vec4 r = uQuiet[i];
    vec2 d = max(max(r.xy - cc, cc - r.zw), 0.0);
    float edge = length(d) / uCell.y;
    quiet = min(quiet, mix(uQuietLv[i], 1.0, smoothstep(0.0, 1.0, edge)));
  }
  float grid = cov * mix(0.3 + 0.7 * b * b, 0.35 + 0.65 * b, uLight) * quiet;

  // Intro: a vortex of fine streaks spins in, then hands over to the grid.
  float e = smoothstep(0.0, 1.0, uIntro);
  float streak = 0.0;
  vec3 scol = uS2;
  if (e < 1.0) {
    vec2 dd = px - 0.5 * uRes;
    float rw = max(3.0, 0.42 * s);
    float rr = length(dd) * (1.0 + 0.35 * (1.0 - e));
    float ring = floor(rr / rw);
    float across = abs(fract(rr / rw) - 0.5) * rw;
    float th = atan(dd.y, dd.x) / 6.2832;
    float spd = (0.5 + hash(vec2(ring, 3.0))) * (1.0 + 220.0 / (rr + 80.0));
    float k = 1.0 + floor(hash(vec2(ring, 7.0)) * 3.0);
    float seg = fract((th + uTime * 0.18 * spd + hash(vec2(ring, 1.0))) * k);
    float len = 0.2 + 0.45 * hash(vec2(ring, 11.0));
    float on = step(seg, len) * smoothstep(0.0, len, seg) * step(0.3, hash(vec2(ring, 5.0)));
    streak = on * clamp(1.2 - across, 0.0, 1.0) * (1.0 - e);
    float hc = hash(vec2(ring, 13.0));
    scol = hc < 0.33 ? uS1 : hc < 0.66 ? uS2 : uS3;
    scol = mix(mix(scol, vec3(1.0), 0.2), scol * 0.9, uLight);
  }
  vec3 outc = mix(uP, clamp(ink, 0.0, 1.0), grid * e);
  outColor = vec4(mix(outc, scol, streak), 1.0);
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
  return { gl, U: { res: u('uRes'), ar: u('uAr'), w: u('uW'), n: u('uN'), hill: u('uHill'), s1: u('uS1'), s2: u('uS2'), s3: u('uS3'), p: u('uP'), cell: u('uCell'), time: u('uTime'), atlas: u('uAtlas'), quiet: u('uQuiet'), lv: u('uQuietLv'), nq: u('uNQ'), flow: u('uFlow'), intro: u('uIntro'), light: u('uLight') } };
}

function makeTimer(gl) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return null;
  const pending = [], ms = [];
  let dropped = 0;
  return {
    begin() { const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); return q; },
    end(q) {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(q);
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const p = pending.shift();
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) dropped++;
        else ms.push(gl.getQueryParameter(p, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(p);
      }
    },
    ms, get dropped() { return dropped; },
  };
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
  // Halftone only: how strongly the turbulent flow shapes the grid (0 to 1),
  // and how long the opening swirl lasts.
  const flowAmt = half ? (opts.flow ?? 0.5) : 0;
  const introMs = half ? (opts.intro ?? 0) : 0;
  // Time source. A test harness can pass its own clock so that frames are
  // reproducible; adaptive sharpness is then off, since it reacts to speed.
  const clock = opts.now || (() => performance.now());
  const adaptive = opts.adaptive ?? !opts.now;
  const born = clock();
  const introProgress = () => (introMs ? Math.min(1, (clock() - born) / introMs) : 1);
  let G = null;
  try { G = makeGL(glCanvas, opts.style); } catch { G = null; }
  if (!G) glCanvas.remove();
  // GPU time per frame, measured with timer queries when asked for and when
  // the browser offers EXT_disjoint_timer_query_webgl2. Results arrive a few
  // frames late; any frame the GPU flags as disjoint is dropped.
  const timer = G && opts.gpuTimer ? makeTimer(G.gl) : null;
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
      gl.uniform1f(U.light, pal.paper[0] + pal.paper[1] + pal.paper[2] > 384 ? 1 : 0);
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
    if (!adaptive) return;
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
    if (grid) gl.uniform1f(U.time, (clock() - born) / 1000);
    if (half) {
      gl.uniform1f(U.flow, flowAmt);
      gl.uniform1f(U.intro, introProgress());
    }
    const q = timer && timer.begin();
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (q) timer.end(q);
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
      // During the opening swirl the searchers stay hidden.
      if (introProgress() < 0.85) return;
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
    gpuTimes: timer ? timer.ms : null,
    get gpuDropped() { return timer ? timer.dropped : 0; },
    get renderer() {
      if (!G) return 'cpu';
      const d = G.gl.getExtension('WEBGL_debug_renderer_info');
      return d ? G.gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : G.gl.getParameter(G.gl.RENDERER);
    },
    get canvasSize() { return G ? [glCanvas.width, glCanvas.height] : [0, 0]; },
    get sharpness() { return G ? +(glScale / dpr).toFixed(2) : 0; },
    get size() { return { W, H }; },
    get count() { return P.length; },
  };
}
