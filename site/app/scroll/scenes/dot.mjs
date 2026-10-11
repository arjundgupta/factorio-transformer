// "Factorio is a computer made of numbered wires". A wire is a row of named numbers (and has room for 1,210 of them);
// a combinator set to each × each pairs the matching names of two wires, multiplies, and adds the products into one
// number; a layer is that neuron repeated down the page, every row reading the same x, and the results land side by
// side as a new vector. Then the same thing photographed in the game and in the build.
// One build: the 1,210 slots fold down beside the neuron and stay; then the neuron turns into the layer: x's three
// cells widen into the real 288-wide x (the slots' values flying into it), the w row becomes w₁, N = 4 becomes y₁,
// and the rows open out under it like an accordion (8 shown, of 288), each sending its y into the new vector.
// The toy numbers (A, B, C) are the ones built in the game; the layer is real (assets/app/scenes.json: dot).
import { P, LX, GX0, GX1, T, Tsub, cell, band, bracket, hair, photo, tone, stag, ease, easeOut, lerp, clamp01, num, maxAbs } from '../kit.mjs';

const X = [3, -1, 2], Wt = [2, 4, 1], NAMES = 'ABCDEFG';
const CW = 62, CH = 34, PITCH = 68, NCOL = 7, GHOST = [.5, .32, .18, .08];   // the named cells, then empty slots fading out
const cx = (i) => GX0 + i * PITCH, mid = (i) => cx(i) + CW / 2, ROWR = cx(NCOL - 1) + CW;
const YX = 168, YW = 240, YP = 312, YB = YP + CH + 8, YR = YB + 28;           // x row, w row, products, bracket, result
const slotA = (i) => (i < 3 ? 1 : GHOST[i - 3]);
// the 1,210 slots: a grid under the wire (step 1), folded down beside the neuron from step 2 on
const COLS = 55, GT = 236, GP = (GX1 - GX0) / COLS, CT = 420, CP = 3.7;
// the layer: x, the rows, each row's y, the lens on the new vector, the new vector
const BX = 150, SW = 464, R0 = 198, RP = 24, RH = 16, YCX = 548, YCW = 28, LY = 456, LW = 52, LPT = 57, YY = 514;
const ry = (i) => R0 + i * RP, lx = (j) => 300 - (8 * LPT - (LPT - LW)) / 2 + j * LPT;

export default {
  box: [140, 576],
  steps: [
    { t: 'a wire carries named numbers', c: 'ink', dur: 1.2 },
    { t: 'room for 1,210 of them: a vector', c: 'ink', dur: 2 },
    { t: 'two wires into one combinator', c: 'ink', dur: 1.6 },
    { t: 'matching names multiply', c: 'ink', dur: 2 },
    { t: 'and the products add up', c: 'ink', dur: 1.8 },
    { t: 'the same circuit, in the game', c: 'ink', dur: .9 },
    { t: 'a layer: every row reads the same x', c: 'ink', dur: 2.6 },
    { t: 'the results land side by side', c: 'ink', dur: 2.2 },
    { t: 'one neuron in the build', c: 'ink', dur: .6 },
    { t: 'a block of them, in layer 1', c: 'ink', dur: .6 },
  ],
  init(env) { (window.requestIdleCallback || setTimeout)(() => ['toy_dot', 'v3_neuron', 'v3_neurons_block'].forEach((n) => env.img(n))); },   // the photographs, loaded ahead
  draw(g, S) {
    const D = S.data.dot, done = 1 - S.e(8);
    if (done > 0) {
      g.save(); g.globalAlpha = done;
      // the photograph of the toy (the scroll page's step 5; the front page shows it as a stop in the game instead)
      const ph = S.e(5) * (1 - S.e(6)), sd = S.data.shots?.toy_dot, has = !!(sd && sd.have !== false);
      g.save(); g.globalAlpha *= 1 - ph * (has ? .88 : 0);
      neuron(g, S, D); slots(g, S, D);
      if (S.a(6) > 0) layer(g, S, D);
      g.restore();
      if (has && ph > 0) photo(g, S.img('toy_dot'), sd.rect, sd.ann, 60, 200, 480, 280, { alpha: ph, labels: clamp01(S.a(5) * 2 - 1), legend: false, colors: [P.red, P.green, P.ink, P.ink], names: ['x', 'w', 'each × each', 'N = 4'] });
      g.restore();
    }
    const d = S.data.shots, a8 = S.e(8) * (1 - S.e(9)), a9 = S.e(9);
    if (a8 > 0) photo(g, S.img('v3_neuron'), d.v3_neuron.rect, d.v3_neuron.ann, 30, 160, 540, 340, { alpha: a8, labels: clamp01(S.a(8) * 2 - 1), colors: [P.blue, P.ink] });
    if (a9 > 0) photo(g, S.img('v3_neurons_block'), d.v3_neurons_block.rect, d.v3_neurons_block.ann, 30, 160, 540, 340, { alpha: a9, labels: clamp01(S.a(9) * 2 - 1), colors: [P.blue, P.ink] });
  },
};

