// Attention, built the way v3 builds it, with the real numbers of one head (layer 3, head 3 by default) at the step
// where v3 reads ">": q, k, v; the KV cache rows; all scores in one tick; masking; the max; the shift; the 47-decider
// exp staircase; Z; the weights; the weighted values; the 8 heads; then the real grid and softmax bank.
import { C, MONO, text, chip, wire, arrow, box, combinator, shot, strip, heat, maxAbs, stag, ease, easeOut, lerp, clamp01, num, pulse } from '../kit.mjs';
import { createWorld } from '../world.mjs';
import { loadLayout, attention } from '../layout.mjs';
let world = null, LAY = null;

const BIG = 1 << 20;     // (q·k + 2^28) >> 8 = q·k/256 + 2^20; scores are shown without the 2^20
let A = null, P = null;  // data, and what is derived from it
function prep(a) {
  if (A === a) return; A = a;
  const N = a.tokens.length, sc = a.s.map((v) => v - BIG), mx = a.s.indexOf(a.mx);
  const rh = Math.min(26, 430 / (N + 4)), y0 = 172;
  P = {
    N, sc, mx, rh, y0, rowY: (p) => y0 + p * rh + rh / 2, bottom: y0 + (N + 3) * rh,
    lab: a.tokens.map((t) => (t === ' ' ? '␣' : t)),
    mK: maxAbs(a.K.flat().concat(a.q)), mV: maxAbs(a.V.flat()), mO: maxAbs(a.out), mx288: maxAbs(a.x),
    scMin: Math.min(...sc), scMax: Math.max(...sc), wMax: Math.max(...a.weights), eMax: Math.max(...a.e),
  };
}
const H = (a) => `head ${a.h + 1}`;

export default {
  box: [92, 668],
  steps: [
    { t: 'x: the residual stream, 288 numbers', c: 'blue' },
    { t: 'three matrix products: q, k, v', c: 'ink' },
    { t: 'one head: 36 of the 288', c: 'ink' },
    { t: 'the KV cache: a key and a value cell per position', c: 'green' },
    { t: 'this token’s k and v are written', c: 'green' },
    { t: 'positions not written yet', c: 'muted' },
    { t: 'the same q reaches every row', c: 'red' },
    { t: 'q · k: one combinator per row, all in one tick', c: 'amber' },
    { t: 'a decider drops the unwritten rows', c: 'ink' },
    { t: 'a selector finds the max', c: 'amber' },
    { t: 'shift: the max lands on 2,048', c: 'amber' },
    { t: '47 deciders draw eˣ as a staircase', c: 'blue', dur: 1.1 },
    { t: 'Z = Σ e', c: 'blue' },
    { t: 'weights = e / Z', c: 'amber' },
    { t: 'each value row × its e', c: 'blue' },
    { t: 'summed on one wire, then ÷ Z', c: 'blue' },
    { t: '8 heads side by side: 288 numbers', c: 'blue' },
    { t: 'the same rows, in layer 3 of the build', c: 'ink', dur: .8 },
    { t: 'layer 3’s attention: 256 rows, 16 written', c: 'ink', dur: 1 },
    { t: 'the attention blocks of all 8 layers', c: 'ink', dur: 1 },
  ],
  init(env) { world = createWorld(env.kick); (window.requestIdleCallback || setTimeout)(() => loadLayout().then((L) => { LAY = L; env.kick(); })); },
  draw(g, S) {
    prep(S.data.attn);
    const a = S.data.attn;
    const pa = 1 - S.e(3);
    if (pa > 0) { g.save(); g.globalAlpha = pa; partQKV(g, S, a); g.restore(); }
    const rows = S.e(3) * (1 - S.e(18));
    if (rows > 0) { g.save(); g.globalAlpha = rows; partRows(g, S, a); g.restore(); }
    if (S.e(17) > 0) build(g, S, a);
  },
};

