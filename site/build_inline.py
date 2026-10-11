"""The front page: the whole article in the inline format, site/index.html.

  .venv/bin/python site/build_inline.py      (after build_site.py, which writes the data this page reads)

One column of text. Each figure sits under the sentences that introduce it and plays itself once it is in view.
Wherever the article is in the game (a screenshot, the map, a recording), the page locks into a stage: the view fills
the window and stays put, each scroll moves one stop (the camera flies there, as on the original page), and the words
for the stop are a caption that sits still beside it.

The text and the scene markers come from factoriogpt.md. What the old page showed as several states of one panel is
split here into figures, each with its own words: BEATS says which steps of a scene module make one figure (and
where it is cropped, how long each step takes to draw, which earlier steps it starts from), and gives the words for
the figures that had none of their own. The page code is app/inline/inline.mjs.
"""
from __future__ import annotations

import html as H
import json
import os
import re
from pathlib import Path

import build_html as B

ROOT = Path(__file__).resolve().parent
META = json.loads((ROOT / "assets" / "app" / "meta.json").read_text())
QUOTED = ["TELL ME A JOKE", "DO YOU LIKE IRON?", "WHAT IS YOUR NAME?", "WHAT DO YOU THINK OF TRAINS?", "I AM SAD", "HI"]
SHORT = {1: "Factorio", 2: "Walkthrough", 3: "Numbered wires", 4: "Tokens", 5: "Embeddings", 6: "Attention", 7: "MLP and RMSNorm",
         8: "Next token", 9: "The screen", 10: "The clock", 11: "Training", 12: "Verification", 13: "Building it",
         14: "Learning in-game", 15: "What's next"}


EDIT = os.environ.get("FG_EDIT") == "1"   # edit.html (edit_server.py): each piece of text carries where it comes from


def ed(html, file, old, val=None, kind=None, **more):
    """Edit mode: tag the first element of html with its source (the file, the exact source text, the part shown).
    kind: none for markdown, "html" for words written as HTML in a .py file, "quoted" for a string literal, "ann" for a
    label in data/annotations.json."""
    if not EDIT:
        return html
    a = f' data-ef="{H.escape(file)}" data-eo="{H.escape(old)}" data-ev="{H.escape(old if val is None else val)}"'
    a += (f' data-ek="{kind}"' if kind else "") + "".join(f' data-e{k}="{H.escape(str(v))}"' for k, v in more.items())
    return re.sub(r"^(\s*<[a-z0-9]+[^>]*?)(/?>)", lambda m: m.group(1) + a + m.group(2), html, count=1)


def edh(frag, file="build_inline.py"):
    """Edit mode, for words written as HTML in this file: each heading and paragraph is tagged with its own source."""
    if not EDIT:
        return frag
    return re.sub(r"<(h3|h4|p)>(.*?)</\1>", lambda m: ed(m.group(0), file, m.group(0), m.group(2), "html"), frag, flags=re.S)


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def md(text):
    out = B.md_html(text)
    for q in QUOTED:
        out = re.sub(r'(?<![\w>])"' + re.escape(q) + '"', f"“{q}”", out)
    return out


def prose(body):
    """A scene's own paragraphs: images, tables, videos, captions, comments and the markdown-only deep dives dropped."""
    body = re.sub(r"<details( data-md)?>.*?</details>", "", body, flags=re.S)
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
    return "\n".join(ed(md(b.strip()), "factoriogpt.md", b.strip()) for b in re.split(r"\n\s*\n", "\n".join(keep)) if b.strip())


# ---- figures: which steps of a scene module make one figure (on the page, a module's consecutive figures and their
# words make one run: see runs() below). on: the earlier steps this figure's state keeps (none given: everything the
# run's state before it had). fig=False: the words only, where the drawing would repeat an earlier one
def beat(a, b=None, box=None, dur=None, on=(), start=0, h=None, text=None, walk=False, html=None, fig=True):
    return {"a": a, "b": a if b is None else b, "box": box, "dur": dur, "on": on, "start": start, "h": h, "text": text, "walk": walk, "html": html, "fig": fig}


R = lambda a, b: tuple(range(a, b + 1))

# the neuron built in the game, and the neurons in the build: photographs, gone through part by part
# (the real-time screen is shown as its panel copy: the screen's two 32-cell rows cut in halves and stacked, 4 x 16 cells,
# so its letters are four times the size of the full-width strip's)
VIDEO_SIZE = {"flyover_v3": (1600, 900), "chat_v3_realtime": (960, 568), "trainer_learning": (1600, 476)}   # px, measured
PANEL_VIDEO = {"chat_v3_realtime"}   # (the real-time screen as 4 rows of 16, so its letters can be read)
# recordings shown across the whole window, with the game's ground (assets/video): name -> what it shows (for screen readers)
FULL_VIDEO = {"flyover_v3": "A flight over the build: from the keyboard, across all 8 layers to the output head, then out over the whole build"}
# a recording's legend, drawn over it ([words, left %, top %] of the video's own frame), and its step counter: the
# trainer's video has a frame every 14 SGD steps at 12 frames a second, 4,550 steps (harness/record_trainer.py)
VIDEO_LEGEND = {}   # (labels over a recording: none on this page)
VIDEO_STEPS = {}
# phones get a recording's smaller encode where there is one (VIDEO.sm.mp4)
SM_VIDEO = {p.name.removesuffix(".sm.mp4") for p in (ROOT / "assets" / "white" / "video").glob("*.sm.mp4")}
# Real-game moments (harness/capture_moments.py; they need a player in the game). Each is used once its picture
# exists (meta.json "moments", build_site.py), and until then the page keeps the stops it has: the settings windows and
# the wire's readout sit over the circuit's stops (INSET: stop -> picture); the screen at night and the pasted ghosts
# are stops of their own (STILL: before or after which world step, in which scene: the picture, its words)
MOMENTS = META.get("moments", {})
inset = lambda n: f' data-inset="{n}"' if n in MOMENTS else ""
STILL = {("after", "screentop", "Walkthrough"): ("night", "<h3>The screen at night</h3><p>The same screen in the game at night: each panel lights its own character.</p>"),
         ("before", "v3_layer0", "Generated, then pasted"): ("ghosts", "<h3>Pasted as ghosts</h3><p>A layer's blueprint pasted into an empty world: every entity first appears as a ghost, then is built.</p>")}


