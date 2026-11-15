// Scroll-driven scenes. Each text scene (.scene) pins its paragraph while you scroll through it; the scroll position
// picks one of its steps, and each step builds in over ~0.7 s (and unbuilds when you scroll back).
// A scene's steps come from one or more visuals (data-items: [{vis, from, n, scrub?}]); a visual can span several
// scenes. A scrubbed item passes the continuous scroll position (S.p) to its visual instead of steps.
// Visuals are canvas modules (box, steps, init, draw) or DOM layers ({dom: el, steps}): charts, widgets, videos.
// Flow blocks (.flow, the deep dives) sit between scenes and keep the visual of the scene before them.
import { VW, VH, C, K, ease } from './kit.mjs';

export function initScroll({ visuals, data }) {
  const stage = document.getElementById('stage'), panel = stage.querySelector('.panel');
  const ttl = panel.querySelector('.ttl'), mobile = !matchMedia('(min-width:900px)').matches;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scenes = [...document.querySelectorAll('.scene')].map((el) => {
    const items = el.dataset.items ? JSON.parse(el.dataset.items)
      : [{ vis: el.dataset.vis, from: +el.dataset.from || 0, n: +el.dataset.n || 1, scrub: el.hasAttribute('data-scrub') }];
    const total = items.reduce((t, it) => t + (it.scrub ? 1 : it.n), 0);
    return { el, items, total, scrub: !!items[0].scrub, pin: el.querySelector('.pin') };
  }).filter((s) => s.items.every((it) => visuals[it.vis]));
  const toc = [...document.querySelectorAll('#toc a[data-scene]')], secs = [...document.querySelectorAll('#toc [data-sec]')];

  // shared screenshot cache: the 1280 px copy first, then the full one
  const IM = {};
  function img(name) {
    let e = IM[name];
    if (!e && data.shots?.[name]?.have === false) return null;   // not captured yet
    if (!e) {
      e = IM[name] = { sm: new Image(), full: null }; e.sm.src = `assets/white/shots/sm/${name}.webp`;
      e.sm.decode().then(() => { e.sm._ok = 1; kick(); const f = new Image(); f.src = `assets/white/shots/${name}.avif`; f.decode().then(() => { f._sm = e.sm; e.full = f; kick(); }).catch(() => {}); }).catch(() => { e.bad = 1; });
    }
    return e.full || (e.sm._ok ? e.sm : null);
  }

  let W = 0, H = 0, dpr = 1, raf = 0, last = performance.now(), active = null;
  const V = {};
  for (const [name, mod] of Object.entries(visuals)) {
    let cv = null, g = null, el = mod.dom || null;
    if (el) { el.classList.add('vlayer'); panel.insertBefore(el, ttl); }
    else { cv = document.createElement('canvas'); cv.className = 'vis'; cv.setAttribute('aria-hidden', 'true'); panel.insertBefore(cv, ttl); g = cv.getContext('2d'); }
    V[name] = { name, mod, cv, el: el || cv, g, a: new Float32Array(mod.steps.length), step: -1, p: 0, until: 0 };
    mod.init?.({ data, kick, img, panel });
  }
  function size() {
    const r = panel.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(2, devicePixelRatio || 1);
    let changed = false;
    for (const v of Object.values(V)) if (v.cv) { const cw = Math.round(W * dpr), ch = Math.round(H * dpr); if (v.cv.width !== cw || v.cv.height !== ch) { v.cv.width = cw; v.cv.height = ch; changed = true; } }
    // resizing clears a canvas, and the resize observer runs after this frame's draw: redraw now, or the panel
    // flashes blank all the way through a width transition (entering the walkthrough)
    if (changed && active?.cv && !paused()) draw(active, performance.now());
    for (const s of scenes) {   // pin each paragraph in the middle of the screen (below the panel on phones)
      if (!s.pin) continue;
      const ph = s.pin.offsetHeight;
      s.pin.style.top = mobile ? `${Math.round(stage.offsetHeight + 14)}px` : `${Math.max(72, Math.round((innerHeight - ph) / 2 - 10))}px`;
    }
    kick();
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  const paused = () => document.documentElement.classList.contains('machine-open');

  function setTitle(v) {
    const st = v.mod.steps[Math.max(0, v.step)] || {}, t = st.t || '', c = C[st.c] || (v.mod.dark ? '#efe9da' : C.ink);
    if (ttl.textContent === t && ttl.style.color === c) return;
    ttl.classList.add('out');
    clearTimeout(setTitle.tm); setTitle.tm = setTimeout(() => { ttl.textContent = t; ttl.style.color = c; ttl.classList.toggle('onmap', c === C.paper); ttl.classList.remove('out'); }, reduced ? 0 : 160);
  }

  let curScene = null, snap = false;
  function update() {
    if (paused() || !scenes.length) return;
    const line = innerHeight * (mobile ? .74 : .5);
    // the scene the reading line is in; past a scene's end (a deep dive, the footer) its last step stays
    let cur = scenes[0], p = 0;
    for (const s of scenes) {
      const r = s.el.getBoundingClientRect();
      if (r.top > line) break;
      cur = s; p = Math.min(1, (line - r.top) / Math.max(1, r.height));
    }
    // a scene without text (the walkthrough): the panel takes the text column's place too
    if (!mobile) {
      const full = cur.el.classList.contains('notext') && p > 0 && p < 1;
      if (full) stage.style.setProperty('--shift', (document.getElementById('flow')?.offsetWidth || 440) + 40 + 'px');
      document.documentElement.classList.toggle('fullstage', full);
    }
    let k = cur.scrub ? 0 : Math.min(cur.total - 1, Math.floor(p * cur.total)), item = cur.items[0];
    for (const it of cur.items) { const n = it.scrub ? 1 : it.n; if (k < n) { item = it; break; } k -= n; }
    const v = V[item.vis], step = item.from + (item.scrub ? 0 : k);
    if (active !== v) {
      if (active) { active.el.classList.remove('on'); active.until = performance.now() + 500; active.mod.activate?.(false); }
      active = v; v.el.classList.add('on'); v.mod.activate?.(true);
    }
    if (item.scrub) v.p = p;
    if (v.step !== step) { v.step = step; v.mod.onStep?.(step); setTitle(v); }
    if (snap) { snap = false; for (let s = 0; s < v.a.length; s++) v.a[s] = s <= step ? 1 : 0; v.mod.snap?.(); }   // after a long jump: already built
    else if (!ttl.dataset.set) { ttl.dataset.set = 1; setTitle(v); }
    if (curScene !== cur) {
      curScene?.el.classList.remove('on'); cur.el.classList.add('on'); curScene = cur;
      const id = cur.el.id, sec = cur.el.dataset.sec;
      toc.forEach((a) => a.classList.toggle('on', a.dataset.scene === id && !a.classList.contains('s')));
      secs.forEach((s) => s.classList.toggle('on', s.dataset.sec === sec));
    }
    kick();
  }

  function frame(now) {
    raf = 0; const dt = Math.min(.1, (now - last) / 1000); last = now; let busy = false;
    if (paused()) return;
    for (const v of Object.values(V)) {
      if (v !== active && now > v.until) continue;
      for (let s = 0; s < v.a.length; s++) {
        const tgt = s <= v.step ? 1 : 0; if (v.a[s] === tgt) continue;
        if (reduced) { v.a[s] = tgt; continue; }
        const d = v.mod.steps[s].dur || .7;
        v.a[s] = tgt > v.a[s] ? Math.min(1, v.a[s] + dt / d) : Math.max(0, v.a[s] - dt / (d * .55)); busy = true;
      }
      if (v.cv) draw(v, now);
      if (v.mod.live || now < v.until) busy = true;
    }
    if (busy) kick();
  }
  function draw(v, now) {
    const { g, mod } = v; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const S = { step: v.step, a: (s) => v.a[s] || 0, e: (s) => ease(v.a[s] || 0), p: v.p, t: now / 1000, W, H, dpr, data, img, kick, vk: 1, mobile };
    K.boost = 1;
    try {
      if (mod.world) { mod.draw(g, S); return; }
      g.fillStyle = mod.dark ? '#1c1b19' : C.card; g.fillRect(0, 0, W, H);
      const [b0, b1] = mod.box || [0, VH], top = mobile ? 38 : 58, room = H - top - (mobile ? 8 : 18), k = Math.min(W / VW, room / (b1 - b0));
      g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W - VW * k) / 2, dpr * (top + (room - (b1 - b0) * k) / 2 - b0 * k)); S.vk = k;
      K.boost = mobile ? Math.min(1.45, Math.max(1, 9.5 / (12 * k))) : 1;
      mod.draw(g, S);
    } catch (err) { if (!v.err) { v.err = 1; console.error(`visual ${v.name}:`, err); } }
    K.boost = 1;
  }

  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', () => { size(); update(); });
  new ResizeObserver(() => size()).observe(panel);   // the panel widens for scenes without text
  document.fonts?.ready.then(() => { size(); update(); });
  new MutationObserver(() => { if (!paused()) { size(); update(); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  toc.forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); const el = document.getElementById(a.dataset.scene); if (!el) return;
    const y = el.classList.contains('hero') ? 0 : el.getBoundingClientRect().top + scrollY - innerHeight * (mobile ? .74 : .5) + 4;
    history.replaceState(null, '', '#' + a.dataset.scene);
    // long jumps: fade the panel out, jump, and fade the destination in already built (no flashing through scenes)
    if (reduced || Math.abs(y - scrollY) < innerHeight * 2.5) { scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' }); return; }
    panel.classList.add('jump');
    setTimeout(() => { snap = true; scrollTo({ top: y, behavior: 'auto' }); update(); requestAnimationFrame(() => panel.classList.remove('jump')); }, 130);
  }));
  size(); update();
  return { redraw: kick, update, visuals: V };
}
