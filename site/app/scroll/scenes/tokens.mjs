// Tokens. " BELT" starts as five character tokens; each of its real BPE merges adds a row with one more letter
// fused in, a staircase down to token 190. That token is one square of the 768-word vocabulary and one signal on the
// wire. Then a whole reply: 36 letters, and directly under them the 11 tokens they become. Then five tokens with the
// Factorio signals they travel on, photographed as real constant combinators.
import { P, LX, GX0, GX1, T, cell, bracket, hair, photo, tag, stag, ease, easeOut, lerp, clamp01 } from '../kit.mjs';

const vis = (s) => s.replace(/ /g, '␣');
const LW = 56, CH = 34, RP = 44, X0 = 300 - 5 * LW / 2, R0 = 176;   // letter width, cell height, row pitch, left edge, first row

export default {
  box: [118, 580],
  steps: [
    { t: 'five characters: “␣BELT”', c: 'ink' },
    { t: 'each merge fuses the most common pair', c: 'ink', dur: 1.8 },
    { t: 'token 190: one of 768, one signal on the wire', c: 'ink', dur: 1.1 },
    { t: '36 characters, 11 tokens', c: 'ink', dur: 1.2 },
    { t: 'every token is a signal', c: 'ink' },
  ],
  init(env) { (window.requestIdleCallback || setTimeout)(() => env.img('toy_tokens')); },   // the photograph, loaded ahead
  draw(g, S) {
    const D = S.data.tokens, belt = 1 - S.e(3);
    if (belt > 0) { g.save(); g.globalAlpha = belt; word(g, S, D); g.restore(); }
    const sen = S.e(3) * (1 - S.e(4));
    if (sen > 0) { g.save(); g.globalAlpha = sen; sentence(g, S, D); g.restore(); }
    if (S.e(4) > 0) { g.save(); g.globalAlpha = S.e(4); signals(g, S, D); g.restore(); }
  },
};

// ---- " BELT": characters, the merges as a staircase, then one square of the vocabulary and one signal
function word(g, S, D) {
  const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2), e2 = S.e(2), nM = D.merges.length, u = a1 * nM, stair = 1 - ease(clamp01(a2 * 2.5));
  // the five characters, their token ids above them
  D.chars.forEach(([t, id], i) => {
    const s = stag(a0, i, 5, .5) * stair;
    T(g, String(id), X0 + i * LW + (LW - 3) / 2, R0 - 9, { size: 10, color: P.muted, align: 'center', alpha: s });
    cell(g, X0 + i * LW, R0 + (1 - stag(a0, i, 5, .5)) * 6, LW - 3, CH, P.grey, { alpha: s, label: vis(t), size: 16 });
  });
  // one row per merge: the fused token grows by a letter, the rest wait
  D.merges.forEach((m, r) => {
    const f = clamp01(u - r), last = r === nM - 1; if (f <= 0) return;
    const y = lerp(R0 + r * RP, R0 + (r + 1) * RP, easeOut(f)), n = m.seq[0][0].length, al = ease(clamp01(f * 2)) * (last ? 1 : stair);
    const yy = last ? lerp(y, 150, ease(clamp01(a2 * 2))) : y;
    T(g, `#${m.rank}`, X0 - 14, yy + CH / 2 + 4, { size: 10, color: P.muted, align: 'right', alpha: al * stair });
    cell(g, X0, yy, n * LW - 3, CH, P.ember1, { alpha: al, label: vis(m.seq[0][0]), size: 16 });
    for (let i = n; i < 5; i++) cell(g, X0 + i * LW, yy, LW - 3, CH, P.pale, { alpha: al, label: vis(D.chars[i][0]), size: 16, color: P.faint });
    T(g, String(m.id), X0 + 5 * LW + 11, yy + CH / 2 + 5, { size: 14, color: last ? P.ember : P.ink2, alpha: al });
  });
  if (a2 <= 0) return;
  // the vocabulary: one square per token, this one lit; then the same token as the one signal on the wire
  const COLS = 48, pt = (GX1 - GX0) / COLS, sq = pt - 2, top = 214, N = 768, hit = D.id, s1 = clamp01((a2 - .2) / .4), s2 = clamp01((a2 - .55) / .45);
  g.save(); const base = g.globalAlpha;
  for (let k = 0; k < N; k++) {
    const c = k % COLS, r = (k / COLS) | 0, s = clamp01((s1 * 1.6 - (c + r * 2) / (COLS + 32)) * 5); if (s <= 0) continue;
    g.globalAlpha = base * s; g.fillStyle = k === hit ? P.ember : P.grey;
    g.beginPath(); g.roundRect ? g.roundRect(GX0 + c * pt, top + r * pt, sq, sq, 1.5) : g.rect(GX0 + c * pt, top + r * pt, sq, sq); g.fill();
  }
  g.restore();
  const yb = top + (N / COLS) * pt + 4;
  bracket(g, GX0, GX1, yb, P.ink, clamp01(s1 * 2 - .8)); T(g, '1 / 768', 300, yb + 26, { size: 15, align: 'center', alpha: clamp01(s1 * 2.4 - 1.4) });
  const wy = yb + 84, bw = 62, hx = GX0 + (hit % COLS) * pt, hy = top + ((hit / COLS) | 0) * pt, mv = easeOut(s2);
  hair(g, 40, wy + CH / 2, GX1, wy + CH / 2, P.ember, easeOut(s2 * 1.4), .5);
  T(g, D.sig, 300, wy - 10, { size: 14, color: P.ink2, align: 'center', alpha: clamp01(s2 * 2 - 1) });
  cell(g, lerp(hx, 300 - bw / 2, mv), lerp(hy, wy, mv), lerp(sq, bw, mv), lerp(sq, CH, mv), P.ember1, { alpha: s2 > 0 ? 1 : 0, r: 2 });
  T(g, '1', 300, wy + CH / 2 + .5, { size: 15, align: 'center', base: 'middle', alpha: clamp01(s2 * 3 - 2) });
}

