// Attention, built the way v3 builds it (drawn in the diagram language up to the build views), with the real numbers of one head (layer 3, head 3 by default) at the step
// where v3 reads ">": q, k, v; the KV cache rows, this token's k and v carried into their row on the write pulse; all
// scores in one tick; masking; the max; the shift; the 47-decider exp staircase; Z; the weights; the weighted values;
// the 8 heads; the output projection, added back into x; then the real grid and softmax bank.
// One continuous build: each step starts from the picture the step before it left.
import { maxAbs, stag, ease, easeOut, lerp, clamp01, num, K, fsize, SERIF, P as L, LX, GX0, GX1, T, Tsub, cell, band, bracket, hair, tone } from '../kit.mjs';
import { createWorld } from '../world.mjs';
import { loadLayout, attention, whenNear } from '../layout.mjs';
let world = null, LAY = null, KICK = () => {};
// the build's layout (1.7 MB) and its map: fetched once a build view is near, or about to be drawn
function want() { if (!want.on) { want.on = 1; world = world || createWorld(KICK); loadLayout().then((x) => { LAY = x; KICK(); }); } }

const BIG = 1 << 20;     // (q·k + 2^28) >> 8 = q·k/256 + 2^20; scores are shown without the 2^20
let A = null, P = null;  // data, and what is derived from it
function prep(a) {
  if (A === a) return; A = a;
  const N = a.tokens.length, sc = a.s.map((v) => v - BIG), mx = a.s.indexOf(a.mx);
  const rh = Math.min(26, 430 / (N + 4)), y0 = 172;
  let im = 0; a.x.forEach((v, i) => { if (Math.abs(v) > Math.abs(a.x[im])) im = i; });
  P = {
    N, sc, mx, rh, y0, rowY: (p) => y0 + p * rh + rh / 2, bottom: y0 + (N + 3) * rh,
    lab: a.tokens.map((t) => (t === ' ' ? '␣' : t)),
    mK: maxAbs(a.K.flat().concat(a.q)), mV: maxAbs(a.V.flat()), mO: maxAbs(a.out), mx288: maxAbs(a.x), mQ: maxAbs(a.q), m288: [a.q288, a.k288, a.v288].map(maxAbs),
    scMin: Math.min(...sc), scMax: Math.max(...sc), wMax: Math.max(...a.weights), eMax: Math.max(...a.e),
    // the staircase's labels: the tokens of the heavier rows, one label per point (rows with the same e share it)
    dot: a.e.map((e, p) => (a.weights[p] > .07 && a.e.findIndex((f, q) => f === e && a.weights[q] > .07) === p ? a.tokens.filter((t, q) => a.e[q] === e && a.weights[q] > .07).map((t) => (t === ' ' ? '␣' : t)).join(' ') : '')),
    l0: Math.max(0, Math.min(a.d - 8, im - 3)), m8: maxAbs(a.att288), mP: maxAbs(a.proj), mX1: maxAbs(a.x.concat(a.x1)),
  };
}
const H = (a) => `head ${a.h + 1}`;
// "W" with an index, then the rest, centred on cx (measured, so it holds together when phones enlarge the text)
function wsub(g, sub, rest, cx, y, o) {
  g.save(); g.font = `400 ${fsize(14)}px ${SERIF}`; const w1 = g.measureText('W').width, w3 = g.measureText(rest).width;
  g.font = `400 ${fsize(14) * .66}px ${SERIF}`; const w2 = g.measureText(sub).width; g.restore();
  const x0 = cx - (w1 + w2 + 1 + w3) / 2; Tsub(g, 'W', sub, x0, y, { size: 14, ...o }); T(g, rest, x0 + w1 + w2 + 1, y, { size: 14, ...o });
}

