// The MLP, the residual add and RMSNorm of one layer, with v3's own numbers (the attention scene's layer, at the step
// where v3 reads ">"). The 288 inputs become a field of 1,152 squares; ReLU empties every square that is not
// positive (all but 23 here), and the survivors fall into the 288 numbers that come back out. The residual add is two
// vectors landing on one wire. RMSNorm is a sum of squares, a division, and a ladder of deciders that the mean
// square climbs to look up 1/√.
import { P, LX, GX0, GX1, T, Tsub, cell, band, bracket, hair, tone, stag, ease, easeOut, lerp, clamp01, num, maxAbs } from '../kit.mjs';

const W = GX1 - GX0, COLS = 48, ROWS = 24, PT = W / COLS, SQ = PT - 2, GY = 166;   // the 1,152 hidden values as a 48 x 24 field
let A = null, D = null;
function prep(a) {
  if (A === a) return; A = a;
  const pos = a.pre.filter((v) => v > 0);
  D = { mx: maxAbs(a.x1.concat(a.x2)), mn: maxAbs(a.n), mneg: -Math.min(...a.pre), mpos: Math.max(...pos), pass: pos.length, mf: maxAbs(a.fx),
    nPass: a.RSQRT.passed.filter(Boolean).length };
}

export default {
  box: [96, 600],
  steps: [
    { t: 'up: 1,152 neurons', c: 'ink', dur: 1.1 },
    { t: 'ReLU: each > 0 → each', c: 'ink', dur: 1.2 },
    { t: 'down: 288 neurons', c: 'ink', dur: 1.1 },
    { t: 'the residual add is a wire', c: 'ink', dur: 1.2 },
    { t: 'RMSNorm: Σ x² in one combinator', c: 'ink' },
    { t: '÷ 288: the mean square', c: 'ink' },
    { t: '1/√ms from a bank of deciders', c: 'ink', dur: 1.6 },
    { t: '× INV, then a shift', c: 'ink' },
  ],
  draw(g, S) {
    const a = S.data.mlp; prep(a);
    // (the residual part takes over at the start of its step, so its own animation plays at full strength)
    const in3 = clamp01(S.a(3) * 6), m = 1 - in3;
    if (m > 0) { g.save(); g.globalAlpha = m; mlp(g, S, a); g.restore(); }
    const r = in3 * (1 - S.e(4));
    if (r > 0) { g.save(); g.globalAlpha = r; residual(g, S, a); g.restore(); }
    if (S.e(4) > 0) { g.save(); g.globalAlpha = S.e(4); norm(g, S, a); g.restore(); }
  },
};

