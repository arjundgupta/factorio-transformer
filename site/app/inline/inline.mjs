// The front page, in the inline format (index.html, built by build_inline.py). Two kinds of stretch alternate down the page:
//   reading: one column, scrolled freely. A module's drawing stays pinned over the passages about it and builds as
//     they scroll by (a run); the few drawings on their own play once they are properly in view (see "drawings");
//   the game: the page locks into a stage. The view is pinned to the window and each scroll moves one stop (the
//     camera flies there, as on the original page); the words for the stop are a caption that sits still beside it.
//     Past the last stop the page scrolls on.
// Drawings are the scroll scenes' own modules (app/scroll/scenes), each passage showing a stretch of their steps
// (data-from, data-to), keeping the earlier steps named in data-on.
// The side-by-side front page (index.html, built by build_side.py, laid out by app/side/side.css) runs on this same code:
// SIDE marks what it does differently (one push is one stop, stages only as tall as their pictures, single views that
// are not pinned, and runs whose drawing holds still beside their passages instead of over them).
// narrower than 900 px the page isn't laid out (inline.css shows a note instead): wait until the window is wide enough, then
// load the page afresh
{ const wide = matchMedia('(min-width:900px)'); if (!wide.matches) await new Promise(() => wide.addEventListener('change', (e) => { if (e.matches) location.reload(); })); }
import { VW, VH, K, ease, LAB } from '../scroll/kit.mjs';
import { initStage } from '../stage.mjs';
import { vectorsSVG } from '../vecdraw.mjs';
import { makeWorld } from '../scroll/scenes/worldcam.mjs';
import { loadLayout } from '../scroll/layout.mjs';

// the real-time screen's tokens: when each lands (s) and the panels it writes [row, column], read off the recording
// (4 rows of 16 panels, 960 x 568), for the ring on the newest one
const TOKENS = { chat_v3_realtime: { w: 1720, h: 1104, cw: 90, ch: 79, xs: [63,156,251,344,439,532,627,720,998,1093,1186,1281,1374,1469,1562,1657], ys: [36,319,603,886],
  ev: [[0.0,[[1,2],[1,3],[1,4]]],[4.8,[[1,5]]],[9.5,[[1,6],[1,7],[1,8],[1,9],[1,10]]],[14.3,[[1,11],[1,12],[1,13],[1,14],[1,15],[2,0],[2,1]]],[19.1,[[2,2],[2,3],[2,4],[2,5]]],[23.8,[[2,6],[2,7],[2,8]]],[28.6,[[2,9],[2,10],[2,11],[2,12],[2,13],[2,14]]],[33.4,[[2,15],[3,0],[3,1]]],[38.1,[[3,2],[3,3],[3,4],[3,5],[3,6],[3,7]]],[42.9,[[3,8]]],[47.7,[[3,9]]]] } };
const PACE = 1, GAP = .12, LEAD = .05, SPEED = 1.3, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SIDE = document.body.classList.contains('side');   // (SIDE: this is the side-by-side front page, index.html)
// Errors are for the console, never for the reader ("ResizeObserver loop…", which a phone turning sets off, is
// harmless and ignored). One while the page is still setting up may have stopped it: if it is not ready a few seconds
// later, the reader gets the plain text (window.fgDown, in the page's head: the stages' captions as paragraphs, and a
// short note); should it finish after all, the stages come back.
let downT = 0;
const fail = (e) => {
  if (e?.quiet || /ResizeObserver loop/.test(String(e?.message || e || ''))) return;
  console.error(e);
  if (!ready && !downT) downT = setTimeout(() => { if (!ready) window.fgDown?.(); }, 6000);
};
addEventListener('error', (e) => fail(e.error || e.message)); addEventListener('unhandledrejection', (e) => fail(e.reason));

// the page's data: without it there are no figures or stages, so the reader gets the text, with a note
const [meta, scenes] = await Promise.all(['assets/app/meta.json', 'assets/app/scenes.json'].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); })))
  .catch((err) => { console.error('the page data did not load:', err); window.fgDown?.(); throw Object.assign(new Error('page data unavailable'), { quiet: true }); });
const data = { ...meta, ...scenes }, figs = [], canvases = [], seqs = [], IM = {};
let camDirty = true, raf = 0, last = performance.now(), ready = false;
function kick() { if (!raf) raf = requestAnimationFrame(frame); }   // (declared up here: modules and images ask for a redraw while the page is still being set up)
const redraw = () => { for (const q of [...figs, ...seqs]) { q.dirty = true; q.gv = (q.gv || 0) + 1; } for (const c of canvases) c.dirty = true; camDirty = true; kick(); };   // (gv: the drawings' faint copies are stale too)
// Pictures for the canvases. The 1,280 px copy comes first; a bigger one only once the picture is drawn larger than
// the copy it has: the 2,400 px page copy (md/), then the full picture, then the 128 px-per-tile master (hd/), the last
// two only zoomed right in. A view that draws the wires as vectors (vec) gets the copies without rendered wires instead
// (vec/md/, vec/). Each big copy is decoded off the main thread (createImageBitmap) before it is first drawn, and gives
// its memory back once it has not been drawn for half a minute. need: device px per game tile wanted (0: the page copy)
const SHOT = { sm: 'sm/', md: 'md/', full: '', hd: 'hd/', vmd: 'vec/md/', vec: 'vec/' };
function pic(name, k) {
  const url = `assets/white/shots/${SHOT[k]}${name}.${k === 'sm' ? 'webp' : 'avif'}`, off = k !== 'sm' && !!window.createImageBitmap;
  const im = new Image(), p = { im, ok: false, bm: null, used: performance.now(), k };
  if (!off) im.src = url;
  // (a big copy: fetched and decoded off the main thread, createImageBitmap from the file; an <img> would decode on it)
  p.load = () => (off ? fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.blob(); }).then((b) => createImageBitmap(b)) : im.decode().then(() => im)).then((b) => {
    if (b !== im) { p.bm = b; b.naturalWidth = b.width; b.naturalHeight = b.height; }
    p.ok = true; redraw();
  }).catch(() => { p.bad = true; });
  p.load(); return p;
}
setInterval(() => {   // big copies not drawn for 30 s let their decoded pixels go (they decode again if they come back)
  const now = performance.now();
  for (const e of Object.values(IM)) for (const p of Object.values(e)) if (p?.bm && now - p.used > 30000) { p.bm.close(); p.bm = null; p.ok = false; p.reload = true; }
}, 10000);
function img(name, need = 0, vec = false) {
  const sd = data.shots?.[name]; if (sd?.have === false) return null;
  const e = IM[name] ||= { sm: pic(name, 'sm') }, now = performance.now(); e.sm.used = now;
  if (!e.sm.ok) return null;
  const rw = sd?.rect?.[2] || 1, ppt = (p) => (p.bm || p.im).naturalWidth / rw, V = !!(vec && sd?.vec);
  const chain = V ? [['vmd', sd.vmd], ['vec', true]] : [['md', sd?.md !== false], ['full', !!sd], ['hd', !!sd?.hd]];
  let best = e.sm.im, prev = e.sm, first = true;
  for (const [k, has] of chain) {
    if (!has) continue;
    // (the first copy without wires is needed whatever the zoom: the vectors are drawn over it; past that, a copy is
    // fetched only when the one below it is too coarse for this view; with no need given, the first above the 1,280 px)
    const want = (V && first) || (need ? need > ppt(prev) * 1.1 : first);
    first = false;
    if (!want) break;
    const p = e[k] ||= pic(name, k); p.used = now;
    if (p.reload) { p.reload = false; p.load(); }
    if (!p.ok) break;   // still on its way: the best so far stands in
    best = p.bm || p.im; best._sm = e.sm.im; best._vec = V ? 1 : 0; prev = p;
  }
  return best;
}
// a scene module asks for its pictures ahead, at start: they are fetched once one of its figures or stops comes
// within two screens of the window
function deferImg(vis) {
  const queue = new Set(); let near = false;
  const els = [...document.querySelectorAll(`[data-vis="${vis}"]`)];
  const io = new IntersectionObserver((es) => { if (!es.some((x) => x.isIntersecting)) return; near = true; io.disconnect(); for (const n of queue) img(n); }, { rootMargin: '200% 0px' });
  els.forEach((x) => io.observe(x));
  return (n, ...a) => (near ? img(n, ...a) : (queue.add(n), null));
}

// ---- the scene modules this page uses
const mods = {};
const modNames = [...new Set([...document.querySelectorAll('[data-vis]')].map((e) => e.dataset.vis))];
for (const [name, m] of await Promise.all(modNames.map((n) => import(`../scroll/scenes/${n}.mjs`).then((x) => [n, x.default], (err) => { fail(err); return [n, null]; })))) {
  if (!m) continue;
  try { mods[name] = m; m.init?.({ data, kick: redraw, img: name === 'worldcam' ? img : deferImg(name), panel: document.body }); } catch (err) { fail(err); }
}
const list = (s) => (s || '').split(',').filter(Boolean).map(Number);
const drawMod = (g, m, c, now, W, H, dpr) => {   // one module on one canvas: its own box fitted into W x H (or the whole canvas, for the map views)
  const a = (s) => c.a[s] || 0, S = { step: c.k, a, e: (s) => ease(a(s)), p: c.p || 0, t: now / 1000, W, H, dpr, data, img, kick: redraw, vk: 1 };
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); K.boost = 1; K.min = 0;
  if (!m.world) {
    const [b0, b1] = c.box, k = Math.min(W / VW, H / (b1 - b0)); S.vk = k;
    g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W - VW * k) / 2, dpr * ((H - (b1 - b0) * k) / 2 - b0 * k));
  }
  try { m.draw(g, S); } catch (err) { fail(err); }
};

