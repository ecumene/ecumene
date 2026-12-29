"""Cloth, leather, hair and other surfaces as functions of position on the garment. All colours are sRGB 0..1.

A fabric is called with a context (one row per texel):
  uv  metres along the cloth (weft, warp)     P  rest position      X  standing position
  edge  metres to the nearest raw edge         seam  metres to the nearest seam     ao  0..1 openness
and returns colour (n,3), roughness (n), height in metres (n).
"""
import numpy as np
from numba import njit, prange


@njit(cache=True, inline='always')
def _h(x, y, z, s):
    n = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 32767.5 - 1.0


@njit(parallel=True, fastmath=True, cache=True)
def _noise(P, f, octaves, seed, gain, out):
    for i in prange(len(P)):
        a, t, x0, y0, z0 = 1.0, 0.0, P[i, 0] * f, P[i, 1] * f, P[i, 2] * f
        for o in range(octaves):
            ix, iy, iz = int(np.floor(x0)), int(np.floor(y0)), int(np.floor(z0)); x, y, z = x0 - ix, y0 - iy, z0 - iz
            u, v, w = x * x * (3 - 2 * x), y * y * (3 - 2 * y), z * z * (3 - 2 * z); s = seed + o * 17; r = 0.0
            for dz in range(2):
                for dy in range(2):
                    for dx in range(2):
                        r += _h(ix + dx, iy + dy, iz + dz, s) * (u if dx else 1 - u) * (v if dy else 1 - v) * (w if dz else 1 - w)
            t += a * r; a *= gain; x0, y0, z0 = x0 * 2.03 + 11.3, y0 * 2.03 + 5.7, z0 * 2.03 + 3.1
        out[i] = t


def noise(p, scale, octaves=1, seed=0, gain=0.5):
    """Smooth noise, about -1..1. scale: size of the largest blobs in metres (one number, or one per axis)."""
    p = np.asarray(p, np.float64); p = np.concatenate([p, np.zeros((len(p), 3 - p.shape[1]))], 1) if p.shape[1] < 3 else p
    p = p / np.broadcast_to(np.asarray(scale, float), (3,)) if np.ndim(scale) else p / scale
    out = np.empty(len(p), np.float32); _noise(p, 1.0, octaves, seed, gain, out); return out


def hexc(c):
    """'#rrggbb' or a triple to an array 0..1."""
    return np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]) if isinstance(c, str) else np.asarray(c, float)


def mix(a, b, t): return a + (np.asarray(b) - a) * np.asarray(t)[:, None]
def band(x, lo, hi): return np.clip((x - lo) / (hi - lo), 0, 1)
def smooth(x, lo, hi): t = band(x, lo, hi); return t * t * (3 - 2 * t)


def stripes(x, pitch, width, soft=0.0006):
    d = np.abs((x / pitch + .5) % 1 - .5) * pitch; return 1 - band(d, width / 2 - soft, width / 2 + soft)


