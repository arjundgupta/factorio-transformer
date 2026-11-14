// Tokens back into letters: v3 commits " BELT" (token 190) in its reply to "TELL ME A JOKE". Eight letter tables and
// a length table turn the one-hot into letter codes; CUR says where the screen is; one bus carries the (cell, letter)
// pairs; each screen cell grabs its own address; CUR moves on. All numbers from the bit-exact engine.
import { C, text, chip, box, wire, arrow, combinator, pulse, stag, ease, easeOut, lerp, clamp01 } from '../kit.mjs';

const ROWY0 = 132, RH = 36, NROW = 9;                  // 8 letter tables + LEN
const rowY = (j) => ROWY0 + j * RH + RH / 2;
const TX = 30, TW = 104, FX = 162, RX = 186, RW = 78, GX = 282, CX = 308, CW = 44, BX = 436, PX = 452;
const SY = 530, SCW = 15, NCELL = 36, SX = 30;           // screen: cells 1..36 of row 1
const cellX = (k) => SX + (k - 1) * SCW;                 // k: 1-based cell number
const show = (ch) => (ch === ' ' ? '␣' : ch);

export default {
  box: [92, 612],
  steps: [
    { t: 'token 190: “␣BELT”', c: 'amber' },
    { t: 'eight letter tables', c: 'purple', dur: 1 },
    { t: 'and its length: 5', c: 'purple' },
    { t: 'CUR: letters on screen so far', c: 'red' },
    { t: 'one bus, up to 8 (cell, letter) pairs', c: 'blue', dur: .9 },
    { t: 'each screen cell grabs its own address', c: 'green', dur: 1.1 },
    { t: 'CUR += 5', c: 'red' },
  ],
  draw(g, S) {
    const d = S.data.detok; if (!d) return;
    const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2), a3 = S.a(3), a4 = S.a(4), a5 = S.a(5), a6 = S.a(6);
    const midY = rowY(4);

    // 0. the committed token: a one-hot on the red wire
    const t0 = ease(a0 * 1.4), TXc = lerp(300 - TW / 2, TX, S.e(1));   // centred alone, moves left for the tables
    chip(g, TXc, midY - 20, TW, 40, `“${show(d.tok[0])}${d.tok.slice(1)}”`, { fill: '#fff6e5', stroke: C.amber, color: C.ink, size: 15, weight: 600, alpha: t0 });
    text(g, `token ${d.id}`, TXc + TW / 2, midY + 36, { size: 11, color: C.amber, align: 'center', alpha: t0 });
    text(g, d.signal, TXc + TW / 2, midY + 54, { size: 10.5, color: C.muted, align: 'center', alpha: ease(a0 * 2 - .6) });
    text(g, '= 1', TXc + TW / 2, midY + 68, { size: 10.5, color: C.muted, align: 'center', alpha: ease(a0 * 2 - .6) });

    // 1-2. the tables: each constant combinator (purple) times the one-hot gives one number
    for (let j = 0; j < NROW; j++) {
      const isLen = j === 8, a = isLen ? a2 : a1, s = isLen ? ease(a * 1.5) : stag(a, j, 8, .4);
      if (s <= 0) continue;
      const y = rowY(j);
      wire(g, [[TX + TW, midY], [FX, midY], [FX, y], [RX, y]], C.red, s, 1.3, .55);
      box(g, RX, y - 12, RW, 24, { fill: '#e7defb', stroke: C.purple, lw: 1, r: 3, alpha: s });
      text(g, isLen ? 'LEN' : `ROM ${j + 1}`, RX + RW / 2, y + 4, { size: 11, color: C.purple, align: 'center', alpha: s });
      combinator(g, GX - 8, y - 9, 18, 18, '×', { size: 11, alpha: s });
      arrow(g, GX + 12, y, CX - 3, y, C.ink2, s, 1.1, s);
      const v = isLen ? d.len : j < d.len ? d.codes[j] : null, r = clamp01(s * 1.6 - .6);
      if (v === null) box(g, CX, y - 12, CW, 24, { fill: null, stroke: C.faint, dash: [3, 3], r: 3, alpha: r });
      else chip(g, CX, y - 12, CW, 24, String(v), { fill: isLen ? '#fff6e5' : '#ffffff', stroke: isLen ? C.amber : C.ink2, color: C.ink, size: 12.5, alpha: r });
      if (!isLen && j < d.len) text(g, show(d.letters[j]), CX + CW + 10, y + 4, { size: 12, color: C.muted, alpha: r });
      if (isLen) text(g, 'letters', CX + CW + 10, y + 4, { size: 10.5, color: C.muted, alpha: r });
    }
    text(g, 'codes: A = 1 … Z = 26, space = 37', CX - 2, ROWY0 - 8, { size: 10, color: C.muted, alpha: ease(a1 * 2) * (1 - S.e(4)) });

    // 3. the screen and CUR
    const t3 = ease(a3 * 1.4);
    if (t3 > 0) {
      text(g, `screen · cells 1–${NCELL} of ${d.screen}`, SX, SY - 12, { size: 10.5, color: C.muted, alpha: t3 });
      for (let k = 1; k <= NCELL; k++) {
        const old = k <= d.cur, x = cellX(k);
        box(g, x + .5, SY, SCW - 1, 24, { fill: '#1c1b19', stroke: null, r: 1.5, alpha: t3 });
        if (old) text(g, show(d.text[k - 1]), x + SCW / 2, SY + 16, { size: 10.5, color: d.text[k - 1] === ' ' ? '#6d6a63' : '#efe9da', align: 'center', alpha: t3 });
      }
    }
    // CUR marker: after the last letter written; slides on by LEN at step 6
    const curNow = lerp(d.cur, d.next, ease(a6 * 1.2)), mx = SX + curNow * SCW;
    if (t3 > 0) {
      g.save(); g.globalAlpha *= t3; g.strokeStyle = C.red; g.lineWidth = 2; g.beginPath(); g.moveTo(mx, SY - 4); g.lineTo(mx, SY + 32); g.stroke(); g.restore();
      const lab = a6 > 0 ? `CUR = ${d.cur} + ${d.len} = ${d.next}` : `CUR = ${d.cur}`;
      text(g, lab, Math.min(mx, 470), SY + 50, { size: 12.5, color: C.red, align: 'center', alpha: t3, weight: 600 });
    }

    // 4. the bus: (cell, letter) pairs, cell = CUR + j
    const t4 = ease(a4 * 1.6);
    if (t4 > 0) {
      wire(g, [[BX, rowY(0) - 6], [BX, rowY(d.len - 1) + 6]], C.blue, t4, 2.2, 1 - S.e(5) * .4);
      text(g, 'bus', BX, ROWY0 - 8, { size: 10, color: C.blue, align: 'center', alpha: t4 * (1 - S.e(5)) });
    }
    for (let j = 0; j < d.len; j++) {
      const s = stag(a4, j, d.len, .45), y = rowY(j), cell = d.cur + j + 1;
      if (s <= 0) continue;
      arrow(g, CX + CW + 26, y, BX - 4, y, C.blue, s, 1.1, s * .7);
      // the pair travels down to its cell at step 5
      const m = stag(a5, j, d.len, .5), tx = cellX(cell), ty = SY;
      const px = lerp(PX, tx - 28, easeOut(m)), py = lerp(y - 12, ty - 30 - (d.len - 1 - j) * 0, easeOut(m));
      const fade = clamp01(m * 2.2 - 1.2);
      chip(g, px, py, 92, 24, `${cell} ← ${d.codes[j]}`, { fill: '#e6eefa', stroke: C.blue, color: C.blue, size: 11.5, alpha: s * (1 - fade) });
      if (m > 0 && m < 1) pulse(g, [[PX + 46, y + 12], [tx + SCW / 2, ty]], m, C.green, 2.5);
      // the cell takes its letter
      const land = clamp01(m * 2 - 1);
      if (land > 0) {
        box(g, tx + .5, SY, SCW - 1, 24, { fill: '#2f8f46', stroke: null, r: 1.5, alpha: land });
        text(g, show(d.letters[j]), tx + SCW / 2, SY + 16, { size: 10.5, color: '#ffffff', align: 'center', alpha: land, weight: 600 });
      }
    }
    text(g, 'cell = CUR + j, j = 1 … 8', PX + 46, rowY(d.len - 1) + 34, { size: 10.5, color: C.blue, align: 'center', alpha: t4 * (1 - S.e(5)) });
  },
};
