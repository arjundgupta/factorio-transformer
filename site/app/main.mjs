// Page entry: charts and widgets, the stage (two columns on wide screens, inline on phones) and "Ask v3".
import { initWidgets } from './widgets.mjs';
import { initStage } from './stage.mjs';

const $ = (id) => document.getElementById(id);
const META = JSON.parse($('meta').textContent);
const wide = matchMedia('(min-width:900px)');
document.documentElement.classList.add(wide.matches ? 'wide' : 'narrow');

// widget data (tokenizer vocabulary, attention example) is not needed for the first screen
(window.requestIdleCallback || ((f) => setTimeout(f, 1200)))(() => initWidgets(META._data), { timeout: 4000 });
const stage = initStage(META, { mobile: !wide.matches });

// The two layouts arrange the same content differently: switching (e.g. rotating a tablet) reloads at the same place.
wide.addEventListener('change', () => {
  const sec = [...document.querySelectorAll('#text .sec')].filter((s) => s.getBoundingClientRect().top < innerHeight / 2).pop();
  if (sec) sessionStorage.setItem('fg-at', sec.id);
  location.reload();
});
const at = sessionStorage.getItem('fg-at');
if (at && $(at)) { sessionStorage.removeItem('fg-at'); $(at).scrollIntoView(); }

// Deep dives on wide screens: an open one widens over the stage (which fades out while it's on screen), so its
// tables and code have room; closing it brings the stage back
if (wide.matches) {
  const dds = [...document.querySelectorAll('#text details')];
  let raf = 0;
  const fit = () => {
    raf = 0; let any = false;
    for (const d of dds) {
      if (!d.open) { d.style.width = ''; d.classList.remove('wide'); continue; }
      d.classList.add('wide');
      const left = d.parentElement.getBoundingClientRect().left;
      d.style.width = Math.max(d.parentElement.clientWidth, Math.min(1100, innerWidth - left - 56)) + 'px';
      const r = d.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) any = true;
    }
    document.documentElement.classList.toggle('deep', any);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(fit); };
  dds.forEach((d) => d.addEventListener('toggle', kick));
  addEventListener('scroll', kick, { passive: true }); addEventListener('resize', kick);
}

// Contents on smaller screens: a button that opens the section list
const tocBtn = $('tocbtn'), toc = $('toc');
if (tocBtn) {
  const show = () => tocBtn.classList.toggle('on', scrollY > innerHeight * 0.8);
  addEventListener('scroll', show, { passive: true }); show();
  const set = (open) => { toc.classList.toggle('open', open); tocBtn.setAttribute('aria-expanded', open); };
  tocBtn.onclick = () => set(!toc.classList.contains('open'));
  toc.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
}

// Ask v3: the machine (and its 11 MB of weights and layout) loads only when someone runs a prompt
const inp = $('askin');
inp.addEventListener('input', () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9 .?!]/g, ''); });
let machine = null;
$('askform').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = (inp.value || inp.placeholder).trim(); if (!v) return;
  if (!wide.matches) inp.blur();   // phones: put the keyboard away; elsewhere focus comes back here on close
  if (!machine) {
    const { createMachine } = await import('../machine/machine.mjs');
    machine = createMachine(stage, {
      root: $('machine'), status: $('m-status'), screen: $('m-screen'), tick: $('m-tick'), play: $('m-play'), top: $('m-top'),
      close: $('m-close'), sub: $('m-sub'), skip: $('m-skip'), tip: $('m-tip'), follow: $('m-follow'), details: $('m-details'),
      pauseBtn: $('m-pause'), legend: $('m-legend'), speedBtns: [...document.querySelectorAll('#machine [data-s]')],
    });
    window.__machine = machine;
  }
  machine.open(v);
});
