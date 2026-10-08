// Fixed point deep dive. Q.8: four real activations as 16 bits with the binary point drawn through them; every
// matrix's shift, and one row of int8 weights read through its own; a neuron's products, their sum as 32 bits, and
// the shift that drops its low byte (for all 1,152 outputs at once); and the norm gain and 1/√36 multiplied into
// W_q at export, three parts becoming one. All numbers are the model's (layer 1 at "␣BELT" in TELL ME A JOKE).
import { P, LX, GX0, GX1, T, Tsub, cell, band, bracket, hair, tone, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const f2 = (v, dp = 2) => num(v, dp);
const sup = (n) => String(n).replace(/[0-9]/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);

export default {
  box: [130, 520],
  steps: [
    { t: 'Q.8: the integer 256 means 1.0', c: 'ink', dur: 1.2 },
    { t: 'int8 weights, one power-of-two scale per matrix', c: 'ink', dur: 1.4 },
    { t: '(each × each) >> s', c: 'ink', dur: 1.8 },
    { t: 'gains folded into the weights at export', c: 'ink', dur: 1.8 },
  ],
  draw(g, S) {
    const D = S.data.fixed, parts = [q8, shifts, neuron, fold];
    parts.forEach((f, k) => {
      const a = (k ? ease((S.a(k) - .2) / .25) : 1) * (k < 3 ? 1 - ease(S.a(k + 1) / .25) : 1);
      if (a > 0) { g.save(); g.globalAlpha = a; f(g, k ? clamp01((S.a(k) - .2) / .8) : S.a(0), D); g.restore(); }
    });
  },
};

// ---- 16 bits per number, the point after the eighth: whole part on its left, 256ths on its right
function q8(g, a, D) {
  const PT = 22, BW = 19.5, BH = 24, x0 = 300 - 8 * PT, RP = 40, top = 190;
  const rows = [256, ...D.acts.map(([, v]) => v).sort((p, q) => q - p)];
  rows.forEach((v, r) => {
    const s = stag(clamp01(a * 1.5), r, rows.length, .45), y = top + r * RP, one = r === 0;
    T(g, num(v), x0 - 14, y + 17, { size: 15, align: 'right', alpha: s });
    for (let i = 0; i < 16; i++) {
      const b = (v >> (15 - i)) & 1, hi = i < 8;
      cell(g, x0 + i * PT, y + (1 - s) * 5, BW, BH, hi ? (b ? P.ember1 : P.ember0) : (b ? P.blue1 : P.blue0), { alpha: s, label: String(b), size: 12, color: b ? P.ink : hi ? '#c9a491' : '#97a8bd' });
    }
    T(g, `= ${f2(v / 256)}`, x0 + 16 * PT + 10, y + 17, { size: 15, color: one ? P.ink : P.ink2, alpha: clamp01(s * 2 - 1) });
  });
  // the point
  const px = x0 + 8 * PT - 1.25, m = ease(clamp01(a * 2 - .7));
  hair(g, px, top - 22, px, top - 22 + (rows.length * RP + 8) * m, P.ink, 1, m, 2); hair(g, px - 4, top - 22, px + 4, top - 22, P.ink, 1, m, 2);
  const yb = top + rows.length * RP - 8, e = clamp01(a * 2.4 - 1.3);
  bracket(g, x0, px - 2, yb, P.ember, e * 1.5); T(g, 'whole', (x0 + px) / 2, yb + 26, { size: 14, color: P.ember, align: 'center', alpha: e });
  bracket(g, px + 2.5, x0 + 16 * PT - 2.5, yb, P.blue, e * 1.5); T(g, '÷ 256', (px + x0 + 16 * PT) / 2, yb + 26, { size: 14, color: P.blue, align: 'center', alpha: e });
}

// ---- every matrix's shift (8 layers by 6 matrices), and one row of int8 weights read through its matrix's shift
const NAMES = ['q', 'k', 'v', 'o', '1', '2'];
function shifts(g, a, D) {
  const CW = 58, CH = 19, x0 = 300 - 3 * CW + 20, cx = (c) => x0 + c * CW, ry = (r) => 172 + r * 22, HL = [0, 4], ga = clamp01(a / .5);
  NAMES.forEach((n, c) => Tsub(g, 'W', n, cx(c) + (CW - 4) / 2, 164, { size: 14, color: P.ink2, align: 'center', alpha: stag(ga, c, 6, .6) }));
  D.shifts.forEach((row, r) => {
    T(g, `layer ${r + 1}`, x0 - 14, ry(r) + 14, { caps: true, color: P.ink2, align: 'right', alpha: stag(ga, r, 8, .5) });
    row.forEach((s, c) => {
      const hl = r === HL[0] && c === HL[1];
      cell(g, cx(c), ry(r), CW - 4, CH, hl ? P.ember1 : s >= 11 ? P.blue1 : s >= 9 ? '#c9d8ea' : P.blue0, { alpha: stag(ga, r * 6 + c, 48, .3), label: String(s), size: 12, color: hl || s >= 9 ? P.ink : P.blue });
    });
  });
  // the highlighted matrix's row: the int8 numbers on the wire, and what each stands for
  const b = clamp01((a - .45) / .55), y = 396, n = D.row.length, pw = 46, wx = 300 - n * pw / 2;
  T(g, `w ÷ 2${sup(D.s)}`, 300, y - 12, { size: 14, color: P.ink2, align: 'center', alpha: ease(b * 2) });
  D.row.forEach((w, j) => {
    const s = stag(clamp01(b * 1.3 - .1), j, n, .4), x = wx + j * pw;
    cell(g, x, y, pw - 4, 26, tone(w, 60, .14), { alpha: s, label: num(w), size: 13 });
    T(g, f2(w / 2 ** D.s, 3).replace(/^(−?)0\./, '$1.'), x + (pw - 4) / 2, y + 42, { size: 10, color: P.muted, align: 'center', alpha: s });
  });
  Tsub(g, 'w', D.k, wx - 14, y + 18, { size: 14, align: 'right', alpha: ease(b * 2) });
  const e = clamp01(b * 2 - 1);
  bracket(g, wx, wx + n * pw - 4, y + 50, P.ink, e * 1.5); T(g, 'int8: −127 … 127', 300, y + 76, { size: 14, align: 'center', alpha: e });
}

// ---- one neuron: x · w for each signal, the sum as 32 bits, and the shift that drops its low eight
function neuron(g, a, D) {
  const N = 8, pw = 58, x0 = 300 - N * pw / 2, ys = [150, 186, 222], row = D.row.slice(0, N), xs = D.n.slice(0, N);
  const ta = clamp01(a / .4);
  [[xs, P.ember1, 'x'], [row, P.blue1, null], [row.map((w, j) => w * xs[j]), P.grey, null]].forEach(([vals, fill, lab], r) => {
    const ra = clamp01(ta * 2 - r * .45);
    if (r === 1) Tsub(g, 'w', D.k, x0 - 14, ys[r] + 17, { size: 14, align: 'right', alpha: ease(ra * 2) }); else if (lab) T(g, lab, x0 - 14, ys[r] + 17, { size: 15, align: 'right', alpha: ease(ra * 2) });
    vals.forEach((v, j) => {
      const s = stag(ra, j, N, .4), fade = j < N - 2 ? 1 : j === N - 2 ? .6 : .3;
      cell(g, x0 + j * pw, ys[r] + (1 - s) * 5, pw - 4, 24, fill, { alpha: s * fade, label: num(v), size: r === 2 ? 12 : 13 });
    });
  });
  for (let j = 0; j < N - 2; j++) { T(g, '×', x0 + j * pw + (pw - 4) / 2, ys[1] - 2.5, { size: 11, color: P.ink2, align: 'center', alpha: clamp01(ta * 2 - .8) }); T(g, '=', x0 + j * pw + (pw - 4) / 2, ys[2] - 2.5, { size: 11, color: P.ink2, align: 'center', alpha: clamp01(ta * 2 - 1.2) }); }
  const sa = clamp01((a - .3) / .2);
  bracket(g, x0, x0 + N * pw - 4, ys[2] + 30, P.ink, sa * 1.5); T(g, `Σ = ${num(D.sum)}`, 300, ys[2] + 56, { size: 15, align: 'center', alpha: clamp01(sa * 2 - 1) });
  // the sum's bits; the shift slides them right and the low byte falls off
  const BP = (GX1 - GX0) / 32, BW = BP - 2.25, BH = 18, bx = (i) => GX0 + i * BP, yb1 = 312, yb2 = 358;
  const ba = clamp01((a - .45) / .2), mv = ease(clamp01((a - .62) / .2)), e = clamp01((a - .82) / .18), bits = [...Array(32)].map((_, i) => (D.sum >>> (31 - i)) & 1);
  T(g, 'Σ', LX, yb1 + 14, { size: 15, alpha: ba });
  bits.forEach((b, i) => { const lo = i >= 32 - D.s; cell(g, bx(i), yb1, BW, BH, lo ? (b ? P.blue1 : P.blue0) : (b ? P.ember1 : P.ember0), { alpha: stag(ba, i, 32, .3), label: String(b), size: 10.5, color: b ? P.ink : lo ? '#97a8bd' : '#c9a491' }); });
  T(g, `≫ ${D.s}`, 300, yb2 - 9, { size: 14, color: P.ink2, align: 'center', alpha: ease(mv * 3) });
  T(g, 'y', LX, yb2 + 14, { size: 15, alpha: clamp01(mv * 3 - 2) });
  bits.forEach((b, i) => {
    const lo = i >= 32 - D.s, x = bx(i) + D.s * BP * mv; if (mv <= 0) return;
    cell(g, lo ? bx(i) + BP * 2 * mv : x, yb2 + (lo ? 14 * mv : 0), BW, BH, lo ? (b ? P.blue1 : P.blue0) : (b ? P.ember1 : P.ember0), { alpha: (lo ? 1 - mv : 1) * ease(mv * 4), label: String(b), size: 10.5, color: b ? P.ink : lo ? '#97a8bd' : '#c9a491' });
  });
  for (let i = 0; i < D.s; i++) cell(g, bx(i), yb2, BW, BH, P.ember0, { alpha: clamp01(mv * 3 - 2), label: '0', size: 10.5, color: '#c9a491' });
  bracket(g, GX0, GX1, yb2 + 24, P.ember, e * 1.5); T(g, `${num(D.y)} = ${f2(D.y / 256)}`, 300, yb2 + 50, { size: 15, color: P.ember, align: 'center', alpha: e });
  // the same shift, once, for every neuron of the layer
  const yo = yb2 + 76, mk = GX0 + (D.k + .5) * (GX1 - GX0) / D.ff;
  band(g, GX0, yo, GX1 - GX0, 14, D.raw, D.rawMax, { t: easeOut(e * 1.4), floor: .1 });
  hair(g, mk, yo - 8, mk, yo + 14, P.ember, 1, clamp01(e * 2 - 1), 2);
  T(g, num(D.ff), GX1, yo + 28, { size: 10, color: P.muted, align: 'right', alpha: e });
}

// ---- export: the norm gain and 1/√36 multiplied into W_q, then rounded to int8 with its shift
function fold(g, a, D) {
  const F = D.fold, y = 160, A = ease(a / .25), m = ease(clamp01((a - .25) / .3)), cw = 96, gap = 6;
  // three steps in training become one row of numbers in the game
  const xs = [300 - 1.5 * cw - gap, 300 - cw / 2, 300 + cw / 2 + gap].map((x, i) => lerp(x, 300 - cw / 2, m));
  T(g, 'training', 300, y - 14, { caps: true, color: P.ink2, align: 'center', alpha: A * (1 - m) });
  T(g, 'the game', 300, y - 14, { caps: true, color: P.ember, align: 'center', alpha: m });
  cell(g, xs[0], y, cw, 30, P.blue1, { alpha: A * (1 - m), label: '× g', size: 15 });
  cell(g, xs[2], y, cw, 30, P.blue1, { alpha: A * (1 - m), label: '÷ √36', size: 15 });
  cell(g, xs[1], y, cw, 30, m > .5 ? P.ember1 : P.grey, { alpha: A });
  Tsub(g, 'W', 'q', 300, y + 20, { size: 15, align: 'center', alpha: A });
  // the real numbers, column by column
  const b = clamp01((a - .45) / .55), n = F.w.length, pw = 86, x0 = 300 - n * pw / 2 + 14, ry = [232, 274, 340, 388];
  const rows = [
    ['w', F.w.map((v) => f2(v, 4)), P.grey, P.ink],
    ['g', F.g.map((v) => f2(v, 3)), P.blue1, P.ink],
    [null, F.w.map((v, j) => f2(v * F.g[j] / 6 * 2 ** F.sq, 2)), P.ember0, P.ink2],
    ['int8', F.q.map((v) => num(v)), P.ember1, P.ink],
  ];
  rows.forEach(([lab, vals, fill, ink], r) => {
    const s0 = ease(clamp01(b * 2.6 - r * .45));
    if (lab) T(g, lab, x0 - 14, ry[r] + 18, { size: lab === 'int8' ? 10.5 : 15, caps: lab === 'int8', align: 'right', alpha: s0 });
    vals.forEach((v, j) => cell(g, x0 + j * pw, ry[r], pw - 5, 26, fill, { alpha: clamp01(s0 * 1.5 - j * .1), label: v, size: 13, color: ink }));
    if (r === 1) for (let j = 0; j < n; j++) T(g, '×', x0 + j * pw + (pw - 5) / 2, ry[1] - 4, { size: 12, color: P.ink2, align: 'center', alpha: s0 });
  });
  T(g, `w × g ÷ √36 × 2${sup(F.sq)}`, 300 + 7, ry[2] - 12, { size: 14, color: P.ink2, align: 'center', alpha: ease(clamp01(b * 2.6 - .9)) });
  const e = clamp01(b * 2.6 - 1.6);
  bracket(g, x0, x0 + n * pw - 5, ry[3] + 32, P.ember, e * 1.5); T(g, `s = ${F.sq}`, 300 + 7, ry[3] + 58, { size: 15, color: P.ember, align: 'center', alpha: e });
}