def stage(steps):
    """A stretch in the game: the view pinned to the window, one stop per caption (attributes, words)."""
    caps = "".join(f'<div class="walk-step"{a}>{body}</div>' for a, body in steps)
    # one stop that is a recording: no pinned full window, just the caption beside the recording at its own shape
    one = re.search(r'data-video="([^"]+)"', steps[0][0]) if len(steps) == 1 else None
    cls, ar = ("walk short", f";--ar:{VIDEO_SIZE[one.group(1)][0]}/{VIDEO_SIZE[one.group(1)][1]}") if one and one.group(1) in VIDEO_SIZE else ("walk", "")
    return f'<section class="{cls}" style="--n:{len(steps)}{ar}"><div class="walk-pin"><div class="walk-cap">{caps}</div><div class="walk-stage"></div></div></section>'


WALK_TOY = stage([
    (' data-shot="toy_dot"', "<h3>The same circuit, in the game</h3><p>That neuron in Factorio is four entities and three wires.</p>"),
    (' data-mark="0" data-label="x"' + inset("constant"), "<p>One constant combinator holds the input x on the red wire: A is 3, B is −1, C is 2.</p>"),
    (' data-mark="1" data-label="w"' + inset("hover"), "<p>Another holds the weights w on the green wire: A is 2, B is 4, C is 1.</p>"),
    (' data-mark="2" data-label="each × each"' + inset("arith"), "<p>The arithmetic combinator reads both wires. It is set to <code>each × each</code>, with one output signal, N.</p>"),
    (' data-mark="3" data-label="N = 4"', "<p>The display panel shows the result, 4. It is set up like the model's screen: one rule per value, \"if N is 4, show 4\".</p>"),
])
WALK_BUILD = stage([
    (' data-shot="v3_neuron" data-cap="64" data-mark="0" data-label="one row of weights" data-zoom="1.25"', "<h3>Neurons in the build</h3><p>Each neuron in the build is that same pair. The constant combinator holds one row of weights: here 278 whole numbers from −127 to 127, with the zeros left out.</p>"),
    (' data-mark="1" data-label="each × each" data-zoom="1.25"', "<p>The arithmetic combinator beside it is set to <code>each × each</code> and writes one signal.</p>"),
    (' data-shot="v3_neurons_block" data-mark="0" data-label="64 neurons" data-zoom="1"', "<p>They are packed in blocks. This one is 64 neurons, all reading one input wire.</p>"),
    (' data-mark="1" data-label="rescale" data-zoom="1.2"', "<p>Beside the block, one combinator per output wire scales the results back down.</p>"),
])

