"""Cut-out captures for the write-up: every still, the map and the video frames, with a true alpha channel and no
shadows (needs a connected player: their client renders the screenshots).

The base game has two flat floor tiles, lab-white (255) and lab-dark-1 (27). Each picture is rendered twice, once
over each floor, with nothing else changing in between. Where the two renders agree, the pixel is opaque; how much
a pixel follows the floor gives its transparency, and the colour follows:

    alpha = 1 - (white - dark) / (255 - 27)        colour = (white + dark - (1 - alpha)(255 + 27)) / (2 alpha)

Laying the cut-out back over each floor must give both renders again: the error of that is printed for every picture,
so a bad matte (an effect that doesn't blend normally) shows up as a number.

Shadows. Factorio draws every shadow before the entities, as pure black at one opacity (measured: 0.50), so a shadow
never covers an entity; it only darkens what is under it. In the cut-out a shadow is therefore a pixel whose colour is
black and whose alpha is at most 0.5. Under an entity's soft edge, alpha = a_e + (1 - a_e) s, and the black shadow
adds nothing to the premultiplied colour, so the entity alone is a_e = (alpha - s) / (1 - s) with the same
premultiplied colour. `deshadow` removes the shadow-only pixels and solves that equation where a shadow (spread 2 px)
meets an edge.

  .venv/bin/python harness/matte_capture.py shots [NAME...]    # stills -> captures/masters, site/assets/white/shots
  .venv/bin/python harness/matte_capture.py map                # the map at 64 px per tile -> site/assets/white/map
  .venv/bin/python harness/matte_capture.py tiles              # (re)build the map pyramid from the cut-out shots

Videos use `pair_frames` (white, then dark one tick later, composited on white): harness/record_chat.py,
record_trainer.py, flyover.py. The original floors are in the save backup_before_white_floor.zip.
"""
from __future__ import annotations

import json
import math
import os
import shutil
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "harness"))
from capture import f  # noqa: E402  (Factorio("main"))
from fio import CLIENT_SCRIPT_OUTPUT  # noqa: E402
import hq_capture as HQ  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
SHOTS = ROOT / "site" / "assets" / "white" / "shots"   # cut-out photos; the stone-floor originals stay in assets/shots
MAP = ROOT / "site" / "assets" / "white" / "map"
MASTERS = ROOT / "captures" / "masters"          # lossless RGBA masters (not served)
RAW = Path("/tmp/fgpt_matte2")
BW, BD = 255.0, 27.0                              # lab-white, lab-dark-1
SHADOW = 0.50                                     # the opacity of every shadow (measured)
# quality: close-ups with the signal overlay at 128 px per tile (sprites stop at 64, but the overlay icons, wires and
# letters keep getting sharper), everything else at the game's full 64; at most 16,384 px a side and 100 MP
ZOOM_ALT, ZOOM_PLAIN, MAX_SIDE, MAX_PX = 4.0, 2.0, 16384, 100e6   # past 8,192 px: tiled (render_big)
ANIMATED = {"toy_factory", "trainer_full", "trainer_display"}   # pairs rendered a whole animation cycle apart
CYCLE = 960
# the map: 64 x 64-tile shots at zoom 2 (64 px per tile), the pyramid's top level at 64 px per tile
MZ, MT, MPX = 2.0, 64, 4096
MX0, MY0, MCOLS, MROWS = HQ.X0, HQ.Y0, HQ.COLS * HQ.SHOT_T // 64, HQ.ROWS * HQ.SHOT_T // 64
TILE, TOP = 256, 9


