"""High-quality images for the write-up (needs a connected player: their client renders the screenshots).

  .venv/bin/python harness/hq_capture.py shots     # re-render every still at its full detail -> site/assets/shots/*.jpg
  .venv/bin/python harness/hq_capture.py map       # the whole world at zoom 1, cut into a deep-zoom tile pyramid
  .venv/bin/python harness/hq_capture.py tiles     # (re)build the pyramid from already-captured map shots

Same framing as before for every still; only the pixel density goes up. Close-ups are rendered at zoom 3
and wide views at twice their old density; the resolution is raised to keep the same area.
"""
from __future__ import annotations

import json
import math
import shutil
import sys
import time
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "harness"))
from capture import f  # noqa: E402  (Factorio("main"))
from fio import CLIENT_SCRIPT_OUTPUT  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
SHOTS = ROOT / "site" / "assets" / "shots"
RAW = Path("/tmp/fgpt_hq")
MAP = ROOT / "site" / "assets" / "map"

# name: (centre x, centre y, zoom, width, height, alt-mode) as originally framed (see site/build_proto.py CAPTURE)
FRAMES = {
    "v3_full": (-184, 965, 0.18, 8192, 2300, False),
    "world_context": (-185, 575, 0.13, 6000, 5000, False),
    "v3_section": (-700, 860, 0.5, 3840, 2160, False),
    "v3_layer0": (-795, 921, 0.44, 2400, 4050, False),
    "v3_neuron": (-874.5, 780.5, 4.0, 1600, 900, True),
    "v3_neurons_block": (-868, 787, 1.6, 1920, 1080, True),
    "v3_embedding": (-884, 787, 2.0, 1600, 900, True),
    "v3_norm": (-879.5, 786.5, 2.0, 1600, 1200, True),     # from the sum of squares down into the bank
    "v3_attention_kv": (-840, 786, 1.4, 1920, 1080, True),
    "v3_softmax": (-769, 798, 1.2, 1920, 1400, True),      # includes the max selectors at the top
    "v3_head": (501.5, 787, 1.6, 1920, 1080, True),
    "v3_detok": (510, 796.5, 2.2, 1600, 2816, True),       # all 8 letter tables and the length table
    "v3_controller": (-886, 797, 2.2, 1126, 2816, True),   # the whole controller column
    "v3_keyboard": (-870, 770, 1.3, 1920, 520, True),
    "v3_power_lanes": (-617, 792, 0.6, 1920, 1080, False),  # where the big poles are densest
    "trainer_full": (-163, 508, 0.24, 2048, 2048, False),
    "trainer_display": (-282, 632, 3.0, 1600, 600, True),
    "v3_og": (-760, 820, 0.5, 1920, 1008, False),          # social preview image
    # small circuits built for the page in the test world, outside the mapped area
    "toy_dot": (706, -7, 3.0, 1152, 672, True),            # the dot product: x red, w green, each x each -> N = 4
    "toy_factory": (755, -1.5, 2.0, 2176, 832, False),     # a small factory: drills, belts, inserters, furnaces, an assembler
    "toy_types": (710.5, 3, 3.0, 2016, 480, True),          # the four combinators chained on red and green wires, a panel, a pole
    "toy_tokens": (707.5, 9.5, 3.0, 1536, 288, True),      # five tokens' signals, one constant combinator each
    "toy_sum": (722.5, -8, 3.0, 672, 576, True),           # two sources on one wire: the wire adds them
    "toy_max": (724, 2.75, 3.0, 960, 528, True),            # a selector set to select max: the argmax
}
MAX_SIDE = 8192


def hq(name):
    """Same area, more pixels. Close-ups go to zoom 3: entity sprites stop at 64 px per tile (zoom 2), but wires
    and the alt-mode signal icons keep getting sharper. Wide views get twice the density. Long side <= MAX_SIDE."""
    x, y, z, w, h, alt = FRAMES[name]
    target = max(z, 3.0) if alt else min(2.0, z * 2)
    k = max(1.0, target / z)
    k = min(k, MAX_SIDE / max(w, h))
    return x, y, z * k, round(w * k), round(h * k), alt


def render(name, x, y, z, w, h, alt, timeout=600):
    out = CLIENT_SCRIPT_OUTPUT / "fgpt" / f"{name}.png"
    if out.exists():
        out.unlink()
    r = f.screenshot(x, y, zoom=z, width=w, height=h, alt_mode=alt, name=f"{name}.png")
    if not r.get("ok"):
        raise RuntimeError(r)
    p = Path(r["res"]["path"])
    last = -1
    for _ in range(timeout * 5):            # wait until the file stops growing
        s = p.stat().st_size
        if s == last and s > 0:
            break
        last = s
        time.sleep(0.2)
    return p


def shots(names=None):
    SHOTS.mkdir(parents=True, exist_ok=True)
    for name in names or FRAMES:
        x, y, z, w, h, alt = hq(name)
        t = time.time()
        p = render(f"hq_{name}", x, y, z, w, h, alt)
        im = Image.open(p).convert("RGB")
        im.save(SHOTS / f"{name}.jpg", quality=90, subsampling=0, optimize=True, progressive=True)
        p.unlink()
        print(f"{name}: {w}x{h} at zoom {z:.2f} ({time.time() - t:.0f}s, {(SHOTS / f'{name}.jpg').stat().st_size / 1e6:.1f} MB)", flush=True)