BEATS = {
    "dot": [
        beat(0, 1, box=(140, 480), dur=(1.6, 2.6)),
        beat(2, 4, box=(140, 510), dur=(2, 2.6, 2.4), on=(0, 1)),
        beat(5, html=WALK_TOY),
        beat(6, 7, box=(140, 576), dur=(3.4, 2.8), on=(0, 1, 2, 3, 4)),   # (step 5 is the photo: the stop above)
        beat(8, 9, html=WALK_BUILD),
    ],
    "rules": [   # (module steps: 0 scalar, 1 squares, 2 int32, 3 shift, 4 division, 5 ticks, 6 reach, 7 cost, 8 dot product, 9 width)
        beat(8, box=(156, 384), dur=(2.8,), fig=False, h="A dot product in one entity", text="`each × each` with one output signal multiplies the same-named signals of two wires and adds the products: (3, −1, 2) · (2, 4, 1) = 4. That is one combinator per neuron."),
        beat(0, box=(156, 346), dur=(2.4,), start=.3, h="A number times a vector", text="`each × R → each` multiplies every signal on one wire by R, a single signal from the other wire, in one entity."),
        beat(1, box=(150, 388), dur=(3.2,), start=.3, h="A sum of squares", text="`each ^ 2` with one output signal squares every signal and adds them: (3, −1, 2) gives 9 + 1 + 4 = 14."),
        beat(9, box=(170, 360), dur=(2.2,), start=.3, fig=False, h="1,210 signals on one wire", text="A wire holds at most 1,210 different signals."),
        beat(2, box=(170, 372), dur=(3.3,), start=.3, h="Numbers are int32, and they wrap", text="Every number is a 32-bit integer. Add 1 to the largest, 2,147,483,647, and it wraps around to the smallest, −2,147,483,648. So every number in the model is kept well inside the range."),
        beat(3, box=(160, 392), dur=(3.6,), on=(2,), h="A right shift copies the sign in", text="`>>` slides the bits right, dividing by a power of 2, and fills the gap with copies of the sign, so −20 >> 2 is −5. The shift amount wraps at 32: 40 >> 33 is the same as 40 >> 1. Every matrix product is rescaled this way."),
        beat(4, box=(216, 352), dur=(3,), start=.3, h="Division drops the fraction", text="Division drops the fraction, rounding toward zero: 7 / 2 is 3, and −7 / 2 is −3. Dividing by zero gives zero."),
        beat(5, box=(162, 362), dur=(3.2,), start=.3, h="One tick per combinator", text="A value moves one combinator per tick. Here 5 passes through + 1, × 2 and − 3: each row is one tick later, and the newest result is one column further along. The clock is designed around this."),
        beat(6, box=(156, 340), dur=(2.6,), start=.3, h="Wires reach nine tiles", text="A wire spans about 9 tiles, measured edge to edge between the two entities it joins. That limit shapes the layout and its routing."),
        beat(7, box=(150, 340), dur=(3.3,), start=.3, h="What a tick costs", text="Each multiply costs the computer running the game about 1.5 ns per tick (M5 MacBook, busy neurons), so a tick takes longer the more weights there are."),
    ],
    "tokens": [
        beat(0, 1, box=(150, 402), dur=(1.6, 2.8)),
        beat(2, box=(130, 540), dur=(3.2,), on=(0, 1), h="One token, one signal", text="Token 190 is one of the 768 in the vocabulary. On the wire it is a single signal set to 1; every other token is absent."),
        beat(3, box=(140, 410), dur=(3.2,)),
        beat(4, box=(118, 516), dur=(3.2,)),
    ],
    "tokdd": [
        beat(0, box=(230, 350), dur=(2.4,), h="Chunks first", text="Text is first split into words and punctuation, and each space stays with the word after it."),
        beat(1, box=(118, 532), dur=(3.4,), h="Merges stop at 8 characters", text="Merges are learned on those chunks over all the bot's replies, and any merge that would make a token longer than 8 characters is skipped. That is why ␣COMBINATORS ends as two tokens."),
        beat(2, box=(118, 456), dur=(3.4,), h="One step per character, then one per token", text="A conversation is `<`, the prompt one character at a time, `>`, the reply in tokens, then `<`. The median dialogue is 90 characters but 51 tokens; the question stays one token per character, by design."),
        beat(3, box=(140, 506), dur=(3.2,), h="Positions and tokens never collide", text="Of the unused signals, the first 256 carry positions and merged tokens take the rest, so a token never collides with a position on one wire."),
    ],
    "embed": [
        beat(0, 1, box=(150, 494), dur=(2, 1.8)),
        beat(2, 4, box=(150, 652), dur=(2, 2.6, 3.2), on=(0, 1)),
    ],
    "fixed": [
        beat(0, box=(152, 508), dur=(3.2,), h="Q.8", text="The model's values are Q.8 fixed point: the integer 256 means 1.0, and the low eight bits are the fraction."),
        beat(1, box=(130, 492), dur=(3.2,), start=.2, h="int8 weights, one scale per matrix", text="Weights are 8-bit integers (int8), from −127 to 127, with one power-of-two scale per matrix. The embedding tables are stored directly in Q.8."),
        beat(2, box=(130, 506), dur=(4.2,), h="A product, then one shift", text="A matrix product is `(each × each) >> s`: one combinator per neuron, then one shift per output vector, dividing by 2<sup>s</sup>."),
    ],
    "attn": [
        beat(0, 2, box=(92, 560), dur=(1.8, 2.4, 2.6)),
        beat(3, 5, box=(92, 604), dur=(2, 2.4, 1.2)),
        beat(6, 9, box=(96, 604), dur=(2, 1.4, 1, 1.2)),
        beat(10, 13, box=(146, 604), dur=(1.6, 2.6, 1.4, 1.6)),
        beat(14, 16, box=(146, 604), dur=(2.6, 2, 2.8)),
        beat(17, 19, box=(92, 668), on=R(0, 16), walk=True, text={
            18: "<h4>The attention block</h4><p>Coloured with the drawings' numbers. All 256 rows are built; only the rows up to “&gt;” hold anything yet.</p>",
            19: "<h4>All eight layers</h4><p>The same block is in every layer. Across the 8 layers, the KV cache and score grid take 45% of the build's entities.</p>"}),
    ],
    "iattn": [
        beat(0, box=(96, 668), dur=(2.4,), h="raw = q · k", text="One `each × each` combinator per position and head gives the raw score."),
        beat(1, box=(96, 668), dur=(3.2,), h="s = (raw + 2²⁸) >> 8", text="2²⁸ is added before the shift so every valid score is non-zero: a zero signal can't be told apart from no signal. The scale 1/√36 (36 is the width of one head) is multiplied into the weights before they go into the game."),
        beat(2, box=(96, 668), dur=(2.8,), h="m = max s", text="A selector combinator finds the largest score."),
        beat(3, box=(96, 668), dur=(2.4,), h="e = EXP[(m − s) >> 5]", text="A 64-level table: level k holds round(1024 · exp(−k/8)), a step of 0.125 per level, and 0 past 8.0. Only the 47 levels that change e need a decider."),
        beat(4, box=(96, 668), dur=(3,), h="out = Σ e·v / Z", text="Z is the sum of e. One division finishes the weighted average, truncating toward zero."),
        beat(5, box=(96, 668), dur=(3,), h="Masking", text="Unwritten positions get the 2²⁸ offset too, so their scores aren't zero either. One decider per head passes only positions up to the current one, listed on a mask wire."),
    ],
    "mlp": [
        beat(0, 2, box=(96, 532), dur=(2, 2.2, 2)),
        beat(3, box=(130, 494), dur=(3.2,)),
        beat(4, 7, box=(100, 548), dur=(1.6, 1, 3.2, 1.6)),
    ],
    "head": [
        beat(0, 1, box=(96, 372), dur=(1.4, 2.6)),
        beat(2, 4, box=(96, 576), dur=(2.4, 1.4, 3)),
    ],
    "tieproof": [beat(0, 2, box=(100, 546), dur=(2.4, 2.8, 2.2))],
    "detok": [
        beat(0, 2, box=(92, 404), dur=(1.2, 2.8, 1.2)),
        beat(3, 6, box=(92, 600), dur=(1.4, 1.6, 2.6, 1.4)),
    ],
    "clock": [beat(0, 5, walk=True)],
    "qat": [
        beat(0, 2, box=(108, 544), dur=(2.8, 2, 2)),
        beat(3, box=(130, 430), dur=(3.2,), h="The schedule", text="12,000 steps in float, then 3,000 quantization-aware steps with the circuit's integer forward pass. On one rented H100 GPU it took 6.3 minutes."),
    ],
    "qatdd": [
        beat(0, box=(134, 420), dur=(3.2,), h="Matmul", text="`floor((x @ round(W·2^s).clamp(−127, 127)ᵀ) / 2^s)`, and the backward pass treats round and floor as if they weren't there. The shifts are frozen per matrix after the float phase."),
        beat(1, box=(150, 426), dur=(3.2,), start=.25, h="RMSNorm", text="`x >> 4`, then Σ x² / d. The 1/√ value comes from the same decider-bank table the circuit uses, with the gradient of the true 1/√."),
        beat(2, box=(134, 376), dur=(3.2,), start=.25, h="Attention", text="The scores use the same `>> 8`, softmax uses the exp staircase, and the division truncates."),
        beat(3, box=(130, 336), dur=(3,), start=.25, fig=False, h="Export", text="int8 matrices plus shift amounts, and Q.8 embeddings: the numbers the Python generator writes into the constant combinators."),
    ],
    "proof": [
        beat(0, box=(104, 560), dur=(3.2,), h="Training", text="The QAT model against the integer reference, on every position of 40 validation chats: 1,962 of 1,962 tokens."),
        beat(1, box=(104, 572), dur=(2.8,), start=.25, h="Bench world", text="The in-game screen against the reference, in a fresh test world: 10 of 10 prompts, including the stop when the screen fills up."),
        beat(2, box=(104, 440), dur=(2.4,), start=.25, h="Blueprint", text="The exported 85 MB blueprint (the game's copy-paste format), pasted into an empty world: 3 of 3 prompts."),
        beat(3, box=(104, 640), dur=(2.2,), start=.25, h="Main save", text="The model deployed in the normal save: 8 of 8 prompts, including every reply quoted in this post."),
        beat(4, box=(204, 366), dur=(3.2,), text="Asked \"DO YOU LIKE IRON?\", the game's screen reads “YES! IRON PLATES ARE MY FAVORITE THING.”, matching the reference letter for letter."),
        beat(5, box=(100, 560), dur=(3.2,), h="One line per combinator", text="The integer reference (`intsim.py`) is 167 lines of NumPy, and each operation mirrors one combinator: int32 wraparound, truncating division and arithmetic shifts, in the circuit's order."),
    ],
    "trainer": [
        beat(0, box=(130, 480), dur=(2.6,), text="The weights live in memory cells so they can change: 3,040 of them."),
        beat(1, box=(140, 492), dur=(2.8,), text="The forward pass runs over all 8 letter positions at once."),
        beat(2, box=(140, 572), dur=(3.2,), text="The error is the predicted probabilities minus the one-hot of the right letter."),
        beat(3, box=(136, 592), dur=(3.2,), text="Backprop carries it through the output layer, the MLP and attention, and each matrix gets its gradient as an outer product, one combinator per row."),
        beat(4, box=(150, 484), dur=(3.2,), text="Every 63 ticks, an update pulse adds −gradient / 2<sup>k</sup> to every weight. After 100 steps, all 3,040 weights equal the integer reference exactly."),
    ],
}
# runs whose parts stand one under another (the scene draws part k ST * k further down when S.seq): each passage's crop
# moves down with its part, so the frame travels from one part to the next as it builds
STACK = {"trainer": 480, "fixed": 420, "qatdd": 330, "qat": 460, "rules": 250}
for _v, _st in STACK.items():
    for _b in BEATS[_v]:
        _k = (1 if _b["a"] >= 3 else 0) if _v == "qat" else _b["a"]
        if _b["box"]: _b["box"] = (_b["box"][0] + _k * _st, _b["box"][1] + _k * _st)
