// The MLP, the residual add and RMSNorm of one layer, with v3's own numbers (the attention scene's layer, at the step
// where v3 reads ">"): 288 -> 1,152 -> ReLU -> 288; x + f(x) on one wire; RMSNorm from each ^ 2, a division and a
// bank of deciders that looks up 1/sqrt.
import { C, text, chip, wire, arrow, box, combinator, strip, heat, maxAbs, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const X0 = 48, XW = 522;               // strips span the full width
const COLS = 48, ROWS = 24;            // the 1,152 hidden values as a 48 x 24 field
let A = null, P = null;
function prep(a) {
  if (A === a) return; A = a;
  P = { mx: maxAbs(a.x1.concat(a.x2)), mn: maxAbs(a.n), mh: maxAbs(a.pre), pass: a.pre.filter((v) => v > 0).length,
    nPass: a.RSQRT.passed.filter(Boolean).length };
}

export default {
  box: [96, 640],
  steps: [
    { t: 'up: 1,152 neurons', c: 'purple' },
    { t: 'ReLU: each > 0 → each', c: 'ink', dur: 1.1 },
    { t: 'down: 288 neurons', c: 'purple' },
    { t: 'the residual add is a wire', c: 'blue' },
    { t: 'RMSNorm: Σ x² in one combinator', c: 'purple' },
    { t: '÷ 288: the mean square', c: 'purple' },
    { t: '1/√ms from a bank of deciders', c: 'purple', dur: 1.4 },
    { t: '× INV, then a shift', c: 'purple' },
  ],
  draw(g, S) {
    const a = S.data.mlp; prep(a);
    const m = (1 - S.e(3));
    if (m > 0) { g.save(); g.globalAlpha = m; mlp(g, S, a); g.restore(); }
    const r = S.e(3) * (1 - S.e(4));
    if (r > 0) { g.save(); g.globalAlpha = r; g.translate(0, 140); residual(g, S, a); g.restore(); }
    if (S.e(4) > 0) { g.save(); g.globalAlpha = S.e(4); norm(g, S, a); g.restore(); }
  },
};

// ---- 288 -> 1,152 -> ReLU -> 288
function mlp(g, S, a) {
  const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2);
  text(g, `normed x · ${a.d}`, X0, 112, { size: 11, color: C.blue, alpha: ease(a0 * 2) });
  strip(g, X0, 120, XW, 22, a.n, P.mn, easeOut(a0 * 1.6));
  arrow(g, 300, 146, 300, 166, C.ink2, ease(a0 * 2 - .3));
  combinator(g, 200, 168, 200, 40, 'W₁ · x', { sub: `${num(a.ff)} neurons`, color: C.purple, alpha: ease(a0 * 2 - .4), size: 12 });
  arrow(g, 300, 210, 300, 230, C.ink2, ease(a0 * 2 - .6));
  // the hidden field: pre-activation, then each cell drops to 0 if it isn't positive
  const fy = 252, cw = XW / COLS, ch = 9;
  text(g, `hidden · ${num(a.ff)}`, X0, fy - 8, { size: 11, color: C.purple, alpha: ease(a0 * 2 - .6) });
  const shown = clamp01(a0 * 1.6 - .6);
  if (shown > 0) {
    const n = Math.ceil(a.ff * shown);
    for (let i = 0; i < n; i++) {
      const v = a.pre[i], c = i % COLS, r = (i / COLS) | 0;
      const drop = v <= 0 ? clamp01(a1 * 1.5 - (i / a.ff) * .5) : 0;
      g.fillStyle = drop > 0 ? mix(heat(v, P.mh), C.cell, drop) : heat(v, P.mh);
      g.fillRect(X0 + c * cw, fy + r * ch, cw - .8, ch - .8);
    }
  }
  // the ReLU decider, and how many pass
  const d1 = ease(a1 * 2);
  combinator(g, 386, fy - 26, 184, 22, 'each > 0 → each', { color: C.ink, alpha: d1, size: 10.5 });
  text(g, `${num(P.pass)} of ${num(a.ff)} pass`, X0 + XW, fy + ROWS * ch + 16, { size: 11, color: C.ink2, align: 'right', alpha: clamp01(a1 * 1.6 - .6) });
  // back down to 288: f(x)
  const yb = fy + ROWS * ch + 32;
  arrow(g, 300, yb - 10, 300, yb + 8, C.ink2, ease(a2 * 2));
  combinator(g, 200, yb + 10, 200, 40, 'W₂ · h', { sub: `${a.d} neurons`, color: C.purple, alpha: ease(a2 * 2 - .2), size: 12 });
  arrow(g, 300, yb + 52, 300, yb + 70, C.ink2, ease(a2 * 2 - .5));
  text(g, `f(x) · ${a.d}`, X0, yb + 86, { size: 11, color: C.amber, alpha: ease(a2 * 2 - .5) });
  strip(g, X0, yb + 94, XW, 22, a.fx, maxAbs(a.fx), easeOut(a2 * 1.6 - .6));
}
function mix(c1, c2, t) {   // two css colours (rgb(...) or #hex) blended
  const p = (c) => c.startsWith('#') ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g).map(Number);
  const A1 = p(c1), B1 = p(c2); return `rgb(${A1.map((v, i) => Math.round(v + (B1[i] - v) * t)).join(',')})`;
}

