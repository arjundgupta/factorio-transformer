"""Build the scroll edition of the page: site/scroll.html from site/factoriogpt.md, as scroll scenes (the front page,
site/index.html, is the inline edition: build_inline.py, which uses the data this script writes).

  .venv/bin/python site/build_site.py

The markdown is split into sections (## N. Title) and scenes (### Heading + <!-- scene: ITEM; ITEM -->). On wide
screens each scene's short text stays pinned while its visual on the right (the panel) builds step by step; on phones
the panel sits on top and the text scrolls under it. ITEM is one of
  VIS A-B / VIS A        steps A..B of a visual drawn in code (app/scroll/scenes/VIS.mjs)
  clock scrub N          a visual scrubbed by scroll, over N screens
  world STEP STEP ...    the real map (shot:NAME, view:NAME, toy:NAME), one shared camera that flies between steps
  chart NAME | widget NAME | video NAME
Inside a scene the page shows only the text: images, tables, videos and widget comments in the markdown are for the
plain-Markdown edition of the post. <details> deep dives become flow blocks after their scene.

Writes scroll.html, assets/app/meta.json (screenshots, views, world steps), assets/app/data.json (widget data), the
1280 px WebP copies of the screenshots (assets/shots/sm/), and runs scenes_export.mjs (the scenes' real numbers).
"""
from __future__ import annotations

import hashlib
import html as H
import json
import os
import re
import struct
import subprocess

import sys

import numpy as np
from PIL import Image

import build_html as B

sys.path.insert(0, str(B.ROOT.parent / "harness"))
from bleed import bleed  # noqa: E402  (harness/bleed.py)

ROOT = B.ROOT
SHOTS = ROOT / "assets" / "white" / "shots"     # the cut-out photos (harness/matte_capture.py)

# ---- where each screenshot was taken (harness/hq_capture.py FRAMES): centre x, y in tiles, zoom, capture w, h
CAPTURE = {
    "v3_full": (-184, 965, 0.18, 8192, 2300),
    "v3_neuron": (-874.5, 780.5, 4.0, 1600, 900),
    "v3_neurons_block": (-868, 787, 1.6, 1920, 1080),
    "v3_embedding": (-884, 787, 2.0, 1600, 900),
    "v3_norm": (-879.5, 786.5, 2.0, 1600, 1200),
    "v3_attention_kv": (-840, 786, 1.4, 1920, 1080),
    "v3_softmax": (-769, 798, 1.2, 1920, 1400),
    "v3_head": (501.5, 787, 1.6, 1920, 1080),
    "v3_detok": (510, 796.5, 2.2, 1600, 2816),
    "v3_controller": (-886, 797, 2.2, 1126, 2816),
    "v3_keyboard": (-870, 770, 1.3, 1920, 520),
    "v3_power_lanes": (-617, 792, 0.6, 1920, 1080),
    "v3_layer0": (-795, 921, 0.44, 2400, 4050),
    "v3_section": (-700, 860, 0.5, 3840, 2160),
    "world_context": (-185, 575, 0.13, 6000, 5000),
    "trainer_full": (-163, 508, 0.24, 2048, 2048),
    "trainer_display": (-282, 632, 3.0, 1600, 600),
    # small circuits built for the page in the test world, outside the mapped area (x ~700)
    "toy_dot": (706, -7, 3.0, 1152, 672),
    "toy_factory": (755, -1.5, 2.0, 2176, 832),
    "toy_types": (710.5, 3, 3.0, 2016, 480),
    "toy_tokens": (707.5, 9.5, 3.0, 1536, 288),
    "toy_sum": (722.5, -8, 3.0, 672, 576),
    "toy_max": (724, 2.75, 3.0, 960, 528),
}
PLACE = {
    "v3_full": "the GPT", "v3_embedding": "embedding", "v3_attention_kv": "layer 1 · attention",
    "v3_softmax": "layer 1 · softmax", "v3_neuron": "layer 1 · one neuron", "v3_neurons_block": "layer 1 · q, k, v",
    "v3_norm": "RMSNorm", "v3_head": "output head", "v3_detok": "detokenizer",
    "v3_controller": "controller", "v3_keyboard": "keyboard", "v3_layer0": "one full layer",
    "v3_section": "layers 1 and 2", "v3_power_lanes": "power and wires", "world_context": "the world",
    "trainer_full": "the trainer", "trainer_display": "the trainer · its display",
    "toy_dot": "the same circuit, in the game", "toy_factory": "a small factory", "toy_types": "four combinators on red and green wires", "toy_tokens": "five tokens, five signals", "toy_sum": "two sources, one wire", "toy_max": "select max",
}


def world_rect(name):
    """Screenshot footprint in world tiles [x0, y0, w, h]."""
    x, y, z, w, h = CAPTURE[name]
    wt, ht = w / (32 * z), h / (32 * z)
    return [x - wt / 2, y - ht / 2, wt, ht]