# scenes whose own paragraph is replaced by the words of their figures (it said the same things in one go)
REPLACE = {"One step of gradient descent", "The reference"}

# the walkthrough of the build had no text on the old page: a paragraph for each stop (world step index -> words)
WALK_TEXT = {
    3: "<h3>The machine</h3><p>1,418 tiles wide and 394 tall. Your question goes in on the left, a character at a time, and passes through eight identical layers. The next piece of the answer comes out on the right.</p>",
    4: "<h3>The keyboard</h3><p>31 keys, one character each. You type the question here, and the machine reads it one key per step.</p>",
    5: "<h3>The controller</h3><p>The clock. The game updates 60 times a second, and every 287 updates (4.8 seconds) the controller moves the machine on by one step. It stops when the model writes its end-of-answer mark.</p>",
    6: "<h3>The embedding</h3><p>Turns the current character or word piece into a list of 288 numbers, the form the rest of the machine works on.</p>",
    7: "<h3>One of the 8 layers</h3><p>On the left, attention, which lets each new token look back at earlier ones; most of it is memory, one row for each of the 256 tokens the model can hold. On the right, the MLP, which works on one token at a time.</p>",
    8: "<h3>The output head</h3><p>Gives each of the 768 tokens in the vocabulary a score for coming next. One selector combinator picks the highest, and that token is the next piece of the answer.</p>",
    9: "<h3>The detokenizer</h3><p>Spells the chosen token out. Eight tables hold the characters of every token, up to 8 each, and a shared wire carries each one to its place on the screen.</p>",
    10: "<h3>The screen</h3><p>768 display panels in 12 rows of 64, one character each.</p>",
}
VIDEO_TEXT = {"flyover_v3": "<h3>The fly-over</h3><p>From the keyboard, across all 8 layers to the output head, then out over the build.</p>"}


