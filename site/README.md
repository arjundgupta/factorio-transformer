# FactorioGPT write-up

| File | What |
|---|---|
| `index.html` | interactive page: tokenizer playground, v3 attention explorer, charts with tooltips and data tables, light/dark |
| `factoriogpt.md` | the same article as a Markdown blog post (charts as SVG images, videos as `<video>` tags) |
| `assets/shots/` | in-game screenshots (web JPEGs) |
| `assets/video/` | in-game videos (screenshot sequences captured in the game, H.264) with poster frames |
| `assets/charts/` | SVG charts generated from real data |
| `data/` | every number used (`facts.json`), the layout boxes, the trainer curve |

Host the folder as is: `index.html` plus `assets/`. Everything is static, with no external requests.

Rebuild:

```
.venv/bin/python site/build_data.py   # numbers from logs, reports, dataset and the integer simulator
.venv/bin/python site/charts.py       # SVG charts
.venv/bin/python site/build_html.py   # index.html from factoriogpt.md
```

In-game capture (needs a player connected; see `harness/capture.py`): screenshots are rendered by the
connected client. Full-resolution originals and video frames are kept out of git (`site/raw/`, `site/frames/`).
