"""Cut-out captures for the write-up: every still and the map, with a true alpha channel (needs a connected player).

The base game has two flat floor tiles, lab-white (255) and lab-dark-1 (27). Each picture is rendered twice, once
over each floor, with nothing else changing in between (game paused, every entity frozen). Where the two renders
agree, the pixel is opaque; how much a pixel follows the floor gives its transparency, and the colour follows:

    alpha = 1 - (white - dark) / (255 - 27)        colour = (white + dark - (1 - alpha)(255 + 27)) / (2 alpha)

Laying the result back over each floor must give both renders again: the error of that is printed for every picture,
so a bad matte (an effect that doesn't blend normally) shows up as a number. The world keeps a white floor afterwards,
so the videos (which can't be transparent on the web) are recorded on white.

  .venv/bin/python harness/matte_capture.py floor white|dark   # lay the floor under every captured area
  .venv/bin/python harness/matte_capture.py proof              # one toy circuit, with the matte error
  .venv/bin/python harness/matte_capture.py shots [NAME...]    # every still -> site/assets/white/shots/NAME.avif (+ sm/)
  .venv/bin/python harness/matte_capture.py map                # the map pyramid, transparent

The original floors are in the save backup_before_white_floor.zip.
"""
from __future__ import annotations

import json
import math
import shutil
import sys
import time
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
MASTERS = ROOT / "captures" / "masters"          # lossless RGBA masters (not served)
RAW = Path("/tmp/fgpt_matte")
BW, BD = 255.0, 27.0                              # lab-white, lab-dark-1
# every area a picture is taken of: the map rectangle (which holds all the builds) and the toy circuits
REGIONS = [(HQ.X0, HQ.Y0, HQ.X0 + HQ.COLS * HQ.SHOT_T, HQ.Y0 + HQ.ROWS * HQ.SHOT_T), (688, -24, 784, 24)]


# ---------------------------------------------------------------- the world
def floor(tile, regions=REGIONS, rows=48):
    """Lay one tile under the given rectangles (in strips, to keep each command short)."""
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
    print(f"floor: {tile} ({time.time() - t:.0f}s)", flush=True)


def freeze(on=True):
    """Pause the game and stop the moving machines (belts, arms, drills, furnaces), so the two renders differ only in
    the floor. Circuit entities stay on: in a paused game they hold their values, and switched off they'd go blank."""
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


def render(name, x, y, z, w, h, alt, timeout=900):
    """One screenshot by the connected player's client; returns the PNG path once it is fully written."""
    out = CLIENT_SCRIPT_OUTPUT / "fgpt" / f"{name}.png"
    if out.exists():
        out.unlink()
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


# ---------------------------------------------------------------- the matte
def matte(white_png, dark_png):
    """Two renders -> (RGBA uint8 image, matte error in 8-bit levels: RMS and 99.9th percentile)."""
    W = np.asarray(Image.open(white_png).convert("RGB"), dtype=np.float32)
    D = np.asarray(Image.open(dark_png).convert("RGB"), dtype=np.float32)
    a = 1.0 - (W - D).mean(axis=2, keepdims=True) / (BW - BD)
    a = np.clip(a, 0.0, 1.0)
    safe = np.maximum(a, 1e-3)
    F = (W + D - (1.0 - a) * (BW + BD)) / (2.0 * safe)
    F = np.where(a > 1e-3, np.clip(F, 0, 255), 0)
    # check: the cut-out laid back over each floor must give both renders
    ew, ed = a * F + (1 - a) * BW - W, a * F + (1 - a) * BD - D
    err = np.abs(np.concatenate([ew, ed], axis=2)).max(axis=2)
    rgba = np.concatenate([F, a * 255.0], axis=2).round().astype(np.uint8)
    return Image.fromarray(rgba, "RGBA"), float(np.sqrt((err ** 2).mean())), float(np.percentile(err, 99.9))


def save_web(im, name):
    """RGBA master -> site/assets/white/shots/NAME.avif (full size; AVIF keeps alpha at ~half WebP's bytes) and
    sm/NAME.webp (<= 1280 px, for phones and the first frame while the full one loads)."""
    SHOTS.mkdir(parents=True, exist_ok=True)
    (SHOTS / "sm").mkdir(exist_ok=True)
    big = min(1.0, 5120 / max(im.size))      # the page never draws a shot wider than ~2,000 device px; the map has the rest
    full = im if big == 1 else im.resize((round(im.width * big), round(im.height * big)), Image.LANCZOS)
    full.save(SHOTS / f"{name}.avif", quality=68, speed=5)
    k = min(1.0, 1280 / max(im.size))
    sm = im if k == 1 else im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    sm.save(SHOTS / "sm" / f"{name}.webp", quality=86, alpha_quality=100, method=6)
    if name == "v3_og":   # the social preview: link previews want an opaque JPEG, so on the page's white
        og = Image.new("RGB", im.size, "white")
        og.paste(im, (0, 0), im)
        og.save(SHOTS / "v3_og.jpg", quality=90)


