// The build's layout (site/machine/export_machine.py): every entity's position, size, role, layer, index (a, b) and
// the tick it settles on. Loaded once, shared by the scenes, and only when a view that needs it is near (1.7 MB).
let P = null;
// fn, once, when the first element matching sel (or the stage, run or scene it is in) comes within a screen and a half
// of the window; with no such element, when the browser is idle
export function whenNear(sel, fn) {
  const els = [...document.querySelectorAll(sel)].map((e) => e.closest('.walk, .seq, .scene') || e);
  if (!els.length || !('IntersectionObserver' in window)) { (window.requestIdleCallback || setTimeout)(fn); return; }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: '150% 0px' });
  els.forEach((e) => io.observe(e));
}
export function loadLayout() {
  return P || (P = (async () => {
    const [meta, buf] = await Promise.all([fetch('assets/machine/layout.json').then((r) => r.json()), fetch('assets/machine/layout.bin').then((r) => r.arrayBuffer())]);
    const n = meta.n, dv = new DataView(buf);
    const L = { n, meta, x: new Float32Array(n), y: new Float32Array(n), w: new Uint8Array(n), h: new Uint8Array(n), g: new Uint16Array(n),
      a: new Uint16Array(n), b: new Uint8Array(n), t: new Uint16Array(n) };
    for (let i = 0, o = 0; i < n; i++, o += 18) {
      L.x[i] = dv.getFloat32(o, true); L.y[i] = dv.getFloat32(o + 4, true); L.w[i] = dv.getUint8(o + 8); L.h[i] = dv.getUint8(o + 9);
      L.g[i] = dv.getUint16(o + 10, true); L.a[i] = dv.getUint16(o + 12, true); L.b[i] = dv.getUint8(o + 14); L.t[i] = dv.getUint16(o + 16, true);
    }
    L.role = meta.groups.map((s) => s.split('|')[1]); L.layer = meta.groups.map((s) => +s.split('|')[0]);
    return L;
  })());
}
// attention entities of one layer (indices), and their bounding box in world tiles
const ATT = new Set(['q', 'k', 'v', 'qkv.shift', 'kvwrite', 'kcell', 'vcell', 'score', 'softmax', 'exp', 'wval']);
export function attention(L, l) {
  L._att = L._att || {};
  if (!L._att[l]) {
    const idx = [], bx = [1e9, 1e9, -1e9, -1e9];
    for (let i = 0; i < L.n; i++) {
      if (L.layer[L.g[i]] !== l || !ATT.has(L.role[L.g[i]])) continue; idx.push(i);
      bx[0] = Math.min(bx[0], L.x[i] - L.w[i] / 2); bx[1] = Math.min(bx[1], L.y[i] - L.h[i] / 2); bx[2] = Math.max(bx[2], L.x[i] + L.w[i] / 2); bx[3] = Math.max(bx[3], L.y[i] + L.h[i] / 2);
    }
    L._att[l] = { idx, box: bx };
  }
  return L._att[l];
}
