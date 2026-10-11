"""Export everything the in-browser v3 needs: integer weights, lookup tables and the build's full layout.

  .venv/bin/python site/machine/export_machine.py

Writes site/assets/machine/:
  weights.bin + weights.json   int8 matrices / int32 tables of train/out/v3t (bit-exact inputs of fgpt.intsim)
  layout.bin  + layout.json    one record per entity of the deployed v3 build: world position, size, role and the
                               tick (0..286) it settles in each 287-tick step, from the same longest-path timing
                               analysis the circuit generator uses (fgpt.gpt_circuit._timing)
"""
from __future__ import annotations

import json
import pickle
import re
import struct
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from fgpt import spec  # noqa: E402
from fgpt.gpt_circuit import build_gpt  # noqa: E402
from fgpt.luts import EXP, RSQRT  # noqa: E402

OUT = ROOT / "site" / "assets" / "machine"
MODEL = ROOT / "train" / "out" / "v3t"
CIRC_CACHE = Path("/tmp/fgpt_hq/circ.pkl")


def export_weights(cfg, P):
    parts, meta, off = [], {"cfg": {k: getattr(cfg, k) for k in ("T", "d", "L", "h", "ff", "vocab", "screen")}}, 0

    def add(name, arr, dtype):
        nonlocal off
        a = np.ascontiguousarray(np.asarray(arr, np.int64).astype(dtype))
        assert np.array_equal(a.astype(np.int64), np.asarray(arr, np.int64)), f"{name} does not fit {dtype}"
        pad = (-off) % 4
        if pad:
            parts.append(b"\0" * pad)
            off += pad
        meta[name] = {"off": off, "shape": list(a.shape), "dtype": np.dtype(dtype).name}
        parts.append(a.tobytes())
        off += a.nbytes

    add("E", P["E"], np.int32)
    add("P", P["P"], np.int32)
    meta["layers"] = []
    for l, Ly in enumerate(P["layers"]):
        for k in ("wq", "wk", "wv", "wo", "w1", "w2"):
            add(f"L{l}.{k}", Ly[k], np.int8)
        meta["layers"].append({k: int(Ly[k]) for k in ("sq", "sk", "sv", "so", "s1", "s2")})
    add("head", P["head"], np.int8)
    meta["shead"] = int(P["shead"])
    meta["consts"] = {k: getattr(spec, k) for k in ("NORM_PRE", "INV_SHIFT", "QK_SHIFT", "EXP_R", "SCORE_BIG",
                                                     "TIE_SHIFT", "LOGIT_BIG_T")}
    meta["EXP"] = {"base": EXP.base, "th": EXP.th, "delta": EXP.delta, "cmp": EXP.cmp}
    meta["RSQRT"] = {"base": RSQRT.base, "th": RSQRT.th, "delta": RSQRT.delta, "cmp": RSQRT.cmp}
    meta["chars"] = spec.CHARS
    meta["USER"], meta["BOT"] = spec.VOCAB[spec.USER], spec.VOCAB[spec.BOT]
    tk = json.loads((ROOT / "fgpt" / "tokens_768.json").read_text())
    meta["tokens"], meta["lmax"] = tk["tokens"], tk["lmax"]
    (OUT / "weights.bin").write_bytes(b"".join(parts))
    (OUT / "weights.json").write_text(json.dumps(meta))
    print(f"weights: {off / 1e6:.1f} MB")