// ---- q, k, v from the residual stream
function partQKV(g, S, a) {
  const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2), h0 = a.h * a.dh;
  text(g, `layer ${a.l + 1}, reading “>”`, 30, 104, { size: 11, color: C.muted, alpha: ease(a0 * 2) });
  text(g, 'x', 30, 128, { size: 13, color: C.blue, alpha: ease(a0 * 2) });
  strip(g, 48, 116, 522, 24, a.x, P.mx288, easeOut(a0 * 1.3));
  const rows = [['q', a.q288, C.red, 'Wq'], ['k', a.k288, C.green, 'Wk'], ['v', a.v288, C.blue, 'Wv']];
  {   // the zoom lines from each head slice to its enlarged strip, behind everything else
    const x0 = 48 + 522 * h0 / 288, w = 522 * a.dh / 288;
    rows.forEach(([, , col], i) => {
      const y = 250 + i * 64, ys = 470 + i * 56, z = stag(a2, i, 3, .6);
      if (z <= 0) return;
      g.save(); g.globalAlpha *= z * .16; g.strokeStyle = col; g.lineWidth = 1; g.beginPath();
      g.moveTo(x0, y + 27); g.lineTo(48, ys); g.moveTo(x0 + w, y + 27); g.lineTo(570, ys); g.stroke(); g.restore();
    });
  }
  rows.forEach(([nm, vals, col, W], i) => {
    const s = stag(a1, i, 3, .55), y = 250 + i * 64;
    if (s <= 0) return;
    combinator(g, 30 + i * 182, 166, 166, 42, `${W} · x`, { sub: '288 neurons', color: col, alpha: s, size: 12 });
    arrow(g, 113 + i * 182, 210, 113 + i * 182 + (0) , y - 8, col, s, 1.2, s * .5);
    text(g, nm, 30, y + 16, { size: 13, color: col, alpha: s });
    strip(g, 48, y, 522, 24, vals, maxAbs(vals), easeOut(s));
    // one head's slice
    const x0 = 48 + 522 * h0 / 288, w = 522 * a.dh / 288, hs = ease(a2 * 1.5);
    box(g, x0 - 1.5, y - 3, w + 3, 30, { fill: null, stroke: C.ink, lw: 1.6, r: 2, alpha: hs });
    const ys = 470 + i * 56, z = stag(a2, i, 3, .6);
    if (z > 0) {
      strip(g, 48, ys, 522, 30, (nm === 'q' ? a.q : nm === 'k' ? a.K[a.pos] : a.V[a.pos]), P.mK, easeOut(z));
      text(g, `${nm} · ${H(a)}`, 570, ys + 44, { size: 10.5, color: col, align: 'right', alpha: z });
    }
  });
  text(g, `8 heads × 36 = 288`, 48, 455, { size: 10.5, color: C.muted, alpha: ease(a2 * 2) });
}

