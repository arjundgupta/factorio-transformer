// Quantization-aware training. The forward pass is the circuit's exact integer math on one real row (layer 3's
// query, the first number of head 3, as v3 reads ">"): int8 weights, a dot product, a floor shift. round() and
// floor() are flat steps with no gradient, so backward treats them as slope 1 (straight-through). Then the schedule.
import { C, MONO, text, chip, box, wire, arrow, combinator, strip, maxAbs, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const SUP = (n) => String(n).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join('');
const SX = 330, SW = 240;                                 // the two 288-wide strips, columns aligned

// a small plot of a staircase (round or floor), with the identity line drawn over it from step 2 on
function stairs(g, x, y, w, h, kind, a1, a2) {
  const s = ease(a1 * 1.5); if (s <= 0) return;
  g.save(); g.globalAlpha *= s;
  g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.stroke();
  const n = 4, u = w / (2 * n), pts = [];
  for (let k = -n; k < n; k++) {   // value bands of width 1: round jumps at k + .5, floor at k
    const v = kind === 'round' ? k + 1 : k, x0 = x + w / 2 + (kind === 'round' ? k + .5 : k) * u, x1 = x0 + u;
    pts.push([[Math.max(x, x0), y + h / 2 - v * (h / (2 * n + 2))], [Math.min(x + w, x1), y + h / 2 - v * (h / (2 * n + 2))]]);
  }
  g.strokeStyle = C.ink; g.lineWidth = 1.6;
  for (const [p, q] of pts) { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
  g.restore();
  text(g, `${kind}: slope 0`, x + w / 2, y + h + 14, { size: 10, color: C.muted, align: 'center', alpha: s * (1 - ease(a2)) });
  const r = ease(a2 * 1.4); if (r <= 0) return;
  g.save(); g.globalAlpha *= r; g.strokeStyle = C.red; g.lineWidth = 1.8; g.setLineDash([5, 4]);
  g.beginPath(); g.moveTo(x + 4, y + h - 4 - (h - 8) * 0); g.lineTo(lerp(x + 4, x + w - 4, ease(a2)), lerp(y + h - 4, y + 4, ease(a2))); g.stroke(); g.restore();
  text(g, 'used as slope 1', x + w / 2, y + h + 14, { size: 10, color: C.red, align: 'center', alpha: r });
}

export default {
  box: [118, 600],
  steps: [
    { t: 'forward: exactly the circuit’s integers', c: 'ink', dur: 1.2 },
    { t: 'round() and floor() have no gradient', c: 'ink' },
    { t: 'backward: as if they weren’t there', c: 'red', dur: 1 },
    { t: '12,000 float steps, then 3,000 QAT steps', c: 'amber', dur: .9 },
  ],
  draw(g, S) {
    const q = S.data.qat; if (!q) return;
    const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2), e3 = S.e(3);
    const P = 1 - e3;                                   // the pipeline, until the schedule replaces it
    if (P > 0) { g.save(); g.globalAlpha *= P; pipeline(g, S, q, a0, a1, a2); g.restore(); }
    if (e3 > 0) { g.save(); g.globalAlpha *= e3; schedule(g, S, q); g.restore(); }
  },
};

function pipeline(g, S, q, a0, a1, a2) {
  const t = (i, n = 7) => stag(a0, i, n, .4), sp = SUP(q.s), two = 2 ** q.s;
  // band 1: the trained float weights become int8
  const y1 = 150;
  combinator(g, 30, y1, 84, 44, 'W', { sub: 'float', size: 14, alpha: t(0) });
  arrow(g, 118, y1 + 22, 146, y1 + 22, C.ink2, t(1), 1.2, t(1));
  combinator(g, 150, y1, 152, 44, `round(W · 2${sp})`, { sub: 'clamp to ±127', size: 12, alpha: t(1) });
  arrow(g, 306, y1 + 22, SX - 6, y1 + 22, C.ink2, t(2), 1.2, t(2));
  text(g, `int8 W · row ${q.row} of layer ${q.layer + 1}’s query`, SX, y1 + 4, { size: 10.5, color: C.purple, alpha: t(2) });
  strip(g, SX, y1 + 12, SW, 20, q.W, 127, easeOut(t(2)));
  text(g, q.W.slice(0, 7).map((v) => num(v)).join('  ') + '  …', SX, y1 + 48, { size: 10.5, color: C.ink2, alpha: t(2) });
  // band 2: the real input
  const y2 = 236;
  text(g, `x · ${q.x.length} integers, reading “>”`, SX, y2 + 4, { size: 10.5, color: C.blue, alpha: t(3) });
  strip(g, SX, y2 + 12, SW, 20, q.x, maxAbs(q.x), easeOut(t(3)));
  text(g, q.x.slice(0, 6).map((v) => num(v)).join('  ') + '  …', SX, y2 + 48, { size: 10.5, color: C.ink2, alpha: t(3) });
  // band 3: the dot product, then the floor shift
  const y3 = 330;
  const terms = q.W.slice(0, 3).map((w, i) => `${num(w)}·${q.x[i] < 0 ? `(${num(q.x[i])})` : num(q.x[i])}`).join(' + ');
  text(g, `x · W = ${terms} + …`, 30, y3, { size: 12, color: C.ink, alpha: t(4) });
  text(g, `${q.x.length} terms = ${num(q.raw)}`, 30, y3 + 20, { size: 12, color: C.ink, alpha: t(4), weight: 600 });
  const y4 = 382;
  arrow(g, 92, y3 + 28, 92, y4 + 2, C.ink2, t(5), 1.2, t(5));
  combinator(g, 30, y4 + 4, 124, 44, `floor(· / 2${sp})`, { size: 12, alpha: t(5) });
  text(g, `${num(q.raw)} / ${num(two)} = ${num(q.raw / two, 2)}`, 166, y4 + 16, { size: 10.5, color: C.muted, alpha: t(5) * (1 - ease(a1 * 2)) });
  arrow(g, 158, y4 + 26, SX - 6, y4 + 26, C.ink2, t(6), 1.2, t(6));
  chip(g, SX, y4 + 10, 92, 32, `y = ${num(q.y)}`, { fill: '#e6eefa', stroke: C.blue, color: C.blue, size: 14, weight: 600, alpha: t(6) });
  // round and floor: flat steps (step 1), used as slope 1 on the way back (step 2)
  stairs(g, 186, 206, 80, 62, 'round', a1, a2);
  stairs(g, 186, 452, 80, 62, 'floor', a1, a2);
  // the gradient path back to the float weights, skipping both
  const r = easeOut(a2 * 1.2);
  if (r > 0) {
    g.save(); g.setLineDash([6, 5]); wire(g, [[SX + 46, y4 + 44], [SX + 46, 560], [12, 560], [12, y1 + 22], [22, y1 + 22]], C.red, r, 2); g.restore();
    if (r >= .99) arrow(g, 16, y1 + 22, 28, y1 + 22, C.red, 1, 2);
    text(g, 'gradient', SX + 56, 556, { size: 10.5, color: C.red, alpha: r });
  }
}

function schedule(g, S, q) {
  const X0 = 40, X1 = 560, Y = 340, tot = q.floatSteps + q.qatSteps, X = (s) => X0 + (X1 - X0) * s / tot;
  const a = S.a(3), f = easeOut(a * 1.6), z = easeOut(a * 1.6 - .5);
  g.save(); g.fillStyle = '#c9d6ea'; g.fillRect(X0, Y, (X(q.floatSteps) - X0) * f, 26);
  if (z > 0) { g.fillStyle = '#e8b04d'; g.fillRect(X(q.floatSteps), Y, (X(tot) - X(q.floatSteps)) * z, 26); }
  g.restore();
  text(g, `${num(q.floatSteps)} steps in float`, X0, Y - 12, { size: 12, color: C.blue, alpha: f });
  text(g, 'AdamW, cosine schedule', X0, Y + 46, { size: 10.5, color: C.muted, alpha: f });
  text(g, `+ ${num(q.qatSteps)} QAT`, X1, Y - 12, { size: 12, color: C.amber, align: 'right', alpha: z });
  text(g, 'integer forward pass', X1, Y + 46, { size: 10.5, color: C.muted, align: 'right', alpha: z });
  ['0', num(q.floatSteps), num(tot)].forEach((l, i) => text(g, l, [X0, X(q.floatSteps), X1][i], Y + 64, { size: 10, color: C.muted, align: i === 0 ? 'left' : i === 2 ? 'right' : 'center', alpha: z }));
  const m = ease(a * 2 - 1);
  g.save(); g.globalAlpha *= m; g.strokeStyle = C.ink; g.lineWidth = 1.4; g.beginPath(); g.moveTo(X(q.floatSteps), Y - 34); g.lineTo(X(q.floatSteps), Y + 30); g.stroke(); g.restore();
  text(g, 'shifts s frozen per matrix', X(q.floatSteps), Y - 40, { size: 10.5, color: C.ink, align: 'center', alpha: m });
  text(g, `${q.minutes} minutes on one ${q.gpu}`, (X0 + X1) / 2, Y + 118, { size: 15, color: C.ink, align: 'center', alpha: m, weight: 600 });
}
