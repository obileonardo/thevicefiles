// Our own vector map of Leonida (content/own-map.json, docs/MAP.md "Our own map"), as one static file. The map fetches
// it when the Leonida basemap shows.
import ownMap from '../../content/own-map.json';

export function GET() {
  const { source, width, height, features } = ownMap;
  return new Response(JSON.stringify({ source, width, height, features }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
