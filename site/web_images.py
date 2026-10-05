"""Convert in-game PNG screenshots to web JPEGs (originals kept in site/raw/, not published)."""
import subprocess, shutil
from pathlib import Path
ROOT = Path(__file__).resolve().parent
SH, RAW = ROOT / "assets" / "shots", ROOT / "raw"
RAW.mkdir(exist_ok=True)
MAXW = {"v3_full": 3600, "world_context": 2400, "v3_layer0": 1800, "trainer_full": 2000, "v3_section": 2560}
for png in sorted(SH.glob("*.png")):
    n = png.stem
    jpg = SH / f"{n}.jpg"
    subprocess.run(["sips", "-Z", str(MAXW.get(n, 1920)), "-s", "format", "jpeg", "-s", "formatOptions", "84", str(png), "--out", str(jpg)],
                   check=True, capture_output=True)
    shutil.move(png, RAW / png.name)
    print(n, round(jpg.stat().st_size / 1e6, 2), "MB")
