// A tiny Excalidraw scene builder + renderer.
//
// Scenes are built from Excalidraw elements (rectangle, ellipse, line, arrow, text),
// saved as real `.excalidraw` files (open them at excalidraw.com to edit), and rendered
// to SVG with rough.js, the same library and options Excalidraw itself uses.

import fs from 'node:fs';
import path from 'node:path';
import rough from 'roughjs';
import * as fontkit from 'fontkit';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const FONT_DIR = path.join(ROOT, 'fonts');

export const C = {
  ink: '#1e1e1e',
  red: '#e03131',
  pink: '#ffc9c9',
  yellow: '#ffec99',
  blue: '#a5d8ff',
  purple: '#d0bfff',
  green: '#b2f2bb',
  lavender: '#ebe8fc',
  grey: '#e9ecef',
  white: '#ffffff',
  // strokes for the semantic colours
  teal: '#0c8599',
  tealFill: '#c3fae8',
  rose: '#e03131',
  roseFill: '#ffc9c9',
  blueInk: '#1971c2',
  violet: '#6741d9',
  amber: '#f08c00',
  muted: '#5f6670',
};

// ---------------------------------------------------------------- fonts / measuring

const FAMILIES = { 5: { name: 'Excalifont', dir: 'Excalifont' }, 8: { name: 'Comic Shanns', dir: 'ComicShanns' } };
const fontCache = {};
function fontsFor(fam) {
  if (!fontCache[fam]) {
    const dir = path.join(FONT_DIR, FAMILIES[fam].dir);
    fontCache[fam] = fs.readdirSync(dir).filter((f) => f.endsWith('.woff2')).map((f) => ({ file: path.join(dir, f), font: fontkit.create(fs.readFileSync(path.join(dir, f))) }));
  }
  return fontCache[fam];
}
function advance(fam, ch) {
  const cp = ch.codePointAt(0);
  for (const { font } of fontsFor(fam)) {
    if (font.hasGlyphForCodePoint(cp)) return font.glyphForCodePoint(cp).advanceWidth / font.unitsPerEm;
  }
  return 0.55; // fallback glyph
}
const plain = (s) => s.replace(/[\^_]\{([^}]*)\}/g, '$1');
export function measure(text, size, fam = 5) {
  const lines = text.split('\n');
  let w = 0;
  for (const line of lines) {
    // sub/superscripts are drawn at 70% size
    let lw = 0;
    const parts = line.split(/([\^_]\{[^}]*\})/);
    for (const part of parts) {
      const m = part.match(/^[\^_]\{([^}]*)\}$/);
      const s = m ? m[1] : part;
      const k = m ? 0.7 : 1;
      for (const ch of s) lw += advance(fam, ch) * size * k;
    }
    w = Math.max(w, lw);
  }
  return { width: w, height: lines.length * size * 1.25 };
}
export function fontFaces() {
  // @font-face rules with unicode-range per subset, so the browser loads only what it needs.
  const rules = [];
  const files = [];
  for (const fam of [5, 8]) {
    for (const { file, font } of fontsFor(fam)) {
      const cps = [...font.characterSet].sort((a, b) => a - b);
      const ranges = [];
      for (const cp of cps) {
        const last = ranges[ranges.length - 1];
        if (last && cp === last[1] + 1) last[1] = cp;
        else ranges.push([cp, cp]);
      }
      const ur = ranges.map(([a, b]) => (a === b ? `U+${a.toString(16)}` : `U+${a.toString(16)}-${b.toString(16)}`)).join(',');
      const base = path.basename(file);
      files.push(file);
      rules.push(`@font-face{font-family:"${FAMILIES[fam].name}";src:url(fonts/${base}) format("woff2");unicode-range:${ur};font-display:swap}`);
    }
  }
  return { css: rules.join('\n'), files };
}
function verticalOffset(fam, size) {
  const f = fontsFor(fam).reduce((a, b) => (a.font.characterSet.length > b.font.characterSet.length ? a : b)).font;
  const em = size / f.unitsPerEm;
  const lh = size * 1.25;
  const lineGap = lh - em * f.ascent + em * f.descent;
  return em * f.ascent + lineGap / 2;
}

// ---------------------------------------------------------------- scene builder

let uid = 0;
const nextId = () => `el${(++uid).toString(36)}`;
function hashSeed(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return Math.abs(h) % 2 ** 31;
}

