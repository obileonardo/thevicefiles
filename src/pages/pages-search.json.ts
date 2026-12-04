// The floating search's index of the site's own pages (Chime, 2 Dec 2026: "everything on the app you can easily search
// and get it"): the sections, every explainer, region, type, GTAverse story and game page. Each has a title, what kind
// of page it is, its address and the words it is found by. Spoiler explainers keep their title only.
import { explainers, regions } from '../lib/content';
import { regionHubs, categoryHubs } from '../lib/hubs';
import { moments } from '../lib/lore';
import { games } from '../lib/games';
import { hairPeople } from '../lib/hair';
import { animals } from '../lib/animals';

// onlyAs: a page about what only one character can get (src/lib/character.ts); the bar leaves it out in the other one's mode.
type Page = { title: string; kind: string; href: string; text: string; onlyAs?: 'jason' | 'lucia' | null };

const sections: Page[] = [
  { title: 'The map', kind: 'Section', href: '/map', text: 'map of leonida pins locations where finds collectibles shops stores' },
  { title: 'Explore', kind: 'Section', href: '/explore', text: 'browse everything secrets rare vehicles unique weapons fits latest' },
  { title: 'Finds', kind: 'Section', href: '/finds', text: 'every find easter eggs secrets paranormal references' },
  { title: 'Fits', kind: 'Section', href: '/fits', text: 'outfits clothes fashion styles creators where to buy' },
  { title: 'Rare vehicles', kind: 'Section', href: '/vehicles', text: 'cars rare vehicles secret cars rides garage luxury' },
  { title: 'Unique weapons', kind: 'Section', href: '/weapons', text: 'guns weapons gold weapons secret guns' },
  { title: 'Explainers', kind: 'Section', href: '/explainers', text: 'guides how the game works systems' },
  { title: 'GTAverse', kind: 'Section', href: '/gtaverse', text: 'lore connections timeline other games crossovers history' },
  { title: 'Finders', kind: 'Section', href: '/finders', text: 'finders credits creators people who found leaderboard' },
  { title: 'About The Vice Files', kind: 'About', href: '/about', text: 'about who we are fan guide unofficial' },
  { title: 'Editorial policy', kind: 'About', href: '/editorial-policy', text: 'editorial policy sources verification how sure rumours' },
  { title: 'Corrections', kind: 'About', href: '/corrections', text: 'corrections report a mistake wrong fix' },
  { title: 'Takedown requests', kind: 'About', href: '/takedown', text: 'takedown remove my content copyright dmca' },
];

export function GET() {
  const regionName = (id: string | null) => (id ? regions.find((r) => r.id === id)?.name ?? '' : '');
  const pages: Page[] = [
    ...sections,
    // Each character's hair page, Lucia's first (it was first, and a plain "haircut" search keeps leading with it).
    ...hairPeople.map((h) => ({ title: `${h.character}'s hair`, kind: 'Fits', href: h.href, text: [h.slug, 'hair hairstyles hairstyle haircut haircuts hairdresser salon salons barber barbershop', h.slug === 'lucia' ? 'braids curls ponytail bob' : 'fade buzzcut undercut mullet slicked back', ...h.salons.map((s) => s.name)].join(' '), onlyAs: h.slug === 'jason' || h.slug === 'lucia' ? h.slug : null })),
    // The legendary animals: the list, then each animal with its kind, species, place and what people call the hunt.
    // The list counts as one character's when every animal is (all 11 are Jason's: Bret's hunting jobs).
    { title: 'Legendary animals', kind: 'Section', href: '/animals', text: 'animals animal legendary hunting hunt hunter snapmatic bret wildlife pelt', onlyAs: animals.length && animals.every((a) => a.only_as === animals[0].only_as) ? animals[0].only_as ?? null : null },
    ...animals.map((a) => ({ title: a.name, kind: 'Animal', href: a.spot, text: [a.species, a.place, a.kind, 'legendary animal hunt', a.secret ? 'secret' : 'snapmatic bret'].join(' '), onlyAs: a.only_as ?? null })),
    ...explainers.map((e) => {
      const fm = e.frontmatter as { title: string; slug: string; spoiler?: boolean };
      const heads = fm.spoiler ? [] : (e as unknown as { getHeadings: () => { text: string }[] }).getHeadings().map((h) => h.text);
      return { title: fm.title, kind: 'Explainer', href: `/explainers/${fm.slug}`, text: heads.join(' ') };
    }),
    ...regionHubs.map((r) => ({ title: r.name, kind: 'Place', href: `/regions/${r.id}`, text: [regionName(r.parent), r.real_world_analogue, r.vibe_note, r.type].filter(Boolean).join(' ') })),
    ...categoryHubs.map((c) => ({ title: c.label, kind: 'Type', href: `/categories/${c.id}`, text: c.description })),
    ...moments.map((m) => ({ title: m.title, kind: 'GTAverse', href: `/gtaverse/${m.slug}`, text: [m.summary, ...m.games].join(' ') })),
    ...games.map((g) => ({ title: g.name, kind: 'Game', href: `/gtaverse/games/${g.id}`, text: [g.short_name, g.year, ...(g.aliases ?? [])].filter(Boolean).join(' ') })),
  ];
  return new Response(JSON.stringify(pages), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
