// The real world as one visual: the deep-zoom map with the in-game screenshots drawn sharp at their world positions,
// one camera that flies between steps (zoom-and-pan), numbered tags on the parts and a legend.
// Steps (meta.worldSteps, from the page's scene markers): view:NAME (a named rectangle: the world, v3, the screen,
// v0, v1), shot:NAME (a screenshot, with its labels), toy:NAME (a small circuit built outside the mapped area).
// A step that is much wider than the panel (the whole world, all of v3, the toy circuits) is shown as a framed card
// on the paper instead of full bleed, so the map never runs past its edge.
import { createWorld } from '../world.mjs';
import { C, MONO, clamp01, lerp } from '../kit.mjs';

const ease = (t) => (1 - Math.cos(Math.PI * clamp01(t))) / 2;
const VIEWSHOT = { v3: 'v3_full', world: 'world_context' };
// the build a step shows (what the camera is clipped to): the toy's own render, a photo's build, or the GPT for its views   // a whole-build view draws the build's own photo (sharper than the map)
function zoomPath(p0, p1, rho = 1.3) {   // van Wijk & Nuij: [cx, cy, w] -> [cx, cy, w]
  const [ux0, uy0, w0] = p0, [ux1, uy1, w1] = p1, dx = ux1 - ux0, dy = uy1 - uy0, d2 = dx * dx + dy * dy, r2 = rho * rho, r4 = r2 * r2;
  let S, f;
  // (almost) no pan: a pure zoom. The general formula divides by the distance and turns to NaN as it nears 0
  if (d2 < 1e-9 || Math.sqrt(d2) < 1e-3 * Math.max(w0, w1)) { S = Math.log(w1 / w0) / rho; f = (t) => [ux0 + t * dx, uy0 + t * dy, w0 * Math.exp(rho * t * S)]; }
  else {
    const d1 = Math.sqrt(d2), b0 = (w1 * w1 - w0 * w0 + r4 * d2) / (2 * w0 * r2 * d1), b1 = (w1 * w1 - w0 * w0 - r4 * d2) / (2 * w1 * r2 * d1);
    const q0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), q1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1); S = (q1 - q0) / rho;
    f = (t) => { const s = t * S, c0 = Math.cosh(q0), u = w0 / (r2 * d1) * (c0 * Math.tanh(rho * s + q0) - Math.sinh(q0)); return [ux0 + u * dx, uy0 + u * dy, w0 * c0 / Math.cosh(rho * s + q0)]; };
  }
  f.ms = Math.min(1250, Math.max(750, Math.abs(S) * 800)); return f;
}

