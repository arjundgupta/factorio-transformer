// Integer attention, exactly as the circuit computes it, for the real head and row of the attention scene (the step
// where the model reads ">"): q·k, the offset and shift, the max, the 64-level exp table, the one division, the mask.
// Columns slide left as each step's output becomes the next step's input.
import { C, text, chip, wire, arrow, box, combinator, strip, maxAbs, stag, ease, easeOut, clamp01, num } from '../kit.mjs';

const Y0 = 164, RH = 19, rowY = (p) => Y0 + p * RH + RH / 2, YB = 494;
const SLOT = { A: 178, B: 404, R: 570 };          // right edges of the number columns
const OFF = 2 ** 28;
// which slot each column sits in, per step
const COLS = {
  K: { 0: 'A' }, raw: { 0: 'B', 1: 'A' }, s: { 1: 'B', 2: 'A', 3: 'A', 5: 'A' },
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
  box: [96, 600],
  steps: [
    { t: 'raw = q · k', c: 'amber' },
    { t: 's = (raw + 2^28) >> 8', c: 'amber' },
    { t: 'm = max s', c: 'amber' },
    { t: 'e = EXP[(m − s) >> 5]', c: 'blue' },
    { t: 'out = Σ e·v / Z, truncating', c: 'blue' },
    { t: 'masking: one decider per head', c: 'purple' },
  ],
  draw(g, S) {
    const a = S.data.attn; prep(a);
    let t = 0; for (let i = 1; i < 6; i++) t += S.e(i);
    const W = (i) => Math.max(0, 1 - Math.abs(t - i));
    const N = P.N;
    // the positions
    for (let p = 0; p < N; p++) {
      const s = stag(S.a(0), p, N, .5); if (s <= 0) continue;
      text(g, P.lab[p], 40, rowY(p) + 4, { size: 12, color: p === a.pos ? C.ink : C.ink2, align: 'center', alpha: s, weight: p === a.pos ? 600 : 400 });
    }
    for (let i = 0; i < 6; i++) { const w = W(i); if (w > 0) STEP[i](g, S, a, w, (p, n = N) => stag(S.a(i), p, n, .5)); }
    for (const [id, map] of Object.entries(COLS)) column(g, S, a, id, map, W);
  },
};

// ---- a column of per-position values, sliding between slots
function column(g, S, a, id, map, W) {
  let al = 0, x = 0;
  const steps = Object.keys(map).map(Number);
  for (const i of steps) { al += W(i); x += W(i) * SLOT[map[i]]; }
  if (al <= 0) return;
  x /= al;
  const enter = (i, p) => (map[i - 1] ? 1 : stag(S.a(i), p, P.N, .5));
  const rowA = (p) => Math.min(1, steps.reduce((t, i) => t + W(i) * enter(i, p), 0));
  const L = { K: ['k', C.green], raw: ['raw', C.amber], s: ['s', C.amber], k: ['(m−s)≫5', C.blue], e: ['e', C.blue], ev: ['e · v', C.blue], pass: ['s', C.purple] }[id];
  const left = id === 'K' || id === 'ev';
  text(g, L[0], left ? (id === 'K' ? 64 : 332) : x, 156, { size: 10.5, color: L[1], align: left ? 'left' : 'right', alpha: Math.min(1, al) });
  for (let p = 0; p < P.N; p++) {
    const r = rowA(p); if (r <= 0) continue;
    const y = rowY(p), cur = p === a.pos;
    if (id === 'K') strip(g, 64, y - 5, 114, 10, a.K[p], P.mK, 1, r);
    else if (id === 'ev') strip(g, 332, y - 5, 238, 10, P.ev[p], P.mEv, 1, r);
    else if (id === 'e') {
      const w = 80 * a.e[p] / 1024;
      g.save(); g.globalAlpha *= r * .85; g.fillStyle = C.blue; g.fillRect(x - 46 - w, y - 4, Math.max(1, w), 8); g.restore();
      text(g, num(a.e[p]), x, y + 4, { size: 10.5, color: C.blue, align: 'right', alpha: r, weight: cur ? 600 : 400 });
    } else {
      const v = id === 'raw' ? a.raw[p] : id === 'k' ? P.k[p] : a.s[p];
      text(g, num(v), x, y + 4, { size: 10.5, color: id === 'k' ? C.blue : C.ink2, align: 'right', alpha: r, weight: cur ? 600 : 400 });
    }
  }
}

