// The MLP, the residual add and RMSNorm of one layer, with the numbers the circuit holds: the layer of the attention
// scene's head, at the step where v3 reads ">" (the default prompt). Shifted values, as on the wires.
import { newState, step, encodePrompt } from '../../../machine/engine.mjs';

const bank = (B, x) => { let o = B.base; for (let k = 0; k < B.th.length; k++) if (B.cmp === '>=' ? x >= B.th[k] : x > B.th[k]) o = (o + B.delta[k]) | 0; return o; };
const div = (a, b) => (b === 0 ? 0 : (a / b) | 0);

function bestLayer(A) {
  let best = [0, 0, -1];
  for (let l = 0; l < A.length; l++) for (let h = 0; h < A[l].length; h++) { let s = 0; const m = A[l][h]; for (let p = 4; p < m.length; p++) s += Math.max(...m[p]); if (s > best[2]) best = [l, h, s]; }
  return best[0];
}

export function mlpScene(M, prompt, l) {
  const ids = encodePrompt(M, prompt), seq = [M.USER, ...ids, M.BOT], pos = seq.length - 1, C = M.C, d = M.d;
  const st = newState(M); let tr = null;
  for (let p = 0; p <= pos; p++) { tr = {}; step(M, st, seq[p], p, tr); }
  const Ly = M.layers[l], T = tr.layers[l], x1 = Array.from(T.x1);
  // RMSNorm before the MLP, as engine.rmsnorm computes it
  const xs = x1.map((v) => v >> C.NORM_PRE);
  let S = 0; for (const v of xs) S = (S + Math.imul(v, v)) | 0;
  const ms = div(S, d), inv = bank(M.RSQRT, ms);
  const n = x1.map((v) => Math.imul(v, inv) >> C.INV_SHIFT);
  const pre = Array.from(T.w1, (v) => v >> (Ly.s1 & 31));            // hidden, before the ReLU
  const relu = Array.from(T.relu);
  const fx = Array.from(T.w2, (v) => v >> (Ly.s2 & 31));             // f(x), added to the residual stream
  const x2 = Array.from(T.x2);
  for (let i = 0; i < d; i++) if (((x1[i] + fx[i]) | 0) !== x2[i]) throw new Error('mlp: residual mismatch');
  // which deciders of the 1/sqrt bank pass at this ms
  const passed = M.RSQRT.th.map((t) => (M.RSQRT.cmp === '>=' ? ms >= t : ms > t));
  // the RMSNorm the sum x + f(x) goes into next (before the next block), the same way
  let S2 = 0; for (const v of x2) { const u = v >> C.NORM_PRE; S2 = (S2 + Math.imul(u, u)) | 0; }
  const ms2 = div(S2, d), inv2 = bank(M.RSQRT, ms2), n2 = x2.map((v) => Math.imul(v, inv2) >> C.INV_SHIFT);
  const passed2 = M.RSQRT.th.map((t) => (M.RSQRT.cmp === '>=' ? ms2 >= t : ms2 > t));
  return {
    l, pos, d, ff: M.ff, x1, xs: xs.slice(), S, ms, inv, n, pre, relu, fx, x2,
    next: { S: S2, ms: ms2, inv: inv2, n: n2, passed: passed2 },
    neg: pre.filter((v) => v <= 0).length,
    RSQRT: { base: M.RSQRT.base, th: M.RSQRT.th, delta: M.RSQRT.delta, cmp: M.RSQRT.cmp, passed },
    C: { NORM_PRE: C.NORM_PRE, INV_SHIFT: C.INV_SHIFT },
  };
}

export default function (M, ctx) {
  return { mlp: mlpScene(M, ctx.prompt, bestLayer(ctx.widgets.att.attn)) };
}
