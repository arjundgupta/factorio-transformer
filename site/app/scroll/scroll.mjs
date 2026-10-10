// Scenes. Each text scene (.scene) is one resting place of the page: scrolling moves from one text to the next,
// and while a text is up its visual plays through its steps on its own, each building in over ~0.7 s and holding
// long enough to be read. Coming back up to a text shows it finished. Small marks under the panel show the steps
// and can be clicked (or the left/right keys used) to move between them by hand.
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
    return { el, items, total, scrub: !!items[0]?.scrub, pin: el.querySelector('.pin') };
  }).filter((s) => s.items.length && s.items.every((it) => visuals[it.vis]));   // (a scene of words only keeps the visual before it)
  const toc = [...document.querySelectorAll('#toc a[data-scene]')], secs = [...document.querySelectorAll('#toc [data-sec]')];

  // shared screenshot cache: the 1280 px copy first, then the full one
  const IM = {};
  function img(name, need = 0, vec = false) {
    if (vec && data.shots?.[name]?.vec) {   // the copy without its rendered wires, for views that draw them as vectors
      let v = IM[name + ':vec'];
      if (!v) { v = IM[name + ':vec'] = { sm: new Image(), full: null }; v.sm.src = `assets/white/shots/sm/${name}.webp`;
        v.sm.decode().then(() => { v.sm._ok = 1; kick(); const f = new Image(); f.src = `assets/white/shots/vec/${name}.avif`; f.decode().then(() => { f._sm = v.sm; f._vec = 1; v.full = f; kick(); }).catch(() => {}); }).catch(() => {}); }
      return v.full || (v.sm._ok ? v.sm : null);
    }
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
    const r = panel.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.max(1, Math.min((devicePixelRatio || 1) * (visualViewport?.scale || 1), 6, Math.sqrt(32e6 / Math.max(1, W * H))));   // the real zoom, pinch included
    for (const v of Object.values(V)) if (v.cv) { v.cv.width = Math.round(W * dpr); v.cv.height = Math.round(H * dpr); }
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

  // ---- the player: which state of the current text's visual is up, and when the next one starts
  const HOLD = .6, SCRUB = 9, PACE = 1.4;   // seconds a built state is held; seconds a scrubbed visual (the clock) takes; how much faster than written each state builds
  const play = { scene: null, k: 0, manual: false, t0: 0, tm: 0, item: null };
  const dots = document.createElement('div'); dots.className = 'dots'; panel.append(dots);
  function stateOf(sc, k) { for (const it of sc.items) { const n = it.scrub ? 1 : it.n; if (k < n) return [it, k]; k -= n; } return [sc.items[0], 0]; }
  function dwell(sc, k) {   // how long state k is up before the next one starts
    const [item, kk] = stateOf(sc, k), v = V[item.vis];
    if (item.scrub) return SCRUB + HOLD;
    if (v.mod.dom) return v.el.querySelector('video') ? 6 : 2.6;   // a video, or a chart or widget to look over
    return (v.mod.steps[item.from + kk]?.dur || .7) / PACE + (v.mod.world ? 1.4 : HOLD);
  }
  function arm() {
    clearTimeout(play.tm);
    if (play.manual || reduced || !play.scene || play.k >= play.scene.total - 1) return;
    play.tm = setTimeout(() => { if (!paused()) { play.k++; update(); } arm(); }, dwell(play.scene, play.k) * 1000);
  }
  function go(k) {   // by hand: show state k of the current text and stop playing
    if (!play.scene) return;
    play.manual = true; clearTimeout(play.tm); play.k = Math.max(0, Math.min(play.scene.total - 1, k)); update();
  }
  function marks(sc) {
    dots.textContent = '';
    if (sc.total < 2) return;
    for (let i = 0; i < sc.total; i++) { const d = document.createElement('i'); d.addEventListener('click', () => go(i)); dots.append(d); }
  }
  dots.addEventListener('mousedown', (e) => e.preventDefault());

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
      if (full) stage.style.setProperty('--shift', (document.getElementById('flow')?.offsetWidth || 440) + (parseFloat(getComputedStyle(stage.parentElement).columnGap) || 40) + 'px');
      document.documentElement.classList.toggle('fullstage', full);
    }
    if (play.scene !== cur) {   // a new text: play from its first state (or show it finished, coming back up to it)
      const down = !play.scene || scenes.indexOf(cur) >= scenes.indexOf(play.scene);
      play.scene = cur; play.manual = false; play.k = down && !reduced ? 0 : cur.total - 1; play.t0 = down && !reduced ? performance.now() : -1e9;
      marks(cur); arm();
    }
    const [item, k] = stateOf(cur, Math.min(cur.total - 1, play.k));
    const v = V[item.vis], step = item.from + (item.scrub ? 0 : k);
    play.item = item;
    [...dots.children].forEach((d, i) => { d.classList.toggle('on', i === play.k); d.classList.toggle('done', i < play.k); });
    if (active !== v) {
      if (active) { active.el.classList.remove('on'); active.until = performance.now() + 500; active.mod.activate?.(false); }
      active = v; v.el.classList.add('on'); v.mod.activate?.(true);
      if (!v.cv) ttl.style.top = '';   // charts, widgets, videos: the caption stays at the top
    }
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
    if (active && play.item?.scrub) {   // a scrubbed visual (the clock) plays through on its own
      const t = reduced ? 1 : Math.max(0, Math.min(1, (now - play.t0) / (SCRUB * 1000)));
      if (active.p !== t) { active.p = t; busy = true; }
    }
    for (const v of Object.values(V)) {
      if (v !== active && now > v.until) continue;
      for (let s = 0; s < v.a.length; s++) {
        const tgt = s <= v.step ? 1 : 0; if (v.a[s] === tgt) continue;
        if (reduced) { v.a[s] = tgt; continue; }
        const d = (v.mod.steps[s].dur || .7) / PACE;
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
      if (mod.world) { if (v === active) ttl.style.top = ''; mod.draw(g, S); return; }
      g.fillStyle = mod.dark ? '#1c1b19' : C.card; g.fillRect(0, 0, W, H);
      // wide screens: the caption sits right under the drawing, not at the top of the panel
      const [b0, b1] = mod.box || [0, VH], top = mobile ? 38 : 20, room = H - top - (mobile ? 20 : 66), k = Math.min(W / VW, room / (b1 - b0));
      if (!mobile && v === active) ttl.style.top = Math.round(top + (room + (b1 - b0) * k) / 2 + 8) + 'px';
      g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W - VW * k) / 2, dpr * (top + (room - (b1 - b0) * k) / 2 - b0 * k)); S.vk = k;
      K.boost = mobile ? Math.min(1.45, Math.max(1, 9.5 / (12 * k))) : 1;
      mod.draw(g, S);
    } catch (err) { if (!v.err) { v.err = 1; console.error(`visual ${v.name}:`, err); } }
    K.boost = 1;
  }

  // ---- magnetic scrolling (wide screens): every text is a resting place. A push of the wheel or a key glides to
  // the next one; nothing rests in between. Anything far from a text (the opening, the appendix) scrolls freely.
  const lineY = () => innerHeight * (mobile ? .74 : .5);
  function rests() {
    const line = lineY(), max = document.documentElement.scrollHeight - innerHeight;
    return [...new Set(scenes.map((s) => { const r = s.el.getBoundingClientRect(); return Math.max(0, Math.min(max, Math.round(r.top + scrollY + r.height / 2 - line))); }))].sort((p, q) => p - q);
  }
  function restFrom(d) {   // the next text's resting place in direction d, or null where the page scrolls freely
    const y = scrollY, list = rests();
    let t = null;
    if (d > 0) { for (const s of list) if (s > y + 6) { t = s; break; } }
    else for (let i = list.length - 1; i >= 0; i--) if (list[i] < y - 6) { t = list[i]; break; }
    return t === null || Math.abs(t - y) > innerHeight * 1.7 ? null : t;
  }
  const pull = (t) => 1 - Math.pow(1 - Math.pow(t, 1.6), 3);   // picks up speed, then lands softly
  let glideTo = null, glideEnd = 0, lastWheel = 0, lastDelta = 0, settle = 0;
  function glide(to, d) {
    const from = scrollY, dist = to - from; if (Math.abs(dist) < 1) return;
    const dur = reduced ? 0 : Math.min(950, 460 + Math.abs(dist) * .5), t0 = performance.now(), me = glideTo = { to, d };
    const tick = (now) => {
      if (glideTo !== me) return;
      const t = dur ? Math.min(1, (now - t0) / dur) : 1;
      scrollTo({ top: from + dist * pull(t), behavior: 'instant' });
      if (t < 1) requestAnimationFrame(tick); else { glideTo = null; glideEnd = now; }
    };
    requestAnimationFrame(tick);
  }
  if (!mobile) {
    addEventListener('wheel', (e) => {
      if (paused() || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const now = performance.now(), dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY, d = Math.sign(dy); if (!d) return;
      // a new push (not the fading tail of the last one): a pause, a change of direction, or the wheel speeding up
      const fresh = now - lastWheel > 150 || Math.sign(lastDelta) !== d || Math.abs(dy) > Math.abs(lastDelta) * 1.5 + 8;
      lastWheel = now; lastDelta = dy;
      if (glideTo) { e.preventDefault(); if (fresh && d !== glideTo.d) { const t = restFrom(d); if (t !== null) glide(t, d); } return; }
      const t = restFrom(d); if (t === null) return;
      e.preventDefault();
      if (fresh || now - glideEnd > 1200) glide(t, d);
    }, { passive: false });
    addEventListener('keydown', (e) => {
      if (paused() || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName)) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { if (play.scene?.total > 1) { e.preventDefault(); go(play.k + (e.key === 'ArrowRight' ? 1 : -1)); } return; }
      const d = ['ArrowDown', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey) ? 1 : ['ArrowUp', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey) ? -1 : 0;
      if (!d) return; const t = restFrom(d); if (t === null) return;
      e.preventDefault(); glide(t, d);
    });
    // whatever else moved the page (the scrollbar, a link): once it has stopped between two texts, land on the nearer
    const land = () => {
      clearTimeout(settle); if (glideTo || paused()) return;
      if (performance.now() - lastWheel < 220) { settle = setTimeout(land, 120); return; }   // still being pushed
      const y = scrollY; let best = null; for (const r of rests()) if (best === null || Math.abs(r - y) < Math.abs(best - y)) best = r;
      if (best !== null && Math.abs(best - y) > 2 && Math.abs(best - y) < innerHeight * .6) glide(best, Math.sign(best - y));
    };
    addEventListener('scroll', () => { clearTimeout(settle); if (!glideTo && !paused()) settle = setTimeout(land, 160); }, { passive: true });
  }
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', () => { size(); update(); });
  { let zt = 0; visualViewport?.addEventListener('resize', () => { clearTimeout(zt); zt = setTimeout(() => { size(); update(); }, 180); }); }   // pinch-zoom: redraw sharp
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