# ---------------------------------------------------------------- the world
def floor(tile, regions, rows=48, quiet=False):
    """Lay one tile under the given rectangles (x0, y0, x1, y1), in strips to keep each command short."""
    t = time.time()
    for x0, y0, x1, y1 in regions:
        for y in range(y0, y1, rows):
            r = f.lua(f"""
              local t, n = {{}}, 0
              for y = {y}, {min(y1, y + rows) - 1} do for x = {x0}, {x1 - 1} do n = n + 1; t[n] = {{name='{tile}', position={{x, y}}}} end end
              S.set_tiles(t, false, false, false, false)
              return n""")
            if not r.get("ok"):
                raise RuntimeError(r)
    if not quiet:
        print(f"floor: {tile} ({time.time() - t:.0f}s)", flush=True)


def rect_of(x, y, z, w, h, *_, pad=3):
    """The tiles a screenshot shows (plus a margin)."""
    hw, hh = w / (64 * z), h / (64 * z)
    return (math.floor(x - hw) - pad, math.floor(y - hh) - pad, math.ceil(x + hw) + pad, math.ceil(y + hh) + pad)


def freeze(on=True):
    """Pause the game and stop the moving machines (belts, arms, drills, furnaces). Circuit entities stay on: in a
    paused game they hold their values, and switched off they'd go blank."""
    r = f.lua(f"""
      game.tick_paused = {'true' if on else 'false'}
      local n = 0
      for _, e in pairs(S.find_entities_filtered{{force='player', type={{'transport-belt','underground-belt','splitter','inserter','mining-drill','furnace','assembling-machine'}}}}) do
        e.disabled_by_script = {'true' if on else 'false'}; n = n + 1
      end
      for _, p in pairs(game.connected_players) do if p.character then p.character.teleport({{0, -300}}) end end
      return n""")
    if not r.get("ok"):
        raise RuntimeError(r)
    return r["res"]


def wait_player():
    said = False
    while not f.lua("return #game.connected_players")["res"]:
        if not said:
            print("waiting for a player to connect (their client renders the screenshots)…", flush=True)
            said = True
        time.sleep(5)


def render(name, x, y, z, w, h, alt, timeout=1800):
    """One screenshot by the connected player's client; returns the PNG path once it is fully written."""
    out = CLIENT_SCRIPT_OUTPUT / "fgpt" / f"{name}.png"
    if out.exists():
        out.unlink()
    wait_player()
    r = f.lua(f"""
      local p = game.connected_players[1]; if not p then error('no player connected') end
      game.take_screenshot{{player=p, by_player=p, surface=S, position={{{x},{y}}}, resolution={{{w},{h}}}, zoom={z},
        path='fgpt/{name}.png', show_entity_info={'true' if alt else 'false'}, show_gui=false, daytime=0, water_tick=0,
        anti_alias=true, quality=100, allow_in_replay=false, hide_clouds=true, hide_fog=true}}
      return true""")
    if not r.get("ok"):
        raise RuntimeError(r)
    if f.lua("return game.tick_paused")["res"]:
        f.run_ticks(1)
    last, t0 = -1, time.time()
    while True:
        if out.exists():
            s = out.stat().st_size
            if s == last and s > 0:
                break
            last = s
        if time.time() - t0 > timeout:
            raise TimeoutError(out)
        time.sleep(0.25)
    return out


def render_big(name, x, y, z, w, h, alt, side=8192):
    """A screenshot of any size: the game renders at most 8,192 px a side, so bigger ones are rendered as a grid of
    tiles on exact pixel boundaries and stitched."""
    if w <= side and h <= side:
        return render(name, x, y, z, w, h, alt)
    nx, ny = math.ceil(w / side), math.ceil(h / side)
    xs = [round(w * i / nx) for i in range(nx + 1)]
    ys = [round(h * j / ny) for j in range(ny + 1)]
    out = Image.new("RGB", (w, h))
    ppt = 32 * z                                             # screen px per tile
    for j in range(ny):
        for i in range(nx):
            tw, th = xs[i + 1] - xs[i], ys[j + 1] - ys[j]
            cx = x + (xs[i] + tw / 2 - w / 2) / ppt
            cy = y + (ys[j] + th / 2 - h / 2) / ppt
            p = render(f"{name}_{i}_{j}", cx, cy, z, tw, th, alt)
            out.paste(Image.open(p).convert("RGB"), (xs[i], ys[j]))
            p.unlink()
    dst = CLIENT_SCRIPT_OUTPUT / "fgpt" / f"{name}.png"
    out.save(dst, compress_level=1)
    return dst


