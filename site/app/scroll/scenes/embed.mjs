// Embedding: token ">" and position 15 as one-hots, one neuron's column of the token and position tables, the two
// products that aren't zero, and the 288-vector all the neurons make. Real values (assets/app/scenes.json: embed).
import { C, K, MONO, text, box, strip, heat, maxAbs, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const COLS = 48, P = 11, CW = 10, X0 = 36, YT = 150, YP = 384;   // grid columns, pitch, cell, left, token / position grid tops
const cell = (k, y0) => [X0 + (k % COLS) * P, y0 + Math.floor(k / COLS) * P];

export default {
  box: [118, 560],
  steps: [
    { t: 'the token: one signal set to 1', c: 'ink' },
    { t: 'the position: one more', c: 'ink' },
    { t: 'neuron i holds column i of both tables', c: 'purple' },
    { t: 'only two products aren’t zero', c: 'amber' },
    { t: '288 neurons: the embedding of “>” at 15', c: 'blue' },
  ],
  draw(g, S) {
    const D = S.data.embed, e2 = S.e(2), e3 = S.e(3), e4 = S.e(4);
    const mE = maxAbs(D.colE), mP = maxAbs(D.colP), dim = 1 - e4 * .55;
    g.save(); g.globalAlpha = dim;
    grid(g, S.a(0), D.V, YT, (k) => D.colE[k], mE, D.tok, e2, e3);
    grid(g, S.a(1), D.T, YP, (k) => D.colP[k], mP, D.pos, e2, e3);
    g.restore();
    // labels over the grids: what the cells are, then whose column they hold
    const lab = (y, a, b, al) => { text(g, a, X0, y, { size: 11, color: C.muted, alpha: al * (1 - e2) }); text(g, b, X0, y, { size: 11, color: C.purple, alpha: al * e2 }); };
    lab(YT + 16 * P + 14, `${D.V} token signals`, `column ${D.i} of the token table`, ease(S.a(0) * 2) * dim);
    lab(YP + 6 * P + 14, `${D.T} position signals`, `column ${D.i} of the position table`, ease(S.a(1) * 2) * dim);
    // the two ones
    const [tx, ty] = cell(D.tok, YT), [px, py] = cell(D.pos, YP);
    callout(g, tx, ty, `“${D.tokText}” = 1`, e2 > .5 ? num(D.e) : null, ease(S.a(0) * 1.6 - .5) * dim, 'right');
    callout(g, px, py, `${D.pos} = 1`, e2 > .5 ? num(D.p) : null, ease(S.a(1) * 1.6 - .5) * dim, 'right');
    // the sum
    const s3 = ease(S.a(3) * 1.5 - .4);
    const yq = YP + 6 * P + 64;
    text(g, `${num(D.e)} + ${num(D.p)} = ${num(D.e + D.p)}`, 300, yq, { size: 16, color: C.ink, align: 'center', alpha: s3 * (1 - e4), weight: 600 });
    text(g, `neuron ${D.i}`, 300, yq + 20, { size: 11, color: C.muted, align: 'center', alpha: s3 * (1 - e4) });
    // all 288 neurons
    if (e4 > 0) {
      const ys = yq - 14, w = 528, x = X0, cw = w / D.d;
      strip(g, x, ys, w, 30, D.x0, maxAbs(D.x0), easeOut(S.a(4) * 1.4));
      const on = ease(S.a(4) * 1.5 - .5);
      box(g, x + D.i * cw - 2, ys - 3, cw + 4, 36, { fill: null, stroke: C.ink, lw: 1.5, r: 2, alpha: on });
      text(g, num(D.x0[D.i]), x + D.i * cw + cw / 2, ys - 9, { size: 11, color: C.ink, align: 'center', alpha: on, weight: 600 });
      text(g, '0', x, ys + 46, { size: 10, color: C.muted, alpha: on });
      text(g, String(D.d - 1), x + w, ys + 46, { size: 10, color: C.muted, align: 'right', alpha: on });
      text(g, 'neuron', x + w / 2, ys + 46, { size: 10, color: C.muted, align: 'center', alpha: on });
    }
  },
};

// n cells; one lit (the one-hot); with the column's values as colours from step 2; from step 3 only the lit one stays
function grid(g, a, n, y0, val, m, lit, e2, e3) {
  if (a <= 0) return;
  const rows = Math.ceil(n / COLS);
  for (let k = 0; k < n; k++) {
    const s = clamp01(a * 2.2 - Math.floor(k / COLS) / rows * 1.2);
    if (s <= 0) continue;
    const [x, y] = cell(k, y0), on = k === lit;
    g.globalAlpha = s; g.fillStyle = '#e3e1da'; g.fillRect(x, y, CW, CW);
    const h = e2 * (on ? 1 : 1 - e3 * .9);
    if (h > 0) { g.globalAlpha = s * h; g.fillStyle = heat(val(k), m); g.fillRect(x, y, CW, CW); }
    if (on) { g.globalAlpha = s; g.strokeStyle = C.ink; g.lineWidth = 1.6; g.strokeRect(x - 1, y - 1, CW + 2, CW + 2); if (e2 < 1) { g.globalAlpha = s * (1 - e2); g.fillStyle = C.ink; g.fillRect(x, y, CW, CW); } }
  }
  g.globalAlpha = 1;
}
function callout(g, x, y, a, b, al, side) {
  if (al <= 0) return;
  const lx = x + CW / 2, ly = y - 8;
  g.save(); g.globalAlpha *= al; g.strokeStyle = C.ink2; g.lineWidth = 1; g.beginPath(); g.moveTo(lx, y - 1); g.lineTo(lx, ly - 4); g.stroke(); g.restore();
  g.save(); g.font = `600 ${11.5 * K.boost}px ${MONO}`; const wa = g.measureText(a).width, wb = b ? g.measureText(`× ${b}`).width + 8 : 0; g.restore();
  const left = lx + 4 + wa + wb > 590, x0 = left ? lx - 4 - wa - wb : lx + 4;   // flip to the left near the edge
  text(g, a, x0, ly - 6, { size: 11.5, color: C.ink, alpha: al, weight: 600 });
  if (b) text(g, `× ${b}`, x0 + wa + 8, ly - 6, { size: 11.5, color: C.purple, alpha: al });
}
