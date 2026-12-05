import assert from 'node:assert/strict';
import { rng } from '../src/lib/rng.js';
import { makeWells, height, slope, descend, basin, blend } from '../src/lib/landscape.js';

for (const seed of [1, 7, 42, 708]) {
  const ar = 1.8;
  const wells = makeWells(seed, ar);
  assert.equal(wells.length, 6, 'six wells');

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
console.log('solver tests passed');
