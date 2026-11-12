"""Replace a deployed chat build in the main world with a newly trained one (same origin), then verify it.

  python harness/deploy_build.py <slot> <model> <ox> <oy> "PROMPT" ...
e.g. python harness/deploy_build.py v1 v1t -290 140 "HI"
The old build is removed using its own entity map (storage.fg_<slot>), the new footprint is cleared of
trees, rocks, cliffs, fish and nests, floored with refined concrete (landfill under water), then built.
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

from cbuild import build  # noqa: E402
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
    xs = [e.pos[0] for e in circ.ents] + [circ.x0 - 3.0]
    ys = [e.pos[1] for e in circ.ents]
    x0, y0, x1, y1 = int(min(xs)) - 3 + ox, int(min(ys)) - 3 + oy, int(max(xs)) + 3 + ox, int(max(ys)) + 3 + oy
    f = Factorio("main")
    f.lua("storage.fgsurf = nil; game.tick_paused = true; return true")
    t = time.time()
    r = f.lua(f"""local old = storage.fg_{slot} or {{}}
      local n = 0
      for _, e in pairs(old) do if e.valid then e.destroy(); n = n + 1 end end
      storage.fg_{slot} = nil
      local area = {{{{{x0},{y0}}},{{{x1},{y1}}}}}
      local left = S.count_entities_filtered{{area=area, force="player"}}
      return {{removed=n, player_left_in_new_area=left}}""")
    print("old build removed:", r["res"], flush=True)
    if r["res"]["player_left_in_new_area"]:
        f.lua("game.tick_paused = false; return true")
        raise SystemExit("other player entities are inside the new footprint; stopping")
    r = f.lua(f"""local area = {{{{{x0},{y0}}},{{{x1},{y1}}}}}
      local removed = {{}}
      for _, e in pairs(S.find_entities_filtered{{area=area}}) do
        if e.valid and e.type ~= "resource" and e.force.name ~= "player" then removed[e.type] = (removed[e.type] or 0) + 1; e.destroy() end
      end
      S.destroy_decoratives{{area=area}}
      local water = {{}}
      for name, p in pairs(prototypes.tile) do if p.collision_mask.layers["water_tile"] then water[name] = true end end
      local nw = 0
      for y = {y0}, {y1 - 1} do
        local row, wpos = {{}}, {{}}
        for x = {x0}, {x1 - 1} do
          local tn = S.get_tile(x, y).name
          if tn ~= "refined-concrete" then row[#row + 1] = {{name="refined-concrete", position={{x, y}}}} end
          if water[tn] then wpos[#wpos + 1] = {{x, y}} end
        end
        if #row > 0 then S.set_tiles(row, true, false, true, false) end
        for _, p in pairs(wpos) do S.set_hidden_tile(p, "landfill") end
        nw = nw + #wpos
      end
      return {{removed=removed, water_filled=nw}}""")
    print("site prepared:", r["res"], f"({time.time() - t:.0f}s)", flush=True)
    res = build(f, circ, ox, oy, batch=100)
    if res["errs"] or res["bad"]:
        raise SystemExit(f"build problems: {res['errs'][:5]} {res['bad'][:5]}")
    f.lua(f"storage.fg_{slot} = storage.fg; game.tick_paused = false; return true")
    keep = {k: v for k, v in info.items() if k != "cfg"}
    (ROOT / "blueprints" / f"{slot}_world_info.json").write_text(json.dumps(
        {"origin": [ox, oy], "surface": None, "info": keep, "name": slot, "model": model}))
    f.save()
    print(f"built {model} as {slot} in {time.time() - t:.0f}s; world saved", flush=True)
    ok = 0
    for q in prompts:
        want = intsim.generate(P, cfg, q)
        got = chat(slot, q, f=f)
        ok += got == want
        print(f"  {q!r}: {'MATCH' if got == want else 'MISMATCH'}\n    game: {got}\n    sim:  {want}", flush=True)
    print(f"{ok}/{len(prompts)} prompts match")


if __name__ == "__main__":
    main()
