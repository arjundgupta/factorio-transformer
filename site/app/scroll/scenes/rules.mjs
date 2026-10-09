// Deep dive: the measured rules of combinator arithmetic. Ten small figures, one per rule the model depends on, as
// measured in a test world (Factorio 2.1.24). Each shows the rule happening rather than stating it: products dropping
// into a sum, squares drawn as squares, a carry rippling through 32 bits, a value advancing one column per tick.
import { P, LX, GX0, GX1, T, cell, bracket, hair, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const CX = 300, CW = 56, CH = 32, GAP = 6, PT = CW + GAP;
const W8 = 8483616, NS = 1.5;   // signal-multiplies per tick (one per weight), ns each (M5 MacBook, measured)
const X3 = [3, -1, 2], col3 = (i) => CX - (3 * CW + 2 * GAP) / 2 + i * PT, mid3 = (i) => col3(i) + CW / 2;

export default {
  box: [130, 520],
  steps: [
    { t: 'each × each → one signal', c: 'ink' },
    { t: 'each × R → each', c: 'ink' },
    { t: 'each ^ 2 → one signal', c: 'ink' },
    { t: '1,210 signals on one wire', c: 'ink', dur: 1.2 },
    { t: 'int32: wraps on overflow', c: 'ink', dur: 1.3 },
    { t: 'division truncates toward zero; x / 0 = 0', c: 'ink', dur: 1 },
    { t: '>> copies the sign in; the amount is taken mod 32', c: 'ink', dur: 1.1 },
    { t: 'one tick per combinator', c: 'ink', dur: 1.8 },
    { t: 'wires reach 9 tiles, edge to edge', c: 'ink', dur: 1 },
    { t: '1.5 ns per signal-multiply per tick', c: 'ink', dur: 1.4 },
  ],
  draw(g, S) {
    const D = [dot, scalar, square, width, wrap, divide, shift, ticks, reach, cost];
    // One drawing going through its states (S.seq, the side-by-side page): what the first three figures share is drawn
    // once and stays where it is while the rest changes under it. The x row holds through all three (it moves up the
    // 6 units the squares' figure has it at) and the × and = signs through the first two; each goes when the figure
    // after its last clears. The figures themselves then leave those out.
    if (S.seq) {
      const a0 = S.a(0), to2 = ease(clamp01((S.a(2) - .3) * 5)), off2 = 1 - ease(clamp01(S.a(2) * 3)), off3 = 1 - ease(clamp01(S.a(3) * 3));
      if (a0 > 0 && off3 > 0) { g.save(); g.globalAlpha = off3; row3(g, X3, lerp(176, 170, to2), P.red1, stag(a0, 0, 4), { names: 'ABC', label: 'x' }); g.restore(); }
      if (a0 > 0 && off2 > 0) { g.save(); g.globalAlpha = off2; signs(g, '×', 226, stag(a0, 1, 4)); signs(g, '=', 286, stag(a0, 2, 4)); g.restore(); }
    }
    D.forEach((f, k) => {
      // each figure clears before the next one builds: out over the first third of the step, in over the rest
      const a = k ? clamp01((S.a(k) - .3) / .7) : S.a(0), out = k < D.length - 1 ? ease(clamp01(S.a(k + 1) * 3)) : 0;
      const vis = (k ? ease(clamp01((S.a(k) - .3) * 5)) : 1) * (1 - out);
      if (vis <= 0 || S.a(k) <= 0) return;
      g.save(); g.globalAlpha = vis; f(g, a, !!S.seq); g.restore();
    });
  },
};

// a row of three named cells, a sign between two rows, a row label
function row3(g, vals, y, fill, a, o = {}) {
  const { names = null, color = P.ink, label = null, fills = null } = o;
  if (label) T(g, label, col3(0) - 18, y + CH / 2 + 5, { size: 15, align: 'right', alpha: ease(a * 2) });
  vals.forEach((v, i) => {
    const s = stag(a, i, 3, .5);
    if (names) T(g, names[i], mid3(i), y - 10, { size: 12, color: P.ink2, align: 'center', alpha: s });
    cell(g, col3(i), y + (1 - s) * 6, CW, CH, fills ? fills[i] : fill, { alpha: s, label: v === null ? null : num(v), size: 15, color });
  });
}
const signs = (g, ch, y, a) => { for (let i = 0; i < 3; i++) T(g, ch, mid3(i), y, { size: 14, color: P.ink2, align: 'center', alpha: stag(a, i, 3, .5) }); };

// 0 · a dot product in one entity
function dot(g, a, shared) {   // (shared: the x row and the signs are drawn once for the first three figures, by draw)
  const W = [2, 4, 1], s3 = stag(a, 2, 4), s4 = stag(a, 3, 4);
  if (!shared) row3(g, X3, 176, P.red1, stag(a, 0, 4), { names: 'ABC', label: 'x' });
  if (!shared) signs(g, '×', 226, stag(a, 1, 4));
  row3(g, W, 236, P.green1, stag(a, 1, 4), { label: 'w' });
  if (!shared) signs(g, '=', 286, s3);
  row3(g, X3.map((v, i) => v * W[i]), 296, P.grey, s3);
  bracket(g, col3(0), col3(2) + CW, 336, P.ink, s4 * 1.6);
  T(g, 'N = 6 − 4 + 2 = 4', CX, 364, { size: 16, align: 'center', alpha: clamp01(s4 * 2 - .8) });
}
// 1 · one number times every signal: R is one cell, used under each name
function scalar(g, a, shared) {
  const s2 = stag(a, 1, 3), s3 = stag(a, 2, 3);
  if (!shared) { row3(g, X3, 176, P.red1, stag(a, 0, 3), { names: 'ABC', label: 'x' }); signs(g, '×', 226, s2); }
  T(g, 'R', col3(0) - 18, 236 + CH / 2 + 5, { size: 15, align: 'right', alpha: ease(s2 * 2) });
  for (let i = 0; i < 3; i++) {   // the one cell, and where it is used again
    const u = i ? stag(s2, i - 1, 2, .6) : ease(s2 * 2);
    cell(g, lerp(col3(0), col3(i), easeOut(u)), 236, CW, CH, i ? P.blue0 : P.blue1, { alpha: i ? u : ease(s2 * 2), label: '2', size: 15, color: i ? P.blue : P.ink });
  }
  if (!shared) signs(g, '=', 286, s3);
  row3(g, X3.map((v) => v * 2), 296, P.grey, s3);
}
// 2 · the sum of squares, drawn as squares: 3 makes nine of them, −1 one, 2 four
function square(g, a, shared) {
  // the row, then each cell's squares growing out of it, then (after a beat) the squares going down into one row
  const s1 = clamp01(a / .22), s2 = clamp01((a - .16) / .3), s3 = clamp01((a - .56) / .44), q = 12, qp = 14;
  if (!shared) row3(g, X3, 170, P.red1, s1, { names: 'ABC', label: 'x' });
  const all = [];
  X3.forEach((v, i) => { const k = Math.abs(v); for (let r = 0; r < k; r++) for (let c = 0; c < k; c++) all.push([i, mid3(i) - k * qp / 2 + c * qp + 1, 222 + r * qp]); });
  const x0 = CX - all.length * qp / 2 + 1, yr = 322;
  all.forEach(([i, x, y], n) => {
    const grow = stag(s2, i, 3, .6), mv = ease(stag(s3, n, all.length, .55));
    cell(g, x, y, q, q, P.ember0, { alpha: grow, r: 1.5 });   // where it came from
    cell(g, lerp(x, x0 + n * qp, mv), lerp(y, yr, mv), q, q, P.ember1, { alpha: grow, r: 1.5 });
  });
  bracket(g, x0 - 1, x0 + all.length * qp - 1, yr + 18, P.ink, clamp01(s3 * 2 - .9));
  T(g, 'N = 9 + 1 + 4 = 14', CX, yr + 46, { size: 16, align: 'center', alpha: clamp01(s3 * 2.4 - 1.4) });
}
// 3 · how wide a vector a wire holds: one square per signal name, the model's two widths filling them
function width(g, a) {
  const COLS = 55, N = 1210, x1 = 520, pt = (x1 - GX0) / COLS, sq = pt - 2, top = 176, ROWS = N / COLS;
  const s0 = ease(a * 3), n1 = Math.round(288 * easeOut(clamp01(a * 3 - .4))), n2 = Math.round(288 + (1152 - 288) * ease(clamp01(a * 2 - .8)));
  g.save(); const base = g.globalAlpha;
  for (let k = 0; k < N; k++) {
    g.globalAlpha = base * s0; g.fillStyle = k < n1 ? P.ember1 : k < n2 && n1 >= 288 ? P.blue1 : P.grey;
    g.beginPath(); g.roundRect ? g.roundRect(GX0 + (k % COLS) * pt, top + ((k / COLS) | 0) * pt, sq, sq, 1.5) : g.rect(GX0 + (k % COLS) * pt, top + ((k / COLS) | 0) * pt, sq, sq); g.fill();
  }
  g.restore();
  const yRow = (k) => top + (((k - 1) / COLS) | 0) * pt + sq;
  T(g, '288', x1 + 10, yRow(288), { size: 14, color: P.ember, alpha: clamp01(a * 3 - 1.2) });
  T(g, '1,152', x1 + 10, yRow(1152), { size: 14, color: P.blue, alpha: clamp01(a * 2.4 - 1.4) });
  bracket(g, GX0, x1, top + ROWS * pt + 4, P.ink, clamp01(a * 2), s0);
  T(g, '1,210', (GX0 + x1) / 2, top + ROWS * pt + 30, { size: 15, align: 'center', alpha: s0 });
}
// 32 bits on the grid (cells 13.5 wide on a 15.75 pitch)
const BP = (GX1 - GX0) / 32, BW = BP - 2.25, BH = 20, bx = (i) => GX0 + i * BP;
const bits32 = (v) => [...Array(32)].map((_, i) => (v >>> (31 - i)) & 1);
function bit(g, x, y, v, a, hot = false) {
  cell(g, x, y, BW, BH, hot ? P.ember : v ? P.ember1 : P.ember0, { alpha: a, label: String(v), size: 11, color: hot ? '#ffffff' : v ? P.ink : '#c9a491' });
}
// 4 · int32 overflow: add 1 to the largest number and the carry runs through every bit into the sign
function wrap(g, a) {
  const s1 = stag(a, 0, 3, .4), c = clamp01((a - .3) / .5), s3 = clamp01((a - .82) / .18), top = bits32(0x7fffffff);
  top.forEach((v, i) => bit(g, bx(i), 186, v, s1));
  bracket(g, GX0, GX1, 212, P.ink, s1 * 1.5); T(g, '2,147,483,647', CX, 238, { size: 15, align: 'center', alpha: s1 });
  T(g, '+ 1', CX, 290, { size: 15, color: P.ink2, align: 'center', alpha: ease(c * 4) });
  const done = Math.floor(c * 33);   // bits the carry has passed, from the right
  for (let i = 0; i < 32; i++) {
    const hit = 31 - i < done, v = i === 0 ? (hit ? 1 : 0) : (hit ? 0 : 1);
    bit(g, bx(i), 300, v, ease(c * 4), (i === 0 && hit) || (31 - i === done - 1 && c < 1));
  }
  bracket(g, GX0, GX1, 326, P.ember, s3 * 1.5); T(g, '−2,147,483,648', CX, 352, { size: 15, color: P.ember, align: 'center', alpha: s3 });
}
// 5 · division drops the fraction, toward zero on both sides; dividing by zero gives zero
function divide(g, a) {
  const Y = 300, X = (v) => CX + v * 54, s0 = ease(a * 3);
  hair(g, X(-4.4), Y, X(4.4), Y, P.ink, easeOut(a * 2.5));
  for (let v = -4; v <= 4; v++) { hair(g, X(v), Y, X(v), Y + 5, P.ink, 1, s0); T(g, num(v), X(v), Y + 20, { size: 10, color: P.muted, align: 'center', alpha: s0 }); }
  [[3.5, 3, '7 / 2 = 3', P.ember], [-3.5, -3, '−7 / 2 = −3', P.ember], [0, 0, '5 / 0 = 0', P.blue]].forEach(([from, to, eq, col], i) => {
    const s = stag(clamp01(a * 1.2 - .15), i, 3, .5), mv = ease(clamp01(s * 2 - .8)), x = X(lerp(from, to, mv));
    if (from !== to) { hair(g, X(from), Y - 26, X(from), Y, P.faint, 1, s * (1 - mv * .4)); T(g, num(from, 1), X(from) + (from > 0 ? 6 : -6), Y - 14, { size: 10, color: P.muted, align: from > 0 ? 'left' : 'right', alpha: s }); }
    hair(g, x, Y - 52, x, Y, col, 1, s, 2); hair(g, x - 4, Y - 52, x + 4, Y - 52, col, 1, s, 2);
    T(g, eq, X(to), Y - 64, { size: 15, color: col, align: 'center', alpha: clamp01(s * 2 - 1) });
  });
}
// 6 · a right shift slides the bits along and fills in copies of the sign; only the low five bits of the amount count
function shift(g, a) {
  const s1 = stag(a, 0, 3, .45), mv = ease(clamp01((a - .25) / .35)), s3 = clamp01((a - .68) / .3), b = bits32(-20);
  T(g, '−20', LX, 176 + 14.5, { size: 14, alpha: s1 }); b.forEach((v, i) => bit(g, bx(i), 176, v, s1));
  T(g, '≫ 2', CX, 224, { size: 15, color: P.ink2, align: 'center', alpha: ease(s1 * 2 - .8) });
  T(g, '−5', LX, 236 + 14.5, { size: 14, alpha: clamp01(mv * 3 - 2) });
  b.forEach((v, i) => { const x = bx(i) + 2 * BP * mv, out = i >= 30 ? 1 - mv : 1; bit(g, x, 236, v, s1 * out * ease(s1 * 2 - .8)); });
  for (let i = 0; i < 2; i++) bit(g, bx(i), 236, 1, clamp01(mv * 3 - 1.6 - i * .2), true);
  // the amount: 33 is 100001; the top bit is dropped
  const am = [1, 0, 0, 0, 0, 1], y = 322;
  T(g, '33', LX, y + 14.5, { size: 14, alpha: s3 });
  am.forEach((v, i) => cell(g, bx(i), y, BW, BH, i ? (v ? P.blue1 : P.blue0) : P.pale, { alpha: s3, label: String(v), size: 11, color: i ? (v ? P.ink : '#97a8bd') : P.faint }));
  bracket(g, bx(1), bx(5) + BW, y + 26, P.blue, s3 * 1.5); T(g, '1', (bx(1) + bx(5) + BW) / 2, y + 52, { size: 15, color: P.blue, align: 'center', alpha: s3 });
  T(g, '40 ≫ 33 = 40 ≫ 1 = 20', bx(6) + 42, y + 15, { size: 15, alpha: clamp01(s3 * 2 - 1) });
}
// 7 · a value moves one combinator per tick: down the page is time, across is the chain
function ticks(g, a) {
  const hd = ['5', '+ 1', '× 2', '− 3'], vals = [5, 6, 12, 9], W = 84, X = (i) => 172 + i * (W + 8), Y = (t) => 196 + t * 40;
  const tt = clamp01(a * 1.1) * 4.2, build = ease(a * 4);
  hd.forEach((h, i) => T(g, h, X(i) + W / 2, 184, { size: 15, color: P.ink2, align: 'center', alpha: build }));
  for (let t = 0; t < 4; t++) {
    const s = ease(clamp01(tt - t));
    T(g, `tick ${t}`, X(0) - 18, Y(t) + 20, { caps: true, color: P.ink2, align: 'right', alpha: build * (.35 + .65 * s) });
    for (let i = 0; i < 4; i++) {
      const on = i <= t;
      cell(g, X(i), Y(t), W, CH, P.pale, { alpha: build });
      if (on) cell(g, X(i), Y(t), W, CH, i === t ? P.ember1 : P.ember0, { alpha: s });
      if (on) T(g, String(vals[i]), X(i) + W / 2 - (i === t ? (1 - s) * 30 : 0), Y(t) + CH / 2 + .5, { size: 15, color: i === t ? P.ink : '#c9a491', align: 'center', base: 'middle', alpha: s });
    }
  }
}
// 8 · how far a wire reaches: nine free tiles between two entities
function reach(g, a) {
  const W = 36, X = (i) => 62 + i * 40, Y = 250, s1 = stag(a, 0, 3, .5), s2 = clamp01((a - .3) / .45), s3 = clamp01((a - .75) / .25);
  for (let i = 0; i < 12; i++) {
    const ent = i === 1 || i === 11, between = i > 1 && i < 11, k = i - 1, lit = between ? clamp01(s2 * 10 - k) : 0;
    cell(g, X(i), Y, W, W, ent ? P.ember1 : P.pale, { alpha: stag(s1, i, 12, .3) });
    if (between) cell(g, X(i), Y, W, W, P.blue0, { alpha: lit, label: String(k), size: 13, color: P.blue });
  }
  // the wire between them
  const x0 = X(1) + W / 2, x1 = X(11) + W / 2, t = easeOut(s2);
  g.save(); g.globalAlpha *= s1; g.strokeStyle = P.ember; g.lineWidth = 1.2; g.beginPath(); g.rect(x0, Y - 80, (x1 - x0) * t, 80); g.clip();
  g.beginPath(); g.moveTo(x0, Y); g.quadraticCurveTo((x0 + x1) / 2, Y - 86, x1, Y); g.stroke(); g.restore();
  bracket(g, X(2), X(10) + W, Y + W + 8, P.blue, s3 * 1.5); T(g, '9 tiles', (X(2) + X(10) + W) / 2, Y + W + 36, { size: 15, color: P.blue, align: 'center', alpha: s3 });
}
// 9 · what it costs to simulate this model: every weight is one multiply, every tick
function cost(g, a) {
  const ms = W8 * NS / 1e6, ups = 1000 / ms, COLS = 53, N = Math.round(W8 / 1e4), pt = (GX1 - GX0) / COLS, sq = pt - 2, top = 156;
  const s1 = clamp01(a / .55), n = Math.round(N * ease(s1)), s2 = clamp01((a - .5) / .2), s3 = clamp01((a - .68) / .3);
  g.save(); const base = g.globalAlpha;
  for (let k = 0; k < N; k++) {
    g.globalAlpha = base * ease(a * 4); g.fillStyle = k < n ? P.ember1 : P.grey;
    g.beginPath(); g.roundRect ? g.roundRect(GX0 + (k % COLS) * pt, top + ((k / COLS) | 0) * pt, sq, sq, 1.5) : g.rect(GX0 + (k % COLS) * pt, top + ((k / COLS) | 0) * pt, sq, sq); g.fill();
  }
  g.restore();
  const yb = top + Math.ceil(N / COLS) * pt + 4;
  bracket(g, GX0, GX1, yb, P.ink, s2 * 1.5); T(g, `${num(W8)} × ${NS} ns = ${ms.toFixed(1)} ms`, CX, yb + 26, { size: 15, align: 'center', alpha: s2 });
  // against the time one tick has at 60 updates per second
  const yt = yb + 76, budget = 1000 / 60, w = (GX1 - GX0) * ms / budget;
  cell(g, GX0, yt, GX1 - GX0, 20, P.grey, { alpha: s3 }); cell(g, GX0, yt, w * easeOut(s3), 20, P.ember1, { alpha: s3 });
  T(g, `${budget.toFixed(1)} ms`, GX1, yt - 8, { size: 10, color: P.muted, align: 'right', alpha: s3 });
  bracket(g, GX0, GX0 + w, yt + 26, P.ember, clamp01(s3 * 2 - .8)); T(g, `${ms.toFixed(1)} ms ≈ ${Math.round(ups)} UPS`, GX0 + w / 2, yt + 52, { size: 15, color: P.ember, align: 'center', alpha: clamp01(s3 * 2.4 - 1.4) });
}