// ---- the cache rows; scores; softmax; weighted values (one row per position)
function partRows(g, S, a) {
  const { N, rh, y0, rowY, lab } = P;
  const e10 = S.e(10), e13 = S.e(13), e14 = S.e(14), e17 = S.e(17);
  const kvA = 1 - e10;                       // key and value columns, until the softmax takes the space
  const KX = 64, KW = 180, SX = 262, VX = 384, VWd = 180;
  // header
  const hdr = S.e(3) * (1 - e10);
  text(g, 'pos', 30, y0 - 12, { size: 10, color: C.muted, alpha: S.e(3) });
  text(g, `k · ${H(a)}`, KX, y0 - 12, { size: 10, color: C.green, alpha: hdr });
  text(g, `v · ${H(a)}`, VX, y0 - 12, { size: 10, color: C.blue, alpha: hdr * (1 - S.e(6) * .6) * (1 - S.e(7)) });
  // q above the key column, and its red wire down the rows
  const a6 = S.a(6);
  text(g, 'q', 30, 120, { size: 13, color: C.red, alpha: ease(a6 * 2) * kvA });
  strip(g, KX, 106, KW, 20, a.q, P.mK, easeOut(a6 * 1.6), kvA);
  wire(g, [[KX + KW + 6, 116], [252, 116], [252, rowY(N - 1)]], C.red, easeOut(a6 * 1.4), 2, kvA);
  // rows
  for (let p = 0; p < N; p++) {
    const y = rowY(p), cur = p === N - 1;
    const s = cur ? S.a(4) : stag(S.a(3), p, N - 1, .35);
    if (s <= 0) continue;
    text(g, lab[p], 44, y + 4, { size: 12, color: cur ? C.ink : C.ink2, align: 'center', alpha: s, weight: cur ? 600 : 400 });
    if (cur) box(g, 30, y - rh / 2 + 1, 540, rh - 2, { fill: null, stroke: C.green, lw: 1.5, r: 3, alpha: (1 - S.e(6)) * ease(S.a(4) * 3) });
    if (kvA > 0) {
      strip(g, KX, y - rh * .32, KW, rh * .64, a.K[p], P.mK, easeOut(cur ? S.a(4) * 1.3 : 1), kvA);
      strip(g, VX, y - rh * .32, VWd, rh * .64, a.V[p], P.mV, easeOut(cur ? S.a(4) * 1.3 : 1), kvA * (1 - S.e(6) * .6) * (1 - S.e(7)));
      if (cur) pulse(g, [[30, y], [570, y]], S.a(4) * 1.1, C.green, 3);
    }
  }
  // positions not written yet
  const a5 = S.a(5), a8 = S.e(8);
  for (let j = 0; j < 3; j++) {
    const y = rowY(N + j), s = stag(a5, j, 3, .6) * (1 - a8 * .75) * (1 - S.e(17));
    if (s <= 0) continue;
    box(g, KX, y - rh * .32, KW, rh * .64, { fill: null, stroke: C.faint, dash: [3, 3], r: 2, alpha: s * kvA });
    box(g, VX, y - rh * .32, VWd, rh * .64, { fill: null, stroke: C.faint, dash: [3, 3], r: 2, alpha: s * kvA * (1 - S.e(6) * .6) * (1 - S.e(7)) });
    text(g, String(N + j), 44, y + 4, { size: 11, color: C.faint, align: 'center', alpha: s });
    if (S.a(7) > 0) text(g, '×', SX + 6, y + 4, { size: 12, color: C.red, alpha: ease(S.a(8) * 2) * (1 - e10) });
  }
  text(g, `… to position ${a.T - 1}`, 30, rowY(N + 3) + 4, { size: 10.5, color: C.faint, alpha: ease(a5) * (1 - a8 * .5) * (1 - S.e(17)) });

  // scores: one combinator per row; they all appear together
  const a7 = S.a(7), e9 = S.e(9);
  if (a7 > 0) {
    const sx = lerp(SX, 64, e10);   // the score column moves left for the softmax
    for (let p = 0; p < N; p++) {
      const y = rowY(p), s = ease(a7 * 1.4 - (p / N) * .25);
      if (s <= 0) continue;
      combinator(g, SX - 6, y - 8, 16, 16, '·', { color: C.amber, size: 11, alpha: s * (1 - e10) });
      // bar: score (steps 7-9) -> shifted score (10-12) -> weight (13+)
      const w0 = 6 + 80 * (P.sc[p] - P.scMin) / Math.max(1, P.scMax - P.scMin);
      const w1 = 4 + 104 * a.sh[p] / 2048;
      const w2 = 4 + 104 * a.weights[p] / P.wMax;
      const w = e13 > 0 ? lerp(w1, w2, e13) : lerp(w0, w1, e10);
      const bx = lerp(SX + 16, sx, e10);
      const hot = p === P.mx ? e9 : 0;
      g.save(); g.globalAlpha *= s * (1 - e14 * .35); g.fillStyle = e13 > .5 ? C.amber : hot > .5 ? C.amber : '#e3b766'; g.fillRect(bx, y - rh * .26, w, rh * .52); g.restore();
      const label = e13 > .02 ? `${(a.weights[p] * 100).toFixed(0)}%` : e10 > .02 ? num(a.sh[p]) : num(P.sc[p]);
      text(g, label, bx + w + 5, y + 4, { size: 10.5, color: hot > .5 ? C.ink : C.ink2, alpha: s * Math.max(1 - e14, S.e(17)), weight: hot > .5 ? 600 : 400 });
      if (p === P.mx && e9 > 0) box(g, bx - 3, y - rh / 2 + 1, 3 + w + 52, rh - 2, { fill: null, stroke: C.amber, lw: 1.6, r: 3, alpha: e9 * (1 - e10 * .7) });
    }
    text(g, e13 > .5 ? 'weight' : e10 > .5 ? 'shifted' : 'q·k ≫ 8', lerp(SX + 16, 64, e10), y0 - 12, { size: 10, color: C.amber, alpha: ease(a7 * 2) * Math.max(1 - e14, S.e(17)) });
    if (e9 > 0) text(g, 'max', lerp(SX + 16, 64, e10) + 150, rowY(P.mx) + 4, { size: 10, color: C.amber, alpha: e9 * (1 - e10) });
  }
  if (e10 > 0) staircase(g, S, a);
  if (e14 > 0) { g.save(); g.globalAlpha *= 1 - S.e(17); values(g, S, a); g.restore(); }
}

