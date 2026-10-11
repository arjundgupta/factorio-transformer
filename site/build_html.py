"""Content helpers for the web page (build_site.py): markdown to HTML, the charts as inline SVG (wide and phone
versions), the two widgets' markup, the hero's stat tiles, and the data the widgets use (assets/app/data.json).

  .venv/bin/python site/build_site.py      (or this file, which runs it)
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parent
F = json.loads((ROOT / "data" / "facts.json").read_text())
EXT = ["tables", "fenced_code", "md_in_html", "sane_lists"]


def md_html(text):
    return markdown.markdown(text, extensions=EXT)


def chart_svg(name):
    """A chart as inline SVG (the page CSS styles it and marks get tooltips), with its phone version if any."""
    read = lambda f: re.sub(r"<style>.*?</style>", "", (ROOT / "assets" / "charts" / f).read_text(), flags=re.S)
    svg = read(f"{name}.svg")
    if (ROOT / "assets" / "charts" / f"{name}.n.svg").exists():
        svg = f'<div class="cw">{svg}</div><div class="cn">{read(f"{name}.n.svg")}</div>'
    return f'<figure class="chart" data-chart="{name}"{" data-table" if name in OPEN_TABLES else ""}>{svg}</figure>'


OPEN_TABLES = {"dataset_turns"}   # charts shown with their numbers in a table under them (app/widgets.mjs builds it)

TOKW = """
<div class="widget" id="tokw">
  <div class="wh"><b>Tokenizer</b></div>
  <input id="tokin" value="WHY DID THE BELT STOP? IT WAS TIRED!" maxlength="200" aria-label="Text to tokenize" spellcheck="false">
  <div id="tokout" class="chips" aria-live="polite"></div>
  <div id="tokstat" class="wstat"></div>
  <div id="tokinfo" class="winfo"></div>
</div>"""

ATTW = """
<div class="widget" id="attw">
  <div class="wh"><b>Attention inside the model</b></div>
  <div class="ctrls"><div class="pills" id="attL" role="group" aria-label="Layer"><span class="k">Layer</span></div><div class="pills" id="attH" role="group" aria-label="Head"><span class="k">Head</span></div></div>
  <div class="attwrap"><canvas id="attc" role="img" aria-label="Attention heatmap"></canvas></div>
  <div id="attinfo" class="winfo">Each row is a token being read, each column an earlier token it can look back at. Darker is more attention.</div>
</div>"""

data = {
    "tokens": F["tokenizer"]["tokens"], "merges": F["tokenizer"]["merges"],
    "signals": F["tokenizer"]["signals"], "sigtypes": F["tokenizer"]["signal_types"],
    "att": F["attention_example"],
}

tiles = [("8,483,616", "parameters, 8 layers, width 288"),
         ("100,093", "vanilla entities and 205,349 wires"),
         ("768", "BPE tokens: replies in ~3× fewer steps than letter by letter"),
         ("287", "game ticks per token (4.8 s at normal speed)"),
         ("0", "mods. Base game only"),
         ("100%", "of tested replies match a bit-exact reference")]
tiles_html = "".join(f'<div class="tile"><div class="v">{v}</div><div class="l">{l}</div></div>' for v, l in tiles)

if __name__ == "__main__":
    import build_site  # noqa: F401  (the page itself: site/index.html)
