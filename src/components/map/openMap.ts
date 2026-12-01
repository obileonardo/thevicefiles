// The Leonida basemap (Chime, 1 Dec 2026: "an open-source map system that is as good and dynamic"): Open GTA 6 Map's
// data (CC BY 4.0, content/open-map.json, built by scripts/map/open-map.mjs) drawn by the browser in our colours.
// Coastline, land use, 2,600 buildings, 9,000 roads in four classes, rails, district outlines and names, neighbourhood
// and landmark names that appear as you zoom in, and route shields. Everything is in official-poster pixels, so every
// pin lines up.
//
// One canvas, as Leaflet's own canvas renderer works (and blipCanvas.ts): it covers the view plus a margin, is redrawn
// when a move or zoom ends, and follows a zoom while it animates with one CSS transform. The shapes are built once
// into Path2D objects per style, so a redraw is a dozen fills and strokes under one transform, sharp at every zoom.
// Road widths grow with the zoom and minor roads appear close in. Labels are placed most important first and never
// overlap. The district under the pointer gets a dashed outline, as on GTA Base. The canvas is aria-hidden.
import type * as Leaflet from 'leaflet';

type Ring = number[]; // x0, y0, x1, y1, ... in poster px
type Poly = Ring[]; // outline, then holes
export type OpenMapData = {
  source: { name: string; url: string; license: string; licenseUrl: string };
  width: number;
  height: number;
  land: Poly[];
  surface: Record<string, Poly[]>;
  roads: Record<string, Ring[]>;
  rails: Ring[];
  districts: { name: string; x: number; y: number; rings: Ring[] }[];
  labels: { name: string; kind: string; x: number; y: number; n?: number }[];
  routes: { ref: string; kind: string; x: number; y: number }[];
};

/** Our colours: a sunny day in Leonida. The sea also paints the map's background (map.css, data-basemap='own'). */
export const OPEN = {
  sea: '#3fa9c4',
  shallow: '#5cbcd0',
  land: '#e4ead2',
  coast: '#9fc7c4',
  urban: '#ebe7dc',
  park: '#bcdca2',
  sand: '#f4e4b2',
  paved: '#dcd8d0',
  building: '#d6cfc2',
  buildingEdge: '#c2baab',
  road: '#ffffff',
  roadCase: '#d2cbbb',
  main: '#fff6d6',
  highway: '#ffd36b',
  highwayCase: '#d9a93a',
  rail: '#8d93a0',
  district: '#0d0c1a',
  ink: '#1d2621',
  inkSoft: '#4b5650',
  halo: 'rgba(255,255,255,0.92)',
};

const PAD = 0.25;
const LIMIT = 5; // the map's full-detail zoom (meta.maxZoom): poster px are layer px here

