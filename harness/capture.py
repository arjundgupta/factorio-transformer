"""In-game screenshots and screenshot-sequence videos for the write-up (needs a connected player).

Images are rendered by the connected game client into its script-output folder, then moved into site/assets.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "harness"))
from fio import Factorio  # noqa: E402

SHOTS = ROOT / "site" / "assets" / "shots"
VIDEO = ROOT / "site" / "assets" / "white" / "video"   # recorded on the white floor; originals in assets/video
FRAMES = ROOT / "site" / "frames"
f = Factorio("main")


def shot(name, x, y, zoom=1.0, w=1920, h=1080, alt=True, dest=SHOTS):
    r = f.screenshot(x, y, zoom=zoom, width=w, height=h, alt_mode=alt, name=f"{name}.png")
    if not r.get("ok"):
        raise RuntimeError(r)
    dest.mkdir(parents=True, exist_ok=True)
    out = dest / f"{name}.png"
    shutil.move(r["res"]["path"], out)
    return out


def stitch(prefix, fps=12, out_name=None, crf=22):
    """frames/<prefix>/%05d.png -> video/<name>.mp4 (H.264, web-friendly)."""
    VIDEO.mkdir(parents=True, exist_ok=True)
    out = VIDEO / f"{out_name or prefix}.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", str(FRAMES / prefix / "%05d.png"),
                    "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p", "-c:v", "libx264", "-crf", str(crf),
                    "-movflags", "+faststart", str(out)], check=True)
    return out


def multi(shots, timeout=60):
    """Several screenshots in one command (same tick). shots: [(path_name, x, y, zoom, w, h, alt)]. Returns paths."""
    from fio import CLIENT_SCRIPT_OUTPUT
    parts = []
    for name, x, y, z, w, h, alt in shots:
        parts.append(f"game.take_screenshot{{player=p, by_player=p, surface=S, position={{{x},{y}}}, resolution={{{w},{h}}}, "
                     f"zoom={z}, path='fgpt/{name}.png', show_entity_info={'true' if alt else 'false'}, show_gui=false, "
                     f"daytime=0, water_tick=0, allow_in_replay=false, anti_alias=true, quality=100, hide_clouds=true, hide_fog=true}}")
    for name, *_ in shots:
        p = CLIENT_SCRIPT_OUTPUT / "fgpt" / f"{name}.png"
        if p.exists():
            p.unlink()
    r = f.lua("local p = game.connected_players[1]; if not p then error('no player connected') end\n" + "\n".join(parts) + "\nreturn true")
    if not r.get("ok"):
        raise RuntimeError(r)
    if f.lua("return game.tick_paused")["res"]:
        f.run_ticks(1)
    out = []
    t0 = time.time()
    for name, *_ in shots:
        p = CLIENT_SCRIPT_OUTPUT / "fgpt" / f"{name}.png"
        while not (p.exists() and p.stat().st_size > 0):
            if time.time() - t0 > timeout:
                raise TimeoutError(p)
            time.sleep(0.05)
        out.append(p)
    time.sleep(0.15)
    return out


def frame(prefix, idx, shots):
    """Capture a multi-shot frame and move the images to frames/<prefix>/<part>/<idx>.png."""
    paths = multi([(f"{prefix}_{i}", *s) for i, s in enumerate(shots)])
    res = []
    for i, p in enumerate(paths):
        d = FRAMES / prefix / f"part{i}"
        d.mkdir(parents=True, exist_ok=True)
        dst = d / f"{idx:05d}.png"
        shutil.move(p, dst)
        res.append(dst)
    return res


def stitch_stack(prefix, fps=10, out_name=None, parts=2, hold_last=0, crf=20):
    """Stack frames/<prefix>/part0..partN vertically into one H.264 video."""
    VIDEO.mkdir(parents=True, exist_ok=True)
    out = VIDEO / f"{out_name or prefix}.mp4"
    args = ["ffmpeg", "-y", "-loglevel", "error"]
    for i in range(parts):
        args += ["-framerate", str(fps), "-i", str(FRAMES / prefix / f"part{i}" / "%05d.png")]
    chain = "".join(f"[{i}:v]" for i in range(parts)) + f"vstack=inputs={parts}" if parts > 1 else "[0:v]null"
    if hold_last:
        chain += f",tpad=stop_mode=clone:stop_duration={hold_last}"
    chain += ",scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p[v]"
    args += ["-filter_complex", chain, "-map", "[v]", "-c:v", "libx264", "-crf", str(crf), "-movflags", "+faststart", str(out)]
    subprocess.run(args, check=True)
    return out
