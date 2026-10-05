// Shared vocabulary for the hand-drawn scenes.
import { C, measure, effSize } from '../excali.mjs';
export { Scene, C } from '../excali.mjs';

export const PW = 1240, PH = 700, GAP = 90;
// Panels stack in one column, like pi: the camera scrolls down the drawing and the neighbours stay in view, dimmed.
export const at = (row, col = 0, w = PW, h = PH) => [col * (PW + GAP), row * (PH + GAP), w, h];

/** Small prompt card: a rounded box with a line of text (or redacted scribbles). */
export function card(s, x, y, text, o = {}) {
  const w = o.w ?? 330, h = o.h ?? 48;
  s.rect(x, y, w, h, { fill: o.fill ?? C.white, stroke: o.stroke ?? C.ink, strokeWidth: 1.5, roughness: 0.8 });
  if (o.redacted) {
    let cx = x + 16;
    const widths = o.widths ?? [70, 46, 92, 38, 60];
    for (const ww of widths) {
      if (cx + ww > x + w - 16) break;
      s.rect(cx, y + h / 2 - 7, ww, 14, { fill: '#495057', stroke: '#495057', strokeWidth: 1, roughness: 1.2, fillStyle: 'hachure' });
      cx += ww + 10;
    }
  } else s.text(x + 16, y + h / 2, text, { size: o.size ?? 19, valign: 'middle', stroke: o.color });
  if (o.mark) mark(s, x + w + 18, y + h / 2, o.mark);
  return [x, y, w, h];
}

/** A check or a cross, hand-drawn. */
export function mark(s, x, y, kind, size = 14) {
  if (kind === 'x') {
    s.line([[x - size, y - size], [x + size, y + size]], { stroke: C.red, strokeWidth: 3 });
    s.line([[x - size, y + size], [x + size, y - size]], { stroke: C.red, strokeWidth: 3 });
  } else {
    s.line([[x - size, y], [x - size / 3, y + size * 0.8], [x + size, y - size]], { stroke: '#2f9e44', strokeWidth: 3 });
  }
}

/** A vector drawn as an arrow from (x0,y0) by (dx,dy) with an optional label at the tip. */
export function vec(s, x0, y0, dx, dy, label, o = {}) {
  s.arrow([[x0, y0], [x0 + dx, y0 + dy]], { stroke: o.color ?? C.ink, strokeWidth: o.width ?? 2.5, roughness: 0.8, strokeStyle: o.dashed ? 'dashed' : 'solid', head: o.head });
  if (label) s.text(x0 + dx + (o.lx ?? 10), y0 + dy + (o.ly ?? -16), label, { size: o.size ?? 24, stroke: o.labelColor ?? o.color ?? C.ink });
}

/** A cloud of dots around a centre (deterministic). */
export function cloud(s, cx, cy, n, spread, o = {}) {
  let seed = o.seed ?? 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * spread * 0.45;
    const x = cx + Math.cos(a) * r * (o.sx ?? 1), y = cy + Math.sin(a) * r * (o.sy ?? 1);
    const k = o.size ?? 9;
    s.ellipse(x - k / 2, y - k / 2, k, k, { fill: o.fill, stroke: o.stroke, strokeWidth: 1, roughness: 0.4 });
  }
}

/** A hand-drawn chart: axes, ticks, a polyline and/or dots. Data coords mapped into the box. */
export function chart(s, x, y, w, h, o) {
  const [x0, x1] = o.xr, [y0, y1] = o.yr;
  const tx = o.xlog ? (v) => Math.log10(Math.max(v, x0)) : (v) => v;
  const X = (v) => x + ((tx(v) - tx(x0)) / (tx(x1) - tx(x0))) * w;
  const Y = (v) => y + h - ((v - y0) / (y1 - y0)) * h;
  s.arrow([[x - 6, y + h], [x + w + 30, y + h]], { strokeWidth: 2, head: 'arrow' });
  s.arrow([[x, y + h + 6], [x, y - 30]], { strokeWidth: 2, head: 'arrow' });
  if (o.xlabel) s.text(x + w + 30, y + h + 40, o.xlabel, { size: 20, align: 'right' });
  if (o.ylabel) s.text(x + 12, y - 40, o.ylabel, { size: 20 });
  for (const t of o.xticks ?? []) { s.line([[X(t), y + h], [X(t), y + h + 8]], { strokeWidth: 1.5 }); s.text(X(t), y + h + 14, String(t), { size: 16, align: 'center', stroke: C.muted }); }
  for (const t of o.yticks ?? []) { s.line([[x - 8, Y(t)], [x, Y(t)]], { strokeWidth: 1.5 }); s.text(x - 14, Y(t) - 10, String(t), { size: 16, align: 'right', stroke: C.muted }); }
  if (o.line) s.line(o.line.map(([a, b]) => [X(a), Y(b)]), { stroke: o.lineColor ?? C.blueInk, strokeWidth: 2.5, roughness: 0.8 });
  for (const p of o.points ?? []) {
    const k = p.size ?? 12;
    s.ellipse(X(p.x) - k / 2, Y(p.y) - k / 2, k, k, { fill: p.fill ?? C.blue, stroke: p.stroke ?? C.ink, strokeWidth: 1.2, roughness: 0.5 });
  }
  return { X, Y };
}

