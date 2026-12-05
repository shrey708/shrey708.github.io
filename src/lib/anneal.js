// A six-node max-cut problem, written three ways: as a graph, as a QUBO, and
// as an Ising Hamiltonian. Also the exact energy levels of the annealing
// Hamiltonian H(s) = (1 - s) H0 + s HP for this problem, computed by
// diagonalisation. Run at build time; the page only displays the numbers.

// A triangular prism: two triangles joined by three rungs.
export const N = 6;
export const EDGES = [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3], [0, 3], [1, 4], [2, 5]];

export const cut = (z) => EDGES.reduce((c, [a, b]) => c + (((z >> a) ^ (z >> b)) & 1), 0);

// QUBO matrix Q with x^T Q x = -cut(x): Q_ii = -degree(i), Q_ij = 1 per edge.
export function quboMatrix() {
  const Q = Array.from({ length: N }, () => new Array(N).fill(0));
  for (const [a, b] of EDGES) {
    Q[a][b] = Q[b][a] = 1;
    Q[a][a] -= 1;
    Q[b][b] -= 1;
  }
  return Q;
}
export const quboValue = (Q, x) => x.reduce((s, xi, i) => s + x.reduce((t, xj, j) => t + Q[i][j] * xi * xj, 0), 0);

// Cyclic Jacobi eigenvalue method for a small symmetric matrix.
export function eigh(A) {
  const n = A.length;
  const a = A.map((r) => r.slice());
  const v = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (off < 1e-22) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = a.map((r, i) => [r[i], i]).sort((x, y) => x[0] - y[0]);
  return { values: order.map(([e]) => e), vectors: order.map(([, i]) => v.map((r) => r[i])) };
}

// A split and its mirror image (every node swapped) cut the same edges, and
// both H0 and HP treat them alike, so the anneal stays among states that weigh
// a split and its mirror equally. Working in that space (32 states) removes a
// level crossing that does not matter.
export function spectrum(steps = 41, levels = 6) {
  const M = 1 << N, full = M - 1;
  const reps = [];
  const index = new Map();
  for (let z = 0; z < M; z++) {
    const r = Math.min(z, z ^ full);
    if (!index.has(r)) { index.set(r, reps.length); reps.push(r); }
  }
  const D = reps.length;
  const hp = reps.map((z) => -cut(z));
  const best = Math.max(...reps.map(cut));
  const h0 = Array.from({ length: D }, () => new Array(D).fill(0));
  reps.forEach((z, p) => {
    for (let i = 0; i < N; i++) {
      const y = z ^ (1 << i);
      h0[index.get(Math.min(y, y ^ full))][p] -= 1;
    }
  });
  // Several different splits tie for best. At the end of the anneal they all
  // share the lowest energy, so the gap that matters is the one between the
  // ground state and the first level above that group.
  const m = reps.filter((z) => cut(z) === best).length;
  const rows = [];
  for (let k = 0; k < steps; k++) {
    const s = k / (steps - 1);
    const H = h0.map((r, i) => r.map((x, j) => (1 - s) * x + (i === j ? s * hp[i] : 0)));
    const { values, vectors } = eigh(H);
    const g = vectors[0];
    const pBest = reps.reduce((acc, z, i) => acc + (cut(z) === best ? g[i] * g[i] : 0), 0);
    rows.push({ s, e: values.slice(0, levels), gap: values[m] - values[0], pBest });
  }
  const minGap = rows.reduce((m, r) => (r.gap < m.gap ? r : m), rows[0]);
  return { rows, best, nBest: m * 2, groupSize: m, minGap };
}
