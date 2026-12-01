// The fit page's swipe deck (SwipeDeck.astro). A port of Design Bookmark's Swipe deck (deck.js) onto the site's spring
// engine (src/lib/springs.ts), with the same springs and the same render: depth lifts each card behind by 5.4% of the
// card's height and shrinks it 5.5%, darkens it 22% (no shadows), and fades the fourth one out.
// Gallery changes: either direction goes to the next photo (the thrown card goes to the back, as in the original); the
// previous button brings the last card back from the left; a tap (under 6 px of travel) opens the photo viewer; a
// one-off nudge on first view prompts the swipe; the dots and the count follow the top card.

import { S, after, clamp, num, register, settled, spring, step, tune, wake, type Spring } from '../../lib/springs';

type Card = { el: HTMLElement; i: number; x: Spring; y: Spring; d: Spring; grabSign: number; flying: boolean };

export function initSwipeDeck(root: HTMLElement) {
  const deck = root.querySelector<HTMLElement>('[data-sd-deck]')!;
  const els = [...root.querySelectorAll<HTMLElement>('[data-sd-card]')];
  const hint = root.querySelector<HTMLElement>('[data-sd-hint]');
  const count = root.querySelector<HTMLElement>('[data-sd-count]');
  const dots = [...root.querySelectorAll<HTMLElement>('[data-sd-dot]')];
  if (els.length < 2) return;

  const T = {
    drag: spring('--spring-deck-drag', '900 50'),
    back: spring('--spring-deck-return', '280 16'),
    depth: spring('--spring-deck-depth', '260 22'),
    fly: spring('--spring-deck-throw', '70 17'),
    th: num('--deck-threshold', 110),
  };
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const cards: Card[] = els.map((el, i) => {
    const c: Card = { el, i, x: S(0), y: S(0), d: S(i), grabSign: 1, flying: false };
    tune(c.x, ...T.drag); tune(c.y, ...T.drag); tune(c.d, ...T.depth);
    return c;
  });
  let order = [...cards];

  const swiped = () => hint?.classList.add('is-gone');
  const sync = () => {
    const top = order[0];
    cards.forEach((c) => {
      const on = c === top;
      c.el.tabIndex = on ? 0 : -1;
      if (on) c.el.removeAttribute('aria-hidden'); else c.el.setAttribute('aria-hidden', 'true');
    });
    if (count) count.textContent = `${top.i + 1} / ${cards.length}`;
    dots.forEach((d, k) => (k === top.i ? d.setAttribute('data-on', '') : d.removeAttribute('data-on')));
  };

  // ---------- drag ----------
  let drag: { c: Card; id: number; x0: number; y0: number; sx: number; sy: number; lx: number; ly: number; lt: number; vx: number; vy: number } | null = null;
  let moved = false; // the last press travelled: swallow its click so a swipe never opens the viewer
  const onDown = (e: PointerEvent) => {
    const c = order[0];
    if (e.currentTarget !== c.el || c.flying || e.button > 0) return;
    const r = c.el.getBoundingClientRect();
    moved = false;
    drag = { c, id: e.pointerId, x0: e.clientX - c.x.x, y0: e.clientY - c.y.x, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, lt: performance.now(), vx: 0, vy: 0 };
    c.grabSign = e.clientY < r.top + r.height / 2 ? 1 : -1; // grabbed by the top: tilts one way, by the bottom: the other
    tune(c.x, ...T.drag); tune(c.y, ...T.drag);
  };
  const onMove = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!moved) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
      moved = true;
      drag.c.el.classList.add('is-dragging');
      try { drag.c.el.setPointerCapture(e.pointerId); } catch { /* the pointer already left */ }
    }
    const now = performance.now(), dt = Math.max(1, now - drag.lt) / 1000;
    drag.vx = drag.vx * 0.5 + ((e.clientX - drag.lx) / dt) * 0.5;
    drag.vy = drag.vy * 0.5 + ((e.clientY - drag.ly) / dt) * 0.5;
    drag.lx = e.clientX; drag.ly = e.clientY; drag.lt = now;
    drag.c.x.t = e.clientX - drag.x0;
    drag.c.y.t = (e.clientY - drag.y0) * 0.6;
    wake();
  };
  const onUp = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { c, vx, vy } = drag; drag = null;
    c.el.classList.remove('is-dragging');
    if (!moved) return; // a tap: the click opens the viewer
    const x = c.x.t;
    const dir = Math.abs(x) > T.th ? Math.sign(x) : Math.abs(vx) > 700 && Math.sign(vx) === Math.sign(x || vx) ? Math.sign(vx) : 0;
    if (dir && e.type !== 'pointercancel') fling(dir, vx, vy);
    else { tune(c.x, ...T.back); tune(c.y, ...T.back); c.x.t = 0; c.y.t = 0; wake(); }
  };
  cards.forEach((c) => {
    c.el.addEventListener('pointerdown', onDown);
    c.el.addEventListener('pointermove', onMove);
    c.el.addEventListener('pointerup', onUp);
    c.el.addEventListener('pointercancel', onUp);
  });
  // Runs before the viewer's own click listener on the card.
  deck.addEventListener('click', (e) => {
    const top = order[0];
    if (moved || top.flying || !top.el.contains(e.target as Node)) { e.stopPropagation(); e.preventDefault(); moved = false; }
  }, true);

  function fling(dir: number, vx = 0, vy = 0) {
    const c = order[0];
    if (!c || c.flying) return;
    swiped();
    // Bake the rise of the cards behind into their springs, or they drop a level and rise again (the original's fix).
    const p = clamp(Math.abs(c.x.x) / (T.th * 1.6), 0, 1);
    order.forEach((o) => { if (o !== c) o.d.x = Math.max(0, o.d.x - p); });
    c.flying = true;
    tune(c.x, ...T.fly); tune(c.y, ...T.fly);
    c.x.v = dir * Math.max(Math.abs(vx), 1500);
    c.x.t = dir * Math.max(innerWidth / 2 + 360, Math.abs(c.x.x) + 420);
    c.y.t = c.y.x + clamp(vy * 0.2, -120, 120);
    order = [...order.slice(1), c];
    sync();
    if (reduce()) { land(c); return; }
    after(0.42, () => land(c));
    wake();
  }
  function land(c: Card) {
    c.flying = false;
    tune(c.x, ...T.drag); tune(c.y, ...T.drag);
    c.x.x = c.x.t = c.x.v = 0; c.y.x = c.y.t = c.y.v = 0;
    c.d.x = order.length + 0.5; // reappear from deeper than the last card
    wake();
  }
  // Previous: the card at the back comes in from the left and lands on top.
  function back() {
    if (order[0]?.flying) return;
    swiped();
    const c = order[order.length - 1];
    order = [c, ...order.slice(0, -1)];
    c.d.x = 0; c.d.v = 0;
    tune(c.x, ...T.back); tune(c.y, ...T.back);
    c.x.x = reduce() ? 0 : -(innerWidth / 2 + 360) * 0.6; c.x.v = 0; c.x.t = 0;
    c.y.x = c.y.t = c.y.v = 0;
    sync(); wake();
  }

  root.querySelectorAll<HTMLElement>('[data-sd-step]').forEach((b) => b.addEventListener('click', () => (b.dataset.sdStep === '1' ? fling(1) : back())));
  deck.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); fling(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
  });

  // The prompt: once, when the deck is first well in view, the top card leans left and springs back.
  if ('IntersectionObserver' in window && !reduce()) {
    const io = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      io.disconnect();
      after(0.5, () => {
        const c = order[0];
        if (drag || c.flying || hint?.classList.contains('is-gone')) return;
        tune(c.x, ...T.back); c.x.t = -Math.min(64, deck.clientWidth * 0.14);
        after(0.28, () => { if (!drag && !c.flying) c.x.t = 0; wake(); });
        wake();
      });
    }, { threshold: 0.6 });
    io.observe(deck);
  }

  register({
    frame(dt) {
      order.forEach((c, i) => { c.d.t = i; });
      cards.forEach((c) => { step(c.x, dt); step(c.y, dt); step(c.d, dt); });
    },
    render() {
      const top = order[0];
      const h = deck.clientHeight;
      const p = top && !top.flying ? clamp(Math.abs(top.x.x) / (T.th * 1.6), 0, 1) : 0;
      cards.forEach((c) => {
        const isTop = c === top;
        c.el.classList.toggle('is-top', isTop);
        const depth = Math.max(0, c.d.x - (isTop || c.flying ? 0 : p));
        const s = 1 - Math.min(depth, 3) * 0.055;
        const y = Math.min(depth, 3) * h * 0.054; // 16 px on the original's 296 px card
        const rot = c.x.x * 0.065 * c.grabSign;
        c.el.style.transform = `translate(${c.x.x.toFixed(2)}px,${(c.y.x + y).toFixed(2)}px) rotate(${rot.toFixed(3)}deg) scale(${s.toFixed(4)})`;
        c.el.style.opacity = String(clamp(3.6 - depth, 0, 1));
        c.el.style.filter = depth > 0.01 ? `brightness(${(1 - Math.min(depth, 3) * 0.22).toFixed(3)})` : '';
        c.el.style.zIndex = String(c.flying ? 50 : 40 - Math.round(c.d.t));
      });
    },
    idle: () => !drag && cards.every((c) => !c.flying && settled(c.x, 0.05) && settled(c.y, 0.05) && settled(c.d, 0.001)),
  });
  sync();
}