export const TEXT_BOOST = 1.15;
/** The size text is actually drawn at: small handwriting boosted, with a floor (see Scene.text). */
export const effSize = (raw, fam = 5) => Math.round(Math.max(raw <= 24 ? raw * TEXT_BOOST : raw, fam === 8 ? 16 : 19));

export class Scene {
  constructor(name) {
    this.name = name;
    this.elements = [];
    this.panels = {};
    this.panelInfo = {};
    this.n = 0;
  }

  _base(type, x, y, w, h, o = {}) {
    const el = {
      id: nextId(), type, x, y, width: w, height: h, angle: o.angle ?? 0,
      strokeColor: o.stroke ?? C.ink, backgroundColor: o.fill ?? 'transparent',
      fillStyle: o.fillStyle ?? 'solid', strokeWidth: o.strokeWidth ?? 2,
      strokeStyle: o.strokeStyle ?? 'solid', roughness: o.roughness ?? 1, opacity: o.opacity ?? 100,
      groupIds: [], frameId: null, roundness: o.round === false ? null : { type: 3 },
      seed: o.seed ?? hashSeed(`${this.name}:${this.n++}`), version: 1, versionNonce: 0,
      isDeleted: false, boundElements: null, updated: 1, link: null, locked: false,
    };
    if (o.data) el.customData = o.data;
    if (o.anim) el.customData = { ...(el.customData || {}), anim: o.anim };
    this.elements.push(el);
    return el;
  }

  rect(x, y, w, h, o = {}) { return this._base('rectangle', x, y, w, h, o); }
  ellipse(x, y, w, h, o = {}) { return this._base('ellipse', x, y, w, h, { round: false, ...o }); }

