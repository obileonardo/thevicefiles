// "Where to buy" on a fit page, as a live map (Chime, 1 Dec 2026: "embed our actual map … so they don't need to click
// it"). The Leonida map (openMap.ts) with this fit's stores as numbered pins, numbered as the list under it. Drag to
// move, pinch (or Ctrl + wheel) and + / - to zoom; the plain wheel keeps scrolling the page. Tapping a pin opens a card
// with the store and every piece of this fit it sells (picture, number, name). Tapping a piece in Shop the look (the
// page sends `vf:fit-piece`) lights up the stores that sell it, fits them in view and shows the piece. A row of the
// store list (`vf:fit-store`) opens that store. Loads only when it comes into view (client:visible).
import { useEffect, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { createOpenMap, loadOpenShapes, OPEN } from '../map/openMap';
import { enableWheelZoom } from '../map/wheelZoom';

// note and href serve other pages that show stores (Lucia's hair: a line about the salon and a link to its looks).
export type FitStorePin = { n: number; name: string; kind: string; x: number; y: number; pieces: number[]; note?: string; href?: string; linkText?: string };
export type FitPiece = { n: number; name: string; img: string | null };
type Props = { stores: FitStorePin[]; pieces: FitPiece[]; openMapUrl: string; fullMapHref: string; maxZoom?: number; label?: string; allLabel?: string };

// A piece's colour is the bracket at the end of its name: "Horsebit Loafers (Brown Suede)" (2,386 of 2,891 pieces).
const splitName = (name: string) => {
  const m = name.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  return m ? { base: m[1], colour: m[2] } : { base: name, colour: null };
};
// A swatch for the colour's first word that names a colour ("Faded Black" → black); none when no word does.
const SWATCH: Record<string, string> = { black: '#111', white: '#f4f4f2', ivory: '#f3ecd9', cream: '#f1e6c8', gold: '#d4a93a', silver: '#c4c7cc', platinum: '#dfe1e3', steel: '#8a9099', grey: '#8d8d8d', gray: '#8d8d8d', charcoal: '#3a3a3c', red: '#c8312f', burgundy: '#6d1a2a', pink: '#f08bb3', purple: '#7d4bb3', blue: '#2f62c8', navy: '#1c2a52', indigo: '#33407a', green: '#2f8a4c', olive: '#6b6b2e', yellow: '#f0cf3a', orange: '#ef7d2b', brown: '#6b4528', tan: '#c19a6b', taupe: '#8b7d6b', beige: '#d9c7a5', khaki: '#b8a77a', camel: '#c19a5b', leopard: '#c08a3e', bronze: '#9a6a35', copper: '#b06a3b', teal: '#1f8a8a', turquoise: '#3bbfb7', lilac: '#c4a5dc', lavender: '#b9a7e0', mint: '#a7e0c4', coral: '#f07a63', rose: '#e8a1a8', maroon: '#5c1a1f', denim: '#3d5a87' };
const swatch = (colour: string | null) => {
  if (!colour) return null;
  for (const w of colour.toLowerCase().split(/[^a-z]+/)) if (SWATCH[w]) return SWATCH[w];
  return null;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export default function FitStoresMap({ stores, pieces, openMapUrl, fullMapHref, maxZoom = 5, label, allLabel = 'All stores' }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const markers = useRef<Leaflet.Marker[]>([]);
  const lib = useRef<typeof Leaflet | null>(null);
  const [store, setStore] = useState<number | null>(null); // index into stores
  const [piece, setPiece] = useState<number | null>(null); // piece number
  const [ready, setReady] = useState(false);
  const pieceBy = new Map(pieces.map((p) => [p.n, p]));
  const lit = piece !== null ? new Set(stores.flatMap((s, i) => (s.pieces.includes(piece) ? [i] : []))) : null;

  const toLatLng = (x: number, y: number) => map.current!.unproject([x, y] as Leaflet.PointExpression, maxZoom);
  // Frame these stores in the part of the map the card leaves free: the right 330 px on a wide map, the lower half on
  // a narrow one (where the card sits at the bottom).
  const frame = (idx: number[], animate = true, card = true) => {
    const L = lib.current, m = map.current;
    if (!L || !m || !idx.length) return;
    const wide = m.getSize().x >= 560; // the same width the card's container query switches at
    // 64 px at the top clears the Full map and zoom buttons.
    const tl = L.point(48, 64), br = card ? (wide ? L.point(48 + 330, 48) : L.point(48, 48 + m.getSize().y * 0.55)) : L.point(48, 48);
    const b = L.latLngBounds(idx.map((i) => toLatLng(stores[i].x, stores[i].y)));
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const opts = { paddingTopLeft: tl, paddingBottomRight: br, maxZoom: idx.length === 1 ? Math.max(m.getZoom(), maxZoom - 1) : maxZoom - 1, duration: reduce || !animate ? 0 : 0.6, animate: animate && !reduce };
    m.flyToBounds(idx.length === 1 ? L.latLngBounds([b.getCenter(), b.getCenter()]) : b, opts);
  };

  // Build the map once.
  useEffect(() => {
    let gone = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (gone || !box.current) return;
      lib.current = L;
      const m = L.map(box.current, { crs: L.CRS.Simple, zoomControl: false, attributionControl: false, zoomSnap: 0, zoomDelta: 0.5, scrollWheelZoom: false, minZoom: 0, maxZoom: maxZoom + 2, bounceAtZoomLimits: false, keyboard: true });
      map.current = m;
      enableWheelZoom(L, m, { pinchOnly: true });
      const all = stores.map((_, i) => i);
      m.fitBounds(L.latLngBounds(all.map((i) => toLatLng(stores[i].x, stores[i].y))), { paddingTopLeft: [48, 64], paddingBottomRight: [48, 48], maxZoom: maxZoom - 1, animate: false });
      m.setMaxBounds(L.latLngBounds(toLatLng(-3000, -3000), toLatLng(8775, 10900)));
      markers.current = stores.map((s, i) => {
        const icon = L.divIcon({ className: 'fsm-marker', html: `<button type="button" class="fsm-pin" aria-label="${s.n}. ${esc(s.name)}">${s.n}</button>`, iconSize: [0, 0] });
        const mk = L.marker(toLatLng(s.x, s.y), { icon, keyboard: false, riseOnHover: true }).addTo(m);
        mk.on('click', () => { setStore(i); setPiece(null); frame([i]); });
        return mk;
      });
      const shapes = await loadOpenShapes(openMapUrl).catch(() => null);
      if (gone || !shapes) { setReady(true); return; }
      createOpenMap(L, m, shapes, { maxZoom }).show();
      setReady(true);
    })();
    return () => { gone = true; map.current?.remove(); map.current = null; };
  }, []);

  // Pins follow the selection: the open store, the stores of the piece in focus, the rest dimmed.
  useEffect(() => {
    markers.current.forEach((mk, i) => {
      const el = mk.getElement()?.querySelector('.fsm-pin');
      el?.classList.toggle('is-on', store === i);
      el?.classList.toggle('is-lit', !!lit?.has(i));
      el?.classList.toggle('is-dim', !!lit && !lit.has(i));
      mk.setZIndexOffset(store === i ? 1000 : lit?.has(i) ? 500 : 0);
    });
  }, [store, piece]);

  // The page's lists drive the map.
  useEffect(() => {
    const onPiece = (e: Event) => {
      const n = (e as CustomEvent<number>).detail;
      setStore(null);
      setPiece(n);
      frame(stores.flatMap((s, i) => (s.pieces.includes(n) ? [i] : [])));
    };
    const onStore = (e: Event) => {
      const i = stores.findIndex((s) => s.n === (e as CustomEvent<number>).detail);
      if (i < 0) return;
      setPiece(null);
      setStore(i);
      frame([i]);
    };
    addEventListener('vf:fit-piece', onPiece);
    addEventListener('vf:fit-store', onStore);
    return () => { removeEventListener('vf:fit-piece', onPiece); removeEventListener('vf:fit-store', onStore); };
  }, []);

  const s = store !== null ? stores[store] : null;
  const p = piece !== null ? pieceBy.get(piece) : null;
  const named = (q: FitPiece | undefined, n: number) => {
    const { base, colour } = splitName(q?.name ?? `Piece ${n}`);
    const sw = swatch(colour);
    return <span className="fsm-name">{base}{colour && <small className="fsm-col">{sw && <i className="fsm-sw" style={{ background: sw }} aria-hidden="true" />}{colour}</small>}</span>;
  };
  const thumb = (q: FitPiece | undefined, size = 48) => (q?.img ? <img className="fsm-thumb" src={q.img} alt="" width={size} height={size} loading="lazy" decoding="async" /> : <span className="fsm-thumb" />);

  return (
    <div className="fsm" data-ready={ready ? '' : undefined}>
      <div ref={box} className="fsm-map" role="application" aria-label={`${label ?? `Map of the ${stores.length} stores that sell this fit's pieces.`} Drag to move, pinch or use the buttons to zoom.`} />
      <div className="fsm-ctl">
        <button type="button" className="fsm-btn" aria-label="Zoom in" onClick={() => map.current?.zoomIn(0.75)}>+</button>
        <button type="button" className="fsm-btn" aria-label="Zoom out" onClick={() => map.current?.zoomOut(0.75)}>−</button>
        <button type="button" className="fsm-btn fsm-btn--txt" onClick={() => { setStore(null); setPiece(null); frame(stores.map((_, i) => i), true, false); }}>{allLabel}</button>
      </div>
      <a className="fsm-full" href={fullMapHref}>Full map</a>

      {(s || p) && (
        <div className={s && !s.pieces.length ? 'fsm-card fsm-card--short' : 'fsm-card'} role="dialog" aria-label={s ? s.name : p!.name}>
          <button type="button" className="fsm-x" aria-label="Close" onClick={() => { setStore(null); setPiece(null); }}>×</button>
          {s && (
            <>
              <p className="fsm-kicker"><span className="fsm-num">{s.n}</span>{s.kind}</p>
              <h3 className="fsm-title">{s.name}</h3>
              {s.note ? <p className="fsm-sub">{s.note}</p> : <p className="fsm-sub">Sells {s.pieces.length} {s.pieces.length === 1 ? 'piece' : 'pieces'} of this fit</p>}
              {s.href && <a className="fsm-go" href={s.href} onClick={() => setStore(null)}>{s.linkText ?? 'See more'} <span aria-hidden="true">↓</span></a>}
              {s.pieces.length > 0 && <ul className="fsm-list" role="list">
                {s.pieces.map((n) => { const q = pieceBy.get(n); return (
                  <li key={n}><button type="button" className="fsm-row" onClick={() => { setStore(null); setPiece(n); frame(stores.flatMap((x, i) => (x.pieces.includes(n) ? [i] : []))); }}>
                    {thumb(q)}<span className="fsm-pn">{n}</span>{named(q, n)}
                  </button></li>
                ); })}
              </ul>}
            </>
          )}
          {p && (
            <>
              <div className="fsm-piece">{thumb(p, 72)}<div><p className="fsm-kicker"><span className="fsm-num">{p.n}</span>Piece</p><h3 className="fsm-title">{splitName(p.name).base}</h3>{(() => { const c = splitName(p.name).colour; const sw = swatch(c); return c ? <p className="fsm-col fsm-col--big">{sw && <i className="fsm-sw" style={{ background: sw }} aria-hidden="true" />}Colour: {c}</p> : null; })()}</div></div>
              <p className="fsm-sub">{lit && lit.size ? `Sold at ${lit.size} ${lit.size === 1 ? 'store' : 'stores'}, lit on the map` : 'No known store yet'}</p>
              <ul className="fsm-list" role="list">
                {stores.flatMap((x, i) => (lit?.has(i) ? [{ x, i }] : [])).map(({ x, i }) => (
                  <li key={x.n}><button type="button" className="fsm-row" onClick={() => { setPiece(null); setStore(i); frame([i]); }}>
                    <span className="fsm-pin fsm-pin--row">{x.n}</span><span className="fsm-name">{x.name}<small>{x.kind}</small></span>
                  </button></li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <p className="fsm-hint">Pinch or use + and − to zoom · tap a pin</p>
      <style>{`
        .fsm { container-type: inline-size; position: relative; isolation: isolate; margin-top: var(--space-4); border-radius: var(--radius-m); overflow: hidden; border: var(--border-w) solid var(--border-1); background: ${OPEN.sea}; }
        .fsm-map { height: clamp(320px, 52vh, 520px); background: ${OPEN.sea}; outline-offset: -3px; }
        .fsm-map.leaflet-container { font: inherit; }
        .fsm-marker { background: none; border: 0; }
        .fsm-pin { position: absolute; left: 0; top: 0; translate: -50% -50%; display: grid; place-items: center; min-width: 28px; height: 28px; padding: 0 6px; border-radius: 999px; background: var(--accent, #f976b0); color: var(--on-accent, #0d0c1a); font-size: 12px; font-weight: 800; border: 2px solid #fff; box-shadow: 0 2px 8px rgb(0 0 0 / 0.35); cursor: pointer; transition: scale 160ms, opacity 160ms; }
        .fsm-pin.is-on, .fsm-pin.is-lit { scale: 1.25; background: #0d0c1a; color: #fff; }
        .fsm-pin.is-dim { opacity: 0.35; }
        .fsm-pin--row { position: static; translate: none; flex: none; box-shadow: none; border-width: 0; cursor: inherit; }
        .fsm-ctl { position: absolute; right: 10px; top: 10px; z-index: 500; display: flex; gap: 6px; }
        .fsm-btn { display: grid; place-items: center; min-width: 36px; height: 36px; padding: 0 10px; border-radius: 999px; background: rgb(13 12 26 / 0.82); color: #fff; font-size: 18px; font-weight: 700; }
        .fsm-btn--txt { font-size: 13px; }
        .fsm-btn:focus-visible, .fsm-row:focus-visible, .fsm-x:focus-visible, .fsm-pin:focus-visible { outline: 2px solid var(--accent-ink, #fff); outline-offset: 2px; }
        .fsm-full { position: absolute; left: 10px; top: 10px; z-index: 500; padding: 7px 12px; border-radius: 999px; background: rgb(13 12 26 / 0.82); color: #fff; font-size: 13px; font-weight: 600; text-decoration: none; }
        .fsm-hint { position: absolute; left: 10px; bottom: 8px; z-index: 400; margin: 0; padding: 3px 8px; border-radius: 6px; background: rgb(255 255 255 / 0.85); color: #1d2621; font-size: 11px; pointer-events: none; }
        .fsm-card { position: absolute; left: 10px; right: 10px; bottom: 10px; z-index: 600; max-height: 62%; overflow: auto; padding: 14px 14px 10px; border-radius: 14px; background: var(--surface-1); border: var(--border-w) solid var(--border-2); box-shadow: 0 16px 40px rgb(0 0 0 / 0.35); color: var(--text-1); }
        @container (min-width: 560px) { .fsm-card { left: auto; width: 320px; top: 56px; bottom: 10px; max-height: none; } .fsm-card--short { bottom: auto; } }
        .fsm-x { position: absolute; right: 8px; top: 6px; width: 32px; height: 32px; border-radius: 50%; font-size: 22px; line-height: 1; color: var(--text-2); }
        .fsm-kicker { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 12px; color: var(--text-3); text-transform: uppercase; letter-spacing: 0.08em; }
        .fsm-num { display: grid; place-items: center; min-width: 22px; height: 22px; padding: 0 5px; border-radius: 999px; background: var(--accent, #f976b0); color: var(--on-accent, #0d0c1a); font-size: 11px; font-weight: 800; letter-spacing: 0; }
        .fsm-title { margin: 6px 32px 0 0; font-family: var(--font-display); font-variation-settings: var(--font-display-axes); font-weight: 900; font-size: 20px; line-height: 1.05; text-transform: uppercase; }
        .fsm-sub { margin: 4px 0 8px; font-size: 13px; color: var(--text-2); }
        .fsm-go { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 14px; border-radius: 999px; background: var(--accent, #f976b0); color: var(--on-accent, #0d0c1a); font-size: 14px; font-weight: 700; text-decoration: none; }
        .fsm-go:focus-visible { outline: 2px solid var(--accent-ink, #fff); outline-offset: 2px; }
        .fsm-list { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
        .fsm-row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 6px; border-radius: 10px; text-align: left; color: var(--text-1); font-size: 14px; }
        @media (hover: hover) and (pointer: fine) { .fsm-row:hover { background: var(--surface-2); } }
        .fsm-thumb { flex: none; width: 48px; height: 48px; border-radius: 8px; object-fit: contain; background: var(--surface-2); }
        .fsm-piece { display: flex; gap: 12px; align-items: center; }
        .fsm-piece .fsm-thumb { width: 72px; height: 72px; }
        .fsm-pn { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--surface-2); font-size: 11px; font-weight: 800; }
        .fsm-name { display: grid; min-width: 0; font-weight: 600; }
        .fsm-name small { font-weight: 400; font-size: 12px; color: var(--text-3); }
        .fsm-col { display: flex; align-items: center; gap: 6px; }
        .fsm-col--big { margin: 4px 0 0; font-size: 13px; color: var(--text-2); }
        .fsm-sw { flex: none; width: 12px; height: 12px; border-radius: 50%; border: 1px solid rgb(127 127 127 / 0.5); }
      `}</style>
    </div>
  );
}
