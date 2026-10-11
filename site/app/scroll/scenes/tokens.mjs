// Tokens. " BELT" starts as five character tokens; each of its real BPE merges adds a row with one more letter fused
// in, a staircase down to token 190. That token lifts out, is one square of the 768-word vocabulary, and one signal on
// the wire. Then it drops into a whole reply: 36 letters, and directly under them the 11 tokens they become. Then the
// 11 chips line up, each beside the game's own signal it travels on (its real icon and name). One build: each step
// starts from the picture the one before it left.
import { P, GX0, GX1, T, cell, bracket, hair, stag, ease, easeOut, lerp, clamp01 } from '../kit.mjs';

const vis = (s) => s.replace(/ /g, '␣');
const LW = 56, CH = 34, RP = 44, X0 = 300 - 5 * LW / 2, R0 = 176;   // letter width, cell height, row pitch, left edge, first row
const YL = 216, YT = 322, LP = (GX1 - GX0) / 36;                      // the reply: letters row, tokens row, letter pitch
const LT = 150, LR = 30, CW4 = 84;                                    // the list of signals: top, row pitch, chip width

const ICON = {};   // the game's icons (site/assets/app/icons), loaded with the scene
const icon = (n, kick) => { let im = ICON[n]; if (!im) { im = ICON[n] = new Image(); im.onload = () => { im._ok = 1; kick?.(); }; im.src = `assets/app/icons/${n}.png`; } return im._ok ? im : null; };

export default {
  box: [118, 580],
  steps: [
    { t: 'five characters: “␣BELT”', c: 'ink' },
    { t: 'each merge fuses the most common pair', c: 'ink', dur: 1.8 },
    { t: 'token 190: one of 768, one signal on the wire', c: 'ink', dur: 2 },
    { t: '36 characters, 11 tokens', c: 'ink', dur: 2 },
    { t: 'every token is a signal', c: 'ink', dur: 2 },
  ],
  init(env) { const D = env.data.tokens; if (D) (window.requestIdleCallback || setTimeout)(() => [D.icon, ...D.signals.map((s) => s.icon)].forEach((n) => icon(n, env.kick))); },
  draw(g, S) {
    const D = S.data.tokens;
    word(g, S, D);
    sentence(g, S, D);
    if (S.a(4) > 0) signals(g, S, D);
  },
};

// a signal as the game shows it: its icon on a slot, its value in the corner
function slot(g, S, name, x, y, s, al, v = '1') {
  if (al <= 0) return;
  cell(g, x, y, s, s, P.grey, { alpha: al, r: 3 });
  const im = icon(name, S.kick);
  if (im) { g.save(); g.globalAlpha *= al; g.drawImage(im, x + s * .1, y + s * .1, s * .8, s * .8); g.restore(); }
  if (v) {
    g.save(); g.globalAlpha *= al; g.shadowColor = '#fff'; g.shadowBlur = 3;
    T(g, v, x + s - 2, y + s - 2.5, { size: Math.max(10, s * .32), color: P.ink, align: 'right', weight: 600 }); g.restore();
  }
}

// ---- " BELT": characters, the merges as a staircase, then the token lifts out: one square of the vocabulary and one
// signal on the wire. The staircase clears before the vocabulary draws; all of it clears when the reply comes in,
// except token 190 itself, which the reply takes (sentence)
function word(g, S, D) {
  const a0 = S.a(0), a1 = S.a(1), a2 = S.a(2), nM = D.merges.length, u = a1 * nM, stair = 1 - ease(clamp01(a2 * 3));
  const gone = 1 - ease(clamp01(S.a(3) * 3.5)); if (gone <= 0) return;
  g.save(); g.globalAlpha *= gone;
  // the five characters (each a token of its own), their ids above them
  D.chars.forEach(([t, id], i) => {
    const s = stag(a0, i, 5, .5) * stair;
    T(g, String(id), X0 + i * LW + (LW - 3) / 2, R0 - 9, { size: 10, color: P.muted, align: 'center', alpha: s });
    cell(g, X0 + i * LW, R0 + (1 - stag(a0, i, 5, .5)) * 6, LW - 3, CH, P.ember0, { alpha: s, label: vis(t), size: 16 });
  });
  // one row per merge: the fused token grows by a letter, the rest wait
  D.merges.forEach((m, r) => {
    const f = clamp01(u - r), last = r === nM - 1; if (f <= 0 || (last && S.a(3) > 0 && carry(S))) return;
    const y = lerp(R0 + r * RP, R0 + (r + 1) * RP, easeOut(f)), n = m.seq[0][0].length, al = ease(clamp01(f * 2)) * (last ? 1 : stair);
    const yy = last ? lerp(y, 150, ease(clamp01(a2 * 2.5))) : y;
    T(g, `#${m.rank}`, X0 - 14, yy + CH / 2 + 4, { size: 10, color: P.muted, align: 'right', alpha: al * stair });
    cell(g, X0, yy, n * LW - 3, CH, P.ember1, { alpha: al, label: vis(m.seq[0][0]), size: 16 });
    for (let i = n; i < 5; i++) cell(g, X0 + i * LW, yy, LW - 3, CH, P.pale, { alpha: al * stair, label: vis(D.chars[i][0]), size: 16, color: P.muted });
    T(g, String(m.id), X0 + 5 * LW + 11, yy + CH / 2 + 5, { size: 14, color: last ? P.ember : P.ink2, alpha: al });
  });
  if (a2 > 0) vocab(g, S, D, a2);
  g.restore();
}
const carry = (S) => S.a(2) >= .999;   // (the reply takes token 190 from the step before it, when that step is up)

