// Wires, combinator displays and alt-mode arrows as vectors, over the game imagery, so they stay sharp at any zoom
// (the entities themselves stay the game's 64 px art). Data: assets/app/vec (harness/vectors.py): one file per
// 64 x 64-tile chunk, loaded when the view comes near it. Everything is in game tiles.
//   wires   [type (0 copper, 1 red, 2 green), ax, ay, cx, cy, bx, by, width]: a quadratic curve; its ends from the
//           world's connections and the game's attachment points, its sag fitted to the render
//   displays [x, y, direction 0-3, symbol]: a combinator; its symbol's face and LED grid from the game's display sheet
//   panels  [x, y, icon]: a display panel and the icon it showed in the render, traced from the game's icon files
const BASE = 'assets/app/vec/';
const TYPES = ['copper', 'red', 'green'];
let index = null, indexP = null;
const chunks = new Map();

export function vecIndex() {
  indexP ??= fetch(BASE + 'index.json').then((r) => r.ok ? r.json() : Promise.reject(r.status)).then((d) => {
    index = d; index.have = new Set(d.chunks.map(([i, j]) => i + '_' + j));
    for (const ic of d.icons || []) { ic.bgP = new Path2D(ic.bgd); ic.fgP = new Path2D(ic.fgd); }   // outlines, 512 units across, y up
    return d;
  });
  return indexP;
}

// one chunk -> its paths, built once: per wire colour and width (a handful of widths), faces, LEDs by colour, arrows
function build(d) {
  const W = {}, faces = {}, unlit = new Path2D(), lit = {}, glow = {}, arrows = new Path2D(), icons = {};
  for (const [t, ax, ay, cx, cy, bx, by, w] of d.w) {
    const k = TYPES[t] + '|' + (Math.round(w * 200) / 200).toFixed(3);
    const p = W[k] ??= new Path2D(); p.moveTo(ax, ay); p.quadraticCurveTo(cx, cy, bx, by);
  }
  const A = index.arrow, S = index.symbols;
  for (const [x, y, dir, s] of d.d) {
    // the two arrows: one behind (input), one ahead (output), pointing the way the combinator faces
    const fx = [0, 1, 0, -1][dir], fy = [-1, 0, 1, 0][dir];
    for (const o of [A.back, A.ahead]) tri(arrows, x + fx * o, y + fy * o, dir);
    if (s < 0) continue;
    const sym = S[s], [sx, sy] = sym.shift[dir], ox = x + sx, oy = y + sy, [bx, by, bw, bh] = sym.box;
    (faces[sym.face] ??= new Path2D()).rect(ox + bx, oy + by, bw, bh);
    for (const [lx, ly, c] of sym.leds) {
      const r = sym.pitch * (c ? .45 : .3), p = c ? (lit[c] ??= new Path2D()) : unlit;
      p.moveTo(ox + lx + r, oy + ly); p.arc(ox + lx, oy + ly, r, 0, 6.2832);
      if (c) { const g = glow[c] ??= new Path2D(), R = sym.pitch * .66; g.moveTo(ox + lx + R, oy + ly); g.arc(ox + lx, oy + ly, R, 0, 6.2832); }
    }
  }
  // panels: the icon's square and glyph, placed and scaled from icon units (y up) into tiles
  const I = index.icon;
  for (const [x, y, n] of d.p || []) {
    const ic = index.icons[n], s = I.size / I.units, m = new DOMMatrix([s, 0, 0, -s, x + I.dx - I.size / 2, y + I.dy + I.size / 2]);
    (icons[ic.bg] ??= new Path2D()).addPath(ic.bgP, m); (icons['fg' + ic.fg] ??= new Path2D()).addPath(ic.fgP, m);
  }
  return { W, faces, unlit, lit, glow, arrows, icons, n: d.w.length };
}
// the arrow's shape (index.arrow.path: apex up), turned to face direction dir
function tri(p, x, y, dir) {
  const pts = [[0, -.137], [.243, .091], [-.243, .091]], c = [1, 0, -1, 0][dir], s = [0, 1, 0, -1][dir];
  pts.forEach(([u, v], i) => { const X = x + u * c - v * s, Y = y + u * s + v * c; i ? p.lineTo(X, Y) : p.moveTo(X, Y); }); p.closePath();
}

