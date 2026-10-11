// "Ask v3": runs a prompt through the bit-exact v3 (engine.mjs) and lights up the real build on the world map,
// entity by entity, on the tick each one settles in the game (layout from site/machine/export_machine.py).
import { makeModel, run } from './engine.mjs';

const BASE = 'assets/machine';
const PERIOD = 287, TPS = 60;           // one step = 287 game ticks; the game runs 60 ticks per second
const FLASH = 14;                       // ticks a combinator glows bright after it settles
// At night: the build dimmed, each combinator lit as it settles (additive light, brighter for a bigger value).
// The clock's colour code (app/scroll/scenes/clock.mjs): each combinator lit in the colour of the stage it belongs to,
// on the tick it settles; stronger for a bigger value. Brighter than the clock's own (on white): these sit on the
// game's grey floor.
const STAGE = {   // stage -> colour, legend (build_site.py writes the same key)
  input: [242, 228, 196], norm: [255, 92, 170], qkv: [255, 82, 82], mem: [255, 204, 40], score: [255, 150, 40],
  exp: [72, 150, 255], wval: [176, 124, 255], mlp: [40, 214, 204], head: [96, 226, 118], screen: [196, 190, 178],
};
const ROLE = {   // the build's roles -> stage (as the clock groups them)
  keyboard: 'input', controller: 'input', detok: 'input', emb: 'input', embedding: 'input', norm: 'norm', norm1: 'norm', norm2: 'norm', final_norm: 'norm',
  q: 'qkv', k: 'qkv', v: 'qkv', 'qkv.shift': 'qkv', qkv: 'qkv', kvwrite: 'mem', kcell: 'mem', vcell: 'mem',
  score: 'score', softmax: 'exp', exp: 'exp', wval: 'wval', wo: 'wval', 'wo.post': 'wval',
  w1: 'mlp', 'w1.post': 'mlp', w2: 'mlp', 'w2.post': 'mlp', head: 'head', 'head.post': 'head', screen: 'screen', panel: 'screen',
};
const stageOf = (r) => STAGE[ROLE[r] || ROLE[r.split('.')[0]] || (/^KEY|^key|^RESET/.test(r) ? 'input' : '')] || null;
const COL = { pos: STAGE.input, neg: STAGE.input, attn: STAGE.score, mem: STAGE.mem, exp: STAGE.exp, win: STAGE.head, idle: STAGE.screen, key: STAGE.input };
const SERIF = '"FG Palatino","Palatino","Palatino Linotype","Book Antiqua","P052","URW Palladio L",Georgia,"Times New Roman",serif';
const PHASES = {  // what a tick is doing, by the parts that settle on it
  emb: 'embedding', norm: 'RMSNorm', q: 'query, key, value', k: 'query, key, value', v: 'query, key, value',
  'qkv.shift': 'query, key, value', kvwrite: 'writing the KV cache', kcell: 'writing the KV cache', vcell: 'writing the KV cache',
  score: 'attention scores', softmax: 'softmax', exp: 'softmax', wval: 'weighted values', wo: 'output projection',
  'wo.post': 'residual add', w1: 'MLP', 'w1.post': 'MLP (ReLU)', w2: 'MLP', 'w2.post': 'residual add',
  head: 'output head', 'head.post': 'choosing the next token', detok: 'tokens back to letters', screen: 'writing to the screen',
};

let M = null, LAY = null, loading = null;
export const getModel = () => M;   // the loaded v3 (the scroll page reruns its attention scene on the reader's prompt)

async function fetchBin(url, onBytes) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onBytes(value.length, total); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out.buffer;
}

async function load(progress) {
  if (M) return;
  if (!loading) loading = (async () => {
    let got = 0; const tick = (n) => { got += n; progress(got); };
    const [wm, lm] = await Promise.all([fetch(`${BASE}/weights.json`).then(r => r.json()), fetch(`${BASE}/layout.json`).then(r => r.json())]);
    const [wb, lb] = await Promise.all([fetchBin(`${BASE}/weights.bin`, tick), fetchBin(`${BASE}/layout.bin`, tick)]);
    M = makeModel(wm, wb);
    LAY = parseLayout(lm, lb);
  })();
  return loading;
}

function parseLayout(meta, buf) { return reparse(meta, buf); }

