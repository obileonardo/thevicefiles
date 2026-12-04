// Fits in the floating search (FloatSearch.astro, Chime, 1 Dec 2026: the Fits tab was "coming soon"). Reads questions
// the way map search does (search.ts queryWords: filler and question words dropped), over /fits-search.json: each
// fit's name, creator, styles and piece names (a piece's colour is part of its name, "Loose Linen Pants (Ivory)").
// - Clothing words ("outfit", "clothes", "buy", "wear"…) say the visitor wants fits; they are not searched for.
// - Every other word must match the start of a word somewhere in the fit (its singular too: "chains" finds "chain").
//   When no fit matches every word, the word whose removal matches the most fits is left out, one at a time, and named.
// - Order: a word in the fit's name counts most, then its styles and creator, then its pieces; ties go to more likes.
import { normalise, queryWords } from '../map/search.ts';

export type FitEntry = { id: string; name: string; player: string; styles: string[]; styleIds: string[]; photo: string; likes: number; pieces: string[]; onlyAs?: 'jason' | 'lucia' | 'both' | null };

const FIT_WORDS = new Set([
  'outfit', 'outfits', 'fit', 'fits', 'clothes', 'clothing', 'cloth', 'clothe', 'wear', 'wears', 'wearing', 'worn', 'drip', 'style', 'styles',
  'styled', 'buy', 'buying', 'bought', 'purchase', 'shop', 'shops', 'shopping', 'store', 'stores', 'piece', 'pieces', 'look', 'looks', 'lookbook',
  'dress', 'dressed', 'dressing', 'wardrobe', 'fashion', 'sell', 'sells', 'sold', 'swag', 'threads', 'garms', 'apparel',
]);
// Garments and accessories: searched for like any word, and they also mark a clothing question ("white sneakers").
const GARMENTS = new Set([
  'shoe', 'sneaker', 'trainer', 'boot', 'heel', 'loafer', 'sandal', 'slide', 'jacket', 'coat', 'blazer', 'suit', 'shirt', 'tee', 'tshirt', 'top', 'tank',
  'hoodie', 'sweater', 'sweatshirt', 'jersey', 'vest', 'pant', 'trouser', 'jean', 'short', 'skirt', 'dress', 'bikini', 'swimsuit', 'bodysuit', 'legging',
  'hat', 'cap', 'beanie', 'bandana', 'shade', 'sunglass', 'glass', 'chain', 'necklace', 'watch', 'ring', 'earring', 'bracelet', 'grill', 'bag', 'glove',
  'belt', 'sock', 'mask', 'scarf', 'tie', 'jewelry', 'jewellery', 'polo', 'cargo', 'tracksuit', 'overall', 'romper', 'corset', 'crop',
]);
const singular = (w: string) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const words = (q: string) => normalise(q).replace(/'/g, '').split(/\s+/).filter(Boolean);

/** Does the question ask about clothes ("old money outfit", "where can I buy shades")? */
export const asksForFits = (q: string) => words(q).some((w) => FIT_WORDS.has(w) || GARMENTS.has(w) || GARMENTS.has(singular(w)));
/** The words searched for in fits: the question's words without filler or clothing words. */
export const fitQueryWords = (q: string) => [...new Set(queryWords(q).filter((w) => !FIT_WORDS.has(w)))];

const pad = (s: string) => ` ${normalise(s).replace(/'/g, '')} `;
const cache = new WeakMap<FitEntry, { name: string; styles: string; player: string; pieces: string; all: string }>();
const texts = (f: FitEntry) => {
  let t = cache.get(f);
  if (!t) {
    const name = pad(f.name), styles = pad(f.styles.join(' ')), player = pad(f.player), pieces = pad(f.pieces.join(' '));
    t = { name, styles, player, pieces, all: `${name}${styles}${player}${pieces}` };
    cache.set(f, t);
  }
  return t;
};
const hit = (text: string, w: string) => text.includes(` ${w}`) || text.includes(` ${singular(w)}`);
// The whole word, not only its start: "gold" is a whole word in "Chain (Gold)", not in "Golden Hour".
const whole = (text: string, w: string) => text.includes(` ${w} `) || text.includes(` ${singular(w)} `) || text.includes(` ${w}s `);

/**
 * The fits for a question, best first. `used` are the words searched for, `ignored` the ones left out because no fit
 * matched them together with the rest. A question of clothing words only ("outfits") lists the most liked fits.
 */
export function searchFits(all: FitEntry[], q: string) {
  const used = fitQueryWords(q);
  const ignored: string[] = [];
  if (!used.length) {
    const list = asksForFits(q) ? [...all].sort((a, b) => b.likes - a.likes) : [];
    return { list, used, ignored, strong: list.length > 0 };
  }
  const match = (ws: string[]) => all.filter((f) => { const t = texts(f).all; return ws.every((w) => hit(t, w)); });
  let list = match(used);
  while (!list.length && used.length > 1) {
    let drop = used.length - 1, most = -1;
    used.forEach((_, i) => { const n = match(used.filter((__, j) => j !== i)).length; if (n > most) { most = n; drop = i; } });
    ignored.push(used.splice(drop, 1)[0]);
    list = match(used);
  }
  // Per word: in the name 3, styles or creator 2, a piece 1, plus 1 for a whole word. Plus 3 when one piece has every
  // word ("gold chain" and "Cuban Link Chain (Gold)").
  const onePiece = (f: FitEntry) => used.length > 1 && f.pieces.some((p) => { const t = pad(p); return used.every((w) => hit(t, w)); });
  const score = (f: FitEntry) => {
    const t = texts(f);
    return used.reduce((s, w) => s + (hit(t.name, w) ? 3 : hit(t.styles, w) || hit(t.player, w) ? 2 : 1) + (whole(t.all, w) ? 1 : 0), 0) + (onePiece(f) ? 3 : 0);
  };
  list.sort((a, b) => score(b) - score(a) || b.likes - a.likes);
  // Strong: every word matched whole, in the fit's name, styles or creator, or all in one piece. A weak match (only
  // the start of a word, "car" in "Cargo") is listed when the question is about clothes or nothing else matches.
  const top = list[0];
  const strong = !!top && !ignored.length && (onePiece(top) || used.every((w) => { const t = texts(top); return whole(t.all, w) && (hit(t.name, w) || hit(t.styles, w) || hit(t.player, w) || used.length === 1); }));
  return { list, used, ignored, strong };
}

/** The style a question names in full ("heist fits" → heist), for the "All … fits" link. */
export function styleOf(all: FitEntry[], q: string) {
  const ws = fitQueryWords(q);
  if (!ws.length) return null;
  for (const f of all) for (let i = 0; i < f.styles.length; i++) {
    const s = pad(f.styles[i]);
    if (ws.every((w) => hit(s, w))) return { id: f.styleIds[i], label: f.styles[i] };
  }
  return null;
}
