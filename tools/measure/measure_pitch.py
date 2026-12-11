# Grid pitch and phase of the halftone, from full-resolution frames in the main phase.
import sys, json, numpy as np, cv2
cap = cv2.VideoCapture(sys.argv[1]); fps = cap.get(cv2.CAP_PROP_FPS)
Y0, Y1 = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (0, 1349)  # art region rows
TIMES = [float(x) for x in sys.argv[4].split(',')] if len(sys.argv) > 4 else [6, 8, 10, 12, 14, 16]
res = []
for t in TIMES:
    cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000); ok, f = cap.read()
    g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)[Y0:Y1].astype(float)
    ink = (g < 200).astype(float)
    out = {}
    for ax, name in ((0, 'x'), (1, 'y')):
        prof = ink.mean(axis=ax); p = prof - prof.mean()
        ac = np.correlate(p, p, 'full')[len(p) - 1:]; ac /= ac[0]
        k0 = 6 + int(np.argmax(ac[6:40]))
        # sub-pixel pitch from the spectrum peak near 1/k0
        F = np.abs(np.fft.rfft(p * np.hanning(len(p)))); fr = np.fft.rfftfreq(len(p))
        band = (fr > 1 / (k0 + 3)) & (fr < 1 / (k0 - 3))
        fpk = fr[band][np.argmax(F[band])]
        out[name] = dict(int_peak=k0, ac=round(float(ac[k0]), 3), pitch=round(1 / fpk, 3))
    res.append(dict(t=t, **out))
px = np.median([r['x']['pitch'] for r in res]); py = np.median([r['y']['pitch'] for r in res])
print(json.dumps(dict(per_frame=res, pitch_x=px, pitch_y=py, cells_across=round(ink.shape[1] / px, 1), fps=fps), indent=1))
