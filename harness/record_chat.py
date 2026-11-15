"""Chat videos of the GPT's screen, cut out without shadows and laid on white (needs a connected player: their client
renders the frames). Each frame is rendered over the white and the dark floor (matte_capture.pair_frames).

  .venv/bin/python harness/record_chat.py joke       # "TELL ME A JOKE", sped up -> chat_hero, chat_v3_joke
  .venv/bin/python harness/record_chat.py realtime   # "DO YOU LIKE IRON?", not sped up -> chat_v3_realtime (+ .panel)
  .venv/bin/python harness/record_chat.py test       # one frame, to check the framing

The screen is 64 x 12 display panels; a conversation fits in its first row. Each frame is four screenshots of that
row, 16 cells each, taken in the same tick and stacked, so the letters stay large: the opening's layout.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "harness"))
from capture import FRAMES, VIDEO, f, multi  # noqa: E402
from cbuild import read_screen, set_reset, type_prompt  # noqa: E402
from fgpt import spec  # noqa: E402

META = json.loads((ROOT / "blueprints" / "v3_world_info.json").read_text())
INFO = META["info"]
Z = 4.0                                   # 128 px per tile: past the sprites' 64, the letters and wires stay crisp
X0, PITCH = -889.5, 20                    # first panel; 16 cells (two blocks of 8 with a 2-tile lane) span 20 tiles
Y_TOP, Y_BOT = 1066.85, 1069.55           # the panel row and the memory cells under it
W_T = 18.3
LINES = [(X0 + PITCH * i + 8.5, (Y_TOP + Y_BOT) / 2) for i in range(4)]
PX_W, PX_H = round(W_T * 32 * Z), round((Y_BOT - Y_TOP) * 32 * Z)


def shots():
    return [(x, y, Z, PX_W, PX_H, False) for x, y in LINES]


RECT = (-893, 1064, -808, 1072)            # the tiles the four lines show: only these change floor for the dark render


def grab(prefix, idx):
    """One frame: the four lines (cut out, no shadows, on white), stacked -> FRAMES/prefix/NNNNN.png. Takes 2 ticks."""
    from matte_capture import pair_frames
    ims = pair_frames(shots(), RECT, tag=prefix[-4:])
    out = Image.new("RGB", (PX_W, PX_H * 4), "white")
    for i, im in enumerate(ims):
        out.paste(Image.fromarray(im), (0, PX_H * i))
    d = FRAMES / prefix
    d.mkdir(parents=True, exist_ok=True)
    out.save(d / f"{idx:05d}.png")


def start(prompt):
    f.lua("storage.fgsurf = nil; storage.fg = storage.fg_v3; return true")
    prompt = "".join(ch for ch in prompt.upper() if ch in spec.VOCAB and ch not in (spec.USER, spec.BOT))
    f.lua("game.tick_paused = true; return true")
    set_reset(f, INFO, True)
    type_prompt(f, INFO, prompt)
    f.run_ticks(60)
    set_reset(f, INFO, False)
    return prompt


def record(prefix, prompt, every, tail_s=0, skip=0):
    """Release RESET, then a frame every `every` ticks until the reply ends (the bot writes '<'), plus a tail.
    skip: ticks to run before the first frame (the prompt being fed in, when only the reply is wanted)."""
    shutil.rmtree(FRAMES / prefix, ignore_errors=True)
    prompt = start(prompt)
    if skip:
        f.lua("game.speed = 16; return true")
        f.run_ticks(skip, timeout=900)
        f.lua("game.speed = 1; return true")
    k, t0, done_at = 0, time.time(), None
    while True:
        grab(prefix, k)
        k += 1
        f.run_ticks(max(1, every - 2))          # the white and dark renders take a tick each
        if k % 10 == 0:
            txt = read_screen(f, INFO)
            print(f"  frame {k}: {txt!r} ({time.time() - t0:.0f}s)", flush=True)
            if done_at is None and len(txt) > len(prompt) + 3 and txt.endswith(spec.USER):
                done_at = k
        if done_at is not None and k >= done_at + tail_s:
            break
    f.lua("game.tick_paused = false; return true")
    return k


def prompt_end(prefix, n=17):
    """First frame whose cell n (the bot's '>' after an n-letter prompt) is lit: the moment the prompt is in."""
    import numpy as np
    line, col = divmod(n, 16)
    k = Z / 3                                              # measured at 96 px per tile
    x0, y0 = round((30 + col * 96 * 1.04) * k), PX_H * line + round(21 * k)
    m = lambda i: np.asarray(Image.open(FRAMES / prefix / f"{i:05d}.png").convert("L").crop((x0, y0, x0 + round(60 * k), y0 + round(40 * k)))).mean()
    base = m(0)
    lit = lambda i: m(i) > base + 15                       # the white letter appears on the dark panel face
    frames = sorted(FRAMES.joinpath(prefix).glob("*.png"))
    return next(i for i in range(len(frames)) if lit(i))


def encode(prefix, out, fps, hold=3, width=None, start=0):
    vf = f"scale={width}:-2:flags=lanczos," if width else ""
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-start_number", str(start), "-i", str(FRAMES / prefix / "%05d.png"),
                    "-vf", f"{vf}tpad=stop_mode=clone:stop_duration={hold},format=yuv420p", "-c:v", "libx264", "-crf", "17",
                    "-preset", "slow", "-movflags", "+faststart", str(VIDEO / f"{out}.mp4")], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-sseof", "-0.2", "-i", str(VIDEO / f"{out}.mp4"), "-frames:v", "1",
                    "-q:v", "2", str(VIDEO / f"{out}.jpg")], check=True)
    print(f"{out}.mp4", flush=True)


