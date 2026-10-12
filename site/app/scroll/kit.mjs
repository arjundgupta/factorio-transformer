// Drawing kit for the scroll scenes: the diagram language's palette, type scale and primitives (below), plus the
// older palette C and text() that the in-game views (the world camera, the clock, the build in the attention scene) still use.
// Scenes draw in a virtual 600 x 760 box (scaled to the panel), except world scenes, which draw in panel pixels.
export const VW = 600, VH = 760;
export const C = {
  ink: '#1a1a1a', ink2: '#4a4a4a', muted: '#8b8b8b', faint: '#c9c7c0', line: '#d9d7d0', cell: '#ecebe6', card: '#ffffff',
  red: '#c9372c', green: '#2f8f46', amber: '#c07f12', blue: '#2f6db5', purple: '#7a52c7', paper: '#ffffff',
};
export const MONO = '"JetBrains Mono","IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace';
export const SERIF = '"FG Palatino","Palatino","Palatino Linotype","Book Antiqua","P052","URW Palladio L",Georgia,"Times New Roman",serif';

export const clamp01 = (t) => Math.max(0, Math.min(1, t));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = (t) => (t = clamp01(t), t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
// item i of n inside a step's build (a = 0..1): items start one after another, each taking a share d of the time
export const stag = (a, i, n, d = .45) => n <= 1 ? ease(a) : ease((a - (i / (n - 1)) * (1 - d)) / d);

// numbers the way the page writes them: real minus sign, thousands separators
export const num = (v, dp = 0) => (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });

// Text size. On phones (and in small frames) the 600-wide drawings shrink to ~0.6, so the engine sets K.min: the size,
// in the drawing's own units, that a 10-unit label must reach to render at about 11 px. Smaller sizes are raised to
// it and larger ones by less, so the order of sizes holds; sizes already big enough stay. K.boost scales every size
// (the scroll page's older rule). Everything drawn with text(), T() and Tsub() follows both.
export const K = { boost: 1, min: 0 };
export const fsize = (s) => { const b = s * K.boost; return K.min ? Math.max(b, K.min + (b - 10) * .45) : b; };
export function text(g, s, x, y, o = {}) {
  const { size = 12, color = C.ink, align = 'left', base = 'alphabetic', font = 'mono', weight = 400, alpha = 1, italic = false } = o;
  if (alpha <= 0) return;
  g.save(); g.globalAlpha *= alpha; g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
  g.font = `${italic ? 'italic ' : ''}${weight} ${fsize(size)}px ${font === 'mono' ? MONO : SERIF}`; g.fillText(s, x, y); g.restore();
}
export function rrect(g, x, y, w, h, r = 4) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
export const maxAbs = (a) => { let m = 1; for (const v of a) if (Math.abs(v) > m) m = Math.abs(v); return m; };

