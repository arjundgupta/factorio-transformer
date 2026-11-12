"""Static SVG charts for the write-up, from site/data/facts.json (real data only).

Each chart is one self-contained SVG (dark by default, light under prefers-color-scheme: light). Marks carry
data-tip attributes, so the HTML page can add hover tooltips; in Markdown they render as plain images.
Palette: the validated reference categorical palette (slot 1 blue = BPE tokens, slot 2 orange = characters).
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

STYLE = """
<style>
 .bg{fill:#1a1a19} .t1{fill:#f0efec} .t2{fill:#c3c2b7} .mu{fill:#898781}
 .grid{stroke:#2c2c2a;stroke-width:1} .base{stroke:#383835;stroke-width:1}
 .s1{fill:#3987e5;stroke:#3987e5} .s2{fill:#d95926;stroke:#d95926} .s3{fill:#199e70;stroke:#199e70} .s4{fill:#c98500;stroke:#c98500}
 .ln{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round} .ring{stroke:#1a1a19;stroke-width:2}
 .note{stroke:#898781;stroke-width:1;stroke-dasharray:3 3}
 text{font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
 @media (prefers-color-scheme: light){
  .bg{fill:#fcfcfb} .t1{fill:#0b0b0b} .t2{fill:#52514e} .grid{stroke:#e1e0d9} .base{stroke:#c3c2b7} .ring{stroke:#fcfcfb}
  .s1{fill:#2a78d6;stroke:#2a78d6} .s2{fill:#eb6834;stroke:#eb6834} .s3{fill:#1baf7a;stroke:#1baf7a} .s4{fill:#eda100;stroke:#eda100}
 }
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
    def __init__(self, title, sub="", w=760, h=380, ml=64, mr=24, mt=64, mb=48):
        self.w, self.h, self.ml, self.mr, self.mt, self.mb = w, h, ml, mr, mt, mb
        self.parts = [f'<rect class="bg" width="{w}" height="{h}" rx="10"/>',
                      f'<text class="t1" x="20" y="28" font-size="16" font-weight="600">{esc(title)}</text>']
        if sub:
            self.parts.append(f'<text class="t2" x="20" y="48" font-size="12.5">{esc(sub)}</text>')
        self.pw, self.ph = w - ml - mr, h - mt - mb

    def add(self, s):
        self.parts.append(s)

    def svg(self, name, label):
        body = "\n".join(self.parts)
        s = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" role="img" '
             f'aria-label="{esc(label)}" class="fgchart">{STYLE}\n{body}\n</svg>')
        (OUT / f"{name}.svg").write_text(s)
        return s


def line_chart(name, title, sub, series, xlab, ylab, ylog=False, xlog=False, notes=(), ylim=None, xfmt=fmt, yfmt=fmt,
               w=760, h=380, legend=True):
    """series: [(label, cls, [(x, y), ...])]."""
    c = Chart(title, sub, w, h, mt=84)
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
        c.add(f'<text class="mu" x="{c.ml - 8}" y="{py(t) + 4:.1f}" font-size="11" text-anchor="end">{esc(yfmt(t))}</text>')
    xt = [x for x in sorted(set(xs))] if xlog else nice_ticks(x0, x1, 6)
    for t in xt:
        c.add(f'<text class="mu" x="{px(t):.1f}" y="{c.mt + c.ph + 18}" font-size="11" text-anchor="middle">{esc(xfmt(t))}</text>')
    c.add(f'<line class="base" x1="{c.ml}" x2="{c.ml + c.pw}" y1="{c.mt + c.ph}" y2="{c.mt + c.ph}"/>')
    c.add(f'<text class="mu" x="{c.ml + c.pw}" y="{c.h - 10}" font-size="11" text-anchor="end">{esc(xlab)}</text>')
    c.add(f'<text class="mu" x="{c.ml}" y="{c.mt - 10}" font-size="11">{esc(ylab)}</text>')
    for xv, text in notes:
        c.add(f'<line class="note" x1="{px(xv):.1f}" x2="{px(xv):.1f}" y1="{c.mt}" y2="{c.mt + c.ph}"/>')
        c.add(f'<text class="t2" x="{px(xv) + 6:.1f}" y="{c.mt + 14}" font-size="11">{esc(text)}</text>')
    for label, cls, pts in series:
        d = " ".join(f"{'M' if i == 0 else 'L'}{px(x):.1f},{py(y):.1f}" for i, (x, y) in enumerate(pts))
        c.add(f'<path class="ln {cls}" d="{d}"/>')
        dense = len(pts) > 40
        for x, y in pts:
            vis = f'class="{cls} ring" r="4"' if not dense else 'fill="transparent" r="5"'
            c.add(f'<circle {vis} cx="{px(x):.1f}" cy="{py(y):.1f}" '
                  f'data-tip="{esc(label)}|{esc(xlab)} {esc(xfmt(x))}|{esc(yfmt(y))}"/>')
    if legend and len(series) > 1:
        x = c.w - c.mr
        for label, cls, _ in reversed(series):
            tw = 7 * len(label) + 26
            x -= tw
            c.add(f'<line class="{cls} ln" x1="{x}" x2="{x + 14}" y1="24" y2="24"/>'
                  f'<text class="t2" x="{x + 19}" y="28" font-size="12">{esc(label)}</text>')
    return c.svg(name, title)


def hbar_chart(name, title, sub, rows, cls="s1", vfmt=fmt, w=760, row_h=30, ml=230, log=False, legend=None):
    """rows: [(label, value, cls_or_None)]."""
    h = 70 + row_h * len(rows) + 28
    c = Chart(title, sub, w, h, ml=ml, mr=80, mt=70, mb=28)
    vmax = max(v for _, v, *_ in rows)
    tf = (lambda v: math.log10(max(v, 1))) if log else (lambda v: v)
    vmin = 0 if not log else math.floor(math.log10(min(v for _, v, *_ in rows)))
    sx = lambda v: (tf(v) - vmin) / (tf(vmax) - vmin) * c.pw
    for i, row in enumerate(rows):
        label, v = row[0], row[1]
        k = row[2] if len(row) > 2 and row[2] else cls
        y = c.mt + i * row_h
        bw = max(sx(v), 2)
        c.add(f'<text class="t2" x="{ml - 10}" y="{y + row_h / 2 + 4}" font-size="12.5" text-anchor="end">{esc(label)}</text>')
        c.add(f'<rect class="{k}" x="{ml}" y="{y + 4}" width="{bw:.1f}" height="{row_h - 8}" rx="4" '
              f'data-tip="{esc(label)}||{esc(vfmt(v))}"/>')
        c.add(f'<text class="t1" x="{ml + bw + 8:.1f}" y="{y + row_h / 2 + 4}" font-size="12">{esc(vfmt(v))}</text>')
    c.add(f'<line class="base" x1="{ml}" x2="{ml}" y1="{c.mt}" y2="{c.mt + row_h * len(rows)}"/>')
    if legend:
        x = c.w - c.mr + 60
        for label, k in reversed(legend):
            x -= 8 * len(label) + 30
            c.add(f'<rect class="{k}" x="{x}" y="17" width="12" height="12" rx="3"/>'
                  f'<text class="t2" x="{x + 17}" y="28" font-size="12">{esc(label)}</text>')
    return c.svg(name, title)


def main():
    made = []
    # 1. tokenizer compression
    tc = F["tokenizer_compression"]
    made.append(line_chart("tokenizer_compression", "Bigger vocabulary, fewer steps per reply",
                           "Average letters per token in FACTO's replies (20,000 replies). We picked 768.",
                           [("letters per token", "s1", [(r["vocab"], r["chars_per_token"]) for r in tc])],
                           "vocabulary size (tokens)", "letters per token", notes=[(768, "chosen: 3.02")],
                           ylim=(2.0, 3.4)))
    # 2. training curves, loss per character (comparable between characters and tokens)
    for m, mt, title in (("v1", "v1t", "v1 (4 layers)"), ("v3", "v3t", "v3 (8 layers)")):
        ser = []
        for name, cls, label in ((m, "s2", "characters"), (mt, "s1", "BPE tokens")):
            cur = F["curves"][name]
            fl = [p for p in cur if p["phase"] == "float"]
            nf = fl[-1]["step"] + 1
            pts = [(p["step"] if p["phase"] == "float" else nf + p["step"], p["val_per_char"]) for p in cur if p["step"] > 0 or p["phase"] == "qat"]
            ser.append((label, cls, pts))
        made.append(line_chart(f"loss_{m}", f"Validation loss per letter: {title}",
                               "Same chats, same steps. Tokens predict letters better. Dashed line: quantization-aware fine-tuning begins.",
                               ser, "training step", "nats per letter", notes=[(12000, "QAT")]))
    # 3. final loss
    fpc = F["final_per_char"]
    made.append(hbar_chart("final_loss", "Final loss per letter (lower is better)",
                           "Quantized models, same 2,000 validation chats", [
                               ("v1 · characters", fpc["v1"], "s2"), ("v1 · BPE tokens", fpc["v1t"], "s1"),
                               ("v3 · characters", fpc["v3"], "s2"), ("v3 · BPE tokens", fpc["v3t"], "s1")],
                           vfmt=lambda v: f"{v:.3f}", ml=170, legend=[("characters", "s2"), ("BPE tokens", "s1")]))
    # 4. reply time
    rt = F["reply_time"]
    made.append(hbar_chart("reply_time", "Time to answer “DO YOU LIKE IRON?”",
                           "v3 at normal game speed (60 ticks per second), prompt typed in to reply finished",
                           [("v3 · characters", rt["v3 (chars)"], "s2"), ("v3 · BPE tokens", rt["v3 (tokens)"], "s1")],
                           vfmt=lambda v: f"{v} s", ml=170))
    # 5. build ladder
    b = [x for x in F["builds"] if x["params"]]
    made.append(hbar_chart("ladder_params", "Parameters per build", "Log scale", [(x["name"], x["params"]) for x in b], log=True, ml=120))
    made.append(hbar_chart("ladder_entities", "Entities per build", "Combinators, panels, substations and poles",
                           [(x["name"], x["entities"]) for x in F["builds"]], ml=120))
    made.append(hbar_chart("ladder_ticks", "Game ticks per step (one token)", "60 ticks = 1 second at normal speed",
                           [(x["name"], x["ticks_per_step"]) for x in F["builds"]], ml=120))
    # 6. where the entities and params go
    g = sorted(F["v3_entities_by_part"].items(), key=lambda kv: -kv[1])
    made.append(hbar_chart("v3_entities_by_part", "Where v3's 100,093 entities go", "Attention memory is the biggest part",
                           [(k, v) for k, v in g], ml=230))
    pp = sorted(F["v3_params_by_part"].items(), key=lambda kv: -kv[1])
    made.append(hbar_chart("v3_params_by_part", "Where v3's 8,483,616 parameters go", "All int8 except the Q.8 embeddings",
                           [(k, v) for k, v in pp], ml=180))
    # 7. UPS benchmark
    ub = F["ups_bench"]
    made.append(line_chart("ups_bench", "Game speed vs model size", "Busy neurons (each = constant + each×each combinator), M5 MacBook. 60 UPS = real time.",
                           [("D = 128 inputs", "s3", ub["D=128"]), ("D = 512 inputs", "s4", ub["D=512"])],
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
                           [("accuracy", "s1", [(p["step"], p["char_acc"] * 100) for p in tcur])],
                           "SGD step", "% letters predicted correctly", ylim=(0, 80), notes=[(9125, "weights blow up")],
                           yfmt=lambda v: f"{v:.0f}"))
    made.append(line_chart("trainer_weights", "In-game trainer: largest weight",
                           "Fixed learning rate, no clipping: weights stay near 35K, then jump to 38M by step 9,250",
                           [("max |weight|", "s2", [(p["step"], max(p["max_abs_weight"], 1)) for p in tcur])],
                           "SGD step", "largest |weight| (log)", ylog=True, ylim=(1e4, 1e9)))
    print("charts:", len(made))


if __name__ == "__main__":
    main()
