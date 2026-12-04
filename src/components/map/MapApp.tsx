// The map screen, round 2 (owner decision Q4 A; spec: the round-2 board's analysis/direction-map-r2.md).
// Desktop: the map fills the screen and everything floats over it. Felt's Legend | List panel on the left, headed by
//   Jeff christy C12's HUD (region title, objective chip, the Found checklist); the find detail as Jeff christy C08's
//   frosted panel on the right; C12's hint row along the bottom (filters, 2D | 3D, layers, zoom, credit, fit, zoom).
// Phone: Corner's clean full-bleed map with round corner buttons, a pills row and an edge-to-edge category rail over
//   the bar (list toggle and search); a tapped pin brings Hypelist's card carousel; Tide Guide's glass menus and hint.
// Every find opens from the list, so the screen works before any pin is placed. Styles: ./map.css.
import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { MapCanvas, type MapApi } from './MapCanvas';
import type { Map3DApi } from './three/Map3D';
import { useFound } from './found';
import { readUrl, writeUrl, type MapView } from './url';
import { describeSearch, searchRank, setSearchCorpus } from './search';
import { Sheet, type SnapPoint } from './Sheet';
import { DrawerContent, SheetContent } from './FindDetail';
import { BasemapMenu, FilterMenu, menuAt, type MenuAt } from './Menus';
import { Button, Icon, Tabs, Verification } from './ui';
import { Blip } from './blip';
import { RollNumber, listFlip, usePresence } from './motion';
import { activeFilterCount, defaultFilters, findUrl, hasSavedFilters, loadFilters, passes, saveFilters, showArt, warmDates, type Filters, type MapCategory, type MapCollectible, type MapFind, type MapLayer, type MapMeta, type MapRegion } from './types';
import { onChapterChange, readChapter, type ChapterSetting } from '../../lib/chapter';
import { onAsChange, readAs, writeAs, AS_NAMES, type PlayAs } from '../../lib/character';
import { groupLayers, layerColour, useFoundCollectibles } from './groups';
import { writeFound } from '../../lib/found-store';
import { correctionLink, submitFindLink } from '../../lib/issues';
import './map.css';

// The 3D view (docs/MAP-3D.md) and Three.js load only when the visitor opens 3D: a separate chunk.
const Map3D = lazy(() => import('./three/Map3D'));

type Props = { finds: MapFind[]; categories: MapCategory[]; regions: MapRegion[]; meta: MapMeta; layers: MapLayer[]; collectiblesUrl: string; ownMapUrl?: string };
type View = { basemap: 'own' | 'official' | 'muted'; grid: boolean; layers: string[] };
type Sort = 'newest' | 'az';
// The Leonida basemap first (Chime, 1 Dec 2026: the open map in our style; the poster stays in the basemap menu).
const defaultView: View = { basemap: 'own', grid: false, layers: [] }; // GTA Base: no grid over the map
type Toast = { id: number; icon: 'hand' | 'link' | 'check'; text: string; persist?: boolean; action?: { label: string; run: () => void } } | null;

const PHONE = '(max-width: 767px)';
const VIEW_STORE = 'vf-map-view-7'; // -7: no collectible layer on at first; -6 the Leonida map by default; -5 the poster
// Words for the sidebar search: lower case, no accents.
const norm = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const RESULTS = 8; // the search dropdown's rows (GTA Base shows a few, then "N more, type a bit more")
const HINT_STORE = 'vf-map-hint-2'; // -2: the hint about the map starting clear
const NONE_SHOWN = '__none'; // the Legend's "None": a type list no find matches
// Find types the Legend shows as groups of their own, after Finds, and their group names.
const RIDE_TYPES = ['vehicle', 'weapon'];
const RIDE_LABEL: Record<string, string> = { vehicle: 'Vehicles', weapon: 'Weapons' };
const readJson = <T,>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v ? { ...fallback, ...JSON.parse(v) } : fallback; } catch { return fallback; } };
const writeJson = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage blocked: lasts for this page only */ } };
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const headerBottom = () => (typeof document !== 'undefined' ? document.querySelector('.island')?.getBoundingClientRect().bottom ?? 56 : 56);
// The floating panels' widths (tokens --map-panel-w and --map-detail-w), for fitting and centring the map between them.
const panelW = () => Math.min(400, Math.max(320, innerWidth * 0.185));
const detailW = () => Math.min(400, Math.max(320, innerWidth * 0.21));

/** GTA Base's show/hide eye, drawn here (24 box, the icon set's stroke). */
const Eye = ({ off = false }: { off?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.75 12S6.25 5.75 12 5.75 21.25 12 21.25 12 17.75 18.25 12 18.25 2.75 12 2.75 12z" />
    {off ? <path d="M4 4l16 16" /> : <circle cx="12" cy="12" r="3" />}
  </svg>
);

function Media({ find, chapter }: { find: MapFind; chapter: ChapterSetting }) {
  return (
    <span className="media" aria-hidden="true">
      {showArt(find, chapter) ? <img src={find.still!} alt="" loading="lazy" decoding="async" /> : <span className="media__glow"><span className="media__kind">{find.categoryLabel}</span></span>}
    </span>
  );
}

/**
 * A List row (Sweatpals): still, kicker, two-line title, region; the Found check sits where Sweatpals puts its star.
 * Memoised with stable handlers, so opening a find or hovering a pin re-renders two rows, not the whole list.
 */
const Row = memo(function Row({ find, selected, lit, found, chapter, onOpen, onHover, onFound }: { find: MapFind; selected: boolean; lit: boolean; found: boolean; chapter: ChapterSetting; onOpen: (f: MapFind, el: HTMLElement) => void; onHover: (slug: string | null) => void; onFound: (slug: string) => void }) {
  return (
    <li className={`frow-item${lit ? ' is-lit' : ''}`} data-key={find.slug}>
      <a
        className="frow"
        href={findUrl(find.slug)}
        aria-current={selected ? 'true' : undefined}
        data-slug={find.slug}
        onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onOpen(find, e.currentTarget); }}
        onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(find.slug)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && onHover(null)}
      >
        <Media find={find} chapter={chapter} />
        <span className="frow__text">
          <span className="frow__kicker"><Blip category={find.category} size={20} />{find.categoryLabel}</span>
          <span className="frow__title">{find.title}</span>
          <span className="frow__meta">{find.regionLabel}{find.pin ? ' · on the map' : ''}</span>
        </span>
      </a>
      <button type="button" className="frow__found" aria-pressed={found} aria-label={found ? `Found: ${find.title}. Mark as not found` : `Mark ${find.title} as found`} title={found ? 'Found' : 'Mark as found'} onClick={() => onFound(find.slug)}>
        <Icon name="check" size={18} stroke={2} />
      </button>
    </li>
  );
});

/** A collectible's card: our label, its number against the source's total, any reading note, and the credit. */
function CollectibleCard({ item, layer, onClose, found, onFound }: { item: MapCollectible; layer: MapLayer | undefined; onClose: () => void; found: boolean; onFound: () => void }) {
  return (
    <div className="ccard" role="dialog" aria-labelledby={`cc-${item.id}`}>
      <span className="ccard__kicker"><Blip category={item.layer} size={20} colour={layerColour(item.layer)} />{layer?.label ?? item.layer}</span>
      <h2 className="ccard__title" id={`cc-${item.id}`}>{item.label}</h2>
      {layer?.source === 'Game Checklists' && <span className="ccard__line tabular">{item.number !== null ? `Number ${item.number} of ${layer.total} in their checklist` : 'Checklist number not readable'}</span>}
      {item.note && <span className="ccard__note">{item.note}</span>}
      <button type="button" className={`ccard__found${found ? ' is-on' : ''}`} aria-pressed={found} onClick={onFound}>
        <Icon name="check" size={16} />{found ? 'Found' : 'Mark as found'}
      </button>
      {item.url && (
        <a className="ccard__credit" href={item.url} target="_blank" rel="noopener noreferrer">
          Location: Game Checklists<Icon name="arrow-up-right" size={16} />
        </a>
      )}
      <Button variant="ghost" size="m" icon="close" iconOnly label="Close" className="ccard__close" onClick={onClose} />
    </div>
  );
}

