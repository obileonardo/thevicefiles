// The floating search's index (components/site/FloatSearch.astro): every published find the bar may list, as one
// static file the bar fetches on first focus, so pages stay light. The fields are the map's own search fields
// (lib/map-fields.ts), so the bar finds exactly what /map?q= finds, plus the card still. Mature finds are left out
// entirely (LR83 to LR85); spoilers are listed with their chapter gate and the bar hides them the way the map does.
import { finds } from '../lib/content';
import { findStill, categoryIcon } from '../lib/media';
import { searchFields } from '../lib/map-fields';

export function GET() {
  const items = finds
    .filter((f) => !f.mature)
    .map((f) => {
      const still = findStill(f);
      return {
        ...searchFields(f),
        icon: categoryIcon(f.category),
        pin: f.pin ? true : null,
        still: still ? still.thumb : null,
        hasClip: Boolean(f.clip),
        added: (f as { added_at?: string | null }).added_at ?? null,
      };
    });
  return new Response(JSON.stringify(items), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
