// The layer in "a layer is many neurons on one wire": the first layer's query projection at the step where v3 reads
// ">" after the default prompt. x is the normalised input (288 signals), rows are the first neurons' weight rows,
// y is what the 288 neurons write (raw >> shift). Checked against the engine's own trace.
import { newState, step, encodePrompt } from '../../../machine/engine.mjs';

const ROWS = 8;   // the rows the figure opens out (of 288)
export default function (M, ctx) {
  const ids = encodePrompt(M, ctx.prompt), seq = [M.USER, ...ids, M.BOT], pos = seq.length - 1, d = M.d, Ly = M.layers[0];
  const st = newState(M); let tr = null;
  for (let p = 0; p <= pos; p++) { tr = {}; step(M, st, seq[p], p, tr); }
  // the input the neurons read: RMSNorm of the embedding (same integer steps as the engine)
  const x0 = tr.x0; let S = 0;
  for (let i = 0; i < d; i++) { const xs = x0[i] >> M.C.NORM_PRE; S = (S + Math.imul(xs, xs)) | 0; }
  const ms = (S / d) | 0, B = M.RSQRT; let inv = B.base;
  for (let k = 0; k < B.th.length; k++) if (B.cmp === '>=' ? ms >= B.th[k] : ms > B.th[k]) inv = (inv + B.delta[k]) | 0;
  const x = Array.from(x0, (v) => Math.imul(v, inv) >> M.C.INV_SHIFT);
  const raw = [], y = [];
  for (let i = 0; i < d; i++) { let a = 0; for (let j = 0; j < d; j++) a = (a + Math.imul(Ly.wq[i * d + j], x[j])) | 0; raw.push(a); y.push(a >> (Ly.sq & 31)); }
  for (let i = 0; i < d; i++) if (raw[i] !== tr.layers[0].q[i]) throw new Error('dot scene: neuron ' + i + ' disagrees with the engine');
  const rows = []; for (let i = 0; i < ROWS; i++) rows.push(Array.from(Ly.wq.slice(i * d, (i + 1) * d)));
  return { dot: { d, slots: 1210, x, rows, y } };
}
