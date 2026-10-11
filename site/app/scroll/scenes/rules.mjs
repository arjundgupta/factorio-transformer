// Deep dive: the measured rules of combinator arithmetic. Small figures, one per rule the model depends on, as measured
// in a test world (Factorio 2.1.24). Each shows the rule happening rather than stating it: squares drawn as squares, a
// carry rippling through 32 bits, the same 32 cells then shifted, a value advancing one column per tick, and one tick's
// time filling up against the 60-a-second budget. Read in order they are one run: what two neighbours share stays where
// it is (the x row of the first two, the 32 bits of the int32 and shift figures), the rest clears before the next builds.
// The last two (a dot product in one entity, how wide a wire is) repeat the figures of "One combinator is one neuron"
// and "A wire is a vector"; the front page leaves them out.
import { P, LX, GX0, GX1, T, cell, bracket, hair, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const CX = 300, CW = 56, CH = 32, GAP = 6, PT = CW + GAP;
const X3 = [3, -1, 2], col3 = (i) => CX - (3 * CW + 2 * GAP) / 2 + i * PT, mid3 = (i) => col3(i) + CW / 2;

export default {
  box: [130, 520],
  steps: [
    { t: 'each × R → each', c: 'ink' },
    { t: 'each ^ 2 → one signal', c: 'ink' },
    { t: 'int32: wraps on overflow', c: 'ink', dur: 2.6 },
    { t: '>> copies the sign in; the amount is taken mod 32', c: 'ink', dur: 2.6 },
    { t: 'division truncates toward zero; x / 0 = 0', c: 'ink', dur: 2.4 },
    { t: 'one tick per combinator', c: 'ink', dur: 2.4 },
    { t: 'wires reach 9 tiles, edge to edge', c: 'ink', dur: 1.8 },
    { t: 'what one tick costs', c: 'ink', dur: 2.6 },
    { t: 'each × each → one signal', c: 'ink' },
    { t: '1,210 signals on one wire', c: 'ink', dur: 1.6 },
  ],
  draw(g, S) {
    const F = [scalar, square, wrap, shift, divide, ticks, reach, cost, dot, width];
    // the x row of the first two figures: it holds while the rest changes under it (moving up the 6 units the
    // squares have it at), and goes when the next figure comes in
    const ST = S.seq ? 250 : 0;
    // (in a run on the front page, S.seq, the rules stand one under another, ST apart, and the frame moves down to each
    // as it builds: nothing clears; build_inline.py's STACK moves the crops)
    if (ST) {
      for (let k = 0; k < F.length; k++) {
        if (S.a(k) <= 0) continue;
        g.save(); g.translate(0, k * ST);
        if (k < 2) xrow(g, k ? 170 : lerp(176, 170, ease(clamp01((S.a(1) - .3) * 5))), 1);
        if (k === 3) shift(g, S.a(3), S); else F[k](g, S.a(k), S);
        g.restore();
      }
      return;
    }
    const a0 = S.a(0), aq = clamp01((S.a(1) - .3) / .7), off = 1 - ease(clamp01(S.a(2) * 3));
    if ((a0 > 0 || aq > 0) && off > 0) {
      const y = a0 > 0 ? lerp(176, 170, ease(clamp01((S.a(1) - .3) * 5))) : 170;
      g.save(); g.globalAlpha = off; xrow(g, y, a0 > 0 ? clamp01(a0 / .35) : clamp01(aq / .22)); g.restore();
    }
    F.forEach((f, k) => {
      if (S.a(k) <= 0) return;
      // each figure clears before the next one builds: out over the first third of the next step, in over the rest
      const a = k ? clamp01((S.a(k) - .3) / .7) : S.a(0), out = k < F.length - 1 ? ease(clamp01(S.a(k + 1) * (k === 2 ? 6 : 3))) : 0;   // (the int32 figure goes quickly: its bits are moving up)
      const vis = (k ? ease(clamp01((S.a(k) - .3) * 5)) : 1) * (1 - out);
      if (k === 3) { shift(g, a, S); return; }   // (it carries the int32 figure's bits in, so it shows from the start)
      if (vis <= 0) return;
      g.save(); g.globalAlpha = vis; f(g, a, S); g.restore();
    });
  },
};

// a wire's row of three named cells: the wire's red line behind them, the cells neutral
function xrow(g, y, a) {
  hair(g, col3(0) - 12, y + CH / 2, col3(2) + CW + 12, y + CH / 2, P.red, easeOut(a * 1.4), .9);
  T(g, 'x', col3(0) - 22, y + CH / 2 + 5, { size: 15, color: P.red, align: 'right', alpha: ease(a * 2) });
  X3.forEach((v, i) => {
    const s = stag(a, i, 3, .5);
    T(g, 'ABC'[i], mid3(i), y - 10, { size: 12, color: P.ink2, align: 'center', alpha: s });
    cell(g, col3(i), y + (1 - s) * 6, CW, CH, P.grey, { alpha: s, label: num(v), size: 15 });
  });
}
function row3(g, vals, y, fill, a, o = {}) {
  const { color = P.ink } = o;
  vals.forEach((v, i) => { const s = stag(a, i, 3, .5); cell(g, col3(i), y + (1 - s) * 6, CW, CH, fill, { alpha: s, label: num(v), size: 15, color }); });
}
const signs = (g, ch, y, a) => { for (let i = 0; i < 3; i++) T(g, ch, mid3(i), y, { size: 14, color: P.ink2, align: 'center', alpha: stag(a, i, 3, .5) }); };
// a line with a head at its end
function arrow(g, x0, y0, x1, y1, color, alpha = 1, lw = 1.5) {
  if (alpha <= 0) return;
  const an = Math.atan2(y1 - y0, x1 - x0), h = 7;
  g.save(); g.globalAlpha *= alpha; g.strokeStyle = g.fillStyle = color; g.lineWidth = lw; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 - Math.cos(an) * h * .6, y1 - Math.sin(an) * h * .6); g.stroke();
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - Math.cos(an - .45) * h, y1 - Math.sin(an - .45) * h); g.lineTo(x1 - Math.cos(an + .45) * h, y1 - Math.sin(an + .45) * h); g.closePath(); g.fill();
  g.restore();
}

