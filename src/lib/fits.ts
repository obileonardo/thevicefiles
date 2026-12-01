// Fits (content/fits.json): outfits copied from GTA 6 Fits by the owners' decision (docs/DECISIONS.md FT1), each
// credited to its player and linked to its page there. Stores carry positions on our map (official-poster pixels).
import raw from '../../content/fits.json';

export type FitItem = { name: string; img: string | null; url: string; stores: string[] };
export type Fit = { id: string; name: string; player: string; player_url: string; url: string; photos: string[]; description: string | null; likes: number; posted: string | null; styles: string[]; items: FitItem[] };
export type FitStore = { id: string; name: string; kind: string | null; x: number; y: number };

const data = raw as { source: { name: string; url: string; copied: string }; styles: { id: string; label: string }[]; outfits: Fit[]; stores: FitStore[] };
export const fitsSource = data.source;
export const fits = data.outfits;
/** GTA 6 Fits' 17 outfit styles (All Black to Y2K), in their order. */
export const fitStyles = data.styles;
export const fitStores = new Map(data.stores.map((s) => [s.id, s]));
export const fitById = (id: string) => fits.find((f) => f.id === id);
/** The stores that sell at least one item of a fit, each with the item numbers it sells (1-based, as listed). */
export const storesOfFit = (f: Fit) => {
  const m = new Map<string, number[]>();
  f.items.forEach((it, i) => it.stores.forEach((s) => { if (!m.has(s)) m.set(s, []); m.get(s)!.push(i + 1); }));
  return [...m.entries()].map(([id, items]) => ({ store: fitStores.get(id)!, items })).filter((x) => x.store).sort((a, b) => b.items.length - a.items.length || a.store.name.localeCompare(b.store.name));
};
