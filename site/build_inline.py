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
SHORT = {1: "Factorio", 2: "Neural network → Factorio", 3: "Overview", 4: "Tokens", 5: "Embeddings", 6: "Attention", 7: "MLP and RMSNorm",
         8: "Next token", 9: "The screen", 10: "The clock", 11: "Training",
         12: "Learning in-game"}


EDIT = os.environ.get("FG_EDIT") == "1"
# FG_SRC=details.md: the "Random technical details" page (build_side.py builds it after the front page), from its own Markdown
SRC = os.environ.get("FG_SRC", "factoriogpt.md")
DETAILS = SRC != "factoriogpt.md"   # edit.html (edit_server.py): each piece of text carries where it comes from


def ed(html, file, old, val=None, kind=None, **more):
    """Edit mode: tag the first element of html with its source (the file, the exact source text, the part shown).
    kind: none for markdown, "html" for words written as HTML in a .py file, "quoted" for a string literal, "ann" for a
    label in data/annotations.json."""
    if not EDIT:
        return html
    a = f' data-ef="{H.escape(file)}" data-eo="{H.escape(old)}" data-ev="{H.escape(old if val is None else val)}"'
    a += (f' data-ek="{kind}"' if kind else "") + "".join(f' data-e{k}="{H.escape(str(v))}"' for k, v in more.items())
    return re.sub(r"^(\s*<[a-z0-9]+[^>]*?)(/?>)", lambda m: m.group(1) + a + m.group(2), html, count=1)


def edblk(html):
    """Edit mode: words of several blocks (paragraphs, a list): the blocks after the first are edited and saved with it."""
    if not EDIT:
        return html
    n = [0]
    def sib(m):   # every block after the first: edited with it, saved through it
        n[0] += 1
        return m.group(0) if n[0] == 1 else f'<{m.group(1)} class="edsib">'
    return re.sub(r"(?m)^<(p|ul|ol)>", sib, html)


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
    return "\n".join(ed(md(b.strip()), SRC, b.strip()) for b in re.split(r"\n\s*\n", "\n".join(keep)) if b.strip())


# ---- figures: which steps of a scene module make one figure (on the page, a module's consecutive figures and their
# words make one run: see runs() below). on: the earlier steps this figure's state keeps (none given: everything the
# run's state before it had). fig=False: the words only, where the drawing would repeat an earlier one
def beat(a, b=None, box=None, dur=None, on=(), start=0, h=None, text=None, walk=False, html=None, fig=True, center=False):
    return {"a": a, "b": a if b is None else b, "box": box, "dur": dur, "on": on, "start": start, "h": h, "text": text, "walk": walk, "html": html, "fig": fig, "center": center}


R = lambda a, b: tuple(range(a, b + 1))

# the neuron built in the game, and the neurons in the build: photographs, gone through part by part
# (the real-time screen is shown as its panel copy: the screen's two 32-cell rows cut in halves and stacked, 4 x 16 cells,
# so its letters are four times the size of the full-width strip's)
VIDEO_SIZE = {"trailer": (1280, 720), "flyover_v3": (1600, 900), "chat_hero": (1800, 1064), "chat_v3_realtime": (1720, 1104), "trainer_learning": (1600, 476)}   # px, measured
PANEL_VIDEO = {"chat_v3_realtime"}   # (the real-time screen as 4 rows of 16, so its letters can be read)
# recordings shown across the whole window, with the game's ground (assets/video): name -> what it shows (for screen readers)
FULL_VIDEO = {"flyover_v3": "A flight over the build: from the keyboard, across all 8 layers to the output head, then out over the whole build"}
# a recording's legend, drawn over it ([words, left %, top %] of the video's own frame), and its step counter: the
# trainer's video has a frame every 14 SGD steps at 12 frames a second, 4,550 steps (harness/record_trainer.py)
VIDEO_LEGEND = {}   # (labels over a recording: none on this page)
VIDEO_STEPS = {}
SOLO_VIDEO = {"chat_hero", "chat_v3_realtime"}   # recordings shown in one column, words on top, rather than as a stop of a stage
VIDEO_TITLE = {"trailer": "From Factorio’s official trailer", "chat_hero": "The screen answering “TELL ME A JOKE”, sped up 9 times"}   # (a line over a recording)
# phones get a recording's smaller encode where there is one (VIDEO.sm.mp4)
# Real-game moments (harness/capture_moments.py; they need a player in the game). Each is used once its picture
# exists (meta.json "moments", build_site.py), and until then the page keeps the stops it has: the settings windows and
# the wire's readout sit over the circuit's stops (INSET: stop -> picture); the screen at night and the pasted ghosts
# are stops of their own (STILL: before or after which world step, in which scene: the picture, its words)
MOMENTS = META.get("moments", {})
inset = lambda n: f' data-inset="{n}"' if n in MOMENTS else ""
STILL = {("after", "screentop", "overview"): ("night", "<h3>The screen at night</h3><p>The same screen in the game at night: each panel lights its own character.</p>"),
         ("before", "v3_layer0", "Generated, then pasted"): ("ghosts", "<h3>Pasted as ghosts</h3><p>A layer's blueprint pasted into an empty world: every entity first appears as a ghost, then is built.</p>")}


