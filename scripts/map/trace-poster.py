# Our own Leonida map, traced by script from the official poster's pixels (decision MS2, docs/MAP.md "Our own map").
# Code only: colour rules, morphology and contour tracing. Nobody and no AI tool views the image (OS7, CONTENT-GUIDE
# rule 5); the output is checked by numbers here and by the owners by eye.
#
# Usage (Python 3 with numpy and opencv-contrib-python-headless, outside the repo):
#   node scripts/map/poster-rgb.mjs <poster.jpg> <work>/half.rgb     # sRGB pixels at half size, 2888 x 3951
#   python -I scripts/map/trace-poster.py <work>/half.rgb <out.svg>
#   node scripts/map/own-map.mjs <out.svg>                           # writes content/own-map.json
#
# Layers written (the same names as the hand-drawing template, so the SVG can also be edited by hand):
#   land (coastline of the mainland and every island), water-inland (lakes and enclosed water), urban (built-up
#   grey), beaches (sand), roads-highway / roads-main / roads-minor (white road lines, by width).
# Not traced: county and district borders, place names (no OCR), parks (the poster's greens are relief shading,
# not land use). Those come by hand.
import sys
import numpy as np
import cv2

W, H = 2888, 3951           # the half-size sRGB pixels
S = 5775 / 2888             # half-size px to poster px
FRAME = (187, 186, 5582, 7706)

src, out = sys.argv[1], sys.argv[2]
img = np.fromfile(src, dtype=np.uint8).reshape(H, W, 3).astype(np.int16)
x0, y0, x1, y1 = [int(v / S) for v in FRAME]
x0 += 4; y0 += 4; x1 -= 4; y1 -= 4
R, G, B = img[..., 0], img[..., 1], img[..., 2]
mx, mn = img.max(2), img.min(2)
inside = np.zeros((H, W), bool); inside[y0:y1, x0:x1] = True

# Colour rules, from the poster's measured clusters (k-means, 14 colours): six cyans are water (68%), greens and
# greys are land, near-white is roads and print, tan is sand.
water = (B - R > 70) & (B >= G - 2) & (B > 150)
white = mn > 228
grey = (mx - mn < 40) & (img.mean(2) > 120) & (img.mean(2) < 226)
green = (G >= B) & (G > R + 10) & ~white
tan = (R > G) & (G > B) & (R > 160) & (R - B > 30)
u8 = lambda m: m.astype(np.uint8) * 255
k = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))

# ---------------------------------------------------------------- land
land = u8(inside & ~water)
land = cv2.morphologyEx(land, cv2.MORPH_OPEN, k(3))    # print strokes and thin bridges go
land = cv2.morphologyEx(land, cv2.MORPH_CLOSE, k(5))   # small gaps close
n, lab, stats, _ = cv2.connectedComponentsWithStats(land, 8)
landish = green | grey | tan
keep = np.zeros(n, bool)
share = np.bincount(lab.ravel(), weights=landish.ravel(), minlength=n) / np.maximum(1, stats[:, cv2.CC_STAT_AREA])
whites = np.bincount(lab.ravel(), weights=white.ravel(), minlength=n) / np.maximum(1, stats[:, cv2.CC_STAT_AREA])
for i in range(1, n):
    a = stats[i, cv2.CC_STAT_AREA]
    # Land is mostly green, grey or sand; the legend box, the seal and printed titles are mostly white.
    if a >= 150 and share[i] >= 0.55 and whites[i] < 0.35:
        keep[i] = True
land = u8(keep[lab])
print(f"land: {keep.sum()} pieces kept of {n - 1}, {land.astype(bool).mean() * 100:.1f}% of the frame area")

def polys(mask, min_area, eps, holes=False):
    cs, hier = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    outer, inner = [], []
    if hier is None:
        return outer, inner
    for c, hh in zip(cs, hier[0]):
        if cv2.contourArea(c) < min_area:
            continue
        p = cv2.approxPolyDP(c, eps, True).reshape(-1, 2)
        if len(p) < 3:
            continue
        (inner if hh[3] >= 0 else outer).append(p)
    return outer, inner

land_o, land_h = polys(land, 60, 0.8)
lakes = [h for h in land_h if cv2.contourArea(h.reshape(-1, 1, 2).astype(np.int32)) >= 120]
print(f"land outlines: {len(land_o)}, lakes and enclosed water: {len(lakes)}")

inland = land.astype(bool)
urban = u8(grey & inland | (white & inland))
urban = cv2.morphologyEx(urban, cv2.MORPH_CLOSE, k(9))
urban = cv2.morphologyEx(urban, cv2.MORPH_OPEN, k(7))
urban_o, _ = polys(urban & land, 400, 1.2)
sand = cv2.morphologyEx(u8(tan & cv2.dilate(land, k(5)).astype(bool)), cv2.MORPH_OPEN, k(3))
sand = cv2.morphologyEx(sand, cv2.MORPH_CLOSE, k(5))
sand_o, _ = polys(sand, 80, 1.0)
print(f"urban areas: {len(urban_o)}, beaches: {len(sand_o)}")

