// A population of walkers solving one QUBO, one walker per background cell.
//
// Energy of a 0/1 vector x: E(x) = sum_i Q_ii x_i + sum_{i != j} Q_ij x_i x_j
// (+ a constant), with Q symmetric. Every walker holds a real state and its
// exact energy, kept current with O(n) local-field updates per bit flip.
//
// Each walker runs one of three methods, fixed by its cell:
//   0  simulated annealing: Metropolis single-bit flips at a temperature that
//      cycles over time (and rises near the cursor, which heats the cells).
//   1  gradient descent: on the continuous relaxation y in [0,1]^n, with
//      momentum; its state is y rounded. It restarts from a random point
//      once it stops moving.
//   2  tunnelling heuristic (an illustration, not quantum hardware or a
//      simulation of it): greedy single-flip descent to a local minimum,
//      then a jump to the best state two flips away if that is lower; if
//      none is lower, a random kick of a few bits.
// Cells also share: a walker sometimes takes a better solution from a
// neighbour, as in cellular evolutionary algorithms. That is how good
// solutions spread across the grid in patches.

export const METHODS = ['annealing', 'gradient descent', 'tunnelling (illustration)'];

export function rng32(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export function createSolver(qubo, cols, rows, seed = 7, opts = {}) {
  const n = qubo.n, Q = Float64Array.from(qubo.Q.flat()), c0 = qubo.const || 0;
  const W = cols * rows, rand = rng32(seed);
  const diag = new Float64Array(n);
  for (let i = 0; i < n; i++) diag[i] = Q[i * n + i];
  const X = new Uint8Array(W * n);          // states
  const H = new Float64Array(W * n);        // off-diagonal local fields
  const E = new Float64Array(W);            // energies (without the constant)
  const Y = new Float64Array(W * n);        // relaxed point, gradient walkers
  const V = new Float64Array(W * n);        // momentum, gradient walkers
  const heat = new Float32Array(W);         // extra temperature from the cursor
  const method = new Uint8Array(W);
  const stall = new Uint16Array(W);
  // Methods are interleaved so that no method owns a region; opts.only runs
  // one method everywhere (used for the side-by-side convergence runs).
  for (let w = 0; w < W; w++) method[w] = opts.only ?? (w * 7 + ((w / cols) | 0) * 3) % 3;

  const energy = (w) => {
    // E = sum_i x_i (Q_ii + H_i), with H_i = sum_{j != i} Q_ij x_j
    const o = w * n;
    let f = 0; for (let i = 0; i < n; i++) if (X[o + i]) f += diag[i] + H[o + i];
    return f;
  };
  const rebuild = (w) => {
    const o = w * n;
    for (let k = 0; k < n; k++) {
      let h = 0; const r = k * n;
      for (let j = 0; j < n; j++) if (j !== k && X[o + j]) h += Q[r + j];
      H[o + k] = h;
    }
    E[w] = energy(w);
  };
  const flip = (w, k) => {
    const o = w * n, s = X[o + k] ? -1 : 1;
    E[w] += s * (diag[k] + 2 * H[o + k]);
    X[o + k] ^= 1;
    const r = k * n;
    for (let j = 0; j < n; j++) if (j !== k) H[o + j] += s * Q[r + j];
  };
  const dE = (w, k) => (X[w * n + k] ? -1 : 1) * (diag[k] + 2 * H[w * n + k]);
  const randomize = (w) => {
    const o = w * n;
    for (let i = 0; i < n; i++) { X[o + i] = rand() < 0.5 ? 1 : 0; Y[o + i] = rand(); V[o + i] = 0; }
    rebuild(w); stall[w] = 0;
  };
  for (let w = 0; w < W; w++) randomize(w);

  // A scale for temperatures and for drawing: the spread of random energies.
  const e0 = Array.from(E).sort((a, b) => a - b);
  const spread = Math.max(1e-9, e0[Math.floor(W * 0.9)] - e0[Math.floor(W * 0.1)]);
  let best = Infinity, bestState = null;
  const bestBy = [Infinity, Infinity, Infinity];

  function annealStep(w, T) {
    for (let m = 0; m < 2; m++) {
      const k = (rand() * n) | 0, d = dE(w, k);
      if (d <= 0 || rand() < Math.exp(-d / T)) flip(w, k);
    }
  }
  function gradientStep(w, lr) {
    const o = w * n;
    let moved = 0;
    for (let k = 0; k < n; k++) {
      let g = diag[k]; const r = k * n;
      for (let j = 0; j < n; j++) if (j !== k) g += 2 * Q[r + j] * Y[o + j];
      V[o + k] = 0.8 * V[o + k] - lr * g;
      const y = Math.min(1, Math.max(0, Y[o + k] + V[o + k]));
      moved += Math.abs(y - Y[o + k]);
      Y[o + k] = y;
    }
    for (let k = 0; k < n; k++) { const b = Y[o + k] > 0.5 ? 1 : 0; if (b !== X[o + k]) flip(w, k); }
    stall[w] = moved < 1e-3 ? stall[w] + 1 : 0;
    if (stall[w] > 20) randomize(w);
  }
  function tunnelStep(w) {
    // one greedy flip if any helps
    let bk = -1, bd = 0;
    for (let k = 0; k < n; k++) { const d = dE(w, k); if (d < bd) { bd = d; bk = k; } }
    if (bk >= 0) { flip(w, bk); return; }
    // local minimum: best pair of flips, if it lowers the energy
    let pa = -1, pb = -1, pd = 0;
    const o = w * n;
    for (let a = 0; a < n; a++) {
      const da = dE(w, a), sa = X[o + a] ? -1 : 1;
      for (let b = a + 1; b < n; b++) {
        const sb = X[o + b] ? -1 : 1;
        const d = da + dE(w, b) + 2 * sa * sb * Q[a * n + b];
        if (d < pd) { pd = d; pa = a; pb = b; }
      }
    }
    if (pa >= 0) { flip(w, pa); flip(w, pb); return; }
    for (let m = 0; m < 3; m++) flip(w, (rand() * n) | 0);
  }

  // One tick of the whole population at base temperature T (in units of the
  // random-energy spread) and with sharing probability pShare.
  // pRestart: chance per tick that a walker drops its solution and starts
  // again from a random state (the usual restart strategy). Restarts and
  // sharing balance out into a steady, patchy churn.
  // pMove: share of walkers that take a step this tick (sets the pace).
  // Restarts come in small patches (radius R cells) so that fresh walkers
  // descend side by side, which is what forms the patches on screen.
  function tick(T, pShare, pRestart = 0, pMove = 1, R = 3) {
    if (pRestart) {
      let k = pRestart * W / (Math.PI * R * R);
      while (k > 0) {
        if (k >= 1 || rand() < k) {
          const c = (rand() * cols) | 0, r = (rand() * rows) | 0;
          for (let y = r - R; y <= r + R; y++) for (let x = c - R; x <= c + R; x++) {
            if ((x - c) ** 2 + (y - r) ** 2 > R * R) continue;
            randomize(((y + rows) % rows) * cols + ((x + cols) % cols));
          }
        }
        k -= 1;
      }
    }
    const Tabs = T * spread, lr = 0.02 / (spread / n + 1e-9);
    for (let w = 0; w < W; w++) {
      if (pMove < 1 && rand() >= pMove && heat[w] <= 0.02) continue;
      const m = method[w];
      if (heat[w] > 0.02) { annealStep(w, (T + heat[w]) * spread * 4); heat[w] *= 0.9; continue; }
      if (m === 0) annealStep(w, Tabs);
      else if (m === 1) gradientStep(w, lr);
      else if (rand() < 0.5) tunnelStep(w);
    }
    for (let w = 0; w < W; w++) {
      if (rand() >= pShare) continue;
      const c = w % cols, r = (w / cols) | 0, d = (rand() * 4) | 0;
      const nc = d === 0 ? (c + 1) % cols : d === 1 ? (c + cols - 1) % cols : c;
      const nr = d === 2 ? (r + 1) % rows : d === 3 ? (r + rows - 1) % rows : r;
      const v = nr * cols + nc;
      if (E[v] < E[w] - 1e-9) {
        X.copyWithin(w * n, v * n, v * n + n); H.copyWithin(w * n, v * n, v * n + n); E[w] = E[v];
        if (method[w] === 1) for (let i = 0; i < n; i++) { Y[w * n + i] = X[w * n + i]; V[w * n + i] = 0; }
      }
    }
    for (let w = 0; w < W; w++) {
      if (E[w] < best) { best = E[w]; bestState = X.slice(w * n, w * n + n); }
      if (E[w] < bestBy[method[w]]) bestBy[method[w]] = E[w];
    }
  }

  // A small integer that names the solution a walker holds, so that cells
  // holding the same solution draw the same shape.
  function family(w) {
    let h = 2166136261 >>> 0; const o = w * n;
    for (let i = 0; i < n; i++) { h ^= X[o + i]; h = Math.imul(h, 16777619) >>> 0; }
    return h;
  }

  return {
    n, W, cols, rows, method, E, spread, const: c0,
    get best() { return best + c0; },
    get bestState() { return bestState; },
    bestBy: () => bestBy.map((e) => e + c0),
    tick, family,
    reset() { for (let w = 0; w < W; w++) randomize(w); best = Infinity; bestState = null; bestBy.fill(Infinity); },
    stateOf: (w) => X.slice(w * n, w * n + n),
    energyOf: (w) => E[w] + c0,
    heatAt(c, r, radius, amount) {
      for (let y = Math.max(0, r - radius); y <= Math.min(rows - 1, r + radius); y++) {
        for (let x = Math.max(0, c - radius); x <= Math.min(cols - 1, c + radius); x++) {
          const d2 = (x - c) ** 2 + (y - r) ** 2;
          if (d2 <= radius * radius) heat[y * cols + x] = Math.max(heat[y * cols + x], amount * (1 - d2 / (radius * radius + 1)));
        }
      }
    },
    // Lowest-energy walkers of one method, for the markers.
    leaders(m, k) {
      const idx = [];
      for (let w = 0; w < W; w++) if (method[w] === m) idx.push(w);
      idx.sort((a, b) => E[a] - E[b]);
      return idx.slice(0, k);
    },
  };
}