# ---------------------------------------------------------------- the matte, without shadows
def _maxfilter(s, r=2):
    p = np.pad(s, r)
    out = np.zeros_like(s)
    for dy in range(2 * r + 1):
        for dx in range(2 * r + 1):
            np.maximum(out, p[dy:dy + s.shape[0], dx:dx + s.shape[1]], out=out)
    return out


def _strip(W, D, r=1):
    """One strip: (rgba float [h,w,4] without shadows, matte error [h,w])."""
    W = W.astype(np.float32)
    D = D.astype(np.float32)
    a = np.clip(1.0 - (W - D).mean(axis=2) / (BW - BD), 0.0, 1.0)
    F = np.where(a[..., None] > 1e-3, np.clip((W + D - (1.0 - a[..., None]) * (BW + BD)) / (2.0 * np.maximum(a[..., None], 1e-3)), 0, 255), 0)
    err = np.maximum(np.abs(a[..., None] * F + (1 - a[..., None]) * BW - W).max(axis=2),
                     np.abs(a[..., None] * F + (1 - a[..., None]) * BD - D).max(axis=2))
    P = F * a[..., None]                                     # premultiplied colour: a black shadow adds nothing
    # black at up to 0.8 (shadows overlap and stack at their soft edges), or too faint to carry any colour
    shadow = ((a < 0.8) & (F.max(axis=2) < 12)) | ((a < SHADOW + 0.08) & (P.max(axis=2) < 3))
    s = np.where(shadow, a, 0.0)
    s = np.where(shadow, a, np.minimum(_maxfilter(s), a * 0.999))   # the shadow under an entity's soft edge
    ae = np.clip((a - s) / (1.0 - s), 0.0, 1.0)
    # the sprites' faint edge grime (blends into concrete in game, reads as noise on white): drop faint pixels more
    # than one sprite pixel (r screen px) from anything solid; wires, icons and soft edges next to solid parts stay
    near = _maxfilter((ae > 0.6).astype(np.float32), r) > 0
    ae = np.where(near | (ae >= 0.6), ae, 0.0)
    E = np.where(ae[..., None] > 2e-3, np.clip(P / np.maximum(ae[..., None], 2e-3), 0, 255), 0)
    return np.concatenate([E, ae[..., None] * 255.0], axis=2), err


def matte(white_png, dark_png, strip=1024, zoom=2.0):
    """Two renders -> (RGBA uint8 array without shadows, matte error rms, 99.9th percentile), in strips (big shots)."""
    W = np.asarray(Image.open(white_png).convert("RGB"))
    D = np.asarray(Image.open(dark_png).convert("RGB"))
    H = W.shape[0]
    out = np.empty((H, W.shape[1], 4), np.uint8)
    hist = np.zeros(2561, np.int64)
    sq = 0.0
    r = max(1, round(zoom / 2))                               # screen px per sprite px (sprites are 64 px per tile)
    for y in range(0, H, strip):
        y0, y1 = max(0, y - r - 3), min(H, y + strip + r + 3)  # overlap for the spreads
        rgba, err = _strip(W[y0:y1], D[y0:y1], r)
        a, b = y - y0, y - y0 + min(strip, H - y)
        out[y:y + (b - a)] = rgba[a:b].round().astype(np.uint8)
        e = err[a:b]
        sq += float((e.astype(np.float64) ** 2).sum())
        hist += np.bincount(np.minimum((e * 10).astype(np.int64).ravel(), 2560), minlength=2561)
    n = hist.sum()
    p999 = float(np.searchsorted(np.cumsum(hist), 0.999 * n) / 10)
    matte.nbad = int(hist[200:].sum())                        # pixels off by more than 20 levels (something changed)
    return out, math.sqrt(sq / n), p999


