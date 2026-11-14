// One step of gradient descent in the in-game trainer, with the real numbers of training step 4,000 (on "IRON")
// from its integer reference (data/trainer.mjs): the 3,040 weights in memory cells, the forward pass over all
// 8 letters, the output error, one weight gradient as an outer product, and the update.
import { C, text, chip, box, wire, arrow, combinator, heat, maxAbs, stag, ease, easeOut, lerp, clamp01, num, pulse } from '../kit.mjs';

const CH = (c) => c;   // letters as the trainer has them ('.' marks the word's ends)
const BLOCKS = [   // name, x, y (cells of 5 px; row 1 then row 2)
  ['E', 30, 168], ['Wq', 215, 168], ['Wk', 303, 168], ['Wv', 391, 168], ['Wo', 479, 168],
  ['W1', 30, 292], ['W2', 126, 292], ['Wh', 302, 292],
];

export default {
  box: [100, 590],
  steps: [
    { t: 'weights live in memory cells', c: 'purple', dur: 1 },
    { t: 'forward over all 8 letters at once', c: 'ink', dur: .9 },
    { t: 'error = p − one-hot', c: 'red', dur: 1 },
    { t: 'one outer product per matrix, one combinator per row', c: 'amber', dur: 1.2 },
    { t: 'every 63 ticks: W += −grad / 2ᵏ', c: 'purple', dur: 1.1 },
  ],
  draw(g, S) {
    const t = S.data.trainer, parts = [weights, forward, error, outer, update];
    parts.forEach((f, i) => {
      const a = S.e(i) * (i < 4 ? 1 - S.e(i + 1) : 1);
      if (a > 0) { g.save(); g.globalAlpha = a; f(g, S, t); g.restore(); }
    });
  },
};

// ---- 0: every weight, by matrix (master weights, 2^14 = 1.0)
function blockOf(t, name, x, y, c, a, flash = 0) {
  const [R, K] = t.shapes[name], W = t.W[name], m = maxAbs(W);
  const rows = Math.ceil(R * clamp01(a));
  for (let r = 0; r < rows; r++) for (let k = 0; k < K; k++) { g_.fillStyle = heat(W[r * K + k], m); g_.fillRect(x + k * c, y + r * c, c - .6, c - .6); }
  if (flash > 0) { g_.save(); g_.globalAlpha *= flash; g_.strokeStyle = C.purple; g_.lineWidth = 2; g_.strokeRect(x - 2, y - 2, K * c + 4, R * c + 4); g_.restore(); }
  return [K * c, R * c];
}
let g_ = null;
function weights(g, S, t) {
  g_ = g; const a = S.a(0);
  BLOCKS.forEach(([name, x, y], i) => {
    const s = stag(a, i, BLOCKS.length, .45); if (s <= 0) return;
    g.save(); g.globalAlpha *= ease(s * 1.5);
    const [w, h] = blockOf(t, name, x, y, 5, s);
    const [R, K] = t.shapes[name];
    text(g, name, x, y + h + 15, { size: 10.5, color: C.purple, weight: 600 });
    text(g, num(R * K), x + w, y + h + 15, { size: 10.5, color: C.muted, align: 'right' });
    g.restore();
  });
  // a constant combinator never changes; a memory cell can be rewritten
  const s = ease(a * 1.6 - .6), x = 412;
  text(g, 'the GPT', x, 300, { size: 10.5, color: C.muted, alpha: s });
  combinator(g, x, 308, 156, 36, 'constant combinator', { sub: 'weights fixed', color: C.ink2, alpha: s, size: 11 });
  text(g, 'trainer', x, 380, { size: 10.5, color: C.purple, alpha: s });
  combinator(g, x, 388, 156, 36, 'memory cell', { sub: '2 deciders, one weight', color: C.purple, alpha: s, size: 11 });
  wire(g, [[x + 156, 406], [x + 166, 406], [x + 166, 434], [x - 10, 434], [x - 10, 406], [x, 406]], C.purple, easeOut(a * 1.6 - .8), 1.4, s);
  text(g, 'W += Δ', x + 78, 450, { size: 11, color: C.purple, align: 'center', alpha: s });
  text(g, `${num(Object.values(t.shapes).reduce((n, [r, k]) => n + r * k, 0))} weights`, 570, 476, { size: 12, color: C.ink, align: 'right', weight: 600, alpha: s });
}