  line(points, o = {}) {
    const [x0, y0] = points[0];
    const rel = points.map(([x, y]) => [x - x0, y - y0]);
    const xs = rel.map((p) => p[0]), ys = rel.map((p) => p[1]);
    const el = this._base('line', x0, y0, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), { round: o.curved ? { type: 2 } : false, ...o });
    if (o.curved) el.roundness = { type: 2 };
    Object.assign(el, { points: rel, lastCommittedPoint: null, startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: null, polygon: !!o.polygon });
    return el;
  }

  arrow(points, o = {}) {
    const el = this.line(points, o);
    el.type = 'arrow';
    el.endArrowhead = o.head ?? 'arrow';
    el.startArrowhead = o.startHead ?? null;
    el.elbowed = false;
    return el;
  }

  text(x, y, str, o = {}) {
    // Legibility: the camera shows a 1240-unit panel at ~760px, so small handwriting gets a boost (and a floor).
    const size = effSize(o.size ?? 20, o.font ?? 5);
    const fam = o.font ?? 5;
    const { width, height } = measure(str, size, fam);
    let tx = x;
    if (o.align === 'center') tx = x - width / 2;
    if (o.align === 'right') tx = x - width;
    let ty = y;
    if (o.valign === 'middle') ty = y - height / 2;
    if (o.shape) {
      // a yellow sticky-note tag behind a tensor shape (PLAN.md §3: "yellow shape tags")
      this.rect(tx - 8, ty - 3, width + 16, height + 6, { fill: C.yellow, stroke: '#e0b400', strokeWidth: 1.2, roughness: 0.7 });
    }
    const el = this._base('text', tx, ty, width, height, { round: false, ...o, fill: 'transparent' });
    Object.assign(el, {
      text: str, originalText: str, fontSize: size, fontFamily: fam,
      textAlign: o.align ?? 'left', verticalAlign: 'top', containerId: null, autoResize: true, lineHeight: 1.25,
    });
    return el;
  }

  // ---- higher-level pieces (the genie / kuant vocabulary)

  /** A step panel: hand-drawn rounded frame, pink title tag, optional red question. */
  panel(id, x, y, w, h, o = {}) {
    this.rect(x, y, w, h, { fill: C.white, strokeWidth: 2.5, roughness: 1.2, ...o.frame });
    if (o.title) this.tag(x + 26, y + 24, o.title, { size: 28, fill: o.tagFill ?? C.pink });
    if (o.question) {
      const tw = o.title ? measure(o.title, effSize(28)).width + 60 : 0;
      this.text(x + 26 + tw + 28, y + 30, o.question, { size: 30, stroke: C.red });
    }
    this.panels[id] = [x, y, w, h];
    this.panelInfo[id] = { title: o.title ?? '', question: o.question ?? '' };
    return [x, y, w, h];
  }

  /**
   * Shrink every panel frame to its content (no empty bands at the bottom or right), then re-pack the
   * panels down the column with an even gap. Narrower panels also zoom in further when the camera fits them.
   */
  compact({ pad = 44, gap = 90, minW = 640 } = {}) {
    const box = (el) => {
      if (el.points) {
        const xs = el.points.map((p) => el.x + p[0]), ys = el.points.map((p) => el.y + p[1]);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      }
      return [el.x, el.y, el.x + el.width, el.y + el.height];
    };
    const ids = Object.keys(this.panels).sort((a, b) => this.panels[a][1] - this.panels[b][1] || this.panels[a][0] - this.panels[b][0]);
    const owner = new Map();
    for (const el of this.elements) {
      const [x0, y0, x1, y1] = box(el), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const id = ids.find((k) => { const [x, y, w, h] = this.panels[k]; return cx >= x && cx <= x + w && cy >= y && cy <= y + h; });
      if (id) owner.set(el, id);
    }
    let cursor = null;
    for (const id of ids) {
      const [x, y, w, h] = this.panels[id];
      const mine = this.elements.filter((el) => owner.get(el) === id);
      const frame = mine.find((el) => el.type === 'rectangle' && el.x === x && el.y === y && el.width === w && el.height === h);
      let r = x, b = y;
      for (const el of mine) if (el !== frame) { const bb = box(el); r = Math.max(r, bb[2]); b = Math.max(b, bb[3]); }
      const nw = Math.min(w, Math.max(minW, r - x + pad)), nh = Math.min(h, b - y + pad);
      const ny = cursor === null ? y : cursor;
      const dy = ny - y;
      for (const el of mine) el.y += dy;
      if (frame) { frame.width = nw; frame.height = nh; }
      this.panels[id] = [x, ny, nw, nh];
      cursor = ny + nh + gap;
    }
    return this;
  }

  /** Filled rounded label, e.g. the pink "1. Input preparation" tag. */
  tag(x, y, str, o = {}) {
    const size = o.size ?? 22;
    const { width, height } = measure(str, effSize(size, o.font ?? 5), o.font ?? 5);
    const px = o.padX ?? 22, py = o.padY ?? 10;
    this.rect(x, y, width + 2 * px, height + 2 * py, { fill: o.fill ?? C.pink, strokeWidth: 2, roughness: 0.8, round: o.round, stroke: o.stroke });
    this.text(x + px, y + py, str, { size, font: o.font, stroke: o.color });
    return [x, y, width + 2 * px, height + 2 * py];
  }

  /** One row of small skewed cells, like a token sequence in perspective. */
  row(x, y, o = {}) {
    const n = o.n ?? 8, s = o.size ?? 16, gap = o.gap ?? 3;
    const dx = Math.cos(o.tilt ?? -0.42) * (s + gap), dy = Math.sin(o.tilt ?? -0.42) * (s + gap);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const cx = x + i * dx, cy = y + i * dy;
      const k = o.sizes ? o.sizes[i] : 1;
      this.rect(cx - (s * k) / 2, cy - (s * k) / 2, s * k, s * k, {
        fill: o.fills ? o.fills[i] : o.fill ?? C.yellow, strokeWidth: 1.2, roughness: 0.6,
        angle: o.tilt ?? -0.42, stroke: o.stroke ?? C.ink, roundness: { type: 3 },
      });
      pts.push([cx, cy]);
    }
    if (o.dots !== false) {
      const ex = x + (n + 0.6) * dx, ey = y + (n + 0.6) * dy;
      this.text(ex - 8, ey - 14, '…', { size: 20 });
      const lx = x + (n + 2) * dx, ly = y + (n + 2) * dy;
      this.rect(lx - s / 2, ly - s / 2, s, s, { fill: o.fill ?? C.yellow, strokeWidth: 1.2, roughness: 0.6, angle: o.tilt ?? -0.42 });
      pts.push([lx, ly]);
    }
    return pts;
  }

  /** Several rows stacked (yellow / blue / pink / purple), e.g. a [B, T, d] tensor. */
  stack(x, y, o = {}) {
    const fills = o.fills ?? [C.yellow, C.blue, C.pink, C.purple];
    const rows = o.rows ?? fills.length;
    const sz = o.size ?? 16;
    const step = o.step ?? [-sz * 0.95, sz * 1.5];
    for (let r = 0; r < rows; r++) {
      this.row(x + r * step[0], y + r * step[1], { ...o, fill: fills[r % fills.length], fills: o.rowFills?.[r] });
    }
  }

  /** Flat grid of cells (a matrix). values: optional 2-D array of fills. */
  grid(x, y, rows, cols, o = {}) {
    const s = o.size ?? 18, gap = o.gap ?? 2;
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++)
        this.rect(x + j * (s + gap), y + i * (s + gap), s, s, {
          fill: o.fills ? o.fills(i, j) : o.fill ?? C.purple, strokeWidth: o.strokeWidth ?? 1, roughness: 0.5,
          round: false, stroke: o.stroke ?? C.ink, opacity: o.opacityFn ? o.opacityFn(i, j) : 100, anim: o.anim,
        });
    return [x, y, cols * (s + gap) - gap, rows * (s + gap) - gap];
  }

  /** A column vector or row vector of cells. */
  vec(x, y, n, o = {}) {
    return o.horizontal ? this.grid(x, y, 1, n, o) : this.grid(x, y, n, 1, o);
  }

  /** Big filled block arrow (the genie "→"). */
  fatArrow(x1, y1, x2, y2, o = {}) {
    const t = o.thick ?? 14, hw = o.head ?? 28, hl = o.headLen ?? 30;
    const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L, nx = -uy, ny = ux;
    const bx = x2 - ux * hl, by = y2 - uy * hl;
    const P = (px, py) => [px, py];
    const pts = [
      P(x1 + nx * t / 2, y1 + ny * t / 2), P(bx + nx * t / 2, by + ny * t / 2), P(bx + nx * hw / 2, by + ny * hw / 2),
      P(x2, y2), P(bx - nx * hw / 2, by - ny * hw / 2), P(bx - nx * t / 2, by - ny * t / 2), P(x1 - nx * t / 2, y1 - ny * t / 2),
      P(x1 + nx * t / 2, y1 + ny * t / 2),
    ];
    this.line(pts, { fill: o.fill ?? C.ink, stroke: o.fill ?? C.ink, polygon: true, roughness: 0.7, strokeWidth: 1.5 });
    if (o.label) {
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      this.text(mx, my - (o.labelSize ?? 22) * 1.25 - 16, o.label, { size: o.labelSize ?? 22, align: 'center', stroke: o.labelColor });
    }
  }

  /** A soft lavender sub-panel for math (genie). */
  mathBox(x, y, w, h, o = {}) {
    return this.rect(x, y, w, h, { fill: o.fill ?? C.lavender, stroke: o.stroke ?? C.ink, strokeWidth: 1.5, roughness: 0.8 });
  }

  /** Lines of text, each optionally coloured: [[str, opts], ...] or strings. */
  lines(x, y, items, o = {}) {
    let cy = y;
    for (const it of items) {
      const [str, lo] = Array.isArray(it) ? it : [it, {}];
      const size = lo.size ?? o.size ?? 22;
      if (str) this.text(x + (lo.indent ?? 0), cy, str, { size, ...o, ...lo });
      cy += effSize(size, lo.font ?? o.font ?? 5) * 1.25 * (lo.gap ?? o.gap ?? 1.15);
    }
    return cy;
  }

  /** A code snippet in Comic Shanns, on a faint box. */
  code(x, y, src, o = {}) {
    const size = o.size ?? 17;
    const { width, height } = measure(src, effSize(size, 8), 8);
    this.rect(x, y, width + 36, height + 26, { fill: o.fill ?? '#f8f9fa', stroke: C.ink, strokeWidth: 1.5, roughness: 0.6 });
    this.text(x + 18, y + 13, src, { size, font: 8, stroke: o.color ?? C.ink });
    return [x, y, width + 36, height + 26];
  }

  /** Red underline-bracket pointing at something, with a red note. */
  bracket(x1, x2, y, note, o = {}) {
    const h = o.h ?? 10;
    this.line([[x1, y + h], [x1, y], [x2, y], [x2, y + h]], { stroke: o.stroke ?? C.red, strokeWidth: o.width ?? 2.5, roughness: 1 });
    if (note) this.text(o.noteX ?? x2 + 14, o.noteY ?? y - 24, note, { size: o.size ?? 22, stroke: C.red });
  }

  toExcalidraw() {
    const els = this.elements.map((e) => (e.type === 'text' ? { ...e, text: plain(e.text), originalText: plain(e.text) } : e));
    return { type: 'excalidraw', version: 2, source: 'heretic-from-scratch', elements: els, appState: { viewBackgroundColor: '#ffffff', gridSize: null }, files: {} };
  }
}

