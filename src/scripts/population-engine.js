// Draws the walker population as a halftone grid: one cell per walker, its
// shape chosen by how good the walker's solution is (and which solution it
// is), on the GPU, with a 2D overlay for the leader markers and the
// convergence strip. Data arrives as one RGBA texel per cell (see
// qubo-shared.js encode).

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uCell;
uniform sampler2D uData;
uniform vec3 uInk, uPale, uViolet, uPink, uP;
uniform float uTime, uIntro;
uniform vec4 uQuiet[4];
uniform int uNQ;
out vec4 outColor;
float box(vec2 q, vec2 h) { vec2 e = abs(q) - h; return length(max(e, 0.0)) + min(max(e.x, e.y), 0.0); }
float hash(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 cell = floor(px / uCell);
  ivec2 ts = textureSize(uData, 0);
  vec4 d = (cell.x < float(ts.x) && cell.y < float(ts.y)) ? texelFetch(uData, ivec2(cell), 0) : vec4(0.0);
  float q = d.r;
  float fam = floor(d.g * 255.0 + 0.5);
  float flags = floor(d.a * 255.0 + 0.5);
  float s = uCell;
  vec2 lq = (fract(px / uCell) - 0.5) * s;
  float edge = max(0.6, 0.06 * s);
  // Shape by quality band; within a band, the solution's family picks the
  // variant, so neighbours holding the same solution draw the same shape.
  float sd = 1e5;
  if (q < 0.12) {
    sd = 1e5;
  } else if (q < 0.32) {
    float v = mod(fam, 4.0), k = (q - 0.12) / 0.2;
    if (v < 2.0) sd = length(lq) - mix(0.08, 0.16, k) * s;
    else if (v < 3.0) sd = min(box(lq, vec2(0.42, 0.09) * s), box(lq, vec2(0.09, 0.42) * s));
    else { float p = 0.24 * s; float dy = abs(mod(lq.y + 0.5 * p, p) - 0.5 * p); sd = max(box(lq, vec2(0.36 * s)), dy - 0.26 * p); }
  } else if (q < 0.58) {
    float v = mod(fam, 4.0);
    if (v < 2.0) sd = abs(length(lq) - 0.28 * s) - edge;
    else if (v < 3.0) sd = max(box(lq, vec2(0.38 * s)), -(length(lq) - 0.17 * s));
    else { float p = 0.22 * s; float dy = abs(mod(lq.y + 0.5 * p, p) - 0.5 * p); sd = max(box(lq, vec2(0.40 * s)), dy - 0.3 * p); }
  } else if (q < 0.82) {
    float v = mod(fam, 2.0);
    if (v < 1.0) sd = length(lq) - mix(0.32, 0.40, (q - 0.58) / 0.24) * s;
    else sd = max(box(lq, vec2(0.40 * s)), -box(lq, vec2(0.13 * s)));
  } else {
    float v = mod(fam, 3.0), r = mix(0.36, 0.44, (q - 0.82) / 0.18) * s;
    if (v < 1.0) sd = box(lq, vec2(r - 0.1 * s)) - 0.1 * s;
    else if (v < 2.0) sd = length(lq) - mix(0.36, 0.41, (q - 0.82) / 0.18) * s;
    else sd = max(box(lq, vec2(0.42 * s)), -(length(lq) - 0.13 * s));
  }
  float cov = clamp(0.5 - sd, 0.0, 1.0);
  // Mostly one blue; a few families in a pale tint; walkers at the best
  // known energy tinted toward violet or pink.
  vec3 ink = mod(fam, 16.0) < 1.0 ? uPale : uInk;
  // a touch of violet or pink, not a full swap, so blue still leads
  if (flags >= 8.0) ink = mix(ink, mod(fam, 2.0) < 1.0 ? uViolet : uPink, 0.45);
  float grid = cov * (0.85 + 0.15 * q);

  // Intro: fine streaks spin in and hand over to the grid. Behind the text
  // they are drawn at half strength so the name stays readable.
  float e = smoothstep(0.0, 1.0, uIntro);
  float streak = 0.0;
  vec3 scol = uInk;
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
    float inText = 0.0;
    for (int i = 0; i < 4; i++) {
      if (i >= uNQ) break;
      vec4 r = uQuiet[i];
      if (px.x > r.x && px.x < r.z && px.y > r.y && px.y < r.w) inText = 1.0;
    }
    streak *= mix(1.0, 0.5, inText);
    float hc = hash(vec2(ring, 13.0));
    scol = hc < 0.8 ? uInk : (hc < 0.9 ? uViolet : uPink);
  }
  vec3 c = mix(uP, ink, grid * e);
  outColor = vec4(mix(c, scol, streak), 1.0);
}`;

const hex = (s) => { const n = parseInt(s.trim().slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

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

// Is the WebGL2 renderer a software one? Checked on a throwaway context
// before any shader is compiled (compiling is slow without a GPU).
export function softwareGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const d = gl.getExtension('WEBGL_debug_renderer_info');
    const r = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(r);
  } catch { return true; }
}

export function createPopulation(container, opts = {}) {
  const make = () => { const c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); container.append(c); return c; };
  const glCanvas = make(), canvas = make();
  const ctx = canvas.getContext('2d');
  const clock = opts.now || (() => performance.now());
  const born = clock();
  const introMs = opts.intro ?? 0;
  const introProgress = () => (introMs ? Math.min(1, (clock() - born) / introMs) : 1);
  let gl = null, U = null, tex = null, timer = null;
  try {
    gl = opts.noGL ? null : glCanvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
    if (gl) {
      const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const u = (n) => gl.getUniformLocation(prog, n);
      U = { res: u('uRes'), cell: u('uCell'), data: u('uData'), ink: u('uInk'), pale: u('uPale'), violet: u('uViolet'), pink: u('uPink'), p: u('uP'), time: u('uTime'), intro: u('uIntro'), quiet: u('uQuiet'), nq: u('uNQ') };
      tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(U.data, 0);
      if (opts.gpuTimer) timer = makeTimer(gl);
    }
  } catch { gl = null; }
  if (!gl) glCanvas.remove();

  let W = 0, H = 0, dpr = 1, scale = 0, cols = 0, rows = 0, pal = null;
  let frame = null, leaders = [[], [], []], curves = [[], [], []], ref = 0, label = '';
  let ema = 16, slow = 0, lastT = 0;
  const cellCSS = () => (W < 700 ? Math.min(10, Math.max(6, Math.round(17 / dpr))) : 12);

  function readPalette() {
    const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
    pal = { ink: v('--halftone-ink') || '#5264db', pale: v('--halftone-pale') || '#c6d2f2', violet: v('--splash-2'), pink: v('--splash-1'), paper: v('--paper-hex'), text: v('--ink'), text2: v('--ink-2'), quantum: v('--quantum'), font: v('--font-body') };
    if (gl) {
      gl.uniform3fv(U.ink, hex(pal.ink)); gl.uniform3fv(U.pale, hex(pal.pale)); gl.uniform3fv(U.violet, hex(pal.violet));
      gl.uniform3fv(U.pink, hex(pal.pink)); gl.uniform3fv(U.p, hex(pal.paper));
    }
  }
  function size() {
    const r = container.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!scale || scale > dpr) scale = dpr;
    // without WebGL the 2D canvas does all the drawing: keep it at CSS size
    if (!gl) dpr = 1;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    if (gl) { glCanvas.width = Math.round(W * scale); glCanvas.height = Math.round(H * scale); gl.viewport(0, 0, glCanvas.width, glCanvas.height); }
    const c = cellCSS();
    cols = Math.ceil(W / c); rows = Math.ceil(H / c);
    return { cols, rows };
  }
  function watchSpeed() {
    if (opts.now) return;
    const now = performance.now(), dt = now - lastT; lastT = now;
    if (dt <= 0 || dt > 200) return;
    ema = ema * 0.9 + dt * 0.1;
    slow = ema > 28 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 45 && scale > 1) { scale = Math.max(1, scale * 0.75); slow = 0; size(); }
  }

  function draw(boxes = []) {
    const c = cellCSS();
    if (gl) {
      watchSpeed();
      if (frame) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, frame), frame = null;
      const k = glCanvas.width / W, q = new Float32Array(16);
      boxes.slice(0, 4).forEach((b, i) => q.set([b.left * k, b.top * k, b.right * k, b.bottom * k], i * 4));
      gl.uniform4fv(U.quiet, q); gl.uniform1i(U.nq, Math.min(4, boxes.length));
      gl.uniform2f(U.res, glCanvas.width, glCanvas.height);
      gl.uniform1f(U.cell, c * k);
      gl.uniform1f(U.time, (clock() - born) / 1000);
      gl.uniform1f(U.intro, introProgress());
      const t = timer && timer.begin();
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (t) timer.end(t);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!gl) drawCPU(c);
    if (introProgress() < 0.9) return;
    drawMarkers(c, boxes);
    if (opts.strip !== false) drawStrip();
  }

  // Fallback without WebGL2: plain discs sized by quality.
  let last = null;
  function drawCPU(c) {
    const d = frame || last; if (!d) return; last = d; frame = null;
    ctx.fillStyle = pal.ink;
    for (let r = 0; r < rows; r++) for (let x = 0; x < cols; x++) {
      const q = d[(r * cols + x) * 4] / 255; if (q < 0.12) continue;
      ctx.beginPath(); ctx.arc(x * c + c / 2, r * c + c / 2, c * (0.12 + 0.3 * q), 0, 6.283); ctx.fill();
    }
  }

  const inBox = (x, y, boxes) => boxes.some((b) => b.skip && x > b.left - 6 && x < b.right + 6 && y > b.top - 6 && y < b.bottom + 6);
  function drawMarkers(c, boxes) {
    const colour = [pal.text, pal.violet, pal.quantum];
    leaders.forEach((ids, m) => ids.forEach((w) => {
      const x = (w % cols) * c + c / 2, y = Math.floor(w / cols) * c + c / 2;
      if (inBox(x, y, boxes) || inBox(x, y, stripBox ? [stripBox] : [])) return;
      ctx.fillStyle = pal.paper; ctx.fillRect(x - c * 0.7, y - c * 0.7, c * 1.4, c * 1.4);
      ctx.fillStyle = colour[m]; ctx.strokeStyle = colour[m]; ctx.lineWidth = Math.max(1.5, c * 0.14);
      ctx.beginPath();
      if (m === 0) ctx.rect(x - c * 0.38, y - c * 0.38, c * 0.76, c * 0.76), ctx.fill();
      else if (m === 1) ctx.arc(x, y, c * 0.42, 0, 6.283), ctx.fill();
      else ctx.arc(x, y, c * 0.36, 0, 6.283), ctx.stroke();
    }));
  }

  // The convergence strip: each method's best energy so far in the current
  // heat cycle, as the gap to the best known energy, on a log scale.
  let stripBox = null;
  function drawStrip() {
    const wide = W >= 700;
    const w = wide ? 340 : Math.min(W - 40, 340), h = 66;
    const x0 = wide ? 92 : (W - w) / 2, y0 = wide ? H - h - 22 : H - h - 76;
    stripBox = { left: x0, right: x0 + w, top: y0, bottom: y0 + h, skip: true };
    ctx.fillStyle = pal.paper; ctx.globalAlpha = 0.92;
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 8); ctx.fill(); ctx.globalAlpha = 1;
    ctx.font = `600 11px ${pal.font}`; ctx.fillStyle = pal.text; ctx.textBaseline = 'alphabetic';
    ctx.fillText(`Live on this page: three solvers, ${label}`, x0 + 10, y0 + 15);
    const px0 = x0 + 10, px1 = x0 + w - 112, py0 = y0 + 24, py1 = y0 + h - 10;
    const span = curves.reduce((m, h2) => Math.max(m, ...h2.map((p) => p[1] - ref)), 1e-9);
    const Y = (gap) => py1 - (1 - Math.log1p(Math.max(0, gap)) / Math.log1p(span)) * (py1 - py0);
    const X = (u) => px0 + Math.min(1, u / 12) * (px1 - px0);
    ctx.strokeStyle = pal.text2; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(px1, py0); ctx.stroke(); ctx.globalAlpha = 1;
    const colour = [pal.text, pal.violet, pal.quantum], names = ['annealing', 'gradient descent', 'tunnelling*'];
    curves.forEach((hist, m) => {
      ctx.strokeStyle = colour[m]; ctx.lineWidth = 1.8; ctx.beginPath();
      hist.forEach(([u, e], i) => (i ? ctx.lineTo(X(u), Y(e - ref)) : ctx.moveTo(X(u), Y(e - ref))));
      ctx.stroke();
      const ly = y0 + 26 + m * 13;
      ctx.fillStyle = colour[m]; ctx.strokeStyle = colour[m];
      ctx.beginPath();
      if (m === 0) ctx.rect(px1 + 12, ly - 7, 7, 7), ctx.fill();
      else if (m === 1) ctx.arc(px1 + 15.5, ly - 3.5, 4, 0, 6.283), ctx.fill();
      else ctx.lineWidth = 1.5, ctx.arc(px1 + 15.5, ly - 3.5, 3.5, 0, 6.283), ctx.stroke();
      ctx.font = `500 10px ${pal.font}`; ctx.fillStyle = pal.text2;
      ctx.fillText(names[m], px1 + 24, ly);
    });
    ctx.font = `500 9px ${pal.font}`; ctx.fillStyle = pal.text2;
    ctx.fillText('top line = best known · *illustration', px0, y0 + h - 1);
  }

  readPalette();
  return {
    mode: gl ? 'population' : 'cpu',
    resize: size,
    setFrame(d, lead, cv, r, l) { frame = d; leaders = lead; curves = cv; ref = r; label = l; },
    draw, readPalette,
    // True while the intro plays or a new frame of data waits to be drawn.
    get needsDraw() { return introProgress() < 1 || frame !== null; },
    // No hardware GPU (a software renderer): animation would cost the page.
    get software() { return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(this.renderer); },
    cellAt(x, y) { const c = cellCSS(); return { c: Math.floor(x / c), r: Math.floor(y / c) }; },
    get grid() { return { cols, rows, cell: cellCSS() }; },
    get sharpness() { return gl ? +(scale / dpr).toFixed(2) : 0; },
    get canvasSize() { return gl ? [glCanvas.width, glCanvas.height] : [canvas.width, canvas.height]; },
    gpuTimes: timer ? timer.ms : null,
    get gpuDropped() { return timer ? timer.dropped : 0; },
    get renderer() {
      if (!gl) return 'cpu';
      const d = gl.getExtension('WEBGL_debug_renderer_info');
      return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    },
  };
}