// 0 · one number times every signal: R is one cell, used under each name
function scalar(g, a) {
  const s2 = stag(a, 1, 3), s3 = stag(a, 2, 3);
  signs(g, '×', 226, s2);
  T(g, 'R', col3(0) - 22, 236 + CH / 2 + 5, { size: 15, align: 'right', alpha: ease(s2 * 2) });
  for (let i = 0; i < 3; i++) {   // the one cell, and where it is used again
    const u = i ? stag(s2, i - 1, 2, .6) : ease(s2 * 2);
    cell(g, lerp(col3(0), col3(i), easeOut(u)), 236, CW, CH, i ? P.ember0 : P.ember1, { alpha: i ? u : ease(s2 * 2), label: '2', size: 15, color: i ? P.ember : P.ink });
  }
  signs(g, '=', 286, s3);
  row3(g, X3.map((v) => v * 2), 296, P.grey, s3);
}
// 1 · the sum of squares, drawn as squares: 3 makes nine of them, −1 one, 2 four
function square(g, a) {
  // each cell's squares grow out of it, then (after a beat) go down into one row
  const s2 = clamp01((a - .12) / .3), s3 = clamp01((a - .5) / .38), q = 12, qp = 14;
  const all = [];
  X3.forEach((v, i) => { const k = Math.abs(v); for (let r = 0; r < k; r++) for (let c = 0; c < k; c++) all.push([i, mid3(i) - k * qp / 2 + c * qp + 1, 222 + r * qp]); });
  const x0 = CX - all.length * qp / 2 + 1, yr = 322;
  all.forEach(([i, x, y], n) => {
    const grow = stag(s2, i, 3, .6), mv = ease(stag(s3, n, all.length, .55));
    cell(g, x, y, q, q, P.blue0, { alpha: grow, r: 1.5 });   // where it came from
    cell(g, lerp(x, x0 + n * qp, mv), lerp(y, yr, mv), q, q, P.blue1, { alpha: grow, r: 1.5 });
  });
  const e = clamp01((a - .9) / .1);
  bracket(g, x0 - 1, x0 + all.length * qp - 1, yr + 18, P.ink, e * 1.5);
  T(g, 'N = 9 + 1 + 4 = 14', CX, yr + 46, { size: 16, align: 'center', alpha: e });
}