/** Vertical bars for a small distribution. */
export function bars(s, x, y, w, h, values, o = {}) {
  const n = values.length, bw = w / n;
  const mx = o.max ?? Math.max(...values);
  values.forEach((v, i) => {
    const bh = (v / mx) * h;
    s.rect(x + i * bw + 3, y + h - bh, bw - 6, Math.max(bh, 2), { fill: o.fill ?? C.blue, stroke: o.stroke ?? C.ink, strokeWidth: 1.2, roughness: 0.5, round: false });
  });
  s.line([[x - 4, y + h], [x + w + 4, y + h]], { strokeWidth: 1.8 });
  if (o.labels) o.labels.forEach((l, i) => s.text(x + i * bw + bw / 2, y + h + 8, l, { size: 15, align: 'center', stroke: C.muted }));
}

export const width = (t, size, fam) => measure(t, effSize(size ?? 20, fam ?? 5), fam).width;

// ---------------------------------------------------------------- FactorioGPT additions
// Semantic fills (EXCALIDRAW.md): blue = residual stream, violet = weights, amber = optimizer, green = answers.
export const F = {
  resid: '#a5d8ff', residInk: '#1971c2', weight: '#d0bfff', weightInk: '#6741d9',
  opt: '#ffd8a8', optInk: '#f08c00', good: '#b2f2bb', goodInk: '#2f9e44',
  key: '#ffe8cc', val: '#c5f6fa', empty: '#ffffff', grey: '#e9ecef', yellow: '#ffec99',
};

/** A row (or column) of square cells with a value written in each. vals: strings/numbers or null (empty). */
export function cells(s, x, y, vals, o = {}) {
  const sz = o.size ?? 46, gap = o.gap ?? 4, vert = !!o.vertical;
  const out = [];
  vals.forEach((v, i) => {
    const cx = vert ? x : x + i * (sz + gap), cy = vert ? y + i * (sz + gap) : y;
    const fill = typeof o.fill === 'function' ? o.fill(i, v) : o.fill ?? F.resid;
    s.rect(cx, cy, sz, sz, { fill: v === null && o.emptyWhite !== false ? F.empty : fill, strokeWidth: 1.4, roughness: 0.6, round: false, strokeStyle: v === null && o.dashEmpty ? 'dashed' : 'solid', stroke: o.stroke });
    if (v !== null && v !== '') s.text(cx + sz / 2, cy + sz / 2, String(v), { size: o.textSize ?? 20, align: 'center', valign: 'middle', stroke: o.color });
    if (o.labels?.[i]) s.text(vert ? cx - 12 : cx + sz / 2, vert ? cy + sz / 2 : cy - 30, o.labels[i], { size: o.labelSize ?? 17, align: vert ? 'right' : 'center', valign: vert ? 'middle' : 'top', stroke: C.muted });
    out.push([cx, cy, sz, sz]);
  });
  const n = vals.length;
  return vert ? [x, y, sz, n * (sz + gap) - gap] : [x, y, n * (sz + gap) - gap, sz];
}

/** A combinator drawn as a labelled box (the operation it is set to). */
export function combinator(s, x, y, label, o = {}) {
  const sz = o.size ?? 20;
  const w = o.w ?? Math.max(120, width(label, sz) + 36), h = o.h ?? 58;
  s.rect(x, y, w, h, { fill: o.fill ?? '#f8f9fa', strokeWidth: 2, roughness: 0.8 });
  s.text(x + w / 2, y + h / 2, label, { size: sz, align: 'center', valign: 'middle', font: o.font ?? 8 });
  return [x, y, w, h];
}

/** A plain labelled arrow between two points. */
export function arrowTo(s, x1, y1, x2, y2, label, o = {}) {
  s.arrow([[x1, y1], [x2, y2]], { strokeWidth: o.width ?? 2, roughness: 0.8, stroke: o.color ?? C.ink, strokeStyle: o.dashed ? 'dashed' : 'solid' });
  if (label) s.text(o.lx ?? (x1 + x2) / 2, o.ly ?? (y1 + y2) / 2 - 34, label, { size: o.size ?? 18, align: 'center', stroke: o.labelColor ?? o.color ?? C.ink });
}
