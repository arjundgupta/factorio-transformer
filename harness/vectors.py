"""Wires, combinator displays, alt-mode arrows and panel letters as vectors, drawn over the game imagery so they stay
sharp at any zoom (the entities themselves stay the game's 64 px art).

In order (the world must be the one the map was captured from):
  .venv/bin/python harness/vectors.py extract      # every wired entity in the world -> captures/vec/entities.json
  .venv/bin/python harness/vectors.py protos       # the game's attachment points and display sprites -> captures/vec/protos.json
  .venv/bin/python harness/vectors.py poles        # each pole's picture (the engine picks one of four), from the render
  .venv/bin/python harness/vectors.py poles2       #   ... then by vote of every wire at the pole, along its whole length
  .venv/bin/python harness/vectors.py panels       # which icon each display panel showed, read off the render
  .venv/bin/python harness/vectors.py build        # -> site/assets/app/vec/: one file per 64 x 64-tile chunk, plus index.json
  .venv/bin/python harness/vectors.py photos       # the close-ups without their rendered wires -> site/assets/white/shots/vec/
  .venv/bin/python harness/vectors.py map          # map levels 9 and 8 without them -> site/assets/white/map_vec/
then upload map_vec (harness/upload_map.py, a new version folder) and point site/app/mapsrc.mjs at it.

Where things come from:
- Which entity connects to which, on which connector, in which colour: the world (LuaEntity.get_wire_connectors).
- Where a wire attaches: the game's prototype files (input/output/circuit connection points, pole connection points),
  read by running them under Lua with stand-ins for everything else (protos.lua).
- How a wire hangs: straight down, by a rule measured on the renders (sag()), then each wire refined against the render.
- Which picture each pole uses and which icon each panel shows: read off the render (the world doesn't say).
- Displays: the game's combinator-displays.png, one LED grid per symbol. Arrows: core/graphics/arrows/indication-arrow.png,
  placed and sized as measured on the renders.
Lua runs here only to read the world, as everywhere in the harness.
"""
from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "harness"))
OUT = ROOT / "captures" / "vec"
AREAS = [(-954, -62, 582, 1218), (688, -24, 784, 24)]   # the map (every build) and the toy circuits
TYPES = ["arithmetic-combinator", "decider-combinator", "selector-combinator", "constant-combinator", "electric-pole",
         "display-panel", "lamp"]


def extract():
    from fio import Factorio
    f = Factorio("main")
    OUT.mkdir(parents=True, exist_ok=True)
    ents, t = {}, time.time()
    for x0, y0, x1, y1 in AREAS:
        for cx in range(x0, x1, 128):
            r = f.lua(f"""
              local S, out = game.surfaces[1], {{}}
              for _, e in pairs(S.find_entities_filtered{{area={{{{{cx},{y0}}},{{{min(x1, cx + 128)},{y1}}}}}, type={json.dumps(TYPES).replace('[', '{').replace(']', '}')}}}) do
                local cons = {{}}
                for cid, c in pairs(e.get_wire_connectors(false)) do
                  for _, wc in pairs(c.connections) do
                    cons[#cons + 1] = cid .. ',' .. c.wire_type .. ',' .. wc.target.owner.unit_number .. ',' .. wc.target.wire_connector_id
                  end
                end
                local op = ''
                if e.type == 'arithmetic-combinator' then op = e.get_control_behavior().parameters.operation or ''
                elseif e.type == 'decider-combinator' then
                  local c = e.get_control_behavior().parameters.conditions; op = (c and c[1] and c[1].comparator) or ''
                elseif e.type == 'selector-combinator' then
                  local p = e.get_control_behavior().parameters
                  op = (p.operation or '') .. (p.operation == 'select' and (p.select_max and ':max' or ':min') or '')
                end
                out[#out + 1] = string.format('%d|%s|%.4f|%.4f|%d|%s|%s', e.unit_number, e.name, e.position.x, e.position.y, e.direction, op, table.concat(cons, ';'))
              end
              rcon.print(table.concat(out, '\\n'))""")
            for line in r["raw"].split("\n"):
                p = line.split("|")
                if len(p) != 7:
                    continue
                u, n, x, y, d, op, cs = p
                ents[u] = [n, float(x), float(y), int(d), op, [list(map(int, c.split(","))) for c in cs.split(";") if c]]
            print(f"  x {cx}: {len(ents)} entities ({time.time() - t:.0f}s)", flush=True)
    json.dump(ents, open(OUT / "entities.json", "w"), separators=(",", ":"))
    print(f"extract: {len(ents)} entities, {sum(len(e[5]) for e in ents.values())} wire ends")