// 32 bits on the grid (cells 13.5 wide on a 15.75 pitch): a 1 grey, a 0 pale
const BP = (GX1 - GX0) / 32, BW = BP - 2.25, BH = 20, bx = (i) => GX0 + i * BP;
const bits32 = (v) => [...Array(32)].map((_, i) => (v >>> (31 - i)) & 1);
function bit(g, x, y, v, a, hue = null) {
  cell(g, x, y, BW, BH, hue || (v ? P.grey : P.pale), { alpha: a, label: String(v), size: 11, color: hue ? '#ffffff' : v ? P.ink : P.muted });
}
const YW1 = 186, YW2 = 300;   // the int32 figure's two rows
// 2 · int32 overflow: add 1 to the largest number and the carry runs through every bit into the sign
function wrap(g, a, S) {
  const s1 = clamp01(a / .18), c = clamp01((a - .2) / .62), s3 = clamp01((a - .9) / .1), top = bits32(0x7fffffff);
  top.forEach((v, i) => bit(g, bx(i), YW1, v, stag(s1, i, 32, .3)));
  bracket(g, GX0, GX1, YW1 + 26, P.ink, s1 * 1.5); T(g, '2,147,483,647', CX, YW1 + 52, { size: 15, align: 'center', alpha: s1 });
  T(g, '+ 1', CX, YW2 - 22, { size: 15, color: P.ink2, align: 'center', alpha: ease(c * 5) });
  if (S.a(3) <= 0) carryRow(g, c);   // (once the shift figure starts, it has these bits)
  bracket(g, GX0, GX1, YW2 + 26, P.ember, s3 * 1.5); T(g, '−2,147,483,648', CX, YW2 + 52, { size: 15, color: P.ember, align: 'center', alpha: s3 });
}
// the sum's bits as the carry passes, right to left: slow over the first bits, quicker through the run of ones, and
// slow again into the sign, which flips the number negative
function carryRow(g, c) {
  const u = c < .5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2, done = Math.floor(u * 32.999), head = 31 - (done - 1);
  for (let i = 0; i < 32; i++) {
    const hit = 31 - i < done, v = i === 0 ? (hit ? 1 : 0) : (hit ? 0 : 1);
    bit(g, bx(i), YW2, v, ease(c * 6), i === head && c < 1 ? P.blue : i === 0 && hit ? P.ember : null);
  }
  if (c > 0 && c < 1 && head > 0) T(g, '1', bx(head - 1) + BW / 2, YW2 - 5, { size: 10.5, color: P.blue, align: 'center', alpha: ease(c * 6) });   // the carry, riding ahead
}
// 3 · a right shift slides the bits along and fills in copies of the sign; only the low five bits of the amount count.
// After the int32 figure, its 32 cells move up and become −20 (the same cells, another number).
function shift(g, a, S) {
  const r = S.a(3), carried = S.a(2) >= .999;
  const fresh = ease(clamp01((r - .3) * 5)), out = ease(clamp01(S.a(4) * 3)), b = bits32(-20), from = bits32(0x80000000);
  g.save(); g.globalAlpha *= 1 - out;
  // the top row: carried up from the int32 figure (moving, then its bits turning into −20's from the left), or built
  const m = carried ? ease(clamp01((r - .08) / .3)) : 1, fl = carried ? clamp01((r - .2) / .25) : 1, y0 = lerp(YW2, 176, m);
  b.forEach((v, i) => {
    const turned = fl * 33 > i + 1, al = carried ? 1 : fresh * stag(clamp01(a / .25), i, 32, .3);
    bit(g, bx(i), y0, turned ? v : from[i], al, !turned && i === 0 ? P.ember : null);
  });
  T(g, '−20', LX, y0 + 14.5, { size: 14, alpha: carried ? clamp01(fl * 2 - 1) : fresh });
  g.globalAlpha *= carried ? 1 : fresh;
  const b0 = carried ? .22 : .2, s1 = clamp01((a - b0) / .12), mv = ease(clamp01((a - b0 - .1) / .36)), s3 = clamp01((a - b0 - .52) / (.48 - b0));
  T(g, '≫ 2', CX, 224, { size: 15, color: P.ink2, align: 'center', alpha: ease(s1 * 2 - .8) });
  T(g, '−5', LX, 236 + 14.5, { size: 14, alpha: clamp01(mv * 3 - 2) });
  b.forEach((v, i) => { const x = bx(i) + 2 * BP * mv, gone = i >= 30 ? 1 - mv : 1; bit(g, x, 236, v, s1 * gone * ease(s1 * 2 - .8)); });
  for (let i = 0; i < 2; i++) bit(g, bx(i), 236, 1, clamp01(mv * 3 - 1.6 - i * .2), P.blue);   // the sign's copies
  // the amount: 33 is 100001; the top bit is dropped
  const am = [1, 0, 0, 0, 0, 1], y = 322;
  T(g, '33', LX, y + 14.5, { size: 14, alpha: s3 });
  am.forEach((v, i) => cell(g, bx(i), y, BW, BH, i ? (v ? P.ember1 : P.ember0) : P.pale, { alpha: s3, label: String(v), size: 11, color: i ? (v ? P.ink : P.ember) : P.muted }));
  hair(g, bx(0) - 1, y + BH / 2, bx(0) + BW + 1, y + BH / 2, P.ink2, clamp01(s3 * 2 - .5), 1, 1.2);   // (struck out)
  bracket(g, bx(1), bx(5) + BW, y + 26, P.ember, s3 * 1.5); T(g, '1', (bx(1) + bx(5) + BW) / 2, y + 52, { size: 15, color: P.ember, align: 'center', alpha: s3 });
  T(g, '40 ≫ 33 = 40 ≫ 1 = 20', bx(6) + 42, y + 15, { size: 15, alpha: clamp01(s3 * 2 - 1) });
  g.restore();
}
// 4 · division drops the fraction, toward zero on both sides; dividing by zero gives zero
function divide(g, a) {
  const Y = 300, U = 60, X = (v) => CX + v * U, s0 = ease(a * 4);
  hair(g, X(-4.4), Y, X(4.4), Y, P.ink, easeOut(a * 3));
  for (let v = -4; v <= 4; v++) { hair(g, X(v), Y, X(v), Y + 5, P.ink, 1, s0); T(g, num(v), X(v), Y + 20, { size: 11, color: P.muted, align: 'center', alpha: s0 }); }
  // each result is marked at its true value first, then (after a beat) drops its fraction, moving toward zero
  const at = clamp01((a - .12) / .2), mv = ease(clamp01((a - .38) / .45)), lab = clamp01((a - .86) / .14);
  [[3.5, 3, '7 / 2 = 3', P.blue, '3.5'], [-3.5, -3, '−7 / 2 = −3', P.ember, '−3.5']].forEach(([from, to, eq, col, f]) => {
    const x = X(lerp(from, to, mv));
    hair(g, X(from), Y - 30, X(from), Y, P.faint, 1, at);
    T(g, f, X(from) + (from > 0 ? 6 : -6), Y - 18, { size: 11, color: P.muted, align: from > 0 ? 'left' : 'right', alpha: at });
    hair(g, x, Y - 52, x, Y, col, 1, at, 2); hair(g, x - 4, Y - 52, x + 4, Y - 52, col, 1, at, 2);
    if (mv > .05) arrow(g, X(from), Y + 34, lerp(X(from), X(to), mv), Y + 34, col, at);   // toward zero
    T(g, eq, X(to), Y - 64, { size: 15, color: col, align: 'center', alpha: lab });
  });
  T(g, 'toward zero', CX, Y + 38, { size: 13, color: P.ink2, align: 'center', alpha: clamp01((mv - .5) * 3) });
  const z = clamp01((a - .6) / .25);
  hair(g, X(0), Y - 52, X(0), Y, P.ink, 1, z, 2); hair(g, X(0) - 4, Y - 52, X(0) + 4, Y - 52, P.ink, 1, z, 2);
  T(g, '5 / 0 = 0', X(0), Y - 64, { size: 15, align: 'center', alpha: lab });
}
// 5 · a value moves one combinator per tick: down the page is time, across is the chain
function ticks(g, a) {
  const hd = ['5', '+ 1', '× 2', '− 3'], vals = [5, 6, 12, 9], W = 84, X = (i) => 172 + i * (W + 8), Y = (t) => 196 + t * 40;
  const tt = clamp01((a - .08) / .8) * 4, build = ease(a * 6);
  hd.forEach((h, i) => T(g, h, X(i) + W / 2, 184, { size: 15, color: P.ink2, align: 'center', alpha: build }));
  for (let t = 0; t < 4; t++) {
    const s = ease(clamp01(tt - t));
    T(g, `tick ${t}`, X(0) - 18, Y(t) + 20, { caps: true, color: P.ink2, align: 'right', alpha: build * (.35 + .65 * s) });
    for (let i = 0; i < 4; i++) {
      const on = i <= t, now = i === t;
      cell(g, X(i), Y(t), W, CH, P.pale, { alpha: build });
      if (on) cell(g, X(i), Y(t), W, CH, now ? P.blue1 : P.grey, { alpha: s });
      if (on) T(g, String(vals[i]), X(i) + W / 2 - (now ? (1 - s) * (W + 8) : 0), Y(t) + CH / 2 + .5, { size: 15, color: now ? P.ink : P.ink2, align: 'center', base: 'middle', alpha: s });
    }
  }
}
// 6 · how far a wire reaches: nine free tiles between two entities
function reach(g, a) {
  const W = 36, X = (i) => CX - 5.5 * 40 + 2 + i * 40, Y = 250, s1 = clamp01(a / .3), s2 = clamp01((a - .25) / .5), s3 = clamp01((a - .82) / .18);
  for (let i = 0; i <= 10; i++) {
    const ent = i === 0 || i === 10, k = i, lit = ent ? 0 : clamp01(s2 * 10 - (k - 1));
    cell(g, X(i), Y, W, W, ent ? P.faint : P.pale, { alpha: stag(s1, i, 11, .3) });
    if (!ent) cell(g, X(i), Y, W, W, P.grey, { alpha: lit, label: String(k), size: 13, color: P.ink2 });
  }
  // the wire between them
  const x0 = X(0) + W / 2, x1 = X(10) + W / 2, t = easeOut(s2);
  g.save(); g.globalAlpha *= s1; g.strokeStyle = P.red; g.lineWidth = 1.4; g.beginPath(); g.rect(x0, Y - 80, (x1 - x0) * t, 80); g.clip();
  g.beginPath(); g.moveTo(x0, Y); g.quadraticCurveTo((x0 + x1) / 2, Y - 86, x1, Y); g.stroke(); g.restore();
  bracket(g, X(1), X(9) + W, Y + W + 8, P.blue, s3 * 1.5); T(g, '9 tiles', (X(1) + X(9) + W) / 2, Y + W + 36, { size: 15, color: P.blue, align: 'center', alpha: s3 });
}
// 7 · what one tick costs, if every input changes: each weight is one multiply at 1.5 ns, so the tick's time is the
// model's parts end to end (the embedding, then each layer's attention and MLP, then the head), against the 16.7 ms
// a tick has at 60 updates a second
function cost(g, a, S) {
  const R = S.data.rules; if (!R) return;
  const ms = (n) => n * R.ns / 1e6, segs = [['emb', ms(R.parts.emb)]];
  for (let l = 0; l < R.L; l++) segs.push(['att', ms(R.parts.att), l], ['mlp', ms(R.parts.mlp), l]);
  segs.push(['head', ms(R.parts.head)]);
  const total = segs.reduce((s, x) => s + x[1], 0), budget = 1000 / 60, MAX = 18, X = (t) => GX0 + (GX1 - GX0) * t / MAX, Y = 236, H = 30;
  const s0 = clamp01(a / .16), fill = clamp01((a - .16) / .6) * total, e = clamp01((a - .86) / .14);
  // the time axis and the budget line
  cell(g, GX0, Y, X(budget) - GX0, H, P.pale, { alpha: s0, r: 1 });
  hair(g, X(budget), Y - 30, X(budget), Y + H + 4, P.ink, 1, s0, 1.2);
  T(g, '16.7 ms', X(budget), Y - 36, { size: 13, color: P.ink, align: 'center', alpha: s0 });
  T(g, '60 a second', X(budget), Y + H + 18, { size: 11, color: P.muted, align: 'center', alpha: s0 });
  // the parts, end to end, filling in the order the tick computes them
  let t0 = 0;
  segs.forEach(([k, d, l]) => {
    const w = clamp01((fill - t0) / d); if (w > 0) cell(g, X(t0) + .5, Y, (X(t0 + d) - X(t0)) * w - 1, H, k === 'att' ? P.ember1 : k === 'mlp' ? P.blue1 : P.faint, { r: 1 });
    if (k === 'mlp') T(g, `L${l + 1}`, (X(t0 - segs[1][1]) + X(t0 + d)) / 2, Y + H + 18, { size: 11, color: P.ink2, align: 'center', alpha: clamp01(w * 3) * s0 });   // (under the layer's two parts)
    t0 += d;
  });
  const fx = X(Math.min(fill, total));
  if (fill > 0 && fill < total) hair(g, fx, Y - 6, fx, Y + H + 6, P.ink, 1, 1, 1.5);   // the playhead
  T(g, 'embedding', X(0), Y - 10, { size: 11, color: P.ink2, alpha: clamp01(fill / segs[0][1] * 2) });
  T(g, 'head', X(total), Y - 10, { size: 11, color: P.ink2, align: 'right', alpha: clamp01((fill - total + segs.at(-1)[1]) / segs.at(-1)[1] * 2) });
  // the key
  const ky = Y - 66;
  [[P.ember1, 'attention'], [P.blue1, 'MLP']].forEach(([c, nm], i) => { cell(g, GX0 + i * 110, ky - 9, 10, 10, c, { alpha: s0 }); T(g, nm, GX0 + i * 110 + 16, ky, { size: 13, color: P.ink2, alpha: s0 }); });
  T(g, `one multiply per weight, ${R.ns} ns each`, GX1, ky, { size: 13, color: P.ink2, align: 'right', alpha: s0 });
  // after a beat: the total
  bracket(g, GX0, X(total), Y + H + 30, P.blue, e * 1.5);
  T(g, `${total.toFixed(1)} ms a tick ≈ ${Math.round(1000 / total)} updates a second`, (GX0 + X(total)) / 2, Y + H + 56, { size: 15, color: P.blue, align: 'center', alpha: e });
}
// 8 · a dot product in one entity (the same as "One combinator is one neuron", for pages that show the rules alone)
function dot(g, a) {
  const W = [2, 4, 1], s3 = stag(a, 2, 4), s4 = stag(a, 3, 4);
  xrow(g, 176, stag(a, 0, 4));
  signs(g, '×', 226, stag(a, 1, 4));
  hair(g, col3(0) - 12, 236 + CH / 2, col3(2) + CW + 12, 236 + CH / 2, P.green, easeOut(stag(a, 1, 4) * 1.4), .9);
  T(g, 'w', col3(0) - 22, 236 + CH / 2 + 5, { size: 15, color: P.green, align: 'right', alpha: ease(stag(a, 1, 4) * 2) });
  row3(g, W, 236, P.grey, stag(a, 1, 4));
  signs(g, '=', 286, s3);
  row3(g, X3.map((v, i) => v * W[i]), 296, P.grey, s3);
  bracket(g, col3(0), col3(2) + CW, 336, P.ink, s4 * 1.6);
  T(g, 'N = 6 − 4 + 2 = 4', CX, 364, { size: 16, align: 'center', alpha: clamp01(s4 * 2 - .8) });
}
// 9 · how wide a vector a wire holds: two wires of 1,210 signal slots each, one carrying a layer's 288 numbers and the
// other the MLP's 1,152 (separate wires: they never share one)
function width(g, a) {
  const N = 1210, k = (GX1 - GX0) / N, H = 22;
  [[288, 'a layer’s vector', 196], [1152, 'the MLP’s hidden layer', 300]].forEach(([n, nm, y], i) => {
    const s = clamp01((a - i * .25) / .3), f = ease(clamp01((a - .1 - i * .25) / .4));
    hair(g, GX0 - 14, y + H / 2, GX1 + 14, y + H / 2, P.red, easeOut(s * 1.4), .9);
    cell(g, GX0, y, GX1 - GX0, H, P.grey, { alpha: s, r: 1.5 });
    cell(g, GX0, y, n * k * f, H, P.blue1, { alpha: s, r: 1.5 });
    T(g, nm, GX0, y - 10, { caps: true, color: P.ink2, alpha: s });
    T(g, `${num(Math.round(n * f))} of ${num(N)}`, GX1, y - 10, { size: 13, color: P.ink2, align: 'right', alpha: s });
    bracket(g, GX0, GX0 + n * k, y + H + 6, P.blue, clamp01(f * 2 - 1) * 1.5); T(g, num(n), GX0 + n * k / 2, y + H + 30, { size: 15, color: P.blue, align: 'center', alpha: clamp01(f * 2 - 1) });
  });
}