def on_white(rgba):
    """A cut-out laid on the page's white (videos)."""
    a = rgba[..., 3:4].astype(np.float32) / 255
    return (rgba[..., :3] * a + 255 * (1 - a)).round().astype(np.uint8)


def save_web(im, name):
    """RGBA master -> site/assets/white/shots/NAME.avif (up to 8,192 px) and sm/NAME.webp (<= 1280 px)."""
    SHOTS.mkdir(parents=True, exist_ok=True)
    (SHOTS / "sm").mkdir(exist_ok=True)
    big = min(1.0, 8192 / max(im.size))
    full = im if big == 1 else im.resize((round(im.width * big), round(im.height * big)), Image.LANCZOS)
    full.save(SHOTS / f"{name}.avif", quality=76, speed=4)
    k = min(1.0, 1280 / max(im.size))
    sm = im if k == 1 else im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    sm.save(SHOTS / "sm" / f"{name}.webp", quality=90, alpha_quality=100, method=6)
    if name == "v3_og":   # the social preview: link previews want an opaque JPEG, so on the page's white
        og = Image.new("RGB", full.size, "white")
        og.paste(full, (0, 0), full)
        og.resize((2400, round(2400 * og.height / og.width)), Image.LANCZOS).save(SHOTS / "v3_og.jpg", quality=92)


# ---------------------------------------------------------------- stills
def spec(name):
    """The original framing, at the highest density the renderer allows."""
    x, y, z, w, h, alt = HQ.FRAMES[name]
    k = max(1.0, (ZOOM_ALT if alt else ZOOM_PLAIN) / z)
    k = min(k, MAX_SIDE / max(w, h), math.sqrt(MAX_PX / (w * h)))
    return x, y, z * k, round(w * k), round(h * k), alt


def _finish_shot(n, wp, dp, zoom):
    rgba, rms, p999 = matte(wp, dp, zoom=zoom)
    im = Image.fromarray(rgba, "RGBA")
    MASTERS.mkdir(parents=True, exist_ok=True)
    im.save(MASTERS / f"{n}.png", compress_level=2)
    save_web(im, n)
    os.unlink(wp)
    os.unlink(dp)
    return n, im.size, rms, p999


def shots(names=None, workers=3):
    names = names or list(HQ.FRAMES)
    RAW.mkdir(parents=True, exist_ok=True)
    print(f"frozen: {freeze(True)} entities", flush=True)
    jobs = []
    with ProcessPoolExecutor(workers) as pool:
        try:
            for n in names:
                sp = spec(n)
                rect = rect_of(*sp)
                t = time.time()
                t0 = f.lua("return game.tick")["res"]
                wp = RAW / f"{n}.white.png"
                shutil.move(render_big(f"m_white_{n}", *sp), wp)
                floor("lab-dark-1", [rect], quiet=True)
                if n in ANIMATED:                           # a whole number of every animation's loop later
                    f.run_ticks(CYCLE - (f.lua("return game.tick")["res"] - t0))
                dp = RAW / f"{n}.dark.png"
                shutil.move(render_big(f"m_dark_{n}", *sp), dp)
                floor("lab-white", [rect], quiet=True)
                print(f"  {n}: {sp[3]}x{sp[4]} at zoom {sp[2]:.2f} ({time.time() - t:.0f}s)", flush=True)
                jobs.append(pool.submit(_finish_shot, n, str(wp), str(dp), sp[2]))
        finally:
            freeze(False)
        report = {}
        for j in jobs:
            n, size, rms, p999 = j.result()
            report[n] = {"size": size, "rms": round(rms, 3), "p99.9": round(p999, 2)}
            print(f"{n}: {size[0]}x{size[1]}, matte error rms {rms:.2f}, 99.9% {p999:.1f} levels", flush=True)
    return report


