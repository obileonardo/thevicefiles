// Every public page, in one list. The sitemap, llms.txt and the Open Graph cards are built from it, so a page
// added here gets all three. Base.astro uses it to point each page at its own card.
import { finds, explainers, categoryById } from './content';
import { moments } from './lore';
import { regionHubs, categoryHubs, findsInRegion, findsInCategory, regionTypeLabel } from './hubs';
import { categoryLabel, regionLabel, pageDescription } from './media';
import { verificationLabel } from './finds';
import { games, connectionsForGame, findsForGame } from './games';
import { vehicles, classOf } from './vehicles';
import { weapons, kindOf } from './weapons';
import type { RideStill } from './vehicles';
import { fits } from './fits';
import { hairPeople } from './hair';
import { animals } from './animals';
import { formatCount } from './format';

export type RouteKind = 'home' | 'section' | 'page' | 'find' | 'explainer' | 'connection' | 'region' | 'category' | 'game' | 'vehicle' | 'weapon';
export type Route = {
  path: string;
  title: string;
  description: string;
  /** Small caps line above the title on the Open Graph card. */
  kicker: string;
  /** One line under the title on the card. */
  meta?: string;
  kind: RouteKind;
  lastmod?: string;
  /** The item's picture for its share card (Chime, 2 Dec 2026: "the preview link should show the picture of the car"):
   * a still from a creator's video in public/, credited on the card. Pages with one get a photo card (.jpg). */
  image?: { file: string; credit: string };
};

/** A ride's still as a share-card picture, credited to the creator's video. */
const stillImage = (s: RideStill | null | undefined) => (s ? { file: s.src, credit: `Still: ${s.creator}'s video` } : undefined);
const stillByFind = new Map<string, RideStill>([...vehicles, ...weapons].flatMap((x) => (x.still ? [[x.slug, x.still] as [string, RideStill]] : [])));