function reparse(meta, buf) {
  const n = meta.n, dv = new DataView(buf), S = 18;
  const L = { n, x: new Float32Array(n), y: new Float32Array(n), w: new Uint8Array(n), h: new Uint8Array(n), g: new Uint16Array(n),
    a: new Uint16Array(n), b: new Uint8Array(n), kind: new Uint8Array(n), t: new Uint16Array(n), meta };
  for (let i = 0, o = 0; i < n; i++, o += S) {
    L.x[i] = dv.getFloat32(o, true); L.y[i] = dv.getFloat32(o + 4, true); L.w[i] = dv.getUint8(o + 8); L.h[i] = dv.getUint8(o + 9);
    L.g[i] = dv.getUint16(o + 10, true); L.a[i] = dv.getUint16(o + 12, true); L.b[i] = dv.getUint8(o + 14); L.kind[i] = dv.getUint8(o + 15);
    L.t[i] = dv.getUint16(o + 16, true);
  }
  // group name -> [layer, role]
  L.layer = new Int8Array(meta.groups.length); L.role = [];
  meta.groups.forEach((s, i) => { const [l, r] = s.split('|'); L.layer[i] = +l; L.role.push(r); });
  // entities by tick; spatial buckets (16 tiles) for culling when zoomed in
  L.byTick = Array.from({ length: PERIOD }, () => []);
  for (let i = 0; i < n; i++) if (L.t[i] < PERIOD) L.byTick[L.t[i]].push(i);
  L.bucket = new Map(); const B = 16;
  for (let i = 0; i < n; i++) { const k = Math.floor(L.x[i] / B) + ',' + Math.floor(L.y[i] / B); let arr = L.bucket.get(k); if (!arr) L.bucket.set(k, arr = []); arr.push(i); }
  // phase label per tick: the role with most entities settling on that tick
  L.phase = []; let last = 'controller';
  for (let t = 0; t < PERIOD; t++) {
    const cnt = {}; for (const i of L.byTick[t]) { const r = L.role[L.g[i]]; if (PHASES[r]) cnt[r] = (cnt[r] || 0) + 1; }
    const best = Object.entries(cnt).sort((p, q) => q[1] - p[1])[0];
    if (best) last = best[0];
    const lay = best ? L.layer[L.g[L.byTick[t].find(i => L.role[L.g[i]] === best[0])]] : -1;
    L.phase.push({ role: last, layer: lay });
  }
  // screen panels in reading order, keyboard keys
  L.panels = []; L.keys = [];
  for (let i = 0; i < n; i++) { const r = L.role[L.g[i]]; if (r === 'panel') L.panels.push(i); if (r === 'key.const' || /^KEY\d+\.const$/.test(r)) L.keys.push(i); }
  L.panels.sort((p, q) => L.a[p] - L.a[q]);
  L.keys.sort((p, q) => keyNum(L, p) - keyNum(L, q));
  return L;
}
const keyNum = (L, i) => +(L.role[L.g[i]].match(/KEY(\d+)/) || [0, 0])[1];

// ---------------------------------------------------------------- per-step lighting from the real values
function lightStep(s, pos) {
  const L = LAY, n = L.n, tr = s.trace;
  const fire = new Float32Array(n), col = new Uint8Array(n * 3), hold = new Float32Array(n);
  const norm = (arr) => { let m = 1; for (let i = 0; i < arr.length; i++) { const v = Math.abs(arr[i]); if (v > m) m = v; } return m; };
  const scales = new Map();
  const sc = (key, arr) => { if (!scales.has(key)) scales.set(key, norm(arr)); return scales.get(key); };
  const set = (i, I, c, hd = 0.6) => { c = stageOf(L.role[L.g[i]]) || c; fire[i] = I; col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; hold[i] = I * hd; };
  const val = (i, v, m) => { const I = Math.pow(Math.min(1, Math.abs(v) / m), 0.55); set(i, 0.25 + 0.75 * I, v >= 0 ? COL.pos : COL.neg); };
  let maxLogit = 1; for (const v of tr.logits) if (Math.abs(v) > maxLogit) maxLogit = Math.abs(v);
  for (let i = 0; i < n; i++) {
    const r = L.role[L.g[i]], l = L.layer[L.g[i]], a = L.a[i], b = L.b[i];
    const T = l >= 0 ? tr.layers[l] : null;
    switch (r) {
      case 'emb': val(i, tr.x0[a], sc('x0', tr.x0)); break;
      case 'q': case 'k': case 'v': val(i, T[r][a], sc(`${l}${r}`, T[r])); break;
      case 'wo': val(i, T.wo[a], sc(`${l}wo`, T.wo)); break;
      case 'w1': { const v = T.w1[a]; if (v > 0) val(i, v, sc(`${l}w1`, T.w1)); else set(i, 0.12, COL.neg, 0.05); break; }
      case 'w2': val(i, T.w2[a], sc(`${l}w2`, T.w2)); break;
      case 'head': { const v = tr.logits[a]; if (a === s.pred && s.phase === 'reply') set(i, 1, COL.win, 0.8); else val(i, v, maxLogit); break; }
      case 'score': case 'wval': {
        if (a > pos) break;
        const w = T.attn[b][a]; let mx = 0; for (const x of T.attn[b]) if (x > mx) mx = x;
        set(i, 0.12 + 0.88 * Math.pow(w / (mx || 1), 0.7), COL.attn, 0.7); break;
      }
      case 'kcell': case 'vcell': if (a === pos) set(i, 1, COL.mem, 0.45); break;
      case 'kvwrite': if (a === pos) set(i, 1, COL.mem, 0); break;
      case 'exp': {
        const sh = T.shifted[b]; let c = 0; for (const v of sh) if (v > a) c++;
        if (c) set(i, 0.35 + 0.65 * c / sh.length, COL.exp, 0.6); break;
      }
      default:
        if (r.endsWith('.const') || r === 'panel') break;
        set(i, 0.5, COL.idle, 0.18);
    }
  }
  return { fire, col, hold };
}

