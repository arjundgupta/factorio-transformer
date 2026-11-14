"""The write-up's content for the web page: site/factoriogpt.md rendered to HTML, with charts inlined, screenshots,
drawings and videos as figures, the two widgets, and the data they use. Layout and page code: build_site.py, app/.

  .venv/bin/python site/build_site.py      (or this file, which runs it)
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parent
F = json.loads((ROOT / "data" / "facts.json").read_text())

md = (ROOT / "factoriogpt.md").read_text()
md = re.sub(r"^---.*?---\s*", "", md, flags=re.S)          # front matter
md = re.sub(r"^# .*\n", "", md, count=1, flags=re.M)        # title goes in the hero
# hero block (intro video + stat table) is rebuilt in the template: cut everything before "## Contents"
intro, rest = md.split("## Contents", 1)
rest = "## Contents" + rest
rest = re.sub(r"## Contents\n.*?\n---\n", "", rest, count=1, flags=re.S)   # the template has its own nav
rest = rest.replace("<details>", '<details markdown="1">')

body = markdown.markdown(rest, extensions=["tables", "fenced_code", "toc", "md_in_html", "sane_lists"])


def inline_chart(m):
    """A chart inline (so the page CSS styles it and marks get tooltips); with its phone version (charts.py) if any."""
    name = m.group(1)
    read = lambda f: re.sub(r"<style>.*?</style>", "", (ROOT / "assets" / "charts" / f).read_text(), flags=re.S)
    svg = read(f"{name}.svg")
    if (ROOT / "assets" / "charts" / f"{name}.n.svg").exists():
        svg = f'<div class="cw">{svg}</div><div class="cn">{read(f"{name}.n.svg")}</div>'
    return (f'<figure class="chart" data-chart="{name}">{svg}'
            f'<figcaption><button class="tablebtn" type="button">Show data</button></figcaption></figure>')


body = re.sub(r'<p><img alt="[^"]*" src="assets/charts/([\w_]+)\.svg" ?/?></p>', inline_chart, body)


def shot(m):
    alt, src = m.group(1), m.group(2)
    return (f'<figure class="shot"><a href="{src}" target="_blank" rel="noopener"><img loading="lazy" alt="{alt}" src="{src}"></a>'
            f"<figcaption>{alt}</figcaption></figure>")


body = re.sub(r'<p><img alt="([^"]*)" src="(assets/shots/[^"]+)" ?/?></p>', shot, body)


def drawing(m):
    alt, src, note = m.group(1), m.group(2), m.group(3)
    return (f'<figure class="drawing"><a href="{src}" target="_blank" rel="noopener"><img loading="lazy" alt="{alt}" src="{src}"></a>'
            f'<figcaption><span class="lbl">On the drawing</span>{note}</figcaption></figure>')


# hand-drawn mechanism figures (site/drawings): image + its "On the drawing" note
body = re.sub(r'<p><img alt="([^"]*)" src="(assets/drawings/[^"]+)" ?/?></p>\s*<p><em>On the drawing: (.*?)</em></p>', drawing, body, flags=re.S)
body = re.sub(r'(?:<p>)?<video ([^>]*)></video>(?:</p>)?\s*<p><em>(.*?)</em></p>',
              lambda m: f'<figure class="vid"><video {m.group(1)}></video><figcaption>{m.group(2)}</figcaption></figure>', body, flags=re.S)

TOKW = """
<div class="widget" id="tokw">
  <div class="wh"><b>Try the tokenizer</b><span>the real 768-token vocabulary, running in your browser</span></div>
  <input id="tokin" value="WHY DID THE BELT STOP? IT WAS TIRED!" maxlength="200" aria-label="Text to tokenize" spellcheck="false">
  <div id="tokout" class="chips" aria-live="polite"></div>
  <div id="tokstat" class="wstat"></div>
  <div id="tokinfo" class="winfo">Hover or tap a token to see the Factorio signal it travels on.</div>
</div>"""

ATTW = """
<div class="widget" id="attw">
  <div class="wh"><b>Attention inside v3</b><span>while answering "TELL ME A JOKE" (bit-exact reference)</span></div>
  <div class="ctrls"><div class="pills" id="attL" role="group" aria-label="Layer"><span class="k">Layer</span></div><div class="pills" id="attH" role="group" aria-label="Head"><span class="k">Head</span></div></div>
  <div class="attwrap"><canvas id="attc" role="img" aria-label="Attention heatmap"></canvas></div>
  <div id="attinfo" class="winfo">Each row is a token being processed; each column is an earlier token. Brighter = more attention.</div>
</div>"""

body = body.replace("<!-- widget:tokenizer -->", TOKW).replace("<p><!-- widget:tokenizer --></p>", TOKW)
body = body.replace("<!-- widget:attention -->", ATTW).replace("<p><!-- widget:attention --></p>", ATTW)

toc = re.findall(r'<h2 id="([^"]+)">(.*?)</h2>', body)


# "1. Title" -> mono section label + serif title (same text)
body = re.sub(r'<h2 id="([^"]+)">(\d+)\. (.*?)</h2>',
              lambda m: f'<h2 id="{m.group(1)}"><span class="secnum">{m.group(2).zfill(2)} /</span>{m.group(3)}</h2>', body)
# italic serif for quoted prompts (style only, text unchanged)
PROMPTS = ["TELL ME A JOKE", "DO YOU LIKE IRON?", "WHAT IS YOUR NAME?", "WHAT DO YOU THINK OF TRAINS?", "I AM SAD", "HI"]
for q in PROMPTS:
    body = re.sub(r'(?<![\w>])"' + re.escape(q) + '"', f'<span class="prompt">"{q}"</span>', body)

data = {
    "tokens": F["tokenizer"]["tokens"], "merges": F["tokenizer"]["merges"],
    "signals": F["tokenizer"]["signals"], "sigtypes": F["tokenizer"]["signal_types"],
    "att": F["attention_example"],
}

tiles = [("8,483,616", "parameters (the previous Factorio record was 6.4M)"),
         ("100,093", "vanilla entities and 205,349 wires"),
         ("768", "BPE tokens: replies in ~3× fewer steps than letter by letter"),
         ("287", "game ticks per token (4.8 s at normal speed)"),
         ("0", "mods. Base game only"),
         ("100%", "of tested replies match a bit-exact reference")]
tiles_html = "".join(f'<div class="tile"><div class="v">{v}</div><div class="l">{l}</div></div>' for v, l in tiles)

if __name__ == "__main__":
    import build_site  # noqa: F401  (the page itself: site/index.html)
