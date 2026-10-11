// One step of gradient descent in the in-game trainer, with the real numbers of training step 4,000 (on "IRON")
// from its integer reference (data/trainer.mjs): all 3,040 weights as the memory cells they live in, the forward
// pass over all 8 letters with each position's hidden state, the output error, one weight gradient as an outer
// product (a row per combinator), and the update pulse that lands on every weight on the same tick.
// One continuous build: each part hands one thing on to the next. The first position's wrong guess "S" becomes its bar
// among the probabilities; the error p − y becomes the first column of the outer product; the right letter's gradient
// row becomes the update Δ. (A wrong guess is ink; blue is a positive value and ember a negative one.)
import { K, fsize, P, LX, GX0, GX1, T, Tsub, cell, bracket, hair, tone, stag, ease, easeOut, lerp, clamp01, num, maxAbs } from '../kit.mjs';

const W = GX1 - GX0;
const CW = 4.5, BLOCKS = [   // name, x, y (cells of 4.5 px; row 1 then row 2, each block's name and size on one line under it)
  ['E', GX0, 150], ['Wq', GX0 + 172, 150], ['Wk', GX0 + 254, 150], ['Wv', GX0 + 336, 150], ['Wo', GX0 + 418, 150],
  ['W1', GX0, 262], ['W2', GX0 + 96, 262], ['Wh', GX0 + 264, 262],
];
// a matrix as a field of signed colour, c pixels per weight, revealed row by row
function field(g, vals, R, K, x, y, c, m, a = 1) {
  const rows = Math.ceil(R * clamp01(a));
  for (let r = 0; r < rows; r++) for (let k = 0; k < K; k++) { g.fillStyle = tone(vals[r * K + k], m, .08); g.fillRect(x + k * c, y + r * c, c - .7, c - .7); }
}

export default {
  box: [100, 590], live: true,
  steps: [
    { t: 'weights live in memory cells', c: 'ink', dur: 1 },
    { t: 'forward over all 8 letters at once', c: 'ink', dur: 1 },
    { t: 'error = p − one-hot', c: 'ink', dur: 1 },
    { t: 'one outer product per matrix, one combinator per row', c: 'ink', dur: 1.3 },
    { t: 'every 63 ticks: W += −grad / 2ᵏ', c: 'ink', dur: 1.3 },
  ],
  draw(g, S) {
    const t = S.data.trainer, parts = [weights, forward, error, outer, update], ST = S.seq ? 480 : 0;
    // (in a run on the front page, S.seq, the parts stand one under another, ST apart, and the frame moves down to each
    // as it builds: nothing clears, so each part grows below the one before; build_inline.py's STACK moves the crops)
    parts.forEach((f, i) => {   // each part clears before the next builds (but for what it hands on: carry())
      const a = ST ? S.a(i) : i ? clamp01((S.a(i) - .25) / .75) : S.a(0), vis = ST ? 1 : (i ? ease(clamp01((S.a(i) - .25) * 6)) : 1) * (i < 4 ? 1 - ease(clamp01(S.a(i + 1) * 4)) : 1);
      if (vis > 0 && S.a(i) > 0) { g.save(); if (ST) g.translate(0, i * ST); g.globalAlpha = vis; f(g, S, t, a); g.restore(); }
    });
    if (!ST) carry(g, S, t);
  },
};

// ---- 0: every weight, by matrix (master weights, 2^14 = 1.0); the update pulse passes over all of them
function weights(g, S, t, a) {
  const beat = a >= 1 && !S.seq ? Math.max(0, 1 - ((S.t % 2.6) / .5)) : 0, base = g.globalAlpha;
  BLOCKS.forEach(([name, x, y], i) => {
    const s = stag(a, i, BLOCKS.length, .45); if (s <= 0) return;
    const [R, Kc] = t.shapes[name];
    g.globalAlpha = base * ease(s * 1.5) * (1 - beat * .25);
    field(g, t.W[name], R, Kc, x, y, CW, t['_m' + name] || (t['_m' + name] = maxAbs(t.W[name])), s);
    g.globalAlpha = base * ease(s * 1.5);
    if (name.length > 1) Tsub(g, 'W', name[1], x, y + R * CW + 17, { size: 14 }); else T(g, name, x, y + R * CW + 17, { size: 14 });
    T(g, num(R * Kc), x + Kc * CW, y + R * CW + 16, { size: 10, color: P.muted, align: 'right' });
  });
  g.globalAlpha = base;
  const e = clamp01(a * 2 - 1), n = Object.values(t.shapes).reduce((s, [r, k]) => s + r * k, 0);
  bracket(g, GX0, GX1, 444, P.ink, e * 1.5); T(g, `${num(n)} weights, one memory cell each`, 300, 470, { size: 15, align: 'center', alpha: e });
}

