// Tokenizer deep dive. The joke pulls apart into chunks, each space travelling with the word after it; the real
// merges of " COMBINATORS" as a staircase that stops at an 8-letter token; TELL ME A JOKE as the model reads it, one
// step per letter, then one per token; and the signal list, positions first, tokens after, one of each per step.
import { P, GX0, GX1, T, cell, bracket, hair, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const vis = (s) => s.replace(/ /g, '␣'), W = GX1 - GX0;

export default {
  box: [130, 540],
  steps: [
    { t: 'chunks first: a space stays with the next word', c: 'ink' },
    { t: 'merges never pass 8 letters', c: 'ink', dur: 2.2 },
    { t: 'one step per letter, then one per token', c: 'ink', dur: 1.5 },
    { t: 'positions on signals 0–255, tokens from 256', c: 'ink', dur: 1.5 },
  ],
  draw(g, S) {
    // one part per step: the next one waits until the last has cleared, and builds over the rest of its step
    const D = S.data.tokdd, parts = [chunks, merges, sequence, signals];
    parts.forEach((f, k) => {
      const a = (k ? ease((S.a(k) - .2) / .25) : 1) * (k < 3 ? 1 - ease(S.a(k + 1) / .25) : 1);
      if (a > 0) { g.save(); g.globalAlpha = a; f(g, k ? clamp01((S.a(k) - .2) / .8) : S.a(0), D); g.restore(); }
    });
  },
};

// ---- the joke as one row of letters, then pulled apart at the chunk boundaries
function chunks(g, a, D) {
  const L = [...D.sentence], n = L.length, nc = D.chunks.length, gap = 8, pt = (W - gap * (nc - 1)) / n, y = 270, h = 28;
  const open = ease(clamp01(a * 1.8 - .7)), x0 = 300 - n * pt / 2;
  let i = 0;
  D.chunks.forEach((c, ci) => {
    const x = lerp(x0 + i * pt, GX0 + i * pt + ci * gap, open);
    [...c].forEach((ch, j) => {
      const sp = ch === ' ';
      cell(g, x + j * pt, y, pt - 1.5, h, sp ? lerp_fill(open) : P.grey, { alpha: clamp01(a * 3.5 - (i + j) / n * 1.6), label: sp ? '␣' : ch, size: 12, color: sp ? P.ember : P.ink2 });
    });
    bracket(g, x, x + c.length * pt - 1.5, y + h + 6, P.blue, clamp01(open * 2 - .6 - ci * .04));
    i += c.length;
  });
  T(g, `${n} characters`, 300, y - 18, { size: 15, align: 'center', alpha: ease(a * 3) * (1 - open) });
  T(g, `${nc} chunks`, 300, y + h + 40, { size: 15, color: P.blue, align: 'center', alpha: clamp01(open * 2 - 1) });
}
const lerp_fill = (t) => (t > .5 ? P.ember1 : P.pale);

// ---- " COMBINATORS": one row per merge; the last row is two tokens that are never joined (12 letters, limit 8)
function merges(g, a, D) {
  const M = D.merges, nM = M.length, chars = [...D.word], LW = 36, x0 = 300 - chars.length * LW / 2, RP = 26, H = 22, top = 150;
  const u = clamp01(a / .7) * (nM + 1), rows = [chars.map((c) => [c, null]), ...M.map((m) => m.seq)];
  rows.forEach((seq, r) => {
    const f = clamp01(u - r); if (f <= 0) return;
    const y = top + (r - 1 + easeOut(f)) * RP, al = ease(clamp01(f * 2)), m = r ? M[r - 1] : null;
    let li = 0;
    seq.forEach(([t, id]) => {
      const fresh = m && id === m.id && t === m.l + m.r, w = t.length * LW - 3;
      cell(g, x0 + li * LW, y, w, H, fresh ? P.ember1 : t.length > 1 ? P.ember0 : P.grey, { alpha: al, label: vis(t), size: 13, color: fresh || t.length === 1 ? P.ink : P.ink2 });
      li += t.length;
    });
    if (m) { T(g, `#${m.rank}`, x0 - 12, y + 15, { size: 10, color: P.muted, align: 'right', alpha: al }); T(g, String(m.id), x0 + chars.length * LW + 9, y + 16, { size: 12, color: P.ink2, alpha: al }); }
  });
  // the two that are left: 4 + 8 letters, and 12 is over the limit
  const e = clamp01((a - .72) / .28), yb = top + nM * RP + H + 6, f = D.fin, n0 = f[0][0].length, xm = x0 + n0 * LW;
  bracket(g, x0, xm - 3, yb, P.ink2, e * 1.6); T(g, String(n0), (x0 + xm - 3) / 2, yb + 24, { size: 14, color: P.ink2, align: 'center', alpha: e });
  bracket(g, xm, x0 + chars.length * LW - 3, yb, P.ember, e * 1.6); T(g, String(f[1][0].length), (xm + x0 + chars.length * LW - 3) / 2, yb + 24, { size: 14, color: P.ember, align: 'center', alpha: e });
  const e2 = clamp01(e * 2 - 1);
  bracket(g, x0, x0 + chars.length * LW - 3, yb + 34, P.ink, e2 * 1.6); T(g, `${chars.length} > 8`, 300, yb + 60, { size: 15, align: 'center', alpha: e2 });
}

// ---- TELL ME A JOKE as the model reads and writes it; under every cell, the step it takes
function sequence(g, a, D) {
  const p = ['<', ...D.conv.prompt, '>'], r = D.conv.reply.map((t) => t[0]), np = p.length;
  const ap = clamp01(a / .45), ar = clamp01((a - .28) / .45), b = clamp01((a - .68) / .32);
  // the prompt: a letter a step
  const pp = 20, px = 300 - np * pp / 2, y1 = 160;
  p.forEach((c, i) => {
    const s = stag(ap, i, np, .35), mark = c === '<' || c === '>';
    cell(g, px + i * pp, y1 + (1 - s) * 5, pp - 2, 26, mark ? P.ember1 : c === ' ' ? P.pale : P.grey, { alpha: s, label: c === ' ' ? null : c, size: 13 });
    T(g, String(i), px + i * pp + (pp - 2) / 2, y1 + 40, { size: 10, color: P.muted, align: 'center', alpha: s });
  });
  bracket(g, px, px + np * pp - 2, y1 + 46, P.ink, clamp01(ap * 2 - .9)); T(g, `${np} characters, ${np} steps`, 300, y1 + 72, { size: 15, align: 'center', alpha: clamp01(ap * 2.4 - 1.4) });
  // the reply: a token a step
  const nch = r.join('').length, rp = W / nch, y2 = 268; let li = 0;
  r.forEach((t, i) => {
    const s = stag(ar, i, r.length, .35), mark = t === '<', w = t.length * rp - 2, x = GX0 + li * rp;
    cell(g, x, y2 + (1 - s) * 5, w, 26, mark ? P.ember1 : t.length > 1 ? P.blue1 : P.blue0, { alpha: s, label: vis(t), size: 12, color: t.length > 1 || mark ? P.ink : P.blue });
    T(g, String(np + i), x + w / 2, y2 + 40, { size: 10, color: P.muted, align: 'center', alpha: s });
    li += t.length;
  });
  bracket(g, GX0, GX1, y2 + 46, P.blue, clamp01(ar * 2 - .9)); T(g, `${nch} characters, ${r.length} steps`, 300, y2 + 72, { size: 15, color: P.blue, align: 'center', alpha: clamp01(ar * 2.4 - 1.4) });
  // the median dialogue, a square per character and a square per token
  const [ch, tk] = D.conv.median, sp = W / ch, y3 = 396;
  T(g, 'median dialogue', GX0, y3 - 7, { caps: true, color: P.ink2, alpha: ease(b * 2) });
  for (let i = 0; i < ch; i++) cell(g, GX0 + i * sp, y3, sp - 1.5, 8, P.grey, { alpha: clamp01(b * 3 - i / ch), r: 1 });
  for (let i = 0; i < tk; i++) cell(g, GX0 + i * sp, y3 + 11, sp - 1.5, 8, P.blue1, { alpha: clamp01(b * 3 - .6 - i / ch), r: 1 });
  T(g, `${ch} characters`, GX1, y3 - 7, { size: 10, color: P.muted, align: 'right', alpha: clamp01(b * 2 - .6) });
  bracket(g, GX0, GX0 + tk * sp - 1.5, y3 + 24, P.blue, clamp01(b * 2 - .9)); T(g, `${tk} tokens`, GX0 + tk * sp / 2, y3 + 50, { size: 15, color: P.blue, align: 'center', alpha: clamp01(b * 2.4 - 1.4) });
}

// ---- the signal list: a square per signal, 256 positions then the merged tokens; one step lights one of each
function signals(g, a, D) {
  const G = D.sig, E = G.ex, N = G.last + 1, COLS = 50, pt = W / COLS, sq = pt - 2, top = 156, rows = Math.ceil(N / COLS);
  const s1 = clamp01(a / .45), c = clamp01((a - .5) / .5);
  g.save(); const base = g.globalAlpha;
  for (let k = 0; k < N; k++) {
    const col = k % COLS, r = (k / COLS) | 0, s = clamp01((s1 * 1.7 - (col + r * 2) / (COLS + rows * 2)) * 5); if (s <= 0) continue;
    const pos = k < 256, hit = k === E.pos || k === E.idx;
    g.globalAlpha = base * s; g.fillStyle = hit ? (pos ? P.blue : P.ember) : pos ? P.blue1 : P.ember1;
    if (!hit) g.globalAlpha *= .55;
    g.beginPath(); g.roundRect ? g.roundRect(GX0 + col * pt, top + r * pt, sq, sq, 1.5) : g.rect(GX0 + col * pt, top + r * pt, sq, sq); g.fill();
  }
  g.restore();
  const yb = top + rows * pt + 4, la = clamp01(s1 * 2.4 - 1.3);
  bracket(g, GX0, GX1, yb, P.ink, clamp01(s1 * 2 - .8));
  const t1 = '256 positions', t2 = `${num(N - 256)} tokens`;
  T(g, t1, 300 - 14, yb + 26, { size: 15, color: P.blue, align: 'right', alpha: la }); T(g, '+', 300, yb + 26, { size: 15, color: P.ink2, align: 'center', alpha: la }); T(g, t2, 300 + 14, yb + 26, { size: 15, color: P.ember, alpha: la });
  // step 19 of TELL ME A JOKE: its position and its token, each one signal set to 1 on the same wire
  const wy = yb + 86, bw = 62, bh = 30, mv = easeOut(c);
  hair(g, 40, wy + bh / 2, GX1, wy + bh / 2, P.ink2, easeOut(c * 1.4), .5);
  [[E.pos, 190, P.blue1, P.blue, E.posSig, `position ${E.pos}`], [E.idx, 410, P.ember1, P.ember, E.tokSig, `${vis(E.tok)} · token ${E.id}`]].forEach(([k, cx, fill, ink, sig, sub]) => {
    const hx = GX0 + (k % COLS) * pt, hy = top + ((k / COLS) | 0) * pt;
    cell(g, lerp(hx, cx - bw / 2, mv), lerp(hy, wy, mv), lerp(sq, bw, mv), lerp(sq, bh, mv), fill, { alpha: c > 0 ? 1 : 0 });
    T(g, '1', cx, wy + bh / 2 + .5, { size: 15, align: 'center', base: 'middle', alpha: clamp01(c * 3 - 2) });
    T(g, sig, cx, wy - 9, { size: 14, color: ink, align: 'center', alpha: clamp01(c * 2 - 1) });
    T(g, sub, cx, wy + bh + 16, { size: 10, color: P.muted, align: 'center', alpha: clamp01(c * 2 - 1) });
  });
}
