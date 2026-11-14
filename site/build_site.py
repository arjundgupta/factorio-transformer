"""Build the web page: site/index.html from site/factoriogpt.md, charts, drawings and the in-game media.

  .venv/bin/python site/build_site.py

Wide screens: contents | text | a sticky stage (the game on top, the drawing or chart below) that the text drives
as you scroll. Phones: one column, figures in the text, screenshots with numbered labels that open full screen.
Content (markdown, figures, captions) comes unchanged from build_html.py; this file only arranges it.

Page code is in site/app/ (plain CSS and ES modules, no bundler) and site/machine/ ("Ask v3"); the build adds
content hashes so browsers never run a stale copy. It also writes assets/app/data.json (widget data) and the small
copies of the screenshots in assets/shots/sm/ (1280 px WebP) used on phones and while the full image loads.
"""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

from PIL import Image

import build_html as B

ROOT = B.ROOT
APP = ROOT / "app"
SHOTS = ROOT / "assets" / "shots"

# ---- sections from the shared body (h2 ids and order as in the markdown)
secs = []
for p in re.split(r'(?=<h2 id=")', B.body):
    m = re.match(r'<h2 id="([^"]+)"><span class="secnum">(\d+) /</span>', p)
    if m:
        p = re.sub(r"\s*<hr\s*/?>\s*$", "", p.strip())
        secs.append(f'<section class="sec" data-num="{m.group(2)}" id="s-{m.group(1)}">{p}</section>')
assert len(secs) == 17, len(secs)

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
}
PLACE = {
    "v3_full": "v3", "v3_embedding": "v3 · embedding", "v3_attention_kv": "v3 · layer 1 · attention",
    "v3_softmax": "v3 · layer 1 · softmax", "v3_neuron": "v3 · layer 1 · Q, K, V", "v3_neurons_block": "v3 · layer 1 · Q, K, V",
    "v3_norm": "v3 · RMSNorm", "v3_head": "v3 · output head", "v3_detok": "v3 · detokenizer",
    "v3_controller": "v3 · controller", "v3_keyboard": "v3 · keyboard", "v3_layer0": "v3 · layer 1",
    "v3_section": "v3 · layers 1 to 3", "v3_power_lanes": "v3 · power", "world_context": "the world",
    "trainer_full": "the trainer", "trainer_display": "the trainer · display",
}


def world_rect(name):
    """Screenshot footprint in world tiles [x0, y0, w, h]."""
    x, y, z, w, h = CAPTURE[name]
    wt, ht = w / (32 * z), h / (32 * z)
    return [x - wt / 2, y - ht / 2, wt, ht]


# Labels over the screenshots (site/data/annotations.json): boxes from entity positions in the world, details from
# each entity's actual settings. Box colours match the drawings' fills; text links use a darker shade of the same hue.
ANNF = json.loads((ROOT / "data" / "annotations.json").read_text())
FILL = ANNF["_colours"]
TEXT = {"weight": "#7048e8", "resid": "#1c7ed6", "key": "#c2620e", "opt": "#cc5d00", "good": "#2b8a3e", "grey": "#999999"}


def ann(name):
    out = []
    for a in ANNF.get(name, []):
        a = dict(a)
        cname = a["c"]
        a["c"], a["tc"] = FILL.get(cname, cname), TEXT.get(cname, "#999999")
        out.append(a)
    return out


# Regions of v3 along x, for labels on the zoomed-out map. Layer k's KV-cache write deciders start at these x
# positions in the world (read over RCON); a layer is 171 tiles wide.
KV_X0 = [-857, -686, -515, -342, -171, 0, 171, 344]
REGIONS = [["Embed", -880]] + [[f"L{i + 1}", x + 55] for i, x in enumerate(KV_X0)] + [["Head", 503]]
BOUNDS = [x - 30 for x in KV_X0] + [KV_X0[-1] + 141]
# The four builds in the world (entity clusters read over RCON): label position in tiles
BUILDS = [["v0", 112, -24], ["v1", -48, 116], ["trainer", -176, 372], ["v3", -184, 752]]
pyr = json.loads((ROOT / "assets" / "map" / "meta.json").read_text()) if (ROOT / "assets" / "map" / "meta.json").exists() else None
WORLD = [pyr["x0"], pyr["y0"], pyr["w"], pyr["h"]] if pyr else [-954, -62, 1536, 1280]

meta = {"_data": "", "_v3": world_rect("v3_full"), "_regions": REGIONS, "_bounds": BOUNDS, "_builds": BUILDS, "_world": WORLD}
for name in CAPTURE:
    meta[name] = {"place": PLACE.get(name, ""), "rect": world_rect(name), "ann": ann(name)}
unknown = set(ANNF) - set(CAPTURE) - {"_about", "_colours"}
assert not unknown, f"annotations for unknown shots: {unknown}"