export default {
  box: [92, 668],
  steps: [
    { t: 'x: the residual stream, 288 numbers', c: 'ink' },
    { t: 'three matrix products: q, k, v', c: 'ink' },
    { t: 'one head: 36 of the 288', c: 'ink' },
    { t: 'the KV cache: a key and a value cell per position', c: 'ink' },
    { t: 'the write pulse stores this token’s k and v', c: 'ink', dur: 1.4 },
    { t: 'positions not written yet', c: 'ink' },
    { t: 'the same q reaches every row', c: 'ink', dur: 1.2 },
    { t: 'q · k: one combinator per row, all in one tick', c: 'ink', dur: .9 },
    { t: 'a decider drops the unwritten rows', c: 'ink' },
    { t: 'a selector finds the max', c: 'ink' },
    { t: 'shift: the max lands on 2,048', c: 'ink' },
    { t: '47 deciders draw eˣ as a staircase', c: 'ink', dur: 1.1 },
    { t: 'Z = Σ e', c: 'ink' },
    { t: 'weights = e / Z', c: 'ink' },
    { t: 'each value × its e, summed on one wire, ÷ Z', c: 'ink', dur: 1.6 },
    { t: '8 heads side by side: 288 numbers', c: 'ink', dur: 1 },
    { t: 'the output projection, added back into x', c: 'ink', dur: 1.6 },
    { t: 'the same rows, in layer 3 of the build', c: 'ink', dur: .8 },
    { t: 'layer 3’s attention: 256 rows, 16 written', c: 'ink', dur: 1 },
    { t: 'the attention blocks of all 8 layers', c: 'ink', dur: 1 },
  ],
  init(env) { KICK = env.kick; whenNear('.walk-step[data-vis="attn"], [data-items*=\'"attn"\']', want); },   // (the build views are stops in the game)
  draw(g, S) {
    prep(S.data.attn);
    const a = S.data.attn;
    if (S.a(15) > 0 || S.a(17) > 0) want();
    const pa = 1 - ease(clamp01(S.a(3) * 2.5));   // (cleared before the cache builds in its place)
    if (pa > 0) { g.save(); g.globalAlpha = pa; partQKV(g, S, a); g.restore(); }
    const rows = S.e(3) * (1 - S.e(18));
    if (rows > 0) { g.save(); g.globalAlpha = rows; partRows(g, S, a); g.restore(); }
    if (S.a(2) > 0) carried(g, S, a);
    if (S.e(17) > 0) build(g, S, a);
  },
};

// ---- q, k, v from the residual stream, and one head's 36 numbers lifted out of each (the cells: carried())
const QKV = [['q', 'q288', L.blue], ['k', 'k288', L.ember], ['v', 'v288', L.ink]];
const KX = GX0, KW = 150, SX = 236, VX = 400, VW = 140, BX = GX0;   // the cache's key and value columns, the scores
function partQKV(g, S, a) {
  const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2), h0 = a.h * a.dh, W = GX1 - GX0, sx = GX0 + W * h0 / a.d, sw = W * a.dh / a.d;
  T(g, `layer ${a.l + 1}`, GX1, 108, { caps: true, color: L.muted, align: 'right', alpha: ease(a0 * 2) });
  T(g, 'x', LX, 118 + 15, { size: 15, alpha: ease(a0 * 2) });
  band(g, GX0, 118, W, 20, a.x, P.mx288, { t: easeOut(a0 * 1.3) });
  // a lens on 8 of its numbers (Q.8: 256 is 1.0), around its largest
  const ln = ease(clamp01(a0 * 2 - 1)) * (1 - ease(clamp01(a1 / .35))), cw = 56, lx = 300 - 4 * cw, ly = 156, mL = maxAbs(a.x.slice(P.l0, P.l0 + 8)) * 1.6;
  if (ln > 0) {
    hair(g, GX0 + W * P.l0 / a.d, 141, lx, ly - 3, L.faint, 1, ln); hair(g, GX0 + W * (P.l0 + 8) / a.d, 141, lx + 8 * cw - 4, ly - 3, L.faint, 1, ln);
    for (let j = 0; j < 8; j++) cell(g, lx + j * cw, ly, cw - 4, 22, tone(a.x[P.l0 + j], mL, .12), { alpha: ln, label: num(a.x[P.l0 + j]), size: 12 });
    T(g, `x${P.l0 + 1}…`, lx - 8, ly + 15, { size: 10, color: L.muted, align: 'right', alpha: ln });
  }
  QKV.forEach(([nm, key, hue], i) => {
    const s = stag(a1, i, 3, .55), y = 198 + i * 60, vals = a[key]; if (s <= 0) return;
    // from x after RMSNorm, as the MLP's n and the head's norm(x)
    wsub(g, nm, ' · norm(x)', 300, y - 9, { color: L.ink2, alpha: ease(s * 2) });
    T(g, nm, LX, y + 15, { size: 15, color: hue, alpha: ease(s * 2) });
    if (s < 1) band(g, GX0, lerp(118, y, easeOut(s)), W, 20, a.x, P.mx288, { alpha: .5 * (1 - s) });   // x arriving
    band(g, GX0, y, W, 20, vals, P.m288[i], { t: easeOut(clamp01(s * 1.6 - .4)) });
    bracket(g, sx, sx + sw, y + 24, hue, ease(a2 * 2));
  });
  T(g, '8 × 36 = 288', 300, 406, { size: 14, color: L.ink2, align: 'center', alpha: ease(a2 * 2 - .6) });
}

