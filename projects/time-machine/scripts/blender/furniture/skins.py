#!/usr/bin/env python3
"""Pack the surfaces of the street furniture into two pictures, one layer above the other (web/public/models/furniture).

  skin-color.webp   how much lighter or darker than its mean each point is, so that one layer serves any colour: 0.5 is the mean, in sRGB steps
  skin-relief.webp  red and green the slope, blue the roughness

Wood, paint, iron, canvas, rope, leather, hair and concrete come from web/public/textures; zinc, wicker, straw, heaped fruit, enamel and the
checked face of an old pole are made here. The order and sizes must match SKINS in web/src/world/modules/furniture/skin.ts. Needs numpy, scipy, pillow."""
import json, pathlib
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

ROOT = pathlib.Path(__file__).resolve().parents[3]; SETS = ROOT / "web/public/textures"; OUT = ROOT / "web/public/models/furniture"
PX = 512
rnd = np.random.default_rng(1914)


def load(name, kind): return np.asarray(Image.open(SETS / name / f"{kind}.webp").convert("RGB"), np.float64) / 255
def linear(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def coded(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def piece(im, w, h, x0=100, y0=60, seam=72):
    """A w by h piece of a picture whose edges meet: the strip past each edge is faded over the opposite one."""
    a = np.take(np.take(im, range(y0, y0 + h + seam), 0, mode="wrap"), range(x0, x0 + w + seam), 1, mode="wrap").copy()
    k = np.linspace(0, 1, seam)[None, :, None]; a[:, :seam] = a[:, :seam] * k + a[:, w:w + seam] * (1 - k); a = a[:, :w]
    k = k.transpose(1, 0, 2); a[:seam] = a[:seam] * k + a[h:h + seam] * (1 - k); return a[:h]


def fit(im): return np.asarray(Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).resize((PX, PX), Image.LANCZOS), np.float64) / 255


def noise(sx, sy, smooth=1.0):
    """Even noise that repeats at the edges; sx and sy are the sizes of its patches in pixels, and a larger `smooth` leaves the small ones out."""
    a = sum(gaussian_filter(rnd.standard_normal((PX, PX)), (sy / 2 ** k, sx / 2 ** k), mode="wrap") * (2 ** k * 0.5 ** (k * smooth)) for k in range(4) if min(sx, sy) / 2 ** k > 0.3)
    return (a - a.mean()) / a.std()


def slopes(h, metres):
    """Slope of a height map (metres) as red and green."""
    d = metres / PX; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * d); gy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / (2 * d); n = np.sqrt(gx * gx + gy * gy + 1)
    return -gx / n, -gy / n


def pack(color, nx, ny, rough):
    mean = color.reshape(-1, 3).mean(0); c = coded(0.5 * color / mean)
    return c, np.dstack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, np.clip(rough, 0, 1)])


def from_set(name, px=None, x0=100, y0=60, shade=0.6, even=0):
    """A layer from one of the texture sets; px takes a piece that size instead of the whole picture, and `even` takes out stains much larger than that many pixels, which would show as a pattern on a plain sheet."""
    cut = (lambda im: piece(im, px, px, x0, y0)) if px else (lambda im: im)
    c, n, a = (fit(cut(load(name, k))) for k in ("color", "normal", "arm")); c = linear(c) * (1 - shade * (1 - a[..., :1]))
    if even: c = c / gaussian_filter(c, (even, even, 0), mode="wrap")
    return pack(c, n[..., 0] * 2 - 1, n[..., 1] * 2 - 1, a[..., 1])


