// Runs the walker population off the main thread and posts what the
// background needs to draw, a few dozen times a second.
import { createSolver } from './qubo-solver.js';
import { Pace, encode, Convergence } from './qubo-shared.js';

let S = null, conv = null, pace = null, timer = 0, t0 = 0, heatQueue = [];

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') {
    S = createSolver(m.qubo, m.cols, m.rows, m.seed || 7);
    conv = new Convergence(m.qubo);
    pace = new Pace(m.qubo.known_optimum ?? null);
    t0 = performance.now();
    clearInterval(timer);
    if (m.still) {
      // A still frame: solve for m.still seconds at once, post one frame, stop.
      for (let i = 0; i < m.still * m.hz; i++) { pace.step(S); conv.tick(i / m.hz); }
      post(m.still);
      return;
    }
    timer = setInterval(run, 1000 / m.hz);
  } else if (m.type === 'heat') {
    heatQueue.push(m);
  } else if (m.type === 'advance') {
    // Below the opening screen the population moves only with the scroll:
    // each message runs a few ticks and posts one frame.
    if (!S) return;
    for (let i = 0; i < m.n; i++) { pace.step(S); }
    post((performance.now() - t0) / 1000);
  } else if (m.type === 'pause') {
    clearInterval(timer);
  } else if (m.type === 'resume') {
    clearInterval(timer); timer = setInterval(run, 1000 / m.hz);
  }
};

function run() {
  if (!S) return;
  const t = (performance.now() - t0) / 1000;
  for (const h of heatQueue) S.heatAt(h.c, h.r, h.radius, h.amount);
  heatQueue = [];
  pace.step(S);
  conv.tick(t);
  post(t);
}
function post(t) {
  const frame = encode(S, conv.reference(S.best));
  self.postMessage({ type: 'frame', t, ...frame, curves: conv.curves(), best: S.best }, [frame.data.buffer]);
}