# ---------------------------------------------------------------- geometry
COMBS = {"arithmetic-combinator", "decider-combinator", "selector-combinator"}
POLES = {"big-electric-pole", "substation", "medium-electric-pole", "small-electric-pole"}
COL = {1: "copper", 2: "red", 3: "green"}


def protos():
    import subprocess
    out = subprocess.run(["lua", str(ROOT / "harness" / "vec_protos.lua")], capture_output=True, text=True, check=True).stdout
    (OUT / "protos.json").write_text(out)
    print("protos:", sorted(json.loads(out)))


def load():
    P = json.load(open(OUT / "protos.json"))
    E = {int(u): e for u, e in json.load(open(OUT / "entities.json")).items()}
    return P, E


def endpoint(P, e, cid, wt, variant=0):
    """where a wire of type wt on connector cid of entity e attaches (tiles)"""
    n, k, col = e[0], (e[3] // 4) % 4, COL[wt]
    if n in COMBS:
        pts = P[n]["input" if cid in (1, 2) else "output"][k]
    elif n == "constant-combinator":
        pts = P[n]["circuit"][k]
    elif n in POLES:
        pts = P[n]["poles"][variant]
    elif n in ("display-panel", "small-lamp"):
        c = P[n]["connector"]; pts = c[k if len(c) > 1 else 0]
    else:
        return None
    o = pts["wire"].get(col)
    return None if o is None else (e[1] + o[0], e[2] + o[1])


def wires(P, E, variants=None):
    """every wire once: (wire type, a, b, entity a, entity b)"""
    variants = variants or {}
    out, seen = [], set()
    for u, e in E.items():
        for cid, wt, tu, tcid in e[5]:
            if tu not in E:
                continue
            key = (min((u, cid), (tu, tcid)), max((u, cid), (tu, tcid)), wt)
            if key in seen:
                continue
            seen.add(key)
            a, b = endpoint(P, e, cid, wt, variants.get(u, 0)), endpoint(P, E[tu], tcid, wt, variants.get(tu, 0))
            if a and b and a != b:
                out.append((wt, a, b, u, tu))
    return out


class MapPx:
    """pixels of the 64 px-per-tile map (site/assets/white/map, level 9) at world points, RGBA, 0 where empty"""
    def __init__(self):
        import numpy as np
        from PIL import Image
        self.np, self.Image = np, Image
        self.dir = ROOT / "site" / "assets" / "white" / "map"
        m = json.load(open(self.dir / "meta.json"))
        self.x0, self.y0, self.T, self.top, self.ppt = m["x0"], m["y0"], m["tile"], m["top"], m["pxPerTileTop"]
        self.cache = {}

    def tile(self, i, j):
        k = (i, j)
        if k not in self.cache:
            p = self.dir / str(self.top) / f"{i}_{j}.webp"
            self.cache[k] = self.np.asarray(self.Image.open(p).convert("RGBA")) if p.exists() else None
            if len(self.cache) > 4000:
                self.cache.pop(next(iter(self.cache)))
        return self.cache[k]

    def inside(self, p):
        return 0 <= p[0] - self.x0 < 1536 and 0 <= p[1] - self.y0 < 1280

    def at(self, pts):
        np = self.np
        pts = np.asarray(pts, float)
        px = np.floor((pts[:, 0] - self.x0) * self.ppt).astype(int); py = np.floor((pts[:, 1] - self.y0) * self.ppt).astype(int)
        out = np.zeros((len(pts), 4), np.uint8)
        ti, tj = px // self.T, py // self.T
        for (i, j) in set(zip(ti.tolist(), tj.tolist())):
            t = self.tile(i, j)
            if t is None:
                continue
            m = (ti == i) & (tj == j)
            out[m] = t[py[m] - j * self.T, px[m] - i * self.T]
        return out


def is_col(px, col):
    """is a pixel (RGBA rows) this wire colour, as rendered"""
    r, g, b, a = (px[:, i].astype(int) for i in range(4))
    if col == "red":
        return (r > 140) & (g < 110) & (b < 90) & (a > 100)
    if col == "green":
        return (g > 110) & (r < 140) & (b < 120) & (g > r) & (a > 100)
    return (r > 170) & (g > 90) & (g < 200) & (b < 110) & (a > 100)


def sag(L, wt=2):
    """how far the curve's control point hangs below the middle of the wire (tiles), measured on the renders"""
    if wt == 1:                                   # copper hangs twice as deep
        return 1.4 * min(1.0, (L / 6) ** .8)
    return .69 * min(1.0, (L / 1.4) ** 1.4)


def fit_poles():
    """each pole's picture (the engine picks one of four): the one whose wire ends land on the rendered wires"""
    import numpy as np
    P, E = load(); M = MapPx(); out = {}
    poles = [u for u, e in E.items() if e[0] in POLES]
    by = {}
    for u in poles:
        by[u] = [(cid, wt, tu, tcid) for cid, wt, tu, tcid in E[u][5] if tu in E]
    t0 = time.time()
    for i, u in enumerate(poles):
        best = (-1, 0)
        for v in range(4):
            hit = tot = 0
            for cid, wt, tu, tcid in by[u]:
                a = endpoint(P, E[u], cid, wt, v); b = endpoint(P, E[tu], tcid, wt, 0)
                if not a or not b:
                    continue
                L = math.dist(a, b); f = min(1.0, 1.6 / L)          # the stretch nearest the pole
                t = np.linspace(.02, f, max(12, int(f * L * 64 / 1.5)))
                p = bez(a, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + sag(L, wt)), b, t)
                h = is_col(M.at(p), COL[wt]); hit += h.sum(); tot += len(h)
            if tot and hit / tot > best[0]:
                best = (hit / tot, v)
        out[u] = best[1]
        if i % 1000 == 0:
            print(f"  poles {i}/{len(poles)} ({time.time() - t0:.0f}s)", flush=True)
    json.dump(out, open(OUT / "poles.json", "w"))
    from collections import Counter
    print("pole pictures:", Counter((E[u][0], v) for u, v in out.items()))


