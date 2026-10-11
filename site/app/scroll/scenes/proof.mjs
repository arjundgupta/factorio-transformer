// "Proving it's real": the four checks, each must match letter for letter (numbers from the verification records,
// data/proof.mjs), each with what was compared drawn under the list: one real validation chat token by token (the QAT
// model's pick against the integer reference's) and then all 40 chats, a square per position; the bench run's ten
// prompts and replies; the pasted build; the main save, its parts tagged. Then the reference and the game side by side,
// letter by letter; then the reference's own lines and the combinators they mirror, with how many of each the build has.
import { K, fsize, SERIF, P, LX, GX0, GX1, T, cell, bracket, hair, photo, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const W = GX1 - GX0;
let DY = 270;   // where the picture under the list starts: just below the last row shown, so a short list leaves no gap

// the two photographs (7.7 MB) load only once a proof drawing is within about two screens of the window
function nearby(fn) {
  const els = [...document.querySelectorAll('[data-vis="proof"], [data-items*=\'"proof"\']')].map((e) => e.closest('.walk, .seq, .scene') || e);
  if (!els.length || !('IntersectionObserver' in window)) { (window.requestIdleCallback || setTimeout)(fn); return; }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: '200% 0px' });
  els.forEach((e) => io.observe(e));
}

export default {
  box: [96, 720],
  steps: [
    { t: 'training: 1,962 of 1,962 tokens', c: 'ink', dur: 1.6 },
    { t: 'bench world: 10 of 10 prompts', c: 'ink', dur: 1.2 },
    { t: 'blueprint: pasted into an empty world', c: 'ink', dur: 1 },
    { t: 'main save: the model deployed', c: 'ink', dur: 1 },
    { t: 'reference and game, letter by letter', c: 'ink', dur: 1.4 },
    { t: 'one line per combinator', c: 'ink', dur: 1.1 },
  ],
  init(env) { nearby(() => ['v3_full', 'world_context'].forEach((n) => env.img(n))); },
  draw(g, S) {
    const D = S.data.proof, list = 1 - S.e(4);
    if (list > 0) { g.save(); g.globalAlpha = list; checks(g, S, D); g.restore(); }
    const l4 = S.e(4) * (1 - S.e(5));
    if (l4 > 0) { g.save(); g.globalAlpha = l4; letters(g, S, D); g.restore(); }
    if (S.e(5) > 0) { g.save(); g.globalAlpha = S.e(5); lines(g, S, D); g.restore(); }
  },
};

// a check mark, drawn (so it is the same in every font)
function tick(g, x, y, s, al, c = P.blue) {
  if (al <= 0) return;
  g.save(); g.globalAlpha *= al; g.strokeStyle = c; g.lineWidth = 1.8; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * .35, y + s * .35); g.lineTo(x + s, y - s * .45); g.stroke(); g.restore();
}

// ---- the four levels, and what each compared
function checks(g, S, D) {
  const rows = [
    ['training', 'QAT model and the reference', `${num(D.agree[0])} / ${num(D.agree[1])}`],
    ['bench', 'screen and reference, test world', `${D.bench[0]} / ${D.bench[1]}`],
    ['blueprint', `${D.bpMB} MB, pasted into an empty world`, 'equal'],
    ['main save', 'the model in the normal save', 'equal'],
  ];
  // (the descriptions start after the longest name, which phones draw larger)
  g.save(); g.font = `400 ${fsize(10.5)}px ${SERIF}`; if ('letterSpacing' in g) g.letterSpacing = '0.08em'; const nx = Math.max(GX0 + 38, LX + Math.max(...rows.map(([n]) => g.measureText(n.toUpperCase()).width)) + 12); g.restore();
  rows.forEach(([name, what, res], i) => {
    const a = S.a(i), y = 130 + i * 28, s = ease(a * 2.2), done = clamp01(a * 2 - 1), cur = i === Math.min(3, S.step);
    if (s <= 0) return;
    T(g, name, LX, y, { caps: true, color: cur ? P.blue : P.ink2, alpha: s });
    T(g, what, nx, y, { size: 14, color: P.ink2, alpha: s });
    T(g, res, GX1, y, { size: 15, color: P.ink, align: 'right', alpha: s * done });
  });
  DY = 166 + 28 * [1, 2, 3].reduce((t, i) => t + ease(clamp01(S.a(i) * 4)), 0);
  // what each level looks like, below the list: each clears before the next
  const d = (i) => ease(clamp01((S.a(i) - (i ? .25 : 0)) * 5)) * (i < 3 ? 1 - ease(clamp01(S.a(i + 1) * 4)) : 1);
  [(g, S, D, a) => trainCheck(g, a, D, S.data.head?.tokens, DY, 560), screens, paste, world].forEach((f, i) => { if (d(i) > 0 && S.a(i) > 0) { g.save(); g.globalAlpha *= d(i); f(g, S, D, i ? clamp01((S.a(i) - .25) / .75) : S.a(0)); g.restore(); } });
}

