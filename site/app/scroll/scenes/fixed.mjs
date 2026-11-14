// Fixed point deep dive: Q.8 activations on a number line; int8 weights with one power-of-two shift per matrix;
// a neuron's integer sum and the single shift for the whole output; norm gains and 1/√d_head folded into W_q.
// All numbers are the model's (layer 1 at "␣BELT" in TELL ME A JOKE).
import { C, text, chip, box, wire, arrow, combinator, heat, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const f2 = (v, dp = 2) => num(v, dp);
const sub = (s) => s.replace(/[0-9]/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]);

export default {
  box: [150, 520],
  steps: [
    { t: 'Q.8: the integer 256 means 1.0', c: 'red', dur: 1.1 },
    { t: 'int8 weights, one power-of-two scale per matrix', c: 'green', dur: 1.3 },
    { t: '(each × each) >> s', c: 'amber', dur: 1.4 },
    { t: 'gains folded into the weights at export', c: 'purple', dur: 1.8 },
  ],
  draw(g, S) {
    const D = S.data.fixed, parts = [qline, shifts, neuron, fold];
    parts.forEach((f, k) => {
      const a = (k ? ease((S.a(k) - .2) / .25) : 1) * (k < 3 ? 1 - ease(S.a(k + 1) / .25) : 1);
      if (a > 0) { g.save(); g.globalAlpha = a; f(g, k ? clamp01((S.a(k) - .2) / .8) : S.a(0), D); g.restore(); }
    });
  },
};

// ---- the number line: integers on the wire, the values they stand for, and four real activations
function qline(g, a, D) {
  const y = 340, X = (v) => 316 + v * 220 / 512, e = easeOut(a * 1.8);
  wire(g, [[X(-512) - 10, y], [lerp(X(-512) - 10, X(512) + 10, e), y]], C.ink2, 1, 1.6);
  for (let v = -512; v <= 512; v += 64) {
    const s = clamp01(e * 1.3 - (v + 512) / 1024 * .3), major = v % 256 === 0, one = v === 256;
    wire(g, [[X(v), y - (major ? 6 : 3)], [X(v), y + (major ? 6 : 3)]], major ? C.ink2 : C.faint, 1, 1.2, s);
    if (!major) continue;
    const col = one ? C.red : C.ink;
    text(g, num(v), X(v), y + 26, { size: one ? 14 : 12, color: col, align: 'center', alpha: s, weight: one ? 700 : 400 });
    text(g, f2(v / 256, 1), X(v), y + 46, { size: one ? 13 : 11, color: one ? C.red : C.muted, align: 'center', alpha: s, weight: one ? 700 : 400 });
  }
  text(g, 'integer', X(-512) - 26, y + 26, { size: 10.5, color: C.muted, align: 'right', alpha: e });
  text(g, 'value', X(-512) - 26, y + 46, { size: 10.5, color: C.muted, align: 'right', alpha: e });
  text(g, '1 = 1/256 ≈ 0.0039', 300, y + 82, { size: 11, color: C.muted, align: 'center', alpha: ease(a * 2 - 1) });
  // the MLP's input at ␣BELT: four of its 288 numbers
  text(g, `layer 1 at ${D.tok.replace(' ', '␣')}: 4 of ${D.d} activations`, 300, y - 132, { size: 11, color: C.muted, align: 'center', alpha: ease(a * 2 - .6) });
  const acts = [...D.acts].sort((p, q) => p[1] - q[1]);
  acts.forEach(([j, v], i) => {
    const s = stag(clamp01(a * 1.4 - .3), i, acts.length, .5), x = X(v), ly = y - (i % 2 ? 58 : 96);
    wire(g, [[x, y - 4], [x, ly + 8]], C.red, s, 1.2);
    g.save(); g.globalAlpha *= s; g.fillStyle = C.red; g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); g.restore();
    text(g, `${num(v)} → ${f2(v / 256)}`, x, ly, { size: 12, color: C.red, align: 'center', alpha: s, weight: 600 });
  });
}