def wide(prefix, out, fps, hold=3, start=0):
    """The same frames as two strips (cells 0-31 over 32-63): the markdown edition's layout."""
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-start_number", str(start), "-i", str(FRAMES / prefix / "%05d.png"),
                    "-filter_complex",
                    f"[0:v]split=4[a][b][c][d];[a]crop={PX_W}:{PX_H}:0:0[a1];[b]crop={PX_W}:{PX_H}:0:{PX_H}[b1];"
                    f"[c]crop={PX_W}:{PX_H}:0:{2 * PX_H}[c1];[d]crop={PX_W}:{PX_H}:0:{3 * PX_H}[d1];"
                    f"[a1][b1]hstack[t];[c1][d1]hstack[u];[t][u]vstack,scale=1920:-2:flags=lanczos,"
                    f"tpad=stop_mode=clone:stop_duration={hold},format=yuv420p",
                    "-c:v", "libx264", "-crf", "18", "-movflags", "+faststart", str(VIDEO / f"{out}.mp4")], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-sseof", "-0.2", "-i", str(VIDEO / f"{out}.mp4"), "-frames:v", "1",
                    "-q:v", "2", str(VIDEO / f"{out}.jpg")], check=True)
    print(f"{out}.mp4", flush=True)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "test"
    if cmd == "test":
        f.lua("game.tick_paused = true; return true")
        grab("chat_test", 0)
        f.lua("game.tick_paused = false; return true")
        print(FRAMES / "chat_test" / "00000.png", PX_W, PX_H)
    elif cmd == "joke":       # 137 s of game time in ~13 s: a frame every 0.75 s of game time, at 12 fps
        record("chat_joke", "TELL ME A JOKE", 45, tail_s=4)
        encode("chat_joke", "chat_hero", 12, width=1800)
        wide("chat_joke", "chat_v3_joke", 12)
    elif cmd == "realtime":   # real time: a frame every 6 ticks at 10 fps
        if "--encode" not in sys.argv:
            record("chat_rt", "DO YOU LIKE IRON?", 6, tail_s=20, skip=4800)   # the '>' lands at ~5,170 ticks
        s0 = prompt_end("chat_rt")                 # "from the moment the prompt is in"
        wide("chat_rt", "chat_v3_realtime", 10, start=s0)
        encode("chat_rt", "chat_v3_realtime.panel", 10, width=960, start=s0)
