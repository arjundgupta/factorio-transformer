"""The GPT as the game shows it, on its own floor: the zoomable map under Run it's live view
(needs a connected player: their client renders the screenshots).

  .venv/bin/python harness/game_map.py           # shots -> /tmp/fgpt_game/, then site/assets/game_map/ (tile pyramid)
  .venv/bin/python harness/game_map.py tiles     # rebuild the pyramid from the shots already taken

Run on the save with the original refined-concrete floor (backup_before_white_floor, loaded as photo_floor), not the
white-floored main save. Same framing as the landing picture (frame 120 of harness/flyover.py): no entity-info icons,
daylight. 4 rows x 12 shots of 128 x 128 tiles at zoom 2 (64 px per tile: the sprites' full detail) cover v3
(x -895..527, y 765..1165).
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
from hq_capture import render, SHOT_T  # noqa: E402
from capture import f  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
RAW = Path("/tmp/fgpt_game2")
OUT = ROOT / "site" / "assets" / "game_map"
X0, Y0, COLS, ROWS = -954, 706, 12, 4      # the hq map's grid (x -954, y -62 + 6 x 128), rows 6..9
TILE, TOP, PX, ZOOM = 256, 9, 8192, 2.0   # level 9 = 64 px per tile; each level halves


def capture():
    RAW.mkdir(parents=True, exist_ok=True)
    for _ in range(3600):   # wait (up to an hour) for a player to join: their client renders the shots
        if f.lua("return #game.connected_players")["res"]:
            break
        time.sleep(1)
    else:
        raise SystemExit("no player joined")
    print("player connected", flush=True)
    f.lua("S.always_day = true; S.freeze_daytime = true; game.tick_paused = true; return true")
    try:
        for r in range(ROWS):
            for c in range(COLS):
                dst = RAW / f"r{r}_c{c}.png"
                if dst.exists():
                    continue
                t = time.time()
                p = render(f"game_r{r}_c{c}", X0 + SHOT_T * (c + .5), Y0 + SHOT_T * (r + .5), ZOOM, PX, PX, False)
                shutil.move(p, dst)
                print(f"shot r{r} c{c} ({time.time() - t:.0f}s)", flush=True)
    finally:
        f.lua("game.tick_paused = false; return true")


def save_tile(im, z, x, y):
    d = OUT / str(z)
    d.mkdir(parents=True, exist_ok=True)
    im.save(d / f"{x}_{y}.webp", quality=80, method=4)


def tiles():
    if OUT.exists():
        shutil.rmtree(OUT)
    per = PX // TILE
    mosaic = Image.new("RGB", (COLS * TILE, ROWS * TILE))
    for r in range(ROWS):
        for c in range(COLS):
            shot = Image.open(RAW / f"r{r}_c{c}.png").convert("RGB")
            for lv in range(0, 6):
                n = per >> lv
                im = shot if lv == 0 else shot.resize((PX >> lv, PX >> lv), Image.LANCZOS)
                for j in range(n):
                    for i in range(n):
                        save_tile(im.crop((i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)), TOP - lv, c * n + i, r * n + j)
                if lv == 5:
                    mosaic.paste(im, (c * TILE, r * TILE))
            print(f"tiles r{r} c{c}", flush=True)
    lv, im = TOP - 5, mosaic
    while lv > 0:
        lv -= 1
        im = im.resize((max(1, im.width // 2), max(1, im.height // 2)), Image.LANCZOS)
        for j in range(math.ceil(im.height / TILE)):
            for i in range(math.ceil(im.width / TILE)):
                save_tile(im.crop((i * TILE, j * TILE, min(im.width, (i + 1) * TILE), min(im.height, (j + 1) * TILE))), lv, i, j)
    meta = {"x0": X0, "y0": Y0, "w": COLS * SHOT_T, "h": ROWS * SHOT_T, "tile": TILE, "top": TOP, "pxPerTileTop": 64, "sparse": {}}
    json.dump(meta, open(OUT / "meta.json", "w"))
    total = sum(p.stat().st_size for p in OUT.rglob("*.webp"))
    print(f"pyramid: {sum(1 for _ in OUT.rglob('*.webp'))} tiles, {total / 1e6:.0f} MB")


if __name__ == "__main__":
    if (sys.argv[1:] or ["all"])[0] != "tiles":
        capture()
    tiles()
