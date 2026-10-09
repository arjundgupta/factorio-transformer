// The front page, in the inline format (index.html, built by build_inline.py). Two kinds of stretch alternate down the page:
//   reading: one column, scrolled freely. Each figure sits under the sentences that introduce it and plays itself
//     once when it is properly in view, ending on the finished drawing (click it to play again);
//   the game: the page locks into a stage. The view is pinned to the window and each scroll moves one stop (the
//     camera flies there, as on the original page); the words for the stop are a caption that sits still beside it.
//     Past the last stop the page scrolls on.
// Figures are the scroll scenes' own modules (app/scroll/scenes), each showing a run of their steps (data-from,
// data-to), starting from the earlier steps named in data-on.
// The side-by-side edition (side.html, built by build_side.py, laid out by app/side/side.css) runs on this same code:
// SIDE marks what it does differently (one push is one stop, stages only as tall as their pictures, single views that
// are not pinned, and drawings that hold still and move through their states as their texts scroll by).
import { VW, VH, K, ease } from '../scroll/kit.mjs';
import { initStage } from '../stage.mjs';
import { vectorsSVG } from '../vecdraw.mjs';
import { makeWorld } from '../scroll/scenes/worldcam.mjs';

const PACE = 1, GAP = .12, LEAD = .05, SPEED = 1.3, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SIDE = document.body.classList.contains('side'), wideWin = matchMedia('(min-width:900px)');   // (SIDE: this is the side-by-side page, side.html)
const fail = (e) => { const b = document.getElementById('err'); if (b) { b.hidden = false; b.textContent = 'inline.mjs: ' + (e?.message || e); } console.error(e); };
addEventListener('error', (e) => fail(e.error || e.message)); addEventListener('unhandledrejection', (e) => fail(e.reason));

const [meta, scenes] = await Promise.all(['assets/app/meta.json', 'assets/app/scenes.json'].map((u) => fetch(u).then((r) => r.json())));
const data = { ...meta, ...scenes }, figs = [], canvases = [], seqs = [], IM = {};
let camDirty = true, raf = 0, last = performance.now(), ready = false;
function kick() { if (!raf) raf = requestAnimationFrame(frame); }   // (declared up here: modules and images ask for a redraw while the page is still being set up)
const redraw = () => { for (const f of figs) f.dirty = true; for (const c of canvases) c.dirty = true; for (const q of seqs) q.dirty = true; camDirty = true; kick(); };
function img(name, need = 0, vec = false) {   // the 1280 px copy first, then the full picture (cut-outs on white); need: device px per game tile wanted
  const sd = data.shots?.[name]; if (sd?.have === false) return null;
  if (vec && sd?.vec) {   // the copy without its rendered wires (at 128 px per tile), for views that draw the wires as vectors
    let v = IM[name + ':vec'];
    if (!v) {
      v = IM[name + ':vec'] = { sm: new Image(), full: null }; v.sm.src = `assets/white/shots/sm/${name}.webp`;
      v.sm.decode().then(() => { v.sm._ok = 1; redraw(); const f = new Image(); f.src = `assets/white/shots/vec/${name}.avif`; f.decode().then(() => { f._sm = v.sm; f._vec = 1; v.full = f; redraw(); }).catch(() => {}); }).catch(() => {});
    }
    return v.full || (v.sm._ok ? v.sm : null);
  }
  let e = IM[name];
  if (!e) {
    e = IM[name] = { sm: new Image(), full: null }; e.sm.src = `assets/white/shots/sm/${name}.webp`;
    e.sm.decode().then(() => { e.sm._ok = 1; redraw(); const f = new Image(); f.src = `assets/white/shots/${name}.avif`; f.decode().then(() => { f._sm = e.sm; e.full = f; redraw(); }).catch(() => {}); }).catch(() => {});
  }
  // zoomed past the page copy: the full-sharpness master (128 px per tile), once
  if (need && sd?.hd && e.full && !e.hd && need > e.full.naturalWidth / sd.rect[2] * 1.1) {
    const h = e.hd = new Image(); h.src = `assets/white/shots/hd/${name}.avif`; h.decode().then(() => { h._ok = 1; h._sm = e.sm; redraw(); }).catch(() => {});
  }
  return (e.hd?._ok && e.hd) || e.full || (e.sm._ok ? e.sm : null);
}

// ---- the scene modules this page uses
const mods = {};
for (const name of new Set([...document.querySelectorAll('[data-vis]')].map((e) => e.dataset.vis))) {
  try { mods[name] = (await import(`../scroll/scenes/${name}.mjs`)).default; mods[name].init?.({ data, kick: redraw, img, panel: document.body }); } catch (err) { fail(err); }
}
const list = (s) => (s || '').split(',').filter(Boolean).map(Number);
const drawMod = (g, m, c, now, W, H, dpr) => {   // one module on one canvas: its own box fitted into W x H (or the whole canvas, for the map views)
  const a = (s) => c.a[s] || 0, S = { step: c.k, a, e: (s) => ease(a(s)), p: c.p || 0, t: now / 1000, W, H, dpr, data, img, kick: redraw, vk: 1, mobile: false };
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); K.boost = 1;
  if (!m.world) {
    const [b0, b1] = c.box, k = Math.min(W / VW, H / (b1 - b0)); S.vk = k;
    g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W - VW * k) / 2, dpr * ((H - (b1 - b0) * k) / 2 - b0 * k));
  }
  try { m.draw(g, S); } catch (err) { fail(err); }
};

