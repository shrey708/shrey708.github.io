// The optimization problem behind the landscape pictures: a smooth surface of
// valleys, where lower is better and one valley is the deepest. No DOM code
// here, so it can be tested on its own.
import { rng } from './rng.js';

// A landscape is a handful of wells. Well 0 is always the deepest and sits
// near the middle. The others come in mirrored pairs, one left and one right
// of the middle at about the same distance and depth, so the picture is
// balanced across the width. `ar` is the area's width over its height.
export function makeWells(seed, ar, box = { x0: 0.06, x1: 0.94, y0: 0.14, y1: 0.86 }, n = 7, scale = 1) {
  const r = rng(seed);
  const mid = (box.x0 + box.x1) / 2;
  const half = (box.x1 - box.x0) / 2;
  const yAt = (f) => box.y0 + f * (box.y1 - box.y0);
  const far = (w, list, gap) => list.every((o) => Math.hypot(o.x - w.x, o.y - w.y) > gap);
  const wells = [{ x: (mid + (r() - 0.5) * half * 0.12) * ar, y: yAt(0.35 + 0.3 * r()), a: 1, s: 0.15 * scale }];
  let guard = 0;
  while (wells.length < n && guard++ < 6000) {
    const gap = (guard < 3500 ? 0.3 : 0.2) * scale;
    const d = half * (0.3 + 0.7 * r());
    const a = 0.42 + 0.3 * r();
    const sz = (0.1 + 0.06 * r()) * scale;
    const left = { x: (mid - d) * ar, y: yAt(r()), a, s: sz };
    const right = { x: (mid + d * (0.88 + 0.24 * r())) * ar, y: yAt(r()), a: a * (0.92 + 0.16 * r()), s: sz * (0.9 + 0.2 * r()) };
    if (wells.length + 1 >= n) {
      // One slot left: an odd count, so put the last well on whichever side is lighter.
      const mass = (side) => wells.slice(1).filter((w) => (side < 0 ? w.x < mid * ar : w.x > mid * ar)).reduce((m, w) => m + w.a * w.s * w.s, 0);
      const pick = mass(-1) <= mass(1) ? left : right;
      if (far(pick, wells, gap)) wells.push(pick);
      continue;
    }
    if (far(left, wells, gap) && far(right, wells, gap) && Math.hypot(left.x - right.x, left.y - right.y) > gap) wells.push(left, right);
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
