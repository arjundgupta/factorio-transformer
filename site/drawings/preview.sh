#!/usr/bin/env bash
# Render panel SVGs to PNG for checking: ./preview.sh neuron  -> /tmp/fg-draw/<file>.png
set -e
mkdir -p /tmp/fg-draw
for f in ../assets/drawings/*${1}*.svg; do
  n=$(basename "$f" .svg)
  read W H < <(python3 -c "import re,sys;v=re.search(r'viewBox=\"([^\"]+)\"',open('$f').read()).group(1).split();w,h=float(v[2]),float(v[3]);print(1300,int(1300*h/w)+4)")
  printf '<!doctype html><style>body{margin:0;background:#f7f4ec}img{width:1300px;display:block}</style><img src="file://%s">' "$(cd "$(dirname "$f")" && pwd)/$(basename "$f")" > /tmp/fg-draw/$n.html
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files --window-size=$W,$H --virtual-time-budget=3000 --screenshot=/tmp/fg-draw/$n.png "file:///tmp/fg-draw/$n.html" 2>/dev/null
  echo /tmp/fg-draw/$n.png
done
