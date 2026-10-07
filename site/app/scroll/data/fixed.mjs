// Fixed-point deep dive: Q.8 activations, one int8 row and its matrix's shift, a neuron's raw sum and the one shift
// for the whole vector, and the norm gain and 1/sqrt(d_head) folded into W_q (layer 1, neuron 251 of the MLP,
// at " BELT" in TELL ME A JOKE).
import { run } from '../../../machine/engine.mjs';

// trained float weights before folding (train/out/v3t/model.pt): layer 1 W_q row 0, columns 0-4, and the norm gain g1
const FOLD = { w: [-0.0673, -0.0383, -0.0122, -0.0418, 0.0059], g: [0.6776, 0.7092, 0.6691, 0.7371, 0.7936] };

const bank = (B, x) => { let o = B.base; for (let k = 0; k < B.th.length; k++) if (B.cmp === '>=' ? x >= B.th[k] : x > B.th[k]) o = (o + B.delta[k]) | 0; return o; };
function norm(M, x) {
  let S = 0; for (let i = 0; i < M.d; i++) { const xs = x[i] >> M.C.NORM_PRE; S = (S + Math.imul(xs, xs)) | 0; }
  const inv = bank(M.RSQRT, (S / M.d) | 0);
  return Array.from(x, (v) => Math.imul(v, inv) >> M.C.INV_SHIFT);
}

export default function (M, ctx) {
  let st = null;
  for (const s of run(M, ctx.prompt)) if (M.tokens[s.input] === ' BELT') { st = s; break; }
  const L0 = M.layers[0], tr = st.trace.layers[0], d = M.d;
  const n = norm(M, tr.x1);                                   // the MLP's input, Q.8
  const raw = Array.from(tr.w1), out = raw.map((v) => v >> L0.s1);
  let k = 0; out.forEach((v, i) => { if (v > out[k]) k = i; });
  const row = Array.from(L0.w1.slice(k * d, (k + 1) * d));
  let sum = 0; for (let j = 0; j < d; j++) sum = (sum + Math.imul(row[j], n[j])) | 0;
  if (sum !== raw[k]) throw new Error('fixed: raw sum mismatch');
  const q = Array.from(L0.wq.slice(0, 5));
  FOLD.w.forEach((w, j) => { if (Math.round(w * FOLD.g[j] / Math.sqrt(M.dh) * 2 ** L0.sq) !== q[j]) throw new Error('fixed: fold mismatch'); });
  return {
    fixed: {
      tok: ' BELT', pos: st.pos, d, ff: M.ff, dh: M.dh,
      acts: [1, 5, 7, 0].map((j) => [j, n[j]]),
      shifts: M.layers.map((l) => [l.sq, l.sk, l.sv, l.so, l.s1, l.s2]),
      k, s: L0.s1, row: row.slice(0, 10), n: n.slice(0, 10), sum, y: out[k],
      raw: raw.map((v) => Math.round(v / 64)), rawMax: Math.max(...raw.map(Math.abs)) / 64,   // the whole output, for the strip
      some: [0, 1, 2, 3].map((i) => [i, raw[i], out[i]]),
      fold: { ...FOLD, sq: L0.sq, q },
    },
  };
}