// ---- drawings: the scene modules' own steps, drawn from real numbers, in two kinds of frame.
//   a run (.seq, made by build_inline.py): a module's consecutive figures and the passages that introduce them, as one
//     drawing. Its frame stays pinned while the passages scroll under it (beside them, on the side-by-side page's wide
//     layout), and the scroll position sets its state: a passage's steps start as it comes up past a reading line, one
//     after another at their own pace, and come down again when it goes back below the line. Moving on is the module's
//     own animation: what two passages share stays where it is, what the new one leaves off comes down first, then
//     what it adds plays. A stage, a chart or a widget between two passages makes the run several segments, each with
//     its own frame, sharing one state: after it the drawing comes back exactly as it was;
//   a figure (figure.fig): one drawing on its own (the rules), which plays once most of it is in view.
// A frame keeps one size (its run's tallest crop; the crop eases inside it), shows a faint grey copy of where the
// passage is going while it builds, and has under it the step's title, n / N, a progress line and a replay button.
// Canvases far from the window give their memory back, and are drawn again when they come near.
// canvas resolution follows the real zoom, pinch-zoom included (devicePixelRatio leaves pinch out), so every
// drawing and game view re-renders sharp when you zoom in; capped by canvas size so a huge zoom can't run out of memory
const zoomDpr = (W, H) => Math.max(1, Math.min((devicePixelRatio || 1) * (visualViewport?.scale || 1), 6, Math.sqrt(32e6 / Math.max(1, W * H))));
const MINPX = () => 12;   // the smallest a drawing's label renders, in CSS px (kit.mjs: K.min)
const mk = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
const clamp01 = (v) => Math.max(0, Math.min(1, v)), lerp = (a, b, t) => a + (b - a) * t;
// ---- beats (the rhythm of nathanyan.ca/pi0.7): a passage of a run, or a stop in the game, sits in a box taller than
// its words, and its words hold still at a line (CSS: position sticky) while the scroll goes through the box. How far
// the scroll has gone through it is the passage's progress, 0 to 1, and that alone sets the picture: nothing plays on
// a timer, nothing snaps, scrolling back undoes it. The picture beside the words holds still
// as well. The box's extra height: a passage gets room for each of its steps; a stop, for the camera's move and a rest
const RUN_LEN = (n) => 120 + 190 * n, STOP_LEN = () => Math.round(Math.max(300, svh() * .42));
const beatOf = (el) => { const b = mk('div', 'beat'); el.before(b); b.append(el); return b; };
const span = (x) => { const o = []; for (let i = x.from; i <= x.to; i++) o.push(i); return o; };
function stateOf(el, m) {   // a passage's (or a figure's) steps, crop and timing, from its attributes
  const d = el.dataset, from = +d.from || 0;
  return { el, from, to: d.to ? +d.to : from, box: d.box ? list(d.box) : m.box || [0, VH], durs: list(d.dur), start: +d.start || 0, on: d.on !== undefined ? new Set(list(d.on)) : null };
}
const durOf = (q, x, i) => (x.durs[i - x.from] || x.durs[x.durs.length - 1] || (q.m.steps[i]?.dur || .7) / PACE) / SPEED;
// how fast step i plays: its own pace (where a passage opens by clearing what was there, data-start, that takes a third of a second)
function rateOf(q, i) {
  const x = q.owner[i]; if (!x) return 3;
  const dur = durOf(q, x, i);
  return i === x.from && x.start ? (q.a[i] < x.start ? x.start / .33 : (1 - x.start) / dur) : 1 / dur;
}
// one frame of a drawing on its way to its targets; true while something moves. What is to go goes first, all of it
// at once and quickly (a third of a second); then what is to come plays, one step at a time and in order (faster when
// the reader has scrolled ahead of it)
function play(q, dt) {
  let down = false;
  for (let j = q.hi; j >= q.lo; j--) if (q.a[j] > q.tgt[j]) { q.a[j] = Math.max(q.tgt[j], q.a[j] - dt * 3); down = true; }
  if (down) { q.wait = GAP; return true; }
  let i = q.lo; while (i <= q.hi && q.a[i] >= q.tgt[i]) i++;
  if (i > q.hi) return false;
  if (q.wait > 0) { q.wait -= dt; return true; }
  let n = 0; for (let j = i; j <= q.hi; j++) if (q.a[j] < q.tgt[j]) n++;
  q.a[i] = Math.min(q.tgt[i], q.a[i] + dt * rateOf(q, i) * (1 + .75 * (n - 1)));
  if (q.a[i] >= q.tgt[i]) q.wait = n > 1 ? GAP : 0;
  return true;
}
// ---- where a run's step happens in the build: over the runs about one part of it, a strip with that part lit on a
// map of the whole build, and the ticks it settles on in the 287-tick step (assets/machine/layout: every entity's
// role, layer and settling tick, as the "Ask v3" machine and the clock use them). Per step: [layer, roles, which of
// the distinct ticks those roles settle on in that layer (first, last; none: all), what happens there, no tick].
// L: the figures' own layer (layer 3); -1: outside the layers (the words then name the part). Steps without an entry
// (the tokenizer's merges, which happen before the game) leave the map unlit
const L = 'L', CTX = {
  tokens: { 2: [-1, 'emb', null, 'Embedding · its input: one signal per token', 1], 4: [-1, 'emb', null, 'Embedding · its input: one signal per token', 1] },
  embed: { 0: [-1, 'emb', null, 'Embedding · its input', 1], 1: [-1, 'emb', null, 'Embedding · its input', 1],
    2: [-1, 'emb', null, 'Embedding · 288 neurons'], 3: [-1, 'emb', null, 'Embedding · 288 neurons'], 4: [-1, 'emb', null, 'Embedding · 288 neurons'] },
  attn: { 0: [L, 'norm', [0, 5], 'RMSNorm of x'], 1: [L, 'q k v qkv.shift', null, 'q, k, v'], 2: [L, 'q k v qkv.shift', null, 'q, k, v'],
    3: [L, 'kcell vcell', null, 'KV cache'], 4: [L, 'kvwrite', null, 'write pulse'], 5: [L, 'kcell vcell', null, 'KV cache'],
    6: [L, 'score', null, 'q · k, every row'], 7: [L, 'score', null, 'q · k, every row'], 8: [L, 'softmax', [1, 1], 'mask'],
    9: [L, 'softmax', [2, 2], 'select max'], 10: [L, 'softmax', [3, 4], 'shift'], 11: [L, 'exp', null, 'exp staircase'],
    12: [L, 'softmax', [5, 5], 'Z = Σ e'], 13: [L, 'softmax', [5, 6], 'Z, then ÷ Z'], 14: [L, 'wval', null, 'e × v, every row'],
    15: [L, 'softmax', [6, 6], '÷ Z'], 16: [L, 'softmax', [7, 7], 'the 8 heads onto one wire'] },
  mlp: { 0: [L, 'w1', null, 'up: 1,152 neurons'], 1: [L, 'w1.post', null, 'shift, then ReLU'], 2: [L, 'w2', null, 'down: 288 neurons'],
    3: [L, 'w2.post', null, 'shift, onto the residual wire'], 4: [L, 'norm', [6, 7], 'RMSNorm: x >> 4, Σ x²'], 5: [L, 'norm', [8, 8], 'RMSNorm: ÷ 288'],
    6: [L, 'norm', [9, 9], 'RMSNorm: 1/√ deciders'], 7: [L, 'norm', [10, 11], 'RMSNorm: × INV, then a shift'] },
  head: { 0: [-1, 'norm head', null, 'Output head · final RMSNorm, 768 neurons'], 1: [-1, 'head', null, 'Output head · 768 neurons'],
    2: [-1, 'head.post', [0, 1], 'Output head · scores made unique'], 3: [-1, 'head.post', [2, 2], 'Output head · select max'], 4: [-1, 'head.post', [3, 3], 'Output head · one-hot'] },
  detok: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, [-1, 'detok', null, 'Detokenizer']])),
};
// a frame: the canvas, the faint copy under it, and what goes under them. role="img", labelled with its steps' titles
function frameOf(q, el, host, box, states) {
  const s = { q, el, host, box, states, cv: mk('canvas'), gh: mk('canvas', 'fghost'), w: 0, h: 0, dpr: 1, vh: 0, near: false, gkey: '', gop: -1 };
  for (const c of [s.cv, s.gh]) c.width = c.height = 0;   // (no memory until it comes near: a new canvas has 300 x 150)
  s.g = s.cv.getContext('2d'); s.gg = s.gh.getContext('2d'); s.gh.setAttribute('aria-hidden', 'true');
  box.append(s.gh, s.cv);
  const steps = states.flatMap(span).filter((i) => q.m.steps[i]);
  s.cv.setAttribute('role', 'img');
  s.cv.setAttribute('aria-label', `Drawing, ${steps.length === 1 ? 'one step' : steps.length + ' steps'}: ${steps.map((i) => q.m.steps[i].t).join('; ')}.`);
  const bar = mk('div', 'fbar'), cap = mk('div', 'fcap');
  s.fill = mk('i'); s.n = mk('span', 'fcap-n'); s.re = mk('button', 'fcap-re'); s.say = mk('p', 'sr-only');
  s.re.type = 'button'; s.re.innerHTML = '<span aria-hidden="true">↻</span> Replay'; s.re.setAttribute('aria-label', 'Replay this passage’s steps');
  s.re.hidden = true;   // (scrolling back is the replay)
  s.say.setAttribute('aria-live', 'polite');
  bar.append(s.fill); cap.append(s.n, s.re);   // (the count only: a step's name is read out to screen readers, not shown) host.append(bar, cap, s.say);
  if (CTX[q.vis]) {   // the strip over a run about one part of the build
    const c = mk('div', 'seq-ctx'), cv = mk('canvas'), lab = mk('span'); cv.setAttribute('aria-hidden', 'true'); cv.width = cv.height = 0;
    c.append(cv, lab); host.prepend(c); s.ctx = { c, cv, lab, key: null }; el.classList.add('has-ctx');
  }
  return s;
}
// runs: their segments gathered by data-run
const runIx = new Map();
for (const el of document.querySelectorAll('.seq')) {
  const m = mods[el.dataset.vis]; if (!m) continue;
  const id = el.dataset.run || 'seq' + runIx.size;
  let q = runIx.get(id);
  if (!q) runIx.set(id, q = { run: true, m, vis: el.dataset.vis, segs: [], states: [], owner: [], a: new Float32Array(m.steps.length), tgt: new Float32Array(m.steps.length),
    J: -1, Jl: -2, Jon: -2, k: -1, c: 0, ct: 0, wait: 0, gv: 0, dirty: true, near: false, held: -1, force: -1 });
  const states = [...el.querySelectorAll('.seq-step')].map((st) => stateOf(st, m)), s = frameOf(q, el, el.querySelector('.seq-vis'), el.querySelector('.seqfig'), states);
  for (const x of states) x.beat = beatOf(x.el);
  s.txt = el.querySelector('.seq-txt');
  for (const x of states) { x.seg = s; q.states.push(x); }
  q.segs.push(s);
}
for (const q of runIx.values()) {
  const S = q.states;
  q.lo = Math.min(...S.map((x) => x.from)); q.hi = Math.max(...S.map((x) => x.to)); q.tall = Math.max(...S.map((x) => x.box[1] - x.box[0]));
  q.cov = S.flatMap(span);
  S.forEach((x, j) => {
    // what is on once a passage has played: its own steps, and what it keeps of the passage before (data-on: just
    // those; a passage that skips steps starts from nothing)
    const prev = S[j - 1], keep = x.on || (prev && x.from === prev.to + 1 ? prev.set : new Set());
    x.own = span(x); x.set = new Set([...keep, ...x.own]);
    for (const i of x.own) q.owner[i] = x;
    // the share of the passage's progress each of its steps takes (by their durations): built between 6% and 80%,
    // so the passage stands complete for its last fifth
    x.b = shares(q, x);
  });
  q.c = q.ct = (S[0].box[0] + S[0].box[1]) / 2;
  seqs.push(q);
}
function shares(q, x) {
  const d = x.own.map((i, n) => durOf(q, x, i) + (n === 0 && x.start ? .3 : 0)), tot = d.reduce((u, v) => u + v, 0) || 1; let c = 0;
  return d.map((v) => { const b0 = .02 + .68 * c / tot; c += v; return [b0, .02 + .68 * c / tot]; });
}
// figures: one drawing each, in a box of its crop's shape
for (const el of document.querySelectorAll('figure.fig')) {
  const m = mods[el.dataset.vis]; if (!m) continue;
  const x = stateOf(el, m), box = mk('div', 'fbox'), n = m.steps.length;
  box.style.setProperty('--ar', `${VW} / ${x.box[1] - x.box[0]}`); el.prepend(box);
  const f = { run: false, m, vis: el.dataset.vis, states: [x], owner: [], a: new Float32Array(n), tgt: new Float32Array(n), lo: x.from, hi: x.to, tall: x.box[1] - x.box[0],
    J: 0, k: -1, c: (x.box[0] + x.box[1]) / 2, wait: 0, gv: 0, dirty: true, near: false, started: false };
  f.ct = f.c; f.cov = x.own = span(x); x.set = new Set([...(x.on || []), ...x.own]); x.b = shares(f, x);
  for (const i of x.own) f.owner[i] = x;
  for (const i of x.on || []) f.a[i] = f.tgt[i] = 1;      // the earlier steps it starts from
  f.a[x.from] = f.tgt[x.from] = x.start;                  // (it skips the clearing its first step opens with: there is nothing before it)
  f.segs = [frameOf(f, el, el, box, [x])];
  figs.push(f);
}
// a figure on its own builds as it comes up into view, and is complete once most of it is (scrolling back undoes it)
function aimFig(f) {
  const H = innerHeight, s = f.segs[0], r = s.box.getBoundingClientRect(), x = f.states[0];
  reach(s, r); f.near = s.near;
  const p = reduced ? 1 : clamp01((H * .92 - r.top) / Math.max(1, Math.min(H * .5, r.height + H * .12)));
  const a = new Float32Array(f.a.length);
  for (const i of x.on || []) a[i] = 1;
  x.own.forEach((i, n) => { const [b0, b1] = x.b[n]; a[i] = clamp01((p - b0) / (b1 - b0)); });
  if (x.start) a[x.from] = Math.max(a[x.from], x.start);   // (it skips the clearing its first step opens with: there is nothing before it)
  set(f, a); f.J = 0;
}
// a run: the passage being read is the last whose box has come up to its line (the first of a segment starts as its
// drawing comes into view), and its progress sets every step: what it keeps of the passage before stays, what it does
// not keep goes as it starts, and its own steps build one after another
function aimRun(q) {
  const H = innerHeight, S = q.states; let nearAny = false;
  for (const s of q.segs) { s.r = s.el.getBoundingClientRect(); reach(s, s.r); nearAny = nearAny || s.near; }
  q.near = nearAny;
  let J = 0, p = 0;
  S.forEach((x, j) => {
    const T = x.T || 0, r = x.beat.getBoundingClientRect(), len = Math.max(1, r.height - x.el.offsetHeight), lead = !j || S[j - 1].seg !== x.seg ? Math.max(0, H - T) : 0;
    if (r.top <= T + lead) { J = j; p = clamp01((T + lead - r.top) / (len + lead)); }
  });
  if (reduced) p = 1;
  const x = S[J], prev = S[J - 1], a = new Float32Array(q.a.length);
  for (const i of x.set) a[i] = 1;
  x.own.forEach((i, n) => { const [b0, b1] = x.b[n]; a[i] = clamp01((p - b0) / (b1 - b0)); });
  if (prev && p < .06) for (const i of prev.set) if (!x.set.has(i)) a[i] = 1 - p / .06;
  set(q, a);
  // the crop eases from the passage before's to this one's as it starts
  const mid = (y) => (y.box[0] + y.box[1]) / 2, c = prev ? lerp(mid(prev), mid(x), ease(clamp01((p - .04) / .34))) : mid(x);
  if (Math.abs(c - q.c) > .01) { q.c = q.ct = c; q.dirty = true; }
  q.J = q.Jl = J;
  if (J !== q.Jon) { S.forEach((y, j) => y.el.classList.toggle('on', j === J)); q.Jon = J; }
}
function set(q, a) { for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - q.a[i]) > 1e-4) { q.a.set(a); q.tgt.set(a); q.dirty = true; return; } }
// a frame near the window has its canvases; one more than two windows away lets them go (their memory back)
function reach(s, r) {
  const H = innerHeight, was = s.near; s.near = r.bottom > -H * .3 && r.top < H * 1.3;
  if (s.near && !was) s.q.dirty = true;   // (drawn afresh as it comes near: the state may have moved on meanwhile)
  if (s.near && !s.w) alloc(s);
  else if (s.w && (r.bottom < -H * 2 || r.top > H * 3)) { for (const c of [s.cv, s.gh]) c.width = c.height = 0; s.w = 0; s.gkey = ''; }
}
function alloc(s) {
  const q = s.q, w = s.box.clientWidth; if (!w) return;
  s.w = w; s.h = q.tall * w / VW; s.dpr = zoomDpr(w, s.h);
  for (const c of [s.cv, s.gh]) { c.width = Math.round(w * s.dpr); c.height = Math.round(s.h * s.dpr); }
  s.gkey = ''; q.dirty = true;
}
// a frame's layout, on every resize (near or not: it decides where the passages are). Beside its passages (the
// side-by-side page, wide), the frame is held in the middle of the window, and the passages are padded so that the
// first reaches the reading line as the frame locks and the last has played before it lets go
function place1(s) {
  s.side = SIDE && s.q.run; s.vh = s.host.offsetHeight;
  if (s.ctx) { s.ctx.W = s.ctx.cv.clientWidth; s.ctx.H = s.ctx.cv.clientHeight; }
  if (!s.q.run) return;
  s.el.style.setProperty('--vish', s.vh + 'px');
  const H = innerHeight, top = Math.max(8, (H - s.vh) / 2);
  s.host.style.top = s.side ? top + 'px' : '';
  // the line its passages hold still at: level with the frame's top beside them, or just under the frame pinned above
  const mine = s.q.states.filter((x) => x.seg === s), last = mine[mine.length - 1];
  for (const x of mine) {
    const th = x.el.offsetHeight;
    x.T = Math.round(s.side ? Math.max(72, Math.min(top + (s.vh - th) / 2, H * .42)) : s.vh + 14);
    x.el.style.top = x.T + 'px';
    x.beat.style.height = th + (reduced ? 0 : RUN_LEN(x.own.length)) + 'px';
  }
  s.T = last ? last.T : 0;
  // (beside: the frame lets go as the last passage does)
  s.txt.style.paddingBottom = s.side && last ? Math.max(0, top + s.vh - last.T - last.el.offsetHeight) + 'px' : '';
}
function size(f) { for (const s of f.segs) { place1(s); if (s.w) alloc(s); } }
const seqSize = size;
// drawing: the module on one of a frame's canvases. The window onto the drawing is the frame's height, centred on the
// crop it is easing to; labels are kept from rendering smaller than MINPX
function paint(s, g, a, step, now) {
  const q = s.q, k = s.w / VW, A = (i) => a[i] || 0;
  g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0); g.clearRect(0, 0, s.w, s.h + 1);
  K.boost = 1; K.min = MINPX() / k;
  g.setTransform(s.dpr * k, 0, 0, s.dpr * k, 0, -s.dpr * k * (q.c - q.tall / 2));
  const main = g === s.g; if (main) { LAB.on = true; LAB.list = []; }
  try { q.m.draw(g, { step, a: A, e: (i) => ease(A(i)), p: 0, t: reduced ? 0 : now / 1000, W: s.w, H: s.h, dpr: s.dpr, data, img, kick: redraw, vk: k, seq: q.run }); } catch (err) { fail(err); }
  K.min = 0;
  if (!main) return;
  s.labs = LAB.list; LAB.on = false;
  if (q.focus) ring(g, s, q.focus);
}
// a word of the passage hovered: its labels in the drawing ringed and tinted (in canvas pixels, over the frame)
function ring(g, s, f) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (const l of s.labs) {
    if (!(f.labels.has(l.s) || (f.re && f.re.test(l.s))) || l.x1 < 0 || l.y1 < 0 || l.x0 > s.cv.width || l.y0 > s.cv.height) continue;
    const p = 4 * s.dpr, x = Math.min(l.x0, l.x1) - p, y = Math.min(l.y0, l.y1) - p, w = Math.abs(l.x1 - l.x0) + 2 * p, h = Math.abs(l.y1 - l.y0) + 2 * p;
    g.save(); g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 4 * s.dpr) : g.rect(x, y, w, h);
    g.fillStyle = f.hue; g.globalAlpha = .13; g.fill(); g.globalAlpha = 1; g.strokeStyle = f.hue; g.lineWidth = 2 * s.dpr; g.stroke(); g.restore();
  }
}
// The words of a run's passages linked to its drawing: every label the drawing shows once a passage has played (its
// name, a symbol, a short phrase; not numbers or operators) is marked where the passage's words use it, and hovering
// the word rings the label in the drawing. DRAW_ALIAS: words for a label that the passage uses instead of the label
const DRAW_ALIAS = { dot: { 'its own signal': /^y[₀-₉]+$/, 'one output wire': /^y$/, 'new vector': /^y$/, 'same input wire': /^x$/ },
  attn: { shift: [/^s − max \+ 2,048$|^MAX$|^>$|^40%$/i, '#2456a4'], staircase: [/deciders, one per step$|^eˣ$/, '#c2501d'], normalize: [/^Z = |^e ÷ Z$/, '#c2501d'] },
  detok: { 'table 1': /^rom 1$/i, 'table 2': /^rom 2$/i, 'table 8': /^rom 8$/i, 'ninth table': /^len$/i, 'one-hot': / = 1$/ } };
