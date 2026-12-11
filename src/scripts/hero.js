// Home page background: a live population of solvers working on one QUBO,
// drawn as a halftone grid (one cell per walker) behind the opening screen.
// It fades out as the visitor scrolls. The optimization page explains it.
//
// URL switches, for testing only:
//   ?clock=manual no animation loop; window.__hero.step(ms) advances a
//                 virtual clock and renders one frame, so runs are reproducible
//   ?bench=1      measure 600 frames (GPU timer queries and frame intervals)
//                 and show the result on screen
import { createPopulation, softwareGL } from './population-engine.js';
import { createSolver } from './qubo-solver.js';
import { Pace, encode, Convergence } from './qubo-shared.js';

const root = document.querySelector('[data-hero]');
const params = new URLSearchParams(location.search);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const manual = params.get('clock') === 'manual';
const bench = params.get('bench') === '1';
const HZ = 24;                 // solver ticks per second
const INTRO = reduced ? 0 : 2400;
const STILL_AT = 10;           // seconds of solving shown as the reduced-motion still
const clamp = (v) => Math.max(0, Math.min(1, v));

if (root) init().catch(() => { /* keep the plain background */ });

async function init() {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const qubo = await (await fetch(`${base}/data/qubo.json`)).json();
  const label = qubo.short || `${qubo.n}-variable QUBO`;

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
  root.classList.add('live');

  const pause = root.querySelector('[data-pause]');
  const headline = root.querySelector('.intro h1');
  const tagline = root.querySelector('.intro .tagline');
  const link = root.querySelector('.pop');
  const name = headline.querySelector('.name') || headline;
  const rest = headline.querySelector('.name + .line') || headline;
  const range = document.createRange();
  const nameWidth = () => { range.selectNodeContents(name); return range.getBoundingClientRect().width; };
  // Text areas: no box is drawn behind the text (each letter has its own
  // halo in CSS); markers stay out of them and the intro streaks soften there.
  const boxes = () => {
    const a = headline.getBoundingClientRect(), b = tagline.getBoundingClientRect(), top = rest.getBoundingClientRect().top;
    const n = name.getBoundingClientRect();
    const out = [
      { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top, bottom: b.bottom, skip: true },
      { left: n.left, right: n.left + nameWidth(), top: n.top, bottom: n.bottom, skip: true },
    ];
    const l = link && link.getBoundingClientRect();
    if (l) out.push({ left: l.left, right: l.right, top: l.top, bottom: l.bottom, skip: true });
    return out;
  };

  let fade = 1;
  const onScroll = () => {
    fade = clamp(1 - window.scrollY / (window.innerHeight * 0.9));
    layer.style.opacity = fade.toFixed(3);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ---- a still frame (reduced motion, or no hardware GPU): solved in the
  // worker, drawn once, redrawn only on resize
  if (still && !manual) {
    const w = new Worker(new URL('./qubo-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const m = e.data; if (m.type !== 'frame') return;
      pop.setFrame(m.data, m.leaders, m.curves, qubo.known_optimum ?? m.best, label);
      pop.draw(boxes());
      w.terminate();
    };
    w.postMessage({ type: 'init', qubo, cols, rows, hz: HZ, seed: 7, still: STILL_AT });
    window.addEventListener('resize', () => pop.draw(boxes()));
    return;
  }

  // ---- the solver: on the main thread for reproducible runs, else a worker
  if (useVirtual) {
    const S = createSolver(qubo, cols, rows, 7);
    const conv = new Convergence(qubo);
    const pace = new Pace(qubo.known_optimum ?? null);
    let ticks = 0;
    const advanceTo = (ms) => {
      while (ticks < Math.floor(ms / 1000 * HZ)) {
        pace.step(S); conv.tick(ticks / HZ); ticks++;
      }
      const f = encode(S, conv.reference(S.best));
      pop.setFrame(f.data, f.leaders, conv.curves(), conv.reference(S.best), label);
    };
    if (still) {
      vt = STILL_AT * 1000; advanceTo(vt); pop.draw(boxes());
      window.addEventListener('resize', () => pop.draw(boxes()));
      return;
    }
    window.__hero = {
      step(ms) { vt += ms; advanceTo(vt); pop.draw(boxes()); return vt; },
      get time() { return vt; },
      info: () => ({ mode: pop.mode, sharpness: pop.sharpness, canvas: pop.canvasSize, renderer: pop.renderer, grid: pop.grid, best: S.best, known: qubo.known_optimum }),
    };
    advanceTo(0); pop.draw(boxes());
    return;
  }

  const worker = new Worker(new URL('./qubo-worker.js', import.meta.url), { type: 'module' });
  worker.postMessage({ type: 'init', qubo, cols, rows, hz: HZ, seed: 7 });
  let latestBest = null;
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type !== 'frame') return;
    latestBest = m.best;
    const ref = qubo.known_optimum ?? m.best;
    pop.setFrame(m.data, m.leaders, m.curves, ref, label);
  };
  // A size change needs a new grid: restart the population at the new size.
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { const g = pop.resize(); worker.postMessage({ type: 'init', qubo, cols: g.cols, rows: g.rows, hz: HZ, seed: 7 }); }, 200);
  });

  let playing = true;
  pause.hidden = false;
  pause.addEventListener('click', () => {
    playing = !playing;
    worker.postMessage({ type: playing ? 'resume' : 'pause', hz: HZ });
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
  window.addEventListener('pointermove', (e) => { if (fade > 0.2 && e.pointerType === 'mouse') heat(e.clientX, e.clientY); }, { passive: true });
  root.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && !interactive(e.target)) heat(e.clientX, e.clientY); });

  const intervals = [];
  let last = performance.now(), seen = 0, done = false;
  function loop(now) {
    const dt = now - last; last = now;
    if (playing && !document.hidden && fade > 0.01 && (pop.needsDraw || bench)) {
      pop.draw(boxes());
      layer.dataset.sharpness = pop.sharpness;
      if (bench && ++seen > 60 && intervals.length < 600) intervals.push(dt);
      if (bench && intervals.length === 600 && !done) { done = true; showBench(); }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  function pct(a, p) { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]; }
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
