"""The v3 fly-over video (needs a connected player: their client renders the frames).

  .venv/bin/python harness/flyover.py          # frames -> site/frames/flyover/, then site/assets/white/video/flyover_v3.mp4

From the keyboard, across all 8 layers to the output head, then out to the whole build, where it holds.
Camera keyframes are in world tiles: (time s, centre x, centre y, visible width in tiles).
"""
from __future__ import annotations

import math
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "harness"))
from capture import FRAMES, VIDEO, multi  # noqa: E402

W, H, FPS = 1920, 1080, 30
KEYS = [
    (0.0, -866, 778, 60),       # the keyboard and controller
    (1.5, -846, 800, 110),      # pull back
    (11.5, 497, 800, 110),      # across embeddings and all 8 layers to the head, along the top rows
    (13.0, 470, 830, 170),
    (15.0, -184, 965, 1500),    # out to the whole build
    (17.0, -184, 965, 1500),    # hold
]
BATCH = 6


def ease(t):
    return t * t * (3 - 2 * t)


def camera(t):
    for (t0, x0, y0, w0), (t1, x1, y1, w1) in zip(KEYS, KEYS[1:]):
        if t <= t1:
            u = (t - t0) / (t1 - t0) if t1 > t0 else 1.0
            # steady pan across the layers; eased zooms elsewhere
            e = u if (t0, t1) == (1.5, 11.5) else ease(u)
            return x0 + (x1 - x0) * e, y0 + (y1 - y0) * e, math.exp(math.log(w0) + (math.log(w1) - math.log(w0)) * e)
    return KEYS[-1][1:]


def main():
    out = FRAMES / "flyover"
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    n = int(KEYS[-1][0] * FPS)
    for b in range(0, n, BATCH):
        idx = list(range(b, min(n, b + BATCH)))
        shots = []
        for i in idx:
            x, y, w = camera(i / FPS)
            shots.append((f"fly_{i}", round(x, 3), round(y, 3), round(W / (32 * w), 5), W, H, False))
        for i, p in zip(idx, multi(shots, timeout=120)):
            shutil.move(p, out / f"{i:05d}.png")
        print(f"frames {b}..{idx[-1]} of {n}", flush=True)
    dst = VIDEO / "flyover_v3.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(out / "%05d.png"),
                    "-vf", "scale=1600:-2:flags=lanczos", "-c:v", "libx264", "-preset", "slower", "-crf", "26", "-tune",
                    "animation", "-pix_fmt", "yuv420p", "-movflags", "+faststart",   # rendered at 1920, ~20 MB
                    str(dst)], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(dst), "-vf", "scale=960:-2", "-c:v", "libx264",
                    "-preset", "slow", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
                    str(VIDEO / "flyover_v3.sm.mp4")], check=True)
    # poster: the last frame (the whole build)
    from PIL import Image
    Image.open(out / f"{n - 1:05d}.png").convert("RGB").save(VIDEO / "flyover_v3.jpg", quality=85, optimize=True, progressive=True)
    print("wrote", dst, dst.stat().st_size / 1e6, "MB")


if __name__ == "__main__":
    main()