// ---------------------------------------------------------------- renderer (rough.js -> SVG)

const gen = rough.generator();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function adjustRoughness(el) {
  const maxS = Math.max(el.width, el.height), minS = Math.min(el.width, el.height);
  if ((minS >= 20 && maxS >= 50) || !el.roughness || el.type === 'line' || el.type === 'arrow') return el.roughness;
  return Math.min(el.roughness / (maxS < 10 ? 3 : 2), 2.5);
}

function roughOpts(el) {
  const o = {
    seed: el.seed, strokeWidth: el.strokeWidth, roughness: adjustRoughness(el), stroke: el.strokeColor,
    fillWeight: el.strokeWidth / 2, hachureGap: el.strokeWidth * 4, disableMultiStroke: el.strokeStyle !== 'solid',
    preserveVertices: el.roughness < 2,
  };
  if (el.backgroundColor !== 'transparent') {
    o.fill = el.backgroundColor;
    o.fillStyle = el.fillStyle;
  }
  return o;
}

function drawablePaths(d, el) {
  const dash = el.strokeStyle === 'dashed' ? ` stroke-dasharray="${8} ${8 + el.strokeWidth}"` : el.strokeStyle === 'dotted' ? ` stroke-dasharray="1.5 ${6 + el.strokeWidth}"` : '';
  return gen.toPaths(d).map((p) => `<path d="${p.d}" fill="${p.fill ?? 'none'}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}"${p.stroke !== 'none' ? dash : ''} stroke-linecap="round" stroke-linejoin="round"/>`).join('');
}

