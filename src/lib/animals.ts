// GTA VI's legendary animals (content/animals.json; Chime, 2 Dec 2026: "add this to the app, an animal section"). The
// pictures are Sourabh's (@xzx_slipknot) from one X post, shown from X's own image server and never copied onto our
// site (docs/LEGAL.md); the clues, the unlock and the rewards come from two guides that agree. Each animal has a page,
// /animals/<slug>, kept for shared links; everything inside the site links to its card on /animals (spot), since the
// cards carry all there is (Chime, 2 Dec 2026). A pin is set only where a named place on our map matches the spot.
import raw from '../../content/animals.json';
import { xPhoto } from './hair';

type Source = { creator: string; handle: string; url: string; posted: string; title: string };
type Guide = { name: string; url: string; published: string };
type RawAnimal = { slug: string; name: string; species: string; secret: boolean; photo: string; place: string; region: string; where: string; note: string; reward: string; pin: { x: number; y: number } | null; pin_basis: string; only_as?: 'jason' | 'lucia' };
const data = raw as { about: string; source: Source; guides: Guide[]; unlock: string; unlock_steps: string[]; unlock_note: string; animals: RawAnimal[] };

export type Animal = RawAnimal & { n: number; href: string; spot: string; kind: string };

export const animalSource = data.source;
export const animalGuides = data.guides;
export const animalUnlock = data.unlock;
// The same, as steps and a note, for the panel on /animals (Chime, 3 Dec 2026: "make the whole frame better").
export const animalUnlockSteps = data.unlock_steps;
export const animalUnlockNote = data.unlock_note;
/** In the post's order, numbered as on the map. */
export const animals: Animal[] = data.animals.map((a, i) => ({ ...a, n: i + 1, href: `/animals/${a.slug}`, spot: `/animals#animal-${i + 1}`, kind: a.secret ? 'Secret animal' : 'Snapmatic animal' }));
export const animal = (slug: string) => animals.find((a) => a.slug === slug);
export const animalPhoto = (a: Animal, size: 'small' | 'medium' | 'large' = 'large') => xPhoto(a.photo, size);
/** The post's date, as words. */
export const animalPosted = new Date(`${data.source.posted}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