// ---- 1: one forward pass, all 8 positions together
function forward(g, S, t) {
  const a = S.a(1), X = (p) => 128 + p * 56, tg = t.seq.slice(1, t.T + 1);
  text(g, `“${t.word}” · training step ${num(t.step)}`, 300, 158, { size: 11.5, color: C.ink2, align: 'center' });
  const rowsL = [['reads', 196], ['predicts', 344], ['right', 394], ['p(right)', 440]];
  rowsL.forEach(([l, y]) => text(g, l, 30, y + 4, { size: 10.5, color: C.muted, alpha: ease(a * 2) }));
  for (let p = 0; p < t.T; p++) {
    const s = stag(a, p, t.T, .5), x = X(p);
    if (s <= 0) continue;
    chip(g, x - 20, 182, 40, 28, CH(t.chars[t.seq[p]]), { alpha: s, size: 13 });
    arrow(g, x, 214, x, 244, C.faint, ease(s * 2), 1.2);
  }
  box(g, 92, 248, 448, 44, { fill: '#ffffff', stroke: C.ink2, lw: 1.2, r: 6, alpha: ease(a * 2 - .3) });
  text(g, 'attention + MLP, 8 positions in parallel', 316, 275, { size: 11.5, color: C.ink, align: 'center', alpha: ease(a * 2 - .3) });
  for (let p = 0; p < t.T; p++) {
    const s = clamp01(stag(a, p, t.T, .5) * 2 - 1), x = X(p), ok = t.pred[p] === tg[p];
    if (s <= 0) continue;
    arrow(g, x, 296, x, 324, C.faint, s, 1.2);
    chip(g, x - 20, 330, 40, 28, CH(t.chars[t.pred[p]]), { stroke: ok ? C.green : C.red, color: ok ? C.green : C.red, alpha: s, size: 13, weight: 600 });
    text(g, CH(t.chars[tg[p]]), x, 398, { size: 13, color: C.ink2, align: 'center', alpha: s });
    text(g, (t.probs[p][tg[p]] / 1024).toFixed(2), x, 444, { size: 11, color: C.ink, align: 'center', alpha: s });
  }
  const acc = clamp01(a * 2 - 1);
  text(g, `${Math.round(t.acc * 100)}% of letters right across the ${40} words`, 300, 500, { size: 11, color: C.muted, align: 'center', alpha: acc });
}

// ---- 2: the output error at position 0 (after ".", the right letter is the word's first)
function error(g, S, t) {
  const a = S.a(2), p = 0, y = t.seq[p + 1], pr = t.probs[p], dl = t.dl[p], V = t.chars.length;
  const X = (j) => 124 + j * 16.6, bw = 12, H = 76;
  const pred = t.pred[p];
  text(g, `position ${p} · reads “${t.chars[t.seq[p]]}” · right: ${t.chars[y]} · predicted: ${t.chars[pred]}`, 300, 150, { size: 11.5, color: C.ink2, align: 'center' });
  const rows = [['p', 252], ['one-hot', 352], ['p − one-hot', 462]];
  rows.forEach(([l, yy], i) => text(g, l, 30, yy - (i === 2 ? 0 : 6), { size: 10.5, color: [C.blue, C.green, C.red][i], alpha: stag(a, i, 3) }));
  const s0 = stag(a, 0, 3), s1 = stag(a, 1, 3), s2 = stag(a, 2, 3);
  for (let j = 0; j < V; j++) {
    const x = X(j) - bw / 2;
    // probabilities (2^10 = 1.0)
    const hp = H * pr[j] / 1024 * s0; g.fillStyle = C.blue; if (hp > 0) g.fillRect(x, 252 - hp, bw, Math.max(.8, hp));
    g.fillStyle = C.line; g.fillRect(x - 2, 252, bw + 4, 1);
    // one-hot
    if (j === y) { g.save(); g.globalAlpha *= s1; g.fillStyle = C.green; g.fillRect(x, 352 - H, bw, H); g.restore(); }
    g.fillStyle = C.line; g.fillRect(x - 2, 352, bw + 4, 1);
    // error: up when the model gave too much, down at the right letter
    const he = H * dl[j] / 1024 * s2;
    if (Math.abs(he) > 0) { g.save(); g.globalAlpha *= s2; g.fillStyle = dl[j] < 0 ? C.red : C.amber; g.fillRect(x, he > 0 ? 462 - he : 462, bw, Math.max(.8, Math.abs(he))); g.restore(); }
    g.fillStyle = C.line; g.fillRect(x - 2, 462, bw + 4, 1);
    text(g, t.chars[j], X(j), 576, { size: 10, color: j === y ? C.green : j === pred ? C.red : C.muted, align: 'center', weight: j === y || j === pred ? 600 : 400 });
  }
  // the two numbers that matter
  const lab = (j, v, yy, c, al) => text(g, (v / 1024).toFixed(3), X(j), yy, { size: 10, color: c, align: 'center', alpha: al });
  lab(pred, pr[pred], 252 - H * pr[pred] / 1024 - 6, C.blue, s0);
  lab(y, pr[y], 252 - Math.max(H * pr[y] / 1024, 2) - 6, C.blue, s0);
  lab(pred, dl[pred], 462 - H * dl[pred] / 1024 - 6, C.amber, s2);
  lab(y, dl[y], 462 - H * dl[y] / 1024 + 14, C.red, s2);
}

