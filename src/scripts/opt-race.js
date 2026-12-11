// The three methods run alone on the site's QUBO, side by side, as live
// best-so-far curves. Runs only while the figure is on screen; with reduced
// motion it draws one finished 12-second run.
import { Convergence, CYCLE } from './qubo-shared.js';

const fig = document.querySelector('[data-race]');
if (fig) start().catch(() => fig.remove());

async function start() {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const qubo = await (await fetch(`${base}/data/qubo.json`)).json();
  const canvas = fig.querySelector('[data-race-canvas]');
  const status = fig.querySelector('[data-race-status]');
  const ctx = canvas.getContext('2d');
  const conv = new Convergence(qubo);
  const ref = qubo.known_optimum;
  const HZ = 24;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim();
  const colour = [v('--ink'), v('--splash-2'), v('--quantum')];
  let W = 0, H = 0, span = 1;

  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function draw() {
    const curves = conv.curves();
    // The vertical scale: the largest gap any method has had this run.
    span = Math.max(span, ...curves.flat().map(([, e]) => e - ref).filter(Number.isFinite));
    const x0 = 44, x1 = W - 22, y0 = 10, y1 = H - 26;
    const X = (u) => x0 + Math.min(1, u / CYCLE) * (x1 - x0);
    const Y = (gap) => y0 + Math.log1p(Math.max(0, gap)) / Math.log1p(span) * (y1 - y0);
    ctx.clearRect(0, 0, W, H);
    ctx.font = `500 11px ${v('--font-mono')}`; ctx.fillStyle = v('--ink-2'); ctx.strokeStyle = v('--rule'); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText('best', x0 - 6, y0 + 4); ctx.fillText('worse', x0 - 6, y1 + 4);
    ctx.textAlign = 'center';
    for (let s = 0; s <= CYCLE; s += 3) ctx.fillText(`${s} s`, X(s), H - 8);
    curves.forEach((hist, m) => {
      ctx.strokeStyle = colour[m]; ctx.lineWidth = 2; ctx.beginPath();
      hist.forEach(([u, e], i) => (i ? ctx.lineTo(X(u), Y(e - ref)) : ctx.moveTo(X(u), Y(e - ref))));
      ctx.stroke();
    });
    const at = curves.map((h) => (h.length ? h.at(-1)[1] - ref : Infinity));
    const done = at.map((g) => g < 1e-6);
    status.textContent = `Best known energy ${ref.toFixed(4)}. ` + ['Annealing', 'Gradient descent', 'Tunnelling'].map((n, m) => `${n}: ${done[m] ? 'reached it' : Number.isFinite(at[m]) ? `${at[m].toFixed(2)} above` : 'starting'}`).join(', ') + '.';
  }

  size();
  addEventListener('resize', () => { size(); draw(); });
  if (reduced) {
    for (let i = 0; i < CYCLE * HZ - 1; i++) conv.tick(i / HZ);
    draw();
    return;
  }
  let t = 0, timer = 0;
  let lastCycle = -1;
  const run = () => {
    const c = Math.floor(t / CYCLE);
    if (c !== lastCycle) { lastCycle = c; span = 1; }
    conv.tick(t); t += 1 / HZ; draw();
  };
  new IntersectionObserver(([e]) => {
    clearInterval(timer);
    if (e.isIntersecting) timer = setInterval(run, 1000 / HZ);
  }).observe(fig);
}