// one wire: its line in the wire's colour with its signals sitting on it (neutral cells), the named ones filled and the
// free slots after them fading out; once it is drawn, one pulse runs along it: the numbers arriving
function wireRow(g, y, vals, hue, a, label, names, gone) {
  if (a <= 0) return;
  const my = y + CH / 2, k = 1 - gone;
  hair(g, 40, my, GX1, my, hue, easeOut(a * 1.4), .9 * k);
  T(g, label, LX, my + 5, { size: 15, color: hue, alpha: ease(a * 2) * k });
  for (let i = 0; i < NCOL; i++) {
    const s = stag(a, i, NCOL, .4), al = s * slotA(i) * (i < 3 ? 1 : k);
    if (names) T(g, NAMES[i], mid(i), y - 10, { size: 12, color: P.ink2, align: 'center', alpha: al * k });
    if (i < 3 && gone > 0) continue;   // (the layer widens these)
    cell(g, cx(i), y + (1 - s) * 6, CW, CH, i < 3 ? P.grey : P.pale, { alpha: al, label: i < 3 ? num(vals[i]) : null, size: 15 });
  }
  const p = clamp01((a - .55) / .45);
  if (p > 0 && p < 1) {
    const x = lerp(40, GX1, easeOut(p));
    g.save(); g.globalAlpha *= Math.sin(Math.PI * p) * k; g.fillStyle = hue; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.arc(x, my, 4.5, 0, Math.PI * 2); g.stroke(); g.fill(); g.restore();
  }
}

