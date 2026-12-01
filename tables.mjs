// Two-phase Rubik's cube solver (Kociemba style) with iterative deepening over the total length.
// Cubie model and moves follow make.fun's cube.mjs (cubejs 1.3.2). Pure and deterministic: every
// search budget is a node count, never a clock reading.
import { Cube } from './cube.mjs';

const N = 18;
export const MV = [];
for (let m = 0; m < N; m += 1) {
  const c = new Cube();
  c.turn(m);
  MV.push({ cp: Int8Array.from(c.cp), co: Int8Array.from(c.co), ep: Int8Array.from(c.ep), eo: Int8Array.from(c.eo) });
}
export const FACE = new Int8Array(N);
export const AXIS = new Int8Array(N);
for (let m = 0; m < N; m += 1) {
  FACE[m] = (m / 3) | 0;
  AXIS[m] = FACE[m] % 3;
}
// U,D are axis 0; R,L axis 1; F,B axis 2 — a face pair on one axis is (0,3) (1,4) (2,5)
export const P2 = [];
for (let m = 0; m < N; m += 1) {
  const f = FACE[m];
  if (f === 0 || f === 3) P2.push(m);
  else if (m % 3 === 1) P2.push(m);
}

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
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
function permUnrank(r, n, out) {
  const avail = [];
  for (let i = 0; i < n; i += 1) avail.push(i);
  for (let i = 0; i < n; i += 1) {
    const f = FACT[n - 1 - i];
    const k = (r / f) | 0;
    r -= k * f;
    out[i] = avail[k];
    avail.splice(k, 1);
  }
  return out;
}

// The slice coordinate: the solved cube has the four E-slice edges at positions 8..11 (mask 3840),
// so that mask is index 0; the rest are ranked by mask, high mask first, so the ranking is a bijection.
export const SLICE_INDEX = new Int16Array(4096).fill(-1);
export const MASK_OF = new Int16Array(495);
{
  let count = 0;
  for (let mask = 0; mask < 4096; mask += 1) {
    let bits = 0;
    for (let b = 0; b < 12; b += 1) bits += (mask >> b) & 1;
    if (bits === 4) {
      SLICE_INDEX[mask] = 494 - count;
      count += 1;
    }
  }
  for (let mask = 0; mask < 4096; mask += 1) {
    const i = SLICE_INDEX[mask];
    if (i >= 0) MASK_OF[i] = mask;
  }
  if (SLICE_INDEX[3840] !== 0) throw new Error('slice ranking broken: solved mask is not index 0');
}
export function sliceOf(ep) {
  let mask = 0;
  for (let p = 0; p < 12; p += 1) if (ep[p] >= 8) mask |= 1 << p;
  return SLICE_INDEX[mask];
}
const POW3 = [1, 3, 9, 27, 81, 243, 729];
const POW2 = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
function twistOf(co) {
  let t = 0;
  for (let i = 0; i < 7; i += 1) t += co[i] * POW3[i];
  return t;
}
function flipOf(eo) {
  let f = 0;
  for (let i = 0; i < 11; i += 1) f += eo[i] * POW2[i];
  return f;
}

