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
import re
from pathlib import Path

import build_html as B

ROOT = Path(__file__).resolve().parent
META = json.loads((ROOT / "assets" / "app" / "meta.json").read_text())
QUOTED = ["TELL ME A JOKE", "DO YOU LIKE IRON?", "WHAT IS YOUR NAME?", "WHAT DO YOU THINK OF TRAINS?", "I AM SAD", "HI"]
SHORT = {1: "Factorio", 2: "Walkthrough", 3: "Numbered wires", 4: "Tokens", 5: "Embeddings", 6: "Attention", 7: "MLP and RMSNorm",
         8: "Next token", 9: "Back to letters", 10: "The clock", 11: "Training", 12: "Verification", 13: "Building it",
         14: "Learning in-game"}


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
    return "\n".join(md(b.strip()) for b in re.split(r"\n\s*\n", "\n".join(keep)) if b.strip())


# ---- figures: which steps of a scene module make one figure
def beat(a, b=None, box=None, dur=None, on=(), start=0, h=None, text=None, walk=False, html=None):
    return {"a": a, "b": a if b is None else b, "box": box, "dur": dur, "on": on, "start": start, "h": h, "text": text, "walk": walk, "html": html}


R = lambda a, b: tuple(range(a, b + 1))

# the neuron built in the game, and the neurons in the build: photographs, gone through part by part
VIDEO_SIZE = {"flyover_v3": (1600, 900), "chat_v3_realtime": (1920, 284), "trainer_learning": (1600, 476)}   # px, measured


def stage(steps):
    """A stretch in the game: the view pinned to the window, one stop per caption (attributes, words)."""
    caps = "".join(f'<div class="walk-step"{a}>{body}</div>' for a, body in steps)
    # one stop that is a recording: no pinned full window, just the caption beside the recording at its own shape
    one = re.search(r'data-video="([^"]+)"', steps[0][0]) if len(steps) == 1 else None
    cls, ar = ("walk short", f";--ar:{VIDEO_SIZE[one.group(1)][0]}/{VIDEO_SIZE[one.group(1)][1]}") if one and one.group(1) in VIDEO_SIZE else ("walk", "")
    return f'<section class="{cls}" style="--n:{len(steps)}{ar}"><div class="walk-pin"><div class="walk-cap">{caps}</div><div class="walk-stage"></div></div></section>'


WALK_TOY = stage([
    (' data-shot="toy_dot" data-hues="#c0392b|#2e7d3c|#141414|#141414"', "<h3>The same circuit, in the game</h3><p>Here is that neuron built in Factorio: four entities and three wires.</p>"),
    (' data-mark="0" data-label="x" data-zoom="1.15"', "<p>One constant combinator holds x on the red wire: A is 3, B is −1, C is 2.</p>"),
    (' data-mark="1" data-label="w" data-zoom="1.15"', "<p>Another holds w on the green wire: A is 2, B is 4, C is 1.</p>"),
    (' data-mark="2" data-label="each × each" data-zoom="1.15"', "<p>The arithmetic combinator reads both wires. It is set to <code>each × each</code>, with one output signal, N.</p>"),
    (' data-mark="3" data-label="N = 4" data-zoom="1.15"', "<p>The display panel shows the result, 4, the way the model's screen shows letters: one record per value, \"if N is 4, show 4\".</p>"),
])
WALK_BUILD = stage([
    (' data-shot="v3_neuron" data-cap="64" data-hues="#2e7d3c|#141414" data-mark="0" data-label="one row of weights" data-zoom="1.25"', "<h3>In the build</h3><p>Each neuron in the build is that same pair. The constant combinator holds one row of weights: here 278 int8 numbers, with the zeros left out.</p>"),
    (' data-mark="1" data-label="each × each" data-zoom="1.25"', "<p>The arithmetic combinator beside it is set to <code>each × each</code> and writes one signal.</p>"),
    (' data-shot="v3_neurons_block" data-hues="#c2501d|#2b5b98" data-mark="0" data-label="64 neurons" data-zoom="1"', "<p>They are packed in blocks. This one is 64 neurons, all reading one input wire. One layer's query, key and value products take 864 of them.</p>"),
    (' data-mark="1" data-label="shifts" data-zoom="1.2"', "<p>Beside the block, one shift per output wire rescales the results.</p>"),
])