// steps 0 to 4: the toy neuron. From step 6 its parts fade (gone) while x, w and N turn into the layer's
function neuron(g, S, D) {
  const a2 = S.a(2), a3 = S.a(3), a4 = S.a(4), gone = ease(clamp01(S.a(6) / .25));
  wireRow(g, YX, X, P.red, S.a(0), 'x', true, gone);
  wireRow(g, YW, Wt, P.green, a2, 'w', false, gone);
  const k = 1 - gone; if (k <= 0) return;
  g.save(); g.globalAlpha *= k;
  // the combinator pairs the cells that share a name: 3 × 2, −1 × 4, 2 × 1
  for (let i = 0; i < 3; i++) T(g, '×', mid(i), (YX + CH + YW) / 2 + 4.5, { size: 14, color: P.ink2, align: 'center', alpha: ease(stag(a2, i, 3, .5) * 1.6 - .6) });
  // the products: each pair comes down into the cell below it, side by side ("3 × 2"), and after a beat is replaced
  // by what it makes
  for (let i = 0; i < NCOL; i++) {
    const s = i < 3 ? stag(a3, i, 3, .6) : ease(a3 * 1.5 - .5);
    if (s <= 0) continue;
    cell(g, cx(i), YP, CW, CH, i < 3 ? P.grey : P.pale, { alpha: ease(clamp01(s * 2.5)) * slotA(i) });
    if (i >= 3) continue;
    const mv = ease(clamp01(s / .55)), py = YP + CH / 2 + .5, f = clamp01((s - .62) / .16), pr = clamp01((s - .8) / .2);
    T(g, '=', mid(i), (YW + CH + YP) / 2 + 4.5, { size: 14, color: P.ink2, align: 'center', alpha: pr });
    if (f < 1) {
      const al = (1 - f) * clamp01(s * 6);
      T(g, num(X[i]), lerp(mid(i), mid(i) - 15, mv), lerp(YX + CH / 2, py, mv), { size: 14, align: 'center', base: 'middle', alpha: al });
      T(g, num(Wt[i]), lerp(mid(i), mid(i) + 15, mv), lerp(YW + CH / 2, py, mv), { size: 14, align: 'center', base: 'middle', alpha: al });
      T(g, '×', mid(i), py, { size: 11, color: P.ink2, align: 'center', base: 'middle', alpha: al * clamp01(mv * 3 - 2) });
    }
    // the product, which then leaves for the sum
    const go = easeOut(clamp01(a4 * 1.7 - i * .1)), left = clamp01(a4 * 2.2 - 1.1);
    T(g, num(X[i] * Wt[i]), lerp(mid(i), 307 + (i - 1) * 30, go), lerp(py, YR - 5, go), { size: 15, align: 'center', base: 'middle', alpha: pr * (1 - left) });
    if (a4 > 0) T(g, num(X[i] * Wt[i]), mid(i), py, { size: 15, color: P.muted, align: 'center', base: 'middle', alpha: clamp01(a4 * 3) });
  }
  // one number comes out
  bracket(g, GX0, ROWR, YB, P.ink, clamp01(a4 * 1.8));
  const n4 = clamp01(a4 * 2.2 - 1.1), [x0, x4] = sumAt(g);
  T(g, 'N = 6 − 4 + 2 = ', x0, YR, { size: 16, alpha: n4 });
  g.restore();
  // (its 4 is the one that becomes y₁: drawn by itself, so it can leave with the layer)
  if (S.a(6) <= 0) T(g, '4', x4, YR, { size: 16, alpha: n4 });
}

// where "N = 6 − 4 + 2 = 4" starts, and where its 4 is (the line centred under the products)
function sumAt(g) {
  const w = T(g, 'N = 6 − 4 + 2 = ', -1e4, -1e4, { size: 16 }), w4 = T(g, '4', -1e4, -1e4, { size: 16 }), x0 = 307 - (w + w4) / 2;
  return [x0, x0 + w];
}

