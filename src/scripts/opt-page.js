// Interactive pieces of the optimization page. Each works on its own, and
// the page reads fine without any of them.
import { createLandscape } from './landscape-engine.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (root, s) => root.querySelector(s);

/* ---------- 01: the max-cut QUBO you can click ---------- */
const qubo = document.querySelector('[data-qubo]');
if (qubo) {
  const { Q, edges, n, best } = JSON.parse($(qubo, '[data-qubo-data]').textContent);
  const nodes = [...qubo.querySelectorAll('[data-node]')];
  const start = nodes.map((g) => (g.classList.contains('one') ? 1 : 0));
  let x = start.slice();

  const cutOf = (v) => edges.reduce((c, [a, b]) => c + (v[a] !== v[b] ? 1 : 0), 0);
  const energy = (v) => v.reduce((s, xi, i) => s + v.reduce((t, xj, j) => t + Q[i][j] * xi * xj, 0), 0);
  // The best splits, found by checking all 2^n of them.
  let bestSplits = [];
  for (let z = 0; z < 1 << n; z++) {
    const v = Array.from({ length: n }, (_, i) => (z >> i) & 1);
    if (cutOf(v) === best) bestSplits.push(v);
  }

  function render() {
    nodes.forEach((g, i) => {
      g.classList.toggle('one', x[i] === 1);
      g.classList.toggle('zero', x[i] === 0);
      g.setAttribute('aria-label', `Node ${i + 1}, group ${x[i]}`);
    });
    for (const [a, b] of edges) $(qubo, `[data-edge="${a}-${b}"]`).classList.toggle('cut', x[a] !== x[b]);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) $(qubo, `[data-cell="${i}-${j}"]`).classList.toggle('on', !!(x[i] && x[j] && Q[i][j]));
    const c = cutOf(x);
    $(qubo, '[data-x]').textContent = `[${x.join(', ')}]`;
    $(qubo, '[data-cut]').textContent = c;
    $(qubo, '[data-energy]').textContent = energy(x) + 0;
    qubo.classList.toggle('solved', c === best);
  }
  const flip = (i) => { x[i] = 1 - x[i]; render(); };
  nodes.forEach((g, i) => {
    g.addEventListener('click', () => flip(i));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(i); } });
  });
  let k = 0;
  $(qubo, '[data-best]').addEventListener('click', () => { x = bestSplits[k++ % bestSplits.length].slice(); render(); });
  $(qubo, '[data-reset]').addEventListener('click', () => { x = start.slice(); render(); });
  render();
}

/* ---------- 02: the annealing spectrum ---------- */
const specFig = document.querySelector('[data-spectrum]');
if (specFig) {
  const D = JSON.parse($(specFig, '[data-spectrum-data]').textContent);
  const range = $(specFig, '[data-s]');
  const out = $(specFig, '[data-s-out]');
  const mark = $(specFig, '[data-smark]');
  const dot = $(specFig, '[data-sdot]');
  const cx = (s) => D.L + s * (D.CW - D.L - D.R);
  const cy = (e) => D.T + ((D.hi - e) / (D.hi - D.lo)) * (D.CH - D.T - D.B);
  function show(k) {
    const r = D.rows[k];
    out.textContent = r.s.toFixed(2);
    mark.setAttribute('x1', cx(r.s)); mark.setAttribute('x2', cx(r.s));
    dot.setAttribute('cx', cx(r.s)); dot.setAttribute('cy', cy(r.e[0]));
    $(specFig, '[data-gap]').textContent = r.gap.toFixed(2);
    $(specFig, '[data-p]').textContent = `${Math.round(r.p * 100)}%`;
    $(specFig, '[data-pbar]').style.width = `${(r.p * 100).toFixed(1)}%`;
  }
  range.addEventListener('input', () => show(Number(range.value)));
  let timer = 0;
  const btn = $(specFig, '[data-anneal]');
  btn.addEventListener('click', () => {
    clearInterval(timer);
    if (reduced) { range.value = D.rows.length - 1; show(D.rows.length - 1); return; }
    let k = 0;
    btn.disabled = true;
    timer = setInterval(() => {
      range.value = k; show(k);
      if (++k >= D.rows.length) { clearInterval(timer); btn.disabled = false; }
    }, 45);
  });
  show(0);
}