WCEN_T = [""]   # the title of a stage with no words (beat center), set as its scene starts


# words in a stage's note marked in the colour of their label in the drawing
NOTE_MARK = {"key cells": "#c2501d", "score combinators": "#2456a4"}


def note_p(attrs):
    """One stop's note under a centred stage's title: shown while its stop is the one drawn, editable in edit mode."""
    m, k = re.search(r'data-note="([^"]*)"', attrs), re.search(r'data-step="(\d+)"', attrs)
    if not m:
        return ""
    t = H.unescape(m.group(1))
    body = H.escape(t)
    for w, c in NOTE_MARK.items():
        body = body.replace(w, f'<span class="pk" style="--h:{c}">{w}</span>')
    return ed(f'<p class="wcen-c" data-n="{k.group(1)}" hidden>{body}</p>', "build_inline.py", t, kind="quoted")


def stage(steps):
    """A stretch in the game: the view pinned to the window, one stop per caption (attributes, words)."""
    caps = "".join(f'<div class="walk-step"{a}>{body}</div>' for a, body in steps)
    # one stop that is a recording: no pinned full window, just the caption beside the recording at its own shape
    one = re.search(r'data-video="([^"]+)"', steps[0][0]) if len(steps) == 1 else None
    cen = " wcen" if 'data-cen="1"' in steps[0][0] else ""
    notes = "".join(note_p(a) for a, _ in steps) if cen else ""
    stg = f'<div class="wcen-box"><div class="wcen-head">{WCEN_T[0]}{notes}</div><div class="walk-stage"></div></div>' if cen else '<div class="walk-stage"></div>'   # (its title held with the picture, over it)
    cls, ar = ("walk short", f";--ar:{VIDEO_SIZE[one.group(1)][0]}/{VIDEO_SIZE[one.group(1)][1]}") if one and one.group(1) in VIDEO_SIZE else ("walk", "")
    return f'<section class="{cls}{cen}" style="--n:{len(steps)}{ar}"><div class="walk-pin"><div class="walk-cap">{caps}</div>{stg}</div></section>'


def sigs(hue, *pairs):
    """A wire's signals as a row of small cards: each name, in the wire's colour, and its value."""
    return f'<div class="sigs" style="--h:{hue}">' + "".join(f"<span><b>{n}</b><i>=</i>{v}</span>" for n, v in pairs) + "</div>"