# Labels over the screenshots (data/annotations.json): boxes from entity positions in the world, details from each
# entity's actual settings. Box colours match the palette; text uses a darker shade of the same hue.
ANNF = json.loads((ROOT / "data" / "annotations.json").read_text())
FILL = ANNF["_colours"]
TEXT = {"weight": "#7048e8", "resid": "#1c7ed6", "key": "#c2620e", "opt": "#cc5d00", "good": "#2b8a3e", "grey": "#999999",
        "red": "#c9372c", "green": "#2f8f46"}


# Every labelled part is coloured by what kind of thing it is, the same everywhere on the page: each combinator in a
# darker take on its colour in the game (constant red, arithmetic blue, decider amber, selector green), displays
# purple, power grey, and a whole region (a layer, a build, attention, the MLP) in ink.
KIND_HUE = {"const": "#c2501d", "arith": "#2456a4", "decider": "#a5770f", "selector": "#2e7d3c", "display": "#6a4c93",
            "power": "#6b6b6b", "region": "#141414"}
KIND = [   # (first match wins) words in a label's name -> its kind
    ("const", ("constant", "letter tables", "31 keys", "“")),
    ("decider", ("decider", "memory cell", "write pulse", "staircase", "key gate", "done flag", "letter code")),
    ("selector", ("selector", "clock")),
    ("arith", ("arithmetic", "rescale", "neurons", "sum of squares", "mean square", "scores", "output head", "phase", "position register")),
    ("display", ("display", "screen", "target", "prediction", "letter bus")),
    ("power", ("substation", "pole", "lane")),
]


def kind_of(label):
    low = label.lower()
    return next((k for k, words in KIND if any(w in low for w in words)), "region")


# the rest (a factory's machines, a layer's parts, the builds) each get one of these, in order, so no two in a picture
# share a colour; muted, and apart from the part colours above
REGION_HUES = ["#1f7a7a", "#8e3b6e", "#4f6d8a", "#6b7a2a", "#8a5a3c", "#3f3f9a", "#7a6a52"]


def ann(name):
    out, r = [], 0
    for a in ANNF.get(name, []):
        a = dict(a)
        cname = a["c"]
        a["c"], a["tc"] = FILL.get(cname, cname), TEXT.get(cname, "#999999")
        a["kind"] = kind_of(a["k"])
        if a["kind"] == "region":
            a["hue"] = REGION_HUES[r % len(REGION_HUES)]; r += 1
        else:
            a["hue"] = KIND_HUE[a["kind"]]
        out.append(a)
    return out


unknown = set(ANNF) - set(CAPTURE) - {"_about", "_colours"}
assert not unknown, f"annotations for unknown shots: {unknown}"

# Real-game moments (harness/capture_moments.py; it needs a player in the game): the page uses each once its picture
# exists (build_inline.py), and keeps the stops it has until then. name -> [width, height]
MOMENTS_DIR = ROOT / "assets" / "white" / "moments"
MOMENTS = {p.stem: list(Image.open(p).size) for p in sorted(MOMENTS_DIR.glob("*.webp")) if not p.stem.endswith(".sm")} if MOMENTS_DIR.exists() else {}
# The attention photos re-shot at layer 3 (capture_moments.py attn3, soft3), where the drawings' numbers come from:
# they stand in for layer 1's once they exist. Layer 3 is layer 1 moved 342 tiles right (KV_X0 below: -515 and -857).
ALIAS = {}
for _n in ("v3_attention_kv", "v3_softmax"):
    if (SHOTS / f"{_n}_l3.avif").exists():
        _x, _y, _z, _w, _h = CAPTURE[_n]; CAPTURE[_n + "_l3"] = (_x + 342, _y, _z, _w, _h); PLACE[_n + "_l3"] = PLACE[_n].replace("layer 1", "layer 3")
        ANNF[_n + "_l3"] = [dict(a, box=[a["box"][0] + 342, *a["box"][1:]]) for a in ANNF[_n]]
        ALIAS[_n] = _n + "_l3"

# Regions of v3 along x (labels on the zoomed-out map). Layer k's KV-cache write deciders start at these x positions;
# a layer is 171 tiles wide.
KV_X0 = [-857, -686, -515, -342, -171, 0, 171, 344]
# each layer's entities run from 23 tiles left of its KV grid to 148 right of it (measured on assets/machine/layout.bin),
# so that is where the dividers go, and a layer's name sits over the middle of that span
REGIONS = [["Embed", -880]] + [[f"L{i + 1}", x + 62.5] for i, x in enumerate(KV_X0)] + [["Head", 503]]
BOUNDS = [x - 23 for x in KV_X0] + [KV_X0[-1] + 150]
# The four builds in the world: label position in tiles (above each build)
BUILDS = [["prototype", 112, -24], ["1M version", -48, 116], ["trainer", -176, 372], ["the GPT", -184, 752]]
pyr = json.loads((ROOT / "assets" / "map" / "meta.json").read_text()) if (ROOT / "assets" / "map" / "meta.json").exists() else None
WORLD = [pyr["x0"], pyr["y0"], pyr["w"], pyr["h"]] if pyr else [-954, -62, 1536, 1280]
V3 = world_rect("v3_full")


