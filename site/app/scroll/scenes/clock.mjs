// One 287-tick step on the real map, scrubbed by scroll: every entity lights up on the tick it settles in the game
// (the same layout the "Ask v3" machine uses: site/machine/export_machine.py). The camera follows the wave; a minimap
// shows all of v3, and a timeline shows the tick, each layer's KV write and the commit.
import { createWorld } from '../world.mjs';
import { loadLayout, whenNear } from '../layout.mjs';
import { P, SERIF, clamp01 } from '../kit.mjs';

// Coloured by state, not by kind: what has settled is grey, the stage settling now is ember, what is still to come is
// pale. The readout names the stage. (The layout is 1.7 MB: it loads when the clock is about to be seen, not with the page.)
const PERIOD = 287, FLASH = 10, SPX = 2;
const DONE = P.faint, NOW = P.ember, TODO = P.grey;
const GROUP = ['input', 'norm', 'qkv', 'mem', 'score', 'exp', 'wval', 'mlp', 'head', 'screen'];
const ROLE = {
  keyboard: 'input', controller: 'input', detok: 'input', emb: 'input', norm: 'norm',
  q: 'qkv', k: 'qkv', v: 'qkv', 'qkv.shift': 'qkv', kvwrite: 'mem', kcell: 'mem', vcell: 'mem',
  score: 'score', softmax: 'exp', exp: 'exp', wval: 'wval', wo: 'wval', 'wo.post': 'wval',
  w1: 'mlp', 'w1.post': 'mlp', w2: 'mlp', 'w2.post': 'mlp', head: 'head', 'head.post': 'head', screen: 'screen',
};
const PHASE = { input: 'input and embedding', norm: 'RMSNorm', qkv: 'query, key and value', mem: 'writing the KV cache', score: 'attention scores',
  exp: 'softmax', wval: 'weighted values', mlp: 'MLP', head: 'output head and argmax', screen: 'writing the screen' };

let world = null, LAY = null, state = null, sctx = null, drawn = -1, V3 = null, kick = () => {}, loading = null;
const want = () => { if (!loading) loading = load().catch(console.error); };

async function load() {
  const src = await loadLayout(), n = src.n, keys = GROUP, meta = src.meta;
  const L = { n, x: src.x, y: src.y, w: src.w, h: src.h, t: src.t, grp: new Int8Array(n), lay: new Int8Array(n), meta };
  for (let i = 0; i < n; i++) { const grp = ROLE[src.role[src.g[i]]]; L.grp[i] = grp ? keys.indexOf(grp) : -1; L.lay[i] = src.layer[src.g[i]]; }
  L.byTick = Array.from({ length: PERIOD }, () => []);
  for (let i = 0; i < n; i++) if (L.grp[i] >= 0 && L.t[i] < PERIOD) L.byTick[L.t[i]].push(i);
  // camera: where the wave is on each tick (median x of what settles), smoothed, and what it's doing
  const track = (arr) => {
    const raw = []; let last = null;
    for (let t = 0; t < PERIOD; t++) { const v = L.byTick[t].map((i) => arr[i]).sort((a, b) => a - b); if (v.length) last = v[v.length >> 1]; raw.push(last); }
    const first = raw.find((v) => v !== null); for (let t = 0; t < PERIOD; t++) if (raw[t] === null) raw[t] = first;
    return raw.map((_, t) => { let s = 0, c = 0; for (let d = -16; d <= 16; d++) { s += raw[Math.min(PERIOD - 1, Math.max(0, t + d))]; c++; } return s / c; });
  };
  L.camX = track(L.x); L.camY = track(L.y);
  // at the end the camera goes to the screen, where the commit writes the token
  const scr = []; for (let i = 0; i < n; i++) if (keys[L.grp[i]] === 'screen') scr.push(i);
  if (scr.length) {
    const sx = scr.map((i) => L.x[i]).sort((a, b) => a - b)[scr.length >> 1], sy = scr.map((i) => L.y[i]).sort((a, b) => a - b)[scr.length >> 1];
    const t0 = 262, bx = L.camX[t0], by = L.camY[t0];
    for (let t = t0; t < PERIOD; t++) { const u = (t - t0) / (PERIOD - 1 - t0), e = u * u * (3 - 2 * u); L.camX[t] = bx + (sx - bx) * e; L.camY[t] = by + (sy - by) * e; }
  }
  L.phase = []; let lastP = 'input', lastL = -1;
  for (let t = 0; t < PERIOD; t++) {
    const cnt = {}; for (const i of L.byTick[t]) cnt[L.grp[i]] = (cnt[L.grp[i]] || 0) + 1;
    const best = Object.entries(cnt).sort((p, q) => q[1] - p[1])[0];
    if (best) { lastP = keys[+best[0]]; const i = L.byTick[t].find((j) => L.grp[j] === +best[0]); lastL = L.lay[i]; }
    L.phase.push([lastP, lastL]);
  }
  L.stage = {}; for (let i = 0; i < n; i++) if (L.grp[i] >= 0) (L.stage[L.grp[i] + '|' + L.lay[i]] ||= []).push(i);
  state = document.createElement('canvas'); state.width = Math.ceil(V3[2] * SPX); state.height = Math.ceil(V3[3] * SPX); sctx = state.getContext('2d');
  LAY = L; kick();
}

