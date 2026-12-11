# Pacing and motion, every frame, for the reference or for our render.
#   python3 measure_flow.py VIDEO OUT.json [Y0 Y1 PITCH]
# Per frame: ink coverage (gray < 200), streak coherence (structure tensor),
# and DIS optical flow on the density field blurred by half a cell, at half
# resolution: median and 90th percentile speed in cells per second, median
# absolute vorticity (1/s), and net rotation about the centre (rad/s).
# Also the correlation of the blurred density with itself 15 and 30 frames
# later (how quickly the pattern renews), sampled every 5 frames.
import sys, json, numpy as np, cv2
cap = cv2.VideoCapture(sys.argv[1]); fps = cap.get(cv2.CAP_PROP_FPS)
Y0, Y1, PITCH = (int(sys.argv[3]), int(sys.argv[4]), float(sys.argv[5])) if len(sys.argv) > 5 else (0, 1349, 16.875)
S = 0.5
ph = PITCH * S
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
rows, dens_hist = [], []
prev = None
i = 0
while True:
    ok, f = cap.read()
    if not ok: break
    g = cv2.cvtColor(f[Y0:Y1], cv2.COLOR_BGR2GRAY)
    H, W = int(g.shape[0] * S), int(g.shape[1] * S)
    if i == 0:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); rx, ry = xx - W / 2, yy - H / 2; rr = np.hypot(rx, ry) + 1e-6
    cov = float((g < 200).mean())
    gh = cv2.resize(g, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32)
    gx = cv2.Sobel(gh, cv2.CV_32F, 1, 0); gy = cv2.Sobel(gh, cv2.CV_32F, 0, 1)
    jxx = cv2.GaussianBlur(gx * gx, (0, 0), 6); jyy = cv2.GaussianBlur(gy * gy, (0, 0), 6); jxy = cv2.GaussianBlur(gx * gy, (0, 0), 6)
    coh = np.sqrt((jxx - jyy) ** 2 + 4 * jxy ** 2) / (jxx + jyy + 1e-3)
    dens = cv2.GaussianBlur(255 - gh, (0, 0), ph / 2)
    d8 = cv2.normalize(dens, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
    row = dict(t=round(i / fps, 3), coverage=round(cov, 4), streak=round(float(coh.mean()), 3))
    if prev is not None and dens.std() > 2:
        fl = dis.calc(prev, d8, None) * fps
        u, v = fl[..., 0], fl[..., 1]
        mask = dens > np.percentile(dens, 40)
        cs = np.hypot(u, v)[mask] / ph
        vort = np.gradient(v, axis=1) - np.gradient(u, axis=0)
        ring = mask & (rr > 0.15 * W) & (rr < 0.5 * W)
        row.update(speed_med=round(float(np.median(cs)), 2), speed_p90=round(float(np.percentile(cs, 90)), 2),
                   vort_abs=round(float(np.median(np.abs(vort[mask]))), 3),
                   omega=round(float(np.median(((rx * v - ry * u) / rr ** 2)[ring])), 4) if ring.any() else None)
    prev = d8
    dens_hist.append(cv2.resize(dens, (W // 2, H // 2)))
    rows.append(row); i += 1
def corr(a, b):
    a = a - a.mean(); b = b - b.mean(); d = np.sqrt((a * a).sum() * (b * b).sum()); return float((a * b).sum() / d) if d else 0.0
decor = {lag: [dict(t=round(k / fps, 2), c=round(corr(dens_hist[k], dens_hist[k + lag]), 3)) for k in range(0, len(dens_hist) - lag, 5)] for lag in (15, 30)}
json.dump(dict(fps=fps, frames=rows, decorrelation=decor), open(sys.argv[2], 'w'))
print(len(rows), 'frames')
