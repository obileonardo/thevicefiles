// Our own Leonida map (decision MS2, docs/MAP.md "Our own map"): drawn by the browser from vector data
// (content/own-map.json, served as /own-map.json), not from pictures. It stays sharp at every zoom, roads widen as the
// map zooms in, minor roads appear only close up, and county shapes light up with a dashed outline and their name
// under the pointer. Shapes are in official-poster pixels, so every pin lines up. Colours are ours.
import type * as Leaflet from 'leaflet';

type Shape = { layer: string; kind: 'polygon' | 'line'; name: string | null; points: [number, number][] };
export type OwnFeature = Shape | { layer: string; kind: 'point'; name: string | null; at: [number, number] };
export type OwnMapData = { source: string; width: number; height: number; features: OwnFeature[] };

/** The palette: a sunny day in Leonida. The sea also paints the map's background (map.css, data-basemap='own'). */
export const OWN = {
  sea: '#3fa9c4',
  land: '#cfe0b4',
  lake: '#3fa9c4',
  urban: '#e3e1d6',
  beach: '#f3e4b0',
  airport: '#d6d3cc',
  park: '#a9cf8f',
  wetland: '#b3d4a6',
  road: '#ffffff',
  highway: '#ffd36b',
  casing: '#b9b29c',
};

type Fill = { fill: string; z: number };
const FILLS: Record<string, Fill> = {
  land: { fill: OWN.land, z: 0 }, wetlands: { fill: OWN.wetland, z: 1 }, parks: { fill: OWN.park, z: 1 }, urban: { fill: OWN.urban, z: 2 },
  beaches: { fill: OWN.beach, z: 2 }, airports: { fill: OWN.airport, z: 2 }, 'water-inland': { fill: OWN.lake, z: 3 },
};
// Road widths in screen px at zoom 3 (about the fitted view on a laptop); they double with every zoom level, within
// a floor and a ceiling. Minor roads show from zoom 2.5.
const ROADS: Record<string, { w: number; colour: string; from: number; casing?: boolean }> = {
  'roads-minor': { w: 0.7, colour: OWN.road, from: 2.5 },
  'roads-main': { w: 1.3, colour: OWN.road, from: 1 },
  bridges: { w: 1.6, colour: OWN.road, from: 1, casing: true },
  'roads-highway': { w: 2.2, colour: OWN.highway, from: 0, casing: true },
};
const width = (base: number, zoom: number) => Math.min(14, Math.max(0.4, base * 2 ** (zoom - 3)));

export function createOwnMap(lib: typeof Leaflet, map: Leaflet.Map, data: OwnMapData, toLatLng: (x: number, y: number) => Leaflet.LatLng) {
  const pane = map.getPane('vf-own') ?? map.createPane('vf-own');
  pane.style.zIndex = '240'; // over the poster's tiles (200) and its sea mask (250 is hidden with this basemap), under pins
  const hoverPane = map.getPane('vf-own-hover') ?? map.createPane('vf-own-hover');
  hoverPane.style.zIndex = '420';
  const canvas = lib.canvas({ pane: 'vf-own', padding: 0.4 });
  const group = lib.layerGroup();
  const ll = (pts: [number, number][]) => pts.map(([x, y]) => toLatLng(x, y));

  // Fills, bottom to top.
  const fills = data.features.filter((f): f is Shape => f.kind === 'polygon' && f.layer in FILLS)
    .sort((a, b) => FILLS[a.layer].z - FILLS[b.layer].z);
  for (const f of fills) lib.polygon(ll(f.points), { renderer: canvas, stroke: false, fillColor: FILLS[f.layer].fill, fillOpacity: 1, interactive: false }).addTo(group);
  // Coastline: a thin darker edge on land, as printed maps draw it.
  for (const f of fills) if (f.layer === 'land') lib.polygon(ll(f.points), { renderer: canvas, fill: false, color: '#8fb7a0', weight: 1, opacity: 0.9, interactive: false }).addTo(group);

  // Roads, minor first, each with an optional casing under it.
  const roads: { line: Leaflet.Polyline; base: number; from: number; casing: boolean }[] = [];
  for (const id of Object.keys(ROADS)) {
    const r = ROADS[id];
    const lines = data.features.filter((f): f is Shape => f.kind === 'line' && f.layer === id);
    if (r.casing) for (const f of lines) roads.push({ line: lib.polyline(ll(f.points), { renderer: canvas, color: OWN.casing, weight: 1, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(group), base: r.w + 1.2, from: r.from, casing: true });
    for (const f of lines) roads.push({ line: lib.polyline(ll(f.points), { renderer: canvas, color: r.colour, weight: 1, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(group), base: r.w, from: r.from, casing: false });
  }

  // Counties and districts: invisible until the pointer is over one (GTA Base's dashed outline and name).
  const tip = lib.tooltip({ direction: 'center', permanent: false, className: 'own-area-tip', opacity: 1 });
  for (const f of data.features) {
    if (f.kind !== 'polygon' || (f.layer !== 'counties' && f.layer !== 'districts')) continue;
    const shape = lib.polygon(ll(f.points), { pane: 'vf-own-hover', stroke: false, fill: true, fillOpacity: 0, color: '#0d0c1a', weight: 2, dashArray: '8 6', className: `own-area own-area--${f.layer}` });
    shape.on('mouseover', () => { shape.setStyle({ stroke: true, fillOpacity: 0.06, fillColor: '#0d0c1a' }); if (f.name) { tip.setContent(f.name); tip.setLatLng(shape.getBounds().getCenter()); map.openTooltip(tip); } });
    shape.on('mouseout', () => { shape.setStyle({ stroke: false, fillOpacity: 0 }); map.closeTooltip(tip); });
    shape.addTo(group);
  }

  // Place names from the labels layer, by size: counties far out, towns and districts closer in.
  const labelPane = map.getPane('vf-own-labels') ?? map.createPane('vf-own-labels');
  labelPane.style.zIndex = '430';
  labelPane.style.pointerEvents = 'none';
  for (const f of data.features) {
    if (f.kind !== 'point' || !f.name) continue;
    const big = /county$/i.test(f.name);
    const html = `<span class="own-label${big ? ' own-label--county' : ''}">${f.name.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)}</span>`;
    lib.marker(toLatLng(f.at[0], f.at[1]), { pane: 'vf-own-labels', interactive: false, keyboard: false, icon: lib.divIcon({ className: 'map-marker', html, iconSize: [0, 0] }) }).addTo(group);
  }

  const restyle = () => {
    const z = map.getZoom();
    for (const r of roads) {
      const on = z >= r.from;
      r.line.setStyle({ weight: width(r.base, z), opacity: on ? 1 : 0 });
    }
    map.getContainer().dataset.ownZoom = z >= 3.5 ? 'near' : z >= 2 ? 'mid' : 'far';
  };
  return {
    show() { group.addTo(map); restyle(); map.on('zoomend', restyle); },
    hide() { group.remove(); map.off('zoomend', restyle); },
  };
}
