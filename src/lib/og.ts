// Open Graph cards: one 1200 x 630 card per page, drawn at build time in our type and colours. Most pages get the text
// card (PNG): the night navy ground, the sunrise glow, the page's kicker, title and one meta line, and the logo (Case
// File, decision LG5). A page about one vehicle or weapon gets the photo card (JPEG, SH1, Chime 2 Dec 2026): the
// ride's still from a creator's video, already on the page and credited there, full bleed under a navy fade, with the
// logo, the kicker, the name and the credit. Never a YouTube thumbnail or Rockstar's own art.
// Type: Big Shoulders (Display cut, opsz 72, weight 900) and Inter, the site's own faces (SIL Open Font License).
// They are fetched once from Google Fonts as static TrueType instances (satori cannot read WOFF2) and cached in
// node_modules/.cache, the same way Astro fetches the site's fonts at build time. Nothing is committed.
import satori from 'satori';
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { site } from './site';
import { BRAND, lockupSvg } from '../brand/logo';

const FONTS = [
  { name: 'Big Shoulders', weight: 900 as const, css: 'https://fonts.googleapis.com/css2?family=Big+Shoulders:opsz,wght@72,900' },
  { name: 'Inter', weight: 500 as const, css: 'https://fonts.googleapis.com/css2?family=Inter:wght@500' },
  { name: 'Inter', weight: 600 as const, css: 'https://fonts.googleapis.com/css2?family=Inter:wght@600' },
];
const CACHE = join(process.cwd(), 'node_modules', '.cache', 'thevicefiles-og');

async function loadFont(f: (typeof FONTS)[number]) {
  const file = join(CACHE, `${f.name.replace(/\s+/g, '-')}-${f.weight}.ttf`);
  try { return await readFile(file); } catch { /* not cached yet */ }
  // No browser user agent: Google Fonts then answers with TrueType URLs.
  const css = await (await fetch(f.css)).text();
  const url = css.match(/src:\s*url\((https:[^)]+\.ttf)\)/)?.[1];
  if (!url) throw new Error(`OG cards: no TrueType file for ${f.name} ${f.weight} in Google Fonts CSS`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OG cards: font download failed (${res.status}) for ${f.name} ${f.weight}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, buf);
  return buf;
}

let fontsPromise: Promise<{ name: string; data: Buffer; weight: 500 | 600 | 900; style: 'normal' }[]> | null = null;
const fonts = () => (fontsPromise ??= Promise.all(FONTS.map(async (f) => ({ name: f.name, data: await loadFont(f), weight: f.weight, style: 'normal' as const }))));

// Colours: the dark tokens in src/styles/tokens.css.
const C = { bg: '#0D0C1A', text1: 'rgba(255,255,255,0.92)', text2: 'rgba(255,255,255,0.64)', text3: 'rgba(255,255,255,0.5)', accent: '#F976B0', border: '#38365D' };

type Node = { type: string; props: { style?: Record<string, unknown>; children?: Node | string | (Node | string)[]; [attr: string]: unknown } };
const el = (type: string, style: Record<string, unknown>, children?: Node['props']['children']): Node => ({ type, props: { style, children } });

// The logo (Case File, LG5): Chime's one-line lockup with a 36 px folder (caps about 32 px), pink folder, navy VF and
// a white wordmark on the navy card. Drawn from the logo code as an SVG image, so it is exact and needs no font.
const LOGO_H = 36;
const logo = lockupSvg({ height: LOGO_H, small: false, colours: { folder: BRAND.pink, cut: BRAND.navy, word: '#FFFFFF' } });
const logoW = Number(logo.match(/width="([\d.]+)"/)![1]);
const logoImg: Node = { type: 'img', props: { src: `data:image/svg+xml;base64,${Buffer.from(logo).toString('base64')}`, width: logoW, height: LOGO_H, alt: site.name, style: { display: 'flex' } } };

/** Display size that keeps a title to five lines or fewer in the 1056px column (checked with a 150 character title). */
const titleSize = (t: string) => (t.length <= 24 ? 128 : t.length <= 44 ? 104 : t.length <= 70 ? 84 : t.length <= 110 ? 68 : 56);

