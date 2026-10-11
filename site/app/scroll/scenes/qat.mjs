// Quantization-aware training. The forward pass is the circuit's exact integer math on one real row (layer 3's
// query, the first number of head 3, as v3 reads ">"): int8 weights, a dot product, a floor shift. round() and
// floor() are staircases, flat everywhere, so they pass no gradient; backward walks the straight line through them
// instead. Then the schedule, a cell per hundred steps.
import { P, LX, GX0, GX1, T, cell, band, bracket, hair, tone, stag, ease, easeOut, lerp, clamp01, num, maxAbs } from '../kit.mjs';

const SUP = (n) => String(n).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join(''), W = GX1 - GX0;

// a staircase (round or floor) on its axes; from step 2 the straight line through it, with something walking along it
function stairs(g, S, cx, y, kind, a1, a2) {
  const s = ease(a1 * 1.5); if (s <= 0) return;
  const w = 190, h = 150, x = cx - w / 2, n = 4, u = w / (2 * n), v = h / (2 * n + 2), my = y + h / 2;
  hair(g, x, my, x + w, my, P.rule, 1, s); hair(g, cx, y, cx, y + h, P.rule, 1, s);
  g.save(); g.globalAlpha *= s; g.beginPath(); g.rect(x, y, w * easeOut(a1 * 1.4), h); g.clip();
  g.strokeStyle = P.ember; g.lineWidth = 1.6; g.lineJoin = 'round'; g.beginPath();
  for (let k = -n; k < n; k++) {   // value bands of width 1: round jumps at k + .5, floor at k
    const val = kind === 'round' ? k + 1 : k, x0 = Math.max(x, cx + (kind === 'round' ? k + .5 : k) * u), x1 = Math.min(x + w, x0 + u), yy = my - val * v;
    if (k === -n) g.moveTo(x, kind === 'round' ? my + n * v : yy); g.lineTo(x0, yy); g.lineTo(x1, yy);
  }
  g.stroke(); g.restore();
  T(g, kind === 'round' ? 'round(w)' : '⌊v⌋', cx, y - 10, { size: 14, color: P.ink2, align: 'center', alpha: s });
  const r = ease(a2 * 1.4);
  T(g, 'slope 0', cx, y + h + 22, { size: 14, color: P.ember, align: 'center', alpha: s * (1 - r) });
  if (r <= 0) return;
  const x0 = x + 6, y0 = my + (w / 2 - 6) / u * v, t = ease(a2);
  hair(g, x0, y0, lerp(x0, x + w - 6, t), lerp(y0, my - (w / 2 - 6) / u * v, t), P.blue, 1, r, 1.8);
  if (a2 >= 1 && !S.seq) { const p = (S.t * .35) % 1; cell(g, lerp(x + w - 6, x0, p) - 3, lerp(my - (w / 2 - 6) / u * v, y0, p) - 3, 6, 6, P.blue, { alpha: Math.sin(Math.PI * p), r: 1.5 }); }   // the gradient, walking back
  T(g, 'slope 1', cx, y + h + 22, { size: 14, color: P.blue, align: 'center', alpha: r });
}

export default {
  box: [108, 590], live: true,
  steps: [
    { t: 'forward: exactly the circuit’s integers', c: 'ink', dur: 1.2 },
    { t: 'round() and floor() have no gradient', c: 'ink', dur: 1 },
    { t: 'backward: as if they weren’t there', c: 'ink', dur: 1 },
    { t: '12,000 float steps, then 3,000 QAT steps', c: 'ink', dur: 1.1 },
  ],
  draw(g, S) {
    const q = S.data.qat; if (!q) return;
    const ST = S.seq ? 460 : 0, e3 = S.e(3), pipe = ST ? 1 : 1 - e3;
    // (in a run on the front page, S.seq, the parts stand one under another, ST apart, and the frame moves down to each
    // as it builds: nothing clears, so each part grows below the one before; build_inline.py's STACK moves the crops)
    if (pipe > 0) { g.save(); g.globalAlpha *= pipe; forward(g, S, q); g.restore(); }
    if (e3 > 0) { g.save(); if (ST) g.translate(0, ST); g.globalAlpha *= e3; schedule(g, S, q); g.restore(); }
  },
};

function forward(g, S, q) {
  const a0 = S.a(0), t = (i) => stag(a0, i, 4, .45), sp = SUP(q.s), two = 2 ** q.s;
  T(g, `round(W × 2${sp})`, 300, 122, { size: 14, color: P.ink2, align: 'center', alpha: t(0) });
  T(g, 'W', LX, 132 + 14, { size: 15, alpha: t(0) }); band(g, GX0, 132, W, 18, q.W, q.wmax, { t: easeOut(t(0) * 1.3) });
  T(g, '×', 300, 168, { size: 14, color: P.ink2, align: 'center', alpha: t(1) });
  T(g, 'x', LX, 176 + 14, { size: 15, alpha: t(1) }); band(g, GX0, 176, W, 18, q.x, maxAbs(q.x), { t: easeOut(t(1) * 1.3) });
  // a lens on 8 of the 288: the int8 weights and the inputs they multiply (the first 8)
  const ln = clamp01(t(1) * 2 - .6), cw = W / 8, mw = maxAbs(q.W.slice(0, 8)) * 1.5, mx = maxAbs(q.x.slice(0, 8)) * 1.5;
  if (ln > 0) {
    hair(g, GX0 + W * 8 / 288, 195, GX1 - 4, 204, P.faint, 1, ln);
    for (let j = 0; j < 8; j++) {
      cell(g, GX0 + j * cw, 206, cw - 4, 20, tone(q.W[j], mw, .1), { alpha: ln, label: num(q.W[j]), size: 12 });
      cell(g, GX0 + j * cw, 228, cw - 4, 20, tone(q.x[j], mx, .1), { alpha: ln, label: num(q.x[j]), size: 12 });
    }
    T(g, 'w', GX0 - 8, 221, { size: 13, color: P.ink2, align: 'right', alpha: ln }); T(g, 'x', GX0 - 8, 243, { size: 13, color: P.ink2, align: 'right', alpha: ln });
  }
  bracket(g, GX0, GX1, 254, P.ink, t(2) * 1.5);
  T(g, `Σ of all 288 products = ${num(q.raw)}`, 300, 280, { size: 15, align: 'center', alpha: clamp01(t(2) * 2 - 1) });
  T(g, `⌊${num(q.raw)} ÷ 2${sp}⌋ = ⌊${num(q.raw / two, 2)}⌋ = ${num(q.y)}`, 300, 306, { size: 15, color: P.blue, align: 'center', alpha: t(3) });
  stairs(g, S, 186, 356, 'round', S.a(1), S.a(2)); stairs(g, S, 300 + 114, 356, 'floor', S.a(1), S.a(2));
}

