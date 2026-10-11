"""Edit mode: serves site/ and saves text edited on the page back into the source files.

  .venv/bin/python site/edit_server.py 8766   then open http://127.0.0.1:8766/   (add ?calm for no motion)

edit.html is the front page built with FG_EDIT=1 (build_inline.py): every piece of text carries the file it comes
from and its exact source, and there is no motion. Each edit is one replacement in one of the files below (the old text
must be found exactly once; in a .py file, inside exactly one string literal), or one field of data/annotations.json.
After each save every page is rebuilt: edit.html, scroll.html, single.html and index.html (the front page, build_side.py).
"""
from __future__ import annotations

import ast
import io
import json
import os
import re
import subprocess
import sys
import threading
import tokenize
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SITE = Path(__file__).resolve().parent
REPO = SITE.parent
PY = REPO / ".venv" / "bin" / "python"
FILES = {"factoriogpt.md", "build_site.py", "build_html.py", "build_inline.py", "build_side.py", "charts.py"} | {
    f"app/scroll/scenes/{p.name}" for p in (SITE / "app" / "scroll" / "scenes").glob("*.mjs")}

CHANGED = set()
LOCK = threading.Lock()    # one edit at a time
BUILD = threading.Lock()   # one rebuild at a time (an edit doesn't wait for it)


def run(script, edit=False):
    env = dict(os.environ, FG_EDIT="1") if edit else {k: v for k, v in os.environ.items() if k != "FG_EDIT"}
    r = subprocess.run([str(PY), str(SITE / script)], cwd=REPO, env=env, capture_output=True, text=True)
    return f"{script}: {(r.stdout + r.stderr)[-1500:]}" if r.returncode else None


def rebuild():
    """Every page again. The edit page first, unless the change feeds the data it reads (labels, place names, charts),
    which build_site.py writes."""
    with BUILD:
        changed = set(CHANGED); CHANGED.clear()
        steps = [("build_side.py", True), ("build_site.py", False), ("build_inline.py", False), ("build_side.py", False)]
        if changed & {"build_site.py", "data/annotations.json", "charts.py"}:
            steps = steps[1:] + steps[:1]
        if "charts.py" in changed:
            steps.insert(0, ("charts.py", False))
        for script, edit in steps:
            err = run(script, edit)
            if err:
                return err
        return None


def compiles(src, name):
    try:
        compile(src, name, "exec")
        return True
    except SyntaxError:
        return False


def emit(tok, old_val, new_val):
    """A string literal token with its value changed, keeping its prefix, quotes and other escapes where it can."""
    pre, q = re.match(r"([rRbBuU]*)('''|\"\"\"|'|\")", tok).groups()
    raw = "r" in pre.lower()
    esc = (lambda t: t) if raw else (lambda t: t.replace("\\", "\\\\").replace(q[0], "\\" + q[0]) if len(q) == 1 else t.replace("\\", "\\\\"))
    want = ast.literal_eval(tok).replace(old_val, new_val)
    for a, b in ((old_val, esc(new_val)), (esc(old_val), esc(new_val))):
        if a in tok[len(pre) + len(q):-len(q)]:
            t = tok[:len(pre) + len(q)] + tok[len(pre) + len(q):-len(q)].replace(a, b) + tok[-len(q):]
            try:
                if ast.literal_eval(t) == want:
                    return t
            except Exception:
                pass
    if raw:
        return None
    body = want.replace("\\", "\\\\").replace(q[0], "\\" + q[0])
    return pre + q + (body.replace("\n", "\\n") if len(q) == 1 else body) + q


