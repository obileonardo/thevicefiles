// Fit photos and piece pictures on our own site (Chime, 1 Dec 2026: "take their pictures and just build our own"):
// every photo in content/fits.json is downloaded once, shrunk to a WebP at most 1600 px wide and written to
// public/media/fits/<fit id>-<n>.webp; every piece picture to public/media/fits/items/<name>.webp. Nothing is
// committed (public/media/ is git-ignored); the deploy runs this before the build and caches the folder, so later
// deploys only fetch what is new. It writes public/media/fits/manifest.json, the files that exist, which
// src/lib/fits.ts reads so a photo that could not be fetched is left out rather than shown broken.
//   node scripts/media/fetch-fits.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import sharp from 'sharp';

const root = new URL('../../', import.meta.url).pathname;
const dir = join(root, 'public/media/fits');
const itemsDir = join(dir, 'items');
mkdirSync(itemsDir, { recursive: true });
const data = JSON.parse(readFileSync(join(root, 'content/fits.json'), 'utf8'));

// The photo server answers browsers only, and only without a referrer.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
async function get(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'image/avif,image/webp,image/*,*/*;q=0.8' }, referrerPolicy: 'no-referrer' });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      if (r.status === 404 || r.status === 410) return null;
    } catch { /* retry */ }
    await new Promise((res) => setTimeout(res, 1500 * attempt));
  }
  return null;
}

const photoName = (fitId, i) => `${fitId}-${i + 1}.webp`;
const itemName = (url) => `${basename(new URL(url).pathname).replace(/\.[a-z0-9]+$/i, '')}.webp`;

const jobs = [];
for (const f of data.outfits) f.photos.forEach((url, i) => jobs.push({ url, out: join(dir, photoName(f.id, i)), key: `p/${photoName(f.id, i)}`, width: 1600, quality: 78 }));
const seen = new Set();
for (const f of data.outfits) for (const it of f.items) {
  if (!it.img || seen.has(it.img)) continue;
  seen.add(it.img);
  jobs.push({ url: it.img, out: join(itemsDir, itemName(it.img)), key: `i/${itemName(it.img)}`, width: 256, quality: 82 });
}

const have = new Set();
let fetched = 0, failed = 0;
const queue = [...jobs];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    if (existsSync(job.out)) { have.add(job.key); continue; }
    const buf = await get(job.url);
    if (!buf) { failed++; continue; }
    try {
      await sharp(buf).rotate().resize({ width: job.width, withoutEnlargement: true }).webp({ quality: job.quality }).toFile(job.out);
      have.add(job.key); fetched++;
    } catch { failed++; }
  }
}));

// Pictures of fits that left the list (the daily import keeps the 1,000 most liked) are deleted, or the cached folder,
// and the files on our hosting with it, would grow every day.
const wanted = new Set(jobs.map((j) => j.out));
let pruned = 0;
for (const [d, skip] of [[dir, new Set(['items', 'manifest.json'])], [itemsDir, new Set()]]) {
  for (const f of readdirSync(d)) { const p = join(d, f); if (!skip.has(f) && !wanted.has(p)) { rmSync(p, { force: true }); pruned++; } }
}
if (pruned) console.log(`fits media: ${pruned} pictures of fits no longer listed removed`);

writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ made: new Date().toISOString(), files: [...have].sort() }));
console.log(`fits media: ${have.size} of ${jobs.length} on hand (${fetched} fetched now, ${failed} failed)`);
// A few misses are left out of the pages; most of them missing means the server refused us: stop the deploy.
if (jobs.length && have.size / jobs.length < 0.9) { console.error('fits media: under 90% fetched, stopping'); process.exit(1); }
