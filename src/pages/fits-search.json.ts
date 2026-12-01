// The floating search's fits index (components/site/FloatSearch.astro, fitSearch.ts): every fit with its name, the
// creator's name, its styles, first photo, likes and piece names, as one static file the bar fetches on first focus.
import { fits, fitStyles } from '../lib/fits';

const label = new Map(fitStyles.map((s) => [s.id, s.label]));

export function GET() {
  const items = fits.map((f) => ({
    id: f.id,
    name: f.name,
    player: f.player,
    styles: f.styles.map((s) => label.get(s) ?? s),
    styleIds: f.styles,
    photo: f.photos[0],
    likes: f.likes,
    pieces: f.items.map((it) => it.name),
  }));
  return new Response(JSON.stringify(items), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
