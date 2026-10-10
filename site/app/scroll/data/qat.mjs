// The QAT scene: one real row of int8 weights (layer 3's query, the first number of head 3), its power-of-two shift,
// and the real integer input at the step v3 reads ">" in "TELL ME A JOKE": y = floor((x · W) / 2^s), exactly as
// the circuit computes it. Checked against the engine's own q.
import { newState, step, encodePrompt } from '../../../machine/engine.mjs';

const bank = (B, x) => { let o = B.base; for (let k = 0; k < B.th.length; k++) if (B.cmp === '>=' ? x >= B.th[k] : x > B.th[k]) o = (o + B.delta[k]) | 0; return o; };

export default function (M, ctx) {
  const l = 2, h = 2, row = h * M.dh;
  const ids = encodePrompt(M, ctx.prompt), seq = [M.USER, ...ids, M.BOT], pos = seq.length - 1;
  const st = newState(M); let tr = null;
  for (let p = 0; p <= pos; p++) { tr = {}; step(M, st, seq[p], p, tr); }
  const x = tr.layers[l - 1].x2, d = M.d, C = M.C;
  // RMSNorm, as the circuit does it
  let S = 0; for (let i = 0; i < d; i++) { const xs = x[i] >> C.NORM_PRE; S = (S + Math.imul(xs, xs)) | 0; }
  const ms = (S / d) | 0, inv = bank(M.RSQRT, ms), n = []; for (let i = 0; i < d; i++) n.push(Math.imul(x[i], inv) >> C.INV_SHIFT);
  const Ly = M.layers[l], W = Array.from(Ly.wq.slice(row * d, row * d + d)), s = Ly.sq;
  let raw = 0; for (let i = 0; i < d; i++) raw = (raw + Math.imul(W[i], n[i])) | 0;
  const y = raw >> s, check = tr.layers[l].q[row] >> s;
  if (y !== check) throw new Error(`qat row disagrees with the engine: ${y} vs ${check}`);
  // the validation loss through training, from the run's log: every 500 steps in float, then in the integer forward pass
  const log = ctx.fs.readFileSync(ctx.path.join(ctx.ROOT, '..', 'train', 'out', 'v3t', 'train.log'), 'utf8');
  const curve = (kind) => [...log.matchAll(new RegExp(`^${kind} step (\\d+) loss [\\d.]+ val ([\\d.]+)`, 'gm'))].map((m) => [+m[1], +m[2]]);
  const fl = curve('float'), qt = curve('qat'), floatSteps = fl[fl.length - 1][0] + 1, qatSteps = qt[qt.length - 1][0] + 1;
  if (floatSteps !== 12000 || qatSteps !== 3000) throw new Error(`qat: the log has ${floatSteps} float and ${qatSteps} QAT steps`);
  const wmat = Math.max(...Array.from(Ly.wq, Math.abs));   // the largest weight in the whole matrix, which sets its scale
  return { qat: { layer: l, row, s, W, x: n, raw, y, wmax: Math.max(...W.map(Math.abs)), wmat, floatSteps, qatSteps, minutes: 6.3, gpu: 'H100', fl, qt } };
}
