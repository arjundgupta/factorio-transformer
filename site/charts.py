"""Static SVG charts for the write-up, from site/data/facts.json (real data only).

Each chart is one self-contained SVG (dark by default, light under prefers-color-scheme: light). Marks carry
data-tip attributes, so the HTML page can add hover tooltips; in Markdown they render as plain images.
Style: editorial paper figures (site STYLE.md). Ink = the main series (BPE tokens), warm grey = the baseline
(characters), violet = weights, green = correct answers.
"""
from __future__ import annotations

import html
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent
F = json.loads((ROOT / "data" / "facts.json").read_text())
OUT = ROOT / "assets" / "charts"
OUT.mkdir(parents=True, exist_ok=True)
# Phone versions: the same charts re-laid-out 400 wide (name.n.svg), so text stays readable on a small screen
NARROW, SUFFIX, NW = False, "", 400


def wrap(text, n):
    """Split text into lines of at most n characters, at spaces."""
    lines, cur = [], ""
    for word in str(text).split(" "):
        if cur and len(cur) + 1 + len(word) > n:
            lines.append(cur)
            cur = word
        else:
            cur = f"{cur} {word}" if cur else word
    return lines + [cur] if cur else lines

STYLE = """
<style>
 .bg{fill:#f7f4ec} .t1{fill:#1a1917} .t2{fill:#4a4741} .mu{fill:#7d786d}
 .grid{stroke:#e6e1d4;stroke-width:1} .base{stroke:#bdb6a6;stroke-width:1}
 .s1{fill:#1a1917;stroke:#1a1917} .s2{fill:#9b9485;stroke:#9b9485} .s3{fill:#2f8a57;stroke:#2f8a57}
 .s4{fill:#7a4fb0;stroke:#7a4fb0} .s5{fill:#b26f12;stroke:#b26f12} .s6{fill:#2f6fb5;stroke:#2f6fb5}
 .ln{fill:none;stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round} .ring{stroke:#f7f4ec;stroke-width:1.5}
 .note{stroke:#7d786d;stroke-width:1;fill:none} .notebox{fill:#f7f4ec;stroke:#7d786d;stroke-width:1}
 .ttl{font-family:"Iowan Old Style","Charter","Source Serif 4","Source Serif Pro",Georgia,serif}
 text{font-family:"JetBrains Mono","IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums;letter-spacing:.02em}
</style>"""


def esc(s):
    return html.escape(str(s), quote=True)


def fmt(v):
    if v is None:
        return ""
    if isinstance(v, float) and not v.is_integer():
        return f"{v:,.3f}".rstrip("0").rstrip(".") if abs(v) < 10 else f"{v:,.1f}"
    v = int(v)
    if abs(v) >= 1_000_000_000:
        return f"{v / 1e9:.2f}B".replace(".00B", "B")
    if abs(v) >= 1_000_000:
        return f"{v / 1e6:.2f}M".replace(".00M", "M")
    if abs(v) >= 10_000:
        return f"{v / 1e3:.1f}K".replace(".0K", "K")
    return f"{v:,}"


def nice_ticks(lo, hi, n=5):
    span = hi - lo
    if span <= 0:
        return [lo]
    raw = span / n
    mag = 10 ** math.floor(math.log10(raw))
    step = min((m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw), default=mag * 10)
    t0 = math.ceil(lo / step) * step
    out, t = [], t0
    while t <= hi + 1e-9:
        out.append(round(t, 10))
        t += step
    return out


class Chart:
    def __init__(self, title, sub="", w=760, h=380, ml=64, mr=28, mt=64, mb=48):
        if NARROW:     # same chart on a 400-wide canvas: title and subtitle wrap, the plot keeps its height
            w, ml, mr = NW, (52 if ml == 64 else ml), (16 if mr == 28 else mr)
            tl, sl = wrap(title, 38), wrap(sub, 56) if sub else []
            extra = 22 * (len(tl) - 1) + 18 * max(0, len(sl) - 1)
            mt, h = mt + extra, h + extra
            self.parts = [f'<rect class="bg" width="{w}" height="{h}"/>']
            self.parts += [f'<text class="t1 ttl" x="0" y="{24 + 22 * i}" font-size="17.5">{esc(t)}</text>' for i, t in enumerate(tl)]
            y0 = 24 + 22 * (len(tl) - 1) + 21
            self.parts += [f'<text class="t2 ttl" x="0" y="{y0 + 18 * i}" font-size="13" font-style="italic">{esc(t)}</text>' for i, t in enumerate(sl)]
        else:
            self.parts = [f'<rect class="bg" width="{w}" height="{h}"/>',
                          f'<text class="t1 ttl" x="0" y="26" font-size="19">{esc(title)}</text>']
            if sub:
                self.parts.append(f'<text class="t2 ttl" x="0" y="48" font-size="13.5" font-style="italic">{esc(sub)}</text>')
        self.w, self.h, self.ml, self.mr, self.mt, self.mb = w, h, ml, mr, mt, mb
        self.pw, self.ph = w - ml - mr, h - mt - mb

    def add(self, s):
        self.parts.append(s)

    def svg(self, name, label):
        body = "\n".join(self.parts)
        s = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" role="img" '
             f'aria-label="{esc(label)}" class="fgchart">{STYLE}\n{body}\n</svg>')
        (OUT / f"{name}{SUFFIX}.svg").write_text(s)
        return s


