// Fits: players' GTA VI outfits, imported from raw API dumps saved in a browser (comps.json: every outfit;
// stores.json: every store with the items it sells; areas.json: place names; styles.json: outfit ids per style) into
// content/fits.json. Each outfit keeps its player's name (credited as plain text on the site, no link: Chime, 1 Dec
// 2026), its photos, its pieces and where each piece is sold, every store placed on our map. No links to the source
// site are kept; the photo addresses are only for scripts/media/fetch-fits.mjs, which copies them onto our site.
// Store positions use an affine transform fitted on 15 place names both maps show (median error 67 map px).
// Only the most-liked fits are kept (Chime, 2 Dec 2026: "Best 1,000"; about 700 are posted a day and every photo is
// a file on our hosting), ties going to the newer one. A third argument changes how many.
//   node scripts/fits/import-gtafits.mjs <dump folder> <affine.json> [how many, default 1000]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dir, affinePath, topArg] = process.argv.slice(2);
const TOP = Number(topArg) || 1000;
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
// Who a fit is for (Chime, 4 Dec 2026: the Jason / Lucia switch): GTA 6 Fits tags pieces with a Character (Jason,
// Lucia), and its jason and lucia lists (in styles.json) hold the fits with such a piece. A fit only on one list is
// that character's (only_as). A fit on both lists is settled by its pieces below; on neither, it stays shared.
const onlyAsOf = new Map();
let onBoth = [];
try {
  const lists = JSON.parse(readFileSync(join(dir, 'styles.json'), 'utf8'));
  if (lists.jason && lists.lucia) {
    const j = new Set(lists.jason.map(String)), l = new Set(lists.lucia.map(String));
    for (const id of j) if (!l.has(id)) onlyAsOf.set(id, 'jason');
    for (const id of l) if (!j.has(id)) onlyAsOf.set(id, 'lucia');
    onBoth = [...j].filter((id) => l.has(id));
  }
} catch { /* no character lists in this dump */ }

const CDN = 'https://cdn.gtafits.com/';
// The dump pages through their list while new fits are posted, so a fit can land on two pages and come twice
// (6 Dec 2026: one fit showed twice on the site). Keep each fit once.
const comps = [...new Map(read('comps.json').map((c) => [String(c.id), c])).values()];

// Fits on both lists (Chime, 4 Dec 2026: "I'm on Jason mode, why am I seeing Lucia?"). The pieces decide: a piece seen
// only in Jason's fits is his, only in Lucia's is hers (a piece both can wear puts a fit on both lists). Lucia's pieces
// and none of his: Lucia's fit, and the other way round. Pieces of each, or none known: a look with both of them
// ('both', mostly couple fits), which shows only when no character is picked.
if (onBoth.length) {
  const pieces = (c) => (c.units ?? []).filter((u) => u.type === 'items').map((u) => String(u.id));
  const his = new Set(), hers = new Set();
  for (const c of comps) {
    const o = onlyAsOf.get(String(c.id));
    if (o === 'jason') pieces(c).forEach((p) => his.add(p));
    else if (o === 'lucia') pieces(c).forEach((p) => hers.add(p));
  }
  const byId = new Map(comps.map((c) => [String(c.id), c]));
  for (const id of onBoth) {
    const ps = byId.has(id) ? pieces(byId.get(id)) : [];
    const j = ps.some((p) => his.has(p) && !hers.has(p)), l = ps.some((p) => hers.has(p) && !his.has(p));
    onlyAsOf.set(id, j && !l ? 'jason' : l && !j ? 'lucia' : 'both');
  }
}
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
      return { name: u.name, img: u.img ?? null, stores: sold };
    });
    return {
      id: String(c.id),
      name: (c.name ?? '').trim() || 'Untitled fit',
      player: c.user.username,
      photos: c.imgs.map((p) => (p.startsWith('http') ? p : CDN + p)),
      description: c.description?.trim() || null,
      likes: (c.upvotes ?? 0) - (c.downvotes ?? 0),
      posted: (c.created_at ?? '').slice(0, 10) || null,
      styles: (stylesOf.get(String(c.id)) ?? []).sort(),
      ...(onlyAsOf.has(String(c.id)) ? { only_as: onlyAsOf.get(String(c.id)) } : {}),
      items,
    };
  })
  .sort((a, b) => b.likes - a.likes || (b.posted ?? '').localeCompare(a.posted ?? ''))
  .slice(0, TOP)
  .sort((a, b) => (b.posted ?? '').localeCompare(a.posted ?? '') || b.likes - a.likes);
for (const o of outfits) for (const it of o.items) it.stores.forEach((id) => usedStores.add(id));

// Stores other pages use keep their place even when no fit piece is sold there (Lucia's and Jason's hair:
// content/hair.json, one entry per character).
try { for (const p of JSON.parse(readFileSync('content/hair.json', 'utf8')).people) for (const s of p.salons) usedStores.add(String(s.store)); } catch { /* no hair page */ }

const doc = {
  about: "Players' GTA VI outfits, each credited by name to the player who made it. Photos and piece pictures are copied onto our site at deploy (scripts/media/fetch-fits.mjs).",
  imported: new Date().toISOString().slice(0, 10),
  styles: Object.entries(STYLES).map(([id, label]) => ({ id, label })),
  outfits,
  stores: storeList.filter((s) => usedStores.has(s.id)),
};
// Players' names and descriptions can hold em dashes, which the site's style rules forbid (scripts/validate.mjs):
// write them as a comma.
writeFileSync('content/fits.json', JSON.stringify(doc).replace(/\s*\u2014\s*/g, ', ') + '\n');
console.log(`content/fits.json: ${outfits.length} outfits, ${outfits.reduce((n, o) => n + o.items.length, 0)} item tags, ${doc.stores.length} stores, ${(JSON.stringify(doc).length / 1024).toFixed(0)} KiB`);
