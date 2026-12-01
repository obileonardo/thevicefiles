// Home chapter 007, The map (TheMap.astro).
// The coast drawing is fetched when the chapter nears the screen (it is built at deploy and git-ignored, like the
// hero's), drawn into every [data-mp-coast] group, and swept in from the south once on first view (clip-path, 1.6s,
// --ease-in-out; never on a back navigation; reduced motion: a short fade). Hovering or focusing a region row makes
// it the active row (its second line crossfades in) and lights that region's pinned finds on the drawing; while the
// pointer or focus is in the list, the drawing shows the active region's tag (LR23). CSS runs the fades (LR13 order:
// old out, then new in); a row reached from the keyboard swaps at once (data-key).
// Zoom (Chime, 1 Dec 2026): while a row is engaged, the drawing zooms onto that region's pins on a spring
// (--spring-map-zoom, stiffness and damping) and their pins pulse; leaving the list zooms back out to all of Leonida.
// A region with no pins keeps the whole map. Reduced motion: the zoom jumps instead of travelling.

import { S, clamp, register, spring, step, tune, wake, settled } from '../../lib/springs';

type Coast = { aspect: number; paths: number[][][] };

export function initTheMap(root: HTMLElement) {
  const art = root.querySelector<HTMLElement>('[data-mp-art]');
  const list = root.querySelector<HTMLElement>('[data-mp-list]');
  const rows = [...root.querySelectorAll<HTMLElement>('[data-mp-row]')];
  // Everything that follows the active region: its row, its pin group and its tag.
  const marks = [...root.querySelectorAll<Element>('[data-mp-row], [data-mp-pins], [data-mp-tag]')];
  const regionOf = (el: Element) => el.getAttribute('data-mp-row') || el.getAttribute('data-mp-pins') || el.getAttribute('data-mp-tag');
  const zoomG = root.querySelector<SVGGElement>('[data-mp-zoom]');
  const svg = zoomG?.ownerSVGElement;
  const vb = svg?.viewBox.baseVal;
  const W = vb?.width ?? 1000, H = vb?.height ?? 1000;
  const [k, c] = spring('--spring-map-zoom', '260 24');
  const z = { s: S(1, k, c), x: S(W / 2, k, c), y: S(H / 2, k, c) };
  [z.s, z.x, z.y].forEach((sp) => tune(sp, k, c));
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let active = rows[0]?.dataset.mpRow ?? '';
  const aim = () => {
    const box = root.dataset.engaged !== undefined ? root.querySelector<SVGGElement>(`[data-mp-pins="${active}"]`)?.dataset.box : undefined;
    if (box) {
      const [x0, y0, x1, y1] = box.split(' ').map(Number);
      // Fit the pins with room around them; one pin (or one spot) zooms in by at most 3.2x.
      const bw = Math.max(x1 - x0, 1), bh = Math.max(y1 - y0, 1);
      z.s.t = clamp(Math.min((W * 0.55) / bw, (H * 0.55) / bh), 1, 3.2);
      z.x.t = (x0 + x1) / 2; z.y.t = (y0 + y1) / 2;
      root.dataset.zoomed = '';
    } else {
      z.s.t = 1; z.x.t = W / 2; z.y.t = H / 2;
      delete root.dataset.zoomed;
    }
    if (still()) [z.s, z.x, z.y].forEach((sp) => { sp.x = sp.t; sp.v = 0; });
    wake();
  };
  if (zoomG) register({
    frame(dt) { step(z.s, dt); step(z.x, dt); step(z.y, dt); },
    render() {
      // Keep the zoom centre far enough in that the drawing never leaves an empty edge.
      const s = z.s.x, hw = W / (2 * s), hh = H / (2 * s);
      const cx = clamp(z.x.x, hw, W - hw), cy = clamp(z.y.x, hh, H - hh);
      zoomG.setAttribute('transform', s === 1 && cx === W / 2 && cy === H / 2 ? '' : `translate(${W / 2} ${H / 2}) scale(${s.toFixed(4)}) translate(${(-cx).toFixed(2)} ${(-cy).toFixed(2)})`);
    },
    idle: () => settled(z.s, 0.0005) && settled(z.x, 0.05) && settled(z.y, 0.05),
  });
  const setActive = (id: string) => { active = id; marks.forEach((m) => (regionOf(m) === id ? m.setAttribute('data-active', '') : m.removeAttribute('data-active'))); aim(); };
  let hovered = false;
  const engage = () => { if (hovered || list?.contains(document.activeElement)) root.dataset.engaged = ''; else delete root.dataset.engaged; aim(); };
  rows.forEach((r) => {
    r.addEventListener('pointerenter', () => { delete root.dataset.key; setActive(r.dataset.mpRow!); });
    r.addEventListener('focus', () => {
      if (r.matches(':focus-visible')) root.dataset.key = '';
      setActive(r.dataset.mpRow!);
    });
  });
  list?.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { hovered = true; engage(); } });
  list?.addEventListener('pointerleave', () => { hovered = false; engage(); });
  list?.addEventListener('focusin', engage);
  list?.addEventListener('focusout', () => requestAnimationFrame(engage));

  const draw = (coast: Coast) => {
    const d = coast.paths.map((p) => `M${p.map(([x, y]) => `${(x * 1000).toFixed(1)} ${(y * 1000).toFixed(1)}`).join('L')}Z`).join('');
    root.querySelectorAll<SVGGElement>('[data-mp-coast]').forEach((g) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      g.replaceChildren(path);
    });
  };
  const load = async () => {
    const url = art?.dataset.coast;
    if (!url) return;
    try {
      const res = await fetch(url);
      if (res.ok) draw(await res.json());
    } catch { /* no drawing: the collectible dots still outline Leonida */ }
  };

  if (!art) return;
  const back = document.documentElement.classList.contains('nav-back');
  if (!('IntersectionObserver' in window)) { art.dataset.in = 'skip'; load(); return; }
  // Load a screen early; draw once the drawing is a fifth in view.
  const near = new IntersectionObserver(([e]) => { if (e.isIntersecting) { near.disconnect(); load(); } }, { rootMargin: '100% 0px' });
  near.observe(root);
  if (back) { art.dataset.in = 'skip'; return; }
  const seen = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    art.dataset.in = 'in';
    seen.disconnect();
  }, { threshold: 0.2 });
  seen.observe(art);
}
