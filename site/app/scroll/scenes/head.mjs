// Choosing the next token, with v3's real logits at the step where it reads ">": the final norm and 768 neurons,
// one score per token on its own signal, the tie-proof values, the selector's pick, and the one-hot that loops back.
import { C, text, chip, wire, arrow, box, combinator, strip, maxAbs, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const X0 = 48, XW = 522, ZY = 352, BH = 74;   // bar field: zero line and the tallest bar
let A = null, P = null;
function prep(a) {
  if (A === a) return; A = a;
  const mx = Math.max(...a.logits.map(Math.abs));
  const show = (s) => s.replace(/ /g, '␣');
  // labels for the top tokens, in lanes so neighbours never touch
  const lanes = [], lab = a.top.slice(0, 5).map((t, i) => {
    const x = X0 + (t.t + .5) / a.V * XW, w = 8 + 7 * show(t.tok).length;
    let lane = 0; while ((lanes[lane] || []).some(([l, r]) => x - w / 2 < r + 6 && x + w / 2 > l - 6)) lane++;
    (lanes[lane] = lanes[lane] || []).push([x - w / 2, x + w / 2]);
    return { ...t, x, lane, label: show(t.tok), w };
  });
  P = { mx, lab, show, xOf: (t) => X0 + (t + .5) / a.V * XW, h: (v) => v / mx * BH };
}

export default {
  box: [96, 650],
  steps: [
    { t: 'a final norm, then 768 neurons', c: 'purple' },
    { t: 'one score per token, each on its own signal', c: 'amber' },
    { t: 'ties made impossible', c: 'ink' },
    { t: 'a selector picks the max in one tick', c: 'amber' },
    { t: 'its one-hot is the next input', c: 'green' },
  ],
  draw(g, S) {
    const a = S.data.head; prep(a);
    const e4 = S.e(4);
    // the top: what goes in (steps 0-3), then where the winner goes back to (step 4)
    g.save(); g.globalAlpha = 1 - e4; top(g, S, a); g.restore();
    field(g, S, a);
    const tie = S.e(2) * (1 - e4);
    if (tie > 0) { g.save(); g.globalAlpha = tie; ties(g, S, a); g.restore(); }
    if (S.e(3) > 0) select(g, S, a);
    if (e4 > 0) loop(g, S, a);
  },
};

function top(g, S, a) {
  const a0 = S.a(0);
  text(g, `x after layer 8 · ${a.d}`, X0, 112, { size: 11, color: C.blue, alpha: ease(a0 * 2) });
  strip(g, X0, 120, XW, 22, a.xL, maxAbs(a.xL), easeOut(a0 * 1.6));
  arrow(g, 300, 146, 300, 164, C.ink2, ease(a0 * 2 - .3));
  combinator(g, 120, 166, 140, 36, 'RMSNorm', { color: C.purple, alpha: ease(a0 * 2 - .4), size: 12 });
  arrow(g, 262, 184, 318, 184, C.ink2, ease(a0 * 2 - .6));
  combinator(g, 320, 166, 160, 36, 'W · x', { sub: `${a.V} neurons`, color: C.purple, alpha: ease(a0 * 2 - .7), size: 12 });
  arrow(g, 400, 204, 400, 232, C.ink2, ease(a0 * 2 - .9));
}

// the 768 scores as bars on one wire, in token-id order
function field(g, S, a) {
  const a1 = S.a(1), e3 = S.e(3), e4 = S.e(4);
  const show = ease(a1 * 1.6) * (1 - e4 * .75);
  if (show <= 0 && S.a(0) <= 0) return;
  // the wire they all land on
  wire(g, [[X0 - 6, ZY], [X0 + XW + 6, ZY]], C.ink, easeOut(S.a(0) * 1.6 - .8), 1.4, 1 - e4 * .75);
  if (show <= 0) return;
  const bw = XW / a.V, reveal = Math.ceil(a.V * clamp01(a1 * 1.4));
  g.save(); g.globalAlpha *= show;
  for (let t = 0; t < reveal; t++) {
    const v = a.logits[t], h = P.h(v), win = t === a.pred && e3 > 0;
    g.fillStyle = win ? C.amber : v >= 0 ? (e3 > 0 ? mixA('#e3b766', e3) : '#e3b766') : (e3 > 0 ? mixA('#9db8de', e3) : '#9db8de');
    g.fillRect(X0 + t * bw, h >= 0 ? ZY - h : ZY, Math.max(.7, bw - .15), Math.max(.6, Math.abs(h)));
  }
  g.restore();
  text(g, `token 0`, X0, ZY + BH * .55 + 22, { size: 9.5, color: C.muted, alpha: show });
  text(g, `token ${a.V - 1}`, X0 + XW, ZY + BH * .55 + 22, { size: 9.5, color: C.muted, align: 'right', alpha: show });
  // the top tokens, labelled
  const lab = clamp01(a1 * 2 - 1) * (1 - e4);
  for (const L of P.lab) {
    const ly = ZY - BH - 18 - L.lane * 17, bt = ZY - P.h(L.logit);
    const dim = e3 > 0 && L.t !== a.pred ? 1 - .6 * e3 : 1;
    g.save(); g.globalAlpha *= lab * dim * .5; g.strokeStyle = C.ink2; g.lineWidth = .8; g.beginPath(); g.moveTo(L.x, ly + 4); g.lineTo(L.x, bt - 2); g.stroke(); g.restore();
    text(g, L.label, L.x, ly, { size: 11, color: L.t === a.pred && e3 > .5 ? C.amber : C.ink, align: 'center', alpha: lab * dim, weight: L.t === a.pred && e3 > .5 ? 600 : 400 });
  }
}
function mixA(hex, t) {   // fade a bar colour toward the cell colour as the winner is picked
  const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), A1 = p(hex), B1 = p(C.cell);
  return `rgb(${A1.map((v, i) => Math.round(v + (B1[i] - v) * .65 * t)).join(',')})`;
}

