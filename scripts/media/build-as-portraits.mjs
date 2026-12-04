// Jason's and Lucia's portraits for the homepage's "Playing as" picker (src/components/home/AsPick.astro; Chime,
// 4 Dec 2026). Each is a crop of one official wallpaper, already in .cache/media/wallpapers/ after `pnpm media:fetch`
// (which checks the wallpaper zip's size and SHA-256 against content/hero-media.json). The crops are recorded in
// content/as-portraits.json; they were chosen by looking at the wallpaper (decision H3: wallpapers may be viewed to
// choose crops). The art is only cropped and scaled: no retouching, no recolouring, nothing fed to AI (OS7).
//
// Output (git-ignored, never committed: Rockstar's copyright), in public/media/as/:
//   {jason,lucia}-{w}.avif / .webp   the portraits, 3:4, at each width in the config
//   manifest.json                    what the picker reads at build time
// Without it (CI, a fresh clone) the picker shows each character's initial instead.
// Run with: pnpm media:as (part of pnpm media:build)

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const config = JSON.parse(readFileSync(join(root, 'content/as-portraits.json'), 'utf8'));
const src = join(root, '.cache/media', config.source, config.file);
const outDir = join(root, 'public/media/as');

const fail = (msg) => {
  console.error(`build-as-portraits: ${msg}`);
  process.exit(1);
};
if (!existsSync(src)) fail(`${src} is missing. Run pnpm media:fetch first.`);
const { width, height } = await sharp(src).metadata();
if (width !== config.width || height !== config.height) {
  fail(`${config.file} is ${width} x ${height}, not the ${config.width} x ${config.height} the crops were chosen on. Choose the crops again.`);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const [rw, rh] = config.ratio;
const manifest = { credit: config.credit, ratio: config.ratio, widths: [], portraits: {} };
for (const [id, { crop }] of Object.entries(config.portraits)) {
  const box = { left: Math.round(crop.x * width), top: Math.round(crop.y * height), width: Math.round(crop.w * width) };
  box.height = Math.round((box.width * rh) / rw);
  if (box.left < 0 || box.top < 0 || box.left + box.width > width || box.top + box.height > height) {
    fail(`${id}'s crop runs outside the wallpaper: ${JSON.stringify(box)}`);
  }
  const widths = config.widths.filter((w) => w <= box.width);
  for (const w of widths) {
    const img = sharp(src).extract(box).resize({ width: w, height: Math.round((w * rh) / rw) });
    await img.clone().avif({ quality: 52, effort: 6 }).toFile(join(outDir, `${id}-${w}.avif`));
    await img.clone().webp({ quality: 78 }).toFile(join(outDir, `${id}-${w}.webp`));
  }
  manifest.widths = widths;
  manifest.portraits[id] = { widths };
  console.log(`as      ${id}  ${box.width} x ${box.height} from ${config.file}  ${widths.join(', ')} px`);
}
writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`done    ${outDir}`);