// ---- every matrix's shift, and one row of int8 weights read through its matrix's shift
const NAMES = ['W_q', 'W_k', 'W_v', 'W_o', 'W_1', 'W_2'];
function shifts(g, a, D) {
  const cx = (c) => 178 + c * 62, ry = (r) => 186 + r * 21, HL = [0, 4];
  const ga = clamp01(a / .55);
  text(g, 'shift s', 92, 170, { size: 11.5, color: C.green, alpha: ease(ga * 2), weight: 700 });
  NAMES.forEach((n, c) => text(g, n.replace('_', ''), cx(c), 170, { size: 11.5, color: C.ink2, align: 'center', alpha: stag(ga, c, 6, .6) }));
  D.shifts.forEach((row, r) => {
    text(g, `layer ${r + 1}`, 92, ry(r) + 13, { size: 10.5, color: C.muted, alpha: stag(ga, r, 8, .5) });
    row.forEach((s, c) => {
      const hl = r === HL[0] && c === HL[1], al = stag(ga, r * 6 + c, 48, .3);
      chip(g, cx(c) - 21, ry(r), 42, 18, String(s), { fill: hl ? '#e3f1e6' : s === 11 ? '#f3ece0' : '#fff', stroke: hl ? C.green : C.line, color: hl ? C.green : C.ink, size: 11, alpha: al, weight: hl ? 700 : 400 });
    });
  });
  // the highlighted matrix's row
  const b = clamp01((a - .45) / .55), y = 392, x0 = 134, cw = 40;
  text(g, `layer 1 W1, row ${D.k}: s = ${D.s}`, x0, y - 14, { size: 11, color: C.green, alpha: ease(b * 2) });
  D.row.forEach((w, j) => {
    const s = stag(clamp01(b * 1.3 - .1), j, D.row.length, .4), x = x0 + j * cw;
    chip(g, x, y, cw - 4, 26, num(w), { fill: heat(w, 90), stroke: C.line, color: C.ink, size: 12, alpha: s });
    text(g, f2(w / 2 ** D.s, 3).replace(/^(−?)0\./, '$1.'), x + (cw - 4) / 2, y + 44, { size: 10.5, color: C.ink2, align: 'center', alpha: s });
  });
  text(g, `… ${D.d}`, x0 + D.row.length * cw + 2, y + 18, { size: 11, color: C.muted, alpha: ease(b * 2 - 1) });
  text(g, 'int8 w', x0 - 30, y + 18, { size: 10.5, color: C.muted, align: 'right', alpha: ease(b * 2) });
  text(g, `w / 2${sup(D.s)}`, x0 - 30, y + 44, { size: 10.5, color: C.muted, align: 'right', alpha: ease(b * 2 - .5) });
}
const sup = (n) => String(n).replace(/[0-9]/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);

// ---- one neuron: x · w for each signal, the raw sum, then one shift for all 1,152 outputs at once
function neuron(g, a, D) {
  const x0 = 128, cw = 50, ys = [168, 198, 234], N = 8, row = D.row.slice(0, N);
  const prods = row.map((w, j) => w * D.n[j]);
  const rows = [['x', D.n.slice(0, N), C.red], ['w', row, C.green], ['x·w', prods, C.amber]];
  const ta = clamp01(a / .5);
  rows.forEach(([lab, vals, col], r) => {
    text(g, lab, x0 - 16, ys[r] + 17, { size: 12, color: col, align: 'right', alpha: ease(ta * 3 - r * .8), weight: 600 });
    vals.forEach((v, j) => {
      const s = r < 2 ? stag(clamp01(ta * 2 - r * .3), j, N, .4) : stag(clamp01(ta * 1.6 - .6), j, N, .4);
      chip(g, x0 + j * cw, ys[r], cw - 5, 24, num(v), { fill: r === 2 ? '#fbf3e4' : C.paper, stroke: r === 2 ? C.amber : C.line, color: col, size: r === 2 ? 10.5 : 11, alpha: s });
    });
  });
  text(g, `… ${D.d}`, x0 + N * cw + 2, ys[2] + 16, { size: 11, color: C.muted, alpha: ease(ta * 2 - 1) });

  // the whole output vector: raw sums → one combinator → shifted, neuron k among them
  const sa = ease(a * 2.2 - 1.1);
  text(g, `Σ ${D.d} products = `, 300, ys[2] + 56, { size: 12.5, color: C.ink2, align: 'right', alpha: sa });
  chip(g, 302, ys[2] + 39, 84, 26, num(D.sum), { fill: '#fbf3e4', stroke: C.amber, color: C.ink, size: 12.5, alpha: sa, weight: 700 });
  text(g, `neuron ${D.k}`, 396, ys[2] + 56, { size: 11, color: C.amber, alpha: sa });

  const b = clamp01((a - .45) / .55), list = [...D.some, null, [D.k, D.sum, D.y]], ly = (i) => 340 + i * 27;
  const lx = 150, rx = 400, cmx = 300, cmy = ly(2.5) - 11;
  list.forEach((it, i) => {
    const s = stag(clamp01(b * 1.6 - .1), i, list.length, .45), y = ly(i);
    if (!it) { text(g, '⋮', lx + 40, y + 16, { size: 13, color: C.muted, align: 'center', alpha: s }); text(g, '⋮', rx + 40, y + 16, { size: 13, color: C.muted, align: 'center', alpha: s }); return; }
    const [k, raw, out] = it, me = k === D.k, o = ease(b * 2.2 - 1.1 - i * .08);
    text(g, `n${sub(String(k))}`, lx - 14, y + 16, { size: 10.5, color: me ? C.amber : C.muted, align: 'right', alpha: s });
    chip(g, lx, y, 80, 22, num(raw), { fill: me ? '#fbf3e4' : C.paper, stroke: me ? C.amber : C.line, color: C.ink, size: 11, alpha: s, weight: me ? 700 : 400 });
    wire(g, [[lx + 80, y + 11], [cmx - 58, cmy + 22]], C.faint, s, 1);
    wire(g, [[cmx + 58, cmy + 22], [rx, y + 11]], C.faint, o, 1);
    chip(g, rx, y, 80, 22, num(out), { fill: me ? '#fbf3e4' : '#fff', stroke: me ? C.amber : C.ink2, color: C.ink, size: 11.5, alpha: o, weight: me ? 700 : 400 });
    if (me) text(g, `= ${f2(out / 256)}`, rx + 90, y + 15.5, { size: 11, color: C.amber, alpha: o });
  });
  combinator(g, cmx - 58, cmy, 116, 44, `each >> ${D.s}`, { color: C.amber, size: 13, alpha: ease(b * 2.2 - .7) });
  text(g, `${num(D.ff)} raw sums`, lx + 40, ly(0) - 12, { size: 10.5, color: C.muted, align: 'center', alpha: ease(b * 2) });
}