const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`;
const newest = (dates: (string | undefined)[]) => dates.filter(Boolean).sort().at(-1);

/** Fixed pages. Titles match the pages' own <title>. */
export const staticRoutes: Route[] = [
  { path: '/', kind: 'home', kicker: 'Fan field guide', title: 'The Vice Files', meta: `${plural(finds.length, 'find')} in Leonida, each with its sources`, description: 'Every secret in Leonida, shown in the clip of the fan who found it, with its sources and how sure we are.' },
  { path: '/map', kind: 'section', kicker: 'Map', title: 'Map of Leonida', description: 'Every find in Leonida on the official map, with the clip, the credit and how sure we are.' },
  { path: '/finds', kind: 'section', kicker: 'Finds', title: 'All finds', meta: plural(finds.length, 'find'), description: `${finds.length} secrets found in GTA VI, each shown in the clip of the fan who found it.` },
  { path: '/explainers', kind: 'section', kicker: 'Explainers', title: 'Explainers', meta: plural(explainers.length, 'guide'), description: "How GTA VI's systems work, from wanted levels to relationships, written from sources and labelled when unreviewed." },
  { path: '/gtaverse', kind: 'section', kicker: 'GTAverse', title: 'The GTAverse', meta: plural(moments.length, 'connection'), description: 'The shared universe across GTA I to VI, Red Dead, Bully and L.A. Noire: every link to GTA VI, placed on one timeline.' },
  { path: '/gtaverse/games', kind: 'section', kicker: 'GTAverse', title: 'Games of the GTAverse', meta: plural(games.length, 'game'), description: `The ${games.length} Rockstar games the GTAverse links to GTA VI, each with its connections and finds.` },
  { path: '/explore', kind: 'section', kicker: 'Explore', title: 'Explore', description: 'Everything in the guide in one place: finds, rare vehicles, unique weapons and fits.' },
  { path: '/vehicles', kind: 'section', kicker: 'Rare vehicles', title: 'Rare vehicles', meta: plural(vehicles.length, 'vehicle'), description: `Rare, beautiful rides in Leonida worth hunting for: ${vehicles.length} vehicles, where to find them and what it takes to drive away.` },
  { path: '/weapons', kind: 'section', kicker: 'Unique weapons', title: 'Unique weapons', meta: plural(weapons.length, 'weapon'), description: `One-off guns in Leonida and where they are hidden: ${weapons.length} unique weapons, each with its place on the map and the video that shows it.` },
  { path: '/fits', kind: 'section', kicker: 'Fits', title: 'Fits', meta: plural(fits.length, 'outfit'), description: `${formatCount(fits.length)} GTA VI outfits, each credited to the player who made it, with every piece and where to buy it.` },
  ...hairPeople.map((h): Route => ({ path: h.href, kind: 'page', kicker: 'Fits · Hair', title: `${h.character}'s hair`, meta: plural(h.salons.length, 'salon'), description: `Every hairstyle seen on ${h.character} in GTA VI so far, at ${h.salons.length} salons, and where each salon is on the map.` })),
  { path: '/animals', kind: 'section', kicker: 'Animals', title: 'Legendary animals', meta: plural(animals.length, 'animal'), description: `All ${animals.length} legendary animals in GTA VI: where each one is, how the hunts unlock and what each pays.` },
  ...animals.map((a): Route => ({ path: a.href, kind: 'page', kicker: `Legendary animal${a.secret ? " · Secret" : ""}`, title: a.name, meta: a.place, description: `The ${a.name} in GTA VI: ${a.place}. Pays ${a.reward}.` })),
  { path: '/data', kind: 'page', kicker: 'Open data', title: 'Open data', description: 'Download The Vice Files finds, GTAverse connections and collectible locations as JSON, under CC BY-NC 4.0.' },
  { path: '/finders', kind: 'page', kicker: 'Credits', title: 'The finders', description: 'Every fan, creator and outlet whose find, clip or write up is in The Vice Files, with what they found and where to see it.' },
  { path: '/about', kind: 'page', kicker: 'About', title: 'About The Vice Files', description: 'What The Vice Files is, who it is for, how it is made and what it will never do.' },
  { path: '/editorial-policy', kind: 'page', kicker: 'Editorial policy', title: 'Editorial policy', description: 'How we verify a find, what each verification level means, what counts as a source, and the lines we never cross.' },
  { path: '/corrections', kind: 'page', kicker: 'Corrections', title: 'Corrections', description: 'How to tell us something is wrong or uncredited, how fast we fix it, and where every correction is logged.' },
  { path: '/takedown', kind: 'page', kicker: 'Takedowns', title: 'Takedowns and credit requests', description: 'How creators and rights holders ask us to remove or change something. Answered within 48 hours.' },
];

export const findRoutes: Route[] = finds.map((f) => ({
  path: `/finds/${f.slug}`,
  kind: 'find',
  kicker: categoryLabel(f),
  title: f.title,
  meta: `${regionLabel(f)} · ${verificationLabel[f.verification] ?? f.verification}${f.spoiler ? ' · Spoiler' : ''}`,
  description: pageDescription(f),
  lastmod: f.updated_at,
  // A vehicle or weapon find shares with the ride's still; a mature find never shows a picture.
  image: f.mature ? undefined : stillImage(stillByFind.get(f.slug)),
}));

// Each rare vehicle and unique weapon has its own page and share card with its still (Chime, 2 Dec 2026). A spoiler's
// card leaves its place out, as the page does.
export const vehicleRoutes: Route[] = vehicles.map((v) => ({
  path: `/vehicles/${v.slug}`,
  kind: 'vehicle',
  kicker: `Rare vehicle · ${classOf(v)}`,
  title: v.name,
  meta: v.f.spoiler ? `Location is a spoiler${v.f.chapter_gate ? ` · ${v.f.chapter_gate}` : ''}` : regionLabel(v.f),
  description: `${v.name}: ${v.f.summary}`,
  lastmod: v.f.updated_at,
  image: stillImage(v.still),
}));

