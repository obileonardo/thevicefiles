// Our Leonida basemap from Open GTA 6 Map (https://github.com/fbritoferreira/gta6, CC BY 4.0; Chime's choice,
// 1 Dec 2026): its coastline, land use, buildings, roads, rails, district outlines and named places, moved onto the
// official poster's pixels so every pin on the site lines up, simplified, and written to content/open-map.json.
// The map draws it in our own colours (src/components/map/openMap.ts). Re-run to pick up their updates:
//   node scripts/map/open-map.mjs [folder with their data/*.json]   (no folder: downloads from their site)
//
// The transform: an affine fit from their map units to poster pixels on 233 collectibles both list (fishing spots,
// meteorites, collectible cards, drone trials, stunts), matched mutual-nearest by type and refined until stable.
// Median error 2.8 poster px, 90% within 26 px. (A first fit on the coastlines was ~90 px off: the poster's coast
// is drawn, not surveyed, so the collectibles, which are placed on the poster, are the better reference.)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'https://fbritoferreira.github.io/gta6/data/';
const M = [[12.038775153644668, 0.004252631350148589, -1927.8568754027422], [0.004746764410650949, 12.008202436651985, -1961.4225817211525]];
const W = 5775, H = 7900;

const dir = process.argv[2];
const load = async (name) => {
  if (dir) return JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));
  const r = await fetch(BASE + `${name}.json`);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r.json();
};

const tf = ([x, y]) => [M[0][0] * x + M[0][1] * y + M[0][2], M[1][0] * x + M[1][1] * y + M[1][2]];

// Ramer-Douglas-Peucker, in poster px.
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-9;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const r1 = (v) => Math.round(v * 10) / 10;
// A path as one flat array [x0, y0, x1, y1, ...] in poster px, one decimal.
// A closed ring starts and ends on the same point, which RDP can't measure from: split it at the point farthest from
// the start and simplify each half.
function simplifyRing(pts, tol) {
  let far = 0, best = -1;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > best) { best = d; far = i; } }
  if (far === 0) return pts;
  return [...simplify(pts.slice(0, far + 1), tol).slice(0, -1), ...simplify(pts.slice(far), tol)];
}
const flat = (pts, tol, closed) => {
  const s = closed ? simplifyRing(pts.map(tf), tol) : simplify(pts.map(tf), tol);
  if (closed ? s.length < 3 : s.length < 2) return null;
  return s.flatMap(([x, y]) => [r1(x), r1(y)]);
};
const ringsOf = (rings, tol) => rings.map((r) => flat(r, tol, true)).filter(Boolean);

const [land, surface, roads, rails, districts, places, routes] = await Promise.all(['land', 'surface', 'roads', 'rails', 'districts', 'places', 'routes'].map(load));

const out = {
  source: { name: 'Open GTA 6 Map', url: 'https://github.com/fbritoferreira/gta6', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', changes: 'Moved onto the official poster\'s pixels, simplified and restyled.', copied: new Date().toISOString().slice(0, 10) },
  width: W,
  height: H,
  // Each polygon is a list of rings (the first the outline, the rest holes such as lakes), each a flat x, y list.
  land: land.map((poly) => ringsOf(poly, 0.6)).filter((p) => p.length),
  surface: {},
  roads: {},
  rails: [],
  districts: [],
  labels: [],
  routes: [],
};
for (const f of surface.features) {
  const k = f.properties?.layer ?? 'other';
  const g = f.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  for (const p of polys) { const rings = ringsOf(p, k === 'building' ? 0.4 : 0.6); if (rings.length) (out.surface[k] ??= []).push(rings); }
}
for (const f of roads.features) {
  const k = f.properties?.kind ?? 'minor';
  const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const l of lines) { const a = flat(l, 0.5, false); if (a) (out.roads[k] ??= []).push(a); }
}
for (const f of rails.features) {
  const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const l of lines) { const a = flat(l, 0.5, false); if (a) out.rails.push(a); }
}
for (const d of districts) {
  const [x, y] = tf([d.x, d.y]);
  out.districts.push({ name: d.name, x: r1(x), y: r1(y), rings: d.rings.map((r) => flat(r, 1, true)).filter(Boolean) });
}
// Neighbourhoods: the first part of each place's area ("Ocean Beach, Vice Beach"), placed at the middle of its places.
const hoods = new Map();
for (const p of places) {
  const area = (p.area ?? '').split(',').map((s) => s.trim());
  if (area.length < 2 || !area[0] || /\d/.test(area[0]) || /\b(Dr|St|Ave|Blvd|Rd|Hwy|Way|Ln|Ct|Pkwy)\b\.?$/.test(area[0])) continue;
  const [x, y] = tf([p.x, p.y]);
  const h = hoods.get(area[0]) ?? { xs: [], ys: [], parent: area[area.length - 1] };
  h.xs.push(x); h.ys.push(y); hoods.set(area[0], h);
}
const median = (a) => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
const districtNames = new Set(districts.map((d) => d.name));
for (const [name, h] of hoods) {
  if (h.xs.length < 2 || districtNames.has(name)) continue;
  out.labels.push({ name, kind: 'area', x: r1(median(h.xs)), y: r1(median(h.ys)), n: h.xs.length });
}
// Named places worth a label on a map: landmarks, nature, transport hubs, leisure, hotels, civic buildings.
// Generic names that repeat across the map (Bus Stop, Parking Garage, Pharmacy) are left out: they say nothing.
const LABELLED = new Set(['building', 'nature', 'transport', 'leisure', 'hotel', 'civic']);
const seen = new Map();
for (const p of places) if (p.name) seen.set(p.name.toLowerCase(), (seen.get(p.name.toLowerCase()) ?? 0) + 1);
for (const p of places) {
  if (!LABELLED.has(p.kind) || !p.name || seen.get(p.name.toLowerCase()) >= 3) continue;
  const [x, y] = tf([p.x, p.y]);
  if (x < 0 || y < 0 || x > W || y > H) continue;
  out.labels.push({ name: p.name, kind: p.kind, x: r1(x), y: r1(y) });
}
for (const r of routes) { const [x, y] = tf([r.x, r.y]); out.routes.push({ ref: r.ref, kind: r.kind, x: r1(x), y: r1(y) }); }

const count = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.length]));
const text = JSON.stringify(out);
writeFileSync(new URL('../../content/open-map.json', import.meta.url), text + '\n');
console.log(JSON.stringify({ bytes: text.length, land: out.land.length, surface: count(out.surface), roads: count(out.roads), rails: out.rails.length, districts: out.districts.length, labels: out.labels.length, routes: out.routes.length }));