# ---------------------------------------------------------------- build: chunks for the page
CHUNK = 64
WEB = ROOT / "site" / "assets" / "app" / "vec"
ARITH = {"*": "multiply", "/": "divide", "+": "plus", "-": "minus", "%": "modulo", "^": "power", "<<": "left_shift",
         ">>": "right_shift", "AND": "and", "OR": "or", "XOR": "xor"}
DEC = {"=": "equal", ">": "greater", "<": "less", "≥": "greater_or_equal", "≤": "less_or_equal", "≠": "not_equal"}
SEL = {"select:max": "max", "select:min": "min", "count": "count", "random": "random", "quality-filter": "quality",
       "quality-transfer": "quality"}
# the LED grid of combinator-displays.png, measured from the centres of the LEDs across its symbols (sprite px)
LX, LY = [3.4, 7.4, 11.4, 15.4, 19.0, 23.0, 27.0], [4.65, 7.18, 10.19, 13.24, 15.9]


def symbol_key(e):
    n, op = e[0], e[4]
    k = ARITH.get(op) if n == "arithmetic-combinator" else DEC.get(op) if n == "decider-combinator" else SEL.get(op) if n == "selector-combinator" else None
    return f"{n}|{k}" if k else None


def symbols(P):
    """every display symbol -> its face and LED grid (tiles, from the sprite's centre) and its offset per direction"""
    import numpy as np
    from PIL import Image
    D = Path("/Applications/factorio.app/Contents/data")
    sheets, out = {}, {}
    for n, sy in P["_symbols"].items():
        for key, by_dir in sy.items():
            spr = by_dir["north"]
            fn = D / spr["filename"].replace("__base__", "base")
            im = sheets.setdefault(fn, np.asarray(Image.open(fn).convert("RGBA")).astype(float))
            x, y, w, h = spr.get("x", 0), spr.get("y", 0), spr["width"], spr["height"]; k = spr.get("scale", 1) / 32
            c = im[y:y + h, x:x + w]; face = im[0:h, 0:w]; a = face[..., 3]; ys, xs = np.nonzero(a > 200)
            box = [round((xs.min() - w / 2) * k, 4), round((ys.min() - h / 2) * k, 4), round((xs.max() + 1 - xs.min()) * k, 4), round((ys.max() + 1 - ys.min()) * k, 4)]
            fc = "#%02x%02x%02x" % tuple(int(v) for v in np.median(face[a > 200][:, :3], 0))
            m = c[..., :3].max(2) * (c[..., 3] / 255); leds = []
            for gy in LY:
                for gx in LX:
                    px, py = int(gx), int(gy); win = m[py:py + 2, px:px + 2]; dy, dx = np.unravel_index(np.argmax(win), win.shape)
                    lit = win.max() > 180
                    leds.append([round((gx + .5 - w / 2) * k, 4), round((gy + .5 - h / 2) * k, 4)] + (["#%02x%02x%02x" % tuple(int(q) for q in c[py + dy, px + dx, :3])] if lit else []))
            out[f"{n}|{key.replace('_symbol_sprites', '')}"] = dict(box=box, face=fc, pitch=round(min(np.diff(LX).min(), np.diff(LY).min()) * k, 4), leds=leds,
                shift=[[round(v, 4) for v in by_dir[d].get("shift", [0, 0])] for d in ("north", "east", "south", "west")])
    return out