def screen_rect():
    """v3's screen: the bounding box of its 768 display panels (site/assets/machine/layout.bin, role 'panel')."""
    lm = json.loads((ROOT / "assets" / "machine" / "layout.json").read_text())
    buf = (ROOT / "assets" / "machine" / "layout.bin").read_bytes()
    roles = [g.split("|")[1] for g in lm["groups"]]
    x0 = y0 = 1e9
    x1 = y1 = -1e9
    for i in range(lm["n"]):
        x, y, w, h, g = struct.unpack_from("<ffBBH", buf, i * 18)
        if roles[g] in ("panel", "screen"):
            x0, y0, x1, y1 = min(x0, x - w / 2), min(y0, y - h / 2), max(x1, x + w / 2), max(y1, y + h / 2)
    return [x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8]


# Camera views (world tiles [x0, y0, w, h]); v0, v1 and the trainer from their entities' extents (read over RCON)
_wc = world_rect("world_context")
# v3path: the whole GPT again, with a token passing through it (app/scroll/scenes/worldcam.mjs); parts: one of each
# combinator and a substation, at the controller's corner (the GPT's display panels are all in its screen, far below);
# screentop: the screen's top row of panels, close enough to read, the camera then reading along it (VIEW_PAN)
VIEWS = {"world": [_wc[0], _wc[1] + 22, _wc[2], _wc[3] - 30],   # the captured world, without its empty top rows
         "v3": V3, "v3path": V3, "screen": screen_rect(), "screentop": [-891.2, 1065.4, 20, 12], "parts": [-893.6, 775.2, 16, 9],
         "v0": [26, -8, 160, 132], "v1": [-295, 112, 512, 258], "trainer": [-292, 372, 256, 272]}
VIEW_TITLE = {"world": "the world", "v3": "the GPT · 1,418 × 394 tiles", "v3path": "the GPT · 1,418 × 394 tiles", "screen": "the screen: 768 display panels",
              "screentop": "the screen's top row", "parts": "the parts, in the build",
              "v0": "the prototype · 17K parameters", "v1": "the 1M-parameter version", "trainer": "the trainer"}
# a view's labelled parts, as a screenshot's (boxes in world tiles, from the entities' positions and sizes in the world:
# captures/vec/entities.json; what each is set to, from its settings there)
VIEW_ANN = {"parts": [
    {"box": [-887, 778, 1, 1], "k": "Constant combinator", "t": "holds numbers"},
    {"box": [-886, 778, 2, 1], "k": "Arithmetic combinator", "t": "set to ×"},
    {"box": [-889, 780, 2, 1], "k": "Decider combinator", "t": "set to >"},
    {"box": [-889, 778, 2, 1], "k": "Selector combinator", "t": "reads the game tick"},
    {"box": [-892, 776, 2, 2], "k": "Substation", "t": "power"},
]}
# the whole GPT, labelled: each layer's attention and MLP (layer 1's numbered, the other seven tinted the same: they are
# identical), the embedding and output head at its ends, the keyboard and the screen. Boxes from the layer close-up
# (v3_layer0: attention 93 tiles from x -876, MLP 31 from x -741) repeated at the layer pitch, 171 tiles
_LP, _att, _mlp = 171, "#1f7a7a", "#8e3b6e"
VIEW_ANN["v3"] = [
    {"box": [-876, 778, 93, 286], "k": "Attention", "t": "in each layer: looks back at earlier tokens", "kind": "region", "hue": _att, "fill": 1},
    {"box": [-741, 778, 31, 286], "k": "MLP", "t": "in each layer: works on one token", "kind": "region", "hue": _mlp, "fill": 1},
    {"box": [-895, 778, 15, 286], "k": "Embedding", "t": "a token in, 288 numbers out", "kind": "region", "hue": "#4f6d8a", "fill": 1},
    {"box": [494, 778, 33, 286], "k": "Output head", "t": "a score for every token", "kind": "region", "hue": "#6b7a2a", "fill": 1},
    {"box": [-890, 768, 38, 10], "k": "Keyboard", "t": "your question goes in", "kind": "region", "hue": "#8a5a3c", "fill": 1},
    {"box": [-891, 1067, 80, 95], "k": "Screen", "t": "the answer comes out", "kind": "display", "hue": "#6a4c93", "fill": 1},
] + [dict(box=[x0 + _LP * L, 778, w, 286], k=k, t="", kind="region", hue=h, fill=1, same=j, extra=1)
     for L in range(1, 8) for j, (k, x0, w, h) in enumerate((("Attention", -876, 93, _att), ("MLP", -741, 31, _mlp)))]
for _a in VIEW_ANN["parts"]:
    _a["kind"] = kind_of(_a["k"]); _a["hue"] = KIND_HUE[_a["kind"]]
