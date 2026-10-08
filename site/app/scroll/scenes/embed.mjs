// Embedding. The token and its position arrive as one-hots: one square lit among 768, one among 256. A neuron's
// constant combinator holds one column of both tables, so every square has a weight under it; multiplied by the
// one-hots only the two lit squares survive, and their sum is that neuron's output. 288 neurons make the vector.
// Real values (assets/app/scenes.json: embed): token ">" at position 15, the neuron with the largest output.
import { P, LX, GX0, GX1, T, Tsub, band, bracket, hair, tone, ease, easeOut, clamp01, num, maxAbs } from '../kit.mjs';

const COLS = 48, PT = (GX1 - GX0) / COLS, SQ = PT - 2, YT = 176, YP = 380;   // grid columns, pitch, square, token / position grid tops
const at = (k, y0) => [GX0 + (k % COLS) * PT, y0 + ((k / COLS) | 0) * PT];

export default {
  box: [120, 548],
  steps: [
    { t: 'the token: one signal set to 1', c: 'ink' },
    { t: 'the position: one more', c: 'ink' },
    { t: 'a neuron holds one column of both tables', c: 'ink', dur: 1 },
    { t: 'only two products are not zero', c: 'ink', dur: 1 },
    { t: '288 neurons: the embedding of “>” at 15', c: 'ink', dur: 1 },
  ],
  draw(g, S) {
    const D = S.data.embed, e2 = S.e(2), e3 = S.e(3), e4 = S.e(4);
    const mE = D._mE || (D._mE = maxAbs(D.colE)), mP = D._mP || (D._mP = maxAbs(D.colP)), dim = 1 - e4 * .5;
    g.save(); g.globalAlpha = dim;
    grid(g, S.a(0), D.V, YT, D.colE, mE, D.tok, P.ember, e2, e3);
    grid(g, S.a(1), D.T, YP, D.colP, mP, D.pos, P.blue, e2, e3);
    // how many signals each grid is, and whose column it holds
    const rowsT = Math.ceil(D.V / COLS), rowsP = Math.ceil(D.T / COLS);
    T(g, num(D.V), GX1, YT + rowsT * PT + 11, { size: 10, color: P.muted, align: 'right', alpha: ease(S.a(0) * 2) });
    T(g, num(D.T), GX1, YP + rowsP * PT + 11, { size: 10, color: P.muted, align: 'right', alpha: ease(S.a(1) * 2) });
    Tsub(g, 'E', D.i, LX, YT + 13, { size: 15, alpha: e2 }); Tsub(g, 'P', D.i, LX, YP + 13, { size: 15, alpha: e2 });
    // the two ones, and from step 3 the weights under them
    mark(g, at(D.tok, YT), `“${D.tokText}” = 1`, num(D.e), P.ember, ease(S.a(0) * 1.6 - .5), e3);
    mark(g, at(D.pos, YP), `${D.pos} = 1`, num(D.p), P.blue, ease(S.a(1) * 1.6 - .5), e3);
    g.restore();
    // the neuron's output: the two survivors, added
    const yb = YP + rowsP * PT + 22, s3 = clamp01(S.a(3) * 2 - .9) * (1 - e4), xm = 300;
    bracket(g, GX0, GX1, yb, P.ink, clamp01(S.a(3) * 2 - .5), 1 - e4);
    const parts = [[num(D.e), P.ember], [' + ', P.ink2], [num(D.p), P.blue], [` = ${num(D.e + D.p)}`, P.ink]];
    let x = xm - 76; Tsub(g, 'x', D.i, x - 46, yb + 27, { size: 16, alpha: s3 }); T(g, '=', x - 18, yb + 27, { size: 16, alpha: s3 });
    for (const [t, c] of parts) x += T(g, t, x, yb + 27, { size: 16, color: c, alpha: s3 }) || 0;
    // all 288 neurons
    if (e4 > 0) {
      const ys = yb + 10, cw = (GX1 - GX0) / D.d, on = ease(S.a(4) * 1.5 - .5), mx = GX0 + D.i * cw + cw / 2;
      T(g, 'x', LX, ys + 14, { size: 15, alpha: e4 });
      band(g, GX0, ys, GX1 - GX0, 18, D.x0, maxAbs(D.x0), { t: easeOut(S.a(4) * 1.4) });
      hair(g, mx, ys - 20, mx, ys + 18, P.ember, 1, on, 2); hair(g, mx - 4, ys - 20, mx + 4, ys - 20, P.ember, 1, on, 2);
      Tsub(g, 'x', D.i, mx + 10, ys - 12, { size: 13, color: P.ember, alpha: on });
      bracket(g, GX0, GX1, ys + 24, P.ink, on * 1.5); T(g, String(D.d), 300, ys + 50, { size: 15, align: 'center', alpha: on });
    }
  },
};

// n squares, one lit (the one-hot). From step 2 each shows the neuron's weight for that signal; from step 3 only the
// lit one keeps it, because every other signal is absent
function grid(g, a, n, y0, col, m, lit, hue, e2, e3) {
  if (a <= 0) return;
  const rows = Math.ceil(n / COLS), base = g.globalAlpha;
  for (let k = 0; k < n; k++) {
    const c = k % COLS, r = (k / COLS) | 0, s = clamp01((a * 1.8 - (c + r * 2) / (COLS + rows * 2)) * 5);
    if (s <= 0) continue;
    const [x, y] = at(k, y0), on = k === lit, h = e2 * (on ? 1 : 1 - e3 * .88);
    const sq = (fill, al) => { g.globalAlpha = base * al; g.fillStyle = fill; g.beginPath(); g.roundRect ? g.roundRect(x, y, SQ, SQ, 1.5) : g.rect(x, y, SQ, SQ); g.fill(); };
    sq(P.grey, s);
    if (h > 0) sq(tone(col[k], m, .12), s * h);
    if (on && e2 < 1) sq(hue, s * (1 - e2));
  }
  g.globalAlpha = base;
}
// the lit square's marker: a short line up from it, what the signal is, and (from step 3) the weight it picks out
function mark(g, [x, y], label, val, hue, al, e3) {
  if (al <= 0) return;
  const mx = x + SQ / 2, top = y - 18, left = mx > 480;
  hair(g, mx, top, mx, y - 1, hue, 1, al, 2); hair(g, mx - 4, top, mx + 4, top, hue, 1, al, 2);
  const w = T(g, label, left ? mx - 10 : mx + 10, top + 9, { size: 13, color: hue, align: left ? 'right' : 'left', alpha: al });
  T(g, `× ${val}`, left ? mx - 18 - w : mx + 18 + w, top + 9, { size: 13, color: P.ink2, align: left ? 'right' : 'left', alpha: al * e3 });
}