export function makeWorld(meta) {
  const WORLD = meta.WORLD;
  // the build a screenshot belongs to: framing stays inside it where it can (v3, or the trainer)
  const ctxRect = (name) => (name.startsWith('trainer') ? meta.views.trainer : name.startsWith('v3') ? meta.views.v3 : null) || WORLD;
  const steps = meta.worldSteps.map((st) => {
    if (st.kind === 'view') return { ...st, rect: meta.views[st.name], title: meta.viewTitles[st.name] || st.name, ann: [] };
    const s = meta.shots[st.name];
    if (st.kind === 'toy' && s.have === false) return { kind: 'view', name: 'v3', rect: meta.views.v3, title: meta.viewTitles.v3 || 'the GPT', ann: [], fallback: true };
    return { ...st, rect: s.rect, title: s.place, ann: s.ann || [], shot: st.name, toy: st.kind === 'toy', ctx: ctxRect(st.name) };
  });
  const buildRect = (st) => st.toy ? st.rect : st.ctx && st.ctx !== WORLD ? st.ctx : (st.kind === 'view' && (st.name === 'v3' || st.name === 'screen')) ? meta.views.v3 : st.kind === 'view' && meta.views[st.name] && st.name !== 'world' ? meta.views[st.name] : null;
  let world = null, env = null, inset = null, active = false, cur = -1, fl = null, cam = null, frame = null, labelT = 0, lastS = null, reentry = true;

  // where step i sits on a W x H panel: the frame (panel px) the map is clipped to, and the camera [cx, cy, k]
  function layout(i, W, H, mobile) {
    const st = steps[i], [rx, ry, rw, rh] = st.rect, top = mobile ? 34 : 54;
    const legend = st.ann.length ? (mobile ? 16 : 20) * Math.min(st.ann.length, mobile ? 4 : 6) + 18 : 0;
    const vid = st.video ? (W - 36) * 300 / 1920 + 34 : 0;
    const ax = mobile ? 8 : 16, aw = W - 2 * ax, ay = top, ah = H - top - Math.max(legend, vid) - (mobile ? 8 : 14);
    if (st.shot && !st.toy) {
      // a screenshot: a framed card around its labelled parts (with a margin), as large as the area allows, never
      // reaching past the photo itself. On the white page a crop must read as a window, so it gets a hairline frame.
      let [bx, by, bw, bh] = st.rect;
      if (st.ann.length) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const n of st.ann) { const [x, y, w, h] = n.box; a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + w); d = Math.max(d, y + h); } [bx, by, bw, bh] = [a, b, c - a, d - b]; }
      const px = bw * .12 + 1.5, py = bh * .12 + 1.5; bx -= px; by -= py; bw += 2 * px; bh += 2 * py;
      // grow the window towards the area's shape (more of the photo, same scale), then keep it inside the photo
      const k0 = Math.min(aw / bw, ah / bh), gw = Math.min(rw, aw / k0), gh = Math.min(rh, ah / k0);
      let cx = bx + bw / 2, cy = by + bh / 2; bw = Math.max(bw, gw); bh = Math.max(bh, gh);
      bw = Math.min(bw, rw); bh = Math.min(bh, rh);
      cx = Math.min(rx + rw - bw / 2, Math.max(rx + bw / 2, cx)); cy = Math.min(ry + rh - bh / 2, Math.max(ry + bh / 2, cy));
      const k = Math.min(aw / bw, ah / bh), fw = bw * k, fh = bh * k, fx = (W - fw) / 2, fy = ay + (ah - fh) / 2;
      return { frame: [fx, fy, fw, fh, 10], cam: [cx, cy - ((fy + fh / 2) - H / 2) / k, k], card: true, line: true };
    }
    // what to fit: a toy circuit's labelled parts (its render has empty margins), else the whole rectangle
    let [qx, qy, qw, qh] = [rx, ry, rw, rh];
    if (st.toy && st.ann.length) {
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const n of st.ann) { const [x, y, w, h] = n.box; a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + w); d = Math.max(d, y + h); }
      const m = 1.2; a = Math.max(rx, a - m); b = Math.max(ry, b - m); c = Math.min(rx + rw, c + m); d = Math.min(ry + rh, d + m); [qx, qy, qw, qh] = [a, b, c - a, d - b];
    }
    let k = Math.min(aw / qw, ah / qh) * (st.kind === 'view' ? .98 : 1);
    // the world is cut out (white): a whole-build view or a toy is a card exactly its own size, so the other builds
    // floating around it never show; nothing else is full bleed
    const card = true;
    if (card) {
      const fw = qw * k, fh = qh * k, fx = (W - fw) / 2, fy = ay + (ah - fh) / 2;
      // the camera puts the rectangle's centre on the card's centre (not the panel's)
      return { frame: [fx, fy, fw, fh, 0], cam: [qx + qw / 2, qy + qh / 2 - ((fy + fh / 2) - H / 2) / k, k], card: true };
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
    get live() { return !!fl || labelT < 1; },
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
    activate(on) { if (on && !active) reentry = true; active = on; syncInset(); },
    onStep(i) {
      // the title sits on the map (light) or on the paper above a card (dark)
      mod.steps[i].c = 'ink';   // the map is on white now: the title reads the same everywhere
      // prefetch the neighbours' screenshots
      for (const j of [i, i - 1, i + 1, i + 2]) { const sh = steps[j] && (steps[j].shot || VIEWSHOT[steps[j].name]); if (sh && meta.shots[sh]) bmp(sh); }
    },
    draw(g, S) {
      const { W, H, dpr } = S, mobile = !!S.mobile, now = S.t;
      const i = Math.max(0, S.step), L = layout(i, W, H, mobile);
      if (inset && steps[i].video) {   // its caption reads on whatever it sits on
        const sp = inset.querySelector('span');
        if (!sp.dataset.mode) { sp.dataset.mode = 'paper'; Object.assign(sp.style, { color: C.ink2, textShadow: 'none' }); }
      }
      if (i !== cur || !cam) {
        const prev = cur; cur = i; syncInset(); labelT = 0;
        const fromToy = prev >= 0 && steps[prev].toy, cut = !cam || reentry || fromToy || steps[i].toy || matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (cut) { const fade = !!cam && !reentry && prev >= 0; cam = L.cam.slice(); frame = L.frame.slice(); fl = fade ? { fade: true, t0: now, ms: 380 } : null; }
        else {
          const path = zoomPath([cam[0], cam[1], W / cam[2]], [L.cam[0], L.cam[1], W / L.cam[2]]);
          fl = { path, t0: now, ms: path.ms, f0: frame.slice(), f1: L.frame, fromToy, prev };
        }
      }
      // advance the flight
      let fade = 0;
      if (fl) {
        const t = clamp01((now - fl.t0) * 1000 / fl.ms);
        if (fl.fade) { fade = 1 - t; cam = L.cam.slice(); frame = L.frame.slice(); }
        else {
          // the card opens to the whole panel mid-flight and closes on the destination: no shape morphing in between
          const v = fl.path(ease(t)), FULL = [0, 0, W, H, 0], o = Math.sin(Math.PI * t);
          cam = [v[0], v[1], W / v[2]]; frame = fl.f0.map((x, j) => lerp(lerp(x, fl.f1[j], ease(t)), FULL[j], o));
        }
        if (t >= 1) { fl = null; cam = L.cam.slice(); frame = L.frame.slice(); }
      } else { cam = L.cam.slice(); frame = L.frame.slice(); }
      reentry = false;
      // every frame of a flight stays inside the map (no dark off-map slabs), except around the toy circuits
      if (!steps[i].toy && !(fl && fl.fromToy)) cam = clampCam(cam, frame, W, H);
      if (!fl) labelT = Math.min(1, labelT + 1 / 20);
      // paper, then the frame with the map in it
      g.fillStyle = C.card; g.fillRect(0, 0, W, H);
      const [fx, fy, fw, fh, fr] = frame, [cx, cy, k] = cam;
      g.save(); g.beginPath(); g.roundRect ? g.roundRect(fx, fy, fw, fh, fr) : g.rect(fx, fy, fw, fh); g.fillStyle = '#ffffff'; g.fill(); g.clip();
      g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (H / 2 - cy * k));
      // only the build this step is about: the world is cut out (white), so other builds would float around it
      const BR = buildRect(steps[i]) || (fl && !fl.fade && fl.prev >= 0 ? buildRect(steps[fl.prev]) : null);
      if (BR) { g.beginPath(); g.rect(BR[0] - 2, BR[1] - 2, BR[2] + 4, BR[3] + 4); g.clip(); }
      world.draw(g, cx, cy, k, W, H, dpr);
      // screenshots of this step (and the one we come from, during a flight), sharp at their place
      for (const st of [steps[i]]) {
        const sh = st.shot || VIEWSHOT[st.name]; if (!sh || !meta.shots[sh]) continue;
        const im = S.img(sh), [rx, ry, rw, rh] = st.shot ? st.rect : meta.shots[sh].rect;
        if (im) { const sm = im._sm && rw * k * dpr < im._sm.naturalWidth * 1.2; const src = sm ? im._sm : (bmp(sh) || im); g.drawImage(src, rx, ry, rw, rh); }
        else if (st.toy) { g.strokeStyle = 'rgba(26,25,23,.25)'; g.lineWidth = 1 / k; g.setLineDash([4 / k, 4 / k]); g.strokeRect(rx, ry, rw, rh); g.setLineDash([]); }
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (L.line && !fl) { g.strokeStyle = 'rgba(26,25,23,.12)'; g.lineWidth = 1; g.beginPath(); g.roundRect ? g.roundRect(fx + .5, fy + .5, fw - 1, fh - 1, fr) : g.rect(fx + .5, fy + .5, fw - 1, fh - 1); g.stroke(); }
      const X = (x) => W / 2 + (x - cx) * k, Y = (y) => H / 2 + (y - cy) * k, la = ease(labelT);
      const st = steps[i];
      // named views: the builds, or v3's regions
      if (st.kind === 'view' && la > 0) {
        g.font = `600 ${mobile ? 10 : 11}px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.shadowColor = '#fff'; g.shadowBlur = 6;   // a white halo keeps a label readable over entities
        // labels stay inside the frame and never overprint each other (short names when space is tight)
        const drawn = [];
        const label = (t, x0, y0, short) => {
          const at = (t) => { const w = g.measureText(t).width; return [Math.min(fx + fw - w / 2 - 6, Math.max(fx + w / 2 + 6, x0)), Math.min(fy + fh - 6, Math.max(fy + 15, y0)), w]; };
          const hits = ([x, y, w]) => drawn.some((d) => Math.abs(d[0] - x) < (d[1] + w) / 2 + 6 && Math.abs(d[2] - y) < 12);
          let p = at(t);
          if (hits(p) && short) { t = short; p = at(t); }
          if (hits(p)) return;
          drawn.push([p[0], p[2], p[1]]); g.fillStyle = `rgba(26,25,23,${la})`; g.fillText(t, p[0], p[1]);
        };
        if (st.name === 'world') for (const [n, x, y] of meta.builds) label(n.toUpperCase(), X(x), Y(y));
        if (st.name === 'v3') {
          const V3 = meta.V3;
          // the layers first, then the ends, which get short names if they would touch a layer label
          const regs = [...meta.regions.filter(([n]) => /^L\d/.test(n)), ...meta.regions.filter(([n]) => !/^L\d/.test(n))];
          for (const [n, x] of regs) label(n.toUpperCase(), X(x), Y(V3[1]) + 13, { Embed: 'E', Head: 'H' }[n] || null);
        }
        g.shadowBlur = 0;
      }
      // the parts: boxes and numbered tags on the picture
      if (st.ann.length && la > 0) {
        const placed = [], ins = (x, y) => [Math.min(fx + fw - 11, Math.max(fx + 11, x)), Math.min(fy + fh - 11, Math.max(fy + 11, y))];
        st.ann.forEach((n, j) => {
          const [bx, by, bw, bh] = n.box, x0 = X(bx), y0 = Y(by), x1 = X(bx + bw), y1 = Y(by + bh); g.globalAlpha = la;
          g.strokeStyle = n.tc || n.c; g.lineWidth = 2; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
          // try the box's corners and edge midpoints; take the first spot at least 24 px from every tag already placed
          const cand = [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]].map(([x, y]) => ins(x, y));
          const free = (p) => placed.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= 24);
          let at = cand.find(free);
          if (!at) { at = cand[0]; for (let d = 24; d < 200 && !free(at); d += 12) at = ins(cand[0][0] + d, cand[0][1]); }
          placed.push(at); tag(g, at[0], at[1], j + 1, n.tc || n.c);
          g.globalAlpha = 1;
        });
      }
      g.restore();
      // the legend: under the card, or on a band at the bottom of a full-bleed view
      if (st.ann.length && la > 0) {
        const rows = st.ann.slice(0, mobile ? 4 : 6), lh = mobile ? 16 : 20, fs = mobile ? 10.5 : 12;
        const ly0 = L.card ? fy + fh + 14 : H - rows.length * lh - 14;
        if (!L.card) { g.fillStyle = `rgba(255,255,255,${.92 * la})`; g.beginPath(); g.roundRect ? g.roundRect(8, ly0 - 10, W - 16, rows.length * lh + 14, 8) : g.rect(8, ly0 - 10, W - 16, rows.length * lh + 14); g.fill(); }
        rows.forEach((n, j) => {
          const y = ly0 + j * lh + lh / 2; g.globalAlpha = la;
          tag(g, 24, y - 1, j + 1, n.tc || n.c);
          g.font = `600 ${fs}px ${MONO}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = n.tc || C.ink;
          g.fillText(n.k, 40, y); const kw = g.measureText(n.k).width;
          g.font = `${fs}px ${MONO}`; g.fillStyle = C.ink2;
          let t = n.t.replace('_i', 'ᵢ'); const max = W - 56 - kw; while (t.length > 4 && g.measureText(t).width > max) t = t.slice(0, -2) + '…';
          g.fillText(t, 50 + kw, y); g.globalAlpha = 1;
        });
      }
      if (fade > 0) { g.fillStyle = `rgba(255,255,255,${fade})`; g.fillRect(0, 0, W, H); }
      lastS = S;
    },
  };
  return mod;
}
function tag(g, x, y, i, c) {
  g.save(); g.fillStyle = c; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
  g.fillStyle = '#ffffff'; g.font = `600 10.5px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i), x, y + .5); g.restore();
}
