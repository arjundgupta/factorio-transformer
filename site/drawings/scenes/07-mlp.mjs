// §7 Step 4: residuals and RMSNorm. The residual + is a wire (r1); 1/√x from a decider bank (r2).
import { Scene, C, at, PW, PH, F, cells, combinator, arrowTo } from './_kit.mjs';

export default function (data) {
  const m = data.model, rs = data.rsqrt;
  const s = new Scene('mlp');

  // ---------------------------------------------------------------- r1: the residual add happens on a wire
  {
    const [x, y] = at(0);
    s.panel('r1', x, y, PW, PH, { title: '1. The residual add is almost free', question: 'Where is the + in x + f(x)?' });
    s.text(x + 70, y + 150, 'x', { size: 26, stroke: F.residInk });
    cells(s, x + 70, y + 190, ['', '', '', '…'], { fill: F.resid, size: 40, vertical: true });
    // x's wire, one copy combinator, the fresh wire where the sum happens
    s.line([[x + 120, y + 270], [x + 540, y + 270]], { stroke: F.residInk, strokeWidth: 5 });
    combinator(s, x + 546, y + 241, 'x + 0', { w: 130 });
    s.text(x + 611, y + 212, 'one copy', { size: 18, align: 'center', stroke: C.muted });
    s.line([[x + 680, y + 270], [x + 1000, y + 270]], { stroke: F.residInk, strokeWidth: 5 });
    s.ellipse(x + 830, y + 260, 20, 20, { fill: F.residInk, stroke: F.residInk });
    // the block reads x and writes f(x) onto the fresh wire
    s.arrow([[x + 360, y + 276], [x + 360, y + 378]], { strokeWidth: 2.2, roughness: 0.7 });
    s.text(x + 372, y + 310, 'reads x', { size: 19, stroke: C.muted });
    s.rect(x + 300, y + 384, 380, 92, { fill: '#f8f9fa', strokeWidth: 2 });
    s.text(x + 490, y + 430, 'attention or MLP', { size: 24, align: 'center', valign: 'middle' });
    s.line([[x + 620, y + 384], [x + 620, y + 340], [x + 840, y + 340]], { strokeWidth: 2.2, roughness: 0.7 });
    s.arrow([[x + 840, y + 340], [x + 840, y + 284]], { strokeWidth: 2.2, roughness: 0.7 });
    s.text(x + 650, y + 352, 'f(x)', { size: 22 });
    // result
    s.text(x + 1010, y + 150, 'x + f(x)', { size: 26, stroke: F.residInk });
    cells(s, x + 1030, y + 190, ['', '', '', '…'], { fill: F.resid, size: 40, vertical: true });
    s.text(x + 740, y + 410, 'the copy of x and f(x) land on\none wire, and the game adds them:\nthe + costs one copy combinator', { size: 21, stroke: C.red });
    s.mathBox(x + 70, y + 540, 760, 70);
    s.text(x + 94, y + 556, `x ← x + f(x), ${m.L * 2} times in v3 (attention and MLP, ${m.L} layers)`, { size: 22 });
  }

  // ---------------------------------------------------------------- r2: RMSNorm from a decider bank
  {
    const [x, y] = at(1);
    s.panel('r2', x, y, PW, PH, { title: '2. RMSNorm without a square root', question: 'How do you get 1/√x from deciders?' });
    // row 1: x -> sum of squares -> mean
    cells(s, x + 60, y + 150, ['', '', '', '…'], { fill: F.resid, size: 40 });
    s.text(x + 60, y + 118, `x: [${m.d}]`, { size: 19, stroke: F.residInk });
    arrowTo(s, x + 240, y + 170, x + 290, y + 170);
    combinator(s, x + 296, y + 141, `(x >> ${rs.pre})² → S`, { w: 190 });
    arrowTo(s, x + 490, y + 170, x + 540, y + 170);
    combinator(s, x + 546, y + 141, `S / ${m.d} → ms`, { w: 190 });
    s.text(x + 762, y + 152, 'mean square: one number', { size: 19, stroke: C.muted });
    // row 2: the bank
    s.fatArrow(x + 640, y + 210, x + 640, y + 262, {});
    s.text(x + 60, y + 278, `no √ on a wire, so a bank of ${rs.deciders} deciders: one per integer up to 8, then 2^{1/4} apart`, { size: 20 });
    const th = rs.th.slice(0, 12);
    th.forEach((t, i) => {
      const bx = x + 70 + i * 86;
      s.rect(bx, y + 330, 76, 56, { fill: '#f8f9fa', strokeWidth: 1.6, roughness: 0.7 });
      s.text(bx + 38, y + 358, `≥ ${t}`, { size: 18, align: 'center', valign: 'middle', font: 8 });
    });
    s.text(x + 70 + 12 * 86, y + 344, '…', { size: 26 });
    s.text(x + 70, y + 398, `each decider adds a (negative) correction once ms passes its threshold; ${rs.base.toLocaleString('en-US')} + corrections = INV`, { size: 19, stroke: C.red });
    // row 3: scale
    s.fatArrow(x + 640, y + 436, x + 640, y + 486, {});
    combinator(s, x + 520, y + 494, `each × INV >> ${rs.shift}`, { w: 240 });
    arrowTo(s, x + 764, y + 523, x + 820, y + 523);
    cells(s, x + 830, y + 503, ['', '', '', '…'], { fill: F.resid, size: 40 });
    s.text(x + 830, y + 470, 'x̂: same size every time', { size: 19, stroke: F.residInk });
    s.mathBox(x + 60, y + 470, 400, 120);
    s.lines(x + 84, y + 482, [`ms = Σ (x >> ${rs.pre})² / ${m.d}`, 'INV ≈ 2^{16} / √ms', `x̂ = (x · INV) >> ${rs.shift}`], { size: 22 });
  }
  return s;
}