// ---------------------------------------------------------------- the machine view
export function createMachine(stage, ui) {
  const L = () => LAY;
  let gen = null, st = null, stepI = -1, tick = 0, speed = 1, playing = false, raf = 0, lastT = 0, done = false;
  let held = null, heldC = null, light = null, curStep = null, prevSteps = [], text = '', shownChars = 0, prompt = '';
  let follow = !!stage.mobile, followView = null, skipping = false, dimT0 = 0;   // phones: the camera follows the activity
  const stateCanvas = document.createElement('canvas'); const SPX = 2;   // state texture: 2 px per tile over v3
  const bloom1 = document.createElement('canvas'), bloom2 = document.createElement('canvas');   // cheap glow: downsampled copies
  let sctx = null;

  function resetState() {
    const n = LAY.n; held = new Float32Array(n); heldC = new Uint8Array(n * 3);
    const [x0, y0, w, h] = stage.V3; stateCanvas.width = Math.ceil(w * SPX); stateCanvas.height = Math.ceil(h * SPX);
    sctx = stateCanvas.getContext('2d'); sctx.clearRect(0, 0, stateCanvas.width, stateCanvas.height);   // clear: the squares are colour at their own opacity, over the white page
    bloom1.width = Math.ceil(w / 2); bloom1.height = Math.ceil(h / 2); bloom2.width = Math.ceil(w / 8); bloom2.height = Math.ceil(h / 8);
  }
  function paintHeld(i) {   // write one entity's held glow into the state texture
    const [x0, y0] = stage.V3, Lr = LAY, I = held[i];
    const px = (Lr.x[i] - Lr.w[i] / 2 - x0) * SPX + 0.5, py = (Lr.y[i] - Lr.h[i] / 2 - y0) * SPX + 0.5, pw = Lr.w[i] * SPX - 1, ph = Lr.h[i] * SPX - 1;
    sctx.clearRect(px, py, pw, ph);
    sctx.fillStyle = `rgba(${heldC[i * 3]},${heldC[i * 3 + 1]},${heldC[i * 3 + 2]},${I > 0.01 ? Math.min(1, 0.45 + 0.75 * I).toFixed(3) : 0})`;   // (solid enough to read on the game's floor)
    sctx.fillRect(px, py, pw, ph);
  }

  // v3 framed in the band between the top bar and the bottom readout (screen text, tick bar, legend)
  function frameV3() {
    const [vx, vy, vw, vh] = stage.V3, W = innerWidth, H = innerHeight;
    let y0 = 0, y1 = H;   // the free band: below the boxes in the top half, above those in the bottom half
    for (const el of ui.root.querySelectorAll('.m-top, .m-bottom')) { const r = el.getBoundingClientRect(); if (!r.height) continue; if (r.top + r.height / 2 < H / 2) y0 = Math.max(y0, r.bottom + 10); else y1 = Math.min(y1, r.top - 10); }
    const band = Math.max(80, y1 - y0);
    const k = Math.min(W / (vw * 1.04), band / (vh * 1.08));    // px per tile
    const viewW = W / k / 1.02, cy = vy + vh / 2 + (H / 2 - (y0 + y1) / 2) / k;   // flyToRect pads by 1.02
    stage.flyToRect([vx + vw / 2 - viewW / 2, cy - .5, viewW, 1]);
  }
  let returnFocus = null;
  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };   // only touch the DOM on a change
  async function open(p, o = {}) {   // o.hold: ms to stay on the current view before flying out to the build
    cancelAnimationFrame(raf); returnFocus = document.activeElement;
    prompt = p; ui.root.style.setProperty('--mdelay', o.hold ? `${(o.hold + (follow ? 300 : 1100)) / 1000}s` : '.5s'); ui.root.classList.add('on'); document.documentElement.classList.add('machine-open');
    speed = 1; skipping = false; setPause(true); ui.root.classList.remove('done'); ui.tip.hidden = true; ui.close.focus({ preventScroll: true });
    stage.pause(true); stage.game.classList.remove('closing'); stage.game.classList.add('full'); stage.setGround?.(true); ui.status.textContent = 'Loading the machine…';
    const t0 = performance.now() + (o.hold || 0);
    const glide = o.hold && follow;   // phones: from the opening's screen, the camera glides straight to the activity
    if (o.hold) setTimeout(() => { if (!glide) frameV3(); }, o.hold); else frameV3();   // from wherever the page left the camera to the build, framed
    ui.screen.textContent = ''; ui.top.replaceChildren();
    if (!M) ui.tick.textContent = 'loading the model…';
    try { await load((got) => { ui.status.textContent = `Loading the model: ${(got / 1e6).toFixed(1)} of 11.1 MB`; ui.tick.textContent = `loading the model · ${(got / 1e6).toFixed(1)} of 11.1 MB`; }); }
    catch (e) { ui.status.textContent = 'Could not load the machine (open the page through a web server).'; console.error(e); return; }
    resetState(); lightKeys(); ui.follow.classList.toggle('on', follow); followView = null;
    if (!ui.play.parentElement.querySelector('b')) for (const t of Object.values(LAY.meta.t_kv)) {
      const m = document.createElement('b'); m.style.left = `${(t / PERIOD) * 100}%`; ui.play.parentElement.append(m); }
    if (performance.now() >= t0 && !glide) frameV3();
    // arriving from the opening: let the camera finish its pull-back before the machine starts (and lights up)
    const wait = o.hold ? t0 + (glide ? 0 : 1250) - performance.now() : 0;
    if (wait > 0) { await new Promise((r) => setTimeout(r, wait)); if (!ui.root.classList.contains('on')) return; }
    dimT0 = performance.now();
    gen = run(M, prompt); stepI = -1; tick = PERIOD; done = false; text = ''; shownChars = 0; prevSteps = [];
    stage.setOverlay(drawOverlay); setSpeed(speed); playing = true; lastT = performance.now(); loop();
  }
  function close() {   // fades out, then hands the page back
    playing = false; cancelAnimationFrame(raf); ui.root.classList.remove('on'); stage.game.classList.add('closing');
    setTimeout(() => {
      stage.setOverlay(null); stage.setGround?.(false); stage.game.classList.remove('full', 'closing');
      document.documentElement.classList.remove('machine-open'); stage.pause(false);
      ui.tip.hidden = true; returnFocus?.focus?.({ preventScroll: true });
    }, 320);
  }
  function nextStep() {
    const r = gen.next(); if (r.done) { done = true; return false; }
    curStep = r.value; stepI++; light = lightStep(curStep, curStep.pos); tick = 0; updateScreenTick(); return true;
  }
  function advance(dt) {
    if (done) return;
    let ticks = dt * TPS * speed;
    if (speed === Infinity) ticks = PERIOD * 4;
    while (ticks > 0 && !done) {
      if (tick >= PERIOD) { if (!nextStep()) { finish(); break; } if (skipping && curStep.phase === 'reply') { skipping = false; setSpeed(1); break; } }
      const take = Math.min(ticks, PERIOD - tick); const t0 = Math.floor(tick), t1 = Math.floor(tick + take);
      for (let t = t0; t < Math.min(t1, PERIOD); t++) settle(t);
      tick += take; ticks -= take;
    }
  }
  function settle(t) {   // everything that settles on tick t of the current step takes its value
    for (const i of LAY.byTick[t]) {
      const I = light.fire[i]; if (I <= 0) continue;
      held[i] = light.hold[i]; heldC[i * 3] = light.col[i * 3]; heldC[i * 3 + 1] = light.col[i * 3 + 1]; heldC[i * 3 + 2] = light.col[i * 3 + 2];
      paintHeld(i);
    }
    if (t === PERIOD - 1) commit();
  }
  function commit() {    // end of a step: the new token is written to the screen (its panels light up)
    const before = text.length; text = curStep.text.slice(1); updateScreen(); updateDetails();
    for (let j = before; j < text.length && j < LAY.panels.length; j++) {
      const i = LAY.panels[j]; held[i] = text[j] === ' ' ? 0.15 : 0.8; const c = STAGE.screen;
      heldC[i * 3] = c[0]; heldC[i * 3 + 1] = c[1]; heldC[i * 3 + 2] = c[2]; paintHeld(i);
    }
  }
  function lightKeys() {
    LAY.keys.forEach((i, j) => { if (j < prompt.length && prompt[j] !== ' ') { held[i] = 0.85; heldC[i * 3] = COL.key[0]; heldC[i * 3 + 1] = COL.key[1]; heldC[i * 3 + 2] = COL.key[2]; paintHeld(i); } });
  }
  function finish() {
    ui.root.classList.add('done'); done = true; ui.status.textContent = 'Done.'; ui.sub.textContent = ''; ui.skip.hidden = true; updateScreen();
    ui.speedBtns.forEach(b => b.disabled = false);
  }
  function setPause(p) { ui.pauseBtn.textContent = p ? '❚❚' : '▶'; ui.pauseBtn.setAttribute('aria-label', p ? 'Pause' : 'Play'); }
  function setSpeed(s) { speed = s; ui.speedBtns.forEach(b => b.classList.toggle('on', +b.dataset.s === s || (b.dataset.s === 'inf' && s === Infinity))); }

  function updateScreenTick() { if (curStep && !done) updateScreen(); }
  function updateScreen() {
    const n = prompt.length + 1, shown = text;
    ui.screen.replaceChildren();
    if (!done && curStep && curStep.phase === 'prompt') {
      // the whole prompt, with the character v3 is reading right now highlighted
      const full = prompt + '>', at = Math.min(curStep.pos, full.length - 1);
      const a = document.createElement('span'); a.className = 'pr-done'; a.textContent = full.slice(0, at);
      const b = document.createElement('span'); b.className = 'pr-now'; b.textContent = full[at] === ' ' ? '␣' : full[at];
      const c = document.createElement('span'); c.className = 'pr-todo'; c.textContent = full.slice(at + 1);
      ui.screen.append(a, b, c); return;
    }
    const ask = document.createElement('span'); ask.className = 'pa'; ask.textContent = shown.slice(0, Math.min(shown.length, n));
    const rep = document.createElement('span'); rep.className = 'rep'; rep.textContent = shown.slice(n);
    ui.screen.append(ask, rep);
    if (!done && curStep.phase === 'reply') { const c = document.createElement('i'); c.className = 'caret'; ui.screen.append(c); }
  }
  function updateDetails() {
    const s = curStep; if (!s) return;
    // top five tokens of this step, by the real logits
    const idx = Array.from(s.logits.keys()).sort((a, b) => s.logits[b] - s.logits[a]).slice(0, 5);
    const top = s.logits[idx[0]];
    ui.top.replaceChildren(...idx.map(i => {
      const row = document.createElement('div'); row.className = 'tk' + (i === s.pred ? ' win' : '');
      const tok = document.createElement('code'); tok.textContent = M.tokens[i].replace(/ /g, '␣');
      const bar = document.createElement('i'); bar.style.width = `${Math.max(4, 100 * Math.exp((s.logits[i] - top) / 256))}%`;
      const v = document.createElement('span'); v.textContent = (s.logits[i] / 256).toFixed(2);
      row.append(tok, bar, v); return row;
    }));
  }

  function loop() {
    raf = requestAnimationFrame((now) => {
      if (!ui.root.classList.contains('on')) return;
      const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
      if (playing) advance(dt);
      hud();
      if (follow && curStep) followCam();
      stage.redraw();
      if (playing || !done) loop(); else { stage.redraw(); }
    });
  }
  function hud() {
    if (!curStep) return;
    const t = Math.min(PERIOD - 1, Math.floor(tick)), ph = LAY.phase[t];
    const where = ph.layer >= 0 ? `layer ${ph.layer + 1} · ${PHASES[ph.role] || ph.role}` : (PHASES[ph.role] || ph.role);
    const s = curStep, nP = prompt.length;
    if (!done) {
      if (s.phase === 'prompt') {
        const left = (nP + 1 - s.pos) * PERIOD - tick, secs = speed === Infinity ? 0 : left / TPS / speed;
        setText(ui.status, `Reading your prompt · ${s.pos + 1} of ${nP + 1}`);
        setText(ui.sub, `Reply starts in ${secs < 60 ? Math.ceil(secs) + ' s' : Math.floor(secs / 60) + ' min ' + Math.ceil(secs % 60) + ' s'}.`);
      } else {
        setText(ui.status, `Writing the reply · token ${s.pos - nP}`);
        setText(ui.sub, 'One token per step, through all 8 layers.');
      }
      ui.skip.hidden = s.phase !== 'prompt';
    }
    // one quiet line: what the machine is doing now (the step and tick counts only with Details on)
    setText(ui.tick, ui.root.classList.contains('details') ? `step ${s.pos + 1} · tick ${String(t).padStart(3, '0')} / ${PERIOD} · ${where}` : where);
    ui.play.style.width = `${(tick / PERIOD) * 100}%`;
  }
  function followCam() {
    const t = Math.min(PERIOD - 1, Math.floor(tick)); let sx = 0, sy = 0, c = 0;
    for (let d = 0; d < 24 && t - d >= 0; d++) for (const i of LAY.byTick[t - d]) if (light.fire[i] > 0) { sx += LAY.x[i]; sy += LAY.y[i]; c++; }
    if (!c) return;
    const target = [sx / c, sy / c, 260]; const v = stage.view();
    followView = followView || v;
    const e = 0.08; followView = [followView[0] + (target[0] - followView[0]) * e, followView[1] + (target[1] - followView[1]) * e, followView[2] + (target[2] - followView[2]) * e];
    stage.setView(followView);
  }

  // drawn by the stage camera after the map: dim the world, then the machine's light
  drawOverlay.night = () => 0;   // (the stage draws the game's floor: stage.setGround)
  function drawOverlay(ctx, { cx, cy, k, W, H, dpr }) {
    if (!held) return;
    const dim = Math.min(1, (performance.now() - dimT0) / 600);   // the build darkens a little as the lights come on, so they read over it
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (H / 2 - cy * k)); ctx.fillStyle = `rgba(14,14,13,${(0.16 * dim).toFixed(3)})`; ctx.fillRect(stage.V3[0], stage.V3[1], stage.V3[2], stage.V3[3]);   // (over the build only)
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (H / 2 - cy * k));
    const [x0, y0, w, h] = stage.V3, Lr = LAY;
    const vx0 = cx - W / 2 / k, vy0 = cy - H / 2 / k, vx1 = cx + W / 2 / k, vy1 = cy + H / 2 / k;
    const zoomed = k > 5;
    // glow first: the state texture blurred by downsampling, drawn large and soft
    const b1 = bloom1.getContext('2d'), b2 = bloom2.getContext('2d');
    b1.clearRect(0, 0, bloom1.width, bloom1.height); b1.imageSmoothingQuality = 'high'; b1.drawImage(stateCanvas, 0, 0, bloom1.width, bloom1.height);
    b2.clearRect(0, 0, bloom2.width, bloom2.height); b2.imageSmoothingQuality = 'high'; b2.drawImage(bloom1, 0, 0, bloom2.width, bloom2.height);
    ctx.imageSmoothingEnabled = true; ctx.globalAlpha = 0.35; ctx.drawImage(bloom2, x0 - 4, y0 - 4, w + 8, h + 8);   // a soft glow around busy parts
    ctx.globalAlpha = 0.3; ctx.drawImage(bloom1, x0 - 1, y0 - 1, w + 2, h + 2); ctx.globalAlpha = 1;
    if (!zoomed) ctx.drawImage(stateCanvas, x0, y0, w, h);
    else {     // crisp: draw the visible entities themselves
      const B = 16;
      for (let bx = Math.floor(vx0 / B); bx <= Math.floor(vx1 / B); bx++) for (let by = Math.floor(vy0 / B); by <= Math.floor(vy1 / B); by++) {
        const arr = Lr.bucket.get(bx + ',' + by); if (!arr) continue;
        for (const i of arr) { const I = held[i]; if (I <= 0.01) continue;
          ctx.fillStyle = `rgba(${heldC[i * 3]},${heldC[i * 3 + 1]},${heldC[i * 3 + 2]},${Math.min(0.62, 0.28 + 0.5 * I)})`;   // (close up: a tint, the combinator showing through)
          const ex = Lr.x[i] - Lr.w[i] / 2 + 0.08, ey = Lr.y[i] - Lr.h[i] / 2 + 0.08, ew = Lr.w[i] - 0.16, eh = Lr.h[i] - 0.16;
          if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(ex, ey, ew, eh, 2 / k); ctx.fill(); } else ctx.fillRect(ex, ey, ew, eh); }
      }
    }
    // flashes: everything that settled in the last FLASH ticks
    if (curStep && !done) {
      const t = Math.min(PERIOD - 1, Math.floor(tick)), pad = Math.max(0.35, 2.2 / k);
      for (let d = 0; d < FLASH && t - d >= 0; d++) {
        const f = 1 - d / FLASH;
        for (const i of Lr.byTick[t - d]) { const I = light.fire[i]; if (I <= 0) continue;
          const x = Lr.x[i], y = Lr.y[i]; if (x < vx0 - 3 || x > vx1 + 3 || y < vy0 - 3 || y > vy1 + 3) continue;
          ctx.fillStyle = `rgba(${light.col[i * 3]},${light.col[i * 3 + 1]},${light.col[i * 3 + 2]},${0.7 * I * f * f})`;
          ctx.fillRect(x - Lr.w[i] / 2 - pad, y - Lr.h[i] / 2 - pad, Lr.w[i] + 2 * pad, Lr.h[i] + 2 * pad); }
      }
    }
    // the screen: every written letter on its own display panel, as in the game (once the panels are big enough to read)
    if (text && k * Lr.w[Lr.panels[0]] > 9) {
      ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const px = Math.max(8, Math.min(40, k * 0.62));
      ctx.font = `400 ${px}px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let j = 0; j < text.length && j < Lr.panels.length; j++) {
        const ch = text[j]; if (ch === ' ') continue;
        const i = Lr.panels[j], x = Lr.x[i], y = Lr.y[i]; if (x < vx0 - 1 || x > vx1 + 1 || y < vy0 - 1 || y > vy1 + 1) continue;
        const X = (x - cx) * k + W / 2, Y = (y - cy) * k + H / 2, s = k * 0.86;
        ctx.fillStyle = j <= prompt.length ? '#eeeeee' : '#a3b8d9'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(X - s / 2, Y - s / 2, s, s, Math.min(3, s * .1)) : ctx.rect(X - s / 2, Y - s / 2, s, s); ctx.fill();
        ctx.fillStyle = j <= prompt.length ? '#4a4a4a' : '#141414'; ctx.fillText(ch, X, Y + px * .06);
      }
      ctx.restore();
    }
    // which part of v3 is working: layer names along the top, the active one in blue
    if (curStep && stage.regions) {
      ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const X = (x) => (x - cx) * k + W / 2, Yt = (y0 - cy) * k + H / 2 - 8;
      const ph = LAY.phase[Math.min(PERIOD - 1, Math.floor(tick))], act = done ? -9 : ph.layer;
      const head = !done && ['head', 'head.post', 'detok', 'screen'].includes(ph.role), emb = !done && (ph.role === 'emb');
      ctx.font = `400 10.5px ${SERIF}`; if ('letterSpacing' in ctx) ctx.letterSpacing = '0.08em'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      for (const [name, x] of stage.regions) {
        const on = (name === 'Embed' && emb) || (name === 'Head' && head) || name === `L${act + 1}`;
        ctx.fillStyle = on ? '#141414' : 'rgba(26,25,23,.45)'; ctx.fillText(name.toUpperCase(), X(x), Yt);
      }
      ctx.restore();
    }
    // letters: the prompt on the keyboard row, the reply on the screen panels (readable once zoomed in)
    if (k > 7) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `400 0.8px ${SERIF}`;
      const draw = (i, ch, c) => { const x = Lr.x[i], y = Lr.y[i]; if (x < vx0 - 1 || x > vx1 + 1 || y < vy0 - 1 || y > vy1 + 1 || ch === ' ') return;
        ctx.fillStyle = 'rgba(10,10,10,0.85)'; ctx.fillRect(x - 0.45, y - 0.45, 0.9, 0.9); ctx.fillStyle = c; ctx.fillText(ch, x, y + 0.05); };
      Lr.keys.forEach((i, j) => { if (j < prompt.length) draw(i, prompt[j], '#ffd678'); });
      Lr.panels.forEach((i, j) => { if (j < text.length) draw(i, text[j], j < prompt.length + 2 ? '#9d968a' : '#f6f1e6'); });
    }
  }

  // ---------------------------------------------------------------- hover: what this combinator holds right now
  const NAMES = { emb: 'Embedding neuron', q: 'Query neuron', k: 'Key neuron', v: 'Value neuron', 'qkv.shift': 'Shift (Q, K, V)',
    kvwrite: 'KV-cache write pulse', kcell: 'KV-cache key cell', vcell: 'KV-cache value cell', score: 'Attention score', wval: 'Weighted value',
    exp: 'Softmax step (exp lookup)', softmax: 'Softmax', wo: 'Output-projection neuron', 'wo.post': 'Residual add', w1: 'MLP neuron (up, before ReLU)',
    'w1.post': 'MLP (shift / ReLU)', w2: 'MLP neuron (down)', 'w2.post': 'Residual add', norm: 'RMSNorm', head: 'Output-head neuron', 'head.post': 'Argmax',
    detok: 'Detokenizer', screen: 'Screen cell', panel: 'Display panel', key: 'Keyboard key', controller: 'Controller', keyboard: 'Keyboard' };
  const fmt = (v) => v.toLocaleString('en-US');
  function info(i) {
    const r = LAY.role[LAY.g[i]], l = LAY.layer[LAY.g[i]], a = LAY.a[i], b = LAY.b[i], te = LAY.t[i];
    const role = /^KEY\d+\.const$/.test(r) ? 'key' : r;
    const rows = [[(NAMES[role] || role.replace('.const', ' (constant: weights)')) + (l >= 0 ? ` · layer ${l + 1}` : ''), true]];
    const s = curStep, T = s && l >= 0 ? s.trace.layers[l] : null, settled = s && (done || tick >= te);
    const val = (arr, unit) => { const v = arr[a]; rows.push([`output: ${fmt(v)}${unit ? ` (≈ ${(v / unit).toFixed(2)})` : ''}`]); };
    if (role.endsWith('.const')) rows.push(['Holds this neuron\'s weights. Constant combinators never change.']);
    else if (role === 'panel') { const j = LAY.panels.indexOf(i); rows.push([j < text.length ? `shows "${text[j]}"` : 'empty']); }
    else if (role === 'key') { const j = LAY.keys.indexOf(i); rows.push([j < prompt.length ? `holds "${prompt[j]}"` : 'empty']); }
    else if (!s) rows.push(['waiting for the first step']);
    else if (!settled) rows.push([`settles at tick ${te} of this step`]);
    else switch (role) {
      case 'emb': rows.push([`dimension ${a}`]); val(s.trace.x0, 256); break;
      case 'q': case 'k': case 'v': rows.push([`dimension ${a} · head ${Math.floor(a / M.dh) + 1}`]); val(T[role]); break;
      case 'wo': case 'w2': rows.push([`dimension ${a}`]); val(T[role]); break;
      case 'w1': rows.push([`hidden unit ${a}`]); val(T.w1); if (T.w1[a] <= 0) rows.push(['ReLU zeroes it']); break;
      case 'head': rows.push([`token "${M.tokens[a].replace(/ /g, '␣')}"`]); rows.push([`logit: ${fmt(s.logits[a])} (≈ ${(s.logits[a] / 256).toFixed(2)})`]); if (a === s.pred) rows.push(['the winner this step']); break;
      case 'score': case 'wval': rows.push([`position ${a} · head ${b + 1}`]); rows.push(a <= s.pos ? [`attention weight: ${(100 * T.attn[b][a]).toFixed(1)}%`] : ['position not written yet: no output']); break;
      case 'kcell': case 'vcell': rows.push([`position ${a}`]); rows.push([a < s.pos ? 'holds an earlier token' : a === s.pos ? 'written this step' : 'empty']); break;
      case 'kvwrite': rows.push([`position ${a}`, false]); rows.push([a === s.pos ? `fires at tick ${te}` : 'idle this step']); break;
      case 'exp': { const sh = T.shifted[b]; let c = 0; for (const v of sh) if (v > a) c++; rows.push([`head ${b + 1} · threshold ${a}`]); rows.push([`${c} of ${sh.length} positions pass`]); break; }
      default: rows.push([`settled at tick ${te}`]);
    }
    return rows;
  }
  function hit(e) {
    const r = stage.game.getBoundingClientRect(), [cx, cy, vw] = stage.view(), k = r.width / vw;
    const wx = cx + (e.clientX - r.left - r.width / 2) / k, wy = cy + (e.clientY - r.top - r.height / 2) / k;
    const arr = LAY.bucket.get(Math.floor(wx / 16) + ',' + Math.floor(wy / 16)) || [];
    for (const i of arr) if (Math.abs(wx - LAY.x[i]) <= LAY.w[i] / 2 && Math.abs(wy - LAY.y[i]) <= LAY.h[i] / 2) return { i, k };
    return null;
  }
  function showTip(e, rows) {
    ui.tip.replaceChildren(...rows.map(([t, b]) => { const d = document.createElement(b ? 'b' : 'div'); d.textContent = t; return d; }));
    ui.tip.hidden = false;
    ui.tip.style.left = Math.max(12, Math.min(innerWidth - ui.tip.offsetWidth - 12, e.clientX + 14)) + 'px';
    ui.tip.style.top = Math.max(12, e.clientY - ui.tip.offsetHeight - 12) + 'px';
  }
  stage.game.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !ui.root.classList.contains('on') || !LAY) return;
    const h = hit(e); if (!h || h.k < 3) { ui.tip.hidden = true; return; }
    showTip(e, info(h.i));
  });
  // touch: tap a combinator to read it (a drag or pinch moves the camera instead)
  let down = null;
  stage.game.addEventListener('pointerdown', (e) => { if (e.target.closest('button,a')) return; down = [e.clientX, e.clientY]; if (e.pointerType !== 'mouse') ui.tip.hidden = true; });
  // moving the camera yourself turns Follow off
  stage.game.addEventListener('pointermove', (e) => {
    if (!follow || !down || !ui.root.classList.contains('on') || Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 8) return;
    follow = false; followView = null; ui.follow.classList.remove('on');
  });
  stage.game.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse' || !down || !ui.root.classList.contains('on') || !LAY) return;
    if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
    const h = hit(e);
    if (h && h.k >= 3) showTip(e, info(h.i));
    else if (!h || h.k < 3) { showTip(e, [['Zoom in to read one combinator', true], ['Pinch out, then tap a lit one.']]); setTimeout(() => { ui.tip.hidden = true; }, 1800); }
  });
  stage.game.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') ui.tip.hidden = true; });
  addEventListener('pointerup', () => { setTimeout(() => { down = null; }); });
  ui.skip.onclick = () => { skipping = true; setSpeed(Infinity); };
  ui.close.onclick = close;
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.root.classList.contains('on')) close(); });
  ui.speedBtns.forEach(b => b.onclick = () => setSpeed(b.dataset.s === 'inf' ? Infinity : +b.dataset.s));
  ui.follow.onclick = () => { follow = !follow; ui.tip.hidden = true; followView = null; ui.follow.classList.toggle('on', follow); if (!follow) frameV3(); };
  ui.details.onclick = () => ui.root.classList.toggle('details');
  ui.pauseBtn.onclick = () => { playing = !playing; setPause(playing); if (playing) { lastT = performance.now(); loop(); } };
  return { open, close };
}
