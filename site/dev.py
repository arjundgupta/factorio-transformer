"""Dev server with hot reload for the write-up.

  .venv/bin/python site/dev.py        # http://127.0.0.1:8765/

Watches the sources. CSS changes swap in place (no reload). Page code (.mjs) reloads at the same scene.
The article, build scripts and data rebuild the pages (build_site.py: the data and scroll.html; build_inline.py:
single.html; build_side.py: index.html), then reload at the same scene.
"""
from __future__ import annotations

import http.server
import os
import queue
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PY = sys.executable
PORT = int(os.environ.get("PORT", "8765"))
OUTPUTS = {ROOT / "index.html", ROOT / "scroll.html", ROOT / "single.html"}
WATCH_EXT = {".md", ".py", ".mjs", ".css", ".json"}
SKIP_DIRS = {"assets", "node_modules", "drawings", "raw", "frames", "__pycache__"}

CLIENT = b"""<script>(() => {
  const es = new EventSource('/__dev/events');
  es.onmessage = (e) => {
    if (e.data === 'css') {
      for (const l of document.querySelectorAll('link[rel=stylesheet]')) {
        const u = new URL(l.href); u.searchParams.set('dev', Date.now()); l.href = u.href;
      }
      return;
    }
    const cur = document.querySelector('.scene.on'); if (cur) sessionStorage.setItem('fg-at', cur.id);
    location.reload();
  };
})();</script>"""

clients: list[queue.Queue] = []
lock = threading.Lock()


def broadcast(msg: str) -> None:
    with lock:
        for q in clients:
            q.put(msg)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/__dev/events":
            return self.events()
        if path in ("/", "/index.html", "/test.html", "/scroll.html", "/single.html"):
            f = ROOT / ("index.html" if path == "/" else path[1:])
            body = f.read_bytes().replace(b"</body>", CLIENT + b"</body>", 1)
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def events(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        q: queue.Queue = queue.Queue()
        with lock:
            clients.append(q)
        try:
            while True:
                try:
                    msg = q.get(timeout=15)
                    self.wfile.write(f"data: {msg}\n\n".encode())
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            with lock:
                clients.remove(q)


def snapshot() -> dict[Path, float]:
    out = {}
    for dirpath, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and not d.startswith(".")]
        for n in files:
            p = Path(dirpath) / n
            if p.suffix in WATCH_EXT and p not in OUTPUTS and p.name != "dev.py":
                try:
                    out[p] = p.stat().st_mtime
                except FileNotFoundError:
                    pass
    return out


def build() -> bool:
    t = time.time()
    for script in ("build_site.py", "build_inline.py", "build_side.py"):   # the data and the scroll page, then the two editions that read it
        r = subprocess.run([PY, str(ROOT / script)], cwd=ROOT.parent, capture_output=True, text=True)
        if r.returncode != 0:
            print(f"\033[31m{script} failed\033[0m\n" + (r.stderr or r.stdout)[-3000:], flush=True)
            return False
    print(f"built in {time.time() - t:.1f}s", flush=True)
    return True


def watch() -> None:
    prev = snapshot()
    while True:
        time.sleep(0.3)
        cur = snapshot()
        changed = [p for p in cur.keys() | prev.keys() if cur.get(p) != prev.get(p)]
        prev = cur
        if not changed:
            continue
        names = ", ".join(str(p.relative_to(ROOT)) for p in changed)
        if all(p.suffix == ".css" for p in changed):
            print(f"css: {names}", flush=True)
            broadcast("css")
            if build():   # keep index.html's ?v= hashes current; no reload needed
                prev = snapshot()
        elif all(p.suffix == ".mjs" and "data" not in p.parts and p.name != "scenes_export.mjs" for p in changed):
            print(f"reload: {names}", flush=True)
            broadcast("reload")
        else:
            print(f"rebuild: {names}", flush=True)
            if build():
                prev = snapshot()
                broadcast("reload")


if __name__ == "__main__":
    threading.Thread(target=watch, daemon=True).start()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    srv.daemon_threads = True
    print(f"dev server: http://127.0.0.1:{PORT}/  (hot reload on)", flush=True)
    srv.serve_forever()