// ---- a whole reply: 36 letters, and under them the 11 tokens they are read as
function sentence(g, S, D) {
  const a3 = S.a(3), L = [...D.sentence], n = L.length, pt = (GX1 - GX0) / n, yl = 216, yt = 322, drop = clamp01((a3 - .35) / .5);
  L.forEach((c, i) => cell(g, GX0 + i * pt, yl, pt - 2, 24, c === ' ' ? P.pale : P.grey, { alpha: clamp01(a3 * 4 - i / n * 1.5), label: c === ' ' ? null : c, size: 11, color: P.ink2 }));
  bracket(g, GX0, GX1, yl + 30, P.ink, clamp01(a3 * 3 - .8)); T(g, `${n} characters`, 300, yl + 56, { size: 15, align: 'center', alpha: clamp01(a3 * 3 - 1.2) });
  let li = 0;
  D.toks.forEach(([t, id], i) => {
    const s = stag(drop, i, D.toks.length, .4), x = GX0 + li * pt, w = t.length * pt - 2, y = lerp(yl, yt, easeOut(s));
    cell(g, x, y, w, 28, t.length > 1 ? P.blue1 : P.blue0, { alpha: s, label: vis(t), size: 11, color: t.length > 1 ? P.ink : P.blue });
    T(g, String(id), x + w / 2, yt + 42, { size: 10, color: P.muted, align: 'center', alpha: clamp01(s * 2 - 1) });
    li += t.length;
  });
  const c = clamp01(drop * 2.5 - 1.4);
  bracket(g, GX0, GX1, yt + 50, P.blue, c * 1.5); T(g, `${D.toks.length} tokens`, 300, yt + 76, { size: 15, color: P.blue, align: 'center', alpha: c });
}

// ---- five tokens and the signals they travel on; the same five as real constant combinators
function signals(g, S, D) {
  const a4 = S.a(4), sd = S.data.shots?.toy_tokens, has = !!(sd && sd.have !== false), top = has ? 156 : 240, rh = 36;
  D.five.forEach((r, i) => {
    const s = stag(a4, i, 5, .5), y = top + i * rh;
    if (has) tag(g, LX + 12, y + 13, i + 1, P.blue, { alpha: s, ring: false });
    cell(g, GX0, y + (1 - s) * 5, 92, 26, P.blue1, { alpha: s, label: vis(r.t), size: 14 });
    T(g, String(r.id), GX0 + 106, y + 18, { size: 12, color: P.muted, alpha: s });
    T(g, r.sig, GX0 + 150, y + 18, { size: 14, alpha: s });
    T(g, r.type, GX1, y + 17, { caps: true, color: P.muted, align: 'right', alpha: s });
  });
  if (has) {
    // the picture across the grid's width, cut to the band its five combinators stand in
    const w = GX1 - GX0, k = w / sd.rect[2], ys = sd.ann.flatMap((n) => [n.box[1], n.box[1] + n.box[3]]), h = (Math.max(...ys) - Math.min(...ys) + .9) * k;
    photo(g, S.img('toy_tokens'), sd.rect, sd.ann, GX0, top + 5 * rh + 22, w, h, { alpha: ease(a4 * 1.6 - .4), labels: ease(a4 * 1.6 - .6), legend: false, colors: [P.blue], tags: true });
  }
}