# ---------------------------------------------------------------- deep-zoom map of the whole world
# World rectangle in tiles, padded around every entity (x -895..523, y -9..1162) and rounded to whole map shots.
SHOT_T = 128                       # tiles per map shot side (4096 px at zoom 1)
X0, Y0, COLS, ROWS = -954, -62, 12, 10
TILE = 256                         # px per pyramid tile
TOP = 8                            # level 8 = 32 px per game tile (zoom 1); each level halves


def occupancy():
    """Set of (tx, ty) top-level tiles (8x8 game tiles each) that contain an entity, plus a 1-tile margin."""
    r = f.lua(f"""
      local seen, out = {{}}, {{}}
      for _, e in pairs(S.find_entities_filtered{{force='player'}}) do
        if e.type ~= 'character' then
          local k = math.floor((e.position.x - ({X0})) / 8) .. ',' .. math.floor((e.position.y - ({Y0})) / 8)
          if not seen[k] then seen[k] = true; out[#out + 1] = k end
        end
      end
      return out
    """)
    occ = set()
    for k in r["res"]:
        tx, ty = map(int, k.split(","))
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                occ.add((tx + dx, ty + dy))
    return occ


def map_capture():
    (RAW / "map").mkdir(parents=True, exist_ok=True)
    for r in range(ROWS):
        for c in range(COLS):
            dst = RAW / "map" / f"r{r}_c{c}.png"
            if dst.exists():
                continue
            t = time.time()
            p = render(f"map_r{r}_c{c}", X0 + SHOT_T * (c + .5), Y0 + SHOT_T * (r + .5), 1.0, 4096, 4096, True)
            shutil.move(p, dst)
            print(f"map r{r} c{c} ({time.time() - t:.0f}s)", flush=True)
    json.dump(sorted(occupancy()), open(RAW / "map" / "occ.json", "w"))


def save_tile(im, z, x, y):
    d = MAP / str(z)
    d.mkdir(parents=True, exist_ok=True)
    im.save(d / f"{x}_{y}.webp", quality=82, method=4)


def tiles():
    if MAP.exists():
        shutil.rmtree(MAP)
    occ = {tuple(t) for t in json.load(open(RAW / "map" / "occ.json"))}
    present = {TOP: [], TOP - 1: []}
    per = 4096 // TILE                                   # 16 top-level tiles per shot side
    mosaic = Image.new("RGB", (COLS * TILE, ROWS * TILE))  # level TOP-4: one tile per shot
    for r in range(ROWS):
        for c in range(COLS):
            shot = Image.open(RAW / "map" / f"r{r}_c{c}.png").convert("RGB")
            for lv in range(0, 5):                       # levels TOP .. TOP-4 from this shot
                n = per >> lv
                im = shot if lv == 0 else shot.resize((4096 >> lv, 4096 >> lv), Image.LANCZOS)
                for j in range(n):
                    for i in range(n):
                        tx, ty = c * n + i, r * n + j
                        if lv <= 1:                      # deepest two levels: only where there is something to see
                            s = 1 << lv
                            if not any((tx * s + a, ty * s + b) in occ for a in range(s) for b in range(s)):
                                continue
                            present[TOP - lv].append(f"{tx}_{ty}")
                        save_tile(im.crop((i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)), TOP - lv, tx, ty)
                if lv == 4:
                    mosaic.paste(im, (c * TILE, r * TILE))
            print(f"tiles r{r} c{c}", flush=True)
    lv, im = TOP - 4, mosaic
    while lv > 0:
        lv -= 1
        im = im.resize((max(1, im.width // 2), max(1, im.height // 2)), Image.LANCZOS)
        for j in range(math.ceil(im.height / TILE)):
            for i in range(math.ceil(im.width / TILE)):
                save_tile(im.crop((i * TILE, j * TILE, min(im.width, (i + 1) * TILE), min(im.height, (j + 1) * TILE))), lv, i, j)
    meta = {"x0": X0, "y0": Y0, "w": COLS * SHOT_T, "h": ROWS * SHOT_T, "tile": TILE, "top": TOP,
            "pxPerTileTop": 32, "sparse": {str(k): v for k, v in present.items()}}
    json.dump(meta, open(MAP / "meta.json", "w"))
    total = sum(p.stat().st_size for p in MAP.rglob("*.webp"))
    print(f"pyramid: {sum(1 for _ in MAP.rglob('*.webp'))} tiles, {total / 1e6:.0f} MB")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "shots"
    if cmd == "shots":
        shots(sys.argv[2:] or None)
    elif cmd == "map":
        map_capture()
        tiles()
    elif cmd == "tiles":
        tiles()
    elif cmd == "plan":
        for n in FRAMES:
            print(n, FRAMES[n][2:5], "->", tuple(round(v, 2) for v in hq(n)[2:5]))