# ---------------------------------------------------------------- video frames
def pair_frames(shots_, rect, tag="pf", tries=3, limit=8.0):
    """Video frames: each shot rendered over white, then over dark one tick later (only `rect` changes floor), cut out
    without shadows and laid on white. If the world changed in that tick (the matte check fails), the pair is taken
    again a tick later. Returns a list of RGB arrays."""
    from capture import multi
    best = None
    for _ in range(tries):
        wp = multi([(f"{tag}w{i}", *s) for i, s in enumerate(shots_)])
        tmp = [Path(str(p) + ".w.png") for p in wp]
        for p, q in zip(wp, tmp):
            shutil.move(p, q)
        floor("lab-dark-1", [rect], quiet=True)
        dp = multi([(f"{tag}d{i}", *s) for i, s in enumerate(shots_)])
        floor("lab-white", [rect], quiet=True)
        res, matte_bad = [], []
        for w, d, s_ in zip(tmp, dp, shots_):
            res.append(matte(w, d, zoom=s_[2]))
            matte_bad.append(matte.nbad)
        for p in tmp + list(dp):
            os.unlink(p)
        worst = max(r[2] for r in res)
        bad = sum(matte_bad)
        if best is None or (bad, worst) < best[0]:
            best = ((bad, worst), [on_white(r[0]) for r in res])
        if worst <= limit and bad <= 40:                     # a letter changing in that tick leaves a few hundred
            break
        f.run_ticks(1)
    return best[1]


# ---------------------------------------------------------------- the map, cut out
def _occupied():
    occ = set(map(tuple, HQ.occupancy()))     # 8 x 8-tile cells (from X0, Y0) with an entity, plus a margin
    return {(r, c) for r in range(MROWS) for c in range(MCOLS)
            if any((8 * c + i, 8 * r + j) in occ for i in range(8) for j in range(8))}


def _finish_map(r, c, wp, dp):
    rgba, rms, p999 = matte(wp, dp, zoom=MZ)
    Image.fromarray(rgba, "RGBA").save(RAW / "map" / f"r{r}_c{c}.png", compress_level=1)
    os.unlink(wp)
    os.unlink(dp)
    return r, c, rms, p999


def map_capture(workers=4):
    """The map at 64 px per tile: 64 x 64-tile shots, both floors one row at a time (only that row changes floor)."""
    (RAW / "map").mkdir(parents=True, exist_ok=True)
    cells = _occupied()
    print(f"map: {len(cells)} of {MROWS * MCOLS} shots have something in them", flush=True)
    print(f"frozen: {freeze(True)} entities", flush=True)
    worst, jobs = 0.0, []
    with ProcessPoolExecutor(workers) as pool:
        try:
            for r in range(MROWS):
                row = [c for c in range(MCOLS) if (r, c) in cells and not (RAW / "map" / f"r{r}_c{c}.png").exists()]
                if not row:
                    continue
                t = time.time()
                rect = (MX0 - 2, MY0 + MT * r - 2, MX0 + MCOLS * MT + 2, MY0 + MT * (r + 1) + 2)
                pos = lambda c: (MX0 + MT * (c + .5), MY0 + MT * (r + .5), MZ, MPX, MPX, True)
                for c in row:
                    shutil.move(render(f"mm_w", *pos(c)), RAW / "map" / f"w_r{r}_c{c}.png")
                floor("lab-dark-1", [rect], quiet=True)
                for c in row:
                    shutil.move(render(f"mm_d", *pos(c)), RAW / "map" / f"d_r{r}_c{c}.png")
                floor("lab-white", [rect], quiet=True)
                for c in row:
                    jobs.append(pool.submit(_finish_map, r, c, str(RAW / "map" / f"w_r{r}_c{c}.png"), str(RAW / "map" / f"d_r{r}_c{c}.png")))
                print(f"  map row {r}: {len(row)} shots ({time.time() - t:.0f}s)", flush=True)
        finally:
            freeze(False)
        for j in jobs:
            r, c, rms, p999 = j.result()
            worst = max(worst, p999)
    print(f"map matte: worst 99.9% error {worst:.1f} levels", flush=True)