cap = lambda t: t[:1].upper() + t[1:]

# Things drawn onto a chart, in its own 760 x 380 coordinates (the chart files themselves are generated, and are not
# edited). trainer_accuracy: a small photo beside the cliff where the weights blow up, standing on the 40% line.
CHART_EXTRA = {"trainer_accuracy": '<image href="assets/togi.webp" x="176" y="157" width="75" height="57" preserveAspectRatio="xMidYMax meet"/>'}


def chart(name):
    svg = B.chart_svg(name)
    return svg.replace("</svg>", CHART_EXTRA[name] + "</svg>", 1) if name in CHART_EXTRA else svg



# The attention photos are of layer 1 (x = -840 and -769: layer 1's span, KV_X0 in build_site.py), while the
# drawings beside them run layer 3's numbers. Every layer is built alike, so the stop says which is which.
SHOT_NOTE = {"v3_attention_kv": "All 8 layers are built alike: this is layer 1, and the drawings run layer 3's numbers."}


def auto_walk_text(kind, name):
    """Words for a place that has none of its own: its name and its labelled parts."""
    if kind == "view":
        t = META['viewTitles'].get(name, name)
        return ed(f"<h4>{H.escape(cap(t))}</h4>", "build_site.py", t, kind="quoted")
    # the parts as a numbered list in the colours of their squares on the picture (the same rule as the camera's, by
    # meaning: every square ink, a part marked grey, the rest, stays grey), so the list is the picture's key
    s, rows = META["shots"][name], []
    for n, a in enumerate(s["ann"]):
        hue = "#6b6b6b" if a.get("tc") == "#999999" else "#141414"
        k = ed(f'<b>{H.escape(a["k"])}</b>', "data/annotations.json", a["k"], kind="ann", a=f"{name}|{n}|k")
        t = ed(f'<span>{H.escape(a["t"]).replace("_i", "ᵢ")}</span>', "data/annotations.json", a["t"], kind="ann", a=f"{name}|{n}|t")
        rows.append(f'<li style="--hue:{hue}"><i>{n + 1}</i>{k}{t}</li>')
    note = ed(f"<p>{H.escape(SHOT_NOTE[name])}</p>", "build_inline.py", SHOT_NOTE[name]) if name in SHOT_NOTE else ""
    place = s.get('place') or name
    h4 = ed(f"<h4>{H.escape(cap(place))}</h4>", "build_site.py", place, kind="quoted") if s.get('place') else f"<h4>{H.escape(cap(name))}</h4>"
    return h4 + note + (f'<ul class="parts">{"".join(rows)}</ul>' if rows else "")


# ---- the article
src = (ROOT / "factoriogpt.md").read_text()
src = re.sub(r"^---.*?---\s*", "", src, flags=re.S)
opening, rest = src.split("## Contents", 1)
# the opening's own paragraph ("No mods. ...": the article's first) and the line under the hero, as the Markdown edition
# has them (one source for both editions)
_paras = [p.strip() for p in re.split(r"\n\s*\n", opening) if p.strip()]
INTRO_MD = next((p for p in _paras if p.startswith("**No mods")), "")
HERO_CAP_MD = next((p for p in _paras if p.startswith("*“")), "")
INTRO = ed(md(INTRO_MD).replace("<p>", '<p class="lede">', 1), "factoriogpt.md", INTRO_MD) if INTRO_MD else ""
HERO_CAP = ed(f'<p class="hcap" id="hcap">{md(HERO_CAP_MD.strip("*")).removeprefix("<p>").removesuffix("</p>")}</p>', "factoriogpt.md", HERO_CAP_MD, HERO_CAP_MD.strip("*")) if HERO_CAP_MD else ""
rest = rest.split("\n---\n", 1)[1]

out, toc, world_i = [], [], 0
walk = []                                   # the side-by-side steps collected so far (flushed before anything inline)


def flush():
    if walk:
        out.append(stage(walk))
        walk.clear()


def attrs(**kw):
    return "".join(f' data-{k.replace("_", "-")}="{H.escape(str(v))}"' for k, v in kw.items() if v not in (None, "", ()))


def figure(vis, b):
    return (f'<figure class="fig"{attrs(vis=vis, **{"from": b["a"]}, to=b["b"], on=",".join(map(str, b["on"])), start=b["start"] or None, box=",".join(map(str, b["box"])) if b["box"] else None, dur=",".join(map(str, b["dur"])) if b["dur"] else None)}></figure>')


# ---- runs: a scene module's consecutive figures, each with the words that introduce it, make one drawing (a .seq
# section) that stays pinned while its words scroll under it and builds as each passage goes by (app/inline/inline.mjs).
# A stage, a chart or a widget between two of them splits the run into segments: the drawing steps aside for it and
# comes back in the state it had reached. A run is one data-run id; its frame is as tall as its tallest crop (--bh).
# The rules stay small figures, one per rule.
SMALL = set()
FIG = re.compile(r'\s*<figure class="fig"([^>]*)></figure>\s*')
TEXT = re.compile(r"\s*<(?:h[3-6]|p|ul|ol|blockquote|pre|table|dl)\b")
H2 = re.compile(r"(\s*<h2[^>]*>.*?</h2>)(.*)", re.S)


