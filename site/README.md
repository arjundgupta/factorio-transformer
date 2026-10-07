# FactorioGPT write-up

| File | What |
|---|---|
| `index.html` | the web page (built; don't edit by hand): scroll scenes, see Layout |
| `factoriogpt.md` | the article: sections (`## N.`) of scenes (`### Heading` + `<!-- scene: … -->` + short text). Also published as a plain Markdown post; its images, tables and videos are for that edition (the page shows the scenes' visuals instead) |
| `build_site.py` | builds `index.html` from the scenes, `assets/app/meta.json` (screenshots, views, world steps), phone copies of the images, hashed code URLs; runs `scenes_export.mjs` |
| `scenes_export.mjs` | the scenes' real numbers (`assets/app/scenes.json`): runs every `app/scroll/data/*.mjs` on the bit-exact engine |
| `build_html.py` | content helpers: markdown to HTML, inline charts, the widgets' markup and data |
| `app/` | `scroll/` (the page: `main.mjs` entry, `scroll.mjs` scene engine, `kit.mjs` drawing kit, `world.mjs` map tiles, `scenes/*.mjs` one visual each, `scenes/worldcam.mjs` the world camera, `data/*.mjs` their numbers, `page.css`), `stage.mjs` + `machine.css` (the full-screen map that hosts Ask v3), `widgets.mjs`, `base.css`. `test.html?vis=NAME` shows one visual step by step |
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

Wide screens: contents | text | panel. Each scene's short text stays pinned while you scroll through it; the scroll
position picks a step of its visual in the panel, and each step builds in (and unbuilds when you scroll back).
Visuals are drawn in code from real numbers (the bit-exact engine), or are the real world (one camera flying between
the in-game screenshots), charts, the two widgets, or videos. Deep dives sit between scenes and widen over the panel
when opened. Phones: the panel is pinned on top and the text scrolls under it. "Ask v3" opens the full-screen machine.

## Build

```
.venv/bin/python site/build_data.py   # numbers from logs, reports, dataset and the integer simulator
.venv/bin/python site/charts.py       # SVG charts (wide and phone versions)
PYTHONPATH=. .venv/bin/python site/drawings/export_data.py   # real numbers for the drawings
(cd site/drawings && npm install && npm run build)          # hand-drawn figures
.venv/bin/python site/machine/export_machine.py              # weights + layout for "Ask v3"
.venv/bin/python site/build_site.py   # index.html, meta.json, scenes.json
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
