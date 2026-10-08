// Attention, built the way v3 builds it (drawn in the diagram language up to the build views), with the real numbers of one head (layer 3, head 3 by default) at the step
// where v3 reads ">": q, k, v; the KV cache rows; all scores in one tick; masking; the max; the shift; the 47-decider
// exp staircase; Z; the weights; the weighted values; the 8 heads; then the real grid and softmax bank.
import { C, text, maxAbs, stag, ease, easeOut, lerp, clamp01, num, P as L, LX, GX0, GX1, T, Tsub, cell, band, bracket, hair, tone } from '../kit.mjs';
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
    mK: maxAbs(a.K.flat().concat(a.q)), mV: maxAbs(a.V.flat()), mO: maxAbs(a.out), mx288: maxAbs(a.x), mQ: maxAbs(a.q), m288: [a.q288, a.k288, a.v288].map(maxAbs),
    scMin: Math.min(...sc), scMax: Math.max(...sc), wMax: Math.max(...a.weights), eMax: Math.max(...a.e),
  };
}
const H = (a) => `head ${a.h + 1}`;

export default {
  box: [92, 668],
  steps: [
    { t: 'x: the residual stream, 288 numbers', c: 'ink' },
    { t: 'three matrix products: q, k, v', c: 'ink' },
    { t: 'one head: 36 of the 288', c: 'ink' },
    { t: 'the KV cache: a key and a value cell per position', c: 'ink' },
    { t: 'this token’s k and v are written', c: 'ink' },
    { t: 'positions not written yet', c: 'ink' },
    { t: 'the same q reaches every row', c: 'ink', dur: 1.2 },
    { t: 'q · k: one combinator per row, all in one tick', c: 'ink', dur: .9 },
    { t: 'a decider drops the unwritten rows', c: 'ink' },
    { t: 'a selector finds the max', c: 'ink' },
    { t: 'shift: the max lands on 2,048', c: 'ink' },
    { t: '47 deciders draw eˣ as a staircase', c: 'ink', dur: 1.1 },
    { t: 'Z = Σ e', c: 'ink' },
    { t: 'weights = e / Z', c: 'ink' },
    { t: 'each value row × its e', c: 'ink' },
    { t: 'summed on one wire, then ÷ Z', c: 'ink', dur: 1 },
    { t: '8 heads side by side: 288 numbers', c: 'ink', dur: 1 },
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

// ---- q, k, v from the residual stream; then one head's 36 numbers lifted out of each
const QKV = [['q', 'q288', L.ember], ['k', 'k288', L.blue], ['v', 'v288', L.ink]];
function partQKV(g, S, a) {
  const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2), h0 = a.h * a.dh, W = GX1 - GX0, sx = GX0 + W * h0 / a.d, sw = W * a.dh / a.d;
  T(g, `layer ${a.l + 1}`, GX1, 108, { caps: true, color: L.muted, align: 'right', alpha: ease(a0 * 2) });
  T(g, 'x', LX, 118 + 15, { size: 15, alpha: ease(a0 * 2) });
  band(g, GX0, 118, W, 20, a.x, P.mx288, { t: easeOut(a0 * 1.3) });
  QKV.forEach(([nm, key, hue], i) => {
    const s = stag(a1, i, 3, .55), y = 198 + i * 60, vals = a[key]; if (s <= 0) return;
    Tsub(g, 'W', nm, 300 - 24, y - 9, { size: 14, color: L.ink2, alpha: ease(s * 2) }); T(g, '· x', 300 + 2, y - 9, { size: 14, color: L.ink2, alpha: ease(s * 2) });
    T(g, nm, LX, y + 15, { size: 15, color: hue, alpha: ease(s * 2) });
    if (s < 1) band(g, GX0, lerp(118, y, easeOut(s)), W, 20, a.x, P.mx288, { alpha: .5 * (1 - s) });   // x arriving
    band(g, GX0, y, W, 20, vals, P.m288[i], { t: easeOut(clamp01(s * 1.6 - .4)) });
    // this head's slice, and its 36 numbers as cells
    const z = stag(a2, i, 3, .6), ys = 424 + i * 44, row = nm === 'q' ? a.q : nm === 'k' ? a.K[a.pos] : a.V[a.pos], m = maxAbs(row), pt = W / a.dh;
    bracket(g, sx, sx + sw, y + 24, hue, ease(a2 * 2));
    if (z <= 0) return;
    Tsub(g, nm, a.h + 1, LX, ys + 16, { size: 15, color: hue, alpha: ease(z * 2) });
    row.forEach((v, j) => {
      const mv = easeOut(stag(z, j, a.dh, .5));
      cell(g, lerp(sx + j * sw / a.dh, GX0 + j * pt, mv), lerp(y, ys, mv), lerp(sw / a.dh, pt - 2, mv), lerp(20, 22, mv), tone(v, m, .1), { alpha: clamp01(z * 6), r: 2 * mv });
    });
  });
  T(g, '8 × 36 = 288', 300, 406, { size: 14, color: L.ink2, align: 'center', alpha: ease(a2 * 2 - .6) });
}

// ---- the cache rows; scores; softmax; weighted values (one row per position)
const KX = GX0, KW = 150, SX = 236, VX = 420, VW = GX1 - VX, BX = GX0;
function partRows(g, S, a) {
  const { N, rh, y0, rowY, lab } = P, h = rh * .7;
  const e7 = S.e(7), e10 = S.e(10), e13 = S.e(13), e14 = S.e(14), e17 = S.e(17);
  const kvA = 1 - e10, vA = kvA * (1 - S.e(6) * .6) * (1 - e7);   // key and value columns, until the softmax takes the space
  T(g, 'k', KX + KW / 2, y0 - 12, { size: 14, color: L.ink2, align: 'center', alpha: S.e(3) * kvA });
  T(g, 'v', VX + VW / 2, y0 - 12, { size: 14, color: L.ink2, align: 'center', alpha: S.e(3) * vA });
  // rows
  for (let p = 0; p < N; p++) {
    const y = rowY(p), cur = p === N - 1, s = cur ? S.a(4) : stag(S.a(3), p, N - 1, .35);
    if (s <= 0) continue;
    T(g, lab[p], 44, y + 4.5, { size: 13, color: cur ? L.ember : L.ink2, align: 'center', alpha: ease(s * 2) });
    if (kvA <= 0) continue;
    const t = cur ? easeOut(S.a(4) * 1.3) : 1, al = cur ? 1 : ease(s);
    band(g, KX, y - h / 2, KW, h, a.K[p], P.mK, { t, alpha: kvA * al });
    band(g, VX, y - h / 2, VW, h, a.V[p], P.mV, { t, alpha: vA * al });
    if (cur && S.a(4) < 1) { const wx = lerp(30, GX1, easeOut(S.a(4) * 1.3)); hair(g, wx, y - rh / 2 + 1, wx, y + rh / 2 - 1, L.ember, 1, kvA, 2); }   // the write pulse
  }
  // positions not written yet
  const a5 = S.a(5), e8 = S.e(8);
  for (let j = 0; j < 3; j++) {
    const y = rowY(N + j), s = stag(a5, j, 3, .6) * [1, .65, .35][j] * (1 - e8 * .6) * (1 - e17);
    if (s <= 0) continue;
    cell(g, KX, y - h / 2, KW, h, L.pale, { alpha: s * kvA }); cell(g, VX, y - h / 2, VW, h, L.pale, { alpha: s * vA });
    T(g, String(N + j), 44, y + 4, { size: 10, color: L.muted, align: 'center', alpha: s });
    T(g, '×', SX + 5, y + 4.5, { size: 13, color: L.muted, alpha: ease(S.a(8) * 2) * (1 - e10) * [1, .65, .35][j] });
  }
  T(g, `… ${a.T - 1}`, 44, rowY(N + 3) + 4, { size: 10, color: L.faint, align: 'center', alpha: ease(a5) * (1 - e8 * .5) * (1 - e17) });

  // the query, above the keys; one copy of it passes down every row
  const a6 = S.a(6);
  T(g, 'q', LX, 112 + 13, { size: 15, color: L.ember, alpha: ease(a6 * 2) * kvA });
  band(g, KX, 112, KW, 16, a.q, P.mQ, { t: easeOut(a6 * 2), alpha: kvA });
  const sc = clamp01((a6 - .25) / .65);
  if (sc > 0 && sc < 1) band(g, KX, lerp(112, rowY(N - 1) - h / 2, ease(sc)), KW, h, a.q, P.mQ, { alpha: .6 * Math.sin(Math.PI * Math.min(1, sc * 1.1)) * kvA });

  // scores: one combinator per row, all in the same tick; then shifted; then weights
  const a7 = S.a(7), e9 = S.e(9);
  if (a7 > 0) {
    const bx = lerp(SX, BX, e10), grow = easeOut(a7 * 1.3), lblA = Math.max(1 - e14, e17);
    for (let p = 0; p < N; p++) {
      const y = rowY(p);
      const w0 = 6 + 80 * (P.sc[p] - P.scMin) / Math.max(1, P.scMax - P.scMin), w1 = 4 + 100 * a.sh[p] / 2048, w2 = 4 + 100 * a.weights[p] / P.wMax;
      const w = (e13 > 0 ? lerp(w1, w2, e13) : lerp(w0, w1, e10)) * grow, hot = p === P.mx ? e9 : 0;
      cell(g, bx, y - h / 2, w, h, L.ember1, { alpha: 1 - e14 * .35 });
      if (hot > 0) cell(g, bx, y - h / 2, w, h, L.ember, { alpha: hot * (1 - e14 * .35) });
      const label = e13 > .5 ? `${(a.weights[p] * 100).toFixed(0)}%` : e10 > .5 ? num(a.sh[p]) : num(P.sc[p]);
      const flip = e13 > 0 ? 1 - Math.abs(e13 * 2 - 1) : e10 > 0 ? 1 - Math.abs(e10 * 2 - 1) : 0;   // the number changes while it is faded
      T(g, label, bx + w + 6, y + 4.5, { size: 12, color: hot > .5 ? L.ember : L.ink2, alpha: ease(a7 * 2 - .6) * lblA * (1 - flip) });
    }
    const hd = e13 > .5 ? 'e ÷ Z' : e10 > .5 ? 's − max + 2,048' : 'q · k ≫ 8';
    T(g, hd, bx, y0 - 12, { size: 14, color: L.ink2, alpha: ease(a7 * 2) * lblA * (1 - (e13 > 0 ? 1 - Math.abs(e13 * 2 - 1) : e10 > 0 ? 1 - Math.abs(e10 * 2 - 1) : 0)) });
    T(g, 'max', SX + 150, rowY(P.mx) + 4, { caps: true, color: L.ember, alpha: e9 * (1 - e10) });
  }
  if (e10 > 0) staircase(g, S, a);
  if (e14 > 0) { g.save(); g.globalAlpha *= 1 - e17; values(g, S, a); g.restore(); }
}

// ---- the exp staircase, each row's reading off it, and Z
function staircase(g, S, a) {
  const { N, rowY } = P, a11 = S.a(11), e13 = S.e(13), fade = 1 - S.e(14), al = S.e(10) * fade;
  const X0 = 338, X1 = GX1, Y0 = 520, Y1 = 200, X = (v) => X0 + (X1 - X0) * v / 2100, Y = (v) => Y0 - (Y0 - Y1) * v / 1024;
  // axes, and one tick per decider's threshold
  hair(g, X0, Y0, X1, Y0, L.ink, 1, al); hair(g, X0, Y(1024), X1, Y(1024), L.rule, 1, al);
  [1024, 2048].forEach((v) => T(g, num(v), X(v), Y0 + 20, { size: 10, color: L.muted, align: 'center', alpha: al }));
  T(g, '1,024', X0 - 6, Y(1024) + 3.5, { size: 10, color: L.muted, align: 'right', alpha: al });
  const th = a.EXP.th.map((t, i) => [t, a.EXP.delta[i]]).sort((p, q) => p[0] - q[0]);
  th.forEach(([t], i) => hair(g, X(t), Y0, X(t), Y0 + 5, L.blue, 1, al * clamp01(a11 * 3 - i / th.length * 2)));
  // the staircase
  const pts = [[X(0), Y(a.EXP.base)]]; let e = a.EXP.base;
  for (const [t, d] of th) { pts.push([X(t), Y(e)]); e += d; pts.push([X(t), Y(e)]); }
  pts.push([X(2100), Y(e)]);
  const tt = easeOut(a11 * 1.6);
  if (tt > 0) { g.save(); g.globalAlpha *= fade; g.beginPath(); g.rect(X0, Y1 - 10, (X1 - X0) * tt, Y0 - Y1 + 10); g.clip(); g.strokeStyle = L.blue; g.lineWidth = 1.4; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.restore(); }
  T(g, 'eˣ', X0 + 10, Y1 + 6, { size: 15, color: L.blue, alpha: ease(a11 * 2) * fade });
  // each row reads its e off the staircase
  const ex = 304;
  T(g, 'e', ex, P.y0 - 12, { size: 14, color: L.ink2, align: 'right', alpha: ease(a11 * 2) * fade });
  for (let p = 0; p < N; p++) {
    const s = clamp01((a11 * 1.6 - .5) * 1.4 - (p / N) * .4); if (s <= 0) continue;
    const px = X(a.sh[p]), py = Y(a.e[p]);
    hair(g, px, Y0, px, py, L.blue1, 1, s * fade * .7);
    cell(g, px - 2.5, py - 2.5, 5, 5, L.blue, { alpha: s * fade, r: 1.5 });
    if (a.weights[p] > .07) T(g, P.lab[p], px - 7, py - 4, { size: 11, color: L.ink2, align: 'right', alpha: s * fade });
    T(g, num(a.e[p]), ex, rowY(p) + 4.5, { size: 12, color: L.blue, align: 'right', alpha: s * (1 - e13 * .4) * fade });
  }
  // Z: the column, added up
  const z = clamp01(S.a(12) * 1.5), yb = rowY(N - 1) + P.rh * .5 + 2;
  bracket(g, ex - 44, ex + 2, yb, L.blue, z, fade); T(g, `Z = ${num(a.Z)}`, ex - 21, yb + 24, { size: 14, color: L.blue, align: 'center', alpha: clamp01(z * 2 - 1) * fade });
}

// ---- weighted values, their sum divided by Z, and the 8 heads side by side
function values(g, S, a) {
  const { N, rowY, rh } = P, a14 = S.a(14), a15 = S.a(15), a16 = S.a(16), X0 = 236, Wd = 210, h = rh * .7;
  T(g, 'v × e', X0 + Wd / 2, P.y0 - 12, { size: 14, color: L.ink2, align: 'center', alpha: ease(a14 * 2) });
  const yb = rowY(N - 1) + rh * .5 + 2, ys = yb + 14, mrg = easeOut(clamp01(a15 * 1.5));
  for (let p = 0; p < N; p++) {
    const s = stag(a14, p, N, .4), w = a.weights[p] / P.wMax; if (s <= 0) continue;
    band(g, X0, rowY(p) - h / 2, Wd, h, a.V[p], P.mV, { alpha: s * (.1 + .9 * w) });
    if (a15 > 0 && mrg < 1 && w > .03) band(g, X0, lerp(rowY(p) - h / 2, ys, mrg), Wd, h, a.V[p], P.mV, { alpha: .7 * w * (1 - mrg) });   // each row's share going into the sum
  }
  // the sum, divided by Z
  const o = ease(a15 * 1.6 - .5), W = GX1 - GX0, hx = GX0 + W * a.h / 8, y8 = rowY(N + 3) + 12, fly = easeOut(clamp01(a16 * 1.6));
  bracket(g, X0, X0 + Wd, yb, L.ink, clamp01(a15 * 2));
  if (o > 0) {
    band(g, lerp(X0, hx, fly), lerp(ys, y8, fly), lerp(Wd, W / 8, fly), lerp(16, 18, fly), a.out, P.mO, { t: easeOut(o), alpha: 1 - clamp01(fly * 4 - 3) });
    T(g, `÷ ${num(a.Z)}`, X0 + Wd + 10, ys + 13, { size: 14, color: L.ink2, alpha: o * (1 - fly) });
  }
  // every head's 36 numbers, side by side on one wire
  if (a16 > 0) {
    const on = ease(a16 * 1.4 - .3);
    band(g, GX0, y8, W, 18, a.att288, P.m8 || (P.m8 = maxAbs(a.att288)), { t: easeOut(a16 * 1.5) });
    bracket(g, hx, hx + W / 8, y8 + 24, L.ember, on * 1.5); T(g, H(a), hx + W / 16, y8 + 48, { size: 14, color: L.ember, align: 'center', alpha: on });
    T(g, '8 × 36 = 288', GX1, y8 + 48, { size: 14, color: L.ink2, align: 'right', alpha: on });
  }
}

// ---- the same numbers on the real build: the rows lined up with layer 3's grid, then the whole grid, then v3
// lights over the (ghosted) machines, in the page's two colours: what is stored is blue, what this token computes is ember
const EM = [194, 80, 29], BL = [43, 91, 152], LIT = { mem: BL, amber: EM, exp: BL };
function build(g, S, a) {
  const e17 = S.e(17), e18 = S.e(18), e19 = S.e(19);
  if (!LAY) { T(g, 'loading the build…', 300, 380, { size: 13, color: L.muted, align: 'center', alpha: e17 }); return; }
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
  const V3 = S.data.V3, s19 = 540 / V3[2], R19 = [30, 380 - V3[3] * s19 / 2, 540, V3[3] * s19],   // (in the middle of the scene's height, level with its caption)
   v19 = [V3[0] + V3[2] / 2, V3[1] + V3[3] / 2];
  const R = R17.map((v, i) => lerp(lerp(v, R18[i], e18), R19[i], e19));
  const ls = lerp(lerp(Math.log(s17), Math.log(s18), e18), Math.log(s19), e19), s = Math.exp(ls);
  // pan so the zoom feels anchored: interpolate the centre in screen space
  const cx = lerp(lerp(v17[0], v18[0], e18), v19[0], e19), cy = lerp(lerp(v17[1], v18[1], e18), v19[1], e19);
  const X = (wx) => R[0] + R[2] / 2 + (wx - cx) * s, Y = (wy) => R[1] + R[3] / 2 + (wy - cy) * s;
  g.save(); g.globalAlpha *= e17;
  g.beginPath(); g.roundRect ? g.roundRect(R[0], R[1], R[2], R[3], 3) : g.rect(R[0], R[1], R[2], R[3]); g.fillStyle = '#ffffff'; g.fill(); g.clip();
  g.save(); g.translate(R[0] + R[2] / 2, R[1] + R[3] / 2); g.scale(s, s); g.translate(-cx, -cy);
  world.draw(g, cx, cy, s * S.vk, R[2] * S.vk, R[3] * S.vk, S.dpr);
  // a white wash turns the machines into a faint ground, so the lights are what reads
  g.fillStyle = `rgba(255,255,255,${.8 + .06 * e18 * (1 - e19)})`; g.fillRect(cx - R[2] / s, cy - R[3] / s, 2 * R[2] / s, 2 * R[3] / s);
  // light this layer's attention with the scene's own numbers
  const m = (arr) => maxAbs(arr), mq = m(a.q288), mk = m(a.k288), mv = m(a.v288), wmax = a.attnAll.map((r) => Math.max(...r));
  const x0 = cx - R[2] / 2 / s - 2, x1 = cx + R[2] / 2 / s + 2, y0 = cy - R[3] / 2 / s - 2, y1 = cy + R[3] / 2 / s + 2;
  for (const i of AT.idx) {
    const x = LAY.x[i], y = LAY.y[i]; if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const r = LAY.role[LAY.g[i]], ai = LAY.a[i], bi = LAY.b[i]; let c = null, al = 0;
    if (r === 'kcell' || r === 'vcell' || r === 'kvwrite') { if (ai <= a.pos) { c = LIT.mem; al = .34; } }
    else if (r === 'score' || r === 'wval') { if (ai <= a.pos) { c = LIT.amber; al = .14 + .82 * Math.pow(a.attnAll[bi][ai] / wmax[bi], .7); } }
    else if (r === 'q' || r === 'k' || r === 'v') { const v = (r === 'q' ? a.q288 : r === 'k' ? a.k288 : a.v288)[ai], mm = r === 'q' ? mq : r === 'k' ? mk : mv; c = v < 0 ? BL : EM; al = .16 + .64 * Math.abs(v) / mm; }
    else if (r === 'exp') { let n = 0; for (const v of a.shAll[bi]) if (v > ai) n++; if (n) { c = LIT.exp; al = .2 + .7 * n / (a.pos + 1); } }
    else if (r === 'softmax') { c = LIT.exp; al = .45; }
    if (!c) continue;
    g.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${al})`;
    // one cell per machine, with the grid's slight corner once it is big enough to show
    const cw = LAY.w[i] - .16, ch = LAY.h[i] - .16;
    if (s * ch > 5 && g.roundRect) { g.beginPath(); g.roundRect(x - cw / 2, y - ch / 2, cw, ch, 2 / s); g.fill(); } else g.fillRect(x - cw / 2, y - ch / 2, cw, ch);
  }
  // all 8 layers' attention blocks, outlined
  if (e19 > 0) for (let l = 0; l < 8; l++) { const [ax0, ay0, ax1, ay1] = attention(LAY, l).box; g.strokeStyle = l === a.l ? `rgba(194,80,29,${e19})` : `rgba(138,138,138,${.7 * e19})`; g.lineWidth = 1.5 / s; g.beginPath(); g.roundRect ? g.roundRect(ax0, ay0, ax1 - ax0, ay1 - ay0, 3 / s) : g.rect(ax0, ay0, ax1 - ax0, ay1 - ay0); g.stroke(); }
  g.restore();
  // head 3's score column, outlined, while the rows line up
  const hx = X(HX[a.h]), on17 = e17 * (1 - e18);
  if (on17 > 0) {   // a thin ember outline on a white one, as on the photographs
    g.beginPath(); g.roundRect ? g.roundRect(hx - s * 1.08, Y(wy0) - s * .58, s * 2.16, s * (a.pos + 1.16), 3) : g.rect(hx - s * 1.08, Y(wy0) - s * .58, s * 2.16, s * (a.pos + 1.16));
    g.strokeStyle = `rgba(255,255,255,${.85 * on17})`; g.lineWidth = 3.5; g.stroke(); g.strokeStyle = `rgba(194,80,29,${on17})`; g.lineWidth = 1.5; g.stroke();
  }
  g.restore();
  // labels
  if (on17 > 0) {
    T(g, 'key cells', X(mid('kcell')), R17[1] - 9, { caps: true, color: L.blue, align: 'center', alpha: on17 });
    T(g, 'scores, one column per head', X(HX[0]) - s, R17[1] - 9, { caps: true, color: L.ember, alpha: on17 });
    HX.forEach((x, h) => { if (X(x) < R17[0] + R17[2]) T(g, String(h + 1), X(x), R17[1] + R17[3] + 17, { size: 13, color: h === a.h ? L.ember : L.muted, align: 'center', alpha: on17 }); });
  }
  const on18 = e18 * (1 - e19);
  if (on18 > 0) {
    const cols = [['q k v', (mid('q') + mid('v')) / 2], ['key cells', mid('kcell')], ['scores', mid('score')], ['value cells', mid('vcell')], ['weighted v', mid('wval')], ['softmax', mid('exp')]];
    cols.forEach(([t, wx]) => T(g, t, X(wx), R[1] - 9, { caps: true, color: L.ink2, align: 'center', alpha: on18 }));
    T(g, `rows ${a.pos + 1} to 255 continue below, empty`, R[0] + R[2] - 10, R[1] + R[3] - 10, { size: 12, color: L.muted, align: 'right', alpha: on18 });
  }
  if (e19 > 0) for (let l = 0; l < 8; l++) { const [ax0, ay0, ax1] = attention(LAY, l).box; T(g, `L${l + 1}`, X((ax0 + ax1) / 2), Y(ay0) - 7, { caps: true, color: l === a.l ? L.ember : L.muted, align: 'center', alpha: e19 }); }
}