// a small combinator on every row between slot A and slot B
function perRow(g, al, st, sym, cin, cout, N = 16) {
  for (let p = 0; p < N; p++) {
    const s = al * st(p); if (s <= 0) continue;
    const y = rowY(p);
    wire(g, [[184, y], [249, y]], cin, 1, 1.2, s * .45);
    combinator(g, 250, y - 7, 18, 14, sym, { color: cout, size: 9.5, alpha: s });
    wire(g, [[269, y], [334, y]], cout, 1, 1.2, s * .45);
  }
}

const STEP = [
  // 0: q · k on every row; the row of ">" worked out below
  (g, S, a, al, st) => {
    const a0 = S.a(0);
    combinator(g, 200, 100, 118, 36, 'each × each', { sub: 'per position & head', color: C.amber, alpha: al, size: 11.5 });
    text(g, 'q', 64, 139, { size: 12, color: C.red, alpha: al });
    strip(g, 78, 129, 100, 12, a.q, P.mK, easeOut(a0 * 1.6), al);
    wire(g, [[180, 135], [192, 135], [192, rowY(P.N - 1)]], C.red, easeOut(a0 * 1.4), 1.6, al);
    perRow(g, al, st, '×', C.green, C.amber);
    for (let p = 0; p < P.N; p++) { const s = al * st(p); if (s > 0) { g.save(); g.globalAlpha *= s; g.fillStyle = C.red; g.beginPath(); g.arc(192, rowY(p), 2.2, 0, 7); g.fill(); g.restore(); } }
    const b = al * ease(a0 * 1.6 - .5), y = YB;
    if (b <= 0) return;
    box(g, 344, rowY(a.pos) - 8, 64, 16, { fill: null, stroke: C.amber, lw: 1.4, r: 3, alpha: b });
    [['q', a.q, C.red], ['k at “>”', a.K[a.pos], C.green], ['q × k', P.prod, C.amber]].forEach(([l, v, c], i) => {
      text(g, l, 322, y + 10 + i * 18, { size: 10.5, color: c, align: 'right', alpha: b });
      strip(g, 332, y + i * 18, 238, 12, v, maxAbs(v), easeOut(a0 * 1.6 - .5), b);
    });
    text(g, `Σ of 36 = ${num(a.raw[a.pos])}`, 570, y + 76, { size: 11.5, color: C.amber, align: 'right', alpha: b, weight: 600 });
  },
  // 1: the offset and the shift
  (g, S, a, al, st) => {
    combinator(g, 200, 100, 118, 36, '+ 2²⁸, ≫ 8', { sub: 'one per row', color: C.amber, alpha: al, size: 11.5 });
    perRow(g, al, st, '≫', C.amber, C.amber);
    const b = al * ease(S.a(1) * 1.6 - .5);
    text(g, `(${num(a.raw[a.pos])} + ${num(OFF)}) ≫ 8 = ${num(a.s[a.pos])}`, 64, YB + 22, { size: 11.5, color: C.ink, alpha: b });
    text(g, `smallest s = ${num(Math.min(...a.s))}: no score is 0, and a 0 is no signal`, 64, YB + 46, { size: 10.5, color: C.muted, alpha: b });
  },
  // 2: one selector over all rows
  (g, S, a, al, st) => {
    const a2 = S.a(2), y0 = rowY(0) - 8, y1 = rowY(P.N - 1) + 8;
    for (let p = 0; p < P.N; p++) { const s = al * st(p); if (s > 0) wire(g, [[184, rowY(p)], [214, rowY(p)]], C.amber, 1, 1.2, s * .5); }
    const sa = al * ease(a2 * 2), ym = (y0 + y1) / 2;
    box(g, 214, y0, 116, y1 - y0, { fill: '#ffffff', stroke: C.amber, lw: 1.3, r: 6, alpha: sa });
    text(g, 'selector', 272, ym - 4, { size: 11.5, color: C.amber, align: 'center', alpha: sa });
    text(g, 'select max', 272, ym + 12, { size: 9.5, color: C.muted, align: 'center', alpha: sa });
    box(g, 116, rowY(P.mx) - 8, 66, 16, { fill: null, stroke: C.amber, lw: 1.4, r: 3, alpha: al * ease(a2 * 2 - .6) });
    arrow(g, 332, ym, 404, ym, C.amber, easeOut(a2 * 1.6 - .5), 1.6, al);
    chip(g, 410, ym - 14, 160, 28, `m = ${num(a.mx)}`, { fill: '#fbf1dc', stroke: C.amber, color: C.amber, size: 12, weight: 600, alpha: al * ease(a2 * 1.6 - .7) });
  },
  // 3: the shift index and the exp table
  (g, S, a, al, st) => {
    const a3 = S.a(3);
    combinator(g, 200, 100, 118, 36, '(m − s) ≫ 5', { sub: `m = ${num(a.mx)}`, color: C.blue, alpha: al, size: 11.5 });
    combinator(g, 450, 100, 120, 36, 'EXP', { sub: '47 deciders', color: C.blue, alpha: al * ease(a3 * 2 - .3), size: 11.5 });
    perRow(g, al, st, '≫', C.amber, C.blue);
    for (let p = 0; p < P.N; p++) { const s = al * st(p); if (s > 0) arrow(g, 410, rowY(p), 446, rowY(p), C.blue, 1, 1, s * .4); }
    // the table: 64 levels, step 0.125; a decider wherever the level changes
    const b = al * ease(a3 * 1.6 - .5), X0 = 64, BW = 506 / 64, Yb = 584, Hm = 66;
    if (b <= 0) return;
    text(g, 'EXP[i] = round(1024 · exp(−i/8)), i = 0 … 63', X0, YB + 8, { size: 10.5, color: C.blue, alpha: b });
    const used = new Set(P.k);
    for (let i = 0; i < 64; i++) {
      const h = Hm * P.lv[i] / 1024, step = P.lv[i] !== P.lv[i + 1], s = b * clamp01((a3 * 1.6 - .5) * 2 - i / 64);
      if (s <= 0) continue;
      g.save(); g.globalAlpha *= s; g.fillStyle = step ? C.blue : C.faint; g.fillRect(X0 + i * BW + .5, Yb - Math.max(1, h), BW - 1.5, Math.max(1, h)); g.restore();
      if (used.has(i)) { g.save(); g.globalAlpha *= s; g.fillStyle = C.amber; g.beginPath(); g.arc(X0 + (i + .5) * BW, Yb - Math.max(1, h) - 4, 2.4, 0, 7); g.fill(); g.restore(); }
    }
    [0, 8, 16, 32, 63].forEach((i) => text(g, String(i), X0 + (i + .5) * BW, Yb + 13, { size: 9.5, color: C.muted, align: 'center', alpha: b }));
    text(g, '1,024', X0 + 12, Yb - Hm + 4, { size: 9.5, color: C.blue, alpha: b });
  },
  // 4: weighted values, one sum, one division
  (g, S, a, al, st) => {
    const a4 = S.a(4);
    combinator(g, 200, 100, 118, 36, 'each × e', { sub: 'one per row', color: C.blue, alpha: al, size: 11.5 });
    perRow(g, al, st, '×', C.blue, C.blue);
    const b = al * ease(a4 * 1.6 - .5), y = YB;
    if (b <= 0) return;
    text(g, 'Σ e·v', 322, y + 10, { size: 10.5, color: C.blue, align: 'right', alpha: b });
    strip(g, 332, y, 238, 12, P.sum, maxAbs(P.sum), easeOut(a4 * 1.6 - .5), b);
    arrow(g, 451, y + 15, 451, y + 27, C.blue, 1, 1.2, b);
    combinator(g, 401, y + 29, 100, 22, `÷ Z = ${num(a.Z)}`, { color: C.blue, size: 10.5, alpha: b });
    arrow(g, 451, y + 52, 451, y + 63, C.blue, 1, 1.2, b);
    text(g, 'out', 322, y + 76, { size: 10.5, color: C.blue, align: 'right', alpha: b, weight: 600 });
    strip(g, 332, y + 66, 238, 12, a.out, maxAbs(a.out), easeOut(a4 * 1.6 - .7), b);
    const cw = 238 / 36;
    box(g, 331, y - 1, cw + 2, 14, { fill: null, stroke: C.ink, lw: 1.2, r: 1, alpha: b });
    box(g, 331, y + 65, cw + 2, 14, { fill: null, stroke: C.ink, lw: 1.2, r: 1, alpha: b });
    text(g, `${num(P.sum[0])} ÷ ${num(a.Z)} = ${(P.sum[0] / a.Z).toFixed(2)}`, 64, y + 32, { size: 11, color: C.ink2, alpha: b });
    text(g, `→ ${num(a.out[0])}`, 64, y + 50, { size: 11.5, color: C.blue, alpha: b, weight: 600 });
  },
  // 5: every position gets the offset; one decider passes only the written ones
  (g, S, a, al, st) => {
    const a5 = S.a(5), n = P.N + 3, y0 = rowY(0) - 8, y1 = rowY(n - 1) + 8, big = OFF >> 8;
    for (let j = 0; j < 3; j++) {
      const p = P.N + j, s = al * stag(a5, j, 3, .6), y = rowY(p);
      if (s <= 0) continue;
      text(g, String(p), 40, y + 4, { size: 10.5, color: C.muted, align: 'center', alpha: s });
      text(g, num(big), SLOT.A, y + 4, { size: 10.5, color: C.red, align: 'right', alpha: s });
      text(g, '—', SLOT.B, y + 4, { size: 10.5, color: C.faint, align: 'right', alpha: s });
    }
    text(g, `… ${a.T - 1}`, 40, rowY(n) + 4, { size: 10, color: C.faint, align: 'center', alpha: al * ease(a5 * 2 - .5) });
    // the mask wire: one signal per written position
    text(g, 'mask', 200, 138, { size: 10.5, color: C.purple, align: 'center', alpha: al });
    wire(g, [[200, 144], [200, rowY(n - 1)]], C.purple, easeOut(a5 * 1.5), 1.6, al * .7);
    for (let p = 0; p < n; p++) {
      const s = al * st(p, n), y = rowY(p); if (s <= 0) continue;
      wire(g, [[184, y], [222, y]], C.amber, 1, 1.2, s * .45);
      if (p < P.N) { g.save(); g.globalAlpha *= s; g.fillStyle = C.purple; g.beginPath(); g.arc(200, y, 2.6, 0, 7); g.fill(); g.restore(); wire(g, [[302, y], [334, y]], C.purple, 1, 1.2, s * .45); }
    }
    box(g, 222, y0, 80, y1 - y0, { fill: '#ffffff', stroke: C.purple, lw: 1.3, r: 6, alpha: al * ease(a5 * 2) });
    text(g, 'decider', 262, (y0 + y1) / 2 - 4, { size: 11.5, color: C.purple, align: 'center', alpha: al * ease(a5 * 2) });
    text(g, 'mask > 0', 262, (y0 + y1) / 2 + 12, { size: 9.5, color: C.muted, align: 'center', alpha: al * ease(a5 * 2) });
    text(g, `> m = ${num(a.mx)}`, 444, rowY(P.N + 1) + 4, { size: 10.5, color: C.red, alpha: al * ease(a5 * 1.6 - .6) });
  },
];
