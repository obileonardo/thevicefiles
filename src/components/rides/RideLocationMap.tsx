// "Where to find it" / "Where to get it" on a vehicle or weapon page, as our live map (Chime, 2 Dec 2026: "embed our
// map to the location", as on the fit pages). The Leonida map (openMap.ts) opens on the spot with the pin in the
// middle; an area pin (the find names a place, not an exact spot) also gets a shaded ring for the area. Drag to move,
// pinch (or Ctrl + wheel) and + / - to zoom; the plain wheel keeps scrolling the page. Tapping the pin opens a card
// with the picture, the name, the place and how exact the pin is; "Recentre" brings the spot back. With no pin yet,
// the map shows all of Leonida and says so. Loads only when it comes into view (client:visible).
import { useEffect, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { createOpenMap, loadOpenShapes, OPEN } from '../map/openMap';
import { enableWheelZoom } from '../map/wheelZoom';

type Props = {
  name: string;
  kind: string; // "Vehicle" or "Weapon"
  place: string;
  x?: number | null;
  y?: number | null;
  accuracy?: string | null;
  img?: string | null;
  openMapUrl: string;
  fullMapHref: string;
  maxZoom?: number;
};

// The map's extent, in official-poster pixels (content/map.json).
const W = 5775, H = 7900;
// How wide an area pin's ring is, in poster pixels (about a neighbourhood).
const AREA_R = 260;

export default function RideLocationMap({ name, kind, place, x = null, y = null, accuracy = null, img = null, openMapUrl, fullMapHref, maxZoom = 5 }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const pinned = x !== null && y !== null;
  const exact = accuracy === 'exact' || accuracy === 'landmark';
  // The card opens once the map is up (rendering it on the server let the site's image fade-in change its picture first).
  const [card, setCard] = useState(false);
  const [ready, setReady] = useState(false);
  const how = accuracy === 'exact' ? 'Exact spot' : accuracy === 'landmark' ? 'At this landmark' : 'Somewhere in this area';
  const zoom = exact ? maxZoom - 1 : maxZoom - 1.6;

  const recentre = (animate = true) => {
    const m = map.current;
    if (!m || !pinned) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const c = m.unproject([x!, y!] as Leaflet.PointExpression, maxZoom);
    const narrow = m.getSize().x < 560;
    const target = narrow ? m.unproject(m.project(c, zoom).add([0, Math.round(m.getSize().y * 0.2)]), zoom) : c;
    m.flyTo(target, zoom, { animate: animate && !reduce, duration: 0.6 });
  };

  useEffect(() => {
    let gone = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (gone || !box.current) return;
      const m = L.map(box.current, { crs: L.CRS.Simple, zoomControl: false, attributionControl: false, zoomSnap: 0, zoomDelta: 0.5, scrollWheelZoom: false, minZoom: 0, maxZoom: maxZoom + 2, bounceAtZoomLimits: false, keyboard: true });
      map.current = m;
      enableWheelZoom(L, m, { pinchOnly: true });
      const ll = (px: number, py: number) => m.unproject([px, py] as Leaflet.PointExpression, maxZoom);
      m.setMaxBounds(L.latLngBounds(ll(-3000, -3000), ll(W + 3000, H + 3000)));
      if (pinned) {
        m.setView(ll(x!, y!), zoom, { animate: false });
        // A narrow map puts the card along the bottom: lift the spot into the free part above it.
        if (m.getSize().x < 560) m.panBy([0, Math.round(m.getSize().y * 0.2)], { animate: false });
        // Simple CRS: one map unit is 2^maxZoom poster pixels.
        if (!exact) L.circle(ll(x!, y!), { radius: AREA_R / 2 ** maxZoom, color: '#0d0c1a', weight: 2, dashArray: '6 6', fillColor: '#f976b0', fillOpacity: 0.16, interactive: false }).addTo(m);
        const icon = L.divIcon({ className: 'rlm-marker', html: '<button type="button" class="rlm-pin" aria-label="Show what is here"><svg width="34" height="42" viewBox="0 0 34 42" aria-hidden="true"><path d="M17 41C17 41 32 25.5 32 16A15 15 0 0 0 2 16C2 25.5 17 41 17 41Z" fill="#f976b0" stroke="#0d0c1a" stroke-width="2"/><circle cx="17" cy="16" r="6" fill="#0d0c1a"/></svg></button>', iconSize: [0, 0] });
        L.marker(ll(x!, y!), { icon, keyboard: false }).addTo(m).on('click', () => setCard((c) => !c));
        setCard(true);
      } else {
        m.fitBounds(L.latLngBounds(ll(400, 300), ll(W - 400, H - 300)), { animate: false });
      }
      const shapes = await loadOpenShapes(openMapUrl).catch(() => null);
      if (gone || !shapes) { setReady(true); return; }
      createOpenMap(L, m, shapes, { maxZoom }).show();
      setReady(true);
    })();
    return () => { gone = true; map.current?.remove(); map.current = null; };
  }, []);

  return (
    <div className="rlm" data-ready={ready ? '' : undefined}>
      <div ref={box} className="rlm-map" role="application" aria-label={pinned ? `Map of Leonida on ${place}, where the ${name} is. Drag to move, pinch or use the buttons to zoom.` : `Map of Leonida. The ${name} is not pinned yet.`} />
      <div className="rlm-ctl">
        <button type="button" className="rlm-btn" aria-label="Zoom in" onClick={() => map.current?.zoomIn(0.75)}>+</button>
        <button type="button" className="rlm-btn" aria-label="Zoom out" onClick={() => map.current?.zoomOut(0.75)}>−</button>
        {pinned && <button type="button" className="rlm-btn rlm-btn--txt" onClick={() => recentre()}>Recentre</button>}
      </div>
      <a className="rlm-full" href={fullMapHref}>Full map</a>

      {pinned && card && (
        <div className="rlm-card" role="dialog" aria-label={name}>
          <button type="button" className="rlm-x" aria-label="Close" onClick={() => setCard(false)}>×</button>
          {img && <img className="rlm-img" src={img} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />}
          <div className="rlm-txt">
            <p className="rlm-kicker">{kind}</p>
            <h3 className="rlm-title">{name}</h3>
            <p className="rlm-place">{place}</p>
            <p className="rlm-how"><i className={exact ? 'rlm-dot' : 'rlm-dot rlm-dot--area'} aria-hidden="true" />{how}</p>
          </div>
        </div>
      )}
      {!pinned && (
        <p className="rlm-note"><strong>Not on the map yet.</strong> {place}. The directions below say how to get there.</p>
      )}
      <p className="rlm-hint">{pinned ? 'Pinch or use + and − to zoom · tap the pin' : 'Pinch or use + and − to zoom'}</p>
      <style>{`
        .rlm { container-type: inline-size; position: relative; isolation: isolate; border-radius: var(--radius-m); overflow: hidden; border: var(--border-w) solid var(--border-1); background: ${OPEN.sea}; }
        .rlm-map { height: clamp(300px, 48vh, 460px); background: ${OPEN.sea}; outline-offset: -3px; }
        .rlm-map.leaflet-container { font: inherit; }
        .rlm-marker { background: none; border: 0; }
        .rlm-pin { position: absolute; left: 0; top: 0; translate: -50% -100%; display: block; width: 34px; height: 42px; padding: 0; border: 0; background: none; cursor: pointer; filter: drop-shadow(0 2px 4px rgb(0 0 0 / 0.4)); transition: scale 160ms; transform-origin: 50% 100%; }
        @media (hover: hover) and (pointer: fine) { .rlm-pin:hover { scale: 1.12; } }
        .rlm-pin svg { display: block; max-width: none; }
        .rlm-ctl { position: absolute; right: 10px; top: 10px; z-index: 500; display: flex; gap: 6px; }
        .rlm-btn { display: grid; place-items: center; min-width: 36px; height: 36px; padding: 0 10px; border-radius: 999px; background: rgb(13 12 26 / 0.82); color: #fff; font-size: 18px; font-weight: 700; }
        .rlm-btn--txt { font-size: 13px; }
        .rlm-btn:focus-visible, .rlm-x:focus-visible, .rlm-pin:focus-visible, .rlm-full:focus-visible { outline: 2px solid var(--accent-ink, #fff); outline-offset: 2px; }
        .rlm-full { position: absolute; left: 10px; top: 10px; z-index: 500; padding: 7px 12px; border-radius: 999px; background: rgb(13 12 26 / 0.82); color: #fff; font-size: 13px; font-weight: 600; text-decoration: none; }
        .rlm-hint { position: absolute; left: 10px; bottom: 8px; z-index: 400; margin: 0; padding: 3px 8px; border-radius: 6px; background: rgb(255 255 255 / 0.85); color: #1d2621; font-size: 11px; pointer-events: none; }
        .rlm-card { position: absolute; left: 10px; right: 10px; bottom: 36px; z-index: 600; display: flex; gap: 12px; align-items: center; padding: 10px 40px 10px 10px; border-radius: 14px; background: var(--surface-1); border: var(--border-w) solid var(--border-2); box-shadow: 0 16px 40px rgb(0 0 0 / 0.35); color: var(--text-1); }
        @container (min-width: 560px) { .rlm-card { left: auto; right: 10px; top: 56px; bottom: auto; width: 300px; flex-direction: column; align-items: stretch; padding: 10px; } .rlm-img { width: 100%; height: auto; aspect-ratio: 16 / 9; } }
        .rlm-x { position: absolute; right: 8px; top: 6px; z-index: 1; width: 32px; height: 32px; border-radius: 50%; font-size: 22px; line-height: 1; color: var(--text-2); background: var(--surface-1); }
        .rlm-img { flex: none; width: 84px; height: 64px; object-fit: cover; border-radius: 10px; background: var(--surface-2); }
        .rlm-txt { display: grid; gap: 2px; min-width: 0; }
        .rlm-kicker { margin: 0; font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--text-3); }
        .rlm-title { margin: 0; font-family: var(--font-display); font-variation-settings: var(--font-display-axes); font-weight: 900; font-size: 20px; line-height: 1.05; text-transform: uppercase; }
        .rlm-place { margin: 2px 0 0; font-size: 14px; font-weight: 600; }
        .rlm-how { display: flex; align-items: center; gap: 6px; margin: 2px 0 0; font-size: 12px; color: var(--text-2); }
        .rlm-dot { flex: none; width: 10px; height: 10px; border-radius: 50%; background: #f976b0; border: 2px solid #0d0c1a; }
        .rlm-dot--area { border-style: dashed; background: rgb(249 118 176 / 0.3); }
        .rlm-note { position: absolute; left: 50%; top: 50%; z-index: 600; translate: -50% -50%; width: min(86%, 360px); margin: 0; padding: 14px 16px; border-radius: 14px; background: var(--surface-1); border: var(--border-w) solid var(--border-2); box-shadow: 0 16px 40px rgb(0 0 0 / 0.3); color: var(--text-2); font-size: 14px; line-height: 1.45; text-align: center; }
        .rlm-note strong { display: block; color: var(--text-1); }
        @media (prefers-reduced-motion: reduce) { .rlm-pin { transition: none; } }
      `}</style>
    </div>
  );
}
