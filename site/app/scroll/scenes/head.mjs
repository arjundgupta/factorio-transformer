// Choosing the next token, with v3's real logits at the step where it reads ">". The 768 scores stand on one wire
// as spikes; the two highest are written out as the 32 bits the selector really compares (score moved up 10 bits,
// the reversed token id underneath); the largest is marked; and the winner becomes one lit square among 768, the
// same picture the embedding starts from.
import { P, LX, GX0, GX1, T, cell, band, bracket, hair, bitrow, bitX, BITW, spikes, stag, ease, easeOut, lerp, clamp01, num, maxAbs } from '../kit.mjs';

const W = GX1 - GX0, ZY = 300, BH = 112;   // the spikes: zero line and the tallest one
let A = null, D = null;
function prep(a) {
  if (A === a) return; A = a;
  const mx = Math.max(...a.logits.map(Math.abs)), show = (s) => s.replace(/ /g, '␣');
  // labels for the top tokens, in lanes so neighbours never touch
  const lanes = [], lab = a.top.slice(0, 5).map((t) => {
    const x = GX0 + (t.t + .5) / a.V * W, w = 10 + 8 * show(t.tok).length;
    let lane = 0; while ((lanes[lane] || []).some(([l, r]) => x - w / 2 < r + 6 && x + w / 2 > l - 6)) lane++;
    (lanes[lane] = lanes[lane] || []).push([x - w / 2, x + w / 2]);
    return { ...t, x, lane, label: show(t.tok) };
  });
  D = { mx, k: BH / mx, lab, show, xOf: (t) => GX0 + (t + .5) / a.V * W };
}

export default {
  box: [96, 576],
  steps: [
    { t: 'a final norm, then 768 neurons', c: 'ink' },
    { t: 'one score per token, each on its own signal', c: 'ink', dur: 1.1 },
    { t: 'every score made unique', c: 'ink', dur: 1 },
    { t: 'a selector picks the max in one tick', c: 'ink' },
    { t: 'its one-hot is the next input', c: 'ink', dur: 1.1 },
  ],
  draw(g, S) {
    const a = S.data.head; prep(a);
    const a0 = S.a(0), a1 = S.a(1), e3 = S.e(3), e4 = S.e(4);
    // what goes in
    T(g, 'x', LX, 112 + 14, { size: 15, alpha: ease(a0 * 2) });
    band(g, GX0, 112, W, 18, a.xL, maxAbs(a.xL), { t: easeOut(a0 * 1.6) });
    T(g, 'W · norm(x)', 300, 162, { size: 14, color: P.ink2, align: 'center', alpha: ease(a0 * 2 - .6) });
    // the 768 scores on one wire, in token order
    const show = ease(a1 * 1.6), plot = ease(a0 * 2 - .8);
    [3000, 2000, 1000, -1000].forEach((v) => { const y = ZY - v * D.k; hair(g, GX0, y, GX1, y, P.rule, 1, show); T(g, num(v), GX0 - 6, y + 3.5, { size: 10, color: P.muted, align: 'right', alpha: show }); });
    hair(g, GX0, ZY, GX1, ZY, P.ink, easeOut(a0 * 1.6 - .8), plot);
    spikes(g, a.logits, GX0, ZY, W, D.k, { t: a1 * 1.4, dim: e3 });
    // the highest few, named
    const la = clamp01(a1 * 2 - 1);
    for (const L of D.lab) {
      const ly = ZY - L.logit * D.k - 8 - L.lane * 14, dim = 1 - e3;
      T(g, L.label, L.x, ly, { size: 11, color: P.ember, align: 'center', alpha: la * dim });
    }
    // the winner's marker
    const wx = D.xOf(a.pred), top = ZY - a.logits[a.pred] * D.k;
    hair(g, wx, ZY, wx, top - 4, P.blue, e3, e3, 2); hair(g, wx - 4, top - 4, wx + 4, top - 4, P.blue, 1, clamp01(e3 * 3 - 2), 2);
    T(g, D.show(a.predTok), wx + 10, top + 6, { caps: true, color: P.blue, alpha: clamp01(e3 * 3 - 2) });
    const tie = S.e(2) * (1 - e4);
    if (tie > 0) { g.save(); g.globalAlpha = tie; ties(g, S, a); g.restore(); }
    if (e4 > 0) onehot(g, S, a, wx, top);
  },
};