// the 1,210 slots, the model's real x in the first 288 (step 1); from step 2 folded down beside the neuron; in step 6
// its 288 values fly up into the layer's x
function slots(g, S, D) {
  const a = S.a(1); if (a <= 0) return;
  const ROWS = D.slots / COLS, m = ease(clamp01(S.a(2) / .5)), fly = clamp01((S.a(6) - .1) / .4), rest = 1 - ease(clamp01(S.a(6) / .3));
  const mx = D._mx || (D._mx = maxAbs(D.x)), p = lerp(GP, CP, m), sq = p - lerp(2, .8, m), top = lerp(GT, CT, m), cw = SW / D.d;
  g.save(); const base = g.globalAlpha;
  for (let k = 0; k < D.slots; k++) {
    const c = k % COLS, r = (k / COLS) | 0, s = clamp01((a * 1.7 - (c + r * 1.6) / (COLS + ROWS * 1.6)) * 5);
    if (s <= 0) continue;
    let x = GX0 + c * p, y = top + r * p, w = sq, h = sq;
    if (k < D.d && fly > 0) {   // into x, column k: the grid's rows unroll into one line, one after another
      const f = ease(stag(fly, r, Math.ceil(D.d / COLS), .6)); if (S.a(6) >= .6) continue;
      x = lerp(x, GX0 + k * cw, f); y = lerp(y, BX, f); w = lerp(sq, cw + .5, f); h = lerp(sq, 18, f);
    } else if (k >= D.d && rest < 1) { g.globalAlpha = base * s * rest; g.fillStyle = P.grey; g.fillRect(x, y, w, h); continue; }
    g.globalAlpha = base * s; g.fillStyle = k < D.d ? tone(D.x[k], mx, .14) : P.grey;
    if (m > .5) g.fillRect(x, y, w, h); else { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 1.5) : g.rect(x, y, w, h); g.fill(); }
  }
  g.restore();
  // what it is: under the grid, then beside it once folded
  const yb = GT + ROWS * GP + 4, o = clamp01(a * 2.4 - 1.3) * (1 - clamp01(m * 3));
  bracket(g, GX0, GX1, yb, P.ink, clamp01(a * 2 - .9), 1 - clamp01(m * 3));
  T(g, 'one wire: room for 1,210 signals', (GX0 + GX1) / 2, yb + 26, { size: 15, align: 'center', alpha: o });
  // the key: which of them hold the model's x, and which are free
  if (o > 0) {
    const t1 = 'the model’s x: 288 numbers', t2 = 'free', w1 = T(g, t1, -1e4, -1e4, { size: 13 }), w2 = T(g, t2, -1e4, -1e4, { size: 13 });
    let x = (GX0 + GX1) / 2 - (25 + w1 + 28 + 14 + w2) / 2; const y = yb + 50;
    g.save(); g.globalAlpha *= o;
    g.fillStyle = tone(mx * .7, mx, .14); g.fillRect(x, y - 9, 9, 9); g.fillStyle = tone(-mx * .7, mx, .14); g.fillRect(x + 11, y - 9, 9, 9); x += 25;
    T(g, t1, x, y, { size: 13, color: P.ink2 }); x += w1 + 28;
    g.fillStyle = P.grey; g.fillRect(x, y - 9, 9, 9); x += 14;
    T(g, t2, x, y, { size: 13, color: P.ink2 });
    g.restore();
  }
  const f = clamp01(m * 3 - 2) * rest, tx = GX0 + COLS * CP + 18;
  T(g, 'the model’s x', tx, CT + 30, { caps: true, color: P.ink2, alpha: f });
  T(g, '288 of the wire’s 1,210 signals', tx, CT + 52, { size: 14, color: P.ink2, alpha: f });
}

