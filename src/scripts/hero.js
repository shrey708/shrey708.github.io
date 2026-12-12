// Home page background: a live population of solvers working on one QUBO,
// drawn as a halftone grid (one cell per walker).
//
// On the opening screen the grid sits beside the text (below it on narrow
// screens) with a soft edge, and runs in real time. As the visitor scrolls,
// the edge opens to the whole page and the grid fades to a faint layer that
// moves only when the page scrolls, so the background changes with reading.
// The optimization page explains what the dots are.
//
// URL switches, for testing only:
//   ?clock=manual no animation loop; window.__hero.step(ms) advances a
//                 virtual clock and renders one frame, so runs are reproducible
//   ?bench=1      measure 600 frames (GPU timer queries and frame intervals)
//                 and show the result on screen
import { createPopulation, softwareGL } from './population-engine.js';
import { createSolver } from './qubo-solver.js';
import { Pace, encode } from './qubo-shared.js';

const root = document.querySelector('[data-hero]');
const params = new URLSearchParams(location.search);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const manual = params.get('clock') === 'manual';
const bench = params.get('bench') === '1';
const HZ = 14;                 // solver ticks per second (sets how fast the grid changes)
const INTRO = reduced ? 0 : 4000;   // the opening swirl, ms
const STILL_AT = 10;           // seconds of solving shown as the still frame
const FAINT = 0.09;            // grid opacity once the visitor is past the opening screen
const PX_PER_TICK = 10;        // past the opening screen: one solver tick per 10 px scrolled
const clamp = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

if (root) init().catch(() => { /* keep the plain background */ });

