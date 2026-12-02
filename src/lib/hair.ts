// Lucia's hair (content/hair.json): her hairstyles in GTA VI, salon by salon, each salon a store on our map
// (content/fits.json). The pictures are Sri Harsha's (@HxA_RSHA31) from one X post, shown from X's own image server
// (pbs.twimg.com), never copied onto our site, and credited and linked on the page (docs/LEGAL.md).
import raw from '../../content/hair.json';
import { fitStores } from './fits';

type RawSalon = { store: string; style: string | null; place: string | null; note: string; photos: string[] };
type Raw = { character: string; source: { creator: string; handle: string; url: string; posted: string; title: string }; salons: RawSalon[] };
const data = raw as Raw;

/** X's image server: the same picture at the size asked for (small is 680 px, large 1440 px). */
export const xPhoto = (id: string, size: 'small' | 'medium' | 'large' = 'large') => `https://pbs.twimg.com/media/${id}.jpg?name=${size}`;

export type Salon = { n: number; id: string; name: string; style: string | null; place: string | null; note: string; x: number; y: number; photos: string[] };

/** The salons in the post's order, numbered as on the page's map. A salon whose store is unknown is left out. */
export const salons: Salon[] = data.salons.flatMap((s) => {
  const st = fitStores.get(s.store);
  return st ? [{ id: s.store, name: st.name, style: s.style, place: s.place, note: s.note, x: st.x, y: st.y, photos: s.photos }] : [];
}).map((s, i) => ({ n: i + 1, ...s }));

export const hairSource = data.source;
export const hairCharacter = data.character;
/** Every picture in page order, for the photo viewer, with the salon each one belongs to. */
export const hairPhotos = salons.flatMap((s) => s.photos.map((id) => ({ id, salon: s })));