WALK_TOY = stage([
    (' data-shot="toy_dot"', "<h3>circuit in the game</h3><p>In Factorio, one neuron can be represented with four entities and three wires:</p>"),
    (' data-mark="0" data-label="x"' + inset("constant"), "<p>One constant combinator holds the input x on the red wire:</p>" + sigs("#c0392b", ("A", "3"), ("B", "−1"), ("C", "2"))),
    (' data-mark="1" data-label="w"' + inset("hover"), "<p>Another holds the weights w on the green wire:</p>" + sigs("#2e7d3c", ("A", "2"), ("B", "4"), ("C", "1"))),
    (' data-mark="2" data-label="each × each"' + inset("arith"), "<p>The arithmetic combinator reads both wires and is set to <code>each × each</code> to output signal N.</p>"),
    (' data-mark="3" data-label="N = 4"', "<p>A display panel shows a symbol for each value it has, here \"if N is 4 -&gt; display the digit 4\".</p>"),
])
WALK_BUILD = stage([
    (' data-shot="v3_neuron" data-cap="64" data-mark="0" data-label="one row of weights" data-zoom="1.25"', "<h3>Neurons in the build</h3><p>In the build, each neuron is a constant combinator holding one row of weights, beside an arithmetic combinator set to <code>each × each</code>. Here the row is 278 whole numbers from −127 to 127, with the zeros left out.</p>"),
    (' data-mark="1" data-label="each × each" data-zoom="1.25"', "<p>The arithmetic combinator beside it is set to <code>each × each</code> and writes one signal.</p>"),
    (' data-shot="v3_neurons_block" data-mark="0" data-label="64 neurons" data-zoom="1"', "<p>They are packed in blocks. This one is 64 neurons, all reading one input wire.</p>"),
    (' data-mark="1" data-label="rescale" data-zoom="1.2"', "<p>Signals in the game can only hold whole numbers, so each weight is multiplied by a power of two and rounded: with 2⁸ = 256, a weight of 0.37 is stored as 95. Every product then comes out 256 times too big. A power of two means one right shift (<code>&gt;&gt; 8</code>) undoes it, so one combinator per output wire shifts the results back down.</p>"),
])