def shots(names=None, tag=""):
    names = names or list(HQ.FRAMES)
    specs = {n: HQ.hq(n) for n in names}
    for d in ("white", "dark"):
        (RAW / d).mkdir(parents=True, exist_ok=True)
    print(f"frozen: {freeze(True)} entities", flush=True)
    try:
        for tile, d in (("lab-white", "white"), ("lab-dark-1", "dark")):
            if any(not (RAW / d / f"{n}.png").exists() for n in names):
                floor(tile)
            for n in names:
                dst = RAW / d / f"{n}.png"
                if dst.exists():
                    continue
                t = time.time()
                p = render(f"m_{d}_{n}", *specs[n])
                shutil.move(p, dst)
                print(f"  {d} {n}: {specs[n][3]}x{specs[n][4]} at zoom {specs[n][2]:.2f} ({time.time() - t:.0f}s)", flush=True)
        floor("lab-white")
    finally:
        freeze(False)
    MASTERS.mkdir(parents=True, exist_ok=True)
    report = {}
    for n in names:
        im, rms, p999 = matte(RAW / "white" / f"{n}.png", RAW / "dark" / f"{n}.png")
        im.save(MASTERS / f"{n}{tag}.png", optimize=False, compress_level=3)
        if not tag:
            save_web(im, n)
        report[n] = {"rms": round(rms, 3), "p99.9": round(p999, 2), "size": im.size}
        print(f"{n}: matte error rms {rms:.2f}, 99.9% {p999:.1f} levels", flush=True)
    return report


def shots_aligned(names, cycle=960):
    """For scenes with tick-driven animation (belts): each pair rendered exactly `cycle` ticks apart (a whole number of
    every animation's loop), so the two renders differ only in the floor."""
    for d in ("white", "dark"):
        (RAW / d).mkdir(parents=True, exist_ok=True)
    print(f"frozen: {freeze(True)} entities", flush=True)
    try:
        for n in names:
            spec = HQ.hq(n)
            floor("lab-white")
            t0 = f.lua("return game.tick")["res"]
            shutil.move(render(f"m_white_{n}", *spec), RAW / "white" / f"{n}.png")
            floor("lab-dark-1")
            t1 = f.lua("return game.tick")["res"]
            f.run_ticks(cycle - (t1 - t0))          # white was taken at t0 + 1; this puts dark at t0 + 1 + cycle
            shutil.move(render(f"m_dark_{n}", *spec), RAW / "dark" / f"{n}.png")
            print(f"  {n}: pair {cycle} ticks apart", flush=True)
        floor("lab-white")
    finally:
        freeze(False)
    report = {}
    for n in names:
        im, rms, p999 = matte(RAW / "white" / f"{n}.png", RAW / "dark" / f"{n}.png")
        im.save(MASTERS / f"{n}.png", compress_level=3)
        save_web(im, n)
        report[n] = {"rms": round(rms, 3), "p99.9": round(p999, 2)}
        print(f"{n}: matte error rms {rms:.2f}, 99.9% {p999:.1f} levels", flush=True)
    return report


# ---------------------------------------------------------------- the map, cut out
def map_capture():
    """Every map shot (hq_capture's grid: 128 x 128 tiles at zoom 1) over both floors, then the matte."""
    for d in ("white", "dark"):
        (RAW / "map" / d).mkdir(parents=True, exist_ok=True)
    cells = [(r, c) for r in range(HQ.ROWS) for c in range(HQ.COLS)]
    print(f"frozen: {freeze(True)} entities", flush=True)
    try:
        for tile, d in (("lab-white", "white"), ("lab-dark-1", "dark")):
            todo = [rc for rc in cells if not (RAW / "map" / d / f"r{rc[0]}_c{rc[1]}.png").exists()]
            if not todo:
                continue
            floor(tile)
            for r, c in todo:
                t = time.time()
                p = render(f"mm_{d}", HQ.X0 + HQ.SHOT_T * (c + .5), HQ.Y0 + HQ.SHOT_T * (r + .5), 1.0, 4096, 4096, True)
                shutil.move(p, RAW / "map" / d / f"r{r}_c{c}.png")
                print(f"  map {d} r{r} c{c} ({time.time() - t:.0f}s)", flush=True)
        floor("lab-white")
    finally:
        freeze(False)
    worst = 0.0
    (RAW / "map" / "rgba").mkdir(exist_ok=True)
    for r, c in cells:
        dst = RAW / "map" / "rgba" / f"r{r}_c{c}.png"
        if dst.exists():
            continue
        im, rms, p999 = matte(RAW / "map" / "white" / f"r{r}_c{c}.png", RAW / "map" / "dark" / f"r{r}_c{c}.png")
        im.save(dst, compress_level=1)
        worst = max(worst, p999)
        print(f"  matte r{r} c{c}: rms {rms:.2f}, 99.9% {p999:.1f}", flush=True)
    json.dump(sorted(HQ.occupancy()), open(RAW / "map" / "occ.json", "w"))
    print(f"map matte: worst 99.9% error {worst:.1f} levels", flush=True)


