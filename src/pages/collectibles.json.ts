// The map's collectible pins as one static file, built ahead of time (content/collectibles.json).
// The map fetches it only when a collectible layer is turned on, so the map page stays light.
import collectiblesJson from '../../content/collectibles.json';
import type { MapCollectible } from '../components/map/types';
import { fits, fitStores } from '../lib/fits';

export function GET() {
  const items: MapCollectible[] = collectiblesJson.items.map((i) => ({
    id: i.id, layer: i.layer, number: i.number, x: i.pin.x, y: i.pin.y, label: i.label, note: i.notes, url: i.source.url,
  }));
  // The Fits group: every clothing store that sells a piece in one of our fits, with how many fits it serves.
  const served = new Map<string, number>();
  for (const f of fits) for (const id of new Set(f.items.flatMap((it) => it.stores))) served.set(id, (served.get(id) ?? 0) + 1);
  for (const [id, n] of served) {
    const s = fitStores.get(id);
    if (!s) continue;
    items.push({ id: `fit-stores-${id}`, layer: 'fit-stores', number: null, x: s.x, y: s.y, label: s.name, note: `${s.kind ?? 'Store'}. Sells pieces in ${n} ${n === 1 ? 'fit' : 'fits'}.`, url: '' });
  }
  return new Response(JSON.stringify(items), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
