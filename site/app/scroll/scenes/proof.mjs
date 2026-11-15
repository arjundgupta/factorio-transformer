// "Proving it's real": the four checks, each must match letter for letter (numbers from the verification records,
// data/proof.mjs); then the reference and the game side by side; then the reference's lines next to the
// combinators they mirror.
import { C, text, chip, box, wire, arrow, combinator, shot, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const OK = C.green, DARK = '#1c1b19', LIGHT = '#f3efe6';

export default {
  box: [96, 600],
  steps: [
    { t: 'training: 1,962 of 1,962 tokens', c: 'green', dur: 1.3 },
    { t: 'bench world: 10 of 10 prompts', c: 'green', dur: .9 },
    { t: 'blueprint: pasted into an empty world', c: 'green', dur: .9 },
    { t: 'main save: the model deployed', c: 'green', dur: .8 },
    { t: 'reference and game, letter by letter', c: 'ink', dur: 1.2 },
    { t: 'one line per combinator', c: 'ink', dur: 1 },
  ],
  draw(g, S) {
    const P = S.data.proof;
    const list = 1 - S.e(4);
    if (list > 0) { g.save(); g.globalAlpha = list; checks(g, S, P); g.restore(); }
    const l4 = S.e(4) * (1 - S.e(5));
    if (l4 > 0) { g.save(); g.globalAlpha = l4; letters(g, S, P); g.restore(); }
    if (S.e(5) > 0) { g.save(); g.globalAlpha = S.e(5); lines(g, S, P); g.restore(); }
  },
};

const tick = (g, x, y, a, color = OK) => {   // a check mark, drawn stroke by stroke
  if (a <= 0) return;
  wire(g, [[x - 5, y], [x - 1.5, y + 4], [x + 6, y - 5]], color, easeOut(a), 2.2);
};

// ---- the four levels, and what each compared
function checks(g, S, P) {
  const rows = [
    ['training', 'QAT model vs the integer reference', `${num(P.agree[0])} / ${num(P.agree[1])}`],
    ['bench world', 'in-game screen vs the reference', `${P.bench[0]} / ${P.bench[1]}`],
    ['blueprint', `${P.bpMB} MB, pasted into an empty world`, 'matches'],
    ['main save', 'the model deployed in the normal save', 'matches'],
  ];
  rows.forEach(([name, what, res], i) => {
    const a = S.a(i), y = 126 + i * 40, s = ease(a * 2.2), done = clamp01(a * 1.6 - .6);
    if (s <= 0) return;
    const cur = i === Math.min(3, S.step);
    text(g, name, 30, y, { size: 13, color: C.ink, weight: 600, alpha: s });
    text(g, what, 132, y, { size: 11.5, color: C.ink2, alpha: s });
    text(g, res, 540, y, { size: 12.5, color: done > .5 ? OK : C.muted, align: 'right', alpha: s, weight: 600 });
    tick(g, 557, y - 4, done);
    if (i < 3) { g.save(); g.globalAlpha *= s * .6; g.fillStyle = C.line; g.fillRect(30, y + 16, 540, 1); g.restore(); }
    if (cur && S.step <= 3) box(g, 22, y - 22, 556, 34, { fill: null, stroke: OK, lw: 1.2, r: 5, alpha: s * .5 * (1 - S.e(4)) });
  });
  // what each level looks like, below the list
  const d = (i) => S.e(i) * (i < 3 ? 1 - S.e(i + 1) : 1);
  if (d(0) > 0) { g.save(); g.globalAlpha *= d(0); grid(g, S, P); g.restore(); }
  if (d(1) > 0) { g.save(); g.globalAlpha *= d(1); screens(g, S, P); g.restore(); }
  if (d(2) > 0) { g.save(); g.globalAlpha *= d(2); paste(g, S, P); g.restore(); }
  if (d(3) > 0) { g.save(); g.globalAlpha *= d(3); world(g, S, P); g.restore(); }
}

function grid(g, S, P) {   // one cell per next-token prediction, turning green as it matches
  const n = P.agree[1], cols = 81, c = 6.6, x0 = 300 - cols * c / 2, y0 = 316, a = S.a(0), lit = Math.round(n * easeOut(a));
  text(g, `every position of ${P.chats} validation chats`, x0, y0 - 14, { size: 11, color: C.muted });
  for (let i = 0; i < n; i++) {
    const x = x0 + (i % cols) * c, y = y0 + Math.floor(i / cols) * c;
    g.fillStyle = i < lit ? OK : C.cell; g.fillRect(x, y, c - 1.2, c - 1.2);
  }
  const yb = y0 + Math.ceil(n / cols) * c + 30;
  text(g, `${num(lit)} / ${num(n)}`, 300, yb, { size: 22, color: lit === n ? OK : C.ink, align: 'center', weight: 600 });
  text(g, 'next tokens identical', 300, yb + 20, { size: 11, color: C.muted, align: 'center', alpha: clamp01(a * 3 - 2) });
}

function screens(g, S, P) {   // ten in-game screens, each read back and compared with the reference
  const a = S.a(1), n = P.bench[1], w = 96, h = 46, gx = 12, x0 = 300 - (5 * w + 4 * gx) / 2, y0 = 330;
  for (let i = 0; i < n; i++) {
    const s = stag(a, i, n, .4), x = x0 + (i % 5) * (w + gx), y = y0 + Math.floor(i / 5) * (h + 22);
    if (s <= 0) continue;
    box(g, x, y, w, h, { fill: DARK, stroke: null, r: 4, alpha: s });
    g.save(); g.globalAlpha *= s * .55; g.fillStyle = LIGHT;
    for (let r = 0; r < 2; r++) for (let k = 0; k < 9 - r * 4 + (i % 3); k++) g.fillRect(x + 8 + k * 9, y + 12 + r * 14, 6, 7);
    g.restore();
    tick(g, x + w - 13, y + h + 11, clamp01(s * 2 - 1));
  }
  const yb = y0 + 2 * (h + 22) + 30;
  text(g, `${P.bench[0]} / ${n}`, 300, yb, { size: 22, color: OK, align: 'center', weight: 600, alpha: clamp01(a * 2 - 1) });
  text(g, 'some on a smaller 1M-parameter copy, plus the screen-full stop', 300, yb + 20, { size: 11, color: C.muted, align: 'center', alpha: clamp01(a * 2 - 1) });
}

function paste(g, S, P) {   // the blueprint string into an empty world, then the same screen
  const a = S.a(2), y = 340;
  const f = ease(a * 2.5);
  box(g, 30, y, 150, 86, { fill: '#ffffff', stroke: C.line, r: 6, alpha: f });
  g.save(); g.globalAlpha *= f; g.fillStyle = C.cell; for (let r = 0; r < 6; r++) g.fillRect(44, y + 14 + r * 10, r === 5 ? 60 : 122, 4); g.restore();
  text(g, 'the blueprint', 105, y + 104, { size: 11, color: C.ink2, align: 'center', alpha: f });
  text(g, `${P.bpMB} MB blueprint`, 105, y + 120, { size: 11, color: C.muted, align: 'center', alpha: f });
  arrow(g, 192, y + 43, 236, y + 43, C.ink2, ease(a * 2 - .4));
  const w = 330, h = w * 399.3 / 1422.2, x = 244, s = ease(a * 2 - .7), im = S.img('v3_full');
  if (im && s > 0) { g.save(); g.globalAlpha *= clamp01(a * 2 - 1); g.drawImage(im, x + 4, y + 43 - h / 2, w - 8, h); g.restore(); }
  text(g, `${num(P.entities)} entities · the screen matches the reference`, x + w / 2, y + 120, { size: 11, color: OK, align: 'center', alpha: clamp01(a * 2.5 - 1.5) });
}

function world(g, S, P) {   // the main save: v3 among the other builds
  const m = S.data.shots.world_context, V3 = S.data.V3;
  if (!m) return;
  // the world's photo cut down to where the builds are (it is transparent around them)
  const im = S.img('world_context'), B = [-905, -20, 1440, 1195], [rx, ry, rw, rh] = m.rect, a = clamp01(S.a(3) * 2 - .2);
  const w = 360, k = w / B[2], h = B[3] * k, x = 300 - w / 2, y = 250;
  if (im && a > 0) {
    const sx = im.naturalWidth / rw, sy = im.naturalHeight / rh;
    g.save(); g.globalAlpha *= a; g.drawImage(im, (B[0] - rx) * sx, (B[1] - ry) * sy, B[2] * sx, B[3] * sy, x, y, w, h); g.restore();
  }
  const l = clamp01(S.a(3) * 2 - .6), X = (v) => x + (v - B[0]) * k, Y = (v) => y + (v - B[1]) * k;
  if (l > 0) {
    g.save(); g.globalAlpha *= l; g.strokeStyle = OK; g.lineWidth = 2; g.strokeRect(X(V3[0]) - 3, Y(V3[1]) - 3, V3[2] * k + 6, V3[3] * k + 6); g.restore();
    text(g, 'The GPT', X(V3[0]), Y(V3[1] + V3[3]) + 20, { size: 12, color: OK, weight: 600, alpha: l });
    text(g, 'pasted from the same blueprint; replies match', X(V3[0]) + 62, Y(V3[1] + V3[3]) + 20, { size: 12, color: C.ink2, alpha: l });
  }
}

// ---- the reference's reply and the game's screen, letter by letter
function letters(g, S, P) {
  const r = P.reply, n = r.length, a = S.a(4), cw = Math.min(19, 540 / n), x0 = 300 - n * cw / 2;
  text(g, `“${P.prompt}”`, 300, 186, { size: 12, color: C.ink2, align: 'center' });
  text(g, 'reference', x0, 236, { size: 11, color: C.muted });
  text(g, 'game screen', x0, 350, { size: 11, color: C.muted });
  let ok = 0;
  for (let i = 0; i < n; i++) {
    const s = stag(a, i, n, .25), x = x0 + i * cw, ch = r[i] === ' ' ? '' : r[i], gc = (P.game || r)[i] === ' ' ? '' : (P.game || r)[i] || '';
    if (s <= 0) continue;
    box(g, x + .8, 246, cw - 1.6, 26, { fill: '#ffffff', stroke: C.line, r: 3, alpha: s });
    text(g, ch, x + cw / 2, 263, { size: 13, color: C.ink, align: 'center', alpha: s });
    box(g, x + .8, 360, cw - 1.6, 26, { fill: DARK, stroke: null, r: 3, alpha: s });
    text(g, gc, x + cw / 2, 377, { size: 13, color: LIGHT, align: 'center', alpha: s });
    const same = gc === ch, c = clamp01(s * 2 - 1); if (same) tick(g, x + cw / 2 - 1, 314, c);
    if (c >= 1 && same) ok++;
  }
  text(g, `${ok} of ${n} letters`, 300, 432, { size: 13, color: ok === n ? OK : C.ink2, align: 'center', weight: 600, alpha: ease(a * 2) });
}

// ---- the reference's own lines, and the combinator each one mirrors
function lines(g, S, P) {
  const a = S.a(5), rows = P.pairs, y0 = 168, rh = 62;
  text(g, `fgpt/intsim.py · ${P.intsimLines} lines`, 30, y0 - 24, { size: 11, color: C.muted });
  text(g, 'in the circuit', 570, y0 - 24, { size: 11, color: C.muted, align: 'right' });
  rows.forEach((r, i) => {
    const s = stag(a, i, rows.length, .45), y = y0 + i * rh;
    if (s <= 0) return;
    const code = r.show;
    text(g, String(r.line), 30, y + 4, { size: 10, color: C.muted, alpha: s });
    text(g, code, 56, y + 4, { size: 10, color: C.ink, alpha: s });
    wire(g, [[350, y], [372, y]], C.faint, s, 1.2);
    combinator(g, 378, y - 21, 192, 42, r.setting, { sub: r.kind, alpha: s, size: 11 });
  });
}
