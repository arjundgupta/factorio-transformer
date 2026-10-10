// sheet.html?vis=NAME[&a=.5][&cols=4][&from=0&to=9][&boost=1][&off=5]: every step of one visual, fully built (or at build fraction
// a), side by side on one page with the real data. A development aid for checking a whole scene at a glance. boost: the
// phones' smallest label size (as the front page sets it: kit.mjs K.min), for checking labels at phone width.
import { VW, VH, K, P, SERIF, ease } from './kit.mjs';
const q = new URLSearchParams(location.search), name = q.get('vis'), frac = q.has('a') ? +q.get('a') : 1, cols = +q.get('cols') || 4;
const [meta, scenes] = await Promise.all(['assets/app/meta.json', 'assets/app/scenes.json'].map((u) => fetch(u + '?t=' + Date.now()).then((r) => r.json())));
const data = { ...meta, ...scenes }, mod = (await import(`./scenes/${name}.mjs?t=${Date.now()}`)).default;
const off = new Set((q.get('off') || '').split(',').filter(Boolean).map(Number));
const from = +q.get('from') || 0, to = q.has('to') ? +q.get('to') : mod.steps.length - 1;
const sheet = document.getElementById('sheet'); sheet.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
const IM = {};
function img(n) {
  if (data.shots?.[n]?.have === false) return null;
  let e = IM[n]; if (!e) { e = IM[n] = new Image(); e.src = `assets/white/shots/sm/${n}.webp`; e.decode().then(() => { e._ok = 1; draw(); }).catch(() => {}); }
  return e._ok ? e : null;
}
const tiles = []; for (let i = from; i <= to; i++) { const cv = document.createElement('canvas'); sheet.append(cv); tiles.push([i, cv]); }
mod.init?.({ data, kick: draw, img, panel: document.body });
function draw() {
  const [b0, b1] = mod.box || [0, VH], dpr = 2;
  for (const [i, cv] of tiles) {
    const w = cv.clientWidth || 400, k = w / VW, h = (b1 - b0) * k + 26;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = mod.dark ? '#1c1b19' : '#fff'; g.fillRect(0, 0, w, h);
    g.fillStyle = mod.dark ? '#ddd' : P.muted; g.font = `11px ${SERIF}`; g.fillText(`${i} · ${mod.steps[i].t || ''}`, 8, 16);
    const a = (s) => (off.has(s) && s !== i ? 0 : s < i ? 1 : s === i ? frac : 0);   // (off: earlier steps left out, as a figure's data-on does)
    const S = { step: i, a, e: (s) => ease(a(s)), p: frac, t: 1.234, W: w, H: h, dpr, data, img, kick: draw, vk: k, mobile: false };
    g.setTransform(dpr * k, 0, 0, dpr * k, 0, dpr * (26 - b0 * k)); K.boost = 1; K.min = q.has('boost') ? 11 / k : 0;
    try { mod.draw(g, S); } catch (err) { console.error(`step ${i}:`, err); g.fillStyle = 'red'; g.fillText(String(err), 10, b0 + 40); }
    K.boost = 1; K.min = 0;
  }
}
await document.fonts.ready; draw(); addEventListener('resize', draw);