// ---------------------------------------------------------------------------------------------------------------
// The diagram language. Data is drawn as tinted cells on one grid; the math sits above the cells it describes; a
// result hangs under a bracket. No boxes, no italics, one serif. Scenes built on it use only what is below this line.
// One colour rule: blue is the subject, a positive value, the active state, the winner; ember is its counterpart or a
// negative value, and every token; red and green are the game's two circuit wires, used only for a wire's line and
// its label (the cells on a wire are neutral or signed); ink is text, and "wrong"; muted is quiet text; faint, rule,
// grey and pale are only for cells, rules, ticks and pending states, never for text.
export const P = {
  ink: '#141414', ink2: '#4a4a4a', muted: '#6b6b6b', faint: '#c4c4c4', grey: '#eeeeee', pale: '#f6f6f6', rule: '#e4e4e4', paper: '#ffffff',
  blue: '#2456a4', blue1: '#a3b8d9', blue0: '#e9eef6', ember: '#c2501d', ember1: '#ebb397', ember0: '#f9ebe2',
  red: '#c0392b', green: '#2e7d3c',   // the game's red and green wires
};
Object.assign(C, { ember: P.ember, azure: P.blue });   // step-title colours
export const LX = 24, GX0 = 72, GX1 = 576;             // row labels, data left and right edges (the 600-wide box)
const RGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const BL = RGB(P.blue), EM = RGB(P.ember);
// a colour mixed toward white: a = 1 is the colour itself
export const tint = (hex, a) => `rgb(${RGB(hex).map((c) => Math.round(255 + (c - 255) * a)).join(',')})`;
// a signed value as colour: ember below zero, blue above, white at zero (floor keeps small values visible)
export function tone(v, m = 1, floor = 0) {
  const t = Math.min(1, Math.abs(v) / (m || 1)), a = (floor + (1 - floor) * Math.pow(t, .8)) * .85, c = v < 0 ? EM : BL;
  return `rgb(${c.map((x) => Math.round(255 + (x - 255) * a)).join(',')})`;
}
// text: 14 for math and values, 10.5 tracked caps for labels (caps: true), 10 for ticks. fit: the room it has (a cell's
// width): a raised size gives back what it needs to stay inside, down to its own size. px: the size is already final
export function T(g, s, x, y, o = {}) {
  const { size = 14, color = P.ink, align = 'left', base = 'alphabetic', alpha = 1, caps = false, weight = 400, fit = 0, px = false } = o;
  if (alpha <= 0 || s === '' || s == null) return 0;
  g.save(); g.globalAlpha *= alpha; g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
  const s0 = (caps ? Math.min(size, 10.5) : size) * (px ? 1 : K.boost); let z = px ? size : fsize(caps ? Math.min(size, 10.5) : size);
  g.font = `${weight} ${z}px ${SERIF}`;
  if (caps && 'letterSpacing' in g) g.letterSpacing = '0.08em';
  const str = caps ? String(s).toUpperCase() : String(s);
  if (fit && z > s0) { const w0 = g.measureText(str).width; if (w0 > fit) { z = Math.max(s0, z * fit / w0); g.font = `${weight} ${z}px ${SERIF}`; } }
  g.fillText(str, x, y); const w = g.measureText(str).width; reg(g, str, x, y, w, z, align, base, color); g.restore(); return w;
}
// labels drawn while LAB.on are collected (text, box in canvas pixels, colour): the page links the words of a passage
// to the labels of its drawing, and rings a label when its word is hovered
export const LAB = { on: false, list: [] };
function reg(g, str, x, y, w, z, align, base, color) {
  if (!LAB.on || g.globalAlpha < .3) return;
  const m = g.getTransform(), x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  const y0 = base === 'middle' ? y - z * .55 : base === 'top' ? y : base === 'bottom' ? y - z : y - z * .8, y1 = y0 + z * 1.05;
  LAB.list.push({ s: str, color, x0: m.a * x0 + m.c * y0 + m.e, y0: m.b * x0 + m.d * y0 + m.f, x1: m.a * (x0 + w) + m.c * y1 + m.e, y1: m.b * (x0 + w) + m.d * y1 + m.f });
}
// a symbol with a small index below the line: w with 3 -> w₃ (drawn, so it stays in the page's serif)
export function Tsub(g, s, idx, x, y, o = {}) {
  const { size = 14, align = 'left' } = o, z = fsize(size);
  g.save(); g.font = `400 ${z}px ${SERIF}`; const w = g.measureText(s).width;
  g.font = `400 ${z * .66}px ${SERIF}`; const wi = g.measureText(String(idx)).width; g.restore();
  const x0 = align === 'center' ? x - (w + wi + 1) / 2 : align === 'right' ? x - (w + wi + 1) : x;
  T(g, s, x0, y, { ...o, align: 'left', size: z, px: true }); T(g, idx, x0 + w + 1, y + z * .22, { ...o, align: 'left', size: z * .66, px: true });
  if (LAB.on && (o.alpha ?? 1) > 0) { g.save(); g.globalAlpha *= (o.alpha ?? 1); reg(g, s + String(idx).replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]), x0, y, w + wi + 1, z, 'left', o.base || 'alphabetic', o.color || P.ink); g.restore(); }
}
// one tinted cell, optionally with a value in it
export function cell(g, x, y, w, h, fill, o = {}) {
  const { alpha = 1, r = 2, label = null, color = P.ink, size = 14 } = o;
  if (alpha <= 0) return;
  g.save(); g.globalAlpha *= alpha; rrect(g, x, y, w, h, r); g.fillStyle = fill; g.fill(); g.restore();
  if (label !== null) T(g, label, x + w / 2, y + h / 2 + .5, { size, color, align: 'center', base: 'middle', alpha, fit: String(label).length > 1 ? w - 3 : 0 });
}
// a vector as one row of signed colour, revealed left to right up to fraction t
export function band(g, x, y, w, h, vals, m = maxAbs(vals), o = {}) {
  const { t = 1, alpha = 1, r = 2, floor = 0 } = o;
  if (t <= 0 || alpha <= 0) return;
  const n = vals.length, cw = w / n, shown = Math.ceil(n * clamp01(t));
  g.save(); g.globalAlpha *= alpha; rrect(g, x, y, w, h, r); g.clip();
  for (let i = 0; i < shown; i++) { g.fillStyle = tone(vals[i], m, floor); g.fillRect(x + i * cw, y, cw + .5, h); }
  g.restore();
}
// a bracket under the cells it sums up (its result goes below it); grows out from its middle with t
export function bracket(g, x0, x1, y, color = P.ink, t = 1, alpha = 1) {
  if (t <= 0 || alpha <= 0) return;
  const cx = (x0 + x1) / 2, hw = (x1 - x0) / 2 * easeOut(t) + 1;
  g.save(); g.globalAlpha *= alpha; g.beginPath(); g.rect(cx - hw, y - 1, hw * 2, 9); g.clip();
  g.strokeStyle = color; g.lineWidth = 1; g.beginPath();
  g.moveTo(x0 + .5, y); g.lineTo(x0 + .5, y + 4.5); g.quadraticCurveTo(x0 + .5, y + 6.5, x0 + 2.5, y + 6.5);
  g.lineTo(x1 - 2.5, y + 6.5); g.quadraticCurveTo(x1 - .5, y + 6.5, x1 - .5, y + 4.5); g.lineTo(x1 - .5, y); g.stroke(); g.restore();
}
// a hairline, drawn up to fraction t of its length
export function hair(g, x0, y0, x1, y1, color = P.rule, t = 1, alpha = 1, lw = 1) {
  if (t <= 0 || alpha <= 0) return;
  g.save(); g.globalAlpha *= alpha; g.strokeStyle = color; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0);
  g.lineTo(lerp(x0, x1, clamp01(t)), lerp(y0, y1, clamp01(t))); g.stroke(); g.restore();
}
// a numbered square in a part's colour, centred on (x, y): the mark that ties a part of a picture to its row or key
export function tag(g, x, y, i, c, o = {}) {
  const { alpha = 1, ring = true, s = 16 } = o; if (alpha <= 0) return;
  g.save(); g.globalAlpha *= alpha; rrect(g, x - s / 2, y - s / 2, s, s, 2.5);
  if (ring) { g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke(); }
  g.fillStyle = c; g.fill(); g.restore();
  T(g, String(i), x, y + 3.8, { size: 11, color: '#ffffff', align: 'center', alpha });
}
// an in-game photograph (a cut-out on white): labelled outlines (boxes in world tiles), and a legend in the page's type.
// ann: [{box, k, t}], colors: one per label; lit: per-label alpha (default all on); names: short label drawn at each box
export function photo(g, im, rect, ann, x, y, w, h, o = {}) {
  const { alpha = 1, labels = 1, colors = [P.blue, P.ember, P.ink, P.ink], lit = null, names = null, legend = true, nameSide = null, tags = false } = o;
  if (alpha <= 0) return;
  const base = g.globalAlpha;   // (a fade from outside: the outlines and tags take it too)
  const [rx, ry, rw, rh] = rect, k = Math.max(w / rw, h / rh);
  let cx = rx + rw / 2, cy = ry + rh / 2;
  if (ann?.length) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const n of ann) { const [bx, by, bw, bh] = n.box; a = Math.min(a, bx); b = Math.min(b, by); c = Math.max(c, bx + bw); d = Math.max(d, by + bh); } cx = (a + c) / 2; cy = (b + d) / 2; }
  cx = Math.min(rx + rw - w / k / 2, Math.max(rx + w / k / 2, cx)); cy = Math.min(ry + rh - h / k / 2, Math.max(ry + h / k / 2, cy));
  const X = (wx) => x + w / 2 + (wx - cx) * k, Y = (wy) => y + h / 2 + (wy - cy) * k;
  // nothing dark is drawn while the picture is still loading: a pale frame holds its place
  g.save(); g.globalAlpha *= alpha; rrect(g, x, y, w, h, 3); if (!(im && im.naturalWidth)) { g.fillStyle = P.pale; g.fill(); } g.clip();
  if (im && im.naturalWidth) {
    g.drawImage(im, X(rx), Y(ry), rw * k, rh * k);
    if (ann) ann.forEach((n, i) => {
      const a = labels * (lit ? lit[i] ?? 0 : 1); if (a <= 0) return;
      const [bx, by, bw, bh] = n.box, c = o.colors ? colors[i % colors.length] : n.hue || colors[i % colors.length];   // (its kind's colour, unless the drawing gives its own: the toy's red and green wires)
      // a thin outline in the part's colour on a white one, which lifts it off the entities; tags: a numbered square on its corner
      g.save(); g.globalAlpha = base * alpha * a; rrect(g, X(bx), Y(by), bw * k, bh * k, 3);
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3.5; g.stroke(); g.strokeStyle = c; g.lineWidth = 1.5; g.stroke();
      if (tags) tag(g, X(bx), Y(by), i + 1, c);
      if (names?.[i]) {
        const side = nameSide || n.side || 'above', mx = X(bx) + bw * k / 2, my = Y(by) + bh * k / 2;
        g.shadowColor = '#fff'; g.shadowBlur = 5;   // a white halo keeps a name readable over the entities
        if (side === 'left') T(g, names[i], X(bx) - 9, my + .5, { size: 15, color: c, align: 'right', base: 'middle' });
        else if (side === 'right') T(g, names[i], X(bx) + bw * k + 9, my + .5, { size: 15, color: c, align: 'left', base: 'middle' });
        else T(g, names[i], mx, side === 'below' ? Y(by) + bh * k + 19 : Y(by) - 9, { size: 15, color: c, align: 'center' });
      }
      g.restore();
    });
  }
  g.restore();
  if (legend && labels > 0 && ann) ann.forEach((n, i) => {
    const ly = y + h + 26 + i * 22, a = alpha * labels, c = colors[i % colors.length];
    cell(g, x, ly - 9, 10, 10, c, { alpha: a });
    const kw = T(g, n.k, x + 20, ly, { caps: true, color: P.ink, alpha: a });
    T(g, n.t, x + 20 + kw + 12, ly, { size: 13, color: P.ink2, alpha: a });
  });
  return [X, Y, k];
}
// 32 bits on the grid, bit 31 on the left: the sign cell grey, the high field blue, the low `lo` bits ember; a 1 takes
// the field's mid tone, a 0 its pale one. Revealed left to right up to fraction t
export const BITP = (GX1 - GX0) / 32, BITW = BITP - 2.25, bitX = (i) => GX0 + i * BITP;
const FIELD = { s: [P.grey, '#9a9a9a', '#bdbdbd'], h: [P.blue0, '#9faabd', P.blue1], l: [P.ember0, '#c9a491', P.ember1] };
export function bitrow(g, u, y, o = {}) {
  const { h = 20, alpha = 1, t = 1, lo = 10 } = o;
  for (let i = 0; i < 32; i++) {
    const s = alpha * clamp01(t * 1.6 - i / 32 * .6); if (s <= 0) continue;
    const b = 31 - i, bit = Math.floor(u / 2 ** b) % 2, f = FIELD[i === 0 ? 's' : b >= lo ? 'h' : 'l'];
    cell(g, bitX(i), y, BITW, h, bit ? f[2] : f[0], { alpha: s, label: String(bit), size: 10.5, color: bit ? P.ink : f[1] });
  }
}
// a row of signed bars on a zero line (768 logits): blue above, ember below, k pixels per unit, revealed up to t
export function spikes(g, vals, x, zy, w, k, o = {}) {
  const { t = 1, alpha = 1, dim = 0 } = o, n = vals.length, bw = w / n, shown = Math.ceil(n * clamp01(t));
  if (alpha <= 0 || shown <= 0) return;
  g.save(); g.globalAlpha *= alpha * (1 - dim * .6);
  for (let i = 0; i < shown; i++) {
    const v = vals[i], hh = Math.max(.8, Math.abs(v) * k);
    g.fillStyle = v >= 0 ? 'rgba(36,86,164,.42)' : 'rgba(194,80,29,.42)'; g.fillRect(x + i * bw, v >= 0 ? zy - hh : zy, Math.max(.7, bw - .12), hh);
  }
  g.restore();
}
