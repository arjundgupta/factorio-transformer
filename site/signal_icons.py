"""The game's names and icons for the signals the token figures show, read from the Factorio install.

  .venv/bin/python site/signal_icons.py [path to Factorio's data folder]

Writes site/data/signal_names.json (every usable signal, fgpt/signals.json: its English name as the game shows it, or
its internal name with spaces where the game has none) and site/assets/app/icons/<signal>.png (the 64 px icon, as the
game draws it: tinted where the prototype tints it) for the signals in ICONS. Run it before scenes_export.mjs.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
DATA = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/Applications/factorio.app/Contents/data")
SIGNALS = json.loads((ROOT.parent / "fgpt" / "signals.json").read_text())
# the signals the tokens and tokenizer figures draw: the 11 tokens of the joke (assets/app/scenes.json: tokens.toks)
# and the position and token of the deep dive's example (tokdd.sig.ex); scenes_export.mjs checks they are all here
ICONS = ["flying-robot-damaged-explosion", "acid-stream-worm-medium", "rail-chain-signal", "coal-liquefaction", "bulk-inserter-remnants",
         "signal-question-mark", "science", "processing-unit", "fission-reactor-equipment", "uranium-rounds-magazine",
         "signal-exclamation-mark", "shape-t-2"]


def locale():
    """{section: {key: name}} from the base and core English locale files."""
    out: dict[str, dict[str, str]] = {}
    for f in [DATA / "core" / "locale" / "en" / "core.cfg", DATA / "base" / "locale" / "en" / "base.cfg"]:
        sec = ""
        for line in f.read_text().splitlines():
            if line.startswith("["):
                sec = line.strip("[]")
            elif "=" in line and sec:
                k, v = line.split("=", 1)
                out.setdefault(sec, {}).setdefault(k, v)
    return out


SECTIONS = {"item": ["item-name", "equipment-name", "entity-name"], "recipe": ["recipe-name", "item-name", "fluid-name", "equipment-name", "entity-name"],
            "entity": ["entity-name"], "virtual": ["virtual-signal-name"], "fluid": ["fluid-name"], "space-location": ["space-location-name"]}


def name(L, typ, sig):
    for sec in SECTIONS.get(typ, []):
        v = L.get(sec, {}).get(sig)
        if v and "__" not in v:
            return v[0].lower() + v[1:] if len(v) > 1 and v[1].islower() else v
    return sig.replace("-", " ")


def prototype_icon(sig):
    """The icon file (and tint) of the prototype named sig: its own icon, else its icons table's first layer."""
    for f in (DATA / "base" / "prototypes").rglob("*.lua"):
        t = f.read_text(errors="ignore")
        for m in re.finditer(r'name\s*=\s*"' + re.escape(sig) + r'"', t):
            blk = t[m.end():m.end() + 1500]
            blk = blk[:re.search(r"\n  \},?\n|\n\s*\{\s*\n\s*type\s*=", blk).start()] if re.search(r"\n  \},?\n|\n\s*\{\s*\n\s*type\s*=", blk) else blk
            ic = re.search(r'icon\s*=\s*"__base__/([^"]+)"', blk)
            if ic:
                tint = re.search(r"tint\s*=\s*\{([^}]*)\}", blk)
                return DATA / "base" / ic.group(1), [float(x) for x in tint.group(1).split(",")] if tint else None
    return None, None


def icon(sig):
    for sub in ["", "signal/", "shapes/", "fluid/"]:
        p = DATA / "base" / "graphics" / "icons" / f"{sub}{sig}.png"
        if p.exists():
            return p, None
    p, tint = prototype_icon(sig)
    return (p, tint) if p and p.exists() else (DATA / "core" / "graphics" / "icons" / "unknown.png", None)   # (no icon: the game's placeholder)


def main():
    L = locale()
    names = {sig: name(L, typ, sig) for typ, sig in SIGNALS}
    (ROOT / "data" / "signal_names.json").write_text(json.dumps(names, indent=0, ensure_ascii=False))
    out = ROOT / "assets" / "app" / "icons"
    out.mkdir(parents=True, exist_ok=True)
    for sig in ICONS:
        p, tint = icon(sig)
        im = Image.open(p).convert("RGBA").crop((0, 0, 64, 64))   # (the first mip level)
        if tint:
            r, g, b, a = im.split()
            r, g, b = (ch.point(lambda v, k=k: round(v * k)) for ch, k in zip((r, g, b), tint[:3]))
            im = Image.merge("RGBA", (r, g, b, a))
        im.save(out / f"{sig}.png", optimize=True)
        print(f"{sig:34s} {names.get(sig, '?'):34s} {p.relative_to(DATA)}{' tinted' if tint else ''}")


if __name__ == "__main__":
    main()