BEATS = {
    "dot": [
        beat(0, 1, box=(140, 506), dur=(1.6, 2.6)),
        beat(2, 4, box=(140, 510), dur=(2, 2.6, 2.4), on=(0, 1)),
        beat(5, html=WALK_TOY),
        beat(6, 7, box=(140, 576), dur=(3.4, 2.8), on=(0, 1, 2, 3, 4)),   # (step 5 is the photo: the stop above)
        beat(8, 9, html=WALK_BUILD),
    ],
    "tokens": [
        beat(0, 2, box=(130, 540), dur=(1.6, 2.8, 3.2)),   # (the one-signal step plays under the words before it)
        beat(4, box=(118, 516), dur=(3.2,)),
    ],
    "tokdd": [
        beat(0, box=(230, 350), dur=(2.4,), text="Text is first split into words and punctuation + each space stays with the word after it."),
        beat(1, box=(118, 532), dur=(3.4,), text="Merges are learned on those chunks over all the bot's replies, and any merge that would make a token longer than 8 characters is skipped. Example: ␣COMBINATORS ends as two tokens."),
        beat(2, box=(118, 456), dur=(3.4,), text="Each turn is marked with tags:\n\n- `<` starts the question\n- `>` starts the reply\n- `<` ends the turn"),
        beat(3, box=(140, 506), dur=(3.2,), text="The input wire carries both the token and its position, each as a signal, so they must use different signals: positions use 256 signals and merged tokens use 726 others."),
    ],
    "embed": [
        beat(0, 1, box=(150, 494), dur=(2, 1.8)),
        beat(2, 4, box=(150, 652), dur=(2, 2.6, 3.2), on=(0, 1)),
    ],
    "fixed": [
        beat(0, box=(152, 508), dur=(3.2,), text="Signals hold only whole numbers, so activations are Q.8 fixed point: the integer 256 means 1.0, and the low eight bits are the fraction."),
        beat(1, box=(130, 492), dur=(3.2,), start=.2, text="Weights are 8-bit integers (int8), from −127 to 127, with one power-of-two scale/matrix. The embedding tables are stored directly in Q.8."),
        beat(2, box=(130, 506), dur=(4.2,), text="A matrix product is `(each × each)` `>> s`: one combinator per neuron + one shift per output vector, scaling by 2<sup>s</sup>."),
    ],
    "attn": [
        beat(0, 2, box=(92, 560), dur=(1.8, 2.4, 2.6)),
        beat(3, 5, box=(92, 604), dur=(2, 2.4, 1.2)),
        beat(6, 9, box=(96, 604), dur=(2, 1.4, 1, 1.2)),
        beat(10, 13, box=(146, 604), dur=(1.6, 2.6, 1.4, 1.6)),
        beat(14, 16, box=(146, 604), dur=(2.6, 2, 2.8)),
        beat(17, 19, box=(92, 668), on=R(0, 16), walk=True, center=True, text={   # (no words beside it: a note under its title for each stop)
            17: "The key cells and the score combinators in Factorio. Head 3 is outlined.",
            18: "attention block: q, k and v, the key and value cells, the scores, the weighted values and softmax",
            19: "The same block in all 8 layers"}),
    ],
    "iattn": [
        beat(0, box=(96, 668), dur=(2.4,), text="The main post describes attention with floats, but a Factorio wire carries only whole numbers, so every float is scaled (x256) + rounded. Most steps work the same on these numbers. Scoring is the exception, because it multiplies two of them: q and k are each x256, so the score comes out x256 twice. 0.5 × 0.5 should give 64 (0.25), but 128 × 128 gives 16,384."),
        beat(1, box=(96, 668), dur=(3.2,), text="So the score is fixed before it is used. A shift right by 8 divides by 256 and brings it back to x256. Before the shift, 2²⁸ is added to every score, because a wire drops any signal that is exactly 0, and a real score of 0 would disappear."),
        beat(5, box=(96, 668), dur=(3,), on=R(0, 4), text="That fix has a side effect. The 2²⁸ also goes onto positions that have no token yet, so they would be counted too. One decider per head lets through only the positions up to the current one."),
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
        beat(0, box=(108, 544), dur=(2.8,), text="Training lowers the **loss**: how little probability the model gives the right next token. It starts with ordinary decimals and finishes in the circuit's integer math: **quantization-aware training** (QAT). Weights are rounded to integers and each sum is divided back down, as in the circuit."),
        beat(1, box=(108, 544), dur=(2,), start=.25, text="**Backpropagation** finds each weight's **gradient**: how the loss changes when the weight moves. Rounding is a staircase, flat between steps, so its gradient is 0."),
        beat(2, box=(108, 544), dur=(2,), start=.25, text="So the backward pass treats rounding as a straight line, and each step moves every weight a little against its gradient. The integer math costs little: on held-out chats the loss goes from 0.797 to 0.803 after the switch, and QAT brings it down to 0.782."),
    ],
    "qatdd": [
        beat(0, box=(134, 420), dur=(3.2,), h="Matmul", text="The weights are rounded to 8-bit integers and the result is shifted back, as in the circuit. The backward pass treats the rounding as if it weren't there."),
        beat(1, box=(150, 426), dur=(3.2,), start=.25, h="RMSNorm", text="The same shift by 4, and 1/√ from the circuit's own table. The backward pass uses the gradient of the real 1/√."),
        beat(2, box=(134, 376), dur=(3.2,), start=.25, h="Attention", text="The same score shift, the same exp table and the same truncating division."),
        beat(3, box=(130, 370), dur=(3,), start=.25, h="Export", text="Training ends with 8-bit weights and their shifts: the exact numbers written into the combinators."),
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
        beat(0, box=(130, 480), dur=(2.6,), text="The weights are stored in memory cells so they can change: 3,040 of them."),
        beat(1, box=(140, 492), dur=(2.8,), text="The forward pass runs over all 8 letter positions at once."),
        beat(2, box=(140, 572), dur=(3.2,), text="The error is the predicted probabilities minus the one-hot of the right letter."),
        beat(3, box=(136, 592), dur=(3.2,), text="Backprop carries it through the output layer, the MLP and attention, and each matrix gets its gradient as an outer product, one combinator per row."),
        beat(4, box=(150, 484), dur=(3.2,), text="Every 63 ticks, an update pulse moves every weight a small step against its gradient (plain SGD)."),
    ],
}
# runs whose parts stand one under another (the scene draws part k ST * k further down when S.seq): each passage's crop
# moves down with its part, so the frame travels from one part to the next as it builds
STACK = {"trainer": 480, "fixed": 420, "qatdd": 330, "qat": 460}
for _v, _st in STACK.items():
    for _b in BEATS[_v]:
        _k = (1 if _b["a"] >= 3 else 0) if _v == "qat" else _b["a"]
        if _b["box"]: _b["box"] = (_b["box"][0] + _k * _st, _b["box"][1] + _k * _st)
# scenes whose own paragraph is replaced by the words of their figures (it said the same things in one go)
REPLACE = {"one step of gradient descent", "the reference", "training through rounding"}   # (headings, matched in lower case)