// 150 cells, one per hundred steps: float first, then the integer forward pass. Above them the validation loss (from
// the run's log, every 500 steps): float training brings it to 0.797; the same weights run in the circuit's integer math
// give 0.803; training on in that math ends at 0.782
function schedule(g, S, q) {
  const a = S.a(3), n = (q.floatSteps + q.qatSteps) / 100, nf = q.floatSteps / 100, pt = W / n, y = 320, xs = GX0 + nf * pt;
  for (let i = 0; i < n; i++) cell(g, GX0 + i * pt, y, pt - 1.2, 22, i < nf ? P.ember1 : P.blue1, { alpha: clamp01(a * 2.4 * n / 100 - i / 100 * 1.4), r: 1 });
  const f = clamp01(a * 2.4 - 1), z = clamp01(a * 2.4 - 1.3), m = clamp01(a * 2.4 - 1.5);
  bracket(g, GX0, xs - 1.2, y + 28, P.ember, f * 1.5); T(g, `${num(q.floatSteps)} float`, (GX0 + xs) / 2, y + 54, { size: 15, color: P.ember, align: 'center', alpha: f });
  bracket(g, xs, GX1, y + 28, P.blue, z * 1.5); T(g, `${num(q.qatSteps)} integer`, (xs + GX1) / 2, y + 54, { size: 15, color: P.blue, align: 'center', alpha: z });
  bracket(g, GX0, GX1, y + 70, P.ink, m * 1.5); T(g, `${q.minutes} minutes, one ${q.gpu}`, 300, y + 96, { size: 15, align: 'center', alpha: m });
  // the loss, drawn along with the cells (the first float readings, above 0.95, are off the top: the line comes in from above)
  if (!q.fl) return;
  const yt = 150, yb = 296, lo = .77, hi = .95, X = (st) => GX0 + st / 100 * pt, Y = (v) => yb - (v - lo) / (hi - lo) * (yb - yt);
  const reach = GX0 + W * clamp01(a * 1.4), on = ease(clamp01(a * 3));
  [.8, .9].forEach((v) => { hair(g, GX0, Y(v), GX1, Y(v), P.rule, 1, on); T(g, v.toFixed(1), GX0 - 6, Y(v) + 3.5, { size: 10, color: P.muted, align: 'right', alpha: on }); });
  T(g, 'validation loss per token', GX0, yt - 8, { caps: true, color: P.ink2, alpha: on });
  hair(g, xs - .6, yt - 4, xs - .6, y + 22, P.ink, 1, on * .8, 1); T(g, 'shifts frozen', xs - 6, y - 7, { caps: true, color: P.ink2, align: 'right', alpha: on });   // (just over the cells: the chart's title is above)
  const pts = [...q.fl.map(([st, v]) => [X(st), Y(v)]), ...q.qt.map(([st, v]) => [X(q.floatSteps + st), Y(v)])], nfl = q.fl.length;
  g.save(); g.beginPath(); g.rect(GX0 - 2, yt, reach - GX0 + 2, yb - yt + 10); g.clip(); g.lineWidth = 1.6; g.lineJoin = 'round';
  [[0, nfl, P.ember], [nfl, pts.length, P.blue]].forEach(([i0, i1, c]) => { g.strokeStyle = c; g.beginPath(); for (let i = i0; i < i1; i++) i === i0 ? g.moveTo(...pts[i]) : g.lineTo(...pts[i]); g.stroke(); });
  hair(g, pts[nfl - 1][0], pts[nfl - 1][1], pts[nfl][0], pts[nfl][1], P.ink2, 1, .8, 1);   // the same weights, run in integers
  g.restore();
  const lab = (i, v, c, dx, dy, al) => { if (pts[i][0] > reach + 1) return; cell(g, pts[i][0] - 2.5, pts[i][1] - 2.5, 5, 5, c, { alpha: al, r: 2.5 }); T(g, v.toFixed(3), pts[i][0] + dx, pts[i][1] + dy, { size: 13, color: c, align: dx < 0 ? 'right' : 'left', alpha: al }); };
  lab(nfl - 1, q.fl[nfl - 1][1], P.ember, -8, 16, on); lab(nfl, q.qt[0][1], P.blue, -8, -8, on); lab(pts.length - 1, q.qt[q.qt.length - 1][1], P.blue, -4, 18, on);
}
