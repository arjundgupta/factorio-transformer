// Where the deep-zoom map lives. It is 1.1 GB, so it isn't in git: the published site reads it from Cloudflare R2,
// and a local copy is the fallback, for previews: site/assets/white/map_vec (the wires taken out of its two sharpest
// levels, the page draws them as vectors: harness/vectors.py), else site/assets/white/map (harness/matte_capture.py).
// MAP_URL: the bucket's public address plus the map's version folder, e.g. 'https://map.example.com/v1'
// ('' = the local copy only). A new capture goes in a new version folder, so cached tiles never go stale.
export const MAP_URL = 'https://pub-1d6a9c027b28422984033a45ce864194.r2.dev/v6';   // v6: level 9 without its rendered wires, erased over a wider band (harness/vectors.py)
const BASES = [MAP_URL, 'assets/white/map_vec', 'assets/white/map'].filter(Boolean);   // map_vec: levels 8 and 9 without the rendered wires (harness/vectors.py map)

let found = null;
// -> Promise<{ base, meta }>: the first copy whose meta.json loads; tiles are `${base}/${level}/${x}_${y}.webp`
export function openMap() {
  found ??= (async () => {
    for (const base of BASES) {
      // (a host that doesn't answer within 4 s counts as down: the next copy is tried)
      try { const r = await fetch(base + '/meta.json', { signal: AbortSignal.timeout?.(4000) }); if (r.ok) return { base, meta: await r.json() }; } catch { /* next copy */ }
    }
    throw new Error('no map');
  })();
  return found;
}