def line_chart(name, title, sub, series, xlab, ylab, ylog=False, xlog=False, notes=(), ylim=None, xfmt=fmt, yfmt=fmt,
               w=760, h=380, legend=True):
    """series: [(label, cls, [(x, y), ...])]."""
    c = Chart(title, sub, w, h, mt=96)
    xs = [x for _, _, pts in series for x, _ in pts]
    ys = [y for _, _, pts in series for _, y in pts]
    x0, x1 = min(xs), max(xs)
    y0, y1 = ylim or (min(ys), max(ys))
    tf = (lambda v: math.log10(v)) if ylog else (lambda v: v)
    gx = (lambda v: math.log10(v)) if xlog else (lambda v: v)
    if not ylog and ylim is None:
        pad = (y1 - y0) * 0.08
        y0, y1 = max(0, y0 - pad) if y0 >= 0 else y0 - pad, y1 + pad
    Y0, Y1 = tf(y0), tf(y1)
    X0, X1 = gx(x0), gx(x1)
    px = lambda v: c.ml + (gx(v) - X0) / (X1 - X0) * c.pw
    py = lambda v: c.mt + c.ph - (tf(v) - Y0) / (Y1 - Y0) * c.ph
    yt = [10 ** k for k in range(math.ceil(Y0), math.floor(Y1) + 1)] if ylog else nice_ticks(y0, y1)
    for t in yt:
        c.add(f'<line class="grid" x1="{c.ml}" x2="{c.ml + c.pw}" y1="{py(t):.1f}" y2="{py(t):.1f}"/>')
        c.add(f'<text class="mu" x="{c.ml - 8}" y="{py(t) + 4:.1f}" font-size="10.5" text-anchor="end">{esc(yfmt(t))}</text>')
    xt = [x for x in sorted(set(xs))] if xlog else nice_ticks(x0, x1, 4 if NARROW else 6)
    if NARROW and xlog and len(xt) > 5:
        xt = xt[::2]
    for t in xt:
        c.add(f'<text class="mu" x="{px(t):.1f}" y="{c.mt + c.ph + 18}" font-size="10.5" text-anchor="middle">{esc(xfmt(t))}</text>')
    c.add(f'<line class="base" x1="{c.ml}" x2="{c.ml + c.pw}" y1="{c.mt + c.ph}" y2="{c.mt + c.ph}"/>')
    c.add(f'<text class="mu" x="{c.ml + c.pw}" y="{c.h - 8}" font-size="10" text-anchor="end">{esc(xlab.upper())}</text>')
    c.add(f'<text class="mu" x="{c.ml}" y="{c.mt - 10}" font-size="10">{esc(ylab.upper())}</text>')
    def notebox(x, y, text):
        tw = 6.9 * len(text) + 14
        c.add(f'<rect class="notebox" x="{x:.1f}" y="{y - 13:.1f}" width="{tw:.1f}" height="19" rx="2"/>'
              f'<text class="t2" x="{x + 7:.1f}" y="{y + 0.5:.1f}" font-size="10.5">{esc(text)}</text>')
        return tw
    for note in notes:
        xv, text = note[0], note[1]
        mode = note[2] if len(note) > 2 else "line"
        if mode == "line":
            c.add(f'<line class="note" stroke-dasharray="2 3" x1="{px(xv):.1f}" x2="{px(xv):.1f}" y1="{c.mt + 22}" y2="{c.mt + c.ph}"/>')
            notebox(px(xv) - (6.9 * len(text) + 14) / 2, c.mt + 12, text)
            continue
        pts0 = series[0][2]
        xp, yp = min(pts0, key=lambda q: abs(q[0] - xv))
        X, Yp = px(xp), py(yp)
        tw = 6.9 * len(text) + 14
        dx = 46 if X + 46 + tw < c.w - c.mr else -46 - tw
        bx, by = X + dx, (Yp - 46 if Yp - 46 > c.mt + 16 else Yp + 52)
        ax = bx if dx > 0 else bx + tw
        ay = by - 3
        c.add(f'<path class="note" d="M{ax:.1f},{ay:.1f} Q{X + (ax - X) * 0.15:.1f},{ay:.1f} {X:.1f},{Yp:.1f}"/>'
              f'<circle class="t1" cx="{X:.1f}" cy="{Yp:.1f}" r="2.5"/>')
        notebox(bx, by, text)
    for label, cls, pts in series:
        d = " ".join(f"{'M' if i == 0 else 'L'}{px(x):.1f},{py(y):.1f}" for i, (x, y) in enumerate(pts))
        c.add(f'<path class="ln {cls}" d="{d}"/>')
        dense = len(pts) > 40
        for x, y in pts:
            vis = f'class="{cls} ring" r="3"' if not dense else 'fill="transparent" r="5"'
            c.add(f'<circle {vis} cx="{px(x):.1f}" cy="{py(y):.1f}" '
                  f'data-tip="{esc(label)}|{esc(xlab)} {esc(xfmt(x))}|{esc(yfmt(y))}"/>')
    if legend and len(series) > 1:
        x = c.w - c.mr
        for label, cls, _ in reversed(series):
            tw = 6.9 * len(label) + 30
            x -= tw
            c.add(f'<line class="{cls} ln" x1="{x}" x2="{x + 14}" y1="{c.mt - 30}" y2="{c.mt - 30}"/>'
                  f'<text class="t2" x="{x + 19}" y="{c.mt - 26.5}" font-size="10.5">{esc(label)}</text>')
    return c.svg(name, title)