const DRAW_SKIP = { attn: new Set(['e']) };   // (labels whose words are not marked: "e" is everywhere in the softmax passage)
const STOPW = new Set(['the', 'a', 'an', 'of', 'one', 'and', 'to', 'in', 'on', 'for', 'is', 'its', 'it', 'each', 'every', 'at', 'by', 'with', 'free', 'row', 'rows', 'new', 'all', 'up', 'out', 'down', 'then', 'so', 'or', 'as', 'no', 'not', 'this', 'that', 'here', 'there', 'right', 'left']);
function drawnLabels(q, x) {
  const cv = document.createElement('canvas'); cv.width = VW; cv.height = 1600;
  const g = cv.getContext('2d'), a = new Float32Array(q.a.length); for (const i of x.set) a[i] = 1;
  LAB.on = true; LAB.list = []; K.boost = 1; K.min = 0;
  try { q.m.draw(g, { step: x.to, a: (i) => a[i] || 0, e: (i) => (a[i] ? 1 : 0), p: 0, t: 0, W: VW, H: 1600, dpr: 1, data, img, kick: () => {}, vk: 1, seq: q.run }); } catch { /* (a drawing that needs what is not loaded yet: no labels) */ }
  LAB.on = false; const out = LAB.list; LAB.list = []; return out;
}
const grey = (c) => { const m = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(c || ''); if (!m) return true; const [r, gg, b] = m.slice(1).map((h) => parseInt(h, 16)); return Math.max(r, gg, b) - Math.min(r, gg, b) < 24; };
const NO_LINK = new Set(['tokens', 'tokdd']);   // (runs whose words read better unmarked)
function linkRun(q) {
  if (q.linked) return; q.linked = true; if (NO_LINK.has(q.vis)) return;
  for (const x of q.states) {
    const labs = drawnLabels(q, x), terms = new Map();
    for (const l of labs) {
      const s0 = l.s.trim(); if (!s0 || s0.length > 48) continue;
      for (let p of [s0, ...s0.split(/[:;·]|,\s/)]) {
        p = p.trim().replace(/^(the|a|an)\s+/i, '').trim(); if (!p.includes('(')) p = p.replace(/[)\]]+$/, '').trim();
        if (!/[A-Za-z]/.test(p) && p !== '␣') continue;
        if (!p || /^[\d\s.,−\-+×÷=%/≈~…<>≫≪|·]+$/.test(p) || p.split(/\s+/).length > 3 || STOPW.has(p.toLowerCase()) || (p.includes('=') && p.length > 12)) continue;
        if (p.length === 1 && /[AI]/.test(p)) continue;
        const t = terms.get(p) || { labels: new Set(), hue: null }; t.labels.add(l.s); if (!grey(l.color) && !t.hue) t.hue = l.color; terms.set(p, t);
      }
    }
    for (const k of DRAW_SKIP[q.vis] || []) terms.delete(k);
    for (const [phrase, al] of Object.entries(DRAW_ALIAS[q.vis] || {})) {
      if (Array.isArray(al)) { terms.set(phrase, { labels: new Set(), re: al[0], hue: al[1] }); continue; }   // (rung on whatever matches as it is drawn)
      const ls = labs.filter((l) => al.test(l.s)).map((l) => l.s); if (ls.length) terms.set(phrase, { labels: new Set(ls), hue: labs.find((l) => al.test(l.s) && !grey(l.color))?.color || null, alias: true });
    }
    const T = [...terms].map(([p, t]) => {
      const short = p.length <= 2, body = p.split(/\s+/).map(esc).join('\\s+');
      return { re: new RegExp(`(?<![\\w₀-₉])${body}${short ? '' : 's?'}(?![\\w₀-₉])`, short ? 'g' : 'gi'), hue: t.hue || '#2456a4', d: { labels: t.labels, re: t.re, hue: t.hue || '#2456a4' } };
    });
    markTerms(x.el, T);
    x.el.addEventListener('pointerover', (e) => { const sp = e.target.closest?.('.pk'); if (!sp?._d) return; q.focus = sp._d; q.dirty = true; kick(); });
    x.el.addEventListener('pointerout', (e) => { if (!e.target.closest?.('.pk') || !q.focus) return; q.focus = null; q.dirty = true; kick(); });
  }
}
// where the passage is going, faint and grey under the drawing while it builds (so the frame is never an empty box)
function ghost(s, now) {
  const q = s.q, x = q.states[Math.max(0, q.J)], build = !reduced && x.own.some((i) => q.a[i] < 1), op = build ? .1 : 0;
  if (s.gop !== op) { s.gh.style.opacity = op; s.gop = op; }
  if (!build) return;
  const key = `${q.states.indexOf(x)}|${q.c.toFixed(1)}|${s.w}|${s.dpr}|${q.gv}`; if (key === s.gkey) return;
  s.gkey = key; const a = new Float32Array(q.a.length); for (const i of x.set) a[i] = 1;
  paint(s, s.gg, a, x.to, now);
}
// under the drawing: the step being drawn (the last one started), n / N, how far the run has got; the step's title is
// read out once it has stood for a moment
function furniture(q) {
  // (the step named is the last one built or building that stays; while the old goes, the passage's first step)
  let k = -1; for (let i = q.hi; i >= q.lo; i--) if (q.owner[i] && q.a[i] > .02 && q.tgt[i] > 0) { k = i; break; }
  const x = q.states[Math.max(0, q.J)]; if (q.J >= 0 && q.tgt[x.from] > 0 && k < x.from) k = x.from;
  if (k < 0) for (let i = q.hi; i >= q.lo; i--) if (q.owner[i] && q.a[i] > .02) { k = i; break; }
  q.k = k;
  const N = q.cov.length, idx = k < 0 ? 0 : q.cov.indexOf(k), fr = (k < 0 ? 0 : (idx + Math.min(1, q.a[k])) / N).toFixed(3);
  const ns = `${idx + 1} / ${N}`, ts = q.m.steps[k < 0 ? q.cov[0] : k]?.t || '';
  for (const s of q.segs) {
    if (s.ns !== ns) s.n.textContent = s.ns = ns;
    if (s.ts !== ts) {
      s.ts = ts; clearTimeout(s.sayT);
      if (k >= 0 && s.near) s.sayT = setTimeout(() => { s.say.textContent = ts; }, 900);
    }
    if (s.fr !== fr) { s.fill.style.transform = `scaleX(${fr})`; s.fr = fr; }
    if (s.ctx) strip(s, k);
  }
}
// how much of the window a run's pinned frame covers above a place in its passages (a link to it lands below the frame)
function pinnedOver(el) { const r = el?.closest?.('.seq'); return !r || SIDE ? 0 : r.querySelector('.seq-vis')?.offsetHeight || 0; }

let LAYP = null, LAYQ = null;   // the layout, loading, then indexed by layer and role
function strip(s, k) {
  const spec = CTX[s.q.vis]?.[k] || null, key = spec ? k : -1, c = s.ctx;
  if (!LAYQ) {
    LAYP ||= loadLayout().then((Lay) => {
      const by = new Map();
      for (let i = 0; i < Lay.n; i++) { const g = Lay.g[i], kk = Lay.layer[g] + '|' + Lay.role[g]; let e = by.get(kk); if (!e) by.set(kk, e = []); e.push(i); }
      LAYQ = { Lay, by }; for (const q of seqs) q.dirty = true; kick();
    }).catch((err) => console.warn('the build layout is unavailable:', err));
    if (c.key !== -2) { c.c.classList.add('off'); c.key = -2; }
    return;
  }
  const W = c.W, H = c.H, dpr = Math.min(3, devicePixelRatio || 1), sz = `${W}x${H}@${dpr}`;
  if (c.key === key && c.sz === sz) return;
  c.key = key; c.sz = sz; if (!W || !H) return;
  const { Lay, by } = LAYQ, V = data.V3, gw = Math.round(W * dpr), gh = Math.round(H * dpr), g = c.cv.getContext('2d');
  c.cv.width = gw; c.cv.height = gh;
  const cellOf = (i) => { const x = Math.floor((Lay.x[i] - V[0]) / V[2] * gw), y = Math.floor((Lay.y[i] - V[1]) / V[3] * gh); return x >= 0 && x < gw && y >= 0 && y < gh ? y * gw + x : -1; };
  // the whole build in grey, darker where it is denser (entities counted per pixel); then the part, in blue
  if (!LAYQ.base || LAYQ.base.sz !== sz) {
    const n = new Float32Array(gw * gh); for (let i = 0; i < Lay.n; i++) { const j = cellOf(i); if (j >= 0) n[j]++; }
    let mx = 1; for (const v of n) mx = Math.max(mx, v);
    const im = new ImageData(gw, gh); n.forEach((v, j) => { if (!v) return; const t = Math.sqrt(v / mx); im.data.set([110, 110, 110, Math.round(255 * (.22 + .5 * t))], j * 4); });
    LAYQ.base = { sz, im };
  }
  const im = new ImageData(new Uint8ClampedArray(LAYQ.base.im.data), gw, gh);
  c.c.classList.toggle('off', !spec);
  const [ly, roles, rg, words, noTick] = spec || [], layer = ly === L ? (data[s.q.vis]?.l ?? 2) : ly;
  let idx = spec ? roles.split(' ').flatMap((r) => by.get(layer + '|' + r) || []) : [];
  const ticks = [...new Set(idx.map((i) => Lay.t[i]))].sort((u, v) => u - v);
  if (rg) { const t0 = ticks[rg[0]], t1 = ticks[Math.min(rg[1], ticks.length - 1)]; idx = idx.filter((i) => Lay.t[i] >= t0 && Lay.t[i] <= t1); }
  for (const i of idx) { const j = cellOf(i); if (j >= 0) for (const d of [0, 1]) if ((j + d) % gw) im.data.set([36, 86, 164, 255], (j + d) * 4); }   // (two pixels wide, so a thin part shows)
  g.putImageData(im, 0, 0);
  if (!spec) { c.lab.textContent = ''; return; }
  const lt = [...new Set(idx.map((i) => Lay.t[i]))].sort((u, v) => u - v), tk = !lt.length || noTick ? '' : lt.length === 1 ? ` · tick ${lt[0]}` : ` · ticks ${lt[0]}–${lt[lt.length - 1]}`;
  c.lab.textContent = (layer >= 0 ? `Layer ${layer + 1} · ` : '') + words + tk;
}
function drawing(q, dt, now) {   // one frame of a drawing: its steps, its crop, then its canvases; true while it moves
  if (!q.near) return false;
  if (!q.linked) linkRun(q);
  let busy = false;
  if (q.m.live && !reduced && !q.run) busy = q.dirty = true;   // (a run moves only with the scroll)
  if (q.dirty) { furniture(q); for (const s of q.segs) if (s.near && s.w) paint(s, s.g, q.a, Math.max(q.k, q.lo), now); q.dirty = false; }
  return busy;
}
// on every scroll: where each run is
function seqAim() {
  let pinned = false;
  for (const q of seqs) { aimRun(q); for (const s of q.segs) if (!s.side && s.r.top <= 1 && s.r.bottom > s.vh + 1) pinned = true; }
  document.body.classList.toggle('inrun', pinned);
  kick();
}