export async function ogCard({ kicker, title, meta }: { kicker: string; title: string; meta?: string }) {
  const tree = el(
    'div',
    {
      // satori sizes boxes without their padding, so the content box is 1200 x 630 less the padding.
      width: 1200 - 144, height: 630 - 64 - 56, display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
      paddingTop: 64, paddingRight: 72, paddingBottom: 56, paddingLeft: 72, backgroundColor: C.bg,
      // --glow-hero, the sunrise radial used for items without art.
      backgroundImage: 'radial-gradient(ellipse 80% 100% at 50% 0%, rgba(255,223,128,0.35) 0%, rgba(244,113,124,0.35) 50%, rgba(233,99,199,0.35) 100%)',
      fontFamily: 'Inter',
    },
    [
      el('div', { display: 'flex', flexDirection: 'column', gap: 20 }, [
        el('div', { display: 'flex', fontSize: 26, fontWeight: 600, letterSpacing: 3, textTransform: 'uppercase', color: C.accent }, kicker),
        el('div', {
          display: 'flex', fontFamily: 'Big Shoulders', fontWeight: 900, fontSize: titleSize(title), lineHeight: 0.92,
          letterSpacing: -1, textTransform: 'uppercase', color: '#FFFFFF', maxWidth: 1056, lineClamp: 4,
        }, title),
        ...(meta ? [el('div', { display: 'flex', fontSize: 30, fontWeight: 500, color: C.text2 }, meta)] : []),
      ]),
      el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 24, borderTop: `1px solid ${C.border}` }, [
        logoImg,
        el('div', { display: 'flex', fontSize: 24, fontWeight: 500, color: C.text3 }, new URL(site.url).host),
      ]),
    ],
  );
  const svg = await satori(tree as unknown as Parameters<typeof satori>[0], { width: 1200, height: 630, fonts: await fonts() });
  return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
}

/** Title size on the photo card: a quarter smaller than it first shipped (Chime, 2 Dec 2026: "the text kind of covers
 * the car"), so the item shows; it sits low and stays to two lines. */
const photoTitleSize = (t: string) => (t.length <= 20 ? 78 : t.length <= 36 ? 66 : t.length <= 60 ? 54 : 46);

/** The photo card: the still (a file in public/) cropped to 1200 x 630, a navy fade from the bottom, the top and the
 * left so the text reads on any picture (and the game's own captions in a still sit back), the logo top left on a navy tab, and the kicker, name, meta and credit at the
 * bottom. JPEG, so it stays small enough for WhatsApp's previews. */
export async function ogPhotoCard({ kicker, title, meta, image, credit }: { kicker: string; title: string; meta?: string; image: string; credit: string }) {
  const photo = await sharp(join(process.cwd(), 'public', image)).resize(1200, 630, { fit: 'cover', position: 'centre' }).jpeg({ quality: 88 }).toBuffer();
  const abs = { position: 'absolute', top: 0, left: 0, width: 1200, height: 630 } as const;
  const tree = el('div', { position: 'relative', display: 'flex', width: 1200, height: 630, backgroundColor: C.bg, fontFamily: 'Inter' }, [
    { type: 'img', props: { src: `data:image/jpeg;base64,${photo.toString('base64')}`, width: 1200, height: 630, style: { ...abs } } },
    el('div', { ...abs, display: 'flex', backgroundImage: 'linear-gradient(0deg, rgba(13,12,26,0.94) 0%, rgba(13,12,26,0.7) 22%, rgba(13,12,26,0.15) 44%, rgba(13,12,26,0) 58%)' }),
    el('div', { ...abs, display: 'flex', backgroundImage: 'linear-gradient(180deg, rgba(13,12,26,0.88) 0%, rgba(13,12,26,0.5) 18%, rgba(13,12,26,0) 36%)' }),
    el('div', { ...abs, display: 'flex', backgroundImage: 'linear-gradient(90deg, rgba(13,12,26,0.4) 0%, rgba(13,12,26,0) 45%)' }),
    // The logo on a navy tab, top left.
    el('div', { position: 'absolute', top: 40, left: 56, display: 'flex', alignItems: 'center', paddingTop: 14, paddingRight: 20, paddingBottom: 14, paddingLeft: 18, borderRadius: 16, backgroundColor: 'rgba(13,12,26,0.88)' }, logoImg),
    // Kicker, name, meta; credit and host on the bottom line.
    el('div', { position: 'absolute', left: 56, right: 56, bottom: 40, display: 'flex', flexDirection: 'column', gap: 10 }, [
      el('div', { display: 'flex', fontSize: 22, fontWeight: 600, letterSpacing: 3, textTransform: 'uppercase', color: C.accent }, kicker),
      el('div', { display: 'flex', fontFamily: 'Big Shoulders', fontWeight: 900, fontSize: photoTitleSize(title), lineHeight: 0.92, letterSpacing: -1, textTransform: 'uppercase', color: '#FFFFFF', maxWidth: 1000, lineClamp: 3 }, title),
      el('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 24, marginTop: 6 }, [
        el('div', { display: 'flex', fontSize: 24, fontWeight: 500, color: C.text1 }, meta ?? ''),
        el('div', { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, fontSize: 20, fontWeight: 500, color: C.text2 }, [
          el('div', { display: 'flex' }, credit),
          el('div', { display: 'flex', color: C.text3 }, new URL(site.url).host),
        ]),
      ]),
    ]),
  ]);
  const svg = await satori(tree as unknown as Parameters<typeof satori>[0], { width: 1200, height: 630, fonts: await fonts() });
  return sharp(Buffer.from(svg)).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
}
