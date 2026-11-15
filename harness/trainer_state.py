"""Train the in-game trainer on to a given step count, and read what its display shows (target and prediction).

  .venv/bin/python harness/trainer_state.py read
  .venv/bin/python harness/trainer_state.py run TICKS     # TRAIN on, run that many ticks (63 per step), TRAIN off
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "harness"))
from capture import f  # noqa: E402
from fgpt import spec  # noqa: E402

INFO = json.loads((ROOT / "blueprints" / "trainer_world_info.json").read_text())["info"]


def read():
    rev = {n: spec.CHARS[i] for i, (_, n) in enumerate(spec.VOCAB_SIGNALS)}
    out = {}
    for key in ("tgt_panels", "pred_panels"):
        ids = "{" + ",".join(map(str, INFO[key])) + "}"
        r = f.lua(f"""local out = {{}}
          for i, id in ipairs({ids}) do
            local e = storage.fg_trainer[id]; local s = ''
            for _, w in pairs({{defines.wire_connector_id.circuit_red, defines.wire_connector_id.circuit_green}}) do
              local n = e.get_circuit_network(w)
              if n and n.signals then for _, x in ipairs(n.signals) do if x.count > 0 then s = s .. x.signal.name .. '|' end end end
            end
            out[i] = s
          end
          return out""")
        out[key] = "".join(next((rev[n] for n in s.split("|") if n in rev), "_") for s in r["res"])
    return out


def run(ticks, chunk=6300):
    f.lua("game.speed = 64; storage.fg_trainer[1].get_or_create_control_behavior().enabled = true; return true")
    t0, done = time.time(), 0
    while done < ticks:
        n = min(chunk, ticks - done)
        f.run_ticks(n, timeout=900)
        done += n
        print(f"  {done} / {ticks} ticks ({time.time() - t0:.0f}s)", flush=True)
    f.lua("storage.fg_trainer[1].get_or_create_control_behavior().enabled = false; game.speed = 1; game.tick_paused = false; return true")


if __name__ == "__main__":
    if sys.argv[1] == "read":
        print(read())
    elif sys.argv[1] == "run":
        run(int(sys.argv[2]))
        print(read())