def seq_html(vis, rid, states, tall):
    """One segment of a run: its frame (pinned; the page code puts the drawing and what goes with it in it), then its
    passages, each with the steps, crop and timing of the figure it stands for. states: [(figure attributes, words)]"""
    steps = "".join(f'<div class="seq-step txt"{attrs(**{k: d.get(k) for k in ("from", "to", "on", "start", "box", "dur")})}>{"".join(t)}</div>' for d, t in states)
    return (f'<section class="seq" data-vis="{vis}" data-run="{rid}" style="--bh:{tall}"><div class="seq-vis"><figure class="seqfig"></figure></div>'
            f'<div class="seq-txt">{steps}</div></section>')


def runs(blocks):
    """The page's blocks with each module's figures and their words gathered into runs (and the number of runs)."""
    items, pend, cur, seg, todo = [], [], None, None, list(blocks)

    def close():
        nonlocal seg
        if seg:
            items.append(("seg", cur, seg))
        seg = None
    while todo:
        b = todo.pop(0)
        m = FIG.fullmatch(b)
        d = dict(re.findall(r'data-([\w-]+)="([^"]*)"', m.group(1))) if m else None
        if d and d["vis"] not in SMALL:
            if not (cur and cur["vis"] == d["vis"]):
                close(); cur = {"vis": d["vis"], "id": f'{d["vis"]}-{sum(1 for x in items if x[0] == "seg") + 1}', "boxes": []}
            seg = seg if seg is not None else []
            seg.append((d, pend)); pend = []; cur["boxes"].append(d.get("box"))
            continue
        h = H2.match(b)
        if h:                                             # a section's title is never part of a run's words
            todo[:0] = [x for x in h.groups() if x.strip()]
            close(); items += [("raw", x) for x in pend] + [("raw", todo.pop(0))]; pend = []
            continue
        if TEXT.match(b):                                 # words: they go with the figure after them, if there is one
            pend.append(b)
            continue
        close(); items += [("raw", x) for x in pend + [b]]; pend = []
    close(); items += [("raw", x) for x in pend]
    tall = {}
    for k, c, _ in [x for x in items if x[0] == "seg"]:
        tall[c["id"]] = max([int(b.split(",")[1]) - int(b.split(",")[0]) for b in c["boxes"] if b] or [600])
    html = [x[1] if x[0] == "raw" else seq_html(x[1]["vis"], x[1]["id"], x[2], tall[x[1]["id"]]) for x in items]
    return html, len({x[1]["id"] for x in items if x[0] == "seg"})


n_fig = n_walk = 0
for chunk in re.split(r"^## ", rest, flags=re.M)[1:]:
    head, _, body = chunk.partition("\n")
    m = re.match(r"(\d+)\. (.*)", head.strip())
    if not m:
        continue
    num, stitle = int(m.group(1)), m.group(2)
    sid = slug(f"{num}-{stitle}")
    toc.append((sid, SHORT.get(num, stitle)))
    flush()                                                       # a stage never runs on into the next section
    sec_h2 = ed(f'<h2 id="{sid}">{H.escape(stitle)}</h2>', "factoriogpt.md", f"## {num}. {stitle}", stitle)           # goes with whatever comes first: text, or a walk's first paragraph
    for sc in re.split(r"^### ", body, flags=re.M)[1:]:
        heading, _, sbody = sc.partition("\n")
        heading = heading.strip()
        marker = re.search(r"<!-- scene: (.*?) -->", sbody)
        if not marker:
            continue
        text = "" if heading in REPLACE else prose(sbody)
        # the scene's own words, until something uses them (no heading of its own when it only repeats the section's)
        lead = ("" if heading.lower() == stitle.lower() else ed(f"<h3>{H.escape(heading)}</h3>", "factoriogpt.md", f"### {heading}", heading)) + text

        def say():
            """Put the scene's words in the column (once)."""
            global lead, sec_h2
            if lead:
                flush(); out.append(sec_h2 + lead); lead = sec_h2 = ""

        def step(attr, fallback, key=False):
            """One paragraph of a walk: the scene's words if they are still unused, otherwise the place's own.
            key: the place's own words are the list of its parts, so the picture does not repeat it underneath."""
            global lead, n_walk, sec_h2
            if key and not lead:
                attr += ' data-nokey="1"'
            walk.append((attr, sec_h2 + (lead or fallback))); lead = sec_h2 = ""; n_walk += 1

        for it in [s.strip() for s in marker.group(1).replace("; notext", "").split(";") if s.strip()]:
            parts = it.split()
            vis = parts[0]
            if vis == "world":
                for st in parts[1:]:
                    kind, name = st.split(":", 1)
                    key = f"toy_{name}" if kind == "toy" else name
                    key = META.get("alias", {}).get(key, key)    # (layer 3's attention photos, once they are taken)
                    listed = False
                    if (sm := STILL.get(("before", key, heading))) and sm[0] in MOMENTS:
                        step(attrs(still=sm[0]), sm[1])
                    if world_i in WALK_TEXT:
                        lead = ""                                  # the walkthrough: its stops have their own words
                        fallback = edh(WALK_TEXT[world_i])
                    else:
                        fallback = auto_walk_text(kind, key); listed = 'class="parts"' in fallback
                    step(attrs(world=world_i), fallback, key=listed); world_i += 1
                    if (sm := STILL.get(("after", key, heading))) and sm[0] in MOMENTS:
                        step(attrs(still=sm[0]), sm[1])
            elif vis == "video" and parts[1] in FULL_VIDEO:
                # (a full-window recording: it ends the stretch in the game before it; inline.mjs plays it while in view)
                flush(); lead = ""
                out.append(f'<section class="flyover" aria-label="{H.escape(FULL_VIDEO[parts[1]])}"><div class="fly-pin"><video muted playsinline preload="none" '
                           f'data-src="assets/video/{parts[1]}.mp4" data-sm="assets/video/{parts[1]}.sm.mp4" poster="assets/video/{parts[1]}.jpg"></video></div></section>')
            elif vis == "video":
                v = parts[1]
                step(attrs(video=v, panel=1 if v in PANEL_VIDEO else None, sm=1 if v in SM_VIDEO else None, legend=json.dumps(VIDEO_LEGEND[v]) if v in VIDEO_LEGEND else None,
                           steps=",".join(map(str, VIDEO_STEPS[v])) if v in VIDEO_STEPS else None), edh(VIDEO_TEXT.get(parts[1], "")))
            elif vis == "chart":
                say(); flush(); out.append(chart(parts[1]))
            elif vis == "widget":
                say(); flush(); out.append({"tokenizer": B.TOKW, "attention": B.ATTW}[parts[1]])
            else:
                if len(parts) > 2 and parts[1] == "scrub":
                    a, b = 0, int(parts[2]) - 1
                else:
                    a, _, b = parts[1].partition("-"); a, b = int(a), int(b or a)
                for bt in [x for x in BEATS[vis] if a <= x["a"] <= b]:
                    if bt["html"]:                                # a hand-made walk, with its own heading and words
                        lead = ""; flush(); out.append(sec_h2 + edh(bt["html"])); sec_h2 = ""; n_walk += bt["html"].count("walk-step")
                    elif bt["walk"]:                              # the module's own in-game views, side by side
                        for k in range(bt["a"], bt["b"] + 1) if vis != "clock" else [0]:
                            extra = edh(bt["text"][k]) if k in (bt["text"] or {}) else ed(f"<h4>{H.escape(heading)}</h4>", "factoriogpt.md", f"### {heading}", heading)
                            step(attrs(vis=vis, step=k, on=",".join(map(str, bt["on"])), box=",".join(map(str, bt["box"])) if bt["box"] else None, scrub=16 if vis == "clock" else None), extra)
                    else:
                        say(); flush()
                        if bt["h"] or bt["text"]:
                            out.append((ed(f"<h4>{md(bt['h']).removeprefix('<p>').removesuffix('</p>')}</h4>", "build_inline.py", bt["h"], x="h=") if bt["h"] else "")
                                       + (ed(md(bt["text"]), "build_inline.py", bt["text"], x="text=") if bt["text"] else ""))
                        if bt["fig"]:
                            out.append(figure(vis, bt)); n_fig += 1
        say()                                                     # a scene none of whose items used its words
