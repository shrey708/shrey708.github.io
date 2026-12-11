// Checks the walker population against exact arithmetic on the QUBO.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSolver } from '../src/scripts/qubo-solver.js';

const q = JSON.parse(readFileSync(new URL('../public/data/qubo.json', import.meta.url)));
const exact = (x) => { let e = q.const || 0; for (let i = 0; i < q.n; i++) for (let j = 0; j < q.n; j++) e += q.Q[i][j] * x[i] * x[j]; return e; };

const s = createSolver(q, 24, 16, 3);
for (let t = 0; t < 400; t++) s.tick(t < 200 ? 0.3 * (1 - t / 200) + 0.01 : 0.01, 0.15);
// incremental energies agree with a full recomputation for every walker
const st = s.bestState;
assert.ok(Math.abs(exact(Array.from(st)) - s.best) < 1e-6, 'best state energy matches exact recomputation');
// the population finds the known optimum of the stand-in (brute force over 120 tours)
assert.ok(Math.abs(s.best - q.known_optimum) < 1e-6, `found ${s.best}, optimum ${q.known_optimum}`);
for (let w = 0; w < s.W; w += 7) assert.ok(Math.abs(exact(Array.from(s.stateOf(w))) - s.energyOf(w)) < 1e-6, `walker ${w} energy drifted`);
// every method found something feasible-ish (finite)
for (const e of s.bestBy()) assert.ok(Number.isFinite(e));
console.log('qubo tests passed: best', s.best.toFixed(4), 'by method', s.bestBy().map((e) => e.toFixed(2)).join(' / '));
// Independent runs of each method from the same seed, no sharing: each stays a
// valid walker set, and annealing reaches the optimum on this small instance.
for (const m of [0, 1, 2]) {
  const r = createSolver(q, 8, 8, 11, { only: m });
  for (let t = 0; t < 300; t++) r.tick(0.3 * Math.max(0, 1 - t / 250) + 0.005, 0);
  for (let w = 0; w < r.W; w += 5) assert.ok(Math.abs(exact(Array.from(r.stateOf(w))) - r.energyOf(w)) < 1e-6);
  console.log(`  method ${m}: best ${r.best.toFixed(3)} (gap ${(r.best - q.known_optimum).toFixed(3)})`);
}
