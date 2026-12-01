// Fits from GTA 6 Fits (gtafits.com), copied by the owners' decision (Chime, 1 Dec 2026: "copy them anyway … we'll
// be crediting both GTA 6 Fits and the user that posted it"). Reads the raw API dumps saved from the site in a
// browser (comps.json: every outfit; stores.json: every store with the items it sells; areas.json: their place names)
// and writes content/fits.json: each outfit with its player, photos, items and where each item is sold, every store
// placed on our map. Their map and the official poster differ by an affine transform, fitted on 15 place names both
// show (median error 67 map px, max 149), so store pins are area-accurate.
//   node scripts/fits/import-gtafits.mjs <dump folder> <affine.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dir, affinePath] = process.argv.slice(2);
if (!dir || !affinePath) { console.error('usage: node scripts/fits/import-gtafits.mjs <dump folder> <affine.json>'); process.exit(1); }
const read = (f) => { const j = JSON.parse(readFileSync(join(dir, f), 'utf8')); return Array.isArray(j) ? j : j.data; };
const M = JSON.parse(readFileSync(affinePath, 'utf8')); // [[a,b],[c,d],[e,f]]: x' = a*lng + c*lat + e, y' = b*lng + d*lat + f
const place = (lng, lat) => ({ x: Math.round(M[0][0] * lng + M[1][0] * lat + M[2][0]), y: Math.round(M[0][1] * lng + M[1][1] * lat + M[2][1]) });
const inside = (p) => p.x >= 0 && p.x < 5775 && p.y >= 0 && p.y < 7900;

// Styles (Chime, 1 Dec 2026: "the filter like GTA fits … style, body, casual, heist, streetwear"): their 17 outfit
// styles, read from their style pages' lists (styles.json: { slug: [outfit ids] }), when the dump has it.
const STYLES = { 'all-black': 'All Black', 'alt-goth': 'Alt & Goth', baddie: 'Baddie', beachwear: 'Beachwear', 'biker-racing': 'Biker & Racing', casual: 'Casual', cosplay: 'Cosplay', couple: 'Couple', formal: 'Formal', heist: 'Heist', luxury: 'Luxury', nightlife: 'Nightlife', sportswear: 'Sportswear', streetwear: 'Streetwear', vintage: 'Vintage', western: 'Western', y2k: 'Y2K' };
const stylesOf = new Map();
try {
  const lists = JSON.parse(readFileSync(join(dir, 'styles.json'), 'utf8'));
  for (const [slug, ids] of Object.entries(lists)) if (slug in STYLES) for (const id of ids) { const k = String(id); if (!stylesOf.has(k)) stylesOf.set(k, []); stylesOf.get(k).push(slug); }
} catch { /* no styles in this dump */ }

const CDN = 'https://cdn.gtafits.com/';
const comps = read('comps.json');
const stores = read('stores.json');

// Stores on our map, and which stores sell each item.
const sellers = new Map();
const storeList = [];
for (const s of stores) {
  const at = place(s.lng, s.lat);
  if (!inside(at)) continue;
  storeList.push({ id: String(s.id), name: s.name, kind: s.category ?? null, x: at.x, y: at.y });
  for (const u of s.units ?? []) { const k = String(u.id); if (!sellers.has(k)) sellers.set(k, []); sellers.get(k).push(String(s.id)); }
}
const usedStores = new Set();
const outfits = comps
  .filter((c) => c.imgs?.length && c.user?.username && !/^test\b/i.test(c.name ?? ''))
  .map((c) => {
    const items = (c.units ?? []).filter((u) => u.type === 'items').map((u) => {
      const sold = sellers.get(String(u.id)) ?? [];
      sold.forEach((id) => usedStores.add(id));
      return { name: u.name, img: u.img ?? null, url: `https://gtafits.com/items/${u.slug}`, stores: sold };
    });
    return {
      id: String(c.id),
      name: (c.name ?? '').trim() || 'Untitled fit',
      player: c.user.username,
      player_url: `https://gtafits.com/@${encodeURIComponent(c.user.username)}`,
      url: `https://gtafits.com/outfit/${c.id}`,
      photos: c.imgs.map((p) => (p.startsWith('http') ? p : CDN + p)),
      description: c.description?.trim() || null,
      likes: (c.upvotes ?? 0) - (c.downvotes ?? 0),
      posted: (c.created_at ?? '').slice(0, 10) || null,
      styles: (stylesOf.get(String(c.id)) ?? []).sort(),
      items,
    };
  })
  .sort((a, b) => (b.posted ?? '').localeCompare(a.posted ?? '') || b.likes - a.likes);

const doc = {
  about: "Outfits from GTA 6 Fits (gtafits.com), copied by the owners' decision (docs/DECISIONS.md FT1). Every outfit credits its player and links to its page on GTA 6 Fits; photos load from GTA 6 Fits. Store positions are their map's, moved onto ours (scripts/fits/import-gtafits.mjs).",
  source: { name: 'GTA 6 Fits', url: 'https://gtafits.com', copied: new Date().toISOString().slice(0, 10) },
  styles: Object.entries(STYLES).map(([id, label]) => ({ id, label })),
  outfits,
  stores: storeList.filter((s) => usedStores.has(s.id)),
};
writeFileSync('content/fits.json', JSON.stringify(doc) + '\n');
console.log(`content/fits.json: ${outfits.length} outfits, ${outfits.reduce((n, o) => n + o.items.length, 0)} item tags, ${doc.stores.length} stores, ${(JSON.stringify(doc).length / 1024).toFixed(0)} KiB`);
