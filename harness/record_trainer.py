"""The in-game trainer learning from scratch, cut out without shadows and laid on white (needs a connected player: their client renders it).

  .venv/bin/python harness/record_trainer.py [STEPS]     # default 4,550 SGD steps -> trainer_learning(.sm/.panel).mp4

Loads the initial weights (INIT), switches TRAIN on, and grabs the display (target word, the model's prediction for
each next letter, the lamps) every 14 steps: 63 ticks per step, so a frame every 882 ticks, 12 frames per second.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "harness"))
from capture import FRAMES, VIDEO, f, multi  # noqa: E402

PERIOD, EVERY = 63, 14
SHOT = (-279.0, 631.5, 4.0, 2688, 800, False)    # both display rows and the lamps, 21 x 6.25 tiles at 128 px per tile
RECT = (-292, 626, -266, 638)                    # the tiles it shows: only these change floor for the dark render
K = 4 / 3                                        # the panel crop below was measured at 96 px per tile


def const(eid, on):
    r = f.lua(f"storage.fg_trainer[{eid}].get_or_create_control_behavior().enabled = {str(on).lower()}; return true")
    if not r.get("ok"):
        raise RuntimeError(r)


def main(steps=4550):
    shutil.rmtree(FRAMES / "trainer", ignore_errors=True)
    (FRAMES / "trainer").mkdir(parents=True)
    f.lua("game.tick_paused = true; return true")
    const(1, False)                    # TRAIN off
    const(0, True)                     # INIT: load the starting weights
    f.run_ticks(20)
    const(0, False)
    f.run_ticks(5)
    const(1, True)                     # TRAIN on
    f.lua("game.speed = 64; return true")   # as fast as the simulation goes between frames
    f.run_ticks(PERIOD // 2)                 # frames mid-step: the display updates at the step's start
    t0, k = time.time(), 0
    for done in range(0, steps + 1, EVERY):
        from matte_capture import pair_frames
        from PIL import Image
        Image.fromarray(pair_frames([SHOT], RECT, tag="trn")[0]).save(FRAMES / "trainer" / f"{k:05d}.png")
        k += 1
        f.run_ticks(EVERY * PERIOD - 2)          # the white and dark renders take a tick each
        if k % 25 == 0:
            print(f"  step {done} ({time.time() - t0:.0f}s)", flush=True)
    const(1, False)
    f.lua("game.speed = 1; game.tick_paused = false; return true")
    src = str(FRAMES / "trainer" / "%05d.png")
    # the panel copy: the two display rows over the lamps (cropped from the same frames)
    c = lambda *v: ":".join(str(round(x * K)) for x in v)
    panel = (f"split=2[a][b];[a]crop={c(826, 336, 115, 36)}[p];[b]crop={c(826, 149, 1075, 420)}[l];[p][l]vstack,")
    for out, w, pre in (("trainer_learning", 1600, ""), ("trainer_learning.sm", 960, ""), ("trainer_learning.panel", 640, panel)):
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "12", "-i", src, "-vf",
                        f"{pre}scale={w}:-2:flags=lanczos,tpad=stop_mode=clone:stop_duration=2,format=yuv420p", "-c:v", "libx264",
                        "-crf", "18", "-preset", "slow", "-movflags", "+faststart", str(VIDEO / f"{out}.mp4")], check=True)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-sseof", "-0.2", "-i", str(VIDEO / f"{out}.mp4"), "-frames:v", "1",
                        "-q:v", "2", str(VIDEO / f"{out}.jpg")], check=True)
        print(f"{out}.mp4", flush=True)


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 4550)
