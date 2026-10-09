// The real world as one visual: the deep-zoom map with the in-game screenshots drawn sharp at their world positions,
// one camera that flies between steps (zoom-and-pan), numbered tags on the parts and a key to them under the picture.
// Steps (meta.worldSteps, from the page's scene markers): view:NAME (a named rectangle: the world, v3, the screen,
// v0, v1), shot:NAME (a screenshot, with its labels), toy:NAME (a small circuit built outside the mapped area).
// A step that is much wider than the panel (the whole world, all of v3, the toy circuits) is shown as a framed card
// on the paper instead of full bleed, so the map never runs past its edge.
import { createWorld } from '../world.mjs';
import { C, P, SERIF, clamp01, lerp } from '../kit.mjs';

// ---- the key to a picture's parts, in the diagram language: a numbered square, the part's name in small caps and what
// it does on the line below. The items sit side by side on the paper under the picture (wrapping to more rows when the
// panel is narrow), centred.
const KEY = { tag: 16, gap: 36, pitch: 46, h: 34, capF: `400 10.5px ${SERIF}`, txtF: `400 13px ${SERIF}`, fade: 46 };
const track = (g, on) => { if ('letterSpacing' in g) g.letterSpacing = on ? '0.08em' : '0px'; };
const sub = (t) => t.replace('_i', 'ᵢ');
let mc = null;
function keyLayout(ann, W, mobile) {
  const g = mc || (mc = document.createElement('canvas').getContext('2d')), items = ann.slice(0, 6);
  const ws = items.map((n) => {
    g.font = KEY.capF; track(g, true); const a = g.measureText(n.k.toUpperCase()).width;
    g.font = KEY.txtF; track(g, false); return KEY.tag + 9 + Math.max(a, g.measureText(sub(n.t)).width);
  });
  const room = W - (mobile ? 28 : 48);
  for (let rows = 1; ; rows++) {   // the fewest rows whose columns fit the panel
    const cols = Math.ceil(items.length / rows), cw = Array.from({ length: cols }, (_, c) => Math.max(...ws.filter((_, j) => j % cols === c)));
    const w = cw.reduce((a, b) => a + b, 0) + KEY.gap * (cols - 1);
    if (w <= room || cols === 1) return { cols, cw, w: Math.min(w, room), h: Math.ceil(items.length / cols) * KEY.pitch - (KEY.pitch - KEY.h) };
  }
}
// arriving at a step with parts: how long it plays (s) and how long it takes to undo on leaving, how far each outline
// drops (px), how white the rest goes and how much it blurs (px)
const ARRIVE = 1.1, LEAVE = .5, DROP = 14, WASH = .42, BLUR = 0,   // (no blur: on the cut-out photos it read as smear)
  easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
// part j of n: the outlines start one after another over the first half of the arrival
const arrive = (j, n, lt) => (lt == null ? 1 : clamp01((lt - (n > 1 ? j * .3 / (n - 1) : 0)) / .3));
// part colours from the language: ember, blue and ink in turn; a part marked grey (the rest) stays grey
const hues = (ann) => { let j = 0; return ann.map((n) => ({ ...n, col: n.tc === '#999999' ? P.muted : [P.ember, P.blue, P.ink][j++ % 3] })); };

const ease = (t) => (1 - Math.cos(Math.PI * clamp01(t))) / 2;
function zoomPath(p0, p1, rho = 1.3) {   // van Wijk & Nuij: [cx, cy, w] -> [cx, cy, w]
  const [ux0, uy0, w0] = p0, [ux1, uy1, w1] = p1, dx = ux1 - ux0, dy = uy1 - uy0, d2 = dx * dx + dy * dy, r2 = rho * rho, r4 = r2 * r2;
  let S, f;
  if (d2 < 1e-9) { S = Math.log(w1 / w0) / rho; f = (t) => [ux0 + t * dx, uy0 + t * dy, w0 * Math.exp(rho * t * S)]; }
  else {
    const d1 = Math.sqrt(d2), b0 = (w1 * w1 - w0 * w0 + r4 * d2) / (2 * w0 * r2 * d1), b1 = (w1 * w1 - w0 * w0 - r4 * d2) / (2 * w1 * r2 * d1);
    const q0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), q1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1); S = (q1 - q0) / rho;
    f = (t) => { const s = t * S, c0 = Math.cosh(q0), u = w0 / (r2 * d1) * (c0 * Math.tanh(rho * s + q0) - Math.sinh(q0)); return [ux0 + u * dx, uy0 + u * dy, w0 * c0 / Math.cosh(rho * s + q0)]; };
  }
  f.ms = Math.min(1300, Math.max(750, Math.abs(S) * 750)); return f;   // (quick enough to keep up with a stop per scroll)
}