def width(a, b):
    """a wire's width (tiles), measured on the close-ups: 0.028 running up the screen, 0.038 level, 0.042 on the diagonal"""
    lv = abs(b[0] - a[0]) / max(1e-6, math.dist(a, b))
    return .028 + .010 * lv + .016 * lv * (1 - lv)


def _refine(batch):
    """each wire's sag, refined against the render: the rule's, give or take 0.15 tiles (wider when that fits poorly)"""
    import numpy as np
    M = MapPx(); out = []
    for wt, a, b in batch:
        L = math.dist(a, b); s0 = sag(L, wt); mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); best = (-1, s0)
        if abs(b[0] - a[0]) / L > .2 and M.inside(mid):
            n = max(16, int(L * 64 / 2)); t = np.linspace(.1, .9, n); col = COL[wt]
            ds = np.arange(-.15, .1501, .01)
            pts = np.concatenate([bez(a, (mid[0], mid[1] + s0 + d), b, t) for d in ds])
            h = is_col(M.at(pts), col).reshape(len(ds), n).mean(1)
            if h.max() > 0:
                i = int(np.argmax(h)); best = (h[i], s0 + ds[i])
            if best[0] < .6:   # a poor fit near the rule (long wires between poles hang deeper): look wider, keep it only if clearly better
                ds2 = np.arange(-.9, 1.501, .03)
                pts = np.concatenate([bez(a, (mid[0], mid[1] + s0 + d), b, t) for d in ds2])
                h2 = is_col(M.at(pts), col).reshape(len(ds2), n).mean(1); i = int(np.argmax(h2))
                if h2[i] > best[0] + .15:
                    best = (h2[i], s0 + ds2[i])
        out.append(round(best[1], 3))
    return out


