"""The fly-over video, cut out without shadows and laid on white (needs a connected player: their client renders the
frames).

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

W, H, FPS = 2560, 1440, 30        # rendered size; the video is OW x OH
OW, OH = 1920, 1080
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


def _composite(i, wp, dp, z):
    """One frame: the two renders -> cut out without shadows, on white, downsampled to the video size."""
    from PIL import Image
    from matte_capture import matte, on_white
    rgba, rms, p999 = matte(wp, dp, zoom=z)
    Image.fromarray(on_white(rgba)).resize((OW, OH), Image.LANCZOS).save(FRAMES / "flyover" / f"{i:05d}.png")
    Path(wp).unlink()
    Path(dp).unlink()
    return p999


def main():
    """Every frame over the white floor, then (one floor swap) every frame over the dark floor: the build is static
    and the game paused, so each pair differs only in the floor. Rendered at 2560 x 1440, the video is 1920 x 1080."""
    from concurrent.futures import ProcessPoolExecutor
    from matte_capture import floor, freeze
    out, raw = FRAMES / "flyover", FRAMES / "flyover_raw"
    for d in (out, raw):
        shutil.rmtree(d, ignore_errors=True)
        d.mkdir(parents=True)
    n = int(KEYS[-1][0] * FPS)
    cams = []
    for i in range(n):
        x, y, w = camera(i / FPS)
        cams.append((round(x, 3), round(y, 3), round(W / (32 * w), 5)))
    # every tile any frame shows (the last frames reach past the mapped area)
    pad = 4
    xs = [c[0] - W / 2 / (32 * c[2]) for c in cams] + [c[0] + W / 2 / (32 * c[2]) for c in cams]
    ys = [c[1] - H / 2 / (32 * c[2]) for c in cams] + [c[1] + H / 2 / (32 * c[2]) for c in cams]
    rect = (math.floor(min(xs)) - pad, math.floor(min(ys)) - pad, math.ceil(max(xs)) + pad, math.ceil(max(ys)) + pad)
    print(f"frozen: {freeze(True)}; floor rect {rect}", flush=True)
    try:
        floor("lab-white", [rect])
        for d, tile in (("w", None), ("d", "lab-dark-1")):
            if tile:
                floor(tile, [rect])
            for b in range(0, n, BATCH):
                idx = list(range(b, min(n, b + BATCH)))
                for i, p in zip(idx, multi([(f"fly{d}_{i}", *cams[i][:2], cams[i][2], W, H, False) for i in idx], timeout=180)):
                    shutil.move(p, raw / f"{d}{i:05d}.png")
                if b % 60 == 0:
                    print(f"  {d}: frames {b}..{idx[-1]} of {n}", flush=True)
        floor("lab-white", [rect])
    finally:
        freeze(False)
    with ProcessPoolExecutor(6) as pool:
        worst = max(pool.map(_composite, range(n), [str(raw / f"w{i:05d}.png") for i in range(n)],
                             [str(raw / f"d{i:05d}.png") for i in range(n)], [c[2] for c in cams]))
    print(f"matte: worst 99.9% error {worst:.1f} levels", flush=True)
    dst = VIDEO / "flyover_v3.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(out / "%05d.png"),
                    "-c:v", "libx264", "-preset", "slower", "-crf", "23", "-tune", "animation", "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart", str(dst)], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(dst), "-vf", "scale=960:-2:flags=lanczos", "-c:v", "libx264",
                    "-preset", "slower", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
                    str(VIDEO / "flyover_v3.sm.mp4")], check=True)
    from PIL import Image
    Image.open(out / f"{n - 1:05d}.png").convert("RGB").save(VIDEO / "flyover_v3.jpg", quality=88, optimize=True, progressive=True)
    print("wrote", dst, dst.stat().st_size / 1e6, "MB")


if __name__ == "__main__":
    main()
