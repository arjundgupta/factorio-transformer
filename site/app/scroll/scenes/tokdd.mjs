// Tokenizer deep dive. The joke pulls apart into chunks, each space travelling with the word after it; the chunks lift
// to the top while the real merges of " COMBINATORS" build under them, a staircase that stops at an 8-letter token;
// then the chunks come down as the tokens of the bot's reply, under TELL ME A JOKE as the model reads it, one step per
// letter, then one per token; then the reply's " BELT" goes into the signal list, positions first, tokens after, and
// onto one wire with its position. One build: each part starts from the picture the one before it left.
import { P, GX0, GX1, T, cell, bracket, hair, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const vis = (s) => s.replace(/ /g, '␣'), W = GX1 - GX0;
const YC = 270, HC = 28, YS = 132, HS = 22, GAP = 8;   // the chunks: row and height; lifted to the top: row and height
const Y1 = 168, Y2 = 268;                              // the sequence: prompt row, reply row

const ICON = {};   // the game's icons (site/assets/app/icons)
const icon = (n, kick) => { let im = ICON[n]; if (!im) { im = ICON[n] = new Image(); im.onload = () => { im._ok = 1; kick?.(); }; im.src = `assets/app/icons/${n}.png`; } return im._ok ? im : null; };

export default {
  box: [118, 540],
  steps: [
    { t: 'chunks first: a space stays with the next word', c: 'ink', dur: 1.6 },
    { t: 'merges never pass 8 characters', c: 'ink', dur: 2.4 },
    { t: 'one step per character, then one per token', c: 'ink', dur: 2.2 },
    { t: 'positions on signals 0–255, tokens from 256', c: 'ink', dur: 2.2 },
  ],
  init(env) { const E = env.data.tokdd?.sig.ex; if (E) (window.requestIdleCallback || setTimeout)(() => [E.posSig, E.tokSig].forEach((n) => icon(n, env.kick))); },
  draw(g, S) {
    const D = S.data.tokdd, on = (k) => S.a(k) >= .999;
    // each part: in over its step (after the part before has cleared, unless it carries something over), out over the
    // start of the next
    const part = (k) => clamp01((S.a(k) - .2) / .8);
    chunks(g, S, D);
    if (S.a(1) > 0) { g.save(); g.globalAlpha = ease((S.a(1) - .2) / .25) * (1 - ease(S.a(2) / .25)); merges(g, part(1), D); g.restore(); }
    if (S.a(2) > 0) sequence(g, S, D, on(1) && on(0));
    if (S.a(3) > 0) signals(g, S, D, on(2));
  },
};

// where each character of the joke sits once the chunks are pulled apart (x, and the pitch)
function layout(D) {
  if (D._lay) return D._lay;
  const L = [...D.sentence], n = L.length, nc = D.chunks.length, pt = (W - GAP * (nc - 1)) / n, xs = []; let i = 0;
  D.chunks.forEach((c, ci) => { for (let j = 0; j < c.length; j++) xs.push(GX0 + (i + j) * pt + ci * GAP); i += c.length; });
  return (D._lay = { L, n, nc, pt, xs });
}

// ---- the joke as one row of letters, then pulled apart at the chunk boundaries; it lifts to the top for the merges,
// and comes down as the reply's tokens in the sequence (which then draws it)
function chunks(g, S, D) {
  const a = S.a(0); if (a <= 0 || S.a(2) > 0 && S.a(1) >= .999) return;
  const { L, n, pt, xs } = layout(D), open = ease(clamp01(a * 1.8 - .7)), x0 = 300 - n * pt / 2;
  const lift = S.a(1) > 0 && a >= .999 ? ease(clamp01(S.a(1) / .3)) : 0, y = lerp(YC, YS, lift), h = lerp(HC, HS, lift);
  const gone = S.a(1) > 0 && a < .999 ? 1 - ease(clamp01(S.a(1) * 4)) : 1;   // (an unfinished row is cleared, not lifted)
  g.save(); g.globalAlpha *= gone;
  L.forEach((ch, i) => {
    const sp = ch === ' ', x = lerp(x0 + i * pt, xs[i], open);
    cell(g, x, y, pt - 1.5, h, sp ? (open > .5 ? P.ember1 : P.pale) : P.grey, { alpha: clamp01(a * 3.5 - i / n * 1.6), label: sp ? '␣' : ch, size: lerp(12, 11, lift), color: sp ? P.ember : P.ink2 });
  });
  let i = 0;
  D.chunks.forEach((c, ci) => { bracket(g, xs[i], xs[i + c.length - 1] + pt - 1.5, y + h + 6, P.ember, clamp01(open * 2 - .6 - ci * .04), 1 - lift); i += c.length; });
  T(g, `${n} characters`, 300, YC - 18, { size: 15, align: 'center', alpha: ease(a * 3) * (1 - open) });
  T(g, `${D.chunks.length} chunks`, 300, YC + HC + 40, { size: 15, color: P.ember, align: 'center', alpha: clamp01(open * 2 - 1) * (1 - lift) });
  g.restore();
}

// ---- " COMBINATORS": one row per merge; the last row is two tokens that are never joined (12 letters, limit 8)
function merges(g, a, D) {
  const M = D.merges, nM = M.length, chars = [...D.word], LW = 36, x0 = 300 - chars.length * LW / 2, RP = 26, H = 22, top = 176;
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
  // the two that are left: 4 + 8 characters, and 12 is over the limit
  const e = clamp01((a - .72) / .28), yb = top + nM * RP + H + 6, f = D.fin, n0 = f[0][0].length, xm = x0 + n0 * LW;
  bracket(g, x0, xm - 3, yb, P.ink2, e * 1.6); T(g, String(n0), (x0 + xm - 3) / 2, yb + 24, { size: 14, color: P.ink2, align: 'center', alpha: e });
  bracket(g, xm, x0 + chars.length * LW - 3, yb, P.ink2, e * 1.6); T(g, String(f[1][0].length), (xm + x0 + chars.length * LW - 3) / 2, yb + 24, { size: 14, color: P.ink2, align: 'center', alpha: e });
  const e2 = clamp01(e * 2 - 1);
  bracket(g, x0, x0 + chars.length * LW - 3, yb + 34, P.ink, e2 * 1.6); T(g, `${chars.length} > 8`, 300, yb + 60, { size: 15, align: 'center', alpha: e2 });
}

// ---- TELL ME A JOKE as the model reads and writes it; under every cell, the step it takes. The reply's tokens come
// down from the chunks at the top (carried), and the prompt then builds above them
const rlay = (D) => { const r = D.conv.reply.map((t) => t[0]), nch = r.join('').length, rp = W / nch; let li = 0; return r.map((t) => { const o = { t, x: GX0 + li * rp, w: t.length * rp - 2, li }; li += t.length; return o; }); };
function sequence(g, S, D, carried) {
  const r3 = S.a(3), out = r3 > 0 ? 1 - ease(r3 / .25) : 1, a = carried ? S.a(2) : clamp01((S.a(2) - .2) / .8);
  if (out <= 0) return;
  const p = ['<', ...D.conv.prompt, '>'], np = p.length, R = rlay(D), { xs, pt } = layout(D);
  const m = carried ? ease(clamp01(a / .35)) : 1, ar = carried ? 1 : clamp01((a - .28) / .45), ap = carried ? clamp01((a - .3) / .4) : clamp01(a / .45), b = clamp01((a - .7) / .3);
  g.save(); g.globalAlpha *= out;
  // the prompt: a character a step
  const pp = 20, px = 300 - np * pp / 2, lab = T(g, '14', -1e4, -1e4, { size: 10 }) > pp - 4 ? 5 : 1;   // (phones: every fifth step number)
  p.forEach((c, i) => {
    const s = stag(ap, i, np, .35), mark = c === '<' || c === '>';
    cell(g, px + i * pp, Y1 + (1 - s) * 5, pp - 2, 26, mark ? P.faint : c === ' ' ? P.pale : P.grey, { alpha: s, label: c === ' ' ? null : c, size: 13 });
    if (i % lab === 0 || i === np - 1) T(g, String(i), px + i * pp + (pp - 2) / 2, Y1 + 40, { size: 10, color: P.muted, align: 'center', alpha: s });
  });
  bracket(g, px, px + np * pp - 2, Y1 + 46, P.ink, clamp01(ap * 2 - .9)); T(g, `${np} characters, ${np} steps`, 300, Y1 + 72, { size: 15, align: 'center', alpha: clamp01(ap * 2.4 - 1.4) });
  // the reply: a token a step (each from where its characters sat among the chunks); a step number is left out where
  // the one before took its room
  let edge = -1e9;
  R.forEach(({ t, x, w, li }, i) => {
    const mark = t === '<', last = li + t.length - 1, s = carried ? (mark ? clamp01(m * 2 - 1) : 1) : stag(ar, i, R.length, .35);
    const fx = mark || !carried ? x : xs[li], fw = mark || !carried ? w : xs[last] + pt - 1.5 - xs[li];
    const cx = lerp(fx, x, m), cy = carried ? lerp(YS, Y2, m) : Y2 + (1 - s) * 5, ch = carried ? lerp(HS, 26, m) : 26;
    if (r3 > 0 && t === D.sig.ex.tok) return;   // (the signal list takes this one)
    cell(g, cx, cy, lerp(fw, w, m), ch, mark ? P.faint : t.length > 1 ? P.ember1 : P.ember0, { alpha: s, label: vis(t), size: lerp(11, 12, m), color: mark ? P.ink : P.ink });
    const tw = T(g, String(np + i), -1e4, -1e4, { size: 10 });
    if (x + w / 2 - tw / 2 > edge + 3) { T(g, String(np + i), x + w / 2, Y2 + 40, { size: 10, color: P.muted, align: 'center', alpha: carried ? clamp01((ap - .6) * 3) : s }); edge = x + w / 2 + tw / 2; }
  });
  const ra = carried ? clamp01((ap - .6) * 3) : ar, nch = R.reduce((s, x) => s + x.t.length, 0);
  bracket(g, GX0, GX1, Y2 + 46, P.ember, clamp01(ra * 2 - .9)); T(g, `${nch} characters, ${R.length} steps`, 300, Y2 + 72, { size: 15, color: P.ember, align: 'center', alpha: clamp01(ra * 2.4 - 1.4) });
  // the median dialogue, a square per character and a square per token
  const [chn, tk] = D.conv.median, sp = W / chn, y3 = 396;
  T(g, 'median dialogue', GX0, y3 - 7, { caps: true, color: P.ink2, alpha: ease(b * 2) });
  for (let i = 0; i < chn; i++) cell(g, GX0 + i * sp, y3, sp - 1.5, 8, P.grey, { alpha: clamp01(b * 3 - i / chn), r: 1 });
  for (let i = 0; i < tk; i++) cell(g, GX0 + i * sp, y3 + 11, sp - 1.5, 8, P.ember1, { alpha: clamp01(b * 3 - .6 - i / chn), r: 1 });
  T(g, `${chn} characters`, GX1, y3 - 7, { size: 11, color: P.muted, align: 'right', alpha: clamp01(b * 2 - .6) });
  bracket(g, GX0, GX0 + tk * sp - 1.5, y3 + 24, P.ember, clamp01(b * 2 - .9)); T(g, `${tk} tokens`, GX0 + tk * sp / 2, y3 + 50, { size: 15, color: P.ember, align: 'center', alpha: clamp01(b * 2.4 - 1.4) });
  g.restore();
}

// ---- the signal list: a square per signal, 256 positions then the merged tokens. The reply's " BELT" (step 19) comes
// down from the sequence into its square, and the two that step uses go onto one wire, each set to 1
function signals(g, S, D, carried) {
  const r = S.a(3), a = clamp01((r - .2) / .8), G = D.sig, E = G.ex, N = G.last + 1, COLS = 50, pt = W / COLS, sq = pt - 2, top = 156, rows = Math.ceil(N / COLS);
  const s1 = clamp01(a / .45), c = clamp01((a - .55) / .45), fade = ease(clamp01((r - .2) / .25));
  const at = (k) => [GX0 + (k % COLS) * pt, top + ((k / COLS) | 0) * pt];
  g.save(); const base = g.globalAlpha;
  for (let k = 0; k < N; k++) {
    const col = k % COLS, rr = (k / COLS) | 0, s = clamp01((s1 * 1.7 - (col + rr * 2) / (COLS + rows * 2)) * 5); if (s <= 0) continue;
    const pos = k < 256, hit = k === E.pos || k === E.idx;
    g.globalAlpha = base * s * fade * (hit ? 1 : .6); g.fillStyle = hit ? (pos ? P.ink : P.ember) : pos ? P.faint : P.ember1;
    g.beginPath(); g.roundRect ? g.roundRect(GX0 + col * pt, top + rr * pt, sq, sq, 1.5) : g.rect(GX0 + col * pt, top + rr * pt, sq, sq); g.fill();
  }
  g.restore();
  const yb = top + rows * pt + 4, la = clamp01(s1 * 2.4 - 1.3) * fade;
  bracket(g, GX0, GX1, yb, P.ink, clamp01(s1 * 2 - .8) * fade);
  T(g, '256 positions', 300 - 14, yb + 26, { size: 15, color: P.ink, align: 'right', alpha: la }); T(g, '+', 300, yb + 26, { size: 15, color: P.ink2, align: 'center', alpha: la }); T(g, `${num(N - 256)} tokens`, 300 + 14, yb + 26, { size: 15, color: P.ember, alpha: la });
  // " BELT", from the reply row into its square
  if (carried) {
    const R = rlay(D).find((x) => x.t === E.tok), [tx, ty] = at(E.idx), m = ease(clamp01(r / .5)), sz = lerp(26, sq, m);
    cell(g, lerp(R.x, tx, m), lerp(Y2, ty, m), lerp(R.w, sq, m), sz, m < 1 ? P.ember1 : P.ember, { label: m < .6 ? vis(E.tok) : null, size: 12 });
  }
  // step 19: its position and its token, each one signal set to 1 on the same wire, as the game shows them
  const wy = yb + 86, bw = 34, mv = easeOut(c);
  hair(g, 40, wy + bw / 2, GX1, wy + bw / 2, P.red, easeOut(c * 1.4), .9);
  T(g, 'one wire', 40, wy + bw / 2 - 7, { caps: true, color: P.red, alpha: clamp01(c * 3) });
  [[E.pos, 190, P.ink, E.posSig, `${E.posName} = 1`, `position ${E.pos}`], [E.idx, 410, P.ember, E.tokSig, `${E.tokName} = 1`, `${vis(E.tok)}, token ${E.id}`]].forEach(([k, cx, ink, sig, name, sub]) => {
    const [hx, hy] = at(k), x = lerp(hx, cx - bw / 2, mv), y = lerp(hy, wy, mv), s = lerp(sq, bw, mv), on = clamp01(mv * 2 - 1);
    if (c > 0) { cell(g, x, y, s, s, ink, { alpha: 1 - on }); slot(g, S, sig, x, y, s, on); }
    T(g, name, cx, wy - 10, { size: 14, color: ink, align: 'center', alpha: clamp01(c * 2 - 1) });
    T(g, sub, cx, wy + bw + 17, { size: 11, color: P.muted, align: 'center', alpha: clamp01(c * 2 - 1) });
  });
}
// a signal as the game shows it: its icon on a slot, its value in the corner
function slot(g, S, name, x, y, s, al) {
  if (al <= 0) return;
  cell(g, x, y, s, s, P.grey, { alpha: al, r: 3 });
  const im = icon(name, S.kick);
  if (im) { g.save(); g.globalAlpha *= al; g.drawImage(im, x + s * .1, y + s * .1, s * .8, s * .8); g.restore(); }
  g.save(); g.globalAlpha *= al; g.shadowColor = '#fff'; g.shadowBlur = 3; T(g, '1', x + s - 2, y + s - 2.5, { size: 11, color: P.ink, align: 'right', weight: 600 }); g.restore();
}