# a view the camera reads along once it has landed: how far right it goes (tiles). The screen's top row holds the
# prompt and then the answer, "DO YOU LIKE IRON? YES! IRON PLATES ARE MY FAVORITE THING.", 70 tiles long (read off
# the render, captures/vec/panels.json)
VIEW_PAN = {"screentop": 52}
# a screenshot whose stop is about one part of it: the camera frames that (one row of the KV grid, [x, y, w, h] in tiles)
FOCUS = {"v3_attention_kv": [-860, 781.5, 38, 15]}   # (the labelled row with a few rows either side: it reads as a grid)
# a stop that is not about wiring (a screenshot, or a view): its power cables are drawn at this strength, so they don't
# cross the subject (where the page draws the wires as vectors: the photos' copies without them, the map zoomed in)
TIGHT = {"trainer_full"}   # pictures shown cut to their labelled parts (the trainer's empty power grid left out)
COPPER = {"v3_head": .35, "trainer_display": .35, "parts": .35, "screentop": .35}


# ---- page copies: at most 2,400 px wide (assets/white/shots/md/, and vec/md/ for the copies without rendered wires). The
# page loads the 1,280 px copy first and one of these only when it is drawn larger than that; the full pictures (4,096 px
# and up) and the 128 px-per-tile masters only when zoomed in past these (the explorer, a pinch)
MD = 2400


def md_shots():
    for src_dir in (SHOTS, SHOTS / "vec"):
        dst_dir = src_dir / "md"; dst_dir.mkdir(exist_ok=True)
        for f in sorted(src_dir.glob("*.avif")):
            dst = dst_dir / f.name
            if f.stem not in CAPTURE:
                continue
            if dst.exists() and dst.stat().st_mtime >= f.stat().st_mtime:
                continue
            im = Image.open(f)
            if im.width <= MD * 1.15:
                dst.unlink(missing_ok=True); continue        # (small enough as it is)
            sm = np.asarray(im.convert("RGBA").resize((MD, round(im.height * MD / im.width)), Image.LANCZOS))
            Image.fromarray(bleed(sm), "RGBA").save(dst, "AVIF", quality=74, speed=6)   # (bleed: colour under the transparent pixels)
            print(f"  md copy: {f.relative_to(SHOTS)} {im.width} -> {MD} px")


# ---- small copies of the screenshots (phones, and the first frame while the full one loads). The cut-out captures
# (harness/matte_capture.py) write their own transparent NAME.webp and sm/NAME.webp; this only covers older JPEGs.
def small_shots():
    (SHOTS / "sm").mkdir(exist_ok=True)
    for jpg in sorted(SHOTS.glob("*.jpg")):
        if (SHOTS / f"{jpg.stem}.avif").exists():
            continue
        dst = SHOTS / "sm" / f"{jpg.stem}.webp"
        if dst.exists() and dst.stat().st_mtime >= jpg.stat().st_mtime:
            continue
        im = Image.open(jpg)
        w = min(1280, im.width)
        im.convert("RGB").resize((w, round(im.height * w / im.width)), Image.LANCZOS).save(dst, quality=80, method=6)



# ---- the markdown: hero, then sections of scenes
md = (ROOT / "factoriogpt.md").read_text()
md = re.sub(r"^---.*?---\s*", "", md, flags=re.S)
_, rest = md.split("## Contents", 1)
rest = rest.split("\n---\n", 1)[1]                                   # drop the markdown contents list

SHORT = {1: "Factorio", 2: "Neural network → Factorio", 3: "Overview", 4: "Tokens", 5: "Embeddings", 6: "Attention", 7: "MLP and RMSNorm",
         8: "Next token", 9: "The screen", 10: "The clock", 11: "Training",
         12: "Training in Factorio", 13: "What's next"}
CUSTOM = set()            # visuals drawn in code that the page imports
DOMVIS = {}               # chart:/widget:/video: layers, in order of first use
WORLD_STEPS = []
QUOTED = ["TELL ME A JOKE", "DO YOU LIKE IRON?", "WHAT IS YOUR NAME?", "WHAT DO YOU THINK OF TRAINS?", "I AM SAD", "HI"]


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def parse_items(marker):
    items = []
    for it in [s.strip() for s in marker.split(";") if s.strip()]:
        parts = it.split()
        vis = parts[0]
        if vis == "world":
            start = len(WORLD_STEPS)
            for st in parts[1:]:
                kind, name = st.split(":", 1)
                assert kind in ("shot", "view", "toy"), st
                key = ALIAS.get(f"toy_{name}" if kind == "toy" else name, f"toy_{name}" if kind == "toy" else name)
                if kind == "view":
                    assert key in VIEWS, f"unknown view {key}"
                else:
                    assert key in CAPTURE, f"unknown shot {key}"
                WORLD_STEPS.append({"kind": kind, "name": key})
            items.append({"vis": "world", "from": start, "n": len(parts) - 1})
        elif vis == "text":   # (a scene of words only)
            continue
        elif vis in ("chart", "widget", "video"):
            key = f"{vis}:{parts[1]}"
            DOMVIS.setdefault(key, parts[1])
            items.append({"vis": key, "from": 0, "n": 1})
        elif len(parts) > 2 and parts[1] == "scrub":
            CUSTOM.add(vis)
            items.append({"vis": vis, "from": 0, "n": int(parts[2]), "scrub": True})
        else:
            CUSTOM.add(vis)
            a, _, b = parts[1].partition("-")
            items.append({"vis": vis, "from": int(a), "n": int(b or a) - int(a) + 1})
    return items