BEATS = {
    "dot": [
        beat(0, 1, box=(204, 548), dur=(.7, 1.1)),
        beat(2, 4, box=(204, 468), dur=(1.2, 2, 1.6), on=(0,)),
        beat(5, html=WALK_TOY),
        beat(6, 7, box=(128, 612), dur=(2.6, 2)),
        beat(8, 9, html=WALK_BUILD),
    ],
    "rules": [
        beat(0, box=(156, 384), dur=(2.8,), h="A dot product in one entity", text="`each × each` with one output signal multiplies the matching signals of two wires and adds the products: (3, −1, 2) · (2, 4, 1) = 4. That is one combinator per neuron."),
        beat(1, box=(156, 346), dur=(2.4,), start=.3, h="A number times a vector", text="`each × R → each` multiplies every signal on a wire by one number, R, again in one entity. Normalization and the attention-weighted values both use it."),
        beat(2, box=(150, 388), dur=(3.2,), start=.3, h="A sum of squares", text="`each ^ 2` with one output signal squares every signal and adds the squares: 9 + 1 + 4 = 14. RMSNorm starts from this."),
        beat(3, box=(160, 402), dur=(2.8,), start=.3, h="1,210 signals on one wire", text="A wire holds at most 1,210 different signals, so that is the widest vector there is. The model's 288 numbers fit with room to spare, and so do the MLP's 1,152."),
        beat(4, box=(170, 372), dur=(3.2,), start=.3, h="Numbers are int32, and they wrap", text="Add 1 to the largest number, 2,147,483,647, and the carry runs through all 32 bits into the sign: the result is −2,147,483,648. So everything in the model is fixed point, kept well inside the range."),
        beat(5, box=(218, 340), dur=(2.8,), start=.3, h="Division drops the fraction", text="Division truncates toward zero on both sides: 7 / 2 is 3, and −7 / 2 is −3. Dividing by zero gives zero instead of an error. Softmax's one division relies on this."),
        beat(6, box=(160, 392), dur=(3.4,), start=.3, h="A right shift copies the sign in", text="`>>` slides the bits to the right and fills the gap with copies of the sign, so −20 >> 2 is −5. Only the low five bits of the amount count: 40 >> 33 is the same as 40 >> 1. Every matrix product is rescaled this way."),
        beat(7, box=(162, 362), dur=(3.4,), start=.3, h="One tick per combinator", text="A value moves one combinator per tick. Here 5 passes through + 1, × 2 and − 3: each row is one tick later, and the newest result is one column further along. The clock is designed around this."),
        beat(8, box=(156, 340), dur=(2.6,), start=.3, h="Wires reach nine tiles", text="A wire spans about 9 tiles, measured edge to edge between the two entities it joins. That limit shapes the whole layout and its routing."),
        beat(9, box=(140, 470), dur=(3.4,), start=.3, h="What a tick costs", text="Each signal-multiply costs about 1.5 ns per tick on an M5 MacBook. The model has 8,483,616 weights, one multiply each, so a tick takes 12.7 ms: about 79 updates per second, where 60 is real time."),
    ],
    "tokens": [
        beat(0, 1, box=(150, 402), dur=(1.2, 2.8)),
        beat(2, box=(130, 566), dur=(3.2,), on=(0, 1), h="One token, one signal", text="Token 190 is one of the 768 in the vocabulary. On the wire it is a single signal set to 1; every other token is absent."),
        beat(3, box=(190, 420), dur=(2.8,)),
        beat(4, box=(136, 482), dur=(1.8,)),
    ],
    "tokdd": [
        beat(0, box=(232, 384), dur=(2.4,), h="Chunks first", text="Text is first split into chunks with one pattern, so a space stays with the word after it, as in GPT-2."),
        beat(1, box=(130, 512), dur=(4.6,), start=.2, h="Merges stop at 8 letters", text="Merges are learned on those chunks over all the bot's replies, and any merge that would make a token longer than 8 letters is skipped. That is why ␣COMBINATORS ends as two tokens."),
        beat(2, box=(140, 486), dur=(3.6,), start=.2, h="One step per letter, then one per token", text="A conversation is `<`, the prompt one letter at a time, `>`, the reply in tokens, then `<`. The median dialogue is 90 characters but 51 tokens; the prompt half doesn't compress, by design."),
        beat(3, box=(140, 500), dur=(3.2,), start=.2, h="Positions and tokens never collide", text="Merged tokens use signals from 256 on. Signals 0 to 255 carry the positions, so a token can never collide with a position on the same wire."),
    ],
    "embed": [
        beat(0, 1, box=(150, 476), dur=(1.6, 1.4)),
        beat(2, 4, box=(150, 548), dur=(1.4, 1.8, 1.8), on=(0, 1)),
    ],
    "fixed": [
        beat(0, box=(152, 424), dur=(3,), h="Q.8", text="Activations are Q.8 fixed point: the integer 256 means 1.0. The low eight bits are the fraction."),
        beat(1, box=(140, 492), dur=(3.4,), start=.2, h="int8 weights, one scale per matrix", text="Weights are int8, from −127 to 127, with one power-of-two scale per matrix. The embedding tables are stored directly in Q.8."),
        beat(2, box=(130, 506), dur=(5,), start=.2, h="A product, then one shift", text="So a matrix product is `(each × each) >> s`: one combinator per neuron, then one shift for the whole output vector."),
        beat(3, box=(130, 470), dur=(4,), start=.2, h="Folded in at export", text="RMSNorm gains and attention's 1/√d<sub>head</sub> are multiplied into the next weights at export, so they cost nothing in the game."),
    ],
    "attn": [
        beat(0, 2, box=(92, 560), dur=(1.2, 2.4, 2.6)),
        beat(3, 5, box=(146, 604), dur=(1.8, 1.4, 1.2)),
        beat(6, 9, box=(96, 604), dur=(2, 1.4, 1, 1.2), on=R(3, 5)),
        beat(10, 13, box=(146, 604), dur=(1.6, 2.6, 1.4, 1.6), on=R(3, 9)),
        beat(14, 16, box=(146, 668), dur=(1.8, 2, 2), on=R(3, 13)),
        beat(17, 19, box=(92, 668), on=R(0, 16), walk=True, text={
            18: "<h4>The whole block</h4><p>Layer 3's attention, lit with the same numbers: 256 rows, 16 of them written so far.</p>",
            19: "<h4>All eight layers</h4><p>The same block is in every layer. Across the 8 layers, the KV cache and score grid take 45,056 entities, 45% of the build.</p>"}),
    ],
    "iattn": [
        beat(0, box=(96, 600), dur=(2.4,), h="raw = q · k", text="One `each × each` combinator per position and head gives the raw score."),
        beat(1, box=(96, 600), dur=(3.2,), on=R(0, 0), h="s = (raw + 2²⁸) >> 8", text="2²⁸ is added before the shift so every valid score is non-zero: a zero signal can't be told apart from no signal."),
        beat(2, box=(96, 600), dur=(2.8,), on=R(0, 1), h="m = max s", text="A selector combinator finds the largest score."),
        beat(3, box=(96, 600), dur=(2.4,), on=R(0, 2), h="e = EXP[(m − s) >> 5]", text="A 64-level table with a step of 0.125: e = round(1024 · exp(−k/8)), and 0 beyond 8.0. Only the 47 levels that change e need a decider."),
        beat(4, box=(96, 600), dur=(2.4,), on=R(0, 3), h="out = Σ e·v / Z", text="Z is the sum of e. One division finishes the weighted average, truncating toward zero."),
        beat(5, box=(96, 600), dur=(2.2,), on=R(0, 4), h="Masking", text="The offset is added to every position, written or not, so one decider per head passes only the scores of positions on a mask wire."),
    ],
    "mlp": [
        beat(0, 2, box=(96, 532), dur=(2, 2.2, 2)),
        beat(3, box=(172, 430), dur=(3.6,)),
        beat(4, 7, box=(100, 520), dur=(1.6, 1, 3.2, 1.6)),
    ],
    "head": [
        beat(0, 1, box=(96, 372), dur=(1.4, 2.6)),
        beat(2, 4, box=(96, 600), dur=(2.4, 1.4, 2.6), on=(0, 1)),
    ],
    "tieproof": [beat(0, 2, box=(100, 546), dur=(2.4, 2.8, 2.2))],
    "detok": [
        beat(0, 2, box=(92, 404), dur=(1.2, 2.8, 1.2)),
        beat(3, 6, box=(92, 600), dur=(1.4, 1.6, 2.6, 1.4), on=(0, 1, 2)),
    ],
    "clock": [beat(0, 5, walk=True)],
    "qat": [
        beat(0, 2, box=(108, 500), dur=(2.8, 2, 2)),
        beat(3, box=(262, 424), dur=(2.8,), h="The schedule", text="12,000 steps in float, then 3,000 quantization-aware steps with the circuit's integer forward pass. On one rented H100 it took 6.3 minutes."),
    ],
    "qatdd": [
        beat(0, box=(134, 408), dur=(3.6,), h="Matmul", text="`floor((x @ round(W·2^s).clamp(−127, 127)ᵀ) / 2^s)`, with straight-through gradients for both round and floor. The shifts are frozen per matrix after the float phase."),
        beat(1, box=(150, 426), dur=(3.6,), start=.25, h="RMSNorm", text="`x >> 4`, then Σ x² / d. The 1/√ value comes from the same decider-bank table the circuit uses, with the gradient of the true 1/√."),
        beat(2, box=(134, 376), dur=(4,), start=.25, h="Attention", text="The scores use the same `>> 8`, softmax uses the exp staircase, and the division truncates."),
        beat(3, box=(130, 336), dur=(3,), start=.25, h="Export", text="int8 matrices plus shift amounts, and Q.8 embeddings. Python's integer reference then replays the first 40 validation chats: 1,962 of 1,962 next-token predictions match the QAT model exactly."),
    ],
    "proof": [
        beat(0, box=(104, 304), dur=(2.6,), h="Training", text="The QAT model against the integer reference, on every position of 40 validation chats: 1,962 of 1,962 tokens."),
        beat(1, box=(104, 366), dur=(2.4,), start=.25, on=R(0, 0), h="Bench world", text="The in-game screen against the reference, in a fresh test world: 10 of 10 prompts (some on a smaller 1M-parameter copy), plus the \"screen full\" stop."),
        beat(2, box=(104, 430), dur=(2.4,), start=.25, on=R(0, 1), h="Blueprint", text="The exported 85 MB blueprint, pasted into an empty world: it matches."),
        beat(3, box=(104, 668), dur=(2,), start=.25, on=R(0, 2), h="Main save", text="The model deployed in the normal save: it matches."),
        beat(4, box=(204, 366), dur=(3.2,)),
        beat(5, box=(130, 532), dur=(3.6,), h="One line per combinator", text="The integer reference is 167 lines of NumPy, and each operation mirrors one combinator."),
    ],
    "trainer": [
        beat(0, box=(130, 512), dur=(2.6,), text="The weights live in memory cells so they can change: 3,040 of them."),
        beat(1, box=(140, 492), dur=(2.6,), start=.25, text="The forward pass runs over all 8 positions at once."),
        beat(2, box=(140, 562), dur=(2.6,), start=.25, text="The error is the probabilities minus the one-hot of the right letter."),
        beat(3, box=(136, 592), dur=(3.4,), start=.25, text="Backprop carries it through the output layer, the MLP and attention, and each matrix gets its gradient as an outer product, one combinator per row."),
        beat(4, box=(150, 484), dur=(3.4,), start=.25, text="Every 63 ticks, an update pulse adds −gradient / 2<sup>k</sup> to every weight. After 100 steps, all 3,040 weights equal the integer reference exactly."),
    ],
}
# scenes whose own paragraph is replaced by the words of their figures (it said the same things in one go)
REPLACE = {"One step of gradient descent", "Four checks"}

