"""Deploy a chat build into the main world by pasting its verified blueprint at an exact origin, then verify.

  python harness/deploy_paste.py <slot> <model> <ox> <oy> "PROMPT" ...
Assumes the footprint is already cleared and floored (see deploy_build.py). Far faster than placing entities
one by one over RCON for 100K-entity builds.
"""
from __future__ import annotations

import json
import pickle
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "harness"))

from cbuild import attach, paste_and_locate  # noqa: E402
from chat import chat  # noqa: E402
from fio import Factorio  # noqa: E402

from fgpt import intsim, spec  # noqa: E402
from fgpt.gpt_circuit import build_gpt  # noqa: E402


def main():
    slot, model, ox, oy = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    prompts = sys.argv[5:] or ["HI"]
    out = ROOT / "train" / "out" / model
    cfg, P = spec.Config.load(out / "config.json"), pickle.load(open(out / "int_params.pkl", "rb"))
    circ, info = build_gpt(P, cfg)
    x0, y0, x1, y1 = circ.bbox()
    cx, cy = round((x0 + x1) / 2), round((y0 + y1) / 2)
    f = Factorio("main")
    f.lua("storage.fgsurf = nil; game.tick_paused = true; return true")
    # on the bench, pasting at the footprint centre (cx, cy) gave offset (2, 1)
    t = time.time()
    clock = next(e for e in circ.ents if e.kind == "selector" and e.params.get("operation") == "time")
    built, gx, gy = paste_and_locate(f, str(ROOT / "blueprints" / f"factoriogpt_{model}.txt"), circ,
                                     at=(ox + cx - 2, oy + cy - 1), near=(ox + clock.pos[0], oy + clock.pos[1]))
    print(f"pasted {built} entities at offset ({gx}, {gy}) ({time.time() - t:.0f}s)", flush=True)
    if (gx, gy) != (ox, oy):
        raise SystemExit(f"offset mismatch: wanted ({ox}, {oy})")
    missing = attach(f, circ, ox, oy)
    print("unmatched circuit entities:", missing, flush=True)
    if missing:
        raise SystemExit("some circuit entities were not found")
    f.lua(f"""storage.fg_{slot} = storage.fg
      for _, e in pairs(S.find_entities_filtered{{name="electric-energy-interface", position={{{ox + circ.x0 - 3.0},{oy + circ.y0 + 1.0}}}, radius=2}}) do
        e.power_production = 1e12; e.electric_buffer_size = 1e12; storage.fg_{slot}[-1] = e
      end
      game.tick_paused = false; return true""")
    keep = {k: v for k, v in info.items() if k != "cfg"}
    (ROOT / "blueprints" / f"{slot}_world_info.json").write_text(json.dumps(
        {"origin": [ox, oy], "surface": None, "info": keep, "name": slot, "model": model}))
    f.save()
    print(f"deployed {model} as {slot}; world saved", flush=True)
    ok = 0
    for q in prompts:
        want = intsim.generate(P, cfg, q)
        got = chat(slot, q, f=f)
        ok += got == want
        print(f"  {q!r}: {'MATCH' if got == want else 'MISMATCH'}\n    game: {got}\n    sim:  {want}", flush=True)
    print(f"{ok}/{len(prompts)} prompts match")


if __name__ == "__main__":
    main()
