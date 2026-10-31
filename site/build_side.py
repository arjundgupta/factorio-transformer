"""The front page, side by side: the whole article with the words on the left and what they describe on the right,
site/index.html. build_inline.py builds the article it lays out.

  .venv/bin/python site/build_side.py      (after build_site.py, which writes the data this page reads)

The article is the front page's (build_inline.py: the same words, the same figures, the same stops in the game), laid
out differently. Every piece of text sits beside its own picture, in one row:

  a row: the words in the left column, their figure (or chart, or widget) in the right one. The page scrolls freely;
  a run (the front page's, build_inline.py): consecutive passages about the same drawing, with one picture for all of
    them. It holds still in the right column while the passages scroll by, and builds as each comes up (nothing is
    drawn twice). A stage between two of its passages splits it; the picture comes back after the stage as it was;
  a stage: several stops in the game. The view holds still in the right column, the caption changes in the left one,
    and each scroll moves one stop;
  a single view of the game is a row like any other: the page never stops for a place with nothing to step through.

Both columns are in the same place all the way down the page, the opening included. The page code is the front page's
(app/inline/inline.mjs); the layout is app/side/side.css, on top of app/inline/inline.css.
"""
from __future__ import annotations

import html
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import build_inline as I

ROOT = Path(__file__).resolve().parent
H2 = re.compile(r'\s*(<h2 id="[^"]+"[^>]*>.*?</h2>)(.*)', re.S)


def kind(b):
    s = b.lstrip()
    if s.startswith(('<h2 id="at-a-glance"', '<h2 id="rules"')):
        return "glance"
    if "<section class=\"walk" in s[:400] and (s.startswith("<section") or H2.match(s)):
        return "stage"
    if s.startswith('<section class="seq"'):           # a run (build_inline.py): it lays itself out in the two columns
        return "run"
    if s.startswith(('<figure class="fig"', '<figure class="chart', '<div class="widget"')):
        return "vis"
    if H2.match(s) or I.TEXT.match(s):
        return "text"
    return "raw"                                       # (anything else, such as a wrapper's opening or closing tag)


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
    solo = 'walk solo cen' if b.count('class="walk-step"') == 1 and 'class="parts"' in b and not re.search(r'<h[23]\b', b) else 'walk solo'
    # (cen: a picture with no words of its own, only its parts: one centred figure, its title over it, its key under it)
    return b.replace('<section class="walk" style="--n:1">', f'<section class="{solo}" style="--n:1">', 1)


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
    elif k in ("run", "raw"):
        close(); items.append(("raw", b.strip()))
    else:
        close(); m = H2.match(b)
        # (the key numbers are not a text beside a picture: they stay as on the front page, a grid in one reading column)
        items.append(("raw", f'<section class="wide">{m.group(1)}{m.group(2)}</section>'))
close()


def row_html(r):
    # multi: several pictures under one text; bare: text with no picture; cont: a picture with no text of its own
    # (its words are with the row above), which sits inline, centred across both columns
    cls = "row" + (" multi" if len(r["vis"]) > 1 else "") + ("" if r["vis"] else " bare") + ("" if r["txt"] else " cont")
    return (f'<section class="{cls}"><div class="txt">{"".join(r["txt"])}</div>'
            + (f'<div class="vis">{"".join(r["vis"])}</div>' if r["vis"] else "") + "</section>")


out = [row_html(it[1]) if it[0] == "row" else it[1] for it in items]
n_rows = sum(it[0] == "row" for it in items)
n_seq, n_states = len(set(re.findall(r'<section class="seq"[^>]*data-run="([^"]+)"', "".join(out)))), sum(o.count('class="seq-step') for o in out)
n_solo = sum('class="walk solo"' in o for o in out)