export const weaponRoutes: Route[] = weapons.map((w) => ({
  path: `/weapons/${w.slug}`,
  kind: 'weapon',
  kicker: `Unique weapon · ${kindOf(w)}`,
  title: w.name,
  meta: w.f.spoiler ? `Spoiler${w.f.chapter_gate ? ` · ${w.f.chapter_gate}` : ''}` : regionLabel(w.f),
  description: `${w.name}: ${w.f.summary}`,
  lastmod: w.f.updated_at,
  image: stillImage(w.still),
}));

export const explainerRoutes: Route[] = explainers.map((e) => ({
  path: `/explainers/${e.frontmatter.slug}`,
  kind: 'explainer',
  kicker: 'Explainer',
  title: e.frontmatter.title,
  meta: plural(e.frontmatter.sources.length, 'source'),
  description: e.frontmatter.title,
  lastmod: String(e.frontmatter.updated_at).slice(0, 10),
}));

export const connectionRoutes: Route[] = moments.map((m) => ({
  path: `/gtaverse/${m.slug}`,
  kind: 'connection',
  kicker: `GTAverse · ${m.firstGame}`,
  title: m.title,
  meta: `Since ${m.year}`,
  description: m.summary,
}));

export const regionRoutes: Route[] = regionHubs.map((r) => {
  const list = findsInRegion(r.id);
  return {
    path: `/regions/${r.id}`,
    kind: 'region',
    kicker: regionTypeLabel[r.type] ?? 'Region',
    title: r.name,
    meta: plural(list.length, 'find'),
    description: `${plural(list.length, 'find')} in ${r.name}, Leonida, each with its sources and how sure we are.`,
    lastmod: newest(list.map((f) => f.updated_at)),
  };
});

export const categoryRoutes: Route[] = categoryHubs.map((c) => {
  const list = findsInCategory(c.id);
  return {
    path: `/categories/${c.id}`,
    kind: 'category',
    kicker: 'Category',
    title: categoryById(c.id)?.label ?? c.id,
    meta: plural(list.length, 'find'),
    description: c.description,
    lastmod: newest(list.map((f) => f.updated_at)),
  };
});

// Game hubs (decision GS8). Their cards carry text only: game logos never appear on social cards (GS1).
export const gameRoutes: Route[] = games.map((g) => {
  const n = connectionsForGame(g.id).length;
  const f = findsForGame(g.id).length;
  return {
    path: `/gtaverse/games/${g.id}`,
    kind: 'game',
    kicker: `GTAverse · ${g.year}`,
    title: g.name,
    meta: `${plural(n, 'connection')} · ${plural(f, 'find')}`,
    description: `${g.name} in the GTAverse: ${plural(n, 'connection')} to GTA VI and ${plural(f, 'find')} that touch it.`,
  };
});

export const routes: Route[] = [...staticRoutes, ...findRoutes, ...vehicleRoutes, ...weaponRoutes, ...explainerRoutes, ...connectionRoutes, ...gameRoutes, ...regionRoutes, ...categoryRoutes];

/** Normalizes a request path the way the site serves it: no .html, no trailing slash, "/" for the home page. */
export const normalizePath = (p: string) => p.replace(/\.html$/, '').replace(/\/index$/, '').replace(/\/$/, '') || '/';

export const routeFor = (path: string) => routes.find((r) => r.path === normalizePath(path));

/** Where a page's Open Graph card is served: a photo card (.jpg, src/pages/og/[...path].jpg.ts) when the page has a
 * picture, otherwise the text card (.png, src/pages/og/[...path].png.ts). */
export const ogPath = (path: string) => `/og/${normalizePath(path) === '/' ? 'index' : normalizePath(path).slice(1)}.${routeFor(path)?.image ? 'jpg' : 'png'}`;