EDIT = os.environ.get("FG_EDIT") == "1"   # edit mode (edit_server.py): mark each piece of text with its source


def ed(html, file, old, val=None):
    """Edit mode: tag the first element of html with where its text comes from (file, the exact source, the part to edit)."""
    if not EDIT:
        return html
    a = f' data-ef="{H.escape(file)}" data-eo="{H.escape(old)}" data-ev="{H.escape(old if val is None else val)}"'
    return re.sub(r"^(\s*<[a-z0-9]+)", lambda m: m.group(1) + a, html, count=1)




def scene_text(body, pq=False):
    """The page shows only a scene's prose: images, tables, videos, captions and widget comments are markdown-only."""
    keep, skip_caption = [], False
    for line in body.split("\n"):
        s = line.strip()
        if s.startswith(("![", "|", "<video", "<!--", "---")):
            skip_caption = s.startswith(("![", "<video"))
            continue
        if skip_caption and re.fullmatch(r"\*[^*].*\*", s):
            skip_caption = False
            continue
        if s:
            skip_caption = False
        keep.append(line)
    blocks = [b.strip() for b in re.split(r"\n\s*\n", "\n".join(keep)) if b.strip()]
    out = "\n".join(ed(B.md_html(b), "factoriogpt.md", b) for b in blocks)
    for q in QUOTED:
        cls = "prompt pq" if pq and q == "TELL ME A JOKE" else "prompt"   # pq: the attention scene follows the reader's prompt
        out = re.sub(r'(?<![\w>])"' + re.escape(q) + '"', f'“<span class="{cls}">{q}</span>”', out)
    return out


def glance(block):
    """The appendix: its table as a grid of figures."""
    rows = re.findall(r"^\| (?!---)([^|]+?) \| ([^|]+?) \|$", block, flags=re.M)
    cells = "".join(f'<div class="g"><div class="k">{H.escape(k)}</div><div class="v">{B.md_html(v).removeprefix("<p>").removesuffix("</p>")}</div></div>'
                    for k, v in rows if k.strip())
    title = re.search(r"<summary><b>(.*?)</b></summary>", block).group(1)
    return f'<div class="flow"><div class="glance"><div class="gt">{H.escape(title.split(": ")[-1].capitalize())}</div>{cells}</div></div>'


def deep_dive(block):
    if "at a glance" in block.lower():
        return glance(block)
    h = B.md_html(block.replace("<details>", '<details markdown="1">'))
    if EDIT:   # each plain paragraph of a deep dive, editable in place
        inner = re.sub(r"^<details>\s*<summary>.*?</summary>|</details>\s*$", "", block.strip(), flags=re.S)
        for par in re.split(r"\n\s*\n", inner):
            par = par.strip()
            if not par or par[0] in "|<-!`*" or par[:2].isdigit() or "\n" in par and par.lstrip()[0] in "|-":
                continue
            ph = B.md_html(par)
            if ph.startswith("<p>") and h.count(ph) == 1:
                h = h.replace(ph, ed(ph, "factoriogpt.md", par), 1)
    h = re.sub(r"<p>\s*<img [^>]*>\s*</p>", "", h)                       # hand-drawn figures: markdown edition only
    h = re.sub(r"<img [^>]*>", "", h)
    if "<img" in block:
        h = re.sub(r"<p><em>[^<]*</em></p>", "", h)
    return f'<div class="flow">{h}</div>'


sections, toc = [], ['<a class="s" href="#top" data-sec="top" data-scene="top">Start</a>']
for chunk in re.split(r"^## ", rest, flags=re.M)[1:]:
    head, _, body = chunk.partition("\n")
    m = re.match(r"(\d+)\. (.*)", head.strip())
    num, stitle = int(m.group(1)), m.group(2)
    sid = slug(f"{num}-{stitle}")
    out, links = [], []
    for k, sc in enumerate(re.split(r"^### ", body, flags=re.M)[1:]):
        heading, _, sbody = sc.partition("\n")
        heading = heading.strip()
        marker = re.search(r"<!-- scene: (.*?) -->", sbody)
        assert marker, f"scene without a marker: {heading}"
        notext = "; notext" in marker.group(1)
        items = parse_items(marker.group(1).replace("; notext", ""))
        total = sum(1 if it.get("scrub") else it["n"] for it in items)
        height = (items[0]["n"] if items and items[0].get("scrub") else total) or 1   # (a scene of words only takes one step)
        dives = re.findall(r"<details>.*?</details>", sbody, flags=re.S)   # <details data-md>: the markdown edition's copy of a deep-dive scene
        prose = re.sub(r"<details( data-md)?>.*?</details>", "", sbody, flags=re.S)
        scid = f"{sid}--{slug(heading)}"
        kicker = ""
        pq = any(it["vis"] == "attn" for it in items)
        out.append(f'<div class="scene{" notext" if notext else ""}" id="{scid}" data-sec="{sid}" data-items=\'{json.dumps(items)}\' style="--n:{height}">'
                   + (f'<div class="pin"><h3 class="sr">{H.escape(heading)}</h3></div></div>' if notext else
                   f'<div class="pin">{kicker}{ed(f"<h3>{H.escape(heading)}</h3>", "factoriogpt.md", f"### {heading}" + chr(10) + marker.group(0), heading)}{scene_text(prose, pq)}</div></div>'))
        out.extend(deep_dive(d) for d in dives)
        links.append(f'<a href="#{scid}" data-scene="{scid}">{H.escape(heading)}</a>')
    # contents: the section (jumps to its first scene); its scenes show while it is the current one
    toc.append(f'<a class="s" href="{links[0].split(chr(34))[1]}" data-sec="{sid}" data-scene="{links[0].split(chr(34))[3]}">{SHORT[num]}</a>'
               + (f'<div class="sub" data-sec="{sid}">{"".join(links)}</div>' if len(links) > 1 else ""))
    sections.append(f'<section class="sec" id="{sid}">{"".join(out)}</section>')