const box = (g, i, k = 1, x0 = 0, y0 = 0) => g.fillRect((LAY.x[i] - LAY.w[i] / 2 - x0) * k + .5 * k / SPX, (LAY.y[i] - LAY.h[i] / 2 - y0) * k + .5 * k / SPX, LAY.w[i] * k - k / SPX, LAY.h[i] * k - k / SPX);
function settleTo(T) {   // the minimap's picture at tick T: everything pale, then what has settled by T in grey
  if (T === drawn) return;
  if (T < drawn || drawn < 0) {
    sctx.clearRect(0, 0, state.width, state.height); sctx.fillStyle = TODO;
    for (let i = 0; i < LAY.n; i++) if (LAY.grp[i] >= 0) box(sctx, i, SPX, V3[0], V3[1]);
    drawn = -1;
  }
  sctx.fillStyle = DONE;
  for (let t = drawn + 1; t <= T; t++) for (const i of LAY.byTick[t]) box(sctx, i, SPX, V3[0], V3[1]);
  drawn = T;
}
// settling now: the stage the readout names, and anything that settled in the last few ticks
const live = (i, T, key) => LAY.t[i] <= T && (T - LAY.t[i] < FLASH / 2 || LAY.grp[i] + '|' + LAY.lay[i] === key);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export default {
  world: true, live: false,
  steps: [{ t: 'one step: 287 ticks', c: 'ink' }],
  init(env) {
    kick = env.kick; world = createWorld(env.kick); V3 = env.data.V3;
    whenNear(`[data-vis="clock"], [data-items*='"clock"']`, want);   // (and at the latest when it is first drawn)
  },
  draw(g, S) {
    want();
    const { W, H, dpr } = S;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    const T = Math.min(PERIOD - 1, Math.floor(clamp01((S.p - .03) / .92) * PERIOD));
    const [ph, lay] = LAY ? LAY.phase[T] : ['input', -1], key = GROUP.indexOf(ph) + '|' + lay;
    const top = 20, mk = (W - 32) / V3[2], mh = V3[3] * mk, foot = 104, mainY = top + mh + 14, mainH = H - mainY - foot;
    // the main view: a close-up that follows the wave
    const vw = Math.min(V3[2], 230), k = W / vw, vh = mainH / k;
    const cx = LAY ? Math.max(V3[0] + vw / 2, Math.min(V3[0] + V3[2] - vw / 2, LAY.camX[T])) : V3[0] + vw / 2;
    const cy = LAY && vh < V3[3] ? Math.max(V3[1] + vh / 2, Math.min(V3[1] + V3[3] - vh / 2, LAY.camY[T])) : V3[1] + V3[3] / 2;
    g.save(); g.beginPath(); g.rect(0, mainY, W, mainH); g.clip();
    g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (mainY + mainH / 2 - cy * k));
    world.draw(g, cx, cy, k, W, mainH, dpr);
    g.fillStyle = 'rgba(255,255,255,.62)'; g.fillRect(V3[0] - 400, V3[1] - 300, V3[2] + 800, V3[3] + 600);   // fade the build: the states read on top
    if (LAY) {
      settleTo(T);
      // close up, every combinator is its own tile
      const x0 = cx - vw / 2 - 2, x1 = cx + vw / 2 + 2, y0 = cy - vh / 2 - 2, y1 = cy + vh / 2 + 2;
      for (let i = 0; i < LAY.n; i++) {
        if (LAY.grp[i] < 0) continue;
        const x = LAY.x[i], y = LAY.y[i]; if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        g.fillStyle = LAY.t[i] > T ? TODO : live(i, T, key) ? NOW : DONE;
        const w = LAY.w[i], h = LAY.h[i];
        g.fillRect(x - w / 2 + .12, y - h / 2 + .12, w - .24, h - .24);
      }
    }
    g.restore();
    // minimap: all of v3, its states, and the window
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.save(); g.beginPath(); g.rect(16, top, W - 32, mh); g.clip();
    g.setTransform(dpr * mk, 0, 0, dpr * mk, dpr * (16 - V3[0] * mk), dpr * (top - V3[1] * mk));
    world.draw(g, V3[0] + V3[2] / 2, V3[1] + V3[3] / 2, mk, W - 32, mh, dpr);
    g.fillStyle = 'rgba(255,255,255,.62)'; g.fillRect(V3[0], V3[1], V3[2], V3[3]);
    if (LAY) {
      g.drawImage(state, V3[0], V3[1], V3[2], V3[3]);
      g.fillStyle = NOW; for (const i of LAY.stage[key] || []) if (LAY.t[i] <= T) box(g, i);
      for (let t = Math.max(0, T - FLASH / 2 + 1); t <= T; t++) for (const i of LAY.byTick[t]) box(g, i);
    }
    g.strokeStyle = P.ink; g.lineWidth = 1.25 / mk; g.strokeRect(cx - vw / 2, cy - vh / 2, vw, vh);
    g.restore();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the key, in the page's caps
    const sc = (s, x, y, c = P.ink2, align = 'left') => { g.font = `small-caps 400 11.5px ${SERIF}`; if ('letterSpacing' in g) g.letterSpacing = '0.06em'; g.fillStyle = c; g.textAlign = align; g.fillText(s, x, y); const w = g.measureText(s).width; if ('letterSpacing' in g) g.letterSpacing = '0px'; return w; };
    let lx = 16; const ly = mainY + mainH + 22;
    for (const [c, nm] of [[DONE, 'settled'], [NOW, 'settling now'], [TODO, 'still to come']]) {
      g.fillStyle = c; g.fillRect(lx, ly - 8, 9, 9); lx += 15; lx += sc(nm, lx, ly) + 18;
    }
    // timeline: the tick, each layer's KV write and the commit
    const tx0 = 16, tx1 = W - 16, ty = H - 50, X = (t) => tx0 + (tx1 - tx0) * t / (PERIOD - 1);
    g.fillStyle = P.grey; g.fillRect(tx0, ty, tx1 - tx0, 4);
    g.fillStyle = NOW; g.fillRect(tx0, ty, X(T) - tx0, 4);
    g.font = `400 11px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    if (LAY) Object.entries(LAY.meta.t_kv).forEach(([l, t]) => {
      g.fillStyle = T >= t ? P.ink2 : P.faint; g.fillRect(X(t) - .75, ty - 6, 1.5, 16);
      g.fillStyle = T >= t ? P.ink2 : P.muted; g.fillText(`L${+l + 1}`, X(t), ty - 10);
    });
    g.fillStyle = T >= PERIOD - 1 ? P.ink2 : P.faint; g.fillRect(X(PERIOD - 1) - .75, ty - 6, 1.5, 16);
    const lastKV = LAY ? Math.max(...Object.values(LAY.meta.t_kv)) : 0;   // (its label only where it clears the last layer's)
    if (X(PERIOD - 1) - 5 - g.measureText('commit').width > X(lastKV) + 12) { g.fillStyle = T >= PERIOD - 1 ? P.ink2 : P.muted; g.textAlign = 'right'; g.fillText('commit', X(PERIOD - 1) - 5, ty - 10); }
    // readout: the tick, and the stage settling now
    g.font = `400 14px ${SERIF}`; g.fillStyle = P.ink2; g.textAlign = 'left';
    g.fillText(`Tick ${T} of ${PERIOD} · ${lay >= 0 ? `Layer ${lay + 1}, ${PHASE[ph]}` : cap(PHASE[ph])}`, tx0, H - 16);
  },
};
