import { N, EDGES, cut, quboMatrix, quboValue, eigh, spectrum } from '../src/lib/anneal.js';
import assert from 'node:assert/strict';
import { rng } from '../src/lib/rng.js';
import { makeWells, height, slope, descend, basin, blend } from '../src/lib/landscape.js';

for (const seed of [1, 7, 42, 708]) {
  const ar = 1.8;
  const wells = makeWells(seed, ar);
  assert.equal(wells.length, 7, 'seven wells');

  // Well 0 is the deepest point among the well centres.
  const depths = wells.map((w) => height(wells, w.x, w.y));
  assert.equal(depths.indexOf(Math.min(...depths)), 0, 'well 0 is deepest');

  // The slope formula matches a numerical derivative, with and without a hill.
  const r = rng(seed);
  for (const hill of [null, { x: 0.9, y: 0.5, a: 0.55, s: 0.11 }]) {
    for (let k = 0; k < 50; k++) {
      const x = r() * ar, y = r(), h = 1e-5;
      const g = slope(wells, x, y, hill, [0, 0]);
      const nx = (height(wells, x + h, y, hill) - height(wells, x - h, y, hill)) / (2 * h);
      const ny = (height(wells, x, y + h, hill) - height(wells, x, y - h, hill)) / (2 * h);
      assert.ok(Math.abs(g[0] - nx) < 1e-5 && Math.abs(g[1] - ny) < 1e-5, 'slope matches numerical derivative');
    }
  }

  // Descent goes downhill: every searcher ends lower than it started, and
  // most end inside a valley.
  let settled = 0;
  const g = [0, 0];
  for (let k = 0; k < 100; k++) {
    const p = { x: r() * ar, y: r(), vx: 0, vy: 0 };
    const h0 = height(wells, p.x, p.y);
    for (let i = 0; i < 900; i++) descend(wells, p, null, g);
    assert.ok(height(wells, p.x, p.y) <= h0 + 1e-9, 'descent never ends higher');
    if (basin(wells, p.x, p.y) >= 0) settled++;
  }
  assert.ok(settled >= 80, `most searchers settle in a valley (${settled}/100)`);

  // A searcher starting at the bottom of the deepest valley stays there.
  const p = { x: wells[0].x, y: wells[0].y, vx: 0, vy: 0 };
  for (let i = 0; i < 300; i++) descend(wells, p, null, g);
  assert.equal(basin(wells, p.x, p.y), 0, 'the deepest valley is stable');

  // Blending is exact at both ends.
  const other = makeWells(seed + 1, ar);
  assert.deepEqual(blend(wells, other, 0), wells);
  assert.deepEqual(blend(wells, other, 1), other);
}
// Valleys are balanced: the deepest sits near the middle, the rest split left and right.
for (const seed of [3, 9, 27]) {
  const ar = 1.8, w = makeWells(seed, ar);
  const mid = ar / 2;
  assert.ok(Math.abs(w[0].x - mid) < 0.2 * ar, 'deepest valley near the middle');
  const left = w.slice(1).filter((v) => v.x < mid).length, right = w.length - 1 - left;
  assert.equal(left, right, 'other valleys split evenly left and right');
}
console.log('solver tests passed');

// ---- Six-node max-cut, QUBO, and annealing spectrum ----
{
  const Q = quboMatrix();
  for (let z = 0; z < 1 << N; z++) {
    const x = Array.from({ length: N }, (_, i) => (z >> i) & 1);
    assert.equal(quboValue(Q, x) + cut(z), 0, 'x^T Q x equals minus the cut for every split');
  }
  // Jacobi agrees with a known 2x2 answer.
  const { values } = eigh([[2, 1], [1, 2]]);
  assert.ok(Math.abs(values[0] - 1) < 1e-9 && Math.abs(values[1] - 3) < 1e-9, 'eigh 2x2');
  const sp = spectrum(21);
  assert.ok(Math.abs(sp.rows[0].e[0] + N) < 1e-9, 'H0 ground energy is -N');
  assert.ok(Math.abs(sp.rows.at(-1).e[0] + sp.best) < 1e-9, 'HP ground energy is minus the best cut');
  assert.ok(Math.abs(sp.rows.at(-1).pBest - 1) < 1e-6, 'at the end the ground state is all optimal splits');
  assert.ok(sp.minGap.gap > 0.05, 'gap to the first non-optimal level stays open');
  assert.equal(EDGES.length, 9);
}
console.log('anneal tests passed');