async function init() {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const qubo = await (await fetch(`${base}/data/qubo.json`)).json();

  const layer = document.createElement('div');
  layer.className = 'landscape';
  layer.setAttribute('aria-hidden', 'true');
  document.body.prepend(layer);

  let vt = 0;                                    // virtual time, ms
  let useVirtual = manual || reduced;
  // Without a hardware GPU, show a still frame drawn in 2D instead of the
  // animation (the benchmark keeps animating, since it is there to measure).
  let still = reduced;
  const noGPU = !manual && !bench && softwareGL();
  if (noGPU) { useVirtual = true; still = true; }
  const pop = createPopulation(layer, { intro: still ? 0 : INTRO, now: useVirtual ? () => vt : undefined, gpuTimer: bench, noGL: noGPU });
  const { cols, rows } = pop.resize();
  layer.dataset.mode = pop.mode;
  root.dataset.bg = 'halftone';

  // ---- where the grid starts: beside the text, or below it when stacked
  const intro = root.querySelector('.intro');
  const wide = () => window.matchMedia('(min-width: 60rem)').matches;
  let cut0 = 0, p = 0;                           // p: 0 on the opening screen, 1 once past it
  const range = document.createRange();
  const measure = () => {
    // the text's own edge (not its box), so the fade never reaches a letter
    range.selectNodeContents(intro);
    const t = range.getBoundingClientRect(), r = intro.getBoundingClientRect();
    // wide: the grid owns the right half, its fade starting at the middle
    cut0 = wide() ? Math.max(innerWidth / 2, t.right + 40) + 112 : r.bottom + window.scrollY + 24 + 112;
  };
  const place = () => {
    p = clamp(window.scrollY / (window.innerHeight * 0.85));
    // First fade to the faint level, then open the edge, so a strong grid
    // never passes behind text.
    const fadeOut = smooth(0, 0.45, p), open = smooth(0.45, 1, p);
    const cut = wide() ? cut0 * (1 - open) : Math.max(0, cut0 - window.scrollY) * (1 - open);
    pop.setEdge(cut, !wide());
    layer.style.opacity = (FAINT + (1 - FAINT) * (1 - fadeOut)).toFixed(3);
  };
  measure(); place();
  addEventListener('resize', () => { measure(); place(); });

  // ---- a still frame (reduced motion, or no hardware GPU): solved in the
  // worker, drawn once, redrawn on scroll (the edge moves) and resize
  if (still && !manual) {
    const w = new Worker(new URL('./qubo-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      if (e.data.type !== 'frame') return;
      pop.setFrame(e.data.data); pop.draw([]); w.terminate();
    };
    w.postMessage({ type: 'init', qubo, cols, rows, hz: HZ, seed: 7, still: STILL_AT });
    addEventListener('scroll', () => { place(); pop.draw([]); }, { passive: true });
    addEventListener('resize', () => pop.draw([]));
    return;
  }

  // ---- reproducible runs: the solver on the main thread, a virtual clock
  if (useVirtual) {
    const S = createSolver(qubo, cols, rows, 7);
    const pace = new Pace(qubo.known_optimum ?? null);
    let ticks = 0;
    const advanceTo = (ms) => {
      while (ticks < Math.floor(ms / 1000 * HZ)) { pace.step(S); ticks++; }
      pop.setFrame(encode(S, qubo.known_optimum ?? S.best).data);
    };
    addEventListener('scroll', () => { place(); pop.draw([]); }, { passive: true });
    window.__hero = {
      step(ms) { vt += ms; advanceTo(vt); pop.draw([]); return vt; },
      get time() { return vt; },
      // measurement only: show the grid across the whole screen
      fullGrid() { cut0 = 0; place(); pop.draw([]); },
      info: () => ({ mode: pop.mode, sharpness: pop.sharpness, canvas: pop.canvasSize, renderer: pop.renderer, grid: pop.grid, best: S.best, known: qubo.known_optimum }),
    };
    advanceTo(0); pop.draw([]);
    return;
  }

  // ---- live: the solver in a worker
  const worker = new Worker(new URL('./qubo-worker.js', import.meta.url), { type: 'module' });
  worker.postMessage({ type: 'init', qubo, cols, rows, hz: HZ, seed: 7 });
  let latestBest = null;
  worker.onmessage = (e) => {
    if (e.data.type !== 'frame') return;
    latestBest = e.data.best;
    pop.setFrame(e.data.data);
  };
  let resizeTimer = 0;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { const g = pop.resize(); worker.postMessage({ type: 'init', qubo, cols: g.cols, rows: g.rows, hz: HZ, seed: 7 }); }, 200);
  });

  // Real time on the opening screen; past it, the scroll drives the solver.
  let playing = true, running = true, lastY = window.scrollY, owed = 0;
  const setRunning = (on) => {
    if (on === running) return;
    running = on;
    worker.postMessage({ type: on && playing ? 'resume' : 'pause', hz: HZ });
  };
  addEventListener('scroll', () => {
    place();
    setRunning(p < 1);
    if (p >= 1 && playing) {
      owed += Math.abs(window.scrollY - lastY) / PX_PER_TICK;
      const n = Math.min(12, Math.floor(owed));
      if (n > 0) { owed -= n; worker.postMessage({ type: 'advance', n }); }
    }
    lastY = window.scrollY;
  }, { passive: true });

  const pause = root.querySelector('[data-pause]');
  pause.hidden = false;
  pause.addEventListener('click', () => {
    playing = !playing;
    if (running) worker.postMessage({ type: playing ? 'resume' : 'pause', hz: HZ });
    pause.setAttribute('aria-pressed', String(!playing));
    pause.setAttribute('aria-label', playing ? 'Pause background animation' : 'Play background animation');
  });

  // The cursor heats the cells around it: those walkers scramble their
  // solutions and the patch reforms as it cools.
  let lastHeat = 0;
  const heat = (x, y) => {
    const now = performance.now(); if (now - lastHeat < 60) return; lastHeat = now;
    const { c, r } = pop.cellAt(x, y);
    worker.postMessage({ type: 'heat', c, r, radius: 4, amount: 0.6 });
  };
  const interactive = (el) => el && el.closest && el.closest('a, button, input, select, textarea, label');
  addEventListener('pointermove', (e) => { if (p < 0.8 && e.pointerType === 'mouse') heat(e.clientX, e.clientY); }, { passive: true });
  root.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && !interactive(e.target)) heat(e.clientX, e.clientY); });

  const intervals = [];
  let last = performance.now(), seen = 0, done = false;
  function loop(now) {
    const dt = now - last; last = now;
    if (!document.hidden && (pop.needsDraw || bench)) {
      pop.draw([]);
      layer.dataset.sharpness = pop.sharpness;
      if (bench && ++seen > 60 && intervals.length < 600) intervals.push(dt);
      if (bench && intervals.length === 600 && !done) { done = true; showBench(); }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  function pct(a, q) { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q / 100 * s.length))]; }
  function showBench() {
    const g = pop.gpuTimes || [];
    const r = {
      device: navigator.userAgent,
      renderer: pop.renderer,
      viewport: `${innerWidth}x${innerHeight} @${devicePixelRatio}x`,
      canvas: pop.canvasSize.join('x'),
      grid: `${pop.grid.cols}x${pop.grid.rows} walkers, ${pop.grid.cell} px cells`,
      sharpness: pop.sharpness,
      frames: intervals.length,
      frame_interval_p50_ms: +pct(intervals, 50).toFixed(2),
      frame_interval_p95_ms: +pct(intervals, 95).toFixed(2),
      gpu_samples: g.length,
      gpu_dropped: pop.gpuDropped,
      gpu_p50_ms: g.length ? +pct(g, 50).toFixed(2) : 'timer queries not available',
      gpu_p95_ms: g.length ? +pct(g, 95).toFixed(2) : 'timer queries not available',
      best_found: latestBest, known_optimum: qubo.known_optimum,
    };
    window.__bench = r;
    const box = document.createElement('pre');
    box.className = 'bench';
    box.textContent = 'Benchmark (send me a screenshot)\n' + Object.entries(r).map(([k, v]) => `${k}: ${v}`).join('\n');
    document.body.append(box);
  }
}
