// Experimental fast two-phase solver.
//
// Phase 1 walks to G1 in exactly d1 moves, keeping only the twist/flip/slice coordinates (three
// table lookups a node). At every G1 leaf an exact-depth phase-2 search looks for a total that
// beats the best so far. d1 runs downward: a long phase 1 leaves a short, cheap phase 2, so the
// first pass lands a tight answer and later passes refine it. The move order is shuffled by a
// per-cube fixed seed, so a pass cut short by its node budget samples the tree evenly instead of
// spending everything on the U-first corner of it. Budgets are node counts, never clocks.
import { MV, FACE, P2 } from './tables.mjs';

const N = 18;
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const POW3 = [1, 3, 9, 27, 81, 243, 729];
const FACE_AXIS = new Int8Array(N);

function permRank(p, n, off = 0) {
  let r = 0;
  let used = 0;
  for (let i = 0; i < n; i += 1) {
    const pi = p[off + i];
    let smaller = 0;
    for (let j = 0; j < pi; j += 1) if (((used >> j) & 1) === 0) smaller += 1;
    r += smaller * FACT[n - 1 - i];
    used |= 1 << pi;
  }
  return r;
}

export function makeSolver(tab, options = {}) {
  const { twistMove, flipMove, sliceMove, cpMove, ep8Move, spMove, dTS, dFS, dTF, dCpSp, dEpSp, SLICE_INDEX } = tab;
  const MAXQ = options.maxP2 ?? 12;

  const cp0 = new Int8Array(8);
  const co0 = new Int8Array(8);
  const ep0 = new Int8Array(12);
  const eo0 = new Int8Array(12);
  const cp = new Int8Array(8);
  const co = new Int8Array(8);
  const ep = new Int8Array(12);
  const eo = new Int8Array(12);
  const tcp = new Int8Array(8);
  const tco = new Int8Array(8);
  const tep = new Int8Array(12);
  const teo = new Int8Array(12);

  const path = new Int8Array(24);
  const p2path = new Int8Array(24);
  const bestMoves = new Int8Array(24);
  const order = new Int8Array(N);
  let p2len = 0;
  let nodes = 0;
  let cap = Infinity;
  let best = null;
  let aborted = false;
  let d1now = 0;
  let qcp = 0;
  let qep = 0;
  let qsp = 0;
  let p2nodes = 0;
  let boundaries = 0;
  let p1nodes = 0;
  const sliceArr = [0, 0, 0, 0];

  function p2(left, lf) {
    if (left === 0) return qcp === 0 && qep === 0 && qsp === 0;
    nodes += 1;
    p2nodes += 1;
    if (nodes > cap) { aborted = true; return false; }
    for (let k = 0; k < 10; k += 1) {
      const m = P2[k];
      const f = FACE[m];
      if (f === lf) continue;
      if (lf >= 0 && f % 3 === lf % 3 && f < lf) continue;
      const ncp = cpMove[qcp * N + m];
      const nep = ep8Move[qep * N + m];
      const nsp = spMove[qsp * N + m];
      const a = dCpSp[ncp * 24 + nsp];
      const b = dEpSp[nep * 24 + nsp];
      if ((a > b ? a : b) > left - 1) continue;
      const ocp = qcp;
      const oep = qep;
      const osp = qsp;
      qcp = ncp;
      qep = nep;
      qsp = nsp;
      const k2 = p2len;
      p2path[k2] = m;
      p2len = k2 + 1;
      if (p2(left - 1, f)) return true;
      p2len = k2;
      qcp = ocp;
      qep = oep;
      qsp = osp;
      if (aborted) return false;
    }
    return false;
  }

  /** Replays the phase-1 path from the root cube and sets qcp/qep/qsp. */
  function replay(d1) {
    for (let i = 0; i < 8; i += 1) { cp[i] = cp0[i]; co[i] = co0[i]; }
    for (let i = 0; i < 12; i += 1) { ep[i] = ep0[i]; eo[i] = eo0[i]; }
    for (let k = 0; k < d1; k += 1) {
      const mv = MV[path[k]];
      for (let i = 0; i < 8; i += 1) { tcp[i] = cp[i]; tco[i] = co[i]; }
      for (let i = 0; i < 12; i += 1) { tep[i] = ep[i]; teo[i] = eo[i]; }
      for (let to = 0; to < 8; to += 1) {
        const from = mv.cp[to];
        cp[to] = tcp[from];
        co[to] = (tco[from] + mv.co[to]) % 3;
      }
      for (let to = 0; to < 12; to += 1) {
        const from = mv.ep[to];
        ep[to] = tep[from];
        eo[to] = (teo[from] + mv.eo[to]) & 1;
      }
    }
    qcp = permRank(cp, 8);
    qep = permRank(ep, 8);
    sliceArr[0] = ep[8] - 8; sliceArr[1] = ep[9] - 8; sliceArr[2] = ep[10] - 8; sliceArr[3] = ep[11] - 8;
    qsp = permRank(sliceArr, 4);
  }

  function boundary(d1, lf) {
    boundaries += 1;
    replay(d1);
    const a = dCpSp[qcp * 24 + qsp];
    const b = dEpSp[qep * 24 + qsp];
    const h = a > b ? a : b;
    const limit = (best === null ? 30 : best) - 1;
    if (d1 + h > limit) return;
    const topQ = Math.min(MAXQ, limit - d1);
    for (let q = h; q <= topQ; q += 1) {
      p2len = 0;
      if (p2(q, lf)) {
        best = d1 + q;
        for (let i = 0; i < d1; i += 1) bestMoves[i] = path[i];
        for (let k = 0; k < q; k += 1) bestMoves[d1 + k] = p2path[k];
        return;
      }
      if (aborted) return;
    }
  }

  /** Phase 1 to exactly `left` moves, entering G1 at the leaf. */
  function p1(t, f, s, left, lf) {
    if (left === 0) {
      if (t === 0 && f === 0 && s === 0) boundary(d1now, lf);
      return;
    }
    const top = (best === null ? 30 : best);
    for (let k = 0; k < N; k += 1) {
      const m = order[k];
      const fa = FACE[m];
      if (fa === lf) continue;
      if (lf >= 0 && fa % 3 === lf % 3 && fa < lf) continue;
      const nt = twistMove[t * N + m];
      const nf = flipMove[f * N + m];
      const ns = sliceMove[s * N + m];
      let h = dTS[nt * 495 + ns];
      const b = dFS[nf * 495 + ns];
      if (b > h) h = b;
      if (dTF !== undefined) { const c2 = dTF[nt * 2048 + nf]; if (c2 > h) h = c2; }
      if (h > left - 1) continue;
      if (d1now - left + 1 + h >= top) continue;
      p1nodes += 1;
      nodes += 1;
      if (nodes > cap) { aborted = true; return; }
      path[d1now - left] = m;
      p1(nt, nf, ns, left - 1, fa);
      if (aborted) return;
    }
  }

  function seedOf(cube) {
    let h = 2166136261;
    for (let i = 0; i < 12; i += 1) h = (h ^ (cube.cp[i % 8] * 7 + cube.co[i % 8] * 11 + cube.ep[i] * 13 + cube.eo[i] * 17 + i)) >>> 0;
    return h >>> 0;
  }

  function solve(cube, nodeCap = 5e7, maxD1 = 12, minD1 = 0, shuffle = true) {
    nodes = 0;
    p1nodes = 0;
    p2nodes = 0;
    boundaries = 0;
    cap = nodeCap;
    best = null;
    aborted = false;
    for (let m = 0; m < N; m += 1) order[m] = m;
    if (shuffle) {
      let x = seedOf(cube) | 1;
      for (let i = N - 1; i > 0; i -= 1) {
        x = (x * 1103515245 + 12345) & 0x7fffffff;
        const j = x % (i + 1);
        const tmp = order[i];
        order[i] = order[j];
        order[j] = tmp;
      }
    }
    for (let i = 0; i < 8; i += 1) { cp0[i] = cube.cp[i]; co0[i] = cube.co[i]; }
    for (let i = 0; i < 12; i += 1) { ep0[i] = cube.ep[i]; eo0[i] = cube.eo[i]; }
    let t = 0;
    for (let i = 0; i < 7; i += 1) t += cube.co[i] * POW3[i];
    let fl = 0;
    for (let i = 0; i < 11; i += 1) fl += cube.eo[i] << i;
    let m2 = 0;
    for (let p = 0; p < 12; p += 1) if (cube.ep[p] >= 8) m2 |= 1 << p;
    const t0 = t;
    const f0 = fl;
    const s0 = SLICE_INDEX[m2];
    const passes = Array.isArray(maxD1) ? maxD1 : (() => { const a = []; for (let d = maxD1; d >= minD1; d -= 1) a.push(d); return a; })();
    for (let k = 0; k < passes.length; k += 1) {
      const d1 = passes[k];
      if (best !== null && d1 >= best) continue;
      if (options.skipAt !== undefined && best !== null && best <= options.skipAt && k > 0) continue;
      d1now = d1;
      p1(t0, f0, s0, d1, -1);
      if (aborted) break;
    }
    return { best, nodes, p1nodes, p2nodes, boundaries, aborted, moves: best === null ? null : Array.from(bestMoves).slice(0, best) };
  }

  return { solve };
}

export { FACE_AXIS };
