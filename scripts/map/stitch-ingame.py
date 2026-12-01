# Stitch screenshots of the in-game pause map into one image (decision IM1, docs/MAP.md). Code only: nobody and no AI
# tool views the screenshots or the result (OS7); the owners check it by eye.
#
# Every shot is taken at the same map zoom, so neighbours differ by a shift only. Each pair that overlaps is matched by
# phase correlation on edges (robust to the map's flat colours); the shifts are then solved together by least squares,
# so small errors spread out instead of adding up along a row. Things that sit at the same spot on screen in every
# shot (cursor, legend, buttons) are found as the pixels that do not change between shots and masked out; where shots
# overlap, the median of the unmasked pixels is kept.
#
#   python -I scripts/map/stitch-ingame.py <folder of PNG/JPG> <out.png> [--report report.json] [--crop L,T,R,B]
#
# --crop drops a share of each edge of every shot before matching (default 0.05,0.09,0.14,0.05: GTA VI's pause map on
# PS5 at 3840x2160, where the top tabs and clock, the left filter column, the money and button hints on the right and
# the road-name tag at the bottom are see-through, so they change with the map and the unchanging-pixel test misses them).
# Needs numpy and opencv-contrib-python-headless (or opencv-python-headless). Keep inputs and output outside the repo.
import sys, json, glob, os
import numpy as np
import cv2

def load(folder):
    files = sorted(sum((glob.glob(os.path.join(folder, e)) for e in ("*.png", "*.PNG", "*.jpg", "*.JPG", "*.jpeg")), []))
    if len(files) < 2:
        sys.exit(f"need at least 2 screenshots in {folder}, found {len(files)}")
    imgs = [cv2.imread(f, cv2.IMREAD_COLOR) for f in files]
    sizes = {i.shape[:2] for i in imgs}
    if len(sizes) != 1:
        sys.exit(f"screenshots differ in size: {sizes}")
    return files, imgs

def static_mask(imgs):
    """Pixels that never change between shots are screen furniture, not map: True where the map shows."""
    g = np.stack([cv2.cvtColor(i, cv2.COLOR_BGR2GRAY).astype(np.int16) for i in imgs])
    spread = g.max(0) - g.min(0)
    fixed = (spread <= 3).astype(np.uint8)
    fixed = cv2.morphologyEx(fixed, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    fixed = cv2.dilate(fixed, np.ones((9, 9), np.uint8))
    return fixed == 0

def edges(img, mask):
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    e = cv2.magnitude(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1))
    e[~mask] = 0
    return e

