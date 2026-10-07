// §5 Step 2: embeddings. A one-hot dotted with a weight column picks one number.
import { Scene, C, at, PW, PH, F, cells, combinator, arrowTo } from './_kit.mjs';

export default function (data) {
  const m = data.model, b = data.belt;
  const s = new Scene('embed');
  {
    const [x, y] = at(0);
    s.panel('e1', x, y, PW, PH, { title: '1. Embedding = one dot product', question: 'How do you look up a row without indexing?' });
    const Z = 50, G = 4, step = Z + G, tx = x + 60, px = x + 400;
    const hot = (v) => (v === 1 ? F.yellow : F.empty);
    // the input wire: a one-hot token + a one-hot position
    s.text(tx, y + 124, 'input wire: two one-hots', { size: 20, stroke: F.residInk });
    cells(s, tx, y + 196, [null, null, 1, null, null, '…'], { size: Z, fill: (i, v) => hot(v), labels: ['0', '1', String(b.id), '', '', ''] });
    cells(s, px, y + 196, [null, 1, null, null, '…'], { size: Z, fill: (i, v) => hot(v), labels: ['p0', 'p1', '', '', ''] });
    s.bracket(tx, tx + 6 * step - G, y + 256, '', { h: -10, stroke: C.muted, width: 1.6 });
    s.text(tx + (6 * step) / 2, y + 266, `${m.V} token signals`, { size: 18, align: 'center', stroke: C.muted });
    s.bracket(px, px + 5 * step - G, y + 256, '', { h: -10, stroke: C.muted, width: 1.6 });
    s.text(px + (5 * step) / 2, y + 266, `${m.T} position signals`, { size: 18, align: 'center', stroke: C.muted });
    // the weight column of neuron i
    s.text(tx, y + 440, "neuron i's constant combinator: column i of both tables", { size: 20, stroke: F.weightInk });
    const sub = (n) => String(n).replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]);
    cells(s, tx, y + 372, ['E₀', 'E₁', `E${sub(b.id)}`, '', '', '…'], { size: Z, fill: F.weight, textSize: 15 });
    cells(s, px, y + 372, ['P₀', 'P₁', '', '', '…'], { size: Z, fill: F.weight, textSize: 15 });
    // the two products that survive: red outlines around each 1 and its weight
    // (two boxes per pair, joined by a dashed line, so they don't cut through the labels between them)
    for (const cx of [tx + 2 * step, px + step]) {
      s.rect(cx - 6, y + 191, Z + 12, Z + 11, { stroke: C.red, strokeWidth: 2.4, roughness: 1 });
      s.rect(cx - 7, y + 365, Z + 14, Z + 14, { stroke: C.red, strokeWidth: 2.4, roughness: 1 });
      s.line([[cx + Z / 2, y + 296], [cx + Z / 2, y + 363]], { stroke: C.red, strokeWidth: 2, strokeStyle: 'dashed' });
    }
    combinator(s, x + 720, y + 270, 'each × each → x_{i}', { w: 230 });
    arrowTo(s, x + 680, y + 221, x + 716, y + 282);
    arrowTo(s, x + 680, y + 397, x + 716, y + 322);
    arrowTo(s, x + 960, y + 300, x + 1010, y + 300);
    cells(s, x + 1022, y + 275, ['x_{i}'], { fill: F.resid, size: 50 });
    s.text(x + 720, y + 380, 'every other product is 0 × w = 0,\nso the dot product just picks\ntwo numbers and adds them', { size: 21, stroke: C.red });
    s.mathBox(tx, y + 500, 560, 130);
    s.lines(tx + 24, y + 518, [`x_{i} = E[${b.id}, i] + P[1, i]`, `× ${m.d} neurons → x: [${m.d}]`], { size: 24 });
  }
  return s;
}
