// "Playing as" (Chime, 4 Dec 2026): Jason mode and Lucia mode. Picking a character ("Playing as" in the menu) keeps only
// what that character can get across the whole site, theirs first, and the choice is kept on this device. No choice (the
// default) shows both. Content only one of them can get carries only_as ('jason' or 'lucia'); everything else is shared
// and always shows.
//
// How a page takes part:
//   - an item in a list: data-only-as={item.only_as}. Global CSS (styles/base.css) hides it in the other mode and puts
//     it first (CSS order) in its own; lists with the filter bar (FilterBar.astro) also leave it out of their counts.
//   - a count: {...asCounts(items)} on the element that shows the number; it switches with the mode.
//   - a list that would go empty in one mode: data-as-none="lucia" (or "jason") hides it in that mode, and a
//     data-as-note="lucia" element shows only in that mode to say why.
// The first paint already knows the mode (an inline script in layouts/Base.astro sets html[data-as]), so nothing
// flashes in and out. ?as=jason or ?as=lucia shows a page in that mode without keeping it (for checks).

export type PlayAs = 'jason' | 'lucia';
export const AS_KEY = 'vf-as';
export const AS_EVENT = 'vf:as';
export const AS_NAMES: Record<PlayAs, string> = { jason: 'Jason', lucia: 'Lucia' };

// A fit with pieces for both of them is 'both' (Chime, 4 Dec 2026: in Jason mode nothing of Lucia's shows): it shows
// only when no character is picked.
type Tagged = { only_as?: PlayAs | 'both' | null };
/** Build time: the attributes for a count element, the number each mode shows. */
export const asCounts = (items: readonly Tagged[]) => ({
  'data-n-jason': String(items.filter((i) => !i.only_as || i.only_as === 'jason').length),
  'data-n-lucia': String(items.filter((i) => !i.only_as || i.only_as === 'lucia').length),
});
/** Build time: data-as-none for a list, the modes in which none of its items would show. */
export const asNone = (items: readonly Tagged[]): { 'data-as-none'?: string } => {
  const none = (['jason', 'lucia'] as const).filter((m) => items.length > 0 && items.every((i) => i.only_as && i.only_as !== m));
  return none.length ? { 'data-as-none': none.join(' ') } : {};
};
/** Build time: the modes in which a list would show nothing (for its AsNote). */
export const emptyIn = (items: readonly Tagged[], mode: PlayAs) => (asNone(items)['data-as-none'] ?? '').split(' ').includes(mode);
/** Can this character get it? No mode: everything shows. */
export const asShows = (onlyAs: string | null | undefined, mode: PlayAs | null) => !mode || !onlyAs || onlyAs === mode;

const parse = (v: string | null | undefined): PlayAs | null => (v === 'jason' || v === 'lucia' ? v : null);
export const readAs = (): PlayAs | null => parse(document.documentElement.dataset.as);
export const writeAs = (mode: PlayAs | null) => {
  try {
    if (mode) localStorage.setItem(AS_KEY, mode); else localStorage.removeItem(AS_KEY);
  } catch { /* private mode or blocked storage: the choice lasts for this page */ }
  if (mode) document.documentElement.dataset.as = mode; else delete document.documentElement.dataset.as;
  applyAsCounts(mode);
  document.dispatchEvent(new CustomEvent(AS_EVENT, { detail: mode }));
};
export const onAsChange = (fn: (mode: PlayAs | null) => void) =>
  document.addEventListener(AS_EVENT, (e) => fn((e as CustomEvent<PlayAs | null>).detail));

/** Every [data-n-jason] count on the page shows the mode's number (the build's number when no mode is on). */
export const applyAsCounts = (mode: PlayAs | null = readAs()) => {
  document.querySelectorAll<HTMLElement>('[data-n-jason]').forEach((el) => {
    if (el.dataset.nAll === undefined) el.dataset.nAll = el.textContent ?? '';
    const all = el.dataset.nAll;
    if (!mode) { if (el.textContent !== all) el.textContent = all; return; }
    const n = Number(mode === 'jason' ? el.dataset.nJason : el.dataset.nLucia);
    const text = all.replace(/\d[\d,]*/, (m) => (m.includes(',') ? n.toLocaleString('en-GB') : String(n)));
    if (el.textContent !== text) el.textContent = text;
  });
};

let started = false;
/** Runs once per page (from the header, which every page has): counts follow the mode, now and when it changes. */
export const initAs = () => {
  if (started) return;
  started = true;
  applyAsCounts();
  // A choice made in another tab follows here too.
  addEventListener('storage', (e) => {
    if (e.key !== AS_KEY) return;
    const mode = parse(e.newValue);
    if (mode === readAs()) return;
    if (mode) document.documentElement.dataset.as = mode; else delete document.documentElement.dataset.as;
    applyAsCounts(mode);
    document.dispatchEvent(new CustomEvent(AS_EVENT, { detail: mode }));
  });
};