// ---- the exp staircase, its readings, and Z
function staircase(g, S, a) {
  const { N, rowY } = P, e11 = S.a(11), e12 = S.e(12), e13 = S.e(13), fade = 1 - S.e(14);
  const X0 = 318, X1 = 566, Y0 = 520, Y1 = 196, X = (v) => X0 + (X1 - X0) * v / 2100, Y = (v) => Y0 - (Y0 - Y1) * v / 1024;
  const al = S.e(10) * fade;
  // axes
  g.save(); g.globalAlpha *= al; g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(X0, Y1 - 8); g.lineTo(X0, Y0); g.lineTo(X1, Y0); g.stroke(); g.restore();
  text(g, 'shifted score', (X0 + X1) / 2, Y0 + 32, { size: 10, color: C.muted, align: 'center', alpha: al });
  [0, 1024, 2048].forEach((v) => text(g, num(v), X(v), Y0 + 16, { size: 9.5, color: C.muted, align: 'center', alpha: al * (v ? 1 : 0) }));
  text(g, '1,024', X0 - 6, Y(1024) + 4, { size: 9.5, color: C.muted, align: 'right', alpha: al });
  // the staircase: one step per decider
  const th = a.EXP.th.map((t, i) => [t, a.EXP.delta[i]]).sort((p, q) => p[0] - q[0]);
  const pts = [[X(0), Y(a.EXP.base)]]; let e = a.EXP.base;
  for (const [t, d] of th) { pts.push([X(t), Y(e)]); e += d; pts.push([X(t), Y(e)]); }
  pts.push([X(2100), Y(e)]);
  wire(g, pts, C.blue, easeOut(e11 * 1.6), 1.6, fade);
  text(g, `${th.length} deciders, one per step`, X0 + 8, Y1 - 8, { size: 10, color: C.blue, alpha: ease(e11 * 2) * fade });
  // each row reads its e off the staircase
  const ex = 236;
  text(g, 'e', ex, P.y0 - 12, { size: 10, color: C.blue, alpha: ease(e11 * 2) * (1 - S.e(14)) });
  for (let p = 0; p < N; p++) {
    const s = clamp01((e11 * 1.6 - .5) * 1.4 - (p / N) * .4);
    if (s <= 0) continue;
    const px = X(a.sh[p]), py = Y(a.e[p]);
    g.save(); g.globalAlpha *= s * fade; g.strokeStyle = 'rgba(47,109,181,.25)'; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(px, Y0); g.lineTo(px, py); g.stroke(); g.restore();
    g.save(); g.globalAlpha *= s * fade; g.fillStyle = C.blue; g.beginPath(); g.arc(px, py, 3, 0, 7); g.fill(); g.restore();
    if (a.weights[p] > .07) text(g, P.lab[p], px + 6, py - 5, { size: 10, color: C.ink2, alpha: s * fade });
    const ey = rowY(p) + 4;
    text(g, num(a.e[p]), ex + 34, ey, { size: 10.5, color: C.blue, align: 'right', alpha: s * (1 - e13 * .4) * (1 - S.e(14)) });
  }
  // Z
  const z = ease(S.a(12) * 1.5);
  if (z > 0) {
    g.save(); g.globalAlpha *= z * (1 - S.e(14)); g.strokeStyle = C.blue; g.lineWidth = 1; g.beginPath(); g.moveTo(ex - 8, rowY(N - 1) + P.rh * .6); g.lineTo(ex + 36, rowY(N - 1) + P.rh * .6); g.stroke(); g.restore();
    chip(g, ex - 30, rowY(N) - 4, 100, 24, `Z = ${num(a.Z)}`, { fill: '#e6eefa', stroke: C.blue, color: C.blue, alpha: z * (1 - S.e(14)), size: 12, weight: 600 });
  }
}