// ---- the game: a stage (.walk) with one caption (.walk-step) per stop. A caption says what the view shows:
//   data-world: a stop of the world camera (an index into meta.worldSteps). This is the original page's camera,
//     unchanged: it flies over the map between stops, draws each screenshot at its place and labels its parts;
//   data-video: an in-game recording, which plays while its stop is up;
//   data-vis + data-step: a scene module's own in-game view (the build views of attention, the clock), one step per
//     stop (data-scrub: seconds it takes to play through instead);
//   data-shot (kept until another is named), data-mark, data-label: a photograph, moving in on one labelled part
//   (data-cap: the most px per game tile it may be shown at, for pictures that would look soft any larger).
// the full-screen map (app/stage.mjs): Run it's live view and the explorer share it
let stageHost = null;
try { const h = document.getElementById('host'); if (h) stageHost = initStage(JSON.parse(h.textContent), { host: true }); } catch (err) { console.warn('the full-screen map is unavailable:', err); }
// explore: the stop's picture opens full screen, growing out of the stage it was in
function explore(fromEl, st) {
  if (!stageHost) return;
  const g = document.getElementById('game'), r = fromEl.getBoundingClientRect();
  [r.top, innerWidth - r.right, innerHeight - r.bottom, r.left].forEach((x, i) => g.style.setProperty(['--ft', '--fr', '--fb', '--fl'][i], Math.max(0, x) + 'px'));
  stageHost.explore(st);
}
const cam = makeWorld(meta), camPanel = document.createElement('div'), camCv = document.createElement('canvas'), camG = camCv.getContext('2d');
camPanel.className = 'layer'; camPanel.append(camCv);
cam.init({ data, kick: () => { camDirty = true; kick(); }, img, panel: camPanel });
cam.onExplore = (st) => explore(camPanel, st);
// the whole build at the end of the page: tap to explore it at full sharpness
let camWalk = null, camStep = -1, camSize = '';
const ONCE = new Set(['flyover_v3']);   // recordings that play through once and stop, instead of looping
// the stages' height unit: the small viewport height (100svh: what a phone shows with its toolbars out), measured
const svhProbe = Object.assign(document.createElement('div'), { style: 'position:fixed;top:0;left:-9px;width:1px;height:100svh;visibility:hidden;pointer-events:none' });
document.body.append(svhProbe);
let SVH = 0; const svh = () => SVH || (SVH = svhProbe.offsetHeight || innerHeight);
const V3CTX = meta.views?.v3 || meta.V3;

const walks = [...document.querySelectorAll('.walk')].map((el) => {
  const stage = el.querySelector('.walk-stage'), layers = {}, steps = []; let cur = null;
  const layer = (key, make) => { if (!layers[key]) { layers[key] = make(); layers[key].el.classList.add('layer'); stage.append(layers[key].el); } return layers[key]; };
  for (const st of el.querySelectorAll('.walk-step')) {
    const d = st.dataset;
    if (d.world !== undefined) { if (d.nokey) cam.noKey(+d.world); steps.push({ el: st, kind: 'world', world: +d.world }); continue; }
    if (d.video) {
      const L = layer('video:' + d.video, () => videoLayer(d));
      steps.push({ el: st, kind: 'video', L }); continue;
    }
    if (d.still) {   // a real-game moment (harness/capture_moments.py): one picture, whole
      const L = layer('still:' + d.still, () => { const box = mk('div', 'still'), im = new Image(); im.alt = ''; im.decoding = 'async'; box.append(im);
        return { el: box, load: () => { if (!im.src) im.src = `assets/white/moments/${d.still}.webp`; } };
      });
      steps.push({ el: st, kind: 'still', L }); continue;
    }
    if (d.vis) {
      const m = mods[d.vis]; if (!m) continue;
      const L = layer('vis:' + d.vis, () => {
        const box = document.createElement('div'), cv = document.createElement('canvas'); box.append(cv);
        const c = { el: box, cv, g: cv.getContext('2d'), m, box: d.box ? list(d.box) : m.box || [0, VH], a: new Float32Array(m.steps.length), k: +d.step || 0, lo: 1e9, hi: -1, p: 0, scrub: +d.scrub || 0, dirty: true, size: '', active: false };
        for (const s of list(d.on)) c.a[s] = 1;
        canvases.push(c); return c;
      });
      L.lo = Math.min(L.lo, +d.step || 0); L.hi = Math.max(L.hi, +d.step || 0);
      steps.push({ el: st, kind: 'canvas', L, step: +d.step || 0 }); continue;
    }
    const name = d.shot || cur, sd = data.shots?.[name]; cur = name; if (!sd) continue;
    const L = layer('shot:' + name, () => photoLayer(name, sd, d));
    steps.push({ el: st, kind: 'photo', L, mark: d.mark === undefined ? -1 : +d.mark, label: d.label || '', zoom: +d.zoom || 0, inset: d.inset || '' });
  }
  // the stops as dots under the caption: where the reader is, and a way to any stop (short: a stage the page scrolls
  // past freely instead of pinning it. One recording at its own shape, or, on the side-by-side page, any stage with a
  // single stop)
  const short = el.classList.contains('short') || el.classList.contains('solo');
  const beats = !short && steps.length > 0;
  if (beats) { el.classList.add('beats'); for (const s of steps) s.beat = beatOf(s.el); }
  const dots = document.createElement('nav'); dots.className = 'walk-dots'; dots.setAttribute('aria-label', 'Stops');
  if (steps.length > 1 && !short) steps.forEach((s, i) => {
    const b = document.createElement('button'); b.type = 'button'; s.dot = b;
    const h = s.el.querySelector('h2,h3,h4')?.textContent?.trim();
    b.setAttribute('aria-label', `Stop ${i + 1} of ${steps.length}${h ? ': ' + h : ''}`); b.title = h || `Stop ${i + 1}`;
    b.onclick = () => toStop(w, i); b.tabIndex = i ? -1 : 0; dots.append(b);
  });
  // (the dots are one tab stop: the current one; the arrow keys move between them)
  dots.addEventListener('keydown', (e) => {
    const bs = [...dots.children], i = bs.indexOf(document.activeElement), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (i < 0 || !d) return; e.preventDefault(); e.stopPropagation();
    const j = Math.max(0, Math.min(bs.length - 1, i + d)); bs[j].focus(); bs[j].click();
  });
  el.querySelector('.walk-cap').append(dots);
  // explore: the stop's picture opens full screen, to drag and zoom. The picture itself is the button (click, tap, or
  // Enter when it has the focus), and a labelled one sits on its top right corner (the camera's stops have the
  // camera's own, on its frame)
  const xb = document.createElement('button'); xb.type = 'button'; xb.className = 'wexplore'; xb.textContent = '⤢'; xb.setAttribute('aria-label', 'Explore this picture');
  xb.title = 'Open this picture full screen: drag to move, scroll or pinch to zoom';
  stage.append(xb);
  const w = { el, stage, layers, steps, dots, xb, pin: el.querySelector('.walk-pin'), off: 0, on: -1, seen: false, short, beats, u: 1, h: 0, T: 0, world: steps.some((x) => x.kind === 'world'), near: false };
  if (SIDE) for (const s of steps) if (s.kind === 'world' && meta.worldSteps[s.world]?.kind === 'toy') cam.snug(s.world);   // (a small circuit is framed on its parts, not its empty margins)
  const go = () => {
    const s = w.steps[w.on]; if (!s) return;
    if (s.kind === 'photo') explore(stage, { shot: s.L.name, title: s.L.sd.place, rect: s.L.sd.rect, ann: s.L.sd.ann, ctx: s.L.name.startsWith('toy_') ? s.L.sd.rect : V3CTX });
    else if (s.kind === 'world') cam.onExplore?.(cam.current());
  };
  xb.onclick = go;
  // (a click or tap leaves no focus on the picture, so Space goes on paging once the explorer closes; from the keyboard
  // the focus comes back to it)
  stage.addEventListener('click', (e) => { if (!e.target.closest('button,a') && stage.classList.contains('can-x')) { if (e.detail > 0) stage.blur(); go(); } });
  stage.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === stage && stage.classList.contains('can-x')) { e.preventDefault(); go(); } });
  return w;
});
// the parts named in the words: beside a picture with labelled parts, each part's own name, and the name of its kind
// (an arithmetic combinator, a decider…), is marked in its colour (build_site.py: KIND_HUE, REGION_HUES); and the red
// and green wires wherever the game is pictured. Hovering a mark brings that part (or that kind) forward in the picture
const KINDW = { const: /\bconstant combinators?\b|\bconstant\b/gi, arith: /\barithmetic combinators?\b|\barithmetic\b/gi,
  decider: /\bdecider combinators?\b|\bdeciders?\b/gi, selector: /\bselector combinators?\b|\bselectors?\b/gi,
  display: /\bdisplay panels?\b|\bpanels?\b|\bscreen\b/gi, power: /\bsubstations?\b|\b(?:big |electric )?poles?\b/gi };
const KHUE = { const: '#c2501d', arith: '#2456a4', decider: '#a5770f', selector: '#2e7d3c', display: '#6a4c93', power: '#6b6b6b' };
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// the words the text uses for a part when they are not its label (each read off the passage beside its picture)
const ALIAS = { 'mining drills': ['mine'], furnaces: ['smelt'], 'letter tables 1–8': ['eight tables', 'tables'], 'letter bus': ['a shared wire'],
  'length decider': ["question's length"], 'key gate': ['lets its character through'],
  'layer 2 attention': ['KV cache and score grid'], 'weight rows': ['every weight'], 'output head': ['output head', 'comes out on the right'], keyboard: ['goes in on the left'], 'final rmsnorm': ['rmsnorm'] };
function termsOf(ann, wires) {
  const T = [];
  ann.forEach((n, j) => {
    for (let name of n.k.split(/[,·]/)) {   // ("Keyboard, controller": two names; "Selector · max": the first)
      name = name.trim().toLowerCase(); if (!name || /[“”"]/.test(name) || name.length < 3) continue;
      const words = name.split(/\s+/), last = words.pop().replace(/s$/, '');
      T.push({ re: new RegExp(`\\b${[...words.map(esc), esc(last) + 's?'].join('\\s+')}\\b`, 'gi'), hue: n.hue, f: 'i:' + j });
    }
    for (const al of ALIAS[n.k.toLowerCase()] || []) T.push({ re: new RegExp(`\\b${al.split(/\s+/).map(esc).join('\\s+')}\\b`, 'gi'), hue: n.hue, f: 'i:' + j });
  });
  for (const k of new Set(ann.map((n) => n.kind))) if (KINDW[k]) T.push({ re: KINDW[k], hue: KHUE[k], f: 'k:' + k });
  if (wires) T.push({ re: /\bred wires?\b|\bred\b/gi, hue: '#c0392b', wire: 1 }, { re: /\bgreen wires?\b|\bgreen\b/gi, hue: '#2e7d3c', wire: 1 });
  return T;
}
function markTerms(root, T) {
  if (!T.length) return;
  for (const p of root.querySelectorAll('p, li')) {
    if (p.closest('.parts') || p.querySelector('p')) continue;
    const wire = /\bwires?\b/i.test(p.textContent);
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('code,a,.pk') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const t = node.textContent, hits = [];
      for (const x of T) { if (x.wire && !wire) continue; x.re.lastIndex = 0; let m; while ((m = x.re.exec(t))) hits.push([m.index, m.index + m[0].length, x]); }
      if (!hits.length) continue;
      hits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);   // (the longest at a place: a part's own name before its kind's)
      const frag = document.createDocumentFragment(); let at = 0;
      for (const [i0, i1, x] of hits) { if (i0 < at) continue; frag.append(t.slice(at, i0)); const sp = mk('span', 'pk'); sp.style.setProperty('--h', x.hue); if (x.f) sp.dataset.f = x.f; if (x.d) { sp._d = x.d; sp.dataset.f = 'd'; } sp.textContent = t.slice(i0, i1); frag.append(sp); at = i1; }
      frag.append(t.slice(at)); node.replaceWith(frag);
    }
  }
}
const focusPhoto = (L, f) => (L.marks || []).forEach((m, j) => { const hit = f && (f[0] === 'k' ? m.n.kind === f.slice(2) : j === +f.slice(2));
  for (const e of [m.d, m.item]) { e.classList.toggle('fx', !!f && hit); e.classList.toggle('fo', !!f && !hit); } });
for (const w of walks) for (const s of w.steps) {
  const ann = s.kind === 'world' ? cam.anns(s.world) : s.kind === 'photo' ? s.L.sd.ann || [] : [];
  markTerms(s.el, termsOf(ann, s.kind === 'world' || s.kind === 'photo' || s.kind === 'still'));
  s.el.addEventListener('pointerover', (e) => { const f = e.target.closest?.('.pk')?.dataset.f; if (!f) return;
    if (s.kind === 'world') cam.focus(f); else if (s.kind === 'photo') focusPhoto(s.L, f); });
  s.el.addEventListener('pointerout', (e) => { if (!e.target.closest?.('.pk,.parts li')) return; cam.focus(null); if (s.kind === 'photo') focusPhoto(s.L, null); });
  // (a stop whose words are the picture's numbered list: each row points at its part)
  s.el.querySelectorAll('.parts li').forEach((li, j) => li.addEventListener('pointerenter', () => { if (s.kind === 'world') cam.focus('i:' + j); else if (s.kind === 'photo') focusPhoto(s.L, 'i:' + j); }));
}
for (const el of document.querySelectorAll('.seq[data-vis="dot"] .seq-step')) markTerms(el, termsOf([], true));   // (the drawing's x and w sit on those wires)
// the pictures of a stage load once it comes within two screens of the window (its posters too)
{ const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { const w = walks.find((x) => x.el === e.target); if (w && !w.near) { w.near = true; for (const L of Object.values(w.layers)) L.load?.(); } } }, { rootMargin: '200% 0px' });
  walks.forEach((w) => io.observe(w.el)); }