def map_tiles():
    """The cut-out map shots -> the deep-zoom pyramid (site/assets/white/map), WebP with alpha; same layout as before."""
    MAP = ROOT / "site" / "assets" / "white" / "map"
    if MAP.exists():
        shutil.rmtree(MAP)
    TILE, TOP, per = HQ.TILE, HQ.TOP, 4096 // HQ.TILE
    occ = {tuple(t) for t in json.load(open(RAW / "map" / "occ.json"))}
    present = {z: [] for z in range(TOP + 1)}    # every level lists its tiles: empty ones have no file
    mosaic = Image.new("RGBA", (HQ.COLS * TILE, HQ.ROWS * TILE), (0, 0, 0, 0))

    def save(im, z, x, y):
        if im.getextrema()[3][1] == 0:          # nothing there: skip the file (the viewer treats it as empty)
            return False
        d = MAP / str(z)
        d.mkdir(parents=True, exist_ok=True)
        im.save(d / f"{x}_{y}.webp", quality=85, alpha_quality=90, method=4)
        return True

    for r in range(HQ.ROWS):
        for c in range(HQ.COLS):
            shot = Image.open(RAW / "map" / "rgba" / f"r{r}_c{c}.png")
            for lv in range(0, 5):
                n = per >> lv
                im = shot if lv == 0 else shot.resize((4096 >> lv, 4096 >> lv), Image.LANCZOS)
                for j in range(n):
                    for i in range(n):
                        tx, ty = c * n + i, r * n + j
                        if lv <= 1:
                            s = 1 << lv
                            if not any((tx * s + a, ty * s + b) in occ for a in range(s) for b in range(s)):
                                continue
                        if save(im.crop((i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)), TOP - lv, tx, ty):
                            present[TOP - lv].append(f"{tx}_{ty}")
                if lv == 4:
                    mosaic.paste(im, (c * TILE, r * TILE))
            print(f"tiles r{r} c{c}", flush=True)
    lv, im = TOP - 4, mosaic
    while lv > 0:
        lv -= 1
        im = im.resize((max(1, im.width // 2), max(1, im.height // 2)), Image.LANCZOS)
        for j in range(math.ceil(im.height / TILE)):
            for i in range(math.ceil(im.width / TILE)):
                if save(im.crop((i * TILE, j * TILE, min(im.width, (i + 1) * TILE), min(im.height, (j + 1) * TILE))), lv, i, j):
                    present[lv].append(f"{i}_{j}")
    meta = {"x0": HQ.X0, "y0": HQ.Y0, "w": HQ.COLS * HQ.SHOT_T, "h": HQ.ROWS * HQ.SHOT_T, "tile": TILE, "top": TOP,
            "pxPerTileTop": 32, "sparse": {str(k): v for k, v in present.items()}, "alpha": True}
    json.dump(meta, open(MAP / "meta.json", "w"))
    total = sum(p.stat().st_size for p in MAP.rglob("*.webp"))
    print(f"pyramid: {sum(1 for _ in MAP.rglob('*.webp'))} tiles, {total / 1e6:.0f} MB")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "shots"
    if cmd == "floor":
        floor({"white": "lab-white", "dark": "lab-dark-1"}[sys.argv[2]])
    elif cmd == "proof":
        print(json.dumps(shots(["toy_dot"], tag="_proof"), indent=1))
    elif cmd == "shots":
        print(json.dumps(shots(sys.argv[2:] or None), indent=1))
    elif cmd == "aligned":
        print(json.dumps(shots_aligned(sys.argv[2:]), indent=1))
    elif cmd == "web":        # re-export the web copies from the masters
        for n in sys.argv[2:] or list(HQ.FRAMES):
            if (MASTERS / f"{n}.png").exists():
                save_web(Image.open(MASTERS / f"{n}.png"), n)
                print(n, flush=True)
    elif cmd == "map":
        map_capture()
        map_tiles()
    elif cmd == "tiles":
        map_tiles()