flush()
out, n_run = runs(out)

# the appendix: the key numbers as a grid
g = re.search(r"<details>\s*<summary><b>Appendix: at a glance</b></summary>(.*?)</details>", rest, flags=re.S)
if g:
    rows = [(m.group(0), m.group(1), m.group(2)) for m in re.finditer(r"^\| (?!---)([^|]+?) \| ([^|]+?) \|$", g.group(1), flags=re.M)]
    out.append('<h2 id="at-a-glance">At a glance</h2><div class="glance">' + "".join(
        f'<div>{ed(f"""<div class="k">{H.escape(k)}</div>""", "factoriogpt.md", line, k)}{ed(f"""<div class="v">{md(v).removeprefix("<p>").removesuffix("</p>")}</div>""", "factoriogpt.md", line, v)}</div>'
        for line, k, v in rows if k.strip()) + "</div>")

# ---- contents: the sections, each opening to its parts (the h3 headings under it, which get ids here) while it is the
# one being read; a dot marks the place
labels, tree = dict(toc), []
labels["at-a-glance"] = "At a glance"


def heading(m):
    if m.group(1):
        tree.append((m.group(1), labels.get(m.group(1), re.sub(r"<[^>]+>", "", m.group(2))), []))
        return m.group(0)
    if not tree:
        return m.group(0)
    title = re.sub(r"<[^>]+>", "", m.group(4))
    hid, n = f"{tree[-1][0]}--{slug(title)}", 2
    while any(hid == i for _, _, subs in tree for i, _ in subs):
        hid, n = f"{tree[-1][0]}--{slug(title)}-{n}", n + 1
    tree[-1][2].append((hid, title))
    return f'<h3 id="{hid}"{m.group(3)}>{m.group(4)}</h3>'


# (the blocks in page order, headings given their ids: the side-by-side edition, build_side.py, lays the same ones out in rows)
blocks = [re.sub(r'<h2 id="([^"]+)"[^>]*>(.*?)</h2>|<h3([^>]*)>(.*?)</h3>', heading, b) for b in out]


article = chr(10).join(blocks)
toc_html = '<i class="toc-dot" aria-hidden="true"></i>'
for sid, label, subs in tree:
    inner = "".join(f'<a href="#{i}">{H.escape(t)}</a>' for i, t in subs)
    toc_html += (f'<div class="toc-sec{" has" if subs else ""}"><a class="toc-top" href="#{sid}">{H.escape(label)}</a>'
                 + (f'<div class="toc-sub">{inner}</div>' if subs else "") + "</div>")

