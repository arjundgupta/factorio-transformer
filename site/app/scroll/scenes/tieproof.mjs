// The tie-proof score the selector compares, with the real logits at the step where the model reads ">":
// u = (logit << 10) + 2^29 + (767 − t) as 32 bits; a real tie between two tokens; the max of u is numpy.argmax.
import { C, text, chip, arrow, box, combinator, strip, maxAbs, stag, ease, easeOut, clamp01, num } from '../kit.mjs';

const X0 = 110, BW = 460 / 32, bx = (b) => X0 + (31 - b) * BW;   // bit b's left edge (bit 31 on the left)
const FILL = { hi: ['#efe9f9', '#c8b5ee'], lo: ['#e4f1e7', '#a8d4b3'], top: [C.cell, C.cell] };
let A = null, P = null;
function prep(a) {
  if (A === a) return; A = a;
  const { shift, big } = a.tie, u = (t) => a.logits[t] * (1 << shift) + big + (a.V - 1 - t);
  // a real tie: the highest logit shared by two tokens
  const seen = new Map(); let tie = null;
  a.logits.forEach((v, t) => { if (seen.has(v) && (!tie || v > a.logits[tie[0]])) tie = [seen.get(v), t]; if (!seen.has(v)) seen.set(v, t); });
  const show = (s) => s.replace(/ /g, '␣');
  P = { u, tie, show, win: a.pred, mL: maxAbs(a.logits) };
}

export default {
  box: [96, 572],
  steps: [
    { t: 'u = (logit << 10) + 2^29 + (767 − t)', c: 'purple' },
    { t: 'two equal logits: the lower id wins', c: 'green' },
    { t: 'the same token numpy.argmax picks', c: 'amber' },
  ],
  draw(g, S) {
    const a = S.data.head; prep(a);
    g.translate(0, 74 * (1 - S.e(1)) + 76 * (1 - S.e(2)));   // what is built so far, centred
    one(g, S, a);
    if (S.a(1) > 0) tie(g, S, a);
    if (S.a(2) > 0) pick(g, S, a);
  },
};

// 32 cells, one per bit; the logit field purple, the id field green; revealed left to right up to t
function word(g, y, u, t, alpha, h = 22) {
  for (let b = 31; b >= 0; b--) {
    const s = alpha * clamp01(t * 1.6 - (31 - b) / 32 * .6); if (s <= 0) continue;
    const bit = Math.floor(u / 2 ** b) % 2, f = FILL[b === 31 ? 'top' : b >= 10 ? 'hi' : 'lo'];
    box(g, bx(b) + .5, y, BW - 1, h, { fill: f[bit], stroke: null, r: 2, alpha: s });
    text(g, String(bit), bx(b) + BW / 2, y + h / 2 + 4, { size: 10, color: bit ? C.ink : C.muted, align: 'center', alpha: s });
  }
}
const tokLabel = (g, a, t, y, al, c = C.ink) => {
  text(g, P.show(a.tokens[t]), 30, y, { size: 12, color: c, alpha: al, weight: 600 });
  text(g, `#${t}`, 30, y + 15, { size: 10, color: C.muted, alpha: al });
};

// ---- step 0: the three parts of u, for the token the model picks
function one(g, S, a) {
  const a0 = S.a(0), t = a.pred, L = a.logits[t], u = P.u(t), hiC = (bx(30) + bx(9)) / 2, loC = (bx(9) + bx(-1)) / 2;
  const parts = [
    [124, 112, '+ 2²⁹', num(a.tie.big), C.purple, bx(29) + BW / 2],
    [250, 150, '≪ 10', `${num(L)} → ${num(L * 1024)}`, C.purple, hiC + 30],
    [444, 126, '767 − t', `767 − ${t} = ${a.V - 1 - t}`, C.green, loC],
  ];
  tokLabel(g, a, t, 116, ease(a0 * 2));
  text(g, `logit ${num(L)}`, 30, 147, { size: 10, color: C.purple, alpha: ease(a0 * 2) });
  parts.forEach(([x, w, lab, sub, c, tx], i) => {
    const s = stag(a0, i, 3, .5);
    combinator(g, x, 100, w, 38, lab, { sub, color: c, size: 12, alpha: s });
    arrow(g, x + w / 2, 140, tx, 172, c, s, 1.2, s * .6);
  });
  [31, 29, 10, 9, 0].forEach((b) => text(g, String(b), bx(b) + BW / 2, 186, { size: 9, color: b === 29 ? C.purple : C.muted, align: 'center', alpha: ease(a0 * 2 - .4) }));
  word(g, 192, u, a0 * 1.2 - .2, 1);
  const s = ease(a0 * 1.6 - .6);
  brace(g, bx(30), bx(9), 220, C.purple, s); brace(g, bx(9), bx(-1), 220, C.green, s);
  text(g, `${num(L)} + 2¹⁹`, hiC, 240, { size: 10.5, color: C.purple, align: 'center', alpha: s });
  text(g, String(a.V - 1 - t), loC, 240, { size: 10.5, color: C.green, align: 'center', alpha: s });
  text(g, `u = ${num(u)}`, 570, 266, { size: 12, color: C.ink, align: 'right', alpha: s, weight: 600 });
}
function brace(g, x0, x1, y, c, al) {
  if (al <= 0) return;
  g.save(); g.globalAlpha *= al; g.strokeStyle = c; g.lineWidth = 1.2; g.beginPath();
  g.moveTo(x0 + 1, y - 4); g.lineTo(x0 + 1, y); g.lineTo(x1 - 1, y); g.lineTo(x1 - 1, y - 4); g.stroke(); g.restore();
}