export function makeWorld(meta) {
  const WORLD = meta.WORLD;
  // the build a screenshot belongs to: framing stays inside it where it can (v3, or the trainer)
  const ctxRect = (name) => (name.startsWith('trainer') ? meta.views.trainer : name.startsWith('v3') ? meta.views.v3 : null) || WORLD;
  const steps = meta.worldSteps.map((st) => {
    if (st.kind === 'view') return { ...st, rect: meta.views[st.name], title: meta.viewTitles[st.name] || st.name, ann: [] };
    const s = meta.shots[st.name];
    if (st.kind === 'toy' && s.have === false) return { kind: 'view', name: 'v3', rect: meta.views.v3, title: meta.viewTitles.v3 || 'the GPT', ann: [], fallback: true };
    return { ...st, rect: s.rect, title: s.place, ann: hues(s.ann || []), shot: st.name, toy: st.kind === 'toy', ctx: ctxRect(st.name) };
  });
  let world = null, env = null, inset = null, active = false, cur = -1, fl = null, cam = null, frame = null, labelT = 0, lastS = null, reentry = true, outLab = null, lastNow = 0, feather = 0;

  // a snug step (the side-by-side page asks for it, for a small circuit that has a panel to itself): the circuit is
  // framed on its labelled parts and half a tile around them, not on the picture's empty margins, and is drawn no
  // larger than SNUG_K px per tile, so a few entities do not sprawl; the page makes the panel only as tall as that (fitH)
  const SNUG_K = 84;
  const rectOf = (st) => {
    if (!st.snug || !st.toy || !st.ann.length) return st.rect;
    const [rx, ry, rw, rh] = st.rect, B = st.ann.map((n) => n.box), x0 = Math.max(rx, Math.min(...B.map((b) => b[0])) - .5), y0 = Math.max(ry, Math.min(...B.map((b) => b[1])) - .5);
    return [x0, y0, Math.min(rx + rw, Math.max(...B.map((b) => b[0] + b[2])) + .5) - x0, Math.min(ry + rh, Math.max(...B.map((b) => b[1] + b[3])) + .5) - y0];
  };
  const keyH = (st, W, mobile) => (st.ann.length && !st.nokey ? keyLayout(st.ann, W, mobile).h + (st.toy ? 18 : KEY.fade) : 0);
  // where step i sits on a W x H panel: the frame (panel px) the map is clipped to, and the camera [cx, cy, k]
  function layout(i, W, H, mobile) {
    const st = steps[i], [rx, ry, rw, rh] = rectOf(st), top = mobile ? 34 : 54;
    // the key's rows under the picture; a full-bleed picture also fades to white above them
    const legend = keyH(st, W, mobile);
    const vid = st.video ? (W - 36) * 300 / 1920 + 34 : 0;
    const ax = mobile ? 8 : 16, aw = W - 2 * ax, ay = top, ah = H - top - Math.max(legend, vid) - (mobile ? 8 : 14);
    if (st.shot && !st.toy) {
      // a screenshot: zoom so its labelled parts (with a margin) fill the area above the legend, between showing the
      // whole shot and covering the area with it; then keep the area inside the shot, or else inside its build
      let [bx, by, bw, bh] = st.rect;
      if (st.ann.length) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const n of st.ann) { const [x, y, w, h] = n.box; a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + w); d = Math.max(d, y + h); } [bx, by, bw, bh] = [a, b, c - a, d - b]; }
      const px = bw * .12 + 1.5, py = bh * .12 + 1.5; bx -= px; by -= py; bw += 2 * px; bh += 2 * py;
      const kFit = Math.min(aw / rw, ah / rh), kCover = Math.max(aw / rw, ah / rh), kBox = Math.min(aw / bw, ah / bh);
      // in on the labelled parts, but at most 1.6x past showing the whole shot (a tall panel would otherwise blow a wide
      // photo up until it smears), and never past the photo's own sharpness (its pixels per tile, once loaded)
      const im = env?.img?.(st.shot), ppt = im?.naturalWidth ? im.naturalWidth / rw : 1e9;
      const k = Math.max(Math.min(kFit, ppt), Math.min(kCover, kBox, kFit * 1.6, ppt));
      let cx = bx + bw / 2 - (ax + aw / 2 - W / 2) / k, cy = by + bh / 2 - (ay + ah / 2 - H / 2) / k;
      // what the whole panel shows, kept inside the shot (or else the build it belongs to) on each axis where it fits
      const [qx, qy, qw, qh] = st.ctx;
      for (const [lo, hi, lo2, hi2, axis] of [[rx, rx + rw, qx, qx + qw, 0], [ry, ry + rh, qy, qy + qh, 1]]) {
        const P = axis ? H : W, c0 = axis ? cy : cx, span = P / k, wlo = (c) => c - P / 2 / k;
        let c = c0;
        const fit = (L, Hh) => { if (span > Hh - L) return false; const l = wlo(c); if (l < L) c += L - l; else if (l + span > Hh) c -= l + span - Hh; return true; };
        if (!fit(lo, hi)) { c = c0; fit(lo2, hi2); }
        // the labelled parts must stay inside the area above the legend
        const a0 = axis ? ay : ax, a1 = axis ? ay + ah : ax + aw, b0 = axis ? by : bx, b1 = b0 + (axis ? bh : bw);
        // (the camera range that keeps them there; the fitted position is pulled into it)
        const cLo = b1 - (a1 - P / 2) / k, cHi = b0 - (a0 - P / 2) / k;
        c = cLo <= cHi ? Math.min(cHi, Math.max(cLo, c)) : c0;
        if (axis) cy = c; else cx = c;
      }
      return clampWorld({ frame: [0, 0, W, H, 12], cam: [cx, cy, k], card: false }, W, H);
    }
    let k = Math.min(aw / rw, ah / rh) * (st.kind === 'view' ? .98 : 1);
    if (st.snug && st.toy) k = Math.min(k, SNUG_K);
    // full bleed if the view stays inside the mapped world; otherwise a card exactly the size of the rectangle
    const card = st.toy || W / k > WORLD[2] || H / k > WORLD[3];
    if (card) {
      const fw = rw * k, fh = rh * k, fx = (W - fw) / 2, fy = ay + (ah - fh) / 2;
      // the camera puts the rectangle's centre on the card's centre (not the panel's)
      return { frame: [fx, fy, fw, fh, 8], cam: [rx + rw / 2, ry + rh / 2 - ((fy + fh / 2) - H / 2) / k, k], card: true };
    }
    // full bleed: the rectangle in the middle of the area, the camera kept inside the world
    return clampWorld({ frame: [0, 0, W, H, 12], cam: [rx + rw / 2, ry + rh / 2 - ((ay + ah / 2) - H / 2) / k, k], card: false }, W, H);
  }
  // keep what a frame shows inside the mapped world: zoom in if it is wider than the world, then slide it in
  function clampWorld(L, W, H) { L.cam = clampCam(L.cam, L.frame, W, H); return L; }
  function clampCam(cam, frame, W, H) {
    let [cx, cy, k] = cam; const [fx, fy, fw, fh] = frame;
    k = Math.max(k, fw / WORLD[2], fh / WORLD[3]);
    const x0 = (fx - W / 2) / k, x1 = (fx + fw - W / 2) / k, y0 = (fy - H / 2) / k, y1 = (fy + fh - H / 2) / k;
    cx = Math.max(WORLD[0] - x0, Math.min(WORLD[0] + WORLD[2] - x1, cx));
    cy = Math.max(WORLD[1] - y0, Math.min(WORLD[1] + WORLD[3] - y1, cy));
    return [cx, cy, k];
  }
  // decoded copies of the screenshots, so the first draw of a 4,000 px image doesn't stall a flight
  function bmp(name) {
    const im = env.img(name); if (!im) return null;
    if (!im._bmp && window.createImageBitmap) im._bmp = createImageBitmap(im).then((b) => { im._bm = b; env.kick(); }).catch(() => {});
    return im._bm || im;
  }

  let xbtn = null;
  function syncInset() { if (xbtn) xbtn.classList.toggle('on', active); if (inset) inset.classList.toggle('on', active && !!steps[Math.max(0, cur)]?.video); const v = inset?.querySelector('video'); if (v) { if (inset.classList.contains('on')) { if (!v.src) { v.src = v.dataset.src; v.poster = v.dataset.poster; } v.play().catch(() => {}); } else v.pause(); } }

  const mod = {
    world: true,
    steps: steps.map((s) => ({ t: s.title, c: 'muted', dur: .9 })),
    get live() { return !!fl || labelT < 1 || !!outLab || (feather > 0 && feather < 1); },
    init(e) {
      env = e; world = createWorld(e.kick);
      if (e.panel) {   // explore: the current picture full screen, to drag and zoom
        xbtn = document.createElement('button'); xbtn.type = 'button'; xbtn.className = 'wexplore'; xbtn.setAttribute('aria-label', 'Explore full screen'); xbtn.textContent = '⤢';
        xbtn.onclick = () => mod.onExplore?.(steps[Math.max(0, cur)]); e.panel.append(xbtn);
      }
      if (meta.hero?.video && e.panel) {
        inset = document.createElement('div'); inset.className = 'winset';
        const short = matchMedia('(max-width:899px)').matches;
        inset.innerHTML = `<span>${short ? 'the screen · “TELL ME A JOKE”' : 'the screen answering “TELL ME A JOKE” · 138 s of game time in 15 s'}</span>` + meta.hero.video.replace(' src=', ' data-src=');
        e.panel.append(inset);
        const v = inset.querySelector('video'); if (matchMedia('(max-width:899px)').matches && v.dataset.sm) v.dataset.src = v.dataset.sm;
      }
    },
    noKey(i) { if (steps[i]) steps[i].nokey = true; },   // this step's parts are listed by the page, not under the picture
    snug(i) { if (steps[i]) steps[i].snug = true; },
    // the panel height that step i's picture needs at panel width W (a small circuit, when snug; null for the map's views)
    fitH(i, W) { const st = steps[i]; if (!st?.snug || !st.toy) return null; const [, , rw, rh] = rectOf(st); return 54 + 14 + keyH(st, W, false) + rh * Math.min((W - 32) / rw, SNUG_K); },
    activate(on) { if (on && !active) reentry = true; active = on; syncInset(); },
    onStep(i) {
      // the title sits on the map (light) or on the paper above a card (dark)
      mod.steps[i].c = 'ink';   // the map is on white now: the title reads the same everywhere
      // prefetch the neighbours' screenshots
      for (const j of [i, i - 1, i + 1, i + 2]) if (steps[j]?.shot) bmp(steps[j].shot);
    },
    draw(g, S) {
      const { W, H, dpr } = S, mobile = !!S.mobile, now = S.t;
      // (the time since the last frame; after a pause it counts as one frame, so nothing jumps when motion resumes)
      const gap = Math.max(0, now - lastNow), dtn = gap > .1 ? 1 / 60 : gap; lastNow = now;
      // leaving a step with parts: before the camera moves, its arrival plays backwards (the wash lifts, then the
      // outlines and the key go). Stepping back to it meanwhile just lets them return.
      const want = Math.max(0, S.step);
      const leaving = want !== cur && cur >= 0 && !!cam && !fl && !reentry && steps[cur].ann.length > 0 && labelT > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (leaving) labelT = Math.max(0, labelT - dtn / LEAVE);
      const hold = leaving && labelT > 0, i = hold ? cur : want, L = layout(i, W, H, mobile);
      if (inset && steps[i].video) {   // its caption reads on whatever it sits on
        const sp = inset.querySelector('span');
        if (!sp.dataset.mode) { sp.dataset.mode = 'paper'; Object.assign(sp.style, { color: C.ink2, textShadow: 'none' }); }
      }
      // where this step comes to rest: its framing, kept inside the mapped world (the toy circuits sit outside it)
      const rest = steps[i].toy ? L.cam.slice() : clampCam(L.cam, L.frame, W, H);
      if (i !== cur || !cam) {
        const prev = cur; cur = i; syncInset();
        if (prev >= 0 && cam && labelT > 0) outLab = { i: prev, a: labelT };   // the labels of the step being left fade out
        labelT = 0;
        const fromToy = prev >= 0 && steps[prev].toy, cut = !cam || reentry || fromToy || steps[i].toy || matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (cut) { const fade = !!cam && !reentry && prev >= 0; cam = rest.slice(); frame = L.frame.slice(); fl = fade ? { fade: true, t0: now, ms: 380 } : null; }
        else {
          const path = zoomPath([cam[0], cam[1], W / cam[2]], [rest[0], rest[1], W / rest[2]]);
          fl = { path, t0: now, ms: path.ms, f0: frame.slice(), f1: L.frame, fromToy, from: prev >= 0 ? steps[prev] : null };
        }
      }
      // advance the flight
      let fade = 0;
      if (fl) {
        const t = clamp01((now - fl.t0) * 1000 / fl.ms);
        if (fl.fade) { fade = 1 - t; cam = rest.slice(); frame = L.frame.slice(); }
        else { const v = fl.path(ease(t)); cam = [v[0], v[1], W / v[2]]; frame = fl.f0.map((x, j) => lerp(x, fl.f1[j], ease(t))); }
        if (t >= 1) { fl = null; cam = rest.slice(); frame = L.frame.slice(); }
      } else { cam = rest.slice(); frame = L.frame.slice(); }
      reentry = false;
      // (a flight follows its path untouched: the map is on white, so passing over its edge shows nothing odd)
      // once the camera has landed, what is written on the picture arrives: names quickly, parts one after another
      if (!fl && !hold) labelT = Math.min(1, labelT + dtn / (steps[i].ann.length ? ARRIVE : .33));
      if (outLab) { outLab.a -= dtn / .3; if (outLab.a <= 0) outLab = null; }
      // a picture that runs past the frame melts into the page at its left and right edges (a card shows all of its picture)
      feather = L.card ? Math.max(0, feather - dtn / .4) : Math.min(1, feather + dtn / .4);
      // paper, then the frame with the map in it
      g.fillStyle = C.card; g.fillRect(0, 0, W, H);
      const [fx, fy, fw, fh, fr] = frame, [cx, cy, k] = cam;
      g.save(); g.beginPath(); g.roundRect ? g.roundRect(fx, fy, fw, fh, fr) : g.rect(fx, fy, fw, fh); g.fillStyle = '#ffffff'; g.fill(); g.clip();
      g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (H / 2 - cy * k));
      world.draw(g, cx, cy, k, W, H, dpr);
      // screenshots of this step (and the one we come from, during a flight), sharp at their place
      const vclip = [];   // the photos drawn without their rendered wires: the vectors draw them
      for (const st of fl?.from && fl.from !== steps[i] ? [fl.from, steps[i]] : [steps[i]]) {
        if (!st.shot) continue;
        const [rx, ry, rw, rh] = st.rect, im = S.img(st.shot, k * dpr, k * dpr >= 72);   // (the copy without rendered wires once vectors are drawn: past the render's own sharpness)
        if (im) {
          const sm = im._sm && rw * k * dpr < im._sm.naturalWidth * 1.2; const src = sm ? im._sm : (bmp(st.shot) || im);
          // zoomed past its own pixels, a photo coarser than the map hands over to the map's tiles (64 px per game tile)
          const ppt = im.naturalWidth / rw, mp = world.ppt(), a = mp > ppt ? Math.max(0, Math.min(1, (1.5 - k * dpr / ppt) / .5)) : 1;
          if (a > 0) { g.globalAlpha = a; g.drawImage(src, rx, ry, rw, rh); g.globalAlpha = 1; if (im._vec && !sm) vclip.push(st.rect); }
        }
        else if (st.toy) { g.strokeStyle = 'rgba(26,25,23,.25)'; g.lineWidth = 1 / k; g.setLineDash([4 / k, 4 / k]); g.strokeRect(rx, ry, rw, rh); g.setLineDash([]); }
      }
      world.overlay(g, cx, cy, k, W, H, dpr, vclip);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (feather > 0) {
        const fe = Math.min(120, fw * .1);
        for (const [x0, x1] of [[fx, fx + fe], [fx + fw, fx + fw - fe]]) {
          const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, `rgba(255,255,255,${feather})`); gr.addColorStop(.35, `rgba(255,255,255,${.72 * feather})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr; g.fillRect(Math.min(x0, x1), fy, fe, fh);
        }
      }
      const X = (x) => W / 2 + (x - cx) * k, Y = (y) => H / 2 + (y - cy) * k;
      // what is written over a step's picture, and its legend; drawn for the step being left (fading) and for this one
      const going = outLab ? [steps[outLab.i], layout(outLab.i, W, H, mobile).card, ease(clamp01(outLab.a)), null] : null, here = [steps[i], L.card, ease(labelT), labelT];
      // (lt: how far this step's arrival has played, 0..1; null for the step being left, which fades as a whole)
      const onMap = (st, card, la, lt) => {
      // named views: the builds, or v3's regions
      if (st.kind === 'view' && la > 0) {
        g.font = `400 ${mobile ? 10 : 10.5}px ${SERIF}`; track(g, true); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.shadowColor = '#fff'; g.shadowBlur = 6;   // a white halo keeps a label readable over entities
        // labels stay inside the frame and never overprint each other (short names when space is tight)
        const drawn = [];
        const label = (t, x0, y0, short, above = false) => {   // above: on the paper over the frame, not held inside it
          const at = (t) => { const w = g.measureText(t).width; return [Math.min(fx + fw - w / 2 - 6, Math.max(fx + w / 2 + 6, x0)), above ? Math.max(12, y0) : Math.min(fy + fh - 6, Math.max(fy + 15, y0)), w]; };
          const hits = ([x, y, w]) => drawn.some((d) => Math.abs(d[0] - x) < (d[1] + w) / 2 + 6 && Math.abs(d[2] - y) < 12);
          let p = at(t);
          if (hits(p) && short) { t = short; p = at(t); }
          if (hits(p)) return;
          drawn.push([p[0], p[2], p[1]]); g.fillStyle = `rgba(26,25,23,${la})`; g.fillText(t, p[0], p[1]);
        };
        if (st.name === 'world') for (const [n, x, y] of meta.builds) label(n.toUpperCase(), X(x), Y(y));
        if (st.name === 'v3') {
          const V3 = meta.V3; g.strokeStyle = `rgba(26,25,23,${.14 * la})`; g.lineWidth = 1;
          for (const b of meta.bounds) { g.beginPath(); g.moveTo(X(b), Y(V3[1])); g.lineTo(X(b), Y(V3[1] + V3[3])); g.stroke(); }
          // the region names sit above the build, clear of its entities: drawn outside the frame's clip
          g.restore(); g.save(); g.font = `400 ${mobile ? 10 : 10.5}px ${SERIF}`; track(g, true); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
          // the layers first, then the ends, which get short names if they would touch a layer label
          const regs = [...meta.regions.filter(([n]) => /^L\d/.test(n)), ...meta.regions.filter(([n]) => !/^L\d/.test(n))];
          for (const [n, x] of regs) label(n.toUpperCase(), X(x), Y(V3[1]) - 3, { Embed: 'E', Head: 'H' }[n] || null, true);
        }
        g.shadowBlur = 0; track(g, false);
      }
      // the parts: their outlines drop in one after another with numbered tags, then everything outside them
      // washes toward white, so the parts are what is left to look at
      if (st.ann.length && la > 0) {
        const all = lt == null ? la : 1, wash = (lt == null ? la : ease(clamp01((lt - .5) / .5))) * WASH;
        if (wash > 0) {
          g.save();
          for (const n of st.ann) {   // clip to the frame minus each part in turn: what remains is outside all of them
            const [bx, by, bw, bh] = n.box, x0 = X(bx), y0 = Y(by);
            g.beginPath(); g.rect(fx, fy, fw, fh); g.roundRect ? g.roundRect(x0, y0, bw * k, bh * k, 3) : g.rect(x0, y0, bw * k, bh * k); g.clip('evenodd');
          }
          if (BLUR > 0 && 'filter' in g) {   // a touch of blur on what is washed out: the canvas redrawn onto itself through the clip
            g.setTransform(1, 0, 0, 1, 0, 0); g.filter = `blur(${(BLUR * wash / WASH * dpr).toFixed(2)}px)`; g.drawImage(g.canvas, 0, 0);
            g.filter = 'none'; g.setTransform(dpr, 0, 0, dpr, 0, 0);
          }
          g.fillStyle = `rgba(255,255,255,${wash})`; g.fillRect(fx, fy, fw, fh); g.restore();
        }
        const placed = [], ins = (x, y) => [Math.min(fx + fw - 11, Math.max(fx + 11, x)), Math.min(fy + fh - 11, Math.max(fy + 11, y))];
        st.ann.forEach((n, j) => {
          const s = arrive(j, st.ann.length, lt), dy = -(1 - easeOut(s)) * DROP;
          const [bx, by, bw, bh] = n.box, x0 = X(bx), y0 = Y(by), x1 = X(bx + bw), y1 = Y(by + bh);
          // try the box's corners and edge midpoints; take the first spot at least 24 px from every tag already placed
          const cand = [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]].map(([x, y]) => ins(x, y));
          const free = (p) => placed.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= 24);
          let at = cand.find(free);
          if (!at) { at = cand[0]; for (let d = 24; d < 200 && !free(at); d += 12) at = ins(cand[0][0] + d, cand[0][1]); }
          placed.push(at);
          if (s <= 0) return;
          // a thin outline in the part's colour, on a white one that lifts it off the entities
          g.globalAlpha = all * clamp01(s * 1.6);
          g.beginPath(); g.roundRect ? g.roundRect(x0, y0 + dy, x1 - x0, y1 - y0, 3) : g.rect(x0, y0 + dy, x1 - x0, y1 - y0);
          g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3.5; g.stroke(); g.strokeStyle = n.col; g.lineWidth = 1.5; g.stroke();
          tag(g, at[0], at[1] + dy, j + 1, n.col);
          g.globalAlpha = 1;
        });
      }
      };
      const legend = (st, card, la, lt) => {
        if (!st.ann.length || st.nokey || la <= 0) return;   // (nokey: the caption beside the picture is the key)
        const all = lt == null ? la : 1, base = lt == null ? la : ease(clamp01(lt / .25));
        const key = keyLayout(st.ann, W, mobile), y0 = card ? fy + fh + 18 : H - (mobile ? 8 : 14) - key.h;
        if (!card) {   // a full-bleed picture melts into the page above the key, which then sits on clean paper
          const g0 = y0 - KEY.fade, g1 = y0 - 16, gr = g.createLinearGradient(0, g0, 0, g1);
          gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.6, `rgba(255,255,255,${.8 * base})`); gr.addColorStop(1, `rgba(255,255,255,${base})`);
          g.fillStyle = gr; g.fillRect(0, g0, W, g1 - g0); g.fillStyle = `rgba(255,255,255,${base})`; g.fillRect(0, g1, W, H - g1);
        }
        let x = (W - key.w) / 2;
        const xs = key.cw.map((w) => { const v = x; x += w + KEY.gap; return v; });
        g.save(); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        st.ann.slice(0, 6).forEach((n, j) => {
          const s = arrive(j, st.ann.length, lt); if (s <= 0) return; g.globalAlpha = all * clamp01(s * 1.6);
          const ix = xs[j % key.cols], iy = y0 + ((j / key.cols) | 0) * KEY.pitch, tx = ix + KEY.tag + 9;
          tag(g, ix + KEY.tag / 2, iy + KEY.tag / 2, j + 1, n.col, false);
          g.font = KEY.capF; track(g, true); g.fillStyle = P.ink; g.fillText(n.k.toUpperCase(), tx, iy + 12);
          g.font = KEY.txtF; track(g, false); g.fillStyle = P.ink2;
          let t = sub(n.t); const max = Math.max(40, W - tx - (mobile ? 14 : 24)); while (t.length > 4 && g.measureText(t).width > max) t = t.slice(0, -2) + '…';
          g.fillText(t, tx, iy + 31);
        });
        g.restore();
      };
      if (going) onMap(...going);
      onMap(...here);
      g.restore();
      if (going) legend(...going);
      legend(...here);
      if (fade > 0) { g.fillStyle = `rgba(255,255,255,${fade})`; g.fillRect(0, 0, W, H); }
      lastS = S;
    },
  };
  return mod;
}
// a numbered square in the part's colour; on the picture it gets a white ring, so it stands clear of the entities
function tag(g, x, y, i, c, ring = true) {
  const s = KEY.tag;
  g.save(); g.beginPath(); g.roundRect ? g.roundRect(x - s / 2, y - s / 2, s, s, 2.5) : g.rect(x - s / 2, y - s / 2, s, s);
  if (ring) { g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke(); }
  g.fillStyle = c; g.fill(); track(g, false);
  g.fillStyle = '#ffffff'; g.font = `400 11px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(String(i), x, y + 3.8); g.restore();
}