# the walkthrough of the build had no text on the old page: a paragraph for each stop (world step index -> words)
WALK_TEXT = {
    3: "<h3>The prompt</h3><p>A row of 31 keys, one char of your input prompt in each, so a prompt can be up to 31 chars long.</p>",
    4: "<h3>The controller</h3><p>The clock. The game runs at 60 ticks/second, and every 287 ticks (4.8 seconds) the controller takes the token the model chose and feeds it back in as the next input.</p>",
    5: "<h3>The embedding</h3><p>Turns the current character or word piece (token) into a vector of dimension 288. vector form is used by the rest of the machine.</p>",
    6: "<h3>One of the 8 layers</h3><p>Each transformer layer has two parts. <strong>Attention</strong> essentially lets the new token look back at earlier ones (most of it is memory, one row for each of the 256 tokens the model can hold). The second part is the <strong>MLP</strong>  - processes/works on the new token.</p>",
    7: "<h3>The output head</h3><p>Gives each of the 768 tokens in the vocabulary a score. One selector combinator picks the highest, and that token is the next piece of the response.</p>",
    8: "<h3>The detokenizer</h3><p>Turns the chosen token back into letters. A token is up to 8 characters long, so eight tables hold the 1st to 8th character of every token. The chosen token's characters are looked up and sent along one wire to their cells on the screen.</p>",
}
VIDEO_TEXT = {"chat_hero": "<h3>display</h3><p>768 display panels -&gt; one character each.</p>", "flyover_v3": "<h3>The fly-over</h3><p>From the keyboard, across all 8 layers to the output head, then out over the build.</p>"}


cap = lambda t: t[:1].upper() + t[1:]

# Things drawn onto a chart, in its own 760 x 380 coordinates (the chart files themselves are generated, and are not
# edited). trainer_accuracy: a small photo beside the cliff where the weights blow up, standing on the 40% line.
CHART_EXTRA = {}


def chart(name):
    svg = B.chart_svg(name)
    return svg.replace("</svg>", CHART_EXTRA[name] + "</svg>", 1) if name in CHART_EXTRA else svg



# The attention photos are of layer 1 (x = -840 and -769: layer 1's span, KV_X0 in build_site.py), while the
# drawings beside them run layer 3's numbers. Every layer is built alike, so the stop says which is which.
SHOT_NOTE = {"v3_controller": "The combinators never stop computing, so something has to say when a step is done. That is the controller, the small block beside the keyboard. Switching RESET off starts it. It counts the ticks of each step from 0 to 286, and at tick 286 it locks in the chosen token: the token goes to the screen, becomes the next input, and the next step begins. It stops when the model writes <, the end of its answer, or when the screen is nearly full."}


NO_TITLE = {"toy_tokens", "v3_detok"}   # (pictures shown without a title over them)


def auto_walk_text(kind, name):
    """Words for a place that has none of its own: its name and its labelled parts."""
    if kind == "view":
        t = META['viewTitles'].get(name, name)
        return ed(f"<h4>{H.escape(cap(t))}</h4>", "build_site.py", t, kind="quoted")
    # the parts as a numbered list in the colours of their squares on the picture (each part's kind: build_site.py
    # KIND_HUE), so the list is the picture's key
    s, rows = META["shots"][name], []
    for n, a in enumerate(s["ann"]):
        hue = a.get("hue", "#141414")
        k = ed(f'<b>{H.escape(a["k"])}</b>', "data/annotations.json", a["k"], kind="ann", a=f"{name}|{n}|k")
        t = ed(f'<span>{H.escape(a["t"]).replace("_i", "ᵢ")}</span>', "data/annotations.json", a["t"], kind="ann", a=f"{name}|{n}|t")
        rows.append(f'<li style="--hue:{hue}"><i>{n + 1}</i>{k}{t}</li>')
    note = ed(f"<p>{H.escape(SHOT_NOTE[name])}</p>", "build_inline.py", SHOT_NOTE[name]) if name in SHOT_NOTE else ""
    place = s.get('place') or name
    h4 = "" if name in NO_TITLE else ed(f"<h4>{H.escape(cap(place))}</h4>", "build_site.py", place, kind="quoted") if s.get('place') else f"<h4>{H.escape(cap(name))}</h4>"
    return h4 + note + (f'<ul class="parts">{"".join(rows)}</ul>' if rows else "")