// ---- 3: the output weights' gradient: error (27 × 8) times x2 (8 × 16), one row per combinator
function outer(g, S, t) {
  const a = S.a(3), c = 9.4, V = t.chars.length, row = t.seq[1];
  const XA = 210, YA = 146, XL = 120, YL = 238;
  const mX = maxAbs(t.x2.flat()), mD = maxAbs(t.dl.flat()), mG = maxAbs(t.gWh.flat());
  const s0 = stag(a, 0, 3, .5), s1 = stag(a, 1, 3, .5);
  for (let p = 0; p < t.T; p++) for (let k = 0; k < 16; k++) { g.save(); g.globalAlpha *= s0; g.fillStyle = heat(t.x2[p][k], mX); g.fillRect(XA + k * c, YA + p * c, c - .8, c - .8); g.restore(); }
  text(g, 'x₂', XA + 16 * c + 10, YA + 4 * c + 4, { size: 12, color: C.blue, alpha: s0 });
  text(g, '8 positions × 16', XA + 16 * c + 10, YA + 4 * c + 20, { size: 10, color: C.muted, alpha: s0 });
  for (let j = 0; j < V; j++) {
    for (let p = 0; p < t.T; p++) { g.save(); g.globalAlpha *= s1; g.fillStyle = heat(t.dl[p][j], mD); g.fillRect(XL + p * c, YL + j * c, c - .8, c - .8); g.restore(); }
    text(g, t.chars[j], XL - 6, YL + j * c + 7.5, { size: 8.5, color: j === row ? C.ink : C.muted, align: 'right', alpha: s1, weight: j === row ? 600 : 400 });
  }
  text(g, 'error', XL, YL + V * c + 16, { size: 11, color: C.red, alpha: s1 });
  text(g, '27 × 8', XL, YL + V * c + 31, { size: 10, color: C.muted, alpha: s1 });
  // gradient rows appear one after another
  const done = clamp01(a * 1.6 - .5) * V;
  for (let j = 0; j < Math.floor(done + .999); j++) {
    const s = clamp01(done - j);
    for (let k = 0; k < 16; k++) { g.save(); g.globalAlpha *= s; g.fillStyle = heat(t.gWh[j][k], mG); g.fillRect(XA + k * c, YL + j * c, c - .8, c - .8); g.restore(); }
  }
  text(g, 'gradient of Wh', XA, YL + V * c + 16, { size: 11, color: C.amber, alpha: clamp01(done / V * 2) });
  text(g, '27 × 16', XA, YL + V * c + 31, { size: 10, color: C.muted, alpha: clamp01(done / V * 2) });
  // the right letter's row: one combinator
  const hr = clamp01(a * 2 - 1), yr = YL + row * c;
  box(g, XL - 3, yr - 2, 8 * c + 4, c + 3, { fill: null, stroke: C.ink, lw: 1.4, r: 2, alpha: hr });
  box(g, XA - 3, yr - 2, 16 * c + 4, c + 3, { fill: null, stroke: C.ink, lw: 1.4, r: 2, alpha: hr });
  wire(g, [[XA + 16 * c + 4, yr + c / 2], [392, yr + c / 2]], C.ink2, hr, 1.2);
  combinator(g, 392, yr + c / 2 - 21, 178, 42, `error[${t.chars[row]}] × x₂`, { sub: `→ row ${t.chars[row]} of the gradient`, color: C.amber, alpha: hr, size: 11.5 });
}

