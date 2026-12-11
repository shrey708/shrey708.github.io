# Stand-in QUBO for development: a 5-city TSP (first five cities of TSPLIB
# burma14, coordinates used as plain Euclidean points), 25 binary variables
# x[c,p] = city c visited at position p. Replaced by Shrey's own QUBO.
import itertools, json, numpy as np
C = np.array([[16.47, 96.10], [16.47, 94.44], [20.09, 92.54], [22.39, 93.37], [25.23, 97.24]])
n = len(C); N = n * n
D = np.linalg.norm(C[:, None] - C[None], axis=2)
A = 2.0 * D.max() * n          # constraint weight, large enough that every feasible tour beats every infeasible state
idx = lambda c, p: c * n + p
Q = np.zeros((N, N)); const = 0.0
def add_sq(vars_):            # A * (1 - sum x)^2 = A - 2A sum x + A sum x^2 + 2A sum_{i<j} x_i x_j
    global const
    const += A
    for v in vars_: Q[v, v] += -2 * A + A
    for a, b in itertools.combinations(vars_, 2): Q[a, b] += A; Q[b, a] += A
for c in range(n): add_sq([idx(c, p) for p in range(n)])
for p in range(n): add_sq([idx(c, p) for c in range(n)])
for c in range(n):
    for d in range(n):
        if c == d: continue
        for p in range(n):
            a, b = idx(c, p), idx(d, (p + 1) % n)
            Q[a, b] += D[c, d] / 2; Q[b, a] += D[c, d] / 2   # x^T Q x counts each off-diagonal pair twice
best = min(sum(D[t[i], t[(i + 1) % n]] for i in range(n)) for t in itertools.permutations(range(n)))
json.dump(dict(name='stand-in: 5-city TSP (burma14 cities 1-5, Euclidean)', n=N, const=const, Q=Q.tolist(),
               labels=[f'city {c + 1} at stop {p + 1}' for c in range(n) for p in range(n)], known_optimum=best), open('standin.json', 'w'))
print('N', N, 'A', round(A, 2), 'best tour', round(best, 4))
