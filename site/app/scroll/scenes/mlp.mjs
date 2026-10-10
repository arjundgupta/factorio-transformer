// The MLP, the residual add and RMSNorm of one layer, with v3's own numbers (the attention scene's layer, at the step
// where v3 reads ">"). The 288 inputs become a field of 1,152 squares; ReLU empties every square that is not
// positive (all but 23 here), and the survivors fall into the 288 numbers that come back out. That f slides up beside
// x, and the residual add is the two landing on one wire (a lens shows ten of the numbers). What the wire then holds
// goes into the next RMSNorm: a sum of squares, a division, and a bank of deciders that turns the mean square into
// 1/√ (a falling staircase), and the scaled vector n.
// One continuous build: each step starts from the picture the step before it left.
import { K, fsize, SERIF, P, LX, GX0, GX1, T, Tsub, cell, band, bracket, hair, tone, stag, ease, easeOut, lerp, clamp01, num, maxAbs } from '../kit.mjs';

const W = GX1 - GX0, COLS = 48, ROWS = 24, PT = W / COLS, SQ = PT - 2, GY = 166;   // the 1,152 hidden values as a 48 x 24 field
const YF0 = 498, YX = 150, YF = 196, YW = 290, YS = 120;                            // f under the field; x, f(x) and the wire; the norm's input
let A = null, D = null;
function prep(a) {
  if (A === a) return; A = a;
  const pos = a.pre.filter((v) => v > 0);
  // the lens: the ten neighbours where f(x) does the most
  let l0 = 0, best = -1; for (let i = 0; i <= a.d - 10; i++) { let s = 0; for (let j = 0; j < 10; j++) s += Math.abs(a.fx[i + j]); if (s > best) { best = s; l0 = i; } }
  let im = 0; a.x2.forEach((v, i) => { if (Math.abs(v) > Math.abs(a.x2[im])) im = i; });
  D = { mx: maxAbs(a.x1.concat(a.x2)), mn: maxAbs(a.n), mneg: -Math.min(...a.pre), mpos: Math.max(...pos), pass: pos.length, mf: maxAbs(a.fx),
    m2: maxAbs(a.next.n), l0, im, nPass: a.next.passed.filter(Boolean).length };
}
// "W" with an index, then the rest, centred on cx (measured, so it holds together when phones enlarge the text)
function wsub(g, sub, rest, cx, y, o) {
  g.save(); g.font = `400 ${fsize(14)}px ${SERIF}`; const w1 = g.measureText('W').width, w3 = g.measureText(rest).width;
  g.font = `400 ${fsize(14) * .66}px ${SERIF}`; const w2 = g.measureText(String(sub)).width; g.restore();
  const x0 = cx - (w1 + w2 + 1 + w3) / 2; Tsub(g, 'W', sub, x0, y, { size: 14, ...o }); T(g, rest, x0 + w1 + w2 + 1, y, { size: 14, ...o });
}

export default {
  box: [96, 600],
  steps: [
    { t: 'up: 1,152 neurons', c: 'ink', dur: 1.1 },
    { t: 'ReLU: each > 0 → each', c: 'ink', dur: 1.2 },
    { t: 'down: 288 neurons', c: 'ink', dur: 1.1 },
    { t: 'the residual add is a wire', c: 'ink', dur: 1.6 },
    { t: 'RMSNorm: Σ x² in one combinator', c: 'ink' },
    { t: '÷ 288: the mean square', c: 'ink' },
    { t: '1/√ms from a bank of deciders', c: 'ink', dur: 1.6 },
    { t: '× INV, then a shift', c: 'ink' },
  ],
  draw(g, S) {
    const a = S.data.mlp; prep(a);
    // the field clears as the add begins, but its output f is carried up into the add (residual())
    const m = 1 - ease(clamp01(S.a(3) * 4));
    if (m > 0) { g.save(); g.globalAlpha = m; mlp(g, S, a); g.restore(); }
    if (S.a(2) > 0) carryF(g, S, a);
    const r = clamp01(S.a(3) * 4) * (1 - ease(clamp01(S.a(4) * 3)));
    if (r > 0) { g.save(); g.globalAlpha = r; residual(g, S, a); g.restore(); }
    if (S.a(3) > 0) carrySum(g, S, a);
    if (S.a(4) > 0) norm(g, S, a);
  },
};