// the newest token: a ring round the panels it has just written (one per run of panels), moved on as the next lands,
// by the video's own clock
function tokenRings(v, fr, marks) {
  let on = -2;
  const upd = () => {
    const t = v.currentTime; let i = -1; for (let j = 0; j < marks.ev.length; j++) if (marks.ev[j][0] <= t + .05) i = j;
    if (i === on) return; on = i; fr.querySelectorAll('.vtok').forEach((e) => e.remove()); if (i < 0) return;
    const runs = []; for (const [r, c] of marks.ev[i][1]) { const R = runs[runs.length - 1]; if (R && R.r === r && R.c1 === c - 1 && c !== 8) R.c1 = c; else runs.push({ r, c0: c, c1: c }); }
    for (const R of runs) {
      const e = document.createElement('span'), x0 = marks.xs[R.c0] - marks.cw / 2, x1 = marks.xs[R.c1] + marks.cw / 2, y = marks.ys[R.r]; e.className = 'vtok';
      Object.assign(e.style, { left: x0 / marks.w * 100 + '%', width: (x1 - x0) / marks.w * 100 + '%', top: (y - marks.ch / 2) / marks.h * 100 + '%', height: marks.ch / marks.h * 100 + '%' });
      fr.append(e);
    }
  };
  const loop = () => { upd(); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(loop); };
  if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(loop); else v.addEventListener('timeupdate', upd);
  v.addEventListener('seeked', upd); upd();   // (the video starts on the first reply token: ringed from the first frame)
}
// a recording: the real-time screen its 4 x 16 panel copy. A
// recording with a legend (the trainer's) gets the legend over it, and its step counter
function videoLayer(d) {
  const box = document.createElement('div'), v = document.createElement('video'), base = `assets/white/video/${d.video}${d.panel ? '.panel' : ''}`;
  box.className = 'vbox'; box.append(v);
  if (d.vtitle) { const t = document.createElement('div'); t.className = 'vtitle'; t.textContent = d.vtitle; box.prepend(t); box.classList.add('titled'); }   // (a line over it, the recording centred under it)
  if (d.vw) { v.width = +d.vw; v.height = +d.vh; }   // (its shape before it loads)
  v.muted = true; v.loop = !ONCE.has(d.video); v.playsInline = true; v.preload = 'none';
  v.dataset.src = `${base}.mp4`;
  const L = { el: box, video: v, once: !v.loop, load: () => { if (!v.poster) v.poster = `${base}.jpg`; } };
  const marks = TOKENS[d.video];
  if (d.legend || d.steps || marks) {
    const fr = document.createElement('div'); fr.className = 'vframe'; box.append(fr);
    if (marks) tokenRings(v, fr, marks);
    for (const [t, x, y] of d.legend ? JSON.parse(d.legend) : []) { const s = document.createElement('span'); s.className = 'vlab'; s.textContent = t; s.style.left = x + '%'; s.style.top = y + '%'; fr.append(s); }
    if (d.steps) {
      // the step on screen: one frame every `per` SGD steps at `fps` frames a second, up to `of` (harness/record_trainer.py)
      const [fps, per, of] = list(d.steps), n = document.createElement('span'); n.className = 'vstep'; fr.append(n);
      const upd = () => { n.textContent = `Step ${Math.min(of, Math.floor(v.currentTime * fps + 1e-3) * per).toLocaleString('en-US')} of ${of.toLocaleString('en-US')}`; };
      const loop = () => { upd(); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(loop); };
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(loop); else v.addEventListener('timeupdate', upd);
      v.addEventListener('seeked', upd); upd();
    }
    // the legend sits on the video's own frame (object-fit: contain leaves margins when the box has another shape)
    const fit = () => { const W = box.clientWidth, H = box.clientHeight, vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = Math.min(W / vw, H / vh);
      Object.assign(fr.style, { left: (W - vw * k) / 2 + 'px', top: (H - vh * k) / 2 + 'px', width: vw * k + 'px', height: vh * k + 'px' }); };
    v.addEventListener('loadedmetadata', fit); new ResizeObserver(fit).observe(box);
  }
  return L;
}
// a photograph of the build, gone through part by part (its marks, its key, each part's clear copy). Its pictures
// load when the stage comes near: the 1,280 px copy, then the 2,400 px page copy; the full picture only where a stop
// shows it larger than that, and the copy without rendered wires (with the wires drawn as vectors over it) only from
// 72 device px per game tile, where the render's own wires would look soft
function photoLayer(name, sd, d) {
  const box = mk('div', 'shot'), view = mk('div', 'shot-view'), clip = mk('div', 'shot-clip'), inner = mk('div', 'shot-in'), wash = mk('div', 'shot-wash'), key = mk('div', 'shot-key'), im = new Image();
  im.alt = sd.place || ''; im.decoding = 'async';
  const inners = [inner], imgs = [im];
  let self = null, have = '', vecOn = false;   // have: the copy every picture of this layer shows
  const url = (k) => `assets/white/shots/${{ sm: 'sm/', md: 'md/', full: '', vec: 'vec/' }[k]}${name}.${k === 'sm' ? 'webp' : 'avif'}`;
  const show = (k) => { if (have === k) return; const n = new Image(); n.src = url(k); n.decode().then(() => { if (rank(k) < rank(have)) return; have = k; for (const x of imgs) x.src = n.src;
    if (k === 'vec' && !vecOn) { vecOn = true; vectorsSVG(sd.rect).then((v) => { for (const x of inners) x.append(v.cloneNode(true)); }).catch(() => {}); } }).catch(() => {}); };
  const rank = (k) => ['', 'sm', 'md', 'full', 'vec'].indexOf(k);
  // the copy this layer needs at need device px per tile (called whenever a stop poses it)
  const want = (need) => {
    if (!have && !box._loading) return;
    const ppt = (w) => w / sd.rect[2], mdw = sd.md ? 2400 : 0;
    if (sd.vec && need >= 72) show('vec');
    else if (need && need <= ppt(1280) * 1.1) return;   // (the 1,280 px copy is sharp enough at this size)
    else if (!sd.md || need > ppt(mdw) * 1.1) show('full');
    else show('md');
  };
  inner.append(im); clip.append(inner); view.append(clip, wash);
  // each labelled part: its outline and numbered square on the picture, and its entry in the key underneath (the
  // squares in the colour of the part's kind; the part a stop is about drawn heavier: CSS, .mark.on)
  const marks = sd.ann.map((n, i) => {
    const k = mk('div', 'mark'), tag = mk('i'), lab = mk('span', 'side-' + (n.side || 'above')), item = mk('div', 'key-item'), no = mk('i'), nm = mk('b'), what = mk('span');
    for (const e of [k, item]) { e.style.setProperty('--hue', n.hue || '#141414');   // (its kind's colour: build_site.py KIND_HUE)
      e.style.setProperty('--d', (i * .12).toFixed(2) + 's'); }
    tag.textContent = no.textContent = i + 1; nm.textContent = n.k; what.textContent = n.t.replace('_i', 'ᵢ');
    // its own clear copy of the picture, cut to the part: it sits over the wash and fades in when the part is the subject
    const lit = mk('div', 'shot-lit'), lin = mk('div', 'shot-in'), lim = new Image(); lim.alt = ''; lin.append(lim); lit.append(lin); inners.push(lin); imgs.push(lim);
    k.append(tag, lab); item.append(no, nm, what); key.append(item);
    return { d: k, lab, item, lit, n };
  });
  for (const m of marks) view.append(m.lit);
  for (const m of marks) view.append(m.d);
  // (data-tight: a sparse picture is framed on its labelled parts and half a tile around them, not on its empty margins)
  let frame = null;
  if (d.tight && sd.ann.length) {
    const [rx, ry, rw, rh] = sd.rect, B = sd.ann.map((n) => n.box), pad = .5;
    const x0 = Math.max(rx, Math.min(...B.map((b) => b[0])) - pad), y0 = Math.max(ry, Math.min(...B.map((b) => b[1])) - pad);
    frame = [x0, y0, Math.min(rx + rw, Math.max(...B.map((b) => b[0] + b[2])) + pad) - x0, Math.min(ry + rh, Math.max(...B.map((b) => b[1] + b[3])) + pad) - y0];
  }
  box.append(view, key);
  // (ppt: the picture's own sharpness, from its sharpest copy, so a stop never zooms past it)
  self = { el: box, view, inners, wash, key, marks, sd, name, cap: +d.cap || 0, ppt: sd.px ? sd.px / sd.rect[2] : 0, frame, want,
    load: () => { if (box._loading) return; box._loading = true; im.src = url(sd.md ? 'md' : 'sm'); if (im.src.includes('/md/')) have = 'md'; for (const x of imgs) if (x !== im) x.src = im.src; have = 'sm'; self.want(self.need || 0); } };
  return self;
}
// a photograph: the whole picture fitted above its key (never larger than its own sharpness allows, where a stage
// sets data-cap, in px per game tile). A stop about one part moves in on it: the picture, the outlines and each part's
// clear copy all take the same move, so they stay locked together. The wash is one even sheet over the whole picture;
// the part being talked about shows through it as its clear copy, which fades in where the part is (nothing travels).
function pose(L, s, instant, from = null, u = 1) {
  const W = L.view.clientWidth, H = L.view.clientHeight; if (!W || !H) return;
  const [rx, ry, rw, rh] = L.sd.rect, [fx, fy, fw, fh] = L.frame || L.sd.rect;   // (what is fitted into the view: the whole picture, or its frame)
  const k0 = Math.min(W / fw, H / fh, L.cap || 1e9, L.ppt || 1e9), w0 = rw * k0, h0 = rh * k0;
  // centred if it fits; otherwise the part goes to the middle, as far as the picture's edges allow
  const at = (c, size, room) => (size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, room / 2 - c)));
  const geo = (st) => {
    const m = st && st.mark >= 0 ? L.marks[st.mark] : null;
    const z = reduced || !m ? 1 : Math.max(1, Math.min(st.zoom || 1.5, L.cap ? L.cap * 1.5 / k0 : 9, L.ppt ? L.ppt * 1.15 / k0 : 9)), k = k0 * z;   // (never far past its own pixels)
    return [at((m ? m.n.box[0] + m.n.box[2] / 2 - rx : fx + fw / 2 - rx) * k, w0 * z, W), at((m ? m.n.box[1] + m.n.box[3] / 2 - ry : fy + fh / 2 - ry) * k, h0 * z, H), z];
  };
  // (on its way from another stop of the same picture: the move follows the scroll)
  const g1 = geo(s), g0 = from && u < 1 ? geo(from) : g1, t = ease(u), [tx, ty] = [lerp(g0[0], g1[0], t), lerp(g0[1], g1[1], t)];
  const z = Math.exp(lerp(Math.log(g0[2]), Math.log(g1[2]), t)), k = k0 * z;
  if (instant) L.el.classList.add('still');
  for (const inner of L.inners) Object.assign(inner.style, { width: w0 + 'px', height: h0 + 'px', transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${z.toFixed(4)})` });
  const edge = (q) => { const [bx, by, bw, bh] = q.n.box; return [tx + (bx - rx) * k, ty + (by - ry) * k, bw * k, bh * k]; };
  for (const q of L.marks) {
    const [x, y, w, h] = edge(q);
    Object.assign(q.d.style, { left: x.toFixed(1) + 'px', top: y.toFixed(1) + 'px', width: w.toFixed(1) + 'px', height: h.toFixed(1) + 'px' });
    q.lit.style.clipPath = `inset(${y.toFixed(1)}px ${(W - x - w).toFixed(1)}px ${(H - y - h).toFixed(1)}px ${x.toFixed(1)}px round 3px)`;
  }
  // where the picture's top right corner is (the explore button sits on it), and the copy it needs at this size
  L.corner = [Math.max(0, W - tx - w0 * z), Math.max(0, ty)];
  L.need = k * Math.min(2, devicePixelRatio || 1) * (visualViewport?.scale || 1); L.want(L.need);
  if (instant) { void L.el.offsetWidth; L.el.classList.remove('still'); }
}
// The side-by-side page: a stage of photographs or drawings is only as tall as what it shows (its tallest picture at
// the column's width with its key, or its tallest caption), instead of a full window with the picture adrift in it.
// It is then held in the middle of the window (w.off: how far below the window's top it sits while pinned). The
// camera's stages and recordings keep the full window.
function fit(w) {
  w.off = 0;
  if (!SIDE) return;
  if (w.short) {   // a single view that is a small circuit: its row is as tall as the circuit, not most of a window
    const s = w.steps.length === 1 && w.steps[0].kind === 'world' ? w.steps[0] : null, cw = w.stage.clientWidth, h = s && cw ? cam.fitH(s.world, cw) : null;
    const r = s && w.el.classList.contains('cen') && meta.shots?.[meta.worldSteps[s.world]?.name]?.rect;   // (a centred figure: its photo's own shape)
    if (h) w.el.style.setProperty('--sh', Math.round(Math.min(innerHeight * (w.el.classList.contains('cen') ? .5 : .8), h)) + 'px');
    else if (r && cw) w.el.style.setProperty('--sh', Math.round(Math.min(innerHeight * .62, cw * r[3] / r[2])) + 'px');
    else if (s && cw) w.el.style.setProperty('--sh', Math.round(Math.min(innerHeight * .74, cw * .72)) + 'px'); else w.el.style.removeProperty('--sh');
    return;
  }
  w.el.style.removeProperty('--ph');
  const W = w.stage.clientWidth, room = innerHeight - 48; let h = 0;
  if (W && !w.steps.some((s) => s.kind === 'world' || s.kind === 'video')) {
    for (const L of Object.values(w.layers)) {
      if (L.marks) { const [, , fw, fh] = L.frame || L.sd.rect; h = Math.max(h, fh * Math.min(W / fw, L.cap || 1e9, L.ppt || 1e9) + L.key.offsetHeight); }
      else if (L.cv) h = Math.max(h, W * (L.box[1] - L.box[0]) / VW);
    }
    if (h) { for (const s of w.steps) h = Math.max(h, s.el.offsetHeight + 56); w.el.style.setProperty('--ph', Math.round(Math.min(room, Math.max(300, h)) + 48) + 'px'); }
  }
  w.off = Math.max(0, Math.round((innerHeight - w.pin.offsetHeight) / 2));
}
// a stage in boxes: the picture holds still (CSS sticky at --stage-top, --stage-h tall) and each stop's words hold at
// the line T while the scroll goes through its box
function beatFit(w) {
  if (!w.beats) return;
  const H = innerHeight, SV = svh(); let sh, st, T;
  if (SIDE) { const ph = parseFloat(w.el.style.getPropertyValue('--ph')); sh = ph ? ph - 48 : Math.min(SV - 48, Math.round(Math.max(...w.steps.map((s) => (s.kind === 'world' && cam.fitH(s.world, w.stage.clientWidth)) || w.stage.clientWidth * (s.kind === 'world' ? .82 : .6))))); st = Math.max(0, (H - sh) / 2); T = Math.max(72, Math.min(st, H * .3)); }
  else { sh = SV - 48; st = 24; T = Math.round(H * .3); }
  if (SIDE && w.el.classList.contains('wcen')) { sh = Math.min(sh, H - 48 - 96); st = Math.max(24 + 96, (H - sh) / 2 + 48); }   // (room for its title and note, held over the picture)
  for (const [k, v] of [['--stage-top', st], ['--stage-h', sh]]) w.el.style.setProperty(k, Math.round(v) + 'px');
  for (const s of w.steps) {
    const th = s.el.offsetHeight;
    // (the words start level with the top of what the stop shows: a small circuit sits centred in a taller frame)
    const fh = s.kind === 'world' ? cam.fitH(s.world, w.stage.clientWidth) : null, ctop = fh && fh < sh ? (sh - fh) / 2 + 54 : 0;
    s.T = SIDE ? Math.round(Math.max(72, st + ctop)) : Math.round(Math.max(72, Math.min(st + (sh - th) / 2, H * .42)));
    s.el.style.top = s.T + 'px';
    s.beat.style.height = th + (reduced ? 0 : w.el.classList.contains('wcen') ? Math.round(innerHeight * .7) : STOP_LEN()) + 'px';   // (a stage with no words: each stop held for most of a window)
  }
  // (the first stop's words start as far below the picture's top as they will sit once both hold still, so the two
  // come up together and stop together, the words beside the picture throughout)
  w.steps[0].beat.style.paddingTop = Math.max(0, w.steps[0].T - st) + 'px';
  const lastS = w.steps[w.steps.length - 1]; w.T = lastS.T;
  // (the picture lets go as the last stop's words do, not before them: room under the words, inside what holds the
  // picture, since a pinned box never leaves its container's content)
  w.pin.querySelector('.walk-cap').style.paddingBottom = Math.round(Math.max(0, st + sh - lastS.T - lastS.el.offsetHeight)) + 'px';
}
function place() {
  SVH = 0;
  for (const w of walks) {
    fit(w); beatFit(w);
    for (const L of Object.values(w.layers)) if (L.marks) pose(L, null, true);
    w.on = -1;
  }
}
function show(w) {
  const s = w.steps[w.on], up = s.kind === 'world' ? camPanel : s.L.el;
  // (the dots sit just under the caption's words)
  if (s.dot) { const last = s.el.lastElementChild; w.dots.style.top = Math.round((last ? last.offsetTop + last.offsetHeight : 0) + 10) + 'px'; } else w.dots.style.top = '';
  w.steps.forEach((x, i) => { x.el.classList.toggle('on', i === w.on); if (x.dot) { x.dot.classList.toggle('on', i === w.on); x.dot.tabIndex = i === w.on ? 0 : -1; if (i === w.on) x.dot.setAttribute('aria-current', 'step'); else x.dot.removeAttribute('aria-current'); } });
  const canX = !!stageHost && (s.kind === 'photo' || s.kind === 'world');
  w.xb.classList.toggle('on', s.kind === 'photo' && !!stageHost);
  w.stage.classList.toggle('can-x', canX);
  if (canX) { w.stage.tabIndex = 0; w.stage.setAttribute('role', 'button'); w.stage.setAttribute('aria-label', `Explore ${s.kind === 'photo' ? s.L.sd.place || 'this picture' : 'this view'} full screen`); }
  else { w.stage.removeAttribute('tabindex'); w.stage.removeAttribute('role'); w.stage.removeAttribute('aria-label'); }
  for (const L of Object.values(w.layers)) L.el.classList.toggle('on', L.el === up);
  if (camWalk === w) camPanel.classList.toggle('on', s.kind === 'world');
  if (w.beats) scrubStage(w);
  for (const L of Object.values(w.layers)) {
    if (L.video) {
      const play = w.seen && L.el === up, v = L.video;
      // a recording that plays once starts over each time its stop comes up, and rests on its last frame
      if (play && !L.playing) { L.load(); if (!v.src) v.src = v.dataset.src; else if (L.once) v.currentTime = 0; v.play().catch(() => {}); }
      else if (!play && L.playing) v.pause();
      L.playing = play;
    }
    if (L.cv) { const was = L.active; L.active = w.seen && L.el === up; if (L.active && !was && L.scrub) L.p = 0; L.dirty = true; }
  }
  if (s.kind === 'canvas') s.L.k = s.step;
  if (s.kind === 'still' && (w.near || w.seen)) s.L.load();
  // a real-game moment over a stop of a photograph (a combinator's settings window, the game's readout of a wire)
  if (s.inset && !w.inset) { w.inset = mk('img', 'inset'); w.inset.alt = ''; w.stage.append(w.inset); }
  if (w.inset) { if (s.inset) w.inset.src = `assets/white/moments/${s.inset}.webp`; w.inset.classList.toggle('on', !!s.inset); }
  if (s.kind === 'world') camDirty = true;
  // the parts drop in when their picture comes up (and are put back for the next time once it is gone)
  for (const L of Object.values(w.layers)) if (L.marks) { const here = w.full && L.el === up; for (const m of L.marks) { m.d.classList.toggle('in', here); m.item.classList.toggle('in', here); } }
  if (s.kind === 'photo') {
    if (w.near || w.seen) s.L.load();   // (only a stage near the window loads its pictures)
    s.L.marks.forEach((m, i) => {
      const on = i === s.mark, dim = s.mark >= 0 && !on;
      m.d.classList.toggle('on', on); m.item.classList.toggle('on', on); m.d.classList.toggle('dim', dim); m.item.classList.toggle('dim', dim); m.lit.classList.toggle('on', on); if (on) m.lab.textContent = s.label;
    });
    s.L.wash.classList.toggle('on', s.mark >= 0);
    if (!w.beats) pose(s.L, s, false);
    const [r, t] = s.L.corner || [0, 0]; w.xb.style.right = r + 10 + 'px'; w.xb.style.top = t + 10 + 'px';
  }
}
// a stage in boxes, between two stops: the picture coming in fades up over the first half of the move while the one it
// replaces fades out; a photograph moves from the last stop's framing to this one's; a module's view builds its step;
// the camera flies (drawCam hands it w.u). All of it from the scroll position, none of it on a timer
function scrubStage(w) {
  const s = w.steps[w.on]; if (!s) return;
  const prev = w.steps[w.on - 1], u = w.u, elOf = (x) => (x.kind === 'world' ? camPanel : x.L.el), up = elOf(s), down = prev ? elOf(prev) : null;
  const f = down && down !== up ? ease(clamp01(u / .5)) : 1;
  const els = [...new Set([...Object.values(w.layers).map((L) => L.el), ...(camWalk === w ? [camPanel] : [])])];
  for (const e of els) e.style.opacity = e === up ? f : e === down ? 1 - f : 0;
  if (s.kind === 'photo') {
    const from = prev && prev.kind === 'photo' && prev.L === s.L ? prev : null;
    pose(s.L, s, true, from, from ? u : 1);
    const [r, t] = s.L.corner || [0, 0]; w.xb.style.right = r + 10 + 'px'; w.xb.style.top = t + 10 + 'px';
  }
  if (prev?.kind === 'photo' && prev.L !== s.L) pose(prev.L, prev, true);
  if (s.kind === 'canvas') {
    const c = s.L, same = prev?.kind === 'canvas' && prev.L === c; c.manual = true;
    for (let i = c.lo; i <= c.hi; i++) c.a[i] = i < s.step ? 1 : i === s.step ? (same ? u : 1) : 0;
    c.p = w.h; c.dirty = true;
  }
  if (s.kind === 'world' || prev?.kind === 'world') camDirty = true;
  kick();
}
// where each stage is on the page: the scroll positions of its first and last stops, and the distance between stops
// (0.7 of the small viewport height: the stage's CSS height is in svh too)
const STEP = () => svh() * .7;
// (w.off is 0 wherever a stage fills the window, which is every stage on the front page)
function zones() {
  // (a short stage is not pinned: the page scrolls past it freely)
  return walks.filter((w) => w.steps.length && !w.short).map((w) => { const top = Math.round(w.el.getBoundingClientRect().top + scrollY) - w.off; return { w, start: top, end: top + Math.round((w.steps.length - 1) * STEP()), n: w.steps.length }; });
}
function layout() {
  let active = null, most = 0, pinned = false;
  for (const w of walks) {
    if (!w.steps.length) continue;
    const r = w.el.getBoundingClientRect(), vis = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0), seen = vis > 0;
    if (!w.short) {
      const H = innerHeight, f = Math.max(0, Math.min(1, (H - r.top) / (H * .35), (r.bottom - H * .5 + w.off) / (H * .3)));
      w.el.style.setProperty('--vis', f.toFixed(3));
      if (f > .02 && r.top < H * .8) pinned = true;   // (the contents come back only once the stage has gone)
    }
    if (w.world && vis > most) { most = vis; active = w; }
    let best = 0, u = 1, h = 0;   // the stop the scroll position is on, how far the move to it has come, how far through it the reader is
    if (w.beats) w.steps.forEach((s, j) => {
      const b = s.beat.getBoundingClientRect(), Ls = s.T + (innerHeight - s.T) * .45, len = Math.max(1, b.height - s.el.offsetHeight);
      if (b.top > Ls) return;
      best = j; h = clamp01((s.T - b.top) / len); u = j ? clamp01((Ls - b.top) / (Ls - s.T + len * .25)) : 1;
    });
    if (reduced) u = 1;
    if (w.beats && (u !== w.u || h !== w.h)) { w.u = u; w.h = h; w.scrub = true; }
    const full = vis >= Math.min(innerHeight * .6, r.height * .8);   // most of the window is the stage (or most of a small stage is in view): what drops in on arrival can start
    if (best !== w.on || seen !== w.seen || full !== w.full) { w.on = best; w.seen = seen; w.full = full; w.pending = true; }
  }
  document.body.classList.toggle('instage', pinned);
  // the one camera lives in whichever of its stages is on screen
  if (active !== camWalk) {
    // (a stage can still be partly on screen when the camera moves on to the next one, the one leaving above, or one
    // not pinned: it keeps a still of the camera's last picture, so its view is never left empty)
    if (camWalk && camCv.width && camStep >= 0) {
      const gh = camWalk.ghost || (camWalk.ghost = Object.assign(document.createElement('canvas'), { className: 'layer ghost' }));
      gh.width = camCv.width; gh.height = camCv.height; gh.getContext('2d').drawImage(camCv, 0, 0); camWalk.stage.append(gh); gh.classList.add('on');
    }
    cam.activate(false); camWalk = active; camStep = -1;
    camPanel.style.opacity = '';   // (a stage in boxes fades it by hand; the next stage starts from its own rule)
    if (active) { active.ghost?.classList.remove('on'); active.stage.append(camPanel); cam.activate(true); active.pending = true; }
    camDirty = true;
  }
  for (const w of walks) { if (w.pending) { w.pending = false; w.scrub = false; show(w); } else if (w.scrub) { w.scrub = false; scrubStage(w); } }
  kick();
}
// a stop's dot, or a link to a stop's words: the page scrolls to where that stop has arrived and rests
function stopAt(w, i) {
  const s = w.steps[Math.max(0, i)]; if (!s?.beat) return null;
  const b = s.beat.getBoundingClientRect();
  return Math.round(scrollY + b.top - s.T + (b.height - s.el.offsetHeight) * (i > 0 ? .55 : 0));
}
function toStop(w, i) { const y = stopAt(w, i); if (y != null) scrollTo({ top: y, behavior: reduced ? 'instant' : 'smooth' }); }

function drawCam(now) {   // true while the camera is still moving
  const s = camWalk?.steps[camWalk.on]; if (!s || s.kind !== 'world') return false;
  const W = camWalk.stage.clientWidth, H = camWalk.stage.clientHeight, dpr = zoomDpr(W, H);
  if (!W || !H) return false;
  if (camSize !== W + 'x' + H + '@' + dpr) { camSize = W + 'x' + H + '@' + dpr; camCv.width = Math.round(W * dpr); camCv.height = Math.round(H * dpr); camDirty = true; }
  if (s.world !== camStep) { camStep = s.world; cam.onStep?.(s.world); camDirty = true; }
  if (!camDirty && !cam.live) return false;
  // (no clearing first: the camera paints the whole canvas, and the picture it is leaving is still there to crossfade from)
  const pv = camWalk.steps[camWalk.on - 1], by = camWalk.beats ? { u: camWalk.u, prev: pv?.kind === 'world' ? pv.world : -1, h: camWalk.h } : {};
  try { cam.draw(camG, { step: s.world, a: () => 1, e: () => 1, p: 0, t: now / 1000, W, H, dpr, data, img, kick: () => { camDirty = true; kick(); }, vk: 1, ...by }); } catch (err) { fail(err); }
  camDirty = false;
  return cam.live;
}

// ---- one clock for everything that moves
// a stage with no words keeps its title just over what its picture shows: the highest label the drawing draws (its
// column names, its layer names), so the title follows the picture as it grows and shrinks between stops
function inkTitle(c, labs) {
  const box = c.el.closest('.wcen-box'); if (!box) return;
  // (its note: the one for the step the picture is showing now, so the words change with the picture, not before it)
  let k = c.lo; for (let s = c.lo; s <= c.hi; s++) if (c.a[s] >= .5) k = s;
  if (box._k !== k) { box._k = k; for (const n of box.querySelectorAll('.wcen-c')) n.hidden = n.dataset.n !== String(k); }
  if (!labs.length) return;
  const dpr = c.cv.width / Math.max(1, c.el.clientWidth), H = c.el.clientHeight;
  const ys = labs.map((l) => Math.min(l.y0, l.y1) / dpr).filter((y) => y > -4 && y < H);
  if (!ys.length) return;
  const px = Math.max(0, Math.round(Math.min(...ys) - 10)); if (box._tt !== px) { box._tt = px; box.style.setProperty('--tt', px + 'px'); }
}
function frame(now) {
  raf = 0; const dt = Math.min(.1, (now - last) / 1000); last = now; let busy = false;
  if (!ready) return;   // a redraw asked for while the page was still being set up: the first real frame comes at the end
  for (const q of figs) if (drawing(q, dt, now)) busy = true;
  for (const c of canvases) {   // a module's in-game view in a walk: its steps follow the paragraph (or play through, if scrubbed)
    if (!c.active) continue;
    const W = c.el.clientWidth, H = c.el.clientHeight, dpr = zoomDpr(W, H); if (!W || !H) continue;
    if (c.size !== W + 'x' + H + '@' + dpr) { c.size = W + 'x' + H + '@' + dpr; c.cv.width = Math.round(W * dpr); c.cv.height = Math.round(H * dpr); c.dirty = true; }
    for (let s = c.lo; s <= c.hi && !c.manual; s++) {
      const tgt = s <= c.k ? 1 : 0; if (c.a[s] === tgt) continue;
      const d = (c.m.steps[s]?.dur || .7) / PACE;
      c.a[s] = reduced ? tgt : tgt > c.a[s] ? Math.min(1, c.a[s] + dt / d) : Math.max(0, c.a[s] - dt / (d * .55)); c.dirty = true; busy = true;
    }
    if (c.scrub && c.p < 1 && !c.manual) { c.p = reduced ? 1 : Math.min(1, c.p + dt / c.scrub); c.dirty = true; busy = true; }
    if (c.m.live) { c.dirty = true; busy = true; }
    if (c.dirty) { const wc = !!c.el.closest('.wcen-box'); if (wc) { LAB.on = true; LAB.list = []; } drawMod(c.g, c.m, c, now, W, H, dpr); c.dirty = false; if (wc) { LAB.on = false; inkTitle(c, LAB.list); LAB.list = []; } }
  }
  for (const q of seqs) if (drawing(q, dt, now)) busy = true;
  if (drawCam(now)) busy = true;
  if (busy) kick();
}
// a figure starts once most of it is in view (aimFig); runs follow the scroll position (aimRun)
function starts() {
  for (const f of figs) aimFig(f);
  // (the stages' module views as well: one more than two windows away lets its canvas go, and is sized again when its stop comes up)
  for (const c of canvases) if (c.cv.width && !c.active) { const r = c.el.getBoundingClientRect(); if (r.bottom < -2 * innerHeight || r.top > 3 * innerHeight) { c.cv.width = c.cv.height = 0; c.size = ''; } }
  kick();
}

// ---- contents: the section being read. A section that opens inside a stage has been reached once that stage is
// pinned and has got to the section's stop (its captions all sit in the same place, so their position says nothing)
// (links are the sections and their parts, in page order: the last one reached is where the reader is)
const tocEl = document.getElementById('toc'), tocDot = tocEl.querySelector('.toc-dot'), tocSecs = [...tocEl.querySelectorAll('.toc-sec')];
const stopOf = (el) => { const st = el?.closest('.walk-step'), w = st && walks.find((x) => x.el.contains(st)); return { w, i: w ? w.steps.findIndex((x) => x.el === st) : -1 }; };
const tocLinks = [...tocEl.querySelectorAll('a[href^="#"]')], heads = tocLinks.map((a) => {
  const h = document.getElementById(a.getAttribute('href').slice(1));
  return { h, ...stopOf(h) };
});
// ---- links to a place on the page (the contents, a deep dive's skip, a link in the text): the address follows, so it
// can be shared and Back returns. A heading in the column is where it stands; one in a stage's caption has no place
// of its own (the captions share one spot), so its link goes to the scroll position of that stop (the stages' own,
// zones()). An address opened fresh lands the same way once the page is laid out.
function placeOf(el) {
  const { w, i } = stopOf(el);
  if (w) { const y = w.beats ? stopAt(w, i) : null; return y ?? Math.round(w.el.getBoundingClientRect().top + scrollY); }
  const beat = el.closest('.seq .beat'), seg = beat && seqs.flatMap((q) => q.segs).find((x) => x.el.contains(beat));
  if (seg) { const b = beat.getBoundingClientRect(), x = seg.q.states.find((y) => y.beat === beat); return Math.round(scrollY + b.top - (x?.T || 0) + (b.height - beat.firstElementChild.offsetHeight) * .85); }
  return Math.max(0, Math.round(el.getBoundingClientRect().top + scrollY - Math.min(80, innerHeight * .1) - pinnedOver(el)));   // (pinnedOver: below a run's pinned drawing)
}
// (the page places itself on Back and Forward: the browser's own restoring would put it back where a Contents jump had
// landed when Explore closes, which steps back in history)
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
let lastHash = location.hash;
function go(hash, focus) {
  lastHash = hash;
  let el = null; try { el = hash.length > 1 && document.getElementById(decodeURIComponent(hash.slice(1))); } catch (e) {}
  if (!el) return false;
  scrollTo({ top: el.id === 'top' ? 0 : placeOf(el), behavior: 'instant' });
  if (focus) { if (!el.matches('a[href],button,input,[tabindex]')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
  return true;
}
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#"]'); if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const hash = a.getAttribute('href');
  if (a.hasAttribute('data-again')) { e.preventDefault(); tocOpen(false); scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' }); document.getElementById('askin')?.focus({ preventScroll: true }); return; }
  if (!document.getElementById(decodeURIComponent(hash.slice(1)))) return;
  e.preventDefault(); tocOpen(false);
  if (location.hash !== hash) history.pushState(null, '', hash);
  go(hash, true);
});
addEventListener('popstate', () => { if (location.hash && location.hash !== lastHash) go(location.hash); });   // (closing Explore steps back to the same address: stay)
// ---- below 1401 px the contents have no room of their own: a pill naming the section opens them over the page; a
// line of reading progress runs along the top, and a button goes back to the top
const pill = document.getElementById('tocpill'), totop = document.getElementById('totop'), readbar = document.getElementById('readbar');
const nSecs = tocSecs.filter((s) => s.querySelector('.toc-top')?.getAttribute('href') !== '#at-a-glance').length;
function tocOpen(on) {
  if (!pill || on === document.body.classList.contains('tocopen')) return;
  document.body.classList.toggle('tocopen', on); pill.setAttribute('aria-expanded', on);
  if (on) { placeDot(); (tocEl.querySelector('a.on:not(.toc-top)') || tocEl.querySelector('a.on') || tocLinks[0])?.focus({ preventScroll: true }); }
}
pill?.addEventListener('click', () => { const on = !document.body.classList.contains('tocopen'); tocOpen(on); if (!on) pill.focus(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('tocopen')) { tocOpen(false); pill.focus(); } });
document.addEventListener('pointerdown', (e) => { if (document.body.classList.contains('tocopen') && !tocEl.contains(e.target) && !pill.contains(e.target)) tocOpen(false); });
totop?.addEventListener('click', () => { scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' }); document.getElementById('top')?.setAttribute('tabindex', '-1'); document.getElementById('top')?.focus({ preventScroll: true }); });
// (the whole build at the foot of the page opens the explorer on a click: the keyboard can open it too)
function placeDot() {   // the dot beside the place (offsets summed up to the list: offsetTop alone is relative to the open section)
  const a = tocLinks[tocCur]; if (!a || !a.offsetHeight) return;
  let y = a.offsetHeight / 2; for (let e = a; e && e !== tocEl; e = e.offsetParent) y += e.offsetTop;
  tocDot.style.top = y + 'px';
}
let tocCur = -2;
function contents() {
  document.body.classList.toggle('reading', scrollY > innerHeight * .6);   // the contents stay away until the opening is behind
  { const h = document.querySelector(document.documentElement.classList.contains('landing') ? '#top' : '#hscreen'), r = h?.getBoundingClientRect(); document.body.classList.toggle('overhero', !!r && r.bottom > 70 && r.top < innerHeight); }   // (nor over the edge-to-edge opening picture)
  if (readbar) { const max = document.documentElement.scrollHeight - innerHeight; readbar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0})`; }
  let cur = -1;
  heads.forEach(({ h, w, i }, n) => {
    if (!h) return;
    const top = w ? w.el.getBoundingClientRect().top : h.getBoundingClientRect().top, line = innerHeight * .4;
    if (w ? top < line && (w.on >= i || w.el.getBoundingClientRect().bottom < line) : top < line) cur = n;
  });
  if (cur === tocCur) return;
  tocCur = cur;
  // the section being read opens to its parts; the dot hops to the place (the list's layout changes at once, so the
  // place is measured after it has)
  const a = tocLinks[cur] || null, sec = a?.closest('.toc-sec') || null, top = sec?.querySelector('.toc-top');
  tocSecs.forEach((x) => x.classList.toggle('open', x === sec));
  tocLinks.forEach((x) => x.classList.toggle('on', x === a || x === top));
  tocEl.classList.toggle('has-dot', !!a);
  tocLinks.forEach((x) => (x === a ? x.setAttribute('aria-current', 'location') : x.removeAttribute('aria-current')));
  placeDot();
  // the pill names the section: "☰ Embeddings · 5 of 14"
  if (pill) {
    const k = sec ? tocSecs.indexOf(sec) : -1, lab = top?.textContent || 'Contents', b = document.createElement('b'), s = pill.firstElementChild;
    b.textContent = lab; s.replaceChildren('☰ ', b, k >= 0 && k < nSecs ? ` · ${k + 1} of ${nSecs}` : '');
    pill.setAttribute('aria-label', `Contents: ${lab}${k >= 0 && k < nSecs ? `, section ${k + 1} of ${nSecs}` : ''}`);
  }
}

