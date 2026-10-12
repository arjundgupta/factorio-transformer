// Deep dive: the quantization-aware forward pass is the circuit, written in PyTorch. Each part is drawn as what is
// particular to it, with the real numbers of one case:
//   matmul    the 288 int8 weights of one row (layer 3's query row 72) as a histogram inside the int8 range, then the
//             product and its shift;
//   RMSNorm   the forward pass reads 1/sqrt off the circuit's 60 deciders (a staircase) while the gradient follows the
//             true curve (a straight line on these axes), with the case before layer 3's MLP marked;
//   attention the score's 32 bits losing their low 8, and the one division dropping its fraction (">" in layer 3,
//             head 3).
// Then the export: the numbers the generator writes into the game.
import { K, fsize, P, GX0, GX1, T, cell, bracket, hair, tone, BITP, BITW, bitX, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';
const SUP = (n) => String(n).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join('');

const W = GX1 - GX0, RH = 30;

export default {
  box: [128, 650],
  steps: [
    { t: 'matmul: round, clamp, floor', c: 'ink', dur: 1.2 },
    { t: 'RMSNorm: >> 4, Σx²/d, the same 1/√ table', c: 'ink', dur: 1.2 },
    { t: 'attention: >> 8, the exp staircase, truncating division', c: 'ink', dur: 1.2 },
    { t: 'export: int8 rows, shifts, Q.8 embeddings', c: 'ink', dur: 1.2 },
  ],
  draw(g, S) {
    const d = S.data, F = [matmul, rms, attn, exp], D = [d.qat, d.mlp, d.attn, d.qat], ST = S.seq ? 330 : 0;
    // (in a run on the front page, S.seq, the parts stand one under another, ST apart, and the frame moves down to each
    // as it builds: nothing clears, so each part grows below the one before; build_inline.py's STACK moves the crops)
    F.forEach((f, k) => {   // each part clears before the next one builds
      const a = ST ? S.a(k) : k ? clamp01((S.a(k) - .25) / .75) : S.a(0), out = ST ? 0 : k < 3 ? ease(clamp01(S.a(k + 1) * 4)) : 0, vis = (ST || !k ? 1 : ease(clamp01((S.a(k) - .25) * 6))) * (1 - out);
      if (vis > 0 && S.a(k) > 0) { g.save(); if (ST) g.translate(0, k * ST); g.globalAlpha = vis; f(g, a, D[k], d); g.restore(); }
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
  // why the row does not fill ±127: one scale serves the whole matrix, and its largest weight (in another row) sets it
  T(g, `this row’s ${q.W.length} weights stay within ±${q.wmax}`, 300, yb + 56, { size: 14, color: P.ink2, align: 'center', alpha: clamp01(f * 2 - .8) });
  T(g, `one power-of-two scale per matrix: 2${SUP(s)} puts its largest at ${q.wmat}`, 300, yb + 56 + fsize(13) * 1.3, { size: 13, color: P.ink2, align: 'center', alpha: clamp01(f * 2 - .8) });
  // the product for this row, then the shift
  const r = clamp01((a - .78) / .22);
  T(g, `x · w = ${num(q.raw)}`, 300 - 12, yb + 92 + fsize(13) * 1.3, { size: 15, align: 'right', alpha: ease(r * 2) });
  T(g, `≫ ${s} = ${num(q.y)}`, 300 + 6, yb + 92 + fsize(13) * 1.3, { size: 15, color: P.blue, alpha: ease(r * 2 - .8) });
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
  hair(g, X(1), Y(65536), X(65536), Y(256), P.ember, tl, 1, 1.5);
  if (ts > 0) {
    g.save(); g.beginPath(); g.rect(x0 - 2, yt - 20, (x1 - x0 + 4) * ts, yb - yt + 30); g.clip();
    g.strokeStyle = P.blue; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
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
  T(g, 'the gradient: the true 1/√', x1, yt + 4, { size: 14, color: P.ember, align: 'right', alpha: ease(tl * 2 - .6) });
  T(g, `the forward pass: ${n} deciders`, x1, yt + 26, { size: 14, color: P.blue, align: 'right', alpha: ease(ts * 3) });
  // this case: its mean square, read off the stairs
  const f = clamp01((a - .72) / .28), mx = X(m.ms), my = Y(m.inv);
  hair(g, mx, yb + 6, mx, my, P.ink, easeOut(f * 1.6), .7, 1);
  if (f > .5) { g.save(); g.globalAlpha *= clamp01(f * 4 - 2); g.fillStyle = '#fff'; g.strokeStyle = P.blue; g.lineWidth = 2; g.beginPath(); g.arc(mx, my, 4.5, 0, 7); g.fill(); g.stroke(); g.restore(); }
  T(g, `ms = ${num(m.ms)}`, mx + 8, yb - 6, { size: 14, color: P.ink2, alpha: clamp01(f * 3 - 1) });
  T(g, `INV = ${num(m.inv)}`, mx + 10, my - 9, { size: 15, color: P.blue, alpha: clamp01(f * 3 - 1.8) });
}

// ---- 2: the two places attention loses bits: a score's low 8 fall off in the shift, and the one division drops its
// fraction
function attn(g, a, d) {
  if (!d) return;
  const p = d.pos, u = d.raw[p] + 2 ** 28, yr = 182, in0 = ease(clamp01(a * 5)), sh = ease(clamp01((a - .22) / .3));
  T(g, '(q · k + 2²⁸) ≫ 8', 300, 154, { size: 14, color: P.ink2, align: 'center', alpha: in0 });
  for (let i = 0; i < 32; i++) {
    const b = 31 - i, bit = Math.floor(u / 2 ** b) % 2, t = clamp01(a * 7 - i / 32 * 1.2); if (t <= 0) continue;
    if (b >= 8) cell(g, bitX(i) + sh * 8 * BITP, yr, BITW, 22, bit ? P.blue1 : P.blue0, { alpha: t, label: String(bit), size: 10.5, color: bit ? P.ink : '#9faabd' });   // kept: moves down 8 places
    else cell(g, bitX(i), yr + sh * 16, BITW, 22, bit ? P.ember1 : P.ember0, { alpha: t * (1 - clamp01(sh * 1.6)), label: String(bit), size: 10.5, color: bit ? P.ink : '#c9a491' });   // the low 8: gone
    if (i < 8 && sh > 0) cell(g, bitX(i), yr, BITW, 22, P.pale, { alpha: clamp01(sh * 2 - 1), label: '0', size: 10.5, color: P.faint });
  }
  T(g, num(u), GX1, yr + 44, { size: 14, color: P.ink2, align: 'right', alpha: in0 * (1 - sh) });
  T(g, `s = ${num(d.s[p])}`, GX1, yr + 44, { size: 15, color: P.blue, align: 'right', alpha: sh });
  T(g, 'the low 8 bits fall off', bitX(24) - 12, yr + 44, { size: 13, color: P.ember, align: 'right', alpha: clamp01(sh * 2) * (1 - clamp01((a - .6) * 5)) });
  // the division: where the exact quotient is, and where the circuit (and the training code) put it
  const f = clamp01((a - .58) / .42), numer = d.V.reduce((t, v, j) => t + d.e[j] * v[0], 0), q = numer / d.Z, lo = Math.trunc(q), hi = lo + (q < 0 ? -1 : 1);
  if (f <= 0) return;
  const ya = 306, xa = GX0 + 110, xb = GX1 - 110, X = (v) => lerp(xa, xb, Math.abs(v - lo)), on = ease(f * 4), mv = ease(clamp01((f - .45) / .4));
  T(g, 'out = trunc(Σ e × v ÷ Z)', 300, ya - 44, { size: 14, color: P.ink2, align: 'center', alpha: on });
  hair(g, xa - 24, ya, xb + 24, ya, P.faint, easeOut(f * 3), 1, 1);
  [lo, hi].forEach((v) => { hair(g, X(v), ya - 5, X(v), ya + 5, P.ink2, 1, on, 1); T(g, num(v), X(v), ya + 23, { size: 13, color: v === lo && mv > .9 ? P.blue : P.muted, align: 'center', alpha: on }); });
  cell(g, X(lo), ya - 1.5, X(q) - X(lo), 3, P.blue1, { alpha: on * mv, r: 1.5 });   // what is dropped
  T(g, `${num(numer)} ÷ ${num(d.Z)} = ${q.toFixed(2)}`, X(q), ya - 14, { size: 13, color: P.ember, align: 'center', alpha: on * (1 - mv * .55) });
  g.save(); g.globalAlpha *= on; g.fillStyle = mv > .02 ? P.blue : P.ember; g.beginPath(); g.arc(lerp(X(q), X(lo), mv), ya, 4.5, 0, 7); g.fill(); g.restore();
  T(g, `out = ${num(d.out[0])}`, 300, ya + 56, { size: 15, color: P.blue, align: 'center', alpha: clamp01(mv * 3 - 2) });
}

// ---- 3: export: what the Python generator writes into the game, with real numbers: a matrix row as int8 weights (one
// constant combinator), its matrix's shift (one arithmetic combinator), and an embedding column in Q.8
function exp(g, a, q, d) {
  const e = d.embed; if (!q || !e) return;
  const N = 12, gap = 4, cw = (W - 60 - gap * (N - 1)) / N, row = (k) => ease(clamp01(a * 3.2 - k * .9));
  T(g, 'what the generator writes into the game', 300, 154, { size: 14, color: P.ink2, align: 'center', alpha: row(0) });
  const strip = (y, vals, m, more, k) => {
    const f = row(k); if (f <= 0) return;
    vals.slice(0, N).forEach((v, j) => cell(g, GX0 + j * (cw + gap), y, cw, 24, tone(v, m, .22), { alpha: f * clamp01(f * 3 - j / N), label: num(v), size: 11, color: P.ink }));
    T(g, more, GX1, y + 17, { size: 13, color: P.muted, align: 'right', alpha: f });
  };
  T(g, `layer ${q.layer + 1}, query row ${q.row}: int8 weights, one constant combinator`, GX0, 192, { size: 13, color: P.ember, alpha: row(0) });
  strip(200, q.W, 127, `… ${q.W.length}`, 0);
  T(g, 'its matrix’s shift, one arithmetic combinator', GX0, 254, { size: 13, color: P.blue, alpha: row(1) });
  if (row(1) > 0) cell(g, GX0, 262, 120, 24, P.blue0, { alpha: row(1), label: `each ≫ ${q.s}`, size: 12, color: P.blue });
  T(g, `embedding neuron ${e.i}: Q.8 numbers (256 = 1.0), one constant combinator`, GX0, 316, { size: 13, color: P.ember, alpha: row(2) });
  strip(324, e.colE, Math.max(...e.colE.map(Math.abs)), `… ${num(e.V + e.T)}`, 2);
}
