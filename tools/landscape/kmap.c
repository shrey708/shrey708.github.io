/* Exact energy map of a QUBO, laid out as a Karnaugh map.
 *
 *   kmap Q.bin N BX TW TH out.bin
 *
 * Q.bin: N*N doubles, row-major, symmetric; Q[i][i] is the linear term.
 * Energy E(x) = sum_i Q_ii x_i + sum_{i<j} 2 Q_ij x_i x_j  (= x^T Q x for 0/1 x).
 * The low BX bits of the state index go on the x axis, the rest on y. Along
 * each axis states are placed in Gray-code order, so moving one cell changes
 * exactly one decision. Every state is visited once, in Gray-code order over
 * the whole index, with O(N) local-field updates per flip.
 * Output: TW*TH floats, the minimum energy of the states that fall in each
 * output cell (block min-pooling), then 3 doubles: global min, global max,
 * and the index of the best state.
 */
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <float.h>
static uint32_t inv_gray(uint32_t g) { uint32_t b = g; for (uint32_t s = 1; s < 32; s <<= 1) b ^= b >> s; return b; }
int main(int argc, char **argv) {
  if (argc != 7) { fprintf(stderr, "usage\n"); return 1; }
  int N = atoi(argv[2]), BX = atoi(argv[3]), TW = atoi(argv[4]), TH = atoi(argv[5]);
  int BY = N - BX;
  double *Q = malloc(sizeof(double) * N * N);
  FILE *f = fopen(argv[1], "rb"); if (fread(Q, sizeof(double), N * N, f) != (size_t)(N * N)) return 2; fclose(f);
  float *map = malloc(sizeof(float) * TW * TH);
  for (int i = 0; i < TW * TH; i++) map[i] = FLT_MAX;
  double *h = calloc(N, sizeof(double));   /* h[k] = sum_{j != k} Q[k][j] x_j */
  uint32_t x = 0; double E = 0, emin = DBL_MAX, emax = -DBL_MAX; uint32_t best = 0;
  uint64_t total = 1ull << N;
  uint32_t WX = 1u << BX, WY = 1u << BY, mx = WX - 1;
  for (uint64_t t = 0; t < total; t++) {
    if (t) {
      int k = __builtin_ctzll(t);            /* Gray code: flip bit k */
      int xk = (x >> k) & 1;
      double d = Q[k * N + k] + 2 * h[k];
      E += xk ? -d : d;
      x ^= 1u << k;
      double s = xk ? -1 : 1;
      for (int j = 0; j < N; j++) if (j != k) h[j] += s * Q[j * N + k];
    }
    if (E < emin) { emin = E; best = x; }
    if (E > emax) emax = E;
    uint32_t px = inv_gray(x & mx), py = inv_gray(x >> BX);
    int cx = (int)((uint64_t)px * TW / WX), cy = (int)((uint64_t)py * TH / WY);
    float *m = &map[cy * TW + cx];
    if (E < *m) *m = (float)E;
  }
  FILE *o = fopen(argv[6], "wb");
  fwrite(map, sizeof(float), TW * TH, o);
  double tail[3] = { emin, emax, (double)best };
  fwrite(tail, sizeof(double), 3, o); fclose(o);
  printf("states %llu  min %.4f  max %.4f  best %u\n", (unsigned long long)total, emin, emax, best);
  return 0;
}