# ---- the article
src = (ROOT / SRC).read_text()
src = re.sub(r"^---.*?---\s*", "", src, flags=re.S)
opening, rest = src.split("## Contents", 1)
# the opening's own paragraph ("No mods. ...": the article's first) and the line under the hero, as the Markdown edition
# has them (one source for both editions)
_paras = [p.strip() for p in re.split(r"\n\s*\n", opening) if p.strip()]
INTRO_MD = next((p for p in _paras if p.startswith("**No mods")), "")
HERO_CAP_MD = next((p for p in _paras if p.startswith("*“")), "")
INTRO = ed(md(INTRO_MD).replace("<p>", '<p class="lede">', 1), SRC, INTRO_MD) if INTRO_MD else ""
# (the chat clip's line, under it where it plays: the Walkthrough's last stop; the opening is the fly-over)
HERO_TXT = ed(md(HERO_CAP_MD.strip("*")), SRC, HERO_CAP_MD, HERO_CAP_MD.strip("*")) if HERO_CAP_MD else ""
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
    toc.append((sid, stitle if DETAILS else SHORT.get(num, stitle)))
    flush()                                                       # a stage never runs on into the next section
    sec_h2 = ed(f'<h2 id="{sid}">{H.escape(stitle)}</h2>', SRC, f"## {num}. {stitle}", stitle)           # goes with whatever comes first: text, or a walk's first paragraph
    for sc in re.split(r"^### ", body, flags=re.M)[1:]:
        heading, _, sbody = sc.partition("\n")
        heading = heading.strip()
        marker = re.search(r"<!-- scene: (.*?) -->", sbody)
        if not marker:
            continue
        text = "" if heading.lower() in REPLACE else prose(sbody)
        # the scene's own words, until something uses them (no heading of its own when it only repeats the section's)
        lead = ("" if heading.lower() == stitle.lower() else ed(f"<h3>{H.escape(heading)}</h3>", SRC, f"### {heading}", heading)) + text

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
            body = lead if (lead and text) else lead + fallback   # (a heading with no words of its own: the place's words under it)
            walk.append((attr, sec_h2 + body)); lead = sec_h2 = ""; n_walk += 1

        for it in [s.strip() for s in marker.group(1).replace("; notext", "").split(";") if s.strip()]:
            parts = it.split()
            vis = parts[0]
            if vis == "world":
                for st in parts[1:]:
                    kind, name = st.split(":", 1)
                    key = f"toy_{name}" if kind == "toy" else name
                    key = META.get("alias", {}).get(key, key)    # (layer 3's attention photos, once they are taken)
                    listed = False
                    if (sm := STILL.get(("before", key, heading.lower()))) and sm[0] in MOMENTS:
                        step(attrs(still=sm[0]), sm[1])
                    if world_i in WALK_TEXT:
                        lead = ""                                  # the walkthrough: its stops have their own words
                        fallback = edh(WALK_TEXT[world_i])
                    else:
                        fallback = auto_walk_text(kind, key); listed = 'class="parts"' in fallback
                    step(attrs(world=world_i), fallback, key=listed); world_i += 1
                    if (sm := STILL.get(("after", key, heading.lower()))) and sm[0] in MOMENTS:
                        step(attrs(still=sm[0]), sm[1])
            elif vis == "video" and parts[1] in FULL_VIDEO:
                # (a full-window recording: it ends the stretch in the game before it; inline.mjs plays it while in view)
                flush(); lead = ""
                out.append(f'<section class="flyover" aria-label="{H.escape(FULL_VIDEO[parts[1]])}"><div class="fly-pin"><video muted playsinline preload="none" '
                           f'data-src="assets/video/{parts[1]}.mp4" poster="assets/video/{parts[1]}.jpg"></video></div></section>')
            elif vis == "video" and parts[1] in SOLO_VIDEO:
                # (a recording in one column after the stage before it: its words on top, the recording wide under them)
                v = parts[1]; flush(); w, h = VIDEO_SIZE[v]
                src = f"assets/white/video/{v}{'.panel' if v in PANEL_VIDEO else ''}"   # (its words: its own, or the scene's heading and words)
                out.append(f'<section class="solo-video"><div class="sv-txt">{edh(VIDEO_TEXT[v]) if v in VIDEO_TEXT else lead}</div>'
                           f'<figure class="sv-fig"><video muted loop playsinline preload="none" width="{w}" height="{h}" data-src="{src}.mp4" poster="{src}.jpg"></video>'
                           + (f'<figcaption>{H.escape(VIDEO_TITLE[v])}</figcaption>' if v in VIDEO_TITLE else '') + '</figure></section>')
                lead = ""
            elif vis == "video":
                v = parts[1]
                step(attrs(video=v, panel=1 if v in PANEL_VIDEO else None, legend=json.dumps(VIDEO_LEGEND[v]) if v in VIDEO_LEGEND else None,
                           steps=",".join(map(str, VIDEO_STEPS[v])) if v in VIDEO_STEPS else None, vtitle=VIDEO_TITLE.get(v),
                           vw=VIDEO_SIZE.get(v, (None,))[0], vh=VIDEO_SIZE.get(v, (None, None))[1]), edh(VIDEO_TEXT.get(parts[1], "")))
            elif vis == "chart":
                say(); flush(); out.append(chart(parts[1]))
            elif vis == "text":                             # (a scene of words only: they stand on their own, not with the next figure)
                say(); flush(); out.append("<!-- words only -->")
            elif vis == "widget" and parts[1] == "dialogues":   # (the scene's example dialogues, as a chat beside its words)
                m = re.search(r"<ul\b[^>]*>(.*?)</ul>", lead, flags=re.S); assert m, "dialogues: no list in the scene's words"
                lead = lead[:m.start()] + lead[m.end():]
                chats = []
                for li in re.findall(r"<li\b[^>]*>(.*?)</li>", m.group(1), flags=re.S):
                    turns = [t.split("→") for t in re.split(r"\s*Then:\s*", li.strip())]
                    # (as the model reads it: the user's words between < and >, then FACTO's reply, one character per cell;
                    # each message on its own line, words kept whole)
                    cell = lambda c, ch: f'<i class="{c}">{H.escape(ch)}</i>'
                    def line(c, s, pre="", post=""):
                        ws = H.unescape(s.strip()).split(" ")
                        ws[0], ws[-1] = pre + ws[0], ws[-1] + post
                        return '<div class="ln">' + "".join('<span class="w">' + "".join(cell("m" if ch in "<>" and (k == 0 and pre or k == len(w) - 1 and post and w is ws[-1]) else c, ch) for k, ch in enumerate(w)) + ('<i class="s"></i>' if w is not ws[-1] else "") + "</span>" for w in ws) + "</div>"
                    chats.append('<div class="dl">' + "".join(line("q", q, "<", ">") + line("a", r, "", "<" if k == len(turns) - 1 else "") for k, (q, r) in enumerate(turns)) + "</div>")
                say(); flush(); out.append('<div class="widget" data-w="dialogues"><p class="dl-k"><span class="q">user</span><span class="a">FACTO</span></p>' + "".join(chats) + "</div>")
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
                        if bt["center"]:                          # (or centred, with no words: the scene's title over the picture)
                            flush(); out.append(sec_h2); WCEN_T[0] = ed(f'<h3 class="wcen-t">{H.escape(heading)}</h3>', SRC, f"### {heading}", heading); lead = sec_h2 = ""
                        for k in range(bt["a"], bt["b"] + 1) if vis != "clock" else [0]:
                            extra = "" if bt["center"] else edh(bt["text"][k]) if k in (bt["text"] or {}) else ed(f"<h4>{H.escape(heading)}</h4>", SRC, f"### {heading}", heading)
                            step(attrs(vis=vis, step=k, on=",".join(map(str, bt["on"])), box=",".join(map(str, bt["box"])) if bt["box"] else None, scrub=16 if vis == "clock" else None, cen=1 if bt["center"] else None, note=(bt["text"] or {}).get(k) if bt["center"] else None), extra)
                    else:
                        say(); flush()
                        if bt["h"] or bt["text"]:
                            out.append((ed(f"<h4>{md(bt['h']).removeprefix('<p>').removesuffix('</p>')}</h4>", "build_inline.py", bt["h"], x="h=") if bt["h"] else "")
                                       + (ed(edblk(md(bt["text"])), "build_inline.py", bt["text"], x="text=") if bt["text"] else ""))
                        if bt["fig"]:
                            out.append(figure(vis, bt)); n_fig += 1
        say()                                                     # a scene none of whose items used its words
