// Deep dive: the quantization-aware forward pass is the circuit, written in PyTorch. Four mappings, each "QAT code on
// the left, the combinators that compute the same on the right", with the real numbers of one case underneath:
// a matrix product (layer 3's query row 72), RMSNorm before layer 3's MLP, attention for ">" (layer 3, head 3), and
// the export check (the integer reference against the QAT model on the first 40 validation chats).
import { C, K, MONO, text, box, arrow, combinator, stag, ease, easeOut, clamp01, num } from '../kit.mjs';

const SUP = (s) => String(s).replace(/[0-9s]/g, (c) => (c === 's' ? 'ˢ' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]));
const LX = 30, LW = 262, RX = 330, RW = 240, CH = 40;      // the two columns, combinator height

// one mapping: code lines (left card) ↔ combinators (right), dashed links between them
function pair(g, a, lines, combs, links) {
  const h = ease(clamp01(a * 2.5));
  const top = combs[0].y - CH / 2, bot = combs[combs.length - 1].y + CH / 2;
  text(g, 'QAT forward (PyTorch)', LX, top - 12, { size: 10.5, color: C.muted, alpha: h });
  text(g, 'in the game', RX, top - 12, { size: 10.5, color: C.muted, alpha: h });
  box(g, LX, top, LW, bot - top, { fill: '#ffffff', stroke: C.line, r: 6, alpha: h });
  const n = combs.length, k = (i) => stag(a, i, n, .45);
  combs.forEach(({ y, t, sub, c }, i) => {
    combinator(g, RX, y - CH / 2, RW, CH, t, { sub, color: c, alpha: k(i), size: 12 });
    if (i) arrow(g, RX + RW / 2, combs[i - 1].y + CH / 2 + 1, RX + RW / 2, y - CH / 2 - 1, C.faint, k(i), 1.1, k(i));
  });
  lines.forEach(({ parts, y, at }) => code(g, LX + 14, y, parts, k(at)));
  links.forEach(([y1, ci, c]) => link(g, y1, combs[ci].y, c, k(ci)));
}
// a line of code with coloured parts: [[text, colour], …]
function code(g, x, y, parts, alpha, size = 12) {
  if (alpha <= 0) return;
  let cx = x;
  g.save(); g.font = `400 ${size * K.boost}px ${MONO}`;
  for (const [t, c] of parts) { text(g, t, cx, y, { size, color: c || C.ink, alpha, base: 'middle' }); cx += g.measureText(t).width; }
  g.restore();
}
function link(g, y1, y2, color, a) {
  if (a <= 0) return;
  g.save(); g.globalAlpha *= a; g.strokeStyle = color; g.lineWidth = 1.1; g.setLineDash([3, 3]);
  g.beginPath(); g.moveTo(LX + LW + 4, y1); g.bezierCurveTo(LX + LW + 20, y1, RX - 20, y2, RX - 4, y2); g.stroke(); g.restore();
}
// the real numbers of one case: a caption, then label / value pairs across the width
function row(g, y, f, caption, items) {
  if (f <= 0) return;
  text(g, caption, LX, y, { size: 10.5, color: C.ink2, alpha: f });
  const w = (RX + RW - LX) / items.length;
  items.forEach(([label, value, color], i) => {
    const x = LX + i * w, fi = clamp01(f * items.length - i * .6);
    text(g, label, x, y + 26, { size: 10, color: C.muted, alpha: fi });
    text(g, value, x, y + 48, { size: 16, color, alpha: fi, weight: 600 });
  });
}

export default {
  box: [132, 496],
  steps: [
    { t: 'matmul: round, clamp, floor', c: 'purple', dur: 1 },
    { t: 'RMSNorm: >> 4, Σx²/d, the same 1/√ table', c: 'blue', dur: 1 },
    { t: 'attention: >> 8, the exp staircase, truncating division', c: 'amber', dur: 1 },
    { t: 'export: int8 + shifts, 1,962 / 1,962', c: 'green', dur: 1 },
  ],
  draw(g, S) {
    const vis = (k) => S.e(k) * (k < 3 ? 1 - S.e(k + 1) : 1);
    const d = S.data, F = [matmul, rms, attn, exp], D = [d.qat, d.mlp, d.attn, d.proof];
    F.forEach((f, k) => { if (vis(k) > 0) { g.save(); g.globalAlpha = vis(k); f(g, S.a(k), D[k]); g.restore(); } });
  },
};
const after = (a) => clamp01(a * 1.8 - .8);