def hbar_chart(name, title, sub, rows, cls="s1", vfmt=fmt, w=760, row_h=30, ml=230, log=False, legend=None):
    """rows: [(label, value, cls_or_None)]."""
    h = 84 + row_h * len(rows) + 20
    if NARROW:
        ml = min(ml, 140)
    c = Chart(title, sub, w, h, ml=ml, mr=80 if not NARROW else 64, mt=84, mb=20)
    vmax = max(v for _, v, *_ in rows)
    tf = (lambda v: math.log10(max(v, 1))) if log else (lambda v: v)
    vmin = 0 if not log else math.floor(math.log10(min(v for _, v, *_ in rows)))
    sx = lambda v: (tf(v) - vmin) / (tf(vmax) - vmin) * c.pw
    for i, row in enumerate(rows):
        label, v = row[0], row[1]
        k = row[2] if len(row) > 2 and row[2] else cls
        y = c.mt + i * row_h
        bw = max(sx(v), 2)
        lines = wrap(label, int((ml - 10) / 6.8)) if NARROW else [label]
        for j, t in enumerate(lines):
            ty = y + row_h / 2 + 4 + (j - (len(lines) - 1) / 2) * 12
            c.add(f'<text class="t2" x="{ml - 10}" y="{ty:.1f}" font-size="11" text-anchor="end">{esc(t)}</text>')
        c.add(f'<rect class="{k}" x="{ml}" y="{y + 7}" width="{bw:.1f}" height="{row_h - 14}" '
              f'data-tip="{esc(label)}||{esc(vfmt(v))}"/>')
        c.add(f'<text class="t1" x="{ml + bw + 8:.1f}" y="{y + row_h / 2 + 4}" font-size="11">{esc(vfmt(v))}</text>')
    c.add(f'<line class="base" x1="{ml}" x2="{ml}" y1="{c.mt}" y2="{c.mt + row_h * len(rows)}"/>')
    if legend:
        x = c.w - c.mr + 60
        for label, k in reversed(legend):
            x -= 6.9 * len(label) + 30
            c.add(f'<rect class="{k}" x="{x}" y="{c.mt - 18}" width="10" height="10"/>'
                  f'<text class="t2" x="{x + 15}" y="{c.mt - 9}" font-size="10.5">{esc(label)}</text>')
    return c.svg(name, title)


def main():
    global NARROW, SUFFIX
    for NARROW, SUFFIX in ((False, ""), (True, ".n")):
        made = charts()
    print("charts:", len(made), "(wide and phone versions)")


