// The hero's optimization problem: a smooth landscape of valleys, where lower
// is better and one valley is the deepest. No DOM code here, so it can be
// tested on its own.
import { rng } from './rng.js';

// A landscape is a handful of wells. Well 0 is always the deepest.
// ar is the width of the area in units of its height. The wells are kept
// inside the box [x0, x1] x [y0, y1] so the page can keep text clear of them.
// `scale` shrinks the valleys for narrow screens, where there is less room.
export function makeWells(seed, ar, box = { x0: 0.08, x1: 0.92, y0: 0.14, y1: 0.86 }, n = 6, scale = 1) {
  const r = rng(seed);
  const wells = [];
  let guard = 0;
  while (wells.length < n && guard++ < 4000) {
    const first = wells.length === 0;
    const w = {
      x: (box.x0 + r() * (box.x1 - box.x0)) * ar,
      y: box.y0 + r() * (box.y1 - box.y0),
      a: first ? 1 : 0.42 + 0.3 * r(),
      s: (first ? 0.15 : 0.1 + 0.06 * r()) * scale,
    };
    const minGap = (guard < 2500 ? 0.3 : 0.2) * scale;
    if (wells.every((o) => Math.hypot(o.x - w.x, o.y - w.y) > minGap)) wells.push(w);
  }
  return wells;
}

// Height at a point. `hill` is an optional bump (the visitor's cursor).
export function height(wells, x, y, hill) {
  let f = 0;
  for (const w of wells) f -= w.a * Math.exp(-((x - w.x) ** 2 + (y - w.y) ** 2) / (2 * w.s * w.s));
  if (hill) f += hill.a * Math.exp(-((x - hill.x) ** 2 + (y - hill.y) ** 2) / (2 * hill.s * hill.s));
  return f;
}

// Slope at a point, written into out[0], out[1].
export function slope(wells, x, y, hill, out) {
  let gx = 0;
  let gy = 0;
  for (const w of wells) {
    const k = (w.a * Math.exp(-((x - w.x) ** 2 + (y - w.y) ** 2) / (2 * w.s * w.s))) / (w.s * w.s);
    gx += k * (x - w.x);
    gy += k * (y - w.y);
  }
  if (hill) {
    const k = (hill.a * Math.exp(-((x - hill.x) ** 2 + (y - hill.y) ** 2) / (2 * hill.s * hill.s))) / (hill.s * hill.s);
    gx -= k * (x - hill.x);
    gy -= k * (y - hill.y);
  }
  out[0] = gx;
  out[1] = gy;
  return out;
}

// One step of descent with momentum for a single searcher. The step is
// normalised by the slope's size, as adaptive optimisers do, so searchers on
// nearly flat ground still make progress.
export function descend(wells, p, hill, g, lr = 0.0011, friction = 0.86) {
  slope(wells, p.x, p.y, hill, g);
  const size = Math.hypot(g[0], g[1]) + 0.6;
  p.vx = p.vx * friction - (lr * g[0]) / size;
  p.vy = p.vy * friction - (lr * g[1]) / size;
  p.x += p.vx;
  p.y += p.vy;
}

// Which well a point has settled in, or -1 if none.
export function basin(wells, x, y) {
  let best = -1;
  let bd = Infinity;
  wells.forEach((w, i) => {
    const d = Math.hypot(x - w.x, y - w.y) / w.s;
    if (d < 1.3 && d < bd) { bd = d; best = i; }
  });
  return best;
}

// Blend two landscapes with the same number of wells (t from 0 to 1).
export function blend(a, b, t) {
  const mix = (p, q) => p * (1 - t) + q * t;
  return a.map((w, i) => ({ x: mix(w.x, b[i].x), y: mix(w.y, b[i].y), a: mix(w.a, b[i].a), s: mix(w.s, b[i].s) }));
}
