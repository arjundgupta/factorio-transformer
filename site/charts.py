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

# The diagrams' language: one serif, blue for the subject, ember for its counterpart, grey for the rest; no boxes and no
# arrows (a note is a ringed point and a word beside it). The page's own CSS restyles the inline copies the same way and
# adds the drawing-in when a chart scrolls into view.
SERIES = {"s1": "#2456a4", "s2": "#c2501d", "s3": "#2456a4", "s4": "#c2501d", "s5": "#8a8a8a", "s6": "#8a8a8a"}
STYLE = """
<style>
 .bg{fill:#ffffff} .t1{fill:#141414} .t2{fill:#4a4a4a} .mu{fill:#6b6b6b}
 .grid{stroke:#efefef;stroke-width:1} .base{stroke:#c4c4c4;stroke-width:1}
 .s1{fill:#2456a4;stroke:#2456a4} .s2{fill:#c2501d;stroke:#c2501d} .s3{fill:#2456a4;stroke:#2456a4}
 .s4{fill:#c2501d;stroke:#c2501d} .s5{fill:#8a8a8a;stroke:#8a8a8a} .s6{fill:#8a8a8a;stroke:#8a8a8a}
 .ln{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round} .lg{stroke-width:2;stroke-linecap:round} .ring{stroke:#ffffff;stroke-width:1.5}
 .note{stroke:#c4c4c4;stroke-width:1;fill:none} .hl{fill:#ffffff;stroke:#2456a4;stroke-width:2} .nt{fill:#2456a4}
 text{font-family:"FG Palatino","Palatino","Palatino Linotype","Book Antiqua","P052","URW Palladio L",Georgia,"Times New Roman",serif;font-variant-numeric:tabular-nums}
 .ax{letter-spacing:.08em}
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
            self.parts += [f'<text class="t2 ttl" x="0" y="{y0 + 18 * i}" font-size="13">{esc(t)}</text>' for i, t in enumerate(sl)]
        else:
            self.parts = [f'<rect class="bg" width="{w}" height="{h}"/>',
                          f'<text class="t1 ttl" x="0" y="26" font-size="19">{esc(title)}</text>']
            if sub:
                self.parts.append(f'<text class="t2 ttl" x="0" y="48" font-size="13.5">{esc(sub)}</text>')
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
        c.add(f'<text class="mu" x="{c.ml - 9}" y="{py(t) + 4:.1f}" font-size="12" text-anchor="end">{esc(yfmt(t))}</text>')
    xt = [x for x in sorted(set(xs))] if xlog else nice_ticks(x0, x1, 4 if NARROW else 6)
    if NARROW and xlog and len(xt) > 5:
        xt = xt[::2]
    for t in xt:
        c.add(f'<text class="mu" x="{px(t):.1f}" y="{c.mt + c.ph + 19}" font-size="12" text-anchor="middle">{esc(xfmt(t))}</text>')
    c.add(f'<line class="base" x1="{c.ml}" x2="{c.ml + c.pw}" y1="{c.mt + c.ph}" y2="{c.mt + c.ph}"/>')
    c.add(f'<text class="mu ax" x="{c.ml + c.pw}" y="{c.h - 8}" font-size="12" text-anchor="end">{esc(xlab.upper())}</text>')
    c.add(f'<text class="mu ax" x="{c.ml}" y="{c.mt - 12}" font-size="12">{esc(ylab.upper())}</text>')
    marks = []   # the ringed points and their words, drawn over the lines
    for note in notes:
        xv, text = note[0], note[1]
        mode = note[2] if len(note) > 2 else "line"
        if mode == "line":   # a moment on the x axis: a dashed hairline with its name at the top
            c.add(f'<line class="note" stroke-dasharray="2 3" x1="{px(xv):.1f}" x2="{px(xv):.1f}" y1="{c.mt + 20}" y2="{c.mt + c.ph}"/>')
            c.add(f'<text class="mu ax" x="{px(xv):.1f}" y="{c.mt + 12}" font-size="10.5" text-anchor="middle">{esc(text.upper())}</text>')
            continue
        # one point of the first series: a ring on it and the word beside it, on the side the line does not go
        pts0 = series[0][2]
        i0 = min(range(len(pts0)), key=lambda q: abs(pts0[q][0] - xv))
        X, Yp = px(pts0[i0][0]), py(pts0[i0][1])
        rising = i0 + 1 < len(pts0) and py(pts0[i0 + 1][1]) < Yp - 4
        tx, anchor = (X - 11, "end") if rising or X + 12 + 6.2 * len(text) > c.w - c.mr else (X + 12, "start")
        marks.append(f'<circle class="hl" cx="{X:.1f}" cy="{Yp:.1f}" r="5"/>'
                     f'<text class="nt" x="{tx:.1f}" y="{Yp - 13:.1f}" font-size="13.5" text-anchor="{anchor}">{esc(text)}</text>')
    for k, (label, cls, pts) in enumerate(series):
        d = " ".join(f"{'M' if i == 0 else 'L'}{px(x):.1f},{py(y):.1f}" for i, (x, y) in enumerate(pts))
        if len(series) == 1:   # a lone series stands on a soft fill of its own colour
            gid = f"g-{name}{'-n' if NARROW else ''}"
            c.add(f'<defs><linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{SERIES[cls]}" stop-opacity=".2"/>'
                  f'<stop offset="1" stop-color="{SERIES[cls]}" stop-opacity="0"/></linearGradient></defs>'
                  f'<path class="area" fill="url(#{gid})" d="{d} L{px(pts[-1][0]):.1f},{c.mt + c.ph} L{px(pts[0][0]):.1f},{c.mt + c.ph} Z"/>')
        c.add(f'<path class="ln {cls}" pathLength="1" d="{d}"/>')
        dense = len(pts) > 40
        for i, (x, y) in enumerate(pts):
            vis = f'class="{cls} ring pt" r="3.5" style="--i:{i}"' if not dense else 'fill="transparent" r="5"'
            c.add(f'<circle {vis} cx="{px(x):.1f}" cy="{py(y):.1f}" '
                  f'data-tip="{esc(label)}|{esc(xlab)} {esc(xfmt(x))}|{esc(yfmt(y))}"/>')
    for m in marks:
        c.add(m)
    if legend and len(series) > 1:
        x = c.w - c.mr
        for label, cls, _ in reversed(series):
            tw = 6.4 * len(label) + 34
            x -= tw
            c.add(f'<line class="{cls} lg" x1="{x}" x2="{x + 16}" y1="{c.mt - 30}" y2="{c.mt - 30}"/>'
                  f'<text class="t2" x="{x + 22}" y="{c.mt - 26}" font-size="12.5">{esc(label)}</text>')
    return c.svg(name, title)


def ups_chart(name, ub, answering, gpt):
    """Game speed against signal-multiplies per tick: the test blocks (neurons x inputs, all changing every tick) on one
    ~1.5 ns line, normal speed (60), and the GPT twice: what that rate allows, and what the save measures."""
    c = Chart("Game speed vs multiplies per tick", "Test blocks whose inputs change every tick, M5 MacBook. About 1.5 ns per multiply.", mt=96)
    x0, x1, y0, y1 = 2e5, 1.2e7, 30, 2000
    lx = lambda v: math.log10(v)
    px = lambda v: c.ml + (lx(v) - lx(x0)) / (lx(x1) - lx(x0)) * c.pw
    py = lambda v: c.mt + c.ph - (lx(v) - lx(y0)) / (lx(y1) - lx(y0)) * c.ph
    for t in (30, 60, 100, 300, 1000):
        c.add(f'<line class="grid" x1="{c.ml}" x2="{c.ml + c.pw}" y1="{py(t):.1f}" y2="{py(t):.1f}"/>')
        c.add(f'<text class="mu" x="{c.ml - 9}" y="{py(t) + 4:.1f}" font-size="12" text-anchor="end">{t:,}</text>')
    for t, lab in ((3e5, "300K"), (1e6, "1M"), (3e6, "3M"), (1e7, "10M")):
        c.add(f'<text class="mu" x="{px(t):.1f}" y="{c.mt + c.ph + 19}" font-size="12" text-anchor="middle">{lab}</text>')
    c.add(f'<line class="base" x1="{c.ml}" x2="{c.ml + c.pw}" y1="{c.mt + c.ph}" y2="{c.mt + c.ph}"/>')
    c.add(f'<text class="mu ax" x="{c.ml + c.pw}" y="{c.h - 8}" font-size="12" text-anchor="end">SIGNAL-MULTIPLIES PER TICK (LOG)</text>')
    c.add(f'<text class="mu ax" x="{c.ml}" y="{c.mt - 12}" font-size="12">UPDATES PER SECOND (LOG)</text>')
    c.add(f'<line x1="{c.ml}" x2="{c.ml + c.pw}" y1="{py(60):.1f}" y2="{py(60):.1f}" stroke="#141414" stroke-width="1.2" stroke-dasharray="5 4"/>')
    c.add(f'<text class="t2" x="{c.ml + 8}" y="{py(60) - 7:.1f}" font-size="12.5">60 = normal game speed</text>')
    k = 1 / 1.5e-9
    c.add(f'<line x1="{px(k / y1):.1f}" y1="{py(y1):.1f}" x2="{px(1.15e7):.1f}" y2="{py(k / 1.15e7):.1f}" stroke="#8a8a8a" stroke-width="1" stroke-dasharray="1 3"/>')
    series = (("D = 128 inputs", 128, SERIES["s1"]), ("D = 512 inputs", 512, SERIES["s2"]))
    for lab, D, col in series:
        for n, u in ub[f"D={D}"]:
            c.add(f'<circle cx="{px(n * D):.1f}" cy="{py(u):.1f}" r="4" fill="{col}" '
                  f'data-tip="{esc(lab)}|{fmt(n)} neurons, {fmt(n * D)} multiplies|{fmt(u)} UPS"/>')
    X, lo, hi = px(gpt), min(answering), max(answering)
    c.add(f'<line x1="{X:.1f}" x2="{X:.1f}" y1="{py(hi):.1f}" y2="{py(lo):.1f}" stroke="#2e7d3c" stroke-width="9" stroke-linecap="round" '
          f'data-tip="The GPT, measured|{fmt(gpt)} multiplies|{lo:.0f} to {hi:.0f} UPS"/>')
    c.add(f'<text x="{X - 12:.1f}" y="{py((lo * hi) ** .5) + 4:.1f}" font-size="13" text-anchor="end" fill="#2e7d3c">The GPT, measured: {lo:.0f}–{hi:.0f}</text>')
    full = k / gpt
    c.add(f'<circle cx="{X:.1f}" cy="{py(full):.1f}" r="5" fill="#fff" stroke="#141414" stroke-width="1.6" '
          f'data-tip="The GPT, if every input changed|{fmt(gpt)} multiplies|{full:.0f} UPS"/>')
    c.add(f'<text x="{X - 12:.1f}" y="{py(full) + 4:.1f}" font-size="13" text-anchor="end" fill="#141414">The GPT if every input changed: {full:.0f}</text>')
    x = c.w - c.mr
    for lab, _, col in reversed(series):
        x -= 6.4 * len(lab) + 34
        c.add(f'<circle cx="{x + 8}" cy="{c.mt - 30}" r="4" fill="{col}"/><text class="t2" x="{x + 18}" y="{c.mt - 26}" font-size="12.5">{esc(lab)}</text>')
    return c.svg(name, "Game speed vs signal-multiplies per tick, with the GPT marked")


def vocab_chart(name, title, sub, pts, chosen, room, wire):
    """Letters per token against vocabulary size, on the whole wire: the sizes past what is left after the position
    signals (room) are shaded, each point carries its value, and the chosen size is ringed."""
    c = Chart(title, sub, 760, 360, mt=88, mb=44)
    y0, y1 = 2.0, 3.4
    px = lambda v: c.ml + v / wire * c.pw
    py = lambda v: c.mt + c.ph - (v - y0) / (y1 - y0) * c.ph
    # no room on the wire past `room` (the position signals take the rest)
    c.add(f'<rect x="{px(room):.1f}" y="{c.mt}" width="{px(wire) - px(room):.1f}" height="{c.ph}" fill="#f3f3f3"/>')
    c.add(f'<line class="note" x1="{px(room):.1f}" x2="{px(room):.1f}" y1="{c.mt}" y2="{c.mt + c.ph}"/>')
    lab = ["no room", "on the", "wire"] if NARROW else ["no room on", "the wire"]
    for i, t in enumerate(lab):
        c.add(f'<text class="mu ax" x="{(px(room) + px(wire)) / 2:.1f}" y="{c.mt + c.ph - 15 * len(lab) + 15 * i}" font-size="{9.5 if NARROW else 10.5}" text-anchor="middle">{esc(t.upper())}</text>')
    for t in (2.0, 2.5, 3.0):
        c.add(f'<line class="grid" x1="{c.ml}" x2="{c.ml + c.pw}" y1="{py(t):.1f}" y2="{py(t):.1f}"/>')
        c.add(f'<text class="mu" x="{c.ml - 9}" y="{py(t) + 4:.1f}" font-size="12" text-anchor="end">{t:g}</text>')
    for t in (0, 256, 512, 768, room, wire):
        if NARROW and t in (0, 256):
            continue
        c.add(f'<text class="mu" x="{px(t):.1f}" y="{c.mt + c.ph + 19}" font-size="12" text-anchor="middle">{fmt(t)}</text>')
    c.add(f'<line class="base" x1="{c.ml}" x2="{c.ml + c.pw}" y1="{c.mt + c.ph}" y2="{c.mt + c.ph}"/>')
    c.add(f'<text class="mu ax" x="{c.ml + c.pw}" y="{c.h - 6}" font-size="12" text-anchor="end">VOCABULARY SIZE (TOKENS)</text>')
    c.add(f'<text class="mu ax" x="{c.ml}" y="{c.mt - 14}" font-size="12">LETTERS PER TOKEN</text>')
    d = " ".join(f"{'M' if i == 0 else 'L'}{px(x):.1f},{py(y):.1f}" for i, (x, y) in enumerate(pts))
    c.add(f'<path class="ln s1" pathLength="1" d="{d}"/>')
    for i, (x, y) in enumerate(pts):
        on, out = x == chosen, x > room   # (out: a size that does not fit, in grey)
        c.add(f'<circle class="{"hl" if on else "s1 ring pt"}" r="{5.5 if on else 3.5}" style="--i:{i}{';fill:#9a9a9a' if out else ''}" cx="{px(x):.1f}" cy="{py(y):.1f}" '
              f'data-tip="letters per token|{fmt(x)} tokens|{y:.2f}"/>')
        lx, ly, anc = (px(x) - 10, py(y) + 4, "end") if i == 0 else (px(x), py(y) - 13, "middle")   # (the first sits left of its point, clear of the line)
        c.add(f'<text class="{"nt" if on else "mu" if out else "t2"}" x="{lx:.1f}" y="{ly:.1f}" font-size="{14 if on else 12.5}" '
              f'text-anchor="{anc}"{" font-weight=\"600\"" if on else ""}>{y:.2f}</text>')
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
            c.add(f'<text class="t2" x="{ml - 12}" y="{ty:.1f}" font-size="13" text-anchor="end">{esc(t)}</text>')
        c.add(f'<rect class="{k}" x="{ml}" y="{y + 6}" width="{bw:.1f}" height="{row_h - 12}" rx="2" style="--i:{i}" '
              f'data-tip="{esc(label)}||{esc(vfmt(v))}"/>')
        c.add(f'<text class="t1 val" x="{ml + bw + 8:.1f}" y="{y + row_h / 2 + 4.5}" font-size="13" style="--i:{i}">{esc(vfmt(v))}</text>')
    c.add(f'<line class="base" x1="{ml}" x2="{ml}" y1="{c.mt}" y2="{c.mt + row_h * len(rows)}"/>')
    if legend:
        x = c.w - c.mr + 60
        for label, k in reversed(legend):
            x -= 6.4 * len(label) + 34
            c.add(f'<rect class="{k} lgb" x="{x}" y="{c.mt - 19}" width="10" height="10" rx="2"/>'
                  f'<text class="t2" x="{x + 16}" y="{c.mt - 9.5}" font-size="12.5">{esc(label)}</text>')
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
    made.append(vocab_chart("tokenizer_compression", "Bigger vocabulary, fewer steps per reply",
                            "Average letters per token in FACTO's replies (20,000 replies). I picked 768.",
                            [(r["vocab"], r["chars_per_token"]) for r in tc], 768, 1210 - 256, 1210))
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
    made.append(ups_chart("ups_bench", ub, F["ups_v3"]["answering"], 8_483_616))   # (the GPT: one multiply per weight per tick, if every input changed)
    # 8. dataset
    ds = F["dataset"]
    made.append(hbar_chart("dataset_turns", f"{ds['dialogues']:,} dialogues, {ds['chars'] / 1e6:.1f}M characters",
                           "Dialogues by number of user/bot turns",
                           [(f"{k} turn{'s' if int(k) > 1 else ''}", v) for k, v in sorted(ds["by_turns"].items())], ml=120))
    # 9. trainer
    tcur = F["trainer_curve"]
    made.append(line_chart("trainer_accuracy", "In-game trainer: letter accuracy",
                           "From a Python simulation of the same integer math, which the game matches exactly. Learns in ~4,000 steps, then collapses between steps 9,000 and 9,250.",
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
