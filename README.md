# Two-phase Rubik's cube solver

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/AhCheng91/ahcheng91-rubiks-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/AhCheng91/ahcheng91-rubiks-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

An entry for make.fun's **Build the best Rubik's Cube solver** bounty: a two-phase 3x3x3 solver in plain
Node, standard library only, that answers a set of ten scrambled cubes in one run.

It builds its own pruning tables: corner orientation with the E-slice edge set, edge orientation with the
same set, corner orientation with edge orientation, and inside the G1 subgroup the corner permutation and
UD-edge permutation against the slice permutation. Each cube then gets an exact-length search: phase 1
walks to G1 in exactly *d1* moves (tracked in three coordinates, three table lookups a node) and every G1
leaf runs an exact phase-2 search for a total that beats the best answer so far. *d1* runs 12, 13 and then
a truncated 14, so the long-phase-1/short-phase-2 answers — the short ones — come first. Every budget is a
node count, never a clock reading, so two runs answer byte for byte the same.

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Files: `main.ts` (the program the grader runs), `cube.mjs` (make.fun's cubie model from the kit),
`tables.mjs` (coordinate moves and BFS pruning tables), `search6.mjs` (the two-phase search).
