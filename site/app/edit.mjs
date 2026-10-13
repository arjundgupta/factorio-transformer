// Edit mode: loaded only by edit.html (the front page built with FG_EDIT=1), served by edit_server.py.
// Click any text and type; clicking away saves it into its source file (the markdown, for the article).
// ⌘B / ⌘I bold and italic, Esc undoes the edit, Enter finishes it. The words drawn inside a figure or a chart: its
// "Edit text" button. With ?calm nothing on the page moves: figures are drawn complete and the camera jumps.
document.documentElement.classList.add('editing');
const css = document.createElement('style');
css.textContent = `
html.calm *,html.calm *::before,html.calm *::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}
html.editing [data-ef]{cursor:text;border-radius:3px;outline:none}
html.editing [data-ef]:hover{background:#fff3c4}
html.editing [data-ef]:focus{background:#fff;box-shadow:0 0 0 2px #f2c94c}
.ed-badge{position:fixed;right:16px;bottom:16px;z-index:100;font:12px/1.4 ui-monospace,Menlo,monospace;background:#1a1917;color:#efe9da;border-radius:6px;padding:6px 10px;box-shadow:0 4px 16px #0003;max-width:min(520px,calc(100vw - 32px));white-space:pre-wrap}
.ed-badge.err{background:#c9372c;color:#fff}
.ed-figbtn{position:absolute!important;top:6px!important;right:6px!important;left:auto!important;bottom:auto!important;width:auto!important;height:auto!important;min-height:0!important;max-width:none!important;display:inline-block!important;margin:0!important;z-index:8;font:10px/1.2 ui-monospace,Menlo,monospace;border:0;border-radius:3px;padding:3px 6px!important;cursor:pointer;background:#1a1917;color:#efe9da;opacity:0}   /* (small, in the corner: page rules for buttons in a figure don't stretch it) */
figure:hover>.ed-figbtn,.seq-vis:hover>.ed-figbtn{opacity:.6}.ed-figbtn:hover{opacity:1!important}
.ed-badge:empty{display:none}
@media (min-width:1200px){
  html.calm #toc{display:block!important;opacity:1!important;pointer-events:auto!important;max-height:calc(100vh - 48px);overflow:auto;scrollbar-width:none}
  html.calm .walk-pin,html.calm .walk.short .walk-pin{padding-left:236px!important}
}
.ed-shade{position:fixed;inset:0;z-index:101;background:#0006;display:flex;align-items:center;justify-content:center}
.ed-box{width:min(760px,calc(100vw - 32px));max-height:calc(100vh - 48px);overflow:auto;background:#fbfbf9;border-radius:10px;padding:18px;box-shadow:0 12px 48px #0006;font:13px ui-monospace,Menlo,monospace;color:#1a1a1a}
.ed-box h4{margin:0 0 10px;font-weight:600}
.ed-box input{width:100%;box-sizing:border-box;font:15px/1.5 Georgia,serif;padding:9px;border:1px solid #c9c7c0;border-radius:6px;background:#fff;color:#1a1a1a}
.ed-box .row{margin:10px 0}
.ed-box .acts{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;align-items:center}
.ed-box .msg{flex:1;color:#c9372c;font-size:12px;white-space:pre-wrap}
.ed-box button{font:12px ui-monospace,Menlo,monospace;border:0;border-radius:5px;padding:6px 10px;cursor:pointer;background:#1a1917;color:#efe9da}
.ed-box button.sec{background:#e3e1db;color:#1a1a1a}`;
document.head.append(css);

const badge = document.createElement('div'); badge.className = 'ed-badge'; 
document.body.append(badge);
let calm = null;
const status = (t, err) => {
  badge.textContent = t; badge.classList.toggle('err', !!err); clearTimeout(calm);
  if (!err) calm = setTimeout(() => { badge.textContent = ''; }, 2500);
};

