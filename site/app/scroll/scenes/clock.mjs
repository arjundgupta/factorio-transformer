// One 287-tick step on the real map, scrubbed by scroll: every entity lights up on the tick it settles in the game
// (the same layout the "Ask v3" machine uses: site/machine/export_machine.py), coloured by what it does. The camera
// follows the wave; a minimap shows all of v3, and a timeline shows the tick, each layer's KV write and the commit.
import { createWorld } from '../world.mjs';
import { loadLayout, whenNear } from '../layout.mjs';
import { SERIF, clamp01 } from '../kit.mjs';

const PERIOD = 287, FLASH = 10, SPX = 2;
const GROUP = {   // role -> [colour, legend]
  // on the white page: deep enough to read over the faded (cut-out) build
  input: [[150, 140, 120], 'input'], norm: [[214, 51, 132], 'RMSNorm'], qkv: [[224, 49, 49], 'q, k, v'],
  mem: [[214, 160, 0], 'KV write'], score: [[240, 120, 0], 'scores'], exp: [[28, 110, 220], 'softmax'],
  wval: [[130, 80, 220], 'weighted v'], mlp: [[12, 150, 150], 'MLP'], head: [[43, 150, 70], 'head'], screen: [[40, 40, 40], 'screen'],
};
const ROLE = {
  keyboard: 'input', controller: 'input', detok: 'input', emb: 'input', norm: 'norm',
  q: 'qkv', k: 'qkv', v: 'qkv', 'qkv.shift': 'qkv', kvwrite: 'mem', kcell: 'mem', vcell: 'mem',
  score: 'score', softmax: 'exp', exp: 'exp', wval: 'wval', wo: 'wval', 'wo.post': 'wval',
  w1: 'mlp', 'w1.post': 'mlp', w2: 'mlp', 'w2.post': 'mlp', head: 'head', 'head.post': 'head', screen: 'screen',
};
const PHASE = { input: 'input and embedding', norm: 'RMSNorm', qkv: 'query, key, value', mem: 'writing the KV cache', score: 'attention scores',
  exp: 'softmax', wval: 'weighted values', mlp: 'MLP', head: 'output head and argmax', screen: 'writing the screen' };

let world = null, LAY = null, state = null, sctx = null, drawn = -1, V3 = null, kick = () => {}, loading = null;
const want = () => { if (!loading) loading = load().catch(console.error); };   // (the layout is 1.7 MB: it loads when the clock is about to be seen)

async function load() {
  const src = await loadLayout(), n = src.n, keys = Object.keys(GROUP), meta = src.meta;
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
  LAY = L; kick();
}