// the vocabulary: one square per token, this one lit; then the same token as the one signal on the wire
function vocab(g, S, D, a2) {
  const COLS = 48, pt = (GX1 - GX0) / COLS, sq = pt - 2, top = 214, N = 768, hit = D.id, s1 = clamp01((a2 - .3) / .32), s2 = clamp01((a2 - .62) / .38);
  g.save(); const base = g.globalAlpha;
  for (let k = 0; k < N; k++) {
    const c = k % COLS, r = (k / COLS) | 0, s = clamp01((s1 * 1.6 - (c + r * 2) / (COLS + 32)) * 5); if (s <= 0) continue;
    g.globalAlpha = base * s; g.fillStyle = k === hit ? P.ember : P.grey;
    g.beginPath(); g.roundRect ? g.roundRect(GX0 + c * pt, top + r * pt, sq, sq, 1.5) : g.rect(GX0 + c * pt, top + r * pt, sq, sq); g.fill();
  }
  g.restore();
  const yb = top + (N / COLS) * pt + 4;
  bracket(g, GX0, GX1, yb, P.ink, clamp01(s1 * 2 - .8)); T(g, '1 / 768', 300, yb + 26, { size: 15, align: 'center', alpha: clamp01(s1 * 2.4 - 1.4) });
  // the square leaves the grid and lands on the wire as the game's own signal, set to 1
  const wy = yb + 84, bw = 40, hx = GX0 + (hit % COLS) * pt, hy = top + ((hit / COLS) | 0) * pt, mv = ease(clamp01(s2 / .7));
  hair(g, 40, wy + bw / 2, GX1, wy + bw / 2, P.red, easeOut(s2 * 1.4), .9);
  T(g, 'wire', 40, wy + bw / 2 - 7, { caps: true, color: P.red, alpha: clamp01(s2 * 3) });
  if (s2 > 0) {
    const x = lerp(hx, 300 - bw / 2, mv), y = lerp(hy, wy, mv), s = lerp(sq, bw, mv);
    cell(g, x, y, s, s, P.ember, { alpha: 1 - clamp01(mv * 2 - 1) });
    slot(g, S, D.icon, x, y, s, clamp01(mv * 2 - 1), mv >= 1 ? '1' : '');
  }
  const e = clamp01((s2 - .7) / .3);
  T(g, `${D.sig} = 1`, 300, wy - 12, { size: 15, align: 'center', alpha: e });
  T(g, `token ${D.id}, the ${D.type} signal`, 300, wy + bw + 20, { size: 13, color: P.muted, align: 'center', alpha: e });
}