export function buildTables(verbose = false) {
  const t0 = Date.now();
  const twistMove = new Uint16Array(2187 * N);
  const flipMove = new Uint16Array(2048 * N);
  const sliceMove = new Uint16Array(495 * N);
  {
    const co = new Int8Array(8);
    const nco = new Int8Array(8);
    for (let s = 0; s < 2187; s += 1) {
      let x = s;
      let sum = 0;
      for (let i = 0; i < 7; i += 1) {
        co[i] = x % 3;
        sum += co[i];
        x = (x / 3) | 0;
      }
      co[7] = (3 - (sum % 3)) % 3;
      for (let m = 0; m < N; m += 1) {
        const mv = MV[m];
        for (let i = 0; i < 8; i += 1) nco[i] = (co[mv.cp[i]] + mv.co[i]) % 3;
        twistMove[s * N + m] = twistOf(nco);
      }
    }
    const eo = new Int8Array(12);
    const neo = new Int8Array(12);
    for (let s = 0; s < 2048; s += 1) {
      let x = s;
      let sum = 0;
      for (let i = 0; i < 11; i += 1) {
        eo[i] = x & 1;
        sum += eo[i];
        x >>= 1;
      }
      eo[11] = sum & 1;
      for (let m = 0; m < N; m += 1) {
        const mv = MV[m];
        for (let i = 0; i < 12; i += 1) neo[i] = (eo[mv.ep[i]] + mv.eo[i]) & 1;
        flipMove[s * N + m] = flipOf(neo);
      }
    }
    const ep = new Int8Array(12);
    const nep = new Int8Array(12);
    for (let s = 0; s < 495; s += 1) {
      const mask = MASK_OF[s];
      let oi = 0;
      let ni = 0;
      for (let i = 0; i < 12; i += 1) ep[i] = (mask >> i) & 1 ? 8 + oi++ : 0;
      for (let i = 0; i < 12; i += 1) if (ep[i] === 0) ep[i] = ni++;
      for (let m = 0; m < N; m += 1) {
        const mv = MV[m];
        for (let i = 0; i < 12; i += 1) nep[i] = ep[mv.ep[i]];
        sliceMove[s * N + m] = sliceOf(nep);
      }
    }
  }
  // (twist, flip) table: a third bound for phase 1, twice the pruning for half a second of build.
  const dTF = new Uint8Array(2187 * 2048).fill(255);
  {
    const queue = new Int32Array(2187 * 2048);
    let head = 0;
    let tail = 0;
    dTF[0] = 0;
    queue[tail++] = 0;
    while (head < tail) {
      const st = queue[head++];
      const t = (st / 2048) | 0;
      const f = st - t * 2048;
      const d = dTF[st] + 1;
      for (let m = 0; m < N; m += 1) {
        const ns = twistMove[t * N + m] * 2048 + flipMove[f * N + m];
        if (dTF[ns] === 255) { dTF[ns] = d; queue[tail++] = ns; }
      }
    }
  }
  const t1 = Date.now();
  const cpMove = new Uint16Array(40320 * N);
  const ep8Move = new Uint16Array(40320 * N);
  const spMove = new Uint8Array(24 * N);
  {
    const p8 = new Array(8);
    const q8 = new Array(8);
    for (let s = 0; s < 40320; s += 1) {
      permUnrank(s, 8, p8);
      for (let m = 0; m < N; m += 1) {
        const mv = MV[m];
        for (let i = 0; i < 8; i += 1) q8[i] = p8[mv.cp[i]];
        cpMove[s * N + m] = permRank(q8, 8);
        for (let i = 0; i < 8; i += 1) q8[i] = p8[mv.ep[i]];
        ep8Move[s * N + m] = permRank(q8, 8);
      }
    }
    const p4 = new Array(4);
    const q4 = new Array(4);
    for (let s = 0; s < 24; s += 1) {
      permUnrank(s, 4, p4);
      for (let m = 0; m < N; m += 1) {
        const mv = MV[m];
        for (let i = 0; i < 4; i += 1) q4[i] = p4[mv.ep[8 + i] - 8];
        spMove[s * N + m] = permRank(q4, 4);
      }
    }
  }
  const t2 = Date.now();

  function bfs2(size1, size2, move1, move2, moves) {
    const dist = new Uint8Array(size1 * size2).fill(255);
    const queue = new Int32Array(size1 * size2);
    let head = 0;
    let tail = 0;
    dist[0] = 0;
    queue[tail++] = 0;
    let maxd = 0;
    while (head < tail) {
      const s = queue[head++];
      const a = (s / size2) | 0;
      const b = s - a * size2;
      const d = dist[s] + 1;
      if (d > maxd) maxd = d;
      for (let k = 0; k < moves.length; k += 1) {
        const m = moves[k];
        const ns = move1[a * N + m] * size2 + move2[b * N + m];
        if (dist[ns] === 255) {
          dist[ns] = d;
          queue[tail++] = ns;
        }
      }
    }
    let unreached = 0;
    for (let i = 0; i < dist.length; i += 1) if (dist[i] === 255) unreached += 1;
    return { dist, maxd, unreached, reached: tail };
  }
  const allMoves = Array.from({ length: 18 }, (_, i) => i);
  const a = bfs2(2187, 495, twistMove, sliceMove, allMoves);
  const b = bfs2(2048, 495, flipMove, sliceMove, allMoves);
  const c = bfs2(40320, 24, cpMove, spMove, P2);
  const d = bfs2(40320, 24, ep8Move, spMove, P2);
  const t3 = Date.now();
  if (verbose) {
    console.log('dTS max', a.maxd, 'unreached', a.unreached, 'reached', a.reached);
    console.log('dFS max', b.maxd, 'unreached', b.unreached, 'reached', b.reached);
    console.log('dCpSp max', c.maxd, 'unreached', c.unreached, 'reached', c.reached);
    console.log('dEpSp max', d.maxd, 'unreached', d.unreached, 'reached', d.reached);
  }
  return {
    twistMove, flipMove, sliceMove, cpMove, ep8Move, spMove,
    dTS: a.dist, dFS: b.dist, dCpSp: c.dist, dEpSp: d.dist, dTF, SLICE_INDEX,
    timing: { coords: t1 - t0, permMoves: t2 - t1, bfs: t3 - t2 },
  };
}
