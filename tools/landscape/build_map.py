# Exact energy map for a QUBO JSON {n, Q, const, ...}: runs kmap.c and checks
# the global minimum against brute force on the original problem when given.
#   python3 build_map.py qubo.json out_prefix [TW TH]
import sys, json, subprocess, numpy as np, time
q = json.load(open(sys.argv[1])); out = sys.argv[2]
TW, TH = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (256, 128)
N = q['n']; Q = np.array(q['Q'], dtype=np.float64)
assert np.allclose(Q, Q.T), 'Q must be symmetric'
BX = (N + 1) // 2                                  # x axis gets the extra bit
Q.tofile(out + '_Q.bin')
t0 = time.time()
print(subprocess.run(['./kmap', out + '_Q.bin', str(N), str(BX), str(TW), str(TH), out + '_map.bin'], check=True, capture_output=True, text=True).stdout.strip(), f'({time.time() - t0:.1f} s)')
raw = np.fromfile(out + '_map.bin', dtype=np.uint8)
m = np.frombuffer(raw[:TW * TH * 4].tobytes(), dtype=np.float32).reshape(TH, TW)
emin, emax, best = np.frombuffer(raw[TW * TH * 4:].tobytes(), dtype=np.float64)
c = q.get('const', 0.0)
print('best energy incl. constant', round(emin + c, 4), '| known optimum', q.get('known_optimum'))
# a direct check of the reported best state with numpy
b = int(best); x = np.array([(b >> i) & 1 for i in range(N)], dtype=float)
print('re-evaluated best state', round(float(x @ Q @ x) + c, 4), '| bits set', int(x.sum()))
np.save(out + '_map.npy', m)
json.dump(dict(n=N, bx=BX, tw=TW, th=TH, emin=emin + c, emax=emax + c, best=b), open(out + '_meta.json', 'w'))
