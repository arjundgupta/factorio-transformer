"""Collect every number used by the write-up into site/data/*.json (real data only)."""
from __future__ import annotations

import json
import pickle
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "train"))
from fgpt import intsim, spec  # noqa: E402
from fgpt.tokenizer import Tokenizer  # noqa: E402

D = ROOT / "site" / "data"
out = {}

# ---- training curves (val loss per token as logged; tokenizer runs also converted to per character)
def curve(name):
    pts = []
    for line in (ROOT / "train" / "out" / name / "train.log").read_text().splitlines():
        m = re.match(r"(float|qat) step (\d+) loss ([\d.]+) val ([\d.]+)", line)
        if m:
            pts.append({"phase": m[1], "step": int(m[2]), "train": float(m[3]), "val": float(m[4])})
    return pts

import train as T  # noqa: E402

def tokens_per_char(name):
    """Exact tokens/characters ratio of the validation batches the training log's evaluate() used."""
    cfg = spec.Config.load(ROOT / "train" / "out" / name / "config.json")
    tk = spec.tokenizer(cfg)
    seqs = T.load_sequences(cfg.T, tk)
    random.Random(0).shuffle(seqs)
    val = seqs[: max(200, len(seqs) // 50)]
    lens = [len(t) for t in tk.tokens]
    rng = random.Random(1)
    toks = chars = 0
    for _ in range(400 // 50):
        idx = rng.sample(range(len(val)), 50)
        for j in idx:
            s = val[j]
            toks += len(s) - 1
            chars += sum(lens[t] for t in s[1:])
    return toks / chars

curves = {n: curve(n) for n in ("v1", "v3", "v1t", "v3t")}
ratio = {n: tokens_per_char(n) for n in ("v1t", "v3t")}
for n, r in ratio.items():
    for p in curves[n]:
        p["val_per_char"] = round(p["val"] * r, 4)
for n in ("v1", "v3"):
    for p in curves[n]:
        p["val_per_char"] = p["val"]
out["curves"] = curves
out["tokens_per_char_val"] = ratio

# ---- final quality (QAT, loss per character, same 2,000-sequence validation sample)
out["final_per_char"] = {"v1": 0.6165, "v3": 0.5160, "v1t": 0.5346, "v3t": 0.4546}
out["reports"] = {n: json.loads((ROOT / "train" / "out" / n / "report.json").read_text()) for n in ("v0", "v1", "v3", "v1t", "v3t")}

# ---- tokenizer compression (measured on 20,000 replies)
out["tokenizer_compression"] = [{"vocab": 256, "chars_per_token": 2.19}, {"vocab": 512, "chars_per_token": 2.71},
                                {"vocab": 768, "chars_per_token": 3.02}, {"vocab": 900, "chars_per_token": 3.13},
                                {"vocab": 1024, "chars_per_token": 3.21}]
tk = Tokenizer.load(ROOT / "fgpt" / "tokens_768.json")
sig = spec.token_signals(768)
out["tokenizer"] = {"tokens": tk.tokens, "merges": tk.merges, "signals": [s[1] for s in sig], "signal_types": [s[0] for s in sig]}

# ---- dataset
turns = {}
nchars = 0
for line in (ROOT / "train" / "data" / "chat.jsonl").read_text().splitlines():
    t = json.loads(line)["turns"]
    turns[len(t)] = turns.get(len(t), 0) + 1
    nchars += sum(len(x["user"]) + len(x["bot"]) for x in t)
out["dataset"] = {"dialogues": sum(turns.values()), "by_turns": turns, "chars": nchars, "api_usd": 174.76}

# ---- builds ladder
lay = json.loads((D / "layout.json").read_text())
out["builds"] = [
    {"name": "v0", "params": 17120, "entities": 2191, "ticks_per_step": 52, "tokens": "characters", "layers": 1, "d": 32},
    {"name": "v1 (chars)", "params": 814720, "entities": 19574, "ticks_per_step": 148, "tokens": "characters", "layers": 4, "d": 128},
    {"name": "v3 (chars)", "params": 8065440, "entities": 96352, "ticks_per_step": 276, "tokens": "characters", "layers": 8, "d": 288},
    {"name": "v1", "params": 1000576, "entities": 22175, "ticks_per_step": lay["v1"]["period"], "tokens": "BPE 768", "layers": 4, "d": 128},
    {"name": "v3", "params": 8483616, "entities": 100093, "ticks_per_step": lay["v3"]["period"], "tokens": "BPE 768", "layers": 8, "d": 288},
    {"name": "trainer", "params": None, "entities": 9366, "ticks_per_step": 63, "tokens": "27 chars", "layers": 1, "d": 16},
]
mods = lay["v3"]["modules"]
groups = {"embedding": 0, "attention (KV cache + scores)": 0, "q/k/v projections": 0, "MLP": 0, "softmax": 0,
          "output projection": 0, "RMSNorm": 0, "output head + argmax": 0, "screen + detokenizer": 0,
          "keyboard + controller": 0, "power (substations)": 0, "wire relays (big poles)": 0}
for k, v in mods.items():
    n = v["n"]
    if k == "embedding": groups["embedding"] += n
    elif k.endswith(".attn"): groups["attention (KV cache + scores)"] += n
    elif k.endswith(".qkv"): groups["q/k/v projections"] += n
    elif k.endswith((".w1", ".w2")): groups["MLP"] += n
    elif k.endswith(".softmax"): groups["softmax"] += n
    elif k.endswith(".wo"): groups["output projection"] += n
    elif "norm" in k: groups["RMSNorm"] += n
    elif k == "head": groups["output head + argmax"] += n
    elif k in ("screen", "SCREEN", "detok"): groups["screen + detokenizer"] += n
    elif k in ("keyboard", "KEY", "RESET", "controller"): groups["keyboard + controller"] += n
    elif k == "power": groups["power (substations)"] += n
    elif k == "relay": groups["wire relays (big poles)"] += n
    else: groups.setdefault(k, 0); groups[k] += n
out["v3_entities_by_part"] = groups
out["v3_entities_by_kind"] = lay["v3"]["kinds"]
out["v3_route"] = lay["v3"]["route"]
cfg = spec.Config.load(ROOT / "train" / "out" / "v3t" / "config.json")
d, ff, L, V, Tn = cfg.d, cfg.ff, cfg.L, cfg.vocab, cfg.T
out["v3_params_by_part"] = {"token embedding": V * d, "position embedding": Tn * d, "attention (q,k,v,o)": L * 4 * d * d,
                            "MLP": L * 2 * d * ff, "output head": V * d, "norm gains": L * 2 * d + d}

# ---- UPS benchmark (notes/game_facts.md)
out["ups_bench"] = {"D=128": [[2500, 1439], [5000, 763], [12500, 437], [25000, 214]],
                    "D=512": [[2500, 606], [5000, 290], [12500, 103]]}
# ---- UPS of the main save (134,242 entities: v3, the trainer and the older builds), Apple M5, 2026-11-16: harness
# fio.benchmark (game.speed 1000) for 1,500 ticks at a time while v3 answered "DO YOU LIKE IRON?", and for 1,200 ticks idle
out["ups_v3"] = {"answering": [167.8, 144.0, 164.8], "idle": [285.4, 275.5], "entities": 134242}

# ---- speed: same prompt, character v3 vs tokenizer v3, at normal game speed (60 UPS)
# Tokens: measured in game, 8,356 ticks from the prompt being in to the reply finished (29 steps of 287 ticks + 33).
# Characters: the same reply takes 58 steps of 276 ticks (fgpt.intsim.generate), plus the same 33-tick start.
out["reply_time"] = {"prompt": "DO YOU LIKE IRON?", "v3 (chars)": round((58 * 276 + 33) / 60), "v3 (tokens)": round(8356 / 60)}

# ---- trainer learning curve (integer reference; the game matches it exactly)
h = json.loads((D / "trainer_curve.json").read_text())
out["trainer_curve"] = [{"step": s, "char_acc": a, "p_correct": p, "max_abs_weight": m} for s, a, p, m in h]

# ---- v3 attention for a real conversation (integer simulator traces = what the circuit computes)
P = pickle.load(open(ROOT / "train" / "out" / "v3t" / "int_params.pkl", "rb"))
traces = []
text = intsim.generate_tok(P, cfg, "TELL ME A JOKE", traces)
ids = [spec.VOCAB[spec.USER]] + spec.encode("TELL ME A JOKE") + [spec.VOCAB[spec.BOT]]
# rebuild the committed token sequence the same way generate_tok does
st_ids = ids + [tr["pred"] for tr in traces[len(ids) - 1:]]
seq = st_ids[: len(traces) + 1]
att = [[[traces[p][f"attn{l}.{hh}"] for p in range(len(traces))] for hh in range(cfg.h)] for l in range(cfg.L)]
out["attention_example"] = {"text": text, "tokens": [tk.tokens[i] for i in seq], "attn": [[[[round(x, 4) for x in row] for row in hm] for hm in lay_] for lay_ in att]}

(D / "facts.json").write_text(json.dumps(out))
print("wrote", D / "facts.json", round((D / "facts.json").stat().st_size / 1e6, 2), "MB")
print("text:", text, "| tokens:", out["attention_example"]["tokens"])
print("ratios", ratio, "groups", groups)