// ---- 1: one forward pass, all 8 positions together: what each reads, its hidden state, what it predicts
function forward(g, S, t, a) {
  const pw = W / t.T, X = (p) => GX0 + p * pw, tg = t.seq.slice(1, t.T + 1), mH = t._mh || (t._mh = maxAbs(t.x2.flat()));
  const q0 = (pw - 8) / 4, yp0 = 212 + 4 * q0 + 12;
  // (row names end just short of the grid, so a long one grows into the margin and never into the cells)
  [['reads', 190], ['hidden', 212 + 2 * q0 + 3], ['guess', yp0 + 18], ['right', yp0 + 53], ['p', yp0 + 79]].forEach(([l, y]) => T(g, l, GX0 - 12, y, { caps: true, color: P.ink2, align: 'right', fit: GX0 - 16, alpha: ease(a * 2) }));
  T(g, `“${t.word}”, step ${num(t.step)}`, GX1, 152, { size: 10, color: P.muted, align: 'right', alpha: ease(a * 2) });
  for (let p = 0; p < t.T; p++) {
    const s = stag(a, p, t.T, .5), x = X(p), cw = pw - 8, s2 = clamp01(s * 2 - 1), ok = t.pred[p] === tg[p];
    if (s <= 0) continue;
    cell(g, x, 172, cw, 28, P.grey, { alpha: s, label: t.chars[t.seq[p]], size: 15 });
    const q = cw / 4;   // the 16 numbers this position carries into the output layer
    for (let k = 0; k < 16; k++) cell(g, x + (k % 4) * q, 212 + ((k / 4) | 0) * q, q - 2, q - 2, tone(t.x2[p][k], mH, .1), { alpha: clamp01(s * 2 - .5), r: 1.5 });
    const yp = 212 + 4 * q + 12;
    if (ok) cell(g, x, yp, cw, 28, P.ember1, { alpha: s2, label: t.chars[t.pred[p]], size: 15 });
    else if (!(p === 0 && S.a(2) > 0)) wrong(g, x, yp, cw, 28, t.chars[t.pred[p]], s2);   // (position 0's is carried on: carry())
    T(g, t.chars[tg[p]], x + cw / 2, yp + 54, { size: 15, color: P.ink2, align: 'center', alpha: s2 });
    const pr = t.probs[p][tg[p]] / 1024;
    cell(g, x, yp + 70, cw, 8, P.grey, { alpha: s2, r: 1.5 }); cell(g, x, yp + 70, Math.max(2, cw * pr), 8, P.ember1, { alpha: s2, r: 1.5 });
    T(g, pr.toFixed(2), x + cw / 2, yp + 96, { size: 12, color: P.ink2, align: 'center', alpha: s2 });
  }
  const e = clamp01(a * 2 - 1.1);
  bracket(g, GX0, GX1 - 8, yp0 + 110, P.ink, e * 1.5); T(g, `${Math.round(t.acc * 100)}% of letters right across the 40 words`, 300, yp0 + 136, { size: 15, align: 'center', alpha: e });
}

