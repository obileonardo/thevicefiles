// Suggestions in the floating search (FloatSearch.astro, Chime, 1 Dec 2026: "if I ask it a random question it shows me
// suggestions"). Pure functions, so they are unit tested (scripts/test/suggest.test.ts).
// - suggest(): as you type, up to `max` names from the guide that complete what was typed: find titles, fit names,
//   styles, places, types and example questions. Every typed word must start a word of the suggestion; the last one
//   may be half typed ("old mo" → "Old Money 1"). Filler words ("where", "is", "the") are skipped.
// - didYouMean(): a typed word that is in nothing, swapped for the closest word the guide has (one or two letters
//   off, "bigfot" → "bigfoot", "chian" → "chain"), so a typo still finds its answer. Words under 5 letters are left
//   alone ("best" is not a typo of "bet"), as is a word the guide has the start of ("hello" is not "hell").
import { normalise, queryWords } from '../map/search.ts';

export type Suggestion = { kind: 'find' | 'fit' | 'style' | 'place' | 'type' | 'question' | 'vehicle' | 'weapon' | 'page'; label: string; href?: string; query?: string };

const split = (s: string) => normalise(s).replace(/'/g, '').split(/\s+/).filter(Boolean);

export function suggest(cands: Suggestion[], q: string, max = 6) {
  const typed = split(q);
  if (!typed.length) return [];
  const last = typed[typed.length - 1];
  // Whole words: filler dropped (search.ts); the last word stays even when it is filler, as it may be half typed.
  const full = queryWords(typed.slice(0, -1).join(' '));
  const want = [...full, last];
  const seen = new Set<string>();
  const out: { s: Suggestion; score: number }[] = [];
  for (const s of cands) {
    const ws = split(s.label);
    const ok = full.every((w) => ws.some((x) => x === w || x.startsWith(w))) && ws.some((x) => x.startsWith(last));
    if (!ok) continue;
    const key = `${s.kind}:${s.label.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const starts = ws[0].startsWith(want[0]) ? 0 : 1;
    const order = ['question', 'style', 'place', 'type', 'vehicle', 'weapon', 'page', 'find', 'fit'].indexOf(s.kind);
    out.push({ s, score: starts * 1000 + order * 100 + Math.min(ws.length, 99) });
  }
  return out.sort((a, b) => a.score - b.score).slice(0, max).map((x) => x.s);
}

/** Letters to change, add, drop or swap with the next one to turn a into b ("chian" → "chain" is 1). Over `cap`: cap + 1. */
function distance(a: string, b: string, cap: number) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      best = Math.min(best, d[i][j]);
    }
    if (best > cap) return cap + 1;
  }
  return Math.min(d[a.length][b.length], cap + 1);
}

/** The words of a set of texts and how often each comes up, for didYouMean. */
export function vocabulary(texts: string[]) {
  const m = new Map<string, number>();
  for (const w of texts.flatMap(split)) if (w.length >= 3 && !/^\d+$/.test(w)) m.set(w, (m.get(w) ?? 0) + 1);
  return m;
}

/**
 * The question with each typo swapped for the closest word in `vocab` (one letter off for words of 5 or 6 letters, two
 * for longer; a tie goes to the more common word). Null when no word needed swapping.
 */
export function didYouMean(vocab: Map<string, number>, q: string) {
  let changed = false;
  const words = queryWords(q).map((w) => {
    if (w.length < 5 || vocab.has(w) || [...vocab.keys()].some((v) => v.startsWith(w) || w.startsWith(v))) return w;
    const cap = w.length > 6 ? 2 : 1;
    let best: string | null = null, bestD = cap + 1;
    for (const [v, n] of vocab) {
      const d = distance(w, v, cap);
      if (d < bestD || (d === bestD && best && n > vocab.get(best)!)) { best = v; bestD = d; }
    }
    if (!best) return w;
    changed = true;
    return best;
  });
  return changed ? words.join(' ') : null;
}