# ---- the visuals' DOM layers (charts, widgets, videos), moved into the panel by the page
VIDEO_TITLE = {"chat_v3_realtime": "real time · “DO YOU LIKE IRON?”", "trainer_learning": "the trainer learning, from scratch to step 4,500", "flyover_v3": "fly-over: keyboard to output head"}


def video_tag(name):
    sm = f' data-sm="assets/white/video/{name}.sm.mp4"' if (ROOT / "assets" / "white" / "video" / f"{name}.sm.mp4").exists() else ""
    w, h = Image.open(ROOT / "assets" / "white" / "video" / f"{name}.jpg").size
    return (f'<video src="assets/white/video/{name}.mp4"{sm} data-poster="assets/white/video/{name}.jpg" data-w="{w}" data-h="{h}" '
            f'muted loop playsinline preload="none"></video>')


layers = []
for key, name in DOMVIS.items():
    kind = key.split(":")[0]
    inner = B.chart_svg(name) if kind == "chart" else {"tokenizer": B.TOKW, "attention": B.ATTW}.get(name, "") if kind == "widget" else video_tag(name)
    title = VIDEO_TITLE.get(name, "") if kind == "video" else ""
    layers.append(f'<div class="vlayer {kind}l" data-vis="{key}" data-title="{H.escape(title)}">{inner}</div>')

# ---- meta: everything the visuals need about the world
md_shots()
shots = {n: {"rect": world_rect(n), "ann": ann(n), "place": PLACE.get(n, ""), "have": (SHOTS / f"{n}.avif").exists() or (SHOTS / f"{n}.jpg").exists(),
             "hd": (SHOTS / "hd" / f"{n}.avif").exists(),
             "vec": (SHOTS / "vec" / f"{n}.avif").exists(),
             "md": (SHOTS / "md" / f"{n}.avif").exists(), "vmd": (SHOTS / "vec" / "md" / f"{n}.avif").exists(),
             # px: how wide the sharpest copy is (the master, else the full picture), so a view knows how far in it can go
             "px": Image.open(SHOTS / "hd" / f"{n}.avif").width if (SHOTS / "hd" / f"{n}.avif").exists() else Image.open(SHOTS / f"{n}.avif").width if (SHOTS / f"{n}.avif").exists() else 0,
             **({"focus": FOCUS[n]} if n in FOCUS else {}), **({"copper": COPPER[n]} if n in COPPER else {}), **({"tight": True} if n in TIGHT else {})} for n in CAPTURE}   # hd/: the 128 px-per-tile master, fetched only when zoomed past the page copy; vec/: a copy without its rendered wires, for the views that draw them as vectors (harness/vectors.py)
# The small circuits' pictures were upscaled outside the game (2026-11) and four came back reframed (toy_dot kept its
# framing, but its parts are measured too, so each outline hugs the machine and not its one-tile footprint). Each keeps its
# centre and width in the toy area but takes the new picture's proportions, and its labelled parts are measured on
# the new picture: (picture size in px, one box [x0, y0, x1, y1] in px per label, in the labels' order).
REDRAWN = {
    "toy_dot": ((2688, 1568), [[444, 339, 675, 554], [444, 1021, 675, 1230], [1139, 743, 1539, 1018], [2019, 521, 2238, 780]]),
    "toy_types": ((1584, 672), [[67, 295, 265, 497], [354, 212, 610, 578], [693, 212, 907, 556], [986, 212, 1236, 576], [1327, 315, 1517, 541], [830, 20, 952, 208]]),
    "toy_sum": ((1152, 928), [[177, 137, 340, 302], [176, 612, 338, 778], [819, 279, 971, 458]]),
    "toy_max": ((1376, 768), [[134, 289, 277, 416], [561, 258, 812, 423], [968, 256, 1103, 415]]),
    "toy_tokens": ((1584, 672), [[123, 228, 263, 477], [428, 228, 568, 477], [723, 228, 863, 477], [1036, 228, 1176, 477], [1336, 228, 1477, 477]]),
}
for n, ((pw, ph), boxes) in REDRAWN.items():
    rx, ry, rw, rh = shots[n]["rect"]
    t = rw / pw                                   # tiles per picture px
    ry += rh / 2 - ph * t / 2
    shots[n]["rect"] = [rx, ry, rw, ph * t]
    assert len(boxes) == len(shots[n]["ann"]), n
    for a_, (x0, y0, x1, y1) in zip(shots[n]["ann"], boxes):
        m_ = pw * .006                            # a little air around each part
        a_["box"] = [round(v, 3) for v in (rx + (x0 - m_) * t, ry + (y0 - m_) * t, (x1 - x0 + 2 * m_) * t, (y1 - y0 + 2 * m_) * t)]