// ---- 4: the update pulse: every weight += its gradient ÷ −2^k, all on the same tick
function update(g, S, t) {
  const a = S.a(4), row = t.seq[1], K = 16, cw = 22, x0 = 300 - K * cw / 2;
  const before = t.W.Wh.slice(row * K, row * K + K), after = t.Wh_after[row];
  const delta = before.map((b, k) => after[k] - b), grad = t.gWh[row];
  const mW = maxAbs(before.concat(after)), mD = maxAbs(delta);
  let jm = 0; delta.forEach((d, k) => { if (Math.abs(d) > Math.abs(delta[jm])) jm = k; });
  const rows = [[`Wh, row ${t.chars[row]}`, before, mW, 184, C.purple], [`grad ÷ −${num(t.div)}`, delta, mD, 250, C.amber], ['after', after, mW, 316, C.purple]];
  rows.forEach(([l, v, m, y, col], i) => {
    const s = stag(a, i, 3, .5);
    text(g, l, x0 - 10, y + 15, { size: 10.5, color: col, align: 'right', alpha: s });
    for (let k = 0; k < K; k++) { g.save(); g.globalAlpha *= s; g.fillStyle = heat(v[k], m); g.fillRect(x0 + k * cw, y, cw - 1.5, 22); g.restore(); }
    if (i === 0 || i === 2) box(g, x0 + jm * cw - 2, y - 2, cw + 2.5, 26, { fill: null, stroke: C.ink, lw: 1.3, r: 2, alpha: s });
  });
  box(g, x0 + jm * cw - 2, 248, cw + 2.5, 26, { fill: null, stroke: C.ink, lw: 1.3, r: 2, alpha: stag(a, 1, 3, .5) });
  const sn = clamp01(a * 2 - .8);
  text(g, `${num(before[jm])}  +  ${num(delta[jm])}  =  ${num(after[jm])}`, 300, 380, { size: 13, color: C.ink, align: 'center', alpha: sn });
  text(g, `gradient ${num(grad[jm])} ÷ −${num(t.div)}, truncated`, 300, 400, { size: 10.5, color: C.muted, align: 'center', alpha: sn });
  // the clock: 63 ticks, then the pulse
  const ty = 462, tx0 = 100, tx1 = 500, pr = clamp01(a * 1.3);
  g.fillStyle = C.line; g.fillRect(tx0, ty, tx1 - tx0, 3);
  g.save(); g.globalAlpha *= ease(a * 3); g.fillStyle = C.ink2; g.fillRect(tx0, ty, (tx1 - tx0) * pr, 3); g.restore();
  text(g, '0', tx0, ty + 20, { size: 10, color: C.muted, align: 'center', alpha: ease(a * 3) });
  text(g, `tick ${t.ticks}: update pulse`, tx1, ty + 20, { size: 10.5, color: pr >= 1 ? C.purple : C.muted, align: 'center', alpha: ease(a * 3), weight: pr >= 1 ? 600 : 400 });
  if (pr >= 1) { g.save(); g.globalAlpha *= clamp01(a * 4 - 3); g.fillStyle = C.purple; g.beginPath(); g.arc(tx1, ty + 1.5, 6, 0, 7); g.fill(); g.restore(); }
  text(g, `all ${num(3040)} weights on the same tick · the embedding E: ÷ −${t.div_emb}`, 300, 520, { size: 11, color: C.ink2, align: 'center', alpha: clamp01(a * 2.5 - 1.5) });
}
