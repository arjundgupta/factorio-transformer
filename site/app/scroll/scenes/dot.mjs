// "One combinator is one neuron": x on the red wire, w on the green wire, each × each, the sum; then a layer of
// neurons sharing one input wire; then the real thing in v3.
import { C, MONO, text, chip, wire, arrow, box, combinator, shot, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const X = [3, -1, 2], Wt = [2, 4, 1], NAMES = ['A', 'B', 'C'], CX = [92, 152, 212];
const PX = [318, 388, 458], OUT = [530, 248];
const sub = (i) => '₁₂₃₄₅₆₇₈₉'[i];

export default {
  box: [96, 590],
  steps: [
    { t: 'x on the red wire', c: 'red' },
    { t: 'w on the green wire', c: 'green' },
    { t: 'each × each → N', c: 'ink' },
    { t: 'matching signals multiply', c: 'amber' },
    { t: 'and add up: N = 4', c: 'amber' },
    { t: 'the same circuit, in the game', c: 'ink', dur: .9 },
    { t: 'a layer: one combinator per row of W', c: 'blue' },
    { t: 'y = W x, side by side on one wire', c: 'blue' },
    { t: 'one neuron in the build', c: 'ink', dur: .6 },
    { t: 'a block of them, in layer 1', c: 'ink', dur: .6 },
  ],
  draw(g, S) {
    // the single neuron, until the layer replaces it; step 5 moves it up for the photo (only once the photo exists)
    const photo = hasPhoto(S), n = 1 - S.e(6), e5 = photo ? 1 : 0, low = photo ? 0 : 56 * (1 - S.e(2));   // with the photo, the diagram sits above it from the start
    if (n > 0) {
      g.save(); g.globalAlpha = n; g.translate(GT[1] * e5, GT[2] * e5 + low * (1 - e5)); g.scale(lerp(1, GT[0], e5), lerp(1, GT[0], e5)); neuron(g, S); g.restore();
      if (photo) { g.save(); g.globalAlpha = n; game(g, S); g.restore(); }
    }
    const L = S.e(6) * (1 - S.e(8));
    if (L > 0) { g.save(); g.globalAlpha = L; layer(g, S); g.restore(); }
    const d = S.data.shots;
    const a8 = S.e(8) * (1 - S.e(9)), a9 = S.e(9);
    if (a8 > 0) shot(g, S.img('v3_neuron'), d.v3_neuron.rect, d.v3_neuron.ann, 30, 110, 540, 340, { alpha: a8, labels: clamp01(S.a(8) * 2 - 1) });
    if (a9 > 0) shot(g, S.img('v3_neurons_block'), d.v3_neurons_block.rect, d.v3_neurons_block.ann, 30, 110, 540, 340, { alpha: a9, labels: clamp01(S.a(9) * 2 - 1) });
  },
};

function signals(g, vals, y, color, a, label) {
  wire(g, [[40, y + 26], [272, y + 26]], color, easeOut(a * 1.4));
  text(g, label, 40, y - 14, { size: 12, color, alpha: ease(a * 2) });
  vals.forEach((v, i) => {
    const s = stag(a, i, 3, .5);
    text(g, NAMES[i], CX[i], y - 2, { size: 10, color: C.muted, align: 'center', alpha: s });
    chip(g, CX[i] - 22, y + 2 - (1 - s) * 8, 44, 26, num(v), { stroke: color, color, alpha: s, size: 13 });
  });
  text(g, '…', 248, y + 19, { size: 13, color: C.faint, align: 'center', alpha: stag(a, 2, 3) });
}

function neuron(g, S) {
  signals(g, X, 150, C.red, S.a(0), 'red wire: x');
  signals(g, Wt, 262, C.green, S.a(1), 'green wire: w');
  text(g, 'a wire holds up to 1,210 signals', 40, 352, { size: 10.5, color: C.muted, alpha: S.e(0) * (1 - S.e(2)) });
  // the combinator, and the wires running into it
  const a2 = S.a(2);
  wire(g, [[272, 176], [300, 176], [300, 232], [332, 232]], C.red, easeOut(a2 * 1.6));
  wire(g, [[272, 288], [300, 288], [300, 262], [332, 262]], C.green, easeOut(a2 * 1.6));
  combinator(g, 332, 216, 136, 64, 'each × each', { sub: '→ N', alpha: stag(a2, 1, 2), size: 13 });
  // products: each pair travels down into the combinator's working row and multiplies
  const a3 = S.a(3), e4 = S.e(4);
  box(g, 296, 350, 214, 74, { fill: null, stroke: C.faint, dash: [3, 4], alpha: ease(a3 * 2) * (1 - e4) });
  text(g, 'inside, for each signal name', 300, 344, { size: 10, color: C.muted, alpha: ease(a3 * 2) * (1 - e4) });
  for (let i = 0; i < 3; i++) {
    const s = stag(a3, i, 3, .55), mv = easeOut(s / .7), merge = clamp01((s - .65) / .35);
    if (s <= 0) continue;
    const tx = PX[i], ty = 392;
    if (merge < 1) {
      chip(g, lerp(CX[i] - 22, tx - 44, mv), lerp(152, ty - 13, mv), 40, 24, num(X[i]), { stroke: C.red, color: C.red, alpha: 1 - merge, size: 12 });
      chip(g, lerp(CX[i] - 22, tx + 4, mv), lerp(264, ty - 13, mv), 40, 24, num(Wt[i]), { stroke: C.green, color: C.green, alpha: 1 - merge, size: 12 });
    }
    // the product, which then slides into the sum
    const px = lerp(tx - 26, OUT[0] - 26, e4), py = lerp(ty - 14, OUT[1] - 14, e4);
    if (merge > 0) {
      chip(g, px, py, 52, 28, num(X[i] * Wt[i]), { stroke: C.amber, color: C.amber, alpha: merge * (1 - clamp01(e4 * 1.3 - .3)), size: 13 });
      text(g, NAMES[i], tx, ty - 22, { size: 10, color: C.muted, align: 'center', alpha: merge * (1 - e4) });
    }
  }
  // the sum, on the output wire
  wire(g, [[468, 248], [570, 248]], C.ink, easeOut(S.a(4) * 1.5));
  const o = clamp01(S.a(4) * 1.6 - .6);
  chip(g, OUT[0] - 26, OUT[1] - 15, 52, 30, '4', { fill: '#fff6e5', stroke: C.amber, color: C.ink, alpha: o, size: 15, weight: 600 });
  text(g, 'N', OUT[0], OUT[1] - 22, { size: 11, color: C.muted, align: 'center', alpha: o });
  const of = o * (1 - S.e(5));
  text(g, 'N = 3·2 + (−1)·4 + 2·1 = 4', 300, 470, { size: 15, color: C.ink, align: 'center', alpha: of });
  text(g, 'one tick after the inputs change', 300, 496, { size: 10.5, color: C.muted, align: 'center', alpha: of });
}

function layer(g, S) {
  const a5 = S.a(6), a6 = S.a(7), NX = [52, 186, 320, 454];
  wire(g, [[30, 168], [572, 168]], C.red, easeOut(a5 * 1.5));
  text(g, 'x: 288 signals on one wire', 30, 150, { size: 12, color: C.red, alpha: ease(a5 * 2) });
  NX.forEach((x, i) => {
    const s = stag(a5, i, 4, .5);
    wire(g, [[x + 52, 168], [x + 52, 236]], C.red, s, 1.6);
    for (let j = 0; j < 3; j++) box(g, x - 16, 238 + j * 14, 11, 12, { fill: '#e7defb', stroke: C.purple, lw: .9, r: 2, alpha: s });
    combinator(g, x, 236, 104, 46, 'each × each', { sub: `→ y${sub(i)}`, alpha: s, size: 11.5 });
  });
  text(g, 'row of W', 36, 300, { size: 10, color: C.purple, alpha: stag(a5, 0, 4) });
  text(g, '… 288 in a layer', 570, 316, { size: 10.5, color: C.muted, align: 'right', alpha: stag(a5, 3, 4) });
  // outputs drop onto one shared wire
  wire(g, [[30, 372], [572, 372]], C.ink, easeOut(a6 * 1.8));
  NX.forEach((x, i) => {
    const s = stag(a6, i, 4, .5), y = lerp(284, 372, easeOut(s));
    wire(g, [[x + 52, 282], [x + 52, y]], C.ink, s > 0 ? 1 : 0, 1.4);
    if (s > 0) chip(g, x + 34, y - 12, 36, 24, `y${sub(i)}`, { fill: '#e6eefa', stroke: C.blue, color: C.blue, alpha: s, size: 12 });
  });
  const v = clamp01(a6 * 1.7 - .7);
  ['y₁', 'y₂', 'y₃', 'y₄', '…'].forEach((t, i) => chip(g, 170 + i * 46, 440, 42, 30, t, { fill: i < 4 ? '#e6eefa' : null, stroke: i < 4 ? C.blue : C.faint, color: i < 4 ? C.blue : C.muted, alpha: v, size: 13 }));
  arrow(g, 300, 384, 300, 432, C.ink2, v);
  text(g, 'y = W x', 412, 460, { size: 14, color: C.ink, alpha: v });
}

// ---- step 5: the same circuit built in the game, below the diagram; matching numbered tags link each part
const GT = [.76, 300 - 305 * .76, 106 - 128 * .76];        // diagram scale and offset for this step
const gp = (x, y) => [GT[1] + x * GT[0], GT[2] + y * GT[0]];
const PARTS = [[18, 132, C.red], [18, 244, C.green], [332, 208, C.ink], [530, 286, C.amber]];   // tag spots on the diagram
const FR = [30, 258, 540, 322];                             // room for the photo (framed to its own shape)
const hasPhoto = (S) => { const sd = S.data.shots?.toy_dot; return !!(sd && sd.have !== false); };
function game(g, S) {
  // the game version sits under the diagram from the first step; each entity lights up as its part of the math
  // builds (x, w, the combinator, the result), and step 5 adds numbered tags linking diagram and game
  const sd = S.data.shots?.toy_dot, a = S.a(5);
  const tagsOn = ease(a * 1.6 - .6), lit = [S.e(0), S.e(1), S.e(2), S.e(4)], cur = S.step <= 1 ? S.step : S.step <= 3 ? 2 : S.step === 4 ? 3 : -1;
  PARTS.forEach(([x, y, c], i) => { const [px, py] = gp(x, y); tag(g, px, py, i + 1, c, tagsOn); });
  const fit = sd ? Math.min(FR[2] / sd.rect[2], FR[3] / sd.rect[3]) : 1, w = sd ? sd.rect[2] * fit : FR[2] * .82, h = sd ? sd.rect[3] * fit : FR[3];
  const x = 300 - w / 2, y = FR[1], fin = ease(S.a(0) * 1.5);
  if (!sd) {   // not photographed yet
    box(g, x, y, w, h, { fill: '#1c1b19', stroke: null, r: 8, alpha: fin });
    text(g, 'in-game photo', x + w / 2, y + h / 2 + 4, { size: 11, color: '#8b857a', align: 'center', alpha: fin });
    return;
  }
  shot(g, S.img('toy_dot'), sd.rect, sd.ann, x, y, w, h, { alpha: fin, labels: 0 });
  const [X, Y] = frame(sd.rect, sd.ann, x, y, w, h), k = (X(1) - X(0));
  sd.ann.slice(0, 4).forEach((n, i) => {
    const [bx, by, bw, bh] = n.box, c = PARTS[i][2] === C.ink ? '#f3efe6' : PARTS[i][2];
    g.save(); g.globalAlpha *= lit[i]; g.strokeStyle = c; g.lineWidth = i === cur ? 3 : 1.6; g.strokeRect(X(bx), Y(by), bw * k, bh * k); g.restore();
    tag(g, X(bx), Y(by), i + 1, c, tagsOn);   // ink badges turn light on the dark photo
  });
}
function tag(g, x, y, i, c, a) {
  if (a <= 0) return;
  g.save(); g.globalAlpha *= a; g.fillStyle = c; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
  g.fillStyle = c === C.ink ? '#fff' : '#141311'; g.font = `600 10.5px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i), x, y + .5); g.restore();
}
// kit.shot's framing (cover, centred on the labels): world tiles -> panel
function frame(rect, ann, x, y, w, h) {
  const [rx, ry, rw, rh] = rect, k = Math.max(w / rw, h / rh);
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const n of ann) { const [bx, by, bw, bh] = n.box; a = Math.min(a, bx); b = Math.min(b, by); c = Math.max(c, bx + bw); d = Math.max(d, by + bh); }
  let cx = (a + c) / 2, cy = (b + d) / 2;
  cx = Math.min(rx + rw - w / k / 2, Math.max(rx + w / k / 2, cx)); cy = Math.min(ry + rh - h / k / 2, Math.max(ry + h / k / 2, cy));
  return [(wx) => x + w / 2 + (wx - cx) * k, (wy) => y + h / 2 + (wy - cy) * k];
}