// steps 6 and 7: the layer. x on top, one weight row per neuron below it, each row's result at its right end; then the
// results leave their rows and line up as the new vector
function layer(g, S, D) {
  const a6 = S.a(6), a7 = S.a(7), R = D.rows.length;
  const mx = D._mx || (D._mx = maxAbs(D.x)), mw = D._mw || (D._mw = Math.max(...D.rows.map(maxAbs))), my = D._my || (D._my = maxAbs(D.y));
  const wd = ease(clamp01((a6 - .05) / .3)), acc = clamp01((a6 - .38) / .3), sc = clamp01((a6 - .55) / .4);
  // x: the toy's three cells widen into it (the slots' values are flying in meanwhile)
  T(g, 'x', LX, lerp(YX + CH / 2 + 5, BX + 14, wd), { size: 15, color: P.red, alpha: 1 });
  cell(g, lerp(cx(0), GX0, wd), lerp(YX, BX, wd), lerp(cx(2) + CW - cx(0), SW, wd), lerp(CH, 18, wd), P.grey, { alpha: 1 - clamp01((a6 - .3) / .2) });
  band(g, GX0, BX, SW, 18, D.x, mx, { alpha: clamp01((a6 - .5) / .1) });   // (over the values once they have all landed)
  for (let i = 0; i < 3; i++) T(g, num(X[i]), mid(i), YX + CH / 2 + .5, { size: 15, align: 'center', base: 'middle', alpha: 1 - clamp01(wd * 3) });
  T(g, 'y', YCX + YCW / 2, BX + 14, { size: 15, align: 'center', alpha: wd });
  // w₁: the toy's w row widening into the first row of weights; the rest open out under it
  const fade = (i) => 1 - i * .07, lit = (i) => (i === 0 ? wd : sc >= 1 ? 1 : clamp01((lerp(BX, ry(R - 1), ease(sc)) - ry(i) + 8) / 12));
  for (let i = R - 1; i >= 0; i--) {
    const o = i ? ease(stag(acc, i - 1, R - 1, .5)) : 1, y = i ? lerp(ry(0), ry(i), o) : lerp(YW, ry(0), wd), al = (i ? clamp01(o * 3) : 1) * fade(i);
    if (al <= 0) continue;
    Tsub(g, 'w', i + 1, LX, y + 12.5, { size: 13, color: P.ink2, alpha: (i ? clamp01((o - .55) * 4) : wd) * fade(i) });
    if (i === 0) {   // (the three cells stretch into the row, its 288 weights showing through as they do)
      const x0 = lerp(cx(0), GX0, wd), w0 = lerp(cx(2) + CW - cx(0), SW, wd), h0 = lerp(CH, RH, wd);
      cell(g, x0, y, w0, h0, P.grey, { alpha: 1 - clamp01((wd - .3) * 2) });
      band(g, x0, y, w0, h0, D.rows[0], mw, { alpha: clamp01(wd * 1.5) });
      for (let j = 0; j < 3; j++) T(g, num(Wt[j]), mid(j), YW + CH / 2 + .5, { size: 15, align: 'center', base: 'middle', alpha: 1 - clamp01(wd * 3) });
    } else band(g, GX0, y, SW, RH, D.rows[i], mw, { alpha: al * (.28 + .72 * lit(i)) });
    // its y: N = 4 becomes y₁; the others write theirs as x reaches them
    const go = a7 > 0 ? ease(stag(clamp01(a7 / .55), i, R, .5)) : 0;
    if (i === 0 && wd < 1) T(g, '4', lerp(sumAt(g)[1], YCX + 9, wd), lerp(YR, ry(0) + 13, wd), { size: lerp(16, 12, wd), alpha: 1 - clamp01(wd * 2 - 1) });
    if (go <= 0) cell(g, YCX + (1 - easeOut(lit(i))) * -10, y, YCW, RH, tone(D.y[i], my, .16), { alpha: lit(i) * al * (i ? 1 : clamp01(wd * 2 - 1)) });
  }
  // the rest of the 288 rows
  const more = clamp01((acc - .8) * 5);
  T(g, '⋮', GX0 + SW / 2, ry(R) + 8, { size: 16, color: P.muted, align: 'center', alpha: more });
  T(g, `${D.d} rows, one per neuron`, GX0 + SW / 2 + 16, ry(R) + 6, { size: 12, color: P.muted, alpha: more });
  if (sc > 0 && sc < 1) band(g, GX0, lerp(BX, ry(R - 1), ease(sc)), SW, RH, D.x, mx, { alpha: .6 * Math.sin(Math.PI * Math.min(1, sc * 1.15)) });
  // step 7: the eight results leave their rows for a lens on the new vector, which fills in under them
  if (a7 <= 0) return;
  const cw = (GX1 - GX0) / D.d, bv = clamp01((a7 - .35) / .45), e = clamp01((a7 - .82) / .18);
  T(g, 'y', LX, YY + 14, { size: 15, alpha: ease(a7 * 3) });
  band(g, GX0, YY, GX1 - GX0, 18, D.y, my, { t: ease(bv), floor: .16 });
  hair(g, lx(0), LY + 28, GX0, YY - 1, P.rule, bv); hair(g, lx(7) + LW, LY + 28, GX0 + 8 * cw, YY - 1, P.rule, bv);
  hair(g, GX0, YY - 3, GX0 + 8 * cw, YY - 3, P.ink2, bv, 1, 1.5);
  for (let i = 0; i < R; i++) {
    const s = ease(stag(clamp01(a7 / .55), i, R, .5)); if (s <= 0) continue;
    cell(g, lerp(YCX, lx(i), s), lerp(ry(i), LY, s), lerp(YCW, LW, s), lerp(RH, 26, s), tone(D.y[i], my, .16), { label: s > .85 ? num(D.y[i]) : null, size: 12 });
    Tsub(g, 'y', i + 1, lx(i) + LW / 2 - 4, LY - 8, { size: 11, color: P.muted, align: 'center', alpha: clamp01(s * 3 - 2) });
  }
  bracket(g, GX0, GX1, YY + 24, P.ink, e * 1.5);
  T(g, 'y = W x', (GX0 + GX1) / 2, YY + 50, { size: 16, align: 'center', alpha: e });
}
