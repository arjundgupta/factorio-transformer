// Quantization-aware training. The forward pass is the circuit's exact integer math on one real row (layer 3's
// query, the first number of head 3, as v3 reads ">"): int8 weights, a dot product, a floor shift. round() and
// floor() are staircases, flat everywhere, so they pass no gradient; backward walks the straight line through them
// instead. Then the schedule, a cell per hundred steps.
import { P, LX, GX0, GX1, T, cell, band, bracket, hair, stag, ease, easeOut, lerp, clamp01, num, maxAbs } from '../kit.mjs';

const SUP = (n) => String(n).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join(''), W = GX1 - GX0;

// a staircase (round or floor) on its axes; from step 2 the straight line through it, with something walking along it
function stairs(g, S, cx, y, kind, a1, a2) {
  const s = ease(a1 * 1.5); if (s <= 0) return;
  const w = 190, h = 150, x = cx - w / 2, n = 4, u = w / (2 * n), v = h / (2 * n + 2), my = y + h / 2;
  hair(g, x, my, x + w, my, P.rule, 1, s); hair(g, cx, y, cx, y + h, P.rule, 1, s);
  g.save(); g.globalAlpha *= s; g.beginPath(); g.rect(x, y, w * easeOut(a1 * 1.4), h); g.clip();
  g.strokeStyle = P.blue; g.lineWidth = 1.6; g.lineJoin = 'round'; g.beginPath();
  for (let k = -n; k < n; k++) {   // value bands of width 1: round jumps at k + .5, floor at k
    const val = kind === 'round' ? k + 1 : k, x0 = Math.max(x, cx + (kind === 'round' ? k + .5 : k) * u), x1 = Math.min(x + w, x0 + u), yy = my - val * v;
    if (k === -n) g.moveTo(x, kind === 'round' ? my + n * v : yy); g.lineTo(x0, yy); g.lineTo(x1, yy);
  }
  g.stroke(); g.restore();
  T(g, kind === 'round' ? 'round(w)' : '⌊v⌋', cx, y - 10, { size: 14, color: P.ink2, align: 'center', alpha: s });
  const r = ease(a2 * 1.4);
  T(g, 'slope 0', cx, y + h + 22, { size: 14, color: P.blue, align: 'center', alpha: s * (1 - r) });
  if (r <= 0) return;
  const x0 = x + 6, y0 = my + (w / 2 - 6) / u * v, t = ease(a2);
  hair(g, x0, y0, lerp(x0, x + w - 6, t), lerp(y0, my - (w / 2 - 6) / u * v, t), P.ember, 1, r, 1.8);
  if (a2 >= 1) { const p = (S.t * .35) % 1; cell(g, lerp(x + w - 6, x0, p) - 3, lerp(my - (w / 2 - 6) / u * v, y0, p) - 3, 6, 6, P.ember, { alpha: Math.sin(Math.PI * p), r: 1.5 }); }   // the gradient, walking back
  T(g, 'slope 1', cx, y + h + 22, { size: 14, color: P.ember, align: 'center', alpha: r });
}

export default {
  box: [108, 580], live: true,
  steps: [
    { t: 'forward: exactly the circuit’s integers', c: 'ink', dur: 1.2 },
    { t: 'round() and floor() have no gradient', c: 'ink', dur: 1 },
    { t: 'backward: as if they weren’t there', c: 'ink', dur: 1 },
    { t: '12,000 float steps, then 3,000 QAT steps', c: 'ink', dur: 1.1 },
  ],
  draw(g, S) {
    const q = S.data.qat; if (!q) return;
    const e3 = S.e(3), pipe = 1 - e3;
    if (pipe > 0) { g.save(); g.globalAlpha *= pipe; forward(g, S, q); g.restore(); }
    if (e3 > 0) { g.save(); g.globalAlpha *= e3; schedule(g, S, q); g.restore(); }
  },
};

function forward(g, S, q) {
  const a0 = S.a(0), t = (i) => stag(a0, i, 4, .45), sp = SUP(q.s), two = 2 ** q.s;
  T(g, `round(W × 2${sp})`, 300, 122, { size: 14, color: P.ink2, align: 'center', alpha: t(0) });
  T(g, 'W', LX, 132 + 14, { size: 15, alpha: t(0) }); band(g, GX0, 132, W, 18, q.W, q.wmax, { t: easeOut(t(0) * 1.3) });
  T(g, '×', 300, 168, { size: 14, color: P.ink2, align: 'center', alpha: t(1) });
  T(g, 'x', LX, 176 + 14, { size: 15, alpha: t(1) }); band(g, GX0, 176, W, 18, q.x, maxAbs(q.x), { t: easeOut(t(1) * 1.3) });
  bracket(g, GX0, GX1, 200, P.ink, t(2) * 1.5);
  T(g, `Σ = ${num(q.raw)}`, 300, 226, { size: 15, align: 'center', alpha: clamp01(t(2) * 2 - 1) });
  T(g, `⌊${num(q.raw)} ÷ 2${sp}⌋ = ⌊${num(q.raw / two, 2)}⌋ = ${num(q.y)}`, 300, 254, { size: 15, color: P.ember, align: 'center', alpha: t(3) });
  stairs(g, S, 186, 312, 'round', S.a(1), S.a(2)); stairs(g, S, 300 + 114, 312, 'floor', S.a(1), S.a(2));
}

// 150 cells, one per hundred steps: float first, then the integer forward pass
function schedule(g, S, q) {
  const a = S.a(3), n = (q.floatSteps + q.qatSteps) / 100, nf = q.floatSteps / 100, pt = W / n, y = 300, xs = GX0 + nf * pt;
  for (let i = 0; i < n; i++) cell(g, GX0 + i * pt, y, pt - 1.2, 30, i < nf ? P.blue1 : P.ember1, { alpha: clamp01(a * 2.4 * n / 100 - i / 100 * 1.4), r: 1 });
  const f = clamp01(a * 2.4 - 1), z = clamp01(a * 2.4 - 1.3), m = clamp01(a * 2.4 - 1.5);
  bracket(g, GX0, xs - 1.2, y + 36, P.blue, f * 1.5); T(g, `${num(q.floatSteps)} float`, (GX0 + xs) / 2, y + 62, { size: 15, color: P.blue, align: 'center', alpha: f });
  bracket(g, xs, GX1, y + 36, P.ember, z * 1.5); T(g, `${num(q.qatSteps)} integer`, (xs + GX1) / 2, y + 62, { size: 15, color: P.ember, align: 'center', alpha: z });
  hair(g, xs - .6, y - 18, xs - .6, y + 30, P.ink, 1, m, 1.5); T(g, 'shifts frozen', xs - 9, y - 10, { caps: true, color: P.ink2, align: 'right', alpha: m });
  bracket(g, GX0, GX1, y + 78, P.ink, m * 1.5); T(g, `${q.minutes} minutes, one ${q.gpu}`, 300, y + 104, { size: 15, align: 'center', alpha: m });
}