// ---- 2: the output error at position 0 (after ".", the right letter is the word's first)
function error(g, S, t, a) {
  const p = 0, y = t.seq[p + 1], pr = t.probs[p], dl = t.dl[p], V = t.chars.length, pt = W / V, bw = pt - 4, H = 74, pred = t.pred[p];
  const X = (j) => GX0 + j * pt, s0 = stag(a, 0, 3), s1 = stag(a, 1, 3), s2 = stag(a, 2, 3), ys = [236, 336, 446];
  T(g, 'p', LX, ys[0] - 4, { size: 15, color: P.ember, alpha: s0 }); T(g, 'y', LX, ys[1] - 4, { size: 15, alpha: s1 }); T(g, 'p − y', LX, ys[2] + 5, { size: 15, color: P.blue, alpha: s2 });
  ys.forEach((yy, i) => hair(g, GX0, yy, GX1 - 4, yy, P.rule, [s0, s1, s2][i], 1));
  for (let j = 0; j < V; j++) {
    const x = X(j), hp = H * pr[j] / 1024 * easeOut(s0), he = H * dl[j] / 1024 * easeOut(s2);
    if (hp > .4) cell(g, x, ys[0] - hp, bw, hp, P.ember1, { r: 1.5 });
    if (j === y) {   // the one-hot: the right letter's 1 (the 26 zeros draw nothing)
      cell(g, x, ys[1] - H * easeOut(s1), bw, H * easeOut(s1), P.faint, { alpha: s1, r: 1.5 });
      T(g, '1', x + bw / 2, ys[1] - H * easeOut(s1) - 6, { size: 11, color: P.ink, align: 'center', alpha: s1 });
    }
    if (Math.abs(he) > .4) cell(g, x, he > 0 ? ys[2] - he : ys[2], bw, Math.abs(he), dl[j] < 0 ? P.ember1 : P.blue1, { alpha: s2, r: 1.5 });
    T(g, t.chars[j], x + bw / 2, 548 + fsize(11) * .4, { size: 11, color: j === y || j === pred ? P.ink : P.muted, align: 'center', alpha: s0, weight: j === y || j === pred ? 700 : 400 });
  }
  // the two that matter: what it gave the letter it chose, and the right one
  const lab = (j, v, yy, c, al) => T(g, (v / 1024).toFixed(2), X(j) + bw / 2, yy, { size: 11, color: c, align: 'center', alpha: al });
  lab(pred, pr[pred], ys[0] - H * pr[pred] / 1024 - 6, P.ember, s0); lab(y, pr[y], ys[0] - Math.max(H * pr[y] / 1024, 2) - 6, P.ember, s0);
  lab(pred, dl[pred], ys[2] - H * dl[pred] / 1024 - 6, P.blue, s2); lab(y, dl[y], ys[2] - H * dl[y] / 1024 + 15, P.ember, s2);
  T(g, `reads “${t.chars[t.seq[p]]}”`, GX1, 152, { size: 10, color: P.muted, align: 'right', alpha: s0 });
}

// ---- 3: the output weights' gradient: error (27 × 8) times x2 (8 × 16), one row per combinator
function outer(g, S, t, a) {
  const c = 9.6, V = t.chars.length, row = t.seq[1], XL = GX0 + 28, XA = XL + 8 * c + 24, YA = 148, YL = YA + 8 * c + 24;
  const mX = maxAbs(t.x2.flat()), mD = maxAbs(t.dl.flat()), mG = maxAbs(t.gWh.flat()), s0 = stag(a, 0, 3, .5), s1 = stag(a, 1, 3, .5), base = g.globalAlpha;
  g.globalAlpha = base * s0; field(g, t.x2.flat(), t.T, 16, XA, YA, c, mX);
  g.globalAlpha = base; Tsub(g, 'x', 2, XA + 16 * c + 12, YA + 4 * c + 5, { size: 15, alpha: s0 }); T(g, '8 × 16', XA + 16 * c + 12, YA + 4 * c + 22, { size: 10, color: P.muted, alpha: s0 });
  g.globalAlpha = base * s1; for (let j = 0; j < V; j++) for (let p = 0; p < t.T; p++) { g.fillStyle = tone(t.dl[p][j], mD, .08); g.fillRect(XL + p * c, YL + j * c, c - .7, c - .7); }
  g.globalAlpha = base;
  for (let j = 0; j < V; j++) T(g, t.chars[j], XL - 7, YL + j * c + 7.5, { size: Math.min(fsize(9), c * 1.05), px: true, color: j === row ? P.blue : P.muted, align: 'right', alpha: s1 });   // (held to the rows' pitch)
  T(g, 'p − y', XL + 4 * c, YL - 8, { size: 14, color: P.ink2, align: 'center', alpha: s1 });
  // gradient rows appear one after another, each its row of the error times x2
  const done = clamp01(a * 1.6 - .5) * V;
  for (let j = 0; j < Math.floor(done + .999); j++) { g.globalAlpha = base * clamp01(done - j); for (let k = 0; k < 16; k++) { g.fillStyle = tone(t.gWh[j][k], mG, .08); g.fillRect(XA + k * c, YL + j * c, c - .7, c - .7); } }
  g.globalAlpha = base;
  // the right letter's row: one combinator
  const hr = clamp01(a * 2 - 1), yr = YL + row * c + c / 2 - .35, xe = XA + 16 * c;
  hair(g, xe + 6, yr, xe + 26, yr, P.blue, hr, 1, 1.5);
  const tw = T(g, `(p − y)[${t.chars[row]}] × `, xe + 32, yr + 5, { size: 14, color: P.blue, alpha: hr }); Tsub(g, 'x', 2, xe + 32 + tw, yr + 5, { size: 14, color: P.blue, alpha: hr });
  const yb = YL + V * c + 4, e = clamp01(done / V * 2 - 1);
  bracket(g, XA, xe - .7, yb, P.ink, clamp01(done / V * 2)); T(g, '∇', (XA + xe) / 2 - 16, yb + 26, { size: 15, align: 'right', alpha: e }); Tsub(g, 'W', 'h', (XA + xe) / 2 - 14, yb + 26, { size: 15, alpha: e }); T(g, '27 × 16', (XA + xe) / 2 + 22, yb + 25, { size: 10, color: P.muted, alpha: e });
}

