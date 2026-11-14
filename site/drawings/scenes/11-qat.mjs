// §11 Training: quantization-aware training. Integer forward pass, straight-through backward pass.
import { Scene, C, at, PW, PH, F, cells, combinator, arrowTo } from './_kit.mjs';

export default function () {
  const s = new Scene('qat');
  {
    const [x, y] = at(0);
    s.panel('q1', x, y, PW, PH, { title: '1. Training through rounding', question: 'How does a gradient get past round()?' });
    s.text(x + 60, y + 130, 'forward: exactly the circuit’s integers', { size: 21 });
    const ry = y + 180;
    cells(s, x + 60, ry, ['', '', '…'], { fill: F.weight, size: 44 });
    s.text(x + 60, ry + 54, 'W (float)', { size: 18, stroke: F.weightInk });
    arrowTo(s, x + 206, ry + 22, x + 246, ry + 22);
    combinator(s, x + 252, ry - 6, 'round(W·2^{s})\nclamp ±127', { w: 200, h: 70, size: 17 });
    arrowTo(s, x + 456, ry + 22, x + 496, ry + 22);
    cells(s, x + 502, ry, ['', '', '…'], { fill: F.weight, size: 44 });
    s.text(x + 502, ry + 54, 'int8', { size: 18, stroke: F.weightInk });
    arrowTo(s, x + 648, ry + 22, x + 688, ry + 22);
    combinator(s, x + 694, ry - 6, 'x @ Wᵀ', { w: 130, h: 70, size: 18 });
    arrowTo(s, x + 828, ry + 22, x + 868, ry + 22);
    combinator(s, x + 874, ry - 6, 'floor(· / 2^{s})', { w: 170, h: 70, size: 17 });
    arrowTo(s, x + 1048, ry + 22, x + 1088, ry + 22);
    cells(s, x + 1094, ry, ['y'], { fill: F.resid, size: 44 });
    // backward: straight through
    const by = y + 330;
    s.text(x + 60, by - 20, 'backward: as if round() and floor() were not there', { size: 21, stroke: C.red });
    s.arrow([[x + 1110, by + 30], [x + 80, by + 30]], { stroke: C.red, strokeWidth: 3, strokeStyle: 'dashed', roughness: 0.8 });
    for (const cx of [x + 352, x + 959]) {
      s.line([[cx, ry + 68], [cx, by - 44]], { stroke: C.red, strokeWidth: 1.4, strokeStyle: 'dotted' });   // gap for the sentence
      s.line([[cx, by - 2], [cx, by + 22]], { stroke: C.red, strokeWidth: 1.4, strokeStyle: 'dotted' });
      s.text(cx, by + 44, 'gradient 1', { size: 17, align: 'center', stroke: C.red });
    }
    s.text(x + 470, by + 84, '“straight-through estimator”', { size: 19, stroke: C.muted });
    s.mathBox(x + 60, y + 470, 760, 140);
    s.lines(x + 84, y + 488, ['y = floor((x @ round(W·2^{s}).clamp(−127, 127)ᵀ) / 2^{s})', 's = floor(log2(127 / max|W|)), frozen after the float phase'], { size: 20 });
    s.tag(x + 860, y + 486, '12,000 float steps', { size: 18, fill: F.yellow, round: false });
    s.tag(x + 860, y + 546, '+ 3,000 QAT steps', { size: 18, fill: F.yellow, round: false });
  }
  return s;
}
