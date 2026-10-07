// §15 In-game training: one SGD step in combinators.
import { Scene, C, at, PW, PH, F, cells, arrowTo } from './_kit.mjs';

export default function (data) {
  const tr = data.trainer;
  const s = new Scene('trainer');
  {
    const [x, y] = at(0);
    s.panel('g1', x, y, PW, PH + 60, { title: '1. One SGD step in combinators', question: 'Where does each weight’s update come from?' });
    // 1. output gradient
    s.text(x + 60, y + 124, 'softmax output − the right answer = the error', { size: 21 });
    cells(s, x + 60, y + 176, ['p_{0}', 'p_{1}', 'p_{2}', 'p_{3}'], { fill: F.grey, size: 54, textSize: 18 });
    s.text(x + 292, y + 186, '−', { size: 34 });
    cells(s, x + 330, y + 176, ['0', '0', '1', '0'], { fill: (i) => (i === 2 ? F.good : '#ffffff'), size: 54 });
    s.text(x + 330, y + 238, 'one-hot of the next letter', { size: 17, stroke: F.goodInk });
    s.text(x + 562, y + 186, '=', { size: 34 });
    cells(s, x + 600, y + 176, ['p_{0}', 'p_{1}', 'p_{2} − 1', 'p_{3}'], { fill: F.grey, size: 54, textSize: 12 });
    s.text(x + 840, y + 186, 'dl', { size: 26 });
    // 2. outer product
    s.text(x + 60, y + 300, 'backprop gives an error per row; times the input gives one gradient per weight', { size: 20 });
    cells(s, x + 70, y + 360, ['', '', '', ''], { fill: F.grey, size: 34, vertical: true });
    s.text(x + 70, y + 520, 'error', { size: 17, stroke: C.muted });
    s.text(x + 130, y + 420, '×', { size: 30 });
    cells(s, x + 170, y + 420, ['', '', '', '', ''], { fill: F.resid, size: 34 });
    s.text(x + 170, y + 462, 'input h', { size: 17, stroke: F.residInk });
    s.fatArrow(x + 370, y + 437, x + 440, y + 437, {});
    for (let i = 0; i < 4; i++) cells(s, x + 460, y + 360 + i * 38, ['', '', '', '', ''], { fill: F.weight, size: 34 });
    s.text(x + 460, y + 520, 'gradient: one combinator per row', { size: 17, stroke: F.weightInk });
    // 3. the update
    s.arrow([[x + 660, y + 437], [x + 780, y + 437]], { stroke: F.optInk, strokeWidth: 4, roughness: 0.6 });
    s.text(x + 668, y + 380, `÷ −${tr.div}`, { size: 22, stroke: F.optInk });
    for (let i = 0; i < 4; i++) cells(s, x + 800, y + 360 + i * 38, ['', '', '', '', ''], { fill: F.weight, size: 34, stroke: F.optInk });
    s.text(x + 800, y + 520, 'W: memory cells', { size: 17, stroke: F.weightInk });
    s.text(x + 1004, y + 380, `once per step\n(${tr.ticks} ticks):\nW += grad ÷ −${tr.div}`, { size: 20, stroke: F.optInk });
    s.mathBox(x + 60, y + 568, 1100, 124);
    s.lines(x + 84, y + 582, ['∂L/∂logits = p − onehot(y)       ∂L/∂W = error ⊗ input       W ← W − lr · ∂L/∂W',
      [`all ${tr.params.toLocaleString('en-US')} weights update on the same tick: plain SGD, learning rate 2^{−${tr.LR}}`, { size: 19, stroke: C.red }],
      [`÷ ${tr.div} is that 2^{−${tr.LR}} plus the fixed-point scales of gradient and weight (embedding rows: ÷ ${tr.div_emb})`, { size: 19, stroke: C.red }]], { size: 21 });
  }
  return s;
}