// ---- 4: the update pulse: every weight += its gradient ÷ −2^k, all on the same tick
function update(g, S, t, a) {
  const row = t.seq[1], K = 16, cw = W / K, before = t.W.Wh.slice(row * K, row * K + K), after = t.Wh_after[row];
  const delta = before.map((b, k) => after[k] - b), grad = t.gWh[row], mW = maxAbs(before.concat(after)), mD = maxAbs(delta);
  let jm = 0; delta.forEach((d, k) => { if (Math.abs(d) > Math.abs(delta[jm])) jm = k; });
  const ys = [172, 232, 292], sn = clamp01(a * 2 - .8);
  [[before, mW], [delta, mD], [after, mW]].forEach(([v, m], i) => {
    const s = stag(clamp01(a / .6), i, 3, .5);
    for (let k = 0; k < K; k++) cell(g, GX0 + k * cw, ys[i] + (1 - s) * 5, cw - 3, 26, tone(v[k], m, .1), { alpha: s, label: k === jm ? num(v[k]) : null, size: 11 });
  });
  Tsub(g, 'W', 'h', LX, ys[0] + 18, { size: 15, alpha: ease(a * 3) }); T(g, 'Δ', LX, ys[1] + 18, { size: 15, alpha: ease(a * 3 - .6) });
  T(g, '+', GX0 + jm * cw + (cw - 3) / 2, ys[1] - 9, { size: 13, color: P.ink2, align: 'center', alpha: sn }); T(g, '=', GX0 + jm * cw + (cw - 3) / 2, ys[2] - 9, { size: 13, color: P.ink2, align: 'center', alpha: sn });
  bracket(g, GX0, GX1 - 3, ys[2] + 32, P.ink, sn * 1.5);
  T(g, `Δ = ${num(grad[jm])} ÷ −${num(t.div)} = ${num(delta[jm])}`, 300, ys[2] + 58, { size: 15, align: 'center', alpha: clamp01(a * 2 - 1) });
  // the clock: a cell per tick; on the last one the pulse lands on every weight
  const n = t.ticks, pt = W / n, ty = 420, pr = clamp01((a - .3) / .6), lit = Math.floor(pr * n);
  for (let i = 0; i < n; i++) cell(g, GX0 + i * pt, ty, pt - 2, 14, i === n - 1 && lit >= n - 1 ? P.blue : i < lit ? P.blue1 : P.grey, { alpha: ease(a * 3), r: 1.5 });
  const e = clamp01(a * 4 - 3);
  bracket(g, GX0, GX1 - 2, ty + 20, P.blue, e * 1.5); T(g, `tick ${n}: all ${num(3040)} weights at once`, 300, ty + 46, { size: 15, color: P.blue, align: 'center', alpha: e });
}

