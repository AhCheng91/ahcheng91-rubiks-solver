// rubiks-cube-solver-01: one run answers a set of ten scrambled cubes, as short as this search
// reaches inside the set's wall.
//
// A cube is read from /input/<id>/cube.txt (Kociemba's facelet order) and answered as a move string
// in /output/<id>/solution.txt. The solver is two-phase: the pruning tables are built once (about a
// second), then every cube gets exact-length phase-1 searches for d1 = 12 and 13: phase 1 walks to
// G1 in exactly d1 moves and every G1 leaf runs an exact phase-2 search for a total that beats the
// best so far. A long phase 1 leaves a short, cheap phase 2, so those passes find the short answers.
// Once a cube is answered in 17 moves or fewer the deeper passes are skipped: that answer is close to
// the best this search can reach, and the wall is the wall.
//
// Every budget below is a node count, never a clock reading: two runs of the same set answer byte
// for byte the same, and the wall is spent by work rather than by time.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { buildTables } from './tables.mjs';
import { makeSolver } from './search6.mjs';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Nodes for the whole set. This search runs about two million nodes a second against a 60 s wall for
// all ten cubes; a cube whose answer comes cheap hands its leftover nodes to the cubes after it.
const SET_NODES = 75_000_000;
const PER_CUBE_FLOOR = 4_000_000;
const PASSES = [12, 13];

const tables = buildTables();
const solver = makeSolver(tables, { skipAt: 17 });

const ids = readdirSync(INPUT).filter((name) => !name.startsWith('.')).sort();
let left = SET_NODES;
for (let index = 0; index < ids.length; index += 1) {
  const id = ids[index];
  const share = Math.max(PER_CUBE_FLOOR, Math.floor(left / (ids.length - index)));
  const cube = Cube.fromFacelets(readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim());
  let text = '';
  if (cube !== null) {
    const result = solver.solve(cube, share, PASSES, 0);
    left -= Math.min(share, result.nodes);
    if (result.moves !== null) text = result.moves.map(moveName).join(' ');
  } else {
    left -= share;
  }
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), text === '' ? '\n' : `${text}\n`);
}
