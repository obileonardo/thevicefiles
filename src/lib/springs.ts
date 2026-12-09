// A tiny spring engine (stiffness and damping, not durations), ported from Design Bookmark's motion studies
// (shared/motion.js) for the home map's zoom and the fit page's swipe deck. One rAF loop for every component that
// registers, four sub-steps a frame so stiff springs stay stable, and a 1/30 s cap so a background tab never jumps.
// Reduced motion: every spring is made critically damped (no overshoot); callers also shorten or skip the move.
// Spring values live in tokens.css as "stiffness damping" pairs (--spring-deck-drag: 900 50) and are read here.

export type Spring = { x: number; v: number; t: number; k: number; c: number };

export const reduce = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const S = (x: number, k = 400, c = 30): Spring => ({ x, v: 0, t: x, k, c });
export const tune = (s: Spring, k: number, c: number) => { s.k = k; s.c = reduce() ? 2 * Math.sqrt(k) : c; };
export const step = (s: Spring, dt: number) => { const a = -s.k * (s.x - s.t) - s.c * s.v; s.v += a * dt; s.x += s.v * dt; };
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** True once a spring is at rest on its target (within `eps`). */
export const settled = (s: Spring, eps = 0.001) => Math.abs(s.x - s.t) < eps && Math.abs(s.v) < eps * 10;

const token = (name: string, fallback: string) =>
  (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue(name).trim()) || fallback;
/** A "stiffness damping" pair from a CSS custom property. */
export const spring = (name: string, fallback: string): [number, number] => {
  const [k, c] = token(name, fallback).split(/\s+/).map(Number);
  return [k, c];
};
export const num = (name: string, fallback: number) => parseFloat(token(name, String(fallback)));

type Comp = { frame(dt: number): void; render(): void; idle?(): boolean };
const comps = new Set<Comp>();
const timers: { t: number; fn: () => void }[] = [];
let raf = 0;
let last = 0;

function loop(now: number) {
  const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
  for (let i = timers.length - 1; i >= 0; i--) if ((timers[i].t -= dt) <= 0) timers.splice(i, 1)[0].fn();
  const sub = 4;
  for (let k = 0; k < sub; k++) comps.forEach((c) => c.frame(dt / sub));
  comps.forEach((c) => c.render());
  // Sleep when nothing moves: no timers and every component idle.
  if (!timers.length && [...comps].every((c) => c.idle?.() ?? false)) { raf = 0; return; }
  raf = requestAnimationFrame(loop);
}

/** Start (or keep) the loop running; call after changing a target. */
export function wake() {
  if (raf || typeof requestAnimationFrame !== 'function') return;
  last = performance.now();
  raf = requestAnimationFrame(loop);
}
export function register(c: Comp) { comps.add(c); wake(); return () => comps.delete(c); }
/** Run `fn` after `sec` seconds of loop time. */
export function after(sec: number, fn: () => void) { timers.push({ t: sec, fn }); wake(); }