# the "Random technical details" page (details.md) draws scenes of its own: they load with the rest
for _v in re.findall(r"<!-- scene: (\w+) \d", (ROOT / "details.md").read_text()):
    CUSTOM.add(_v)
meta = {"shots": shots, "V3": V3, "WORLD": WORLD, "regions": REGIONS, "bounds": BOUNDS, "builds": BUILDS,
        "views": VIEWS, "viewTitles": VIEW_TITLE, "viewAnn": VIEW_ANN, "viewPan": VIEW_PAN, "copper": COPPER, "moments": MOMENTS, "alias": ALIAS, "worldSteps": WORLD_STEPS, "custom": sorted(CUSTOM),
        "hero": {"video": video_tag("chat_v3_joke")}}
(ROOT / "assets" / "app").mkdir(parents=True, exist_ok=True)
meta_json = json.dumps(meta, separators=(",", ":"), ensure_ascii=False)
(ROOT / "assets" / "app" / "meta.json").write_text(meta_json)
data_json = json.dumps(B.data, separators=(",", ":"))
(ROOT / "assets" / "app" / "data.json").write_text(data_json)

# scene data (real numbers, default prompt)
r = subprocess.run(["node", str(ROOT / "scenes_export.mjs")], capture_output=True, text=True)
assert r.returncode == 0, "scenes_export.mjs failed:\n" + r.stderr
print(r.stdout.strip().split("\n")[-1])
scenes_json = (ROOT / "assets" / "app" / "scenes.json").read_bytes()

# ---- page code: hashed URLs (?v=) for the stylesheets and every module, via an import map
CODE = (["app/base.css", "app/machine.css", "app/scroll/page.css"]
        + sorted(str(p.relative_to(ROOT)) for p in (ROOT / "app" / "scroll").rglob("*.mjs") if p.name != "test.mjs")
        + ["app/stage.mjs", "app/widgets.mjs", "machine/machine.mjs", "machine/engine.mjs"])
ver = {f: hashlib.sha256((ROOT / f).read_bytes()).hexdigest()[:10] for f in CODE}
for k, b in (("data", data_json.encode()), ("meta", meta_json.encode()), ("scenes", scenes_json)):
    ver[k] = hashlib.sha256(b).hexdigest()[:10]
# the old map component hosts "Ask v3" (app/stage.mjs) and wants these under its own names
host = {"_data": f"assets/app/data.json?v={ver['data']}", "_v3": V3, "_world": WORLD, "_regions": REGIONS, "_bounds": BOUNDS,
        "_builds": BUILDS, "world_context": {"rect": world_rect("world_context")}}
urls = {"meta": f"assets/app/meta.json?v={ver['meta']}", "scenes": f"assets/app/scenes.json?v={ver['scenes']}", "data": host["_data"]}
importmap = {"imports": {f"./{f}": f"./{f}?v={ver[f]}" for f in CODE if f.endswith(".mjs")}}
css_links = "\n".join(f'<link rel="stylesheet" href="{f}?v={ver[f]}">' for f in CODE if f.endswith(".css"))

H1 = "An 8.5M-parameter fixed-point transformer built from Factorio combinators"
BYLINE = "November 2026"
# the opening: the title, then the in-game screen answering, then the prompt
hero = f"""<header class="top" id="top">
{ed(f'<h1>{H1}</h1>', "build_site.py", H1)}
{ed(f'<div class="byline">{BYLINE}</div>', "build_site.py", BYLINE)}
<div class="hfig">
<figure id="hscreen"><div class="hvid">{video_tag("chat_hero").replace('preload="none"', 'autoplay preload="metadata"').replace(' data-poster=', ' poster=').replace('<video ', '<video style="aspect-ratio:' + "/".join(map(str, Image.open(ROOT / "assets/white/video/chat_hero.jpg").size)) + '" ')}</div></figure>
<form class="ask" id="askform" autocomplete="off"><input id="askin" maxlength="31" placeholder="TELL ME A JOKE" spellcheck="false" autocapitalize="characters" enterkeyhint="go" aria-label="Your prompt"><button type="submit">Run it <span aria-hidden="true">→</span></button></form>
</div>
</header>"""

