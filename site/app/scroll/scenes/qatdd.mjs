// Deep dive: the quantization-aware forward pass is the circuit, written in PyTorch. Each part is drawn as what is
// particular to it, with the real numbers of one case:
//   matmul    the 288 int8 weights of one row (layer 3's query row 72) as a histogram inside the int8 range, then the
//             product and its shift;
//   RMSNorm   the forward pass reads 1/sqrt off the circuit's 60 deciders (a staircase) while the gradient follows the
//             true curve (a straight line on these axes), with the case before layer 3's MLP marked;
//   attention the score's 32 bits losing their low 8, and the one division dropping its fraction (">" in layer 3,
//             head 3).
// Then the export check: every prediction the integer reference and the QAT model make on the first 40 validation
// chats, a square each.
import { P, GX0, GX1, T, cell, bracket, hair, tone, BITP, BITW, bitX, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const W = GX1 - GX0, RH = 30;

export default {
  box: [128, 500],
  steps: [
    { t: 'matmul: round, clamp, floor', c: 'ink', dur: 1.2 },
    { t: 'RMSNorm: >> 4, Σx²/d, the same 1/√ table', c: 'ink', dur: 1.2 },
    { t: 'attention: >> 8, the exp staircase, truncating division', c: 'ink', dur: 1.2 },
    { t: 'export: int8 + shifts, 1,962 / 1,962', c: 'ink', dur: 1.2 },
  ],
  draw(g, S) {
    const d = S.data, F = [matmul, rms, attn, exp], D = [d.qat, d.mlp, d.attn, d.proof];
    F.forEach((f, k) => {   // each part clears before the next one builds
      const a = k ? clamp01((S.a(k) - .25) / .75) : S.a(0), out = k < 3 ? ease(clamp01(S.a(k + 1) * 4)) : 0, vis = (k ? ease(clamp01((S.a(k) - .25) * 6)) : 1) * (1 - out);
      if (vis > 0 && S.a(k) > 0) { g.save(); g.globalAlpha = vis; f(g, a, D[k]); g.restore(); }
    });
  },
};

// ---- 0: one row of weights, each a square dropped into its place between -127 and 127; then the product, shifted
let HIST = null;
function matmul(g, a, q) {
  if (!q) return;
  if (HIST !== q) { HIST = q; const n = {}; q._bin = q.W.map((v) => { const b = Math.floor((v + 128) / 4); n[b] = (n[b] || 0) + 1; return [b, n[b] - 1]; }); }
  const s = q.s, yb = 300, pt = W / 64, cw = pt - 1.6, ch = 4, py = 5.4, in0 = ease(clamp01(a * 5)), base = g.globalAlpha;
  T(g, 'w = clamp(round(W × 2ˢ), ±127)', 300, 154, { size: 14, color: P.ink2, align: 'center', alpha: in0 });
  // the int8 range, with its ends and zero marked
  hair(g, GX0, yb + 5, GX1, yb + 5, P.faint, easeOut(clamp01(a * 3)), 1, 1);
  [[-127, GX0, 'left'], [0, GX0 + 32 * pt, 'center'], [127, GX1, 'right']].forEach(([v, x, al]) => T(g, num(v), x, yb + 22, { size: 12, color: P.muted, align: al, alpha: in0 }));
  // the 288 weights, one after another
  const fall = clamp01((a - .08) / .52);
  q.W.forEach((v, i) => {
    const t = stag(fall, i, q.W.length, .25); if (t <= 0) return;
    const [b, k] = q._bin[i], y = yb - (k + 1) * py + 1, e = easeOut(t);
    g.globalAlpha = base * clamp01(t * 3); g.fillStyle = tone(v, 127, .22);
    g.beginPath(); g.roundRect ? g.roundRect(GX0 + b * pt, lerp(y - 26, y, e), cw, ch, 1.2) : g.rect(GX0 + b * pt, lerp(y - 26, y, e), cw, ch); g.fill();
  });
  g.globalAlpha = base;
  // how much of the range the row uses
  const f = clamp01((a - .6) / .18), lo = Math.min(...q.W), hi = Math.max(...q.W), X = (v) => GX0 + (v + 128) / 4 * pt;
  bracket(g, X(lo), X(hi) + pt, yb + 30, P.ink, f * 1.5);
  T(g, `${q.W.length} weights, all within ±${q.wmax}`, (X(lo) + X(hi) + pt) / 2, yb + 56, { size: 14, color: P.ink2, align: 'center', alpha: clamp01(f * 2 - .8) });
  // the product for this row, then the shift
  const r = clamp01((a - .78) / .22);
  T(g, `x · w = ${num(q.raw)}`, 300 - 12, yb + 92, { size: 15, align: 'right', alpha: ease(r * 2) });
  T(g, `≫ ${s} = ${num(q.y)}`, 300 + 6, yb + 92, { size: 15, color: P.ember, alpha: ease(r * 2 - .8) });
}

// ---- 1: 1/sqrt twice over: the staircase the forward pass reads (the circuit's deciders) and the true curve the
// gradient follows. Both axes are logarithmic, so the true curve is a straight line and the stairs hug it
function rms(g, a, m) {
  if (!m) return;
  const R = m.RSQRT, n = R.th.length, x0 = GX0 + 8, x1 = GX1, yt = 176, yb = 372, L2 = Math.log2;
  const X = (ms) => x0 + L2(Math.max(1, ms)) / 16 * (x1 - x0), Y = (v) => yb - (L2(v) - 7.6) / 8.8 * (yb - yt), in0 = ease(clamp01(a * 5));
  // axes: the mean square along the bottom, INV up the side
  hair(g, x0, yb + 6, x1, yb + 6, P.faint, 1, in0, 1);
  [1, 16, 256, 4096, 65536].forEach((v, i) => T(g, num(v), X(v), yb + 23, { size: 12, color: P.muted, align: i === 4 ? 'right' : i ? 'center' : 'left', alpha: in0 }));
  [256, 4096, 65536].forEach((v) => { hair(g, x0, Y(v), x1, Y(v), P.grey, 1, in0, 1); T(g, num(v), x0 - 8, Y(v) + 4, { size: 12, color: P.muted, align: 'right', alpha: in0 }); });
  T(g, 'mean square', x1, yb + 42, { caps: true, color: P.muted, align: 'right', alpha: in0 });
  T(g, 'inv', x0 - 8, yt - 8, { caps: true, color: P.muted, align: 'right', alpha: in0 });
  // the true curve, then the stairs climbing down it
  const tl = easeOut(clamp01((a - .08) / .25)), ts = clamp01((a - .28) / .42), base = g.globalAlpha;
  hair(g, X(1), Y(65536), X(65536), Y(256), P.blue, tl, 1, 1.5);
  if (ts > 0) {
    g.save(); g.beginPath(); g.rect(x0 - 2, yt - 20, (x1 - x0 + 4) * ts, yb - yt + 30); g.clip();
    g.strokeStyle = P.ember; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
    let inv = R.base;
    for (let i = 0; i < n; i++) {
      inv += R.delta[i];
      const xa = X(R.th[i]), xb = i + 1 < n ? X(R.th[i + 1]) : x1 + 1;
      if (i === 0) g.moveTo(xa, Y(inv)); else g.lineTo(xa, Y(inv));
      g.lineTo(xb, Y(inv));
    }
    g.stroke(); g.restore();
  }
  g.globalAlpha = base;
  T(g, 'the gradient: the true 1/√', x1, yt + 4, { size: 14, color: P.blue, align: 'right', alpha: ease(tl * 2 - .6) });
  T(g, `the forward pass: ${n} deciders`, x1, yt + 26, { size: 14, color: P.ember, align: 'right', alpha: ease(ts * 3) });
  // this case: its mean square, read off the stairs
  const f = clamp01((a - .72) / .28), mx = X(m.ms), my = Y(m.inv);
  hair(g, mx, yb + 6, mx, my, P.ink, easeOut(f * 1.6), .7, 1);
  if (f > .5) { g.save(); g.globalAlpha *= clamp01(f * 4 - 2); g.fillStyle = '#fff'; g.strokeStyle = P.ember; g.lineWidth = 2; g.beginPath(); g.arc(mx, my, 4.5, 0, 7); g.fill(); g.stroke(); g.restore(); }
  T(g, `ms = ${num(m.ms)}`, mx + 8, yb - 6, { size: 14, color: P.ink2, alpha: clamp01(f * 3 - 1) });
  T(g, `INV = ${num(m.inv)}`, mx + 10, my - 9, { size: 15, color: P.ember, alpha: clamp01(f * 3 - 1.8) });
}

// ---- 2: the two places attention loses bits: a score's low 8 fall off in the shift, and the one division drops its
// fraction
function attn(g, a, d) {
  if (!d) return;
  const p = d.pos, u = d.raw[p] + 2 ** 28, yr = 182, in0 = ease(clamp01(a * 5)), sh = ease(clamp01((a - .22) / .3));
  T(g, '(q · k + 2²⁸) ≫ 8', 300, 154, { size: 14, color: P.ink2, align: 'center', alpha: in0 });
  for (let i = 0; i < 32; i++) {
    const b = 31 - i, bit = Math.floor(u / 2 ** b) % 2, t = clamp01(a * 7 - i / 32 * 1.2); if (t <= 0) continue;
    if (b >= 8) cell(g, bitX(i) + sh * 8 * BITP, yr, BITW, 22, bit ? P.ember1 : P.ember0, { alpha: t, label: String(bit), size: 10.5, color: bit ? P.ink : '#c9a491' });   // kept: moves down 8 places
    else cell(g, bitX(i), yr + sh * 16, BITW, 22, bit ? P.blue1 : P.blue0, { alpha: t * (1 - clamp01(sh * 1.6)), label: String(bit), size: 10.5, color: bit ? P.ink : '#97a8bd' });   // the low 8: gone
    if (i < 8 && sh > 0) cell(g, bitX(i), yr, BITW, 22, P.pale, { alpha: clamp01(sh * 2 - 1), label: '0', size: 10.5, color: P.faint });
  }
  T(g, num(u), GX1, yr + 44, { size: 14, color: P.ink2, align: 'right', alpha: in0 * (1 - sh) });
  T(g, `s = ${num(d.s[p])}`, GX1, yr + 44, { size: 15, color: P.ember, align: 'right', alpha: sh });
  T(g, 'the low 8 bits fall off', bitX(24) - 12, yr + 44, { size: 13, color: P.blue, align: 'right', alpha: clamp01(sh * 2) * (1 - clamp01((a - .6) * 5)) });
  // the division: where the exact quotient is, and where the circuit (and the training code) put it
  const f = clamp01((a - .58) / .42), numer = d.V.reduce((t, v, j) => t + d.e[j] * v[0], 0), q = numer / d.Z, lo = Math.trunc(q), hi = lo + (q < 0 ? -1 : 1);
  if (f <= 0) return;
  const ya = 306, xa = GX0 + 110, xb = GX1 - 110, X = (v) => lerp(xa, xb, Math.abs(v - lo)), on = ease(f * 4), mv = ease(clamp01((f - .45) / .4));
  T(g, 'out = trunc(Σ e × v ÷ Z)', 300, ya - 44, { size: 14, color: P.ink2, align: 'center', alpha: on });
  hair(g, xa - 24, ya, xb + 24, ya, P.faint, easeOut(f * 3), 1, 1);
  [lo, hi].forEach((v) => { hair(g, X(v), ya - 5, X(v), ya + 5, P.ink2, 1, on, 1); T(g, num(v), X(v), ya + 23, { size: 13, color: v === lo && mv > .9 ? P.ember : P.muted, align: 'center', alpha: on }); });
  cell(g, X(lo), ya - 1.5, X(q) - X(lo), 3, P.ember1, { alpha: on * mv, r: 1.5 });   // what is dropped
  T(g, `${num(numer)} ÷ ${num(d.Z)} = ${q.toFixed(2)}`, X(q), ya - 14, { size: 13, color: P.blue, align: 'center', alpha: on * (1 - mv * .55) });
  g.save(); g.globalAlpha *= on; g.fillStyle = mv > .02 ? P.ember : P.blue; g.beginPath(); g.arc(lerp(X(q), X(lo), mv), ya, 4.5, 0, 7); g.fill(); g.restore();
  T(g, `out = ${num(d.out[0])}`, 300, ya + 56, { size: 15, color: P.ember, align: 'center', alpha: clamp01(mv * 3 - 2) });
}

// ---- 3: export, then the integer reference against the QAT model
function exp(g, a, p) {
  const agree = p?.agree ?? [1962, 1962], chats = p?.chats ?? 40, w = (W - 16) / 3, y0 = 150;
  [['QAT model', P.blue0], ['int8 + shifts', P.grey], ['integer reference', P.ember1]].forEach(([t, fill], i) => cell(g, GX0 + i * (w + 8), y0, w, RH, fill, { alpha: stag(clamp01(a / .5), i, 3, .5), label: t, size: 14 }));
  // every next-token prediction of the first 40 validation chats: one square each, all matching
  const f = clamp01((a - .3) / .6), n = agree[1], COLS = 109, pt = (GX1 - GX0) / COLS, sq = pt - 1.6, gy = y0 + 62, shown = Math.floor(n * easeOut(f)), base = g.globalAlpha;
  g.fillStyle = P.blue1;
  for (let i = 0; i < shown; i++) { g.beginPath(); g.roundRect ? g.roundRect(GX0 + (i % COLS) * pt, gy + ((i / COLS) | 0) * pt, sq, sq, 1) : g.rect(GX0 + (i % COLS) * pt, gy + ((i / COLS) | 0) * pt, sq, sq); g.fill(); }
  g.globalAlpha = base;
  const yb = gy + Math.ceil(n / COLS) * pt + 4, e = clamp01(f * 3 - 2);
  bracket(g, GX0, GX1, yb, P.blue, e * 1.5);
  T(g, `${num(Math.min(agree[0], shown))} / ${num(n)} predictions equal`, 300, yb + 26, { size: 15, color: P.blue, align: 'center', alpha: clamp01(f * 3) });
  T(g, `${chats} validation chats`, GX1, gy - 8, { size: 10, color: P.muted, align: 'right', alpha: clamp01(f * 3) });
}
