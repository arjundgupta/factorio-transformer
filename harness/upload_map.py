"""Upload the deep-zoom map (site/assets/white/map, 1.1 GB, not in git) to Cloudflare R2, where the published site
reads it (site/app/mapsrc.mjs: MAP_URL).

  R2_ACCOUNT_ID=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… .venv/bin/python harness/upload_map.py BUCKET [VERSION]

Everything goes under VERSION/ (default v1): a new capture gets a new folder, so the tiles can be cached forever.
Files already in the bucket with the same size are skipped, so a stopped upload picks up where it left off.
Needs boto3 (.venv/bin/pip install boto3).
"""
from __future__ import annotations

import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import boto3
from botocore.config import Config

ROOT = Path(__file__).resolve().parents[1]
MAP = ROOT / "site" / "assets" / "white" / ("map_vec" if (ROOT / "site" / "assets" / "white" / "map_vec").exists() else "map")   # the one without rendered wires, when made
TYPES = {".webp": "image/webp", ".json": "application/json"}
FOREVER = "public, max-age=31536000, immutable"     # tiles never change inside a version folder
HOUR = "public, max-age=3600"                        # meta.json: an hour, in case it's re-uploaded


def main():
    bucket, version = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "v1")
    s3 = boto3.client("s3", endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                      aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"], aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
                      region_name="auto", config=Config(max_pool_connections=64, retries={"max_attempts": 8, "mode": "adaptive"}))
    have = {}
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=version + "/"):
        for o in page.get("Contents", []):
            have[o["Key"]] = o["Size"]
    files = sorted(p for p in MAP.rglob("*") if p.is_file() and p.suffix in TYPES)
    todo = [p for p in files if have.get(f"{version}/{p.relative_to(MAP).as_posix()}") != p.stat().st_size]
    # meta.json last: the site only switches to this copy once every tile it lists is there
    todo.sort(key=lambda p: p.name == "meta.json")
    print(f"{len(files)} files, {len(files) - len(todo)} already uploaded, {len(todo)} to go", flush=True)

    def put(p):
        key = f"{version}/{p.relative_to(MAP).as_posix()}"
        s3.upload_file(str(p), bucket, key, ExtraArgs={"ContentType": TYPES[p.suffix], "CacheControl": HOUR if p.name == "meta.json" else FOREVER})
        return p.stat().st_size

    t, done, size = time.time(), 0, 0
    tiles, meta = [p for p in todo if p.name != "meta.json"], [p for p in todo if p.name == "meta.json"]
    with ThreadPoolExecutor(48) as pool:
        for n in pool.map(put, tiles):
            done += 1
            size += n
            if done % 2000 == 0:
                print(f"  {done}/{len(tiles)} ({size / 1e6:.0f} MB, {time.time() - t:.0f}s)", flush=True)
    for p in meta:
        put(p)
    print(f"done: {done + len(meta)} files, {size / 1e6:.0f} MB in {time.time() - t:.0f}s", flush=True)


if __name__ == "__main__":
    main()
