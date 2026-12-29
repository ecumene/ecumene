#!/usr/bin/env python3
"""Pack the ground materials made by make_materials.py into three tall pictures the ground shader can load in one go.

  ground-color.webp    colour
  ground-relief.webp   normal x, normal y, height (worked out from the normal map)
  ground-surface.webp  shade, roughness
  ground.json          order of the layers and the size of one tile in metres

Needs numpy, opencv."""
import json, pathlib, sys
import cv2, numpy as np
T = pathlib.Path(__file__).resolve().parent.parent / "web/public/textures"; PX = 1024
LAYERS = ["road-dirt", "road-mud", "macadam", "cobble-gutter", "granite-setts", "asphalt-old", "asphalt-new", "concrete-walk", "plank-walk", "kerb-stone", "yard-earth", "grass-rough", "wharf-planks", "snow", "snow-packed-road"]


def height(n):
    """Height from slopes. The tiles repeat, so the Fourier solution is exact."""
    x, y = n[..., 0] * 2 - 1, n[..., 1] * 2 - 1; z = np.sqrt(np.clip(1 - x * x - y * y, .05, 1)); p, q = -x / z, y / z  # rows run down the picture
    fx, fy = np.meshgrid(np.fft.fftfreq(PX) * 2 * np.pi, np.fft.fftfreq(PX) * 2 * np.pi); d = fx**2 + fy**2; d[0, 0] = 1
    h = np.real(np.fft.ifft2((-1j * fx * np.fft.fft2(p) - 1j * fy * np.fft.fft2(q)) / d)); h -= cv2.GaussianBlur(h, (0, 0), PX / 10, borderType=cv2.BORDER_WRAP if False else cv2.BORDER_REFLECT)
    lo, hi = np.percentile(h, [2, 98]); return np.clip((h - lo) / max(hi - lo, 1e-6), 0, 1)


def main():
    man = json.loads((T / "manifest.json").read_text()); missing = [l for l in LAYERS if l not in man]
    stand_in = {"yard-earth": "road-dirt", "grass-rough": "road-dirt", "snow": "concrete-walk", "snow-packed-road": "road-dirt"}
    if missing and "--partial" not in sys.argv: sys.exit(f"Not made yet: {', '.join(missing)} (--partial packs neighbours in their place)")
    man |= {l: man[stand_in.get(l, "road-dirt")] for l in missing}
    col, rel, sur, info = [], [], [], []
    for l in LAYERS:
        m = man[l]; get = lambda k: cv2.resize(cv2.imread(str(T / m["maps"][k])), (PX, PX), interpolation=cv2.INTER_AREA)
        n = get("normal")[..., ::-1] / 255.0; arm = get("arm"); col.append(get("color")); h = height(n)
        rel.append(np.dstack([h * 255, n[..., 1] * 255, n[..., 0] * 255]).round().astype(np.uint8)); sur.append(np.dstack([np.zeros((PX, PX), np.uint8), arm[..., 1], arm[..., 2]])); info.append({"name": l, "tile": m["tile_m"]})
    for name, ims, q in (("color", col, 86), ("relief", rel, 90), ("surface", sur, 84)):
        f = T / f"ground-{name}.webp"; cv2.imwrite(str(f), np.vstack(ims), [cv2.IMWRITE_WEBP_QUALITY, q]); print(f.name, f"{f.stat().st_size / 1e6:.1f} MB")
    (T / "ground.json").write_text(json.dumps({"layers": info}))


if __name__ == "__main__": main()
