// Embedding. The token and its position arrive as one-hots: one square lit among 768, one among 256. A neuron's
// constant combinator holds one column of both tables, so every square has a weight under it; multiplied by the
// one-hots, every other square's product is zero (they shrink away), and the two weights that are left drop into the
// neuron's slot of x and add. 288 neurons make the vector.
// Real values (assets/app/scenes.json: embed): token ">" at position 15.
import { P, LX, GX0, GX1, T, Tsub, cell, band, bracket, hair, tone, stag, ease, easeOut, lerp, clamp01, num, maxAbs } from '../kit.mjs';

const COLS = 48, PT = (GX1 - GX0) / COLS, SQ = PT - 2, YT = 200, YP = 418;   // grid columns, pitch, square, token / position grid tops
const at = (k, y0) => [GX0 + (k % COLS) * PT, y0 + ((k / COLS) | 0) * PT];
const LW = 52, LP = 56, LN = 8, LY = 534, BY = 592;                          // the lens: cell width, pitch, cells, top; the band
const lx = (j) => 300 - (LN * LP - (LP - LW)) / 2 + j * LP;

export default {
  box: [150, 652],
  steps: [
    { t: 'the token: one signal set to 1', c: 'ink' },
    { t: 'the position: one more', c: 'ink' },
    { t: 'a neuron holds one column of both tables', c: 'ink', dur: 1.6 },
    { t: 'only two products are not zero', c: 'ink', dur: 1.8 },
    { t: 'they add up in the neuron’s slot of x', c: 'ink', dur: 2.2 },
  ],
  draw(g, S) {
    const D = S.data.embed, e2 = S.e(2), a3 = S.a(3), a4 = S.a(4);
    const mE = D._mE || (D._mE = maxAbs(D.colE)), mP = D._mP || (D._mP = maxAbs(D.colP));
    // what each grid is
    T(g, `${num(D.V)} token signals`, GX0, YT - 30, { caps: true, color: P.ink2, alpha: ease(S.a(0) * 3) });
    T(g, `${num(D.T)} position signals`, GX0, YP - 30, { caps: true, color: P.ink2, alpha: ease(S.a(1) * 3) });
    grid(g, S.a(0), D.V, YT, D.colE, mE, D.tok, P.blue, e2, a3);
    grid(g, S.a(1), D.T, YP, D.colP, mP, D.pos, P.ink, e2, a3);
    Tsub(g, 'E', D.i, LX, YT + 9, { size: 15, alpha: e2 }); Tsub(g, 'P', D.i, LX, YP + 9, { size: 15, alpha: e2 });
    // the two ones, and from step 3 the weights they pick out
    const w3 = clamp01(a3 * 2.5 - 1.2);
    mark(g, at(D.tok, YT), `“${D.tokText}” = 1`, num(D.e), P.blue, ease(S.a(0) * 1.6 - .5), w3);
    mark(g, at(D.pos, YP), `${D.pos} = 1`, num(D.p), P.ink, ease(S.a(1) * 1.6 - .5), w3);
    if (a4 > 0) neuron(g, D, a4);
  },
};