function chunk(i, j, kick) {
  const key = i + '_' + j; let c = chunks.get(key);
  if (!c) {
    if (!index.have.has(key)) return null;
    c = { ok: false }; chunks.set(key, c);
    fetch(`${BASE}c_${key}.json`).then((r) => r.json()).then((d) => { Object.assign(c, build(d), { ok: true }); kick?.(); }).catch(() => {});
  }
  c.used = performance.now();
  return c.ok ? c : null;
}

// draw over a view: ctx already maps game tiles to the canvas; view: [x0, y0, x1, y1] in tiles; ppd: device px per tile.
// opts.wires (0-1): how strongly to draw wires; opts.detail (0-1): displays and arrows; opts.clip: [x, y, w, h][] to keep to;
// opts.copper (0-1): the power cables' strength (a view that is not about wiring dims them, so they don't cross its subject)
export function drawVectors(ctx, view, ppd, kick, opts = {}) {
  if (!index) { vecIndex().then(() => kick?.()).catch(() => {}); return; }
  const aw = opts.wires ?? 1, ad = opts.detail ?? 0;
  if (aw <= 0 && ad <= 0) return;
  const C = index.chunk, m = 34;   // a wire is at most 32 tiles long, and lives in the chunk of its middle
  const i0 = Math.floor((view[0] - m) / C), i1 = Math.floor((view[2] + m) / C), j0 = Math.floor((view[1] - m) / C), j1 = Math.floor((view[3] + m) / C);
  if ((i1 - i0 + 1) * (j1 - j0 + 1) > 40) return;   // too far out to matter
  const list = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = chunk(i, j, kick); if (c) list.push(c); }
  ctx.save();
  if (opts.clip?.length) { ctx.beginPath(); for (const r of opts.clip) ctx.rect(...r); ctx.clip(); }
  if (ad > 0 && ppd > 24) {   // displays and arrows: below this the game's own art is already sharp
    ctx.globalAlpha = ad;
    for (const c of list) for (const f in c.faces) { ctx.fillStyle = f; ctx.fill(c.faces[f]); }
    ctx.fillStyle = '#3a3a36'; for (const c of list) ctx.fill(c.unlit);
    ctx.globalAlpha = ad * .45; for (const c of list) for (const k in c.glow) { ctx.fillStyle = k; ctx.fill(c.glow[k]); }
    ctx.globalAlpha = ad; for (const c of list) for (const k in c.lit) { ctx.fillStyle = k; ctx.fill(c.lit[k]); }
    // (the arrows are translucent, as the game draws them: they sit back from the entities)
    ctx.globalAlpha = ad * (index.arrow.alpha ?? 1); ctx.lineJoin = 'round'; ctx.fillStyle = index.arrow.fill; ctx.strokeStyle = index.arrow.rim; ctx.lineWidth = index.arrow.rimw;
    for (const c of list) { ctx.stroke(c.arrows); ctx.fill(c.arrows); }
    ctx.globalAlpha = ad;
    for (const c of list) for (const k in c.icons) if (!k.startsWith('fg')) { ctx.fillStyle = k; ctx.fill(c.icons[k]); }
    for (const c of list) for (const k in c.icons) if (k.startsWith('fg')) { ctx.fillStyle = k.slice(2); ctx.fill(c.icons[k]); }
  }
  if (aw > 0) {
    // at middling zoom a wire is a pixel or two, and over entities the rendered one is still under it: thinner and without
    // its shadow there, so the view reads as the game does; full weight from 120 px per tile
    ctx.lineCap = 'round'; const L = index.look, f = Math.max(0, Math.min(1, (ppd - 72) / 48)), ws = .75 + .25 * f, cu = opts.copper ?? 1;
    for (const c of list) for (const k in c.W) {
      const [t, w] = k.split('|'); const p = c.W[k], a = aw * (t === 'copper' ? cu : 1);
      if (f > 0) { ctx.globalAlpha = a * f; ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.lineWidth = +w + .006; ctx.stroke(p); }
      ctx.globalAlpha = a; ctx.strokeStyle = L[t]; ctx.lineWidth = +w * ws; ctx.stroke(p);
    }
  }
  ctx.restore();
  if (chunks.size > 60) [...chunks.entries()].sort((a, b) => a[1].used - b[1].used).slice(0, chunks.size - 40).forEach(([k]) => chunks.delete(k));
}