// ---- training: one validation chat position by position (the token read; the next token the QAT model picks; the one
// the integer reference picks), compared by a sweep; then all 40 chats, a square per position, the same at every one.
// (Also the last part of the training deep dive.) No running count: the result is stated once, at the end
export function trainCheck(g, a, D, toks, y0, bottom) {
  if (!toks || !D.check) return;
  const ch = D.check[D.show], n = ch.x.length, sh = (t) => toks[t].replace(/ /g, '␣'), p0 = Math.max(0, ch.x.findIndex((t) => toks[t] === '>'));
  // the prompt as words; then the reply's positions, columns as wide as their longest token, wrapped onto lines
  const prompt = ch.x.slice(1, p0).map((t) => toks[t]).join('');
  T(g, `the reply to “${prompt}”`, GX0, y0 + 8, { size: 13, color: P.ink2, alpha: ease(clamp01(a / .12)) });
  y0 += 22;
  g.save(); g.font = `400 ${fsize(11)}px ${SERIF}`; const wd = (t) => g.measureText(sh(t)).width; g.restore();
  const cols = [], gap = 3; let x = GX0, line = 0;
  for (let p = p0; p < n; p++) {
    const w = Math.max(wd(ch.x[p]), wd(ch.qat[p]), wd(ch.ref[p])) + 8;
    if (x + w > GX1 + 1) { x = GX0; line++; }
    cols.push({ x, w, line, p }); x += w + gap;
  }
  const RH = Math.max(18, fsize(11) + 5), LH = 3 * (RH + 2) + 14, lines = line + 1, in0 = ease(clamp01(a / .12)), nc = cols.length, sweep = clamp01((a - .1) / .45) * nc;
  const rowName = ['in', 'QAT', 'ref'];   // (the token read; the QAT model's pick; the integer reference's)
  for (let l = 0; l < lines; l++) rowName.forEach((r, k) => T(g, r, GX0 - 8, y0 + l * LH + k * (RH + 2) + RH / 2 + 4, { caps: true, color: k ? P.ink2 : P.muted, align: 'right', alpha: in0 }));
  cols.forEach((c, i) => {
    const p = c.p, y = y0 + c.line * LH, hit = clamp01(sweep - i), s = in0 * clamp01((a * 12 - i / nc * 1.2));
    if (s <= 0) return;
    cell(g, c.x, y, c.w, RH, P.ember0, { alpha: s, label: sh(ch.x[p]), size: 11, color: P.ink2 });   // (tokens: ember; the picks darker)
    for (const [k, t] of [[1, ch.qat[p]], [2, ch.ref[p]]]) {
      cell(g, c.x, y + k * (RH + 2), c.w, RH, P.pale, { alpha: s });
      cell(g, c.x, y + k * (RH + 2), c.w, RH, P.ember1, { alpha: s * hit, label: sh(t), size: 11 });
      if (hit < 1) T(g, sh(t), c.x + c.w / 2, y + k * (RH + 2) + RH / 2 + 4, { size: 11, color: P.ink2, align: 'center', alpha: s * (1 - hit) });
    }
  });
  const sp = Math.min(nc - 1, Math.floor(sweep));
  if (sweep > 0 && sweep < nc) { const c = cols[sp], sx = c.x + (c.w + gap) * (sweep - sp); hair(g, sx, y0 + c.line * LH - 4, sx, y0 + c.line * LH + 3 * (RH + 2) + 2, P.ink, 1, .9, 1.5); }
  // all 40 chats, one row each, a square per position: every one the same token
  // (rows as tall as the room left allows: a phone's larger words leave less)
  const yg = y0 + lines * LH + 10, maxL = Math.max(...D.check.map((c) => c.x.length)), pt = W / maxL, sq = pt - 1.4, rp = Math.max(2.5, Math.min(pt, 6, (bottom - 44 - yg) / D.check.length)), cas = clamp01((a - .55) / .3) * D.check.length;
  T(g, `all ${D.check.length} validation chats, one row each`, GX0, yg - 6, { size: 11, color: P.muted, alpha: clamp01(cas) });
  D.check.forEach((c, j) => {
    const s = clamp01(cas - j); if (s <= 0) return;
    const y = yg + j * rp;
    g.save(); g.globalAlpha *= s; g.fillStyle = j === D.show ? P.ember : P.ember1;
    for (let p = 0; p < c.x.length; p++) if (c.qat[p] === c.ref[p]) g.fillRect(GX0 + p * pt, y, sq, Math.max(1.2, rp - 1.2));
    g.restore();
  });
  const yb = yg + D.check.length * rp + 4, e = clamp01((a - .85) / .15), tot = D.check.reduce((t, c) => t + c.x.length, 0);
  bracket(g, GX0, GX1, yb, P.ink, e * 1.5);
  T(g, `${num(tot)} positions: the same next token from both, every time`, 300, yb + 26, { size: 15, align: 'center', alpha: e });
}