// ---- 288 -> 1,152 -> ReLU -> 288
function mlp(g, S, a) {
  const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2), base = g.globalAlpha;
  T(g, 'n', LX, 112 + 14, { size: 15, alpha: ease(a0 * 2) });
  band(g, GX0, 112, W, 18, a.n, D.mn, { t: easeOut(a0 * 1.8) });
  wsub(g, 1, ' · n', 300, GY - 10, { color: P.ink2, alpha: ease(a0 * 2 - .5) });
  T(g, 'h', LX, GY + 12, { size: 15, alpha: ease(a0 * 2 - .5) });
  // the hidden field: every neuron's sum; then each square that is not positive empties; then the rest fall out
  const fall = clamp01(a2 * 1.4);
  for (let i = 0; i < a.ff; i++) {
    const v = a.pre[i], c = i % COLS, r = (i / COLS) | 0, s = clamp01((a0 * 1.9 - .5 - (c + r * 2) / (COLS + ROWS * 2)) * 5);
    if (s <= 0) continue;
    const x = GX0 + c * PT, y = GY + r * PT, neg = v <= 0, drop = neg ? clamp01(a1 * 1.6 - (r / ROWS) * .6) : 0;
    const sq = (fill, al, px = x, py = y, w = SQ, h = SQ) => { g.globalAlpha = base * al; g.fillStyle = fill; g.beginPath(); g.roundRect ? g.roundRect(px, py, w, h, 1.5) : g.rect(px, py, w, h); g.fill(); };
    if (neg) { sq(P.grey, s); if (drop < 1) sq(tone(-.1 - .9 * Math.min(1, -v / D.mneg), 1), s * (1 - drop)); }
    else {
      const fill = tone(.4 + .6 * v / D.mpos, 1);
      sq(fill, s);
      if (fall > 0 && fall < 1) { const t = easeOut(fall), tx = GX0 + (i / a.ff) * W; sq(fill, s * (1 - fall), lerp(x, tx, t), lerp(y, YF0, t), lerp(SQ, 3, t), lerp(SQ, 18, t)); }
    }
  }
  g.globalAlpha = base;
  const yb = GY + ROWS * PT + 4, c = clamp01(a1 * 2 - .9);
  bracket(g, GX0, GX1, yb, P.ember, c * 1.5); T(g, `${num(D.pass)} / ${num(a.ff)} > 0`, 300, yb + 26, { size: 15, color: P.ember, align: 'center', alpha: clamp01(a1 * 2.4 - 1.4) });
  wsub(g, 2, ' · h', 300, YF0 - 10, { color: P.ink2, alpha: ease(a2 * 2) });
}

// f: built under the field (step 2), then carried up beside x as f(x) (step 3); the add drops a copy onto the wire
function carryF(g, S, a) {
  const a2 = S.a(2), mv = ease(clamp01(S.a(3) / .28)), y = lerp(YF0, YF, mv), out = 1 - ease(clamp01(S.a(4) * 3));
  if (out <= 0) return;
  g.save(); g.globalAlpha *= out;
  T(g, 'f', LX, y + 14, { size: 15, alpha: ease(a2 * 2) * (1 - mv) }); T(g, 'f(x)', LX, y + 14, { size: 15, alpha: mv });
  band(g, GX0, y, W, 18, a.fx, D.mf, { t: easeOut(clamp01(a2 * 1.6 - .5)) });
  g.restore();
}