// n squares, one lit (the one-hot). From step 2 each shows the neuron's weight for that signal; in step 3 the others
// shrink away, because their signals are absent and their products zero
function grid(g, a, n, y0, col, m, lit, hue, e2, a3) {
  if (a <= 0) return;
  const rows = Math.ceil(n / COLS), base = g.globalAlpha;
  for (let k = 0; k < n; k++) {
    const c = k % COLS, r = (k / COLS) | 0, s = clamp01((a * 1.8 - (c + r * 2) / (COLS + rows * 2)) * 5);
    if (s <= 0) continue;
    const [x, y] = at(k, y0), on = k === lit, z = on ? 0 : ease(clamp01((a3 * 1.7 - (c + r * 2) / (COLS + rows * 2)) * 2.2));
    const q = SQ * (1 - .72 * z), o = (SQ - q) / 2;
    const sq = (fill, al) => { g.globalAlpha = base * al; g.fillStyle = fill; g.beginPath(); g.roundRect ? g.roundRect(x + o, y + o, q, q, 1.5 * (1 - z) + .5) : g.rect(x + o, y + o, q, q); g.fill(); };
    sq(P.grey, s);
    if (on) { sq(hue, s); continue; }
    if (e2 > 0) sq(tone(col[k], m, .12), s * e2 * (1 - z));
  }
  g.globalAlpha = base;
}
// the lit square's marker: a short line up from it, what the signal is, and the weight it picks out
function mark(g, [x, y], label, val, hue, al, w) {
  if (al <= 0) return;
  const mx = x + SQ / 2, top = y - 18, left = mx > 480;
  hair(g, mx, top, mx, y - 1, hue, 1, al, 2); hair(g, mx - 4, top, mx + 4, top, hue, 1, al, 2);
  if (!left) { const tw = T(g, label, mx + 10, top + 9, { size: 13, color: hue, alpha: al }); T(g, `× ${val}`, mx + 18 + tw, top + 9, { size: 13, color: P.ink, alpha: al * w }); return; }
  // (on the right edge the words end at the line, so the label makes room as the weight comes in)
  const vw = T(g, `× ${val}`, mx - 10, top + 9, { size: 13, color: P.ink, align: 'right', alpha: al * w });
  T(g, label, mx - 10 - (vw + 8) * ease(w), top + 9, { size: 13, color: hue, align: 'right', alpha: al });
}
// step 4: x, with a lens on the eight neurons around this one; the two weights drop into its slot and add
function neuron(g, D, a) {
  const n = D.d, cw = (GX1 - GX0) / n, j0 = Math.max(0, Math.min(n - LN, D.i - 3)), mx = maxAbs(D.x0), mid = lx(D.i - j0) + LW / 2;
  const sb = clamp01(a / .3), wl = clamp01((a - .1) / .2);
  T(g, 'x', LX, BY + 13, { size: 15, alpha: sb });
  band(g, GX0, BY, GX1 - GX0, 16, D.x0, mx, { t: easeOut(sb), floor: .1 });
  // the lens: where it sits on the band, then its cells with their real values
  const b0 = GX0 + j0 * cw, b1 = GX0 + (j0 + LN) * cw;
  hair(g, b0, BY - 1, lx(0), LY + 28, P.rule, wl); hair(g, b1, BY - 1, lx(LN - 1) + LW, LY + 28, P.rule, wl);
  hair(g, b0, BY - 3, b1, BY - 3, P.ink2, wl, 1, 1.5);
  for (let j = 0; j < LN; j++) {
    const k = j0 + j, s = stag(wl, j, LN, .5), me = k === D.i;
    T(g, String(k), lx(j) + LW / 2, LY - 8, { size: 10, color: me ? P.ember : P.muted, align: 'center', alpha: s });
    if (!me) cell(g, lx(j), LY, LW, 28, tone(D.x0[k], mx, .12), { alpha: s, label: num(D.x0[k]), size: 12 });
    else cell(g, lx(j), LY, LW, 28, P.pale, { alpha: s });
  }
  // the two weights fall into the slot, one after the other; the slot shows what it holds
  const [tx, ty] = at(D.tok, YT), [px, py] = at(D.pos, YP), f1 = clamp01((a - .22) / .3), f2 = clamp01((a - .48) / .28), held = f2 >= 1 ? D.e + D.p : f1 >= 1 ? D.e : null;
  if (held !== null) cell(g, lx(D.i - j0), LY, LW, 28, f2 >= 1 ? P.ember1 : tone(held, mx, .12), { label: num(held), size: 12, color: P.ink });
  hair(g, mid, LY + 30, GX0 + (D.i + .5) * cw, BY - 3, P.ember, clamp01(f2 * 2 - 1), 1, 1.5);
  [[f1, tx, ty, D.e], [f2, px, py, D.p]].forEach(([f, x, y, v]) => {
    if (f <= 0 || f >= 1) return;
    const e = ease(f);
    T(g, num(v), lerp(x + SQ / 2, mid, e), lerp(y - 9, LY + 18, e) - Math.sin(Math.PI * e) * 24, { size: 14, color: P.ink, align: 'center', alpha: clamp01(f * 6) });
  });
  // after a beat, the sum written out
  const e = clamp01((a - .84) / .16);
  const parts = [[num(D.e), P.ink], [' + ', P.ink2], [num(D.p), P.ink], [` = ${num(D.e + D.p)}`, P.ember], [`  (${((D.e + D.p) / 256).toFixed(2)})`, P.ink2]];
  const xw = T(g, 'x', -1e4, -1e4, { size: 16 }) + T(g, String(D.i), -1e4, -1e4, { size: 16 * .66 }) + 1, ew = T(g, ' = ', -1e4, -1e4, { size: 16 });
  let x = 300 - (xw + ew + parts.reduce((s, [t]) => s + T(g, t, -1e4, -1e4, { size: 16 }), 0)) / 2;
  Tsub(g, 'x', D.i, x, LY - 30, { size: 16, alpha: e }); x += xw; x += T(g, ' = ', x, LY - 30, { size: 16, alpha: e }) || ew;
  for (const [t, c] of parts) x += T(g, t, x, LY - 30, { size: 16, color: c, alpha: e }) || 0;
  bracket(g, GX0, GX1, BY + 22, P.ink, clamp01(sb * 2 - 1) * 1.5); T(g, `${n} neurons`, 300, BY + 48, { size: 15, align: 'center', alpha: clamp01(sb * 2 - 1) });
}
