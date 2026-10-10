// Every number the attention scene shows, for one layer and head of v3, at the step where v3 reads ">" (its turn to
// answer). Computed with the bit-exact engine, so it is exactly what the combinators hold. Used by the page (for the
// reader's own prompt) and by scenes_export.mjs (for the default prompt).
import { newState, step, encodePrompt } from '../../../machine/engine.mjs';

const bank = (B, x) => { let o = B.base; for (let k = 0; k < B.th.length; k++) if (B.cmp === '>=' ? x >= B.th[k] : x > B.th[k]) o = (o + B.delta[k]) | 0; return o; };
const div = (a, b) => (b === 0 ? 0 : (a / b) | 0);

export function attnScene(M, prompt, l, hh) {
  const ids = encodePrompt(M, prompt), seq = [M.USER, ...ids, M.BOT], pos = seq.length - 1, C = M.C, dh = M.dh;
  const st = newState(M); let tr = null;
  for (let p = 0; p <= pos; p++) { tr = {}; step(M, st, seq[p], p, tr); }
  const Ly = M.layers[l], x = l ? tr.layers[l - 1].x2 : tr.x0, T = tr.layers[l];
  const q288 = Array.from(T.q, v => v >> (Ly.sq & 31)), k288 = st.K[l][pos], v288 = st.V[l][pos];
  const h0 = hh * dh, q = q288.slice(h0, h0 + dh);
  const K = [], V = [], raw = [], s = [];
  for (let p = 0; p <= pos; p++) {
    K.push(Array.from(st.K[l][p].slice(h0, h0 + dh))); V.push(Array.from(st.V[l][p].slice(h0, h0 + dh)));
    let r = 0; for (let i = 0; i < dh; i++) r = (r + Math.imul(K[p][i], q[i])) | 0;
    raw.push(r); s.push(((r + C.SCORE_BIG) | 0) >> C.QK_SHIFT);
  }
  const mx = Math.max(...s), off = (mx - C.EXP_R) | 0, sh = s.map(v => (v - off) | 0), e = sh.map(v => bank(M.EXP, v));
  const Z = e.reduce((a, b) => (a + b) | 0, 0);
  const out = []; for (let i = 0; i < dh; i++) { let o = 0; for (let p = 0; p <= pos; p++) o = (o + Math.imul(e[p], V[p][i])) | 0; out.push(div(o, Z)); }
  // all 8 heads' outputs (what lands on the 288-wide wire): each head's e from its shifted scores, then one truncating division
  const att288 = []; for (let g = 0; g < M.h; g++) {
    const eg = Array.from(T.shifted[g], (v) => bank(M.EXP, v)), Zg = eg.reduce((a, b) => (a + b) | 0, 0);
    for (let i = 0; i < dh; i++) { let o = 0; for (let p = 0; p <= pos; p++) o = (o + Math.imul(eg[p], st.V[l][p][g * dh + i])) | 0; att288.push(div(o, Zg)); }
  }
  // then the output projection, added back into x (the engine's own values: wo before its shift, and x after the add)
  const proj = Array.from(T.wo, (v) => v >> (Ly.so & 31)), x1 = Array.from(T.x1);
  for (let i = 0; i < M.d; i++) if (((x[i] + proj[i]) | 0) !== x1[i]) throw new Error('attn: residual add mismatch');
  for (let i = 0; i < dh; i++) if (att288[hh * dh + i] !== out[i]) throw new Error('attn: head output mismatch');
  return {
    prompt, l, h: hh, pos, dh, d: M.d, T: M.T,
    tokens: seq.map(t => M.tokens[t]),
    x: Array.from(x), q288, k288: Array.from(k288), v288: Array.from(v288), att288, proj, x1,
    q, K, V, raw, s, mx, sh, e, Z, out, weights: e.map(v => v / Math.max(Z, 1)),
    EXP: { th: M.EXP.th, delta: M.EXP.delta, base: M.EXP.base, R: C.EXP_R },
    attnAll: T.attn.map((r) => r.map((w) => Math.round(w * 1e4) / 1e4)), shAll: T.shifted.map((r) => Array.from(r)),
    check: T.attn[hh],   // the engine's own softmax weights for this head (must equal e / Z)
  };
}

// scenes_export.mjs: the default prompt, on the head the attention widget opens on (sharpest over the reply)
export default function (M, ctx) {
  const A = ctx.widgets.att.attn; let best = [0, 0, -1];
  for (let l = 0; l < A.length; l++) for (let h = 0; h < A[l].length; h++) { let s = 0; const m = A[l][h]; for (let p = 4; p < m.length; p++) s += Math.max(...m[p]); if (s > best[2]) best = [l, h, s]; }
  const att = attnScene(M, ctx.prompt, best[0], best[1]);
  const err = Math.max(...att.weights.map((w, p) => Math.abs(w - att.check[p])));
  if (err > 1e-9) throw new Error('attention scene disagrees with the engine: ' + err);
  delete att.check;
  return { attn: att };   // att.l, att.h: the layer and head shown
}
