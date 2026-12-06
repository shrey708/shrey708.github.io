// The landscape picture, shared by the home page background and the
// walkthrough on the optimization page.
//
// A landscape of valleys, lower is better, one valley deepest. Searchers:
//   - descend the slope with momentum (real gradient descent), and
//   - in the "quantum" phase, a searcher stuck in a shallower valley may jump
//     through a narrow ridge to a deeper one. That jump is an illustration of
//     tunnelling: a simple rule, nothing quantum runs or is simulated.
// The visitor's cursor raises a hill that the searchers reroute around.
import { makeWells, height, descend, basin, blend } from '../lib/landscape.js';

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = (s) => { const n = parseInt(s.trim().slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

export function createLandscape(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const heat = document.createElement('canvas');
  const hctx = heat.getContext('2d');
  if (!ctx || !hctx) return null;

  const tokens = opts.tokens || document.documentElement;
  const count = opts.count || ((w) => (w < 700 ? 150 : 280));
  const TRAIL = 7;
  const g = [0, 0];

  let W = 0, H = 0, ar = 1, lastW = 0, img = null, pal = null;
  let wells = null, from = null, to = null;
  let hill = null, hillTarget = null, lastHill = '';
  let P = [];
  let phase = 'problem';
  let dirty = true;        // the valleys changed: repaint everything
  let base = null;         // cached height of the valleys alone, per pixel
  let paintedHill = null;  // the hill as last painted, to repaint only near it

  // Valleys spread across the whole area, balanced either side of the middle.
  const wide = () => ar > 1.25;
  const box = () => (wide() ? { x0: 0.06, x1: 0.94, y0: 0.12, y1: 0.88 } : { x0: 0.1, x1: 0.9, y0: 0.12, y1: 0.9 });
  const scale = () => (wide() ? 1 : 0.5);
  const fresh = () => makeWells((Math.random() * 2 ** 31) | 0, ar, box(), wide() ? 7 : 5, scale());

  function readPalette() {
    const cs = getComputedStyle(tokens);
    const v = (n) => cs.getPropertyValue(n).trim();
    pal = { ink: v('--ink'), quantum: v('--quantum'), stops: [hex(v('--splash-1')), hex(v('--splash-2')), hex(v('--splash-3'))], paper: hex(v('--paper-hex')) };
    dirty = true;
  }

  function scatter() {
    const n = count(W);
    P = Array.from({ length: n }, () => ({ x: Math.random() * ar, y: Math.random(), vx: 0, vy: 0, hop: null, hist: [] }));
  }

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H) return false;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const newAr = W / H;
    // Higher resolution than before: about one sample per 3 to 4 pixels.
    heat.width = Math.round(clamp(W / 4, 120, 360));
    heat.height = Math.max(40, Math.round(heat.width / newAr));
    img = hctx.createImageData(heat.width, heat.height);
    base = new Float32Array(heat.width * heat.height);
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

  // Height of the valleys alone, skipping any valley too far away to matter.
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

  // Colour one pixel of the heat canvas from its height.
  function colour(o, h) {
    const [s1, s2, s3] = pal.stops, pp = pal.paper, data = img.data;
    const v = clamp((h + 1.05) / 1.6);
    const u = clamp(v / 0.62);
    const a = u < 0.5 ? s1 : s2, b = u < 0.5 ? s2 : s3, k = u < 0.5 ? u * 2 : u * 2 - 1;
    const fade = smooth(0.08, 0.7, v);
    // Soft contour lines every 1/13 of the height range.
    const c = (v * 13) % 1;
    const line = v < 0.66 ? 1 - 0.18 * (1 - smooth(0, 0.07, Math.min(c, 1 - c))) : 1;
    for (let ch = 0; ch < 3; ch++) {
      const col = a[ch] + (b[ch] - a[ch]) * k;
      data[o + ch] = (col + (pp[ch] - col) * fade) * line;
    }
    data[o + 3] = 255;
  }

  // Pixel box a hill can affect, in heat-canvas pixels.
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
        const x = ((i + 0.5) / gw) * ar;
        const n = j * gw + i;
        colour(n * 4, base[n] + hillAt(hl, x, y));
      }
    }
  }

  // Repaint the landscape. When only the cursor's hill moved, repaint just
  // the patch around where it was and where it is now.
  function paintHeat() {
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
      if (!boxes.length) return;
      const i0 = Math.min(...boxes.map((b) => b[0])), j0 = Math.min(...boxes.map((b) => b[1]));
      const i1 = Math.max(...boxes.map((b) => b[2])), j1 = Math.max(...boxes.map((b) => b[3]));
      paintBox(i0, j0, i1, j1, hill);
      hctx.putImageData(img, 0, 0, i0, j0, i1 - i0, j1 - j0);
    }
    paintedHill = hill ? { ...hill } : null;
    dirty = false;
  }

  // dimRect: one box, or a list of boxes, where searchers are drawn faintly.
  function draw(dimRect) {
    const hk = hill ? `${hill.x.toFixed(4)},${hill.y.toFixed(4)},${hill.a.toFixed(3)}` : '';
    if (dirty || hk !== lastHill) { lastHill = hk; paintHeat(); }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(heat, 0, 0, W, H);

    const X = (x) => (x / ar) * W, Y = (y) => y * H;
    const pad = 14;
    const rects = dimRect ? [].concat(dimRect) : [];
    const behind = (x, y) => rects.some((r) => x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad);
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
    const r = canvas.getBoundingClientRect();
    return { x: clamp((clientX - r.left) / r.width) * ar, y: clamp((clientY - r.top) / r.height) };
  }

  readPalette();
  return {
    resize, setPhase, step, draw, share, point, readPalette,
    setHill: (p) => (hillTarget = p),
    get size() { return { W, H }; },
    get count() { return P.length; },
  };
}