def _tile_shot(r, c):
    """One map shot -> its pyramid tiles at levels TOP .. TOP-4; returns the tiles written and its TOP-4 image."""
    shot = Image.open(RAW / "map" / f"r{r}_c{c}.png")
    per, written = MPX // TILE, []
    for lv in range(5):
        n = per >> lv
        im = shot if lv == 0 else shot.resize((MPX >> lv, MPX >> lv), Image.LANCZOS)
        for j in range(n):
            for i in range(n):
                t = im.crop((i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE))
                if t.getextrema()[3][1] == 0:
                    continue
                z, tx, ty = TOP - lv, c * n + i, r * n + j
                (MAP / str(z)).mkdir(parents=True, exist_ok=True)
                t.save(MAP / str(z) / f"{tx}_{ty}.webp", quality=88, alpha_quality=95, method=4)
                written.append((z, f"{tx}_{ty}"))
        if lv == 4:
            small = im.tobytes()
    return r, c, written, small


def map_tiles(workers=6):
    if MAP.exists():
        shutil.rmtree(MAP)
    MAP.mkdir(parents=True)
    present = {z: [] for z in range(TOP + 1)}
    mosaic = Image.new("RGBA", (MCOLS * TILE, MROWS * TILE), (0, 0, 0, 0))
    cells = [(r, c) for r in range(MROWS) for c in range(MCOLS) if (RAW / "map" / f"r{r}_c{c}.png").exists()]
    with ProcessPoolExecutor(workers) as pool:
        for r, c, written, small in pool.map(_tile_shot, *zip(*cells)):
            for z, k in written:
                present[z].append(k)
            mosaic.paste(Image.frombytes("RGBA", (TILE, TILE), small), (c * TILE, r * TILE))
    lv, im = TOP - 4, mosaic
    while lv > 0:
        lv -= 1
        im = im.resize((max(1, im.width // 2), max(1, im.height // 2)), Image.LANCZOS)
        for j in range(math.ceil(im.height / TILE)):
            for i in range(math.ceil(im.width / TILE)):
                t = im.crop((i * TILE, j * TILE, min(im.width, (i + 1) * TILE), min(im.height, (j + 1) * TILE)))
                if t.getextrema()[3][1] == 0:
                    continue
                (MAP / str(lv)).mkdir(parents=True, exist_ok=True)
                t.save(MAP / str(lv) / f"{i}_{j}.webp", quality=88, alpha_quality=95, method=4)
                present[lv].append(f"{i}_{j}")
    meta = {"x0": MX0, "y0": MY0, "w": MCOLS * MT, "h": MROWS * MT, "tile": TILE, "top": TOP, "pxPerTileTop": MPX // MT,
            "sparse": {str(k): sorted(v) for k, v in present.items()}, "alpha": True}
    json.dump(meta, open(MAP / "meta.json", "w"), separators=(",", ":"))
    total = sum(p.stat().st_size for p in MAP.rglob("*.webp"))
    print(f"pyramid: {sum(len(v) for v in present.values())} tiles, {total / 1e6:.0f} MB", flush=True)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "shots"
    if cmd == "shots":
        print(json.dumps(shots(sys.argv[2:] or None), indent=1))
    elif cmd == "map":
        map_capture()
        map_tiles()
    elif cmd == "tiles":
        map_tiles()
    elif cmd == "test":       # the shadow removal on one already-rendered pair: test WHITE DARK OUT
        rgba, rms, p999 = matte(sys.argv[2], sys.argv[3], zoom=float(sys.argv[5]) if len(sys.argv) > 5 else 2.0)
        Image.fromarray(rgba, "RGBA").save(sys.argv[4])
        print(f"rms {rms:.2f}, 99.9% {p999:.1f}")