// ---- figures: a canvas each, playing steps from..to of one scene module
for (const el of document.querySelectorAll('figure.fig')) {
  const m = mods[el.dataset.vis]; if (!m) continue;
  const from = +el.dataset.from || 0, to = el.dataset.to ? +el.dataset.to : from, cv = document.createElement('canvas'); el.prepend(cv);
  const f = { el, cv, g: cv.getContext('2d'), m, from, to, box: el.dataset.box ? list(el.dataset.box) : m.box || [0, VH], a: new Float32Array(m.steps.length), k: from, wait: 0,
    playing: false, done: false, near: false, dirty: true, start: +el.dataset.start || 0, durs: list(el.dataset.dur) };   // durs: seconds each step takes to draw, set per figure
  f.a[from] = f.start;                                   // some scenes spend the start of a step clearing the one before
  for (const s of list(el.dataset.on)) f.a[s] = 1;       // earlier steps this figure starts from, already built
  if (reduced) { for (let s = from; s <= to; s++) f.a[s] = 1; f.k = to; f.done = true; }
  el.addEventListener('click', () => { for (let s = from; s <= to; s++) f.a[s] = 0; f.a[from] = f.start; f.k = from; f.wait = .1; f.done = false; f.playing = true; kick(); });
  figs.push(f);
}
// canvas resolution follows the real zoom, pinch-zoom included (devicePixelRatio leaves pinch out), so every
// drawing and game view re-renders sharp when you zoom in; capped by canvas size so a huge zoom can't run out of memory
const zoomDpr = (W, H) => Math.max(1, Math.min((devicePixelRatio || 1) * (visualViewport?.scale || 1), 6, Math.sqrt(32e6 / Math.max(1, W * H))));
function size(f) {
  const w = f.el.clientWidth; if (!w) return;
  f.w = w; f.h = (f.box[1] - f.box[0]) * w / VW; f.dpr = zoomDpr(w, f.h);
  f.cv.width = Math.round(w * f.dpr); f.cv.height = Math.round(f.h * f.dpr); f.cv.style.height = f.h + 'px'; f.dirty = true;
}