// ---- export: the norm gain and 1/√36 multiplied into W_q, then rounded to int8 with its shift
function fold(g, a, D) {
  const F = D.fold, y = 196, A = ease(a / .3), m = ease((a - .32) / .3);
  // the path in training, then in the game
  const W0 = 290, gx = lerp(176, W0, m), sx = lerp(404, W0, m);
  arrow(g, 82, y, lerp(140, 246, m), y, C.ink2, A, 1.2);
  arrow(g, lerp(440, 334, m), y, 514, y, C.ink2, A, 1.2);
  chip(g, 40, y - 14, 40, 28, 'x', { stroke: C.red, color: C.red, size: 13, alpha: A });
  chip(g, 520, y - 14, 40, 28, 'q', { stroke: C.ink2, color: C.ink, size: 13, alpha: A });
  if (m < 1) {
    combinator(g, gx - 36, y - 20, 72, 40, '× g', { color: C.amber, size: 13, alpha: A * (1 - m) });
    combinator(g, sx - 36, y - 20, 72, 40, '÷ √36', { color: C.purple, size: 13, alpha: A * (1 - m) });
  }
  const ww = lerp(88, 172, m);
  if (m < .6) { const k = A * (1 - m / .6); arrow(g, gx + 36, y, W0 - ww / 2 - 2, y, C.ink2, 1, 1.2, k); arrow(g, W0 + ww / 2, y, sx - 38, y, C.ink2, 1, 1.2, k); }
  const wl = m > .5 ? 'int8 Wq · s = ' + F.sq : 'Wq';
  combinator(g, W0 - ww / 2, y - 22, ww, 44, wl, { color: m > .5 ? C.green : C.ink, size: 13 , alpha: A });
  text(g, 'training', 300, y - 42, { size: 11, color: C.muted, align: 'center', alpha: A * clamp01(1 - m * 2) });
  text(g, 'the game', 300, y - 42, { size: 11, color: C.green, align: 'center', alpha: clamp01(m * 2 - 1), weight: 600 });

  // the real numbers, column by column
  const b = clamp01((a - .5) / .5), x0 = 168, cw = 84, ry = [280, 316, 360, 404];
  const rows = [
    ['w', F.w.map((v) => f2(v, 4)), C.ink],
    ['g', F.g.map((v) => f2(v, 3)), C.amber],
    [`w·g/√36·2${sup(F.sq)}`, F.w.map((v, j) => f2(v * F.g[j] / 6 * 2 ** F.sq, 2)), C.purple],
    ['int8', F.q.map((v) => num(v)), C.green],
  ];
  rows.forEach(([lab, vals, col], r) => {
    const s0 = ease(b * 2.6 - r * .45);
    text(g, lab, x0 - 40, ry[r] + 17, { size: 11, color: col, align: 'right', alpha: s0, weight: 600 });
    vals.forEach((v, j) => {
      const s = clamp01(s0 * 1.5 - j * .1), last = r === 3;
      chip(g, x0 + j * cw - 34, ry[r], 68, last ? 28 : 24, v, { fill: last ? '#e3f1e6' : C.paper, stroke: last ? C.green : C.line, color: col, size: last ? 13 : 11.5, alpha: s, weight: last ? 700 : 400 });
    });
  });
}