def pyreplace(name, s, old, new, ctx=None):
    """old -> new in a Python file: as plain text if it is there once, otherwise inside the one string literal whose
    value is old (or, failing that, the one that contains it). ctx: what must come just before the literal, e.g. h=."""
    if not ctx and s.count(old) == 1:
        t = s.replace(old, new)
        if compiles(t, name):
            return t, None
    lits = []
    for tk in tokenize.generate_tokens(io.StringIO(s).readline):
        if tk.type == tokenize.STRING:
            try:
                v = ast.literal_eval(tk.string)
            except Exception:
                continue
            if isinstance(v, str) and (not ctx or tk.line[:tk.start[1]].endswith(ctx)):
                lits.append((tk, v))
    hits = [x for x in lits if x[1] == old]
    if not hits:
        hits = [x for x in lits if old in x[1]]
        if sum(v.count(old) for _, v in hits) != 1:
            hits = hits * 2
    if len(hits) != 1:
        return None, f"the original text is {'not in' if not hits else 'in several places in'} {name}; edit the file directly"
    tk, v = hits[0]
    lit = emit(tk.string, old, new)
    if lit is None:
        return None, f"can't write that into a raw string in {name}; edit the file directly"
    lines = s.splitlines(keepends=True)
    off = lambda rc: sum(len(x) for x in lines[:rc[0] - 1]) + rc[1]
    t = s[:off(tk.start)] + lit + s[off(tk.end):]
    if not compiles(t, name):
        return None, f"that edit would break {name}; edit the file directly"
    return t, None


def replace(file, old, new, ctx=None):
    if file not in FILES:
        return f"not an editable file: {file}"
    p = SITE / file
    s = p.read_text()
    if file.endswith(".py"):
        t, err = pyreplace(file, s, old, new, ctx)
        if err:
            return err
    else:
        n = s.count(old)
        if n != 1:
            return f"the original text is {'not in' if n == 0 else f'in {n} places in'} {file}; edit the file directly"
        t = s.replace(old, new)
    p.write_text(t)
    CHANGED.add(file)
    return None


def quoted(files, old, new):
    """A string literal (', " or `) in one of the files, e.g. a label drawn in a figure."""
    hits = []
    for f in files:
        if f not in FILES:
            continue
        s = (SITE / f).read_text()
        for q in ("'", '"', "`"):
            k = s.count(q + old + q)
            if k:
                hits.append((f, q, k))
    if sum(k for *_, k in hits) != 1:
        return f"found {sum(k for *_, k in hits)} copies of “{old}” in {', '.join(files)}; edit the file directly"
    f, q, _ = hits[0]
    if f.endswith(".py"):
        return replace(f, old, new)
    if q in new:
        return f"the new text can't contain {q}"
    return replace(f, q + old + q, q + new + q)


def annotation(shot, i, field, value):
    p = SITE / "data" / "annotations.json"
    d = json.loads(p.read_text())
    try:
        d[shot][i][field] = value
    except (KeyError, IndexError) as e:
        return f"no such label: {e}"
    p.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n")
    CHANGED.add("data/annotations.json")
    return None


def strings(file):
    """The plain string literals a figure draws (text, chip and combinator labels), for the figure's text box."""
    if file not in FILES:
        return []
    s = (SITE / file).read_text()
    out = []
    for m in re.finditer(r"\b[A-Za-z_]\w*\(\s*g\s*,\s*(?:'([^'\\$]+)'|\"([^\"\\$]+)\")", s):   # any draw call: T(g, '…'), chip(g, '…')
        t = m.group(1) or m.group(2)
        if t not in out and re.search(r"[A-Za-z]", t):
            out.append(t)
    return out


_t = None


def rebuild_later():
    """Text edited in place: the page already shows it, so rebuild quietly a moment after the last edit."""
    global _t
    if _t:
        _t.cancel()
    _t = threading.Timer(1.5, rebuild)
    _t.start()


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(SITE), **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html"):   # the front page, with edit mode (edit.html); the file index.html stays clean
            b = (SITE / "edit.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            return self.wfile.write(b)
        if self.path.startswith("/edit/strings?"):
            f = self.path.split("file=", 1)[1]
            return self._json({"strings": strings(f)})
        return super().do_GET()

    def do_POST(self):
        if self.path != "/edit/save":
            return self._json({"error": "unknown"}, 404)
        r = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        k = r.get("kind")
        with LOCK:
            if k == "replace":
                err = replace(r["file"], r["old"], r["new"], r.get("ctx"))
            elif k == "quoted":
                err = quoted(r["files"], r["old"], r["new"])
            elif k == "ann":
                err = annotation(r["shot"], int(r["i"]), r["field"], r["value"])
            else:
                err = "unknown edit"
        if not err:
            if r.get("later"):
                rebuild_later()
            else:
                err = rebuild()
        self._json({"ok": not err, "error": err})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    err = rebuild()
    if err:
        print(err)
    print(f"edit mode: http://127.0.0.1:{port}/  (?calm: no motion)")
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