async function post(body) {
  try { return await (await fetch('/edit/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json(); }
  catch (e) { return { ok: false, error: 'the edit server is not running (site/edit_server.py)' }; }
}

// ---- the page's HTML back to markdown
function md(el) {
  let out = '';
  const walk = (n) => {
    if (n.nodeType === 3) { out += n.textContent; return; }
    if (n.nodeType !== 1) return;
    const t = n.tagName, kids = () => n.childNodes.forEach(walk);
    if (t === 'STRONG' || t === 'B') { out += '**'; kids(); out += '**'; }
    else if (t === 'EM' || t === 'I') { out += '*'; kids(); out += '*'; }
    else if (t === 'CODE') { out += '`' + n.textContent + '`'; }
    else if (t === 'SUP' || t === 'SUB') { out += `<${t.toLowerCase()}>`; kids(); out += `</${t.toLowerCase()}>`; }
    else if (t === 'A') { out += '['; kids(); out += `](${n.getAttribute('href')})`; }
    else if (t === 'BR') { out += ' '; }
    else if (t === 'P' && n !== el) { kids(); out += '\n\n'; }
    else if ((t === 'UL' || t === 'OL') && n !== el) { [...n.children].forEach(walk); out += '\n'; }
    else if (t === 'LI') { out += (n.parentElement.tagName === 'OL' ? `${[...n.parentElement.children].indexOf(n) + 1}. ` : '- '); kids(); out += '\n'; }
    else kids();
  };
  walk(el);
  return out.replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
// the page shows a quoted prompt in curly quotes; the source has straight ones
const unquote = (v, src) => v.replace(/“([^“”]+)”/g, (m, q) => (src.includes(`"${q}"`) ? `"${q}"` : m));
const cap = (t) => t.slice(0, 1).toUpperCase() + t.slice(1);

// a passage of several blocks: the first carries the source, the rest (.edsib) are saved with it
const mdBlock = (x) => (x.tagName === 'UL' || x.tagName === 'OL' ? [...x.children].map((li) => md(li)).join('\n') : md(x));
function valueOf(el) {
  const k = el.dataset.ek;
  if (!k && el._sibs?.length) return unquote([el, ...el._sibs].map(mdBlock).join('\n\n'), el.dataset.ev);
  if (k === 'html') { const c = el.cloneNode(true); c.querySelectorAll('.pk').forEach((m) => m.replaceWith(m.textContent)); return c.innerHTML.replace(/&nbsp;/g, ' ').replace(/<br>$/, '').trim(); }   // (the page's own marks on part names are not in the source)
  if (k === 'ann' || k === 'quoted') return el.textContent.replace(/\s+/g, ' ').trim();
  return unquote(md(el), el.dataset.ev);
}

async function save(el) {
  const { ef: file, eo: old, ev: val, ek: kind } = el.dataset, v = valueOf(el);
  if (kind === 'quoted' ? v === cap(val) || v === val : v === val) return true;
  if (!v) return status('empty text not saved', true), false;
  status('saving…');
  let r, now;
  if (kind === 'ann') {
    const [shot, i, field] = el.dataset.ea.split('|');
    r = await post({ kind: 'ann', shot, i: +i, field, value: v, later: true }); now = v;
  } else if (kind === 'quoted') {
    now = /^[a-z]/.test(val) ? v.slice(0, 1).toLowerCase() + v.slice(1) : v;   // (shown with a capital, kept lower case)
    r = await post({ kind: 'replace', file, old: val, new: now, later: true });
  } else {
    const i = old.indexOf(val); now = old.slice(0, i) + v + old.slice(i + val.length);
    r = await post({ kind: 'replace', file, old, new: now, ctx: el.dataset.ex, later: true });
  }
  if (!r.ok) return status(r.error, true), false;
  if (kind === 'quoted' || kind === 'ann') el.dataset.ev = now; else { el.dataset.eo = now; el.dataset.ev = v; }
  status('saved to ' + (kind === 'ann' ? 'data/annotations.json' : file));
  return true;
}

// ---- in place
for (const el of document.querySelectorAll('[data-ef]')) {
  const sibs = [];
  for (let x = el.nextElementSibling; x && x.classList.contains('edsib'); x = x.nextElementSibling) sibs.push(x);
  el._sibs = sibs;
  const all = [el, ...sibs], snap = () => all.map((x) => x.innerHTML);
  let start = null;
  for (const x of all) {
    x.contentEditable = 'true'; x.spellcheck = true;
    x.addEventListener('focus', () => { if (!start) start = snap(); });
    x.addEventListener('keydown', (e) => {
      e.stopPropagation();   // (the page's own keys, e.g. arrows that step through the game, stay out of the way)
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); x.blur(); }
      if (e.key === 'Escape' && start) { all.forEach((y, i) => { y.innerHTML = start[i]; }); x.blur(); }
      if ((e.metaKey || e.ctrlKey) && (e.key === 'b' || e.key === 'i')) { e.preventDefault(); document.execCommand(e.key === 'b' ? 'bold' : 'italic'); }
    });
    x.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    x.addEventListener('blur', () => setTimeout(async () => {
      if (all.includes(document.activeElement) || !start) return;   // (still in the same passage)
      const was = start; start = null;
      if (snap().join('') === was.join('')) return;
      if (!(await save(el)) && !valueOf(el)) all.forEach((y, i) => { y.innerHTML = was[i]; });
    }, 0));
  }
}
// links inside text don't navigate while editing
document.addEventListener('click', (e) => { if (e.target.closest('[data-ef]') && e.target.closest('a')) e.preventDefault(); }, true);

// ---- the words drawn inside a figure (its scene module) or a chart (charts.py); the page reloads after a save
const y = sessionStorage.getItem('fg-edit-y');
if (y !== null) { sessionStorage.removeItem('fg-edit-y'); setTimeout(() => scrollTo(0, +y), 600); }

async function figureText(fig) {
  // a figure (drawn on a canvas): the strings its module draws; a chart: the words in its SVG. Each is saved as the
  // string literal it comes from
  const fields = [];
  const vis = fig.dataset.vis || fig.closest('.seq')?.dataset.vis;   // (a run's pinned frame: its section names the module)
  if (vis) {
    const mod = `app/scroll/scenes/${vis}.mjs`;
    const { strings } = await (await fetch(`/edit/strings?file=${mod}`)).json();
    for (const t of strings) fields.push({ value: t, files: [mod] });
  } else {
    const seen = new Set();
    for (const t of fig.querySelectorAll('svg text')) {
      const s = t.textContent.trim();
      if (s && /[A-Za-z]/.test(s) && !seen.has(s)) { seen.add(s); fields.push({ value: s, files: ['charts.py'] }); }
    }
  }
  if (!fields.length) return status('no editable text in this figure', true);
  const shade = document.createElement('div'); shade.className = 'ed-shade';
  const box = document.createElement('div'); box.className = 'ed-box'; shade.append(box);
  box.innerHTML = '<h4>Text in this figure</h4>';
  const inputs = fields.map((f) => { const row = document.createElement('div'); row.className = 'row'; const i = document.createElement('input'); i.value = f.value; row.append(i); box.append(row); return i; });
  const acts = document.createElement('div'); acts.className = 'acts';
  acts.innerHTML = '<span class="msg"></span><button class="sec" type="button">Cancel</button><button type="button">Save</button>'; box.append(acts);
  const msg = acts.querySelector('.msg'), [cancel, ok] = acts.querySelectorAll('button');
  cancel.onclick = () => shade.remove(); shade.onclick = (e) => { if (e.target === shade) shade.remove(); };
  shade.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') shade.remove(); if (e.key === 'Enter') ok.click(); });
  ok.onclick = async () => {
    const changed = inputs.map((i, k) => [i.value, k]).filter(([v, k]) => v !== fields[k].value);
    if (!changed.length) return shade.remove();
    msg.style.color = '#8b8b8b'; msg.textContent = 'saving and rebuilding…';
    for (const [v, k] of changed) { const r = await post({ kind: 'quoted', files: fields[k].files, old: fields[k].value, new: v }); if (!r.ok) { msg.style.color = '#c9372c'; msg.textContent = r.error; return; } }
    sessionStorage.setItem('fg-edit-y', String(scrollY)); location.reload();
  };
  document.body.append(shade); inputs[0].focus();
}
for (const fig of document.querySelectorAll('figure.fig[data-vis], .seq[data-vis] .seq-vis, figure.chart')) {
  if (getComputedStyle(fig).position === 'static') fig.style.position = 'relative';
  const b = document.createElement('button'); b.type = 'button'; b.className = 'ed-figbtn'; b.textContent = 'Edit text';
  b.addEventListener('click', (e) => { e.stopPropagation(); figureText(fig); });
  fig.append(b);
}
