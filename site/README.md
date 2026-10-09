# FactorioGPT write-up

| File | What |
|---|---|
| `index.html` | the web page (built by `build_inline.py`; don't edit by hand): the inline edition, one reading column with a figure under each paragraph and pinned stages for the stretches in the game |
| `side.html` | the side-by-side edition (built by `build_side.py`; don't edit by hand): the same article and page code as `index.html`, laid out in rows, the words on the left and their picture on the right (`app/side/side.css`) |
| `scroll.html` | the earlier scroll edition (built by `build_site.py`; don't edit by hand): scroll scenes, see Layout |
| `factoriogpt.md` | the article: sections (`## N.`) of scenes (`### Heading` + `<!-- scene: … -->` + short text). Also published as a plain Markdown post; its images, tables and videos are for that edition (the page shows the scenes' visuals instead) |
| `build_site.py` | builds `index.html` from the scenes, `assets/app/meta.json` (screenshots, views, world steps), phone copies of the images, hashed code URLs; runs `scenes_export.mjs` |
| `scenes_export.mjs` | the scenes' real numbers (`assets/app/scenes.json`): runs every `app/scroll/data/*.mjs` on the bit-exact engine |
| `build_html.py` | content helpers: markdown to HTML, inline charts, the widgets' markup and data |
| `app/` | `scroll/` (the page: `main.mjs` entry, `scroll.mjs` scene engine, `kit.mjs` drawing kit, `world.mjs` map tiles, `scenes/*.mjs` one visual each, `scenes/worldcam.mjs` the world camera, `data/*.mjs` their numbers, `page.css`), `stage.mjs` + `machine.css` (the full-screen map that hosts Ask v3), `widgets.mjs`, `base.css`. `test.html?vis=NAME` shows one visual step by step |
| `machine/` | "Ask v3": `engine.mjs` (bit-exact port of `fgpt/intsim.py`), `machine.mjs` (lights the real build tick by tick), `export_machine.py` (writes `assets/machine/`), Node tests |
| `data/annotations.json` | labels over the screenshots: boxes in world tiles from real entity positions, text from each entity's settings |
| `assets/shots/` | in-game screenshots, cut out (transparent): full size as AVIF, `sm/` 1280 px WebP copies; `v3_og.jpg` is the link preview on white |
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
.venv/bin/python site/build_site.py   # scroll.html, meta.json, scenes.json
.venv/bin/python site/build_inline.py # index.html (after build_site.py)
.venv/bin/python site/build_side.py   # side.html (after build_site.py)
```

Preview: the page uses ES modules and fetches its data, so serve the folder instead of opening the file:
`cd site && python3 -m http.server 8765`, then http://127.0.0.1:8765/.

## Hosting

Host the `site/` folder as static files. Everything is local, with no external requests. Two folders are too big
for git and are optional:

- `assets/white/map/`: the explorable deep-zoom world, transparent tiles at 64 px per game tile (1.1 GB). The published
  site reads it from Cloudflare R2: upload it with `harness/upload_map.py` and set `MAP_URL` in `app/mapsrc.mjs` to the
  bucket's public address plus its version folder. The page tries that first, then the local folder; with neither,
  the camera falls back to two whole-world pictures (`world_context`, `v3_full`) and still works.

### Sharp at any zoom

Zoomed in, the page shows the map at the game's full 64 px per tile (photos coarser than that hand over to it), the
close-ups load 128 px-per-tile masters (`assets/white/shots/hd/`), and canvases redraw at the real zoom, pinch included.
Wires, combinator displays, alt-mode arrows and panel letters are vectors on top (`app/vecdraw.mjs`, data in
`assets/app/vec/`, made by `harness/vectors.py` from the world's entity data and the game's own sprite definitions).
Under them, the rendered wires are erased over empty ground: in the map's two sharpest levels (`assets/white/map_vec`,
the copy on R2) and in copies of the close-ups (`assets/white/shots/vec/`); the originals stay for the diagrams.

### How the game imagery is made

Every picture of the game is cut out of its background, so it sits straight on the page. The world has a pure white
floor (the base game's `lab-white` tile) under everything that is filmed; the original floor is in the save
`backup_before_white_floor.zip`.

- Photos and the map: `harness/matte_capture.py`. Each picture is rendered twice, over `lab-white` and over the flat
  `lab-dark-1`, with the game paused; the difference gives a true alpha channel (wires, shadows, glows). Laid back
  over each floor, the cut-out must reproduce both renders: the error is printed per picture (scenes with animated
  belts are rendered a whole number of animation cycles apart: `aligned`). Masters (lossless RGBA PNG) go to
  `captures/masters/`, outside the site.
- Videos (on the white floor; web video can't reliably be transparent): `harness/record_chat.py` (the screen, as
  four 16-cell lines), `harness/record_trainer.py`, `harness/flyover.py`.

All of them need a player connected: their client renders the screenshots. Video frames are kept out of git
(`site/frames/`).

Hand-drawn figures are used only where a drawing explains a mechanism better than text (tensors, a
computation step by step, a timeline). Data stays in the editorial charts, and the game in the screenshots.
Each panel is drawn in code with rough.js and Excalifont, the same way as Excalidraw. The
`drawings/excalidraw/*.excalidraw` files open at excalidraw.com, but the code is the source.
`drawings/preview.sh <name>` renders panels to PNG for checking.
