// The site's own pages in the floating search (FloatSearch.astro over /pages-search.json): sections, explainers,
// places, types, GTAverse stories and games. Reads questions the way map search does (search.ts queryWords: filler and
// question words dropped). Every word must start a word of the page's title, kind or words (its singular too); pages
// whose title holds every word come first.
import { normalise, queryWords } from '../map/search.ts';

export type PageEntry = { title: string; kind: string; href: string; text: string; onlyAs?: 'jason' | 'lucia' | null };

const singular = (w: string) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const pad = (s: string) => ` ${normalise(s).replace(/'/g, '')} `;
const hit = (t: string, w: string) => t.includes(` ${w}`) || t.includes(` ${singular(w)}`);

const whole = (t: string, w: string) => t.includes(` ${w} `) || t.includes(` ${singular(w)} `) || t.includes(` ${w}s `);

export function searchPages(all: PageEntry[], q: string) {
  const ws = [...new Set(queryWords(q))];
  if (!ws.length) return [];
  // Pages that hold every word as a whole word come first and, when there are any, alone: "cars" lists Rare vehicles,
  // not "Carcer City". While a word is half typed nothing holds it whole, so the starts of words still match.
  const strict = all.filter((p) => { const t = pad(`${p.title} ${p.kind} ${p.text}`); return ws.every((w) => whole(t, w)); });
  return (strict.length ? strict : all)
    .map((p) => {
      const title = pad(p.title), rest = pad(`${p.kind} ${p.text}`);
      if (!ws.every((w) => hit(title, w) || hit(rest, w))) return null;
      return { p, score: ws.filter((w) => hit(title, w)).length / ws.length };
    })
    .filter((x): x is { p: PageEntry; score: number } => x !== null)
    .sort((a, b) => b.score - a.score || a.p.title.length - b.p.title.length)
    .map((x) => x.p)
    // One line per title: a section and a type page can share one ("Unique weapons").
    .filter((p, i, list) => list.findIndex((o) => o.title === p.title) === i);
}

/** The page's title holds every word asked ("lucia hair" and Lucia's hair): the search lists pages first. */
export function titleHoldsAll(p: PageEntry, q: string) {
  const ws = [...new Set(queryWords(q))];
  const title = pad(p.title);
  return ws.length > 0 && ws.every((w) => hit(title, w));
}
