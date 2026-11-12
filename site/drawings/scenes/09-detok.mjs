// §9 Step 6: tokens back into letters. One token -> letter codes -> bus -> screen cells.
import { Scene, C, at, PW, PH, F, cells, arrowTo } from './_kit.mjs';

export default function (data) {
  const b = data.belt, m = data.model;
  const s = new Scene('detok');
  const letters = [' ', 'B', 'E', 'L', 'T'];
  {
    const [x, y] = at(0);
    s.panel('k1', x, y, PW, PH + 140, { title: '1. One token, up to 8 letters', question: 'How does “ BELT” reach the screen?' });
    // committed token
    s.rect(x + 50, y + 330, 160, 56, { fill: F.yellow, strokeWidth: 1.8, roughness: 0.6 });
    s.text(x + 130, y + 358, `“␣BELT” ${b.id}`, { size: 20, align: 'center', valign: 'middle', font: 8 });
    s.text(x + 50, y + 396, 'committed token\n(a one-hot)', { size: 17, stroke: C.muted });
    // eight letter tables + LEN
    const rx = x + 300;
    s.text(rx, y + 112, '8 letter tables + length', { size: 19, stroke: F.weightInk });
    const codes = [...b.codes, null, null, null];
    for (let j = 0; j < 9; j++) {
      const ry = y + 150 + j * 52;
      s.rect(rx, ry, 110, 42, { fill: F.weight, strokeWidth: 1.4, roughness: 0.6, round: false });
      s.text(rx + 55, ry + 21, j < 8 ? `ROM ${j}` : 'LEN', { size: 17, align: 'center', valign: 'middle', font: 8 });
      s.line([[x + 210, y + 358], [rx - 4, ry + 21]], { stroke: C.muted, strokeWidth: 1, roughness: 0.5 });
      arrowTo(s, rx + 116, ry + 21, rx + 170, ry + 21);
      const v = j < 8 ? codes[j] : b.len;
      cells(s, rx + 176, ry + 1, [v === null ? null : v], { fill: j < 8 ? F.grey : F.yellow, size: 40, textSize: 17, dashEmpty: true });
      if (j < 5) s.text(rx + 228, ry + 10, `“${letters[j] === ' ' ? '␣' : letters[j]}”`, { size: 17, stroke: C.muted });
    }
    s.text(rx + 176, y + 150 + 5 * 52 + 6, '   ← empty: the token\n      is only 5 long', { size: 16, stroke: C.muted });
    // bus
    const bx = x + 640;
    s.text(bx + 30, y + 112, 'one wire: (cell, letter) pairs', { size: 19 });
    for (let j = 0; j < 5; j++) {
      const ry = y + 150 + j * 52;
      s.rect(bx, ry, 200, 42, { fill: '#ffffff', strokeWidth: 1.4, roughness: 0.6 });
      s.text(bx + 100, ry + 21, `cell CUR+${j} ← ${b.codes[j]}`, { size: 17, align: 'center', valign: 'middle', font: 8 });
      s.arrow([[rx + 270, ry + 21], [bx - 6, ry + 21]], { strokeWidth: 1.5, roughness: 0.6 });
    }
    // screen
    const sx = x + 640, sy = y + 530;
    s.text(sx, sy - 40, 'screen cells (memory cell + display panel each)', { size: 19 });
    const shown = ['T', 'H', 'E', ' ', 'B', 'E', 'L', 'T', null, null];
    shown.forEach((c, i) => {
      const cx = sx + i * 52;
      const isNew = i >= 3 && i < 8;
      s.rect(cx, sy, 46, 56, { fill: isNew ? F.good : '#343a40', stroke: '#343a40', strokeWidth: 1.4, roughness: 0.5, round: false });
      if (c !== null) s.text(cx + 23, sy + 28, c === ' ' ? '␣' : c, { size: 22, align: 'center', valign: 'middle', stroke: isNew ? C.ink : '#ffffff', font: 8 });
    });
    s.arrow([[sx + 3 * 52 + 23, sy + 110], [sx + 3 * 52 + 23, sy + 64]], { stroke: C.red, strokeWidth: 2.5 });
    s.text(sx + 3 * 52 - 10, sy + 116, 'CUR', { size: 20, stroke: C.red });
    s.arrow([[sx + 8 * 52 + 23, sy + 110], [sx + 8 * 52 + 23, sy + 64]], { stroke: C.red, strokeWidth: 2.5, strokeStyle: 'dashed' });
    s.text(sx + 8 * 52 - 90, sy + 116, `next CUR = CUR + ${b.len}`, { size: 20, stroke: C.red });
    s.mathBox(x + 50, y + 660, 520, 120);
    s.lines(x + 74, y + 678, ['letter_{j} = onehot · ROM_{j}', 'cell CUR + j ← letter_{j}'], { size: 23 });
  }
  return s;
}