// ---- a whole reply: 36 letters, and under them the 11 tokens they are read as (token 190 dropping in from above when
// it was just up); in step 4 the letters clear and the tokens leave for the list
function sentence(g, S, D) {
  const a3 = S.a(3); if (a3 <= 0) return;
  const c = carry(S), b = c ? clamp01((a3 - .2) / .8) : a3, L = [...D.sentence], n = L.length, drop = clamp01((b - .35) / .45), out = ease(clamp01(S.a(4) * 3));
  g.save(); g.globalAlpha *= 1 - out;
  L.forEach((ch, i) => cell(g, GX0 + i * LP, YL, LP - 2, 24, ch === ' ' ? P.pale : P.grey, { alpha: clamp01(b * 4 - i / n * 1.5), label: ch === ' ' ? null : ch, size: 11, color: P.ink2 }));
  bracket(g, GX0, GX1, YL + 30, P.ink, clamp01(b * 3 - .8)); T(g, `${n} characters`, 300, YL + 56, { size: 15, align: 'center', alpha: clamp01(b * 3 - 1.2) });
  const e = clamp01(drop * 2.5 - 1.4);
  bracket(g, GX0, GX1, YT + 50, P.ember, e * 1.5); T(g, `${D.toks.length} tokens`, 300, YT + 76, { size: 15, color: P.ember, align: 'center', alpha: e });
  g.restore();
  if (S.a(4) > 0) return;   // (the chips are drawn by the list from here on)
  chips(g, S, D, (i, x, w) => {
    const s = stag(drop, i, D.toks.length, .4);
    if (c && D.toks[i][1] === D.id) {   // token 190, from where it was lifted to
      const m = ease(clamp01(a3 / .45)), last = D.merges[D.merges.length - 1];
      return [lerp(X0, x, m), lerp(150, YT, m), lerp(last ? 5 * LW - 3 : w, w, m), lerp(CH, 28, m), 1, m];
    }
    return [x, lerp(YL, YT, easeOut(s)), w, 28, s, 1];
  });
}
// the 11 chips, wherever place() puts them: [x, y, w, h, alpha, how far they are from their first look (0..1)]
function chips(g, S, D, place) {
  let li = 0, edge = -1e9;
  D.toks.forEach(([t, id], i) => {
    const x0 = GX0 + li * LP, w0 = t.length * LP - 2; li += t.length;
    const [x, y, w, h, al, k] = place(i, x0, w0); if (al <= 0) return;
    cell(g, x, y, w, h, t.length > 1 ? P.ember1 : P.ember0, { alpha: al, label: vis(t), size: lerp(16, 11, k), color: P.ink });
    if (S.a(4) > 0) return;
    // its id under it, unless the one before took the room (phones, where the labels are larger)
    const tw = T(g, String(id), -1e4, -1e4, { size: 10 }), cx = x0 + w0 / 2;
    if (cx - tw / 2 > edge + 3) { T(g, String(id), cx, YT + 42, { size: 10, color: P.muted, align: 'center', alpha: clamp01(al * 2 - 1) * k }); edge = cx + tw / 2; }
  });
}

// ---- the 11 tokens lined up, each beside the signal it travels on: its icon (as a signal set to 1), its name and kind
function signals(g, S, D) {
  const a4 = S.a(4), c = S.a(3) >= .999, b = c ? a4 : clamp01((a4 - .2) / .8), n = D.toks.length, ix = GX0 + CW4 + 46, IS = 26;
  chips(g, S, D, (i, x, w) => {
    const ty = LT + i * LR, m = c ? ease(stag(clamp01((a4 - .05) / .5), i, n, .5)) : 1, al = c ? 1 : stag(clamp01(b / .35), i, n, .5);
    return [lerp(x, GX0, m), lerp(YT, ty, m), lerp(w, CW4, m), lerp(28, 24, m), al, 1];
  });
  const r = c ? clamp01((a4 - .4) / .45) : clamp01((b - .25) / .6);
  // the wire they all take, one at a time
  hair(g, ix + IS / 2, LT - 14, ix + IS / 2, LT + (n - 1) * LR + 34, P.red, easeOut(r), .9);
  T(g, 'one wire', ix + IS / 2, LT - 20, { caps: true, color: P.red, align: 'center', alpha: clamp01(r * 3) });
  // (the kind goes where it fits beside the longest name: not on phones, where the labels are larger)
  const room = GX1 - (ix + IS + 12) - Math.max(...D.signals.map((s) => T(g, s.sig, -1e4, -1e4, { size: 14 }))) - Math.max(...D.signals.map((s) => T(g, s.type, -1e4, -1e4, { caps: true }))) > 12;
  D.signals.forEach((s, i) => {
    const y = LT + i * LR, e = stag(r, i, n, .5);
    T(g, String(s.id), GX0 + CW4 + 8, y + 16.5, { size: 11, color: P.muted, alpha: e });
    slot(g, S, s.icon, ix + (1 - e) * -10, y - 1, IS, e);
    T(g, s.sig, ix + IS + 12, y + 17, { size: 14, alpha: e });
    if (room) T(g, s.type, GX1, y + 16, { caps: true, color: P.muted, align: 'right', alpha: e });
  });
  T(g, 'each step, its token’s signal is the one set to 1', 300, LT + n * LR + 26, { size: 13, color: P.muted, align: 'center', alpha: clamp01((r - .8) * 5) });
}