// ---- this head's q, k and v as 36 cells each: lifted out of the 288 (step 2); then q goes up to wait above the cache
// and k and v down below it (3); on the write pulse k and v fly into the ">" row (4), whose band takes over from them
function carried(g, S, a) {
  const { N, rowY, rh } = P, a2 = S.a(2), e3 = S.e(3), a4 = S.a(4), W = GX1 - GX0, h0 = a.h * a.dh, sx = GX0 + W * h0 / a.d, sw = W * a.dh / a.d, pt = W / a.dh;
  const hh = rh * .7, yr = rowY(N - 1) - hh / 2, kS = rowY(N - 1) + rh / 2 + 10, gone = 1 - S.e(17);
  QKV.forEach(([nm, , hue], i) => {
    const z = stag(a2, i, 3, .6), y = 198 + i * 60, ys = 424 + i * 44, row = i === 0 ? a.q : i === 1 ? a.K[a.pos] : a.V[a.pos], m = [P.mQ, P.mK, P.mV][i];
    if (z <= 0) return;
    const land = i ? clamp01((a4 - .82) / .14) : 0, al = (i ? 1 - land : 1 - S.e(10)) * gone; if (al <= 0) return;
    // where it waits after step 3: q above the keys (the query that will pass down them), k and v under the cache
    const dy = i ? kS + (i - 1) * 26 : 112, dw = i ? pt : KW / a.dh, dh = i ? 20 : 16;
    let ly = ys + 16;
    row.forEach((v, j) => {
      const mv = easeOut(stag(z, j, a.dh, .5)), m3 = ease(clamp01(e3 * 1.25 - (i ? j / a.dh * .25 : 0)));
      let x = lerp(sx + j * sw / a.dh, GX0 + j * pt, mv), yy = lerp(y, ys, mv), w = lerp(sw / a.dh, pt - 2, mv), h = lerp(20, 22, mv);
      x = lerp(x, (i ? GX0 : KX) + j * dw, m3); yy = lerp(yy, dy, m3); w = lerp(w, i ? pt - 2 : dw + .5, m3); h = lerp(h, dh, m3);
      if (i) {   // the write pulse: into the row, cell after cell as the pulse passes
        const m4 = easeOut(clamp01((a4 - .1 - j / a.dh * .3) / .42)), X0 = i === 1 ? KX : VX, cw = (i === 1 ? KW : VW) / a.dh;
        x = lerp(x, X0 + j * cw, m4); yy = lerp(yy, yr, m4); w = lerp(w, cw + .5, m4); h = lerp(h, hh, m4);
      }
      cell(g, x, yy, w, h, tone(v, m, .1), { alpha: al * clamp01(z * 6), r: Math.max(0, 2 * mv * (1 - m3 * (i ? 0 : 1))) });
      if (j === 0) ly = yy + h / 2 + 5;
    });
    const la = al * ease(z * 2) * (i ? 1 - clamp01(a4 * 4) : 1);
    Tsub(g, nm, a.h + 1, LX, ly, { size: 15, color: hue, alpha: la });
  });
}

// a key or value cell: two deciders at the end of its row, one letting the value in while the write pulse is on, the
// other feeding its own output back to hold it
function deciders(g, x, y, s, write, hold, al) {
  if (al <= 0) return;
  const x2 = x + s + 4, sq = (x0, lit, c) => { cell(g, x0, y - s / 2, s, s, L.grey, { alpha: al, r: 2 }); if (lit > 0) cell(g, x0, y - s / 2, s, s, c, { alpha: al * lit, r: 2 }); };
  sq(x, write, L.blue); sq(x2, hold, L.faint);
  // the hold decider's loop: its output back into its own input
  g.save(); g.globalAlpha *= al * (.4 + .6 * hold); g.strokeStyle = L.ink2; g.lineWidth = 1; g.beginPath();
  g.moveTo(x2 + s - 2, y - s / 2); g.bezierCurveTo(x2 + s + 2, y - s * 1.3, x2 - 2, y - s * 1.3, x2 + 2, y - s / 2); g.stroke(); g.restore();
}

