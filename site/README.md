# FactorioGPT write-up

| File | What |
|---|---|
| `index.html` | the web page (built; don't edit by hand) |
| `factoriogpt.md` | the article, also published as a plain Markdown blog post (charts as SVG images, videos as `<video>` tags) |
| `build_site.py` | builds `index.html`: layout, labels over the screenshots, phone copies of the images, hashed code URLs |
| `build_html.py` | the content step: `factoriogpt.md` to HTML (figures, inline charts, widgets, their data) |
| `app/` | page code, plain CSS and ES modules: `main.mjs` (entry), `stage.mjs` (map camera, scroll-driven stage, phone layout), `widgets.mjs` (chart tooltips, tokenizer, attention explorer), `base.css`, `layout.css` |
| `machine/` | "Ask v3": `engine.mjs` (bit-exact port of `fgpt/intsim.py`), `machine.mjs` (lights the real build tick by tick), `export_machine.py` (writes `assets/machine/`), Node tests |
| `data/annotations.json` | labels over the screenshots: boxes in world tiles from real entity positions, text from each entity's settings |
| `assets/shots/` | in-game screenshots (4096+ px JPEG); `sm/` has 1280 px WebP copies for phones (made by `build_site.py`) |
| `assets/video/` | in-game videos (H.264) with poster frames; `*.sm.mp4` are 960 px encodes for phones |
| `assets/charts/` | SVG charts from real data; `*.n.svg` are the 400-wide phone versions |
| `assets/drawings/` | hand-drawn (Excalidraw-style) mechanism figures, one SVG per panel, fonts embedded |
| `assets/machine/` | v3's integer weights and the build's layout (one record per entity, with the tick it settles on) |
| `assets/map/` | deep-zoom tile pyramid of the whole world (330 MB, not in git; see Hosting) |
| `drawings/` | the code that draws the figures: `scenes/NN-name.mjs`, the kit (`excali.mjs`, `scenes/_kit.mjs`), `.excalidraw` files |

## Layout

Wide screens (900 px and up): contents | text | a sticky stage. The stage has the game on top (one canvas camera
over the real world map, flying between screenshots placed at their exact world positions, with mono labels) and
the drawing, chart or widget for the same passage below. Scrolling the text drives both.

Phones: one column. Figures stay in the text; screenshots show numbered labels with a legend (tap one to
spotlight it) and open full screen in the same camera, where you can pan and pinch down to single combinators.
Charts switch to their phone versions. "Ask v3" runs full screen, following the activity.

## Build

```
.venv/bin/python site/build_data.py   # numbers from logs, reports, dataset and the integer simulator
.venv/bin/python site/charts.py       # SVG charts (wide and phone versions)
PYTHONPATH=. .venv/bin/python site/drawings/export_data.py   # real numbers for the drawings
(cd site/drawings && npm install && npm run build)          # hand-drawn figures
.venv/bin/python site/machine/export_machine.py              # weights + layout for "Ask v3"
.venv/bin/python site/build_site.py   # index.html
```

Preview: the page uses ES modules and fetches its data, so serve the folder instead of opening the file:
`cd site && python3 -m http.server 8765`, then http://127.0.0.1:8765/.

## Hosting

Host the `site/` folder as static files. Everything is local, with no external requests. Two folders are too big
for git and are optional:

- `assets/map/` (330 MB): the explorable deep-zoom world. Without it the camera falls back to two whole-world
  pictures (`world_context`, `v3_full`) and still works.
- `assets/shots_full/` (134 MB): full-size masters behind the ↗ button. Without it the button opens the page copies.

Both are made by `harness/hq_capture.py` (needs a player connected: their client renders the screenshots).
Full-resolution originals and video frames are also kept out of git (`site/raw/`, `site/frames/`).

Hand-drawn figures are used only where a drawing explains a mechanism better than text (tensors, a
computation step by step, a timeline). Data stays in the editorial charts, and the game in the screenshots.
Each panel is drawn in code with rough.js and Excalifont, the same way as Excalidraw. The
`drawings/excalidraw/*.excalidraw` files open at excalidraw.com, but the code is the source.
`drawings/preview.sh <name>` renders panels to PNG for checking.
