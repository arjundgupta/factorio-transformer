// Tokens back into letters: v3 commits " BELT" (token 190) in its reply to "TELL ME A JOKE". The eight letter
// tables are drawn whole, 768 entries each; the token is one column through all of them, and what that column
// crosses is its letters (the ninth table gives its length). CUR marks where the screen is; each letter is paired
// with its cell (CUR + j), drops into it, and CUR moves on. All numbers from the bit-exact engine.
import { P, LX, GX0, GX1, T, cell, bracket, hair, tint, stag, ease, easeOut, lerp, clamp01 } from '../kit.mjs';

// the length table sits above the eight letter tables, so the (cell, letter) pairs that drop to the screen pass nothing
const RP = 26, RH = 16, TW = 352, AX = 440, CX = 488, CW = 40, LEN_Y = 158, R0 = LEN_Y + 36;   // table rows, address and code columns
const SY = 500, NCELL = 36, SP = (GX1 - GX0) / NCELL, cellX = (k) => GX0 + (k - 1) * SP;                // screen: cells 1..36 of row 1
const show = (ch) => (ch === ' ' ? '␣' : ch);
let ROM = null;
// the nine tables, from the vocabulary: entry t of table j is the code of token t's (j+1)th letter (0 if it has none)
function tables(tokens) {
  const code = {}; tokens.forEach((t, i) => { if (t.length === 1) code[t] = i + 1; });
  const cv = document.createElement('canvas'); cv.width = tokens.length; cv.height = 9; const c = cv.getContext('2d');
  tokens.forEach((t, i) => {
    for (let j = 0; j < 8; j++) { const v = j < t.length ? code[t[j]] : 0; c.fillStyle = v ? tint(P.ember, .16 + .6 * v / 42) : P.pale; c.fillRect(i, j, 1, 1); }
    c.fillStyle = tint(P.blue, .1 + .07 * t.length); c.fillRect(i, 8, 1, 1);
  });
  return cv;
}