// ---- the cache rows; scores; softmax; weighted values (one row per position)
function partRows(g, S, a) {
  const { N, rh, y0, rowY, lab } = P, h = rh * .7;
  const e7 = S.e(7), e10 = S.e(10), e13 = S.e(13), e14 = S.e(14), e17 = S.e(17);
  const kvA = 1 - e10, vA = kvA * (1 - S.e(6) * .6) * (1 - e7);   // key and value columns, until the softmax takes the space
  T(g, 'k', KX + KW / 2, y0 - 12, { size: 14, color: L.ink2, align: 'center', alpha: S.e(3) * kvA });
  T(g, 'v', VX + VW / 2, y0 - 12, { size: 14, color: L.ink2, align: 'center', alpha: S.e(3) * vA });
  // rows (the tokens on the left, in the tokens' ember)
  for (let p = 0; p < N; p++) {
    const y = rowY(p), cur = p === N - 1, s = cur ? 1 : stag(clamp01((S.a(3) - .3) / .7), p, N - 1, .35);
    if (s <= 0) continue;
    T(g, lab[p], 44, y + (lab[p] === '␣' ? 1 : 4.5), { size: 13, color: lab[p] === '␣' ? L.muted : L.ember, align: 'center', alpha: ease(s * 2) });
    if (kvA <= 0) continue;
    if (cur) {   // this token's row: written by the pulse (the cells fly in, carried()); its band once they have landed
      const on = clamp01((S.a(4) - .82) / .14);
      band(g, KX, y - h / 2, KW, h, a.K[p], P.mK, { alpha: kvA * on }); band(g, VX, y - h / 2, VW, h, a.V[p], P.mV, { alpha: vA * on });
      cell(g, KX, y - h / 2, KW, h, L.pale, { alpha: kvA * (1 - on) * ease(S.a(3) * 2 - 1) }); cell(g, VX, y - h / 2, VW, h, L.pale, { alpha: vA * (1 - on) * ease(S.a(3) * 2 - 1) });
      const a4 = S.a(4), wr = a4 > 0 && a4 < .9 ? 1 : 0, hd = clamp01((a4 - .82) / .15), da = kvA * (1 - e7) * ease(S.a(3) * 2 - 1), ds = Math.min(12, rh * .62);
      deciders(g, KX + KW + 6, y, ds, wr, hd, da); deciders(g, VX + VW + 6, y, ds, wr, hd, vA * ease(S.a(3) * 2 - 1));
      T(g, 'write · hold', KX + KW + 6, y + rh / 2 + fsize(10.5), { caps: true, color: L.ink2, alpha: da * (1 - S.e(5)) });   // (under its two deciders)
      if (a4 > 0 && a4 < .85) { const wx = lerp(30, GX1, easeOut(a4 / .8)); hair(g, wx, y - rh / 2 + 1, wx, y + rh / 2 - 1, L.blue, 1, kvA, 2); }   // the write pulse
      continue;
    }
    band(g, KX, y - h / 2, KW, h, a.K[p], P.mK, { alpha: kvA * ease(s) });
    band(g, VX, y - h / 2, VW, h, a.V[p], P.mV, { alpha: vA * ease(s) });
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
  T(g, `… ${a.T - 1}`, 44, rowY(N + 3) + 4, { size: 10, color: L.muted, align: 'center', alpha: ease(a5) * (1 - e8 * .5) * (1 - e17) });

  // one copy of the query (waiting above the keys since step 3) passes down every row
  const a6 = S.a(6), sc = clamp01((a6 - .1) / .75);
  if (sc > 0 && sc < 1) band(g, KX, lerp(112, rowY(N - 1) - h / 2, ease(sc)), KW, h, a.q, P.mQ, { alpha: .6 * Math.sin(Math.PI * Math.min(1, sc * 1.1)) * kvA });

  // scores: one combinator per row, all in the same tick; then shifted; then weights
  const a7 = S.a(7), e9 = S.e(9);
  if (a7 > 0) {
    const bx = lerp(SX, BX, e10), grow = easeOut(a7 * 1.3);
    // the raw scores are signed: bars from a zero line, left and ember for negative (here all of them), its value right of
    // the line. The shift makes them all positive (blue); the max, the winner, is blue throughout
    const neg = Math.max(0, -P.scMin), pos = Math.max(0, P.scMax), k = 240 / Math.max(1, neg + pos), Z0 = SX + neg * k;
    const zA = clamp01(1 - e10 * 2);   // (gone before the staircase's axes come in)
    hair(g, Z0, y0 - 4, Z0, rowY(N - 1) + rh / 2, L.ink, ease(a7 * 2), zA);
    T(g, '0', Z0, rowY(N - 1) + rh / 2 + 14, { size: 10, color: L.muted, align: 'center', alpha: ease(a7 * 2) * zA });
    for (let p = 0; p < N; p++) {
      const y = rowY(p), v = P.sc[p], w0 = Math.max(2, Math.abs(v) * k), x0 = v < 0 ? Z0 - w0 * grow : Z0;
      const w1 = 4 + 100 * a.sh[p] / 2048, w2 = 4 + 100 * a.weights[p] / P.wMax;
      const w = e13 > 0 ? lerp(w1, w2, e13) * grow : lerp(w0, w1, e10) * grow, x = lerp(x0, bx, e10), hot = p === P.mx ? e9 : 0;
      const dim = 1 - e14 * .35, negA = v < 0 ? 1 - e10 : 0;
      if (negA > 0) cell(g, x, y - h / 2, w, h, L.ember1, { alpha: dim * negA });
      if (negA < 1) cell(g, x, y - h / 2, w, h, L.blue1, { alpha: dim * (1 - negA) });
      if (hot > 0) cell(g, x, y - h / 2, w, h, L.blue, { alpha: hot * dim });
      const label = e13 > .5 ? `${(a.weights[p] * 100).toFixed(0)}%` : e10 > .5 ? num(a.sh[p]) : num(v);
      const flip = e13 > 0 ? 1 - Math.abs(e13 * 2 - 1) : e10 > 0 ? 1 - Math.abs(e10 * 2 - 1) : 0;   // the number changes while it is faded
      T(g, label, e10 > .5 ? x + w + 6 : (v < 0 ? Z0 : Z0 + w) + 6, y + 4.5, { size: 12, color: hot > .5 ? L.blue : L.ink2, alpha: ease(a7 * 2 - .6) * (1 - flip) });
    }
    const hd = e13 > .5 ? 'e ÷ Z' : e10 > .5 ? 's − max + 2,048' : 'q · k ≫ 8';
    T(g, hd, bx, y0 - 12, { size: 14, color: L.ink2, alpha: ease(a7 * 2) * (1 - (e13 > 0 ? 1 - Math.abs(e13 * 2 - 1) : e10 > 0 ? 1 - Math.abs(e10 * 2 - 1) : 0)) });
    T(g, 'max', Z0 + pos * k + 56, rowY(P.mx) + 4, { caps: true, color: L.blue, alpha: e9 * (1 - e10) });
  }
  if (e10 > 0) staircase(g, S, a);
  if (e14 > 0) { g.save(); g.globalAlpha *= 1 - e17; values(g, S, a); g.restore(); }
}

// ---- the exp staircase, its 47 deciders, each row's reading off it, and Z
function staircase(g, S, a) {
  const { N, rowY } = P, a11 = S.a(11), e13 = S.e(13), fade = 1 - S.e(14), al = S.e(10) * fade;
  const X0 = 338, X1 = GX1, Y0 = 516, Y1 = 200, X = (v) => X0 + (X1 - X0) * v / 2100, Y = (v) => Y0 - (Y0 - Y1) * v / 1024;
  hair(g, X0, Y0, X1, Y0, L.ink, 1, al); hair(g, X0, Y(1024), X1, Y(1024), L.rule, 1, al);
  [1024, 2048].forEach((v) => T(g, num(v), X(v), Y0 + 36, { size: 10, color: L.muted, align: 'center', alpha: al }));
  T(g, '1,024', X0 + 2, Y(1024) - 5, { size: 10, color: L.muted, alpha: al });
  const th = a.EXP.th.map((t, i) => [t, a.EXP.delta[i]]).sort((p, q) => p[0] - q[0]);
  // the staircase, drawn left to right; under each step, the decider that adds it (a block on the axis)
  const pts = [[X(0), Y(a.EXP.base)]]; let e = a.EXP.base;
  for (const [t, d] of th) { pts.push([X(t), Y(e)]); e += d; pts.push([X(t), Y(e)]); }
  pts.push([X(2100), Y(e)]);
  const tt = easeOut(clamp01(a11 * 1.6)), reach = X0 + (X1 - X0) * tt;
  th.forEach(([t]) => { const x = X(t); if (x <= reach) cell(g, x - 1.5, Y0 + 4, 3, 14, L.ember, { alpha: al * .75, r: .8 }); else if (a11 > 0) cell(g, x - 1.5, Y0 + 4, 3, 14, L.grey, { alpha: al, r: .8 }); });
  const db = clamp01(a11 * 2.5 - 1.5);
  T(g, `${th.length} deciders, one per step`, X1, Y0 + 52, { size: 12, color: L.ember, align: 'right', alpha: al * db });
  if (tt > 0) { g.save(); g.globalAlpha *= fade; g.beginPath(); g.rect(X0, Y1 - 10, (X1 - X0) * tt, Y0 - Y1 + 10); g.clip(); g.strokeStyle = L.ember; g.lineWidth = 1.4; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.restore(); }
  T(g, 'eˣ', X0 + 6, Y1 + 22, { size: 15, color: L.ember, alpha: ease(a11 * 2) * fade });
  // each row reads its e off the staircase
  const ex = 304;
  T(g, 'e', ex, P.y0 - 12, { size: 14, color: L.ink2, align: 'right', alpha: ease(a11 * 2) * fade });
  for (let p = 0; p < N; p++) {
    const s = clamp01((a11 * 1.6 - .5) * 1.4 - (p / N) * .4); if (s <= 0) continue;
    const px = X(a.sh[p]), py = Y(a.e[p]);
    hair(g, px, Y0, px, py, L.ember1, 1, s * fade * .7);
    cell(g, px - 2.5, py - 2.5, 5, 5, L.ember, { alpha: s * fade, r: 1.5 });
    if (a.weights[p] > .07 && P.dot[p]) T(g, P.dot[p], px - 7, py - 4, { size: 11, color: L.ember, align: 'right', alpha: s * fade });
    T(g, num(a.e[p]), ex, rowY(p) + 4.5, { size: 12, color: L.ember, align: 'right', alpha: s * (1 - e13 * .4) * fade });
  }
  // Z: the column, added up
  const z = clamp01(S.a(12) * 1.5), yb = rowY(N - 1) + P.rh * .5 + 2;
  bracket(g, ex - 44, ex + 2, yb, L.ember, z, fade); T(g, `Z = ${num(a.Z)}`, ex - 21, yb + 24, { size: 14, color: L.ember, align: 'center', alpha: clamp01(z * 2 - 1) * fade });
}

// ---- weighted values and their sum divided by Z (14); then, in the space the weighted rows leave, the 8 heads side by
// side (15) and the output projection, added back into x (16). The weights, their percentages and "÷ Z" stay to the end
const RX = 236, RW = GX1 - RX;   // the right-hand panel: the weighted rows, then the heads and the add
function values(g, S, a) {
  const { N, rowY, rh } = P, a14 = S.a(14), a15 = S.a(15), X0 = RX, Wd = 210, h = rh * .7;
  const gone = ease(clamp01(a15 / .3));
  T(g, 'v × e', X0 + Wd / 2, P.y0 - 12, { size: 14, color: L.ink2, align: 'center', alpha: ease(a14 * 3) * (1 - gone) });
  const rin = clamp01(a14 / .5), yb = rowY(N - 1) + rh * .5 + 2, ys = yb + 14, mrg = easeOut(clamp01((a14 - .45) / .3)), o = ease(clamp01((a14 - .72) / .28));
  for (let p = 0; p < N; p++) {
    const s = stag(rin, p, N, .4) * (1 - gone), w = a.weights[p] / P.wMax; if (s <= 0) continue;
    band(g, X0, rowY(p) - h / 2, Wd, h, a.V[p], P.mV, { alpha: s * (.1 + .9 * w) });
    if (mrg > 0 && mrg < 1 && w > .03) band(g, X0, lerp(rowY(p) - h / 2, ys, mrg), Wd, h, a.V[p], P.mV, { alpha: .7 * w * (1 - mrg) });   // each row's share going into the sum
  }
  // the sum, divided by Z: this head's 36 numbers
  bracket(g, X0, X0 + Wd, yb, L.ink, clamp01((a14 - .4) * 3), 1 - gone);
  band(g, X0, ys, Wd, 16, a.out, P.mO, { t: easeOut(o) });
  T(g, `÷ ${num(a.Z)}`, X0 + Wd + 10, ys + 13, { size: 14, color: L.ink2, alpha: o });
  // a copy flies up into its head's place on the 288 wire, among the other heads' 36 each
  const y8 = P.y0 + 34, hw = RW / 8, hx = RX + hw * a.h, fly = easeOut(clamp01((a15 - .2) / .5));
  if (a15 > 0) {
    T(g, '8 heads × 36 = 288', RX, y8 - 10, { size: 14, color: L.ink2, alpha: ease(clamp01((a15 - .15) * 4)) });
    band(g, RX, y8, RW, 16, a.att288, P.m8, { t: easeOut(clamp01((a15 - .15) / .5)) });
    if (a15 > .2 && fly < 1) band(g, lerp(X0, hx, fly), lerp(ys, y8, fly), lerp(Wd, hw, fly), 16, a.out, P.mO, {});
    const on = ease(clamp01((a15 - .6) / .3));
    bracket(g, hx, hx + hw, y8 + 21, L.blue, on * 1.5); T(g, H(a), hx + hw / 2, y8 + 44, { size: 14, color: L.blue, align: 'center', alpha: on });
  }
  if (S.a(16) > 0) projection(g, S, a, y8);
}

// the 8 heads through one more matrix product (288 neurons), and the result added back into x: x is copied onto the
// wire and the projection lands on the same wire, which adds them
function projection(g, S, a, y8) {
  const a16 = S.a(16), yp = y8 + 96, yx = yp + 58, cx = RX + RW / 2;
  const p0 = ease(clamp01(a16 / .3)), xin = ease(clamp01((a16 - .25) / .2)), drop = ease(clamp01((a16 - .48) / .3)), res = clamp01((a16 - .8) / .2);
  wsub(g, 'o', ' · heads: 288 neurons', cx, yp - 10, { color: L.ink2, alpha: p0 });
  if (p0 < 1) band(g, RX, lerp(y8, yp, p0), RW, 16, a.att288, P.m8, { alpha: .6 * (1 - p0) });   // the heads, passing through
  band(g, RX, yp, RW, 16, a.proj, P.mP, { alpha: p0 });
  T(g, 'x', RX - 10, yx + 13, { size: 15, align: 'right', alpha: xin });
  band(g, RX, yx, RW, 16, drop >= 1 ? a.x1 : a.x, P.mX1, { alpha: xin });
  if (drop > 0 && drop < 1) band(g, RX, lerp(yp, yx, drop), RW, 16, a.proj, P.mP, { alpha: .85 });
  const glow = drop >= 1 ? 1 - res : 0;
  if (glow > 0) cell(g, RX - 4, yx - 4, RW + 8, 24, L.blue1, { alpha: glow * .5, r: 3 });
  bracket(g, RX, GX1, yx + 22, L.ink, res * 1.5);
  T(g, 'x + attention:', cx, yx + 44, { size: 14, align: 'center', alpha: res });
  T(g, 'on to the MLP', cx, yx + 44 + fsize(14) * 1.25, { size: 14, align: 'center', alpha: res });
}

// ---- the same numbers on the real build: the rows lined up with layer 3's grid, then the whole grid, then v3
// lights over the (ghosted) machines, in the page's two colours: what is stored is ember, what this token computes is blue
const BL = [36, 86, 164], EM = [194, 80, 29], LIT = { mem: EM, amber: BL, exp: EM };
// labels over columns: each on the first of two lines where it does not run into the one before it
function headers(g, cols, y, alpha) {
  g.save(); g.font = `400 ${fsize(10.5)}px ${SERIF}`; if ('letterSpacing' in g) g.letterSpacing = '0.08em';
  const ends = [-1e9, -1e9];
  for (const [t, x] of cols.sort((p, q) => p[1] - q[1])) {
    const w = g.measureText(t.toUpperCase()).width, xx = Math.min(x, 596 - w / 2), l = xx - w / 2, line = l > ends[0] + 8 ? 0 : 1;   // (a name near the edge moves in to fit)
    ends[line] = xx + w / 2;
    T(g, t, xx, y - line * 13, { caps: true, color: L.ink2, align: 'center', alpha });
  }
  g.restore();
}
function build(g, S, a) {
  const e17 = S.e(17), e18 = S.e(18), e19 = S.e(19);
  if (!LAY || !world) { T(g, 'loading the build…', 300, 380, { size: 13, color: L.muted, align: 'center', alpha: e17 }); return; }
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
  // the whole grid, as wide as the panel (its 256 rows run on below the frame; two lines of column names above it)
  const R18 = [30, 122, 540, 518], s18 = R18[2] / (bx1 - bx0 + 6), v18 = [(bx0 + bx1) / 2, by0 - 3 + R18[3] / 2 / s18];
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
    else if (r === 'q' || r === 'k' || r === 'v') { const v = (r === 'q' ? a.q288 : r === 'k' ? a.k288 : a.v288)[ai], mm = r === 'q' ? mq : r === 'k' ? mk : mv; c = v < 0 ? EM : BL; al = .16 + .64 * Math.abs(v) / mm; }
    else if (r === 'exp') { let n = 0; for (const v of a.shAll[bi]) if (v > ai) n++; if (n) { c = LIT.exp; al = .2 + .7 * n / (a.pos + 1); } }
    else if (r === 'softmax') { c = LIT.exp; al = .45; }
    if (!c) continue;
    g.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${al})`;
    // one cell per machine, with the grid's slight corner once it is big enough to show
    const cw = LAY.w[i] - .16, ch = LAY.h[i] - .16;
    if (s * ch > 5 && g.roundRect) { g.beginPath(); g.roundRect(x - cw / 2, y - ch / 2, cw, ch, 2 / s); g.fill(); } else g.fillRect(x - cw / 2, y - ch / 2, cw, ch);
  }
  // all 8 layers' attention blocks, outlined
  if (e19 > 0) for (let l = 0; l < 8; l++) { const [ax0, ay0, ax1, ay1] = attention(LAY, l).box; g.strokeStyle = l === a.l ? `rgba(36,86,164,${e19})` : `rgba(138,138,138,${.7 * e19})`; g.lineWidth = 1.5 / s; g.beginPath(); g.roundRect ? g.roundRect(ax0, ay0, ax1 - ax0, ay1 - ay0, 3 / s) : g.rect(ax0, ay0, ax1 - ax0, ay1 - ay0); g.stroke(); }
  g.restore();
  // head 3's score column, outlined, while the rows line up
  const hx = X(HX[a.h]), on17 = e17 * (1 - clamp01(e18 * 2));
  if (on17 > 0) {   // a thin blue outline on a white one, as on the photographs
    g.beginPath(); g.roundRect ? g.roundRect(hx - s * 1.08, Y(wy0) - s * .58, s * 2.16, s * (a.pos + 1.16), 3) : g.rect(hx - s * 1.08, Y(wy0) - s * .58, s * 2.16, s * (a.pos + 1.16));
    g.strokeStyle = `rgba(255,255,255,${.85 * on17})`; g.lineWidth = 3.5; g.stroke(); g.strokeStyle = `rgba(36,86,164,${on17})`; g.lineWidth = 1.5; g.stroke();
  }
  g.restore();
  // labels
  if (on17 > 0) {
    T(g, 'key cells', X(mid('kcell')), R17[1] - 9, { caps: true, color: L.ember, align: 'center', alpha: on17 });
    T(g, 'scores, one column per head', X(HX[0]) - s, R17[1] - 9, { caps: true, color: L.blue, alpha: on17 });
    HX.forEach((x, h) => { if (X(x) < R17[0] + R17[2]) T(g, String(h + 1), X(x), R17[1] + R17[3] + 17, { size: 13, color: h === a.h ? L.blue : L.muted, align: 'center', alpha: on17 }); });
  }
  const on18 = clamp01(e18 * 2 - 1) * (1 - clamp01(e19 * 2));
  if (on18 > 0) {
    headers(g, [['q k v', (mid('q') + mid('v')) / 2], ['key cells', mid('kcell')], ['scores', mid('score')], ['value cells', mid('vcell')], ['weighted v', mid('wval')], ['softmax', mid('exp')]].map(([t, wx]) => [t, X(wx)]), R[1] - 9, on18);
    T(g, `rows ${a.pos + 1} to 255 continue below, empty`, R[0] + R[2] - 10, R[1] + R[3] - 10, { size: 12, color: L.muted, align: 'right', alpha: on18 });
  }
  if (e19 > 0) for (let l = 0; l < 8; l++) { const [ax0, ay0, ax1] = attention(LAY, l).box; T(g, `L${l + 1}`, X((ax0 + ax1) / 2), Y(ay0) - 7, { caps: true, color: l === a.l ? L.blue : L.muted, align: 'center', alpha: e19 }); }
}
