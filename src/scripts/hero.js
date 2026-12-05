// Hero: a general optimization problem you can push around with the cursor.
//
// A landscape of valleys fills the opening screen. Lower is better and one
// valley is the deepest. A few hundred searchers start scattered, then:
//   1. descend the slope the way a neural network's optimiser does, and
//   2. the ones stuck in a shallow valley may tunnel through a narrow ridge.
// The cursor raises a hill wherever it goes, and the searchers reroute.
//
// Honesty notes, also shown on the page:
//   - The descent is real gradient descent with momentum, run live.
//   - The tunnelling is an illustration. A simple rule imitates it; nothing
//     quantum runs or is simulated.
import { makeWells, height, descend, basin, blend } from '../lib/landscape.js';

const root = document.querySelector('[data-hero]');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ORDER = ['problem', 'nn', 'quantum', 'result'];
const MS = { problem: 3200, nn: 6000, quantum: 5500, result: 7000 };
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

if (root && !reduced) {
  try {
    init();
  } catch {
    // Keep the static background.
  }
}

function init() {
  const $ = (s) => root.querySelector(s);
  const status = $('[data-status]');
  const caption = $('[data-caption]');
  const pause = $('[data-pause]');
  const live = $('[data-live]');
  const steps = [...root.querySelectorAll('[data-step]')];
  const staticStatus = status.textContent;
  // The headline and the sentence under it, as one box.
  const headline = root.querySelector('.intro h1');
  const tagline = root.querySelector('.intro .tagline');
  const textBox = { getBoundingClientRect() {
    const a = headline.getBoundingClientRect(), b = tagline.getBoundingClientRect();
    return { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: a.top, bottom: b.bottom };
  } };

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  // The landscape is painted small and scaled up, which keeps it fast and soft.
  const heat = document.createElement('canvas');
  const hctx = heat.getContext('2d');
  if (!ctx || !hctx) return;
  canvas.className = 'landscape';
  document.body.prepend(canvas);
  root.classList.add('live');
  live.hidden = false;

  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const N = window.innerWidth < 700 ? 150 : 280;
  const TRAIL = 7;
  const P = Array.from({ length: N }, () => ({ x: 0, y: 0, vx: 0, vy: 0, hop: null, hist: [] }));
  const g = [0, 0];

  let W = 0, H = 0, ar = 1, img = null, pal = null;
  let wells = null, from = null, to = null;
  let hill = null, hillTarget = null;
  let phase = 0, t = 0, playing = true, visible = true, last = 0, lastW = 0;
  let afterNN = 0, afterQ = 0;

  // ---- colours come from the page's tokens ----
  const hex = (s) => { const n = parseInt(s.trim().slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  function readPalette() {
    const cs = getComputedStyle(root);
    const v = (n) => cs.getPropertyValue(n).trim();
    pal = { ink: v('--ink'), quantum: v('--quantum'), stops: [hex(v('--splash-1')), hex(v('--splash-2')), hex(v('--splash-3'))], paper: hex(v('--paper-hex')) };
  }

  // Keep the valleys clear of the headline: to the right on wide screens,
  // in the lower part on narrow ones.
  // The valleys may sit anywhere on screen, including under the headline.
  const box = () => (ar > 1.25 ? { x0: 0.07, x1: 0.95, y0: 0.12, y1: 0.88 } : { x0: 0.12, x1: 0.88, y0: 0.12, y1: 0.9 });
  const scale = () => (ar > 1.25 ? 1 : 0.5);
  const fresh = () => makeWells((Math.random() * 2 ** 31) | 0, ar, box(), ar > 1.25 ? 6 : 5, scale());

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H) return;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const newAr = W / H;
    heat.width = W < 700 ? 72 : 128;
    heat.height = Math.max(24, Math.round(heat.width / newAr));
    img = hctx.createImageData(heat.width, heat.height);
    // Phones change height as the address bar shows and hides, so only a
    // change of width starts a new landscape.
    if (!wells || W !== lastW) {
      lastW = W;
      ar = newAr;
      wells = fresh();
      from = to = wells;
      scatter();
      setPhase(0);
    }
  }

  function scatter() {
    for (const p of P) {
      p.x = Math.random() * ar;
      p.y = Math.random();
      p.vx = p.vy = 0;
      p.hop = null;
      p.hist = [];
    }
  }

  const share = () => Math.round((100 * P.filter((p) => !p.hop && basin(wells, p.x, p.y) === 0).length) / N);

  function setPhase(i) {
    phase = i;
    t = 0;
    const id = ORDER[i];
    steps.forEach((s, k) => {
      s.toggleAttribute('data-done', k < i);
      if (k === i) s.setAttribute('aria-current', 'step');
      else s.removeAttribute('aria-current');
    });
    if (id === 'problem') {
      from = wells;
      to = fresh();
      scatter();
      status.textContent = '';
      caption.textContent = 'A landscape of possible answers. Lower is better, and the deepest valley is the best answer there is.';
    } else if (id === 'nn') {
      caption.textContent = `Neural network style descent: ${N} searchers follow the slope downhill. Many settle in a valley that is good but not the best.`;
    } else if (id === 'quantum') {
      afterNN = share();
      caption.textContent = 'Quantum tunnelling, drawn as a cartoon: a searcher stuck in a shallow valley can pass through a narrow ridge into a deeper one nearby.';
    } else {
      afterQ = share();
      caption.textContent = fine ? 'Move your cursor anywhere on the page to raise a hill and watch the searchers reroute.' : 'Touch the landscape to raise a hill and watch the searchers reroute.';
      status.textContent =
        `Descent alone put ${afterNN}% of the searchers in the deepest valley. ` +
        (afterQ > afterNN ? `With tunnelling it reached ${afterQ}%.` : `Tunnelling did not add to that on this landscape.`);
    }
  }

  function step(dt) {
    const id = ORDER[phase];
    // The cursor's hill eases toward the pointer and fades when it leaves.
    if (hillTarget) {
      if (!hill) hill = { x: hillTarget.x, y: hillTarget.y, a: 0, s: 0.11 * scale() };
      hill.x += (hillTarget.x - hill.x) * 0.25;
      hill.y += (hillTarget.y - hill.y) * 0.25;
      hill.a += (0.6 - hill.a) * 0.15;
    } else if (hill) {
      hill.a *= 0.9;
      if (hill.a < 0.01) hill = null;
    }

    if (id === 'problem') {
      wells = blend(from, to, smooth(0, 0.85, t / MS.problem));
      return;
    }
    wells = to;
    const noise = id === 'nn' ? 0.0009 * (1 - t / MS.nn) : 0;
    for (const p of P) {
      if (p.hop) {
        // Mid-tunnel: travel in a straight line through the ridge.
        p.hop.u = Math.min(1, p.hop.u + dt / 420);
        const e = smooth(0, 1, p.hop.u);
        p.x = p.hop.x0 + (p.hop.x1 - p.hop.x0) * e;
        p.y = p.hop.y0 + (p.hop.y1 - p.hop.y0) * e;
        if (p.hop.u >= 1) { p.hop = null; p.vx = p.vy = 0; }
      } else {
        descend(wells, p, hill, g);
        if (noise) { p.x += (Math.random() - 0.5) * noise; p.y += (Math.random() - 0.5) * noise; }
        p.x = clamp(p.x, 0.005, ar - 0.005);
        p.y = clamp(p.y, 0.005, 0.995);
        // Tunnelling rule: only from a shallower valley to a deeper one, and
        // less likely the wider the ridge between them.
        if (id === 'quantum' && Math.random() < 0.02) {
          const here = basin(wells, p.x, p.y);
          if (here > 0) {
            const k = (Math.random() * wells.length) | 0;
            const w = wells[k];
            const d = Math.hypot(w.x - p.x, w.y - p.y);
            if (k !== here && w.a > wells[here].a + 0.05 && Math.random() < Math.exp(-d / (0.3 * scale()))) {
              const a = Math.random() * 6.283, r = Math.random() * w.s * 0.35;
              p.hop = { x0: p.x, y0: p.y, x1: w.x + Math.cos(a) * r, y1: w.y + Math.sin(a) * r, u: 0 };
            }
          }
        }
      }
      p.hist.push(p.x, p.y);
      if (p.hist.length > TRAIL * 2) p.hist.splice(0, 2);
    }
  }

  function draw() {
    // 1. The landscape: valleys glow in the theme's splash colours and fade
    //    to the page colour on high ground, with faint contour lines.
    const gw = heat.width, gh = heat.height, data = img.data;
    const [s1, s2, s3] = pal.stops, pp = pal.paper;
    for (let j = 0; j < gh; j++) {
      const y = (j + 0.5) / gh;
      for (let i = 0; i < gw; i++) {
        const x = ((i + 0.5) / gw) * ar;
        const v = clamp((height(wells, x, y, hill) + 1.05) / 1.6);
        const u = clamp(v / 0.62);
        const a = u < 0.5 ? s1 : s2, b = u < 0.5 ? s2 : s3, k = u < 0.5 ? u * 2 : u * 2 - 2 + 1;
        const fade = smooth(0.08, 0.7, v);
        const line = (v * 13) % 1 < 0.07 ? 0.8 : 1;
        const o = (j * gw + i) * 4;
        for (let c = 0; c < 3; c++) {
          const col = a[c] + (b[c] - a[c]) * k;
          data[o + c] = (col + (pp[c] - col) * fade) * (v < 0.66 ? line : 1);
        }
        data[o + 3] = 255;
      }
    }
    hctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(heat, 0, 0, W, H);

    // 2. The searchers, each with a short trail. Behind the headline they are
    //    dimmed so they never compete with the text.
    const X = (x) => (x / ar) * W, Y = (y) => y * H;
    const t0 = textBox.getBoundingClientRect();
    const pad = 14;
    const behind = (x, y) => x > t0.left - pad && x < t0.right + pad && y > t0.top - pad && y < t0.bottom + pad;
    ctx.lineCap = 'round';
    for (const p of P) {
      const dim = behind(X(p.x), Y(p.y)) ? 0.3 : 1;
      const h = p.hist;
      if (h.length >= 4) {
        ctx.strokeStyle = p.hop ? pal.quantum : pal.ink;
        ctx.globalAlpha = (p.hop ? 0.9 : 0.28) * dim;
        ctx.lineWidth = p.hop ? 2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(X(h[0]), Y(h[1]));
        for (let k = 2; k < h.length; k += 2) ctx.lineTo(X(h[k]), Y(h[k + 1]));
        ctx.stroke();
      }
      ctx.globalAlpha = dim;
      ctx.fillStyle = p.hop ? pal.quantum : pal.ink;
      ctx.beginPath();
      ctx.arc(X(p.x), Y(p.y), p.hop ? 3.2 : 1.9, 0, 6.283);
      ctx.fill();
    }
  }

  function loop(now) {
    const dt = Math.min(50, now - last);
    last = now;
    if (playing && visible && !document.hidden && W && fade > 0.01) {
      t += dt;
      if (t >= MS[ORDER[phase]]) setPhase((phase + 1) % ORDER.length);
      step(dt);
      draw();
    }
    requestAnimationFrame(loop);
  }

  // ---- input ----
  const point = (e) => ({ x: clamp(e.clientX / W) * ar, y: clamp(e.clientY / H) });
  const interactive = (el) => el && el.closest && el.closest('a, button, input, select, textarea, label');
  window.addEventListener('pointermove', (e) => {
    if (fade < 0.2) return;
    if (e.pointerType === 'mouse') hillTarget = point(e);
  }, { passive: true });
  // On touch screens, only a touch on the opening screen raises a hill, so
  // scrolling the rest of the page does not.
  root.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && !interactive(e.target)) hillTarget = point(e); });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => { if (e.pointerType !== 'mouse') hillTarget = null; });
  document.documentElement.addEventListener('pointerleave', () => (hillTarget = null));

  // ---- fade out as the visitor scrolls past the opening screen ----
  let fade = 1;
  const onScroll = () => {
    fade = clamp(1 - window.scrollY / (window.innerHeight * 0.9));
    canvas.style.opacity = fade.toFixed(3);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  pause.addEventListener('click', () => {
    playing = !playing;
    pause.textContent = playing ? 'Pause' : 'Play';
  });
  window.addEventListener('resize', resize);

  readPalette();
  resize();
  if (!W) { canvas.remove(); root.classList.remove('live'); live.hidden = true; status.textContent = staticStatus; return; }
  last = performance.now();
  requestAnimationFrame(loop);
}