def pair_shift(ea, eb, scale=0.5):
    """Shift of b relative to a (b's origin in a's frame), and a confidence."""
    a = cv2.resize(ea, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    b = cv2.resize(eb, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    win = cv2.createHanningWindow(a.shape[::-1], cv2.CV_32F)
    (dx, dy), resp = cv2.phaseCorrelate(a, b, win)
    return np.array([-dx / scale, -dy / scale]), float(resp)

def verify(ia, ib, shift, mask):
    """Mean absolute difference where a and b overlap at this shift (lower is better) and the overlap share."""
    h, w = ia.shape[:2]
    dx, dy = int(round(shift[0])), int(round(shift[1]))
    x0, y0, x1, y1 = max(0, dx), max(0, dy), min(w, w + dx), min(h, h + dy)
    if x1 - x0 < 32 or y1 - y0 < 32:
        return 1e9, 0.0
    a = ia[y0:y1, x0:x1].astype(np.int16); b = ib[y0 - dy:y1 - dy, x0 - dx:x1 - dx].astype(np.int16)
    m = mask[y0:y1, x0:x1] & mask[y0 - dy:y1 - dy, x0 - dx:x1 - dx]
    if m.sum() < 1000:
        return 1e9, 0.0
    return float(np.abs(a - b)[m].mean()), (x1 - x0) * (y1 - y0) / (w * h)

def main():
    folder, out = sys.argv[1], sys.argv[2]
    report_path = sys.argv[sys.argv.index("--report") + 1] if "--report" in sys.argv else None
    crop = [float(v) for v in (sys.argv[sys.argv.index("--crop") + 1] if "--crop" in sys.argv else "0.05,0.09,0.14,0.05").split(",")]
    files, imgs = load(folder)
    h, w = imgs[0].shape[:2]
    mask = static_mask(imgs)
    edge = np.zeros((h, w), bool)
    edge[int(h * crop[1]):h - int(h * crop[3]), int(w * crop[0]):w - int(w * crop[2])] = True
    mask &= edge
    E = [edges(i, mask) for i in imgs]
    n = len(imgs)
    links = []
    for i in range(n):
        for j in range(i + 1, n):
            s0, resp = pair_shift(E[i], E[j])
            # Phase correlation is periodic: a shift is only known up to a whole image width or height, so try each
            # wrap and keep the one whose overlap matches best.
            best = None
            for kx in (-1, 0, 1):
                for ky in (-1, 0, 1):
                    s = s0 + np.array([kx * w, ky * h])
                    mad, ov = verify(imgs[i], imgs[j], s, mask)
                    if ov >= 0.08 and (best is None or mad < best[1]):
                        best = (s, mad, ov)
            if best and best[1] < 18:
                links.append((i, j, best[0], resp, best[1], best[2]))
    # Least squares: position[j] - position[i] = shift, with position[0] = 0, weighted by overlap and match quality.
    rows, rhs, wts = [], [], []
    for i, j, s, resp, mad, ov in links:
        for k in range(2):
            r = np.zeros(2 * n); r[2 * j + k] = 1; r[2 * i + k] = -1
            rows.append(r); rhs.append(s[k]); wts.append(ov / (1 + mad))
    for k in range(2):
        r = np.zeros(2 * n); r[k] = 1; rows.append(r); rhs.append(0); wts.append(100)
    A, b, W = np.array(rows), np.array(rhs), np.sqrt(np.array(wts))
    pos = np.linalg.lstsq(A * W[:, None], b * W, rcond=None)[0].reshape(n, 2)
    linked = {i for l in links for i in l[:2]}
    unplaced = [files[i] for i in range(n) if i not in linked]
    resid = [float(np.abs((pos[j] - pos[i]) - s).max()) for i, j, s, *_ in links]
    # Compose: median of the shots that cover each pixel, screen furniture left out.
    pos -= pos.min(0)
    P = np.round(pos).astype(int)
    W_, H_ = int(P[:, 0].max() + w), int(P[:, 1].max() + h)
    # Built in bands of rows, so a batch of 4K shots never needs every shot as a full-size mosaic layer at once.
    med = np.zeros((H_, W_, 3), np.uint8)
    hole = np.zeros((H_, W_), bool)
    band = 256
    for y0 in range(0, H_, band):
        y1 = min(H_, y0 + band)
        layers = []
        for (x, y), img in zip(P, imgs):
            a, b = max(y0, y), min(y1, y + h)
            if a >= b:
                continue
            layer = np.full((y1 - y0, W_, 3), np.nan, np.float32)
            part = img[a - y:b - y].astype(np.float32); part[~mask[a - y:b - y]] = np.nan
            layer[a - y0:b - y0, x:x + w] = part
            layers.append(layer)
        if not layers:
            hole[y0:y1] = True
            continue
        with np.errstate(all="ignore"):
            m = np.nanmedian(np.stack(layers), axis=0) if len(layers) > 1 else layers[0]
        hole[y0:y1] = np.isnan(m).any(2)
        med[y0:y1] = np.nan_to_num(m, nan=0).astype(np.uint8)
    cv2.imwrite(out, med)
    rep = {"shots": n, "shot_size": [w, h], "links": len(links), "unplaced": unplaced, "max_residual_px": max(resid) if resid else None,
           "mosaic_size": [W_, H_], "holes_share": float(hole.mean()), "masked_share_per_shot": float((~mask).mean()),
           "positions": {os.path.basename(f): [int(x), int(y)] for f, (x, y) in zip(files, P)}}
    print(json.dumps(rep, indent=1))
    if report_path:
        json.dump(rep, open(report_path, "w"), indent=1)

if __name__ == "__main__":
    main()
