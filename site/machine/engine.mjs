// Bit-exact JavaScript port of fgpt/intsim.py (v3, BPE build): every operation is a Factorio combinator's
// signed 32-bit integer arithmetic. Math.imul and |0 wrap exactly like the game; >> is arithmetic like the game.
// Works in browsers and in Node (tests: site/machine/test_engine.mjs).

export async function loadModel(base, fetchFn = fetch) {
  const meta = await (await fetchFn(`${base}/weights.json`)).json();
  const buf = await (await fetchFn(`${base}/weights.bin`)).arrayBuffer();
  return makeModel(meta, buf);
}

export function makeModel(meta, buf) {
  const view = (name) => {
    const m = meta[name], n = m.shape.reduce((a, b) => a * b, 1);
    return m.dtype === 'int8' ? new Int8Array(buf, m.off, n) : new Int32Array(buf, m.off, n);
  };
  const { T, d, L, h, ff, vocab: V, screen } = meta.cfg;
  const layers = meta.layers.map((s, l) => ({
    ...s, wq: view(`L${l}.wq`), wk: view(`L${l}.wk`), wv: view(`L${l}.wv`),
    wo: view(`L${l}.wo`), w1: view(`L${l}.w1`), w2: view(`L${l}.w2`),
  }));
  return { meta, T, d, L, h, dh: d / h, ff, V, screen, E: view('E'), P: view('P'), layers, head: view('head'),
    shead: meta.shead, C: meta.consts, EXP: meta.EXP, RSQRT: meta.RSQRT, tokens: meta.tokens, lmax: meta.lmax,
    chars: meta.chars, USER: meta.USER, BOT: meta.BOT };
}

const bank = (B, x) => {  // decider bank: base + sum delta_k * [x >= th_k] (or >)
  let out = B.base;
  if (B.cmp === '>=') { for (let k = 0; k < B.th.length; k++) if (x >= B.th[k]) out = (out + B.delta[k]) | 0; }
  else { for (let k = 0; k < B.th.length; k++) if (x > B.th[k]) out = (out + B.delta[k]) | 0; }
  return out;
};
const div = (a, b) => (b === 0 ? 0 : (a / b) | 0);   // truncates toward zero; int32 wrap via |0

// raw[i] = sum_j W[i,j] * x[j] (wrapping), out[i] = raw[i] >> s
function matvec(W, x, rows, cols, s, raw, out) {
  for (let i = 0; i < rows; i++) {
    let acc = 0; const o = i * cols;
    for (let j = 0; j < cols; j++) acc = (acc + Math.imul(W[o + j], x[j])) | 0;
    raw[i] = acc; out[i] = acc >> (s & 31);
  }
}

function rmsnorm(M, x, out) {
  const { d } = M; let S = 0;
  for (let i = 0; i < d; i++) { const xs = x[i] >> M.C.NORM_PRE; S = (S + Math.imul(xs, xs)) | 0; }
  const ms = div(S, d), inv = bank(M.RSQRT, ms);
  for (let i = 0; i < d; i++) out[i] = Math.imul(x[i], inv) >> M.C.INV_SHIFT;
  return { ms, inv };
}

export function newState(M) {
  return { K: M.layers.map(() => []), V: M.layers.map(() => []) };
}