export default {
  box: [92, 600],
  steps: [
    { t: 'token 190: “␣BELT”', c: 'ink' },
    { t: 'eight letter tables', c: 'ink', dur: 1.2 },
    { t: 'and its length: 5', c: 'ink' },
    { t: 'CUR: letters on screen so far', c: 'ink' },
    { t: 'up to 8 (cell, letter) pairs on one bus', c: 'ink', dur: .9 },
    { t: 'each screen cell takes the pair with its address', c: 'ink', dur: 1.2 },
    { t: 'CUR += 5', c: 'ink' },
  ],
  draw(g, S) {
    const d = S.data.detok; if (!d) return;
    const toks = S.data.head?.tokens; if (toks && !ROM) ROM = tables(toks);
    const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2), a3 = S.a(3), a4 = S.a(4), a5 = S.a(5), a6 = S.a(6), e1 = S.e(1);
    const V = d.screen, mx = GX0 + (d.id + .5) / V * TW;   // the token's column through the tables

    // 0. the committed token: one signal set to 1
    const t0 = ease(a0 * 1.4), tw = 96, tx = lerp(300 - tw / 2, mx - tw / 2, e1), ty = lerp(250, 100, e1);
    cell(g, tx, ty, tw, 30, P.ember1, { alpha: t0, label: `${show(d.tok[0])}${d.tok.slice(1)}`, size: 15 });   // (a token: ember)
    T(g, String(d.id), tx + tw + 9, ty + 20, { size: 13, color: P.ember, alpha: t0 });
    T(g, `${d.signal} = 1`, tx + tw / 2, ty + 52, { size: 14, color: P.ink2, align: 'center', alpha: ease(a0 * 2 - .6) * (1 - e1) });

    // 1-2. the tables, and the token's column through them
    for (let j = 0; j < 9; j++) {
      const isLen = j === 8, a = isLen ? a2 : a1, s = isLen ? ease(a * 1.5) : stag(a, j, 8, .4);
      if (s <= 0) continue;
      const y = isLen ? LEN_Y : R0 + j * RP;
      T(g, isLen ? 'len' : `rom ${j + 1}`, GX0 - 8, y + 12, { caps: true, color: P.ink2, align: 'right', alpha: s, fit: GX0 - 14 });
      if (ROM) { g.save(); g.globalAlpha *= s; g.imageSmoothingEnabled = false; g.beginPath(); g.roundRect ? g.roundRect(GX0, y, TW, RH, 2) : g.rect(GX0, y, TW, RH); g.clip(); g.drawImage(ROM, 0, j, V, 1, GX0, y, TW * easeOut(s), RH); g.restore(); }
      // what the column reads here
      const v = isLen ? d.len : j < d.len ? d.codes[j] : null, r = clamp01(s * 1.6 - .6), paired = !isLen && v !== null ? stag(a4, j, d.len, .45) : 0;
      const fly = paired ? stag(a5, j, d.len, .5) : 0, mv = easeOut(fly), k = d.cur + j + 1;
      if (v === null) cell(g, CX, y - 2, CW, RH + 4, P.pale, { alpha: r });
      else if (isLen) cell(g, CX, y - 2, CW, RH + 4, P.blue1, { alpha: r, label: String(v), size: 13 });
      else {
        // the (cell, letter) pair, which then drops into its screen cell
        const land = clamp01(fly * 2 - 1), px = lerp(CX, cellX(k), mv), py = lerp(y - 2, SY, mv);
        cell(g, lerp(AX, cellX(k), mv), py, lerp(CW, SP - 2, mv), lerp(RH + 4, 24, mv), P.blue1, { alpha: paired * (1 - land), label: fly < .3 ? String(k) : null, size: 13 });
        cell(g, px, py, lerp(CW, SP - 2, mv), lerp(RH + 4, 24, mv), P.ember1, { alpha: r * (1 - land), label: fly < .3 ? String(v) : null, size: 13 });
        T(g, show(d.letters[j]), CX + CW + 12, y + 13, { size: 14, color: P.ink2, alpha: r * (1 - clamp01(fly * 3)) });
      }
    }
    const col = ease(a1 * 1.6);
    hair(g, mx, ty + 30, mx, lerp(ty + 30, R0 + 7 * RP + RH + 4, col), P.ember, 1, col, 1.5);
    T(g, 'ROM[t]', CX + CW / 2, LEN_Y - 12, { size: 14, color: P.ink2, align: 'center', alpha: ease(a1 * 2 - .6) * (1 - clamp01(a5 * 3)) });
    T(g, 'CUR + j', AX + CW / 2 - 8, LEN_Y - 32, { size: 14, color: P.ink2, align: 'center', alpha: ease(a4 * 2) * (1 - clamp01(a5 * 3)) });

    // 3. the screen and CUR
    const t3 = ease(a3 * 1.4);
    if (t3 > 0) {
      T(g, 'screen', GX0, SY - 8, { caps: true, color: P.ink2, alpha: t3 });   // (above its row: the cells start at the margin)
      for (let k = 1; k <= NCELL; k++) {
        const old = k <= d.cur, ch = old ? d.text[k - 1] : '';
        cell(g, cellX(k), SY, SP - 2, 24, old && ch !== ' ' ? P.grey : P.pale, { alpha: t3 * clamp01(a3 * 4 - k / NCELL * 2), label: old && ch !== ' ' ? ch : null, size: 12, color: P.ink2 });
      }
      for (let j = 0; j < d.len; j++) {   // the letters that have landed
        const land = clamp01(stag(a5, j, d.len, .5) * 2 - 1);
        cell(g, cellX(d.cur + j + 1), SY, SP - 2, 24, P.blue1, { alpha: land, label: d.letters[j] === ' ' ? null : d.letters[j], size: 12 });
      }
      // the marker: after the last letter written; it moves on by LEN at step 6
      const cur = lerp(d.cur, d.next, ease(a6 * 1.2)), x = GX0 + cur * SP - 1;
      hair(g, x, SY - 10, x, SY + 28, P.blue, 1, t3, 2); hair(g, x - 4, SY - 10, x + 4, SY - 10, P.blue, 1, t3, 2);
      T(g, a6 > .5 ? `CUR = ${d.cur} + ${d.len} = ${d.next}` : `CUR = ${d.cur}`, x, SY - 18, { size: 14, color: P.blue, align: 'center', alpha: t3 * (1 - (a6 > 0 && a6 < 1 ? 1 - Math.abs(a6 * 2 - 1) : 0)) });
      const b = clamp01(a5 * 2 - 1.2);
      bracket(g, cellX(d.cur + 1), cellX(d.next) + SP - 2, SY + 30, P.blue, b * 1.5);
      T(g, `${show(d.tok[0])}${d.tok.slice(1)}`, (cellX(d.cur + 1) + cellX(d.next) + SP - 2) / 2, SY + 56, { size: 14, color: P.blue, align: 'center', alpha: b });
    }
  },
};