// the two highest scores as the selector sees them: (score << 10) + 2^29 on the left, 767 - token on the right
function ties(g, S, a) {
  const a2 = S.a(2), e3 = S.e(3), hx0 = bitX(1), hx1 = bitX(21) + BITW, lx0 = bitX(22), lx1 = bitX(31) + BITW, ys = [404, 520];
  T(g, `(score ≪ ${a.tie.shift}) + 2²⁹`, (hx0 + hx1) / 2, ys[0] - 9, { size: 14, color: P.ink2, align: 'center', alpha: ease(a2 * 2) });
  T(g, `${a.V - 1} − token`, (lx0 + lx1) / 2, ys[0] - 9, { size: 14, color: P.ink2, align: 'center', alpha: ease(a2 * 2) });
  a.top.slice(0, 2).forEach((t, i) => {
    const s = stag(a2, i, 2, .6), y = ys[i], al = i ? 1 - e3 * .55 : 1; if (s <= 0) return;
    T(g, D.show(t.tok), GX0 - 6, y + 14, { caps: true, color: i ? P.ember : P.blue, align: 'right', fit: GX0 - 10, alpha: s * al });
    bitrow(g, t.u, y, { t: s * 1.2, alpha: al });
    const c = clamp01(s * 2 - 1) * al;
    bracket(g, hx0, hx1, y + 26, P.blue, c * 1.5, al); T(g, `${num(t.logit)} + 2¹⁹`, (hx0 + hx1) / 2, y + 50, { size: 14, color: P.blue, align: 'center', alpha: c });
    bracket(g, lx0, lx1, y + 26, P.ember, c * 1.5, al); T(g, num(a.V - 1 - t.t), (lx0 + lx1) / 2, y + 50, { size: 14, color: P.ember, align: 'center', alpha: c });
  });
  // the selector's pick: the larger of the two numbers
  bracket(g, GX0, GX1, ys[0] + 60, P.ink, clamp01(S.a(3) * 2));
  T(g, `max = ${num(a.top[0].u)}`, 300, ys[0] + 86, { size: 15, align: 'center', alpha: clamp01(S.a(3) * 2.4 - 1.2) });
  // these two are not tied (a real tie is in the next figure): say which bits decide
  const tied = a.top[0].logit === a.top[1].logit;
  T(g, tied ? 'a tie: the lower token id wins' : `not a tie: the scores differ, so ${a.V - 1} − token never comes into it`, 300, ys[1] + 76, { size: 12, color: P.ink2, align: 'center', alpha: ease(a2 * 2 - 1) });
}

// the winner as a one-hot: one signal among 768 set to 1, the next step's input. Beside it the next position's one-hot:
// the two grids the embedding starts from (the token in ember, the position in ink, as the embedding draws them)
function onehot(g, S, a, wx, top) {
  const a4 = S.a(4), COLS = 64, PT = W / COLS, SQ = PT - 1.6, gy = 386, base = g.globalAlpha, hit = a.pred, nT = 256, gp = gy + (a.V / COLS) * PT + 34, np = a.pos + 1;
  const sq = (x, y, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect ? g.roundRect(x, y, SQ, SQ, 1.5) : g.rect(x, y, SQ, SQ); g.fill(); };
  for (let k = 0; k < a.V; k++) {
    const c = k % COLS, r = (k / COLS) | 0, s = clamp01((a4 * 1.8 - (c + r * 2) / (COLS + 32)) * 5); if (s <= 0) continue;
    g.globalAlpha = base * s; sq(GX0 + c * PT, gy + r * PT, P.grey);
  }
  g.globalAlpha = base;
  const clash = ((hit / COLS) | 0) < 2 && (hit % COLS) * PT < 220;   // (the winner's label would sit on the title: the title moves to the right)
  T(g, `${a.V} token signals`, clash ? GX0 + COLS * PT - 2 : GX0, gy - 8, { caps: true, color: P.ink2, align: clash ? 'right' : 'left', alpha: clamp01(a4 * 3) });
  // the score comes down off the wire and lands in its token's square, where it is a token (ember)
  const hx = GX0 + (hit % COLS) * PT, hy = gy + ((hit / COLS) | 0) * PT, mv = easeOut(clamp01((a4 - .25) / .4)), on = clamp01((a4 - .62) / .15);
  if (a4 > .25) { cell(g, lerp(wx - 1.5, hx, mv), lerp(top, hy, mv), lerp(3, SQ, mv), lerp(8, SQ, mv), P.blue, { alpha: 1 - mv, r: 1.5 }); cell(g, lerp(wx - 1.5, hx, mv), lerp(top, hy, mv), lerp(3, SQ, mv), lerp(8, SQ, mv), P.ember, { alpha: mv, r: 1.5 }); }
  hair(g, hx + SQ / 2, hy - 18, hx + SQ / 2, hy - 1, P.ember, 1, on, 2); hair(g, hx + SQ / 2 - 4, hy - 18, hx + SQ / 2 + 4, hy - 18, P.ember, 1, on, 2);
  const rt = hx < 300;   // (the label on the side with room)
  T(g, `“${D.show(a.predTok)}” = 1`, hx + SQ / 2 + (rt ? 10 : -10), hy - 9, { size: 13, color: P.ember, align: rt ? 'left' : 'right', alpha: on });
  // the position grid: the next step is position pos + 1
  const pa = clamp01((a4 - .55) / .3);
  for (let k = 0; k < nT; k++) {
    const c = k % COLS, r = (k / COLS) | 0, s = clamp01((pa * 1.8 - (c + r * 2) / (COLS + 12)) * 5); if (s <= 0) continue;
    g.globalAlpha = base * s; sq(GX0 + c * PT, gp + r * PT, k === np ? P.ink : P.grey);
  }
  g.globalAlpha = base;
  const px = GX0 + (np % COLS) * PT + SQ / 2, py = gp + ((np / COLS) | 0) * PT, po = clamp01((a4 - .8) / .15);
  T(g, `${nT} position signals`, GX0, gp + (nT / COLS) * PT + 14, { caps: true, color: P.ink2, alpha: pa });   // (under its grid: above it is the marker's label)
  hair(g, px, py - 18, px, py - 1, P.ink, 1, po, 2); hair(g, px - 4, py - 18, px + 4, py - 18, P.ink, 1, po, 2);
  T(g, `position ${np}, the next step`, px + 10, py - 9, { size: 13, color: P.ink, alpha: po });
}