# the walkthrough of the build had no text on the old page: a paragraph for each stop (world step index -> words)
WALK_TEXT = {
    3: "<h3>The whole machine</h3><p>The build is 1,418 tiles wide and 394 tall. A token enters on the left, passes through the embedding and eight layers, and leaves through the output head on the right.</p>",
    4: "<h3>The keyboard</h3><p>31 keys, one character each. A length decider turns whatever was typed into a count, and a key gate passes one key per step: at position 15 it lets key 16 through.</p>",
    5: "<h3>The controller</h3><p>A selector reads the game tick, and the phase is (tick − start) mod 287. The position register adds 1 on each commit pulse. A done flag is set when the model predicts <code>&lt;</code>.</p>",
    6: "<h3>The embedding</h3><p>Each constant combinator holds one column of both tables, and the arithmetic combinator beside it computes <code>each × each</code>. The deciders at the end are the first RMSNorm.</p>",
    7: "<h3>One full layer</h3><p>Attention on one side: the query, key and value neurons and the 256-row cache grid. The MLP on the other: 1,152 neurons up, 288 back down.</p>",
    8: "<h3>The output head</h3><p>A final RMSNorm, then 768 neurons in blocks of 48, one per token. A selector picks the largest and a decider turns it into a one-hot.</p>",
    9: "<h3>The detokenizer</h3><p>Eight letter tables hold every token's letters. A dot product with the token reads one letter code from each, and the letter bus carries each code to its screen cell.</p>",
    10: "<h3>The screen</h3><p>768 display panels, one letter each. This is where the answer appears.</p>",
}
VIDEO_TEXT = {"flyover_v3": "<h3>The fly-over</h3><p>From the keyboard, across all 8 layers to the output head, then out to the whole build.</p>"}