function renderText(el) {
  const fam = FAMILIES[el.fontFamily].name;
  const size = el.fontSize;
  const lh = size * 1.25;
  const off = verticalOffset(el.fontFamily, size);
  const lines = el.text.split('\n');
  let out = '';
  lines.forEach((line, i) => {
    const y = el.y + i * lh + off;
    const parts = line.split(/([\^_]\{[^}]*\})/).filter(Boolean);
    let spans = '';
    let pending = 0; // baseline shift still to undo before the next normal run
    for (const part of parts) {
      const m = part.match(/^([\^_])\{([^}]*)\}$/);
      if (m) {
        const dy = (m[1] === '^' ? -0.38 : 0.22) * size;
        spans += `<tspan dy="${(dy - pending).toFixed(1)}" font-size="${(size * 0.7).toFixed(1)}">${esc(m[2])}</tspan>`;
        pending = dy;
      } else {
        spans += `<tspan${pending ? ` dy="${(-pending).toFixed(1)}"` : ''}>${esc(part)}</tspan>`;
        pending = 0;
      }
    }
    out += `<text x="${el.x.toFixed(1)}" y="${y.toFixed(1)}" font-family="${fam}, Excalifont, sans-serif" font-size="${size}" fill="${el.strokeColor}" xml:space="preserve">${spans}</text>`;
  });
  return out;
}

function roundedRectPath(w, h) {
  const r = Math.min(w, h) <= 128 ? Math.min(w, h) * 0.25 : 32;
  return `M ${r} 0 L ${w - r} 0 Q ${w} 0, ${w} ${r} L ${w} ${h - r} Q ${w} ${h}, ${w - r} ${h} L ${r} ${h} Q 0 ${h}, 0 ${h - r} L 0 ${r} Q 0 0, ${r} 0`;
}

function arrowheadPaths(el) {
  const pts = el.points;
  const [x2, y2] = pts[pts.length - 1], [x1, y1] = pts[pts.length - 2];
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const segLen = Math.hypot(x2 - x1, y2 - y1);
  const size = Math.min(el.head ?? 18 + el.strokeWidth * 2, segLen * 0.6);
  const spread = el.endArrowhead === 'triangle' ? 0.45 : 0.5;
  const a = [x2 - size * Math.cos(ang - spread), y2 - size * Math.sin(ang - spread)];
  const b = [x2 - size * Math.cos(ang + spread), y2 - size * Math.sin(ang + spread)];
  const o = { ...roughOpts(el), fill: undefined };
  if (el.endArrowhead === 'triangle') return drawablePaths(gen.polygon([a, [x2, y2], b], { ...o, fill: el.strokeColor, fillStyle: 'solid' }), el);
  return drawablePaths(gen.line(a[0], a[1], x2, y2, o), el) + drawablePaths(gen.line(b[0], b[1], x2, y2, { ...o, seed: o.seed + 1 }), el);
}