def build():
    from concurrent.futures import ProcessPoolExecutor
    P, E = load(); var = {int(k): v for k, v in json.load(open(OUT / "poles.json")).items()}
    WEB.mkdir(parents=True, exist_ok=True)
    for f in WEB.glob("c_*.json"):
        f.unlink()
    ws = wires(P, E, var)
    ws.sort(key=lambda w: (int(((w[1][0] + w[2][0]) / 2) // CHUNK), int(((w[1][1] + w[2][1]) / 2) // CHUNK)))
    print(f"build: {len(ws)} wires", flush=True)
    t0 = time.time(); sags = []
    batches = [[(w[0], w[1], w[2]) for w in ws[i:i + 2000]] for i in range(0, len(ws), 2000)]
    with ProcessPoolExecutor(8) as pool:
        for i, r in enumerate(pool.map(_refine, batches)):
            sags += r
            if i % 10 == 0:
                print(f"  sag {len(sags)}/{len(ws)} ({time.time() - t0:.0f}s)", flush=True)
    chunks = {}
    TYPE = {1: 0, 2: 1, 3: 2}                      # copper, red, green
    for (wt, a, b, u, v), s in zip(ws, sags):
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        key = (int(mid[0] // CHUNK), int(mid[1] // CHUNK))
        chunks.setdefault(key, {"w": [], "d": []})["w"].append([TYPE[wt], round(a[0], 3), round(a[1], 3), round(mid[0], 3), round(mid[1] + s, 3), round(b[0], 3), round(b[1], 3), round(width(a, b), 4)])
    sym = symbols(P); ids = {k: i for i, k in enumerate(sorted(sym))}
    # panels: the icon each showed (read_panels), as outlines; blank ones (the black signal) keep the game's art
    pan = {int(u): n for u, n in json.load(open(OUT / "panels.json")).items() if n != "signal_black"}
    used = sorted(set(pan.values())); icons = [dict(name=n, **trace_icon(OUT / "icon_space.png" if n == "space" else ICONS / f"{n}.png")) for n in used]
    iid = {n: i for i, n in enumerate(used)}
    for u, n in pan.items():
        e = E[u]; key = (int(e[1] // CHUNK), int(e[2] // CHUNK))
        chunks.setdefault(key, {"w": [], "d": []}).setdefault("p", []).append([round(e[1], 3), round(e[2], 3), iid[n]])
    for u, e in E.items():
        if e[0] in COMBS:
            k = symbol_key(e)
            key = (int(e[1] // CHUNK), int(e[2] // CHUNK))
            # [x, y, direction 0-3, symbol (-1: none, still gets its arrows)]
            chunks.setdefault(key, {"w": [], "d": []})["d"].append([round(e[1], 3), round(e[2], 3), (e[3] // 4) % 4, ids.get(k, -1)])
    size = 0
    for (i, j), c in chunks.items():
        b = json.dumps(c, separators=(",", ":"))
        (WEB / f"c_{i}_{j}.json").write_text(b); size += len(b)
    index = dict(chunk=CHUNK, chunks=sorted([i, j] for i, j in chunks), symbols=[dict(key=k, **sym[k]) for k in sorted(sym)],
                 look={"copper": "#de8b01", "red": "#cb371c", "green": "#54873a"},
                 arrow=dict(back=-.78, ahead=.746, path="M0 -.137L.243 .091L-.243 .091Z", fill="#fff533", rim="#ffa31a", rimw=.03),
                 icon=dict(size=PANEL_ICON[0], dx=PANEL_ICON[1], dy=PANEL_ICON[2], units=512), icons=icons)
    (WEB / "index.json").write_text(json.dumps(index, separators=(",", ":")))
    print(f"build: {len(chunks)} chunks, {size / 1e6:.1f} MB ({time.time() - t0:.0f}s)")


# ---------------------------------------------------------------- dewire: the rendered wires out of the imagery
# Over empty ground a rendered wire is erased (the vector replaces it); where it crosses an entity the entity's pixels
# stay and the vector covers the wire. Photos: a copy in assets/white/shots/vec/ (the originals stay, for the diagrams
# that draw them). Map: levels 9 (64 px per tile) and 8, where the page draws the vectors.
CLOSEUPS = ["v3_neuron", "v3_neurons_block", "v3_embedding", "v3_norm", "v3_attention_kv", "v3_softmax", "v3_head", "v3_detok",
            "v3_controller", "v3_keyboard", "trainer_display", "toy_dot", "toy_factory", "toy_types", "toy_tokens", "toy_sum", "toy_max"]


def chunk_wires(x0, y0, x1, y1):
    """the built wires whose curves come into [x0, x1] x [y0, y1]"""
    out = []
    for i in range(int((x0 - 34) // CHUNK), int((x1 + 34) // CHUNK) + 1):
        for j in range(int((y0 - 34) // CHUNK), int((y1 + 34) // CHUNK) + 1):
            f = WEB / f"c_{i}_{j}.json"
            if not f.exists():
                continue
            for w in json.load(open(f))["w"]:
                xs, ys = (w[1], w[3], w[5]), (w[2], w[4], w[6])
                if max(xs) >= x0 - 1 and min(xs) <= x1 + 1 and max(ys) >= y0 - 1 and min(ys) <= y1 + 1:
                    out.append(w)
    return out


def _maxf(m, r):
    import numpy as np
    out = np.zeros_like(m); p = np.pad(m, r)
    for dy in range(2 * r + 1):
        for dx in range(2 * r + 1):
            out |= p[dy:dy + m.shape[0], dx:dx + m.shape[1]]
    return out


def erase(A, ws, x0, y0, k):
    """erase the wires ws from RGBA array A, whose top-left is world (x0, y0) at k px per tile; returns pixels cleared"""
    import numpy as np
    from PIL import Image, ImageDraw
    H, W = A.shape[:2]
    wm = Image.new("L", (W, H), 0); dr = ImageDraw.Draw(wm)
    for w in ws:
        a, c, b = (w[1], w[2]), (w[3], w[4]), (w[5], w[6])
        t = np.linspace(0, 1, max(12, int(math.dist(a, b) * k / 3)))
        p = (bez(a, c, b, t) - [x0, y0]) * k
        dr.line([tuple(q) for q in p], fill=255, width=max(2, int(round((w[7] + .0625) * k))), joint="curve")
    wire = np.asarray(wm) > 0
    r, g, b_, al = (A[..., i].astype(int) for i in range(4))
    wirecol = ((r > 140) & (g < 110) & (b_ < 90)) | ((g > 110) & (r < 140) & (b_ < 120) & (g > r)) | ((r > 170) & (g > 90) & (g < 200) & (b_ < 110))
    art = (al > 60) & ~wirecol & ~wire                  # entity art outside every wire's stroke
    clear = wire & ~_maxf(art, max(2, int(round(.07 * k))))
    A[clear, 3] = 0
    return int(clear.sum())


def dewire_photos():
    import numpy as np
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    meta = json.load(open(ROOT / "site" / "assets" / "app" / "meta.json"))["shots"]
    SH = ROOT / "site" / "assets" / "white" / "shots"; (SH / "vec").mkdir(exist_ok=True)
    for n in CLOSEUPS:
        src = ROOT / "captures" / "masters" / f"{n}.png"
        served = Image.open(SH / f"{n}.avif")
        im = Image.open(src) if src.exists() and not n.startswith("toy_") else served   # the toys' page copies are reframed
        im = im.convert("RGBA"); A = np.asarray(im).copy(); x, y, w, h = meta[n]["rect"]; k = A.shape[1] / w
        n_cleared = erase(A, chunk_wires(x, y, x + w, y + h), x, y, k)
        Image.fromarray(A, "RGBA").save(SH / "vec" / f"{n}.avif", "AVIF", quality=72, speed=6)
        print(f"  {n}: {A.shape[1]}x{A.shape[0]} at {k:.0f} px/tile, {n_cleared} px of wire erased", flush=True)


def _dewire_tile(job):
    import numpy as np
    from PIL import Image
    src, dst, i, j, x0, y0, T, ppt, top = job
    p = src / str(top) / f"{i}_{j}.webp"
    if not p.exists():
        return None
    # the tile with a margin from its neighbours, so entity art just across the edge still protects its wires
    pad = 8; big = np.zeros((T + 2 * pad, T + 2 * pad, 4), np.uint8)
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            q = src / str(top) / f"{i + di}_{j + dj}.webp"
            if q.exists():
                t = np.asarray(Image.open(q).convert("RGBA"))
                ys, xs = slice(max(0, pad - dj * T) if dj else pad, None), None
                Y0, X0 = pad + dj * T, pad + di * T
                ya, yb, xa, xb = max(0, Y0), min(T + 2 * pad, Y0 + T), max(0, X0), min(T + 2 * pad, X0 + T)
                big[ya:yb, xa:xb] = t[ya - Y0:yb - Y0, xa - X0:xb - X0]
    wx0, wy0 = x0 + (i * T - pad) / ppt, y0 + (j * T - pad) / ppt
    ws = chunk_wires(wx0, wy0, wx0 + (T + 2 * pad) / ppt, wy0 + (T + 2 * pad) / ppt)
    n = erase(big, ws, wx0, wy0, ppt) if ws else 0
    out = big[pad:pad + T, pad:pad + T]
    (dst / str(top)).mkdir(parents=True, exist_ok=True)
    if out[..., 3].max() == 0:
        return (i, j, 0, n)
    Image.fromarray(out, "RGBA").save(dst / str(top) / f"{i}_{j}.webp", quality=88, alpha_quality=95, method=4)
    return (i, j, 1, n)


def dewire_map():
    """map levels 9 and 8 without the rendered wires -> site/assets/white/map_vec (the other levels are linked)"""
    import os
    import shutil
    import numpy as np
    from concurrent.futures import ProcessPoolExecutor
    from PIL import Image
    src = ROOT / "site" / "assets" / "white" / "map"; dst = ROOT / "site" / "assets" / "white" / "map_vec"
    if dst.exists():
        shutil.rmtree(dst)
    m = json.load(open(src / "meta.json")); top, T, ppt = m["top"], m["tile"], m["pxPerTileTop"]
    for z in range(top - 1):                     # the coarser levels as they are (hard links: no copies)
        (dst / str(z)).mkdir(parents=True, exist_ok=True)
        for f in (src / str(z)).iterdir():
            os.link(f, dst / str(z) / f.name)
    names = [f.stem for f in (src / str(top)).iterdir()]
    jobs = [(src, dst, int(a), int(b), m["x0"], m["y0"], T, ppt, top) for a, b in (n.split("_") for n in names)]
    t0 = time.time(); kept, cleared = {}, 0
    with ProcessPoolExecutor(8) as pool:
        for k_, r in enumerate(pool.map(_dewire_tile, jobs, chunksize=64)):
            if r:
                kept[(r[0], r[1])] = r[2]; cleared += r[3]
            if k_ % 4000 == 0:
                print(f"  level {top}: {k_}/{len(jobs)} ({time.time() - t0:.0f}s)", flush=True)
    # level 8 again, from the new level 9 (each tile is four, halved)
    l8 = {}
    for (i, j), ok in kept.items():
        if ok:
            l8.setdefault((i // 2, j // 2), []).append((i, j))
    (dst / str(top - 1)).mkdir(parents=True, exist_ok=True); runs8 = []
    for (I, J), kids in l8.items():
        big = Image.new("RGBA", (2 * T, 2 * T), (0, 0, 0, 0))
        for i, j in kids:
            big.paste(Image.open(dst / str(top) / f"{i}_{j}.webp").convert("RGBA"), ((i - 2 * I) * T, (j - 2 * J) * T))
        small = big.convert("RGBa").resize((T, T), Image.LANCZOS).convert("RGBA")
        if np.asarray(small)[..., 3].max():
            small.save(dst / str(top - 1) / f"{I}_{J}.webp", quality=88, alpha_quality=95, method=4); runs8.append((I, J))
    # the index: levels 9 and 8 list what exists now
    have = {z: sorted(tuple(map(int, f.stem.split("_"))) for f in (dst / str(z)).iterdir()) for z in (top - 1, top)}
    runs = m["runs"]
    for z, lst in have.items():
        rows = {}
        for i, j in lst:
            rows.setdefault(j, []).append(i)
        out = {}
        for j, xs in rows.items():
            xs.sort(); sp = [[xs[0], xs[0]]]
            for x in xs[1:]:
                (sp[-1].__setitem__(1, x) if x == sp[-1][1] + 1 else sp.append([x, x]))
            out[str(j)] = sp
        runs[str(z)] = out
    m["runs"] = runs
    m["dewired"] = True                          # the page draws the wires as vectors over levels 8 and 9
    json.dump(m, open(dst / "meta.json", "w"), separators=(",", ":"))
    print(f"dewire map: {sum(kept.values())} level-{top} tiles, {len(runs8)} level-{top - 1}, {cleared} px erased ({time.time() - t0:.0f}s)")


# ---------------------------------------------------------------- panels: which icon each shows, read off the render
# The panels show whatever was on the screen when the map was captured, so their icons are read from the render:
# each panel against every signal icon of the game, drawn 0.5 tiles across, 0.25 above the panel's centre (measured).
ICONS = Path("/Applications/factorio.app/Contents/data/base/graphics/icons/signal")
PANEL_ICON = (.5, .01, -.25)


def read_panels():
    import numpy as np
    from PIL import Image
    P, E = load(); M = MapPx(); s, ox, oy = PANEL_ICON; sz = int(round(s * M.ppt))
    # the game's signal icons, and the screen's space (a white bar; not a signal icon: taken from the render, icon_space.png)
    files = {f.stem: f for f in ICONS.glob("*.png")}; files["space"] = OUT / "icon_space.png"
    names = sorted(files)
    lib = []
    for n in names:
        ic = Image.open(files[n]).convert("RGBA").crop((0, 0, 64, 64)).resize((sz, sz), Image.LANCZOS)
        lib.append(np.asarray(ic).astype(float))
    lib = np.stack(lib); a = lib[..., 3:] / 255
    g = (np.arange(sz) + .5) / M.ppt - s / 2
    out, unsure = {}, 0
    for u, e in E.items():
        if e[0] != "display-panel" or not M.inside((e[1], e[2])):
            continue
        X, Y = np.meshgrid(e[1] + ox + g, e[2] + oy + g)
        R = M.at(np.stack([X.ravel(), Y.ravel()], 1)).reshape(sz, sz, 4).astype(float)
        if R[..., 3].max() < 100:
            continue
        d = (np.abs(R[None, ..., :3] - lib[..., :3]) * a).sum((1, 2, 3)) / a.sum((1, 2, 3)) / 3
        i = np.argsort(d)[:2]
        if d[i[0]] < 8 or (d[i[0]] < 25 and d[i[1]] - d[i[0]] > 2):   # (a close match is sure even when a look-alike is close too: I and !, O and Q)
            out[u] = names[i[0]]
        else:
            unsure += 1
    json.dump(out, open(OUT / "panels.json", "w"))
    from collections import Counter
    print(f"panels: {len(out)} read, {unsure} unsure;", Counter(out.values()).most_common(12))


def trace_icon(path):
    """an icon -> its dark square and its white glyph as potrace outlines (512 units across, y up), and their colours"""
    import re
    import subprocess
    import tempfile
    import numpy as np
    from PIL import Image
    im = Image.open(path).convert("RGBA").crop((0, 0, 64, 64)); N = 512
    up = np.asarray(im.resize((N, N), Image.BICUBIC)).astype(float); a = up[..., 3]; lum = up[..., :3].mean(2)
    fg = (lum > 150) & (a > 128); bg = a > 128
    src = np.asarray(im).astype(float); sa = src[..., 3]; sl = src[..., :3].mean(2)
    col = lambda m: "#%02x%02x%02x" % tuple(int(v) for v in np.median(src[m][:, :3], 0)) if m.any() else "#000000"
    out = {"bg": col((sa > 200) & (sl <= 150)), "fg": col((sa > 200) & (sl > 150))}
    for k, m in (("bgd", bg), ("fgd", fg)):
        with tempfile.NamedTemporaryFile(suffix=".pbm") as f:
            Image.fromarray(((~m) * 255).astype(np.uint8)).convert("1").save(f.name)
            svg = subprocess.run(["potrace", "-s", "-u", "1", "--flat", "-o", "-", f.name], capture_output=True, text=True, check=True).stdout
        out[k] = " ".join(re.findall(r'd="([^"]+)"', svg)).replace("\n", " ")
    return out


def _vote(batch):
    """for each wire between poles: which picture at each end makes the whole wire land on the rendered one"""
    import numpy as np
    P, E = load(); M = MapPx(); out = []
    for wt, u, cid, v, tcid in batch:
        best = (-1, None)
        for va in range(4) if E[u][0] in POLES else (0,):
            for vb in range(4) if E[v][0] in POLES else (0,):
                a = endpoint(P, E[u], cid, wt, va); b = endpoint(P, E[v], tcid, wt, vb)
                if not a or not b:
                    continue
                L = math.dist(a, b); mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                t = np.linspace(.03, .97, max(24, int(L * 12)))
                h = max(is_col(M.at(bez(a, (mid[0], mid[1] + sag(L, wt) + d), b, t)), COL[wt]).mean() for d in (-.2, 0, .2))
                if h > best[0]:
                    best = (h, (va, vb))
        out.append((u, v, best))
    return out


def fit_poles2():
    """each pole's picture by vote: every wire at a pole says which picture fits it best along its whole length"""
    from collections import Counter, defaultdict
    from concurrent.futures import ProcessPoolExecutor
    P, E = load(); M = MapPx(); jobs, seen = [], set()
    for u, e in E.items():
        for cid, wt, tu, tcid in e[5]:
            if tu not in E or not (e[0] in POLES or E[tu][0] in POLES):
                continue
            key = (min((u, cid), (tu, tcid)), max((u, cid), (tu, tcid)), wt)
            if key in seen or not M.inside((e[1], e[2])):
                continue
            seen.add(key); jobs.append((wt, u, cid, tu, tcid))
    jobs.sort(key=lambda j: (int(E[j[1]][1] // 64), int(E[j[1]][2] // 64)))
    votes = defaultdict(Counter); t0 = time.time()
    batches = [jobs[i:i + 400] for i in range(0, len(jobs), 400)]
    with ProcessPoolExecutor(8) as pool:
        for k, res in enumerate(pool.map(_vote, batches)):
            for u, v, (h, vv) in res:
                if vv and h > .3:
                    if E[u][0] in POLES: votes[u][vv[0]] += h
                    if E[v][0] in POLES: votes[v][vv[1]] += h
            if k % 20 == 0:
                print(f"  wires {min(len(jobs), (k + 1) * 400)}/{len(jobs)} ({time.time() - t0:.0f}s)", flush=True)
    old = {int(a): b for a, b in json.load(open(OUT / "poles.json")).items()}
    new = {u: (votes[u].most_common(1)[0][0] if votes[u] else old.get(u, 0)) for u in old}
    json.dump(new, open(OUT / "poles.json", "w"))
    print(f"poles: {sum(new[u] != old[u] for u in new)} of {len(new)} changed;", Counter((E[u][0], v) for u, v in new.items()))


def bez(a, c, b, t):
    import numpy as np
    t = t[:, None]
    return (1 - t) ** 2 * np.asarray(a) + 2 * (1 - t) * t * np.asarray(c) + t * t * np.asarray(b)


if __name__ == "__main__":
    {"extract": extract, "protos": protos, "poles": fit_poles, "poles2": fit_poles2, "build": build, "photos": dewire_photos, "map": dewire_map, "panels": read_panels}[sys.argv[1]]()