# ---------------------------------------------------------------- roads
lines = u8(white & inside)
blobs = cv2.morphologyEx(lines, cv2.MORPH_OPEN, k(9))          # wide white areas (legend box, seal, big type)
lines[cv2.dilate(blobs, k(5)) > 0] = 0
near_land = cv2.dilate(land, k(25)) > 0                          # roads and bridges, not print out at sea
lines[~near_land] = 0
skel = cv2.ximgproc.thinning(lines) > 0
dist = cv2.distanceTransform(lines, cv2.DIST_L2, 3)

# Trace the skeleton into polylines between ends and junctions.
ys, xs = np.nonzero(skel)
on = set(zip(ys.tolist(), xs.tolist()))
NB = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
def nbrs(p):
    return [(p[0] + dy, p[1] + dx) for dy, dx in NB if (p[0] + dy, p[1] + dx) in on]
deg = {p: len(nbrs(p)) for p in on}
nodes = [p for p, d in deg.items() if d != 2]
seen = set()
paths = []
def walk(a, b):
    path = [a, b]
    seen.add((a, b)); seen.add((b, a))
    prev, cur = a, b
    while deg[cur] == 2:
        nxt = [q for q in nbrs(cur) if q != prev]
        if not nxt or (cur, nxt[0]) in seen:
            break
        seen.add((cur, nxt[0])); seen.add((nxt[0], cur))
        prev, cur = cur, nxt[0]
        path.append(cur)
    return path
for a in nodes:
    for b in nbrs(a):
        if (a, b) not in seen:
            paths.append(walk(a, b))
for p in on:  # closed loops with no node
    if deg[p] == 2 and not any((p, q) in seen for q in nbrs(p)):
        q = nbrs(p)[0]
        paths.append(walk(p, q))

# Drop print: whole skeleton pieces shorter than 60 half-size px (120 poster px) are letters, not roads.
comp_n, comp = cv2.connectedComponents(skel.astype(np.uint8), connectivity=8)
comp_len = np.bincount(comp[skel], minlength=comp_n)
roads = {"roads-highway": [], "roads-main": [], "roads-minor": []}
widths = []
for p in paths:
    if len(p) < 4 or comp_len[comp[p[0]]] < 60:
        continue
    wv = float(np.median([dist[y, x] for y, x in p]))
    widths.append(wv)
    cls = "roads-highway" if wv >= 2.4 else "roads-main" if wv >= 1.6 else "roads-minor"
    pts = cv2.approxPolyDP(np.array([[x, y] for y, x in p], np.int32).reshape(-1, 1, 2), 0.9, False).reshape(-1, 2)
    roads[cls].append(pts)
if widths:
    q = np.percentile(widths, [10, 50, 90])
    print(f"road segments: {len(widths)}; half-width p10/p50/p90 {q[0]:.2f}/{q[1]:.2f}/{q[2]:.2f}; " + ", ".join(f"{k} {len(v)}" for k, v in roads.items()))

# ---------------------------------------------------------------- SVG in poster px
fmt = lambda p: " ".join(f"{x * S:.1f},{y * S:.1f}" for x, y in p)
parts = [f'<svg xmlns="http://www.w3.org/2000/svg" width="5775" height="7900" viewBox="0 0 5775 7900">',
         '<!-- Traced by scripts/map/trace-poster.py from the official poster\'s pixels. Edit freely; keep layer names. -->',
         '<rect id="background-sea" width="5775" height="7900" fill="#05adc8"/>']
def layer(name, items, closed=True, style=""):
    parts.append(f'<g id="{name}" {style}>')
    for p in items:
        parts.append(f'<{"polygon" if closed else "polyline"} points="{fmt(p)}"/>')
    parts.append('</g>')
layer("land", land_o, True, 'fill="#cfd8c4"')
layer("water-inland", lakes, True, 'fill="#05adc8"')
layer("urban", urban_o, True, 'fill="#b9bfc4"')
layer("beaches", sand_o, True, 'fill="#e8d9a8"')
layer("roads-minor", roads["roads-minor"], False, 'fill="none" stroke="#fff" stroke-width="3"')
layer("roads-main", roads["roads-main"], False, 'fill="none" stroke="#fff" stroke-width="6"')
layer("roads-highway", roads["roads-highway"], False, 'fill="none" stroke="#ffd36b" stroke-width="10"')
for g in ("counties", "districts", "labels"):
    parts.append(f'<g id="{g}"></g>')
parts.append('</svg>')
open(out, "w").write("\n".join(parts))
print("wrote", out)
