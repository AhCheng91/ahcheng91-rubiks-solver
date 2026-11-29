// Exact-length two-phase search: for a target total T, phase 1 must hit G1 in exactly d1 moves and
// phase 2 must solve in exactly T-d1, so every branch is tight. T rises from the lower bound, so the
// first answer found is the shortest this search reaches. Deterministic: node budgets, no clock.
import { MV, FACE, P2, SLICE_INDEX } from './tables.mjs';

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const POW3 = [1, 3, 9, 27, 81, 243, 729];
function permRank(p, n) {
  let r = 0;
  let used = 0;
  for (let i = 0; i < n; i += 1) {
    let smaller = 0;
    const pi = p[i];
    for (let j = 0; j < pi; j += 1) if (((used >> j) & 1) === 0) smaller += 1;
    r += smaller * FACT[n - 1 - i];
    used |= 1 << pi;
  }
  return r;
}

export function makeExactSolver(tab) {
  const { twistMove, flipMove, sliceMove, cpMove, ep8Move, spMove, dTS, dFS, dCpSp, dEpSp } = tab;

  const cornerPos = [];
  const cornerSrc = [];
  const edgePos = [];
  const edgeSrc = [];
  for (let m = 0; m < 18; m += 1) {
    const mv = MV[m];
    const cpl = [];
    for (let i = 0; i < 8; i += 1) if (mv.cp[i] !== i || mv.co[i] !== 0) cpl.push(i);
    const cps = cpl.map((p) => cpl.indexOf(mv.cp[p]));
    const epl = [];
    for (let i = 0; i < 12; i += 1) if (mv.ep[i] !== i || mv.eo[i] !== 0) epl.push(i);
    const eps = epl.map((p) => epl.indexOf(mv.ep[p]));
    cornerPos.push(cpl);
    cornerSrc.push(cps);
    edgePos.push(epl);
    edgeSrc.push(eps);
  }

  const cp = new Int8Array(8);
  const co = new Int8Array(8);
  const ep = new Int8Array(12);
  const eo = new Int8Array(12);
  const snaps = [];
  for (let i = 0; i < 64; i += 1) snaps.push(new Int8Array(16));

  let twist = 0;
  let flip = 0;
  let slice = 0;
  let cpIdx = 0;
  let nodes = 0;
  let budget = 0;
  let found = null;
  const outPath = [];
  const p2path = [];

  function load(cube) {
    for (let i = 0; i < 8; i += 1) {
      cp[i] = cube.cp[i];
      co[i] = cube.co[i];
    }
    for (let i = 0; i < 12; i += 1) {
      ep[i] = cube.ep[i];
      eo[i] = cube.eo[i];
    }
    let t = 0;
    for (let i = 0; i < 7; i += 1) t += co[i] * POW3[i];
    let fl = 0;
    for (let i = 0; i < 11; i += 1) fl += eo[i] << i;
    let mask = 0;
    for (let p = 0; p < 12; p += 1) if (ep[p] >= 8) mask |= 1 << p;
    twist = t;
    flip = fl;
    slice = SLICE_INDEX[mask];
    cpIdx = permRank([cp[0], cp[1], cp[2], cp[3], cp[4], cp[5], cp[6], cp[7]], 8);
  }

  function apply(m, d) {
    const cpl = cornerPos[m];
    const csrc = cornerSrc[m];
    const epl = edgePos[m];
    const esrc = edgeSrc[m];
    const mv = MV[m];
    const st = snaps[d];
    for (let k = 0; k < 4; k += 1) {
      st[k] = cp[cpl[k]];
      st[4 + k] = co[cpl[k]];
      st[8 + k] = ep[epl[k]];
      st[12 + k] = eo[epl[k]];
    }
    for (let k = 0; k < 4; k += 1) {
      const p = cpl[k];
      cp[p] = st[csrc[k]];
      co[p] = (st[4 + csrc[k]] + mv.co[p]) % 3;
      const e = epl[k];
      ep[e] = st[8 + esrc[k]];
      eo[e] = (st[12 + esrc[k]] + mv.eo[e]) & 1;
    }
    twist = twistMove[twist * 18 + m];
    flip = flipMove[flip * 18 + m];
    slice = sliceMove[slice * 18 + m];
    cpIdx = cpMove[cpIdx * 18 + m];
  }
  function undo(m, d) {
    const cpl = cornerPos[m];
    const epl = edgePos[m];
    const st = snaps[d];
    for (let k = 0; k < 4; k += 1) {
      cp[cpl[k]] = st[k];
      co[cpl[k]] = st[4 + k];
      ep[epl[k]] = st[8 + k];
      eo[epl[k]] = st[12 + k];
    }
  }

  let qcp = 0;
  let qep = 0;
  let qsp = 0;
  function p2(depthLeft, lf) {
    if (depthLeft === 0) return qcp === 0 && qep === 0 && qsp === 0;
    for (let k = 0; k < 10; k += 1) {
      const m = P2[k];
      const f = FACE[m];
      if (f === lf) continue;
      if (lf >= 0 && f % 3 === lf % 3 && f < lf) continue;
      const ncp = cpMove[qcp * 18 + m];
      const nep = ep8Move[qep * 18 + m];
      const nsp = spMove[qsp * 18 + m];
      const a = dCpSp[ncp * 24 + nsp];
      const b = dEpSp[nep * 24 + nsp];
      if ((a > b ? a : b) > depthLeft - 1) continue;
      nodes += 1;
      if (nodes > budget) return false;
      const ocp = qcp;
      const oep = qep;
      const osp = qsp;
      qcp = ncp;
      qep = nep;
      qsp = nsp;
      p2path.push(m);
      const ok = p2(depthLeft - 1, f);
      if (ok) return true;
      p2path.pop();
      qcp = ocp;
      qep = oep;
      qsp = osp;
      if (nodes > budget) return false;
    }
    return false;
  }

  function enterG1() {
    qcp = cpIdx;
    qep = permRank([ep[0], ep[1], ep[2], ep[3], ep[4], ep[5], ep[6], ep[7]], 8);
    qsp = permRank([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8], 4);
  }

  let target = 0;
  let curDepth = 0;
  function p1(depthLeft, lf, p2Limit) {
    if (depthLeft === 0) {
      if (twist !== 0 || flip !== 0 || slice !== 0) return false;
      enterG1();
      const a = dCpSp[qcp * 24 + qsp];
      const b = dEpSp[qep * 24 + qsp];
      if ((a > b ? a : b) > p2Limit) return false;
      p2path.length = 0;
      if (p2(p2Limit, lf)) {
        found = outPath.concat(p2path);
        return true;
      }
      return false;
    }
    const a0 = dTS[twist * 495 + slice];
    const b0 = dFS[flip * 495 + slice];
    if ((a0 > b0 ? a0 : b0) > depthLeft) return false;
    nodes += 1;
    if (nodes > budget) return false;
    for (let m = 0; m < 18; m += 1) {
      const f = FACE[m];
      if (f === lf) continue;
      if (lf >= 0 && f % 3 === lf % 3 && f < lf) continue;
      const ot = twist;
      const of = flip;
      const os = slice;
      const oc = cpIdx;
      apply(m, curDepth - depthLeft);
      outPath.push(m);
      const hit = p1(depthLeft - 1, f, p2Limit);
      outPath.pop();
      undo(m, curDepth - depthLeft);
      twist = ot;
      flip = of;
      slice = os;
      cpIdx = oc;
      if (hit) return true;
      if (nodes > budget) return false;
    }
    return false;
  }

  /**
   * Improving search: phase 1 walks to the G1 subgroup (depth limit rising), and at every boundary it
   * reaches phase 2 looks for the shortest answer that would beat the best so far. Budgets are node
   * counts, so the answer is the same on every run.
   */
  function solve(cube, nodeBudget = 3000000, maxDepth = 12) {
    nodes = 0;
    budget = nodeBudget;
    found = null;
    outPath.best = null;
    let best = null;
    for (let d = 1; d <= maxDepth; d += 1) {
      load(cube);
      outPath.length = 0;
      curDepth = d;
      walk(d, -1, 0, best);
      if (outPath.best) best = outPath.best;
      if (best !== null && best.length <= 16) break;
      if (nodes > budget) break;
    }
    return { moves: best, nodes, len: best ? best.length : 0 };
  }

  function walk(depthLeft, lf, depthUsed, bestIn) {
    if (found === null && bestIn !== null) found = bestIn;
    if (twist === 0 && flip === 0 && slice === 0) {
      enterG1();
      const a = dCpSp[qcp * 24 + qsp];
      const b = dEpSp[qep * 24 + qsp];
      const h = a > b ? a : b;
      const room = (found === null ? 22 : found.length - 1) - depthUsed;
      for (let L = h; L <= Math.min(room, 18); L += 1) {
        enterG1();
        p2path.length = 0;
        if (p2(L, lf)) {
          found = outPath.concat(p2path);
          outPath.best = found;
          break;
        }
        if (nodes > budget) return;
      }
      return;
    }
    if (depthLeft === 0) return;
    const a0 = dTS[twist * 495 + slice];
    const b0 = dFS[flip * 495 + slice];
    if ((a0 > b0 ? a0 : b0) > depthLeft) return;
    nodes += 1;
    if (nodes > budget) return;
    for (let m = 0; m < 18; m += 1) {
      const f = FACE[m];
      if (f === lf) continue;
      if (lf >= 0 && f % 3 === lf % 3 && f < lf) continue;
      const ot = twist;
      const of = flip;
      const os = slice;
      const oc = cpIdx;
      apply(m, depthUsed);
      outPath.push(m);
      walk(depthLeft - 1, f, depthUsed + 1, found);
      outPath.pop();
      undo(m, depthUsed);
      twist = ot;
      flip = of;
      slice = os;
      cpIdx = oc;
      if (nodes > budget) return;
    }
  }

  return { solve };
}
