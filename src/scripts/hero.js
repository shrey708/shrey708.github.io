// Home page background: the landscape fills the whole page behind the
// content, plays on its own, reacts to the cursor, and fades out as the
// visitor scrolls past the opening screen. The explanation of what it shows
// lives on the optimization page.
import { createLandscape } from './landscape-engine.js';

const root = document.querySelector('[data-hero]');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Two flow strengths to compare: the default keeps the optimization valleys
// strong under the moving grid; ?bg=video lets the turbulent flow lead, as
// in the reference video.
const VARIANT = new URLSearchParams(location.search).get('bg') === 'video' ? 'video' : 'flow';
const FLOW = VARIANT === 'video' ? 0.85 : 0.5;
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
  const scape = createLandscape(layer, { style: 'halftone', flow: FLOW, intro: 3200 });
  if (!scape || !scape.resize()) { layer.remove(); return; }
  layer.dataset.mode = scape.mode;
  layer.dataset.variant = VARIANT;
  // In the grid styles the shader keeps text areas quiet itself, so the CSS
  // scrim would only hide the characters behind the outlined name.
  root.dataset.bg = scape.mode;
  root.classList.add('live');

  const pause = root.querySelector('[data-pause]');
  pause.hidden = false;
  const headline = root.querySelector('.intro h1');
  const tagline = root.querySelector('.intro .tagline');
  const link = root.querySelector('.pop');
  const name = headline.querySelector('.name') || headline;
  const rest = headline.querySelector('.name + .line') || headline;
  // The name span is a block as wide as the column, so measure its text.
  const range = document.createRange();
  const nameWidth = () => { range.selectNodeContents(name); return range.getBoundingClientRect().width; };
  // The characters run behind all of the text at full strength: each letter
  // carries its own dark halo (CSS), so there is no box behind the headline.
  // Searchers still skip the solid lines so no bright + lands on a letter;
  // level 1 means the ground there is not dimmed.
  const textRect = () => {
    const a = headline.getBoundingClientRect(), b = tagline.getBoundingClientRect(), top = rest.getBoundingClientRect().top;
    const n = name.getBoundingClientRect();
    return [
      { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top, bottom: b.bottom, level: 1, skip: true },
      // The outlined name: shapes stay at full strength inside it, and
      // searchers go around it so nothing bright crosses the outline.
      { left: n.left, right: n.left + nameWidth(), top: n.top, bottom: n.bottom, level: 1, skip: true },
    ];
  };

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
      const l = link && link.getBoundingClientRect();
      // The link keeps a light dimming only, not a dark patch.
      scape.draw(l ? [...textRect(), { left: l.left, right: l.right, top: l.top, bottom: l.bottom, level: 0.45, skip: true }] : textRect());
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
