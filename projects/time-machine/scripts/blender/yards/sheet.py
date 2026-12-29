"""Put the pictures of plants.py on one sheet, half size, with each plant's colours spread under its clear parts so that no edge shows a rim.

  python scripts/blender/yards/sheet.py DIR web/public/models/yards/plants.webp
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

NAMES, PX = ["straw", "grass", "weeds", "scrub", "sycamore", "lilac", "twigs", "brush"], 512


def blur(v, r):
    """Mean over a square of 2r + 1 points."""
    for axis in (0, 1):
        n = v.shape[axis]
        total = np.concatenate([np.zeros_like(v.take([0], axis)), v.cumsum(axis)], axis)
        lo, hi = np.maximum(np.arange(n) - r, 0), np.minimum(np.arange(n) + r + 1, n)
        v = (total.take(hi, axis) - total.take(lo, axis)) / (2 * r + 1)
    return v


def cell(path):
    a = np.asarray(Image.open(path).convert("RGBA"), dtype=np.float64) / 255
    k = a.shape[0] // PX
    small = lambda v: v.reshape(PX, k, PX, k, -1).mean((1, 3))
    alpha, light = small(a[..., 3:]), small(a[..., :3] ** 2.2 * a[..., 3:])
    rgb, have = light.copy(), alpha.copy()
    # Wider and wider averages fill what is still clear.
    for r in (1, 3, 9, 27, 81, 243, 500):
        wide, share = blur(light, r), blur(alpha, r)
        need = np.clip(1 - have, 0, 1) * (share > 1e-5)
        rgb += need * wide / np.maximum(share, 1e-5)
        have += need
    return np.dstack([np.clip(rgb / np.maximum(have, 1e-5), 0, 1) ** (1 / 2.2), alpha])


rows = [np.hstack([cell(Path(sys.argv[1]) / f"{n}.png") for n in NAMES[i:i + 4]]) for i in (0, 4)]
Image.fromarray((np.vstack(rows) * 255 + 0.5).astype(np.uint8)).save(sys.argv[2], quality=80, alpha_quality=88, method=6, exact=True)
print(sys.argv[2], Path(sys.argv[2]).stat().st_size)