// ---- x + f(x) on one wire (one colour scale for both: f(x) is a small correction)
function residual(g, S, a) {
  const e = S.a(3);
  const s0 = stag(e, 0, 4, .45), s1 = stag(e, 1, 4, .45), s2 = stag(e, 2, 4, .45), s3 = stag(e, 3, 4, .45);
  text(g, `x · ${a.d}`, X0, 108, { size: 11, color: C.blue, alpha: s0 });
  strip(g, X0, 116, 250, 22, a.x1, P.mx, easeOut(s0 * 1.4));
  text(g, 'f(x), same colour scale', 320, 108, { size: 11, color: C.amber, alpha: s0 });
  strip(g, 320, 116, 250, 22, a.fx, P.mx, easeOut(s0 * 1.4));
  // x is copied onto a fresh wire by one combinator; f(x) is written onto the same wire
  wire(g, [[173, 142], [173, 168]], C.blue, s1, 1.8);
  combinator(g, 123, 170, 100, 34, 'x + 0', { color: C.blue, alpha: s1, size: 12 });
  wire(g, [[173, 206], [173, 262], [445, 262]], C.blue, s2, 3.2);
  wire(g, [[445, 142], [445, 256]], C.amber, s2, 1.8);
  if (s2 > .6) { g.save(); g.globalAlpha *= (s2 - .6) / .4; g.fillStyle = C.blue; g.beginPath(); g.arc(445, 262, 5, 0, 7); g.fill(); g.restore(); }
  // what the wire holds
  arrow(g, 309, 268, 309, 300, C.ink2, s3);
  text(g, 'x + f(x)', X0, 318, { size: 11, color: C.blue, alpha: s3 });
  strip(g, X0, 326, XW, 22, a.x2, P.mx, easeOut(s3 * 1.4));
}