// ---- the residual add: a fresh wire (an empty track), x copied onto it, f(x) written onto the same wire, and what the
// wire then holds is their sum. Nothing adds them: no "+" is drawn between the rows. f(x) is a small correction, so its
// row is drawn on its own scale to be seen (said under it); on the wire, and in the lens, everything is on x's scale
function residual(g, S, a) {
  const e = S.a(3);
  const s0 = clamp01((e - .12) / .2), tr = ease(clamp01((e - .26) / .12)), dx = ease(clamp01((e - .36) / .16)), df = ease(clamp01((e - .54) / .16)), s2 = clamp01((e - .7) / .12);
  T(g, 'x', LX, YX + 14, { size: 15, alpha: ease(s0 * 2) });
  band(g, GX0, YX, W, 18, a.x1, D.mx, { t: easeOut(s0 * 1.6) });
  T(g, `f(x) on its own scale: its largest is ${num(D.mf)}, x’s ${num(maxAbs(a.x1))}`, GX1, YF + 34, { size: 11, color: P.muted, align: 'right', alpha: ease(clamp01((e - .25) / .15)) });
  // the fresh wire, empty
  T(g, 'wire', GX0 - 8, YW + 13, { caps: true, color: P.ink2, align: 'right', fit: GX0 - 12, alpha: tr });
  cell(g, GX0 - 4, YW - 4, (W + 8) * easeOut(tr), 26, P.pale, { alpha: tr, r: 3 });
  // a short ember glow each time something lands on it
  const glow = Math.max(dx >= 1 ? 1 - clamp01((e - .52) / .08) : 0, df >= 1 ? 1 - clamp01((e - .7) / .1) : 0);
  if (glow > 0) cell(g, GX0 - 4, YW - 4, W + 8, 26, P.ember1, { alpha: glow * .7, r: 3 });
  // x drops onto the wire, then f(x) onto the same wire (on x's scale, so faint); from then on the wire holds x + f(x)
  if (dx > 0 && dx < 1) band(g, GX0, lerp(YX, YW, dx), W, 18, a.x1, D.mx, { alpha: .9 });
  if (df > 0 && df < 1) band(g, GX0, lerp(YF, YW, df), W, 18, a.fx, D.mx, { alpha: .9 });
  if (dx >= 1 && df < 1) band(g, GX0, YW, W, 18, a.x1, D.mx, {});
  bracket(g, GX0, GX1, YW + 28, P.ink, s2 * 1.5); T(g, 'x + f(x)', 300, YW + 54, { size: 15, align: 'center', alpha: clamp01(s2 * 2 - 1) });
  // the lens: ten of the 288, as numbers. The add is plain to see here
  const ln = clamp01((e - .78) / .2), cw = W / 10, ly = YW + 92, l0 = D.l0, x0 = GX0 + W * l0 / a.d, x1 = GX0 + W * (l0 + 10) / a.d;
  if (ln <= 0) return;
  // (the window is outlined on the wire; the lines down to the lens start under the bracket's words)
  g.save(); g.globalAlpha *= ln; g.strokeStyle = P.ink2; g.lineWidth = 1; g.strokeRect(x0 - 1, YW - 2, x1 - x0 + 2, 22); g.restore();
  hair(g, x0, YW + 62, GX0, ly - 3, P.faint, 1, ln); hair(g, x1, YW + 62, GX1 - 4, ly - 3, P.faint, 1, ln);
  [['x', a.x1], ['+ f(x)', a.fx], ['=', a.x2]].forEach(([l, v], r) => {
    const s = stag(ln, r, 3, .5), y = ly + r * 30, m = maxAbs(a.x2.slice(l0, l0 + 10).concat(a.x1.slice(l0, l0 + 10))) * 1.5;
    T(g, l, GX0 - 8, y + 16, { size: 13, color: P.ink2, align: 'right', alpha: s });
    for (let j = 0; j < 10; j++) cell(g, GX0 + j * cw, y, cw - 4, 24, tone(v[l0 + j], r === 1 ? m / 4 : m, .1), { alpha: s, label: num(v[l0 + j]), size: 12 });
  });
  T(g, `x${l0 + 1} … x${l0 + 10}`, GX1, ly + 106, { size: 10, color: P.muted, align: 'right', alpha: ln });
}

// x + f(x): from the wire (step 3) up to where RMSNorm reads it (step 4)
function carrySum(g, S, a) {
  const on = clamp01((S.a(3) - .7) / .06), mv = ease(clamp01(S.a(4) / .35)), y = lerp(YW, YS, mv);
  if (on <= 0) return;
  band(g, GX0, y, W, 18, a.x2, D.mx, { alpha: on });
  T(g, 'x', LX, y + 14, { size: 15, alpha: mv });
}

// ---- RMSNorm (the one before the next block): each ^ 2, ÷ 288, the 1/√ deciders, × INV and a shift
function norm(g, S, a) {
  const N = a.next, a4 = S.a(4), a5 = S.a(5), a6 = S.a(6), a7 = S.a(7), i4 = clamp01((a4 - .3) / .7);
  T(g, `Σ (x ≫ ${a.C.NORM_PRE})²`, 300, YS - 9, { size: 14, color: P.ink2, align: 'center', alpha: ease(i4 * 2) });
  bracket(g, GX0, GX1, YS + 24, P.ink, clamp01(i4 * 2 - .5) * 1.5);
  T(g, `S = ${num(N.S)}`, 300, YS + 50, { size: 15, align: 'center', alpha: clamp01(i4 * 2.4 - 1.2) });
  T(g, `ms = S ÷ ${a.d} = ${num(N.ms)}`, 300, YS + 74, { size: 15, align: 'center', alpha: ease(a5 * 1.5) });
  stairs(g, a, a6);
  // × INV, then a shift: n, the vector at a standard size
  const yn = 470, n = N.n, i = D.im;
  T(g, `x × INV ≫ ${a.C.INV_SHIFT}`, 300, yn - 9, { size: 14, color: P.ink2, align: 'center', alpha: ease(a7 * 2) });
  T(g, 'n', LX, yn + 14, { size: 15, alpha: ease(a7 * 2) });
  band(g, GX0, yn, W, 18, n, D.m2, { t: easeOut(a7 * 1.6 - .3) });
  const w = clamp01(a7 * 2 - 1);
  T(g, 'n: x at a standard size, the next block’s input', 300, yn + 42, { size: 13, color: P.ink2, align: 'center', alpha: w });
  T(g, `its largest: ${num(a.x2[i])} × ${num(N.inv)} ≫ ${a.C.INV_SHIFT} = ${num(n[i])}`, 300, yn + 42 + fsize(13) * 1.3, { size: 13, color: P.ink2, align: 'center', alpha: w });
}

