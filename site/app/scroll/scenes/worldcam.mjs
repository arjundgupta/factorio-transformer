// The real world as one visual: the deep-zoom map with the in-game screenshots drawn sharp at their world positions,
// one camera that flies between steps (zoom-and-pan), numbered tags on the parts and a key to them under the picture.
// Steps (meta.worldSteps, from the page's scene markers): view:NAME (a named rectangle: the world, v3, the screen,
// v0, v1; some with labelled parts of their own, meta.viewAnn), shot:NAME (a screenshot, with its labels),
// toy:NAME (a small circuit built outside the mapped area).
// A step that is much wider than the panel (the whole world, all of v3, the toy circuits) is shown as a framed card
// on the paper instead of full bleed, so the map never runs past its edge.
import { createWorld } from '../world.mjs';
import { C, P, SERIF, clamp01, lerp } from '../kit.mjs';

// ---- the key to a picture's parts, in the diagram language: a numbered square, the part's name in small caps and what
// it does on the line below. The items sit side by side on the paper under the picture (wrapping to more rows when the
// panel is narrow), centred; on a phone, two columns, so the key never stacks six rows under a small picture.
const KEY = { tag: 16, gap: 36, pitch: 46, h: 34, capF: `400 10.5px ${SERIF}`, txtF: `400 13px ${SERIF}`, fade: 46 };
const track = (g, on) => { if ('letterSpacing' in g) g.letterSpacing = on ? '0.08em' : '0px'; };
const sub = (t) => t.replace('_i', 'ᵢ');
let mc = null;
function keyLayout(ann, W) {
  const g = mc || (mc = document.createElement('canvas').getContext('2d')), items = ann.slice(0, 6);
  const room = W - 48;
  const ws = items.map((n) => {
    g.font = KEY.capF; track(g, true); const a = g.measureText(n.k.toUpperCase()).width;
    g.font = KEY.txtF; track(g, false); return KEY.tag + 9 + Math.max(a, g.measureText(sub(n.t)).width);
  });
  for (let rows = 1; ; rows++) {   // the fewest rows whose columns fit the panel
    const cols = Math.ceil(items.length / rows), cw = Array.from({ length: cols }, (_, c) => Math.max(...ws.filter((_, j) => j % cols === c)));
    const w = cw.reduce((a, b) => a + b, 0) + KEY.gap * (cols - 1);
    if (w <= room || cols === 1) return { cols, cw, gap: KEY.gap, w: Math.min(w, room), h: Math.ceil(items.length / cols) * KEY.pitch - (KEY.pitch - KEY.h) };
  }
}
// arriving at a step with parts: how long it plays (s), how long the step being left takes to clear (it clears while the
// camera is already flying), how far each outline drops (px), how white the rest goes
const ARRIVE = .6, LEAVE = .25, DROP = 14, WASH = .42,
  easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
// part j of n: the outlines start one after another over the first half of the arrival
const arrive = (j, n, lt) => (lt == null ? 1 : clamp01((lt - (n > 1 ? j * .3 / (n - 1) : 0)) / .3));
// part colours by meaning (the one colour rule): every key square is ink; a part marked grey (the rest) stays grey
const hues = (ann) => ann.map((n) => ({ ...n, col: n.hue || P.ink }));   // (each part in its kind's colour: build_site.py KIND_HUE)
const reducedQ = matchMedia('(prefers-reduced-motion: reduce)');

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
  f.ms = Math.min(1150, Math.max(700, Math.abs(S) * 700)); return f;   // (quick enough to keep up with a stop per scroll)
}
// a scale bar's length: the round number of tiles that comes out between 60 and 150 px
const niceTiles = (k) => [5, 10, 20, 50, 100, 200, 500, 1000].find((n) => n * k >= 60) || 1000;