// ---- 288 -> 1,152 -> ReLU -> 288
function mlp(g, S, a) {
  const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2), base = g.globalAlpha;
  T(g, 'n', LX, 112 + 14, { size: 15, alpha: ease(a0 * 2) });
  band(g, GX0, 112, W, 18, a.n, D.mn, { t: easeOut(a0 * 1.8) });
  Tsub(g, 'W', 1, 300 - 22, GY - 10, { size: 14, color: P.ink2, alpha: ease(a0 * 2 - .5) }); T(g, '· n', 300 + 2, GY - 10, { size: 14, color: P.ink2, alpha: ease(a0 * 2 - .5) });
  T(g, 'h', LX, GY + 12, { size: 15, alpha: ease(a0 * 2 - .5) });
  // the hidden field: every neuron's sum; then each square that is not positive empties; then the rest fall out
  const yf = 498, fall = clamp01(a2 * 1.4);
  for (let i = 0; i < a.ff; i++) {
    const v = a.pre[i], c = i % COLS, r = (i / COLS) | 0, s = clamp01((a0 * 1.9 - .5 - (c + r * 2) / (COLS + ROWS * 2)) * 5);
    if (s <= 0) continue;
    const x = GX0 + c * PT, y = GY + r * PT, neg = v <= 0, drop = neg ? clamp01(a1 * 1.6 - (r / ROWS) * .6) : 0;
    const sq = (fill, al, px = x, py = y, w = SQ, h = SQ) => { g.globalAlpha = base * al; g.fillStyle = fill; g.beginPath(); g.roundRect ? g.roundRect(px, py, w, h, 1.5) : g.rect(px, py, w, h); g.fill(); };
    if (neg) { sq(P.grey, s); if (drop < 1) sq(tone(-.1 - .9 * Math.min(1, -v / D.mneg), 1), s * (1 - drop)); }
    else {
      const fill = tone(.4 + .6 * v / D.mpos, 1);
      sq(fill, s);
      if (fall > 0 && fall < 1) { const t = easeOut(fall), tx = GX0 + (i / a.ff) * W; sq(fill, s * (1 - fall), lerp(x, tx, t), lerp(y, yf, t), lerp(SQ, 3, t), lerp(SQ, 18, t)); }
    }
  }
  g.globalAlpha = base;
  const yb = GY + ROWS * PT + 4, c = clamp01(a1 * 2 - .9);
  bracket(g, GX0, GX1, yb, P.ember, c * 1.5); T(g, `${num(D.pass)} / ${num(a.ff)} > 0`, 300, yb + 26, { size: 15, color: P.ember, align: 'center', alpha: clamp01(a1 * 2.4 - 1.4) });
  // back down to 288
  Tsub(g, 'W', 2, 300 - 22, yf - 10, { size: 14, color: P.ink2, alpha: ease(a2 * 2) }); T(g, '· h', 300 + 2, yf - 10, { size: 14, color: P.ink2, alpha: ease(a2 * 2) });
  T(g, 'f', LX, yf + 14, { size: 15, alpha: ease(a2 * 2) });
  band(g, GX0, yf, W, 18, a.fx, D.mf, { t: easeOut(clamp01(a2 * 1.6 - .5)) });
}

// ---- the residual add: a fresh wire (an empty track), x copied onto it, f(x) written onto the same wire, and what the
// wire then holds is their sum. Nothing adds them: no "+" is drawn between the rows. (f(x) is a small correction, so
// on its own row it is drawn on its own scale to be seen; on the wire everything is on x's scale.)
function residual(g, S, a) {
  const e = S.a(3), yx = 186, yf = 236, yw = 352;
  const s0 = clamp01(e / .22), tr = ease(clamp01((e - .16) / .16)), dx = ease(clamp01((e - .3) / .25)), df = ease(clamp01((e - .56) / .25)), s2 = clamp01((e - .84) / .16);
  T(g, 'x', LX, yx + 14, { size: 15, alpha: ease(s0 * 2) }); T(g, 'f(x)', LX, yf + 14, { size: 15, alpha: ease(s0 * 2 - .6) });
  band(g, GX0, yx, W, 18, a.x1, D.mx, { t: easeOut(s0 * 1.6) });
  band(g, GX0, yf, W, 18, a.fx, D.mf, { t: easeOut(s0 * 1.6 - .5) });
  // the fresh wire, empty
  T(g, 'wire', LX, yw + 13, { caps: true, color: P.ink2, alpha: tr });
  cell(g, GX0 - 4, yw - 4, (W + 8) * easeOut(tr), 26, P.pale, { alpha: tr, r: 3 });
  // a short ember glow each time something lands on it
  const glow = Math.max(dx >= 1 ? 1 - clamp01((e - .55) / .1) : 0, df >= 1 ? 1 - clamp01((e - .81) / .14) : 0);
  if (glow > 0) cell(g, GX0 - 4, yw - 4, W + 8, 26, P.ember1, { alpha: glow * .7, r: 3 });
  // x drops onto the wire, then f(x) onto the same wire; from then on the wire holds x + f(x)
  if (dx > 0 && dx < 1) band(g, GX0, lerp(yx, yw, dx), W, 18, a.x1, D.mx, { alpha: .9 });
  if (df > 0 && df < 1) band(g, GX0, lerp(yf, yw, df), W, 18, a.fx, D.mf, { alpha: .9 });
  if (dx >= 1 && df < 1) band(g, GX0, yw, W, 18, a.x1, D.mx, {});
  if (df >= 1) band(g, GX0, yw, W, 18, a.x2, D.mx, {});
  bracket(g, GX0, GX1, yw + 28, P.ink, s2 * 1.5); T(g, 'x + f(x)', 300, yw + 54, { size: 15, align: 'center', alpha: clamp01(s2 * 2 - 1) });
}

