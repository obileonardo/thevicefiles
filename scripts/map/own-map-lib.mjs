// Our own Leonida map (decision MS2, docs/MAP.md "Our own map"): turns a hand-drawn SVG into the vector data the map
// draws itself (content/own-map.json). No dependencies: Figma and Illustrator SVG exports are plain enough for a small
// reader. Shapes keep the official poster's pixel space (5775 x 7900), so every pin lines up without moving.
//
// What it reads: <g id="layer"> groups named after the layers in LAYERS (nested groups inherit their layer), and inside
// them <path>, <rect>, <circle>, <ellipse>, <polygon>, <polyline>, <line>, with any transform on them or their groups.
// Curves and arcs are flattened to points, then simplified to within 1.5 px.

export const WIDTH = 5775;
export const HEIGHT = 7900;

/** Layer ids in drawing order (bottom first), and what each holds. */
export const LAYERS = {
  land: 'polygon', 'water-inland': 'polygon', parks: 'polygon', wetlands: 'polygon', beaches: 'polygon', urban: 'polygon', airports: 'polygon',
  'roads-minor': 'line', 'roads-main': 'line', 'roads-highway': 'line', bridges: 'line',
  counties: 'polygon', districts: 'polygon', labels: 'point',
};
const IGNORED = new Set(['guide-poster', 'guide-frame', 'background-sea']);

// ---------------------------------------------------------------- XML, enough for SVG exports
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
function parseXml(text) {
  const root = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[\s\S]*?>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    if (!m[2]) continue;
    const attrs = {};
    for (const a of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decode(a[2] ?? a[3]);
    const node = { name: m[2].replace(/^svg:/, ''), attrs, children: [] };
    stack.at(-1).children.push(node);
    if (!m[4]) stack.push(node);
  }
  return root;
}

// ---------------------------------------------------------------- transforms (a b c d e f)
const I = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export function parseTransform(s) {
  let m = I;
  for (const t of (s ?? '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = t[2].split(/[\s,]+/).filter(Boolean).map(Number);
    let n = I;
    if (t[1] === 'matrix') n = v;
    else if (t[1] === 'translate') n = [1, 0, 0, 1, v[0], v[1] ?? 0];
    else if (t[1] === 'scale') n = [v[0], 0, 0, v[1] ?? v[0], 0, 0];
    else if (t[1] === 'rotate') {
      const r = (v[0] * Math.PI) / 180, c = Math.cos(r), s2 = Math.sin(r);
      n = [c, s2, -s2, c, 0, 0];
      if (v.length === 3) n = mul(mul([1, 0, 0, 1, v[1], v[2]], n), [1, 0, 0, 1, -v[1], -v[2]]);
    } else if (t[1] === 'skewX') n = [1, 0, Math.tan((v[0] * Math.PI) / 180), 1, 0, 0];
    else n = [1, Math.tan((v[0] * Math.PI) / 180), 0, 1, 0, 0];
    m = mul(m, n);
  }
  return m;
}

// ---------------------------------------------------------------- path data to point lists
const STEPS = 12; // points per curve segment before simplifying
function arcPoints(x1, y1, rx, ry, phi, large, sweep, x2, y2) {
  // SVG arc, endpoint to centre parametrisation (SVG 1.1 implementation notes F.6.5).
  if (!rx || !ry) return [[x2, y2]];
  rx = Math.abs(rx); ry = Math.abs(ry);
  const p = (phi * Math.PI) / 180, cp = Math.cos(p), sp = Math.sin(p);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
  const l = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / (rx * rx * y1p * y1p + ry * ry * x1p * x1p)));
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(2, Math.ceil((Math.abs(dt) / (Math.PI / 2)) * STEPS));
  const out = [];
  for (let i = 1; i <= n; i++) {
    const t = t1 + (dt * i) / n;
    out.push([cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp]);
  }
  return out;
}

/** Path data to sub-paths: { points, closed }. */
export function pathToLists(d) {
  const toks = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  const out = [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cur = null, lastC = null, lastQ = null;
  const num = () => Number(toks[i++]);
  const flag = () => { // arc flags may be written without separators ("011")
    const t = toks[i];
    if (t.length > 1 && /^[01]/.test(t)) { toks[i] = t.slice(1); return Number(t[0]); }
    i++; return Number(t);
  };
  const start = (nx, ny) => { cur = { points: [[nx, ny]], closed: false }; out.push(cur); };
  const add = (pts) => { if (!cur) start(x, y); cur.points.push(...pts); };
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase() && cmd !== 'z' ? 1 : 0;
    const C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { if (cur) { cur.closed = true; } x = sx; y = sy; cur = null; lastC = lastQ = null; if (i < toks.length && !/[a-zA-Z]/.test(toks[i])) i++; continue; }
    if (C === 'M') { x = ox + num(); y = oy + num(); sx = x; sy = y; start(x, y); cmd = rel ? 'l' : 'L'; lastC = lastQ = null; continue; }
    if (C === 'L') { x = ox + num(); y = oy + num(); add([[x, y]]); lastC = lastQ = null; continue; }
    if (C === 'H') { x = ox + num(); add([[x, y]]); lastC = lastQ = null; continue; }
    if (C === 'V') { y = (rel ? y : 0) + num(); add([[x, y]]); lastC = lastQ = null; continue; }
    if (C === 'C' || C === 'S') {
      let x1, y1;
      if (C === 'C') { x1 = ox + num(); y1 = oy + num(); } else { x1 = lastC ? 2 * x - lastC[0] : x; y1 = lastC ? 2 * y - lastC[1] : y; }
      const x2 = ox + num(), y2 = oy + num(), ex = ox + num(), ey = oy + num();
      const pts = [];
      for (let k = 1; k <= STEPS; k++) { const t = k / STEPS, u = 1 - t; pts.push([u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * ex, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ey]); }
      add(pts); lastC = [x2, y2]; lastQ = null; x = ex; y = ey; continue;
    }
    if (C === 'Q' || C === 'T') {
      let x1, y1;
      if (C === 'Q') { x1 = ox + num(); y1 = oy + num(); } else { x1 = lastQ ? 2 * x - lastQ[0] : x; y1 = lastQ ? 2 * y - lastQ[1] : y; }
      const ex = ox + num(), ey = oy + num();
      const pts = [];
      for (let k = 1; k <= STEPS; k++) { const t = k / STEPS, u = 1 - t; pts.push([u * u * x + 2 * u * t * x1 + t * t * ex, u * u * y + 2 * u * t * y1 + t * t * ey]); }
      add(pts); lastQ = [x1, y1]; lastC = null; x = ex; y = ey; continue;
    }
    if (C === 'A') {
      const rx = num(), ry = num(), phi = num(), large = flag(), sweep = flag(), ex = ox + num(), ey = oy + num();
      add(arcPoints(x, y, rx, ry, phi, large, sweep, ex, ey)); x = ex; y = ey; lastC = lastQ = null; continue;
    }
    i++; // unknown token: skip it
  }
  return out.filter((s) => s.points.length > 1);
}