cap = lambda t: t[:1].upper() + t[1:]

# Things drawn onto a chart, in its own 760 x 380 coordinates (the chart files themselves are generated, and are not
# edited). trainer_accuracy: a small photo beside the cliff where the weights blow up, standing on the 40% line.
CHART_EXTRA = {"trainer_accuracy": '<image href="assets/togi.webp" x="176" y="157" width="75" height="57" preserveAspectRatio="xMidYMax meet"/>'}


def chart(name):
    svg = B.chart_svg(name)
    return svg.replace("</svg>", CHART_EXTRA[name] + "</svg>", 1) if name in CHART_EXTRA else svg


def auto_walk_text(kind, name):
    """Words for a place that has none of its own: its name and its labelled parts."""
    if kind == "view":
        return f"<h4>{H.escape(cap(META['viewTitles'].get(name, name)))}</h4>"
    # the parts as a numbered list in the colours of their squares on the picture (the same rule as the camera's:
    # ember, blue and ink in turn, a part marked grey stays grey), so the list is the picture's key
    s, j, rows = META["shots"][name], 0, []
    for n, a in enumerate(s["ann"]):
        if a.get("tc") == "#999999":
            hue = "#8a8a8a"
        else:
            hue, j = ("#c2501d", "#2b5b98", "#141414")[j % 3], j + 1
        rows.append(f'<li style="--hue:{hue}"><i>{n + 1}</i><b>{H.escape(a["k"])}</b><span>{H.escape(a["t"])}</span></li>')
    return f"<h4>{H.escape(cap(s.get('place') or name))}</h4>" + (f'<ul class="parts">{"".join(rows)}</ul>' if rows else "")


