// Deep dive: the measured rules of combinator arithmetic. Ten small demonstrations on one card layout (a setting,
// its inputs, its output), each the behaviour the model depends on, as measured in a test world (Factorio 2.1.24).
import { C, text, chip, box, wire, arrow, combinator, pulse, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const CX = 300;
const W8 = 8483616, NS = 1.5;   // signal-multiplies per tick (one per weight), ns each (M5 MacBook, measured)

export default {
  box: [150, 505],
  steps: [
    { t: 'each[red] × each[green] → one signal', c: 'ink' },
    { t: 'each[red] × R[green] → each', c: 'ink' },
    { t: 'each ^ 2 → one signal', c: 'ink' },
    { t: '1,210 signals on one wire', c: 'blue' },
    { t: 'int32: wraps on overflow', c: 'red' },
    { t: 'division truncates; x / 0 = 0', c: 'ink' },
    { t: '>> is arithmetic; the amount is taken mod 32', c: 'ink' },
    { t: 'one tick per combinator', c: 'amber', dur: 1.6 },
    { t: 'wires reach ~9 tiles, edge to edge', c: 'green' },
    { t: '≈ 1.5 ns per signal-multiply per tick', c: 'purple', dur: 1.1 },
  ],
  draw(g, S) {
    const D = [dot, scalar, square, width, wrap, divide, shift, ticks, reach, cost];
    D.forEach((f, k) => {
      const vis = S.e(k) * (k < D.length - 1 ? 1 - S.e(k + 1) : 1);   // each demonstration hands over to the next
      if (vis <= 0) return;
      g.save(); g.globalAlpha = vis; f(g, S.a(k)); g.restore();
    });
  },
};

// ---- shared pieces: a labelled row of signal chips, centred; the setting; the result
function row(g, vals, y, color, a, label, names = ['A', 'B', 'C']) {
  const n = vals.length, w = 56, gap = 14, x0 = CX - (n * w + (n - 1) * gap) / 2;
  text(g, label, x0 - 16, y + 19, { size: 12, color, align: 'right', alpha: ease(a * 2) });
  vals.forEach((v, i) => {
    const s = stag(a, i, n, .5), x = x0 + i * (w + gap);
    if (names[i]) text(g, names[i], x + w / 2, y - 6, { size: 10, color: C.muted, align: 'center', alpha: s });
    chip(g, x, y - (1 - s) * 6, w, 28, num(v), { stroke: color, color, alpha: s, size: 14 });
  });
}
function setting(g, label, y, a, sub) { combinator(g, CX - 140, y, 280, 50, label, { alpha: ease(a), size: 14, sub }); }
function result(g, label, y, a, color = C.amber) {
  const s = ease(a);
  chip(g, CX - 46, y, 92, 34, label, { fill: '#fff6e5', stroke: color, color: C.ink, alpha: s, size: 16, weight: 600 });
}
function flow(g, y0, y1, a) { arrow(g, CX, y0, CX, y1, C.ink2, easeOut(a), 1.3, ease(a * 2)); }

// 0 · a dot product in one entity
function dot(g, a) {
  row(g, [3, -1, 2], 170, C.red, stag(a, 0, 4), 'red');
  row(g, [2, 4, 1], 236, C.green, stag(a, 1, 4), 'green');
  flow(g, 272, 302, stag(a, 2, 4)); setting(g, 'each × each → N', 306, stag(a, 2, 4));
  const r = stag(a, 3, 4);
  text(g, '3·2 + (−1)·4 + 2·1', CX, 386, { size: 13, color: C.ink2, align: 'center', alpha: r });
  flow(g, 394, 420, r); result(g, 'N = 4', 424, r);
}
// 1 · a scalar times a vector
function scalar(g, a) {
  row(g, [3, -1, 2], 170, C.red, stag(a, 0, 4), 'red');
  row(g, [2], 236, C.green, stag(a, 1, 4), 'green', ['R']);
  flow(g, 272, 302, stag(a, 2, 4)); setting(g, 'each × R → each', 306, stag(a, 2, 4));
  const r = stag(a, 3, 4); flow(g, 362, 392, r);
  row(g, [6, -2, 4], 404, C.amber, r, 'out', []);
}
// 2 · the sum of squares
function square(g, a) {
  row(g, [3, -1, 2], 190, C.red, stag(a, 0, 3), 'red');
  flow(g, 226, 256, stag(a, 1, 3)); setting(g, 'each ^ 2 → N', 260, stag(a, 1, 3), 'RMSNorm');
  const r = stag(a, 2, 3);
  text(g, '9 + 1 + 4', CX, 340, { size: 13, color: C.ink2, align: 'center', alpha: r });
  flow(g, 348, 374, r); result(g, 'N = 14', 378, r);
}
// 3 · how wide a vector a wire holds
function width(g, a) {
  const X0 = 60, X1 = 540, Y = 200, X = (n) => X0 + (X1 - X0) * n / 1210;
  const lim = ease(a * 2);
  box(g, X0, Y, X1 - X0, 34, { fill: C.cell, stroke: C.line, r: 3, alpha: lim });
  for (let n = 0; n <= 1210; n += 110) { g.save(); g.globalAlpha *= lim * .5; g.fillStyle = C.faint; g.fillRect(X(n), Y + 34, 1, 5); g.restore(); }
  text(g, '1,210 signals', X1, Y - 10, { size: 12, color: C.ink, align: 'right', alpha: lim, weight: 600 });
  text(g, '0', X0, Y - 10, { size: 11, color: C.muted, alpha: lim });
  [[288, C.blue, 'model width: 288', 280], [1152, C.amber, 'MLP width: 1,152', 360]].forEach(([n, col, lab, y], i) => {
    const s = stag(a, i, 2, .6);
    box(g, X0, y, (X(n) - X0) * easeOut(s), 26, { fill: col, stroke: null, r: 3, alpha: .85 * Math.min(1, s * 3) });
    text(g, lab, X0, y - 8, { size: 12, color: col, alpha: s });
    g.save(); g.globalAlpha *= s * .45; g.strokeStyle = col; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(n), Y + 34); g.lineTo(X(n), y); g.stroke(); g.restore();
  });
  text(g, `${(1210 - 1152).toLocaleString('en-US')} to spare`, X1, 410, { size: 11, color: C.muted, align: 'right', alpha: stag(a, 1, 2, .6) });
}
// 4 · int32 overflow
function wrap(g, a) {
  const s1 = stag(a, 0, 3), s2 = stag(a, 1, 3), s3 = stag(a, 2, 3);
  chip(g, CX - 120, 170, 240, 36, '2,147,483,647', { stroke: C.ink2, color: C.ink, alpha: s1, size: 16 });
  text(g, '2³¹ − 1, the largest int32', CX, 228, { size: 11, color: C.muted, align: 'center', alpha: s1 });
  text(g, '+ 1', CX, 268, { size: 18, color: C.ink, align: 'center', alpha: s2, weight: 600 });
  flow(g, 280, 312, s3);
  chip(g, CX - 120, 318, 240, 36, '−2,147,483,648', { fill: '#fdecea', stroke: C.red, color: C.red, alpha: s3, size: 16, weight: 600 });
  text(g, '0111…1111 + 1 = 1000…0000', CX, 384, { size: 12, color: C.ink2, align: 'center', alpha: s3 });
}
// 5 · truncating division
function divide(g, a) {
  [[7, 2, 3], [-7, 2, -3], [5, 0, 0]].forEach(([x, y, r], i) => {
    const s = stag(a, i, 3, .5), Y = 190 + i * 80, CX = 270;
    chip(g, CX - 200, Y, 64, 34, num(x), { stroke: C.red, color: C.red, alpha: s, size: 15 });
    combinator(g, CX - 116, Y - 2, 72, 38, '/', { alpha: s, size: 16 });
    chip(g, CX - 24, Y, 64, 34, num(y), { stroke: C.green, color: C.green, alpha: s, size: 15 });
    text(g, '=', CX + 66, Y + 23, { size: 16, color: C.ink, align: 'center', alpha: s });
    chip(g, CX + 92, Y, 64, 34, num(r), { fill: '#fff6e5', stroke: C.amber, color: C.ink, alpha: s, size: 15, weight: 600 });
    text(g, ['3.5 → 3', 'toward 0', 'no error'][i], CX + 172, Y + 22, { size: 11, color: C.muted, alpha: s });
  });
}
// 6 · arithmetic shift, amount mod 32
function shift(g, a) {
  const s1 = stag(a, 0, 2, .6), s2 = stag(a, 1, 2, .6);
  const bits = (v) => [...Array(8)].map((_, i) => (v >> (7 - i)) & 1);   // low 8 bits of a two's-complement int
  const cells = (b, x, y, col, al) => b.forEach((v, i) => chip(g, x + i * 26, y, 24, 26, String(v), { stroke: col, color: col, alpha: al, size: 12 }));
  text(g, '−20', CX - 200, 186, { size: 15, color: C.red, align: 'right', alpha: s1 });
  cells(bits(-20), CX - 180, 168, C.red, s1);
  text(g, '…', CX + 34, 186, { size: 13, color: C.faint, alpha: s1 });
  text(g, '>> 2', CX + 120, 186, { size: 14, color: C.ink, alpha: s1, weight: 600 });
  arrow(g, CX - 76, 200, CX - 76, 226, C.ink2, s1, 1.2);
  text(g, '−5', CX - 200, 252, { size: 15, color: C.amber, align: 'right', alpha: s1, weight: 600 });
  cells(bits(-5), CX - 180, 234, C.amber, s1);
  text(g, 'the sign bit is copied in', CX + 50, 252, { size: 11, color: C.muted, alpha: s1 });
  box(g, CX - 230, 300, 460, 1, { fill: C.line, stroke: null, alpha: s2 });
  text(g, '40 >> 33', CX - 70, 360, { size: 16, color: C.ink, align: 'right', alpha: s2 });
  text(g, '=', CX, 360, { size: 16, color: C.ink, align: 'center', alpha: s2 });
  text(g, '40 >> 1 = 20', CX + 70, 360, { size: 16, color: C.ink, alpha: s2, weight: 600 });
  text(g, '33 mod 32 = 1', CX, 394, { size: 12, color: C.muted, align: 'center', alpha: s2 });
}
// 7 · a value moves one combinator per tick
function ticks(g, a) {
  const T = Math.min(3, Math.floor(clamp01(a * 1.15) * 4)), build = ease(a * 3);
  const stages = [['5', 'constant'], ['+ 1', 'arithmetic'], ['× 2', 'arithmetic'], ['− 3', 'arithmetic']];
  const vals = [5, 6, 12, 9], X = (i) => 70 + i * 140, Y = 230;
  wire(g, [[X(0) + 50, Y + 25], [X(3) + 10, Y + 25]], C.red, build, 2);
  stages.forEach(([lab, sub], i) => combinator(g, X(i) - 10, Y, 100, 50, lab, { sub, alpha: build, size: 15, color: i <= T ? C.ink : C.faint }));
  for (let i = 0; i <= 3; i++) {
    const on = i <= T, s = on ? 1 : 0;
    chip(g, X(i) + 12, Y + 70, 56, 30, String(vals[i]), { fill: on ? '#fff6e5' : null, stroke: on ? C.amber : C.line, color: on ? C.ink : C.faint, alpha: build, size: 14, weight: on ? 600 : 400 });
    text(g, `tick ${i}`, X(i) + 40, Y + 122, { size: 11, color: on ? C.ink2 : C.faint, align: 'center', alpha: build });
    if (i > 0 && i === T) pulse(g, [[X(i - 1) + 90, Y + 25], [X(i) - 10, Y + 25]], clamp01((a * 1.15 * 4) % 1 + .2), C.red, 3);
    void s;
  }
  text(g, `tick ${T}`, CX, 160, { size: 16, color: C.amber, align: 'center', alpha: build, weight: 600 });
}
// 8 · wire reach, measured between bounding boxes
function reach(g, a) {
  const P = 40, X0 = 60, Y = 230, s1 = stag(a, 0, 3), s2 = stag(a, 1, 3), s3 = stag(a, 2, 3);
  for (let i = 0; i <= 12; i++) { g.save(); g.globalAlpha *= s1 * .5; g.fillStyle = C.line; g.fillRect(X0 + i * P, Y - 30, 1, P + 60); g.restore(); }
  text(g, '1 tile', X0 + P / 2, Y - 40, { size: 10, color: C.muted, align: 'center', alpha: s1 });
  const A = X0 + P, B = X0 + 11 * P;
  box(g, A, Y, P, P, { fill: '#fdecea', stroke: C.red, lw: 1.5, r: 3, alpha: s1 });
  box(g, B, Y, P, P, { fill: '#fdecea', stroke: C.red, lw: 1.5, r: 3, alpha: s1 });
  wire(g, [[A + P / 2, Y + P / 2], [lerp(A + P / 2, B + P / 2, 1), Y + P / 2]], C.red, easeOut(s2), 2);
  // the measured span: edge to edge; centre to centre is one tile more
  arrow(g, A + P, Y + P + 34, B, Y + P + 34, C.green, s3, 1.6); arrow(g, B, Y + P + 34, A + P, Y + P + 34, C.green, s3, 1.6);
  text(g, '9 tiles, edge to edge', (A + P + B) / 2, Y + P + 60, { size: 13, color: C.green, align: 'center', alpha: s3, weight: 600 });
  g.save(); g.globalAlpha *= s3 * .5; g.strokeStyle = C.muted; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(A + P / 2, Y - 14); g.lineTo(B + P / 2, Y - 14); g.stroke(); g.restore();
  text(g, '10 tiles centre to centre', (A + B + P) / 2, Y - 20, { size: 11, color: C.muted, align: 'center', alpha: s3 });
}
// 9 · what it costs to simulate, for this model
function cost(g, a) {
  const ms = W8 * NS / 1e6, ups = 1000 / ms;
  const steps = [
    [num(W8), 'multiplies per tick, one per weight', C.ink],
    [`× ${NS} ns`, 'each, M5 MacBook', C.purple],
    [`= ${ms.toFixed(1)} ms`, 'per tick', C.ink],
    [`≈ ${Math.round(ups)} UPS`, 'updates per second (60 = real time)', C.amber],
  ];
  steps.forEach(([v, lab, col], i) => {
    const s = stag(a, i, 4, .45), y = 160 + i * 66;
    text(g, v, CX - 20, y + 22, { size: i === 3 ? 20 : 17, color: col, align: 'right', alpha: s, weight: 600 });
    text(g, lab, CX, y + 21, { size: 12, color: C.ink2, alpha: s });
  });
  const s = stag(a, 3, 4, .45), X0 = 90, X1 = 510, Y = 440, X = (u) => X0 + (X1 - X0) * u / 100;
  box(g, X0, Y, X1 - X0, 14, { fill: C.cell, stroke: null, r: 3, alpha: s });
  box(g, X0, Y, (X(ups) - X0) * easeOut(s), 14, { fill: C.amber, stroke: null, r: 3, alpha: s });
  g.save(); g.globalAlpha *= s; g.fillStyle = C.ink; g.fillRect(X(60) - 1, Y - 6, 2, 26); g.restore();
  text(g, '60', X(60), Y + 36, { size: 11, color: C.ink, align: 'center', alpha: s });
  text(g, 'worst case: every input changes every tick', CX, Y + 62, { size: 11, color: C.muted, align: 'center', alpha: s });
}
