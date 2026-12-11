# Palette (k-means) and per-cell shape classification of the reference, main phase only.
import sys, json, numpy as np, cv2
cap = cv2.VideoCapture(sys.argv[1])
Y0, Y1, PITCH = (int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4])) if len(sys.argv) > 4 else (0, 1349, 16.875)
T0, T1 = (float(sys.argv[5]), float(sys.argv[6])) if len(sys.argv) > 6 else (5.0, 18.6)
_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
COLS, ROWS = int(_w // PITCH), int((Y1 - Y0) // PITCH)
C = 16  # resample each cell to 16 x 16 px
def classify(cell):  # cell: 16x16 darkness in 0..1
    mx = cell.max()
    if mx < 0.12: return 'empty'
    m = (cell > max(0.12, 0.5 * mx)).astype(float)[1:15, 1:15]
    ink = m.mean()
    if ink < 0.04: return 'empty'
    inner = cell[1:15, 1:15]
    rp = inner.mean(axis=1); cp = inner.mean(axis=0)
    rflips = np.sum(np.abs(np.diff((rp > rp.mean()).astype(int))))
    if rflips >= 6 and rp.std() > 1.5 * cp.std(): return 'stripes'
    box = lambda y, x: m[y:y + 3, x:x + 3].mean()
    c = m[5:9, 5:9].mean()
    k = np.mean([box(1, 1), box(1, 10), box(10, 1), box(10, 10)])
    arms = np.mean([box(0, 5), box(11, 5), box(5, 0), box(5, 11)])
    if k > 0.55 and c < 0.45: return 'square with cut-out'
    if k > 0.55 or ink > 0.85: return 'solid square'
    if c > 0.5 and arms > 0.5 and m[2:5, 2:5].mean() < 0.4: return 'plus'
    if c < 0.35 and (arms > 0.35 or ink > 0.2): return 'ring'
    if c > 0.4 and ink < 0.2: return 'dot'
    if c > 0.4: return 'disc'
    return 'other'
counts, tone, pix = {}, {'saturated': 0, 'pale': 0}, []
times = np.arange(T0, T1, 0.5)
for t in times:
    cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000); ok, f = cap.read()
    art = f[Y0:Y0 + int(ROWS * PITCH), :int(COLS * PITCH)]
    small = cv2.resize(art, (COLS * C, ROWS * C), interpolation=cv2.INTER_AREA)
    L = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY).astype(float)
    dark = (255 - L) / 255
    for r in range(ROWS):
        for q in range(COLS):
            cell = dark[r * C:(r + 1) * C, q * C:(q + 1) * C]
            k = classify(cell); counts[k] = counts.get(k, 0) + 1
            if k != 'empty':
                lit = L[r * C:(r + 1) * C, q * C:(q + 1) * C][cell > 0.25]
                tone['pale' if lit.mean() > 165 else 'saturated'] += 1
    rgb = cv2.cvtColor(art, cv2.COLOR_BGR2RGB).reshape(-1, 3)
    pix.append(rgb[np.random.default_rng(int(t * 10)).choice(len(rgb), 6000, replace=False)])
total = sum(counts.values())
share = {k: round(100 * v / total, 1) for k, v in sorted(counts.items(), key=lambda kv: -kv[1])}
X = np.float32(np.concatenate(pix))
crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 100, 0.2)
_, lab, cen = cv2.kmeans(X, 5, None, crit, 5, cv2.KMEANS_PP_CENTERS)
n = np.bincount(lab.ravel(), minlength=5)
pal = sorted([('#%02x%02x%02x' % tuple(int(v) for v in c), round(100 * k / n.sum(), 1)) for c, k in zip(cen, n)], key=lambda x: -x[1])
nonempty = total - counts.get('empty', 0)
print(json.dumps(dict(frames=len(times), cells_per_frame=COLS * ROWS, shape_share_pct=share,
                      tone_of_filled_cells_pct={k: round(100 * v / nonempty, 1) for k, v in tone.items()},
                      palette_kmeans5=pal), indent=1))