// ---- step 1: a real tie, side by side
function tie(g, S, a) {
  const a1 = S.a(1), [t0, t1] = P.tie, L = a.logits[t0], ys = [312, 352];
  [t0, t1].forEach((t, i) => {
    const s = stag(a1, i, 2, .6), y = ys[i];
    tokLabel(g, a, t, y + 9, s, i ? C.ink2 : C.green);
    word(g, y, P.u(t), s, 1);
  });
  const s = ease(a1 * 1.6 - .6);
  text(g, `logit ${num(L)}`, 30, 300, { size: 10, color: C.purple, alpha: ease(a1 * 2) });
  // the logit fields match bit for bit; the id fields decide
  box(g, bx(30) - 2, ys[0] - 4, bx(9) - bx(30) + 1, 66, { fill: null, stroke: C.purple, lw: 1.3, r: 4, alpha: s });
  box(g, bx(9) + 1, ys[0] - 4, bx(-1) - bx(9) + 1, 30, { fill: null, stroke: C.green, lw: 1.6, r: 4, alpha: s });
  text(g, 'equal', (bx(30) + bx(9)) / 2, ys[1] + 42, { size: 10.5, color: C.purple, align: 'center', alpha: s });
  text(g, `${a.V - 1 - t0} > ${a.V - 1 - t1}`, (bx(9) + bx(-1)) / 2, ys[1] + 42, { size: 10.5, color: C.green, align: 'center', alpha: s, weight: 600 });
  text(g, `u: ${num(P.u(t0))} > ${num(P.u(t1))}`, 570, ys[1] + 66, { size: 11, color: C.ink, align: 'right', alpha: s });
}

// ---- step 2: the selector's max of u is numpy.argmax of the logits
function pick(g, S, a) {
  const a2 = S.a(2), [t0, t1] = P.tie, y = 452;
  text(g, 'logits', 30, y + 10, { size: 10, color: C.muted, alpha: ease(a2 * 2) });
  strip(g, X0, y, 460, 12, a.logits, P.mL, easeOut(a2 * 1.6));
  const mark = (t, c, al) => { const x = X0 + (t + .5) * 460 / a.V; g.save(); g.globalAlpha *= al; g.fillStyle = c; g.fillRect(x - 1, y - 5, 2, 22); g.restore(); };
  const rows = [[a.pred, `all ${a.V}`, `max u → #${a.pred} ${P.show(a.tokens[a.pred])}`, `numpy.argmax → ${a.pred}`, C.amber],
    [t0, 'the tie', `max u → #${t0} ${P.show(a.tokens[t0])}`, `numpy.argmax → ${t0}`, C.green]];
  rows.forEach(([t, l, m, n, c], i) => {
    const s = stag(a2, i, 2, .55), yy = y + 30 + i * 40;
    if (s <= 0) return;
    if (i === 0) mark(t, C.amber, s); else { mark(t0, C.green, s); mark(t1, C.ink2, s * .6); }
    text(g, l, 30, yy + 17, { size: 10.5, color: C.ink2, alpha: s });
    chip(g, X0, yy, 196, 26, m, { fill: '#ffffff', stroke: c, color: c, size: 11.5, weight: 600, alpha: s });
    text(g, '=', 328, yy + 18, { size: 14, color: C.ink, align: 'center', alpha: s });
    chip(g, 346, yy, 224, 26, n, { fill: C.paper, stroke: C.line, color: C.ink, size: 11.5, alpha: s });
  });
}