// One 287-tick step: token tok at position pos. Returns logits and (optionally) every value the machine shows.
export function step(M, st, tok, pos, trace) {
  const { d, dh, h, ff, V } = M, C = M.C;
  const x = new Int32Array(d);
  for (let i = 0; i < d; i++) x[i] = (M.E[tok * d + i] + M.P[pos * d + i]) | 0;
  if (trace) { trace.x0 = x.slice(); trace.layers = []; }
  const n = new Int32Array(d), q = new Int32Array(d), k = new Int32Array(d), v = new Int32Array(d);
  const qr = new Int32Array(d), kr = new Int32Array(d), vr = new Int32Array(d);
  const att = new Int32Array(d), a = new Int32Array(d), ar = new Int32Array(d);
  const hid = new Int32Array(ff), hr = new Int32Array(ff), m = new Int32Array(d), mr = new Int32Array(d);
  for (let l = 0; l < M.L; l++) {
    const Ly = M.layers[l];
    rmsnorm(M, x, n);
    matvec(Ly.wq, n, d, d, Ly.sq, qr, q);
    matvec(Ly.wk, n, d, d, Ly.sk, kr, k);
    matvec(Ly.wv, n, d, d, Ly.sv, vr, v);
    st.K[l][pos] = k.slice(); st.V[l][pos] = v.slice();
    const tl = trace ? { q: qr.slice(), k: kr.slice(), v: vr.slice(), attn: [], shifted: [] } : null;
    for (let hh = 0; hh < h; hh++) {
      const h0 = hh * dh, s = new Int32Array(pos + 1);
      let mx = -Infinity;
      for (let p = 0; p <= pos; p++) {
        const Kp = st.K[l][p]; let raw = 0;
        for (let i = h0; i < h0 + dh; i++) raw = (raw + Math.imul(Kp[i], q[i])) | 0;
        s[p] = ((raw + C.SCORE_BIG) | 0) >> C.QK_SHIFT;
        if (s[p] > mx) mx = s[p];
      }
      const e = new Int32Array(pos + 1), sh = new Int32Array(pos + 1); let Z = 0;
      const off = (mx - C.EXP_R) | 0;
      for (let p = 0; p <= pos; p++) { sh[p] = (s[p] - off) | 0; e[p] = bank(M.EXP, sh[p]); Z = (Z + e[p]) | 0; }
      for (let i = h0; i < h0 + dh; i++) {
        let o = 0;
        for (let p = 0; p <= pos; p++) o = (o + Math.imul(e[p], st.V[l][p][i])) | 0;
        att[i] = div(o, Z);
      }
      if (tl) { tl.attn.push(Array.from(e, x => x / Math.max(Z, 1))); tl.shifted.push(sh); }
    }
    matvec(Ly.wo, att, d, d, Ly.so, ar, a);
    for (let i = 0; i < d; i++) x[i] = (x[i] + a[i]) | 0;
    if (tl) { tl.wo = ar.slice(); tl.x1 = x.slice(); }
    rmsnorm(M, x, n);
    matvec(Ly.w1, n, ff, d, Ly.s1, hr, hid);
    for (let i = 0; i < ff; i++) if (hid[i] <= 0) hid[i] = 0;
    matvec(Ly.w2, hid, d, ff, Ly.s2, mr, m);
    for (let i = 0; i < d; i++) x[i] = (x[i] + m[i]) | 0;
    if (tl) { tl.w1 = hr.slice(); tl.relu = hid.slice(); tl.w2 = mr.slice(); tl.x2 = x.slice(); trace.layers.push(tl); }
  }
  rmsnorm(M, x, n);
  const logits = new Int32Array(V), lr = new Int32Array(V);
  matvec(M.head, n, V, d, M.shead, lr, logits);
  if (trace) { trace.headRaw = lr; trace.logits = logits; }
  return logits;
}

// Tokenizer builds: every value made unique, ties go to the lowest id (fgpt.intsim.argmax tok=True)
export function argmax(M, logits) {
  const V = logits.length; let best = 0, bi = 0;
  for (let i = 0; i < V; i++) {
    const u = (((Math.imul(logits[i], 1 << M.C.TIE_SHIFT) + M.C.LOGIT_BIG_T) | 0) + (V - 1 - i)) | 0;
    if (i === 0 || u > best) { best = u; bi = i; }
  }
  return bi;
}

export function encodePrompt(M, text) {
  const ids = [];
  for (const ch of text) { const i = M.chars.indexOf(ch); if (i < 0) throw new Error(`character not in v3's alphabet: ${ch}`); ids.push(i); }
  return ids;
}

// The in-game controller (fgpt.intsim.generate_tok): USER marker, the prompt one character per step, BOT marker,
// then one BPE token per step until v3 emits USER or the screen has no room for another token.
export function* run(M, prompt, { trace = true } = {}) {
  const ids = encodePrompt(M, prompt), n = ids.length, st = newState(M);
  let tok = M.USER, cur = 0;
  const out = [tok];
  for (let pos = 0; pos < M.T - 1; pos++) {
    if (cur > M.screen - M.lmax) break;
    const tr = trace ? {} : null;
    const logits = step(M, st, tok, pos, tr);
    const pred = argmax(M, logits);
    const input = tok;
    let phase;
    if (pos + 1 <= n) { tok = ids[pos]; phase = 'prompt'; }
    else if (pos + 1 === n + 1) { tok = M.BOT; phase = 'prompt'; }
    else { tok = pred; phase = 'reply'; }
    out.push(tok);
    cur += M.tokens[tok].length;
    yield { pos, input, pred, next: tok, phase, cur, logits, trace: tr, text: out.map(i => M.tokens[i]).join('') };
    if (pos + 1 >= n + 2 && tok === M.USER) break;
  }
}

export function generate(M, prompt) {
  let last = null;
  for (const s of run(M, prompt, { trace: false })) last = s;
  return last ? last.text : '';
}