// the tie-proof values of the top two: (logit << 10) + 2^29 + (767 - t)
function ties(g, S, a) {
  const a2 = S.a(2), y0 = 470, BX = 118, BW = 232, hiW = BW * 22 / 32;
  text(g, `(score ≪ ${a.tie.shift}) + 2²⁹ + (${a.V - 1} − token)`, X0, y0 - 14, { size: 11, color: C.ink, alpha: ease(a2 * 2) });
  a.top.slice(0, 2).forEach((t, i) => {
    const s = stag(a2, i, 2, .6), y = y0 + i * 44;
    if (s <= 0) return;
    text(g, P.show(t.tok), X0, y + 16, { size: 12, color: C.ink, alpha: s, weight: 600 });
    text(g, `#${t.t}`, X0 + 44, y + 16, { size: 10, color: C.muted, alpha: s });
    box(g, BX, y, hiW, 24, { fill: '#fbf1dc', stroke: C.amber, lw: 1, r: 3, alpha: s });
    box(g, BX + hiW, y, BW - hiW, 24, { fill: '#e6eefa', stroke: C.blue, lw: 1, r: 3, alpha: s });
    text(g, `${num(t.logit)} + 2¹⁹`, BX + hiW / 2, y + 16, { size: 11, color: C.amber, align: 'center', alpha: s });
    text(g, num(a.V - 1 - t.t), BX + hiW + (BW - hiW) / 2, y + 16, { size: 11, color: C.blue, align: 'center', alpha: s });
    text(g, `= ${num(t.u)}`, BX + BW + 8, y + 16, { size: 11, color: C.ink2, alpha: s });
  });
  const lab = ease(a2 * 2 - 1);
  text(g, 'bits 10–31', BX + hiW / 2, y0 + 98, { size: 9.5, color: C.muted, align: 'center', alpha: lab });
  text(g, 'bits 0–9', BX + hiW + (BW - hiW) / 2, y0 + 98, { size: 9.5, color: C.muted, align: 'center', alpha: lab });
}

// the selector: select max over the 768 signals, one tick
function select(g, S, a) {
  const a3 = S.a(3), e4 = S.e(4), s = ease(a3 * 2) * (1 - e4);
  const SX = 470, SY = 470;
  combinator(g, SX, SY, 100, 40, 'select max', { sub: 'selector', color: C.amber, alpha: s, size: 11.5 });
  const wx = P.xOf(a.pred);
  wire(g, [[wx, ZY + 6], [wx, SY - 18], [SX + 50, SY - 18], [SX + 50, SY]], C.amber, ease(a3 * 2 - .3), 1.6, s);
  chip(g, SX + 6, SY + 54, 88, 28, P.show(a.predTok), { fill: '#fbf1dc', stroke: C.amber, color: C.ink, size: 13, weight: 600, alpha: ease(a3 * 2 - .8) * (1 - e4) });
  text(g, `score ${num(a.logits[a.pred])}`, SX + 50, SY + 98, { size: 10, color: C.ink2, align: 'center', alpha: ease(a3 * 2 - .8) * (1 - e4) });
}

// the winner as a one-hot, fed back in as the next input token
function loop(g, S, a) {
  const a4 = S.a(4), oy = 560;
  const s0 = stag(a4, 0, 3, .5), s1 = stag(a4, 1, 3, .5), s2 = stag(a4, 2, 3, .5);
  text(g, `one-hot · ${a.V} signals`, X0, oy - 8, { size: 11, color: C.green, alpha: s0 });
  const bw = XW / a.V, wx = P.xOf(a.pred);
  box(g, X0, oy, XW, 22, { fill: C.cell, stroke: null, r: 2, alpha: s0 });
  g.save(); g.globalAlpha *= s0; g.fillStyle = C.green; g.fillRect(wx - Math.max(1.5, bw / 2), oy, Math.max(3, bw), 22); g.restore();
  text(g, `${P.show(a.predTok)} = 1`, wx, oy + 38, { size: 11, color: C.green, align: 'center', alpha: s0, weight: 600 });
  // the loop back up to the embedding, at the next position
  wire(g, [[wx, oy - 2], [wx, oy - 18], [584, oy - 18], [584, 150], [470, 150]], C.green, easeOut(s1), 1.8);
  combinator(g, 290, 128, 180, 44, 'embedding', { sub: `token ${P.show(a.predTok)}, position ${a.pos + 1}`, color: C.green, alpha: s2, size: 12 });
}
