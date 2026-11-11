"""Chat with a FactorioGPT build that is deployed in the main world (v0 / v1 / v3).

  python harness/chat.py v1 "WHAT IS YOUR NAME?"
Types the prompt into the in-game keyboard, releases RESET, waits for the reply on the screen.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "harness"))

from cbuild import read_screen, set_reset, type_prompt  # noqa: E402
from fio import Factorio  # noqa: E402

from fgpt import spec  # noqa: E402


def chat(build: str, prompt: str, timeout: float = 900, f: Factorio | None = None) -> str:
    meta = json.loads((ROOT / "blueprints" / f"{build}_world_info.json").read_text())
    info = meta["info"]
    f = f or Factorio()
    surf = meta.get("surface")
    f.lua(f"storage.fgsurf = {json.dumps(surf) if surf else 'nil'}; storage.fg = storage.fg_{build}; return true")
    prompt = "".join(ch for ch in prompt.upper() if ch in spec.VOCAB and ch not in (spec.USER, spec.BOT))[: len(info["keys"])]
    set_reset(f, info, True)
    type_prompt(f, info, prompt)
    time.sleep(0.5)
    set_reset(f, info, False)
    t0 = time.time()
    txt = ""
    while time.time() - t0 < timeout:
        time.sleep(2)
        txt = read_screen(f, info)
        if len(txt) > len(prompt) + 3 and txt.endswith(spec.USER):
            break
    f.lua("storage.fgsurf = nil; return true")
    return txt


if __name__ == "__main__":
    print(chat(sys.argv[1], " ".join(sys.argv[2:]) or "HI"))