/* ---------- 03: the landscape walkthrough ---------- */
const walk = document.querySelector('[data-walk]');
if (walk && !reduced) {
  const ORDER = ['problem', 'nn', 'quantum', 'result'];
  const MS = { problem: 3200, nn: 6000, quantum: 5500, result: 7000 };
  const stage = $(walk, '[data-walk-stage]');
  const caption = $(walk, '[data-walk-caption]');
  const status = $(walk, '[data-walk-status]');
  const pause = $(walk, '[data-walk-pause]');
  const tabs = [...walk.querySelectorAll('[data-walk-step]')];
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  stage.replaceChildren(canvas);
  const scape = createLandscape(canvas, { count: (w) => (w < 500 ? 140 : 240) });
  if (scape && scape.resize()) {
    pause.hidden = false;
    let phase = 0, t = 0, playing = true, visible = true, last = performance.now();
    let afterNN = 0, afterQ = 0;
    const text = {
      problem: () => 'A landscape of possible answers. Lower is better, and the deepest valley is the best answer there is.',
      nn: () => `Neural network style descent: ${scape.count} searchers follow the slope downhill. Many settle in a valley that is good but not the best.`,
      quantum: () => 'Quantum tunnelling, drawn as a cartoon: a searcher stuck in a shallow valley can pass through a narrow ridge into a deeper one nearby.',
      result: () => (fine ? 'Move your cursor over the picture to raise a hill and watch the searchers reroute.' : 'Touch the picture to raise a hill and watch the searchers reroute.'),
    };
    function setPhase(i, jumped = false) {
      const id = ORDER[i];
      if (id === 'quantum') afterNN = scape.share();
      if (id === 'result') {
        afterQ = scape.share();
        status.textContent = jumped
          ? `Right now ${afterQ}% of the searchers are in the deepest valley.`
          : `Descent alone put ${afterNN}% of the searchers in the deepest valley. ` +
            (afterQ > afterNN ? `With tunnelling it reached ${afterQ}%.` : 'Tunnelling did not add to that on this landscape.');
      } else if (id === 'problem') status.textContent = '';
      phase = i;
      t = 0;
      scape.setPhase(id);
      caption.textContent = text[id]();
      tabs.forEach((b, k) => {
        b.setAttribute('aria-pressed', String(k === i));
        b.toggleAttribute('data-done', k < i);
      });
    }
    function loop(now) {
      const dt = Math.min(50, now - last);
      last = now;
      if (playing && visible && !document.hidden) {
        t += dt;
        if (t >= MS[ORDER[phase]]) setPhase((phase + 1) % ORDER.length);
        scape.step(dt, t / MS[ORDER[phase]]);
        scape.draw(null);
      }
      requestAnimationFrame(loop);
    }
    tabs.forEach((b, i) => b.addEventListener('click', () => setPhase(i, true)));
    pause.addEventListener('click', () => { playing = !playing; pause.textContent = playing ? 'Pause' : 'Play'; });
    stage.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.pressure > 0) scape.setHill(scape.point(e.clientX, e.clientY)); });
    stage.addEventListener('pointerdown', (e) => scape.setHill(scape.point(e.clientX, e.clientY)));
    for (const type of ['pointerleave', 'pointercancel']) stage.addEventListener(type, () => scape.setHill(null));
    stage.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') scape.setHill(null); });
    if ('IntersectionObserver' in window) new IntersectionObserver(([en]) => (visible = en.isIntersecting)).observe(stage);
    window.addEventListener('resize', () => scape.resize());
    setPhase(0);
    requestAnimationFrame(loop);
  }
}
