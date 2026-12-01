// Pinch and wheel zoom that follows the fingers (Chime, 1 Dec 2026: "I'm pinching to zoom out, and none of them is
// zooming"). A trackpad pinch reaches the page as many small wheel events with ctrlKey (Chrome, Edge, Arc, Firefox)
// or as gesture events (Safari). Leaflet's own wheel zoom animates each step for 250 ms and drops every event that
// comes in meanwhile, so a pinch of 20 small steps moved the zoom by 0.005. Here every event adds to a target zoom
// around the pointer, and each animation frame moves the map toward it the way Leaflet's own touch pinch does
// (_move with pinch: tiles scale, pins and canvases follow, nothing is redrawn until the gesture ends). When the
// events stop, one short animated zoom settles the map and the usual move and zoom end events fire.
import type * as Leaflet from 'leaflet';

type Internal = Leaflet.Map & {
  _stop: () => void;
  _moveStart: (zoomChanged: boolean, noMoveStart: boolean) => void;
  _move: (center: Leaflet.LatLng, zoom: number, data?: { pinch?: boolean; round?: boolean }) => void;
  _animateZoom: (center: Leaflet.LatLng, zoom: number, startAnim: boolean, noUpdate?: boolean) => void;
  _resetView: (center: Leaflet.LatLng, zoom: number) => void;
  _limitZoom: (zoom: number) => number;
};

/** `pinchOnly`: a map inside a page (the fit page's Where to buy) zooms on a pinch or Ctrl + wheel only, so the plain
 * wheel keeps scrolling the page. */
export function enableWheelZoom(lib: typeof Leaflet, map: Leaflet.Map, opts: { pinchOnly?: boolean } = {}) {
  const m = map as Internal;
  const box = map.getContainer();
  let active = false;
  let target = 0;
  let anchor = lib.point(0, 0); // the pointer, in container px
  let frame = 0;
  let idle = 0;
  let gestureStart = 1; // Safari: the zoom at gesturestart
  let gestureZoom = 0;

  const clamp = (z: number) => Math.min(map.getMaxZoom(), Math.max(map.getMinZoom(), z));
  // The centre that keeps the point under the pointer still at zoom z (Leaflet's setZoomAround, from the live view).
  const centreFor = (z: number) => {
    const scale = map.getZoomScale(z, map.getZoom());
    const half = map.getSize().divideBy(2);
    return map.containerPointToLatLng(half.add(anchor.subtract(half).multiplyBy(1 - 1 / scale)));
  };
  const step = () => {
    frame = 0;
    const z = map.getZoom();
    const next = Math.abs(target - z) < 0.002 ? target : z + (target - z) * 0.45;
    m._move(centreFor(next), next, { pinch: true, round: false });
    if (next !== target) frame = requestAnimationFrame(step);
  };
  const begin = (at: { x: number; y: number }) => {
    const r = box.getBoundingClientRect();
    anchor = lib.point(at.x - r.left, at.y - r.top);
    if (active) return;
    active = true;
    m._stop();
    m._moveStart(true, false);
    target = map.getZoom();
  };
  const end = () => {
    if (!active) return;
    cancelAnimationFrame(frame); frame = 0;
    active = false;
    const z = m._limitZoom(target);
    const c = centreFor(z);
    if (map.options.zoomAnimation) m._animateZoom(c, z, true, false); else m._resetView(c, z);
  };
  const nudge = (dz: number, at: { x: number; y: number }) => {
    begin(at);
    target = clamp(target + dz);
    if (!frame) frame = requestAnimationFrame(step);
    clearTimeout(idle);
    idle = window.setTimeout(end, 140);
  };

  box.addEventListener('wheel', (e) => {
    if ((e.target as HTMLElement).closest('.leaflet-control, .gb-pop, [data-no-map-wheel]')) return;
    if (opts.pinchOnly && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    // Lines and pages (some mice) to pixels.
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * box.clientHeight : e.deltaY;
    // A pinch sends small deltas: make it follow the fingers. A wheel notch (about 100 px) is about half a level.
    const dz = e.ctrlKey ? -px * 0.012 : -Math.sign(px) * Math.min(Math.abs(px), 240) * 0.0045;
    nudge(dz, { x: e.clientX, y: e.clientY });
  }, { passive: false });

  // Safari's trackpad pinch: gesture events carry the scale since the gesture began.
  type GestureEvent = UIEvent & { scale: number; clientX: number; clientY: number };
  box.addEventListener('gesturestart', (e) => { e.preventDefault(); gestureStart = 1; gestureZoom = map.getZoom(); const g = e as GestureEvent; begin({ x: g.clientX, y: g.clientY }); }, { passive: false } as AddEventListenerOptions);
  box.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    const g = e as GestureEvent;
    const want = clamp(gestureZoom + Math.log2(g.scale / gestureStart));
    nudge(want - target, { x: g.clientX, y: g.clientY });
  }, { passive: false } as AddEventListenerOptions);
  box.addEventListener('gestureend', (e) => { e.preventDefault(); }, { passive: false } as AddEventListenerOptions);
}