# ---- small copies of the screenshots (phones, and the first frame on wide screens while the full one loads)
def small_shots():
    (SHOTS / "sm").mkdir(exist_ok=True)
    widths = {}
    for jpg in sorted(SHOTS.glob("*.jpg")):
        im = Image.open(jpg)
        widths[jpg.stem] = im.width
        dst = SHOTS / "sm" / f"{jpg.stem}.webp"
        if dst.exists() and dst.stat().st_mtime >= jpg.stat().st_mtime:
            continue
        w = min(1280, im.width)
        im.convert("RGB").resize((w, round(im.height * w / im.width)), Image.LANCZOS).save(dst, quality=80, method=6)
    return widths


WIDTHS = small_shots()


def srcset(m):
    """Phones get the 1280 px copy (or the full one on dense screens); the full JPG stays the link target."""
    tag, src = m.group(0), m.group(1)
    name = Path(src).stem
    return tag.replace(f'src="{src}"', f'src="{src}" srcset="assets/shots/sm/{name}.webp 1280w, {src} {WIDTHS[name]}w" '
                       f'sizes="100vw" width="{WIDTHS[name]}" height="{Image.open(SHOTS / Path(src).name).height}"')


body = "\n".join(secs)
body = re.sub(r'<img loading="lazy" alt="[^"]*" src="(assets/shots/[^"]+\.jpg)">', srcset, body)
# videos play only while on screen (stage.mjs / main.mjs), so the page doesn't download all of them up front
body = re.sub(r"<video ([^>]*?)autoplay ([^>]*)>", r'<video \1\2 preload="none">', body)
body = re.sub(r'(<video [^>]*?)poster="', r'\1data-poster="', body)
# phones get a 960 px encode of the heavy videos (assets/video/*.sm.mp4) where there is one
body = re.sub(r'<video src="(assets/video/([\w]+)\.mp4)"', lambda m: m.group(0) + (
    f' data-sm="assets/video/{m.group(2)}.sm.mp4"' if (ROOT / "assets" / "video" / f"{m.group(2)}.sm.mp4").exists() else ""), body)
# drawings load as their passage comes up (stage.mjs reveal); the browser would otherwise fetch all 13 at once
body = re.sub(r'(<figure class="drawing"><a [^>]*><img loading="lazy" alt="[^"]*") src="', r'\1 data-src="', body)

SHORT = ["Overview", "The rules", "Numbered wires", "Tokens", "Embeddings", "Attention", "MLP and RMSNorm",
         "Next token", "Back to letters", "The clock", "Training", "Proof", "Building it", "Scaling up",
         "Learning in-game", "What went wrong", "What's next"]
toc_html = '<a href="#top" data-id="top">Start</a>' + "".join(
    f'<a href="#{i}" data-id="{i}">{SHORT[n]}</a>' for n, (i, t) in enumerate(B.toc))

hero = f"""<section class="sec hero" data-num="00" id="s-top"><h2 id="top" class="sr">Start</h2>
<div class="kicker">A GPT made of Factorio combinators</div>
<h1>I built an 8.5-million-parameter GPT out of Factorio combinators</h1>
<p class="lede">No mods. No Space Age. No scripts doing the math. 100,093 vanilla entities that form a real transformer, with a tokenizer, attention, a KV cache and a screen, and that chat back. A smaller sibling even trains itself inside the game.</p>
<form class="ask" id="askform" autocomplete="off"><input id="askin" maxlength="31" placeholder="TELL ME A JOKE" spellcheck="false" autocapitalize="characters" enterkeyhint="go" aria-label="Your prompt for v3"><button type="submit">Run it on the machine</button></form>
<p class="ask-note">Your prompt goes through the real v3, combinator by combinator, at game speed. Up to 31 characters (v3 has 31 keys): A to Z, 0 to 9, space and . ? !</p>
<p class="explore-hint"><span class="w">This is the actual world. Drag the map to look around and pinch or ⌘-scroll to zoom in until you can read single combinators.</span><span class="n">This is the actual world. Tap the map to open it, then drag and pinch to zoom in until you can read single combinators.</span></p>
<figure class="mapview" data-view="world"></figure>
<div class="tiles">{B.tiles_html}</div>
<p>This is the whole build, end to end. Each section explains one part of a GPT twice: first how it works in a normal GPT, then how I built it out of combinators. If you train models for a living, open the <b>Deep dive</b> boxes; they have the exact integer math.</p>
<figure class="vid"><video src="assets/video/chat_v3_joke.mp4" data-poster="assets/video/chat_v3_joke.jpg" muted loop playsinline preload="none"></video><figcaption>v3's screen, answering <span class="prompt">"TELL ME A JOKE"</span>. Time-lapse: 137 seconds of game time in 13 seconds. The prompt is fed in one letter per step; the reply comes out one token (about 3 letters) per step.</figcaption></figure>
</section>"""

# ---- page code: hashed URLs (?v=) for the stylesheets and every module, via an import map
CODE = ["app/base.css", "app/layout.css", "app/main.mjs", "app/stage.mjs", "app/widgets.mjs",
        "machine/machine.mjs", "machine/engine.mjs"]