// ---- RMSNorm: each ^ 2, ÷ 288, the 1/sqrt decider bank, × INV and a shift
function norm(g, S, a) {
  const a4 = S.a(4), a5 = S.a(5), a6 = S.a(6), a7 = S.a(7);
  text(g, `x · ${a.d}`, X0, 112, { size: 11, color: C.blue, alpha: ease(a4 * 2) });
  strip(g, X0, 120, XW, 22, a.x1, P.mx, easeOut(a4 * 1.6));
  arrow(g, 300, 146, 300, 164, C.ink2, ease(a4 * 2 - .3));
  combinator(g, 190, 166, 220, 40, 'each ^ 2 → S', { sub: `on x ≫ ${a.C.NORM_PRE}`, color: C.purple, alpha: ease(a4 * 2 - .4), size: 12 });
  chip(g, 230, 218, 140, 26, `S = ${num(a.S)}`, { fill: '#efe9fb', stroke: C.purple, color: C.purple, size: 12, weight: 600, alpha: ease(a4 * 2 - .8) });
  // the mean
  arrow(g, 300, 248, 300, 264, C.ink2, ease(a5 * 2));
  combinator(g, 220, 266, 160, 34, `S / ${a.d}`, { color: C.purple, alpha: ease(a5 * 2 - .3), size: 12 });
  chip(g, 230, 310, 140, 26, `ms = ${num(a.ms)}`, { fill: '#efe9fb', stroke: C.purple, color: C.purple, size: 12, weight: 600, alpha: ease(a5 * 2 - .7) });
  // the bank: one decider per threshold; each passed adds its (negative) correction to the base
  bank(g, S, a, a6);
  // × INV, then a shift
  const y7 = 520;
  arrow(g, 300, y7 - 16, 300, y7, C.ink2, ease(a7 * 2));
  combinator(g, 180, y7 + 2, 240, 36, `each × INV ≫ ${a.C.INV_SHIFT}`, { color: C.purple, alpha: ease(a7 * 2 - .3), size: 12 });
  text(g, `normed x · ${a.d}`, X0, y7 + 62, { size: 11, color: C.blue, alpha: ease(a7 * 2 - .6) });
  strip(g, X0, y7 + 70, XW, 22, a.n, P.mx, easeOut(a7 * 1.6 - .6));
}

function bank(g, S, a, a6) {
  const R = a.RSQRT, n = R.th.length, by = 380, bh = 30, bw = XW / n;
  const show = ease(a6 * 2.5);
  if (show <= 0) return;
  text(g, `${n} deciders, one per threshold`, X0, by - 12, { size: 11, color: C.purple, alpha: show });
  // ms walks along the bank: deciders light as it passes their threshold
  const walk = clamp01((a6 - .2) / .65), lit = Math.round(walk * P.nPass);
  let inv = R.base, k = 0;
  for (let i = 0; i < n; i++) {
    const on = R.passed[i] && k < lit; if (R.passed[i]) k++;
    if (on) inv = (inv + R.delta[i]) | 0;
    box(g, X0 + i * bw + .5, by, bw - 1.5, bh, { fill: on ? '#c9b6f2' : C.paper, stroke: on ? C.purple : C.line, lw: on ? 1 : .8, r: 2, alpha: show * stag(a6 * 2.5, i, n, .3) });
  }
  // threshold labels at a few deciders
  let lastX = -1e9;   // threshold labels, spaced so they never touch (the last one always shown)
  for (let i = 0; i < n; i++) {
    const x = X0 + i * bw + bw / 2, last = i === n - 1;
    if (!(i % 8 === 0 || last) || x - lastX < 52 || (!last && X0 + (n - .5) * bw - x < 52)) continue;
    text(g, num(R.th[i]), x, by + bh + 14, { size: 9, color: C.muted, align: last ? 'right' : 'center', alpha: show }); lastX = x;
  }
  // where ms falls
  const at = P.nPass, mx = X0 + at * bw - .5;
  if (walk > 0) {
    const x = lerp(X0, mx, walk);
    g.save(); g.globalAlpha *= show; g.strokeStyle = C.purple; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, by - 4); g.lineTo(x, by + bh + 4); g.stroke(); g.restore();
    text(g, `ms = ${num(a.ms)}`, x, by + bh + 30, { size: 10.5, color: C.purple, align: x > 420 ? 'right' : 'center', alpha: show, weight: 600 });
  }
  chip(g, 170, by + bh + 46, 260, 26, `INV = ${num(R.base)} ${walk >= 1 ? '+ corrections = ' + num(a.inv) : '…'}`, { fill: '#efe9fb', stroke: C.purple, color: C.purple, size: 11.5, weight: 600, alpha: show * ease(walk * 3) });
}