const ellipse = (cx, cy, rx, ry) => Array.from({ length: 48 }, (_, k) => [cx + rx * Math.cos((k / 48) * 2 * Math.PI), cy + ry * Math.sin((k / 48) * 2 * Math.PI)]);
const nums = (s) => (s ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
function shapeLists(n) {
  const a = n.attrs, f = (k) => Number(a[k] ?? 0);
  switch (n.name) {
    case 'path': return pathToLists(a.d ?? '');
    case 'rect': { const x = f('x'), y = f('y'), w = f('width'), h = f('height'); return w && h ? [{ points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true }] : []; }
    case 'circle': return [{ points: ellipse(f('cx'), f('cy'), f('r'), f('r')), closed: true, centre: [f('cx'), f('cy')] }];
    case 'ellipse': return [{ points: ellipse(f('cx'), f('cy'), f('rx'), f('ry')), closed: true, centre: [f('cx'), f('cy')] }];
    case 'polygon': case 'polyline': { const v = nums(a.points), pts = []; for (let k = 0; k + 1 < v.length; k += 2) pts.push([v[k], v[k + 1]]); return [{ points: pts, closed: n.name === 'polygon' }]; }
    case 'line': return [{ points: [[f('x1'), f('y1')], [f('x2'), f('y2')]], closed: false }];
    default: return [];
  }
}

// ---------------------------------------------------------------- simplify (Douglas-Peucker)
export function simplify(pts, tol = 1.5) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const [ax, ay] = pts[s], [bx, by] = pts[e];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let best = -1, at = -1;
    for (let k = s + 1; k < e; k++) { const d = Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay)) / len; if (d > best) { best = d; at = k; } }
    if (best > tol) { keep[at] = 1; stack.push([s, at], [at, e]); }
  }
  return pts.filter((_, k) => keep[k]);
}
const round = (pts) => pts.map(([x, y]) => [Math.round(x), Math.round(y)]);

/** An SVG drawing to own-map features. Unknown layers are reported, not dropped silently. */
export function svgToFeatures(text) {
  const root = parseXml(text);
  const features = [];
  const unknown = new Set();
  const svg = root.children.find((c) => c.name === 'svg') ?? root;
  // A viewBox that is not at 0 0 (Figma exports a frame) moves everything back into the poster's space.
  const vb = nums(svg.attrs.viewBox);
  const base = vb.length === 4 ? [1, 0, 0, 1, -vb[0], -vb[1]] : I;
  const walk = (node, m, layer, name) => {
    const id = node.attrs.id ?? node.attrs['inkscape:label'] ?? node.attrs['data-name'];
    const here = mul(m, parseTransform(node.attrs.transform));
    let L = layer, N = name;
    if (id && !L) { const k = id.trim().toLowerCase().replace(/_/g, '-'); if (k in LAYERS) L = k; else if (IGNORED.has(k)) return; else if (node.name === 'g') unknown.add(id); }
    else if (id && L) N = id.replace(/_/g, ' ').replace(/-\d+$/, '').trim(); // a named shape or group inside a layer
    if (['defs', 'clipPath', 'mask', 'title', 'desc', 'style'].includes(node.name)) return;
    if (L) {
      for (const s of shapeLists(node)) {
        const kind = LAYERS[L];
        if (kind === 'point') {
          const c = s.centre ?? s.points.reduce((a, p) => [a[0] + p[0] / s.points.length, a[1] + p[1] / s.points.length], [0, 0]);
          const [x, y] = apply(here, c);
          features.push({ layer: L, kind, name: N ?? null, at: [Math.round(x), Math.round(y)] });
        } else {
          const pts = round(simplify(s.points.map((p) => apply(here, p))));
          if (pts.length < (kind === 'polygon' ? 3 : 2)) continue;
          features.push({ layer: L, kind, name: N ?? null, points: pts });
        }
      }
    }
    for (const c of node.children) walk(c, here, L, N);
  };
  walk(svg, base, null, null);
  return { features, unknown: [...unknown] };
}
