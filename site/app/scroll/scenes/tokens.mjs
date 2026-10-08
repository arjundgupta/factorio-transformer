// Tokens: " BELT" from five character tokens to token 190 through its real BPE merges; the token as one signal;
// a whole reply, 36 letters in 11 tokens; and five tokens with the Factorio signals they travel on.
import { C, MONO, text, chip, box, wire, arrow, shot, stag, ease, easeOut, lerp, clamp01, num } from '../kit.mjs';

const vis = (s) => s.replace(/ /g, '␣');
const LW = 44, GAP = 16, CH = 40, ROW = 272;   // letter width, gap between chips, chip height, the " BELT" row

// chip boxes for a partition of the 5 letters into tokens, centred on the panel
function layout(groups) {
  const w = groups.map((g) => g[0].length * LW), tot = w.reduce((a, b) => a + b, 0) + GAP * (groups.length - 1);
  let x = 300 - tot / 2; const out = [];
  groups.forEach((g, i) => { out.push({ x, w: w[i], t: g[0], id: g[1], first: out.reduce((a, o) => a + o.t.length, 0) }); x += w[i] + GAP; });
  return out;
}
// where each of the 5 letters sits in a layout
const letterX = (L) => { const xs = []; for (const c of L) for (let j = 0; j < c.t.length; j++) xs.push(c.x + j * LW); return xs; };

export default {
  box: [118, 560],
  steps: [
    { t: 'one token at a time: “␣BELT”', c: 'ink' },
    { t: 'merges join the most common pairs', c: 'amber', dur: 1.8 },
    { t: 'token 190: one signal', c: 'red' },
    { t: '36 characters, 11 tokens', c: 'blue', dur: 1.1 },
    { t: 'every token is a signal', c: 'ink' },
  ],
  draw(g, S) {
    const D = S.data.tokens;
    const belt = 1 - S.e(3);
    if (belt > 0) { g.save(); g.globalAlpha = belt; word(g, S, D); g.restore(); }
    const sen = S.e(3) * (1 - S.e(4));
    if (sen > 0) { g.save(); g.globalAlpha = sen; sentence(g, S, D); g.restore(); }
    if (S.e(4) > 0) { g.save(); g.globalAlpha = S.e(4); signals(g, S, D); g.restore(); }
  },
};

// ---- " BELT": characters, merges, one token on one signal
function word(g, S, D) {
  const a0 = S.a(0), a1 = S.a(1), e2 = S.e(2);
  const states = [D.chars, ...D.merges.map((m) => m.seq)].map(layout);
  const nM = D.merges.length, u = a1 * nM, k = Math.min(nM - 1, Math.floor(u)), f = clamp01(u - k);
  const cur = a1 <= 0 ? states[0] : states[k], nxt = a1 <= 0 ? states[0] : states[k + 1];
  const y = lerp(ROW, ROW - 40, e2);
  // during a merge the letters slide from one layout to the next; the two chips fuse halfway
  const x0 = letterX(cur), x1 = letterX(nxt), m = ease(Math.min(1, f * 1.4));
  const L = m < .5 ? cur : nxt;
  L.forEach((c, i) => {
    const x = lerp(x0[c.first], x1[c.first], m);
    const s = a1 > 0 ? 1 : stag(a0, i, L.length, .5);
    const fresh = a1 > 0 && L === nxt && c.id === D.merges[k].id && f < 1;
    chip(g, x, y - (1 - s) * 8, c.w, CH, vis(c.t), { stroke: fresh ? C.amber : C.ink2, color: C.ink, size: 17, alpha: s, weight: c.t.length > 1 ? 600 : 400 });
    text(g, String(c.id), x + c.w / 2, y + CH + 18, { size: 11, color: fresh ? C.amber : C.muted, align: 'center', alpha: s });
  });
  // the merges, as they are applied
  D.merges.forEach((m, i) => {
    const s = a1 >= 1 ? 1 : ease(clamp01((u - i) * 2.2 - .2)), yy = ROW + 110 + i * 27;
    if (s <= 0) return;
    const prev = i ? D.merges[i - 1].seq : D.chars, l = prev[m.at][0], r = prev[m.at + 1][0];
    const al = s * (1 - e2);
    text(g, `merge #${m.rank}`, 122, yy, { size: 12, color: C.amber, alpha: al });
    text(g, `${vis(l)} + ${vis(r)} → ${vis(l + r)}`, 222, yy, { size: 12, color: C.ink, alpha: al });
    text(g, `token ${m.id}`, 478, yy, { size: 12, color: C.muted, align: 'right', alpha: al });
  });
  // token 190 rides the wire as one signal set to 1
  if (e2 > 0) {
    const wy = ROW + 110;
    wire(g, [[60, wy], [540, wy]], C.red, easeOut(S.a(2) * 1.5), 2.4);
    arrow(g, 300, y + CH + 26, 300, wy - 40, C.ink2, ease(S.a(2) * 1.6 - .2), 1.3);
    const s = ease(S.a(2) * 1.6 - .6);
    chip(g, 300 - 120, wy - 34, 240, 34, `${D.sig} = 1`, { fill: '#fff', stroke: C.red, color: C.red, size: 14, alpha: s });
    text(g, `${D.type} signal`, 300, wy + 26, { size: 11, color: C.muted, align: 'center', alpha: s });
    text(g, 'every other token: absent', 300, wy + 46, { size: 11, color: C.muted, align: 'center', alpha: s });
  }
}