class Cloth:
    """Woven cloth.
    weave: plain, twill, herringbone, cord, knit.  fleck: strength of the yarn mottling.  tone: slow change of colour over the garment.
    stripe / check: lists of (pitch, width, colour, strength) in metres.  wear: pale rubbed edges.  dirt: (colour, strength, height above ground).
    crumple: height in metres of small creases.  stitch: distances from the edge that carry a line of stitching.
    marks: tailoring drawn on the front, in rest coordinates (see tailoring())."""
    def __init__(s, base, weave='twill', pitch=0.004, fleck=.12, tone=.10, stripe=(), check=(), wear=.12, dirt=None, crumple=.0006, rough=.92, stitch=(.007,), marks=(), seams=True, spots=None, seed=1, fold=None, bright=.0, detail=None):
        s.__dict__.update({k: v for k, v in locals().items() if k != 's'}); s.base = hexc(base); s.marks = (marks,) if callable(marks) else marks

    def __call__(s, c):
        uv, n = c['uv'], len(c['uv']); u, v = uv.T; col = np.repeat(s.base[None], n, 0)
        for p, w, k, a in s.stripe: col = mix(col, hexc(k), a * stripes(u, p, w))
        for p, w, k, a in s.check:
            col = mix(col, hexc(k), a * .5 * stripes(u, p, w)); col = mix(col, hexc(k), a * .5 * stripes(v, p, w))
        if s.spots:
            p, r, k = s.spots; q = np.stack([(u / p) % 1 - .5, ((v / p + .5 * (np.floor(u / p) % 2)) % 1) - .5], 1) * p; col = mix(col, hexc(k), 1 - band(np.hypot(*q.T), r - .0006, r + .0006))
        w = np.zeros(n)
        if s.weave == 'twill': w = np.sin(2 * np.pi * (u + v) / s.pitch)
        elif s.weave == 'herringbone': w = np.sin(2 * np.pi * (np.abs((u / (s.pitch * 8)) % 2 - 1) * s.pitch * 8 + v) / s.pitch)
        elif s.weave == 'cord': w = np.cos(2 * np.pi * u / s.pitch)
        elif s.weave == 'knit': w = np.cos(2 * np.pi * u / s.pitch) * .7 + .3 * np.sin(2 * np.pi * (v / s.pitch * 1.6 + np.abs((u / s.pitch) % 1 - .5) * 2))
        elif s.weave == 'plain': w = np.sin(2 * np.pi * u / s.pitch) * np.sin(2 * np.pi * v / s.pitch)
        yarn = noise(uv, (.0016, .006, 1), 2, s.seed) * .5 + noise(uv, (.006, .0016, 1), 2, s.seed + 5) * .5
        col = col * (1 + s.fleck * yarn + .06 * s.fleck / .12 * w)[:, None]
        slow = noise(c['P'], .16, 3, s.seed + 9); col = col * (1 + s.tone * slow)[:, None] + s.bright
        h = .00018 * w + .00012 * yarn
        cr = noise(c['P'], .05, 3, s.seed + 21); cr2 = noise(c['P'], .022, 2, s.seed + 22); crease = (1 - np.abs(cr)) ** 4 + .4 * (1 - np.abs(cr2)) ** 5
        h = h + s.crumple * (crease - .35)
        r = np.full(n, float(s.rough)) + .05 * yarn
        if s.wear:
            e = np.exp(-c['edge'] / .004) + .5 * np.exp(-c['seam'] / .003) * (noise(c['P'], .03, 2, s.seed + 3) > -.1); col = mix(col, np.minimum(col * 1.6 + .04, 1), s.wear * np.minimum(e, 1) * (.6 + .4 * slow)); r -= .06 * np.minimum(e, 1)
        for d in s.stitch:
            k = np.exp(-((c['edge'] - d) / .0011) ** 2); col = col * (1 - .28 * k)[:, None]; h = h - .0005 * k
        if s.seams:
            k = np.exp(-(c['seam'] / .0016) ** 2); col = col * (1 - .35 * k)[:, None]; h = h - .0012 * k + .0006 * np.exp(-((c['seam'] - .006) / .003) ** 2)
        if s.fold:                                                         # sharp creases from the press or the linen drawer
            for p, a in s.fold: k = np.exp(-(((v / p + .5) % 1 - .5) * p / .002) ** 2) + np.exp(-(((u / p + .5) % 1 - .5) * p / .002) ** 2); h = h + a * k
        if s.detail: col = col * (s.detail[0](c['src'])[:, None])
        for m in s.marks: col, h, r = m(c, col, h, r)
        if s.dirt:
            k, a, z = s.dirt; g = np.clip(1 - c['X'][:, 2] / z, 0, 1) ** 1.5 * (.75 + .5 * noise(c['P'], .05, 4, s.seed + 31)) + .10 * smooth(noise(c['P'], .09, 4, s.seed + 33), .25, .8)
            g = np.clip(a * g, 0, 1); col = mix(col, hexc(k), g); r = r + .05 * g
        return np.clip(col, 0, 1), np.clip(r, .05, 1), h


    def normal(s, c): return s.detail[1](c['src']) if s.detail else None


