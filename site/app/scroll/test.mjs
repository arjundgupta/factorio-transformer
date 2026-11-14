// test.html?vis=NAME[&vis=NAME2]: every step of one or more visuals as its own short scene, with the real data.
import { initScroll } from './scroll.mjs';
const q = new URLSearchParams(location.search), names = q.getAll('vis');
const [meta, scenes] = await Promise.all(['assets/app/meta.json', 'assets/app/scenes.json'].map((u) => fetch(u + '?t=' + Date.now()).then((r) => r.json())));
const data = { ...meta, ...scenes };
const visuals = {}, flow = document.getElementById('flow');
for (const n of names) {
  const mod = (await import(`./scenes/${n}.mjs?t=${Date.now()}`)).default; visuals[n] = mod;
  mod.steps.forEach((s, i) => {
    const el = document.createElement('div'); el.className = 'scene'; el.id = `${n}-${i}`; el.dataset.vis = n; el.dataset.from = i; el.dataset.n = 1; el.style.setProperty('--n', 1);
    el.innerHTML = `<div class="pin"><h3>${n} · step ${i}</h3><p>${s.t || ''}</p></div>`; flow.append(el);
  });
}
initScroll({ visuals, data });
