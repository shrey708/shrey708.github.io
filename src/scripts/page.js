// Page-level behaviour. All of it is optional: without JavaScript, or with
// reduced motion requested, every item is simply visible and static.
//
// Motion lives in three places only: the hero's entrance on load, one scroll
// moment (the statement in About), and the hover and press layer in CSS.
// Nothing else moves when the page scrolls.

const html = document.documentElement;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// 1. Hero entrance, once.
if (!reduced) html.classList.add('enter');

// 2. Track filters.
const chips = [...document.querySelectorAll('[data-filter]')];
const items = [...document.querySelectorAll('[data-tracks]')];
const count = document.querySelector('[data-filter-count]');
for (const chip of chips) {
  chip.addEventListener('click', () => {
    const t = chip.dataset.filter;
    for (const c of chips) c.setAttribute('aria-pressed', String(c === chip));
    let shown = 0;
    for (const el of items) {
      const on = t === 'all' || el.dataset.tracks.split(' ').includes(t);
      el.toggleAttribute('hidden', !on);
      if (on) shown++;
    }
    if (count) count.textContent = `Showing ${shown} of ${items.length} roles and projects.`;
  });
}

// 3. Career board: pointing at a block marks its role in the list, and back.
const blocks = [...document.querySelectorAll('.bblock')];
const mark = (id, on) => {
  for (const b of blocks) if (b.dataset.role === id) b.classList.toggle('hot', on);
  document.getElementById(`role-${id}`)?.classList.toggle('hot', on);
};
for (const b of blocks) {
  for (const [type, on] of [['pointerenter', true], ['pointerleave', false], ['focus', true], ['blur', false]]) {
    b.addEventListener(type, () => mark(b.dataset.role, on));
  }
  // Following a block's link must show its role even if a filter hid it.
  b.addEventListener('click', () => chips.find((c) => c.dataset.filter === 'all')?.click());
}
for (const card of document.querySelectorAll('.card[id^="role-"]')) {
  const id = card.id.slice(5);
  card.addEventListener('pointerenter', () => mark(id, true));
  card.addEventListener('pointerleave', () => mark(id, false));
}

// 4. The scroll moment: the statement lights up word by word as it crosses
//    the screen, and runs back on the way up. The text is always readable.
const statement = document.querySelector('[data-statement]');
if (statement && !reduced) {
  // Three words carry the three track colours.
  const tint = { 'mathematics,': 'c1', solver: 'c2', fast: 'c3' };
  const words = statement.textContent.trim().split(/\s+/);
  statement.setAttribute('role', 'text');
  statement.setAttribute('aria-label', words.join(' '));
  statement.replaceChildren(
    ...words.flatMap((w, i) => {
      const s = document.createElement('span');
      s.className = `w ${tint[w] || ''}`.trim();
      s.setAttribute('aria-hidden', 'true');
      s.textContent = w;
      return i ? [' ', s] : [s];
    }),
  );
  const spans = [...statement.querySelectorAll('.w')];
  let queued = false;
  const update = () => {
    queued = false;
    const r = statement.getBoundingClientRect();
    const vh = window.innerHeight;
    // 0 when the statement's top is 85% down the screen, 1 by the time it reaches 35%.
    const p = Math.max(0, Math.min(1, (vh * 0.85 - r.top) / (vh * 0.5)));
    const lit = Math.round(p * spans.length);
    spans.forEach((s, i) => s.classList.toggle('lit', i < lit));
  };
  window.addEventListener('scroll', () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });
  window.addEventListener('resize', update);
  update();
}

// 5. Track labels type themselves in the first time their row is on screen.
const labels = [...document.querySelectorAll('.tags li')];
if (!reduced && 'IntersectionObserver' in window) {
  const seen = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) {
        en.target.classList.add('seen');
        seen.unobserve(en.target);
      }
    }
  }, { rootMargin: '0px 0px -10% 0px' });
  for (const l of labels) seen.observe(l);
} else {
  for (const l of labels) l.classList.add('seen');
}

// 6. The quantum explainer. Without JavaScript it is an ordinary section and
//    the button is a link to it. With JavaScript it starts closed, the button
//    opens it and scrolls to it, and Close puts it away again.
const explainer = document.querySelector('[data-explainer]');
const openers = [...document.querySelectorAll('[data-explain]')];
const closer = document.querySelector('[data-explain-close]');
if (explainer && openers.length) {
  explainer.hidden = true;
  closer.hidden = false;
  const set = (open) => {
    explainer.hidden = !open;
    for (const o of openers) o.setAttribute('aria-expanded', String(open));
  };
  for (const o of openers) {
    o.addEventListener('click', (e) => {
      e.preventDefault();
      const open = explainer.hidden;
      set(open);
      if (open) {
        if (!reduced) {
          explainer.classList.remove('opening');
          void explainer.offsetWidth;
          explainer.classList.add('opening');
        }
        explainer.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
        explainer.querySelector('h2').setAttribute('tabindex', '-1');
        explainer.querySelector('h2').focus({ preventScroll: true });
      }
    });
  }
  closer.addEventListener('click', () => {
    set(false);
    openers[0].focus({ preventScroll: true });
    document.getElementById('top').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  });
  // A visitor arriving on a link to #quantum sees it open.
  if (location.hash === '#quantum') set(true);
}