TITLE = "An 8.5M-parameter fixed-point transformer built from Factorio combinators"
DESC = ("A real transformer with attention, a KV cache and a 768-token BPE vocabulary, built from 100,093 vanilla Factorio "
        "entities and checked bit-for-bit against a reference. A smaller sibling trains itself inside the game.")
MACHINE = """<div class="game" id="game">
  <canvas id="cam" role="img" aria-label="The Factorio world"></canvas>
  <div class="ann" id="ann"></div>
  <div class="ctl"><button class="back" type="button" title="Back to this part">↺ back</button><button class="zout" type="button" aria-label="Zoom out">−</button><button class="zin" type="button" aria-label="Zoom in">+</button><a id="gopen" href="#" target="_blank" rel="noopener" title="Open the screenshot full size" aria-label="Open the screenshot full size">↗</a></div>
  <button class="gclose" type="button" aria-label="Close">✕</button>
  <div class="diag empty" id="diag" hidden></div>
</div>
<div class="machine" id="machine" role="dialog" aria-label="The model, running your prompt">
  <div class="m-top"><div class="m-title"><span id="m-status" aria-live="polite"></span><small id="m-sub"></small><button id="m-skip" type="button" hidden>Fast-forward to the reply</button></div>
  <div class="m-ctl"><div class="m-seg" role="group" aria-label="Speed"><button type="button" data-s="1">1×</button><button type="button" data-s="4">4×</button><button type="button" data-s="16">16×</button></div><button type="button" id="m-pause" aria-label="Pause">❚❚</button><button type="button" id="m-follow">Follow</button><button type="button" id="m-details">Details</button><button type="button" id="m-close" aria-label="Close">✕</button></div></div>
  <div class="m-bottom"><div class="m-top5" id="m-top"></div><div class="m-screen" id="m-screen"></div><div class="m-tick"><span id="m-tick"></span><div class="m-bar"><i id="m-play"></i></div><div class="m-legend" id="m-legend"><span><i style="background:#ff5caa"></i>RMSNorm</span><span><i style="background:#ff5252"></i>q, k, v</span><span><i style="background:#ffcc28"></i>KV write</span><span><i style="background:#ff9628"></i>scores</span><span><i style="background:#4896ff"></i>softmax</span><span><i style="background:#b07cff"></i>weighted v</span><span><i style="background:#28d6cc"></i>MLP</span><span><i style="background:#60e276"></i>head</span><span><i style="background:#c4beb2"></i>screen</span></div></div></div>
  <div class="m-tip" id="m-tip" hidden></div>
</div>"""

page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{TITLE}</title>
<meta name="description" content="{DESC}">
<meta name="theme-color" content="#fbfbfb">
<meta property="og:type" content="article">
<meta property="og:title" content="{TITLE}">
<meta property="og:description" content="No mods. 100,093 entities. A 768-token BPE vocabulary. Tested replies match a bit-exact reference.">
<meta property="og:image" content="assets/white/shots/v3_og.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="canonical" href="index.html">
<meta name="robots" content="noindex">
{css_links}
<script type="importmap">{json.dumps(importmap)}</script>
</head>
<body>
<a class="skip" href="#askin">Skip to the article</a>
<p class="classic-note" style="position:relative;z-index:31;margin:0;padding:8px 16px;background:#fff;border-bottom:1px solid #e4e4e4;font:14px/1.4 var(--serif);color:#4a4a4a;text-align:center">The classic edition of this article. <a href="index.html">Read the current one</a>.</p>
{hero}
<div class="pv">
<nav id="toc" aria-label="Contents">{"".join(toc)}</nav>
<main id="flow">
{"".join(sections)}
<footer>FactorioGPT · Factorio 2.1, base game · All numbers on this page come from the build's logs, measurements and verification runs, or are computed by the bit-exact reference of the model. Screenshots and videos are captured in-game.</footer>
</main>
<aside id="stage" aria-label="The scene for the text"><div class="panel"><div class="ttl" aria-live="polite"></div></div></aside>
</div>
<button id="tocbtn" type="button" aria-controls="toc" aria-expanded="false">Contents</button>
<div id="visdom" hidden>{"".join(layers)}</div>
{MACHINE}
<div id="tip" role="tooltip"></div>
<script type="application/json" id="meta">{json.dumps(host, separators=(",", ":"))}</script>
<script type="application/json" id="urls">{json.dumps(urls)}</script>
<script type="module" src="./app/scroll/main.mjs?v={ver['app/scroll/main.mjs']}"></script>{'<script type="module" src="./app/edit.mjs"></script>' if EDIT else ''}
</body>
</html>"""
# (the scroll edition itself is retired: the front page, build_side.py, is the only page; this writes the data it reads)
n_scenes = page.count('class="scene')
print(f"data for {n_scenes} scenes · world steps {len(WORLD_STEPS)} · "
      f"layers {len(DOMVIS)} · custom {sorted(CUSTOM)} · map tiles: {'yes' if pyr else 'no'}")
