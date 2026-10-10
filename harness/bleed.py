"""Colour under the transparent pixels of a cut-out, before it is encoded.

The matte (matte_capture.py) leaves a fully transparent pixel black. A lossy encoder (AVIF, WebP) codes colour and
alpha apart, and its small errors give some of those pixels a little alpha back: with their black colour they made a
dark, ragged fringe around every entity, which showed when the pictures were magnified. Here every pixel that is
(nearly) transparent takes the colour of the solid pixels around it instead (an alpha-weighted blur, spread outward a
few times), so an encoding error there is the entity's own colour, faint, and nothing dark.
"""
from __future__ import annotations

import numpy as np


def _box(x, r):
    """a (2r+1)-wide box sum along both axes (cumulative sums)"""
    for ax in (0, 1):
        c = np.cumsum(np.pad(x, [(r + 1, r) if a == ax else (0, 0) for a in range(x.ndim)]), axis=ax)
        x = np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)
    return x


def bleed(A, keep=26, r=3, passes=4):
    """RGBA uint8 array -> the same, with the colour of pixels below `keep` alpha filled in from their neighbours"""
    A = A.copy(); rgb = A[..., :3].astype(np.float32); a = A[..., 3].astype(np.float32)
    solid = (a >= keep).astype(np.float32)
    w = solid * a / 255; col = rgb * w[..., None]; have = solid.copy()
    for _ in range(passes):                      # each pass reaches r px further out
        sw, sc = _box(w, r), _box(col, r)
        fill = (have == 0) & (sw > 1e-4)
        rgb[fill] = sc[fill] / sw[fill][:, None]
        have[fill] = 1; w = np.where(have > 0, np.maximum(w, 1e-3), 0); col = rgb * w[..., None]
    A[..., :3] = np.where((a < keep)[..., None], np.clip(rgb, 0, 255), A[..., :3]).round().astype(np.uint8)
    return A