// the same, as SVG over a photo (the page's photo stops): every wire, display and arrow inside rect [x, y, w, h]
export async function vectorsSVG(rect, { copper = 1 } = {}) {
  await vecIndex();
  const NS = 'http://www.w3.org/2000/svg', el = (t, a = {}) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const [x, y, w, h] = rect, C = index.chunk, m = 34, sets = [];
  for (let j = Math.floor((y - m) / C); j <= Math.floor((y + h + m) / C); j++) for (let i = Math.floor((x - m) / C); i <= Math.floor((x + w + m) / C); i++) {
    if (index.have.has(i + '_' + j)) sets.push(fetch(`${BASE}c_${i}_${j}.json`).then((r) => r.json()));
  }
  const data = await Promise.all(sets), pad = 1;
  const inR = (px, py) => px > x - pad && px < x + w + pad && py > y - pad && py < y + h + pad;
  const svg = el('svg', { class: 'vec', viewBox: `${x} ${y} ${w} ${h}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  const fid = 'vglow' + Math.round(Math.random() * 1e9), f = el('filter', { id: fid, x: '-50%', y: '-50%', width: '200%', height: '200%' });
  f.append(el('feGaussianBlur', { stdDeviation: '.012' })); const defs = el('defs'); defs.append(f); svg.append(defs);
  const A = index.arrow, S = index.symbols;
  for (const d of data) for (const [cx0, cy0, dir, s] of d.d) {
    if (!inR(cx0, cy0)) continue;
    if (s >= 0) {
      const sym = S[s], [sx, sy] = sym.shift[dir], g = el('g', { transform: `translate(${cx0 + sx} ${cy0 + sy})` }), [bx, by, bw, bh] = sym.box;
      g.append(el('rect', { x: bx, y: by, width: bw, height: bh, rx: bh * .08, fill: sym.face }));
      const halo = el('g', { filter: `url(#${fid})`, opacity: '.55' }); g.append(halo);
      for (const [lx, ly, c] of sym.leds) {
        if (c) { halo.append(el('circle', { cx: lx, cy: ly, r: sym.pitch * .62, fill: c })); g.append(el('circle', { cx: lx, cy: ly, r: sym.pitch * .45, fill: c })); }
        else g.append(el('circle', { cx: lx, cy: ly, r: sym.pitch * .3, fill: '#3a3a36' }));
      }
      svg.append(g);
    }
    const fx = [0, 1, 0, -1][dir], fy = [-1, 0, 1, 0][dir];
    for (const o of [A.back, A.ahead]) svg.append(el('path', { d: A.path, transform: `translate(${cx0 + fx * o} ${cy0 + fy * o}) rotate(${dir * 90})`, fill: A.fill, stroke: A.rim, 'stroke-width': A.rimw, 'stroke-linejoin': 'round', opacity: A.alpha ?? 1 }));
  }
  const I = index.icon;
  for (const d of data) for (const [px, py, n] of d.p || []) {
    if (!inR(px, py)) continue;
    const ic = index.icons[n], s = I.size / I.units, g = el('g', { transform: `matrix(${s} 0 0 ${-s} ${px + I.dx - I.size / 2} ${py + I.dy + I.size / 2})` });
    g.append(el('path', { d: ic.bgd, fill: ic.bg }), el('path', { d: ic.fgd, fill: ic.fg })); svg.append(g);
  }
  for (const d of data) for (const [t, ax, ay, cx, cy, bx, by, wd] of d.w) {
    if (Math.max(ax, bx, cx) < x - pad || Math.min(ax, bx, cx) > x + w + pad || Math.max(ay, by, cy) < y - pad || Math.min(ay, by, cy) > y + h + pad) continue;   // (the curve stays inside its three points)
    const path = `M${ax} ${ay}Q${cx} ${cy} ${bx} ${by}`, op = t === 0 ? copper : 1;
    svg.append(el('path', { d: path, fill: 'none', stroke: 'rgba(0,0,0,.2)', 'stroke-width': wd + .006, 'stroke-linecap': 'round', opacity: op }));
    svg.append(el('path', { d: path, fill: 'none', stroke: index.look[TYPES[t]], 'stroke-width': wd, 'stroke-linecap': 'round', opacity: op }));
  }
  return svg;
}
