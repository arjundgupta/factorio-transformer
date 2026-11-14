"""Export the real numbers the hand-drawn figures use -> site/drawings/data.json.

  PYTHONPATH=. .venv/bin/python site/drawings/export_data.py
"""
import json
import math
from pathlib import Path

from fgpt import spec, luts, trainsim
from fgpt.tokenizer import Tokenizer

ROOT = Path(__file__).resolve().parent
TOP = ROOT.parents[1]
cfg = spec.CONFIGS["v3t"]
tk = spec.tokenizer(cfg)
facts = json.loads((TOP / "site/data/facts.json").read_text())
info = json.loads((TOP / "blueprints/v3_world_info.json").read_text())["info"]
names = facts["tokenizer"]["signals"]
types = facts["tokenizer"]["signal_types"]


def merge_trace(s):
    """Every state of BPE on one chunk, with the merge rank used at each step."""
    ids = [spec.VOCAB[c] for c in s]
    out = [{"pieces": [tk.tokens[i] for i in ids], "rank": None}]
    while len(ids) > 1:
        best, bi = None, -1
        for i in range(len(ids) - 1):
            r = tk.rank.get((ids[i], ids[i + 1]))
            if r is not None and (best is None or r < best):
                best, bi = r, i
        if best is None:
            break
        ids[bi:bi + 2] = [spec.V + best]
        out.append({"pieces": [tk.tokens[i] for i in ids], "rank": best, "at": bi})
    return out, ids


belt, belt_ids = merge_trace(" BELT")
tid = belt_ids[0]
code = lambda ch: spec.CHARS.index(ch) + 1          # screen code 1..42
tie_a, tie_b = tk.tokens.index(" THE"), tid
u = lambda logit, t: (logit << spec.TIE_SHIFT) + spec.LOGIT_BIG_T + (cfg.vocab - 1 - t)
E = [round(spec.EXP_ONE * math.exp(-(k * spec.EXP_STEP) / 256)) for k in range(spec.EXP_LEVELS)]
rs = luts.RSQRT
data = {
    "model": {"d": cfg.d, "L": cfg.L, "h": cfg.h, "dh": cfg.d // cfg.h, "ff": cfg.ff, "T": cfg.T, "V": cfg.vocab,
              "chars": spec.V, "merges": cfg.vocab - spec.V, "screen": cfg.screen, "lmax": 8, "signals": 1210},
    "belt": {"trace": belt, "id": tid, "signal": names[tid].replace("-", " "), "type": types[tid],
             "codes": [code(c) for c in " BELT"], "len": 5},
    "tie": {"a": {"tok": " THE", "id": tie_a, "u": u(12, tie_a)}, "b": {"tok": " BELT", "id": tie_b, "u": u(12, tie_b)},
            "logit": 12, "shift": spec.TIE_SHIFT, "big": spec.LOGIT_BIG_T},
    "exp": {"E": E, "step": spec.EXP_STEP, "levels": spec.EXP_LEVELS, "one": spec.EXP_ONE, "score_big": spec.SCORE_BIG,
            "deciders": len(luts.EXP.th)},   # levels where e doesn't change need no decider
    "rsqrt": {"th": rs.th[:16], "deciders": len(rs.th), "base": rs.base, "pre": spec.NORM_PRE, "shift": spec.INV_SHIFT},
    "clock": {"period": info["period"], "t_kv": [info["t_kv"][str(l)] for l in range(cfg.L)],
              "pred": info["period"] - 14},   # gpt_circuit: period = settle(PRED) + 4 + 10 (detokenizer margin)
    "trainer": {"LR": trainsim.LR, "div": 2 ** (4 + trainsim.LR), "div_emb": 2 ** (trainsim.LR - 4), "T": trainsim.T, "ticks": 63,
                "params": 3040, "words": 40},
}
(ROOT / "data.json").write_text(json.dumps(data, indent=1))
print("belt:", [st["pieces"] for st in belt], "->", tid, data["belt"]["signal"])
print("tie:", data["tie"])
print("exp head:", E[:6], "clock:", data["clock"])
