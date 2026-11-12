// §3 Factorio is a computer made of numbered wires: one combinator = one neuron; a layer = neurons side by side.
import { Scene, C, at, PW, PH, F, cells, combinator, arrowTo } from './_kit.mjs';

export default function (data) {
  const m = data.model;
  const s = new Scene('neuron');

  // ---------------------------------------------------------------- n1: one dot product in one entity
  {
    const [x, y] = at(0);
    s.panel('n1', x, y, PW, PH, { title: '1. One neuron', question: 'How does a wire do a dot product?' });
    // the two input wires, as vectors of signals
    s.text(x + 50, y + 140, 'red wire: x', { size: 22, stroke: C.red });
    cells(s, x + 60, y + 210, [3, -1, 2], { fill: F.resid, labels: ['A', 'B', 'C'] });
    s.text(x + 50, y + 300, 'green wire: w', { size: 22, stroke: F.goodInk });
    cells(s, x + 60, y + 340, [2, 4, 1], { fill: F.weight });
    s.text(x + 50, y + 410, 'weights live in a\nconstant combinator', { size: 18, stroke: C.muted });
    // the combinator
    s.fatArrow(x + 250, y + 290, x + 360, y + 290, {});
    combinator(s, x + 375, y + 258, 'each × each → N', { w: 250 });
    s.text(x + 500, y + 335, 'arithmetic combinator', { size: 17, align: 'center', stroke: C.muted });
    // the products and the sum
    arrowTo(s, x + 630, y + 287, x + 700, y + 287);
    s.text(x + 712, y + 205, 'matching signals\nmultiply…', { size: 18, stroke: C.muted });
    cells(s, x + 712, y + 264, [6, -4, 2], { fill: F.grey, labels: ['', '', ''] });
    s.bracket(x + 712, x + 858, y + 326, '', { h: -10 });
    s.text(x + 785, y + 340, '…and add up', { size: 18, align: 'center', stroke: C.muted });
    arrowTo(s, x + 870, y + 287, x + 950, y + 287);
    s.text(x + 1010, y + 225, 'one signal', { size: 18, align: 'center', stroke: C.muted });
    cells(s, x + 985, y + 264, [4], { fill: F.resid, size: 52 });
    s.text(x + 1046, y + 276, 'N', { size: 22 });
    // the math, where it happens
    s.mathBox(x + 60, y + 500, 520, 120);
    s.lines(x + 84, y + 518, ['N = Σ_{s} x[s] · w[s]', '(3, −1, 2) · (2, 4, 1) = 4'], { size: 24 });
    s.text(x + 640, y + 512, 'one entity = one neuron', { size: 26, stroke: C.red });
    s.text(x + 640, y + 556, `a wire holds up to ${m.signals.toLocaleString('en-US')} signals,\nso up to ${m.signals.toLocaleString('en-US')} inputs`, { size: 20, stroke: C.red });
  }

  // ---------------------------------------------------------------- n2: a layer is neurons side by side
  {
    const [x, y] = at(1);
    s.panel('n2', x, y, PW, PH, { title: '2. A layer', question: 'Where do the outputs go?' });
    // input wire across the top
    s.text(x + 50, y + 118, `x: ${m.d} signals on one wire`, { size: 20, stroke: F.residInk });
    cells(s, x + 60, y + 160, ['', '', '', '', '', '', '', '', '', '', '', '…'], { fill: F.resid, size: 34 });
    s.line([[x + 60, y + 214], [x + 760, y + 214]], { stroke: C.red, strokeWidth: 3 });
    // four neurons tapping it
    const nx = [x + 80, x + 260, x + 440, x + 620];
    nx.forEach((cx, i) => {
      s.line([[cx + 60, y + 214], [cx + 60, y + 262]], { stroke: C.red, strokeWidth: 2 });
      cells(s, cx, y + 266, ['', '', ''], { fill: F.weight, size: 22, gap: 2, vertical: true });
      s.text(cx - 6, y + 340, `w${['₁', '₂', '₃', '₄'][i]}`, { size: 18, align: 'right', stroke: F.weightInk });
      combinator(s, cx + 30, y + 270, `× → y${['₁', '₂', '₃', '₄'][i]}`, { w: 110, h: 52, size: 18 });
      s.line([[cx + 85, y + 322], [cx + 85, y + 420]], { stroke: C.ink, strokeWidth: 2 });
    });
    s.text(x + 820, y + 290, `… × ${m.ff.toLocaleString('en-US')} in an MLP layer`, { size: 19, stroke: C.muted });
    // shared output wire
    s.line([[x + 140, y + 420], [x + 760, y + 420]], { stroke: C.ink, strokeWidth: 3 });
    s.fatArrow(x + 450, y + 432, x + 450, y + 488, {});
    cells(s, x + 330, y + 500, ['y₁', 'y₂', 'y₃', 'y₄', '…'], { fill: F.resid, size: 46 });
    s.text(x + 600, y + 512, 'y = W x, one signal per neuron', { size: 21 });
    s.text(x + 860, y + 345, 'a wire adds everything\nconnected to it, so the\noutputs just sit side by\nside: a new vector', { size: 21, stroke: C.red });
    s.mathBox(x + 60, y + 590, 1080, 66);
    s.text(x + 84, y + 606, 'a matrix–vector product = one combinator per row of W, all reading the same wire', { size: 21 });
  }
  return s;
}
