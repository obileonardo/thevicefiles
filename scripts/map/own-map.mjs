// Writes content/own-map.json from an SVG of our own Leonida map: the script-traced one (trace-poster.py) or a hand
// edit of it in Figma or Illustrator. See docs/MAP.md, "Our own map".
//   node scripts/map/own-map.mjs <drawing.svg> [--source "how it was made"]
// Then it reports how many collectible pins land on land, as a check that the drawing lines up with the pins.
import { readFileSync, writeFileSync } from 'node:fs';
import { svgToFeatures, WIDTH, HEIGHT, LAYERS } from './own-map-lib.mjs';

const [file, ...rest] = process.argv.slice(2);
if (!file) { console.error('usage: node scripts/map/own-map.mjs <drawing.svg> [--source "..."]'); process.exit(1); }
const si = rest.indexOf('--source');
const source = si >= 0 ? rest[si + 1] : 'Traced by script from the official poster\'s pixels (scripts/map/trace-poster.py).';

const { features, unknown } = svgToFeatures(readFileSync(file, 'utf8'));
if (unknown.length) console.warn(`not a layer, left out: ${unknown.join(', ')} (layers: ${Object.keys(LAYERS).join(', ')})`);
const order = Object.keys(LAYERS);
features.sort((a, b) => order.indexOf(a.layer) - order.indexOf(b.layer));
const doc = {
  about: 'Our own vector map of Leonida, drawn by the map itself in the browser (docs/MAP.md, "Our own map"). Coordinates are official-poster pixels.',
  source,
  updated_at: new Date().toISOString().slice(0, 10),
  width: WIDTH,
  height: HEIGHT,
  features,
};
writeFileSync('content/own-map.json', JSON.stringify(doc) + '\n');
const count = {};
for (const f of features) count[f.layer] = (count[f.layer] ?? 0) + 1;
const points = features.reduce((n, f) => n + (f.points?.length ?? 1), 0);
console.log(`content/own-map.json: ${features.length} shapes, ${points} points, ${(JSON.stringify(doc).length / 1024).toFixed(0)} KiB`);
console.log(Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', '));

// Check: collectible pins that fall on land (even-odd, so a pin on a lake counts as water).
const inside = (pts, x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const land = features.filter((f) => f.layer === 'land'), lakes = features.filter((f) => f.layer === 'water-inland');
const items = JSON.parse(readFileSync('content/collectibles.json', 'utf8')).items;
const byLayer = {};
for (const it of items) {
  const { x, y } = it.pin;
  const on = land.some((f) => inside(f.points, x, y)) && !lakes.some((f) => inside(f.points, x, y));
  const b = (byLayer[it.layer] ??= [0, 0]);
  b[0] += on ? 1 : 0; b[1]++;
}
const all = Object.values(byLayer).reduce((a, [o, t]) => [a[0] + o, a[1] + t], [0, 0]);
console.log(`collectible pins on land: ${all[0]} of ${all[1]} (${((100 * all[0]) / all[1]).toFixed(1)}%)`);
console.log(Object.entries(byLayer).map(([k, [o, t]]) => `${k} ${o}/${t}`).join(', '));
