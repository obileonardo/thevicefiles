// Fits (content/fits.json): players' GTA VI outfits, each credited by name to the player who made it, as plain text
// that links nowhere (Chime, 1 Dec 2026). Stores carry positions on our map (official-poster pixels).
import raw from '../../content/fits.json';

export type FitItem = { name: string; img: string | null; stores: string[] };
export type Fit = { id: string; name: string; player: string; photos: string[]; description: string | null; likes: number; posted: string | null; styles: string[]; items: FitItem[] };
export type FitStore = { id: string; name: string; kind: string | null; x: number; y: number };

const data = raw as { styles: { id: string; label: string }[]; outfits: Fit[]; stores: FitStore[] };
export const fits = data.outfits;
/** The 17 outfit styles (All Black to Y2K). */
export const fitStyles = data.styles;
export const fitStores = new Map(data.stores.map((s) => [s.id, s]));
export const fitById = (id: string) => fits.find((f) => f.id === id);
/** The stores that sell at least one item of a fit, each with the item numbers it sells (1-based, as listed). */
export const storesOfFit = (f: Fit) => {
  const m = new Map<string, number[]>();
  f.items.forEach((it, i) => it.stores.forEach((s) => { if (!m.has(s)) m.set(s, []); m.get(s)!.push(i + 1); }));
  return [...m.entries()].map(([id, items]) => ({ store: fitStores.get(id)!, items })).filter((x) => x.store).sort((a, b) => b.items.length - a.items.length || a.store.name.localeCompare(b.store.name));
};