// SMIL animation for an element, from customData.anim. SMIL (unlike CSS) also runs inside
// the <use> copies the page makes for the dim-and-lift camera.
function smil(el) {
  const a = el.customData?.anim;
  if (!a) return '';
  const dur = a.dur ?? 2.4, begin = a.begin ?? 0;
  if (a.type === 'pulse') return `<animate attributeName="opacity" values="${a.from ?? 1};${a.to ?? 0.25};${a.from ?? 1}" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/>`;
  if (a.type === 'move') {
    const kt = a.hold ? ` keyTimes="0;${a.hold};1"` : '';
    const vals = a.hold ? `0 0;${a.dx} ${a.dy};${a.dx} ${a.dy}` : `0 0;${a.dx} ${a.dy}`;
    const op = a.fade ? `<animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.85;1" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/>` : '';
    return `<animateTransform attributeName="transform" type="translate" additive="sum" values="${vals}"${kt} dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/>${op}`;
  }
  if (a.type === 'slide') return `<animateTransform attributeName="transform" type="translate" additive="sum" values="${a.dx} ${a.dy};0 0;0 0" keyTimes="0;0.35;1" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;1" keyTimes="0;0.35;1" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/>`;
  return '';
}

export function renderSVG(scene, pad = 40) {
  let body = '';
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x, y, w, h) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h); };
  for (const el of scene.elements) {
    let inner = '';
    const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
    if (el.type === 'rectangle') {
      const d = el.roundness ? gen.path(roundedRectPath(el.width, el.height), roughOpts(el)) : gen.rectangle(0, 0, el.width, el.height, roughOpts(el));
      inner = drawablePaths(d, el);
    } else if (el.type === 'ellipse') {
      inner = drawablePaths(gen.ellipse(el.width / 2, el.height / 2, el.width, el.height, { ...roughOpts(el), curveFitting: 1 }), el);
    } else if (el.type === 'line' || el.type === 'arrow') {
      const o = roughOpts(el);
      const d = el.polygon ? gen.polygon(el.points, o) : el.roundness && el.points.length > 2 ? gen.curve(el.points, o) : gen.linearPath(el.points, o);
      inner = drawablePaths(d, el);
      if (el.type === 'arrow' && el.endArrowhead) inner += arrowheadPaths(el);
    } else if (el.type === 'text') {
      body += `<g opacity="${el.opacity / 100}">${renderText(el)}${smil(el)}</g>`;
      grow(el.x, el.y, el.width, el.height);
      continue;
    }
    const tx = el.type === 'line' || el.type === 'arrow' ? `translate(${el.x.toFixed(1)} ${el.y.toFixed(1)})` : `translate(${el.x.toFixed(1)} ${el.y.toFixed(1)})`;
    const rot = el.angle ? ` rotate(${((el.angle * 180) / Math.PI).toFixed(2)} ${(el.width / 2).toFixed(1)} ${(el.height / 2).toFixed(1)})` : '';
    body += `<g transform="${tx}${rot}"${el.opacity !== 100 ? ` opacity="${el.opacity / 100}"` : ''}>${inner}${smil(el)}</g>`;
    if (el.type === 'line' || el.type === 'arrow') {
      for (const [px, py] of el.points) grow(el.x + px, el.y + py, 0, 0);
    } else grow(el.x, el.y, el.width, el.height);
    void cx; void cy;
  }
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  const w = maxX - minX, h = maxY - minY;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(0)} ${minY.toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}">${body}</svg>`;
  return { svg, viewBox: [minX, minY, w, h], panels: scene.panels, info: scene.panelInfo };
}

// ---------------------------------------------------------------- FactorioGPT: standalone panel export
/** @font-face rules with the font subsets inlined (base64), only for the codepoints a drawing uses. */
export function embeddedFontCSS(texts) {
  const rules = [];
  for (const fam of [5, 8]) {
    const used = new Set();
    for (const { str, fam: f } of texts) if (f === fam) for (const ch of str) used.add(ch.codePointAt(0));
    if (!used.size) continue;
    for (const { file, font } of fontsFor(fam)) {
      const cps = font.characterSet.filter((cp) => used.has(cp));
      if (!cps.length) continue;
      const b64 = fs.readFileSync(file).toString('base64');
      const ur = cps.sort((a, b) => a - b).map((cp) => `U+${cp.toString(16)}`).join(',');
      rules.push(`@font-face{font-family:"${FAMILIES[fam].name}";src:url(data:font/woff2;base64,${b64}) format("woff2");unicode-range:${ur}}`);
    }
  }
  return rules.join('');
}
