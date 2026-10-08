// Drawing kit for the scroll scenes: one palette, one type scale, and the few shapes every scene is built from.
// Scenes draw in a virtual 600 x 760 box (scaled to the panel), except world scenes, which draw in panel pixels.
export const VW = 600, VH = 760;
export const C = {
  ink: '#1a1a1a', ink2: '#4a4a4a', muted: '#8b8b8b', faint: '#c9c7c0', line: '#d9d7d0', cell: '#ecebe6', card: '#ffffff',
  red: '#c9372c', green: '#2f8f46', amber: '#c07f12', blue: '#2f6db5', purple: '#7a52c7', paper: '#fbfbf9',
};
export const MONO = '"JetBrains Mono","IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace';
export const SERIF = '"Iowan Old Style","Charter","Source Serif 4",Georgia,serif';

export const clamp01 = (t) => Math.max(0, Math.min(1, t));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = (t) => (t = clamp01(t), t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
// item i of n inside a step's build (a = 0..1): items start one after another, each taking a share d of the time
export const stag = (a, i, n, d = .45) => n <= 1 ? ease(a) : ease((a - (i / (n - 1)) * (1 - d)) / d);

// numbers the way the page writes them: real minus sign, thousands separators
export const num = (v, dp = 0) => (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });

// Text size boost: on phones the 600-wide drawings shrink to ~0.6, so the engine raises K.boost to keep labels
// readable (about 9.5 px on screen); everything drawn with text() follows it
export const K = { boost: 1 };
export function text(g, s, x, y, o = {}) {
  const { size = 12, color = C.ink, align = 'left', base = 'alphabetic', font = 'mono', weight = 400, alpha = 1, italic = false } = o;
  if (alpha <= 0) return;
  g.save(); g.globalAlpha *= alpha; g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
  g.font = `${italic ? 'italic ' : ''}${weight} ${size * K.boost}px ${font === 'mono' ? MONO : SERIF}`; g.fillText(s, x, y); g.restore();
}
export function rrect(g, x, y, w, h, r = 4) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
export function box(g, x, y, w, h, o = {}) {
  const { fill = C.paper, stroke = C.line, lw = 1, r = 5, alpha = 1, dash = null } = o;
  if (alpha <= 0) return;
  g.save(); g.globalAlpha *= alpha; rrect(g, x, y, w, h, r);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.lineWidth = lw; g.strokeStyle = stroke; if (dash) g.setLineDash(dash); g.stroke(); }
  g.restore();
}
// a labelled chip: a signal, a token, a value
export function chip(g, x, y, w, h, label, o = {}) {
  const { fill = C.paper, stroke = C.line, color = C.ink, size = 12, alpha = 1, weight = 400 } = o;
  box(g, x, y, w, h, { fill, stroke, alpha, r: 4 });
  text(g, label, x + w / 2, y + h / 2 + .5, { size, color, align: 'center', base: 'middle', alpha, weight });
}
// a wire along a polyline, drawn up to fraction t of its length
export function wire(g, pts, color, t = 1, lw = 2.2, alpha = 1) {
  if (t <= 0 || alpha <= 0) return;
  let L = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
  let left = L * clamp01(t);
  g.save(); g.globalAlpha *= alpha; g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length && left > 0; i++) { const f = Math.min(1, left / seg[i - 1]); g.lineTo(lerp(pts[i - 1][0], pts[i][0], f), lerp(pts[i - 1][1], pts[i][1], f)); left -= seg[i - 1]; }
  g.stroke(); g.restore();
}
export function arrow(g, x1, y1, x2, y2, color = C.ink2, t = 1, lw = 1.4, alpha = 1) {
  if (t <= 0 || alpha <= 0) return;
  const x = lerp(x1, x2, clamp01(t)), y = lerp(y1, y2, clamp01(t)), a = Math.atan2(y2 - y1, x2 - x1);
  wire(g, [[x1, y1], [x, y]], color, 1, lw, alpha);
  g.save(); g.globalAlpha *= alpha; g.fillStyle = color; g.beginPath(); g.moveTo(x, y);
  g.lineTo(x - 7 * Math.cos(a - .42), y - 7 * Math.sin(a - .42)); g.lineTo(x - 7 * Math.cos(a + .42), y - 7 * Math.sin(a + .42)); g.closePath(); g.fill(); g.restore();
}
// diverging colour for a value: blue below zero, amber above, pale at zero
const NEG = [47, 109, 181], POS = [214, 128, 34], ZERO = [236, 235, 230];
export function heat(v, m) {
  const t = Math.pow(Math.min(1, Math.abs(v) / (m || 1)), .7), c = v < 0 ? NEG : POS;
  return `rgb(${ZERO.map((z, i) => Math.round(z + (c[i] - z) * t)).join(',')})`;
}
export const maxAbs = (a) => { let m = 1; for (const v of a) if (Math.abs(v) > m) m = Math.abs(v); return m; };
// a vector as a row of coloured cells (n cells across w), revealed left to right up to fraction t
export function strip(g, x, y, w, h, vals, m = maxAbs(vals), t = 1, alpha = 1) {
  if (t <= 0 || alpha <= 0) return;
  const n = vals.length, cw = w / n, shown = Math.ceil(n * clamp01(t));
  g.save(); g.globalAlpha *= alpha;
  for (let i = 0; i < shown; i++) { g.fillStyle = heat(vals[i], m); g.fillRect(x + i * cw, y, Math.max(cw - (cw > 4 ? 1 : 0), .6), h); }
  g.restore();
}
// a combinator: a box with its setting written inside
export function combinator(g, x, y, w, h, label, o = {}) {
  const { color = C.ink, fill = '#ffffff', alpha = 1, size = 12, sub = null } = o;
  box(g, x, y, w, h, { fill, stroke: color, lw: 1.3, r: 6, alpha });
  text(g, label, x + w / 2, y + h / 2 + (sub ? -3 : 1), { size, color, align: 'center', base: 'middle', alpha });
  if (sub) text(g, sub, x + w / 2, y + h / 2 + 12, { size: 9.5, color: C.muted, align: 'center', base: 'middle', alpha });
}
// a pulse travelling along a polyline (t = 0..1)
export function pulse(g, pts, t, color, r = 4) {
  if (t <= 0 || t >= 1) return;
  let L = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
  let left = L * t, i = 1; while (i < pts.length && left > seg[i - 1]) { left -= seg[i - 1]; i++; }
  if (i >= pts.length) return; const f = left / seg[i - 1];
  const x = lerp(pts[i - 1][0], pts[i][0], f), y = lerp(pts[i - 1][1], pts[i][1], f);
  g.save(); g.fillStyle = color; g.globalAlpha *= .25; g.beginPath(); g.arc(x, y, r * 2.2, 0, 7); g.fill(); g.globalAlpha /= .25; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore();
}
// an in-game screenshot in a rounded frame, with its labels (boxes in world tiles, like the article's)
export function shot(g, im, rect, ann, x, y, w, h, o = {}) {
  const { alpha = 1, labels = 1, focus = null, line = true } = o;   // line: a hairline frame (for crops; a whole toy circuit doesn't need one)
  if (alpha <= 0) return;
  g.save(); g.globalAlpha *= alpha; rrect(g, x, y, w, h, 8); g.clip();   // cut-out photos: straight on the page
  if (im && im.naturalWidth) {   // cover the frame, centred on the labels
    const [rx, ry, rw, rh] = rect, k = Math.max(w / rw, h / rh);
    let cx = rx + rw / 2, cy = ry + rh / 2;
    if (ann?.length) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const n of ann) { const [bx, by, bw, bh] = n.box; a = Math.min(a, bx); b = Math.min(b, by); c = Math.max(c, bx + bw); d = Math.max(d, by + bh); } cx = (a + c) / 2; cy = (b + d) / 2; }
    cx = Math.min(rx + rw - w / k / 2, Math.max(rx + w / k / 2, cx)); cy = Math.min(ry + rh - h / k / 2, Math.max(ry + h / k / 2, cy));
    const X = (wx) => x + w / 2 + (wx - cx) * k, Y = (wy) => y + h / 2 + (wy - cy) * k;
    g.drawImage(im, X(rx), Y(ry), rw * k, rh * k);
    if (labels > 0 && ann) ann.forEach((n, i) => {
      if (focus !== null && focus !== i) return;
      const [bx, by, bw, bh] = n.box; g.globalAlpha = alpha * labels;
      g.strokeStyle = n.tc || n.c; g.lineWidth = 2; g.strokeRect(X(bx), Y(by), bw * k, bh * k);
      tag(g, Math.min(x + w - 10, Math.max(x + 10, X(bx))), Math.min(y + h - 10, Math.max(y + 10, Y(by))), i + 1, n.tc || n.c);
    });
  }
  g.restore();
  if (line) { g.save(); g.globalAlpha *= alpha; g.strokeStyle = 'rgba(26,25,23,.12)'; g.lineWidth = 1; rrect(g, x + .5, y + .5, w - 1, h - 1, 8); g.stroke(); g.restore(); }
  if (labels > 0 && ann) ann.forEach((n, i) => {   // the legend
    const ly = y + h + 22 + i * 21, a = alpha * labels;
    g.save(); g.globalAlpha *= a; tag(g, x + 9, ly - 4, i + 1, n.tc || n.c); g.restore();
    text(g, n.k, x + 26, ly, { size: 12, color: n.tc || C.ink, weight: 600, alpha: a });
    g.save(); g.font = `600 ${12 * K.boost}px ${MONO}`; const kw = g.measureText(n.k).width; g.restore();
    text(g, n.t, x + 26 + kw + 10, ly, { size: 12, color: C.ink2, alpha: a });
  });
}
function tag(g, x, y, i, c) {
  g.save(); g.fillStyle = c; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
  g.fillStyle = '#ffffff'; g.font = `600 10.5px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i), x, y + .5); g.restore();
}
