# Share of neighbouring non-empty cells that hold the same shape, vs chance.
#   python3 measure_patch.py VIDEO Y0 Y1 PITCH T1,T2,...
import sys, numpy as np, cv2
V, Y0, Y1, PITCH = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4])
TIMES = [float(x) for x in sys.argv[5].split(',')]
sys.argv = ['x', V, str(Y0), str(Y1), str(PITCH)]
exec(open(__file__.replace('measure_patch.py', 'measure_cells.py')).read().split('counts, tone, pix')[0])
same = tot = 0; chance = []
for tt in TIMES:
    cap.set(cv2.CAP_PROP_POS_MSEC, tt * 1000); ok, f = cap.read()
    art = f[Y0:Y0 + int(ROWS * PITCH), :int(COLS * PITCH)]
    small = cv2.resize(art, (COLS * C, ROWS * C), interpolation=cv2.INTER_AREA)
    dark = (255 - cv2.cvtColor(small, cv2.COLOR_BGR2GRAY).astype(float)) / 255
    L = np.array([[classify(dark[r*C:(r+1)*C, q*C:(q+1)*C]) for q in range(COLS)] for r in range(ROWS)])
    labs = L[L != 'empty']; _, cnt = np.unique(labs, return_counts=True); chance.append(((cnt / cnt.sum()) ** 2).sum())
    for dr, dq in ((0, 1), (1, 0)):
        a, b = L[:ROWS - dr, :COLS - dq], L[dr:, dq:]
        ok2 = (a != 'empty') & (b != 'empty'); tot += ok2.sum(); same += (ok2 & (a == b)).sum()
print('same-shape neighbours %.0f%%, chance %.0f%%' % (100 * same / tot, 100 * np.mean(chance)))