def charts():
    made = []
    # 1. tokenizer compression
    tc = F["tokenizer_compression"]
    made.append(line_chart("tokenizer_compression", "Bigger vocabulary, fewer steps per reply",
                           "Average letters per token in FACTO's replies (20,000 replies). I picked 768.",
                           [("letters per token", "s1", [(r["vocab"], r["chars_per_token"]) for r in tc])],
                           "vocabulary size (tokens)", "letters per token", notes=[(768, "chosen: 3.02", "point")],
                           ylim=(2.0, 3.4)))
    # 2. training curves, loss per character (comparable between characters and tokens)
    for m, mt, title in (("v1", "v1t", "the 1M-parameter version (4 layers)"), ("v3", "v3t", "the GPT (8 layers)")):
        ser = []
        for name, cls, label in ((m, "s2", "characters"), (mt, "s1", "BPE tokens")):
            cur = F["curves"][name]
            fl = [p for p in cur if p["phase"] == "float"]
            nf = fl[-1]["step"] + 1
            pts = [(p["step"] if p["phase"] == "float" else nf + p["step"], p["val_per_char"]) for p in cur if p["step"] > 0 or p["phase"] == "qat"]
            ser.append((label, cls, pts))
        made.append(line_chart(f"loss_{m}", f"Validation loss per letter: {title}",
                               "Same chats, same steps. Tokens predict letters better. Dashed line: quantization-aware training begins.",
                               ser, "training step", "nats per letter", notes=[(12000, "QAT")]))
    # 3. final loss
    fpc = F["final_per_char"]
    made.append(hbar_chart("final_loss", "Final loss per letter (lower is better)",
                           "Quantized, same training data and validation chats", [
                               ("characters", fpc["v3"], "s2"), ("BPE tokens", fpc["v3t"], "s1")],
                           vfmt=lambda v: f"{v:.3f}", ml=170, legend=[("characters", "s2"), ("BPE tokens", "s1")]))
    # 4. reply time
    rt = F["reply_time"]
    made.append(hbar_chart("reply_time", "Time to answer “DO YOU LIKE IRON?”",
                           "At normal game speed (60 ticks per second), prompt typed in to reply finished",
                           [("characters", rt["v3 (chars)"], "s2"), ("BPE tokens", rt["v3 (tokens)"], "s1")],
                           vfmt=lambda v: f"{v} s", ml=170))
    # 5. build ladder
    b = [x for x in F["builds"] if x["params"]]
    BN = {"v0": "prototype", "v1 (chars)": "1M · letters", "v3 (chars)": "8.5M · letters", "v1": "1M · tokens", "v3": "8.5M · tokens", "trainer": "trainer"}
    made.append(hbar_chart("ladder_params", "Parameters per build", "Log scale", [(BN.get(x["name"], x["name"]), x["params"]) for x in b], cls="s4", log=True, ml=120))
    made.append(hbar_chart("ladder_entities", "Entities per build", "Combinators, panels, substations and poles",
                           [(BN.get(x["name"], x["name"]), x["entities"]) for x in F["builds"]], ml=120))
    made.append(hbar_chart("ladder_ticks", "Game ticks per step (one token)", "60 ticks = 1 second at normal speed",
                           [(BN.get(x["name"], x["name"]), x["ticks_per_step"]) for x in F["builds"]], ml=120))
    # 6. where the entities and params go
    g = sorted(F["v3_entities_by_part"].items(), key=lambda kv: -kv[1])
    made.append(hbar_chart("v3_entities_by_part", "Where the 100,093 entities go", "Attention memory is the biggest part",
                           [(k, v) for k, v in g], ml=230))
    pp = sorted(F["v3_params_by_part"].items(), key=lambda kv: -kv[1])
    made.append(hbar_chart("v3_params_by_part", "Where the 8,483,616 parameters go", "All int8 except the Q.8 embeddings",
                           [(k, v) for k, v in pp], cls="s4", ml=180))
    # 7. UPS benchmark
    ub = F["ups_bench"]
    made.append(line_chart("ups_bench", "Game speed vs model size", "Busy neurons (each = constant + each×each combinator), M5 MacBook. 60 UPS = real time.",
                           [("D = 128 inputs", "s1", ub["D=128"]), ("D = 512 inputs", "s2", ub["D=512"])],
                           "neurons", "updates per second (log)", ylog=True, xlog=True, ylim=(60, 2000)))
    # 8. dataset
    ds = F["dataset"]
    made.append(hbar_chart("dataset_turns", f"{ds['dialogues']:,} synthetic chats, {ds['chars'] / 1e6:.1f}M characters of text",
                           "Dialogues by number of user/bot turns",
                           [(f"{k} turn{'s' if int(k) > 1 else ''}", v) for k, v in sorted(ds["by_turns"].items())], ml=120))
    # 9. trainer
    tcur = F["trainer_curve"]
    made.append(line_chart("trainer_accuracy", "In-game trainer: letter accuracy",
                           "Integer reference, which the game matches exactly. Learns in ~4,000 steps, then collapses between steps 9,000 and 9,250.",
                           [("accuracy", "s3", [(p["step"], p["char_acc"] * 100) for p in tcur])],
                           "SGD step", "% letters predicted correctly", ylim=(0, 80), notes=[(9250, "weights blow up", "point")],
                           yfmt=lambda v: f"{v:.0f}"))
    made.append(line_chart("trainer_weights", "In-game trainer: largest weight",
                           "Fixed learning rate, no clipping: weights stay near 36K, then jump to 38M by step 9,250",
                           [("max |weight|", "s4", [(p["step"], max(p["max_abs_weight"], 1)) for p in tcur])],
                           "SGD step", "largest |weight| (log)", ylog=True, ylim=(1e4, 1e9)))
    return made


if __name__ == "__main__":
    main()