// ---- a figure or a chart that has been scrolled past is simply there: finished, and it stays finished. Only one coming
// into view for the first time plays. (Checked on every scroll, so a fast scroll or a jump from the contents cannot
// leave one half-played or still blank above the reader. The stops in the game do replay: they are places.)
const charts = [...document.querySelectorAll('figure.chart')];
function passed() {   // (the drawings see to this themselves: aimFig, aimRun)
  for (const c of charts) if (!c.classList.contains('in') && c.getBoundingClientRect().bottom < 0) c.classList.add('in', 'still');
}
addEventListener('scroll', () => { layout(); contents(); passed(); starts(); seqAim(); }, { passive: true });
// ---- a full-window recording (the fly-over): loaded as it comes near, played while most of it is on screen, from the
// start each time it comes back into view
for (const v of document.querySelectorAll('.flyover video')) {
  // it comes up out of the page and goes back into it: faded in as it rises to fill the window, out as it leaves (by
  // the scroll position alone)
  const sec = v.closest('.flyover'), pin = v.closest('.fly-pin') || v;
  const fade = () => { const r = sec.getBoundingClientRect(), H = innerHeight; if (r.bottom < -H || r.top > 2 * H) return;
    const o = reduced ? 1 : Math.min(clamp01(1 - r.top / (H * .8)), clamp01(r.bottom / (H * .8))); pin.style.opacity = o.toFixed(3); };
  addEventListener('scroll', () => requestAnimationFrame(fade), { passive: true }); addEventListener('resize', fade); fade();
  const near = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && !v.src) { v.src = v.dataset.src; near.disconnect(); } }, { rootMargin: '150% 0px' });
  near.observe(v);
  let was = false;
  new IntersectionObserver((es) => { for (const e of es) { const on = e.intersectionRatio >= .6; document.body.classList.toggle('inflyover', on); if (on && !was) { if (!v.src) v.src = v.dataset.src; v.currentTime = 0; v.play().catch(() => {}); } else if (!on && was) v.pause(); was = on; } }, { threshold: [0, .6] }).observe(v);
}
// ---- a recording in one column (build_inline.py SOLO_VIDEO): loads as it comes near, plays while in view
{ const io = new IntersectionObserver((es) => { for (const e of es) { const v = e.target; if (e.isIntersecting) { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); } else v.pause(); } }, { threshold: .25 });
  document.querySelectorAll('.solo-video video').forEach((v) => {
    io.observe(v);
    const marks = TOKENS[(v.dataset.src.match(/([^/.]+)(?:\.panel)?\.mp4$/) || [])[1]];   // (the real-time screen: its newest token ringed)
    if (marks) { const fr = document.createElement('div'); fr.className = 'vframe sv-frame'; v.parentElement.append(fr); tokenRings(v, fr, marks); }
  }); }