def settle_times(c):
    """Tick (after the commit pulse) at which every net settles: fgpt.gpt_circuit._timing, keeping all nets."""
    producers = {}
    for e in c.ents:
        for conn, nid in e.conns.items():
            if conn.startswith("out") or e.kind == "const":
                producers.setdefault(nid, []).append(e)
    named = {n.name: n.id for n in c.nets if n.name}
    fixed = {named["CTRL"]: 4, named["TOKC"]: 1, named["POSC"]: 1, named["DONEC"]: 1}
    t_kv, memo = {}, {}
    sys.setrecursionlimit(100000)

    def settle(nid):
        if nid in memo:
            return memo[nid]
        if nid in fixed:
            return fixed[nid]
        best = 0
        for e in producers.get(nid, []):
            if e.kind == "const":
                continue
            if e.mem:
                net = c.nets[nid].name or ""
                if ".KC" in net or ".VC" in net:
                    l = int(net.split(".")[0][1:])
                    best = max(best, t_kv[l] + 2)
                continue
            if e.ctrl:
                best = max(best, 5)
                continue
            ins = [n for k, n in e.conns.items() if k.startswith("in")]
            best = max(best, 1 + max((settle(n) for n in ins), default=0))
        memo[nid] = best
        return best

    for l in range(8):
        t_kv[l] = max(max(settle(named[f"L{l}.KD"]), settle(named[f"L{l}.VD"])) - 1, 6)
    for n in c.nets:
        settle(n.id)
    return memo, t_kv, named


SIZE = {"arith": (2, 1), "decider": (2, 1), "selector": (2, 1), "const": (1, 1), "panel": (1, 1)}