ver = {f: hashlib.sha256((ROOT / f).read_bytes()).hexdigest()[:10] for f in CODE}
(ROOT / "assets" / "app").mkdir(parents=True, exist_ok=True)
data_json = json.dumps(B.data, separators=(",", ":"))
(ROOT / "assets" / "app" / "data.json").write_text(data_json)
ver["data"] = hashlib.sha256(data_json.encode()).hexdigest()[:10]
meta["_data"] = f"assets/app/data.json?v={ver['data']}"
importmap = {"imports": {f"./{f}": f"./{f}?v={ver[f]}" for f in CODE if f.endswith(".mjs")}}
css_links = "\n".join(f'<link rel="stylesheet" href="{f}?v={ver[f]}">' for f in CODE if f.endswith(".css"))

TITLE = "I built an 8.5M-parameter GPT out of Factorio combinators"
DESC = ("A real transformer with attention, a BPE tokenizer and a KV cache, built from 100,093 vanilla Factorio "
        "entities and checked bit-for-bit. A smaller sibling trains itself inside the game.")
html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{TITLE}</title>
<meta name="description" content="{DESC}">
<meta name="theme-color" content="#fbfbfb">
<meta property="og:type" content="article">
<meta property="og:title" content="{TITLE}">
<meta property="og:description" content="No mods. 100,093 entities. A real BPE tokenizer. Every reply verified bit for bit.">
<meta property="og:image" content="assets/shots/v3_og.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%231c1b19'/%3E%3Crect x='7' y='12' width='18' height='8' rx='1.5' fill='%23f2c94c'/%3E%3C/svg%3E">
{css_links}
<script type="importmap">{json.dumps(importmap)}</script>
</head>
<body>
<a class="skip" href="#askin">Skip to the article</a>
<main class="split">
<nav id="toc" aria-label="Contents">{toc_html}</nav>
<article id="text">
{hero}
{body}
<footer>FactorioGPT · Factorio 2.1, base game · All numbers on this page come from the build's logs, measurements and verification runs. Screenshots and videos are captured in-game.</footer>
</article>
<aside id="stage" aria-label="In the game, and on the drawing">
  <div class="game" id="game">
    <canvas id="cam" role="img" aria-label="The Factorio world, at the part the text is about"></canvas>
    <div class="ann" id="ann"></div>
    <div class="ctl"><button class="back" type="button" title="Back to this part">↺ back</button><button class="zout" type="button" aria-label="Zoom out">−</button><button class="zin" type="button" aria-label="Zoom in">+</button><a id="gopen" href="#" target="_blank" rel="noopener" title="Open the screenshot full size" aria-label="Open the screenshot full size">↗</a></div>
    <button class="gclose" type="button" aria-label="Close">✕</button>
  </div>
  <div class="diag empty" id="diag"></div>
</aside>
</main>
<button id="tocbtn" type="button" aria-controls="toc" aria-expanded="false">Contents</button>
<div class="machine" id="machine" role="dialog" aria-label="v3, running your prompt">
  <div class="m-top"><div class="m-title"><span id="m-status" aria-live="polite"></span><small id="m-sub"></small><button id="m-skip" type="button" hidden>Fast-forward to the reply</button></div>
  <div class="m-ctl"><div class="m-seg" role="group" aria-label="Speed"><button type="button" data-s="1">1×</button><button type="button" data-s="4">4×</button><button type="button" data-s="16">16×</button></div><button type="button" id="m-pause" aria-label="Pause">❚❚</button><button type="button" id="m-follow">Follow</button><button type="button" id="m-details">Details</button><button type="button" id="m-close" aria-label="Close">✕</button></div></div>
  <div class="m-bottom"><div class="m-top5" id="m-top"></div><div class="m-screen" id="m-screen"></div><div class="m-tick"><span id="m-tick"></span><div class="m-bar"><i id="m-play"></i></div><div class="m-legend" id="m-legend"><span><i style="background:#ffb040"></i>positive value</span><span><i style="background:#56a6ff"></i>negative value</span><span><i style="background:#ffec96"></i>attention weight</span><span><i style="background:#ffd6aa"></i>KV-cache write</span><span><i style="background:#78ff96"></i>chosen token</span><span class="m-lnote">brighter = bigger · each light is one real combinator, on the tick it settles · <span class="hv">hover</span><span class="tp">tap</span> one when zoomed in</span></div></div></div>
  <div class="m-tip" id="m-tip" hidden></div>
</div>
<div id="tip" role="tooltip"></div>
<script type="application/json" id="meta">{json.dumps(meta, separators=(",", ":"), ensure_ascii=False)}</script>
<script type="module" src="./app/main.mjs?v={ver['app/main.mjs']}"></script>
</body>
</html>"""
(ROOT / "index.html").write_text(html)
print(f"wrote {ROOT / 'index.html'} ({len(html) / 1e3:.0f} kB) · annotated shots: "
      f"{sum(1 for n in CAPTURE if ANNF.get(n))}/{len(CAPTURE)} · map tiles: {'yes' if pyr else 'no (fallback pictures)'}")
