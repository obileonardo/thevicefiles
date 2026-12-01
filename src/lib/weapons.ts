// Unique weapons (content/weapons.json, Chime's review, 1 Dec 2026): each entry adds the weapon's name and kind to one
// published weapon find, as content/vehicles.json does for cars. The find keeps everything else (clip, sources,
// credit, place, pin, chapter gate). Mature finds and entries whose find is not published are left out.
import raw from '../../content/weapons.json';
import { finds, type Find } from './content';
import type { RideStill } from './vehicles';

/** `still`: a frame of the weapon from a creator's video, credited with the video and time (Chime, 1 Dec 2026), as the
 * vehicles have. Without one, the page shows the clip's own thumbnail. */
export type WeaponFacts = { find: string; name: string; kind: string | null; in_game_name: string | null; maker: string | null; also?: string; still?: RideStill | null };
export type Weapon = WeaponFacts & { slug: string; f: Find };

const bySlug = new Map(finds.map((f) => [f.slug, f]));
export const weapons: Weapon[] = (raw as { weapons: WeaponFacts[] }).weapons
  .map((w) => ({ w, f: bySlug.get(w.find) }))
  .filter((x): x is { w: WeaponFacts; f: Find } => !!x.f && !x.f.mature && x.f.category === 'weapon')
  .map(({ w, f }) => ({ ...w, slug: f.slug, f }))
  .sort((a, b) => a.name.localeCompare(b.name));

export const kindOf = (w: Weapon) => w.kind ?? 'Unique weapon';
export const weaponKinds = () => {
  const m = new Map<string, number>();
  for (const w of weapons) m.set(kindOf(w), (m.get(kindOf(w)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