// ---- 0: a matrix product, in int8 with one shift
function matmul(g, a, q) {
  const s = q?.s ?? 11, P = C.purple, B = C.blue, A = C.amber, I = C.ink;
  pair(g, a, [
    { parts: [['w = ', I], ['round', P], ['(W · 2', P], [SUP('s'), P], [')', P]], y: 182, at: 0 },
    { parts: [['w = ', I], ['clamp', P], ['(w, −127, 127)', P]], y: 204, at: 0 },
    { parts: [['y = ', I], ['x ', I], ['@', B], [' wᵀ', B]], y: 244, at: 1 },
    { parts: [['y = ', I], ['floor', A], ['(y / 2', A], [SUP('s'), A], [')', A]], y: 296, at: 2 },
  ], [
    { y: 192, t: 'constant combinator', sub: 'one int8 row of W', c: P },
    { y: 244, t: 'each × each', sub: 'the dot product, one neuron', c: B },
    { y: 296, t: `>> ${s}`, sub: 'floor division by 2' + SUP(s), c: A },
  ], [[182, 0, P], [204, 0, P], [244, 1, B], [296, 2, A]]);
  const f = after(a);
  row(g, 352, f, `layer ${(q?.layer ?? 2) + 1} · query · row ${q?.row ?? 72}`, [
    ['max |w|', `${q?.wmax ?? 56} of 127`, P], ['s', String(s), A], ['x · w', num(q?.raw ?? -59360), B], [`>> ${s}`, num(q?.y ?? -29), A],
  ]);
  text(g, 's = floor(log2(127 / max|W|)), frozen per matrix after the float phase', LX, 448, { size: 10, color: C.muted, alpha: f });
  text(g, 'round and floor pass gradients straight through', LX, 466, { size: 10, color: C.muted, alpha: f });
}

// ---- 1: RMSNorm with a shift, a sum of squares, one division and the decider table
function rms(g, a, m) {
  const P = C.purple, B = C.blue, A = C.amber, G = C.green, I = C.ink, pre = m?.C?.NORM_PRE ?? 4, sh = m?.C?.INV_SHIFT ?? 12;
  const passed = m?.RSQRT?.passed?.filter(Boolean).length ?? 37, nb = m?.RSQRT?.th?.length ?? 60, d = m?.d ?? 288;
  const Y = [178, 226, 274, 322, 370];
  pair(g, a, [
    { parts: [['x = x ', I], [`>> ${pre}`, P]], y: Y[0], at: 0 },
    { parts: [['S = ', I], ['Σ x²', B]], y: Y[1], at: 1 },
    { parts: [['ms = ', I], [`S / ${d}`, A]], y: Y[2], at: 2 },
    { parts: [['inv = ', I], ['RSQRT', G], ['[ms]', G]], y: Y[3], at: 3 },
    { parts: [['n = ', I], ['(x · inv)', B], [` >> ${sh}`, P]], y: Y[4], at: 4 },
  ], [
    { y: Y[0], t: `>> ${pre}`, sub: 'one arithmetic combinator', c: P },
    { y: Y[1], t: 'each ^ 2, summed on a wire', sub: 'sum of squares', c: B },
    { y: Y[2], t: `S / ${d}`, sub: 'one division', c: A },
    { y: Y[3], t: `${nb} deciders`, sub: 'the 1/√ table', c: G },
    { y: Y[4], t: `each × INV, >> ${sh}`, sub: 'scale back', c: B },
  ], Y.map((y, i) => [y, i, [P, B, A, G, B][i]]));
  row(g, 420, after(a), `layer ${(m?.l ?? 2) + 1}, before the MLP, reading “>”`, [
    ['S', num(m?.S ?? 407967), B], [`ms = S / ${d}`, num(m?.ms ?? 1416), A], ['deciders passed', `${passed} of ${nb}`, G], ['INV', num(m?.inv ?? 1798), G],
  ]);
}