function paint(i, I) {
  const c = GROUP[Object.keys(GROUP)[LAY.grp[i]]][0];
  sctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${I})`;
  sctx.fillRect((LAY.x[i] - LAY.w[i] / 2 - V3[0]) * SPX + .5, (LAY.y[i] - LAY.h[i] / 2 - V3[1]) * SPX + .5, LAY.w[i] * SPX - 1, LAY.h[i] * SPX - 1);
}
function settleTo(T) {   // the held glow of everything that has settled by tick T
  if (T === drawn) return;
  if (T < drawn || drawn < 0) { sctx.clearRect(0, 0, state.width, state.height); drawn = -1; }
  for (let t = drawn + 1; t <= T; t++) for (const i of LAY.byTick[t]) paint(i, .62);
  drawn = T;
}

export default {
  world: true, live: false,
  steps: [{ t: 'one step: 287 ticks', c: 'ink' }],
  init(env) {
    kick = env.kick; world = createWorld(env.kick); V3 = env.data.V3;
    state = document.createElement('canvas'); state.width = Math.ceil(V3[2] * SPX); state.height = Math.ceil(V3[3] * SPX);
    sctx = state.getContext('2d');
    whenNear(`[data-vis="clock"], [data-items*='"clock"']`, want);
  },
  draw(g, S) {
    want();
    const { W, H, dpr } = S;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    const T = Math.min(PERIOD - 1, Math.floor(clamp01((S.p - .03) / .92) * PERIOD));
    // the legend wraps onto as many lines as the width needs (phones); the footer grows to fit
    g.font = `11px ${SERIF}`; const lines = [[]]; { let lx = 16; for (const [key, [c, nm]] of Object.entries(GROUP)) { if (key === 'input') continue; const w = g.measureText(nm).width + 22; if (lx + w > W - 10 && lines[lines.length - 1].length) { lines.push([]); lx = 16; } lines[lines.length - 1].push([c, nm, lx]); lx += w; } }
    const top = 54, mk = (W - 32) / V3[2], mh = V3[3] * mk, foot = 108 + 14 * (lines.length - 1), mainY = top + mh + 14, mainH = H - mainY - foot;
    // the main view: a close-up that follows the wave
    const vw = Math.min(V3[2], 230), k = W / vw, vh = mainH / k;
    const cx = LAY ? Math.max(V3[0] + vw / 2, Math.min(V3[0] + V3[2] - vw / 2, LAY.camX[T])) : V3[0] + vw / 2;
    const cy = LAY && vh < V3[3] ? Math.max(V3[1] + vh / 2, Math.min(V3[1] + V3[3] - vh / 2, LAY.camY[T])) : V3[1] + V3[3] / 2;
    g.save(); g.beginPath(); g.rect(0, mainY, W, mainH); g.clip();
    g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (mainY + mainH / 2 - cy * k));
    world.draw(g, cx, cy, k, W, mainH, dpr);
    g.fillStyle = 'rgba(255,255,255,.62)'; g.fillRect(V3[0] - 400, V3[1] - 300, V3[2] + 800, V3[3] + 600);   // fade the build: the activity reads on top
    if (LAY) {
      settleTo(T);
      // close up, every combinator is its own tile: settled ones hold their colour, the ones settling now flash
      const keys = Object.keys(GROUP), x0 = cx - vw / 2 - 2, x1 = cx + vw / 2 + 2, y0 = cy - vh / 2 - 2, y1 = cy + vh / 2 + 2;
      for (let i = 0; i < LAY.n; i++) {
        const t = LAY.t[i]; if (t > T || LAY.grp[i] < 0) continue;
        const x = LAY.x[i], y = LAY.y[i]; if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        const c = GROUP[keys[LAY.grp[i]]][0], f = T - t < FLASH ? 1 - (T - t) / FLASH : 0;
        g.fillStyle = `rgba(${Math.max(0, c[0] - 50 * f) | 0},${Math.max(0, c[1] - 50 * f) | 0},${Math.max(0, c[2] - 50 * f) | 0},${.5 + .5 * f})`;   // settling now: darker
        const w = LAY.w[i], h = LAY.h[i];
        g.fillRect(x - w / 2 + .12, y - h / 2 + .12, w - .24, h - .24);
      }
    }
    g.restore();
    // minimap: all of v3, the glow, and the window
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const my = top;
    g.save(); g.beginPath(); g.rect(16, my, W - 32, mh); g.clip();
    g.setTransform(dpr * mk, 0, 0, dpr * mk, dpr * (16 - V3[0] * mk), dpr * (my - V3[1] * mk));
    world.draw(g, V3[0] + V3[2] / 2, V3[1] + V3[3] / 2, mk, W - 32, mh, dpr);
    g.fillStyle = 'rgba(255,255,255,.62)'; g.fillRect(V3[0], V3[1], V3[2], V3[3]);
    if (LAY) g.drawImage(state, V3[0], V3[1], V3[2], V3[3]);
    g.strokeStyle = 'rgba(26,25,23,.85)'; g.lineWidth = 1.5 / mk; g.strokeRect(cx - vw / 2, cy - vh / 2, vw, vh);
    g.restore();
    // timeline
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const tx0 = 16, tx1 = W - 16, ty = H - 52, X = (t) => tx0 + (tx1 - tx0) * t / (PERIOD - 1);
    g.fillStyle = 'rgba(26,25,23,.1)'; g.fillRect(tx0, ty, tx1 - tx0, 4);
    g.fillStyle = 'rgba(26,25,23,.7)'; g.fillRect(tx0, ty, X(T) - tx0, 4);
    g.font = `11px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    if (LAY) Object.entries(LAY.meta.t_kv).forEach(([l, t]) => {
      const on = T >= t; g.fillStyle = on ? 'rgb(192,127,18)' : 'rgba(26,25,23,.3)'; g.fillRect(X(t) - 1, ty - 7, 2, 18);
      g.fillText(`L${+l + 1}`, X(t), ty - 11);
    });
    g.fillStyle = T >= PERIOD - 1 ? '#1a1917' : 'rgba(26,25,23,.3)'; g.fillRect(X(PERIOD - 1) - 1, ty - 7, 2, 18);
    g.textAlign = 'right'; g.fillText('commit', X(PERIOD - 1), ty - 11);
    // readout
    const [ph, lay] = LAY ? LAY.phase[T] : ['input', -1];
    g.font = `600 14px ${SERIF}`; g.fillStyle = '#1a1917'; g.textAlign = 'left';
    g.fillText(`tick ${String(T).padStart(3, ' ')} / ${PERIOD}`, tx0, H - 18);
    g.font = `13px ${SERIF}`; g.fillStyle = GROUP[ph] ? `rgb(${GROUP[ph][0].join(',')})` : '#1a1917'; g.textAlign = 'right';
    g.fillText(`${lay >= 0 ? `layer ${lay + 1} · ` : ''}${PHASE[ph]}`, tx1, H - 18);
    // legend
    g.font = `11px ${SERIF}`; g.textAlign = 'left';
    lines.forEach((line, li) => { const ly = mainY + mainH + 20 + li * 14; for (const [c, nm, lx] of line) {
      g.fillStyle = `rgb(${c.join(',')})`; g.fillRect(lx, ly - 7, 7, 7); g.fillStyle = 'rgba(26,25,23,.75)'; g.fillText(nm, lx + 11, ly); } });
  },
};