// ---- charts are simply there (nothing on the page plays on its own as it comes into view)
// ---- "Run it": the opening's prompt box runs the real model in the browser and shows it live on the build (the scroll
// page's machine view, on the old map component). Its 11 MB of weights and layout load only when someone runs a
// prompt; the attention figures then show the reader's prompt instead of "TELL ME A JOKE" (the same bit-exact numbers,
// recomputed here).
// landing options (preview): index.html?landing=1, 2, 3 or 5 picks one, 1a to 1e option 1 with its numbers shown another way (the classes are
// set in the head), ?landing=0 the opening as it is; a row of links at the window's foot switches between them.
// Option 1 and its variants play a recording of the screen.
{
  const q = /[?&]landing=(0|[1235][a-e]?)(?![\w])/.exec(location.search), pic = document.getElementById('lpic');
  if (q && pic) {
    const n = q[1];
    if (n[0] === '1') {
      const v = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, poster: 'assets/video/chat_v3_joke.jpg', src: 'assets/video/chat_v3_joke.mp4' });
      v.autoplay = !matchMedia('(prefers-reduced-motion: reduce)').matches; pic.append(v);
    }
    const names = [['0', 'Current'], ['1', '1 · Screen band'], ['1a', '1a · One line'], ['1b', '1b · Divided'], ['1c', '1c · Ruled row'], ['1d', '1d · Pills'], ['1e', '1e · No numbers'],
      ['2', '2 · From above'], ['3', '3 · Close-up'], ['5', '5 · Big number']];
    const bar = Object.assign(document.createElement('nav'), { className: 'lswitch' }); bar.setAttribute('aria-label', 'Landing options');
    bar.innerHTML = names.map(([i, s]) => `<a href="?landing=${i}"${i === n ? ' aria-current="true"' : ''}>${s}</a>`).join('');
    document.body.append(bar);
    // the words come back when the live view closes
    let was = false;
    new MutationObserver(() => { const h = document.documentElement.classList, on = h.contains('machine-open'); if (was && !on && h.contains('landing-run')) h.remove('landing-run'); was = on; })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }
}
const askForm = document.getElementById('askform'), askIn = document.getElementById('askin'), hostEl = document.getElementById('host');
if (askForm && hostEl && stageHost) try {   // (if the live view cannot start, the page still reads: only Run it is lost)
  const $ = (id) => document.getElementById(id), wide = matchMedia('(min-width:900px)');
  const stage = stageHost;
  const band = () => {   // the free band between the live view's top bar and bottom readout
    const H = innerHeight; let y0 = 0, y1 = H;
    for (const el of document.querySelectorAll('#machine .m-top, #machine .m-bottom')) {
      const b = el.getBoundingClientRect(); if (!b.height) continue;
      if (b.top + b.height / 2 < H / 2) y0 = Math.max(y0, b.bottom + 8); else y1 = Math.min(y1, b.top - 8);
    }
    return [y0, y1];
  };
  // the opening's picture opens into the live map: the camera starts exactly where the picture was taken (the live
  // view's own frame, harness/hero_live.cjs: centred on x -510.25, y 965, 110 tiles across a 1920 x 1080 frame), lined
  // up with the picture where it is on the page, and then pulls back to the whole build. (y 965 is the build's middle
  // row: the window around the picture is then the build too, and the pull-back starts where the picture left off)
  const HERO = { cx: -510.25, cy: 965, tiles: 110, w: 1920, h: 1080 };
  // the camera's view that lines the build up with the picture where it is on the page (r: the picture's rectangle)
  const heroView = (r) => { const W = innerWidth, H = innerHeight, s = Math.max(r.width / HERO.w, r.height / HERO.h), k = s * HERO.w / HERO.tiles;   // px per tile on the page
    return [HERO.cx + (W / 2 - (r.left + r.width / 2)) / k, HERO.cy + (H / 2 - (r.top + r.height / 2)) / k, W / k]; };
  // the picture is the live view's own first frame (the same tiles, drawn the same way: harness/hero_live.cjs), so the
  // hand-over changes nothing: the live view is drawn under it, the picture goes, and the view opens out of the
  // picture's rectangle (its rounded corners too) to fill the window
  const flyInto = (im, r, v) => {
    const W = innerWidth, H = innerHeight, g = stage.game, ease = 'cubic-bezier(.65,0,.35,1)', rad = getComputedStyle(im).borderTopLeftRadius;
    stage.resize?.(); stage.setView(v);
    const c = im.cloneNode(); c.removeAttribute('id'); c.className = 'hfly';
    Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', objectFit: 'cover', margin: 0, borderRadius: rad, transition: 'none' });
    document.body.append(c);
    g.style.transition = 'none'; g.style.opacity = '1';
    g.style.clipPath = `inset(${Math.max(0, r.top)}px ${Math.max(0, W - r.right)}px ${Math.max(0, H - r.bottom)}px ${Math.max(0, r.left)}px round ${rad})`; g.getBoundingClientRect();
    // (two frames: the live view has drawn under the picture before the picture goes)
    requestAnimationFrame(() => requestAnimationFrame(() => {
      c.remove();
      g.style.transition = `clip-path 1s ${ease}`; g.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
      setTimeout(() => { g.style.transition = ''; g.style.clipPath = ''; g.style.opacity = ''; }, 1050);
    }));
  };
  // a landing option's picture: where its image lies on the page (it may be cut to its box) and the stretch of the
  // world across the image's width. 2 and 5: the build from above (assets/landing/aerial.jpg: its floor measured in the
  // picture against V3). 3: the output head close up (the v3_head shot). 1: the screen's recording, whose upper row is
  // the screen's first two lines side by side (harness/record_chat.py), so the view starts on the screen itself.
  const LAND = { 1: { w: 1920, h: 300, x: -890.4, y: 1066.7, tiles: 38.3, px: 0, py: .5 }, 2: { w: 1600, h: 792, x: -932.6, y: 642.5, tiles: 1500, top: true },
    3: { w: 2400, h: 1350, x: 482.75, y: 776.453, tiles: 37.5, px: .5, py: .5 }, 5: { w: 1600, h: 792, x: -932.6, y: 642.5, tiles: 1500, px: .5, py: .3 } };
  const landPic = () => {
    const L = LAND[+(/\blanding-(\d)/.exec(document.documentElement.className) || [])[1]], el = document.getElementById('lpic'); if (!L || !el) return null;
    const r = el.getBoundingClientRect(); if (!r.width || r.bottom <= 0 || r.top >= innerHeight) return null;
    const s = L.top ? r.width / L.w : Math.max(r.width / L.w, r.height / L.h), iw = L.w * s, ih = L.h * s;   // (top: the full width, from the top; else it covers its box)
    const il = L.top ? r.left : r.left + (r.width - iw) * L.px, it = L.top ? r.top : r.top + (r.height - ih) * L.py, k = iw / L.tiles;   // px per tile
    return { el, r, L, s, il, it, view: [L.x + (innerWidth / 2 - il) / k, L.y + (innerHeight / 2 - it) / k, innerWidth / k] };
  };
  // the picture is a photo of the build, the live view a drawing of it: the live view is drawn lined up under a copy of
  // the picture, which dissolves; a picture smaller than the window opens out to it as it goes
  const dissolveInto = (p) => {
    const W = innerWidth, H = innerHeight, g = stage.game, ease = 'cubic-bezier(.65,0,.35,1)', { el, r } = p;
    stage.resize?.(); stage.setView(p.view);
    const c = document.createElement('div'), rad = getComputedStyle(el).borderTopLeftRadius; c.className = 'hfly lfly';
    Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: rad });
    const vid = el.querySelector('video');
    if (vid && vid.videoWidth) {   // (the recording's frame as it is now)
      const cv = document.createElement('canvas'), d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
      try { cv.getContext('2d').drawImage(vid, (p.il - r.left) * d, (p.it - r.top) * d, p.L.w * p.s * d, p.L.h * p.s * d); } catch (e) {}
      c.append(cv);
    } else {
      const cs = getComputedStyle(el), sh = getComputedStyle(el, '::after').backgroundImage;
      Object.assign(c.style, { backgroundColor: cs.backgroundColor, backgroundImage: cs.backgroundImage, backgroundSize: `${p.L.w * p.s}px auto`, backgroundPosition: `${p.il - r.left}px ${p.it - r.top}px` });
      if (sh && sh !== 'none') { const i = document.createElement('i'); i.style.backgroundImage = sh; c.append(i); }
    }
    document.body.append(c);
    g.style.transition = 'none'; g.style.opacity = '1';
    g.style.clipPath = `inset(${Math.max(0, r.top)}px ${Math.max(0, W - r.right)}px ${Math.max(0, H - r.bottom)}px ${Math.max(0, r.left)}px round ${rad})`; g.getBoundingClientRect();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      c.style.opacity = '0';
      g.style.transition = `clip-path 1s ${ease}`; g.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
      setTimeout(() => { c.remove(); g.style.transition = ''; g.style.clipPath = ''; g.style.opacity = ''; }, 1050);
    }));
  };
  // the tiles that hand-over and the pull-back after it need, asked for once the page has loaded
  const ahead = () => {
    const im = document.querySelector('#hscreen img'); if (!im) return;
    const b = im.getBoundingClientRect(); if (!b.width) return;   // (a landing option without this picture)
    const r = { left: b.left, width: b.width, height: b.height, top: b.top + scrollY };
    const v = heroView(r), [vx, vy, vw, vh] = stage.V3, mid = [vx + vw / 2, vy + vh / 2, vw * 1.06];
    stage.prefetch?.(v, innerWidth, innerHeight);
    stage.prefetch?.(mid, innerWidth, innerHeight);
    stage.prefetch?.([(v[0] + mid[0]) / 2, (v[1] + mid[1]) / 2, Math.sqrt(v[2] * mid[2])], innerWidth, innerHeight);   // (half-way out)
  };
  const idle = () => (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(ahead, { timeout: 2500 });
  if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
  askIn.addEventListener('input', () => { askIn.value = askIn.value.toUpperCase().replace(/[^A-Z0-9 .?!]/g, ''); });
  let machine = null, mod = null;
  askForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = (askIn.value || askIn.dataset.default || '').trim(); if (!v) return;   // an empty box runs the default prompt
    if (!wide.matches) askIn.blur();
    try {
      if (!machine) {
        mod = await import('../../machine/machine.mjs');
        machine = mod.createMachine(stage, {
          root: $('machine'), status: $('m-status'), screen: $('m-screen'), tick: $('m-tick'), play: $('m-play'), top: $('m-top'),
          close: $('m-close'), sub: $('m-sub'), skip: $('m-skip'), tip: $('m-tip'), follow: $('m-follow'), details: $('m-details'),
          pauseBtn: $('m-pause'), legend: $('m-legend'), speedBtns: [...document.querySelectorAll('#machine [data-s]')],
        });
      }
      const im = document.querySelector('#hscreen img, #hscreen video'), r0 = im?.getBoundingClientRect();
      const fly = !!(r0 && r0.bottom > 0 && r0.top < innerHeight) && !document.documentElement.classList.contains('machine-open');
      // (a reader quicker than the tiles: the picture waits for them, at most 0.8 s)
      if (fly) await Promise.race([stage.prefetch?.(heroView(r0), innerWidth, innerHeight), new Promise((res) => setTimeout(res, 800))]);
      // a landing option: its words fade first, then its picture dissolves into the live view
      let lp = !fly && !document.documentElement.classList.contains('machine-open') && landPic();
      if (lp) {
        document.documentElement.classList.add('landing-run');
        await Promise.all([new Promise((res) => setTimeout(res, 280)), Promise.race([stage.prefetch?.(lp.view, innerWidth, innerHeight), new Promise((res) => setTimeout(res, 800))])]);
        lp = landPic();
      }
      const r = im?.getBoundingClientRect();
      ['--ft', '--fr', '--fb', '--fl'].forEach((k) => $('game').style.setProperty(k, '0px'));
      const opened = machine.open(v, { hold: fly || lp ? 1150 : 0 });
      if (fly) flyInto(im, r, heroView(r));
      if (lp) dissolveInto(lp);
      await opened;
      const M = mod.getModel?.();
      if (M) {   // every drawing that follows the model's numbers switches to the reader's prompt
        const [{ attnScene }, { mlpScene }, { headScene }, emb] = await Promise.all(['attn', 'mlp', 'head', 'embed'].map((n) => import(`../scroll/data/${n}.mjs`)));
        if (data.embed) Object.assign(data, emb.default(M, { prompt: v }));
        if (data.attn) data.attn = attnScene(M, v, data.attn.l, data.attn.h);
        if (data.mlp) data.mlp = mlpScene(M, v, data.mlp.l);
        if (data.head) data.head = headScene(M, v);
        redraw();
      }
    } catch (err) { fail(err); }
  });
} catch (err) { console.warn('Run it is unavailable:', err); }
// a picture held still mid-window would let the next block come into view below it before it lets go: the next
// block stays hidden while the picture is held, and fades in over the first stretch of scroll after it lets go
let peek = [];
function noPeek() {
  for (const p of peek) p.next.style.opacity = '';
  peek = [];
  for (const el of document.querySelectorAll('.seq, .walk.beats, .spreads > .row:not(.bare), .spreads > .walk.short')) {   // (and a part held beside its words)
    const v = el.querySelector(':scope > .seq-vis, :scope .wcen-box, :scope.short > .walk-pin, :scope .walk-stage, :scope > .vis'); if (!v || getComputedStyle(v).position !== 'sticky') continue;
    let next = el.nextElementSibling; while (next && !next.offsetHeight) next = next.nextElementSibling; if (!next) continue;
    peek.push({ el, v, next, top: parseFloat(getComputedStyle(v).top) || 0 });
  }
  peekScroll();
}
function peekScroll() {
  for (const p of peek) {
    const nt = p.next.getBoundingClientRect().top; if (nt > innerHeight) { if (p.o !== '') p.next.style.opacity = p.o = ''; continue; }
    const vt = p.v.getBoundingClientRect().top, held = Math.abs(vt - p.top) < 1.5 && p.el.getBoundingClientRect().top < p.top - 1;
    const o = held ? 0 : Math.min(1, Math.max(0, (p.top - vt) / 160));
    const os = o >= 1 ? '' : o.toFixed(3); if (p.o !== os) p.next.style.opacity = p.o = os;
  }
}
addEventListener('scroll', peekScroll, { passive: true });
const resize = () => { figs.forEach(size); seqs.forEach(seqSize); place(); layout(); noPeek(); contents(); starts(); seqAim(); kick(); };
addEventListener('resize', resize);
// pinch-zoom: once it settles, redraw everything at the new zoom
{ let zt = 0, zs = visualViewport?.scale || 1; visualViewport?.addEventListener('resize', () => { clearTimeout(zt); zt = setTimeout(() => { const z = visualViewport.scale; if (Math.abs(z - zs) < .05) return; zs = z; figs.forEach(size); seqs.forEach(seqSize); document.querySelectorAll('.shot').forEach((b) => b._hd?.()); camDirty = true; kick(); }, 180); }); }
ready = true;
// (set up after all, though an error on the way had handed the reader the plain text: the stages come back)
if (downT && !document.documentElement.classList.contains('js')) { document.documentElement.classList.add('js'); document.getElementById('err').hidden = true; }
await document.fonts.ready; resize(); passed(); starts();
const landed = location.hash && go(location.hash) ? scrollY : -1;   // a link to a place: landed on now the page is laid out

// charts' tooltips and tables, the tokenizer and the attention widget
try { const { initWidgets } = await import('../widgets.mjs'); await initWidgets('assets/app/data.json'); } catch (err) { console.warn('widgets:', err); }
if (landed >= 0 && Math.abs(scrollY - landed) < 2) go(location.hash);   // (again, in case the widgets moved it, unless the reader has moved on)