def export_layout(c, info, origin):
    memo, t_kv, named = settle_times(c)
    nname = {n.id: (n.name or "") for n in c.nets}
    sd = [s for s in spec.dim_signals(1152)]
    sd_idx = {f"{s[0]}/{s[1]}" if isinstance(s, tuple) else s: i for i, s in enumerate(sd)}
    sp_idx = {}
    for i, s in enumerate(spec.pos_signals(256)):
        sp_idx[f"{s[0]}/{s[1]}" if isinstance(s, tuple) else s] = i
    sv_idx = {}
    for i, s in enumerate(spec.token_signals(768)):
        sv_idx[f"{s[0]}/{s[1]}" if isinstance(s, tuple) else s] = i

    def sig_key(s):
        if s is None:
            return None
        if isinstance(s, (tuple, list)) and len(s) == 2 and isinstance(s[1], str):
            return f"{s[0]}/{s[1]}"
        if isinstance(s, dict):
            return f"{s.get('type', 'item')}/{s['name']}"
        return str(s)

    groups, gidx = [], {}

    def G(name):
        if name not in gidx:
            gidx[name] = len(groups)
            groups.append(name)
        return gidx[name]

    recs = []
    sm_cols = {}
    for e in c.ents:
        if e.kind not in SIZE:
            continue
        tag = e.tag or ""
        outs = [n for k, n in e.conns.items() if k.startswith("out")]
        ins = [n for k, n in e.conns.items() if k.startswith("in")]
        allnets = list(e.conns.values())
        names = [nname[n] for n in allnets]
        t = max((memo.get(n, 0) for n in outs), default=0)
        a = b = 0
        layer = int(tag[1]) if re.match(r"L\d\.", tag) else -1
        part = tag.split(".", 1)[1] if layer >= 0 else tag
        role = part
        prm = e.params or {}
        osig = sig_key(prm.get("output_signal")) if isinstance(prm, dict) else None
        if e.kind == "const":
            # weights / tables light with the combinator that reads them
            readers = [x for x in allnets]
            t = 0
            role = part + ".const"
        elif part == "qkv":
            on = names[-1] if names else ""
            out_names = [nname[n] for n in outs]
            if any(x.startswith(f"L{layer}.QR") for x in out_names):
                role = "q"
            elif any(x.endswith(".KR") for x in out_names):
                role = "k"
            elif any(x.endswith(".VR") for x in out_names):
                role = "v"
            else:
                role = "qkv.shift"
            a = sd_idx.get(osig, 0) if role in ("q", "k", "v") else 0
        elif part == "attn":
            pos = [int(re.search(r"\.(?:KC|VC)(\d+)$", x).group(1)) for x in names if re.search(r"\.(?:KC|VC)\d+$", x)]
            if e.ctrl:
                role, t = "kvwrite", t_kv[layer]
                conds = prm.get("conditions", []) if isinstance(prm, dict) else []
                for cd in conds:
                    if "constant" in cd and sig_key(cd.get("first_signal", "")).endswith("signal-P"):
                        a = cd["constant"]
            elif e.mem:
                role, t = ("kcell" if any(".KC" in x for x in names) else "vcell"), t_kv[layer] + 2
                a = pos[0] if pos else 0
            else:
                heads = [int(x[-1]) for x in names if re.search(r"\.(?:Q|EB)\d$", x)]
                role = "score" if any(".KC" in x for x in names) else "wval"
                a, b = (pos[0] if pos else 0), (heads[0] if heads else 0)
        elif part == "softmax":
            role = "softmax"
            out_names = [nname[n] for n in outs]
            ebs = [int(x[-1]) for x in out_names if re.search(r"\.EB\d$", x)]
            if e.kind == "decider" and ebs:
                role, b = "exp", ebs[0]
                conds = prm.get("conditions", []) if isinstance(prm, dict) else []
                a = int(conds[0].get("constant", 0)) if conds else 0
            sm_cols.setdefault(layer, set()).add(round(e.pos[0]))
        elif part in ("wo", "w1", "w2"):
            role = part if osig in sd_idx else part + ".post"
            a = sd_idx.get(osig, 0)
        elif part.startswith("norm") or tag == "final_norm":
            role = "norm"
        elif tag == "embedding":
            role, a = "emb", sd_idx.get(osig, 0)
        elif tag == "head":
            role = "head" if osig in sv_idx else "head.post"
            a = sv_idx.get(osig, 0)
        elif tag == "detok":
            # the timing pins control-driven nets at tick 5, true only for a typed character; a reply token reaches
            # the detokenizer off NXT (PRED + 1), so SCRD, the table lookups and the bus settle 2..4 ticks after PRED
            t += memo[named["PRED"]] - 3
        elif tag == "screen":
            role, t = "screen", info["period"] - 1
        elif tag.startswith("SCREEN"):
            role, a = "panel", int(tag[6:])
        elif tag.startswith("KEY"):
            role, a = "key", int(tag[3:])
        recs.append((e.pos[0] + origin[0], e.pos[1] + origin[1], SIZE[e.kind], e.kind, G(f"{layer}|{role}"), a, b, t, e.id))

    kinds = {"arith": 0, "decider": 1, "selector": 2, "const": 3, "panel": 4}
    n = len(recs)
    buf = bytearray()
    for x, y, (w, h), k, g, a, b, t, _ in recs:
        buf += struct.pack("<ffBBHHBBH", x, y, w, h, g, a & 0xFFFF, b, kinds[k], t)
    (OUT / "layout.bin").write_bytes(bytes(buf))
    ticks = [r[7] for r in recs]
    meta = {"n": n, "rec": 18, "fmt": "x:f32 y:f32 w:u8 h:u8 group:u16 a:u16 b:u8 kind:u8 tick:u16",
            "groups": groups, "kinds": list(kinds), "period": info["period"], "t_kv": t_kv,
            "commit": info["commit"], "maxTick": max(ticks)}
    (OUT / "layout.json").write_text(json.dumps(meta))
    print(f"layout: {n} entities, {len(groups)} groups, ticks 0..{max(ticks)} (period {info['period']})")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    cfg = spec.Config.load(MODEL / "config.json")
    P = pickle.load(open(MODEL / "int_params.pkl", "rb"))
    export_weights(cfg, P)
    if CIRC_CACHE.exists():
        c, info = pickle.load(open(CIRC_CACHE, "rb"))
    else:
        c, info = build_gpt(P, cfg)
        CIRC_CACHE.parent.mkdir(parents=True, exist_ok=True)
        pickle.dump((c, info), open(CIRC_CACHE, "wb"))
    origin = json.loads((ROOT / "blueprints" / "v3_world_info.json").read_text())["origin"]
    export_layout(c, info, origin)


if __name__ == "__main__":
    main()
