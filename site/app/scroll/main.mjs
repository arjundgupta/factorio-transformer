// The page: scroll scenes (scroll.mjs) over one panel, the world camera, charts/widgets/videos as panel layers,
// the deep dives, the contents, and "Ask v3" (the full-screen machine on the old map component).
import { initScroll } from './scroll.mjs';
import { makeWorld } from './scenes/worldcam.mjs';
import { initWidgets } from '../widgets.mjs';
import { initStage } from '../stage.mjs';
import { C, text } from './kit.mjs';

const $ = (id) => document.getElementById(id);
const urls = JSON.parse($('urls').textContent), HOST = JSON.parse($('meta').textContent);
const wide = matchMedia('(min-width:900px)');
document.documentElement.classList.add(wide.matches ? 'wide' : 'narrow');
const [meta, scenes] = await Promise.all([fetch(urls.meta).then((r) => r.json()), fetch(urls.scenes).then((r) => r.json())]);
const data = { ...meta, ...scenes };

// ---- visuals: drawn in code (one module each), the world, and the DOM layers
const visuals = { world: makeWorld(meta) };
const need = {};
for (const el of document.querySelectorAll('.scene[data-items]'))
  for (const it of JSON.parse(el.dataset.items)) if (meta.custom.includes(it.vis)) need[it.vis] = Math.max(need[it.vis] || 0, it.from + it.n);
const placeholder = (name, n) => ({ box: [300, 460], steps: Array.from({ length: n }, () => ({ t: '' })),
  draw(g) { text(g, name, 300, 386, { size: 12, color: C.faint, align: 'center' }); } });
await Promise.all(Object.entries(need).map(async ([name, n]) => {
  try {
    const mod = (await import(`./scenes/${name}.mjs`)).default;
    if (mod.steps.length < n) mod.steps = [...mod.steps, ...Array.from({ length: n - mod.steps.length }, () => ({ t: '' }))];
    visuals[name] = mod;
  } catch (err) { console.warn(`scene ${name} not available yet:`, err.message); visuals[name] = placeholder(name, n); }
}));
// videos re-laid out for the tall panel (assets/video/*.panel.mp4): the real-time screen's two rows cut in halves
// and stacked in reading order; the trainer's two letter rows above its lamp row
const PANEL = { 'video:chat_v3_realtime': 'chat_v3_realtime', 'video:trainer_learning': 'trainer_learning' };
for (const el of [...document.querySelectorAll('#visdom .vlayer')]) {
  const key = el.dataset.vis, video = el.querySelector('video');
  if (video && PANEL[key]) {
    video.removeAttribute('src'); delete video.dataset.sm;
    video.dataset.src = `assets/white/video/${PANEL[key]}.panel.mp4`; video.dataset.poster = `assets/white/video/${PANEL[key]}.panel.jpg`;
  }
  visuals[key] = {
    dom: el, steps: [{ t: el.dataset.title || '', c: 'ink' }],
    activate(on) {   // videos load and play only while their scene is on
      if (!video) return;
      if (on) { if (!video.dataset.ready) { if (video.dataset.src) video.src = video.dataset.src; else if (!wide.matches && video.dataset.sm) video.src = video.dataset.sm; video.poster = video.dataset.poster; video.dataset.ready = 1; } video.muted = true; video.play().catch(() => {}); }
      else video.pause();
    },
  };
}
// poster frames ahead of time, so a video's place is never an empty box when its scene arrives
(window.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => { for (const v of document.querySelectorAll('.vlayer video[data-poster]')) if (!v.poster) v.poster = v.dataset.poster; });
const S = initScroll({ visuals, data });
$('visdom').remove();

// widget data (tokenizer vocabulary, attention example) and chart tooltips: not needed for the first screen
(window.requestIdleCallback || ((f) => setTimeout(f, 1200)))(() => initWidgets(urls.data), { timeout: 4000 });

// The two layouts arrange the same content differently: switching (e.g. rotating a tablet) reloads at the same place.
wide.addEventListener('change', () => {
  const cur = document.querySelector('.scene.on'); if (cur) sessionStorage.setItem('fg-at', cur.id);
  location.reload();
});
const at = sessionStorage.getItem('fg-at');
if (at && $(at)) { sessionStorage.removeItem('fg-at'); $(at).scrollIntoView(); }

// ---- deep dives (wide screens): an open one widens over the panel, which fades out while it is on screen
if (wide.matches) {
  const dds = [...document.querySelectorAll('.flow details')];
  let raf = 0;
  const fit = () => {
    raf = 0; let any = false;
    for (const d of dds) {
      if (!d.open) { d.style.width = ''; d.classList.remove('wide'); continue; }
      d.classList.add('wide');
      const left = d.parentElement.getBoundingClientRect().left;
      d.style.width = Math.max(d.parentElement.clientWidth, Math.min(900, innerWidth - left - 56)) + 'px';
      const r = d.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) any = true;
    }
    document.documentElement.classList.toggle('deep', any);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(fit); };
  dds.forEach((d) => d.addEventListener('toggle', kick));
  addEventListener('scroll', kick, { passive: true }); addEventListener('resize', kick);
}