# ---- the article
src = (ROOT / "factoriogpt.md").read_text()
src = re.sub(r"^---.*?---\s*", "", src, flags=re.S)
_, rest = src.split("## Contents", 1)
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


n_fig = n_walk = 0
for chunk in re.split(r"^## ", rest, flags=re.M)[1:]:
    head, _, body = chunk.partition("\n")
    m = re.match(r"(\d+)\. (.*)", head.strip())
    if not m:
        continue
    num, stitle = int(m.group(1)), m.group(2)
    sid = slug(f"{num}-{stitle}")
    toc.append((sid, SHORT.get(num, stitle)))
    sec_h2 = f'<h2 id="{sid}">{H.escape(stitle)}</h2>'           # goes with whatever comes first: text, or a walk's first paragraph
    for sc in re.split(r"^### ", body, flags=re.M)[1:]:
        heading, _, sbody = sc.partition("\n")
        heading = heading.strip()
        marker = re.search(r"<!-- scene: (.*?) -->", sbody)
        if not marker:
            continue
        text = "" if heading in REPLACE else prose(sbody)
        # the scene's own words, until something uses them (no heading of its own when it only repeats the section's)
        lead = ("" if heading.lower() == stitle.lower() else f"<h3>{H.escape(heading)}</h3>") + text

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
                    listed = False
                    if world_i in WALK_TEXT:
                        lead = ""                                  # the walkthrough: its stops have their own words
                        fallback = WALK_TEXT[world_i]
                    else:
                        fallback = auto_walk_text(kind, key); listed = 'class="parts"' in fallback
                    step(attrs(world=world_i), fallback, key=listed); world_i += 1
            elif vis == "video":
                step(attrs(video=parts[1]), VIDEO_TEXT.get(parts[1], ""))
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
                        lead = ""; flush(); out.append(sec_h2 + bt["html"]); sec_h2 = ""; n_walk += bt["html"].count("walk-step")
                    elif bt["walk"]:                              # the module's own in-game views, side by side
                        for k in range(bt["a"], bt["b"] + 1) if vis != "clock" else [0]:
                            extra = (bt["text"] or {}).get(k, f"<h4>{H.escape(heading)}</h4>")
                            step(attrs(vis=vis, step=k, on=",".join(map(str, bt["on"])), box=",".join(map(str, bt["box"])) if bt["box"] else None, scrub=16 if vis == "clock" else None), extra)
                    else:
                        say(); flush()
                        if bt["h"] or bt["text"]:
                            out.append((f"<h4>{md(bt['h']).removeprefix('<p>').removesuffix('</p>')}</h4>" if bt["h"] else "") + (md(bt["text"]) if bt["text"] else ""))
                        out.append(figure(vis, bt)); n_fig += 1
        say()                                                     # a scene none of whose items used its words