def tailoring(kind, x, z, w=0.0, h=0.0, angle=0.0, front=True, colour=None):
    """A pocket welt, flap, patch pocket, front edge or buttonhole drawn on the cloth. x, z: centre in rest coordinates (metres)."""
    ca, sa = np.cos(np.radians(angle)), np.sin(np.radians(angle))
    def f(c, col, hgt, r):
        P = c['P']; side = (P[:, 1] < c['mid']) == front; dx, dz = P[:, 0] - x, P[:, 2] - z; a, b = dx * ca + dz * sa, -dx * sa + dz * ca
        d = np.maximum(np.abs(a) - w / 2, np.abs(b) - h / 2); d = np.where(side, d, 1.0)
        if kind == 'hole':
            k = np.where(side, np.exp(-(np.maximum(np.abs(a) - w / 2, 0) ** 2 + b ** 2) / .0012 ** 2), 0); return col * (1 - .6 * k)[:, None], hgt - .0006 * k, r
        inside = 1 - band(d, -.0008, .0008); rim = np.exp(-((d + .001) / .0016) ** 2); out = np.exp(-(np.maximum(d, 0) / .0022) ** 2) * (d > 0)
        col = col * (1 - .38 * out)[:, None]; hgt = hgt + .0014 * inside; col = mix(col, np.minimum(col * 1.35 + .02, 1), .35 * rim)
        if colour is not None: col = mix(col, hexc(colour), inside)
        if kind in ('flap', 'patch'): k = np.exp(-((d + .006) / .001) ** 2) * inside; col = col * (1 - .25 * k)[:, None]; hgt = hgt - .0004 * k
        return col, hgt, r
    return f


class Plain:
    """One colour with a little variation: buttons, buckles, tin, painted wood."""
    def __init__(s, base, rough=.5, var=.08, seed=1): s.base, s.rough, s.var, s.seed = hexc(base), rough, var, seed
    def __call__(s, c):
        n = noise(c['P'], .01, 3, s.seed); return np.clip(s.base[None] * (1 + s.var * n)[:, None], 0, 1), np.clip(s.rough + .1 * n, .05, 1), .0001 * n


class Leather:
    def __init__(s, base, rough=.5, scuff=.25, grain=.00025, dirt=None, stitch=(.004,), crumple=.0003, seed=1): s.__dict__.update({k: v for k, v in locals().items() if k != 's'}); s.base = hexc(base)
    def __call__(s, c):
        P = c['P']; g = noise(P, .0035, 2, s.seed); t = noise(P, .06, 4, s.seed + 1); e = np.exp(-c['edge'] / .003); k = np.clip(s.scuff * (smooth(t, .1, .9) + .8 * e), 0, 1)
        col = np.repeat(s.base[None], len(P), 0) * (1 + .05 * g + .12 * t)[:, None]; col = mix(col, np.minimum(s.base * 1.9 + .06, 1), k); r = s.rough + .25 * k + .05 * g
        h = s.grain * g + s.crumple * (1 - np.abs(noise(P, .03, 3, s.seed + 2))) ** 4
        for d in s.stitch: q = np.exp(-((c['edge'] - d) / .0009) ** 2); col = mix(col, hexc('#7a6a50'), .35 * q); h = h - .0004 * q
        if s.dirt: kc, a, z = s.dirt; q = np.clip(a * np.clip(1 - c['X'][:, 2] / z, 0, 1) ** 1.3 * (.8 + .5 * noise(P, .03, 4, s.seed + 7)), 0, 1); col = mix(col, hexc(kc), q); r = r + .25 * q
        return np.clip(col, 0, 1), np.clip(r, .08, 1), h


class Hair:
    """Strands along v (across u)."""
    def __init__(s, base, tip=None, rough=.55, strand=.0012, seed=1, wave=.0): s.base, s.tip, s.rough, s.strand, s.seed, s.wave = hexc(base), hexc(tip if tip is not None else base), rough, strand, seed, wave
    def __call__(s, c):
        uv = c['uv'].copy(); uv[:, 0] += s.wave * np.sin(uv[:, 1] * 60) + .004 * noise(uv, .04, 2, s.seed + 4); a = noise(uv, (s.strand, .05, 1), 2, s.seed); b = noise(uv, (s.strand * 5, .12, 1), 2, s.seed + 2)
        col = np.repeat(s.base[None], len(uv), 0) * (1 + .30 * a + .28 * b)[:, None]; col = mix(col, s.tip, np.clip(.5 * b + .2, 0, .8)); return np.clip(col, 0, 1), np.clip(s.rough + .12 * a, .1, 1), .0007 * a + .0014 * b