// ---- contents on narrower screens: a button that opens the list
const tocBtn = $('tocbtn'), toc = $('toc');
const setToc = (open) => { toc.classList.toggle('open', open); tocBtn.setAttribute('aria-expanded', open); };
tocBtn.onclick = () => setToc(!toc.classList.contains('open'));
toc.addEventListener('click', (e) => { if (e.target.closest('a')) setToc(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') setToc(false); });

// ---- Ask v3: the machine (11 MB of weights and layout) loads only when someone runs a prompt. The attention
// scene then shows the reader's prompt instead of "TELL ME A JOKE" (same bit-exact numbers, recomputed here).
const stage = initStage(HOST, { mobile: !wide.matches, host: true });
// Run it: the opening's screen lands on the real screen in the live map, then the camera pulls back to the build
function band() {   // the free band between the live view's top bar and bottom readout
  const H = innerHeight; let y0 = 0, y1 = H;
  for (const el of document.querySelectorAll('#machine .m-top, #machine .m-bottom')) {
    const b = el.getBoundingClientRect(); if (!b.height) continue;
    if (b.top + b.height / 2 < H / 2) y0 = Math.max(y0, b.bottom + 8); else y1 = Math.min(y1, b.top - 8);
  }
  return [y0, y1];
}
function flyInto(im, r) {
  const W = innerWidth, H = innerHeight, [y0, y1] = band(), asp = r.width / r.height;
  const tw = Math.min(W * .86, (y1 - y0) * .8 * asp), th = tw / asp, tx = (W - tw) / 2, ty = (y0 + y1) / 2 - th / 2;
  // the camera starts where the picture was filmed (its first line: the screen's top row, cells 0-15, 18.3 tiles wide
  // from x -890.15, y 1066.85; harness/record_chat.py), at the picture's own scale, so it lands on the real screen
  const k = tw / 18.3;
  stage.setView([-890.15 + (W / 2 - tx) / k, 1066.85 + (H / 2 - ty) / k, W / k]);
  const c = document.createElement('canvas'); c.className = 'hfly';   // the video's current frame
  c.width = im.videoWidth || 1800; c.height = im.videoHeight || 1061; try { c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); } catch (e) {}
  Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  document.body.append(c); c.getBoundingClientRect();
  c.style.transform = `translate(${tx - r.left}px, ${ty - r.top}px) scale(${tw / r.width})`;
  c.style.opacity = '0';
  setTimeout(() => c.remove(), 1600);
}
// the full-screen map grows out of the picture it was opened from
function growFrom(el) {
  const g = document.getElementById('game'), r = el?.getBoundingClientRect();
  const on = r && r.bottom > 0 && r.top < innerHeight && r.width > 0;
  const v = on ? [r.top, innerWidth - r.right, innerHeight - r.bottom, r.left].map((x) => Math.max(0, x) + 'px') : ['12%', '12%', '12%', '12%'];
  ['--ft', '--fr', '--fb', '--fl'].forEach((k, i) => g.style.setProperty(k, v[i]));
}
visuals.world.onExplore = (st) => { growFrom(document.querySelector('#stage .panel')); stage.explore(st); };
const inp = $('askin');
inp.addEventListener('input', () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9 .?!]/g, ''); });
let machine = null, mod = null;
$('askform').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = (inp.value || inp.placeholder).trim(); if (!v) return;
  if (!wide.matches) inp.blur();
  if (!machine) {
    mod = await import('../../machine/machine.mjs');
    machine = mod.createMachine(stage, {
      root: $('machine'), status: $('m-status'), screen: $('m-screen'), tick: $('m-tick'), play: $('m-play'), top: $('m-top'),
      close: $('m-close'), sub: $('m-sub'), skip: $('m-skip'), tip: $('m-tip'), follow: $('m-follow'), details: $('m-details'),
      pauseBtn: $('m-pause'), legend: $('m-legend'), speedBtns: [...document.querySelectorAll('#machine [data-s]')],
    });
  }
  // the opening's screen lifts off the page and grows into the live view as the map fades in
  const im = document.querySelector('#hscreen video'), r = im?.getBoundingClientRect();
  const fly = !!(r && r.bottom > 0 && r.top < innerHeight) && !document.documentElement.classList.contains('machine-open');
  ['--ft', '--fr', '--fb', '--fl'].forEach((k) => $('game').style.setProperty(k, '0px'));
  const opened = machine.open(v, { hold: fly ? 1150 : 0 });
  if (fly) flyInto(im, r);
  await opened;
  const M = mod.getModel?.();
  if (M && data.attn) {
    try {
      const { attnScene } = await import('./data/attn.mjs');
      data.attn = attnScene(M, v, data.attn.l, data.attn.h);
      document.querySelectorAll('.pq').forEach((el) => { el.textContent = v; });
      S.redraw();
    } catch (err) { console.warn('attention scene for the prompt:', err); }
  }
});
