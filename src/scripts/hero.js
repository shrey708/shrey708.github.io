// Home page background: the landscape fills the whole page behind the
// content, plays on its own, reacts to the cursor, and fades out as the
// visitor scrolls past the opening screen. The explanation of what it shows
// lives on the optimization page.
import { createLandscape } from './landscape-engine.js';

const root = document.querySelector('[data-hero]');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ORDER = ['problem', 'nn', 'quantum', 'result'];
const MS = { problem: 3200, nn: 6000, quantum: 5500, result: 6000 };
const clamp = (v) => Math.max(0, Math.min(1, v));

if (root && !reduced) {
  try {
    init();
  } catch {
    // Keep the still background.
  }
}

function init() {
  const layer = document.createElement('div');
  layer.className = 'landscape';
  layer.setAttribute('aria-hidden', 'true');
  document.body.prepend(layer);
  // ASCII style on the home page; the optimization page keeps the smooth one.
  const scape = createLandscape(layer, { style: 'ascii' });
  if (!scape || !scape.resize()) { layer.remove(); return; }
  layer.dataset.mode = scape.mode;
  // In ASCII mode the shader keeps text areas quiet itself, so the CSS
  // scrim would only hide the characters behind the outlined name.
  root.dataset.bg = scape.mode;
  root.classList.add('live');

  const pause = root.querySelector('[data-pause]');
  pause.hidden = false;
  const headline = root.querySelector('.intro h1');
  const tagline = root.querySelector('.intro .tagline');
  const link = root.querySelector('.pop');
  const name = headline.querySelector('.name');
  const rest = headline.querySelector('.name + .line') || headline;
  // The rest of the headline and the tagline sit on near-plain ground. The
  // outlined name only dims the characters a little, so they show through
  // the letters, and searchers may cross it.
  const textRect = () => {
    const a = headline.getBoundingClientRect(), b = tagline.getBoundingClientRect(), top = rest.getBoundingClientRect().top;
    const out = [{ left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top, bottom: b.bottom }];
    if (name) {
      const n = name.getBoundingClientRect();
      out.push({ left: n.left, right: n.left + nameWidth(), top: n.top, bottom: n.bottom, level: 0.6 });
    }
    return out;
  };
  // The name span is a block as wide as the column, so measure its text.
  const range = document.createRange();
  const nameWidth = () => { range.selectNodeContents(name); return range.getBoundingClientRect().width; };

  let phase = 0, t = 0, playing = true, last = performance.now(), fade = 1;
  scape.setPhase(ORDER[0]);

  function loop(now) {
    const dt = Math.min(50, now - last);
    last = now;
    if (playing && !document.hidden && fade > 0.01) {
      t += dt;
      if (t >= MS[ORDER[phase]]) {
        phase = (phase + 1) % ORDER.length;
        t = 0;
        scape.setPhase(ORDER[phase]);
      }
      scape.step(dt, t / MS[ORDER[phase]]);
      scape.draw(link ? [...textRect(), link.getBoundingClientRect()] : textRect());
      layer.dataset.sharpness = scape.sharpness;
    }
    requestAnimationFrame(loop);
  }

  // The cursor raises a hill anywhere on the page while the landscape shows.
  const interactive = (el) => el && el.closest && el.closest('a, button, input, select, textarea, label');
  window.addEventListener('pointermove', (e) => {
    if (fade > 0.2 && e.pointerType === 'mouse') scape.setHill(scape.point(e.clientX, e.clientY));
  }, { passive: true });
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' && !interactive(e.target)) scape.setHill(scape.point(e.clientX, e.clientY));
  });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => { if (e.pointerType !== 'mouse') scape.setHill(null); });
  document.documentElement.addEventListener('pointerleave', () => scape.setHill(null));

  const onScroll = () => {
    fade = clamp(1 - window.scrollY / (window.innerHeight * 0.9));
    layer.style.opacity = fade.toFixed(3);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => scape.resize());
  onScroll();

  pause.addEventListener('click', () => {
    playing = !playing;
    pause.setAttribute('aria-pressed', String(!playing));
    pause.setAttribute('aria-label', playing ? 'Pause background animation' : 'Play background animation');
  });
  requestAnimationFrame(loop);
}