// a wrong guess: ink on white (blue is for positive values and winners)
function wrong(g, x, y, w, h, ch, al) {
  if (al <= 0) return;
  cell(g, x, y, w, h, '#ffffff', { alpha: al }); g.save(); g.globalAlpha *= al; g.strokeStyle = P.ink; g.lineWidth = 1.2; g.strokeRect(x + .6, y + .6, w - 1.2, h - 1.2); g.restore();
  T(g, ch, x + w / 2, y + h / 2 + 5.5, { size: 15, color: P.ink, align: 'center', alpha: al });
}

// ---- what each part hands to the next, moving from where it was to where the next part draws it (over the first
// part of that step, while the one before clears and the next builds around it)
function carry(g, S, t) {
  const W27 = t.chars.length, pt = W / W27, bw = pt - 4, H = 74, ys = [236, 336, 446];
  // 1 -> 2: the first position's guess, "S", wrong, becomes its bar among the 27 probabilities
  const a2 = S.a(2), a3 = S.a(3), a4 = S.a(4);
  if (a2 > 0 && a3 <= 0) {
    const pw = W / t.T, q0 = (pw - 8) / 4, yp = 212 + 4 * q0 + 12, j = t.pred[0], m = easeOut(clamp01(a2 / .45)), land = clamp01((a2 - .45) / .12);
    const hp = Math.max(2, H * t.probs[0][j] / 1024), x = lerp(GX0, GX0 + j * pt, m), y = lerp(yp, ys[0] - hp, m), w = lerp(pw - 8, bw, m), h = lerp(28, hp, m);
    if (land < 1) wrong(g, x, y, w, h, m < .5 ? t.chars[j] : "", 1 - land);
  }
  // 2 -> 3: the error at position 0 (27 bars) becomes column 0 of p − y in the outer product
  if (a3 > 0 && a4 <= 0 && a3 < .5) {
    const c = 9.6, XL = GX0 + 28, YL = 148 + 8 * c + 24, mD = maxAbs(t.dl.flat()), m = easeOut(clamp01(a3 / .4)), fade = 1 - clamp01((a3 - .38) / .1);
    for (let j = 0; j < W27; j++) {
      const he = H * t.dl[0][j] / 1024, x0 = GX0 + j * pt, y0 = he > 0 ? ys[2] - he : ys[2], h0 = Math.max(1, Math.abs(he));
      cell(g, lerp(x0, XL, m), lerp(y0, YL + j * c, m), lerp(bw, c - .7, m), lerp(h0, c - .7, m), m < .5 ? (t.dl[0][j] < 0 ? P.ember1 : P.blue1) : tone(t.dl[0][j], mD, .08), { alpha: fade * (Math.abs(t.dl[0][j]) > 4 || m > .3 ? 1 : 0), r: 1 });
    }
  }
  // 3 -> 4: the right letter's gradient row becomes Δ: divided by −2^k, so its signs flip as it lands
  if (a4 > 0 && a4 < .5) {
    const c = 9.6, XA = GX0 + 28 + 8 * c + 24, YL = 148 + 8 * c + 24, row = t.seq[1], K = 16, cw = W / K, mG = maxAbs(t.gWh.flat());
    const before = t.W.Wh.slice(row * K, row * K + K), delta = before.map((b, k) => t.Wh_after[row][k] - b), mD = maxAbs(delta), m = easeOut(clamp01(a4 / .4)), fade = 1 - clamp01((a4 - .38) / .1);
    for (let k = 0; k < K; k++) {
      const x = lerp(XA + k * c, GX0 + k * cw, m), y = lerp(YL + row * c, 232, m), w = lerp(c - .7, cw - 3, m), h = lerp(c - .7, 26, m);
      cell(g, x, y, w, h, tone(t.gWh[row][k], mG, .08), { alpha: fade * (1 - m) }); cell(g, x, y, w, h, tone(delta[k], mD, .1), { alpha: fade * m });
    }
  }
}
