// "Factorio is a computer made of numbered wires". A wire is a row of named numbers (and has room for 1,210 of them);
// a combinator set to each × each pairs the matching names of two wires, multiplies, and adds the products into one
// number; a layer is that neuron repeated down the page, every row reading the same x, and the results land side by
// side as a new vector. Then the same thing photographed in the game and in the build.
// The toy numbers (A, B, C) are the ones built in the game; the layer is real (assets/app/scenes.json: dot).
import { P, LX, GX0, GX1, T, Tsub, cell, band, bracket, hair, photo, tone, stag, ease, easeOut, lerp, clamp01, num, maxAbs } from '../kit.mjs';

const X = [3, -1, 2], Wt = [2, 4, 1], NAMES = 'ABCDEFG';
const CW = 62, CH = 34, PITCH = 68, NCOL = 7, GHOST = [.5, .32, .18, .08];   // the named cells, then empty slots fading out
const cx = (i) => GX0 + i * PITCH, mid = (i) => cx(i) + CW / 2, ROWR = cx(NCOL - 1) + CW;
const YX = 168, YW = 240, YP = 312, YB = YP + CH + 8, YR = YB + 28;           // x row, w row, products, bracket, result
const slotA = (i) => (i < 3 ? 1 : GHOST[i - 3]);

export default {
  box: [104, 612], live: true,
  steps: [
    { t: 'a wire carries named numbers', c: 'ink' },
    { t: 'room for 1,210 of them: a vector', c: 'ink' },
    { t: 'two wires into one combinator', c: 'ink' },
    { t: 'matching names multiply', c: 'ink' },
    { t: 'and the products add up', c: 'ink' },
    { t: 'the same circuit, in the game', c: 'ink', dur: .9 },
    { t: 'a layer: every row reads the same x', c: 'ink', dur: 1.5 },
    { t: 'the results land side by side', c: 'ink', dur: 1.1 },
    { t: 'one neuron in the build', c: 'ink', dur: .6 },
    { t: 'a block of them, in layer 1', c: 'ink', dur: .6 },
  ],
  init(env) { (window.requestIdleCallback || setTimeout)(() => ['toy_dot', 'v3_neuron', 'v3_neurons_block'].forEach((n) => env.img(n))); },   // the photographs, loaded ahead
  draw(g, S) {
    const n = 1 - S.e(6), has = hasPhoto(S);
    if (n > 0) {   // the single neuron; step 5 lifts it up to make room for the photograph
      const e5 = has ? S.e(5) : 0, s = lerp(1, .74, e5);
      g.save(); g.globalAlpha = n; g.translate(e5 * (300 - 307 * .74), lerp(64, 112 - 140 * .74, e5)); g.scale(s, s); neuron(g, S); g.restore();
      if (has && e5 > 0) {
        const sd = S.data.shots.toy_dot;
        photo(g, S.img('toy_dot'), sd.rect, sd.ann, 60, 322, 480, 280, { alpha: e5 * n, labels: clamp01(S.a(5) * 2 - 1), legend: false,
          colors: [P.ember, P.blue, P.ink, P.ink], names: ['x', 'w', 'each × each', 'N = 4'] });
      }
    }
    const L = S.e(6) * (1 - S.e(8));
    if (L > 0) { g.save(); g.globalAlpha = L; layer(g, S); g.restore(); }
    const d = S.data.shots, a8 = S.e(8) * (1 - S.e(9)), a9 = S.e(9);
    if (a8 > 0) photo(g, S.img('v3_neuron'), d.v3_neuron.rect, d.v3_neuron.ann, 30, 124, 540, 340, { alpha: a8, labels: clamp01(S.a(8) * 2 - 1), colors: [P.blue, P.ink] });
    if (a9 > 0) photo(g, S.img('v3_neurons_block'), d.v3_neurons_block.rect, d.v3_neurons_block.ann, 30, 124, 540, 340, { alpha: a9, labels: clamp01(S.a(9) * 2 - 1), colors: [P.ember, P.blue] });
  },
};
const hasPhoto = (S) => { const sd = S.data.shots?.toy_dot; return !!(sd && sd.have !== false); };

