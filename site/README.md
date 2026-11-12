# FactorioGPT write-up

| File | What |
|---|---|
| `index.html` | interactive page: tokenizer playground, v3 attention explorer, charts with tooltips and data tables, light/dark |
| `factoriogpt.md` | the same article as a Markdown blog post (charts as SVG images, videos as `<video>` tags) |
| `assets/shots/` | in-game screenshots (web JPEGs) |
| `assets/video/` | in-game videos (screenshot sequences captured in the game, H.264) with poster frames |
| `assets/charts/` | SVG charts generated from real data |
| `assets/drawings/` | hand-drawn (Excalidraw-style) mechanism figures, one SVG per panel, fonts embedded |
| `drawings/` | the code that draws them: `scenes/NN-name.mjs`, the kit (`excali.mjs`, `scenes/_kit.mjs`), `.excalidraw` files |
| `data/` | every number used (`facts.json`), the layout boxes, the trainer curve |

Host the folder as is: `index.html` plus `assets/`. Everything is static, with no external requests.

Rebuild:

```
.venv/bin/python site/build_data.py   # numbers from logs, reports, dataset and the integer simulator
.venv/bin/python site/charts.py       # SVG charts
PYTHONPATH=. .venv/bin/python site/drawings/export_data.py   # real numbers for the drawings
(cd site/drawings && npm install && npm run build)          # hand-drawn figures
.venv/bin/python site/build_html.py   # index.html from factoriogpt.md
```

In-game capture (needs a player connected; see `harness/capture.py`): screenshots are rendered by the
connected client. Full-resolution originals and video frames are kept out of git (`site/raw/`, `site/frames/`).

Hand-drawn figures are used only where a drawing explains a mechanism better than text (tensors, a
computation step by step, a timeline). Data stays in the editorial charts, and the game in the screenshots.
Each panel is drawn in code with rough.js and Excalifont, the same way as Excalidraw. The
`drawings/excalidraw/*.excalidraw` files open at excalidraw.com, but the code is the source.
`drawings/preview.sh <name>` renders panels to PNG for checking.