// ---- bench: the run's ten prompts, the game's screen against the reference (the 8.5M model and its 1M copy)
function screens(g, S, D, a) {
  const runs = D.runs || [], n = runs.length, rh = 30, y0 = DY, z1 = Math.min(fsize(10), 11), z2 = Math.min(fsize(11), 12.5);   // (two lines a screen, held to its height: ten fit on a phone too)
  runs.forEach((r, i) => {
    const s = stag(clamp01(a / .8), i, n, .4), y = y0 + i * (rh + 2), ok = clamp01(s * 2 - 1);
    if (s <= 0) return;
    cell(g, GX0, y, W, rh, P.pale, { alpha: s, r: 3 });
    T(g, `<${r.prompt}>`, GX0 + 8, y + 2 + z1, { size: z1, px: true, color: P.ink2, alpha: s });
    T(g, r.reply, GX0 + 8, y + 4 + z1 + z2, { size: z2, px: true, color: P.ink, alpha: s });
    T(g, r.model, GX1 - 26, y + 3 + z1, { size: z1, px: true, color: P.muted, align: 'right', alpha: s });
    tick(g, GX1 - 18, y + 20, 10, ok);
  });
  const yb = y0 + n * (rh + 2) + 2, e = clamp01(a * 2 - 1), big = runs.filter((r) => r.model === '8.5M').length;
  bracket(g, GX0, GX1, yb, P.ink, e * 1.5);
  T(g, `${big} on the 8.5M model, ${n - big} on its 1M copy:`, 300, yb + 24, { size: 14, align: 'center', alpha: e });
  T(g, 'every screen equals the reference', 300, yb + 24 + fsize(14) * 1.2, { size: 14, align: 'center', alpha: e });
}

function paste(g, S, D, a) {   // the blueprint, pasted: the build appears across an empty world
  const h = W * 399.3 / 1422.2, im = S.img('v3_full'), t = easeOut(clamp01(a * 1.4));
  g.save(); g.beginPath(); g.roundRect ? g.roundRect(GX0, DY, W, h, 3) : g.rect(GX0, DY, W, h); g.fillStyle = P.pale; g.fill(); g.clip();
  if (im) { g.beginPath(); g.rect(GX0, DY, W * t, h); g.clip(); g.drawImage(im, GX0, DY, W, h); }
  g.restore();
  const e = clamp01(a * 2 - 1);
  bracket(g, GX0, GX1, DY + h + 6, P.ink, e * 1.5); T(g, `${num(D.entities)} entities, the same replies`, 300, DY + h + 32, { size: 15, align: 'center', alpha: e });
}