flush()
out, n_run = runs(out)

# ---- contents: the sections, each opening to its parts (the h3 headings under it, which get ids here) while it is the
# one being read; a dot marks the place
labels, tree = dict(toc), []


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

TITLE = "Random technical details" if DETAILS else "I built an 8.5-million-parameter GPT out of Factorio combinators"
# html.js: the page code runs, so the stages may hide their captions until each one's stop. If it never starts (off,
# blocked, or failed) the class goes and the captions read as paragraphs (app/inline/inline.css), with a short note
# the links at the end (the first hands the prompt box back: app/inline/inline.mjs, data-again)
END_LINKS = ('<a href="https://github.com/arjundgupta/factoriogpt">The code</a>'
             '<a href="https://github.com/arjundgupta/factoriogpt/tree/main/game">Blueprint and save</a>')
END_LINKS = '<a href="index.html">← Back to the post</a>' if DETAILS else END_LINKS + '<a href="details.html">Random technical details</a>'
if DETAILS:   # (the post's own contents list leaves it out: its footer links to the details page)
    toc_html += '<div class="toc-sec"><a class="toc-top" href="index.html">← Back to the post</a></div>'
HEAD_JS = ("<script>document.documentElement.classList.add('js');window.fgDown=function(){var h=document.documentElement,e;"
           "if(!h.classList.contains('js'))return;h.classList.remove('js');e=document.getElementById('err');if(!e)return;"
           "e.innerHTML='<span>The drawings and the views of the build couldn’t load. All of the text is here; reload the page to try again.</span>"
           "<button type=\"button\" aria-label=\"Dismiss\">✕</button>';e.lastChild.onclick=function(){e.hidden=true};e.hidden=false}</script>")
