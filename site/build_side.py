"""The side-by-side edition: the whole article with the words on the left and what they describe on the right,
site/side.html.

  .venv/bin/python site/build_side.py      (after build_site.py, which writes the data this page reads)

The article is the front page's (build_inline.py: the same words, the same figures, the same stops in the game), laid
out differently. Every piece of text sits beside its own picture, in one row:

  a row: the words in the left column, their figure (or chart, or widget) in the right one. The page scrolls freely;
  a drawing with several states: where consecutive texts are about the same drawing, there is one picture for all of
    them. It holds still in the right column while the texts scroll by, and moves from one state to the next as each
    text comes up (nothing is drawn twice);
  a stage: several stops in the game. The view holds still in the right column, the caption changes in the left one,
    and each scroll moves one stop;
  a single view of the game is a row like any other: the page never stops for a place with nothing to step through.

Both columns are in the same place all the way down the page, the opening included. The page code is the front page's
(app/inline/inline.mjs); the layout is app/side/side.css, on top of app/inline/inline.css.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import build_inline as I

ROOT = Path(__file__).resolve().parent
H2 = re.compile(r'\s*(<h2 id="[^"]+">.*?</h2>)(.*)', re.S)


def kind(b):
    s = b.lstrip()
    if s.startswith('<h2 id="at-a-glance"'):
        return "glance"
    if "<section class=\"walk" in s[:400] and (s.startswith("<section") or H2.match(s)):
        return "stage"
    if s.startswith(('<figure class="fig"', '<figure class="chart', '<div class="widget"')):
        return "vis"
    return "text"


def figure(b):
    """A figure knows its own shape (the height of its crop, in the drawings' 600-wide units), so it can be held to the window."""
    m = re.search(r'data-box="(\d+),(\d+)"', b)
    return b.replace('<figure class="fig"', f'<figure class="fig" style="--bh:{int(m.group(2)) - int(m.group(1))}"', 1) if m else b


def stage(b):
    """A stretch in the game. A section title that opens one goes into its first caption; one with a single stop is not
    pinned (the page scrolls past it like any row)."""
    m = H2.match(b)
    if m:
        b = re.sub(r'(<div class="walk-step"[^>]*>)', lambda k: k.group(1) + m.group(1), m.group(2), count=1)
    # (the small circuits are a few entities on white: their pictures are framed on the parts, not on the empty margins)
    b = re.sub(r'data-shot="(toy_[^"]+)"', r'data-shot="\1" data-tight="1"', b)
    return b.replace('<section class="walk" style="--n:1">', '<section class="walk solo" style="--n:1">', 1)


items, row = [], None                                # the page in order: ("raw", html) or ("row", {txt, vis})


def close():
    global row
    if row and (row["txt"] or row["vis"]):
        items.append(("row", row))
    row = None


for b in I.blocks:
    k = kind(b)
    if k == "text":
        m = H2.match(b)
        if m:                                              # a section opens: its title on a line of its own
            close(); items.append(("raw", f'<header class="sec-head">{m.group(1)}</header>')); b = m.group(2)
        if row and row["vis"]:
            close()
        row = row or {"txt": [], "vis": []}
        row["txt"].append(b.strip())
    elif k == "vis":
        row = row or {"txt": [], "vis": []}
        row["vis"].append(figure(b.strip()))
    elif k == "stage":
        close(); items.append(("raw", stage(b.strip())))
    else:
        close(); m = H2.match(b)
        # (the key numbers are not a text beside a picture: they stay as on the front page, a grid in one reading column)
        items.append(("raw", f'<section class="wide">{m.group(1)}{m.group(2)}</section>'))
close()


def drawing(it):
    """The scene module of a row whose one picture is a drawing (None for anything else)."""
    if it[0] != "row" or len(it[1]["vis"]) != 1 or not it[1]["txt"]:
        return None
    m = re.match(r'<figure class="fig"[^>]*data-vis="([^"]+)"', it[1]["vis"][0])
    return m.group(1) if m else None


def row_html(r):
    # multi: several pictures under one text; bare: text with no picture; cont: a picture with no text of its own
    # (its words are with the row above), which sits inline, centred across both columns
    cls = "row" + (" multi" if len(r["vis"]) > 1 else "") + ("" if r["vis"] else " bare") + ("" if r["txt"] else " cont")
    return (f'<section class="{cls}"><div class="txt">{"".join(r["txt"])}</div>'
            + (f'<div class="vis">{"".join(r["vis"])}</div>' if r["vis"] else "") + "</section>")


def seq_html(vis, rows):
    """Rows that are states of one drawing: one picture for all of them. It holds still beside the texts and moves
    from each state to the next as its text comes up (the page code reads each state's steps, crop and timing from
    the text's attributes, which are the figure's own)."""
    steps, tall = [], 0
    for r in rows:
        f = r["vis"][0]
        at = "".join(re.findall(r' data-(?:from|to|on|start|box|dur)="[^"]*"', f))
        tall = max(tall, int(re.search(r"--bh:(\d+)", f).group(1)))
        steps.append(f'<div class="seq-step txt"{at}>{"".join(r["txt"])}</div>')
    return (f'<section class="seq" data-vis="{vis}"><div class="seq-txt">{"".join(steps)}</div>'
            f'<div class="seq-vis"><figure class="seqfig" style="--bh:{tall}"></figure></div></section>')


out, i, n_rows, n_seq, n_states = [], 0, 0, 0, 0
while i < len(items):
    v = drawing(items[i])
    j = i + 1
    while v and j < len(items) and drawing(items[j]) == v:
        j += 1
    if v and j - i > 1:                                    # the same drawing in consecutive rows: one picture, several states
        out.append(seq_html(v, [it[1] for it in items[i:j]])); n_seq += 1; n_states += j - i; i = j
        continue
    if items[i][0] == "row":
        out.append(row_html(items[i][1])); n_rows += 1
    else:
        out.append(items[i][1])
    i += 1
n_solo = sum('class="walk solo"' in o for o in out)

# the opening, the closing note and the live view are the front page's own
part = lambda pat: re.search(pat, I.page, flags=re.S).group(0)
hero = "".join(part(p) for p in (r"<h1>.*?</h1>", r'<p class="dek">.*?</p>', r'<div class="byline">.*?</div>', r'<form class="ask".*?</form>',
                                 r'<div class="hstats">.*?</div></div>'))
page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{I.TITLE}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@300..500&display=swap">
<link rel="stylesheet" href="app/base.css">
<link rel="stylesheet" href="app/machine.css">
<link rel="stylesheet" href="app/inline/inline.css">
<link rel="stylesheet" href="app/side/side.css">
</head>
<body class="side">
<div id="err" hidden></div>
<header class="top" id="top">
<div class="hero-txt">{hero}</div>
{part(r'<div id="hscreen">.*?</div>')}
</header>
<nav id="toc" aria-label="Contents">{I.toc_html}</nav>
<article class="spreads">
{chr(10).join(out)}
</article>
{part(r'<footer class="end">.*?</footer>')}
{I.MACHINE}
<script type="application/json" id="host">{json.dumps(I.HOST, separators=(",", ":"))}</script>
<div id="tip" role="tooltip"></div>
<script type="module" src="app/inline/inline.mjs"></script>
</body>
</html>
"""
if __name__ == "__main__":
    (ROOT / "side.html").write_text(page)
    n_stage = sum(1 for o in out if o.startswith("<section class=\"walk"))
    print(f"wrote {ROOT / 'side.html'} ({len(page) / 1e3:.0f} kB) · {n_rows} rows · {n_seq} drawings with {n_states} states between them · {n_stage - n_solo} stages · {n_solo} single views as rows")
