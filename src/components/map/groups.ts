// The map's layer groups, after GTA Base's interactive map (Chime's hard reference, 1 Dec 2026): collectible layers
// sit in a few named groups, each with its own pin colour, a show/hide eye for the whole group and found counts per
// layer. Layer ids come from content/collectibles.json; a layer not listed here falls into "More".
// Colours are ours. Only the plate colour changes per group; the glyph, ink and key stay the blip family's (ICONS.md).
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MapLayer } from './types';

export type LayerGroup = { id: string; label: string; icon: string; colour: string; layers: string[] };

export const LAYER_GROUPS: LayerGroup[] = [
  // Fits (Chime, 1 Dec 2026): the clothing stores that sell the pieces in our fits (content/fits.json).
  { id: 'fits', label: 'Fits', icon: 'fit-stores', colour: '#e879f9', layers: ['fit-stores'] },
  { id: 'collectibles', label: 'Collectibles', icon: 'card-sets', colour: '#f76685', layers: ['card-sets', 'magazines-books-comics', 'meteorites', 'cocaine-flamingos'] },
  { id: 'activities', label: 'Activities', icon: 'stunts', colour: '#3cc8b4', layers: ['stunts', 'drone-time-trials', 'fishing', 'meditation-spots'] },
  { id: 'jobs', label: 'Jobs', icon: 'kitty-litter-labs', colour: '#f5b53d', layers: ['kitty-litter-labs', 'payday-loan-jobs'] },
  { id: 'shops', label: 'Shops and services', icon: 'shops', colour: '#a98bff', layers: ['shops', 'tattoo-studios'] },
];
const MORE: LayerGroup = { id: 'more', label: 'More', icon: 'collectible', colour: '#f76685', layers: [] };

/** The groups with the layers this map has, in group order; empty groups left out, unknown layers in "More". */
export function groupLayers(layers: MapLayer[]): (LayerGroup & { items: MapLayer[] })[] {
  const byId = new Map(layers.map((l) => [l.id, l]));
  const known = new Set(LAYER_GROUPS.flatMap((g) => g.layers));
  const out = LAYER_GROUPS.map((g) => ({ ...g, items: g.layers.map((id) => byId.get(id)).filter((l): l is MapLayer => !!l) }));
  const rest = layers.filter((l) => !known.has(l.id));
  if (rest.length) out.push({ ...MORE, layers: rest.map((l) => l.id), items: rest });
  return out.filter((g) => g.items.length > 0);
}

const colourOf = new Map(LAYER_GROUPS.flatMap((g) => g.layers.map((id) => [id, g.colour] as const)));
/** A collectible layer's pin colour. */
export const layerColour = (layer: string) => colourOf.get(layer) ?? MORE.colour;

// Found collectibles: kept on this device under their own key, apart from found finds (found-store.ts), so the
// finds' export codes and the home page's Found toggles never see collectible ids.
const STORE = 'vf-found-collectibles';
const read = (): string[] => { try { const v = JSON.parse(localStorage.getItem(STORE) ?? '[]'); return Array.isArray(v) ? v.filter((s) => typeof s === 'string') : []; } catch { return []; } };
const EVENT = 'vf:found-collectibles';

export function useFoundCollectibles() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setIds(read());
    sync();
    const onStorage = (e: StorageEvent) => { if (e.key === STORE) sync(); };
    addEventListener(EVENT, sync);
    addEventListener('storage', onStorage);
    return () => { removeEventListener(EVENT, sync); removeEventListener('storage', onStorage); };
  }, []);
  const toggle = useCallback((id: string) => {
    const cur = read();
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* blocked: lasts for this page */ }
    setIds(next);
    dispatchEvent(new Event(EVENT));
  }, []);
  /** Reset progress (GTA Base): forget every found collectible on this device. */
  const clear = useCallback(() => {
    try { localStorage.removeItem(STORE); } catch { /* blocked */ }
    setIds([]);
    dispatchEvent(new Event(EVENT));
  }, []);
  const found = useMemo(() => new Set(ids), [ids]);
  return { found, toggle, clear };
}