export default function MapApp({ finds, categories, regions, meta, layers, collectiblesUrl, ownMapUrl }: Props) {
  setSearchCorpus(finds); // search.ts: words that match no find are left out of a question
  const [phone, setPhone] = useState(false);
  const [filters, setFiltersState] = useState<Filters>(defaultFilters);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('newest');
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null); // phone: the pin whose card shows in the carousel
  const [hovered, setHovered] = useState<string | null>(null); // a list row under the pointer: its pin rises
  const [pinHover, setPinHover] = useState<string | null>(null); // a pin under the pointer: its row lights up
  const pinnedTotal = useMemo(() => finds.filter((f) => f.pin).length, [finds]);
  const [tab, setTab] = useState('legend'); // the GTA Base-style legend first: every layer is on the map from the start
  const [menu, setMenu] = useState<'filters' | 'basemap' | 'sort' | null>(null);
  const [menuPos, setMenuPos] = useState<MenuAt | null>(null);
  const menuOpener = useRef<HTMLElement | null>(null);
  const [view, setView] = useState<View>(defaultView);
  const [picked, setPicked] = useState<string | null>(null); // the open collectible
  const [collectibles, setCollectibles] = useState<MapCollectible[]>([]); // fetched once, when a layer is first turned on
  // Where to buy one fit (/map?fit=<id>, from the fit page): only its stores, numbered as on the fit page.
  const [fitFocus, setFitFocus] = useState<{ id: string; name: string; stores: string[] } | null>(null);
  const collectiblesState = useRef<'idle' | 'loading' | 'ready'>('idle');
  const [listSnap, setListSnap] = useState('closed');
  const [findSnap, setFindSnap] = useState('closed');
  const [toast, setToast] = useState<Toast>(null);
  const [instant, setInstant] = useState(false);
  const [, setTick] = useState(0);
  const [mode, setMode] = useState<MapView>('2d'); // 2D or 3D (?view=3d)
  const [start3d, setStart3d] = useState<{ x: number; y: number; zoom: number } | null>(null);
  const [open3dInstant, setOpen3dInstant] = useState(false); // opened from the keyboard: no tilt-in animation
  const [chapter, setChapter] = useState<ChapterSetting>('none');
  // Jason mode or Lucia mode (src/lib/character.ts): pins, the list and the counts leave out the other one's finds.
  // A link straight to one of them still opens it.
  const [playingAs, setPlayingAs] = useState<PlayAs | null>(null);
  const [onlyInView, setOnlyInView] = useState(false);
  const [inView, setInView] = useState<Set<string> | null>(null);
  const { found, toggle: toggleFound, merge: mergeFound } = useFound();
  const { found: cFound, toggle: toggleCFound, clear: clearCFound } = useFoundCollectibles();
  const groups = useMemo(() => groupLayers(layers), [layers]);
  const [closedGroups, setClosedGroups] = useState<Set<string>>(() => new Set());
  const [openRows, setOpenRows] = useState<Set<string>>(() => new Set()); // layer rows opened into their item list
  const [panelOpen, setPanelOpen] = useState(true); // GTA Base's sidebar folds away with its edge button
  const popRef = useRef<HTMLDivElement>(null); // the on-map card of the picked collectible
  const ringRef = useRef<HTMLSpanElement>(null); // the pulsing ring on the picked pin
  const xyRef = useRef<HTMLSpanElement>(null); // the pointer's X / Y readout
  const pendingC = useRef<string | null>(null); // ?c=<collectible id> from a shared link, opened once the pins load

  const api = useRef<MapApi>(null);
  const api3 = useRef<Map3DApi>(null);
  const mapApi = (): MapApi | null => (mode === '3d' ? api3.current : api.current);
  const opener = useRef<HTMLElement | null>(null);
  const keyboard = useRef(false);
  const drawerRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const zoomRef = useRef<HTMLSpanElement>(null);
  const scaleRef = useRef<HTMLSpanElement>(null);
  const toastTimer = useRef(0);

  // Platform, saved filters and view, the deep link, the chapter setting. After hydration so the static HTML matches.
  useEffect(() => {
    const mq = matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener('change', on);
    // A link with ?q, ?category or ?region shows exactly that view (from the defaults, so spoilers stay hidden);
    // otherwise the filters saved on this device apply (url.ts). ?layer turns those collectible layers on.
    const known = new Set(layers.map((l) => l.id));
    const url = readUrl({ categories: new Set(categories.map((c) => c.id)), regions: new Set(regions.map((r) => r.id)), finds: new Set(finds.map((f) => f.slug)), layers: known });
    // Everything starts hidden (Chime, 1 Dec 2026: "everything just showing at once is overwhelming"): on a first
    // visit no find type and no collectible layer is on; the visitor turns on what they want, and this device keeps
    // that choice. A link to one find shows its type.
    const linked = url.find ? finds.find((f) => f.slug === url.find) : undefined;
    if (url.hasFilters) { setFiltersState({ ...defaultFilters, categories: url.categories, region: url.region }); setSearch(url.q); }
    else if (hasSavedFilters()) setFiltersState(loadFilters());
    else setFiltersState({ ...defaultFilters, categories: linked ? [linked.category] : [NONE_SHOWN] });
    const v = readJson(VIEW_STORE, { ...defaultView, layers: [] });
    const saved = Array.isArray(v.layers) ? v.layers.filter((id) => known.has(id)) : [];
    setView({ ...v, layers: url.hasLayers ? url.layers : saved });
    if (url.find) { setSelected(url.find); setFindSnap('full'); }
    if (url.view === '3d') setMode('3d');
    pendingC.current = new URLSearchParams(location.search).get('c');
    const fitId = new URLSearchParams(location.search).get('fit');
    if (fitId && /^\d+$/.test(fitId)) {
      fetch(`/fit-stores/${fitId}.json`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.stores?.length) setFitFocus(d); }).catch(() => {});
    }
    setChapter(readChapter());
    onChapterChange(setChapter);
    setPlayingAs(readAs());
    onAsChange(setPlayingAs);
    const kd = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') keyboard.current = true;
      // "/" focuses the search (no animation: a keyboard action).
      if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea, [contenteditable]')) { e.preventDefault(); searchRef.current?.focus(); }
    };
    const pd = () => { keyboard.current = false; };
    addEventListener('keydown', kd, true);
    addEventListener('pointerdown', pd, true);
    return () => { mq.removeEventListener('change', on); removeEventListener('keydown', kd, true); removeEventListener('pointerdown', pd, true); };
  }, []);

  const setFilters = (f: Filters) => {
    flip.capture(listRef.current);
    // Every type on is the same as no type filter.
    const all = categories.every((c) => f.categories.includes(c.id));
    const next = all ? { ...f, categories: [] } : f;
    setFiltersState(next);
    saveFilters(next);
  };
  const setSearchFlip = (q: string) => { flip.capture(listRef.current); setSearch(q); };
  const setViewSaved = (v: View) => { setView(v); writeJson(VIEW_STORE, v); };
  const setLayersOn = (ids: string[]) => {
    setViewSaved({ ...view, layers: ids });
    if (pickedItem && !ids.includes(pickedItem.layer)) setPicked(null);
  };
  useEffect(() => {
    if ((!view.layers.length && !search.trim() && !fitFocus) || collectiblesState.current !== 'idle') return;
    collectiblesState.current = 'loading';
    fetch(collectiblesUrl)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<MapCollectible[]>; })
      .then((items) => { collectiblesState.current = 'ready'; setCollectibles(items); })
      .catch(() => { collectiblesState.current = 'idle'; showToast({ id: Date.now(), icon: 'hand', text: 'Collectibles did not load. Turn the layer off and on to try again.' }, 5000); });
  }, [view.layers.length, !!search.trim(), !!fitFocus]);
  const shownCollectibles = useMemo(() => {
    if (fitFocus) {
      const byId = new Map(collectibles.map((c) => [c.id, c]));
      return fitFocus.stores.flatMap((id, i) => { const c = byId.get(`fit-stores-${id}`); return c ? [{ ...c, number: i + 1 }] : []; });
    }
    return collectibles.filter((c) => view.layers.includes(c.layer) && !(filters.hideFound && cFound.has(c.id)));
  }, [collectibles, view.layers, filters.hideFound, cFound, fitFocus]);
  // Open on the fit's stores once they are known and loaded.
  const fitFramed = useRef(false);
  useEffect(() => {
    if (!fitFocus || fitFramed.current || !shownCollectibles.length) return;
    fitFramed.current = true;
    requestAnimationFrame(() => api.current?.fitPoints?.(shownCollectibles, fitPadding));
  }, [fitFocus, shownCollectibles]);
  const closeFitFocus = () => {
    setFitFocus(null);
    const u = new URL(location.href); u.searchParams.delete('fit'); history.replaceState(history.state, '', u);
  };
  // Found per layer, for the legend's "found x of y" (GTA Base).
  const layerFound = useMemo(() => { const m = new Map<string, number>(); for (const c of collectibles) if (cFound.has(c.id)) m.set(c.layer, (m.get(c.layer) ?? 0) + 1); return m; }, [collectibles, cFound]);
  const pickedItem = picked ? collectibles.find((c) => c.id === picked) ?? null : null;
  const closePicked = () => { setPicked(null); const back = opener.current; if (back?.isConnected) back.focus({ preventScroll: true }); };
  // Each layer's items in checklist order, for the legend's item lists and the card's previous / next (GTA Base).
  const itemsByLayer = useMemo(() => {
    const m = new Map<string, MapCollectible[]>();
    for (const c of collectibles) { const l = m.get(c.layer); if (l) l.push(c); else m.set(c.layer, [c]); }
    for (const l of m.values()) l.sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.label.localeCompare(b.label));
    return m;
  }, [collectibles]);
  /** Open a collectible from the legend, the card's arrows or a link: its layer turns on and the map flies to it. */
  const pickItem = (c: MapCollectible, instant = false) => {
    if (!view.layers.includes(c.layer)) setViewSaved({ ...view, layers: [...view.layers, c.layer] });
    if (selected) { setSelected(null); setFindSnap('closed'); }
    setPreview(null);
    setPicked(c.id);
    // Land the pin in the free part of the map, low enough that its card fits above it.
    api.current?.flyToPoint?.(c.x, c.y, phone ? { instant, zoomIn: true, offsetY: 120 } : { instant, zoomIn: true, offsetX: panelOpen ? -panelW() / 2 : 0, offsetY: -150 });
  };
  // A shared ?c= link: open that collectible once the pins have loaded.
  useEffect(() => {
    const id = pendingC.current;
    if (!id || !collectibles.length) return;
    pendingC.current = null;
    const c = collectibles.find((x) => x.id === id);
    if (c && !view.layers.includes(c.layer)) setLayersOnRef.current([...view.layers, c.layer]); // a shared collectible shows its layer
    if (c) requestAnimationFrame(() => pickItem(c, true));
  }, [collectibles]);
  // ?c= follows the open collectible, so the address bar can be shared as it is.
  useEffect(() => {
    if (!urlReady.current) return;
    const u = new URL(location.href);
    if (picked) u.searchParams.set('c', picked); else u.searchParams.delete('c');
    if (u.href !== location.href) history.replaceState(history.state, '', u);
  }, [picked]);
  // The card and the ring sit on the picked pin and follow it as the map moves (written straight to the page).
  const placePop = () => {
    const item = pickedItem;
    const pop = popRef.current, ring = ringRef.current;
    if (!item || !pop || !ring) return;
    const p = api.current?.pointAt(item.x, item.y);
    if (!p) return;
    const w = innerWidth;
    const half = 170;
    const left = Math.min(Math.max(p.x, (panelOpen ? panelW() : 0) + half + 12), w - half - 12);
    const below = p.y < 300; // near the top: the card opens under the pin instead
    pop.style.transform = `translate(${Math.round(left - half)}px, ${Math.round(below ? p.y + 18 : p.y - 30)}px) translateY(${below ? '0' : '-100%'})`;
    if (below) pop.dataset.below = ''; else delete pop.dataset.below;
    ring.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y - 10)}px)`;
  };
  useLayoutEffect(() => { placePop(); });
  const resetFilters = () => { setFilters(defaultFilters); setSearch(''); };
  const toggleFoundFlip = (slug: string) => { if (filters.hideFound) flip.capture(listRef.current); toggleFound(slug); };

  const visible = useMemo(() => {
    const list = finds.filter((f) => passes(f, filters, search, null, found, chapter, playingAs));
    const rank = search.trim() ? new Map(list.map((f) => [f.slug, searchRank(f, search)])) : null;
    const byNew = (a: MapFind, b: MapFind) => (b.added ?? '').localeCompare(a.added ?? '');
    const sorted = [...list].sort((x, y) =>
      (rank ? rank.get(y.slug)! - rank.get(x.slug)! : 0) // best matches first (search.ts)
      || (sort === 'az' ? x.title.localeCompare(y.title) : byNew(x, y)));
    return sorted;
  }, [finds, filters, search, found, chapter, playingAs, sort]);
  const pinned = useMemo(() => visible.filter((f) => f.pin), [visible]);
  const listed = useMemo(() => (onlyInView && inView ? visible.filter((f) => f.pin && inView.has(f.slug)) : visible), [visible, onlyInView, inView]);
  const current = selected ? finds.find((f) => f.slug === selected) ?? null : null;
  const lastFind = useRef<MapFind | null>(null);
  if (current) lastFind.current = current;
  const previewFind = preview ? finds.find((f) => f.slug === preview) ?? null : null;
  // Exits: each surface stays mounted while it leaves the way it came in, at 60 to 75% of its entrance
  // (map.css: [data-state='closing']), and reverses from where it is if it is opened again.
  const drawerP = usePresence(!phone ? current : null, 180);
  const cdrawerP = usePresence(!phone && !current && mode === '3d' ? pickedItem : null, 180); // 2D: the card sits on the map (gb-pop)
  const carouselP = usePresence(phone && previewFind && !selected ? previewFind : null, 180);
  const ccardP = usePresence(phone && pickedItem && !selected ? pickedItem : null, 180);
  const toastP = usePresence(toast, 260);
  // Filters: rows keep their place while the list changes.
  const listRef = useRef<HTMLUListElement>(null);
  const flip = useRef(listFlip()).current;
  useLayoutEffect(() => { flip.play(listRef.current, keyboard.current); }, [listed]);

  const showToast = useCallback((t: NonNullable<Toast>, ms = 2600) => {
    clearTimeout(toastTimer.current);
    setToast(t);
    if (!t.persist) toastTimer.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  // Idle work the first opened find would otherwise pay for: the date formatter's locale data (types.ts).
  useEffect(() => {
    if (typeof requestIdleCallback !== 'function') { const t = window.setTimeout(warmDates, 1500); return () => clearTimeout(t); }
    const id = requestIdleCallback(() => warmDates(), { timeout: 4000 });
    return () => cancelIdleCallback(id);
  }, []);

  // First visit hint (Tide Guide toast), once per device. With no pins yet it says so and offers the collectibles,
  // so the map is not empty.
  useEffect(() => {
    let seen = false;
    try { seen = localStorage.getItem(HINT_STORE) === '1'; } catch { /* no storage: show it this visit */ }
    if (seen) return;
    const t = window.setTimeout(() => showToast({ id: 1, icon: 'hand', text: 'The map starts clear. Turn on finds, collectibles, activities or shops in the list, or press Show all.', persist: true }), 900);
    return () => clearTimeout(t);
  }, []);
  const setLayersOnRef = useRef(setLayersOn);
  setLayersOnRef.current = setLayersOn;
  const dismissToast = () => {
    if (toast?.id === 1) { try { localStorage.setItem(HINT_STORE, '1'); } catch { /* ignore */ } }
    setToast(null);
  };

  // Keep the URL in step with the view, so it can be shared and survives a reload (url.ts).
  const urlReady = useRef(false);
  useEffect(() => {
    if (!urlReady.current) { urlReady.current = true; return; }
    writeUrl({ q: search, categories: filters.categories.filter((c) => c !== NONE_SHOWN), region: filters.region, view: mode, find: selected, layers: view.layers }); // no layer on is the default: ?layer lists the ones that are
  }, [search, filters.categories, filters.region, mode, selected, view.layers]);

  // 2D and 3D: 3D opens on the spot and scale the 2D map shows, and hands its spot back when it closes.
  const switchMode = (next: MapView) => {
    if (next === mode) return;
    setPreview(null);
    if (next === '3d') { setStart3d(api.current?.getView() ?? null); setOpen3dInstant(keyboard.current); setMode('3d'); return; }
    const back = api3.current;
    const finish = () => {
      const v = back?.getView();
      setMode('2d');
      if (v) requestAnimationFrame(() => api.current?.setView(v));
    };
    if (back && !keyboard.current) back.close(finish); else finish();
  };

  // Room the floating parts take, so the map centres a pin in the free area between them.
  const covered = () => phone ? { left: 0, right: 0, top: 120, bottom: 300 } : { left: panelW() + 32, right: selected || picked ? detailW() + 32 : 16, top: 80, bottom: 24 };
  const fly = (f: MapFind) => {
    if (!f.pin) return;
    const c = covered();
    if (phone) mapApi()?.flyTo(f, { offsetY: (c.bottom - c.top) / 2 });
    else mapApi()?.flyTo(f, { offsetX: (detailW() + 32 - c.left) / 2 });
  };

  const openFind = (f: MapFind, from?: HTMLElement | null) => {
    opener.current = from ?? (document.activeElement as HTMLElement | null);
    setInstant(keyboard.current);
    setPreview(null);
    setPicked(null);
    setSelected(f.slug);
    setFindSnap('full');
    // The panel mounts and lays out in this frame; focus moves and the flight starts in the next one. Together they
    // made one 50 to 70 ms frame at 4x CPU throttling (the flight's first steps and a focus() that forced a style
    // pass over the new panel); one frame apart, focus() finds the styles clean and each frame stays short.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!phone) drawerRef.current?.focus({ preventScroll: true });
      fly(f);
    }));
  };
  const closeFind = () => {
    const keys = keyboard.current;
    setInstant(keys);
    setSelected(null);
    setFindSnap('closed');
    const back = opener.current;
    // Focus goes back to the row or pin that opened it, after the panel has left (at once from the keyboard).
    if (back && back.isConnected) window.setTimeout(() => requestAnimationFrame(() => back.focus({ preventScroll: true })), keys || phone ? 0 : 180);
  };

  // Escape: the open menu first (handled by the menu), then the collectible, then the find, then the phone card.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || menu) return;
      if (document.querySelector('[data-menu="open"]')) return; // the site menu has it
      if (picked) { e.preventDefault(); closePicked(); }
      else if (selected) { e.preventDefault(); closeFind(); }
      else if (preview) { e.preventDefault(); const back = opener.current; setPreview(null); back?.focus({ preventScroll: true }); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  // A pin: on desktop it opens the detail panel; on phone its card comes up in the carousel (Hypelist).
  const onPin = (slug: string, el: HTMLElement) => {
    const f = finds.find((x) => x.slug === slug);
    if (!f) return;
    opener.current = el;
    if (!phone) { openFind(f, el); return; }
    if (selected === slug) return;
    setPicked(null);
    setSelected(null);
    setFindSnap('closed');
    setPreview(slug);
    fly(f); // the pin sits above the card that comes up
  };
  const onCollectible = (id: string, el: HTMLElement) => {
    opener.current = el;
    setPreview(null);
    if (selected) { setSelected(null); setFindSnap('closed'); }
    setPicked(id);
    // GTA Base: a clicked pin zooms in and centres itself, with room for its card above it.
    const c = collectibles.find((x) => x.id === id);
    if (c) api.current?.flyToPoint?.(c.x, c.y, phone ? { zoomIn: true, offsetY: 120 } : { zoomIn: true, offsetX: panelOpen ? -panelW() / 2 : 0, offsetY: -150 });
  };
  // Pin hovered: light its row and scroll it into view only if it is out of view (no jump otherwise).
  const onPinHover = (slug: string | null) => {
    setPinHover(slug);
    if (!slug) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(slug)}"]`);
    const box = row?.closest('.mpanel__scroll');
    if (!row || !box) return;
    const r = row.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) row.scrollIntoView({ block: 'nearest', behavior: reduce() ? 'auto' : 'smooth' });
  };

  // quiet: the copy button shows (and announces) "Copied" itself, so no toast.
  const copyLink = async (f: MapFind, quiet = false) => {
    const url = `${location.origin}/map?find=${f.slug}`;
    try { await navigator.clipboard.writeText(url); if (!quiet) showToast({ id: Date.now(), icon: 'link', text: 'Link copied' }); return true; }
    catch { showToast({ id: Date.now(), icon: 'link', text: url }, 5000); return false; }
  };
  const share = async (f: MapFind) => {
    const url = `${location.origin}/map?find=${f.slug}`;
    if (navigator.share) { try { await navigator.share({ title: f.title, url }); return; } catch { return; } }
    copyLink(f);
  };
  const showOnMap = (f: MapFind) => {
    if (!f.pin) return;
    if (phone) setFindSnap('medium');
    fly(f);
  };

  // Types. The Legend rows hide or show one type each (Felt's layer toggles); the phone rail picks types (Corner).
  const shownTypes = new Set(filters.categories.length ? filters.categories : categories.map((c) => c.id));
  const legendToggle = (id: string) => {
    const now = new Set(shownTypes);
    if (now.has(id)) now.delete(id); else now.add(id);
    now.delete(NONE_SHOWN);
    setFilters({ ...filters, categories: now.size ? [...now] : [NONE_SHOWN] });
  };
  // Vehicles and weapons are finds, but the Legend shows them as groups of their own after Finds (Chime, 1 Dec 2026:
  // "there should be fits, vehicles and the likes"), each with its own eye; the Finds eye leaves them as they are.
  const findCats = categories.filter((c) => !RIDE_TYPES.includes(c.id));
  const rideCats = RIDE_TYPES.map((id) => categories.find((c) => c.id === id)).filter((c): c is MapCategory => !!c);
  const findsSome = findCats.some((c) => shownTypes.has(c.id));
  const findsEvery = findCats.every((c) => shownTypes.has(c.id));
  const toggleFindsGroup = () => {
    const now = new Set(shownTypes);
    now.delete(NONE_SHOWN);
    for (const c of findCats) if (findsSome) now.delete(c.id); else now.add(c.id);
    setFilters({ ...filters, categories: now.size ? [...now] : [NONE_SHOWN] });
  };
  const railToggle = (id: string) => {
    const has = filters.categories.includes(id);
    setFilters({ ...filters, categories: has ? filters.categories.filter((c) => c !== id) : [...filters.categories.filter((c) => c !== NONE_SHOWN), id] });
  };
  const typeCount = filters.categories.filter((c) => c !== NONE_SHOWN).length;
  const oneType = typeCount === 1 ? categories.find((c) => c.id === filters.categories[0]) : null;
  const typeLabel = filters.categories.includes(NONE_SHOWN) ? 'No types' : !typeCount ? 'All types' : oneType ? oneType.label : `${typeCount} types`;
  const filterCount = activeFilterCount({ ...filters, categories: filters.categories.filter((c) => c !== NONE_SHOWN) });
  const otherFilters = activeFilterCount({ ...filters, categories: [] });

  // Menus open from whichever control asked, placed beside it (Menus.tsx, menuAt).
  const openMenu = (which: 'filters' | 'basemap' | 'sort', e: React.MouseEvent<HTMLElement>) => {
    if (menu === which) { setMenu(null); return; }
    menuOpener.current = e.currentTarget;
    setMenuPos(menuAt(e.currentTarget));
    setMenu(which);
  };
  const closeMenu = (restore: boolean) => { setMenu(null); if (restore) menuOpener.current?.focus(); };
  const openFoundCode = (e: React.MouseEvent<HTMLElement>) => {
    openMenu('filters', e);
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('map-found')?.scrollIntoView({ block: 'start' })));
  };

  // The HUD's zoom level and scale bar (one printed grid cell), written straight to the page as the map moves.
  const cellPx = (zoom: number) => 600 * 2 ** (zoom - meta.maxZoom);
  const onMove = () => {
    placePop();
    const z = mapApi()?.zoom?.() ?? null;
    if (z === null) return;
    if (zoomRef.current) zoomRef.current.textContent = `${z.toFixed(1)}z`;
    if (scaleRef.current) scaleRef.current.style.width = `${Math.round(Math.min(160, Math.max(12, cellPx(z))))}px`;
  };
  // "In view" (Sweatpals' heading): which pinned finds are on screen, after each move ends.
  const measureInView = useCallback(() => {
    const a = mapApi();
    if (!a || !pinned.length) { setInView(null); return; }
    const w = innerWidth, h = innerHeight, c = covered();
    const set = new Set(pinned.filter((f) => { const p = a.pointOf(f); return p && p.x > c.left && p.x < w - c.right && p.y > 0 && p.y < h; }).map((f) => f.slug));
    // Same finds in view: keep the old set, so nothing re-renders (this runs while a find's flight is still moving).
    setInView((old) => (old && old.size === set.size && [...set].every((s) => old.has(s)) ? old : set));
  }, [pinned, mode, phone, selected, picked]);
  useEffect(() => {
    if (!pinned.length) return;
    let t = 0;
    const tick = () => { clearTimeout(t); t = window.setTimeout(measureInView, 160); };
    const el = document.querySelector('.map-stage');
    el?.addEventListener('pointerup', tick);
    el?.addEventListener('wheel', tick, { passive: true });
    tick();
    return () => { clearTimeout(t); el?.removeEventListener('pointerup', tick); el?.removeEventListener('wheel', tick); };
  }, [measureInView]);

  // Sheets (phone). Snap tops are measured from the map's top edge; the top snap sits just under the header.
  const listSnaps = useMemo<SnapPoint[]>(() => [
    { id: 'full', top: () => headerBottom() + 8 },
    { id: 'half', top: (h) => Math.round(h * 0.48) },
    { id: 'closed', top: (h) => h },
  ], []);
  const findSnaps = useMemo<SnapPoint[]>(() => [
    { id: 'full', top: () => headerBottom() + 8 },
    { id: 'medium', top: (h) => Math.round(h * 0.46) },
    { id: 'closed', top: (h) => h },
  ], []);
  const onFindSnap = (id: string) => { setFindSnap(id); if (id === 'closed') closeFind(); };

  // Phone carousel (Hypelist): the tapped find and the other pinned finds near it; swiping pans the map to each.
  const carouselRef = useRef<HTMLDivElement>(null);
  const carousel = useMemo(() => {
    const f = carouselP.item;
    if (!f?.pin) return f ? [f] : [];
    const near = pinned.filter((x) => x.slug !== f.slug).sort((a, b) => Math.hypot(a.pin!.x - f.pin!.x, a.pin!.y - f.pin!.y) - Math.hypot(b.pin!.x - f.pin!.x, b.pin!.y - f.pin!.y)).slice(0, 7);
    return [f, ...near];
  }, [carouselP.item?.slug, pinned]);
  const onCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth - 24));
    const f = carousel[i];
    if (f && f.slug !== preview) { setPreview(f.slug); fly(f); }
  };

  const fitPadding = phone ? { top: 130, right: 16, bottom: 240, left: 16 } : { top: 80, right: 16, bottom: 24, left: Math.round((typeof innerWidth === 'number' ? panelW() : 320) + 32) };
  const shown = lastFind.current;
  const countText = <><RollNumber value={listed.length} instant={keyboard.current} /> {listed.length === 1 ? 'find' : 'finds'}</>;
  const layersOn = view.layers.length;
  // The Leonida basemap is Open GTA 6 Map's data (CC BY 4.0), restyled: credit it with links to it and its licence.
  const credit = view.basemap === 'own' && ownMapUrl
    ? <>Map data: <a href="https://github.com/fbritoferreira/gta6" target="_blank" rel="noopener noreferrer">Open GTA 6 Map</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>, restyled by The Vice Files.</>
    : <>{meta.attribution}.</>;

  const empty = (
    <div className="map-empty">
      <span className="map-empty__icon"><Icon name="filter" size={24} /></span>
      <p className="map-empty__title">No finds match</p>
      <p className="map-empty__text">Try fewer filters{search ? ' or another search' : ''}.</p>
      <Button variant="secondary" size="m" onClick={resetFilters}>Reset filters</Button>
    </div>
  );

  const rowActs = useRef({ openFind, toggleFoundFlip });
  rowActs.current = { openFind, toggleFoundFlip };
  const onRowOpen = useCallback((f: MapFind, el: HTMLElement) => rowActs.current.openFind(f, el), []);
  const onRowFound = useCallback((slug: string) => rowActs.current.toggleFoundFlip(slug), []);
  const rows = (list: MapFind[]) => list.map((f) => <Row key={f.slug} find={f} selected={f.slug === selected} lit={f.slug === pinHover} found={found.has(f.slug)} chapter={chapter} onOpen={onRowOpen} onHover={setHovered} onFound={onRowFound} />);
  const onMapRows = listed.filter((f) => f.pin);
  const offMapRows = listed.filter((f) => !f.pin);
  const list = (
    <ul className="frows" role="list" ref={listRef}>
      {pinnedTotal > 0 && onMapRows.length > 0 ? (
        <>
          {rows(onMapRows)}
          {offMapRows.length > 0 && <li className="frows__group" aria-hidden="true">Not on the map yet</li>}
          {rows(offMapRows)}
        </>
      ) : rows(listed)}
    </ul>
  );

  const sortControl = (
    <span className="msort">
      <button type="button" className="msort__btn" aria-haspopup="true" aria-expanded={menu === 'sort'} aria-controls="map-sort" onClick={(e) => openMenu('sort', e)}>
        Sort: {sort === 'newest' ? 'Newest' : 'A to Z'}<Icon name="chevron-down" size={16} className="msort__chev" />
      </button>
    </span>
  );

  // How a question was read (search.ts), shown under the count: a money question says how the list is sorted, and
  // words that were left out are named, so "how do I make money fast" shows it searched for money only.
  const read = search.trim() ? describeSearch(search) : null;
  const searchNote = read && (read.money || read.ignored.length > 0) && (
    <p className="mlist__note">
      {read.money && <>Finds that pay money, biggest amount first. </>}
      {read.ignored.length > 0 && <>Left out: <strong>{read.ignored.join(', ')}</strong>.</>}
    </p>
  );

  const listTab = (
    <>
      <div className="mlist__head">
        <h3 className="mlist__h" aria-live="polite">
          {countText} {onlyInView ? 'in view' : 'in Leonida'}
        </h3>
        {sortControl}
      </div>
      {searchNote}
      {pinnedTotal > 0 && (
        <label className="mswitch mlist__inview">
          <input type="checkbox" role="switch" checked={onlyInView} onChange={() => setOnlyInView(!onlyInView)} />
          <span className="mswitch__track" aria-hidden="true" />
          Only in view{inView ? ` (${inView.size})` : ''}
        </label>
      )}
      {listed.length ? list : empty}
    </>
  );

  // The legend, after GTA Base's map (Chime's hard reference, 1 Dec 2026): an icon rail that jumps to each group,
  // Show all and Hide all, then one section per group, each with an eye for the whole group, a chevron to fold it,
  // and one row per type or layer with its count ("found 0 of 21" for collectibles). Every row toggles its pins.
  const allLayerIds = layers.map((l) => l.id);
  // Game Checklists' layers, for their credit (our own layers, such as the fit stores, need none).
  const checklist = layers.find((l) => l.source === 'Game Checklists');
  const checklistOn = view.layers.some((id) => layers.find((l) => l.id === id)?.source === 'Game Checklists');
  const findsShown = !filters.categories.includes(NONE_SHOWN);
  const showAll = () => { setFilters({ ...filters, categories: [] }); setLayersOn(allLayerIds); };
  const hideAll = () => { setFilters({ ...filters, categories: [NONE_SHOWN] }); setLayersOn([]); };
  // GTA Base's "Only": hovering a row shows it; it leaves that one type on the map and hides the rest. Again: all back.
  const isOnlyLayer = (id: string) => view.layers.length === 1 && view.layers[0] === id && filters.categories.includes(NONE_SHOWN);
  const isOnlyType = (id: string) => !view.layers.length && filters.categories.length === 1 && filters.categories[0] === id;
  const onlyLayer = (id: string) => { if (isOnlyLayer(id)) { showAll(); return; } setFilters({ ...filters, categories: [NONE_SHOWN] }); setLayersOn([id]); };
  const onlyType = (id: string) => { if (isOnlyType(id)) { showAll(); return; } setFilters({ ...filters, categories: [id] }); setLayersOn([]); };
  const onlyBtn = (label: string, on: boolean, run: () => void) => (
    <button type="button" className={`lgb__only${on ? ' is-on' : ''}`} aria-pressed={on} aria-label={on ? 'Show every type again' : `Show only ${label.toLowerCase()}`} onClick={run}>Only</button>
  );
  const toggleRow = (key: string) => setOpenRows((old) => { const x = new Set(old); if (x.has(key)) x.delete(key); else x.add(key); return x; });
  // A type's finds for its row's list: every find of that type the visitor may see, whatever the type filter.
  const findsOf = (id: string) => finds.filter((f) => f.category === id && passes(f, { ...filters, categories: [] }, '', null, found, chapter, playingAs));
  const fold = (id: string) => setClosedGroups((old) => { const n = new Set(old); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const jump = (id: string) => {
    setClosedGroups((old) => { const n = new Set(old); n.delete(id); return n; });
    // Scroll the panel only (scrollIntoView would scroll the page under the map too).
    requestAnimationFrame(() => {
      const sec = document.getElementById(`lg-sec-${id}`);
      const box = sec?.closest('.mpanel__scroll');
      if (!sec || !box) return;
      box.scrollTo({ top: box.scrollTop + sec.getBoundingClientRect().top - box.getBoundingClientRect().top - 8, behavior: reduce() || keyboard.current ? 'auto' : 'smooth' });
    });
  };
  const groupHead = (id: string, label: string, on: boolean, some: boolean, onEye: () => void, note?: string) => (
    <div className="lgb__head">
      <button type="button" className="lgb__fold" aria-expanded={!closedGroups.has(id)} aria-controls={`lg-rows-${id}`} onClick={() => fold(id)}>
        <h3 className="lgb__h" id={`lg-${id}`}>{label}</h3>
        {note && <span className="lgb__note">{note}</span>}
        <Icon name="chevron-down" size={16} className="lgb__chev" />
      </button>
      <button type="button" className={`lgb__eye${some ? '' : ' is-off'}`} aria-pressed={on} aria-label={`${on ? 'Hide' : 'Show'} ${label.toLowerCase()} on the map`} onClick={onEye}><Eye off={!some} /></button>
    </div>
  );
  // One Legend row for a find type: its toggle, Only, and the list of its finds.
  const typeRow = (c: MapCategory) => {
    const on = shownTypes.has(c.id);
    const key = `f:${c.id}`;
    const open = openRows.has(key);
    const list = open ? findsOf(c.id) : [];
    return (
      <li key={c.id} className="lgb__li">
        <div className="lgb__rowwrap">
          <button type="button" className="lrow" aria-pressed={on} aria-label={`${c.label}: ${c.count} finds. ${on ? 'Shown' : 'Hidden'} on the map`} onClick={() => legendToggle(c.id)}>
            <Blip category={c.id} size={24} state={on ? 'default' : 'dim'} />
            <span className="lrow__label">{c.label}</span>
            <span className="lrow__count tabular">{c.count}</span>
          </button>
          {onlyBtn(c.label, isOnlyType(c.id), () => onlyType(c.id))}
          <button type="button" className="lgb__more" aria-expanded={open} aria-controls={`lg-items-${key}`} aria-label={`${open ? 'Hide' : 'List'} every ${c.label.toLowerCase()} find`} onClick={() => toggleRow(key)}><Icon name="chevron-down" size={16} /></button>
        </div>
        {open && (
          <ul className="lgb__items" role="list" id={`lg-items-${key}`}>
            {list.length === 0 && <li className="lgb__wait">Hidden by your filters or chapter setting.</li>}
            {list.map((f) => (
              <li key={f.slug}>
                <button type="button" className={`lgb__item${selected === f.slug ? ' is-on' : ''}${found.has(f.slug) ? ' is-found' : ''}`} onClick={(e) => openFind(f, e.currentTarget)}>
                  <span className="lgb__ilabel">{f.title}</span>
                  {!f.pin && <span className="lgb__num">no pin</span>}
                  {found.has(f.slug) && <Icon name="check" size={16} className="lgb__tick" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };
  const legendTab = (
    <div className="legend lgb">
      <nav className="lgb__rail" aria-label="Jump to a group">
        <button type="button" className="lgb__rbtn" title="Finds" aria-label="Finds" onClick={() => jump('finds')}><Icon name="finds" size={20} /></button>
        {rideCats.map((c) => (
          <button key={c.id} type="button" className="lgb__rbtn" title={RIDE_LABEL[c.id]} aria-label={RIDE_LABEL[c.id]} onClick={() => jump(c.id)}><Blip category={c.id} size={24} /></button>
        ))}
        {groups.map((g) => (
          <button key={g.id} type="button" className="lgb__rbtn" title={g.label} aria-label={g.label} onClick={() => jump(g.id)}><Blip category={g.icon} size={24} colour={g.colour} /></button>
        ))}
      </nav>
      <div className="lgb__body">
        <section className="lgb__group" id="lg-sec-finds" aria-labelledby="lg-finds">
          {groupHead('finds', 'Finds', findsEvery, findsSome, toggleFindsGroup, `${pinnedTotal} of ${finds.length} pinned`)}
          {!closedGroups.has('finds') && (
            <ul className="lrows" role="list" id="lg-rows-finds">
              {findCats.map((c) => typeRow(c))}
            </ul>
          )}
        </section>

        {rideCats.map((c) => (
          <section key={c.id} className="lgb__group" id={`lg-sec-${c.id}`} aria-labelledby={`lg-${c.id}`}>
            {groupHead(c.id, RIDE_LABEL[c.id], shownTypes.has(c.id), shownTypes.has(c.id), () => legendToggle(c.id), `${c.count}`)}
            {!closedGroups.has(c.id) && <ul className="lrows" role="list" id={`lg-rows-${c.id}`}>{typeRow(c)}</ul>}
          </section>
        ))}

        {groups.map((g) => {
          const onIds = g.items.filter((l) => view.layers.includes(l.id)).map((l) => l.id);
          const allOn = onIds.length === g.items.length;
          const total = g.items.reduce((n, l) => n + l.count, 0);
          const got = g.items.reduce((n, l) => n + (layerFound.get(l.id) ?? 0), 0);
          return (
            <section key={g.id} className="lgb__group" id={`lg-sec-${g.id}`} aria-labelledby={`lg-${g.id}`}>
              {groupHead(g.id, g.label, allOn, onIds.length > 0, () => setLayersOn(allOn ? view.layers.filter((x) => !g.layers.includes(x)) : [...new Set([...view.layers, ...g.items.map((l) => l.id)])]), `${got}/${total}`)}
              {!closedGroups.has(g.id) && (
                <ul className="lrows" role="list" id={`lg-rows-${g.id}`}>
                  {g.items.map((l) => {
                    const on = view.layers.includes(l.id);
                    const n = layerFound.get(l.id) ?? 0;
                    const open = openRows.has(l.id);
                    const items = itemsByLayer.get(l.id) ?? [];
                    return (
                      <li key={l.id} className="lgb__li">
                        <div className="lgb__rowwrap">
                          <button type="button" className="lrow" aria-pressed={on} aria-label={`${l.label}: found ${n} of ${l.count}. ${on ? 'Shown' : 'Hidden'} on the map`} onClick={() => setLayersOn(on ? view.layers.filter((x) => x !== l.id) : [...view.layers, l.id])}>
                            <Blip category={l.id} size={24} colour={g.colour} state={on ? 'default' : 'dim'} />
                            <span className="lrow__label">{l.label}</span>
                            <span className="lrow__count tabular">{n}/{l.count}</span>
                            <span className="lgb__progress" aria-hidden="true"><span style={{ width: `${l.count ? (100 * n) / l.count : 0}%`, background: g.colour }} /></span>
                          </button>
                          {onlyBtn(l.label, isOnlyLayer(l.id), () => onlyLayer(l.id))}
                          <button type="button" className="lgb__more" aria-expanded={open} aria-controls={`lg-items-${l.id}`} aria-label={`${open ? 'Hide' : 'List'} every ${l.label.toLowerCase()}`} onClick={() => toggleRow(l.id)}><Icon name="chevron-down" size={16} /></button>
                        </div>
                        {open && (
                          <ul className="lgb__items" role="list" id={`lg-items-${l.id}`}>
                            {items.length === 0 && <li className="lgb__wait">Loading…</li>}
                            {items.map((c) => (
                              <li key={c.id}>
                                <button type="button" className={`lgb__item${picked === c.id ? ' is-on' : ''}${cFound.has(c.id) ? ' is-found' : ''}`} onClick={(e) => { opener.current = e.currentTarget; pickItem(c); }}>
                                  <span className="lgb__num tabular">{c.number !== null ? `#${c.number}` : '–'}</span>
                                  <span className="lgb__ilabel">{c.label}</span>
                                  {cFound.has(c.id) && <Icon name="check" size={16} className="lgb__tick" />}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
        {checklist && <p className="lgroup__credit">Collectible locations: <a href={checklist.url} target="_blank" rel="noopener noreferrer">Game Checklists<Icon name="arrow-up-right" size={16} /></a>. Counts are what we have transcribed so far.</p>}
      </div>
    </div>
  );

  // The sidebar search's dropdown (GTA Base): our finds first, then every collectible, type or group whose words
  // start with what was typed; a few rows, then how many more.
  const layerById = useMemo(() => new Map(layers.map((l) => [l.id, l])), [layers]);
  const groupOf = useMemo(() => new Map(groups.flatMap((g) => g.items.map((l) => [l.id, g.label] as const))), [groups]);
  const results = useMemo(() => {
    const q = norm(search.trim());
    if (!q) return null;
    const words = q.split(/\s+/).filter(Boolean);
    const hit = (text: string) => { const hay = ` ${norm(text).replace(/[^a-z0-9]+/g, ' ')}`; return words.every((w) => hay.includes(` ${w}`)); };
    type R = { key: string; name: string; type: string; icon: string; colour?: string; open: (el: HTMLElement) => void };
    const rows: R[] = visible.map((f) => ({ key: `f:${f.slug}`, name: f.title, type: f.categoryLabel, icon: f.category, open: (el: HTMLElement) => openFind(f, el) }));
    for (const c of collectibles) {
      const l = layerById.get(c.layer);
      if (!hit(`${c.label} ${l?.label ?? ''} ${groupOf.get(c.layer) ?? ''}`)) continue;
      rows.push({ key: `c:${c.id}`, name: c.label, type: l?.label ?? c.layer, icon: c.layer, colour: layerColour(c.layer), open: (el: HTMLElement) => { opener.current = el; pickItem(c); } });
    }
    return { rows: rows.slice(0, RESULTS), more: Math.max(0, rows.length - RESULTS), first: rows[0] };
  }, [search, visible, collectibles, layerById, groupOf, view, selected, panelOpen, phone]);
  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && results?.first) { e.preventDefault(); results.first.open(e.target as HTMLElement); }
    if (e.key === 'ArrowDown') { const b = (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.gbs-res'); const i = [...b].indexOf(document.activeElement as HTMLElement); b[Math.min(b.length - 1, i + 1)]?.focus(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { const b = (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.gbs-res'); const i = [...b].indexOf(document.activeElement as HTMLElement); if (i <= 0) searchRef.current?.focus(); else b[i - 1]?.focus(); e.preventDefault(); }
  };
  const totalPlaces = layers.reduce((n, l) => n + l.count, 0) + pinnedTotal;
  // GTA Base's Reset progress: forget every found find and collectible on this device, after asking.
  const resetProgress = () => {
    if (!found.size && !cFound.size) { showToast({ id: Date.now(), icon: 'check', text: 'Nothing is marked found yet.' }); return; }
    if (!confirm(`Forget all ${found.size + cFound.size} places you marked found in this browser?`)) return;
    writeFound([]);
    clearCFound();
    showToast({ id: Date.now(), icon: 'check', text: 'Progress reset.' });
  };

  const segView = (
    <div className="seg" role="group" aria-label="Map view">
      <button type="button" className="seg__btn" aria-pressed={mode === '2d'} onClick={() => switchMode('2d')}>2D</button>
      <button type="button" className="seg__btn" aria-pressed={mode === '3d'} onClick={() => switchMode('3d')}>3D</button>
    </div>
  );
  const fitBtn = <Button variant="glass" size="m" icon="map" iconOnly label={pinnedTotal ? 'Fit every pin' : 'Show all of Leonida'} className="map-ctrl" onClick={() => { const c = covered(); mapApi()?.fit({ top: c.top, right: c.right, bottom: c.bottom, left: c.left }); }} />;
  const foundTotal = finds.filter((f) => found.has(f.slug)).length;

  return (
    <section className={`map-app vf-map gb${phone ? ' is-phone' : ''}`} data-panel={!phone && !panelOpen ? 'closed' : undefined} data-list={listSnap} data-find={selected ? findSnap : 'closed'} data-view={mode} data-carousel={carouselP.item && !carouselP.closing ? 'open' : undefined} aria-label="Map of Leonida">
      <h1 className="sr-only map-h1">Map of Leonida</h1>

      {/* The map, full bleed under everything */}
      <div className="map-stage">
        <MapCanvas ref={api} meta={meta} ownMapUrl={ownMapUrl} finds={pinned} selected={selected ?? preview} hovered={hovered} found={found} basemap={view.basemap} grid={view.grid} fitPadding={fitPadding} covered={{ left: 0, right: !phone && (selected || picked) ? detailW() + 32 : 16 }} onPin={onPin} onPinHover={onPinHover} collectibles={shownCollectibles} selectedCollectible={picked} onCollectible={onCollectible} onMove={onMove} onCursor={(p) => { if (xyRef.current) xyRef.current.textContent = p ? `X ${p.x}  ·  Y ${p.y}` : ''; }} onReady={() => {
          setTick((t) => t + 1);
          onMove();
          // A shared link to a find lands on its pin (no flight: it is the page arriving, not an action).
          const f = selected ? finds.find((x) => x.slug === selected) : null;
          if (f?.pin) { const c = covered(); api.current?.flyTo(f, phone ? { instant: true, offsetY: (c.bottom - c.top) / 2 } : { instant: true, offsetX: (detailW() + 32 - c.left) / 2 }); }
        }} />
        {mode === '3d' && (
          <Suspense fallback={<div className="map3d map3d--loading" role="status"><p className="map3d__fail">Loading the 3D map</p></div>}>
            <Map3D ref={api3} meta={meta} ownMapUrl={ownMapUrl} finds={pinned} selected={selected ?? preview} hovered={hovered} basemap={view.basemap} start={start3d} instant={open3dInstant} onPin={onPin} collectibles={shownCollectibles} selectedCollectible={picked} onCollectible={onCollectible} onMove={onMove} onReady={() => setTick((t) => t + 1)} />
          </Suspense>
        )}
        <span className="map-vignette" aria-hidden="true" />
      </div>

      {/* Desktop: Felt's Legend | List panel, headed by Jeff christy C12's HUD */}
      {!phone && (
        <aside className="mpanel" aria-label="Map legend and finds" id="map-panel" inert={!panelOpen || undefined}>
          <div className="mpanel__scroll">
            <header className="gbs-head">
              <h2 className="gbs-title">Leonida map</h2>
              <p className="gbs-sub"><span className="tabular">{totalPlaces}</span> places · <span className="tabular">{foundTotal + cFound.size}</span> found · progress saved in this browser</p>
            </header>
            <div className="gbs-search" onKeyDown={onSearchKey}>
              <label className="msearch">
                <Icon name="search" size={20} />
                <span className="sr-only">Search locations, types or finds</span>
                <input ref={searchRef} type="search" placeholder="Search locations or categories" value={search} enterKeyHint="search" autoComplete="off" role="combobox" aria-expanded={!!results} aria-controls="gbs-results" aria-autocomplete="list" onChange={(e) => setSearchFlip(e.target.value)} />
                {search && <button type="button" className="msearch__clear" aria-label="Clear search" onClick={() => { setSearchFlip(''); searchRef.current?.focus(); }}><Icon name="close" size={18} /></button>}
              </label>
              {results && (
                <div className="gbs-results" id="gbs-results">
                  {results.rows.length === 0 && <p className="gbs-none">Nothing matches “{search.trim()}”.</p>}
                  <ul role="listbox" aria-label="Search results">
                    {results.rows.map((r) => (
                      <li key={r.key} role="option" aria-selected={false}>
                        <button type="button" className="gbs-res" onClick={(e) => r.open(e.currentTarget)}>
                          <Blip category={r.icon} size={20} colour={r.colour} />
                          <span className="gbs-res__name">{r.name}</span>
                          <span className="gbs-res__type">{r.type}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {results.more > 0 && <p className="gbs-more"><span className="tabular">{results.more}</span> more, type a bit more of the name.</p>}
                </div>
              )}
            </div>
            <div className="gbs-acts">
              <button type="button" className="lgb__act" onClick={showAll}><Eye />Show all</button>
              <button type="button" className="lgb__act" onClick={hideAll}><Eye off />Hide all</button>
              <button type="button" className="lgb__act" aria-expanded={menu === 'filters'} aria-controls="map-filters" onClick={(e) => openMenu('filters', e)}><Icon name="filter" size={16} />My filters{otherFilters ? ` (${otherFilters})` : ''}</button>
              <label className="mswitch gbs-hide">
                <input type="checkbox" role="switch" checked={filters.hideFound} onChange={() => setFilters({ ...filters, hideFound: !filters.hideFound })} />
                <span className="mswitch__track" aria-hidden="true" />
                Hide found
              </label>
              {playingAs && <button type="button" className="lgb__act asmode-map" onClick={() => writeAs(null)} aria-label={`${AS_NAMES[playingAs]} mode is on: only what ${AS_NAMES[playingAs]} can get. Show both`}><span className="asmode-map__i" aria-hidden="true">{AS_NAMES[playingAs][0]}</span>{AS_NAMES[playingAs]} mode<Icon name="close" size={14} /></button>}
            </div>
            {legendTab}
            <div className="gbs-reset">
              <button type="button" className="lgb__act" onClick={resetProgress}>Reset progress</button>
            </div>
          </div>
          <footer className="gbs-foot">
            <a className="lgb__act" href={submitFindLink()} target="_blank" rel="noopener noreferrer">+ Submit a find</a>
            <a className="lgb__act" href={correctionLink()} target="_blank" rel="noopener noreferrer">Report a problem</a>
          </footer>
        </aside>
      )}
      {!phone && (
        <button type="button" className="gb-fold" aria-expanded={panelOpen} aria-controls="map-panel" aria-label={panelOpen ? 'Hide the sidebar' : 'Show the sidebar'} onClick={() => setPanelOpen(!panelOpen)}>
          <Icon name={panelOpen ? 'chevron-left' : 'chevron-right'} size={18} />
        </button>
      )}

      {/* Desktop: GTA Base's square buttons down the top right */}
      {!phone && (
        <div className="gb-ctl" role="group" aria-label="Map controls">
          <button type="button" className="gb-ctl__btn" aria-label="Zoom in" onClick={() => mapApi()?.zoomBy(0.5)}><Icon name="plus" size={20} /></button>
          <button type="button" className="gb-ctl__btn" aria-label="Zoom out" onClick={() => mapApi()?.zoomBy(-0.5)}><Icon name="minus" size={20} /></button>
          <button type="button" className="gb-ctl__btn gb-ctl__gap" aria-label="Show all of Leonida" onClick={() => { const c = covered(); mapApi()?.fit({ top: c.top, right: c.right, bottom: c.bottom, left: panelOpen ? c.left : 16 }); }}><Icon name="map" size={20} /></button>
          <button type="button" className="gb-ctl__btn" aria-label="Full screen" onClick={() => { const el = document.querySelector('.map-app'); if (document.fullscreenElement) document.exitFullscreen(); else el?.requestFullscreen?.().catch(() => {}); }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg></button>
          <button type="button" className="gb-ctl__btn gb-ctl__gap" aria-label={layersOn ? `Basemap and layers, ${layersOn} on` : 'Basemap and layers'} title="Basemap and layers" aria-expanded={menu === 'basemap'} aria-controls="map-basemap" onClick={(e) => openMenu('basemap', e)}><Icon name="layers" size={20} /></button>
          <button type="button" className="gb-ctl__btn gb-ctl__txt" aria-pressed={mode === '3d'} aria-label={mode === '3d' ? 'Back to the flat map' : 'Tilt the map into 3D'} title="3D" onClick={() => switchMode(mode === '3d' ? '2d' : '3d')}>3D</button>
          <button type="button" className="gb-ctl__btn gb-ctl__gap" aria-label="Copy a link to this view" onClick={async () => { try { await navigator.clipboard.writeText(location.href); showToast({ id: Date.now(), icon: 'link', text: 'Link to this view copied.' }); } catch { showToast({ id: Date.now(), icon: 'hand', text: 'Copy the address bar to share this view.' }); } }}><Icon name="share" size={20} /></button>
        </div>
      )}
      {!phone && <p className="gb-xy tabular" aria-hidden="true"><span ref={xyRef}></span></p>}

      {/* Desktop: GTA Base's card on the map, on the picked collectible, and the ring that marks its pin */}
      {!phone && mode === '2d' && pickedItem && (() => {
        const item = pickedItem;
        const layer = layers.find((l) => l.id === item.layer);
        const list = itemsByLayer.get(item.layer) ?? [];
        const i = list.findIndex((x) => x.id === item.id);
        const isFound = cFound.has(item.id);
        const colour = layerColour(item.layer);
        return (
          <>
            <span className="gb-ring" ref={ringRef} aria-hidden="true" style={{ '--ring': colour } as CSSProperties} />
            <div className="gb-pop" ref={popRef} role="dialog" aria-labelledby={`gbp-${item.id}`} key={item.id}>
              <div className="gb-pop__head">
                <h2 className="gb-pop__title" id={`gbp-${item.id}`}>{item.label}</h2>
                <button type="button" className="gb-pop__x" aria-label="Close" onClick={closePicked}><Icon name="close" size={16} /></button>
              </div>
              <p className="gb-pop__meta">
                <span className="gb-pop__type"><Blip category={item.layer} size={18} colour={colour} />{layer?.label ?? item.layer}</span>
                {item.number !== null && layer && <span className="gb-pop__num tabular">No. {item.number}{layer.source === 'Game Checklists' ? ` of ${layer.total}` : ''}</span>}
              </p>
              {item.note && <p className="gb-pop__note">{item.note}</p>}
              <label className={`gb-pop__found${isFound ? ' is-on' : ''}`}>
                <span>Found</span>
                <input type="checkbox" checked={isFound} onChange={() => toggleCFound(item.id)} />
                <span className="gb-pop__box" aria-hidden="true">{isFound && <Icon name="check" size={16} />}</span>
              </label>
              <p className="gb-pop__credit">{item.url && <>Location: <a href={item.url} target="_blank" rel="noopener noreferrer">Game Checklists</a> · </>}<a href={correctionLink()} target="_blank" rel="noopener noreferrer">Report a problem</a></p>
              <div className="gb-pop__foot">
                <button type="button" className="gb-pop__icon" aria-label="Zoom in on it" onClick={() => api.current?.flyToPoint?.(item.x, item.y, { closer: true, offsetX: panelOpen ? -panelW() / 2 : 0, offsetY: -150 })}><Icon name="plus" size={16} /></button>
                <button type="button" className="gb-pop__icon" aria-label="Copy a link to it" onClick={async () => { try { await navigator.clipboard.writeText(`${location.origin}/map?c=${encodeURIComponent(item.id)}`); showToast({ id: Date.now(), icon: 'link', text: 'Link copied.' }); } catch { /* the address bar already holds ?c= */ } }}><Icon name="link" size={16} /></button>
                {list.length > 1 && (
                  <span className="gb-pop__step">
                    <button type="button" aria-label={`Previous ${layer?.label ?? ''}`} onClick={() => pickItem(list[(i - 1 + list.length) % list.length])}><Icon name="chevron-left" size={16} /></button>
                    <span className="tabular">{i + 1} / {list.length}</span>
                    <button type="button" aria-label={`Next ${layer?.label ?? ''}`} onClick={() => pickItem(list[(i + 1) % list.length])}><Icon name="chevron-right" size={16} /></button>
                  </span>
                )}
              </div>
            </div>
          </>
        );
      })()}

      {/* Desktop: the credit along the bottom edge (docs/LEGAL.md: wherever the map shows) */}
      {fitFocus && (
        <div className="fitbar" role="status">
          <span className="fitbar__txt">Where to buy <b>{fitFocus.name}</b>: {fitFocus.stores.length} {fitFocus.stores.length === 1 ? 'store' : 'stores'}, numbered as on the fit</span>
          <a className="fitbar__link" href={`/fits/${fitFocus.id}`}>Back to the fit</a>
          <button type="button" className="fitbar__x" aria-label="Show the whole map" onClick={closeFitFocus}><Icon name="close" size={16} /></button>
        </div>
      )}
      {!phone && <p className="gb-credit">{credit}{checklistOn && checklist && <> Collectible locations: <a href={checklist.url} target="_blank" rel="noopener noreferrer">Game Checklists</a>.</>}</p>}

      {/* Desktop: the find, as Jeff christy C08's frosted panel (Felt's inspector place) */}
      {drawerP.item && (() => { const df = drawerP.item; return (
        <article ref={drawerRef} className="drawer" role="dialog" aria-modal="false" aria-labelledby="drawer-title" tabIndex={-1} data-instant={instant || undefined} data-state={drawerP.closing ? 'closing' : undefined} inert={drawerP.closing}>
          <div className="drawer__content" key={df.slug}>
            <DrawerContent find={df} meta={meta} titleId="drawer-title" onClose={closeFind} onShowOnMap={() => showOnMap(df)} onCopy={() => copyLink(df, true)} onShare={() => share(df)} found={found.has(df.slug)} onToggleFound={() => toggleFoundFlip(df.slug)} chapter={chapter} />
          </div>
        </article>
      ); })()}
      {/* Desktop: a collectible's card in the same slot */}
      {cdrawerP.item && (
        <div className="drawer drawer--c" data-state={cdrawerP.closing ? 'closing' : undefined} inert={cdrawerP.closing}>
          <CollectibleCard item={cdrawerP.item} layer={layers.find((l) => l.id === cdrawerP.item!.layer)} onClose={closePicked} found={cFound.has(cdrawerP.item.id)} onFound={() => toggleCFound(cdrawerP.item!.id)} />
        </div>
      )}

      {/* Phone: Corner's round buttons in the top corners, under the island */}
      {phone && (
        <>
          <Button variant="glass" size="m" icon="layers" iconOnly label={layersOn ? `Basemap and layers, ${layersOn} on` : 'Basemap and layers'} aria-expanded={menu === 'basemap'} aria-controls="map-basemap" className="mcorner mcorner--left" onClick={(e) => openMenu('basemap', e)} />
          <span className="mcorner mcorner--right">
            <Button variant="glass" size="m" icon="filter" iconOnly label={otherFilters ? `Filters, ${otherFilters} on` : 'Filters'} aria-expanded={menu === 'filters'} aria-controls="map-filters" className="map-ctrl" onClick={(e) => openMenu('filters', e)} />
            {otherFilters > 0 && <span className="mcorner__badge tabular" aria-hidden="true">{otherFilters}</span>}
          </span>
          {otherFilters + typeCount > 0 && (
            <div className="mtoprow" role="group" aria-label="Active filters">
              {filters.categories.filter((c) => c !== NONE_SHOWN).map((id) => { const c = categories.find((x) => x.id === id); return c ? <button key={id} type="button" className="mchip" onClick={() => railToggle(id)} aria-label={`Remove ${c.label}`}><Blip category={id} size={20} />{c.label}<Icon name="close" size={16} /></button> : null; })}
              {filters.verification !== 'all' && <button type="button" className="mchip" onClick={() => setFilters({ ...filters, verification: 'all' })}>{filters.verification === 'multi-source' ? 'Multi-source' : filters.verification}<Icon name="close" size={16} /></button>}
              {filters.region !== 'all' && <button type="button" className="mchip" onClick={() => setFilters({ ...filters, region: 'all' })}>{regions.find((r) => r.id === filters.region)?.name}<Icon name="close" size={16} /></button>}
              {filters.hasClip && <button type="button" className="mchip" onClick={() => setFilters({ ...filters, hasClip: false })}>With a clip<Icon name="close" size={16} /></button>}
              {filters.spoilers && <button type="button" className="mchip" onClick={() => setFilters({ ...filters, spoilers: false })}>Spoilers<Icon name="close" size={16} /></button>}
              {filters.mature && <button type="button" className="mchip" onClick={() => setFilters({ ...filters, mature: false })}>Mature<Icon name="close" size={16} /></button>}
            </div>
          )}
        </>
      )}

      <FilterMenu open={menu === 'filters'} onClose={closeMenu} at={menuPos} finds={finds} filters={filters} setFilters={setFilters} regions={regions} search={search} onReset={resetFilters} categories={categories} found={found} onImport={mergeFound} chapter={chapter} playingAs={playingAs} />
      <BasemapMenu open={menu === 'basemap'} onClose={closeMenu} at={menuPos} basemap={view.basemap} setBasemap={(b) => setViewSaved({ ...view, basemap: b })} grid={view.grid} setGrid={(g) => setViewSaved({ ...view, grid: g })} layers={layers} layersOn={view.layers} setLayersOn={setLayersOn} />
      {menu === 'sort' && <SortMenu at={menuPos} sort={sort} onPick={(s) => { setSort(s); closeMenu(true); }} onClose={closeMenu} />}

      {/* Tide Guide's hint toast, above the bottom controls */}
      {toastP.item && (
        <div className="toast" role="status" key={toastP.item.id} data-state={toastP.closing ? 'closing' : undefined}>
          <Icon name={toastP.item.icon} size={22} />
          <span className="toast__text">{toastP.item.text}</span>
          {toastP.item.action && <button type="button" className="toast__action" onClick={() => { toastP.item!.action!.run(); dismissToast(); }}>{toastP.item.action.label}</button>}
          <button type="button" className="toast__close" aria-label="Dismiss" onClick={dismissToast} tabIndex={toastP.closing ? -1 : undefined}><Icon name="close" size={18} /></button>
        </div>
      )}

      {/* Phone: the list sheet */}
      {phone && (
        <Sheet snaps={listSnaps} snap={listSnap} onSnap={setListSnap} closedId="closed" enabled inert={listSnap === 'closed'} className="map-list" label="Finds">
          <div className="map-list__handle" data-sheet-handle>
            <span className="grabber" aria-hidden="true" />
            <p className="map-list__count" aria-live="polite">{countText}</p>
          </div>
          <div className="map-list__scroll">
            <div className="mlist__head mlist__head--phone">{sortControl}</div>
            {searchNote}
            {listed.length ? list : empty}
          </div>
        </Sheet>
      )}

      {/* Phone: the collectible's card in the carousel's place */}
      {ccardP.item && (
        <div className="pcard pcard--c" data-state={ccardP.closing ? 'closing' : undefined} inert={ccardP.closing}>
          <CollectibleCard item={ccardP.item} layer={layers.find((l) => l.id === ccardP.item!.layer)} onClose={closePicked} found={cFound.has(ccardP.item.id)} onFound={() => toggleCFound(ccardP.item!.id)} />
        </div>
      )}

      {/* Phone: Hypelist's card carousel replaces the rail while a pin is chosen */}
      {carouselP.item && (
        <div className="pcarousel" data-state={carouselP.closing ? 'closing' : undefined} inert={carouselP.closing}>
          <div className="pcarousel__track" ref={carouselRef} onScroll={onCarouselScroll} role="group" aria-label="Finds near this pin">
            {carousel.map((cf) => (
              <div className="pcard2" key={cf.slug}>
                <button type="button" className="pcard2__open" onClick={(e) => openFind(cf, e.currentTarget)} aria-label={`Open ${cf.title}`}>
                  <span className="pcard2__art" aria-hidden="true">{showArt(cf, chapter) ? <img src={cf.still!} alt="" loading="lazy" decoding="async" /> : <span className="media__glow" />}</span>
                  <span className="pcard2__thumb" aria-hidden="true"><Blip category={cf.category} size={32} /></span>
                  <span className="pcard2__text">
                    {/* Two lines at most: a long title is shortened in text (a clamp would leave hidden lines in the card) */}
                    <span className="pcard2__title">{cf.title.length > 54 ? `${cf.title.slice(0, 52).trimEnd()}…` : cf.title}</span>
                    <span className="pcard2__meta">{cf.categoryLabel} · {cf.regionLabel}</span>
                    <span className="pcard2__credit">{cf.finder ? <><span className="pcard2__avatar" aria-hidden="true">{cf.finder.handle.replace(/^(?:@|u\/)/, '').slice(0, 1).toUpperCase()}</span>Found by {cf.finder.handle}</> : 'First finder not known yet'}</span>
                  </span>
                </button>
                <button type="button" className="pcard2__found" aria-pressed={found.has(cf.slug)} aria-label={found.has(cf.slug) ? 'Found. Mark as not found' : 'Mark as found'} onClick={() => toggleFoundFlip(cf.slug)}><Icon name="check" size={20} stroke={2} /></button>
              </div>
            ))}
          </div>
          <Button variant="glass" size="m" icon="close" iconOnly label="Close" className="pcarousel__close" onClick={() => { setPreview(null); opener.current?.focus({ preventScroll: true }); }} />
        </div>
      )}

      {/* Phone: Corner's bottom stack: the pills row, the category rail, then the bar (list toggle and search) */}
      {phone && (
        <div className="map-bottom">
          <div className="mpills">
            <button type="button" className="mpill" aria-pressed={filters.hideFound} onClick={() => setFilters({ ...filters, hideFound: !filters.hideFound })} aria-label={`Found ${foundTotal} of ${finds.length}. ${filters.hideFound ? 'Show' : 'Hide'} found finds`}>
              <Icon name="check" size={16} stroke={2} />Found <span className="tabular">{foundTotal}/{finds.length}</span>
            </button>
            {segView}
            {playingAs && <button type="button" className="mpill asmode-map" onClick={() => writeAs(null)} aria-label={`${AS_NAMES[playingAs]} mode is on: only what ${AS_NAMES[playingAs]} can get. Show both`}><span className="asmode-map__i" aria-hidden="true">{AS_NAMES[playingAs][0]}</span>{AS_NAMES[playingAs]}<Icon name="close" size={14} /></button>}
            <span className="mpills__fit">{fitBtn}</span>
          </div>
          <div className="mrail" role="group" aria-label="Find types">
            <button type="button" className="mrail__item" aria-pressed={!typeCount} onClick={() => setFilters({ ...filters, categories: [] })}>
              <span className="mrail__all" aria-hidden="true"><Icon name="grid" size={18} /></span><span className="mrail__label">All</span>
            </button>
            {categories.map((c) => (
              <button key={c.id} type="button" className="mrail__item" aria-pressed={filters.categories.includes(c.id)} onClick={() => railToggle(c.id)}>
                <Blip category={c.id} size={32} state={filters.categories.includes(c.id) ? 'selected' : 'default'} /><span className="mrail__label">{c.label}</span>
              </button>
            ))}
          </div>
          <div className="map-bar">
            <div className="map-toggle" role="group" aria-label="View">
              <button type="button" className="map-toggle__btn" aria-pressed={listSnap !== 'closed'} aria-label="List" onClick={() => setListSnap('full')}><Icon name="grid" size={22} solid={listSnap !== 'closed'} /></button>
              <button type="button" className="map-toggle__btn" aria-pressed={listSnap === 'closed'} aria-label="Map" onClick={() => { setListSnap('closed'); searchRef.current?.blur(); }}><Icon name="map" size={22} solid={listSnap === 'closed'} /></button>
            </div>
            <label className="map-search">
              <Icon name="search" size={22} />
              <span className="sr-only">Search finds</span>
              <input ref={searchRef} type="search" placeholder="Search or ask" value={search} enterKeyHint="search" autoComplete="off" onFocus={() => setListSnap('full')} onChange={(e) => setSearchFlip(e.target.value)} />
              {search && <button type="button" className="map-search__clear" aria-label="Clear search" onClick={() => { setSearchFlip(''); searchRef.current?.focus(); }}><Icon name="close" size={18} /></button>}
            </label>
          </div>
          <p className="map-credit">{credit}{checklistOn && ' Collectible locations: Game Checklists.'}</p>
        </div>
      )}

      {/* Phone: Apple Maps sheet, clip at the top */}
      {phone && (
        <Sheet snaps={findSnaps} snap={findSnap} onSnap={onFindSnap} closedId="closed" enabled inert={!selected} className="fsheet" label={shown ? shown.title : 'Find'} role="dialog">
          {shown && <SheetContent key={shown.slug} find={shown} meta={meta} titleId="sheet-title" onClose={closeFind} onShowOnMap={() => showOnMap(shown)} onCopy={() => copyLink(shown)} onShare={() => share(shown)} found={found.has(shown.slug)} onToggleFound={() => toggleFoundFlip(shown.slug)} chapter={chapter} />}
        </Sheet>
      )}
    </section>
  );
}

/** Hypelist's sort popover: two rows, the option left and its glyph right, growing out of its trigger. */
function SortMenu({ at, sort, onPick, onClose }: { at: MenuAt | null; sort: Sort; onPick: (s: Sort) => void; onClose: (restore: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => { const t = e.target as Element; if (!box.current?.contains(t) && !t.closest?.('[aria-controls="map-sort"]')) onClose(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(true); } };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true }));
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey, true); };
  }, []);
  const opts: { id: Sort; label: string; icon: 'arrow-down' | 'grid' }[] = [{ id: 'newest', label: 'Newest', icon: 'arrow-down' }, { id: 'az', label: 'A to Z', icon: 'grid' }];
  return (
    <div ref={box} id="map-sort" className="popover popover--sort" role="menu" aria-label="Sort finds" data-up={at?.up || undefined} data-right={at?.right || undefined} style={at ? ({ '--mx': `${at.x}px`, '--my': `${at.y}px` } as CSSProperties) : undefined}>
      {opts.map((o) => (
        <button key={o.id} type="button" role="menuitemradio" aria-checked={sort === o.id} className="msortrow" onClick={() => onPick(o.id)}>
          <span>{o.label}</span><Icon name={o.icon} size={18} />
        </button>
      ))}
    </div>
  );
}