// ---- weighted values, the sum, the division, and the 8 heads
function values(g, S, a) {
  const { N, rowY, rh } = P, e14 = S.a(14), e15 = S.a(15), e16 = S.a(16), VX = 230, VWd = 216;
  text(g, `v · ${H(a)}, × e`, VX, P.y0 - 12, { size: 10, color: C.blue, alpha: ease(e14 * 2) });
  for (let p = 0; p < N; p++) {
    const s = stag(e14, p, N, .4), w = a.weights[p] / P.wMax;
    if (s <= 0) continue;
    strip(g, VX, rowY(p) - rh * .3, VWd, rh * .6, a.V[p], P.mV, 1, s * (.12 + .88 * w));
    if (e15 > 0) pulse(g, [[VX + VWd + 8, rowY(p)], [VX + VWd + 30, rowY(p)], [VX + VWd + 30, rowY(N + 1)]], clamp01(e15 * 1.4 - p * .02), C.blue, 2.2);
  }
  // the sum, divided by Z
  const ys = rowY(N + 1) - rh * .4, o = ease(e15 * 1.6 - .5);
  wire(g, [[VX + VWd + 30, rowY(0)], [VX + VWd + 30, ys + 10]], C.blue, ease(e15 * 1.5), 1.5, .5);
  if (o > 0) {
    strip(g, VX, ys, VWd, rh * .9, a.out, P.mO, easeOut(o));
    text(g, `(Σ e·v) / ${num(a.Z)}`, VX + VWd + 40, ys + rh * .6, { size: 11.5, color: C.blue, alpha: o });
    text(g, `${H(a)} output`, VX - 10, ys + rh * .6, { size: 10, color: C.blue, align: 'right', alpha: o });
  }
  // 8 heads side by side
  const h8 = ease(e16 * 1.3), y8 = rowY(N + 3) + 8;
  if (h8 > 0) {
    const vals = a.att288, m = maxAbs(vals), X0 = 30, Wd = 540;
    strip(g, X0, y8, Wd, 26, vals, m, easeOut(e16 * 1.5));
    for (let hh = 0; hh < 8; hh++) {
      const x = X0 + Wd * hh / 8;
      text(g, String(hh + 1), x + Wd / 16, y8 + 42, { size: 10, color: hh === a.h ? C.ink : C.muted, align: 'center', alpha: h8, weight: hh === a.h ? 600 : 400 });
      if (hh === a.h) box(g, x - 1, y8 - 3, Wd / 8 + 2, 32, { fill: null, stroke: C.ink, lw: 1.6, r: 2, alpha: h8 });
    }
    g.save(); g.globalAlpha *= h8 * .35; g.strokeStyle = C.blue; g.beginPath();
    g.moveTo(VX, ys + rh * .9); g.lineTo(X0 + Wd * a.h / 8, y8 - 3); g.moveTo(VX + VWd, ys + rh * .9); g.lineTo(X0 + Wd * (a.h + 1) / 8, y8 - 3); g.stroke(); g.restore();
    text(g, '→ output projection, 288 neurons → + residual stream', X0 + Wd, y8 + 64, { size: 11, color: C.blue, align: 'right', alpha: clamp01(e16 * 1.6 - .6) });
  }
}

