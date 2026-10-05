// §8 Step 5: the tie-proof argmax. Two equal logits become two different integers.
import { Scene, C, at, PW, PH, F, combinator, arrowTo } from './_kit.mjs';
import { mark } from './_kit.mjs';

export default function (data) {
  const t = data.tie, V = data.model.V;
  const s = new Scene('argmax');
  const fmt = (n) => n.toLocaleString('en-US');
  {
    const [x, y] = at(0);
    s.panel('h1', x, y, PW, PH, { title: '1. A tie-proof argmax', question: 'Which token wins a tie?' });
    s.text(x + 60, y + 124, `one 32-bit integer per token t (${V} of them on one wire):`, { size: 20 });
    // the field layout of u[t]
    const bx = x + 60, by = y + 170, W = 1080;
    const fields = [[0.06, '0', '#ffffff'], [0.1, '2^{29}', F.grey], [0.56, 'logit << 10', F.resid], [0.28, `${V - 1} − t  (10 bits)`, F.yellow]];
    let cx = bx;
    for (const [f, label, fill] of fields) {
      s.rect(cx, by, W * f, 58, { fill, strokeWidth: 1.8, roughness: 0.6, round: false });
      s.text(cx + (W * f) / 2, by + 29, label, { size: 21, align: 'center', valign: 'middle' });
      cx += W * f;
    }
    s.text(bx, by + 66, 'bit 31', { size: 16, stroke: C.muted });
    s.text(bx + W, by + 66, 'bit 0', { size: 16, align: 'right', stroke: C.muted });
    s.text(bx + W * 0.06, by + 96, 'keeps every value > 0\n(a 0 would vanish from the wire)', { size: 17, stroke: C.muted });
    s.text(bx + W * 0.72, by + 96, 'a different number for every\ntoken, smaller than one logit step', { size: 17, stroke: C.muted });
    // two tokens with the same logit
    s.text(x + 60, y + 350, `if two logits tie at ${t.logit}:`, { size: 22, stroke: C.red });
    const row = (ry, tok, u, win) => {
      s.rect(x + 60, ry, 170, 50, { fill: F.yellow, strokeWidth: 1.6, roughness: 0.6 });
      s.text(x + 145, ry + 25, `“${tok.tok.replace(/ /g, '␣')}”  ${tok.id}`, { size: 19, align: 'center', valign: 'middle', font: 8 });
      s.text(x + 250, ry + 12, `(${t.logit} << 10) + 2^{29} + (${V - 1} − ${tok.id}) = ${fmt(u)}`, { size: 21 });
      mark(s, x + 1110, ry + 25, win ? 'check' : 'x');
    };
    row(y + 400, t.a, t.a.u, true);
    row(y + 470, t.b, t.b.u, false);
    combinator(s, x + 850, y + 425, 'select max', { w: 190, size: 19 });
    s.text(x + 60, y + 560, 'the lower id wins, exactly like numpy.argmax, and a higher logit always beats any id', { size: 21, stroke: C.red });
  }
  return s;
}
