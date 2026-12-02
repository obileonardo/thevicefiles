// Lucia's and Jason's hair (content/hair.json): each one's hairstyles in GTA VI, salon by salon, each salon a store on
// our map (content/fits.json). Each one's pictures are Sri Harsha's (@HxA_RSHA31) from one X post, shown from X's own
// image server (pbs.twimg.com), never copied onto our site, and credited and linked on the page (docs/LEGAL.md).
import raw from '../../content/hair.json';
import { fitStores } from './fits';

type RawSalon = { store: string; style: string | null; place: string | null; note: string; photos: string[] };
type Source = { creator: string; handle: string; url: string; posted: string; title: string };
type RawPerson = { character: string; slug: string; source: Source; salons: RawSalon[] };
const data = raw as { people: RawPerson[] };

/** X's image server: the same picture at the size asked for (small is 680 px, large 1440 px). */
export const xPhoto = (id: string, size: 'small' | 'medium' | 'large' = 'large') => `https://pbs.twimg.com/media/${id}.jpg?name=${size}`;

export type Salon = { n: number; id: string; name: string; style: string | null; place: string | null; note: string; x: number; y: number; photos: string[] };
export type HairPerson = {
  character: string;
  slug: string;
  /** Lucia's page came first and keeps /fits/hair; each other character has /fits/hair/<slug>. */
  href: string;
  source: Source;
  /** The salons in the post's order, numbered as on the page's map. A salon whose store is unknown is left out. */
  salons: Salon[];
  /** Every picture in page order, for the photo viewer, with the salon each one belongs to. */
  photos: { id: string; salon: Salon }[];
};

export const hairPeople: HairPerson[] = data.people.map((p, i) => {
  const salons = p.salons.flatMap((s) => {
    const st = fitStores.get(s.store);
    return st ? [{ id: s.store, name: st.name, style: s.style, place: s.place, note: s.note, x: st.x, y: st.y, photos: s.photos }] : [];
  }).map((s, k) => ({ n: k + 1, ...s }));
  return { character: p.character, slug: p.slug, href: i === 0 ? '/fits/hair' : `/fits/hair/${p.slug}`, source: p.source, salons, photos: salons.flatMap((s) => s.photos.map((id) => ({ id, salon: s }))) };
});

export const hairPerson = (slug: string) => hairPeople.find((p) => p.slug === slug)!;