// ---- a whole reply: 36 letters regroup into 11 tokens
function sentence(g, S, D) {
  const a3 = S.a(3), letters = [...D.sentence], cw = 14.2, x0 = 300 - letters.length * cw / 2, yl = 250, yt = 350;
  letters.forEach((c, i) => {
    const s = clamp01(a3 * 3 - i / letters.length * 1.4);
    box(g, x0 + i * cw, yl, cw - 2, 26, { fill: '#fff', stroke: C.line, r: 3, alpha: s });
    text(g, c === ' ' ? '␣' : c, x0 + i * cw + (cw - 2) / 2, yl + 17.5, { size: 11, color: c === ' ' ? C.faint : C.ink, align: 'center', alpha: s });
  });
  const regroup = ease(a3 * 1.6 - .55);
  text(g, `${letters.length} characters`, 300, yl - 16, { size: 12, color: C.ink2, align: 'center', alpha: ease(a3 * 3) });
  // tokens: same widths as their letters, with gaps between them
  const gap = 5, totW = letters.length * cw + gap * (D.toks.length - 1); let x = 300 - totW / 2, li = 0;
  D.toks.forEach(([t, id], i) => {
    const w = t.length * cw - 2, s = clamp01(regroup * 1.6 - i / D.toks.length * .6), lx = x0 + li * cw;
    const xx = lerp(lx, x, ease(s));
    box(g, xx, lerp(yl, yt, ease(s)), w, 30, { fill: '#e6eefa', stroke: C.blue, r: 4, alpha: s });
    text(g, vis(t), xx + w / 2, lerp(yl, yt, ease(s)) + 19.5, { size: 11, color: C.blue, align: 'center', alpha: s });
    text(g, String(id), xx + w / 2, yt + 48, { size: 9.5, color: C.muted, align: 'center', alpha: s });
    x += w + 2 + gap; li += t.length;
  });
  const c = clamp01(regroup * 1.3 - .3);
  text(g, `${D.toks.length} tokens`, 300, yt + 80, { size: 13, color: C.blue, align: 'center', alpha: c, weight: 600 });
}

// ---- five tokens and the signals they travel on; the same five as real constant combinators
function signals(g, S, D) {
  const a4 = S.a(4), shotD = S.data.shots?.toy_tokens, im = shotD ? S.img('toy_tokens') : null;
  const withShot = !!(shotD && shotD.have !== false), top = withShot ? 150 : 252, rh = 34;
  D.five.forEach((r, i) => {
    const s = stag(a4, i, 5, .5), y = top + i * rh;
    if (withShot) tag(g, 44, y + 13, i + 1, shotD.ann[i]?.tc || shotD.ann[i]?.c || C.faint, s);
    chip(g, 62, y, 110, 26, vis(r.t), { stroke: C.ink2, color: C.ink, size: 13, alpha: s });
    text(g, String(r.id), 184, y + 18, { size: 11, color: C.muted, alpha: s });
    arrow(g, 222, y + 13, 262, y + 13, C.faint, s, 1.2, s);
    text(g, r.sig, 272, y + 18, { size: 13, color: C.red, alpha: s });
    text(g, r.type, 560, y + 18, { size: 11, color: C.muted, align: 'right', alpha: s });
  });
  if (withShot) {   // the photo, framed to its own shape (no crop), with tags matching the rows
    const fit = Math.min(520 / shotD.rect[2], 190 / shotD.rect[3]), w = shotD.rect[2] * fit, h = shotD.rect[3] * fit, x = 300 - w / 2, y = top + 5 * rh + 22;
    shot(g, im, shotD.rect, shotD.ann, x, y, w, h, { alpha: ease(a4 * 1.6 - .4), labels: 0, line: false });
    shotD.ann.forEach((n, i) => { const p = place(shotD.rect, shotD.ann, x, y, w, h, n.box); tag(g, Math.max(x + 10, Math.min(x + w - 10, p[0])), Math.max(y + 10, p[1]), i + 1, n.tc || n.c, ease(a4 * 1.6 - .6)); });
  }
}
function tag(g, x, y, i, c, a) {
  if (a <= 0) return;
  g.save(); g.globalAlpha *= a; g.fillStyle = c; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.font = `600 10.5px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i), x, y + .5); g.restore();
}
// kit.shot's framing (cover, centred on the labels), to put tags on the photo's boxes
function place(rect, ann, x, y, w, h, b) {
  const [rx, ry, rw, rh] = rect, k = Math.max(w / rw, h / rh);
  let a = 1e9, bb = 1e9, c = -1e9, d = -1e9; for (const n of ann) { const [bx, by, bw, bh] = n.box; a = Math.min(a, bx); bb = Math.min(bb, by); c = Math.max(c, bx + bw); d = Math.max(d, by + bh); }
  let cx = (a + c) / 2, cy = (bb + d) / 2;
  cx = Math.min(rx + rw - w / k / 2, Math.max(rx + w / k / 2, cx)); cy = Math.min(ry + rh - h / k / 2, Math.max(ry + h / k / 2, cy));
  return [x + w / 2 + (b[0] + b[2] / 2 - cx) * k, y + h / 2 + (b[1] - cy) * k - 4];
}