# "Run it": the full-screen live view of the model answering a prompt (the scroll page's, app/stage.mjs and
# machine/machine.mjs). Its markup is build_site.py's, and the old map component wants these facts under its own names
MACHINE = re.search(r'MACHINE = """(.*?)"""', (ROOT / "build_site.py").read_text(), flags=re.S).group(1)
HOST = {"_data": "assets/app/data.json", "_v3": META["V3"], "_world": META["WORLD"], "_regions": META["regions"], "_bounds": META["bounds"],
        "_builds": META["builds"], "world_context": {"rect": META["shots"]["world_context"]["rect"]},
        "_hd": [n for n, v in META["shots"].items() if v.get("hd")], "_vec": [n for n, v in META["shots"].items() if v.get("vec")]}

TITLE = "I built an 8.5-million-parameter GPT out of Factorio combinators"
# html.js: the page code runs, so the stages may hide their captions until each one's stop. If it never starts (off,
# blocked, or failed) the class goes and the captions read as paragraphs (app/inline/inline.css), with a short note
# the links at the end (the first hands the prompt box back: app/inline/inline.mjs, data-again)
END_LINKS = ('<a class="js-only" href="#askin" data-again>Try it again ↑</a><a href="https://github.com/arjundgupta/factoriogpt">The code</a>'
             '<a href="https://github.com/arjundgupta/factoriogpt/releases/latest">Blueprint and save</a>'
             '<a href="side.html">Side by side</a><a href="factoriogpt.md">Markdown edition</a><a href="scroll.html">Classic edition</a>')
HEAD_JS = ("<script>document.documentElement.classList.add('js');window.fgDown=function(){var h=document.documentElement,e;"
           "if(!h.classList.contains('js'))return;h.classList.remove('js');e=document.getElementById('err');if(!e)return;"
           "e.innerHTML='<span>The drawings and the views of the build couldn’t load. All of the text is here; reload the page to try again.</span>"
           "<button type=\"button\" aria-label=\"Dismiss\">✕</button>';e.lastChild.onclick=function(){e.hidden=true};e.hidden=false}</script>")
page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{TITLE}</title>
{HEAD_JS}
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="modulepreload" href="app/inline/inline.mjs">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@300..500&display=swap">
<link rel="stylesheet" href="app/base.css">
<link rel="stylesheet" href="app/machine.css">
<link rel="stylesheet" href="app/inline/inline.css">
</head>
<body>
<div id="err" hidden></div>
<div id="readbar" aria-hidden="true"></div>
<header class="top" id="top">
<h1>{TITLE}</h1>
<div class="byline"><span>Arjun Gupta</span><span>November 2026</span></div>
<div id="hscreen"><video src="assets/video/chat_hero.mp4" poster="assets/video/chat_hero.jpg" autoplay muted loop playsinline aria-describedby="hcap"></video>{HERO_CAP}</div>
<form class="ask" id="askform" autocomplete="off"><input id="askin" maxlength="31" placeholder="Type a prompt" data-default="TELL ME A JOKE" spellcheck="false" autocapitalize="characters" enterkeyhint="go" aria-label="Your prompt"><button type="submit">Run it</button></form>
</header>
<button id="tocpill" type="button" aria-controls="toc" aria-expanded="false"><span>☰ <b>Contents</b></span></button>
<nav id="toc" aria-label="Contents">{toc_html}</nav>
<article class="col">
{INTRO}
{article}
</article>
<footer class="end">
<nav class="end-links" aria-label="More">{END_LINKS}</nav>
<p>FactorioGPT · Factorio 2.1, base game · All numbers on this page come from the build's logs, measurements and verification runs, or are computed by the bit-exact reference of the model. Screenshots and videos are captured in-game.</p>
<p class="by">By Arjun Gupta · November 2026</p>
<div class="end-map"><img src="assets/white/shots/md/v3_full.avif" alt="The machine, layer after layer" loading="lazy" decoding="async"></div>
</footer>
<button id="totop" type="button" aria-label="Back to the top"><span>↑ Top</span></button>
{MACHINE}
<script type="application/json" id="host">{json.dumps(HOST, separators=(",", ":"))}</script>
<div id="tip" role="tooltip"></div>
<script type="module" src="app/inline/inline.mjs" onerror="fgDown()"></script>
</body>
</html>
"""
if EDIT:   # the opening and the footer, which are written into the page above
    one = lambda m: ed(m.group(0), "build_inline.py", m.group(1), kind="html")
    page = re.sub(r"<h1>(.*?)</h1>", lambda m: ed(m.group(0), "build_inline.py", TITLE, kind="quoted"), page, count=1)
    page = re.sub(r'<p class="dek">(.*?)</p>', one, page, count=1)
    page = re.sub(r'<div class="byline">(.*?)</div>', one, page, count=1)
    stat = lambda m: ed(m.group(0), "build_inline.py", m.group(0), m.group(1) or m.group(2), "html")
    page = re.sub(r'<div class="hstats">.*?</div></div>', lambda h: re.sub(r'<b>([^<]*)</b>|<span>([^<]*)</span>', stat, h.group(0)), page, count=1)
    page = re.sub(r'(?<=</nav>\n)<p>(FactorioGPT.*?)</p>', one, page, count=1)
    page = page.replace('<html lang="en">', '<html lang="en" class="editing">', 1).replace("</title>", "</title>\n<script>if (/[?&]calm/.test(location.search)) document.documentElement.classList.add('calm')</script>", 1).replace("</body>", '<script type="module" src="app/edit.mjs"></script>\n</body>', 1)
OUT = None if EDIT else "single.html"

if __name__ == "__main__" and OUT:
    # (the article's closing line names the other edition: here that is the side-by-side front page)
    (ROOT / OUT).write_text(page.replace('href="single.html">single-column edition', 'href="index.html">side-by-side edition'))
    print(f"wrote {ROOT / OUT} ({len(page) / 1e3:.0f} kB) · {n_fig} figures in {n_run} runs · {n_walk} stops in the game · world steps {world_i}")