flush()

# the appendix: the key numbers as a grid
g = re.search(r"<details>\s*<summary><b>Appendix: at a glance</b></summary>(.*?)</details>", rest, flags=re.S)
if g:
    rows = re.findall(r"^\| (?!---)([^|]+?) \| ([^|]+?) \|$", g.group(1), flags=re.M)
    out.append('<h2 id="at-a-glance">At a glance</h2><div class="glance">' + "".join(
        f'<div><div class="k">{H.escape(k)}</div><div class="v">{md(v).removeprefix("<p>").removesuffix("</p>")}</div></div>' for k, v in rows if k.strip()) + "</div>")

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
    title = re.sub(r"<[^>]+>", "", m.group(3))
    hid, n = f"{tree[-1][0]}--{slug(title)}", 2
    while any(hid == i for _, _, subs in tree for i, _ in subs):
        hid, n = f"{tree[-1][0]}--{slug(title)}-{n}", n + 1
    tree[-1][2].append((hid, title))
    return f'<h3 id="{hid}">{m.group(3)}</h3>'


# (the blocks in page order, headings given their ids: the side-by-side edition, build_side.py, lays the same ones out in rows)
blocks = [re.sub(r'<h2 id="([^"]+)">(.*?)</h2>|<h3>(.*?)</h3>', heading, b) for b in out]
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
page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{TITLE}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@300..500&display=swap">
<link rel="stylesheet" href="app/base.css">
<link rel="stylesheet" href="app/machine.css">
<link rel="stylesheet" href="app/inline/inline.css">
</head>
<body>
<div id="err" hidden></div>
<header class="top" id="top">
<h1>{TITLE}</h1>
<p class="dek">A language model that runs inside the game: 100,093 entities, one token every 287 ticks.</p>
<div class="byline">November 2026</div>
<div id="hscreen"><video src="assets/white/video/chat_hero.mp4" poster="assets/white/video/chat_hero.jpg" autoplay muted loop playsinline></video></div>
<form class="ask" id="askform" autocomplete="off"><input id="askin" maxlength="31" placeholder="Type a prompt" data-default="TELL ME A JOKE" spellcheck="false" autocapitalize="characters" enterkeyhint="go" aria-label="Your prompt"><button type="submit">Run it</button></form>
<div class="hstats"><div><b>8,483,616</b><span>parameters</span></div><div><b>100,093</b><span>vanilla entities</span></div><div><b>768</b><span>BPE tokens</span></div></div>
</header>
<nav id="toc" aria-label="Contents">{toc_html}</nav>
<article class="col">
{article}
</article>
<footer class="end">
<p>FactorioGPT · Factorio 2.1, base game · All numbers on this page come from the build's logs, measurements and verification runs, or are computed by the bit-exact reference of the model. Screenshots and videos are captured in-game.</p>
<div class="end-map"><img src="assets/white/shots/v3_full.avif" alt="The whole machine, layer after layer" loading="lazy" decoding="async"></div>
</footer>
{MACHINE}
<script type="application/json" id="host">{json.dumps(HOST, separators=(",", ":"))}</script>
<div id="tip" role="tooltip"></div>
<script type="module" src="app/inline/inline.mjs"></script>
</body>
</html>
"""
if __name__ == "__main__":
    (ROOT / "index.html").write_text(page)
    print(f"wrote {ROOT / 'index.html'} ({len(page) / 1e3:.0f} kB) · {n_fig} figures · {n_walk} stops in the game · world steps {world_i}")