// the bank: one decider per threshold (a block on the axis). The mean square walks along it; every threshold it
// passes adds its (negative) correction to INV, so INV falls as a staircase, the circuit's 1/√ms. Both axes are
// logarithmic. (The same picture as the training deep dive's.)
function stairs(g, a, a6) {
  const N = a.next, R = a.RSQRT, n = R.th.length, x0 = GX0 + 8, x1 = GX1, yt = 222, yb = 392, L2 = Math.log2, show = ease(clamp01(a6 * 3));
  if (show <= 0) return;
  const X = (ms) => x0 + L2(Math.max(1, ms)) / 16 * (x1 - x0), Y = (v) => yb - (L2(v) - 7.8) / 8.8 * (yb - yt);
  hair(g, x0, yb, x1, yb, P.faint, 1, show);
  [1, 16, 256, 4096, 65536].forEach((v, i) => T(g, num(v), X(v), yb + 34, { size: 10, color: P.muted, align: i === 4 ? 'right' : i ? 'center' : 'left', alpha: show }));
  T(g, 'mean square', x1, yb + 54, { caps: true, color: P.muted, align: 'right', alpha: show });
  [1024, 16384].forEach((v) => { hair(g, x0, Y(v), x1, Y(v), P.grey, 1, show); T(g, num(v), x0 - 6, Y(v) + 3.5, { size: 10, color: P.muted, align: 'right', alpha: show }); });
  T(g, 'inv', x0 - 6, yt - 6, { caps: true, color: P.muted, align: 'right', alpha: show });
  const walk = clamp01((a6 - .2) / .6), xm = lerp(x0, X(N.ms), easeOut(walk));
  // the deciders, lit once the mean square has passed them
  let inv = R.base;
  for (let i = 0; i < n; i++) { const x = X(R.th[i]), lit = N.passed[i] && x <= xm + .5; cell(g, x - 1.2, yb + 4, 2.4, 14, lit ? P.ember : P.grey, { alpha: show, r: .8 }); }
  // the staircase: grey ahead, ember up to where the mean square has got to
  const path = (upto) => { g.beginPath(); let v = R.base, px = x0; g.moveTo(x0, Y(v)); for (let i = 0; i < n; i++) { const x = Math.min(X(R.th[i]), upto); g.lineTo(x, Y(v)); if (X(R.th[i]) > upto) break; v += R.delta[i]; g.lineTo(x, Y(v)); px = x; } if (upto > px) g.lineTo(Math.min(upto, x1), Y(v)); };
  g.save(); g.globalAlpha *= show * .9; g.strokeStyle = P.faint; g.lineWidth = 1.2; path(x1); g.stroke(); g.restore();
  if (walk > 0) { g.save(); g.globalAlpha *= show; g.strokeStyle = P.ember; g.lineWidth = 2; g.lineJoin = 'round'; path(xm); g.stroke(); g.restore(); }
  for (let i = 0; i < n; i++) if (N.passed[i] && X(R.th[i]) <= xm + .5) inv = (inv + R.delta[i]) | 0;
  if (walk > 0) {
    const y = Y(inv);
    hair(g, xm, yb, xm, y, P.ember, 1, show * .8, 1);
    T(g, `ms = ${num(N.ms)}`, xm + 6, yb - 6, { size: 13, color: P.ink2, alpha: show * clamp01(walk * 3 - 2) });
    T(g, `INV = ${num(inv)}`, xm + 8, y - 8, { size: 15, color: P.ember, alpha: show });
  }
  T(g, `${n} deciders: each passed one lowers INV`, x1, yt - 6, { size: 12, color: P.ink2, align: 'right', alpha: show });
}
