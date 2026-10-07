// Tokenizer deep dive: the joke split into chunks (spaces stick to the next word); " COMBINATORS" merging up to an
// 8-letter token and stopping there; TELL ME A JOKE as the model's sequence; positions and tokens on separate signals.
import { C, text, chip, box, wire, arrow, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const vis = (s) => s.replace(/ /g, '␣');

export default {
  box: [150, 520],
  steps: [
    { t: 'chunks first: spaces stick to the next word', c: 'ink' },
    { t: 'merges never pass 8 letters', c: 'amber', dur: 2.0 },
    { t: '< prompt > reply <', c: 'blue', dur: 1.4 },
    { t: 'positions on signals 0–255, tokens from 256', c: 'red', dur: 1.4 },
  ],
  draw(g, S) {
    // one part per step: the next one waits until the last has faded, and builds over the rest of its step
    const D = S.data.tokdd, parts = [chunks, merges, sequence, signals];
    parts.forEach((f, k) => {
      const a = (k ? ease((S.a(k) - .2) / .25) : 1) * (k < 3 ? 1 - ease(S.a(k + 1) / .25) : 1);
      if (a > 0) { g.save(); g.globalAlpha = a; f(g, k ? clamp01((S.a(k) - .2) / .8) : S.a(0), D); g.restore(); }
    });
  },
};

// ---- the joke as one line of text, then pulled apart into its chunks
function chunks(g, a, D) {
  const cw = 9.8, gap = 13, letters = [...D.sentence], n = letters.length;
  const open = ease(a * 1.8 - .7), y = 290, h = 34;
  const tot = n * cw + gap * (D.chunks.length - 1), x0 = 300 - n * cw / 2;
  let x = 300 - tot / 2, i = 0;
  D.chunks.forEach((c, ci) => {
    const s = clamp01(open * 1.4 - ci / D.chunks.length * .4), cx = lerp(x0 + i * cw, x, ease(s));
    box(g, cx - 4, y, c.length * cw + 8, h, { fill: '#e6eefa', stroke: C.blue, r: 4, alpha: s });
    [...c].forEach((ch, j) => {
      const la = clamp01(a * 3 - (i + j) / n * 1.6), sp = ch === ' ';
      text(g, sp ? '␣' : ch, cx + j * cw + cw / 2, y + h / 2 + 5.5, { size: 16, color: sp ? (s > .5 ? C.amber : C.faint) : C.ink, align: 'center', alpha: la, weight: sp && s > .5 ? 700 : 400 });
    });
    x += c.length * cw + gap; i += c.length;
  });
  const t = clamp01(open * 1.5 - .5);
  text(g, `${n} characters`, 300, y - 22, { size: 12, color: C.ink2, align: 'center', alpha: ease(a * 3) * (1 - t) });
  text(g, `${D.chunks.length} chunks`, 300, y - 22, { size: 13, color: C.blue, align: 'center', alpha: t, weight: 600 });
  text(g, '␣?[A-Z0-9]+ | ␣?[.?!]+ | ␣+', 300, y + h + 44, { size: 12, color: C.muted, align: 'center', alpha: t });
}

// ---- " COMBINATORS": ten merges, then the pair whose merge would make a 12-letter token
const LW = 30, GAP = 10, CH = 38, ROW = 196;
function layout(seq) {
  const w = seq.map(([t]) => t.length * LW), tot = w.reduce((a, b) => a + b, 0) + GAP * (seq.length - 1);
  let x = 300 - tot / 2, first = 0; const out = [];
  seq.forEach(([t, id], i) => { out.push({ x, w: w[i], t, id, first }); x += w[i] + GAP; first += t.length; });
  return out;
}
const letterX = (L) => { const xs = []; for (const c of L) for (let j = 0; j < c.t.length; j++) xs.push(c.x + j * LW); return xs; };
function merges(g, a, D) {
  const M = D.merges, nM = M.length, chars = [...D.word].map((c) => [c, null]);
  const states = [chars, ...M.map((m) => m.seq)].map(layout);
  const u = clamp01(a / .58) * nM, k = Math.min(nM - 1, Math.floor(u)), f = u >= nM ? 1 : clamp01(u - k);
  const cur = states[k], nxt = states[k + 1], m = ease(Math.min(1, f * 1.5)), L = m < .5 ? cur : nxt;
  const xa = letterX(cur), xb = letterX(nxt);
  L.forEach((c) => {
    const x = lerp(xa[c.first], xb[c.first], m), fresh = L === nxt && c.id === M[k].id && f < 1;
    chip(g, x, ROW, c.w, CH, vis(c.t), { stroke: fresh ? C.amber : C.ink2, color: c.t === ' ' ? C.faint : C.ink, size: 16, weight: c.t.length > 1 ? 600 : 400 });
    if (c.id !== null) text(g, String(c.id), x + c.w / 2, ROW + CH + 17, { size: 11, color: fresh ? C.amber : C.muted, align: 'center' });
  });
  const mk = M[Math.min(nM - 1, Math.floor(Math.max(0, u - .001)))];
  const ma = clamp01(a * 8);
  text(g, `merge #${mk.rank}`, 300 - 8, ROW + 88, { size: 12, color: C.amber, align: 'right', alpha: ma });
  text(g, `${vis(mk.l)} + ${vis(mk.r)} → ${vis(mk.l + mk.r)}`, 300 + 8, ROW + 88, { size: 12, color: C.ink, alpha: ma });

  // the pair that is never merged: 12 letters against the 8-letter limit
  const e = ease((a - .6) / .3);
  if (e <= 0) return;
  const word = D.fin.map((t) => t[0]).join(''), y = ROW + 150, cw = 30, x0 = 300 - word.length * cw / 2;
  [...word].forEach((ch, i) => {
    const over = i >= 8, s = clamp01(e * 1.6 - i / word.length * .6);
    box(g, x0 + i * cw + 1, y, cw - 2, 34, { fill: over ? '#f7e3e1' : '#fff', stroke: over ? C.red : C.line, r: 3, alpha: s, dash: over ? [3, 3] : null });
    text(g, ch === ' ' ? '␣' : ch, x0 + i * cw + cw / 2, y + 22.5, { size: 15, color: over ? C.red : ch === ' ' ? C.faint : C.ink2, align: 'center', alpha: s });
  });
  const lx = x0 + 8 * cw;
  wire(g, [[lx, y - 16], [lx, y + 50]], C.red, e, 2);
  text(g, '8', lx, y - 22, { size: 12, color: C.red, align: 'center', alpha: e, weight: 600 });
  text(g, `${vis(D.fin[0][0])} + ${D.fin[1][0]}: ${word.length} letters, never merged`, 300, y + 72, { size: 12, color: C.red, align: 'center', alpha: clamp01(e * 2 - 1) });
}

// ---- TELL ME A JOKE as the model reads and writes it: one step per letter, then one per token
function sequence(g, a, D) {
  const cw = 13.6, gp = 4, h = 30;
  const p = ['<', ...D.conv.prompt, '>'], r = D.conv.reply.map((t) => t[0]);
  const row = (items, y, color, fill, a0, label) => {
    const w = items.map((t) => t.length * cw), tot = w.reduce((s, v) => s + v, 0) + gp * (items.length - 1);
    let x = 300 - tot / 2; const x0 = x;
    items.forEach((t, i) => {
      const s = stag(a0, i, items.length, .35), mark = t === '<' || t === '>';
      chip(g, x, y - (1 - s) * 6, w[i], h, vis(t), { fill: mark ? '#efe8fb' : fill, stroke: mark ? C.purple : color, color: mark ? C.purple : color, size: 11.5, alpha: s, weight: mark ? 700 : 400 });
      x += w[i] + gp;
    });
    text(g, label, x0, y - 12, { size: 11, color: C.muted, alpha: ease(a0 * 3) });
    return [x0, x - gp];
  };
  const ap = clamp01(a / .5), ar = clamp01((a - .3) / .5);
  const [, e1] = row(p, 196, C.ink2, '#fff', ap, `positions 0–${p.length - 1}`);
  text(g, `${p.length} characters`, e1, 184, { size: 11, color: C.ink2, align: 'right', alpha: ease(ap * 3) });
  const [, e2] = row(r, 282, C.blue, '#e6eefa', ar, `positions ${p.length}–${p.length + r.length - 1}`);
  text(g, `${r.join('').length} characters`, e2, 270, { size: 11, color: C.blue, align: 'right', alpha: ease(ar * 3) });

  // the median dialogue: characters against tokens
  const [ch, tk] = D.conv.median, b = clamp01((a - .7) / .3), k = 4.2, bx = 300 - ch * k / 2, by = 390;
  text(g, 'median dialogue', bx, by - 14, { size: 11, color: C.muted, alpha: ease(b * 2) });
  box(g, bx, by, ch * k * easeOut(b), 22, { fill: C.cell, stroke: C.faint, r: 3, alpha: ease(b * 2) });
  text(g, `${ch} characters`, bx + ch * k - 8, by + 15.5, { size: 11, color: C.ink2, align: 'right', alpha: clamp01(b * 2 - 1) });
  box(g, bx, by + 30, tk * k * easeOut(b), 22, { fill: '#e6eefa', stroke: C.blue, r: 3, alpha: ease(b * 2) });
  text(g, `${tk} tokens`, bx + tk * k - 8, by + 45.5, { size: 11, color: C.blue, align: 'right', alpha: clamp01(b * 2 - 1), weight: 600 });
}

// ---- the free signal list: 256 position signals, then the 726 merged tokens; one step uses one of each
function signals(g, a, D) {
  const G = D.sig, x0 = 40, x1 = 560, n = G.last + 1, X = (i) => x0 + (x1 - x0) * i / n, y = 250, h = 30;
  const e = ease(a * 2.2), split = X(256);
  box(g, x0, y, (split - x0) * e, h, { fill: '#e6eefa', stroke: C.blue, r: 3 });
  box(g, split + 2, y, (x1 - split - 2) * ease(a * 2.2 - .4), h, { fill: '#f7e3e1', stroke: C.red, r: 3 });
  const la = ease(a * 2.5 - .3), lb = ease(a * 2.5 - .7);
  text(g, '256 positions', (x0 + split) / 2, y + 19.5, { size: 11.5, color: C.blue, align: 'center', alpha: la, weight: 600 });
  text(g, `${n - 256} tokens (ids 42–${G.tok[1][2]})`, (split + x1) / 2, y + 19.5, { size: 11.5, color: C.red, align: 'center', alpha: lb, weight: 600 });
  // the ends of each range, with their real signals
  const tick = (i, sig, al, color, side, lvl) => {
    const x = side === 'l' ? X(i) : X(i + 1), r = side === 'r', o = r ? -4 : 4;
    wire(g, [[x, y - 3], [x, y - 32 - lvl * 16]], color, 1, 1, al);
    text(g, String(i), x + o, y - 8, { size: 11, color, align: r ? 'right' : 'left', alpha: al, weight: 600 });
    text(g, sig, x + o, y - 26 - lvl * 16, { size: 10.5, color: C.muted, align: r ? 'right' : 'left', alpha: al });
  };
  tick(0, G.pos[0][1], la, C.blue, 'l', 0);
  tick(255, G.pos[1][1], la, C.blue, 'r', 1);
  tick(256, G.tok[0][3], lb, C.red, 'l', 0);
  tick(G.last, G.tok[1][3], lb, C.red, 'r', 0);

  // step 19 of TELL ME A JOKE: its position and its token, each a signal = 1 on one wire
  const E = G.ex, c = clamp01((a - .45) / .55), wy = 410;
  const px = X(E.pos + .5), tx = X(E.idx + .5), cx1 = 175, cx2 = 425;
  arrow(g, px, y + h + 2, cx1, wy - 34, C.blue, ease(c * 2), 1.2);
  arrow(g, tx, y + h + 2, cx2, wy - 34, C.red, ease(c * 2 - .2), 1.2);
  wire(g, [[60, wy], [540, wy]], C.ink2, easeOut(c * 1.6 - .2), 2);
  const s = ease(c * 1.8 - .7);
  chip(g, cx1 - 105, wy - 30, 210, 28, `${E.posSig} = 1`, { fill: '#fff', stroke: C.blue, color: C.blue, size: 12.5, alpha: s });
  chip(g, cx2 - 105, wy - 30, 210, 28, `${E.tokSig} = 1`, { fill: '#fff', stroke: C.red, color: C.red, size: 12.5, alpha: s });
  text(g, `position ${E.pos} · signal ${E.pos}`, cx1, wy + 22, { size: 11, color: C.muted, align: 'center', alpha: s });
  text(g, `${vis(E.tok)} · token ${E.id} · signal ${num(E.idx)}`, cx2, wy + 22, { size: 11, color: C.muted, align: 'center', alpha: s });
}