export function makeWorld(meta) {
  const WORLD = meta.WORLD;
  // the build a screenshot belongs to: framing stays inside it where it can (v3, or the trainer)
  const ctxRect = (name) => (name.startsWith('trainer') ? meta.views.trainer : name.startsWith('v3') ? meta.views.v3 : null) || WORLD;
  const steps = meta.worldSteps.map((st) => {
    if (st.kind === 'view') return { ...st, rect: meta.views[st.name], title: meta.viewTitles[st.name] || st.name, ann: hues(meta.viewAnn?.[st.name] || []), copper: meta.copper?.[st.name] ?? 1 };
    const s = meta.shots[st.name];
    if (st.kind === 'toy' && s.have === false) return { kind: 'view', name: 'v3', rect: meta.views.v3, title: meta.viewTitles.v3 || 'the GPT', ann: [], fallback: true };
    return { ...st, rect: s.rect, title: s.place, ann: hues(s.ann || []), shot: st.name, toy: st.kind === 'toy', ctx: ctxRect(st.name), focus: s.focus || null, copper: s.copper ?? 1, tight: !!s.tight };
  });
  const inFocus = (n, j) => !focusKey || (focusKey[0] === 'k' ? n.kind === focusKey.slice(2) : j === +focusKey.slice(2) || n.same === +focusKey.slice(2));   // (n.same: a copy of part n.same, e.g. layer 5's attention)
  const hasFocus = (ann) => !!focusKey && ann.some((n, j) => inFocus(n, j));
  const REG = new Set(['v3', 'v3path']);   // the views of the whole build: its regions are named over it
  let focusKey = null, world = null, env = null, inset = null, active = false, cur = -1, fl = null, cam = null, frame = null, labelT = 0, lastS = null, reentry = true, outLab = null, lastNow = 0;
  let lastWH = null, snap = null, xpos = '', t0path = 0, landAt = null, groundIm = null, groundT = 0;
  let smode = false, scut = false, sfade = false, sfrom = null;   // (scroll-driven: the page sets where the camera is, S.u)
  // a view the camera reads along once it has landed (meta.viewPan: tiles to the right): it holds, then glides at
  // 8 tiles a second (under reduced motion it rests a third of the way along, where the answer starts)
  const PAN_HOLD = 1.2, PAN_RATE = 8;
  const panOf = (st, now) => { const dx = st?.kind === 'view' && meta.viewPan?.[st.name]; if (!dx) return 0; if (reducedQ.matches) return dx * .4; return landAt == null ? 0 : dx * ease((now - landAt - PAN_HOLD) / (dx / PAN_RATE)); };

  // a snug step (the side-by-side page asks for it, for a small circuit that has a panel to itself): the circuit is
  // framed on its labelled parts and half a tile around them, not on the picture's empty margins, and is drawn no
  // larger than SNUG_K px per tile, so a few entities do not sprawl; the page makes the panel only as tall as that (fitH)
  const SNUG_K = 84;
  // (how large: up to the photo's own sharpness, a little past it, and never past 160 px per tile)
  const snugK = (st) => { const s = meta.shots[st.shot]; return s?.px ? Math.min(160, s.px / s.rect[2] * 1.15) : SNUG_K; };
  const rectOf = (st) => {
    if (!st.snug || !st.toy || !st.ann.length) return st.rect;
    const [rx, ry, rw, rh] = st.rect, B = st.ann.map((n) => n.box), x0 = Math.max(rx, Math.min(...B.map((b) => b[0])) - .5), y0 = Math.max(ry, Math.min(...B.map((b) => b[1])) - .5);
    return [x0, y0, Math.min(rx + rw, Math.max(...B.map((b) => b[0] + b[2])) + .5) - x0, Math.min(ry + rh, Math.max(...B.map((b) => b[1] + b[3])) + .5) - y0];
  };
  const keyH = (st, W) => (st.ann.length && !st.nokey ? keyLayout(st.ann, W).h + (st.toy ? 18 : KEY.fade) : 0);
  // where step i sits on a W x H panel: the frame (panel px) the map is clipped to, and the camera [cx, cy, k]
  function layout(i, W, H) {
    const st = steps[i], [rx, ry, rw, rh] = rectOf(st), top = 54;
    // the key's rows under the picture; a full-bleed picture also fades to white above them
    const legend = keyH(st, W);
    const vid = st.video ? (W - 36) * 300 / 1920 + 34 : 0;
    const ax = 16, aw = W - 2 * ax, ay = top, ah = H - top - Math.max(legend, vid) - 14;
    if (st.shot && !st.toy) {
      // a screenshot: zoom so its labelled parts (with a margin) fill the area above the legend, between showing the
      // whole shot and covering the area with it; then keep the area inside the shot, or else inside its build.
      // (focus: a stop that is about one part of the shot, framed on that instead: one row of the KV grid)
      let [bx, by, bw, bh] = st.focus || st.rect;
      if (st.ann.length && !st.focus) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const n of st.ann) { const [x, y, w, h] = n.box; a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + w); d = Math.max(d, y + h); } [bx, by, bw, bh] = [a, b, c - a, d - b]; }
      if (!st.focus) { const px = bw * .12 + 1.5, py = bh * .12 + 1.5; bx -= px; by -= py; bw += 2 * px; bh += 2 * py; }
      const kFit = Math.min(aw / rw, ah / rh), kCover = Math.max(aw / rw, ah / rh), kBox = Math.min(aw / bw, ah / bh);
      // in on the labelled parts, but at most 1.6x past showing the whole shot (a tall panel would otherwise blow a wide
      // photo up until it smears), and never past the photo's own sharpness (its pixels per tile, once loaded)
      const px = meta.shots[st.shot]?.px, im = px ? null : env?.img?.(st.shot), ppt = px ? px / rw : im?.naturalWidth ? im.naturalWidth / rw : 1e9;
      const k = st.focus ? Math.min(kBox, 128 / (lastWH?.[2] || 2)) : Math.max(Math.min(kFit, ppt), Math.min(kCover, kBox, kFit * 1.6, ppt));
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
    if (st.snug && st.toy) k = Math.min(k, snugK(st));
    // full bleed if the view stays inside the mapped world; otherwise a card exactly the size of the rectangle
    const card = st.toy || W / k > WORLD[2] || H / k > WORLD[3];
    if (card) {
      const fw = rw * k, fh = rh * k, fx = (W - fw) / 2, fy = ay + (ah - fh) / 2;
      // the camera puts the rectangle's centre on the card's centre (not the panel's)
      return { frame: [fx, fy, fw, fh, 8], cam: [rx + rw / 2, ry + rh / 2 - ((fy + fh / 2) - H / 2) / k, k], card: true };
    }
    // a view of one build (the map is cut at its edges): the rectangle in the middle of the area, white around it
    if (st.kind === 'view' && st.name !== 'world') return { frame: [0, 0, W, H, 12], cam: [rx + rw / 2, ry + rh / 2 - ((ay + ah / 2) - H / 2) / k, k], card: false, free: true };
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
  const restOf = (i, W, H) => { const L = layout(i, W, H); return [L, steps[i].toy || L.free ? L.cam.slice() : clampCam(L.cam, L.frame, W, H)]; };
  // the screenshots, asked for ahead (the page hands them out decoded, off the main thread: a big picture's first draw
  // never stalls a flight)
  const bmp = (name) => env.img(name);
  // step i's picture and map tiles, asked for before the camera goes there
  function prefetch(i) {
    const st = steps[i]; if (!st || !lastWH) return;
    if (st.shot) bmp(st.shot);
    const [W, H, dpr] = lastWH, [, r] = restOf(i, W, H), dx = st.kind === 'view' && meta.viewPan?.[st.name] || 0;
    for (let x = 0; x <= dx + .1; x += Math.max(4, W / r[2] * .6)) world.want(r[0] + x, r[1], r[2], W, H, dpr);   // (and along a reading pan)
  }

  let xbtn = null;
  function syncInset() { if (xbtn) xbtn.classList.toggle('on', active); if (inset) inset.classList.toggle('on', active && !!steps[Math.max(0, cur)]?.video); const v = inset?.querySelector('video'); if (v) { if (inset.classList.contains('on')) { if (!v.src) { v.src = v.dataset.src; v.poster = v.dataset.poster; } v.play().catch(() => {}); } else v.pause(); } }

  const mod = {
    world: true,
    steps: steps.map((s) => ({ t: s.title, c: 'muted', dur: .9 })),
    get live() { const st = steps[cur]; if (smode) return !!world?.busy() || (active && st?.name === 'v3path' && !reducedQ.matches); return !!fl || labelT < 1 || !!outLab || !!world?.busy() || (active && st?.name === 'v3path' && !reducedQ.matches) || (active && !!meta.viewPan?.[st?.name] && landAt != null && lastNow - landAt < PAN_HOLD + meta.viewPan[st.name] / PAN_RATE + .1); },
    init(e) {
      env = e;
      // (if the map can't be reached, the two pictures of the whole world stand in for it)
      world = createWorld(e.kick, [[`assets/white/shots/sm/world_context.webp`, meta.shots.world_context.rect], [`assets/white/shots/sm/v3_full.webp`, meta.V3]]);
      if (e.panel) {   // explore: the current picture full screen, to drag and zoom (the button sits on the picture's corner)
        xbtn = document.createElement('button'); xbtn.type = 'button'; xbtn.className = 'wexplore'; xbtn.title = 'Open this picture full screen: drag to move, scroll or pinch to zoom'; xbtn.textContent = '⤢'; xbtn.setAttribute('aria-label', 'Explore this picture');
        xbtn.onclick = () => mod.onExplore?.(mod.current()); e.panel.append(xbtn);
      }
      if (meta.hero?.video && e.panel) {
        inset = document.createElement('div'); inset.className = 'winset';
        const short = matchMedia('(max-width:899px)').matches;
        inset.innerHTML = `<span>${short ? 'the screen · “TELL ME A JOKE”' : 'the screen answering “TELL ME A JOKE” · 138 s of game time in 15 s'}</span>` + meta.hero.video.replace(' src=', ' data-src=');
        e.panel.append(inset);
        const v = inset.querySelector('video'); if (matchMedia('(max-width:899px)').matches && v.dataset.sm) v.dataset.src = v.dataset.sm;
      }
    },
    // the step on show, as the explorer wants it: its rectangle, its parts, and what to keep the view inside
    current() {   // (a view inside the GPT pans over all of it; the world's, over the world)
      const st = steps[Math.max(0, cur)], V = meta.V3, r = st?.rect, inV3 = r && r[0] >= V[0] && r[1] >= V[1] && r[0] + r[2] <= V[0] + V[2] && r[1] + r[3] <= V[1] + V[3];
      return st && { ...st, ctx: st.toy ? st.rect : st.kind === 'view' ? (inV3 ? V : WORLD) : st.ctx };
    },
    noKey(i) { if (steps[i]) steps[i].nokey = true; },   // this step's parts are listed by the page, not under the picture
    snug(i) { if (steps[i]) steps[i].snug = true; },
    // the labelled parts' kinds at stop i (build_site.py KIND), and a kind to bring forward: its parts stay, the rest
    // fade (the page's words, hovered, point at the parts they name)
    anns(i) { return steps[i]?.ann || []; },
    focus(key) { if (focusKey === key) return; focusKey = key; env?.kick(); },   // key: 'k:<kind>' or 'i:<part number>'
    // the panel height that step i's picture needs at panel width W (a small circuit, when snug; null for the map's views)
    fitH(i, W) { const st = steps[i]; if (!st?.snug || !st.toy) return null; const [, , rw, rh] = rectOf(st); return 54 + 14 + keyH(st, W) + rh * Math.min((W - 32) / rw, snugK(st)); },
    activate(on) { if (on && !active) reentry = true; active = on; syncInset(); },
    onStep(i) {
      // the title sits on the map (light) or on the paper above a card (dark)
      mod.steps[i].c = 'ink';   // the map is on white now: the title reads the same everywhere
      // ask for the neighbours' pictures and tiles, so the next stop is ready before the scroll gets there
      for (const j of [i, i + 1]) prefetch(j);
    },
    draw(g, S) {
      const { W, H, dpr } = S, now = S.t, reduced = reducedQ.matches;
      lastWH = [W, H, dpr];
      // (the time since the last frame; after a pause it counts as one frame, so nothing jumps when motion resumes)
      const gap = Math.max(0, now - lastNow), dtn = gap > .1 ? 1 / 60 : gap; lastNow = now;
      // Moving to another step starts at once: the camera flies while what was written over the step being left fades
      // in its first quarter second, and the new step's labels arrive once it has landed
      const i = Math.max(0, S.step), [L, rest] = restOf(i, W, H);
      let fade = 0;
      smode = S.u != null;
      if (smode) {
        // Scroll-driven (the front page): S.u is how far the camera has come from step S.prev to this one (0..1), S.h how
        // far the reader is through this stop. Nothing moves on its own: the flight, the labels leaving and arriving,
        // a crossfade to or from a small circuit, and a reading pan all follow the scroll, forwards or back
        const prev = S.prev ?? -1, moving = prev >= 0 && prev !== i, u = reduced || !moving ? 1 : clamp01(S.u);
        if (i !== cur || !cam) {
          cur = i; syncInset(); prefetch(i); if (steps[i].name === 'v3path') t0path = now;
          scut = moving && (steps[prev].toy || steps[i].toy);
          sfade = scut && !!cam && !reentry;
          if (sfade) { snap ??= document.createElement('canvas'); snap.width = g.canvas.width; snap.height = g.canvas.height; snap.getContext('2d').drawImage(g.canvas, 0, 0); }
        }
        fl = null; landAt = 0;
        if (moving && !scut && u < 1) {
          const [Lp, rp] = restOf(prev, W, H), t = ease(u), v = zoomPath([rp[0], rp[1], W / rp[2]], [rest[0], rest[1], W / rest[2]])(t);
          cam = [v[0], v[1], W / v[2]]; frame = Lp.frame.map((x, j) => lerp(x, L.frame[j], ease(clamp01(u / .3)))); sfrom = steps[prev];
        } else { cam = rest.slice(); frame = L.frame.slice(); sfrom = null; }
        const dx = steps[i].kind === 'view' && meta.viewPan?.[steps[i].name];
        if (dx) cam[0] += dx * (reduced ? .4 : ease(clamp01(((S.h ?? 1) - .45) / .5)));
        fade = sfade && moving ? 1 - ease(clamp01(u / .6)) : 0;
        labelT = moving ? clamp01((u - .55) / .45) : 1;
        outLab = moving && !scut && u < .3 ? { i: prev, a: 1 - u / .3 } : null;
        reentry = false;
      } else {
      // Moving to another step starts at once: the camera flies while what was written over the step being left fades
      // in its first quarter second, and the new step's labels arrive once it has landed
      if (i !== cur || !cam) {
        const prev = cur; cur = i; syncInset();
        if (prev >= 0 && cam && labelT > 0 && !reentry) outLab = { i: prev, a: Math.min(1, labelT) };
        labelT = 0; landAt = null; prefetch(i); if (steps[i].name === 'v3path') t0path = now;
        const fromToy = prev >= 0 && steps[prev].toy, cut = !cam || reentry || fromToy || steps[i].toy || reduced;
        if (cut) {
          // to or from a small circuit (off the map): the last picture crossfades into the new one, once that has
          // arrived (or after half a second), instead of fading through white
          const fade = !!cam && !reentry && prev >= 0 && !reduced;
          if (fade) { snap ??= document.createElement('canvas'); snap.width = g.canvas.width; snap.height = g.canvas.height; snap.getContext('2d').drawImage(g.canvas, 0, 0); }
          cam = rest.slice(); frame = L.frame.slice(); fl = fade ? { fade: true, t0: null, wait: now, ms: 300 } : null; outLab = null;
        } else {
          const path = zoomPath([cam[0], cam[1], W / cam[2]], [rest[0], rest[1], W / rest[2]]);
          fl = { path, t0: now, ms: path.ms, f0: frame.slice(), f1: L.frame, fromToy, from: prev >= 0 ? steps[prev] : null };
        }
      }
      // advance the flight
      if (fl) {
        if (fl.fade && fl.t0 == null) { const st = steps[i]; if (!st.shot || S.img(st.shot) || now - fl.wait > .5) fl.t0 = now; }
        const t = fl.t0 == null ? 0 : clamp01((now - fl.t0) * 1000 / fl.ms);
        if (fl.fade) { fade = 1 - ease(t); cam = rest.slice(); frame = L.frame.slice(); }
        else { const v = fl.path(ease(t)); cam = [v[0], v[1], W / v[2]]; frame = fl.f0.map((x, j) => lerp(x, fl.f1[j], ease(t))); }
        if (t >= 1) { fl = null; cam = rest.slice(); frame = L.frame.slice(); }
      } else { if (landAt == null) landAt = now; cam = rest.slice(); cam[0] += panOf(steps[i], now); frame = L.frame.slice(); }
      reentry = false;
      // once the camera has landed, what is written on the picture arrives: names quickly, parts one after another
      if (!fl) labelT = Math.min(1, labelT + dtn / (steps[i].ann.length ? ARRIVE : .3));
      if (outLab) { outLab.a -= dtn / LEAVE; if (outLab.a <= 0) outLab = null; }
      }
      // (a flight follows its path untouched: the map is on white, so passing over its edge shows nothing odd)
      // (a picture that runs past the frame is cut cleanly at its edges: a fade there left entities half washed out)
      // paper, then the frame with the map in it
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = C.card; g.fillRect(0, 0, W, H);
      const [fx, fy, fw, fh, fr] = frame, [cx, cy, k] = cam;
      g.save(); g.beginPath(); g.roundRect ? g.roundRect(fx, fy, fw, fh, fr) : g.rect(fx, fy, fw, fh); g.fillStyle = '#ffffff'; g.fill(); g.clip();
      g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (H / 2 - cy * k));
      // only the build being shown: the map is cut at its edges (a few tiles out), so the other builds of the world
      // never show around it; the whole world's view, and a flight between two builds, show what they cover
      const from0 = smode ? sfrom : fl?.from, own = (st) => { if (!st || st.toy || (st.kind === 'view' && st.name === 'world')) return null; const r = st.rect, V = meta.V3; return V && r[0] >= V[0] - 2 && r[1] >= V[1] - 2 && r[0] + r[2] <= V[0] + V[2] + 2 && r[1] + r[3] <= V[1] + V[3] + 2 ? V : r; };
      let cut = own(steps[i]);
      if (cut && from0 && from0 !== steps[i]) { const o = own(from0); cut = o && [Math.min(o[0], cut[0]), Math.min(o[1], cut[1]), Math.max(o[0] + o[2], cut[0] + cut[2]) - Math.min(o[0], cut[0]), Math.max(o[1] + o[3], cut[1] + cut[3]) - Math.min(o[1], cut[1])]; }
      g.save();
      // (a picture marked tight, at rest: only its labelled parts, each a few tiles out)
      const parts = steps[i].tight && !(from0 && from0 !== steps[i]) ? steps[i].ann.map((n) => n.box) : null;
      if (parts) { const m = 3; g.beginPath(); for (const [x, y, w, h] of parts) g.rect(x - m, y - m, w + 2 * m, h + 2 * m); g.clip('nonzero'); }
      else if (cut) { const m = 6; g.beginPath(); g.rect(cut[0] - m, cut[1] - m, cut[2] + 2 * m, cut[3] + 2 * m); g.clip(); }
      world.draw(g, cx, cy, k, W, H, dpr);
      // screenshots of this step (and the one we come from, during a flight), sharp at their place
      const vclip = [];   // the photos drawn without their rendered wires: the vectors draw them
      const from = smode ? sfrom : fl?.from;
      for (const st of from && from !== steps[i] ? [from, steps[i]] : [steps[i]]) {
        if (!st.shot) continue;
        // (the copy without rendered wires once vectors are drawn: past the render's own sharpness, or wherever its
        // power cables are to be dimmed)
        const [rx, ry, rw, rh] = st.rect, im = S.img(st.shot, k * Math.min(dpr, 2), k * dpr >= 72 || st.copper < 1);
        if (im) {
          const sm = im._sm && rw * k * dpr < im._sm.naturalWidth * 1.2; const src = sm ? im._sm : (bmp(st.shot) || im);
          // zoomed past its own pixels, a photo coarser than the map hands over to the map's tiles (64 px per game tile)
          const ppt = im.naturalWidth / rw, mp = world.ppt(), a = mp > ppt ? Math.max(0, Math.min(1, (1.5 - k * dpr / ppt) / .5)) : 1;
          if (a > 0) { g.globalAlpha = a; g.drawImage(src, rx, ry, rw, rh); g.globalAlpha = 1; if (im._vec && !sm) vclip.push(st.rect); }
        }
        else if (st.toy) { g.strokeStyle = 'rgba(26,25,23,.25)'; g.lineWidth = 1 / k; g.setLineDash([4 / k, 4 / k]); g.strokeRect(rx, ry, rw, rh); g.setLineDash([]); }
      }
      world.overlay(g, cx, cy, k, W, H, dpr, vclip, steps[i].copper ?? 1);
      g.restore();
      // the opening stop on real ground with the game's interface (harness/capture_moments.py ground), once it has been
      // captured: it shows for a moment the first time, then dissolves into the cut-out, so the convention is learnt
      if (steps[i].shot === 'toy_factory' && meta.moments?.ground && groundT !== -1) {
        groundIm ??= Object.assign(new Image(), { src: 'assets/white/moments/ground.webp', onload: () => env.kick() });
        if (groundIm.complete && groundIm.naturalWidth && landAt != null) {
          groundT ||= now; const a = 1 - clamp01((now - groundT - 1.4) / 1.2);
          if (a > 0) { const [rx, ry, rw, rh] = steps[i].rect; g.globalAlpha = ease(a); g.drawImage(groundIm, rx, ry, rw, rh); g.globalAlpha = 1; env.kick(); } else groundT = -1;
        }
      }
      // zoomed right out, the build's texture is lightened a little, so the region names and the token read over it
      const ov = .3 * clamp01((3 - k * dpr) / 1.5);
      if (ov > 0) { g.save(); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = `rgba(255,255,255,${ov})`; g.fillRect(fx, fy, fw, fh); g.restore(); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const X = (x) => W / 2 + (x - cx) * k, Y = (y) => H / 2 + (y - cy) * k;
      // the explore button sits on the picture's top right corner (over a card: on the paper just above it, clear of the
      // names written over the frame, however tall the button is; it is taller on touch screens)
      if (xbtn) { const bh = xbtn.offsetHeight || 32, above = L.card && fy >= bh + 26, p = `${Math.round(Math.max(0, W - fx - fw) + (above ? 0 : 10))},${Math.round(above ? fy - bh - 22 : Math.max(0, fy) + 10)}`; if (p !== xpos) { xpos = p; const [r, t] = p.split(','); xbtn.style.right = r + 'px'; xbtn.style.top = t + 'px'; } }
      // what is written over a step's picture, and its legend; drawn for the step being left (fading) and for this one
      const going = outLab ? [steps[outLab.i], layout(outLab.i, W, H).card, ease(clamp01(outLab.a)), null] : null, here = [steps[i], L.card, ease(labelT), labelT];
      // (lt: how far this step's arrival has played, 0..1; null for the step being left, which fades as a whole)
      // the labels: serif small caps with a white halo, kept inside the frame, never overprinting each other
      const labelSet = () => { g.font = `400 10.5px ${SERIF}`; track(g, true); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.shadowColor = '#fff'; g.shadowBlur = 6; };
      const drawn = [];
      const label = (t, x0, y0, short, above, col, la) => {   // above: on the paper over the frame, not held inside it
        const at = (t) => { const w = g.measureText(t).width; return [Math.min(fx + fw - w / 2 - 6, Math.max(fx + w / 2 + 6, x0)), above ? Math.max(12, y0) : Math.min(fy + fh - 6, Math.max(fy + 15, y0)), w]; };
        const hits = ([x, y, w]) => drawn.some((d) => Math.abs(d[0] - x) < (d[1] + w) / 2 + 6 && Math.abs(d[2] - y) < 12);
        let p = at(t);
        if (hits(p) && short) { t = short; p = at(t); }
        if (hits(p)) return;
        drawn.push([p[0], p[2], p[1]]); g.fillStyle = col || `rgba(26,25,23,${la})`; g.fillText(t, p[0], p[1]);
      };
      // v3's regions, named over the build: the layers first, then the ends, which get short names if they would touch a
      // layer label (active: the one a token is passing through, in blue)
      const regions = (la, activeName) => {
        const V3 = meta.V3, regs = [...meta.regions.filter(([n]) => /^L\d/.test(n)), ...meta.regions.filter(([n]) => !/^L\d/.test(n))];
        // (over the build's top edge, on the paper; or at the frame's top when that edge is out of view)
        const y = Y(V3[1]) - 3;
        for (const [n, x] of regs) label(n.toUpperCase(), X(x), y >= 12 ? y : fy + 15, { Embed: 'E', Head: 'H' }[n] || null, y >= 12, n === activeName ? `rgba(36,86,164,${la})` : null, la);
      };
      const onMap = (st, card, la, lt) => {
      // named views: the builds, or v3's regions
      if (st.kind === 'view' && la > 0) {
        labelSet();
        if (st.name === 'world') for (const [n, x, y] of meta.builds) label(n.toUpperCase(), X(x), Y(y), null, false, null, la);
        if (REG.has(st.name)) {
          const V3 = meta.V3; g.strokeStyle = `rgba(26,25,23,${.14 * la})`; g.lineWidth = 1;
          for (const b of meta.bounds) { g.beginPath(); g.moveTo(X(b), Y(V3[1])); g.lineTo(X(b), Y(V3[1] + V3[3])); g.stroke(); }
          let act = null;
          if (st.name === 'v3path') act = tokenPass(la);
          // the region names sit above the build, clear of its entities: drawn outside the frame's clip
          g.restore(); g.save(); labelSet();
          regions(la, act);
        }
        g.shadowBlur = 0; track(g, false);
      }
      // the parts: their outlines drop in one after another with numbered tags, then everything outside them
      // washes toward white, so the parts are what is left to look at
      if (st.ann.length && la > 0) {
        const all = lt == null ? la : 1, wash = (lt == null ? la : ease(clamp01((lt - .5) / .5))) * (hasFocus(st.ann) ? Math.max(WASH, .62) : WASH);
        if (wash > 0) {
          g.save();
          for (const [j, n] of st.ann.entries()) {   // clip to the frame minus each part in turn: what remains is outside all of them
            if (hasFocus(st.ann) && !inFocus(n, j)) continue;   // (a part in focus: the others wash too)
            const [bx, by, bw, bh] = n.box, x0 = X(bx), y0 = Y(by);
            g.beginPath(); g.rect(fx, fy, fw, fh); g.roundRect ? g.roundRect(x0, y0, bw * k, bh * k, 3) : g.rect(x0, y0, bw * k, bh * k); g.clip('evenodd');
          }
          g.fillStyle = `rgba(255,255,255,${wash})`; g.fillRect(fx, fy, fw, fh); g.restore();
        }
        // each tag on a corner or edge of its part: the spot clear of the other parts' outlines and at least 24 px from
        // every tag already placed (on a phone the parts are small and close, so a tag must not sit on its neighbour)
        const ins = (x, y) => [Math.min(fx + fw - 11, Math.max(fx + 11, x)), Math.min(fy + fh - 11, Math.max(fy + 11, y))];
        const B = st.ann.map((n) => [X(n.box[0]), Y(n.box[1]), X(n.box[0] + n.box[2]), Y(n.box[1] + n.box[3])]), placed = [];
        const cost = (p, j) => placed.reduce((s, q) => s + (Math.hypot(p[0] - q[0], p[1] - q[1]) < 24 ? 10 : 0), 0) + B.reduce((s, b, m) => s + (m !== j && p[0] > b[0] - 9 && p[0] < b[2] + 9 && p[1] > b[1] - 9 && p[1] < b[3] + 9 ? 3 : 0), 0);
        st.ann.forEach((n, j) => {
          const s = arrive(j, st.ann.length, lt), dy = -(1 - easeOut(s)) * DROP;
          const [x0, y0, x1, y1] = B[j];
          const cand = [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]].map(([x, y]) => ins(x, y));
          let at = cand[0], best = 1e9; for (const c of cand) { const v = cost(c, j); if (v < best) { best = v; at = c; } }
          for (let d = 24; d < 200 && best >= 10; d += 12) { const c = ins(cand[0][0] + d, cand[0][1]), v = cost(c, j); if (v < best) { best = v; at = c; } }
          placed.push(at);
          if (s <= 0) return;
          // a thin outline in the part's colour, on a white one that lifts it off the entities
          const fo = !hasFocus(st.ann) || inFocus(n, j) ? 1 : .25, big = hasFocus(st.ann) && inFocus(n, j);
          g.globalAlpha = all * clamp01(s * 1.6) * fo;
          g.beginPath(); g.roundRect ? g.roundRect(x0, y0 + dy, x1 - x0, y1 - y0, 3) : g.rect(x0, y0 + dy, x1 - x0, y1 - y0);
          if (n.fill) { g.save(); g.globalAlpha *= .3; g.fillStyle = n.col; g.fill(); g.restore(); }   // (a region of the whole build: tinted, so its pattern reads at this size)
          g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = big ? 5.5 : 3.5; g.stroke(); g.strokeStyle = n.col; g.lineWidth = big ? 3 : 1.5; g.stroke();
          if (!n.extra) tag(g, at[0], at[1] + dy, j + 1, n.col);
          g.globalAlpha = 1;
        });
      }
      };
      // v3path: one token passing through the build from left to right, the embedding, the eight layers, the head; the
      // region it is in washes blue and its name turns blue (returns that name)
      const tokenPass = (la) => {
        const V3 = meta.V3, regs = meta.regions, b = meta.bounds, n = regs.length, per = .55;
        const spans = regs.map((_, j) => [j ? b[j - 1] : V3[0], j < b.length ? b[j] : V3[0] + V3[2]]);
        const T = reduced ? n - 1 : ((now - t0path) / per) % (n + 1.5), j = Math.min(n - 1, Math.floor(T)), f = reduced ? 1 : clamp01((T - j) / .45);
        if (T >= n) return null;   // (a breath between passes)
        const x = lerp(j ? regs[j - 1][1] : V3[0], regs[j][1], ease(f)), at = f < .5 && j > 0 ? j - 1 : j, [s0, s1] = spans[at];   // (the region it is in: the next one from halfway)
        g.fillStyle = `rgba(36,86,164,${.12 * la})`; g.fillRect(X(s0), Math.max(fy, Y(V3[1])), (s1 - s0) * k, Math.min(fy + fh, Y(V3[1] + V3[3])) - Math.max(fy, Y(V3[1])));
        // the token: an ember square riding the build's top edge
        const ty = Math.max(fy, Y(V3[1])) + 7; g.save(); g.shadowBlur = 0; g.globalAlpha = la; g.fillStyle = '#fff'; g.fillRect(X(x) - 6, ty - 6, 12, 12); g.fillStyle = P.ember; g.fillRect(X(x) - 4.5, ty - 4.5, 9, 9); g.restore();
        return regs[at][0];
      };
      if (going) onMap(...going);
      onMap(...here);
      // zoomed far out on the way somewhere, the build's regions are named, so the flight keeps its bearings
      const V3 = meta.V3, far = clamp01((W / k - 260) / 220) * ((smode ? false : fl && !fl.fade) ? 1 : 0) * (1 - (REG.has(steps[i].kind === 'view' && steps[i].name) ? ease(labelT) : 0));
      if (far > 0 && X(V3[0] + V3[2]) > fx && X(V3[0]) < fx + fw && Y(V3[1]) < fy + fh && Y(V3[1] + V3[3]) > fy) { labelSet(); regions(far, null); g.shadowBlur = 0; track(g, false); }
      g.restore();
      // a scale bar on the views of a whole build: so many tiles, at this zoom (under a card, or in the frame's corner)
      const sv = steps[i].kind === 'view' && (REG.has(steps[i].name) || steps[i].name === 'world') ? ease(labelT) : 0;
      if (sv > 0) {
        const n = niceTiles(k), len = n * k, r = steps[i].rect, x0 = L.free ? X(r[0]) : fx + (L.card ? 0 : 18), y0 = L.free ? Math.min(H - 10, Y(r[1] + r[3]) + 22) : L.card ? Math.min(H - 10, fy + fh + 22) : fy + fh - 20;   // (a view of one build: just under it)
        g.save(); g.globalAlpha = sv; g.strokeStyle = P.ink2; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y0 - 4); g.lineTo(x0, y0); g.lineTo(x0 + len, y0); g.lineTo(x0 + len, y0 - 4); g.stroke();
        g.fillStyle = P.ink2; g.font = `400 12px ${SERIF}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.shadowColor = '#fff'; g.shadowBlur = 4; g.fillText(`${n.toLocaleString('en-US')} tiles`, x0 + len + 8, y0 + 1); g.restore();
      }
      const legend = (st, card, la, lt) => {
        if (!st.ann.length || st.nokey || la <= 0) return;   // (nokey: the caption beside the picture is the key)
        const all = lt == null ? la : 1, base = lt == null ? la : ease(clamp01(lt / .25));
        const key = keyLayout(st.ann, W), y0 = card ? fy + fh + 18 : H - 14 - key.h;
        if (!card) {   // a full-bleed picture melts into the page above the key, which then sits on clean paper
          const g0 = y0 - KEY.fade, g1 = y0 - 16, gr = g.createLinearGradient(0, g0, 0, g1);
          gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.6, `rgba(255,255,255,${.8 * base})`); gr.addColorStop(1, `rgba(255,255,255,${base})`);
          g.fillStyle = gr; g.fillRect(0, g0, W, g1 - g0); g.fillStyle = `rgba(255,255,255,${base})`; g.fillRect(0, g1, W, H - g1);
        }
        let x = (W - key.w) / 2;
        const xs = key.cw.map((w) => { const v = x; x += w + key.gap; return v; });
        g.save(); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        st.ann.slice(0, 6).forEach((n, j) => {
          const s = arrive(j, st.ann.length, lt); if (s <= 0) return; g.globalAlpha = all * clamp01(s * 1.6) * (!hasFocus(st.ann) || inFocus(n, j) ? 1 : .3);
          const c = j % key.cols, ix = xs[c], iy = y0 + ((j / key.cols) | 0) * KEY.pitch, tx = ix + KEY.tag + 9, max = Math.max(40, key.cw[c] - KEY.tag - 9);
          tag(g, ix + KEY.tag / 2, iy + KEY.tag / 2, j + 1, n.col, false);
          const fit = (t) => { while (t.length > 4 && g.measureText(t).width > max) t = t.slice(0, -2) + '…'; return t; };
          g.font = KEY.capF; if ('letterSpacing' in g) g.letterSpacing = '0.08em'; g.fillStyle = n.col; g.fillText(fit(n.k.toUpperCase()), tx, iy + 12);
          g.font = KEY.txtF; track(g, false); g.fillStyle = P.ink2; g.fillText(fit(sub(n.t)), tx, iy + 31);
        });
        g.restore();
      };
      if (going) legend(...going);
      legend(...here);
      // the crossfade from the last picture (a small circuit, to or from the map)
      if (fade > 0 && snap) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = fade; g.drawImage(snap, 0, 0); g.restore(); }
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
