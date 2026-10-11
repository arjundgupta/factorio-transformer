// The tie-proof score the selector compares, with the real logits at the step where the model reads ">":
// u = (score ≪ 10) + 2^29 + (767 − token) written as its 32 bits (score: the logit); a real tie between two tokens, equal on the left and
// decided on the right; and the largest u marked on the logits, the token numpy.argmax picks.
import { P, LX, GX0, GX1, T, bracket, hair, bitrow, bitX, BITW, spikes, stag, ease, clamp01, num, maxAbs } from '../kit.mjs';

const W = GX1 - GX0, HX0 = bitX(1), HX1 = bitX(21) + BITW, LX0 = bitX(22), LX1 = bitX(31) + BITW, HC = (HX0 + HX1) / 2, LC = (LX0 + LX1) / 2;
let A = null, D = null;
function prep(a) {
  if (A === a) return; A = a;
  const { shift, big } = a.tie, u = (t) => a.logits[t] * (1 << shift) + big + (a.V - 1 - t);
  // a real tie: the highest logit shared by two tokens
  const seen = new Map(); let tie = null;
  a.logits.forEach((v, t) => { if (seen.has(v) && (!tie || v > a.logits[tie[0]])) tie = [seen.get(v), t]; if (!seen.has(v)) seen.set(v, t); });
  D = { u, tie, show: (s) => s.replace(/ /g, '␣'), mL: maxAbs(a.logits) };
}

export default {
  box: [96, 560],
  steps: [
    { t: 'u = (score ≪ 10) + 2²⁹ + (767 − token)', c: 'ink', dur: 1 },
    { t: 'two equal scores: the lower token id wins', c: 'ink', dur: 1 },
    { t: 'the lowest id among the tied', c: 'ink', dur: 1 },
  ],
  draw(g, S) {
    const a = S.data.head; prep(a);
    one(g, S, a);
    if (S.a(1) > 0) tie(g, S, a);
    if (S.a(2) > 0) pick(g, S, a);
  },
};
const label = (g, a, t, y, al, c) => T(g, D.show(a.tokens[t]), GX0 - 6, y + 14, { caps: true, color: c, align: 'right', fit: GX0 - 10, alpha: al });

// ---- step 0: the parts of u, for the token the model picks
function one(g, S, a) {
  const a0 = S.a(0), t = a.pred, L = a.logits[t], y = 130, c = clamp01(a0 * 2 - .9), c2 = clamp01(a0 * 2.4 - 1.4);
  T(g, `(score ≪ ${a.tie.shift}) + 2²⁹`, HC, y - 9, { size: 14, color: P.ink2, align: 'center', alpha: ease(a0 * 2) });
  T(g, `${a.V - 1} − token`, LC, y - 9, { size: 14, color: P.ink2, align: 'center', alpha: ease(a0 * 2) });
  label(g, a, t, y, ease(a0 * 2), P.blue);
  bitrow(g, D.u(t), y, { t: a0 * 1.3 });
  bracket(g, HX0, HX1, y + 26, P.blue, c * 1.5); T(g, `${num(L)} + 2¹⁹`, HC, y + 50, { size: 14, color: P.blue, align: 'center', alpha: c });
  bracket(g, LX0, LX1, y + 26, P.ember, c * 1.5); T(g, String(a.V - 1 - t), LC, y + 50, { size: 14, color: P.ember, align: 'center', alpha: c });
  bracket(g, GX0, GX1, y + 60, P.ink, c2 * 1.5); T(g, `u = ${num(D.u(t))}`, 300, y + 86, { size: 15, align: 'center', alpha: c2 });
}

// ---- step 1: a real tie; the two are compared from the left, and the first bit that differs is in the id
function tie(g, S, a) {
  const a1 = S.a(1), [t0, t1] = D.tie, ys = [262, 290], u0 = D.u(t0), u1 = D.u(t1);
  [t0, t1].forEach((t, i) => { const s = stag(clamp01(a1 / .5), i, 2, .6); label(g, a, t, ys[i], s, P.ember); bitrow(g, D.u(t), ys[i], { t: s * 1.2, alpha: i ? .7 : 1 }); });
  let diff = 31; for (let i = 0; i < 32; i++) if (Math.floor(u0 / 2 ** (31 - i)) % 2 !== Math.floor(u1 / 2 ** (31 - i)) % 2) { diff = i; break; }
  const sc = clamp01((a1 - .4) / .35), x = bitX(0) + (bitX(diff) + BITW / 2 - bitX(0)) * ease(sc);
  if (sc > 0) hair(g, x, ys[0] - 5, x, ys[1] + 25, P.ink, 1, sc < 1 ? .9 : .9, 1.5);
  const s = clamp01((a1 - .75) / .25);
  bracket(g, HX0, HX1, ys[1] + 26, P.blue, s * 1.5); T(g, 'equal', HC, ys[1] + 50, { size: 14, color: P.blue, align: 'center', alpha: s });
  bracket(g, LX0, LX1, ys[1] + 26, P.ember, s * 1.5); T(g, `${a.V - 1 - t0} > ${a.V - 1 - t1}`, LC, ys[1] + 50, { size: 14, color: P.ember, align: 'center', alpha: s });
}

// ---- step 2: the largest u, marked on the logits: the token numpy.argmax returns; and the tie's winner beside its twin
function pick(g, S, a) {
  const a2 = S.a(2), [t0, t1] = D.tie, zy = 470, k = 64 / D.mL, X = (t) => GX0 + (t + .5) * W / a.V, s = clamp01(a2 * 2 - .9);
  hair(g, GX0, zy, GX1, zy, P.ink, ease(a2 * 2), 1);
  spikes(g, a.logits, GX0, zy, W, k, { t: a2 * 1.6 });
  const mark = (t, col, name, al, up, right) => {
    const x = X(t), top = zy - Math.max(0, a.logits[t]) * k - up;
    hair(g, x, zy, x, top, col, 1, al, 2); hair(g, x - 4, top, x + 4, top, col, 1, al, 2);
    T(g, name, right ? x + 9 : x - 9, top + 4, { size: 13, color: col, align: right ? 'left' : 'right', alpha: al });
  };
  mark(a.pred, P.blue, `${D.show(a.tokens[a.pred])}, the largest u`, s, 6);
  // the tie from above, among the 768: its winner marked in the tokens' ember, with what it won
  const sh = (t) => D.show(a.tokens[t]);
  mark(t0, P.ember, `${sh(t0)}: tied with ${sh(t1)}, wins on the lower id`, clamp01(a2 * 2 - 1.1), 30, X(t0) < 300);
  bracket(g, GX0, GX1, zy + 34, P.ink, s * 1.5);
  T(g, `max u = argmax = ${a.pred} (${D.show(a.tokens[a.pred])})`, 300, zy + 60, { size: 15, align: 'center', alpha: clamp01(a2 * 2.4 - 1.4) });
  void t1;
}