def pole():
    """Two metres up and one turn round a softwood pole: grey, streaked, split by long checks, a few knots. Up is to the right."""
    c, n = (fit(piece(load("wood-bare", k), 1024, 460, 0, 300)) for k in ("color", "normal")); c = linear(c); c = c.mean((0, 1)) + (c - c.mean((0, 1))) * 1.25
    split = np.abs(noise(95, 4.2, 0.7)); where = np.clip(noise(70, 14) * 0.9 + 0.1, 0, 1); crack = np.clip(1 - split / 0.10, 0, 1) * where; fine = np.clip(1 - np.abs(noise(60, 1.7, 0.6)) / 0.16, 0, 1) * np.clip(noise(50, 9), 0, 1)
    y, x = np.mgrid[0:PX, 0:PX]; knot = np.zeros((PX, PX)); ring = np.zeros((PX, PX))
    for _ in range(9):
        kx, ky, r = rnd.uniform(0, PX), rnd.uniform(0, PX), rnd.uniform(5, 9); dx = (x - kx + PX / 2) % PX - PX / 2; dy = (y - ky + PX / 2) % PX - PX / 2; d = np.hypot(dx / 1.0, dy / 1.9); knot = np.maximum(knot, np.clip((r - d) / 3, 0, 1)); ring = np.maximum(ring, np.exp(-((d - r * 1.5) / 3.5) ** 2))
    c = c * (1 + 0.13 * noise(150, 16))[..., None] * (1 - 0.72 * crack - 0.34 * fine - 0.52 * knot - 0.16 * ring)[..., None]
    h = -0.004 * crack - 0.0012 * fine + 0.0016 * knot + 0.0006 * noise(40, 3); sx, sy = slopes(h, 1.0); return pack(np.clip(c, 0.004, 1), np.clip(n[..., 0] * 2 - 1 + sx * 0.5, -1, 1), np.clip(n[..., 1] * 2 - 1 + sy, -1, 1), 0.9 - 0.05 * noise(30, 30))


def zinc():
    """Galvanised sheet: spangle, white bloom, runs of dirt."""
    n = 1500; p = rnd.uniform(0, PX, (n, 2)); tone = rnd.uniform(-1, 1, n); y, x = np.mgrid[0:PX, 0:PX]; best = np.full((PX, PX), 1e9); own = np.zeros((PX, PX), int)
    for i, (a, b) in enumerate(p):
        r = 34; xs = np.arange(int(a) - r, int(a) + r); ys = np.arange(int(b) - r, int(b) + r); d = ((xs - a)[None] ** 2 * 1.6 + (ys - b)[:, None] ** 2); iy, ix = np.ix_(ys % PX, xs % PX); m = d < best[iy, ix]; best[iy, ix] = np.where(m, d, best[iy, ix]); own[iy, ix] = np.where(m, i, own[iy, ix])
    t = tone[own]; bloom = np.clip(noise(40, 60), 0, 2) * 0.12; c = (0.47 * (1 + 0.10 * t + bloom + 0.06 * noise(8, 90)))[..., None] * np.array([1.0, 1.01, 1.02]); sx, sy = slopes(0.0011 * noise(90, 90, 2.2), 0.5)
    return pack(c, sx + 0.02 * t, sy + 0.02 * np.roll(t, 7, 0), 0.42 + 0.06 * t + bloom)


def wicker():
    """Randing: rods passing before and behind upright stakes, 0.24 m each way."""
    rows, stakes = 40, 10; y, x = np.mgrid[0:PX, 0:PX] / PX; v = y * rows; j = np.floor(v).astype(int); f = v - j; wave = np.cos(np.pi * (x * stakes * 1.0 + (j % 2))) if stakes % 2 == 0 else 0
    lump = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1)); h = 0.0030 * lump + 0.0024 * wave * lump; stake = np.cos(np.pi * (((x * stakes + 0.5) % 1) - 0.5) * 2.6).clip(0, 1) * 0.0022; h = np.maximum(h, stake)
    tone = rnd.uniform(0.75, 1.2, rows)[j % rows] * (1 + 0.10 * noise(30, 2)); shade = np.clip((h - h.min()) / 0.0045, 0, 1); c = (tone * (0.25 + 0.75 * shade))[..., None] * np.array([0.30, 0.20, 0.10]); sx, sy = slopes(gaussian_filter(h, 0.8, mode="wrap"), 0.24); return pack(c, sx, sy, 0.75 + 0.05 * noise(9, 9))


