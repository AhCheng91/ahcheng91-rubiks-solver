// rubiks-cube-solver-01: one run answers a set of ten scrambled cubes, as short as this search reaches.
//
// A cube is read from /input/<id>/cube.txt (Kociemba's facelet order) and answered as a move string in
// /output/<id>/solution.txt. The solver is two-phase: the BFS pruning tables are built first (about a
// second), then each cube gets an exact-length two-phase search that lowers its target total step by
// step, and at every G1 boundary phase 2 looks for the shortest answer that beats the best so far. Every
// budget is a node count and never a clock reading, so two runs of the same set answer byte for byte the
// same, and the wall budget is spent by work rather than by time.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { buildTables } from './tables.mjs';
import { makeExactSolver } from './search5.mjs';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Nodes for the whole set. This search runs about a million nodes a second, and the wall is 60 s for
// all ten cubes, so this leaves a wide margin; a cube that finds a short answer early hands its
// leftover nodes to the cubes after it.
const SET_NODES = 27_000_000;
const PER_CUBE_FLOOR = 2_500_000;
const MAX_DEPTH = 13;

const tables = buildTables();
const solver = makeExactSolver(tables);

const ids = readdirSync(INPUT).filter((name) => !name.startsWith('.')).sort();
let left = SET_NODES;
let answered = 0;
for (let index = 0; index < ids.length; index += 1) {
  const id = ids[index];
  const share = Math.max(PER_CUBE_FLOOR, Math.floor(left / (ids.length - index)));
  const cube = Cube.fromFacelets(readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim());
  let text = '';
  if (cube !== null) {
    const result = solver.solve(cube, share, MAX_DEPTH);
    left -= Math.min(share, result.nodes);
    if (result.moves !== null) {
      text = result.moves.map(moveName).join(' ');
      answered += 1;
    }
  } else {
    left -= share;
  }
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), text === '' ? '\n' : `${text}\n`);
}
process.stdout.write(`answered ${answered} of ${ids.length}\n`);
