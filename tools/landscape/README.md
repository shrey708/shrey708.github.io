# QUBO data for the home page background

The background runs a population of solvers on the QUBO in `public/data/qubo.json`
(fields: `n`, symmetric `Q` with the linear terms on the diagonal, `const`,
`labels`, `short`, `source`, and `known_optimum`).

`known_optimum` must be exact. For up to about 32 variables, check every state:

    gcc -O3 -march=native -o kmap kmap.c
    python3 build_map.py qubo.json out 256 128

`build_map.py` enumerates all 2^n states in Gray-code order (one bit flip and
an O(n) update per state) and prints the minimum, its state, and a numpy
re-evaluation of that state. `standin_qubo.py` builds the current stand-in:
a 5-city TSP on cities 1 to 5 of TSPLIB burma14, whose QUBO minimum (21.8276)
equals the best tour found by brute force over all permutations.