# the opening, the closing note and the live view are the front page's own
part = lambda pat: (re.search(pat, I.page, flags=re.S) or re.match("", "")).group(0)   # (the details page has no prompt box or picture)
hero = "".join(part(p) for p in (r"<h1[^>]*>.*?</h1>", r'<div class="byline"[^>]*>.*?</div>', r'<form class="ask".*?</form>', r'<div id="hscreen">.*?</div>'))   # (Run it over the picture)
hero = hero.replace("fixed-point", '<span class="nw">fixed-point</span>', 1)   # (the title never breaks inside this word)
# landing options (preview: index.html?landing=1, 2, 3 or 5, app/side/side.css "landing options"; without it the opening is unchanged)
if not I.DETAILS:
    hero += ('<div class="lnum"><b>8,483,616</b><span>parameters</span></div><p class="lsub">100,093 parts · 205,349 wires</p>'
             '<div class="lstats">' + "".join(f'<div><img src="assets/landing/stat-{k}.{e}" alt="" loading="lazy" decoding="async"><b>{n}</b><span>{k}</span></div>' for n, k, e in (("8,483,616", "parameters", "webp"), ("100,093", "parts", "webp"), ("205,349", "wires", "svg"))) + '</div>'
             '<div id="lpic" aria-hidden="true"></div>')
lede = f'<section class="row bare lede"><div class="txt">{I.INTRO}</div></section>' if I.INTRO else ''
# link previews (chat apps, social sites): title, description and a frame of Factorio's official trailer
URL = "https://factoriogpt.1ardgupta.workers.dev/"
_desc = re.search(r'^description: "(.*)"$', (Path(__file__).parent / "factoriogpt.md").read_text(), flags=re.M).group(1)
OG = "\n".join(f'<meta {k}="{a}" content="{html.escape(v, quote=True)}">' for k, a, v in [
    ("name", "description", _desc), ("property", "og:type", "article"), ("property", "og:title", I.TITLE),
    ("property", "og:description", _desc), ("property", "og:url", URL),
    ("property", "og:image", URL + "assets/og-factory.jpg"), ("property", "og:image:width", "1200"), ("property", "og:image:height", "628"),
    ("name", "twitter:card", "summary_large_image")]) if not I.DETAILS else ""
page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{I.TITLE}</title>
{OG}
{I.HEAD_JS}
{"" if I.DETAILS else "<script>(function(){var m=/[?&]landing=([1235])(?![\\w])/.exec(location.search);if(m)document.documentElement.classList.add('landing','landing-'+m[1])})()</script>"}
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="modulepreload" href="app/inline/inline.mjs">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@300..500&display=swap">
<link rel="stylesheet" href="app/base.css">
<link rel="stylesheet" href="app/machine.css">
<link rel="stylesheet" href="app/inline/inline.css">
<link rel="stylesheet" href="app/side/side.css">
</head>
<body class="side">
<div id="narrow" role="note"><p>FactorioGPT is made for a wider screen. Open it on a computer, or widen this window.</p></div>
<div id="err" hidden></div>
<div id="readbar" aria-hidden="true"></div>
<header class="top" id="top">
{hero}
</header>
<button id="tocpill" type="button" aria-controls="toc" aria-expanded="false"><span>☰ <b>Contents</b></span></button>
<nav id="toc" aria-label="Contents">{I.toc_html}</nav>
<article class="spreads">
{lede}
{chr(10).join(out)}
</article>
{part(r'<footer class="end">.*?</footer>')}
<button id="totop" type="button" aria-label="Back to the top"><span>↑</span></button>
{I.MACHINE}
<script type="application/json" id="host">{json.dumps(I.HOST, separators=(",", ":"))}</script>
<div id="tip" role="tooltip"></div>
<script type="module" src="app/inline/inline.mjs" onerror="fgDown()"></script>
</body>
</html>
"""
OUT = "details.html" if I.DETAILS else "index.html"

if __name__ == "__main__":
    (ROOT / OUT).write_text(page)
    n_stage = sum(1 for o in out if o.startswith("<section class=\"walk"))
    print(f"wrote {ROOT / OUT} ({len(page) / 1e3:.0f} kB) · {n_rows} rows · {n_seq} drawings with {n_states} states between them · {n_stage - n_solo} stages · {n_solo} single views as rows")
    if not I.DETAILS:   # then the "Random technical details" page, from site/details.md
        subprocess.run([sys.executable, __file__], env=dict(os.environ, FG_SRC="details.md"), check=True)