// ---- a drawing with several states (the side-by-side page, .seq): one canvas for a run of texts about the same scene
// module. The picture holds still beside the texts (CSS: sticky, in the middle of the window) and is always in the
// state of the text nearest the middle of the window. Moving to another state is the module's own animation: every
// step up to the state's last is on, as on the scroll page the modules were drawn for, so what two states share stays
// exactly where it is and only what differs moves. Going on, the steps play in order at their own speeds; going back,
// they come down again, last first. (A state can leave earlier steps off: those its figure on the front page starts
// without, data-on.) The crop follows the state too, so the picture is only as tall as what it shows.
for (const el of document.querySelectorAll('.seq')) {
  const m = mods[el.dataset.vis], fig = el.querySelector('.seqfig'), cv = document.createElement('canvas'); if (!m) continue;
  fig.append(cv);
  const states = [...el.querySelectorAll('.seq-step')].map((st) => {
    const d = st.dataset, from = +d.from || 0;
    return { el: st, from, to: d.to ? +d.to : from, box: d.box ? list(d.box) : m.box || [0, VH], durs: list(d.dur), start: +d.start || 0, on: d.on ? new Set(list(d.on)) : null };
  });
  const lo = states[0].from, hi = states[states.length - 1].to;
  const q = { el, fig, vis: el.querySelector('.seq-vis'), cv, g: cv.getContext('2d'), m, states, lo, hi, a: new Float32Array(m.steps.length), k: lo, J: 0, box: [...states[0].box],
    tall: Math.max(...states.map((x) => x.box[1] - x.box[0])), near: false, started: false, dirty: true, w: 0, fh: -1 };
  for (let i = 0; i < lo; i++) q.a[i] = 1;   // (whatever comes before its first state is already built)
  states[0].el.classList.add('on');
  seqs.push(q);
}
const seqOn = (q, st, i) => i <= st.to && !(st.on && i >= q.lo && i < st.from && !st.on.has(i));   // is step i on in state st
const seqState = (q, i) => q.states.findIndex((x) => i >= x.from && i <= x.to);
const seqSnap = (q) => { const st = q.states[q.J]; for (let i = q.lo; i <= q.hi; i++) q.a[i] = seqOn(q, st, i) ? 1 : 0; q.box = [...st.box]; q.k = st.to; q.dirty = true; };
function seqSize(q) {
  const w = q.fig.clientWidth; if (!w) return;
  q.w = w; q.dpr = zoomDpr(w, q.tall * w / VW);
  q.cv.width = Math.round(w * q.dpr); q.cv.height = Math.round(q.tall * w / VW * q.dpr); q.cv.style.height = q.tall * w / VW + 'px'; q.fh = -1; q.dirty = true;
  const txt = q.el.querySelector('.seq-txt'), k = w / VW, s0 = q.states[0], sN = q.states[q.states.length - 1], hOf = (x) => (x.box[1] - x.box[0]) * k;
  // The picture always locks in the middle of the window, and every text passes it there: the text column is padded so
  // that the first text is level with the picture's middle at the moment the picture locks, and the last text is at
  // the moment it lets go (each by what it is shorter than its own state of the picture). So the run is always taller
  // than the picture, however short its texts are, and the picture never leaves while a text of its own is being read.
  const wide = wideWin.matches;
  txt.style.paddingTop = (wide ? Math.max(0, (hOf(s0) - s0.el.offsetHeight) / 2) : 0) + 'px';
  txt.style.paddingBottom = (wide ? Math.max(0, (hOf(sN) - sN.el.offsetHeight) / 2) : 0) + 'px';
}
// which state each drawing is in: the text nearest the middle of the window (the first while the run is still below
// the window, the last once it is above). A drawing that has not been on screen yet stays blank until it is, then
// builds; one that is out of sight is simply put in its state.
function seqAim() {
  const H = innerHeight;
  for (const q of seqs) {
    const r = q.el.getBoundingClientRect(), fr = q.fig.getBoundingClientRect(); let J = 0, best = 1e9;
    if (r.bottom < 0) J = q.states.length - 1;
    else if (r.top < H) q.states.forEach((x, j) => { const b = x.el.getBoundingClientRect(), d = Math.abs((b.top + b.bottom) / 2 - H / 2); if (d < best) { best = d; J = j; } });
    if (J !== q.J) { q.states[q.J].el.classList.remove('on'); q.J = J; q.states[J].el.classList.add('on'); }
    q.near = fr.bottom > -200 && fr.top < H + 200;
    if (r.bottom < 0 || reduced) q.started = true;
    else if (!q.started && fr.top < H * .88 && fr.bottom > H * .1) q.started = true;
    if (q.started && (!q.near || reduced)) seqSnap(q);
  }
  kick();
}
function seqStep(q, dt) {   // one frame of a drawing on its way to its state; true while it is still moving
  const st = q.states[q.J]; let busy = false;
  for (let i = 0; i < 2; i++) {   // the crop eases to the state's
    const d = st.box[i] - q.box[i]; if (!d) continue;
    q.box[i] = Math.abs(d) < .4 ? st.box[i] : q.box[i] + d * Math.min(1, dt * 7); q.dirty = busy = true;
  }
  // (a step's own speed, as its figure on the front page plays it. Where a step opens by clearing the state before it,
  // data-start, that opening is over in a third of a second)
  const rate = (i, j) => {
    const x = q.states[j], n = i - x.from, dur = (x.durs[n] || x.durs[x.durs.length - 1] || (q.m.steps[i].dur || .7) / PACE) / SPEED;
    return n === 0 && x.start ? (q.a[i] < x.start ? x.start / .33 : (1 - x.start) / dur) : 1 / dur;
  };
  // what the state leaves off comes down first (the last step first, quickly), then what it adds plays, in order
  let i = q.hi; while (i >= q.lo && (q.a[i] <= 0 || seqOn(q, st, i))) i--;
  if (i >= q.lo) {
    const j = seqState(q, i), far = Math.max(0, j - q.J - 1);
    q.a[i] = Math.max(0, q.a[i] - dt * Math.max(2.2, rate(i, j) * 2.4) * (1 + 4 * far)); q.k = i; q.dirty = busy = true;
  } else {
    i = q.lo; while (i <= q.hi && (q.a[i] >= 1 || !seqOn(q, st, i))) i++;
    if (i <= q.hi) {
      const j = seqState(q, i), far = Math.max(0, q.J - j);   // (states passed on the way are played through quickly)
      q.a[i] = Math.min(1, q.a[i] + dt * rate(i, j) * (1 + 4 * far)); q.k = i; q.dirty = busy = true;
    }
  }
  return busy;
}
function seqDraw(q, now) {
  const k = q.w / VW, fh = (q.box[1] - q.box[0]) * k, g = q.g, a = (i) => q.a[i] || 0;
  if (Math.abs(fh - q.fh) > .25) { q.fh = fh; q.vis.style.setProperty('--fh', fh.toFixed(1) + 'px'); }
  g.setTransform(q.dpr, 0, 0, q.dpr, 0, 0); g.clearRect(0, 0, q.w, q.tall * k + 1); K.boost = 1;
  g.setTransform(q.dpr * k, 0, 0, q.dpr * k, 0, -q.dpr * q.box[0] * k);
  try { q.m.draw(g, { step: q.k, a, e: (i) => ease(a(i)), p: 0, t: now / 1000, W: q.w, H: fh, dpr: q.dpr, data, img, kick: redraw, vk: k, mobile: false, seq: true }); } catch (err) { fail(err); }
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
try { const h = document.getElementById('host'); if (h) stageHost = initStage(JSON.parse(h.textContent), { mobile: !matchMedia('(min-width:900px)').matches, host: true }); } catch (err) { console.warn('the full-screen map is unavailable:', err); }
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
{ const em = document.querySelector('.end-map'); if (em) { em.style.cursor = 'zoom-in'; em.title = 'Explore the whole build'; em.addEventListener('click', () => explore(em, { title: 'the GPT', rect: meta.V3 })); } }
let camWalk = null, camStep = -1, camSize = '';
const ONCE = new Set(['flyover_v3']);   // recordings that play through once and stop, instead of looping

const walks = [...document.querySelectorAll('.walk')].map((el) => {
  const stage = el.querySelector('.walk-stage'), layers = {}, steps = []; let cur = null;
  const layer = (key, make) => { if (!layers[key]) { layers[key] = make(); layers[key].el.classList.add('layer'); stage.append(layers[key].el); } return layers[key]; };
  for (const st of el.querySelectorAll('.walk-step')) {
    const d = st.dataset;
    if (d.world !== undefined) { if (d.nokey) cam.noKey(+d.world); steps.push({ el: st, kind: 'world', world: +d.world }); continue; }
    if (d.video) {
      const L = layer('video:' + d.video, () => { const v = document.createElement('video'); v.muted = true; v.loop = !ONCE.has(d.video); v.playsInline = true; v.preload = 'none'; v.poster = `assets/white/video/${d.video}.jpg`; v.dataset.src = `assets/white/video/${d.video}.mp4`; return { el: v, video: v, once: !v.loop }; });
      steps.push({ el: st, kind: 'video', L }); continue;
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
    const L = layer('shot:' + name, () => {
      const mk = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
      const box = mk('div', 'shot'), view = mk('div', 'shot-view'), clip = mk('div', 'shot-clip'), inner = mk('div', 'shot-in'), wash = mk('div', 'shot-wash'), key = mk('div', 'shot-key'), im = new Image(), hues = (d.hues || '').split('|');
      im.alt = sd.place || '';
      const inners = [inner], imgs = [im];
      let self = null;   // (this layer, once made: the full picture's sharpness is recorded on it when it arrives)
      im.src = `assets/white/shots/sm/${name}.webp`; const full = new Image(); full.src = sd.vec ? `assets/white/shots/vec/${name}.avif` : `assets/white/shots/${name}.avif`;   // (vec: without its rendered wires)
      if (sd.hd && !sd.vec) box._hd = () => {   // pinch-zoomed past the page copy: every copy of the picture switches to the master
        const r = view.getBoundingClientRect(), need = r.width / sd.rect[2] * (devicePixelRatio || 1) * (visualViewport?.scale || 1) * 1.6;   // (1.6: the stops zoom in on their parts)
        if (box._hdOn || !full.naturalWidth || need < full.naturalWidth / sd.rect[2] * 1.1) return;
        box._hdOn = 1; const h = new Image(); h.src = `assets/white/shots/hd/${name}.avif`; h.decode().then(() => { for (const x of imgs) x.src = h.src; }).catch(() => {});
      };
      full.decode().then(() => { for (const x of imgs) x.src = full.src; if (self) { self.ppt = full.naturalWidth / sd.rect[2]; for (const w of walks) if (w.layers['shot:' + name] === self && w.on >= 0 && w.steps[w.on]?.L === self) pose(self, w.steps[w.on], true); } }).catch(() => {});
      inner.append(im); clip.append(inner); view.append(clip, wash);
      if (sd.vec) vectorsSVG(sd.rect).then((v) => { for (const x of inners) x.append(v.cloneNode(true)); }).catch(() => {});   // wires, displays, arrows as vectors (app/vecdraw.mjs)
      // each labelled part: its outline and numbered square on the picture, and its entry in the key underneath
      const marks = sd.ann.map((n, i) => {
        const k = mk('div', 'mark'), tag = mk('i'), lab = mk('span', 'side-' + (n.side || 'above')), item = mk('div', 'key-item'), no = mk('i'), nm = mk('b'), what = mk('span');
        for (const e of [k, item]) { e.style.setProperty('--hue', hues[i] || '#141414'); e.style.setProperty('--d', (i * .12).toFixed(2) + 's'); }
        tag.textContent = no.textContent = i + 1; nm.textContent = n.k; what.textContent = n.t;
        // its own clear copy of the picture, cut to the part: it sits over the wash and fades in when the part is the subject
        const lit = mk('div', 'shot-lit'), lin = mk('div', 'shot-in'), lim = new Image(); lim.alt = ''; lim.src = im.src; lin.append(lim); lit.append(lin); inners.push(lin); imgs.push(lim);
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
      box.append(view, key); self = { el: box, view, inners, wash, key, marks, sd, name, cap: +d.cap || 0, ppt: 0, frame }; return self;
    });
    steps.push({ el: st, kind: 'photo', L, mark: d.mark === undefined ? -1 : +d.mark, label: d.label || '', zoom: +d.zoom || 0 });
  }
  const count = document.createElement('div'); count.className = 'walk-count'; el.querySelector('.walk-cap').append(count);
  // a photograph's stop can be opened full screen, to drag and zoom (the camera's stops have the camera's own button)
  // (short: a stage the page scrolls past freely instead of pinning it. One recording at its own shape, or, on the
  // side-by-side page, any stage with a single stop)
  const xb = document.createElement('button'); xb.type = 'button'; xb.className = 'wexplore'; xb.setAttribute('aria-label', 'Explore full screen'); xb.textContent = '⤢';
  stage.append(xb);
  const w = { el, stage, layers, steps, count, xb, pin: el.querySelector('.walk-pin'), off: 0, on: -1, seen: false, short: el.classList.contains('short') || el.classList.contains('solo'), world: steps.some((x) => x.kind === 'world') };
  if (SIDE && el.classList.contains('solo') && steps[0]?.kind === 'world') cam.snug(steps[0].world);   // (a small circuit with a row to itself is framed on its parts and kept compact)
  xb.onclick = () => { const s = w.steps[w.on]; if (s?.kind === 'photo') explore(stage, { shot: s.L.name, title: s.L.sd.place, rect: s.L.sd.rect, ann: s.L.sd.ann }); };
  return w;
});
// a photograph: the whole picture fitted above its key (never larger than its own sharpness allows, where a stage
// sets data-cap, in px per game tile). A stop about one part moves in on it: the picture, the outlines and each part's
// clear copy all take the same move, so they stay locked together. The wash is one even sheet over the whole picture;
// the part being talked about shows through it as its clear copy, which fades in where the part is (nothing travels).
function pose(L, s, instant) {
  const W = L.view.clientWidth, H = L.view.clientHeight; if (!W || !H) return;
  const [rx, ry, rw, rh] = L.sd.rect, [fx, fy, fw, fh] = L.frame || L.sd.rect;   // (what is fitted into the view: the whole picture, or its frame)
  const k0 = Math.min(W / fw, H / fh, L.cap || 1e9, L.ppt || 1e9), w0 = rw * k0, h0 = rh * k0;
  const m = s && s.mark >= 0 ? L.marks[s.mark] : null;
  const z = reduced || !m ? 1 : Math.max(1, Math.min(s.zoom || 1.5, L.cap ? L.cap * 1.5 / k0 : 9, L.ppt ? L.ppt * 1.15 / k0 : 9)), k = k0 * z;   // (never far past its own pixels)
  // centred if it fits; otherwise the part goes to the middle, as far as the picture's edges allow
  const at = (c, size, room) => (size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, room / 2 - c)));
  const tx = at((m ? m.n.box[0] + m.n.box[2] / 2 - rx : fx + fw / 2 - rx) * k, w0 * z, W), ty = at((m ? m.n.box[1] + m.n.box[3] / 2 - ry : fy + fh / 2 - ry) * k, h0 * z, H);
  if (instant) L.el.classList.add('still');
  for (const inner of L.inners) Object.assign(inner.style, { width: w0 + 'px', height: h0 + 'px', transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${z.toFixed(4)})` });
  const edge = (q) => { const [bx, by, bw, bh] = q.n.box; return [tx + (bx - rx) * k, ty + (by - ry) * k, bw * k, bh * k]; };
  for (const q of L.marks) {
    const [x, y, w, h] = edge(q);
    Object.assign(q.d.style, { left: x.toFixed(1) + 'px', top: y.toFixed(1) + 'px', width: w.toFixed(1) + 'px', height: h.toFixed(1) + 'px' });
    q.lit.style.clipPath = `inset(${y.toFixed(1)}px ${(W - x - w).toFixed(1)}px ${(H - y - h).toFixed(1)}px ${x.toFixed(1)}px round 3px)`;
  }
  if (instant) { void L.el.offsetWidth; L.el.classList.remove('still'); }
}
// The side-by-side page: a stage of photographs or drawings is only as tall as what it shows (its tallest picture at
// the column's width with its key, or its tallest caption), instead of a full window with the picture adrift in it.
// It is then held in the middle of the window (w.off: how far below the window's top it sits while pinned). The
// camera's stages and recordings keep the full window.
function fit(w) {
  w.off = 0; if (!SIDE || !wideWin.matches) return;
  if (w.short) {   // a single view that is a small circuit: its row is as tall as the circuit, not most of a window
    const s = w.steps.length === 1 && w.steps[0].kind === 'world' ? w.steps[0] : null, h = s && w.stage.clientWidth ? cam.fitH(s.world, w.stage.clientWidth) : null;
    if (h) w.el.style.setProperty('--sh', Math.round(Math.min(innerHeight * .8, h)) + 'px'); else w.el.style.removeProperty('--sh');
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
function place() {
  for (const w of walks) {
    fit(w);
    for (const L of Object.values(w.layers)) if (L.marks) pose(L, null, true);
    w.on = -1;
  }
}
function show(w) {
  const s = w.steps[w.on], up = s.kind === 'world' ? camPanel : s.L.el;
  w.steps.forEach((x, i) => x.el.classList.toggle('on', i === w.on));
  w.count.textContent = w.steps.length > 1 ? `${w.on + 1} / ${w.steps.length}` : '';
  w.xb.classList.toggle('on', s.kind === 'photo' && !!stageHost);
  for (const L of Object.values(w.layers)) L.el.classList.toggle('on', L.el === up);
  if (camWalk === w) camPanel.classList.toggle('on', s.kind === 'world');
  for (const L of Object.values(w.layers)) {
    if (L.video) {
      const play = w.seen && L.el === up, v = L.video;
      // a recording that plays once starts over each time its stop comes up, and rests on its last frame
      if (play && !L.playing) { if (!v.src) v.src = v.dataset.src; else if (L.once) v.currentTime = 0; v.play().catch(() => {}); }
      else if (!play && L.playing) v.pause();
      L.playing = play;
    }
    if (L.cv) { const was = L.active; L.active = w.seen && L.el === up; if (L.active && !was && L.scrub) L.p = 0; L.dirty = true; }
  }
  if (s.kind === 'canvas') s.L.k = s.step;
  if (s.kind === 'world') camDirty = true;
  // the parts drop in when their picture comes up (and are put back for the next time once it is gone)
  for (const L of Object.values(w.layers)) if (L.marks) { const here = w.full && L.el === up; for (const m of L.marks) { m.d.classList.toggle('in', here); m.item.classList.toggle('in', here); } }
  if (s.kind === 'photo') {
    s.L.marks.forEach((m, i) => {
      const on = i === s.mark, dim = s.mark >= 0 && !on;
      m.d.classList.toggle('on', on); m.d.classList.toggle('dim', dim); m.item.classList.toggle('dim', dim); m.lit.classList.toggle('on', on); if (on) m.lab.textContent = s.label;
    });
    s.L.wash.classList.toggle('on', s.mark >= 0);
    pose(s.L, s, false);
  }
}
// where each stage is on the page: the scroll positions of its first and last stops, and the distance between stops
const STEP = () => innerHeight * .7;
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
      // coming in and going out the whole stage fades, so nothing of it (a caption, a key) is left hanging at the
      // window's edge while the reading carries on
      const H = innerHeight, f = Math.max(0, Math.min(1, (H - r.top) / (H * .35), (r.bottom - H * .5 + w.off) / (H * .3)));
      w.el.style.setProperty('--vis', f.toFixed(3));
      if (f > .02 && r.top < H * .8) pinned = true;   // (the contents come back only once the stage has gone)
    }
    if (w.world && vis > most) { most = vis; active = w; }
    const best = Math.max(0, Math.min(w.steps.length - 1, Math.round((w.off - r.top) / STEP())));   // the stop the scroll position is on
    const full = vis >= Math.min(innerHeight * .6, r.height * .8);   // most of the window is the stage (or most of a small stage is in view): what drops in on arrival can start
    if (best !== w.on || seen !== w.seen || full !== w.full) { w.on = best; w.seen = seen; w.full = full; w.pending = true; }
  }
  document.body.classList.toggle('instage', pinned);
  // the one camera lives in whichever of its stages is on screen
  if (active !== camWalk) {
    // (a stage that is not pinned can still be partly on screen when the camera moves on to the next one: it keeps a
    // still of the camera's last picture, so its view is never left empty)
    if (camWalk?.short && camCv.width && camStep >= 0) {
      const gh = camWalk.ghost || (camWalk.ghost = Object.assign(document.createElement('canvas'), { className: 'layer ghost' }));
      gh.width = camCv.width; gh.height = camCv.height; gh.getContext('2d').drawImage(camCv, 0, 0); camWalk.stage.append(gh); gh.classList.add('on');
    }
    cam.activate(false); camWalk = active; camStep = -1;
    if (active) { active.ghost?.classList.remove('on'); active.stage.append(camPanel); cam.activate(true); active.pending = true; }
    camDirty = true;
  }
  for (const w of walks) if (w.pending) { w.pending = false; show(w); }
  kick();
}

// ---- stepping through a stage. Inside one, the wheel and the arrow keys move a stop at a time: the first nudge of a
// push moves one, and a long push keeps going, a stop for every 380 px of it. Coming up to a stage, the page lands
// on its first stop (or its last, from below). Before the first stop and after the last, the page scrolls freely.
// On the side-by-side page (side.html) one push is one stop, always. After the first stop of a push, the next needs
// 380 px of movement that never slackens (a wheel kept turning) and 400 ms: the dying tail of a flick does not count,
// and a flick still speeding up is not a new push. So a flick never runs through several stops, or lands on a stage
// and at once leaves its first stop. (driven: this event is no weaker than the push's running average.)
const settle = (t) => 1 - Math.pow(1 - t, 3);
let gliding = null, push = { at: 0, last: 0, acc: 0, moved: false, stepAt: 0, avg: 0 }, idle = 0;
function glide(to, ms) {
  const from = scrollY, dist = to - from; if (Math.abs(dist) < 1) return;
  const t0 = performance.now(), me = gliding = {}, dur = reduced ? 0 : ms;
  const tick = (now) => {
    if (gliding !== me) return;
    const t = dur ? Math.min(1, (now - t0) / dur) : 1;
    scrollTo({ top: from + dist * settle(t), behavior: 'instant' });
    if (t < 1) requestAnimationFrame(tick); else gliding = null;
  };
  requestAnimationFrame(tick);
}
function stepIn(z, d) {   // one stop on in direction d, if there is one
  const i = Math.round((scrollY - z.start) / STEP()), j = i + d;
  if (j < 0 || j > z.n - 1) return false;
  glide(z.start + Math.round(j * STEP()), 260); return true;
}
if (matchMedia('(min-width:900px)').matches) {
  addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || document.documentElement.classList.contains('machine-open')) return;
    const now = performance.now(), dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY, d = Math.sign(dy), y = scrollY; if (!d) return;
    // a new push: after a pause, a change of direction, or the wheel speeding up again
    const mag = Math.abs(dy), early = SIDE && now - push.stepAt < 250;
    if (now - push.at > 160 || Math.sign(push.last) !== d || (!early && mag > Math.abs(push.last) * 1.6 + 10)) push = { at: now, last: dy, acc: 0, moved: false, stepAt: push.stepAt, avg: mag };
    const driven = !SIDE || !push.moved || mag >= push.avg * .98;
    push.at = now; push.last = dy; push.avg = push.avg * .7 + mag * .3;
    const Z = zones(), z = Z.find((q) => y >= q.start - 2 && y <= q.end + 2);
    if (z) {
      const i = Math.round((y - z.start) / STEP()), out = i + d < 0 || i + d > z.n - 1;
      if (out) { if (push.moved || gliding) e.preventDefault(); return; }   // past the end: the page scrolls on, but not on the tail of the push that got here
      e.preventDefault(); push.acc = driven ? push.acc + mag : 0;
      if (driven && !gliding && now - push.stepAt > (SIDE ? (push.moved ? 400 : 300) : 180) && push.acc >= (push.moved ? 380 : 24)) { push.acc = 0; push.moved = true; push.stepAt = now; stepIn(z, d); }
      return;
    }
    // coming up to a stage: land on its first stop (or its last, from below)
    const near = d > 0 ? Z.find((q) => q.start > y && q.start - y < innerHeight * .55) : [...Z].reverse().find((q) => q.end < y && y - q.end < innerHeight * .55);
    if (near) { e.preventDefault(); if (!gliding) { push.moved = true; push.acc = 0; push.stepAt = now; glide(d > 0 ? near.start : near.end, 520); } }
    else if (gliding) e.preventDefault();
  }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName || '') || document.documentElement.classList.contains('machine-open')) return;
    const d = ['ArrowDown', 'ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey) ? 1 : ['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey) ? -1 : 0;
    if (!d) return;
    const y = scrollY, z = zones().find((q) => y >= q.start - 2 && y <= q.end + 2);
    if (z && stepIn(z, d)) e.preventDefault();
  });
}
// however the page got here (a drag of the scrollbar, a touch): once it stops inside a stage, land on the nearest stop
addEventListener('scroll', () => {
  clearTimeout(idle); if (gliding) return;
  idle = setTimeout(() => {
    if (gliding || performance.now() - push.at < 200) return;
    const y = scrollY, z = zones().find((q) => y > q.start - innerHeight * .15 && y < q.end + innerHeight * .15); if (!z) return;
    const to = z.start + Math.round(Math.max(0, Math.min(z.n - 1, Math.round((y - z.start) / STEP()))) * STEP());
    if (Math.abs(to - y) > 2) glide(to, 380);
  }, 170);
}, { passive: true });

function drawCam(now) {   // true while the camera is still moving
  const s = camWalk?.steps[camWalk.on]; if (!s || s.kind !== 'world') return false;
  const W = camWalk.stage.clientWidth, H = camWalk.stage.clientHeight, dpr = zoomDpr(W, H);
  if (!W || !H) return false;
  if (camSize !== W + 'x' + H + '@' + dpr) { camSize = W + 'x' + H + '@' + dpr; camCv.width = Math.round(W * dpr); camCv.height = Math.round(H * dpr); camDirty = true; }
  if (s.world !== camStep) { camStep = s.world; cam.onStep?.(s.world); camDirty = true; }
  if (!camDirty && !cam.live) return false;
  camG.setTransform(dpr, 0, 0, dpr, 0, 0); camG.clearRect(0, 0, W, H);
  try { cam.draw(camG, { step: s.world, a: () => 1, e: () => 1, p: 0, t: now / 1000, W, H, dpr, data, img, kick: () => { camDirty = true; kick(); }, vk: 1, mobile: false }); } catch (err) { fail(err); }
  camDirty = false;
  return cam.live;
}

// ---- one clock for everything that moves
function frame(now) {
  raf = 0; const dt = Math.min(.1, (now - last) / 1000); last = now; let busy = false;
  if (!ready) return;   // a redraw asked for while the page was still being set up: the first real frame comes at the end
  for (const f of figs) {
    if (f.playing) {
      busy = true; f.dirty = true;
      if (f.wait > 0) f.wait -= dt;
      else {
        const i = f.k - f.from, dur = (f.durs[i] || f.durs[f.durs.length - 1] || (f.m.steps[f.k].dur || .7) / PACE) / SPEED;
        // the reader sets the pace: once the figure's middle is up past the top third of the window, it hurries to its end
        const r = f.el.getBoundingClientRect(), mid = (r.top + r.bottom) / 2 / innerHeight, hurry = mid < .3 ? 1 + 10 * Math.min(1, (.3 - mid) / .3) : 1;
        f.a[f.k] = Math.min(1, f.a[f.k] + dt * hurry * (i ? 1 : 1 - f.start) / dur);
        if (f.a[f.k] >= 1) { if (f.k < f.to) { f.k++; f.wait = hurry > 1 ? 0 : GAP; } else { f.playing = false; f.done = true; } }
      }
    }
    if (f.m.live && f.near) { f.dirty = true; busy = true; }
    if (f.dirty && (f.near || !f.drawn) && f.w) { drawMod(f.g, f.m, f, now, f.w, f.h, f.dpr); f.dirty = false; f.drawn = true; }
  }
  for (const c of canvases) {   // a module's in-game view in a walk: its steps follow the paragraph (or play through, if scrubbed)
    if (!c.active) continue;
    const W = c.el.clientWidth, H = c.el.clientHeight, dpr = zoomDpr(W, H); if (!W || !H) continue;
    if (c.size !== W + 'x' + H + '@' + dpr) { c.size = W + 'x' + H + '@' + dpr; c.cv.width = Math.round(W * dpr); c.cv.height = Math.round(H * dpr); c.dirty = true; }
    for (let s = c.lo; s <= c.hi; s++) {
      const tgt = s <= c.k ? 1 : 0; if (c.a[s] === tgt) continue;
      const d = (c.m.steps[s]?.dur || .7) / PACE;
      c.a[s] = reduced ? tgt : tgt > c.a[s] ? Math.min(1, c.a[s] + dt / d) : Math.max(0, c.a[s] - dt / (d * .55)); c.dirty = true; busy = true;
    }
    if (c.scrub && c.p < 1) { c.p = reduced ? 1 : Math.min(1, c.p + dt / c.scrub); c.dirty = true; busy = true; }
    if (c.m.live) { c.dirty = true; busy = true; }
    if (c.dirty) { drawMod(c.g, c.m, c, now, W, H, dpr); c.dirty = false; }
  }
  for (const q of seqs) {
    if (!q.w) continue;
    if (q.started && q.near && seqStep(q, dt)) busy = true;
    if (q.m.live && q.near) { q.dirty = true; busy = true; }
    if (q.dirty && (q.near || q.fh < 0)) { seqDraw(q, now); q.dirty = false; }
  }
  if (drawCam(now)) busy = true;
  if (busy) kick();
}
const near = new IntersectionObserver((es) => { for (const e of es) { const f = figs.find((x) => x.el === e.target); if (f) { f.near = e.isIntersecting; f.dirty = true; } } kick(); }, { rootMargin: '200px 0px' });
// a figure starts as soon as it is properly on screen (its top an eighth of the way up the window), so nothing comes
// into view blank; read past quickly, it hurries to its end (frame)
function starts() {
  const H = innerHeight;
  for (const f of figs) {
    if (f.done || f.playing) continue;
    const r = f.el.getBoundingClientRect();
    if (r.top < H * .88 && r.bottom > H * .1) { f.playing = true; f.wait = LEAD; kick(); }
  }
}
figs.forEach((f) => near.observe(f.el));

// ---- contents: the section being read. A section that opens inside a stage has been reached once that stage is
// pinned and has got to the section's stop (its captions all sit in the same place, so their position says nothing)
// (links are the sections and their parts, in page order: the last one reached is where the reader is)
const tocEl = document.getElementById('toc'), tocDot = tocEl.querySelector('.toc-dot'), tocSecs = [...tocEl.querySelectorAll('.toc-sec')];
const tocLinks = [...tocEl.querySelectorAll('a')], heads = tocLinks.map((a) => {
  const h = document.getElementById(a.getAttribute('href').slice(1)), st = h?.closest('.walk-step'), w = st && walks.find((x) => x.el.contains(st));
  return { h, w, i: w ? w.steps.findIndex((x) => x.el === st) : -1 };
});
// a part that is a stop inside a stage has no place of its own on the page (the captions share one spot): its link
// goes to the scroll position of that stop
tocLinks.forEach((a, n) => a.addEventListener('click', (e) => {
  const { w, i } = heads[n]; if (!w || i < 1) return;
  e.preventDefault(); scrollTo(0, Math.round(w.el.getBoundingClientRect().top + scrollY) - w.off + Math.round(i * STEP()));
}));
let tocCur = -2;
function contents() {
  document.body.classList.toggle('reading', scrollY > innerHeight * .6);   // the contents stay away until the opening is behind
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
  if (a) { let y = a.offsetHeight / 2; for (let e = a; e && e !== tocEl; e = e.offsetParent) y += e.offsetTop; tocDot.style.top = y + 'px'; }   // (offsets summed up to the list: offsetTop alone is relative to the open section, and the section's opening animation would skew a measured box)
}

// ---- a figure or a chart that has been scrolled past is simply there: finished, and it stays finished. Only one coming
// into view for the first time plays. (Checked on every scroll, so a fast scroll or a jump from the contents cannot
// leave one half-played or still blank above the reader. The stops in the game do replay: they are places.)
const charts = [...document.querySelectorAll('figure.chart')];
function passed() {
  for (const f of figs) {
    if (f.done || f.el.getBoundingClientRect().bottom >= 0) continue;
    for (let s = f.from; s <= f.to; s++) f.a[s] = 1;
    f.k = f.to; f.playing = false; f.done = true; f.dirty = true;
  }
  for (const c of charts) if (!c.classList.contains('in') && c.getBoundingClientRect().bottom < 0) c.classList.add('in', 'still');
}
addEventListener('scroll', () => { layout(); contents(); passed(); starts(); seqAim(); }, { passive: true });
// ---- charts draw themselves once, when most of one is on screen
if (!reduced) {
  const seen = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }, { threshold: .2, rootMargin: '0px 0px -10% 0px' });
  for (const f of document.querySelectorAll('figure.chart')) { f.classList.add('anim'); seen.observe(f); }
}
// ---- "Run it": the opening's prompt box runs the real model in the browser and shows it live on the build (the scroll
// page's machine view, on the old map component). Its 11 MB of weights and layout load only when someone runs a
// prompt; the attention figures then show the reader's prompt instead of "TELL ME A JOKE" (the same bit-exact numbers,
// recomputed here).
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
  // the opening's screen lifts off the page and lands on the real screen in the live map
  const flyInto = (im, r) => {
    const W = innerWidth, H = innerHeight, [y0, y1] = band(), asp = r.width / r.height;
    const tw = Math.min(W * .86, (y1 - y0) * .8 * asp), th = tw / asp, tx = (W - tw) / 2, ty = (y0 + y1) / 2 - th / 2;
    // the camera starts where the picture was filmed (the screen's top row, 18.3 tiles wide from x -890.15, y 1066.85;
    // harness/record_chat.py), at the picture's own scale
    const k = tw / 18.3;
    stage.setView([-890.15 + (W / 2 - tx) / k, 1066.85 + (H / 2 - ty) / k, W / k]);
    const c = document.createElement('canvas'); c.className = 'hfly';   // the video's current frame
    c.width = im.videoWidth || 1800; c.height = im.videoHeight || 1061; try { c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); } catch (e) {}
    Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    document.body.append(c); c.getBoundingClientRect();
    c.style.transform = `translate(${tx - r.left}px, ${ty - r.top}px) scale(${tw / r.width})`;
    c.style.opacity = '0';
    setTimeout(() => c.remove(), 1600);
  };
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
      const im = document.querySelector('#hscreen video'), r = im?.getBoundingClientRect();
      const fly = !!(r && r.bottom > 0 && r.top < innerHeight) && !document.documentElement.classList.contains('machine-open');
      ['--ft', '--fr', '--fb', '--fl'].forEach((k) => $('game').style.setProperty(k, '0px'));
      const opened = machine.open(v, { hold: fly ? 1150 : 0 });
      if (fly) flyInto(im, r);
      await opened;
      const M = mod.getModel?.();
      if (M && data.attn) {
        const { attnScene } = await import('../scroll/data/attn.mjs');
        data.attn = attnScene(M, v, data.attn.l, data.attn.h);
        redraw();
      }
    } catch (err) { fail(err); }
  });
} catch (err) { console.warn('Run it is unavailable:', err); }
const resize = () => { figs.forEach(size); seqs.forEach(seqSize); place(); layout(); contents(); starts(); seqAim(); kick(); };
addEventListener('resize', resize);
// pinch-zoom: once it settles, redraw everything at the new zoom
{ let zt = 0, zs = visualViewport?.scale || 1; visualViewport?.addEventListener('resize', () => { clearTimeout(zt); zt = setTimeout(() => { const z = visualViewport.scale; if (Math.abs(z - zs) < .05) return; zs = z; figs.forEach(size); seqs.forEach(seqSize); document.querySelectorAll('.shot').forEach((b) => b._hd?.()); camDirty = true; kick(); }, 180); }); }
ready = true;
await document.fonts.ready; resize(); passed(); starts();

// charts' tooltips and tables, the tokenizer and the attention widget
try { const { initWidgets } = await import('../widgets.mjs'); await initWidgets('assets/app/data.json'); } catch (err) { console.warn('widgets:', err); }