// ---- 2: attention: the score shift, the staircase, one truncating division
function attn(g, a, d) {
  const R = C.red, A = C.amber, B = C.blue, G = C.green, I = C.ink, nE = d?.EXP?.th?.length ?? 47;
  const Y = [180, 232, 284, 336];
  pair(g, a, [
    { parts: [['s = ', I], ['(q·k + 2²⁸) >> 8', R]], y: Y[0], at: 0 },
    { parts: [['m = ', I], ['max', A], ['(s)', A]], y: Y[1], at: 1 },
    { parts: [['e = ', I], ['EXP', B], ['[(m − s) >> 5]', B]], y: Y[2], at: 2 },
    { parts: [['out = ', I], ['trunc', G], ['(Σ e·v / Z)', G]], y: Y[3], at: 3 },
  ], [
    { y: Y[0], t: 'each × each, + 2²⁸, >> 8', sub: 'one score per position', c: R },
    { y: Y[1], t: 'selector: max', sub: 'one per head', c: A },
    { y: Y[2], t: `${nE} deciders`, sub: 'the exp staircase', c: B },
    { y: Y[3], t: '÷ Z', sub: 'one division, truncating', c: G },
  ], Y.map((y, i) => [y, i, [R, A, B, G][i]]));
  if (!d) return;
  const p = d.pos, numer = d.V.reduce((t, v, j) => t + d.e[j] * v[0], 0);
  row(g, 396, after(a), `layer ${d.l + 1}, head ${d.h + 1}, reading “${d.tokens[p]}”, first output number`, [
    ['m − s, itself', '0', A], ['e, top step', num(d.e[p]), B], ['Z = Σ e', num(d.Z), B], ['Σ e·v', num(numer), G], ['÷ Z', num(d.out[0]), G],
  ]);
}

// ---- 3: export, then the integer reference against the QAT model
function exp(g, a, p) {
  const agree = p?.agree ?? [1962, 1962], chats = p?.chats ?? 40;
  const s0 = stag(a, 0, 3, .5), s1 = stag(a, 1, 3, .5), s2 = stag(a, 2, 3, .5);
  combinator(g, LX, 152, 160, 52, 'QAT model', { sub: 'PyTorch', color: C.purple, alpha: s0, size: 13 });
  arrow(g, LX + 166, 178, 244, 178, C.ink2, s1, 1.4, s1);
  box(g, 248, 152, 128, 52, { fill: '#f6f5f1', stroke: C.line, r: 6, alpha: s1 });
  text(g, 'int8 matrices', 312, 174, { size: 11, color: C.ink, align: 'center', alpha: s1 });
  text(g, '+ shifts, Q.8 tables', 312, 191, { size: 9.5, color: C.muted, align: 'center', alpha: s1 });
  arrow(g, 380, 178, 406, 178, C.ink2, s2, 1.4, s2);
  combinator(g, 410, 152, 160, 52, 'integer reference', { sub: 'intsim.py', color: C.green, alpha: s2, size: 12.5 });
  // every next-token prediction of the first 40 validation chats: one cell each, all matching
  const f = after(a), n = agree[1], cols = 77, cw = 7, gx = 300 - cols * cw / 2, gy = 236;
  const shown = Math.floor(n * easeOut(f));
  g.save(); g.fillStyle = '#5bb36f';
  for (let i = 0; i < shown; i++) g.fillRect(gx + (i % cols) * cw, gy + Math.floor(i / cols) * cw, cw - 1.4, cw - 1.4);
  g.restore();
  const y = gy + Math.ceil(n / cols) * cw;
  text(g, `${num(Math.min(agree[0], shown))} / ${num(n)}`, 300, y + 40, { size: 22, color: C.green, align: 'center', alpha: f, weight: 600 });
  text(g, `next-token predictions on the first ${chats} validation chats, identical`, 300, y + 64, { size: 11, color: C.muted, align: 'center', alpha: f });
}