// the main save: the whole of it, the GPT among the builds that came before it, each part a numbered tag with a key
// under the picture (as the stages in the game do)
function world(g, S, D, a) {
  const m = S.data.shots.world_context, V = S.data.views || {}; if (!m) return;
  const w = 340, h = w * m.rect[3] / m.rect[2], pr = D.params || {}, k = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M` : `${Math.round(v / 1e3)}K`);
  const parts = [[S.data.V3, 'the GPT', `${k(pr.v3t)} parameters, 8 layers`], [V.trainer, 'trainer', 'learns in the game, 3,040 parameters'],
    [V.v1, '1M version', `the ${k(pr.v1t)}-parameter copy`], [V.v0, 'prototype', `the first build, ${k(pr.v0)} parameters`]].filter(([b]) => b);
  photo(g, S.img('world_context'), m.rect, parts.map(([box, kk, t]) => ({ box, k: kk, t })), 300 - w / 2, DY, w, h, { labels: clamp01(a * 2 - .6), legend: true, tags: true,
    colors: [P.blue, P.ink, P.ink, P.ink] });
}

// ---- the reference's reply and the game's screen, letter by letter (the result said once the sweep is through)
function letters(g, S, D) {
  const r = D.reply, gm = D.game || r, n = r.length, a = S.a(4), pt = W / n, y1 = 250, y2 = 284, sweep = clamp01((a - .3) / .5);
  T(g, `“${D.prompt}”`, 300, y1 - 26, { size: 15, color: P.ink2, align: 'center', alpha: ease(a * 3) });
  const lz = Math.min(fsize(10.5), 13.5);   // (held to the margin it has)
  T(g, 'ref', GX0 - 8, y1 + 16, { caps: true, size: lz, px: true, color: P.ink2, align: 'right', alpha: ease(a * 3) }); T(g, 'game', GX0 - 8, y2 + 16, { caps: true, size: lz, px: true, color: P.ink2, align: 'right', alpha: ease(a * 3) });
  let ok = 0;
  for (let i = 0; i < n; i++) {
    const s = clamp01(a * 4 - i / n * 1.2), same = gm[i] === r[i], hit = sweep * n > i + .5;
    if (same) ok++;
    cell(g, GX0 + i * pt, y1, pt - 2, 26, P.grey, { alpha: s, label: r[i] === ' ' ? null : r[i], size: 12, color: P.ink2 });
    cell(g, GX0 + i * pt, y2, pt - 2, 26, hit && same ? P.ember1 : P.pale, { alpha: s, label: gm[i] === ' ' ? null : gm[i], size: 12, color: hit ? P.ink : P.ink2 });
  }
  if (sweep > 0 && sweep < 1) { const x = GX0 + sweep * W; hair(g, x, y1 - 5, x, y2 + 31, P.ink, 1, .9, 1.5); }   // the comparison, passing along
  const e = clamp01((sweep - .9) * 10);
  bracket(g, GX0, GX1, y2 + 32, P.ink, e * 1.5); T(g, ok === n ? `all ${n} letters equal` : `${ok} of ${n} letters equal`, 300, y2 + 58, { size: 15, align: 'center', alpha: e });
}

// ---- the reference's own lines, as a listing, each with the combinator it mirrors and how many of them the build has
function lines(g, S, D) {
  const rows = D.pairs;
  // (the note goes on a line of its own where it would run into the setting, as on phones)
  g.save(); g.font = `400 ${fsize(12)}px ${SERIF}`; const two = rows.some((r) => g.measureText(r.note).width + g.measureText(r.setting).width * fsize(13) / fsize(12) + 32 > W); g.restore();
  const a = S.a(5), y0 = 140, rp = two ? 34 + 1.75 * fsize(12) : 56;
  T(g, `intsim.py, ${D.intsimLines} lines`, GX0, y0 - 18, { caps: true, color: P.ink2, alpha: ease(a * 3) });
  T(g, 'in the build', GX1, y0 - 18, { caps: true, color: P.ink2, align: 'right', alpha: ease(a * 3) });
  rows.forEach((r, i) => {
    const s = stag(clamp01(a / .85), i, rows.length, .45), y = y0 + i * rp, on = ease(clamp01(s * 2 - .8));
    if (s <= 0) return;
    T(g, String(r.line), GX0 - 10, y + 12, { size: 10, color: P.muted, align: 'right', alpha: s });
    T(g, r.code.length > 58 ? r.show : r.code, GX0, y + 12, { size: 12.5, color: P.ink, alpha: ease(s * 2) });
    // the combinator: its setting, its kind, and how many of it the build holds
    hair(g, GX0 + 2, y + 18, GX0 + 2, y + 34, P.faint, 1, on, 1);
    T(g, r.setting, GX0 + 12, y + 33, { size: 13, color: P.blue, alpha: on });
    T(g, r.note, two ? GX0 + 12 : GX1, two ? y + 33 + fsize(12) * 1.15 : y + 33, { size: 12, color: P.ink2, align: two ? 'left' : 'right', alpha: on });
  });
}
