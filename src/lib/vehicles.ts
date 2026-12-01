// Rare vehicles (content/vehicles.json): each entry adds vehicle facts to one published vehicle find. The find keeps
// everything else (clip, sources, credit, where, chapter gate), so the vehicle pages and the find page never disagree.
// Mature finds and entries whose find is not published are left out.
import raw from '../../content/vehicles.json';
import { finds, type Find } from './content';

/** A still taken from a creator's video (Chime, 1 Dec 2026), always credited to that video and time. */
export type RideStill = { src: string; thumb: string; creator: string; video: string; at: string };
/** The game's own 0 to 10 stat bars, read from a video that shows them, with where they were read. */
export type RideStats = { speed: number; acceleration: number; handling: number; offroad: number; strength: number; source: { creator: string; video: string; at: string; what: string } };
export type VehicleFacts = {
  find: string; manufacturer: string | null; model: string; year: string | null; class: string | null; real_life: string | null;
  seats: number | null; key_cloner: boolean | null; tracker: boolean | null; edition: string | null; naming_note: string | null;
  in_game_name?: string | null; still?: RideStill | null; stats?: RideStats | null; video?: { creator: string; url: string } | null;
};
export type Vehicle = VehicleFacts & { slug: string; f: Find; name: string };

const bySlug = new Map(finds.map((f) => [f.slug, f]));

export const vehicles: Vehicle[] = (raw as { vehicles: VehicleFacts[] }).vehicles
  .map((v) => ({ v, f: bySlug.get(v.find) }))
  .filter((x): x is { v: VehicleFacts; f: Find } => !!x.f && !x.f.mature && x.f.category === 'vehicle')
  .map(({ v, f }) => ({ ...v, slug: f.slug, f, name: [v.year, v.manufacturer, v.model].filter(Boolean).join(' ') }))
  .sort((a, b) => a.model.localeCompare(b.model));

export const vehicleBySlug = (slug: string) => vehicles.find((v) => v.slug === slug);

/** Class label for display and filters: our own grouping, "Unclassed" when the sources say nothing. */
export const classOf = (v: Vehicle) => v.class ?? 'Unclassed';

/** A yes/no fact: "Yes", "No", or a dash when no source says. */
export const yesNo = (b: boolean | null) => (b === null ? '—' : b ? 'Yes' : 'No');

export const vehicleClasses = () => {
  const m = new Map<string, number>();
  for (const v of vehicles) m.set(classOf(v), (m.get(classOf(v)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => (a[0] === 'Unclassed' ? 1 : b[0] === 'Unclassed' ? -1 : b[1] - a[1] || a[0].localeCompare(b[0])));
};
export const vehicleMakers = () => [...new Set(vehicles.map((v) => v.manufacturer).filter((m): m is string => !!m))].sort();