HERO = "" if DETAILS else '<form class="ask" id="askform" autocomplete="off"><input id="askin" maxlength="31" placeholder="Type a prompt" data-default="TELL ME A JOKE" spellcheck="false" autocapitalize="characters" enterkeyhint="go" aria-label="Your prompt"><button type="submit" aria-label="Run it" title="Run it"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></form>\n<div id="hscreen"><img src="assets/video/hero_live.jpg" width="1920" height="1080" fetchpriority="high" decoding="async" alt="The GPT\'s layers from above in the game: rows of combinators on their red and green wires"></div>'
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
<div id="narrow" role="note"><p>FactorioGPT is made for a wider screen. Open it on a computer, or widen this window.</p></div>
<div id="err" hidden></div>
<div id="readbar" aria-hidden="true"></div>
<header class="top" id="top">
<h1>{TITLE}</h1>
<div class="byline"><span>Arjun Gupta</span>{"" if DETAILS else "<span>November 2026</span>"}</div>
{HERO}
</header>
<button id="tocpill" type="button" aria-controls="toc" aria-expanded="false"><span>☰ <b>Contents</b></span></button>
<nav id="toc" aria-label="Contents">{toc_html}</nav>
<article class="col">
{INTRO}
{article}
</article>
<footer class="end">
<nav class="end-links" aria-label="More">{END_LINKS}</nav>
<div class="end-map"><img src="assets/white/shots/md/v3_full.avif" alt="The machine, layer after layer" loading="lazy" decoding="async"></div>
</footer>
<button id="totop" type="button" aria-label="Back to the top"><span>↑</span></button>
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
OUT = None   # (the single-column edition is retired: build_side.py lays this article out as the front page)

if __name__ == "__main__" and OUT:
    # (the article's closing line names the other edition: here that is the side-by-side front page)
    (ROOT / OUT).write_text(page.replace('href="single.html">single-column edition', 'href="index.html">side-by-side edition'))
    print(f"wrote {ROOT / OUT} ({len(page) / 1e3:.0f} kB) · {n_fig} figures in {n_run} runs · {n_walk} stops in the game · world steps {world_i}")
