// The filter dropdowns' motion: Design Bookmark's Spring dropdown (designbookmark.com/motion#db-spring-dropdown), as
// Sinima's SpringMenu has it (Chime, 9 Dec 2026: "the dropdown state is not instant" there). The menu's height is a
// spring, so it drops with a little overshoot as it widens from 90%; the rows fall in 45 ms apart, the sixth onward
// together; the hover highlight is one fill whose edge facing the move is stiff and whose far edge is soft, so it
// stretches between rows; a pick draws its tick, and the caller folds the menu away a beat later. Keyboard opens,
// moves and closes at once (no motion on keyboard actions). Reduced motion: every spring critically damped (tune()).
// Values: the --spring-dd-* tokens in tokens.css. Runs on the shared loop in src/lib/springs.ts.
import { S, tune, step, register, wake, after, clamp, spring, reduce, type Spring } from '../../lib/springs';

const TICK = 22; // the tick path's length (stroke-dasharray)

export type MenuMotion = {
  isOpen(): boolean;
  open(byKey: boolean): void;
  close(byKey: boolean): void;
  /** Move the highlight to row i; `now` jumps it there (keyboard, first appearance). */
  hover(i: number, now: boolean): void;
  /** Draw the tick on the row with this value and undraw the others. */
  picked(value: string): void;
};

export function menuMotion(pop: HTMLElement): MenuMotion {
  const make = (x: number, [k, c]: [number, number]) => { const s = S(x, k, c); tune(s, k, c); return s; };
  const height = spring('--spring-dd-height', '300 23'), fade = spring('--spring-dd-fade', '400 34');
  const row = spring('--spring-dd-row', '300 24'), lead = spring('--spring-dd-lead', '620 36');
  const trail = spring('--spring-dd-trail', '200 20'), tick = spring('--spring-dd-tick', '260 26');
  const H = make(0, height), O = make(0, fade), HO = make(0, fade);
  const T = make(0, lead), B = make(0, lead), L = make(0, lead), R = make(0, lead);
  const hl = pop.querySelector<HTMLElement>('.fb__hl')!;
  const rows = [...pop.querySelectorAll<HTMLElement>('.fb__opt')].map((el) => ({ el, path: el.querySelector<SVGPathElement>('.fb__tick path'), s: make(0, row), k: make(0, tick) }));
  const all: Spring[] = [H, O, HO, T, B, L, R, ...rows.flatMap((r) => [r.s, r.k])];
  let isOpen = false, hov = -1, full = 0, gen = 0, resting = true;

  const box = (i: number) => { const el = rows[i].el; return { t: el.offsetTop, b: el.offsetTop + el.offsetHeight, l: el.offsetLeft, r: el.offsetLeft + el.offsetWidth }; };
  const still = () => all.every((s) => Math.abs(s.x - s.t) < 0.01 && Math.abs(s.v) < 0.01);
  const render = () => {
    const h = Math.max(0, H.x), o = clamp(O.x, 0, 1);
    pop.style.height = `${h.toFixed(2)}px`;
    pop.style.opacity = o.toFixed(3);
    pop.style.visibility = h < 1 ? 'hidden' : 'visible';
    pop.style.transform = `scaleX(${(0.9 + 0.1 * Math.min(1.06, Math.max(0, h / (full || 1)))).toFixed(4)})`;
    for (const r of rows) {
      r.el.style.opacity = clamp(r.s.x, 0, 1).toFixed(3);
      r.el.style.transform = `translateY(${((r.s.x - 1) * 14).toFixed(2)}px)`;
      if (r.path) r.path.style.strokeDashoffset = (TICK * (1 - clamp(r.k.x, 0, 1))).toFixed(2);
    }
    hl.style.opacity = (clamp(HO.x, 0, 1) * o).toFixed(3);
    const t = Math.min(T.x, B.x - 16), l = Math.min(L.x, R.x - 16);
    hl.style.transform = `translate(${l.toFixed(2)}px, ${t.toFixed(2)}px)`;
    hl.style.width = `${Math.max(16, R.x - l).toFixed(2)}px`;
    hl.style.height = `${Math.max(16, B.x - t).toFixed(2)}px`;
  };
  // At rest it says so (data-state "open" or "closed"), for tests; closed, it leaves the page's tab order and layers.
  const settle = () => {
    for (const s of all) { s.x = s.t; s.v = 0; }
    render();
    if (isOpen) pop.style.height = ''; // open at rest: its own height, so changing counts never clip a row
    else pop.hidden = true;
    pop.dataset.state = isOpen ? 'open' : 'closed';
    resting = true;
  };
  register({
    frame(dt) { if (!resting) for (const s of all) step(s, dt); },
    render() { if (resting) return; if (still()) settle(); else { render(); pop.dataset.state = 'moving'; } },
    idle: () => resting,
  });
  const go = () => { resting = false; wake(); };

  const hover = (i: number, now: boolean) => {
    if (!isOpen || i < 0 || i >= rows.length || i === hov) return; // a closing menu keeps its highlight fading out
    const to = box(i);
    if (now || hov < 0) {
      for (const [s, x] of [[T, to.t], [B, to.b], [L, to.l], [R, to.r]] as const) { s.x = s.t = x; s.v = 0; }
    } else {
      // The edge facing the move leads, stiff; the far edge trails, soft: the highlight stretches between rows.
      const from = box(hov), down = to.t > from.t, right = to.l > from.l;
      tune(down ? B : T, ...lead); tune(down ? T : B, ...trail);
      tune(right ? R : L, ...lead); tune(right ? L : R, ...trail);
      if (to.t === from.t) { tune(T, ...lead); tune(B, ...lead); }
      if (to.l === from.l) { tune(L, ...lead); tune(R, ...lead); }
      T.t = to.t; B.t = to.b; L.t = to.l; R.t = to.r;
    }
    hov = i;
    HO.t = 1;
    go();
  };

  return {
    isOpen: () => isOpen,
    hover,
    open(byKey) {
      const g = ++gen;
      isOpen = true;
      pop.hidden = false;
      pop.style.height = 'auto';
      full = pop.offsetHeight;
      pop.style.height = `${Math.max(0, H.x)}px`;
      H.t = full; O.t = 1;
      rows.forEach((r, i) => {
        // The tick starts where the choice is now: it may have changed while the menu was closed.
        const on = r.el.getAttribute('aria-checked') === 'true' ? 1 : 0;
        r.k.x = r.k.t = on; r.k.v = 0;
        if (byKey || reduce()) r.s.t = 1;
        else after((50 + Math.min(i, 5) * 45) / 1000, () => { if (g === gen) { r.s.t = 1; go(); } });
      });
      hov = -1;
      hover(Math.max(0, rows.findIndex((r) => r.el.getAttribute('aria-checked') === 'true')), true);
      if (byKey) settle(); else go();
    },
    close(byKey) {
      const g = ++gen;
      isOpen = false;
      if (pop.style.height === '') pop.style.height = `${pop.offsetHeight}px`;
      full = full || pop.offsetHeight;
      H.t = 0; O.t = 0; HO.t = 0; hov = -1;
      const n = rows.length;
      rows.forEach((r, i) => {
        if (byKey || reduce()) r.s.t = 0;
        else after((Math.min(n - 1 - i, 5) * 20) / 1000, () => { if (g === gen) { r.s.t = 0; go(); } }); // bottom up, the sixth onward together
      });
      if (byKey) settle(); else go();
    },
    picked(value) {
      for (const r of rows) r.k.t = (r.el.dataset.value ?? '') === value ? 1 : 0;
      go();
    },
  };
}