// ---- RMSNorm: each ^ 2, ÷ 288, the 1/√ decider ladder, × INV and a shift
function norm(g, S, a) {
  const a4 = S.a(4), a5 = S.a(5), a6 = S.a(6), a7 = S.a(7), ys = 120;
  T(g, `Σ (x ≫ ${a.C.NORM_PRE})²`, 300, ys - 9, { size: 14, color: P.ink2, align: 'center', alpha: ease(a4 * 2 - .4) });
  T(g, 'x', LX, ys + 14, { size: 15, alpha: ease(a4 * 2) });
  band(g, GX0, ys, W, 18, a.x1, D.mx, { t: easeOut(a4 * 1.6) });
  const c = clamp01(a4 * 2 - .9);
  bracket(g, GX0, GX1, ys + 24, P.ink, c * 1.5);
  T(g, `S = ${num(a.S)}`, 300, ys + 50, { size: 15, align: 'center', alpha: clamp01(a4 * 2.4 - 1.4) * (1 - S.e(5)) });
  T(g, `ms = S ÷ ${a.d} = ${num(a.ms)}`, 300, ys + 50, { size: 15, align: 'center', alpha: S.e(5) });
  ladder(g, a, a6);
  // × INV, then a shift
  const yn = 486;
  T(g, `x × INV ≫ ${a.C.INV_SHIFT}`, 300, yn - 9, { size: 14, color: P.ink2, align: 'center', alpha: ease(a7 * 2) });
  T(g, 'n', LX, yn + 14, { size: 15, alpha: ease(a7 * 2) });
  band(g, GX0, yn, W, 18, a.n, D.mx, { t: easeOut(a7 * 1.6 - .3) });
}

// the bank: one decider per threshold, each a rung; the mean square climbs it, and every rung it passes adds its
// correction to INV
function ladder(g, a, a6) {
  const R = a.RSQRT, n = R.th.length, by = 400, bw = W / n, show = ease(a6 * 2.5);
  if (show <= 0) return;
  const walk = clamp01((a6 - .2) / .65), lit = Math.round(walk * D.nPass);
  let inv = R.base, k = 0;
  for (let i = 0; i < n; i++) {
    const on = R.passed[i] && k < lit; if (R.passed[i]) k++;
    if (on) inv = (inv + R.delta[i]) | 0;
    const h = 16 + Math.log2(R.th[i]) * 7, s = show * stag(a6 * 2.5, i, n, .3);
    cell(g, GX0 + i * bw, by - h * easeOut(s), bw - 3, h * easeOut(s), on ? P.ember1 : P.grey, { alpha: s, r: 1.5 });
  }
  T(g, 'rsqrt', LX, by - 4, { caps: true, color: P.ink2, alpha: show });
  // where the mean square falls
  if (walk > 0) {
    const x = lerp(GX0, GX0 + D.nPass * bw - 1.5, walk), right = x > 430;
    hair(g, x, by - 142, x, by, P.ember, 1, show, 1.5);
    T(g, `ms = ${num(a.ms)}`, right ? x - 8 : x + 8, by - 132, { size: 14, color: P.ember, align: right ? 'right' : 'left', alpha: show });
    bracket(g, GX0, Math.max(GX0 + 12, x - 1.5), by + 6, P.ember, 1, show * clamp01(walk * 4));
    T(g, `INV = ${num(inv)}`, GX0 + Math.max(60, (x - GX0) / 2), by + 32, { size: 15, color: P.ember, align: 'center', alpha: show * clamp01(walk * 4) });
  }
}
