// Fixed point deep dive. Q.8: four real activations as 16 bits with the binary point drawn through them; every
// matrix's shift, and one row of int8 weights read through its own; a neuron's products, their sum as 32 bits, and
// the shift that drops its low byte (for all 1,152 outputs at once). All numbers are the model's (layer 1 at "␣BELT" in
// TELL ME A JOKE).
// Each part clears before the next builds, except the row of int8 weights, which the neuron then uses: it moves down
// into its place instead of being drawn again.
import { P, LX, GX0, GX1, T, Tsub, cell, band, bracket, hair, tone, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const f2 = (v, dp = 2) => num(v, dp);
const sup = (n) => String(n).replace(/[0-9]/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);

export default {
  box: [130, 520],
  steps: [
    { t: 'Q.8: the integer 256 means 1.0', c: 'ink', dur: 2 },
    { t: 'int8 weights, one shift per matrix', c: 'ink', dur: 2 },
    { t: '(each × each) >> s', c: 'ink', dur: 3 },
  ],
  draw(g, S) {
    const D = S.data.fixed, parts = [q8, shifts, neuron], ST = S.seq ? 420 : 0;
    // (in a run on the front page, S.seq, the parts stand one under another, ST apart, and the frame moves down to each
    // as it builds: nothing clears, so each part grows below the one before; build_inline.py's STACK moves the crops)
    parts.forEach((f, k) => {
      const a = ST ? (S.a(k) > 0 ? 1 : 0) : (k ? ease((S.a(k) - .2) / .25) : 1) * (k < parts.length - 1 ? 1 - ease(S.a(k + 1) / .25) : 1);
      if (a > 0) { g.save(); if (ST) g.translate(0, k * ST); g.globalAlpha = a; f(g, ST ? S.a(k) : k ? clamp01((S.a(k) - .2) / .8) : S.a(0), D, S); g.restore(); }
    });
    // the weight row: in the shifts' figure, then (when that is already up) carried into the neuron's
    const r1 = S.a(1), r2 = S.a(2);
    if (r1 > 0) { g.save(); if (ST) g.translate(0, ST * (1 + ease(r2))); wrow(g, D, ST ? r1 : clamp01((r1 - .2) / .8), r2, r1 >= .999); g.restore(); }
  },
};

// ---- 16 bits per number, the point after the eighth: whole part on its left, 256ths on its right. The whole part is
// two's complement, so a negative number's is negative and its fraction still counts up: −342 is −2 + 170/256
const bitc = (b) => (b ? P.grey : P.pale), bitt = (b) => (b ? P.ink : P.muted);
function q8(g, a, D) {
  const PT = 22, BW = 19.5, BH = 24, x0 = 300 - 8 * PT, RP = 40, top = 190;
  const rows = [256, ...D.acts.map(([, v]) => v).sort((p, q) => q - p)], neg = rows.length - 1;
  rows.forEach((v, r) => {
    const s = stag(clamp01(a * 1.6), r, rows.length, .45), y = top + r * RP, one = r === 0;
    T(g, num(v), x0 - 14, y + 17, { size: 15, color: v < 0 ? P.ember : P.ink, align: 'right', alpha: s });
    for (let i = 0; i < 16; i++) { const b = (v >> (15 - i)) & 1; cell(g, x0 + i * PT, y + (1 - s) * 5, BW, BH, bitc(b), { alpha: s, label: String(b), size: 12, color: bitt(b) }); }
    T(g, `= ${f2(v / 256)}`, x0 + 16 * PT + 10, y + 17, { size: 15, color: one ? P.ink : v < 0 ? P.ember : P.ink2, alpha: clamp01(s * 2 - 1) });
  });
  // the point
  const px = x0 + 8 * PT - 1.25, m = ease(clamp01(a * 2.2 - .8));
  hair(g, px, top - 22, px, top - 22 + (rows.length * RP + 8) * m, P.ink, 1, m, 2); hair(g, px - 4, top - 22, px + 4, top - 22, P.ink, 1, m, 2);
  const yb = top + rows.length * RP - 8, e = clamp01(a * 2.4 - 1.3);
  bracket(g, x0, px - 2, yb, P.ink2, e * 1.5); T(g, 'whole part', (x0 + px) / 2, yb + 26, { size: 14, color: P.ink2, align: 'center', alpha: e });
  bracket(g, px + 2.5, x0 + 16 * PT - 2.5, yb, P.ink2, e * 1.5); T(g, '256ths', (px + x0 + 16 * PT) / 2, yb + 26, { size: 14, color: P.ink2, align: 'center', alpha: e });
  // the negative row read out: its whole part is −2 (two's complement), its fraction 170/256
  const v = rows[neg], w = v >> 8, f = v & 255, n2 = clamp01((a - .82) / .18), yn = yb + 56;
  T(g, `${(w & 255).toString(2).padStart(8, '0')} = ${num(w)}`, (x0 + px) / 2, yn, { size: 14, color: P.ember, align: 'center', alpha: n2 });
  T(g, `${f.toString(2).padStart(8, '0')} = ${f} ÷ 256 = ${f2(f / 256)}`, (px + x0 + 16 * PT) / 2, yn + 24, { size: 14, color: P.ember, align: 'center', alpha: n2 });
  T(g, `${num(v)} = ${num(w)} + ${f2(f / 256)} = ${f2(v / 256)}`, 300, yn + 54, { size: 15, color: P.ember, align: 'center', alpha: clamp01(n2 * 2 - 1) });
}

// ---- every matrix's shift amount (8 layers by 6 matrices): a weight w in that matrix stands for w ÷ 2^s
const NAMES = ['q', 'k', 'v', 'o', '1', '2'];
const RW = { y: 404, pw: 46, w: 42, h: 26 }, rwx = (n, j) => 300 - n * RW.pw / 2 + j * RW.pw;   // the weight row, in this figure
function shifts(g, a, D) {
  const CW = 58, CH = 19, x0 = 300 - 3 * CW + 20, cx = (c) => x0 + c * CW, ry = (r) => 180 + r * 22, HL = [0, 4], ga = clamp01(a / .5);
  T(g, 'shift amounts, one per matrix', cx(0), 146, { caps: true, color: P.ink2, alpha: ease(ga * 2) });
  NAMES.forEach((n, c) => Tsub(g, 'W', n, cx(c) + (CW - 4) / 2, 172, { size: 14, color: P.ink2, align: 'center', alpha: stag(ga, c, 6, .6) }));
  D.shifts.forEach((row, r) => {
    T(g, `layer ${r + 1}`, x0 - 14, ry(r) + 14, { caps: true, color: P.ink2, align: 'right', alpha: stag(ga, r, 8, .5) });
    row.forEach((s, c) => {
      const hl = r === HL[0] && c === HL[1];
      cell(g, cx(c), ry(r), CW - 4, CH, hl ? P.blue1 : P.grey, { alpha: stag(ga, r * 6 + c, 48, .3), label: String(s), size: 12, color: P.ink });
    });
  });
  // the highlighted matrix's row (drawn by wrow): the int8 numbers on the wire, and what each stands for
  const b = clamp01((a - .45) / .55), y = RW.y, n = D.row.length;
  T(g, `w ÷ 2${sup(D.s)}`, 300, y - 12, { size: 14, color: P.ink2, align: 'center', alpha: ease(b * 2) });
  D.row.forEach((w, j) => T(g, f2(w / 2 ** D.s, 3).replace(/^(−?)0\./, '$1.'), rwx(n, j) + RW.w / 2, y + 42, { size: 10.5, color: P.muted, align: 'center', alpha: stag(clamp01(b * 1.3 - .1), j, n, .4), fit: RW.pw - 5 }));
  const e = clamp01(b * 2 - 1);
  bracket(g, rwx(n, 0), rwx(n, n - 1) + RW.w, y + 50, P.ink, e * 1.5); T(g, 'int8: −127 … 127', 300, y + 76, { size: 14, align: 'center', alpha: e });
}
// the weight row w₂₅₁: built in the shifts' figure; carried (moving up, the two cells past the neuron's eight
// leaving) into the neuron's figure when that one comes after it
const NN = 8, NPW = 58, nx = (j) => 300 - NN * NPW / 2 + j * NPW, NY = [150, 186, 222];
function wrow(g, D, a, r2, carried) {
  const n = D.row.length, b = clamp01((a - .45) / .55), m = carried ? ease(clamp01(r2 / .32)) : 0;
  if (r2 > 0 && !carried) return;   // (the neuron's figure on its own draws its row itself)
  D.row.forEach((w, j) => {
    const s = stag(clamp01(b * 1.3 - .1), j, n, .4), keep = j < NN, fade = j < NN - 2 ? 1 : j === NN - 2 ? .6 : j === NN - 1 ? .3 : 0;
    const x = lerp(rwx(n, j), keep ? nx(j) : rwx(n, j) + 40, m), y = lerp(RW.y, NY[1], m), al = s * lerp(1, fade, m);
    cell(g, x, y, lerp(RW.w, NPW - 4, m), lerp(RW.h, 24, m), tone(w, 60, .14), { alpha: al, label: num(w), size: 13 });
  });
  Tsub(g, 'w', D.k, lerp(rwx(n, 0), nx(0), m) - 14, lerp(RW.y + 18, NY[1] + 17, m), { size: 14, align: 'right', alpha: ease(b * 2) });
}

// ---- one neuron: x · w for each signal, the sum as 32 bits, and the shift that drops its low eight
function neuron(g, a, D, S) {
  const N = NN, pw = NPW, x0 = nx(0), ys = NY, row = D.row.slice(0, N), xs = D.n.slice(0, N), own = S.a(1) < .999;
  const ta = clamp01(a / .4), mx = Math.max(...xs.map(Math.abs)) * 1.5;   // (toned lightly: the numbers in them stay readable)
  [[xs, (v) => tone(v, mx, .12), 'x'], [row, (v) => tone(v, 60, .14), null], [row.map((w, j) => w * xs[j]), () => P.grey, null]].forEach(([vals, fill, lab], r) => {
    if (r === 1 && !own) return;   // (carried in from the shifts' figure)
    const ra = clamp01(ta * 2 - r * .45);
    if (r === 1) Tsub(g, 'w', D.k, x0 - 14, ys[r] + 17, { size: 14, align: 'right', alpha: ease(ra * 2) }); else if (lab) T(g, lab, x0 - 14, ys[r] + 17, { size: 15, align: 'right', alpha: ease(ra * 2) });
    vals.forEach((v, j) => {
      const s = stag(ra, j, N, .4), fade = j < N - 2 ? 1 : j === N - 2 ? .6 : .3;
      cell(g, x0 + j * pw, ys[r] + (1 - s) * 5, pw - 4, 24, fill(v), { alpha: s * fade, label: num(v), size: r === 2 ? 12 : 13 });
    });
  });
  for (let j = 0; j < N - 2; j++) { T(g, '×', x0 + j * pw + (pw - 4) / 2, ys[1] - 2.5, { size: 11, color: P.ink2, align: 'center', alpha: clamp01(ta * 2 - .8) }); T(g, '=', x0 + j * pw + (pw - 4) / 2, ys[2] - 2.5, { size: 11, color: P.ink2, align: 'center', alpha: clamp01(ta * 2 - 1.2) }); }
  // the row runs on past these 8 to all 288, and the bracket and its sum cover the whole of it
  ys.forEach((y, r) => T(g, '…', x0 + N * pw + 4, y + 17, { size: 15, color: P.muted, alpha: ease(clamp01(ta * 2 - r * .45) * 2) }));
  const sa = clamp01((a - .3) / .2);
  bracket(g, x0, x0 + N * pw + 20, ys[2] + 30, P.ink, sa * 1.5); T(g, `Σ of all ${D.d} = ${num(D.sum)}`, x0 + (N * pw + 20) / 2, ys[2] + 56, { size: 15, align: 'center', alpha: clamp01(sa * 2 - 1) });
  // the sum's bits; the shift slides them right and the low byte falls off
  const BP = (GX1 - GX0) / 32, BW = BP - 2.25, BH = 18, bx = (i) => GX0 + i * BP, yb1 = 312, yb2 = 358;
  const ba = clamp01((a - .45) / .2), mv = ease(clamp01((a - .62) / .2)), e = clamp01((a - .82) / .18), bits = [...Array(32)].map((_, i) => (D.sum >>> (31 - i)) & 1);
  T(g, 'Σ', LX, yb1 + 14, { size: 15, alpha: ba });
  bits.forEach((b, i) => { const lo = i >= 32 - D.s; cell(g, bx(i), yb1, BW, BH, bitc(b), { alpha: stag(ba, i, 32, .3), label: String(b), size: 10.5, color: lo ? P.muted : bitt(b) }); });
  T(g, `≫ ${D.s}`, 300, yb2 - 9, { size: 14, color: P.ink2, align: 'center', alpha: ease(mv * 3) });
  T(g, 'y', LX, yb2 + 14, { size: 15, alpha: clamp01(mv * 3 - 2) });
  bits.forEach((b, i) => {
    const lo = i >= 32 - D.s, x = bx(i) + D.s * BP * mv; if (mv <= 0) return;
    cell(g, lo ? bx(i) + BP * 2 * mv : x, yb2 + (lo ? 14 * mv : 0), BW, BH, bitc(b), { alpha: (lo ? 1 - mv : 1) * ease(mv * 4), label: String(b), size: 10.5, color: lo ? P.muted : bitt(b) });
  });
  for (let i = 0; i < D.s; i++) cell(g, bx(i), yb2, BW, BH, P.blue0, { alpha: clamp01(mv * 3 - 2), label: '0', size: 10.5, color: P.blue });   // (copies of the sign, filled in)
  bracket(g, GX0, GX1, yb2 + 24, P.blue, e * 1.5); T(g, `${num(D.y)} = ${f2(D.y / 256)}`, 300, yb2 + 50, { size: 15, color: P.blue, align: 'center', alpha: e });
  // the same shift, once, for every neuron of the layer
  const yo = yb2 + 76, mk = GX0 + (D.k + .5) * (GX1 - GX0) / D.ff;
  band(g, GX0, yo, GX1 - GX0, 14, D.raw, D.rawMax, { t: easeOut(e * 1.4), floor: .1 });
  hair(g, mk, yo - 8, mk, yo + 14, P.blue, 1, clamp01(e * 2 - 1), 2);
  T(g, num(D.ff), GX1, yo + 28, { size: 10, color: P.muted, align: 'right', alpha: e });
}
