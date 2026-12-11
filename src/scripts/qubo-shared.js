// Pieces shared by the worker and by the main-thread fallback (manual clock
// and reduced motion): the temperature schedule, the encoding of the
// population into one RGBA texel per cell, and the side-by-side convergence
// runs of the three methods.
import { createSolver } from './qubo-solver.js';

export const CYCLE = 12;            // seconds per run of the convergence strip

// The population's pace, tuned against the reference video: a low, constant
// temperature; walkers share better solutions with neighbours; a share of
// them move each tick; and small patches of walkers restart from random
// states. The restart rate adapts so that about TARGET of the walkers hold
// the best known energy at any time, so the grid never settles into one
// solution and never stays random.
export const PACE = { T: 0.02, share: 0.16, move: 0.2, radius: 4, target: 0.2 };
export class Pace {
  constructor(ref) { this.ref = ref; this.restart = 0.01; }
  step(S) {
    S.tick(PACE.T, PACE.share, this.restart, PACE.move, PACE.radius);
    let at = 0; for (let w = 0; w < S.W; w++) if (Math.abs(S.energyOf(w) - (this.ref ?? S.best)) < 1e-6) at++;
    at /= S.W;
    this.restart = Math.min(0.08, Math.max(0.0005, this.restart * Math.exp(0.08 * (at - PACE.target) / PACE.target)));
    return at;
  }
}

// Quality 0 (bad) to 1 (best): the walker's rank among all walkers right now
// (ties share a rank), raised to GAMMA to set how much of the grid is inked.
// Ranks keep the picture's density steady for any QUBO, whatever its scale.
export const GAMMA = 0.85;
export function qualities(S, gamma = GAMMA) {
  const W = S.W, idx = new Uint32Array(W), out = new Float32Array(W);
  for (let w = 0; w < W; w++) idx[w] = w;
  idx.sort((a, b) => S.E[b] - S.E[a]);              // worst first
  let i = 0;
  while (i < W) {
    let j = i; while (j + 1 < W && Math.abs(S.E[idx[j + 1]] - S.E[idx[i]]) < 1e-9) j++;
    const r = ((i + j) / 2) / Math.max(1, W - 1);
    for (let k = i; k <= j; k++) out[idx[k]] = Math.pow(r, gamma);
    i = j + 1;
  }
  return out;
}

// R = quality, G = solution family (shape choice), B = method,
// A = flags: 1, 2, 3 = leader marker of method 0, 1, 2; +8 = at the reference energy.
export function encode(S, ref) {
  const W = S.W, data = new Uint8Array(W * 4), q = qualities(S);
  for (let w = 0; w < W; w++) {
    const e = S.energyOf(w);
    data[w * 4] = Math.round(255 * q[w]);
    data[w * 4 + 1] = S.family(w) & 255;
    data[w * 4 + 2] = S.method[w];
    data[w * 4 + 3] = Math.abs(e - ref) < 1e-6 ? 8 : 0;
  }
  const leaders = [0, 1, 2].map((m) => S.leaders(m, 2));
  leaders.forEach((ids, m) => ids.forEach((w) => { data[w * 4 + 3] |= m + 1; }));
  return { data, leaders };
}

// Three independent runs, one per method, each 64 walkers with no sharing,
// restarted at the start of every heat cycle from the same seed, so their
// best-so-far curves compare like with like.
export class Convergence {
  constructor(qubo) {
    this.q = qubo;
    this.known = qubo.known_optimum ?? null;
    this.cycle = -1;
    this.runs = [0, 1, 2].map((m) => createSolver(qubo, 8, 8, 101, { only: m }));
    this.hist = [[], [], []];
  }
  tick(t) {
    const c = Math.floor(t / CYCLE);
    if (c !== this.cycle) { this.cycle = c; this.runs.forEach((r) => r.reset()); this.hist = [[], [], []]; }
    const u = t - c * CYCLE;
    // annealing cools over the run; the other two do not use a temperature
    const T = 0.3 * Math.max(0, 1 - u / (0.8 * CYCLE)) + 0.005;
    this.runs.forEach((r, m) => { r.tick(T, 0); this.hist[m].push([u, r.best]); });
  }
  // The energy the drawing calls best: the known optimum when the QUBO file
  // gives one, else the best any walker has found.
  reference(popBest) { return this.known ?? popBest; }
  curves() { return this.hist.map((h) => h.slice(-400)); }
}
