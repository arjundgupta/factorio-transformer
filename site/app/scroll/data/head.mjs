// The output head at the step where v3 reads ">" (the default prompt): the final norm, the 768 real logits, the
// tie-proof values of the top two and the winner, which becomes the next input token.
import { newState, step, encodePrompt, argmax } from '../../../machine/engine.mjs';

export function headScene(M, prompt) {
  const ids = encodePrompt(M, prompt), seq = [M.USER, ...ids, M.BOT], pos = seq.length - 1, C = M.C, V = M.V;
  const st = newState(M); let tr = null;
  for (let p = 0; p <= pos; p++) { tr = {}; step(M, st, seq[p], p, tr); }
  const logits = Array.from(tr.logits), pred = argmax(M, tr.logits);
  const order = logits.map((v, i) => i).sort((a, b) => logits[b] - logits[a] || a - b);
  const u = (t) => (((Math.imul(logits[t], 1 << C.TIE_SHIFT) + C.LOGIT_BIG_T) | 0) + (V - 1 - t)) | 0;
  const top = order.slice(0, 8).map((t) => ({ t, tok: M.tokens[t], logit: logits[t], u: u(t) }));
  if (top[0].t !== pred) throw new Error('head: argmax disagrees with the sorted order');
  const xL = Array.from(tr.layers[M.L - 1].x2);
  return {
    pos, V, d: M.d, logits, pred, predTok: M.tokens[pred], top, xL,
    tie: { shift: C.TIE_SHIFT, big: C.LOGIT_BIG_T },
    tokens: M.tokens,
  };
}

export default function (M, ctx) { return { head: headScene(M, ctx.prompt) }; }