def straw():
    """Broom corn and hay, the stalks running left to right."""
    a, b, k = noise(120, 1.5, 0.5), noise(90, 3.2, 0.5), noise(60, 9); h = 0.0010 * a + 0.0012 * b; c = (1 + 0.24 * a + 0.20 * b + 0.10 * k).clip(0.2, 2)[..., None] * np.array([0.33, 0.25, 0.11]); sx, sy = slopes(h, 0.3); return pack(c, sx * 0.8, sy * 0.8, 0.82 + 0.03 * a)


def heap():
    """A heap of round things seen from above, half a metre across: apples, potatoes, turnips, coal by their colour. Each is dropped where it can lie lowest."""
    n = 300; P = np.zeros((0, 4)); wrap = lambda v: (v + PX / 2) % PX - PX / 2
    for _ in range(n):
        r = rnd.uniform(27, 35); c = rnd.uniform(0, PX, (24, 2)); d2 = wrap(c[:, None, 0] - P[None, :, 0]) ** 2 + wrap(c[:, None, 1] - P[None, :, 1]) ** 2; q = (r + P[None, :, 3]) ** 2 - d2; z = np.where(q > 0, P[None, :, 2] + np.sqrt(np.maximum(q, 0)), 0).max(1, initial=0); k = z.argmin(); P = np.vstack([P, [*c[k], z[k], r]])
    y, x = np.mgrid[0:PX, 0:PX].astype(float); h = np.full((PX, PX), -1e9); own = np.zeros((PX, PX), int); tone = rnd.uniform(0.72, 1.2, n); hue = rnd.uniform(-1, 1, n)
    for i, (cx, cy, z, r) in enumerate(P): q = r * r - wrap(x - cx) ** 2 - wrap(y - cy) ** 2; t = np.where(q > 0, np.sqrt(np.maximum(q, 0)) + z, -1e9); m = t > h; h = np.where(m, t, h); own = np.where(m, i, own)
    h = np.maximum(h, np.percentile(h, 1)); low = h - gaussian_filter(h, 18, mode="wrap"); shade = np.clip(0.66 + low / 34, 0.10, 1.05); warm = hue[own]; c = (tone[own] * shade * (1 + 0.07 * noise(5, 5)))[..., None] * (1 + warm[..., None] * np.array([0.10, -0.06, -0.10])) * 0.3; sx, sy = slopes(gaussian_filter(h, 1.2, mode="wrap") * 0.5 / PX, 0.5); return pack(c, sx * 0.9, sy * 0.9, 0.6 + 0.05 * noise(9, 9))


def enamel():
    """Paint on iron: nearly smooth, a few runs and pits."""
    pit = np.clip(noise(3, 3) - 2.1, 0, 1); sx, sy = slopes(0.0004 * noise(60, 60, 2.0) + 0.00006 * noise(5, 30) - 0.0004 * pit, 0.5); return pack((0.5 * (1 + 0.035 * noise(50, 70) - 0.25 * pit))[..., None] * np.ones(3), sx, sy, 0.38 + 0.05 * noise(24, 24) + 0.3 * pit)


LAYERS = [("wood", from_set("wood-bare", px=512)), ("pole", pole()), ("paint", from_set("painted-trim")), ("enamel", enamel()), ("iron", from_set("cast-iron")), ("zinc", zinc()), ("canvas", from_set("canvas", even=4)), ("rope", from_set("rope")),
          ("wicker", wicker()), ("straw", straw()), ("leather", from_set("leather")), ("hair", from_set("horse-hair")), ("heap", heap()), ("concrete", from_set("concrete-old", px=512))]
if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for i, (file, quality) in enumerate((("skin-color.webp", 84), ("skin-relief.webp", 86))):
        Image.fromarray((np.clip(np.vstack([l[1][i] for l in LAYERS]), 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / file, quality=quality, method=6); print(file, (OUT / file).stat().st_size)
    print([l[0] for l in LAYERS])