// one wire: a hairline with its signals sitting on it, the named ones filled and the free slots after them fading out
function wireRow(g, S, y, vals, hue, hue1, hue0, a, label, names) {
  if (a <= 0) return;
  const my = y + CH / 2;
  hair(g, 40, my, GX1, my, hue, easeOut(a * 1.4), .5);
  if (a >= 1) {   // a number travelling along the wire, seen in the gaps between the cells
    const p = 40 + ((S.t * 70) % 700); if (p < GX1 - 16) hair(g, p, my, p + 16, my, hue, 1, .9, 1.5);
  }
  T(g, label, LX, my + 5, { size: 15, alpha: ease(a * 2) });
  for (let i = 0; i < NCOL; i++) {
    const s = stag(a, i, NCOL, .4), al = s * slotA(i);
    if (names) T(g, NAMES[i], mid(i), y - 10, { size: 12, color: P.ink2, align: 'center', alpha: al });
    cell(g, cx(i), y + (1 - s) * 6, CW, CH, i < 3 ? hue1 : hue0, { alpha: al, label: i < 3 ? num(vals[i]) : null, size: 15 });
  }
}

function neuron(g, S) {
  const a2 = S.a(2), a3 = S.a(3), a4 = S.a(4);
  wireRow(g, S, YX, X, P.ember, P.ember1, P.ember0, S.a(0), 'x', true);
  slots(g, S);
  wireRow(g, S, YW, Wt, P.blue, P.blue1, P.blue0, a2, 'w', false);
  // the combinator pairs the cells that share a name: 3 × 2, −1 × 4, 2 × 1
  for (let i = 0; i < 3; i++) T(g, '×', mid(i), (YX + CH + YW) / 2 + 4.5, { size: 14, color: P.ink2, align: 'center', alpha: ease(stag(a2, i, 3, .5) * 1.6 - .6) });
  // the products: each pair drops into the cell below it
  for (let i = 0; i < NCOL; i++) {
    const s = i < 3 ? stag(a3, i, 3, .55) : ease(a3 * 1.5 - .5);
    if (s <= 0) continue;
    cell(g, cx(i), YP, CW, CH, i < 3 ? P.grey : P.pale, { alpha: ease(clamp01(s * 2.5)) * slotA(i) });
    if (i >= 3) continue;
    const mv = easeOut(s / .7), merge = clamp01((s - .65) / .35), py = YP + CH / 2 + .5;
    T(g, '=', mid(i), (YW + CH + YP) / 2 + 4.5, { size: 14, color: P.ink2, align: 'center', alpha: merge });
    if (merge < 1) {
      T(g, num(X[i]), lerp(mid(i), mid(i) - 13, mv), lerp(YX + CH / 2, py, mv), { size: 15, color: P.ember, align: 'center', base: 'middle', alpha: (1 - merge) * clamp01(s * 6) });
      T(g, num(Wt[i]), lerp(mid(i), mid(i) + 13, mv), lerp(YW + CH / 2, py, mv), { size: 15, color: P.blue, align: 'center', base: 'middle', alpha: (1 - merge) * clamp01(s * 6) });
    }
    // the product, which then leaves for the sum
    const go = easeOut(clamp01(a4 * 1.7 - i * .1)), gone = clamp01(a4 * 2.2 - 1.1);
    T(g, num(X[i] * Wt[i]), lerp(mid(i), 307 + (i - 1) * 30, go), lerp(py, YR - 5, go), { size: 15, align: 'center', base: 'middle', alpha: merge * (1 - gone) });
    if (a4 > 0) T(g, num(X[i] * Wt[i]), mid(i), py, { size: 15, color: P.muted, align: 'center', base: 'middle', alpha: clamp01(a4 * 3) });
  }
  // one number comes out
  bracket(g, GX0, ROWR, YB, P.ink, clamp01(a4 * 1.8));
  T(g, 'N = 6 − 4 + 2 = 4', 307, YR, { size: 16, align: 'center', alpha: clamp01(a4 * 2.2 - 1.1) });
}

