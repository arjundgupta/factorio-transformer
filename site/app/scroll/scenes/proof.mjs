// "Proving it's real": the four checks, each must match letter for letter (numbers from the verification records,
// data/proof.mjs), each with what was compared drawn under the list: a square per predicted token, ten screens, the
// pasted build, the main save. Then the reference and the game side by side, letter by letter; then the reference's
// own lines next to the combinators they mirror.
import { P, LX, GX0, GX1, T, cell, bracket, hair, photo, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const W = GX1 - GX0;
let DY = 270;   // where the picture under the list starts: just below the last row shown, so a short list leaves no gap

export default {
  box: [96, 600],
  steps: [
    { t: 'training: 1,962 of 1,962 tokens', c: 'ink', dur: 1.3 },
    { t: 'bench world: 10 of 10 prompts', c: 'ink', dur: 1 },
    { t: 'blueprint: pasted into an empty world', c: 'ink', dur: 1 },
    { t: 'main save: the model deployed', c: 'ink', dur: .8 },
    { t: 'reference and game, letter by letter', c: 'ink', dur: 1.4 },
    { t: 'one line per combinator', c: 'ink', dur: 1.1 },
  ],
  init(env) { (window.requestIdleCallback || setTimeout)(() => ['v3_full', 'world_context'].forEach((n) => env.img(n))); },   // the photographs, loaded ahead
  draw(g, S) {
    const D = S.data.proof, list = 1 - S.e(4);
    if (list > 0) { g.save(); g.globalAlpha = list; checks(g, S, D); g.restore(); }
    const l4 = S.e(4) * (1 - S.e(5));
    if (l4 > 0) { g.save(); g.globalAlpha = l4; letters(g, S, D); g.restore(); }
    if (S.e(5) > 0) { g.save(); g.globalAlpha = S.e(5); lines(g, S, D); g.restore(); }
  },
};

// ---- the four levels, and what each compared
function checks(g, S, D) {
  const rows = [
    ['training', 'QAT model and the integer reference', `${num(D.agree[0])} / ${num(D.agree[1])}`],
    ['bench', 'the in-game screen and the reference', `${D.bench[0]} / ${D.bench[1]}`],
    ['blueprint', `${D.bpMB} MB, pasted into an empty world`, 'equal'],
    ['main save', 'the model in the normal save', 'equal'],
  ];
  rows.forEach(([name, what, res], i) => {
    const a = S.a(i), y = 130 + i * 32, s = ease(a * 2.2), done = clamp01(a * 2 - 1), cur = i === Math.min(3, S.step);
    if (s <= 0) return;
    T(g, name, LX, y, { caps: true, color: cur ? P.ember : P.ink2, alpha: s });
    T(g, what, GX0 + 38, y, { size: 14, color: P.ink2, alpha: s });
    T(g, res, GX1, y, { size: 15, color: P.blue, align: 'right', alpha: s * done });
  });
  DY = 174 + 32 * [1, 2, 3].reduce((t, i) => t + ease(clamp01(S.a(i) * 4)), 0);
  // what each level looks like, below the list: each clears before the next
  const d = (i) => ease(clamp01((S.a(i) - (i ? .25 : 0)) * 5)) * (i < 3 ? 1 - ease(clamp01(S.a(i + 1) * 4)) : 1);
  [grid, screens, paste, world].forEach((f, i) => { if (d(i) > 0 && S.a(i) > 0) { g.save(); g.globalAlpha *= d(i); f(g, S, D, i ? clamp01((S.a(i) - .25) / .75) : S.a(0)); g.restore(); } });
}

function grid(g, S, D, a) {   // one square per next-token prediction, filling as each one matches
  const n = D.agree[1], COLS = 109, pt = W / COLS, sq = pt - 1.6, lit = Math.round(n * easeOut(a)), base = g.globalAlpha;
  for (let i = 0; i < n; i++) { g.fillStyle = i < lit ? P.blue1 : P.grey; g.beginPath(); g.roundRect ? g.roundRect(GX0 + (i % COLS) * pt, DY + ((i / COLS) | 0) * pt, sq, sq, 1) : g.rect(GX0 + (i % COLS) * pt, DY + ((i / COLS) | 0) * pt, sq, sq); g.fill(); }
  g.globalAlpha = base;
  const yb = DY + Math.ceil(n / COLS) * pt + 4;
  bracket(g, GX0, GX1, yb, P.blue, clamp01(a * 2)); T(g, `${num(lit)} / ${num(n)} positions equal`, 300, yb + 26, { size: 15, color: P.blue, align: 'center' });
  T(g, `${D.chats} validation chats`, GX1, DY - 8, { size: 10, color: P.muted, align: 'right' });
}

function screens(g, S, D, a) {   // ten in-game screens, each read back and compared with the reference
  const n = D.bench[1], gap = 8, w = (W - 4 * gap) / 5, h = 50, q = 5.2;
  for (let i = 0; i < n; i++) {
    const s = stag(a, i, n, .4), x = GX0 + (i % 5) * (w + gap), y = DY + ((i / 5) | 0) * (h + gap), ok = clamp01(s * 2 - 1);
    if (s <= 0) continue;
    cell(g, x, y, w, h, P.pale, { alpha: s });
    for (let r = 0; r < 2; r++) for (let k = 0; k < 10 - r * 4 + (i % 3); k++) cell(g, x + 9 + k * (q + 2), y + 13 + r * 14, q, 8, ok > .5 ? P.blue1 : P.faint, { alpha: s, r: 1 });   // its two rows of letters
    T(g, String(i + 1), x + w - 8, y + h - 7, { size: 10, color: P.muted, align: 'right', alpha: s });
  }
  const yb = DY + 2 * (h + gap), e = clamp01(a * 2 - 1);
  bracket(g, GX0, GX1, yb, P.blue, e * 1.5); T(g, `${D.bench[0]} / ${n} prompts equal`, 300, yb + 26, { size: 15, color: P.blue, align: 'center', alpha: e });
}

function paste(g, S, D, a) {   // the blueprint, pasted: the build appears across an empty world
  const h = W * 399.3 / 1422.2, im = S.img('v3_full'), t = easeOut(clamp01(a * 1.4));
  g.save(); g.beginPath(); g.roundRect ? g.roundRect(GX0, DY, W, h, 3) : g.rect(GX0, DY, W, h); g.fillStyle = P.pale; g.fill(); g.clip();
  if (im) { g.beginPath(); g.rect(GX0, DY, W * t, h); g.clip(); g.drawImage(im, GX0, DY, W, h); }
  g.restore();
  const e = clamp01(a * 2 - 1);
  bracket(g, GX0, GX1, DY + h + 6, P.blue, e * 1.5); T(g, `${num(D.entities)} entities, the same replies`, 300, DY + h + 32, { size: 15, color: P.blue, align: 'center', alpha: e });
}

function world(g, S, D, a) {   // the main save: the whole of it, the GPT among the builds that came before it
  const m = S.data.shots.world_context, V = S.data.views || {}; if (!m) return;
  const w = 460, h = w * m.rect[3] / m.rect[2];
  const parts = [[S.data.V3, 'the GPT'], [V.trainer, 'trainer'], [V.v1, '1M version'], [V.v0, 'prototype']].filter(([b]) => b);
  photo(g, S.img('world_context'), m.rect, parts.map(([box]) => ({ box })), 300 - w / 2, DY, w, h, { labels: clamp01(a * 2 - .6), legend: false,
    colors: [P.ember, P.muted, P.muted, P.muted], names: parts.map(([, n]) => n), nameSide: 'above' });
}

// ---- the reference's reply and the game's screen, letter by letter
function letters(g, S, D) {
  const r = D.reply, gm = D.game || r, n = r.length, a = S.a(4), pt = W / n, y1 = 250, y2 = 284, sweep = clamp01((a - .3) / .5);
  T(g, `“${D.prompt}”`, 300, y1 - 26, { size: 15, color: P.ink2, align: 'center', alpha: ease(a * 3) });
  T(g, 'numpy', LX, y1 + 16, { caps: true, color: P.ink2, alpha: ease(a * 3) }); T(g, 'game', LX, y2 + 16, { caps: true, color: P.ink2, alpha: ease(a * 3) });
  let ok = 0;
  for (let i = 0; i < n; i++) {
    const s = clamp01(a * 4 - i / n * 1.2), same = gm[i] === r[i], hit = sweep * n > i + .5;
    if (hit && same) ok++;
    cell(g, GX0 + i * pt, y1, pt - 2, 26, P.grey, { alpha: s, label: r[i] === ' ' ? null : r[i], size: 12, color: P.ink2 });
    cell(g, GX0 + i * pt, y2, pt - 2, 26, hit && same ? P.blue1 : P.pale, { alpha: s, label: gm[i] === ' ' ? null : gm[i], size: 12, color: hit ? P.ink : P.ink2 });
  }
  if (sweep > 0 && sweep < 1) { const x = GX0 + sweep * W; hair(g, x, y1 - 5, x, y2 + 31, P.ink, 1, .9, 1.5); }   // the comparison, passing along
  bracket(g, GX0, GX1, y2 + 32, P.blue, clamp01(sweep * 3)); T(g, `${ok} / ${n} letters equal`, 300, y2 + 58, { size: 15, color: P.blue, align: 'center', alpha: clamp01(sweep * 4) });
}

// ---- the reference's own lines, and the combinator each one mirrors
function lines(g, S, D) {
  const a = S.a(5), rows = D.pairs, y0 = 156, rp = 62, lw = 306, rx = GX0 + lw + 10, rw = GX1 - rx;
  T(g, `intsim.py, ${D.intsimLines} lines`, GX0 + lw / 2, y0 - 14, { caps: true, color: P.blue, align: 'center', alpha: ease(a * 3) });
  T(g, 'the circuit', rx + rw / 2, y0 - 14, { caps: true, color: P.ember, align: 'center', alpha: ease(a * 3) });
  rows.forEach((r, i) => {
    const s = stag(clamp01(a / .85), i, rows.length, .45), y = y0 + i * rp, mv = easeOut(clamp01(s * 2 - .9));
    if (s <= 0) return;
    T(g, String(r.line), GX0 - 10, y + 26, { size: 10, color: P.muted, align: 'right', alpha: s });
    cell(g, GX0, y, lw, 42, P.blue0, { alpha: ease(clamp01(s * 2)), label: r.show, size: 12 });
    if (mv > 0 && mv < 1) cell(g, lerp(GX0, rx, mv), y, lerp(lw, rw, mv), 42, P.blue0, { alpha: .7 * (1 - mv) });
    const on = ease(clamp01(mv * 3 - 1.6));
    cell(g, rx, y, rw, 42, P.ember1, { alpha: on });
    T(g, r.setting, rx + rw / 2, y + 19, { size: 13, align: 'center', alpha: on }); T(g, r.kind, rx + rw / 2, y + 34, { size: 10, color: P.ink2, align: 'center', alpha: on });
  });
}
