// The real world map for the scroll scenes: the deep-zoom tile pyramid (harness/hq_capture.py), drawn for a view
// [cx, cy, w] in world tiles (w = visible width). Same tiles and rules as app/stage.mjs.
import { openMap } from '../mapsrc.mjs';
import { drawVectors } from '../vecdraw.mjs';
// fallback: [[url, rect]] pictures of the whole world to draw if the map can't be reached (or is slow to answer)
export function createWorld(kick, fallback = []) {
  const tiles = new Map(), sparse = {}; let PYR = null, use = 0, fb = null;
  const BACK = 3, FADE = 180;   // BACK: the backdrop's level (below); FADE: ms a tile takes to fade in over the coarser one under it
  let base = '';   // where the tiles come from (app/mapsrc.mjs)
  // no map within 4 s (its host down, or no copy at all): the whole-world pictures stand in, until it answers
  const useFallback = () => { if (PYR || fb) return; fb = fallback.map(([u, r]) => { const im = new Image(); im.src = u; im.decode().then(() => { im._ok = 1; kick(); }).catch(() => {}); return [im, r]; }); };
  const late = setTimeout(useFallback, 4000);
  openMap()
    .then(({ base: b, meta: p }) => {
      clearTimeout(late); base = b; PYR = p; for (const [z, list] of Object.entries(p.sparse || {})) sparse[z] = new Set(list);
      for (const [z, rows] of Object.entries(p.runs || {})) {   // runs: per level, per row, [first, last] spans of the tiles that exist
        const S = sparse[z] = new Set(); for (const [j, rs] of Object.entries(rows)) for (const [i0, i1] of rs) for (let i = i0; i <= i1; i++) S.add(i + '_' + j);
      }
      kick();
    }).catch(() => { clearTimeout(late); useFallback(); });
  // the top level: the original render, or (zoomed in past PYR.vecFrom device px per tile) the copy without its rendered
  // wires, which the vectors draw instead (app/vecdraw.mjs)
  let topKey = '', fadeTill = 0, fadeT = 0, backed = false;
  const zn = (z) => (z === PYR.top && topKey ? topKey : z);
  function tile(z, x, y, load) {
    z = zn(z); const key = z + '/' + x + '_' + y; let t = tiles.get(key);
    if (!t) {
      if (!load || (sparse[z] && !sparse[z].has(x + '_' + y))) return null;
      t = new Image(); t.src = `${base}/${key}.webp`; t.decode().then(() => { t._ok = 1; t._at = performance.now(); kick(); }).catch(() => { t._bad = 1; }); tiles.set(key, t);
      if (z === BACK) t._keep = 1;
    }
    t._u = ++use; return t._ok ? t : null;
  }
  const solid = (t, now) => t?._ok && now - t._at >= FADE;   // loaded and done fading in
  const range = (lv, cx, cy, k, W, H) => {
    const g = PYR.tile / (PYR.pxPerTileTop / 2 ** (PYR.top - lv));
    return [g, Math.max(0, Math.floor((cx - W / 2 / k - PYR.x0) / g)), Math.min(Math.ceil(PYR.w / g) - 1, Math.floor((cx + W / 2 / k - PYR.x0) / g)),
      Math.max(0, Math.floor((cy - H / 2 / k - PYR.y0) / g)), Math.min(Math.ceil(PYR.h / g) - 1, Math.floor((cy + H / 2 / k - PYR.y0) / g))];
  };
  const level = (k, dpr) => Math.max(0, Math.min(PYR.top, Math.round(PYR.top - Math.log2(PYR.pxPerTileTop / (k * Math.min(dpr, 2))) + .35)));   // (tiles for at most 2 device px per CSS px)
  // ask for the tiles a view will need (before the camera gets there: a stop's destination, its neighbours)
  function want(cx, cy, k, W, H, dpr) {
    if (!PYR) return;
    const z = level(k, dpr);
    for (const lv of new Set([z, Math.max(1, z - 2)])) {
      const [, i0, i1, j0, j1] = range(lv, cx, cy, k, W, H); if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) continue;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) tile(lv, i, j, true);
    }
  }
  // ctx is in world units already (caller sets the transform); W, H in css px; k = css px per tile
  function draw(ctx, cx, cy, k, W, H, dpr) {
    if (!PYR) { for (const [im, r] of fb || []) if (im._ok) ctx.drawImage(im, r[0], r[1], r[2], r[3]); return; }
    const T = PYR.tile, z = level(k, dpr), o = .6 / k, now = performance.now();
    // the backdrop: one coarse level of the whole world, loaded with the first view and kept (20 tiles, half a
    // megabyte), so a view whose own tiles haven't arrived yet is blurry for a moment instead of white
    if (!backed) { backed = true; for (const key of sparse[BACK] || []) { const [i, j] = key.split('_').map(Number); tile(BACK, i, j, true); } }
    topKey = PYR.vecFrom && k * dpr < PYR.vecFrom && sparse[PYR.top + 'o'] ? PYR.top + 'o' : '';
    const base = tile(0, 0, 0, true), s0 = 2 ** PYR.top / PYR.pxPerTileTop;
    // the whole-world tile underneath only when zoomed out: the tiles are transparent, so a blurry copy would show
    if (base && (z <= 3 || !PYR.alpha)) ctx.drawImage(base, PYR.x0, PYR.y0, base.naturalWidth * s0, base.naturalHeight * s0);
    const [, zi0, zi1, zj0, zj1] = range(z, cx, cy, k, W, H);
    const levels = []; if (z - 3 > BACK) levels.push(BACK); for (let lv = Math.max(1, z - 3); lv <= z; lv++) levels.push(lv);
    for (const lv of levels) {
      const [g, i0, i1, j0, j1] = range(lv, cx, cy, k, W, H); if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) continue; const s = g / T;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const im = tile(lv, i, j, lv === z || lv === BACK); if (!im) continue;
        if (lv < z) {   // skip a coarse tile once the finest tiles over it have loaded (and faded in)
          const f = 2 ** (z - lv); let full = true;
          for (let y = Math.max(j * f, zj0); full && y <= Math.min((j + 1) * f - 1, zj1); y++) for (let x = Math.max(i * f, zi0); x <= Math.min((i + 1) * f - 1, zi1); x++) if (!(sparse[zn(z)] && !sparse[zn(z)].has(x + '_' + y)) && !solid(tiles.get(zn(z) + '/' + x + '_' + y), now)) { full = false; break; }   // an empty (absent) tile counts as loaded
          if (full) continue;
        }
        // a tile that has just arrived fades in over what was standing in for it, instead of popping
        const a = Math.min(1, (now - im._at) / FADE);
        if (a < 1) { ctx.globalAlpha = a; fadeTill = Math.max(fadeTill, im._at + FADE); fadeT ||= setTimeout(() => { fadeT = 0; kick(); }, 30); }
        ctx.drawImage(im, PYR.x0 + i * g, PYR.y0 + j * g, im.naturalWidth * s + o, im.naturalHeight * s + o);
        ctx.globalAlpha = 1;
      }
    }
    if (tiles.size > 700) [...tiles.entries()].filter(([, t]) => !t._keep).sort((a, b) => a[1]._u - b[1]._u).slice(0, tiles.size - 500).forEach(([key]) => tiles.delete(key));
  }
  // wires, displays and arrows as vectors (app/vecdraw.mjs), after the photos: over the map's sharpest two levels (they have
  // no rendered wires) and over the photos in clip (copies without theirs); displays and arrows only past the render's sharpness
  // (copper: the power cables' strength, 0-1)
  function overlay(ctx, cx, cy, k, W, H, dpr, clip, copper = 1) {
    if (!PYR) return;
    const ppd = k * dpr, z = level(k, dpr);
    const onMap = !!PYR.dewired && z >= (PYR.dewiredFrom ?? PYR.top - 1) && !(PYR.vecFrom && ppd < PYR.vecFrom);   // the levels without rendered wires (coarser ones keep theirs)
    if (!onMap && !clip?.length) return;
    // (the map's vectors only over the map: the small circuits off it have pictures of their own, reframed)
    drawVectors(ctx, [cx - W / 2 / k, cy - H / 2 / k, cx + W / 2 / k, cy + H / 2 / k], ppd, kick, { wires: 1, detail: Math.max(0, Math.min(1, (ppd - 72) / 24)), clip: onMap ? [[PYR.x0, PYR.y0, PYR.w, PYR.h]] : clip, copper });
  }
  // ppt: the map's sharpest level, px per game tile; busy: tiles are still fading in
  return { draw, overlay, want, ready: () => !!PYR, ppt: () => PYR?.pxPerTileTop || 0, busy: () => performance.now() < fadeTill };
}