// step 1: the whole wire. 1,210 signal names, one square each; the model's vector fills 288 of them (real values)
function slots(g, S) {
  const al = S.e(1) * (1 - S.e(2)); if (al <= 0) return;
  const D = S.data.dot, a = S.a(1), COLS = 55, ROWS = D.slots / COLS, pt = (GX1 - GX0) / COLS, sq = pt - 2, top = 236;
  const m = D._mx || (D._mx = maxAbs(D.x));
  g.save(); const base = g.globalAlpha * al;
  for (let k = 0; k < D.slots; k++) {
    const c = k % COLS, r = (k / COLS) | 0, s = clamp01((a * 1.7 - (c + r * 1.6) / (COLS + ROWS * 1.6)) * 5);
    if (s <= 0) continue;
    g.globalAlpha = base * s; g.fillStyle = k < D.d ? tone(D.x[k], m, .14) : P.grey;
    g.beginPath(); g.roundRect ? g.roundRect(GX0 + c * pt, top + r * pt, sq, sq, 1.5) : g.rect(GX0 + c * pt, top + r * pt, sq, sq); g.fill();
  }
  g.restore();
  const yb = top + ROWS * pt + 4, o = clamp01(a * 2.4 - 1.3) * al;
  bracket(g, GX0, GX1, yb, P.ink, clamp01(a * 2 - .9), al);
  T(g, '288 / 1,210', (GX0 + GX1) / 2, yb + 26, { size: 15, align: 'center', alpha: o });
}

// steps 6 and 7: x on top, one weight row per neuron below it, each row's result at its right end; then the results
// leave their rows and line up as the new vector
const SW = 464, YCX = 548, YCW = 28, RH = 16, R0 = 198, RP = 22, YY = 546;
const ry = (i) => R0 + i * RP, FADE = [.8, .6, .4, .25, .12];
function layer(g, S) {
  const D = S.data.dot, a6 = S.a(6), a7 = S.a(7), R = D.rows.length;
  const mx = D._mx || (D._mx = maxAbs(D.x)), mw = D._mw || (D._mw = Math.max(...D.rows.map(maxAbs))), my = D._my || (D._my = maxAbs(D.y));
  const fade = (i) => (i < R - 5 ? 1 : FADE[i - (R - 5)]);
  T(g, 'x', LX, 150 + 14, { size: 15, alpha: ease(a6 * 3) });
  band(g, GX0, 150, SW, 18, D.x, mx, { t: easeOut(a6 * 2.4) });
  T(g, 'y', YCX + YCW / 2, 150 + 14, { size: 15, align: 'center', alpha: ease(a6 * 2 - .6) });
  // x passes down the rows; each row lights as x reaches it and writes its own number
  const sc = clamp01((a6 - .28) / .6), gy = lerp(150, ry(R - 1), ease(sc));
  for (let i = 0; i < R; i++) {
    const s = stag(clamp01(a6 / .4), i, R, .45), f = fade(i), lit = sc >= 1 ? 1 : clamp01((gy - ry(i) + 8) / 12);
    Tsub(g, 'w', i + 1, LX, ry(i) + 12.5, { size: 13, color: P.ink2, alpha: s * f });
    band(g, GX0, ry(i), SW, RH, D.rows[i], mw, { alpha: s * f * (.28 + .72 * lit) });
    cell(g, YCX + (1 - easeOut(lit)) * -10, ry(i), YCW, RH, tone(D.y[i], my, .16), { alpha: lit * f * (a7 > 0 ? lerp(1, .45, ease(a7 * 2)) : 1) });
  }
  if (sc > 0 && sc < 1) band(g, GX0, gy, SW, RH, D.x, mx, { alpha: .6 * Math.sin(Math.PI * Math.min(1, sc * 1.15)) });
  // the new vector
  if (a7 <= 0) return;
  T(g, 'y', LX, YY + 14, { size: 15, alpha: ease(a7 * 3) });
  band(g, GX0, YY, GX1 - GX0, 18, D.y, my, { t: ease(clamp01(a7 * 1.5 - .3)), floor: .16 });
  const cw = (GX1 - GX0) / D.d;
  for (let i = 0; i < R; i++) {
    const s = stag(clamp01(a7 / .6), i, R, .5); if (s <= 0 || s >= 1) continue;
    const mv = easeOut(s);
    cell(g, lerp(YCX, GX0 + i * cw, mv), lerp(ry(i), YY, mv), lerp(YCW, Math.max(cw, 2.5), mv), lerp(RH, 18, mv), tone(D.y[i], my, .16), { alpha: fade(i) * (1 - clamp01((s - .85) / .15)), r: lerp(2, .5, mv) });
  }
  bracket(g, GX0, GX1, YY + 24, P.ink, clamp01(a7 * 2.2 - 1.1));
  T(g, 'y = W x', (GX0 + GX1) / 2, YY + 50, { size: 16, align: 'center', alpha: clamp01(a7 * 2.6 - 1.6) });
}
