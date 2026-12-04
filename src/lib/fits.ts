// Fits (content/fits.json): players' GTA VI outfits, each credited by name to the player who made it, as plain text
// that links nowhere (Chime, 1 Dec 2026). Stores carry positions on our map (official-poster pixels).
// Photos and piece pictures are served from our own site: scripts/media/fetch-fits.mjs copies them into
// public/media/fits/ at deploy and lists what it has in manifest.json. A picture it could not copy is left out (a fit
// with no photo at all is left out); a build without the manifest (the pull request check) assumes every file is there.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import raw from '../../content/fits.json';

export type FitItem = { name: string; img: string | null; stores: string[] };
import type { OnlyAs } from './content';
export type Fit = { id: string; name: string; player: string; photos: string[]; description: string | null; likes: number; posted: string | null; styles: string[]; only_as?: OnlyAs; items: FitItem[] };
export type FitStore = { id: string; name: string; kind: string | null; x: number; y: number };

const data = raw as { styles: { id: string; label: string }[]; outfits: Fit[]; stores: FitStore[] };
// From the project folder, not this file: the build bundles this module elsewhere before it runs.
const manifest = join(process.cwd(), 'public/media/fits/manifest.json');
const onHand: Set<string> | null = existsSync(manifest) ? new Set((JSON.parse(readFileSync(manifest, 'utf8')) as { files: string[] }).files) : null;
const has = (key: string) => !onHand || onHand.has(key);
// The same names the fetch script writes.
const photoName = (fitId: string, i: number) => `${fitId}-${i + 1}.webp`;
const itemName = (url: string) => `${new URL(url).pathname.split('/').pop()!.replace(/\.[a-z0-9]+$/i, '')}.webp`;

export const fits: Fit[] = data.outfits
  .map((f) => ({
    ...f,
    photos: f.photos.map((_, i) => photoName(f.id, i)).filter((n) => has(`p/${n}`)).map((n) => `/media/fits/${n}`),
    items: f.items.map((it) => ({ ...it, img: it.img && has(`i/${itemName(it.img)}`) ? `/media/fits/items/${itemName(it.img)}` : null })),
  }))
  .filter((f) => f.photos.length > 0);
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
