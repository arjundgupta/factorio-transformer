// Integer attention, exactly as the circuit computes it, for the real head and row of the attention scene (the step
// where the model reads ">"): q·k, the offset and shift, the max, the 64-level exp table, the one division, the mask.
// Columns slide left as each step's output becomes the next step's input; the header over a column is the
// operation that made it, and shrinks to its name once it is an input.
import { K, fsize, P as L, LX, GX0, GX1, T, cell, band, bracket, hair, tone, maxAbs, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const Y0 = 164, RH = 19, rowY = (p) => Y0 + p * RH + RH / 2, YB = 494;
const SLOT = { A: 186, B: 404, R: GX1 };          // right edges of the number columns
const OFF = 2 ** 28, BIG = 2 ** 20;             // the offset, and what it is after the shift
// a score as 2^20 and what it falls short of it by: 7-digit numbers that differ only in their last digits, made readable
const s20 = (v) => (v === BIG ? '2²⁰' : `2²⁰ ${v < BIG ? '−' : '+'} ${num(Math.abs(v - BIG))}`);
const SL = .3;                                    // the part of a step's time its columns take to slide into place
// which slot each column sits in, per step
const COLS = {
  K: { 0: 'A' }, raw: { 0: 'B', 1: 'A' }, s: { 1: 'R', 2: 'A', 3: 'A', 5: 'A' },
  k: { 3: 'B' }, e: { 3: 'R', 4: 'A' }, ev: { 4: 'B' }, pass: { 5: 'B' },
};
let A = null, P = null;
function prep(a) {
  if (A === a) return; A = a;
  const E = a.EXP, lv = [];
  for (let k = 0; k <= 64; k++) { let e = E.base; E.th.forEach((th, i) => { if (2048 - 32 * k > th) e += E.delta[i]; }); lv.push(e); }
  const ev = a.V.map((row, j) => row.map((v) => a.e[j] * v));
  const sum = a.out.map((_, c) => ev.reduce((t, r) => t + r[c], 0));
  P = {
    N: a.tokens.length, lab: a.tokens.map((t) => (t === ' ' ? '␣' : t)), k: a.s.map((s) => (a.mx - s) >> 5), lv, ev, sum,
    mK: maxAbs(a.K.flat().concat(a.q)), mEv: maxAbs(ev.flat()), prod: a.q.map((q, i) => q * a.K[a.pos][i]), mx: a.s.indexOf(a.mx),
  };
}

export default {
  box: [96, 668],
  steps: [
    { t: 'raw = q · k', c: 'ink', dur: 1.1 },
    { t: 's = (raw + 2²⁸) >> 8', c: 'ink' },
    { t: 'm = max s', c: 'ink', dur: 1.2 },
    { t: 'e = EXP[(m − s) >> 5]', c: 'ink', dur: 1 },
    { t: 'out = Σ e·v / Z, truncating', c: 'ink', dur: 1 },
    { t: 'masking: one decider per head', c: 'ink' },
  ],
  draw(g, S) {
    const a = S.data.attn; prep(a);
    // a step first slides its columns into place, and only then plays: nothing acts on a column that is still moving
    const raw = S, act = (i) => (i === 0 ? raw.a(0) : clamp01((raw.a(i) - SL) / (1 - SL)));
    let t = 0; for (let i = 1; i < 6; i++) t += ease(raw.a(i) / SL);
    S = Object.create(raw); S.a = act;
    const W = (i) => (i ? clamp01((t - i + 1) / .5) : 1) * (1 - clamp01((t - i - .5) / .5));
    const N = P.N;
    // the positions
    for (let p = 0; p < N; p++) {
      const s = stag(S.a(0), p, N, .5); if (s <= 0) continue;
      T(g, P.lab[p], 44, rowY(p) + (P.lab[p] === '␣' ? 1 : 4.5), { size: 13, color: P.lab[p] === '␣' ? L.muted : L.ember, align: 'center', alpha: s });   // (a space's mark sits mid-row, grey, so it can't read as an accent on the next letter)
    }
    for (let i = 0; i < 6; i++) { const w = W(i); if (w > 0) STEP[i](g, S, a, w, (p, n = N) => stag(S.a(i), p, n, .5)); }
    for (const [id, map] of Object.entries(COLS)) column(g, S, a, id, map, W);
  },
};

// ---- a column of per-position values, sliding between slots. Its header is the operation while it is an output
// and its name once it is an input
const HEAD = { K: ['k', 'k'], raw: ['raw', 'q · k'], s: ['s', '(raw + 2²⁸) ≫ 8'], k: ['i', 'i = (m − s) ≫ 5'], e: ['e', 'EXP[i]'], ev: ['e × v', 'e × v'], pass: ['s', 'mask > 0'] };
function column(g, S, a, id, map, W) {
  let al = 0, x = 0, inp = 0;
  const steps = Object.keys(map).map(Number);
  for (const i of steps) { al += W(i); x += W(i) * SLOT[map[i]]; if (map[i] === 'A') inp += W(i); }
  if (al <= 0) return;
  x /= al; inp /= al;
  const enter = (i, p) => (map[i - 1] ? 1 : stag(S.a(i), p, P.N, .5));
  const rowA = (p) => Math.min(1, steps.reduce((t, i) => t + W(i) * enter(i, p), 0));
  const left = id === 'K' || id === 'ev', hx = left ? (id === 'K' ? GX0 + 57 : 332 + (GX1 - 332) / 2) : x, A = Math.min(1, al);
  T(g, HEAD[id][0], hx, 152, { size: 14, color: L.ink2, align: left ? 'center' : 'right', alpha: A * inp });
  T(g, HEAD[id][1], hx, 152, { size: 14, color: L.ink2, align: left ? 'center' : 'right', alpha: A * (1 - inp) });
  for (let p = 0; p < P.N; p++) {
    const r = rowA(p); if (r <= 0) continue;
    const y = rowY(p), cur = p === a.pos;
    if (id === 'K') band(g, GX0, y - 6, 114, 12, a.K[p], P.mK, { alpha: r });
    else if (id === 'ev') band(g, 332, y - 6, GX1 - 332, 12, P.ev[p], P.mEv, { alpha: r });
    else if (id === 'e') {
      const w = 80 * a.e[p] / 1024;
      cell(g, x - 48 - w, y - 5, Math.max(1.5, w), 10, L.ember1, { alpha: r, r: 1.5 });
      T(g, num(a.e[p]), x, y + 4.5, { size: 12, color: L.ember, align: 'right', alpha: r });
    } else {
      const v = id === 'raw' ? a.raw[p] : id === 'k' ? P.k[p] : a.s[p];
      T(g, id === 's' || id === 'pass' ? s20(v) : num(v), x, y + 4.5, { size: 12, color: id === 'k' ? L.ember : cur ? L.ink : L.ink2, align: 'right', alpha: r });
    }
  }
}

const STEP = [
  // 0: q passes down the keys; the row of ">" worked out below
  (g, S, a, al) => {
    const a0 = S.a(0), sc = clamp01((a0 - .2) / .6);
    T(g, 'q', LX, 118 + 11, { size: 15, color: L.blue, alpha: al });
    band(g, GX0, 118, 114, 12, a.q, maxAbs(a.q), { t: easeOut(a0 * 1.6), alpha: al });
    if (sc > 0 && sc < 1) band(g, GX0, lerp(118, rowY(P.N - 1) - 6, ease(sc)), 114, 12, a.q, maxAbs(a.q), { alpha: al * .6 * Math.sin(Math.PI * Math.min(1, sc * 1.1)) });
    const b = al * ease(a0 * 1.6 - .5), y = YB;
    if (b <= 0) return;
    cell(g, SLOT.B - 62, rowY(a.pos) - 8.5, 68, 17, L.blue0, { alpha: b });
    const rp = Math.max(18, fsize(13) * 1.05);   // (rows as far apart as their labels are tall)
    [['q', a.q, L.blue], ['k', a.K[a.pos], L.ember], ['q × k', P.prod, L.ink]].forEach(([l, v, c], i) => {
      T(g, l, GX0 - 12, y + 11 + i * rp, { size: 13, color: c, align: 'right', alpha: b });
      band(g, GX0, y + i * rp, GX1 - GX0, 13, v, maxAbs(v), { t: easeOut(a0 * 1.6 - .5), alpha: b });
    });
    bracket(g, GX0, GX1, y + 2 * rp + 18, L.ink, clamp01(a0 * 2 - 1), al); T(g, `Σ = ${num(a.raw[a.pos])}`, 300, y + 2 * rp + 44, { size: 15, align: 'center', alpha: b });
  },
  // 1: the offset and the shift, drawn. Every row gets the same lift (2^28, which the shift makes 2^20) and falls short
  // of it by its own raw >> 8, so every score ends far above zero and in the same order. The lift is a thousand times
  // the spread, so the axis is broken: right of the break is the last 1,280 below 2^20.
  (g, S, a, al) => {
    const a1 = S.a(1), X0 = 206, XB = 286, XZ = 298, XM = 440, top = rowY(0) - RH / 2, bot = rowY(P.N - 1) + RH / 2, pxu = (XM - XZ) / 1280;
    const end = (p) => Math.min(XM + 60, Math.max(XZ + 2, XM + (a.s[p] - BIG) * pxu)), on = al * clamp01(a1 * 5);
    const lift = easeOut(clamp01(a1 / .35)), reach = lerp(X0, XM, lift), mn = Math.min(...a.s), pm = a.s.indexOf(mn);
    T(g, '0', X0, 152, { size: 14, color: L.ink2, align: 'center', alpha: on });
    T(g, '2²⁰', XM, bot + 18, { size: 14, color: L.ink2, align: 'center', alpha: on });   // (under the bars: the column's own header is above)
    hair(g, XM, top - 3, XM, bot + 3, L.faint, 1, on, 1);
    for (let p = 0; p < P.N; p++) {
      const y = rowY(p) - 5.5, f = easeOut(stag(clamp01((a1 - .3) / .5), p, P.N, .5));
      if (reach > X0 + 2) cell(g, X0 + 1, y, Math.min(reach, XB) - X0 - 1, 11, L.grey, { alpha: al });          // the lift, the same for every row
      if (reach > XZ) cell(g, XZ, y, Math.min(reach, XM) - XZ, 11, L.pale, { alpha: al });
      if (f > 0) cell(g, XZ, y, Math.max(2, (end(p) - XZ) * f), 11, p === a.pos ? L.blue1 : L.ember1, { alpha: al });   // where this row's score lands
    }
    hair(g, X0, top - 3, X0, bot + 3, L.ink, 1, on, 1);                                                          // zero
    for (const dx of [2, 7]) hair(g, XB + dx - 2, top - 5, XB + dx + 2, top - 13, L.muted, 1, on, 1);             // the break in the axis
    // the smallest score is still far from zero
    const e3 = clamp01((a1 - .75) / .25);
    bracket(g, X0, end(pm), bot + 8, L.blue, e3 * 1.5, al);
    T(g, `min s = ${s20(mn)} > 0`, (X0 + end(pm)) / 2, bot + 34, { size: 15, color: L.blue, align: 'center', alpha: al * clamp01(e3 * 2 - .6) });
    T(g, `(${num(a.raw[a.pos])} + 2²⁸) ≫ 8 = ${num(a.s[a.pos])} = ${s20(a.s[a.pos])}`, 300, bot + 72, { size: 15, align: 'center', alpha: al * ease(a1 * 2 - .9) });
  },
  // 2: one selector over all rows: the largest so far is carried down the column
  (g, S, a, al) => {
    const a2 = S.a(2), upto = Math.min(P.N - 1, Math.floor(clamp01(a2 * 1.25) * P.N));
    let best = 0; for (let p = 1; p <= upto; p++) if (a.s[p] > a.s[best]) best = p;
    if (a2 > 0 && upto < P.N - 1) cell(g, SLOT.A - 62, rowY(upto) - 8.5, 68, 17, L.pale, { alpha: al });
    if (a2 > 0) cell(g, SLOT.A - 62, rowY(best) - 8.5, 68, 17, L.blue1, { alpha: al });
    const e = al * clamp01(a2 * 3 - 2);
    hair(g, SLOT.A + 10, rowY(P.mx), SLOT.A + 60, rowY(P.mx), L.blue, e, 1, 1.5);
    T(g, `m = ${s20(a.mx)}`, SLOT.A + 68, rowY(P.mx) + 5, { size: 15, color: L.blue, alpha: e });
    // the same scores on one line: the selector's pick is the one furthest right
    line(g, a, al * ease(a2 * 3), upto, best, e, 0, 536);
  },
  // 3: the index and the exp table
  (g, S, a, al) => {
    const a3 = S.a(3), b = al * ease(a3 * 1.6 - .5), X0 = GX0, BW = (GX1 - GX0) / 64, Yb = 582, Hm = 60;
    if (b <= 0) return;
    // the table: 64 levels, step 0.125; a decider wherever the level changes
    T(g, 'EXP[i] = round(1,024 · e^(−i / 8))', 300, YB + 8, { size: 14, color: L.ink2, align: 'center', alpha: b });
    const used = new Set(P.k);
    for (let i = 0; i < 64; i++) {
      const h = Math.max(1.5, Hm * P.lv[i] / 1024), step = P.lv[i] !== P.lv[i + 1], s = b * clamp01((a3 * 1.6 - .5) * 2 - i / 64);
      if (s <= 0) continue;
      cell(g, X0 + i * BW, Yb - h, BW - 1.5, h, step ? L.ember1 : L.grey, { alpha: s, r: 1.5 });
      if (used.has(i)) cell(g, X0 + i * BW + (BW - 1.5) / 2 - 2.5, Yb - h - 8, 5, 5, L.blue, { alpha: s, r: 1.5 });
    }
    [0, 8, 16, 32, 63].forEach((i) => T(g, String(i), X0 + i * BW + (BW - 1.5) / 2, Yb + 13, { size: 10, color: L.muted, align: 'center', alpha: b }));
  },
  // 4: weighted values, one sum, one division; a lens on the first 8 of the 36 it gives
  (g, S, a, al) => {
    const a4 = S.a(4), b = al * ease(a4 * 1.6 - .5), y = YB + 4, X = 332, Wd = GX1 - 332;
    if (b <= 0) return;
    bracket(g, X, GX1, rowY(P.N - 1) + 12, L.ink, clamp01(a4 * 2 - .8), al);
    band(g, X, y, Wd, 13, P.sum, maxAbs(P.sum), { t: easeOut(a4 * 1.6 - .5), alpha: b });
    T(g, 'Σ e × v', X - 12, y + 11, { size: 13, color: L.ink2, align: 'right', alpha: b });
    T(g, `÷ ${num(a.Z)}`, X + Wd / 2, y + 34, { size: 14, color: L.ink2, align: 'center', alpha: b });
    band(g, X, y + 44, Wd, 13, a.out, maxAbs(a.out), { t: easeOut(a4 * 1.6 - .7), alpha: b });
    T(g, 'out', X - 12, y + 55, { size: 13, color: L.ink, align: 'right', alpha: b });
    // the first of the 36, worked: the division drops the fraction
    const cw = Wd / 36;
    hair(g, X + cw / 2, y - 6, X + cw / 2, y + 62, L.blue, 1, b, 1.5);
    T(g, `${num(P.sum[0])} ÷ ${num(a.Z)} = ${(P.sum[0] / a.Z).toFixed(2)}`, GX0, y + 34, { size: 13, color: L.ink2, alpha: b });
    T(g, `→ ${num(a.out[0])}`, GX0, y + 55, { size: 14, color: L.blue, alpha: b });
    const ln = al * ease(clamp01((a4 - .55) / .3)), lw = (GX1 - GX0) / 8, ly = y + 78, mo = maxAbs(a.out.slice(0, 8)) * 1.6;
    if (ln <= 0) return;
    hair(g, X, y + 59, GX0, ly - 3, L.faint, 1, ln); hair(g, X + 8 * cw, y + 59, GX1 - 4, ly - 3, L.faint, 1, ln);
    for (let j = 0; j < 8; j++) cell(g, GX0 + j * lw, ly, lw - 4, 22, j ? tone(a.out[j], mo, .12) : L.blue1, { alpha: ln, label: num(a.out[j]), size: 12 });
  },
  // 5: every position gets the offset, written or not. An unwritten row's score is 2^20 exactly, more than m: it would
  // win the max. So one decider passes only the positions on the mask wire
  (g, S, a, al, st) => {
    const a5 = S.a(5), n = P.N + 3, mx = 262, hot = al * ease(clamp01((a5 - .45) / .3));
    for (let j = 0; j < 3; j++) {
      const p = P.N + j, s = al * stag(a5, j, 3, .6), y = rowY(p);
      if (s <= 0) continue;
      T(g, String(p), 44, y + 4, { size: 10, color: L.muted, align: 'center', alpha: s });
      T(g, '2²⁰', SLOT.A, y + 4.5, { size: 12, color: L.ink2, align: 'right', alpha: s * (1 - hot) });
      T(g, '2²⁰', SLOT.A, y + 4.5, { size: 12, color: L.blue, align: 'right', alpha: s * hot });
      T(g, '—', SLOT.B, y + 4.5, { size: 12, color: L.muted, align: 'right', alpha: s });
    }
    T(g, `… ${a.T - 1}`, 44, rowY(n) + 4, { size: 10, color: L.muted, align: 'center', alpha: al * ease(a5 * 2 - .5) });
    // the mask wire: one signal per written position
    T(g, 'mask', mx, 152, { size: 14, color: L.ink2, align: 'center', alpha: al });
    for (let p = 0; p < n; p++) {
      const s = al * st(p, n), y = rowY(p); if (s <= 0) continue;
      cell(g, mx - 5, y - 5, 10, 10, p < P.N ? L.ember1 : L.pale, { alpha: s, r: 2 });
    }
    T(g, '> m', SLOT.A + 8, rowY(P.N + 1) + 4.5, { size: 13, color: L.blue, alpha: hot });
    // the scores on one line: the unwritten rows' 2^20 lands right of m
    line(g, a, al, P.N - 1, P.mx, 1, hot, 574);
    const k = al * ease(clamp01((a5 - .6) / .3)), yk = 574 + 46;
    [`Unwritten rows score 2²⁰ = ${num(BIG)}, more than m:`, 'they would win the max; the mask decider stops them.']
      .forEach((t, i) => T(g, t, 300, yk + i * fsize(15) * 1.3, { size: 15, align: 'center', alpha: k }));
  },
];

// ---- the scores of the written rows on one line, close to 2^20 (each a tick); the selector's running best and its pick
// m in blue; with the unwritten rows (u > 0), their 2^20 to the right of m
function line(g, a, al, upto, best, done, u, y) {
  if (al <= 0) return;
  const lo = BIG - 1250, hi = BIG + 60, X = (v) => GX0 + (v - lo) / (hi - lo) * (GX1 - GX0);
  hair(g, GX0, y, GX1, y, L.faint, 1, al);
  [[BIG - 1000, '2²⁰ − 1,000'], [BIG - 500, '2²⁰ − 500'], [BIG, '2²⁰']].forEach(([v, t]) => { hair(g, X(v), y, X(v), y + 4, L.muted, 1, al); T(g, t, X(v), y + 17, { size: 10, color: L.muted, align: 'center', alpha: al }); });
  for (let p = 0; p <= upto; p++) cell(g, X(a.s[p]) - 1.5, y - 14, 3, 14, p === best ? L.blue : L.ember1, { alpha: al, r: 1 });
  const mx = X(a.mx);
  T(g, 'm', mx - 5, y - 3, { size: 13, color: L.blue, align: 'right', alpha: al * done });
  if (u > 0) {
    cell(g, X(BIG) - 2.5, y - 26, 5, 26, L.blue, { alpha: al * u, r: 1.5 });
    T(g, 'unwritten', X(BIG) + 3, y - 32, { size: 13, color: L.blue, align: 'right', alpha: al * u });
  }
}