const path = (rings: Ring[]) => {
  const p = new Path2D();
  for (const r of rings) {
    if (r.length < 4) continue;
    p.moveTo(r[0], r[1]);
    for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]);
  }
  return p;
};
const closed = (polys: Poly[]) => {
  const p = new Path2D();
  for (const poly of polys) for (const r of poly) {
    if (r.length < 6) continue;
    p.moveTo(r[0], r[1]);
    for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]);
    p.closePath();
  }
  return p;
};
const inside = (x: number, y: number, r: Ring) => {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

// Road classes, drawn minor first: width in poster px at full detail, a floor in screen px, and the zoom they show from.
const ROADS = [
  { key: 'minor', colour: OPEN.road, w: 1.4, min: 0.5, from: 3.2 },
  { key: 'street', colour: OPEN.road, w: 2.2, min: 0.7, from: 2.4, casing: OPEN.roadCase },
  { key: 'main', colour: OPEN.main, w: 3, min: 1, from: 1.2, casing: OPEN.roadCase },
  { key: 'highway', colour: OPEN.highway, w: 4, min: 1.3, from: 0, casing: OPEN.highwayCase },
] as const;

export function createOpenMap(lib: typeof Leaflet, map: Leaflet.Map, data: OpenMapData, opts: { maxZoom?: number } = {}) {
  const maxZoom = opts.maxZoom ?? LIMIT;
  const dpr = Math.min(3, Math.max(1, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1));
  const pane = map.getPane('vf-open') ?? map.createPane('vf-open');
  pane.style.zIndex = '240'; // over the poster's tiles (200), under the collectibles (590) and pins
  pane.style.pointerEvents = 'none';

  // Shapes, built once.
  const land = closed(data.land);
  const surf = Object.fromEntries(Object.entries(data.surface).map(([k, v]) => [k, closed(v)])) as Record<string, Path2D>;
  const roads = Object.fromEntries(Object.entries(data.roads).map(([k, v]) => [k, path(v)])) as Record<string, Path2D>;
  const rails = path(data.rails);
  const districts = data.districts.map((d) => ({ ...d, path: closed([d.rings]), box: d.rings.reduce((b, r) => { for (let i = 0; i < r.length; i += 2) { b[0] = Math.min(b[0], r[i]); b[1] = Math.min(b[1], r[i + 1]); b[2] = Math.max(b[2], r[i]); b[3] = Math.max(b[3], r[i + 1]); } return b; }, [Infinity, Infinity, -Infinity, -Infinity]) }));

  // Labels, most important first: districts, neighbourhoods (by how many places they hold), nature, landmarks.
  type Label = { text: string; x: number; y: number; from: number; to: number; font: string; ink: string; caps: boolean; rank: number };
  let font = '';
  const fonts = () => {
    const css = getComputedStyle(document.documentElement);
    const body = css.getPropertyValue('--font-body').trim() || 'Inter, system-ui, sans-serif';
    const display = css.getPropertyValue('--font-display').trim() || body;
    return { body, display };
  };
  let labels: Label[] = [];
  const buildLabels = () => {
    const f = fonts();
    font = f.body;
    const out: Label[] = [];
    for (const d of data.districts) out.push({ text: d.name.toUpperCase(), x: d.x, y: d.y, from: -9, to: 4.2, font: `900 15px ${f.display}`, ink: OPEN.ink, caps: true, rank: 0 });
    for (const l of data.labels) {
      if (l.kind === 'area') out.push({ text: l.name.toUpperCase(), x: l.x, y: l.y, from: (l.n ?? 0) >= 6 ? 2.6 : 3.3, to: 9, font: `700 11px ${f.body}`, ink: OPEN.inkSoft, caps: true, rank: 1 - Math.min(0.9, (l.n ?? 0) / 100) });
      else if (l.kind === 'nature') out.push({ text: l.name, x: l.x, y: l.y, from: 3.4, to: 9, font: `italic 500 11px ${f.body}`, ink: '#2f6f86', caps: false, rank: 2 });
      else out.push({ text: l.name, x: l.x, y: l.y, from: l.kind === 'transport' || l.kind === 'leisure' ? 4.4 : 4.8, to: 9, font: `500 11px ${f.body}`, ink: OPEN.ink, caps: false, rank: l.kind === 'transport' ? 3 : 4 });
    }
    labels = out.sort((a, b) => a.rank - b.rank);
  };
  const widths = new Map<string, number>();

  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D;
  let centre: Leaflet.LatLng | null = null;
  let zoom = 0;
  let frame = 0;
  let hovered = -1; // the district under the pointer
  let on = false;

  const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; redraw(); }); };

  const redraw = () => {
    if (!on) return;
    if (!labels.length) buildLabels();
    const size = map.getSize();
    const min = map.containerPointToLayerPoint(size.multiplyBy(-PAD)).round();
    const max = min.add(size.multiplyBy(1 + 2 * PAD)).round();
    centre = map.getCenter();
    zoom = map.getZoom();
    const w = max.x - min.x, h = max.y - min.y;
    lib.DomUtil.setPosition(canvas, min);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const k = 2 ** (zoom - maxZoom); // screen px per poster px
    const o = map.getPixelOrigin();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Poster px to canvas px.
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (-o.x - min.x), dpr * (-o.y - min.y));
    const px = (screen: number) => screen / k; // a width in screen px, in poster px
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Shallow water round the coast, then the land and its coast line, then land use, then buildings.
    const fill = (key: string, colour: string) => { if (surf[key]) { ctx.fillStyle = colour; ctx.fill(surf[key], 'evenodd'); } };
    fill('shallow', OPEN.shallow);
    ctx.fillStyle = OPEN.land; ctx.fill(land, 'evenodd');
    ctx.strokeStyle = OPEN.coast; ctx.lineWidth = px(Math.max(1, 1.6 * k)); ctx.stroke(land);
    fill('urban', OPEN.urban);
    fill('paved', OPEN.paved);
    fill('park', OPEN.park);
    fill('sand', OPEN.sand);
    if (surf.building && zoom >= 2.6) {
      ctx.globalAlpha = Math.min(1, (zoom - 2.6) / 0.6);
      ctx.fillStyle = OPEN.building; ctx.fill(surf.building);
      if (zoom >= 4) { ctx.strokeStyle = OPEN.buildingEdge; ctx.lineWidth = px(0.75); ctx.stroke(surf.building); }
      ctx.globalAlpha = 1;
    }

    // Rails: a thin line with ties, from mid zoom.
    if (zoom >= 2) {
      ctx.strokeStyle = OPEN.rail; ctx.lineWidth = px(1.2); ctx.stroke(rails);
      if (zoom >= 4) { ctx.setLineDash([px(1.2), px(6)]); ctx.lineWidth = px(4); ctx.lineCap = 'butt'; ctx.stroke(rails); ctx.setLineDash([]); ctx.lineCap = 'round'; }
    }

    // Roads: casings for every class first, then the fills, so junctions join cleanly.
    const shown = ROADS.filter((r) => zoom >= r.from && roads[r.key]);
    const width = (r: (typeof ROADS)[number]) => Math.min(26, Math.max(r.min, r.w * k));
    for (const r of shown) if ('casing' in r && r.casing && zoom >= r.from + 0.6) { ctx.strokeStyle = r.casing; ctx.lineWidth = px(width(r) + 1.6); ctx.stroke(roads[r.key]); }
    for (const r of shown) {
      ctx.globalAlpha = Math.min(1, (zoom - r.from) / 0.5 + (r.from <= 0 ? 1 : 0));
      ctx.strokeStyle = r.colour; ctx.lineWidth = px(width(r)); ctx.stroke(roads[r.key]);
    }
    ctx.globalAlpha = 1;

    // Districts: faint dashed borders far out, and a strong one around the district under the pointer.
    ctx.strokeStyle = OPEN.district;
    if (zoom < 3.5) {
      ctx.globalAlpha = 0.18; ctx.lineWidth = px(1); ctx.setLineDash([px(5), px(4)]);
      for (const d of districts) ctx.stroke(d.path);
      ctx.globalAlpha = 1;
    }
    if (hovered >= 0) {
      ctx.fillStyle = 'rgba(13,12,26,0.06)'; ctx.fill(districts[hovered].path, 'evenodd');
      ctx.lineWidth = px(2); ctx.setLineDash([px(8), px(6)]); ctx.stroke(districts[hovered].path);
    }
    ctx.setLineDash([]);

    // Labels and route shields, in screen space, most important first, never overlapping.
    ctx.setTransform(dpr, 0, 0, dpr, -min.x * dpr, -min.y * dpr); // layer px
    const taken: number[][] = [];
    const free = (x0: number, y0: number, x1: number, y1: number) => {
      for (const b of taken) if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false;
      taken.push([x0, y0, x1, y1]);
      return true;
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let current = '';
    for (const l of labels) {
      if (zoom < l.from || zoom >= l.to) continue;
      const x = l.x * k - o.x, y = l.y * k - o.y;
      if (x < min.x - 100 || x > max.x + 100 || y < min.y - 30 || y > max.y + 30) continue;
      if (current !== l.font) { ctx.font = l.font; current = l.font; }
      if (l.caps) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = l.rank === 0 ? '1.5px' : '1px';
      else (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
      const key = `${l.font}|${l.text}`;
      let tw = widths.get(key);
      if (tw === undefined) { tw = ctx.measureText(l.text).width + (l.caps ? l.text.length * (l.rank === 0 ? 1.5 : 1) : 0); widths.set(key, tw); }
      const hh = l.rank === 0 ? 10 : 8;
      if (!free(x - tw / 2 - 4, y - hh, x + tw / 2 + 4, y + hh)) continue;
      ctx.lineWidth = 3; ctx.strokeStyle = OPEN.halo; ctx.strokeText(l.text, x, y);
      ctx.fillStyle = l.ink; ctx.fillText(l.text, x, y);
    }
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
    if (zoom >= 2.2) {
      ctx.font = `800 10px ${font}`;
      for (const r of data.routes) {
        const x = r.x * k - o.x, y = r.y * k - o.y;
        if (x < min.x || x > max.x || y < min.y || y > max.y) continue;
        const tw = ctx.measureText(r.ref).width + 10;
        if (!free(x - tw / 2 - 2, y - 10, x + tw / 2 + 2, y + 10)) continue;
        ctx.fillStyle = r.kind === 'interstate' ? '#1f4fa8' : '#ffffff';
        ctx.strokeStyle = r.kind === 'interstate' ? '#ffffff' : '#1d2621';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(x - tw / 2, y - 8, tw, 16, 4); ctx.fill(); ctx.stroke();
        ctx.fillStyle = r.kind === 'interstate' ? '#ffffff' : '#1d2621';
        ctx.fillText(r.ref, x, y + 0.5);
      }
    }
  };

  /** While a zoom animates: one transform, as Leaflet's renderer does; the map redraws when it ends. */
  const follow = (c: Leaflet.LatLng, z: number) => {
    if (!on || !centre) return;
    const scale = map.getZoomScale(z, zoom);
    const viewHalf = map.getSize().multiplyBy(0.5 + PAD);
    const current = map.project(centre, z);
    const m = map as unknown as { _getNewPixelOrigin: (c: Leaflet.LatLng, z: number) => Leaflet.Point };
    const offset = viewHalf.multiplyBy(-scale).add(current).subtract(m._getNewPixelOrigin(c, z));
    lib.DomUtil.setTransform(canvas, offset, scale);
  };

  // The district under the pointer, from its poster px.
  const pick = (e: Leaflet.LeafletMouseEvent) => {
    const p = map.project(e.latlng, maxZoom);
    let found = -1;
    districts.forEach((d, i) => {
      if (found >= 0 || p.x < d.box[0] || p.x > d.box[2] || p.y < d.box[1] || p.y > d.box[3]) return;
      let n = 0;
      for (const r of d.rings) if (inside(p.x, p.y, r)) n++;
      if (n % 2) found = i;
    });
    if (found !== hovered) { hovered = found; map.getContainer().dataset.district = found >= 0 ? districts[found].name : ''; schedule(); }
  };
  const events = {
    viewreset: redraw,
    moveend: schedule,
    resize: schedule,
    zoom: () => follow(map.getCenter(), map.getZoom()),
    zoomanim: (e: Leaflet.ZoomAnimEvent) => follow(e.center, e.zoom),
    mousemove: pick,
    mouseout: () => { if (hovered >= 0) { hovered = -1; schedule(); } },
  };

  canvas = lib.DomUtil.create('canvas', 'vf-open leaflet-zoom-animated', pane);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.position = 'absolute';
  ctx = canvas.getContext('2d')!;
  canvas.hidden = true;

  // A theme change can swap the fonts: measure again.
  const mo = new MutationObserver(() => { labels = []; widths.clear(); schedule(); });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return {
    show() { if (on) return; on = true; canvas.hidden = false; map.on(events); redraw(); },
    hide() { if (!on) return; on = false; canvas.hidden = true; map.off(events); cancelAnimationFrame(frame); frame = 0; },
    /** For the verification scripts: how long the last full redraw took. */
    time() { const t = performance.now(); redraw(); return performance.now() - t; },
  };
}
