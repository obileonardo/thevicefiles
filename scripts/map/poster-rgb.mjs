// The official poster as raw sRGB pixels at half size (2888 x 3951), for scripts/map/trace-poster.py. CMYK is converted
// through the poster's embedded profile, as the tiler does. Write the output outside the repo: it is Rockstar's image.
//   node scripts/map/poster-rgb.mjs <Leonida_Map_Poster_Printable.jpg> <work>/half.rgb
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';

const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node scripts/map/poster-rgb.mjs <poster.jpg> <out.rgb>'); process.exit(1); }
const { data, info } = await sharp(src, { limitInputPixels: false }).toColourspace('srgb').resize({ width: 2888 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
if (info.width !== 2888 || info.height !== 3951) throw new Error(`unexpected size ${info.width} x ${info.height}`);
writeFileSync(out, data);
console.log(`${out}: ${info.width} x ${info.height} sRGB`);
