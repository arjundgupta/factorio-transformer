// The real world map for the scroll scenes: the deep-zoom tile pyramid (harness/hq_capture.py), drawn for a view
// [cx, cy, w] in world tiles (w = visible width). Same tiles and rules as app/stage.mjs.
import { openMap } from '../mapsrc.mjs';
import { drawVectors } from '../vecdraw.mjs';
export function createWorld(kick) {
  const tiles = new Map(), sparse = {}; let PYR = null, use = 0;
  let base = '';   // where the tiles come from (app/mapsrc.mjs)
  openMap()
    .then(({ base: b, meta: p }) => {
      base = b; PYR = p; for (const [z, list] of Object.entries(p.sparse || {})) sparse[z] = new Set(list);
      for (const [z, rows] of Object.entries(p.runs || {})) {   // runs: per level, per row, [first, last] spans of the tiles that exist
        const S = sparse[z] = new Set(); for (const [j, rs] of Object.entries(rows)) for (const [i0, i1] of rs) for (let i = i0; i <= i1; i++) S.add(i + '_' + j);
      }
      kick();
    }).catch(() => {});
  // the top level: the original render, or (zoomed in past PYR.vecFrom device px per tile) the copy without its rendered
  // wires, which the vectors draw instead (app/vecdraw.mjs)
  let topKey = '';
  const zn = (z) => (z === PYR.top && topKey ? topKey : z);
  function tile(z, x, y, load) {
    z = zn(z); const key = z + '/' + x + '_' + y; let t = tiles.get(key);
    if (!t) {
      if (!load || (sparse[z] && !sparse[z].has(x + '_' + y))) return null;
      t = new Image(); t.src = `${base}/${key}.webp`; t.decode().then(() => { t._ok = 1; kick(); }).catch(() => { t._bad = 1; }); tiles.set(key, t);
    }
    t._u = ++use; return t._ok ? t : null;
  }
  const range = (lv, cx, cy, k, W, H) => {
    const g = PYR.tile / (PYR.pxPerTileTop / 2 ** (PYR.top - lv));
    return [g, Math.max(0, Math.floor((cx - W / 2 / k - PYR.x0) / g)), Math.min(Math.ceil(PYR.w / g) - 1, Math.floor((cx + W / 2 / k - PYR.x0) / g)),
      Math.max(0, Math.floor((cy - H / 2 / k - PYR.y0) / g)), Math.min(Math.ceil(PYR.h / g) - 1, Math.floor((cy + H / 2 / k - PYR.y0) / g))];
  };
  // ctx is in world units already (caller sets the transform); W, H in css px; k = css px per tile
  function draw(ctx, cx, cy, k, W, H, dpr) {
    if (!PYR) return;
    const T = PYR.tile, z = Math.max(0, Math.min(PYR.top, Math.round(PYR.top - Math.log2(PYR.pxPerTileTop / (k * dpr)) + .35))), o = .6 / k;
    topKey = PYR.vecFrom && k * dpr < PYR.vecFrom && sparse[PYR.top + 'o'] ? PYR.top + 'o' : '';
    const base = tile(0, 0, 0, true), s0 = 2 ** PYR.top / PYR.pxPerTileTop;
    // the whole-world tile underneath only when zoomed out: the tiles are transparent, so a blurry copy would show
    if (base && (z <= 3 || !PYR.alpha)) ctx.drawImage(base, PYR.x0, PYR.y0, base.naturalWidth * s0, base.naturalHeight * s0);
    const [, zi0, zi1, zj0, zj1] = range(z, cx, cy, k, W, H);
    for (let lv = Math.max(1, z - 3); lv <= z; lv++) {
      const [g, i0, i1, j0, j1] = range(lv, cx, cy, k, W, H); if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) continue; const s = g / T;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const im = tile(lv, i, j, lv === z); if (!im) continue;
        if (lv < z) {   // skip a coarse tile once the finest tiles over it have loaded
          const f = 2 ** (z - lv); let full = true;
          for (let y = Math.max(j * f, zj0); full && y <= Math.min((j + 1) * f - 1, zj1); y++) for (let x = Math.max(i * f, zi0); x <= Math.min((i + 1) * f - 1, zi1); x++) if (!(sparse[zn(z)] && !sparse[zn(z)].has(x + '_' + y)) && !tiles.get(zn(z) + '/' + x + '_' + y)?._ok) { full = false; break; }   // an empty (absent) tile counts as loaded
          if (full) continue;
        }
        ctx.drawImage(im, PYR.x0 + i * g, PYR.y0 + j * g, im.naturalWidth * s + o, im.naturalHeight * s + o);
      }
    }
    if (tiles.size > 700) [...tiles.entries()].sort((a, b) => a[1]._u - b[1]._u).slice(0, tiles.size - 500).forEach(([key]) => tiles.delete(key));
  }
  // wires, displays and arrows as vectors (app/vecdraw.mjs), after the photos: over the map's sharpest two levels (they have
  // no rendered wires) and over the photos in clip (copies without theirs); displays and arrows only past the render's sharpness
  function overlay(ctx, cx, cy, k, W, H, dpr, clip) {
    if (!PYR) return;
    const ppd = k * dpr, z = Math.max(0, Math.min(PYR.top, Math.round(PYR.top - Math.log2(PYR.pxPerTileTop / ppd) + .35)));
    const onMap = !!PYR.dewired && z >= (PYR.dewiredFrom ?? PYR.top - 1) && !(PYR.vecFrom && ppd < PYR.vecFrom);   // the levels without rendered wires (coarser ones keep theirs)
    if (!onMap && !clip?.length) return;
    drawVectors(ctx, [cx - W / 2 / k, cy - H / 2 / k, cx + W / 2 / k, cy + H / 2 / k], ppd, kick, { wires: 1, detail: Math.max(0, Math.min(1, (ppd - 72) / 24)), clip: onMap ? null : clip });
  }
  return { draw, overlay, ready: () => !!PYR, ppt: () => PYR?.pxPerTileTop || 0 };   // ppt: the map's sharpest level, px per game tile
}
