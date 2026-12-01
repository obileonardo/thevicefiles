// The Leonida basemap's data (content/open-map.json: Open GTA 6 Map, CC BY 4.0, moved onto the poster's pixels by
// scripts/map/open-map.mjs), as one static file. The map fetches it when the Leonida basemap shows.
import openMap from '../../content/open-map.json';

export function GET() {
  return new Response(JSON.stringify(openMap), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