// ---- the same numbers on the real build: the rows lined up with layer 3's grid, then the whole grid, then v3
const LIT = { mem: [214, 150, 60], amber: [230, 120, 10], exp: [40, 110, 210] };   // on the white page: deeper than the old night colours
function build(g, S, a) {
  const e17 = S.e(17), e18 = S.e(18), e19 = S.e(19);
  if (!LAY) { text(g, 'loading the build…', 300, 380, { size: 11, color: C.muted, align: 'center', alpha: e17 }); return; }
  const AT = attention(LAY, a.l), [bx0, by0, bx1, by1] = AT.box, { rowY, rh, N } = P;
  // anchors in this layer: the key cells' left edge and row 0
  if (!AT.anchor) {   // where things are in this layer: key cells' left edge, row 0, each head's score column, each role's span
    let kx = 1e9, y0 = 0; const hx = [], span = {};
    for (const i of AT.idx) {
      const r = LAY.role[LAY.g[i]], x = LAY.x[i];
      if (r === 'kcell') kx = Math.min(kx, x - LAY.w[i] / 2);
      if (r === 'score' && LAY.a[i] === 0) { y0 = LAY.y[i]; hx[LAY.b[i]] = x; }
      const sp = span[r] || (span[r] = [1e9, -1e9]); sp[0] = Math.min(sp[0], x); sp[1] = Math.max(sp[1], x);
    }
    AT.anchor = { kx, y0, hx, mid: (r) => (span[r][0] + span[r][1]) / 2 };
  }
  const { kx, y0: wy0, hx: HX, mid } = AT.anchor;
  // three views, each a rectangle on the panel and a world view (centre, virtual px per tile)
  const R17 = [212, P.y0 - 6, 358, rh * (N + 3) + 6], s17 = rh;
  const v17 = [kx - .5 + R17[2] / 2 / s17, wy0 + (R17[1] + R17[3] / 2 - rowY(0)) / s17];
  // the whole grid, as wide as the panel (its 256 rows run on below the frame)
  const R18 = [30, 100, 540, 540], s18 = R18[2] / (bx1 - bx0 + 6), v18 = [(bx0 + bx1) / 2, by0 - 3 + R18[3] / 2 / s18];
  // all of v3, framed to its own shape
  const V3 = S.data.V3, s19 = 540 / V3[2], R19 = [30, 230, 540, V3[3] * s19], v19 = [V3[0] + V3[2] / 2, V3[1] + V3[3] / 2];
  const R = R17.map((v, i) => lerp(lerp(v, R18[i], e18), R19[i], e19));
  const ls = lerp(lerp(Math.log(s17), Math.log(s18), e18), Math.log(s19), e19), s = Math.exp(ls);
  // pan so the zoom feels anchored: interpolate the centre in screen space
  const cx = lerp(lerp(v17[0], v18[0], e18), v19[0], e19), cy = lerp(lerp(v17[1], v18[1], e18), v19[1], e19);
  const X = (wx) => R[0] + R[2] / 2 + (wx - cx) * s, Y = (wy) => R[1] + R[3] / 2 + (wy - cy) * s;
  g.save(); g.globalAlpha *= e17;
  g.beginPath(); g.roundRect ? g.roundRect(R[0], R[1], R[2], R[3], 8) : g.rect(R[0], R[1], R[2], R[3]); g.fillStyle = '#ffffff'; g.fill(); g.clip();
  g.save(); g.translate(R[0] + R[2] / 2, R[1] + R[3] / 2); g.scale(s, s); g.translate(-cx, -cy);
  world.draw(g, cx, cy, s * S.vk, R[2] * S.vk, R[3] * S.vk, S.dpr);
  // a white wash fades the (cut-out) entities so the lights read
  g.fillStyle = `rgba(255,255,255,${.62 + .12 * e18 * (1 - e19)})`; g.fillRect(cx - R[2] / s, cy - R[3] / s, 2 * R[2] / s, 2 * R[3] / s);
  // light this layer's attention with the scene's own numbers
  const m = (arr) => maxAbs(arr), mq = m(a.q288), mk = m(a.k288), mv = m(a.v288), wmax = a.attnAll.map((r) => Math.max(...r));
  const x0 = cx - R[2] / 2 / s - 2, x1 = cx + R[2] / 2 / s + 2, y0 = cy - R[3] / 2 / s - 2, y1 = cy + R[3] / 2 / s + 2;
  for (const i of AT.idx) {
    const x = LAY.x[i], y = LAY.y[i]; if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const r = LAY.role[LAY.g[i]], ai = LAY.a[i], bi = LAY.b[i]; let c = null, al = 0;
    if (r === 'kcell' || r === 'vcell' || r === 'kvwrite') { if (ai <= a.pos) { c = LIT.mem; al = .5; } }
    else if (r === 'score' || r === 'wval') { if (ai <= a.pos) { c = LIT.amber; al = .12 + .78 * Math.pow(a.attnAll[bi][ai] / wmax[bi], .7); } }
    else if (r === 'q' || r === 'k' || r === 'v') { const v = (r === 'q' ? a.q288 : r === 'k' ? a.k288 : a.v288)[ai], mm = r === 'q' ? mq : r === 'k' ? mk : mv; c = v < 0 ? [40, 110, 210] : [230, 120, 10]; al = .2 + .6 * Math.abs(v) / mm; }
    else if (r === 'exp') { let n = 0; for (const v of a.shAll[bi]) if (v > ai) n++; if (n) { c = LIT.exp; al = .2 + .7 * n / (a.pos + 1); } }
    else if (r === 'softmax') { c = LIT.exp; al = .45; }
    if (!c) continue;
    g.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${al})`;
    g.fillRect(x - LAY.w[i] / 2 + .1, y - LAY.h[i] / 2 + .1, LAY.w[i] - .2, LAY.h[i] - .2);
  }
  // all 8 layers' attention blocks, outlined
  if (e19 > 0) for (let l = 0; l < 8; l++) { const [ax0, ay0, ax1, ay1] = attention(LAY, l).box; g.strokeStyle = `rgba(192,127,18,${e19 * (l === a.l ? 1 : .55)})`; g.lineWidth = 2 / s; g.strokeRect(ax0, ay0, ax1 - ax0, ay1 - ay0); }
  g.restore();
  // head 3's score column, outlined, while the rows line up
  const hx = X(HX[a.h]), on17 = e17 * (1 - e18);
  if (on17 > 0) { g.strokeStyle = `rgba(26,25,23,${.85 * on17})`; g.lineWidth = 1.5; g.strokeRect(hx - s * 1.05, Y(wy0) - s * .55, s * 2.1, s * (a.pos + 1.1)); }
  g.restore();
  // labels
  if (on17 > 0) {
    text(g, 'key cells', X(mid('kcell')), R17[1] - 8, { size: 10, color: C.ink2, align: 'center', alpha: on17 });
    text(g, 'score combinators, one per head', X(HX[0]) - s, R17[1] - 8, { size: 10, color: C.ink2, alpha: on17 });
    HX.forEach((x, h) => { if (X(x) < R17[0] + R17[2]) text(g, String(h + 1), X(x), R17[1] + R17[3] + 14, { size: 10, color: h === a.h ? C.amber : C.muted, align: 'center', alpha: on17, weight: h === a.h ? 600 : 400 }); });
  }
  const on18 = e18 * (1 - e19);
  if (on18 > 0) {
    const cols = [['q k v', (mid('q') + mid('v')) / 2], ['key cells', mid('kcell')], ['scores', mid('score')], ['value cells', mid('vcell')], ['weighted v', mid('wval')], ['softmax', mid('exp')]];
    cols.forEach(([t, wx]) => text(g, t, X(wx), R[1] - 8, { size: 10, color: C.ink2, align: 'center', alpha: on18 }));
    text(g, `rows ${a.pos + 1}–255 continue below, empty`, R[0] + R[2] - 10, R[1] + R[3] - 10, { size: 10.5, color: C.muted, align: 'right', alpha: on18 });
  }
  if (e19 > 0) for (let l = 0; l < 8; l++) { const [ax0, ay0, ax1] = attention(LAY, l).box; text(g, `L${l + 1}`, X((ax0 + ax1) / 2), Y(ay0) - 6, { size: 10, color: l === a.l ? C.ink : C.muted, align: 'center', alpha: e19, weight: l === a.l ? 600 : 400 }); }
}
