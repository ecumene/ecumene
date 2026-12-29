"""Make the web-ready PBR texture sets and skies: web/public/textures/ and web/public/sky/.

Each set is color.webp, normal.webp (OpenGL, +Y up) and arm.webp (red = ambient occlusion,
green = roughness, blue = metalness), tileable both ways, listed in textures/manifest.json with the
size of one repeat in metres (tile_m) and its average linear colour (mean). To paint a tintable set,
multiply its colour by paint / mean, only where its mask is white if it has one.
sky/manifest.json says where the sun stands in each sky, as a direction in three.js axes with the
sky unturned, and how much light comes from the sun and from the rest.

Siding, shingles, slates, setts, planks, cloth and relief are generated here; photographed detail
comes from CC0 scans (Poly Haven, ambientCG), fetched into sources/textures/ when missing.

Needs numpy, scipy, opencv-python and pillow (cwebp is used when installed, for sharper normals):
    python3 -m venv .venv && .venv/bin/pip install numpy scipy opencv-python pillow
    .venv/bin/python -I scripts/make_materials.py                    # everything
    .venv/bin/python -I scripts/make_materials.py --only shingle-old,brick-red
    .venv/bin/python -I scripts/make_materials.py --only none --sheet sheet.png   # look at what is there
"""
import argparse, json, shutil, subprocess, tempfile, time, urllib.request, zipfile, zlib
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
import scipy.fft as sf
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, label
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parent.parent
OUT, SKY, CACHE = ROOT / "web/public/textures", ROOT / "web/public/sky", ROOT / "sources/textures"
AGENT = "make-materials/1.0 (archviz texture builder)"
PH, ACG = "https://polyhaven.com/a/", "https://ambientcg.com/a/"
SETS = {}  # name -> (function, options), filled by @material


# ---------------------------------------------------------------- scans

def get(url, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + ".part")
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=300) as r, open(part, "wb") as f:
        shutil.copyfileobj(r, f)
    part.rename(path)
    time.sleep(0.5)


def ph_api(what, name):
    path = CACHE / f"api-{what}-{name}" / f"api-{what}-{name}.json"
    if not path.exists():
        get(f"https://api.polyhaven.com/{what}/{name}", path)
    return json.loads(path.read_text())


MAPS = {"diff": "Diffuse", "nor": "nor_gl", "arm": "arm", "disp": "Displacement"}


def files(ident):
    """The files a scan needs: [(folder and stem, extension, url)]. ACG names look like acg:Rope001."""
    if ident.startswith("acg:"):
        return [(f"acg-{ident[4:]}", "zip", f"https://ambientcg.com/get?file={ident[4:]}_1K-JPG.zip")]
    d = ph_api("files", ident)
    return [(f"{ident}-{k}", "jpg", d[m]["2k"]["jpg"]["url"]) for k, m in MAPS.items() if m in d]


def fetch(ident):
    for stem, ext, url in files(ident):
        path = CACHE / stem / f"{stem}.{ext}"
        if not path.exists():
            get(url, path)


def credit(ident):
    if ident.startswith("acg:"):
        return {"id": ident[4:], "url": ACG + ident[4:], "author": "ambientCG", "licence": "CC0 1.0"}
    return {"id": ident, "url": PH + ident, "author": ", ".join(ph_api("info", ident)["authors"]) + " (Poly Haven)", "licence": "CC0 1.0"}


LIN = np.where(np.arange(256) / 255 <= 0.04045, np.arange(256) / 255 / 12.92, ((np.arange(256) / 255 + 0.055) / 1.055) ** 2.4).astype(np.float32)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


class Scan:
    """A tileable scan: c linear colour, n OpenGL normal, r roughness, a occlusion, m metalness, h height 0..1."""


@lru_cache(maxsize=6)
def scan(ident, turn=0, res=None):
    fetch(ident)
    s, raw = Scan(), {}
    if ident.startswith("acg:"):
        stem = f"acg-{ident[4:]}"
        with zipfile.ZipFile(CACHE / stem / f"{stem}.zip") as z:
            for n in z.namelist():
                for k, tail in (("diff", "_Color.jpg"), ("nor", "_NormalGL.jpg"), ("rough", "_Roughness.jpg"), ("ao", "_AmbientOcclusion.jpg"), ("disp", "_Displacement.jpg"), ("metal", "_Metalness.jpg")):
                    if n.endswith(tail):
                        raw[k] = cv2.imdecode(np.frombuffer(z.read(n), np.uint8), cv2.IMREAD_COLOR)
    else:
        for k in MAPS:
            p = CACHE / f"{ident}-{k}" / f"{ident}-{k}.jpg"
            if p.exists():
                raw[k] = cv2.imread(str(p), cv2.IMREAD_COLOR)
    def fit(a):
        return a if not res or a.shape[0] <= res else cv2.resize(a, (res, res), interpolation=cv2.INTER_AREA)
    s.c = fit(LIN[raw["diff"][..., ::-1]])
    n = fit(raw["nor"][..., ::-1].astype(np.float32) / 127.5 - 1)
    if turn:  # quarter turns counter-clockwise: the vectors turn with the picture
        for _ in range(turn):
            n = np.stack([-n[..., 1], n[..., 0], n[..., 2]], -1)
    s.n = n / np.linalg.norm(n, axis=-1, keepdims=True)
    size = s.c.shape[:2]
    one = lambda k, c, d: fit(raw[k][..., c].astype(np.float32) / 255) if k in raw else np.full(size, d, np.float32)
    s.a, s.r = (one("arm", 2, 1), one("arm", 1, 0.8)) if "arm" in raw else (one("ao", 0, 1), one("rough", 0, 0.8))
    s.m = one("arm", 0, 0) if "arm" in raw else one("metal", 0, 0)
    s.h = one("disp", 0, 0.5)
    if turn:
        s.c, s.n, s.a, s.r, s.m, s.h = (np.ascontiguousarray(np.rot90(a, turn)) for a in (s.c, s.n, s.a, s.r, s.m, s.h))
    if ident == "acg:PaintedWood009A":
        # Its relief has a stamp in it ("F. Gross Bolting", mirrored) and does not line up with its picture. Hide the
        # letters and a chipped patch with wood from beside them, and take the tone from the relief: dirt in the hollows.
        y, x = ((np.arange(k) + 0.5) / k for k in s.h.shape)
        s.h = s.h - gaussian_filter(s.h, 8, mode="wrap")
        for cx, cy, w, h in ((0.553, 0.762, 0.028, 0.175), (0.66, 0.02, 0.055, 0.035)):
            out = lambda a, c, r: np.abs((a - c + 0.5) % 1 - 0.5) - r
            t = step(0.02, 0, np.maximum(out(x, cx, w)[None], out(y, cy, h)[:, None]))
            s.n, s.h = (mix(a, np.roll(a, len(x) // 4, 1), t if a.ndim == 2 else t[..., None]).astype(np.float32) for a in (s.n, s.h))
        s.n /= np.linalg.norm(s.n, axis=-1, keepdims=True)
        s.c = np.repeat(0.6 * (1 + np.clip(s.h / (5 * s.h.std()), -0.9, 0.3))[..., None], 3, -1)
    return s


# ---------------------------------------------------------------- numerics

def tap(a, u, v, period):
    """Sample a tileable map at (u right, v up) in metres; `period` is the size of one repeat."""
    h, w = a.shape[:2]
    x = ((u / period) % 1 * w - 0.5).astype(np.float32)
    y = ((-v / period) % 1 * h - 0.5).astype(np.float32)
    return cv2.remap(a, *np.broadcast_arrays(x, y), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, np.float32)
    if t.ndim == 2 and {np.ndim(a), np.ndim(b)} & {1, 3}:  # a colour or a colour map
        t = t[..., None]
    return a + (b - a) * t


def grey(c):
    return c @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def rgb(*c):
    return np.array(c, np.float32)


def even(a, sigma):
    """Local detail of a tileable map: the map over its own blur, about 1 everywhere."""
    return a / np.maximum(gaussian_filter(a, sigma if a.ndim == 2 else (sigma, sigma, 0), mode="wrap"), 1e-4)


def lean(n, k):
    """Scale the slopes of a normal map."""
    return np.concatenate([n[..., :2] * k, n[..., 2:]], -1)


def bump(*ns):
    """Add normal maps together (slopes add up)."""
    out = np.zeros_like(ns[0])
    for n in ns:
        out[..., :2] += n[..., :2] / np.maximum(n[..., 2:], 0.15)
    out[..., 2] = 1
    return out / np.linalg.norm(out, axis=-1, keepdims=True)


class Tile:
    """The working grid of one set. Metres; x runs right, y runs up, both wrap."""

    def __init__(self, name, size, px, ss=1):
        self.name, (self.w, self.h), self.px, self.ss = name, size, px, ss
        self.nx, self.ny = px * ss, round(px * size[1] / size[0]) * ss
        self.d = self.w / self.nx
        self.x = ((np.arange(self.nx) + 0.5) * self.d).astype(np.float32)[None, :]
        self.y = (self.h - (np.arange(self.ny) + 0.5) * self.d).astype(np.float32)[:, None]

    def rng(self, key):
        return np.random.default_rng(zlib.crc32(f"{self.name}/{key}".encode()))

    def noise(self, key, big, small, beta=1.0, along=1.0, up=1.0):
        """Tileable noise, mean 0 and deviation 1, with wavelengths from `big` to `small` metres.
        `along` and `up` stretch it that many times along x or y."""
        f = sf.rfft2(self.rng(key).standard_normal((self.ny, self.nx), dtype=np.float32), workers=4)
        kx = sf.rfftfreq(self.nx, self.d).astype(np.float32)[None, :] * along
        ky = sf.fftfreq(self.ny, self.d).astype(np.float32)[:, None] * up
        k = np.hypot(kx, ky)
        k[0, 0] = 1
        f *= k ** -beta * np.exp(-(k * small) ** 2 * 0.7) * (1 - np.exp(-(k * big) ** 2 * 1.4))
        f[0, 0] = 0
        a = sf.irfft2(f, s=(self.ny, self.nx), workers=4)
        return a / a.std()

    def line(self, key, big, small, beta=1.0, rows=1):
        """The same along x only: `rows` separate wobbly lines."""
        f = sf.rfft(self.rng(key).standard_normal((rows, self.nx)))
        k = sf.rfftfreq(self.nx, self.d)[None, :]
        k[0, 0] = 1
        f *= k ** -beta * np.exp(-(k * small) ** 2 * 0.7) * (1 - np.exp(-(k * big) ** 2 * 1.4))
        f[:, 0] = 0
        a = sf.irfft(f, self.nx)
        return (a / a.std(axis=1, keepdims=True)).astype(np.float32)

    def normal(self, h):
        """Height in metres to an OpenGL normal map."""
        n = np.empty((*h.shape, 3), np.float32)
        n[..., 0] = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) / (2 * self.d)
        n[..., 1] = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * self.d)
        n[..., 2] = 1
        return n / np.linalg.norm(n, axis=-1, keepdims=True)

    def occlusion(self, h, reach=0.04, dirs=8, steps=5):
        """How much sky each point sees, from the height field, looking out to `reach` metres."""
        k = max(1, h.shape[0] // 2048)  # half size is plenty
        g = cv2.resize(h, None, fx=1 / k, fy=1 / k, interpolation=cv2.INTER_AREA) if k > 1 else h
        d, vis = self.d * k, np.zeros_like(g)
        for a in np.arange(dirs) * 2 * np.pi / dirs:
            top = np.zeros_like(g)
            for r in np.geomspace(1, max(2, reach / d), steps):
                i, j = round(r * np.sin(a)), round(r * np.cos(a))
                if i or j:
                    np.maximum(top, (np.roll(g, (i, j), (0, 1)) - g) / (np.hypot(i, j) * d), out=top)
            vis += 1 / (1 + top * top)
        vis /= dirs
        return cv2.resize(vis, (h.shape[1], h.shape[0]), interpolation=cv2.INTER_LINEAR) if k > 1 else vis

    def blur(self, a, metres):
        return gaussian_filter(a, metres / self.d, mode="wrap")

    def shrink(self, a):
        """Back to the final pixel size."""
        s = self.ss
        if s == 1 or a.shape[0] != self.ny:
            return a
        return a.reshape(self.ny // s, s, self.nx // s, s, -1).mean((1, 3)).squeeze()

    def spread(self, ident, repeats, tone=1.0, move=(0.0, 0.0), turn=0):
        """One scan laid `repeats` times across the tile."""
        s, o, p = scan(ident, turn), Scan(), self.w / repeats
        size = max(64, round(self.nx / repeats))
        fit = lambda a: cv2.resize(a, (size, size), interpolation=cv2.INTER_AREA) if a.shape[0] > size else a
        for k in "cnarmh":
            setattr(o, k, tap(fit(getattr(s, k)), self.x + move[0] * p, self.y + move[1] * p, p))
        o.c = o.c * tone
        o.n /= np.linalg.norm(o.n, axis=-1, keepdims=True)
        return o

    def scatter(self, ident, repeats, seeds=3, soft=0.12, patch=0.5, turn=0, clean=0.0):
        """The same scan at several offsets, joined along its own relief, so that repeats do not show.
        `clean` keeps to the parts without dark marks."""
        r = self.rng("scatter-" + ident)
        best = None
        for i in range(seeds):
            s = self.spread(ident, repeats, move=tuple(r.random(2)), turn=turn)
            w = s.h * 0.5 + self.noise(f"patch-{ident}-{i}", self.w, patch * 0.4) * 0.35
            if clean:
                w = w - clean * self.blur(np.clip(0.75 - self.blur(even(grey(s.c), 0.15 / self.d), 0.006), 0, 1), 0.03)
            if best is None:
                best, top = s, w
                continue
            t = step(-soft, soft, w - top)
            for k in "cnarmh":
                setattr(best, k, mix(getattr(best, k), getattr(s, k), t))
            top = np.maximum(top, w)
        best.n /= np.linalg.norm(best.n, axis=-1, keepdims=True)
        return best


def blend(a, b, t):
    """Lay surface b over surface a where t is 1."""
    o = Scan()
    for k in "cnarmh":
        setattr(o, k, mix(getattr(a, k), getattr(b, k), t))
    o.n /= np.linalg.norm(o.n, axis=-1, keepdims=True)
    return o


def lanes(s, need, period, least=0.8):
    """Offsets up a scan at which a strip `need` metres tall crosses no gap or dark joint. A higher `least`
    keeps out long cracks too."""
    worst = quality(s, need, period)
    return (np.arange(len(worst)) * period / len(worst))[worst >= min(least, np.quantile(worst, 0.93))]


def quality(s, need, period):
    row = gaussian_filter1d(grey(s.c).mean(1), 1.5, mode="wrap")
    tilt = gaussian_filter1d(s.n[..., 1].mean(1), 1.5, mode="wrap")
    n, row = len(row), row / np.median(row) - 2 * np.maximum(np.abs(tilt - np.median(tilt)) - 0.04, 0)
    off = np.arange(n) * period / n
    return row[(-(off[:, None] + np.linspace(-0.003, need + 0.003, 160)) / period * n).astype(int) % n].min(1)


def free(s, period):
    """The widest clear board in a scan, in metres."""
    for need in np.arange(0.36, 0.06, -0.01):
        if quality(s, need, period).max() > 0.8:
            return need
    return 0.06


def toward(c, target, saturation=1.0, contrast=1.0):
    """Shift a linear colour map to a mean colour, keeping its detail."""
    g = grey(c)[..., None]
    c = g + (c - g) * saturation
    d = c / np.maximum(c.mean((0, 1)), 1e-5)
    return np.maximum(rgb(*target) * (d if contrast == 1 else np.maximum(d, 1e-3) ** contrast), 0)


# ---------------------------------------------------------------- writing

def webp(img, path, q):
    im = Image.fromarray(img)
    if shutil.which("cwebp"):
        with tempfile.NamedTemporaryFile(suffix=".png") as f:
            im.save(f.name, compress_level=1)
            path.write_bytes(subprocess.run(["cwebp", "-quiet", "-m", "6", "-q", str(q), "-sharp_yuv", "-alpha_q", "100", f.name, "-o", "-"], check=True, stdout=subprocess.PIPE).stdout)
    else:
        im.save(path, "WEBP", quality=q, method=6)


def write(name):
    fn, o = SETS[name]
    t0, T = time.time(), Tile(name, o["size"], o["px"], o.get("ss", 1))
    m, folder = fn(T), OUT / name
    folder.mkdir(parents=True, exist_ok=True)
    q = dict(zip(("color", "normal", "arm"), (82, 82, 75) if o["px"] > 1024 else (86, 86, 78))) | o.get("quality", {})
    maps, byte = {}, lambda a: np.clip(np.rint(a * 255), 0, 255).astype(np.uint8)
    c = np.clip(T.shrink(m["color"]), 0, 1)
    extra = {k: T.shrink(a) for k, a in m.get("extra", {}).items()}
    mean = np.average(c.reshape(-1, 3), axis=0, weights=extra["mask"].ravel() if "mask" in extra else None)  # of the painted part
    img = byte(srgb(c))
    if "alpha" in m:
        img = np.dstack([img, byte(T.shrink(m["alpha"]))])
    webp(img, folder / "color.webp", q["color"])
    n = T.shrink(m["normal"] if "normal" in m else T.normal(m["height"]))
    n = n / np.linalg.norm(n, axis=-1, keepdims=True)
    webp(byte(n * 0.5 + 0.5), folder / "normal.webp", q["normal"])
    full = lambda a: np.broadcast_to(np.asarray(a, np.float32), (T.ny, T.nx)) if np.ndim(a) < 2 else a
    webp(byte(np.dstack([T.shrink(np.array(full(m.get(k, d)))) for k, d in (("ao", 1), ("rough", 0.8), ("metal", 0))])), folder / "arm.webp", q["arm"])
    maps = {"color": f"{name}/color.webp", "normal": f"{name}/normal.webp", "arm": f"{name}/arm.webp"}
    for k, a in extra.items():
        webp(byte(cv2.resize(a, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA) if a.ndim == 2 else a), folder / f"{k}.webp", q["normal" if a.ndim == 3 else "arm"])
        maps[k.replace("-", "_")] = f"{name}/{k}.webp"
    made = [credit(s) for s in o["scans"]]
    entry = {"tile_m": [round(T.w, 4), round(T.h, 4)], "maps": maps,
             "source_url": ", ".join(c["url"] for c in made) or "scripts/make_materials.py",
             "author": ", ".join(dict.fromkeys(c["author"] for c in made)) or "generated by scripts/make_materials.py",
             "licence": "CC0 1.0", "tintable": o["tint"], "notes": o["notes"],
             "mean": [round(float(v), 4) for v in mean], "px": [T.nx // T.ss, T.ny // T.ss], "sources": made}
    print(f"{name:20} {time.time() - t0:5.1f} s  {sum(f.stat().st_size for f in folder.glob('*.webp')) / 1e6:5.2f} MB", flush=True)
    return name, entry


def material(name, size, px=1024, scans=(), tint=False, notes="", **more):
    def add(fn):
        SETS[name] = (fn, {"size": size if isinstance(size, tuple) else (size, size), "px": px, "scans": scans, "tint": tint, "notes": notes, **more})
        return fn
    return add


# ---------------------------------------------------------------- clapboard

def clapboard(T, state):
    """Horizontal lap siding, 24 courses of 105 mm. The boards, joints and nails are the same in all
    three states, so one can be faded into the next as the paint goes."""
    G = Tile("clapboard", (T.w, T.h), T.px, T.ss)  # shared by the three states
    r, N = G.rng("boards"), 24
    E, studs = G.h / N, (np.arange(6) + 0.5) * G.w / 6
    fresh, bare = state == "fresh", state == "bare"

    # butt joints: always over a stud, never above one another in neighbouring courses
    count = [1, 0, 1, 1, 0, 2, 0, 1, 1, 0, 1, 0, 2, 0, 1, 0, 1, 1, 0, 1, 0, 2, 0, 1]
    used, board, along, gap, boards = [], np.empty((N, G.nx), int), np.empty((N, G.nx), np.float32), np.empty((N, G.nx), np.float32), 0
    for k in range(N):
        near = set(used[-1] if used else []) | set(used[-2] if len(used) > 1 else []) | (set(used[0]) if k == N - 1 else set())
        at = sorted(r.choice([i for i in range(6) if i not in near], count[k], replace=False))
        used.append(at)
        x, cuts = G.x[0], [studs[i] + r.uniform(-0.004, 0.004) for i in at]
        if not cuts:
            board[k], along[k], gap[k], boards = boards, x, 9, boards + 1
            continue
        board[k] = boards + (np.searchsorted(cuts, x) - 1) % len(cuts)
        since = np.stack([(x - c) % G.w for c in cuts])
        along[k], gap[k], boards = since.min(0), np.minimum(since, G.w - since).min(0), boards + len(cuts)
    pick = lambda lo, hi: r.uniform(lo, hi, boards).astype(np.float32)
    tone, du, thick, drop, cup, luck, warm = pick(-1, 1), pick(0, 9), pick(-1, 1), pick(-1, 1), pick(-1, 1), pick(-1, 1), pick(-1, 1)

    # where every pixel is: its board, height above the board's own butt, and distance below the butt above
    wob = G.line("wobble", 1.6, 0.25, 1.2, N) * (0.0009 if fresh else 0.0014) + G.line("nibble", 0.08, 0.004, 0.5, N) * (0.00005 if fresh else 0.00022)
    butt = np.arange(N)[:, None] * E + drop[board] * 0.0008 + wob
    k0, col = np.floor(G.y[:, 0] / E).astype(int)[:, None], np.arange(G.nx)[None, :]
    at = lambda k: butt[k % N, col] + (k // N) * G.h
    K = np.broadcast_to(k0, (G.ny, G.nx))
    K = K - (G.y < at(K)) + (G.y >= at(K + 1))
    s, below = (G.y - at(K)).astype(np.float32), (at(K + 1) - G.y).astype(np.float32)
    b, xl, joint = board[K % N, col], along[K % N, col], gap[K % N, col]
    nail = np.full(b.shape, 9, np.float32)
    streak = np.zeros(b.shape, np.float32)
    nx, ny = r.normal(0, 0.004, (N, 6)), 0.021 + r.normal(0, 0.0025, (N, 6))
    seep = r.random((N, 6)) ** 1.5
    for i, st in enumerate(studs):
        dx, dy = G.x - st - nx[K % N, i], s - ny[K % N, i]
        nail = np.minimum(nail, np.hypot(dx, dy))
        run = np.exp(-(dx / (0.003 + 0.05 * np.maximum(-dy, 0))) ** 2) * np.where(dy < 0, 1, np.exp(-(dy / 0.004) ** 2))
        streak = np.maximum(streak, run * seep[K % N, i])

    # shape: tapered boards, each lying on the one below
    rise = 1 - s / E
    h = (0.011 + 0.0012 * thick[b]) * rise + 0.0007 * cup[b] * np.sin(np.pi * np.clip(s / E, 0, 1))
    h -= 0.0006 * np.exp(-(s / 0.0012) ** 2)  # eased bottom edge
    h -= 0.006 * step(0.0011 if fresh else 0.0017, 0.0004, joint) * (0.45 if fresh else 1)
    h += (0 if fresh else 0.0016) * np.exp(-joint / 0.05) * (0.3 + 0.7 * luck[b]) * rise
    h += G.noise("bow", 1.2, 0.2, 1.4) * 0.0008

    P = 1.26  # scans repeat twice across the tile, so boards without a joint still close up
    whole = joint < 5
    strip = lambda sc, least=0.8: r.choice(lanes(sc, E, P, least), boards).astype(np.float32)[b] + s
    u = xl + du[b] * whole + du[b].round() * P / 2 * ~whole
    fine = G.noise("brush", 0.012, 0.0012, 0.3, along=45)
    soot = np.exp(-below / 0.02) * (0.5 + 0.5 * step(-1, 1.5, G.noise("soot", 0.5, 0.01, 0.9, up=0.4)))
    drip = step(0.2, 2.2, G.noise("drip", 0.5, 0.006, 0.7, up=14))
    # contact shadow and grime under each lap, set so that a wall seen at 50 px/m has the line contrast of photo 2714
    lap = 1 - 0.80 * np.exp(-(below / (0.0108 + 0.0012 * G.line("lap", 0.8, 0.03, 0.8, N)[K % N, col])) ** 4) - 0.18 * np.exp(-below / 0.016)
    if not bare:
        coat = scan("acg:PaintedWood009A")
        v = strip(coat, 0.96)
        d, n = tap(even(grey(coat.c), 24), u, v, P), tap(coat.n, u, v, P)
        paint = 0.74 * (1 + 0.045 * tone[b]) * (1 + 0.25 * (d - 1)) * (1 + 0.012 * fine)
        paint *= (1 - 0.10 * soot) * (1 - 0.035 * drip)
        paint = paint[..., None] * mix(rgb(1, 1, 1), rgb(1, 0.975, 0.93), 0.4 * soot + 0.25 * drip)
    if fresh:
        dot = np.exp(-(nail / 0.0033) ** 2)
        h += 0.00003 * fine - 0.0003 * dot
        c = paint * ((1 - 0.10 * dot) * (1 - 0.5 * step(0.0013, 0.0005, joint)))[..., None]
        rough = 0.46 + 0.02 * fine + 0.18 * soot + 0.05 * drip + 0.03 * tone[b]
        return {"color": c * lap[..., None], "normal": bump(G.normal(h), lean(n, 0.35)), "ao": G.occlusion(h, 0.03), "rough": rough}

    # weathered wood: silver where rain and sun reach it, browner in the shelter of the lap, black below the nails
    old = scan("brown_planks_03", 1)
    v = strip(old)
    wood = toward(tap(old.c, u, v, P), (0.27, 0.255, 0.232), 0.55, 0.9) * (1 + 0.16 * tone[b])[..., None]
    wood *= mix(rgb(1, 1, 1), rgb(0.80, 0.68, 0.54), np.clip(1.1 * np.exp(-(below / 0.016) ** 1.5) + 0.35 * np.clip(warm[b], 0, 1), 0, 1))
    wood *= (1 - 0.6 * streak)[..., None] * (1 + 0.18 * np.exp(-s / 0.008))[..., None]
    wn = tap(old.n, u, v, P)
    crack = G.noise("check", 0.16, 0.003, 0.8, along=16)
    split = step(0.05, 0.012, np.abs(crack)) * step(0.5, 1.6, G.noise("checks", 0.8, 0.1, 1.0, along=2.5) + 0.8 * np.exp(-joint / 0.06))
    head = step(0.0032, 0.0022, nail)
    if bare:
        wood *= (1 - 0.75 * split)[..., None] * (1 - 0.12 * drip)[..., None]
        wood = mix(wood, wood * rgb(0.72, 0.86, 0.55), 0.5 * soot * step(0.3, 1.5, G.noise("green", 0.9, 0.05, 1)))
        wood = mix(wood, rgb(0.075, 0.04, 0.024), head)
        h += 0.0006 * head - 0.0012 * split
        return {"color": wood * lap[..., None], "normal": bump(G.normal(h), lean(wn, 1.1)), "ao": G.occlusion(h, 0.03) * (1 - 0.4 * split), "rough": 0.9 - 0.12 * head + 0.04 * drip}

    # peeling: paint fails first along the bottom edge, at joints and nails and where the scan is worn through
    thin = scan("acg:PaintedWood009B").c
    thin = (thin[..., 1] - 0.5 * (thin[..., 0] + thin[..., 2])) / grey(thin)
    lo, hi = np.quantile(thin, (0.1, 0.9))
    hold = 0.34 * np.clip(tap(np.clip((thin - lo) / (hi - lo), -0.2, 1.2), u, v, P) * 2 - 1, -1, 1)
    hold += 0.42 * G.noise("flake", 0.10, 0.0025, 0.75, along=5) + 0.17 * G.noise("failing", 0.7, 0.10, 0.7, along=2) + 0.20 * luck[b]
    hold -= 1.0 * np.exp(-s / 0.009) + 0.7 * np.exp(-joint / 0.018) + 0.8 * np.exp(-nail / 0.007)
    hold += 0.5 * np.exp(-below / 0.015) + 0.62
    keep, coat2 = step(-0.03, 0.03, hold), step(-0.03, 0.03, hold + 0.13)
    craze = step(0.045, 0.012, np.abs(G.noise("craze", 0.06, 0.0022, 0.7, along=9))) * step(1.1, 0.2, hold) * keep
    paint *= mix(rgb(1, 1, 1), rgb(0.90, 0.86, 0.79), 0.5 + 0.5 * drip) * (1 - 0.55 * craze)[..., None]
    primer = (0.60 * (0.9 + 0.1 * d))[..., None] * rgb(1, 0.955, 0.87)
    c = mix(mix(wood * (1 - 0.7 * split)[..., None], primer, coat2), paint, keep)
    rust = np.clip(1.3 * np.exp(-(nail / 0.005) ** 2) + 0.75 * streak, 0, 1)
    c = mix(c, c * rgb(0.62, 0.36, 0.20), 0.75 * rust)
    c = mix(c, rgb(0.11, 0.05, 0.027), head)
    lift = keep * (1 - G.blur(keep, 0.0022))  # paint curls up at its edges
    h += 0.00022 * coat2 + 0.0003 * keep + 0.0006 * lift - 0.0004 * craze - 0.0009 * split * (1 - coat2) + 0.0005 * head
    c *= (1 - 0.35 * np.roll(lift, 3, 0) * (1 - keep))[..., None]
    rough = mix(0.92, 0.70 + 0.08 * drip + 0.10 * soot, keep)
    return {"color": c * lap[..., None], "normal": bump(G.normal(h), mix(wn, lean(n, 0.6), keep)), "ao": G.occlusion(h, 0.03), "rough": rough, "extra": {"mask": keep * (1 - 0.7 * rust) * (1 - head)}}


FINE = {"color": 92, "normal": 93, "arm": 85}  # smooth surfaces, where coarse encoding would wipe out the brush marks
CLAP = "Lap siding, 24 courses of 105 mm (exposure measured at 96-110 mm on photos 2714 and 2717; 105 is the middle). Horizontal, v up the wall. Butt joints, nail spacing (420 mm) and board lengths are assumed. "
material("clapboard-fresh", 2.52, 2048, ["acg:PaintedWood009A"], True, CLAP + "Sound oil paint, neutral so it can be tinted.", ss=2, quality=FINE)(lambda T: clapboard(T, "fresh"))
material("clapboard-worn", 2.52, 2048, ["acg:PaintedWood009A", "acg:PaintedWood009B", "brown_planks_03"], True, CLAP + "Cracked and peeling paint.", ss=2)(lambda T: clapboard(T, "worn"))
material("clapboard-bare", 2.52, 2048, ["brown_planks_03"], True, CLAP + "Unpainted, silvered.", ss=2)(lambda T: clapboard(T, "bare"))

# ---------------------------------------------------------------- shingles and slates

def courses(T, G, N, widths, split, slip, skew, nibble, sway):
    """Lay N courses of separate pieces, each overlapping the one below. Returns per-pixel arrays:
    piece number, height above its own butt, distance below the butt above, position across it (0..1),
    whether we look into an open joint, how close the joint above is, and the number of pieces."""
    r, E, x = G.rng("layout"), T.h / N, T.x[0]
    ident, across, joint, wide, lean_, pieces, before = [], [], [], [], [], 0, None
    for k in range(N):
        best = None
        for _ in range(60):  # keep joints of neighbouring courses apart, as a roofer would
            w = widths(r)
            w *= T.w / w.sum()
            cut = (np.cumsum(w) + r.random() * T.w) % T.w
            apart = 1 if before is None else min(np.abs((c - before + T.w / 2) % T.w - T.w / 2).min() for c in cut)
            if best is None or apart > best[0]:
                best = (apart, np.sort(cut))
        cut = before = best[1]
        i = (np.searchsorted(cut, x) - 1) % len(cut)
        w = np.diff(np.append(cut, cut[0] + T.w))
        since = (x - cut[i]) % T.w
        gap = r.uniform(*split, len(cut))
        ident.append(pieces + i), across.append(since / w[i])
        joint.append(np.minimum(since - gap[i] / 2, w[i] - since - gap[(i + 1) % len(cut)] / 2)), wide.append(w[i])
        lean_.append(np.interp(x, cut, r.normal(0, sway, len(cut)), period=T.w))  # every joint leans its own way
        pieces += len(cut)
    ident, across, joint, wide, lean_ = np.array(ident), *(np.array(a, np.float32) for a in (across, joint, wide, lean_))
    drop, turn = slip(r, pieces).astype(np.float32), r.normal(0, skew, pieces).astype(np.float32)
    butt = np.arange(N)[:, None] * E + drop[ident] + turn[ident] * (across - 0.5) * wide + T.line("nibble", 0.05, 0.003, 0.6, N) * nibble
    k0, own = np.floor(T.y / E).astype(int), np.arange(T.nx)[None, :]
    def col(k):
        return np.floor((T.x - lean_[k % N, own] * (T.y - k * E)) / T.d).astype(int) % T.nx
    out = {k: np.zeros((T.ny, T.nx), np.float32) for k in ("s", "below", "u", "edge")}
    K, open_ = np.full((T.ny, T.nx), -99), np.zeros((T.ny, T.nx), bool)
    at = lambda k: butt[k % N, col(k)] + (k // N) * T.h
    for q in (1, 0, -1, -2, -3):
        k = np.broadcast_to(k0 + q, K.shape)
        over, solid = T.y >= at(k), joint[k % N, col(k)] > 0
        new = (K == -99) & over & solid
        open_ |= (K == -99) & over & ~solid
        K = np.where(new, k, K)
    above, c = at(K + 1) - T.y, col(K)
    out["s"], out["below"] = (T.y - at(K)).astype(np.float32), np.maximum(np.where(above > 0, above, at(K + 2) - T.y), 0).astype(np.float32)
    out["u"], out["edge"], out["open"] = across[K % N, c], joint[K % N, c], open_
    out["over"] = ident[(K + 1) % N, col(K + 1)]  # the piece above, whose butt throws the shadow
    out["drain"] = np.exp(-(np.maximum(joint[(K + 1) % N, col(K + 1)], 0) / 0.007) ** 2)
    return ident[K % N, c], out, pieces


def shingles(T, old):
    """Sawn shingles, 16 courses of 125 mm; the same layout new and old."""
    G = Tile("shingle", (T.w, T.h), T.px, T.ss)
    E = T.h / 16
    b, o, n = courses(T, G, 16, lambda r: np.clip(r.lognormal(np.log(0.104), 0.28, r.integers(17, 21)), 0.06, 0.17),
                      (0.0008, 0.0030) if old else (0.001, 0.003),
                      (lambda r, n: r.normal(0, 0.0045, n) - 0.022 * (r.random(n) < 0.025)) if old else (lambda r, n: r.normal(0, 0.0014, n)),
                      0.022 if old else 0.006, 0.0007 if old else 0.00025, 0.022 if old else 0.008)
    r = G.rng("pieces")
    s, below, u, open_ = o["s"], o["below"], o["u"], o["open"]
    any_ = lambda lo=-1, hi=1: r.uniform(lo, hi, n).astype(np.float32)[b]
    curls = r.random(n).astype(np.float32)
    tone, warm, curl, cup, twist, thick, over = any_(), any_(), curls[b], any_(), any_(), any_(), curls[o["over"]]
    side = 2 * u - 1
    h = (0.0105 + 0.0018 * thick) * (1 - s / (E * 1.04))
    if old:
        h += 0.013 * curl ** 2 * np.exp(-s / 0.028) + 0.0042 * cup * (side ** 2 - 0.33) * np.exp(-s / 0.06) + 0.0032 * twist * side * np.exp(-s / 0.05)
    h -= 0.0009 * np.exp(-(s / 0.002) ** 2) + 0.001 * np.exp(-np.maximum(o["edge"], 0) / 0.0015) + (0.0025 if old else 0.004) * open_
    wood = scan("acg:WoodSiding011")
    pu, pv = any_(0, 1.4) + T.x, r.choice(lanes(wood, 0.135, 1.4), n).astype(np.float32)[b] + np.clip(s, 0, 0.135)
    c, nw = tap(even(wood.c, 40), pu, pv, 1.4), tap(wood.n, pu, pv, 1.4)
    split = step(0.045, 0.01, np.abs(T.noise("split", 0.06, 0.002, 0.8, up=9))) * step(0.9, 2.0, T.noise("splits", 0.25, 0.04, 1, up=2) + (0.5 if old else -0.6))
    if old:  # a curled butt throws a longer shadow, which is what breaks the courses into dashes in the photographs
        dash = np.clip(1.15 * over ** 1.6 + 0.30 * T.noise("dash", 0.14, 0.02, 0.8), 0, 1.4)
        shade = 1 - (0.64 + 0.20 * np.minimum(dash, 1)) * np.exp(-(below / (0.0062 + 0.0195 * dash)) ** 3) - 0.12 * np.exp(-below / 0.02)
    else:
        shade = 1 - 0.80 * np.exp(-(below / 0.0095) ** 3) - 0.16 * np.exp(-below / 0.02)
    shade *= 1 - (0.3 if old else 0.5) * open_
    if old:
        silver = toward(c, (0.235, 0.226, 0.207), 0.5, 1.2) * (1 + 0.08 * tone)[..., None]
        silver *= np.where(any_(0, 1) < 0.03, 0.72, 1)[..., None]
        silver *= mix(rgb(1.05, 1.03, 1.0), rgb(0.70, 0.60, 0.48), np.clip(np.exp(-(below / 0.022) ** 1.3) + 0.3 * np.clip(warm, 0, 1), 0, 1))
        silver *= (1 - 0.28 * o["drain"] * np.exp(-below / 0.06))[..., None]
        moss = step(0.55, 1.25, T.noise("moss", 1.1, 0.15, 1.0) * 0.7 + 0.4 * T.noise("tuft", 0.07, 0.003, 0.9) + 1.5 * np.exp(-below / 0.012) + 0.8 * open_ + 0.7 * np.exp(-s / 0.006) - 0.85)
        spot = step(1.75, 2.1, T.noise("lichen", 0.035, 0.007, 0.4) + 0.5 * T.noise("lichens", 0.8, 0.2, 1)) * (1 - moss)
        c = silver * (1 - 0.7 * split)[..., None]
        c = mix(c, rgb(0.40, 0.42, 0.34), 0.55 * spot)
        c = mix(c, rgb(0.062, 0.062, 0.027) * (1 + 0.3 * T.noise("mossy", 0.03, 0.002, 0.6))[..., None], 0.85 * moss)
        h += moss * (0.0022 + 0.0005 * T.noise("mossy", 0.03, 0.002, 0.6)) - 0.0015 * split
        rough = 0.9 + 0.05 * moss
    else:
        fresh = mix(rgb(0.33, 0.225, 0.135), rgb(0.40, 0.31, 0.21), np.clip(0.5 + 0.5 * warm, 0, 1)) * toward(c, (1, 1, 1), 0.35, 1.0)
        c = fresh * (1 + 0.15 * tone)[..., None] * (1 - 0.5 * split)[..., None]
        c = mix(c, grey(c)[..., None] * rgb(0.95, 0.92, 0.86), 0.35 * np.exp(-s / 0.05))
        c *= mix(rgb(1, 1, 1), rgb(0.86, 0.78, 0.70), np.exp(-below / 0.02))
        rough = 0.82
        h -= 0.0008 * split
    return {"color": np.clip(c, 0, 1) * shade[..., None], "normal": bump(T.normal(h), lean(nw, 1.2 if old else 0.7)), "ao": T.occlusion(h, 0.05) * (1 - 0.35 * open_), "rough": rough}


SHIN = "Sawn wood shingles, 16 courses of 125 mm (measured at about 120-124 mm on photos 2714 and 2717), 60-170 mm wide. v runs up the slope. Same layout as its pair. "
material("shingle-new", 2.0, 1024, ["acg:WoodSiding011"], True, SHIN + "Fresh softwood colour is a guess.", ss=2)(lambda T: shingles(T, False))
material("shingle-old", 2.0, 1024, ["acg:WoodSiding011"], True, SHIN + "Silvered, curled and slipped, with a little moss.", ss=2)(lambda T: shingles(T, True))

def slates(T):
    """Slates about 255 mm wide laid half-bond at a 204 mm gauge, with a riven face."""
    E = T.h / 10
    b, o, n = courses(T, T, 10, lambda r: np.full(8, 0.255) + r.normal(0, 0.004, 8), (0.0015, 0.0035),
                      lambda r, n: r.normal(0, 0.0012, n) - 0.012 * (r.random(n) < 0.03), 0.005, 0.0006, 0.005)
    r = T.rng("pieces")
    s, below, u = o["s"], o["below"], o["u"]
    any_ = lambda lo=-1, hi=1: r.uniform(lo, hi, n).astype(np.float32)[b]
    kind, tone, tip = any_(0, 1), any_(), any_()
    riven = T.noise("riven", 0.35, 0.004, 1.15, up=1.8) + 1.2 * any_()
    terrace = np.round(riven * 2.2) / 2.2  # the face splits in thin steps
    h = 0.0062 * (1 - s / (E * 1.04)) + 0.0011 * tip * (2 * u - 1) * np.exp(-s / 0.1) + 0.00045 * T.blur(terrace, 0.0012) + 0.00016 * T.noise("grain", 0.012, 0.002, 0.4)
    h -= 0.0012 * np.exp(-(s / 0.002) ** 2) * (1 + 0.8 * T.noise("chip", 0.03, 0.003, 0.6)) + 0.003 * o["open"]
    c = np.where((kind < 0.84)[..., None], rgb(0.092, 0.099, 0.110), np.where((kind < 0.95)[..., None], rgb(0.101, 0.093, 0.101), rgb(0.097, 0.104, 0.101)))
    c = c * (1 + 0.16 * tone + 0.09 * T.noise("tone", 0.3, 0.004, 1.1, up=1.5) + 0.05 * T.noise("speck", 0.01, 0.002, 0.3))[..., None]
    c = mix(c, rgb(0.20, 0.205, 0.20), 0.30 * step(0.2, 2.2, T.noise("bloom", 0.4, 0.01, 1.0, up=2.5)))
    c = mix(c, rgb(0.28, 0.285, 0.25), 0.4 * step(2.25, 2.7, T.noise("lichen", 0.04, 0.006, 0.5) + 0.55 * T.noise("lichens", 0.9, 0.2, 1)))
    c = mix(c, rgb(0.05, 0.05, 0.03), 0.5 * np.exp(-below / 0.007) * step(-0.3, 1.2, T.noise("moss", 0.5, 0.02, 0.9)))
    shade = (1 - 0.78 * np.exp(-(below / 0.0062) ** 3) - 0.14 * np.exp(-below / 0.013)) * (1 - 0.6 * o["open"])
    return {"color": np.maximum(c, 0.01) * shade[..., None], "height": h, "ao": T.occlusion(h, 0.04) * (1 - 0.5 * o["open"]), "rough": 0.62 + 0.07 * T.noise("rough", 0.3, 0.01, 1)}


material("slate-roof", 2.04, 1024, tint=True, ss=2, notes="Slates 255 mm wide, 204 mm gauge, half bond, blue-grey with a few purple and green-grey. v runs up the slope. Slate size and colour are guesses.")(slates)


@material("felt-roof", 1.8, 1024, ["tarred_gravel"], True, ss=2,
          notes="Tarred felt in 0.9 m strips lapped down the slope, seams mopped with tar, sand and fine gravel half washed off (Goad's P, composition). v runs up the slope. Battens like those on the long shed in photo 2716 are left to the geometry.")
def felt(T):
    E = T.h / 2
    grit = T.scatter("tarred_gravel", 1)
    edge = T.line("edge", 0.9, 0.05, 1.1, 2) * 0.004
    k = np.floor(T.y / E).astype(int)
    lap = edge[k[:, 0] % 2]
    s = T.y - k * E - lap  # above this strip's lower edge
    s = np.where(s < 0, s + E, s)
    below = E - s
    ruck = T.noise("ruck", 0.5, 0.05, 1.3, along=0.45, up=2.2)
    blister = step(1.3, 2.4, T.noise("blister", 0.4, 0.09, 1.0))
    seam = np.exp(-((s - 0.028) / (0.030 + 0.008 * T.line("smear", 0.5, 0.03, 0.9))) ** 4)
    seam *= 0.75 + 0.25 * step(-0.5, 0.5, T.noise("brushed", 0.12, 0.006, 0.7, along=6))
    bald = step(0.25, 1.35, T.noise("bald", 0.7, 0.03, 1.0, up=1.8))
    h = 0.0032 * step(0, 0.002, s) * step(0.10, 0.02, s) + 0.0016 * ruck + 0.004 * blister + 0.0012 * seam
    h += (grit.h - 0.5) * 0.0030 * (1 - 0.8 * seam) * (1 - 0.6 * bald)
    g = grey(grit.c)
    grain = np.clip(g / np.median(g) - 1.25, 0, 3)
    c = 0.052 * (1 + 0.18 * T.noise("tone", 0.9, 0.02, 1.0)) * (1 - 0.25 * bald) * (0.8 + 0.2 * even(g, 12))
    c = c[..., None] * rgb(1.0, 0.985, 0.95) + (0.055 * np.minimum(grain, 2.2) * (1 - 0.85 * seam) * (1 - 0.7 * bald))[..., None] * rgb(1, 0.95, 0.86)
    dust = step(-0.5, 1.8, T.noise("dust", 0.5, 0.02, 1.0, up=3))
    c = mix(c, rgb(0.135, 0.128, 0.115), 0.45 * dust * (1 - seam))
    c = mix(c, rgb(0.020, 0.019, 0.018), 0.8 * seam)
    c *= (1 - 0.5 * np.exp(-(below / 0.004) ** 2))[..., None]
    tack = np.min([np.hypot((T.x - i * 0.075 + 0.02 + T.w / 2) % T.w - T.w / 2, s - 0.018) for i in range(24)], 0)
    h += 0.0012 * np.exp(-(tack / 0.005) ** 4)
    return {"color": c, "normal": bump(T.normal(h), lean(grit.n, 0.7 * (1 - 0.8 * seam)[..., None])), "ao": T.occlusion(h, 0.03), "rough": 0.90 - 0.42 * seam - 0.16 * bald}


@material("metal-roof", 2.0, 1024, ["acg:Metal024"], True, ss=2,
          notes="Sheet iron in 0.5 m pans with standing seams up the slope and flat cross seams every 0.67 m, dulled, rusting at the seams (Goad's angle mark). v runs up the slope. Pan size is a guess.")
def tin(T):
    m = T.spread("acg:Metal024", 2)
    m2 = T.spread("acg:Metal024", 1, move=(0.3, 0.6))
    pan = np.floor(T.x / 0.5).astype(int)
    dx = np.abs((T.x + 0.25) % 0.5 - 0.25)
    dy = np.abs((T.y + np.where(pan % 2, T.h / 6, 0) + T.h / 6) % (T.h / 3) - T.h / 6)
    ridge = step(0.0062, 0.0038, dx)
    cross = step(0.012, 0.009, dy) * (1 - ridge)
    h = 0.018 * ridge + 0.0013 * cross + 0.0016 * T.noise("oilcan", 0.5, 0.11, 1.2) + 0.00007 * T.noise("dent", 0.05, 0.01, 0.9)
    near = 0.9 * np.exp(-dx / 0.02) + 1.1 * np.exp(-dy / 0.018) * (0.4 + 0.6 * step(-0.5, 1, T.noise("weep", 0.3, 0.02, 1)))
    run = T.noise("run", 0.5, 0.004, 0.9, up=9)
    red = np.clip((m.c[..., 0] - m.c[..., 2]) / np.maximum(grey(m.c), 0.02), 0, 2)
    rust = step(0.75, 1.5, 0.55 * red + near + 0.42 * run + 0.35 * T.noise("patch", 1.2, 0.1, 1.2) - 0.1)
    skin = toward(mix(m.c, m2.c, 0.35), (0.25, 0.255, 0.26), 0.15, 0.7) * (1 + 0.05 * T.noise("sheet", 0.8, 0.05, 1.2))[..., None]
    iron = mix(rgb(0.13, 0.052, 0.022), rgb(0.20, 0.085, 0.032), np.clip(0.5 + 0.35 * T.noise("rusty", 0.06, 0.003, 0.8), 0, 1))
    c = mix(skin, iron, 0.88 * rust) * (1 - 0.35 * np.exp(-((dx - 0.007) / 0.004) ** 2) * (1 - ridge) - 0.2 * np.exp(-((dy - 0.0135) / 0.003) ** 2))[..., None]
    return {"color": c, "normal": bump(T.normal(h), lean(m.n, 0.18)), "ao": T.occlusion(h, 0.04), "rough": mix(0.46 + 0.15 * (m.r - 0.5), 0.88, rust), "metal": 0.55 * (1 - rust)}


# ---------------------------------------------------------------- masonry

@material("brick-red", 2.0, 1024, ["medieval_red_brick"], True,
          notes="Common red brick, 67 mm courses, pale lime mortar as on Water Street in photo 2702. Hue is a guess; the photographs are black and white.")
def brick(T):
    m = T.spread("medieval_red_brick", 1)
    return {"color": toward(m.c, (0.205, 0.108, 0.074), 0.9), "normal": m.n, "ao": m.a, "rough": m.r}


@material("brick-painted", 2.0, 1024, ["medieval_red_brick"], True,
          notes="The same wall as brick-red under old white paint, flaking off brick by brick as on the Jim Gay laundry (1965). mask is white where paint is left: tint only there.")
def brick_painted(T):
    m = T.spread("medieval_red_brick", 1)
    hm = T.blur(m.h, 0.003)
    solid = hm > gaussian_filter(m.h, 40, mode="wrap") - 0.02
    pad, cut = lambda a: np.pad(a, 64, mode="wrap"), np.s_[64:-64, 64:-64]
    solid = distance_transform_edt(pad(solid))[cut] * T.d > 0.004
    ids, n = label(solid)
    for a, b in ((ids[0], ids[-1]), (ids[:, 0], ids[:, -1])):  # bricks cut by the tile edge are one brick
        for i, j in {(i, j) for i, j in zip(a, b) if i and j and i != j}:
            ids[ids == max(i, j)] = min(i, j)
    r = T.rng("bricks")
    luck = r.uniform(-1, 1, n + 1).astype(np.float32)
    luck[0] = 0.75
    wide = pad(ids)
    near = distance_transform_edt(wide == 0, return_indices=True)[1]
    per = T.blur(luck[wide[near[0], near[1]]][cut], 0.0022)
    hold = 1.05 * per + 0.32 * T.noise("patch", 0.6, 0.12, 0.8) + 0.22 * T.noise("flake", 0.09, 0.004, 1.2) + 0.80
    keep, under = step(-0.04, 0.04, hold), step(-0.04, 0.04, hold + 0.16)
    dirt = step(-0.2, 2.0, T.noise("streak", 0.5, 0.01, 0.9, up=6))
    paint = (0.72 * (0.93 + 0.07 * even(grey(m.c), 10)) * (1 - 0.10 * dirt) * (0.86 + 0.14 * m.a))[..., None] * mix(rgb(1, 1, 1), rgb(1, 0.965, 0.90), 0.3 + 0.5 * dirt)
    craze = step(0.05, 0.015, np.abs(T.noise("craze", 0.05, 0.004, 0.6))) * step(1.0, 0.1, hold) * keep
    c = mix(mix(m.c, m.c * 0.55 + 0.20, 0.6 * under), paint * (1 - 0.35 * craze)[..., None], keep)
    lift = keep * (1 - T.blur(keep, 0.004))
    h = 0.0004 * keep + 0.0008 * lift - 0.0003 * craze
    return {"color": c, "normal": bump(T.normal(h), lean(m.n, (1 - 0.35 * keep)[..., None])), "ao": m.a, "rough": mix(m.r, 0.72, keep), "extra": {"mask": keep}}


@material("stone-rubble", 2.0, 1024, ["castle_wall_varriation"],
          notes="Rubble of split grey-green and rusty slate in lime mortar.")
def rubble(T):
    m = T.spread("castle_wall_varriation", 1)
    return {"color": toward(m.c, (0.205, 0.186, 0.152), 0.62), "normal": m.n, "ao": m.a, "rough": m.r}


@material("stone-ashlar", 2.0, 1024, ["medieval_blocks_03"], True,
          notes="Squared, coursed blocks, shifted to the grey of Newfoundland granite and freestone dressings (the colour is a guess).")
def ashlar(T):
    m = T.spread("medieval_blocks_03", 1)
    n = np.stack([-m.n[..., 1], m.n[..., 0], m.n[..., 2]], -1)  # this scan's normal map is a quarter turn off its own picture
    return {"color": toward(m.c, (0.265, 0.254, 0.235), 0.35, 0.9), "normal": lean(n, 0.75), "ao": m.a, "rough": m.r}


@material("concrete-old", 2.0, 1024, ["concrete_layers_02"], True,
          notes="Board-marked concrete of the 1920s, stained. Board marks run along u.")
def concrete(T):
    m = T.spread("concrete_layers_02", 1)
    return {"color": toward(m.c, (0.27, 0.262, 0.245), 0.5), "normal": m.n, "ao": m.a, "rough": m.r}


@material("roughcast", 1.23, 1024, ["rough_concrete"], True, notes="Coarse lime or cement render, neutral so it can be tinted.")
def roughcast(T):
    m = T.spread("rough_concrete", 1)
    return {"color": toward(m.c, (0.52, 0.51, 0.485), 0.4, 0.8), "normal": lean(m.n, 0.6), "ao": m.a, "rough": np.clip(m.r, 0.75, 1)}

# ---------------------------------------------------------------- streets

def wander(T, key, centre, sway, half, big=3.0):
    """Offset from a line that wanders up the tile, in units of its half width."""
    f = sf.rfft(T.rng(key).standard_normal(T.ny))
    k = sf.rfftfreq(T.ny, T.d)
    f *= np.exp(-(k * 0.7) ** 2) * (k > 0.5 / big)
    a = sf.irfft(f, T.ny).astype(np.float32)
    return ((T.x - centre - sway * (a / a.std())[:, None] + T.w / 2) % T.w - T.w / 2) / half


def stamp(T, field, cx, cy, size, fn, how):
    """Combine a small shape into a field at (cx, cy), wrapping round the edges."""
    n = int(size / T.d) + 2
    i, j = round((T.h - cy) / T.d), round(cx / T.d)
    k = np.arange(-n, n + 1)
    at = np.ix_((i + k) % T.ny, (j + k) % T.nx)
    field[at] = how(field[at], fn(k[None, :] * T.d, -k[:, None] * T.d))


def hoofs(T, count, centre, spread, key="hoofs", size=1.0):
    """Shod hoof prints, 1 at full depth, with a slight rim (negative), mostly near a line up the tile."""
    f, r = np.zeros((T.ny, T.nx), np.float32), T.rng(key)
    for _ in range(count):
        a, w, deep, lean_ = r.normal(0, 0.3) + np.pi * (r.random() < 0.5), size * r.uniform(0.9, 1.12), r.uniform(0.3, 1), r.uniform(-1, 1)

        def print_(x, y):
            u, v = (x * np.cos(a) + y * np.sin(a)) / w, (-x * np.sin(a) + y * np.cos(a)) / w
            e = np.hypot(u / (0.058 + 0.10 * np.minimum(v + 0.02, 0)), v / np.where(v > 0, 0.066, 0.058))
            heel = step(-0.030, -0.048, v)
            ring = step(1.05, 0.86, e) * (1 - 0.72 * step(0.72, 0.50, e)) * (1 - 0.9 * heel * step(0.036, 0.022, np.abs(u)))
            toe = np.clip(0.65 + 5 * v + 3 * lean_ * u, 0.12, 1.1)  # the toe digs in
            return deep * (ring * toe - 0.22 * np.exp(-((e - 1.2) / 0.12) ** 2) * toe)
        stamp(T, f, r.normal(centre, spread) % T.w, r.random() * T.h, 0.11 * w, print_, lambda a, b: np.where(np.abs(b) > np.abs(a), b, a))
    return f * np.clip(0.75 + 0.45 * T.noise(key + "-worn", 0.12, 0.01, 0.9), 0.1, 1.2)


def dung(T, count, key="dung"):
    """Horse droppings: height in metres, and how much of each point they cover."""
    h, r = np.zeros((T.ny, T.nx), np.float32), T.rng(key)
    for _ in range(count):
        cx, cy, flat = r.random() * T.w, r.random() * T.h, r.random() < 0.6
        for _ in range(r.integers(5, 13)):
            R, x0, y0 = r.uniform(0.014, 0.027), r.normal(0, 0.05), r.normal(0, 0.05)
            top = R * (0.28 if flat else 0.75)
            stamp(T, h, (cx + x0) % T.w, (cy + y0) % T.h, R * 1.6, lambda x, y: top * np.sqrt(np.clip(1 - (x * x + y * y) / (R * (1.5 if flat else 1)) ** 2, 0, 1)), np.maximum)
    rag = 0.0035 * T.noise(key + "-rag", 0.03, 0.003, 0.8)
    h = np.where(h > 0, np.maximum(h + rag, 0), 0).astype(np.float32)
    return h, step(0.0002, 0.0025, h)


def straw(T, count, key="straw"):
    m, r = np.zeros((T.ny, T.nx), np.uint8), T.rng(key)
    for _ in range(count):
        x, y, a, l = r.random() * T.nx, r.random() * T.ny, r.random() * np.pi, r.uniform(0.02, 0.09) / T.d
        for ox in (-T.nx, 0, T.nx):
            for oy in (-T.ny, 0, T.ny):
                q = [(x + ox) * 16, (y + oy) * 16, (x + ox + l * np.cos(a)) * 16, (y + oy + l * np.sin(a)) * 16]
                cv2.line(m, (int(q[0]), int(q[1])), (int(q[2]), int(q[3])), 255, 1, cv2.LINE_AA, 4)
    return m.astype(np.float32) / 255


DUNG = rgb(0.088, 0.067, 0.037)


@material("road-dirt", 4.0, 2048, ["pebble_ground_01", "rocks_ground_03", "brown_mud"],
          notes="Packed earth and gravel, pale where dry as in photos 2714 and 2717, with cart tracks (1.44 m apart) running up v, hoof prints, dung and a few damp hollows. Colour is a guess. Lay v along the street.")
def road_dirt(T):
    a, b, c = T.scatter("pebble_ground_01", 3), T.scatter("rocks_ground_03", 2, seeds=4, soft=0.08), T.scatter("brown_mud", 3)
    g = grey(b.c)
    b.c = b.c * (np.minimum(g, 1.7 * np.median(g)) / np.maximum(g, 1e-4))[..., None]  # no pale boulders to give the repeat away
    wheel = sum(k * np.exp(-wander(T, f"w{i}", x, 0.035, 0.050) ** 2) for i, (x, k) in enumerate([(1.28, 1), (2.72, 1), (1.52, 0.55), (2.96, 0.55), (0.75, 0.4), (3.60, 0.4)]))
    lip = sum(np.exp(-((np.abs(wander(T, f"w{i}", x, 0.035, 1.0)) - 0.095) / 0.035) ** 2) for i, x in ((0, 1.28), (1, 2.72)))
    hoof = hoofs(T, 34, 2.0, 0.30) + hoofs(T, 10, 2.0, 1.2, "strays")
    big = T.noise("big", 2.5, 0.25, 1.3)
    loose = step(0.0, 0.9, big * 0.7 + 0.5 * T.noise("loose", 0.4, 0.05, 1) - 0.9 * wheel + 0.6 * lip + (b.h - 0.5) * 1.6)
    ground = blend(a, b, loose)
    level = 0.010 * big - 0.016 * wheel + 0.006 * lip - 0.009 * hoof
    wet = step(0.45, 2.1, -big * 0.75 + 0.45 * T.noise("wet", 0.5, 0.04, 1) + 0.75 * np.minimum(wheel, 1) - 0.1 * loose)
    ground = blend(ground, c, 0.65 * wet * (1 - loose))
    col = toward(ground.c, (0.262, 0.232, 0.192), 0.5)
    col = mix(col, rgb(0.315, 0.283, 0.238) * even(grey(ground.c), 14)[..., None], 0.55 * np.minimum(wheel, 1))
    col *= (1 + 0.07 * T.noise("tone", 1.6, 0.05, 1.1) - 0.10 * np.clip(hoof, 0, 1))[..., None]
    col *= mix(rgb(1, 1, 1), rgb(0.50, 0.45, 0.40), wet)
    h, d = dung(T, 7)
    s = straw(T, 130)
    crumbs = step(1.7, 2.1, T.noise("crumbs", 0.03, 0.006, 0.4) + 0.8 * T.noise("crumbs2", 0.7, 0.1, 1))
    col = mix(col, DUNG * (1 + 0.3 * T.noise("dungc", 0.02, 0.002, 0.4))[..., None], np.maximum(0.9 * d, 0.5 * crumbs))
    col = mix(col, rgb(0.36, 0.29, 0.15), 0.7 * s)
    H = level + (ground.h - 0.5) * 0.012 * (1 - 0.5 * np.minimum(wheel, 1)) + h + 0.0015 * s
    n = bump(T.normal(level + h + 0.0015 * s), lean(ground.n, (0.95 * (1 - 0.45 * np.minimum(wheel, 1)) * (1 - 0.35 * wet) * (1 - 0.6 * d))[..., None]))
    return {"color": col, "normal": n, "ao": np.minimum(ground.a, T.occlusion(H, 0.06)), "rough": 0.93 - 0.38 * wet}


@material("road-mud", 4.0, 2048, ["brown_mud_03", "brown_mud_02"],
          notes="The same street after rain or thaw: churned mud, deep ruts up v, water standing in the hollows (roughness near 0.05 there). New Gower Street was unpaved and deep in mud in 1921 (Evening Telegram, 19 Nov 1921, p. 8). Colour is a guess.")
def road_mud(T):
    m = blend(T.scatter("brown_mud_03", 3, seeds=4), T.scatter("brown_mud_02", 3), step(-0.3, 0.6, T.noise("which", 1.2, 0.1, 1)))
    lines = [(1.28, 1), (2.72, 1), (1.02, 0.7), (2.46, 0.7), (1.70, 0.6), (3.14, 0.6), (0.45, 0.6), (3.72, 0.5)]
    rut = np.clip(sum(k * np.exp(-np.abs(wander(T, f"r{i}", x, 0.07, 0.062)) ** 3) for i, (x, k) in enumerate(lines)), 0, 1.2)
    lip = np.clip(sum(k * np.exp(-((np.abs(wander(T, f"r{i}", x, 0.07, 1.0)) - 0.115) / 0.04) ** 2) for i, (x, k) in enumerate(lines)), 0, 1.2) * (1 - np.minimum(rut, 1))
    hoof = np.clip(hoofs(T, 150, 2.0, 0.6, size=1.15) + hoofs(T, 60, 2.0, 1.4, "strays", 1.2), -0.3, 1)
    big = T.noise("big", 2.2, 0.25, 1.2)
    h = 0.020 * big - 0.050 * rut + 0.022 * lip * (1 + 0.4 * T.noise("lip", 0.2, 0.02, 1)) - 0.026 * hoof + (T.blur(m.h, 0.012) - 0.5) * 0.036 * (1 - 0.6 * np.minimum(rut, 1)) + 0.0036 * T.noise("lumps", 0.18, 0.022, 1.3)
    pool = np.quantile(h, 0.20) + 0.004 * T.noise("pools", 1.5, 0.4, 1)
    deep = pool - h
    water = step(-0.0008, 0.0010, deep)
    damp = np.exp(-np.maximum(-deep, 0) / 0.022)
    s = straw(T, 90)
    c = toward(m.c, (0.100, 0.079, 0.058), 0.7, 0.8) * mix(rgb(1.12, 1.1, 1.08), rgb(0.50, 0.46, 0.42), damp)
    c = mix(c, rgb(0.30, 0.24, 0.12), 0.5 * s * (1 - water))
    c = mix(c, mix(rgb(0.066, 0.050, 0.034), rgb(0.030, 0.024, 0.017), step(0, 0.03, deep)), water)
    n = bump(T.normal(np.where(deep > 0, pool, h) + 0.0008 * s), lean(m.n, (0.30 * (1 - water) * (1 - 0.35 * damp))[..., None]))
    ao = np.minimum(0.5 + 0.5 * m.a, T.occlusion(np.maximum(h, pool), 0.09))
    return {"color": c, "normal": n, "ao": mix(ao, 1, 0.6 * water), "rough": mix(0.68 - 0.36 * damp, 0.05, water)}


@material("macadam", 4.0, 2048, ["rocky_trail", "pebble_ground_01"],
          notes="Broken stone rolled into its own fines, worn smoother in the wheel lines that run up v. Colour is a guess.")
def macadam(T):
    a, b = T.scatter("rocky_trail", 2, seeds=4), T.scatter("pebble_ground_01", 3)
    wear = np.clip(sum(np.exp(-wander(T, f"w{i}", x, 0.05, 0.16) ** 2) for i, x in enumerate((1.25, 2.75))), 0, 1)
    fines = step(-0.1, 0.9, 0.8 * T.noise("fines", 1.4, 0.08, 1.1) + 0.5 * wear - 1.4 * (a.h - 0.5))
    m = blend(a, b, 0.75 * fines)
    c = toward(m.c, (0.205, 0.193, 0.172), 0.30) * (1 + 0.06 * T.noise("tone", 1.8, 0.1, 1.2) + 0.08 * wear)[..., None]
    h, d = dung(T, 4)
    c = mix(c, DUNG, 0.85 * d)
    level = 0.006 * T.noise("big", 2.2, 0.3, 1.3) - 0.006 * wear + h
    return {"color": c, "normal": bump(T.normal(level), lean(m.n, (0.9 * (1 - 0.35 * wear))[..., None])), "ao": m.a, "rough": np.clip(0.92 - 0.12 * wear, 0, 1)}


def pebbles(T, size, key="stones", loose=0.36):
    """Packed round stones: number, distance in from the edge, offset from the centre, and how many."""
    r = T.rng(key)
    nx, ny = round(T.w / size), 2 * round(T.h / size / 0.87 / 2)
    j, i = np.meshgrid(np.arange(nx), np.arange(ny))
    p = np.stack([(j + 0.5 * (i % 2) + loose * r.uniform(-1, 1, j.shape)) * T.w / nx, (i + 0.5 + loose * r.uniform(-1, 1, j.shape)) * T.h / ny], -1).reshape(-1, 2)
    n = len(p)
    every = np.concatenate([p + (a * T.w, b * T.h) for a in (-1, 0, 1) for b in (-1, 0, 1)])
    q = np.stack([T.x + T.noise(key + "x", 0.22, 0.055, 1.2) * 0.004, T.y + T.noise(key + "y", 0.22, 0.055, 1.2) * 0.004], -1)
    d, k = cKDTree(every).query(q.reshape(-1, 2), k=5, workers=4)
    c0 = every[k[:, 0]]
    e = np.stack([(d[:, m] ** 2 - d[:, 0] ** 2) / (2 * np.linalg.norm(every[k[:, m]] - c0, axis=1)) for m in range(1, 5)])
    e = -0.0065 * np.log(np.exp(-e / 0.0065).sum(0))  # round the corners off
    return (k[:, 0] % n).reshape(T.ny, T.nx), e.reshape(T.ny, T.nx).astype(np.float32), (q.reshape(-1, 2) - c0).reshape(T.ny, T.nx, 2).astype(np.float32), n


@material("cobble-gutter", 2.0, 2048, ["brown_mud"],
          notes="Rounded beach cobbles of about 11 cm packed in dirt, as in the strip along the edge of New Gower Street in photo 2714; also the rough cobble paving of the older streets. Stone size read from the photo, colours guessed.")
def cobbles(T):
    b, e, o, n = pebbles(T, 0.112)
    r, bed = T.rng("each"), T.scatter("brown_mud", 2)
    any_ = lambda lo=-1, hi=1: r.uniform(lo, hi, n).astype(np.float32)[b]
    a, long_, R = any_(0, np.pi), any_(1.0, 1.28), any_(0.052, 0.066)  # beach stones: an oval inside each cell
    oval = R - np.hypot((o[..., 0] * np.cos(a) + o[..., 1] * np.sin(a)) / long_, (o[..., 1] * np.cos(a) - o[..., 0] * np.sin(a)) * long_)
    e = -0.006 * np.log(np.exp(-e / 0.006) + np.exp(-oval / 0.006))
    t = np.clip((e + 0.004) / 0.046, 0, 1)
    h = 0.041 * np.sqrt(1 - (1 - t) ** 2) + 0.005 * any_() + 0.09 * (any_() * o[..., 0] + any_() * o[..., 1])
    h += 0.0007 * T.noise("skin", 0.07, 0.012, 1.4) + 0.00008 * T.noise("grain", 0.007, 0.002, 0.3)
    dirt = 0.015 + 0.004 * T.noise("bed", 0.5, 0.05, 1) + 0.005 * (bed.h - 0.5)
    fill = step(-0.0010, 0.0016, dirt - h)
    kind = any_(0, 1)[..., None]
    c = np.where(kind < 0.5, rgb(0.200, 0.194, 0.178), np.where(kind < 0.78, rgb(0.176, 0.178, 0.164), np.where(kind < 0.9, rgb(0.194, 0.170, 0.153), rgb(0.262, 0.254, 0.236))))
    c = c * (1 + 0.18 * any_() + 0.10 * T.noise("mottle", 0.05, 0.003, 0.9) + 0.06 * T.noise("grain", 0.007, 0.002, 0.3))[..., None]
    c = mix(c, rgb(0.105, 0.090, 0.070), 0.55 * step(0.018, 0.0, h - dirt) + 0.20 * step(-0.3, 1.6, T.noise("film", 0.8, 0.03, 1)))
    c = mix(c, toward(bed.c, (0.125, 0.104, 0.078), 0.7), fill)
    wet = step(0.4, 1.9, T.noise("wet", 1.0, 0.06, 1.1) + 0.9 * fill - 0.2)
    c *= mix(rgb(1, 1, 1), rgb(0.52, 0.48, 0.44), wet)
    s = straw(T, 26) * step(0.01, 0, h - dirt)
    c = mix(c, rgb(0.30, 0.24, 0.12), 0.6 * s)
    return {"color": c, "normal": bump(T.normal(np.maximum(h, dirt)), lean(bed.n, 0.8 * fill[..., None])), "ao": T.occlusion(np.maximum(h, dirt), 0.05), "rough": mix(0.66, 0.90, fill) - 0.34 * wet}


def blocks(T, N, widths, gap, radius=0.014, wob=0.0016, G=None):
    """Rows of squared blocks: block number, distance in from its edge, position in it (-1..1, x and y)."""
    r, H = (G or T).rng("blocks"), T.h / N
    y = T.y + T.noise("wobble", 0.3, 0.02, 1.1) * wob
    x = T.x + T.noise("wobble-x", 0.3, 0.02, 1.1) * wob
    k = np.floor(y / H).astype(int) % N
    ident, mid, half, pieces, before = [], [], [], 0, None
    grid = (np.arange(T.nx * 2) + 0.5) * T.w / (T.nx * 2)
    for _ in range(N):
        best = None
        for _ in range(40):
            w = widths(r)
            w *= T.w / w.sum()
            cut = (np.cumsum(w) + r.random() * T.w) % T.w
            apart = 1 if before is None else min(np.abs((c - before + T.w / 2) % T.w - T.w / 2).min() for c in cut)
            if best is None or apart > best[0]:
                best = (apart, np.sort(cut))
        cut = before = best[1]
        i = (np.searchsorted(cut, grid) - 1) % len(cut)
        w = np.diff(np.append(cut, cut[0] + T.w))
        ident.append(pieces + i), half.append(w[i] / 2), mid.append((grid - cut[i]) % T.w - w[i] / 2)
        pieces += len(cut)
    j = np.floor((x % T.w) / T.w * T.nx * 2).astype(int) % (T.nx * 2)
    ident, mid, half = np.array(ident)[k, j], np.array(mid, np.float32)[k, j], np.array(half, np.float32)[k, j]
    dy = (y % H) - H / 2
    qx, qy = np.abs(mid) - half + gap / 2 + radius, np.abs(dy) - H / 2 + gap / 2 + radius
    inside = radius - np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) - np.minimum(np.maximum(qx, qy), 0)
    return ident, inside.astype(np.float32), mid / half, dy / (H / 2), pieces


def granite(T, key="granite"):
    """Speckle of grey granite, mean about 1, and its fine relief."""
    a = T.noise(key + "a", 0.012, 0.0022, 0.35)
    b = T.noise(key + "b", 0.009, 0.0018, 0.25)
    c = 1 + 0.10 * a + 0.30 * step(0.9, 1.5, b) - 0.42 * step(1.0, 1.5, T.noise(key + "c", 0.008, 0.0018, 0.25)) + 0.05 * T.noise(key + "d", 0.12, 0.01, 1)
    return (c / c.mean())[..., None] * mix(rgb(1, 1, 1), rgb(1.04, 0.99, 0.95), step(0, 1.5, a)), 0.00035 * a + 0.00025 * b


@material("granite-setts", 2.0, 2048,
          notes="Granite paving blocks about 250 x 111 mm, long side across the street (u), courses stepping along it (v), as in photos 2898 and 2901. Water Street was paved with granite in 1900 (1936 directory, p. 29). Size is an estimate from the photo, colour a guess.")
def setts(T):
    b, d, u, v, n = blocks(T, 18, lambda r: r.uniform(0.20, 0.29, 8), 0.011)
    r = T.rng("each")
    any_ = lambda lo=-1, hi=1: r.uniform(lo, hi, n).astype(np.float32)[b]
    speck, fine = granite(T)
    worn = np.clip(d / 0.014, 0, 1)
    top = 1 - np.exp(-np.maximum(d, 0) / 0.007)
    h = 0.013 * top + 0.0045 * (1 - u * u) * (1 - v * v) * worn + 0.0022 * any_() + 0.0022 * any_() * u + 0.0016 * any_() * v
    h += 0.0008 * T.noise("dress", 0.07, 0.010, 1.2) * worn + 0.5 * fine * worn
    fill = step(0.0035, -0.0005, d + 0.0015 * T.noise("fill", 0.05, 0.004, 0.8))
    h = np.maximum(h, 0.0025 + 0.0012 * T.noise("grit", 0.012, 0.003, 0.3))
    c = rgb(0.178, 0.174, 0.167) * speck * (1 + 0.17 * any_())[..., None] * mix(rgb(1, 1, 1), rgb(1.10, 0.97, 0.92), 0.6 * np.clip(any_(), 0, 1))
    grime = 0.35 * np.exp(-np.maximum(d, 0) / 0.010) + 0.20 * step(-0.5, 1.8, T.noise("grime", 1.3, 0.03, 1.1))
    c = mix(c, rgb(0.070, 0.060, 0.047), grime)
    c = mix(c, rgb(0.055, 0.045, 0.033) * (1 + 0.25 * T.noise("grit", 0.012, 0.003, 0.3))[..., None], fill)
    s = straw(T, 14) * fill
    c = mix(c, rgb(0.28, 0.22, 0.11), 0.6 * s)
    return {"color": c, "height": h, "ao": T.occlusion(h, 0.03), "rough": mix(0.52 + 0.10 * grime + 0.05 * T.noise("polish", 0.3, 0.02, 1), 0.92, fill)}


@material("asphalt-old", 3.0, 2048, ["asphalt_02"],
          notes="Worn, cracked asphalt with darker tarry stains, as on Water Street in the early 1950s (photos 2698 and 2699). Cracks run roughly along v.")
def asphalt_old(T):
    m = T.scatter("asphalt_02", 1, seeds=5, patch=1.0, clean=40)
    crack = T.noise("crack", 1.4, 0.012, 1.9, up=1.8) + 0.035 * T.noise("ragged", 0.05, 0.004, 1.0)
    crack = step(0.030, 0.010, np.abs(crack)) * step(0.45, 0.9, T.noise("cracks", 1.6, 0.25, 1.0, up=1.6))
    stain = step(0.3, 1.8, T.noise("stain", 1.4, 0.06, 1.2, up=2))
    patch = step(-0.006, 0.006, 0.42 - np.abs((T.x - 1.95 + 1.5) % 3 - 1.5) + 0.012 * T.noise("cut", 0.4, 0.02, 1)) * step(-0.006, 0.006, 0.7 - np.abs((T.y - 1.3 + 1.5) % 3 - 1.5) + 0.012 * T.noise("cut", 0.4, 0.02, 1))
    seam = np.exp(-((patch - 0.5) / 0.35) ** 2) * step(0, 0.2, patch) * step(1, 0.8, patch)
    c = toward(m.c, (0.128, 0.127, 0.123), 0.35) * (1 - 0.32 * stain - 0.20 * patch - 0.5 * seam)[..., None] * (1 - 0.7 * crack)[..., None]
    h = 0.004 * T.noise("big", 1.5, 0.3, 1.3) + 0.002 * patch - 0.0025 * crack
    return {"color": c, "normal": bump(T.normal(h), m.n), "ao": m.a * (1 - 0.4 * crack), "rough": np.clip(0.88 - 0.14 * stain, 0, 1)}


@material("asphalt-new", 4.0, 2048, ["asphalt_pit_lane"], notes="Fresh black asphalt, fine and even.")
def asphalt_new(T):
    m = T.scatter("asphalt_pit_lane", 2)
    c = toward(m.c, (0.046, 0.046, 0.047), 0.2, 0.9) * (1 + 0.06 * T.noise("tone", 2.0, 0.1, 1.2, up=2))[..., None]
    return {"color": c, "normal": bump(T.normal(0.0025 * T.noise("big", 1.8, 0.4, 1.3)), m.n), "ao": m.a, "rough": 0.82}


@material("concrete-walk", 2.4, 2048, ["granular_concrete"],
          notes="Cement sidewalk, joints scored every 1.2 m both ways, hairline cracks, foot-worn. Concrete sidewalks on New Gower Street were tendered in 1928 (Evening Telegram, 30 June 1928, p. 4). Joint spacing is a guess.")
def concrete_walk(T):
    m = T.scatter("granular_concrete", 1, seeds=2)
    edge = lambda a, n: np.abs((a + 0.6) % 1.2 - 0.6 + 0.0004 * T.noise(n, 0.6, 0.04, 1.2))
    j = np.minimum(edge(T.x, "jx"), edge(T.y, "jy"))
    slab = T.rng("slabs").uniform(-1, 1, (2, 2)).astype(np.float32)[(np.floor(T.y / 1.2).astype(int) % 2), (np.floor(T.x / 1.2).astype(int) % 2)]
    crack = step(0.016, 0.005, np.abs(T.noise("crack", 1.6, 0.012, 1.9) + 0.02 * T.noise("ragged", 0.05, 0.004, 1.0))) * step(0.7, 1.3, T.noise("cracks", 1.5, 0.3, 1))
    dirt = step(-0.2, 1.9, T.noise("dirt", 1.0, 0.03, 1.1))
    c = toward(m.c, (0.292, 0.282, 0.258), 0.35) * (1 + 0.06 * slab - 0.20 * dirt)[..., None]
    c *= (1 - 0.58 * step(0.0062, 0.0022, j) - 0.20 * np.exp(-j / 0.014) - 0.6 * crack)[..., None]
    gum = step(2.35, 2.5, T.noise("spots", 0.05, 0.016, 0.3))
    c *= (1 - 0.35 * gum)[..., None]
    h = -0.005 * step(0.0075, 0.002, j) - 0.0012 * np.exp(-(j / 0.012) ** 2) - 0.002 * crack + 0.0025 * T.noise("big", 1.2, 0.3, 1.3)
    return {"color": np.maximum(c, 0.01), "normal": bump(T.normal(h), m.n), "ao": m.a * T.occlusion(h, 0.02), "rough": 0.86 - 0.05 * dirt}


def planks(T, scans, widths, gap, nails, tone_to, sat, wear, stain, joints):
    """Boards running along u, each cut from one board of a scan [(name, quarter turns, size)]."""
    r = T.rng("planks")
    w = widths(r)
    w *= T.h / w.sum()
    top, n = np.cumsum(w), len(w)
    k = np.searchsorted(top, T.y[:, 0] % T.h, side="right").clip(0, n - 1)[:, None]
    column = np.arange(T.nx)[None]
    lines = T.line("edges", 1.2, 0.02, 1.1, n) * 0.0011
    s = T.y - (top - w)[k]  # up from the lower edge of the board
    e = np.minimum(s - lines[k, column], w[k] - s + lines[(k + 1) % n, column]) - gap / 2
    cut = np.array([r.choice(joints) if r.random() < 0.6 else -9 for _ in range(n)])[k]
    along = np.where(cut > -1, (T.x - cut) % T.w, T.x)
    e = np.minimum(e, np.where(cut > -1, np.minimum(along, T.w - along), 9) - 0.0016)
    c, nn = np.zeros((T.ny, T.nx, 3), np.float32), np.zeros((T.ny, T.nx, 3), np.float32)
    for i in range(n):
        name, turn, period = scans[r.integers(len(scans))]
        sc, rows = scan(name, turn), np.flatnonzero(k[:, 0] == i)
        period = T.w / round(T.w / period)
        fu, fv, whole = r.choice([-1, 1]), r.choice([-1, 1]), cut[rows[0], 0] < -1
        fit = min(1.0, 0.92 * free(sc, period) / w[i])
        v = r.choice(lanes(sc, w[i] * fit, period)) + (s[rows] if fv > 0 else w[i] - s[rows]) * fit
        u = fu * (along[rows] if along.shape[0] > 1 else along) + (r.integers(9) * period / 9 if whole else r.uniform(0, 9))
        c[rows] = toward(tap(sc.c, u, v, period), tone_to, sat, 1.05)
        nn[rows] = tap(sc.n, u, v, period) * rgb(fu, fv, 1)
    any_ = lambda lo=-1, hi=1: r.uniform(lo, hi, n).astype(np.float32)[k]
    edge, q = step(0, 0.004, e), 2 * s / w[k] - 1
    h = 0.010 * (1 - np.exp(-np.maximum(e, 0) / 0.0032)) + 0.0016 * any_() + 0.0014 * any_() * q + 0.0018 * any_(0, 1) * q * q - 0.02 * (1 - edge)
    path = step(-0.8, 1.2, T.noise("path", 1.6, 0.15, 1.2, along=3))
    c = c * (1 + 0.17 * any_() + wear * 0.16 * path)[..., None] * mix(rgb(1, 1, 1), rgb(1.0, 0.93, 0.84), 0.5 * any_(0, 1))
    spike = np.full((T.ny, T.nx), 9, np.float32)
    for x in nails:
        for f in (0.2, 0.8):
            jx, jy = r.normal(0, 0.006, n)[k], r.normal(0, 0.005, n)[k]
            spike = np.minimum(spike, np.hypot((T.x - x - jx + T.w / 2) % T.w - T.w / 2, s - f * w[k] - jy))
    dirt = step(0.1, 1.9, T.noise("dirt", 0.9, 0.02, 1.1, along=1.6))
    c = mix(c, stain, 0.55 * dirt)
    c *= ((1 - 0.35 * np.exp(-np.maximum(e, 0) / 0.006)) * (1 - 0.45 * np.exp(-(spike / 0.010) ** 2)))[..., None]
    c = mix(c, rgb(0.085, 0.050, 0.032), step(0.0065, 0.0045, spike))
    c = c * mix(0.10, 1, edge)[..., None]
    h -= 0.0012 * step(0.0075, 0.004, spike)
    return {"color": np.maximum(c, 0.004), "normal": bump(T.normal(h), lean(nn, edge[..., None])), "ao": T.occlusion(h, 0.03) * mix(0.35, 1, edge), "rough": 0.88 - 0.10 * dirt}


BOARDS = [("old_planks_02", 1, 2.0), ("wood_planks_grey", 1, 1.5), ("brown_planks_03", 1, 1.3)]


@material("plank-walk", 2.4, 2048, [b[0] for b in BOARDS],
          notes="Board sidewalk, planks 150-200 mm wide running along u, foot-worn, nailed to stringers 0.6 m apart. A plank walk shows in photo 2702; board size and nailing are guesses.")
def plank_walk(T):
    return planks(T, BOARDS, lambda r: r.uniform(0.15, 0.20, 14), 0.007, (0.3, 0.9, 1.5, 2.1), (0.205, 0.185, 0.155), 0.55, 1.0, rgb(0.080, 0.066, 0.048), (0.3, 0.9, 1.5, 2.1))


@material("wharf-planks", 3.0, 2048, [b[0] for b in BOARDS[:2]],
          notes="Heavy wharf deck, planks 220-290 mm wide running along u with 14 mm gaps and spikes, grey, stained dark with oil, tar and wet. Sizes are guesses.")
def wharf(T):
    return planks(T, BOARDS[:2], lambda r: r.uniform(0.21, 0.28, 12), 0.014, (0.25, 1.25, 2.25), (0.175, 0.168, 0.152), 0.35, 0.6, rgb(0.045, 0.040, 0.033), (0.25, 1.25, 2.25))


@material("kerb-stone", (2.0, 0.5), 2048,
          notes="Dressed granite kerb in 1 m stones, joints across u. Local granite was advertised as curb and gutter stone in 1898 (Ellis advertisement, 1898 directory, p. 202). Stone length and colour are guesses.")
def kerb(T):
    speck, fine = granite(T)
    j = np.abs((T.x + 0.5) % 1.0 - 0.5 + 0.0016 * T.noise("joint", 0.2, 0.01, 1))
    side = np.where(T.x < 1, 1.0, -1.0)
    h = 0.0008 * T.noise("dress", 0.09, 0.010, 1.5) + 0.0002 * T.noise("axed", 0.02, 0.003, 0.5, up=6) + 0.5 * fine - 0.012 * step(0.006, 0.0025, j) - 0.003 * np.exp(-(j / 0.012) ** 2)
    grime = step(-0.4, 2.0, T.noise("grime", 0.8, 0.01, 1.1))
    c = rgb(0.255, 0.247, 0.234) * speck * (1 + 0.07 * side)[..., None]
    c = mix(c, rgb(0.085, 0.074, 0.058), 0.42 * grime + 0.35 * np.exp(-j / 0.012))
    c = mix(c, rgb(0.05, 0.042, 0.032), step(0.005, 0.0025, j))
    return {"color": c, "height": h, "ao": T.occlusion(h, 0.02), "rough": 0.70 + 0.08 * grime}

# ---------------------------------------------------------------- open ground and snow

@material("yard-earth", 4.0, 2048, ["brown_mud_dry", "rocks_ground_08", "brown_mud"],
          notes="Trodden back-yard earth with ash and cinders, chips, bits of shell and crockery, damp in places. Mix and colour are guesses.")
def yard(T):
    a, b, c = T.scatter("brown_mud_dry", 3), T.scatter("rocks_ground_08", 2, soft=0.08), T.scatter("brown_mud", 3)
    m = blend(blend(a, c, step(-0.7, 0.8, T.noise("trodden", 1.6, 0.1, 1.1))), b, step(0.7, 1.4, T.noise("stony", 1.3, 0.08, 1) + (b.h - 0.5)))
    ash = step(0.6, 1.9, T.noise("ash", 1.4, 0.03, 1.1) + 0.25 * T.noise("cinder", 0.02, 0.004, 0.3))
    grit = T.noise("cinder", 0.02, 0.004, 0.3)
    c = toward(m.c, (0.152, 0.123, 0.091), 0.5) * (1 + 0.07 * T.noise("tone", 1.8, 0.1, 1.2))[..., None]
    c = mix(c, np.where((grit > 0.6)[..., None], rgb(0.052, 0.048, 0.045), rgb(0.185, 0.178, 0.168)), 0.62 * ash)
    wet = step(0.5, 2.0, T.noise("wet", 1.2, 0.05, 1.1))
    c *= mix(rgb(1, 1, 1), rgb(0.52, 0.47, 0.42), wet)
    bits = step(2.9, 3.0, T.noise("bits", 0.03, 0.009, 0.3) + 0.4 * T.noise("bits2", 1.0, 0.2, 1))
    s = straw(T, 110)
    c = mix(mix(c, rgb(0.50, 0.48, 0.43), 0.85 * bits), rgb(0.30, 0.24, 0.13), 0.6 * s)
    h = 0.012 * T.noise("big", 2.0, 0.25, 1.3) - 0.006 * hoofs(T, 14, 2.0, 1.2) + 0.002 * bits + 0.001 * s + 0.0008 * ash * grit
    return {"color": c, "normal": bump(T.normal(h), lean(m.n, (0.9 * (1 - 0.3 * wet))[..., None])), "ao": m.a, "rough": 0.94 - 0.40 * wet}


@material("grass-rough", 2.8, 2048, ["acg:Grass003", "acg:Ground037"],
          notes="Rough, trodden grass with moss and bare soil. A flat ground cover: add real blades near the viewer.")
def grass(T):
    a, b = T.scatter("acg:Grass003", 2), T.scatter("acg:Ground037", 1, seeds=2)
    bare = step(0.1, 1.1, T.noise("bare", 1.1, 0.06, 1.1) + (b.h - a.h))
    m = blend(a, b, bare)
    c = mix(toward(a.c, (0.082, 0.098, 0.034), 0.8, 0.9), toward(b.c, (0.125, 0.112, 0.055), 0.55), bare)
    dry = step(-0.4, 1.8, T.noise("dry", 1.3, 0.05, 1.1))
    c = mix(c, c * rgb(1.55, 1.18, 0.95), 0.6 * dry) * (1 + 0.08 * T.noise("tone", 1.4, 0.1, 1.2))[..., None]
    return {"color": c, "normal": bump(T.normal(0.010 * T.noise("big", 1.2, 0.2, 1.3)), m.n), "ao": m.a, "rough": np.clip(m.r, 0.7, 1)}


@material("rock-hill", 3.0, 2048, ["mossy_rock"],
          notes="Bare bedrock with lichen, for the rock that shows on the steep lots. Greyed toward the local sandstone and slate (a guess).")
def rock(T):
    m = T.spread("mossy_rock", 1)
    return {"color": toward(m.c, (0.158, 0.153, 0.128), 0.42, 0.95), "normal": lean(m.n, 1.1), "ao": m.a, "rough": np.clip(m.r, 0.65, 1)}


@material("snow", 4.0, 2048, ["snow_02"], notes="Settled snow, lightly crusted by wind.")
def snow(T):
    a, b = T.spread("snow_02", 2), T.spread("snow_02", 2, move=(0.43, 0.57))
    t = step(-0.03, 0.03, grey(b.c) - grey(a.c))  # take the cleaner of the two, so no marks are left
    m = blend(a, b, t)
    d = np.clip(even(grey(m.c), 60), 0.93, 1.05)
    drift = T.noise("drift", 2.0, 0.12, 1.5, along=1.8)
    h = 0.018 * drift + 0.0010 * T.noise("crust", 0.12, 0.006, 1.0, along=2) + 0.0003 * T.noise("grain", 0.012, 0.003, 0.3)
    c = (0.80 * d * (1 + 0.010 * T.noise("grain", 0.012, 0.003, 0.3)))[..., None] * mix(rgb(0.965, 0.985, 1.02), rgb(1.0, 1.0, 1.0), step(-1, 1, drift))
    return {"color": c, "normal": bump(T.normal(h), lean(m.n, 0.35)), "ao": T.occlusion(h, 0.10), "rough": 0.62 + 0.03 * T.noise("crust", 0.12, 0.006, 1.0, along=2)}


@material("snow-packed-road", 4.0, 2048, ["acg:Snow013"],
          notes="Street snow packed and dirtied by traffic, as in photo 2715 (about 1925): sleigh and wheel ruts up v, polished in the bottoms, hoof prints, dung and grit.")
def snow_road(T):
    b = T.scatter("acg:Snow013", 2)
    lines = [(1.42, 1), (2.50, 1), (1.20, 0.7), (2.28, 0.7), (1.75, 0.6), (2.83, 0.6), (0.55, 0.45), (3.55, 0.45)]
    rut = np.clip(sum(k * np.exp(-np.abs(wander(T, f"r{i}", x, 0.06, 0.055)) ** 3) for i, (x, k) in enumerate(lines)), 0, 1)
    lip = np.clip(sum(k * np.exp(-((np.abs(wander(T, f"r{i}", x, 0.06, 1.0)) - 0.095) / 0.03) ** 2) for i, (x, k) in enumerate(lines)), 0, 1) * (1 - rut)
    hoof = np.clip(hoofs(T, 120, 2.0, 0.45, size=1.1) + hoofs(T, 40, 2.0, 1.3, "strays", 1.1), -0.3, 1)
    big = T.noise("big", 2.0, 0.2, 1.3)
    crumb = T.noise("crumb", 0.09, 0.006, 0.9)
    h = 0.014 * big - 0.026 * rut + 0.011 * lip * (1 + 0.25 * T.noise("lip", 0.22, 0.03, 1.1)) - 0.016 * hoof + 0.0013 * crumb * (1 - rut)
    g = np.clip(even(grey(b.c), 40), 0.6, 1.15)
    used = np.clip(0.75 * step(1.8, 0.4, np.abs(T.x - 2.0)) + 0.5 * rut + 0.35 * np.maximum(hoof, 0) + 0.22 * T.noise("dirt", 1.0, 0.02, 1.1), 0, 1)
    d1, d = dung(T, 9)
    c = (0.66 * g)[..., None] * rgb(0.97, 0.985, 1.0)
    c = mix(c, c * rgb(0.52, 0.44, 0.34), 0.85 * used)
    c = mix(c, rgb(0.42, 0.44, 0.45), 0.35 * rut)  # glazed ice in the ruts
    grit = step(1.9, 2.3, T.noise("grit", 0.02, 0.004, 0.3) + 0.8 * used)
    s = straw(T, 90)
    c = mix(mix(mix(c, rgb(0.11, 0.09, 0.07), 0.6 * grit), DUNG, 0.9 * d), rgb(0.33, 0.26, 0.13), 0.6 * s)
    h += d1
    n = bump(T.normal(h), lean(b.n, (0.5 * (1 - 0.7 * rut))[..., None]))
    return {"color": c, "normal": n, "ao": np.minimum(b.a, T.occlusion(h, 0.06)), "rough": 0.68 - 0.30 * rut + 0.1 * grit}

# ---------------------------------------------------------------- joinery and small parts

@material("painted-trim", 1.0, 1024, ["acg:PaintedWood009A"], True, quality=FINE,
          notes="Brush-painted joinery: window casings, corner boards, cornices, shopfronts. Neutral. Grain and brush marks run along u.")
def trim(T):
    m = T.spread("acg:PaintedWood009A", 1)
    d = even(grey(m.c), 20)
    brush = T.noise("brush", 0.012, 0.0015, 0.4, along=40)
    dirt = step(0.0, 2.2, T.noise("dirt", 0.5, 0.01, 1.0, along=2))
    crack = step(0.05, 0.015, np.abs(T.noise("crack", 0.07, 0.002, 0.7, along=14))) * step(0.9, 2.0, T.noise("cracks", 0.5, 0.05, 1))
    c = (0.74 * (1 + 0.28 * (d - 1)) * (1 + 0.012 * brush) * (1 - 0.06 * dirt) * (1 - 0.35 * crack))[..., None] * mix(rgb(1, 1, 1), rgb(1, 0.97, 0.92), 0.5 * dirt)
    h = 0.00005 * brush - 0.0003 * crack
    return {"color": c, "normal": bump(T.normal(h), lean(m.n, 0.45)), "ao": 1 - 0.3 * crack, "rough": 0.42 + 0.025 * brush + 0.12 * dirt}


@material("door-wood", 1.2, 1024, ["fine_grained_wood"], True, quality=FINE,
          notes="Varnished or stained door wood, grain up v. Brown as it stands; divide by the mean and tint for painted doors.")
def door(T):
    m = T.scatter("fine_grained_wood", 2)
    c = toward(m.c, (0.105, 0.058, 0.030), 0.85, 0.6) * (1 + 0.05 * T.noise("tone", 0.7, 0.03, 1.1, up=6))[..., None]
    return {"color": c, "normal": lean(m.n, 0.6), "ao": m.a, "rough": np.clip(0.44 + 0.6 * (m.r - m.r.mean()) + 0.04 * T.noise("rub", 0.4, 0.03, 1), 0.2, 0.9)}


@material("wood-bare", 2.0, 1024, ["acg:PaintedWood009C"], True,
          notes="Unpainted weathered softwood without board joints: posts, rails, carts, crates, scaffold. Grain runs along u.")
def bare_wood(T):
    m = T.scatter("acg:PaintedWood009C", 2)
    c = toward(m.c, (0.245, 0.222, 0.188), 0.6, 1.25) * (1 + 0.10 * T.noise("tone", 0.9, 0.05, 1.2, along=4))[..., None]
    crack = step(0.035, 0.008, np.abs(T.noise("crack", 0.2, 0.004, 0.9, along=18))) * step(0.5, 1.6, T.noise("cracks", 0.8, 0.1, 1, along=3))
    c *= (1 - 0.7 * crack)[..., None]
    return {"color": c, "normal": bump(T.normal(-0.0015 * crack), lean(m.n, 1.2)), "ao": m.a * (1 - 0.4 * crack), "rough": 0.90}


@material("cast-iron", 0.5, 1024, tint=True, ss=2,
          notes="Sand-cast iron under old black paint, rust in the pits: hydrants, bollards, railings, stoves, lamp posts. metalness is 0 because it is painted.")
def iron(T):
    pit = T.noise("sand", 0.02, 0.0016, 0.5)
    big = T.noise("big", 0.25, 0.03, 1.2)
    h = 0.00012 * pit + 0.0004 * big
    rust = step(1.35, 2.3, 0.75 * T.noise("rust", 0.18, 0.004, 1.0) - 0.45 * pit + 0.55 * big)
    c = mix(rgb(0.030, 0.030, 0.031) * (1 + 0.12 * big)[..., None], mix(rgb(0.105, 0.040, 0.018), rgb(0.165, 0.070, 0.028), step(-1, 1, T.noise("hue", 0.03, 0.002, 0.6))), 0.85 * rust)
    return {"color": np.maximum(c, 0.01), "height": h - 0.0002 * rust, "ao": 1 - 0.15 * np.clip(-pit, 0, 1), "rough": mix(0.46 + 0.04 * pit, 0.88, rust)}


@material("rope", 0.2, 1024, ["acg:Rope001"], notes="Laid rope: wrap u round the rope, v along it. Tile size is nominal; scale so that three strands go round.")
def rope(T):
    m = T.spread("acg:Rope001", 1)
    return {"color": toward(m.c, (0.265, 0.205, 0.120), 0.8), "normal": m.n, "ao": m.a, "rough": np.clip(m.r, 0.8, 1)}


@material("canvas", 0.4, 1024, ["hessian_380"], True, notes="Heavy flax or cotton duck for awnings, cart covers and sails; unscaled it also passes for brin (sacking).")
def canvas(T):
    m = T.spread("hessian_380", 2)
    dirt = step(-0.2, 2, T.noise("dirt", 0.3, 0.01, 1.1))
    c = toward(m.c, (0.46, 0.415, 0.33), 0.5, 0.7) * (1 - 0.16 * dirt)[..., None]
    return {"color": c, "normal": bump(T.normal(0.0012 * T.noise("slack", 0.25, 0.06, 1.3)), m.n), "ao": m.a, "rough": 0.92}


def rosette(x, y, petals, size):
    a, d = np.arctan2(y, x), np.hypot(x, y) / size
    return 1.0 - d / (0.62 + 0.38 * np.abs(np.cos(a * petals / 2)))


@material("lace-curtain", 0.6, 1024, ss=2, quality={"color": 86},
          notes="Machine lace: net ground with sprigs of flowers. color.webp carries alpha: use alphaTest off, blending or alphaHash on, both sides. Net curtains show in photo 2714 and in the Cromwell's shop photo; the pattern is invented.")
def lace(T):
    cell = T.w / 160
    X, Y = T.x / cell, T.y / (T.h / 184)
    u = (X + 0.5 * (np.floor(Y) % 2)) % 1 - 0.5
    v = Y % 1 - 0.5
    hole = np.maximum(np.abs(u), np.abs(u) * 0.5 + np.abs(v) * 0.866 * 1.04)
    net = step(0.30, 0.42, hole)
    x, y = np.broadcast_arrays(T.x, T.y)
    solid = np.full(x.shape, -9.0, np.float32)
    line = np.full(x.shape, 9.0, np.float32)
    P = T.w / 3
    for i in range(-1, 5):
        for j in range(-1, 5):
            cx, cy = (i + 0.5 * (j % 2)) * P, j * T.h / 4 + 0.02
            solid = np.maximum(solid, rosette(x - cx, y - cy, 6, 0.030))
            for a in (0.6, 2.5, 4.3):
                lx, ly = cx + 0.052 * np.cos(a), cy + 0.052 * np.sin(a)
                dx, dy = x - lx, y - ly
                p, q = dx * np.cos(a) + dy * np.sin(a), -dx * np.sin(a) + dy * np.cos(a)
                solid = np.maximum(solid, 1 - np.hypot(p / 0.020, q / (0.0085 * (1.15 - p / 0.05))))
            line = np.minimum(line, np.where((y > cy) & (y < cy + T.h / 4), np.abs(x - cx - 0.5 * P * (y - cy) / (T.h / 4) - 0.012 * np.sin((y - cy) / (T.h / 4) * 2 * np.pi)), 9))
    body = step(0.0, 0.10, solid)
    rim = np.exp(-((solid - 0.06) / 0.07) ** 2)
    vine = step(0.0022, 0.0012, line)
    thread = 0.5 + 0.5 * np.sin(T.x / T.w * 2 * np.pi * 480) * np.sin(T.y / T.h * 2 * np.pi * 480)
    alpha = np.clip(np.maximum.reduce([0.80 * net, body * (0.72 + 0.2 * thread), 0.95 * rim * body, 0.9 * vine]), 0, 1)
    c = rgb(0.72, 0.70, 0.64) * (0.94 + 0.06 * thread)[..., None] * (1 + 0.03 * T.noise("age", 0.3, 0.03, 1))[..., None]
    h = 0.00025 * net + 0.00045 * body * (0.8 + 0.2 * thread) + 0.0003 * rim + 0.0004 * vine
    return {"color": c, "alpha": alpha, "height": h, "ao": 1, "rough": 0.95}


@material("glass-old", 1.0, 1024, notes="Old cylinder or crown window glass, for the waves in its reflections. The normal is exaggerated about 4 times to survive 8 bits: use normalScale 0.25. Roughness holds the dirt film; colour is a faint green.",
          quality={"normal": 95})
def glass(T):
    h = 0.0016 * T.noise("wave", 0.7, 0.09, 1.6, up=1.6) + 0.00028 * T.noise("ream", 0.10, 0.018, 1.2, up=6)
    seed = step(2.75, 3.1, T.noise("seeds", 0.012, 0.0035, 0.3, up=1.5) + 0.25 * T.noise("seeds2", 0.5, 0.1, 1))
    film = step(-0.5, 2.2, T.noise("film", 0.5, 0.01, 1.1, up=1.8))
    return {"color": rgb(0.90, 0.935, 0.905) * (1 - 0.05 * film)[..., None], "height": h + 0.0002 * T.blur(seed, 0.001), "ao": 1, "rough": 0.035 + 0.13 * film + 0.1 * seed}


def ripples(T, key, big, small, wind, slope, beta):
    """Wind waves: random phases, weighted toward the wind direction, scaled to a chosen steepness."""
    f = sf.rfft2(T.rng(key).standard_normal((T.ny, T.nx), dtype=np.float32), workers=4)
    kx, ky = sf.rfftfreq(T.nx, T.d)[None, :], sf.fftfreq(T.ny, T.d)[:, None]
    k = np.hypot(kx, ky)
    k[0, 0] = 1
    toward_wind = ((kx * np.cos(wind) + ky * np.sin(wind)) / k) ** 2
    f *= k ** -beta * (0.12 + 0.88 * toward_wind) * np.exp(-(k * small) ** 2) * (1 - np.exp(-(k * big) ** 4))
    h = sf.irfft2(f, s=(T.ny, T.nx), workers=4)
    h = h / h.std()
    h = h + 0.22 * (h * h - 1)  # sharper crests, flatter troughs
    n = T.normal(h.astype(np.float32))
    k = slope / np.sqrt(((n[..., :2] / n[..., 2:]) ** 2).mean() * 2)
    return T.normal((h * k).astype(np.float32))


@material("water-normal", 8.0, 1024, notes="Harbour water. normal.webp is the wind chop at 8 m a tile; normal_fine is the ripple at 1.6 m a tile. Scroll the two at different speeds and add their slopes. Colour, and roughness 0.06, are flat placeholders.",
          quality={"normal": 92})
def water(T):
    F = Tile("water-fine", (1.6, 1.6), T.px)
    fine = ripples(F, "fine", 0.28, 0.008, 0.7, 0.13, 1.35)
    return {"color": np.full((T.ny, T.nx, 3), 1, np.float32) * rgb(0.020, 0.032, 0.030), "normal": ripples(T, "chop", 2.4, 0.09, 0.35, 0.15, 1.9),
            "ao": 1, "rough": 0.06, "extra": {"normal-fine": fine * 0.5 + 0.5}}


# ---------------------------------------------------------------- clothes and animals

CLOTH = "Neutral or near it: tint per garment. "


@material("wool-dark", 0.274, 1024, ["caban"], True, notes=CLOTH + "Milled dark wool (melton, serge): coats, suits, shawls, skirts.")
def wool(T):
    m = T.spread("caban", 1)
    c = toward(m.c, (0.036, 0.036, 0.039), 0.1, 1.3) * (1 + 0.06 * T.noise("tone", 0.12, 0.004, 0.8))[..., None]
    return {"color": np.maximum(c, 0.006), "normal": lean(m.n, 1.2), "ao": m.a, "rough": 0.95}


@material("tweed", 0.27, 1024, ["poly_wool_herringbone"], True, notes=CLOTH + "Coarse wool with flecks: caps, jackets, trousers.")
def tweed(T):
    m = T.spread("poly_wool_herringbone", 1)
    c = toward(m.c, (0.125, 0.112, 0.092), 0.6, 1.8)
    fleck = T.noise("fleck", 0.006, 0.0009, 0.2, along=1.8)
    hue = T.noise("hue", 0.02, 0.006, 0.4)
    c = mix(c, np.where((hue > 0.3)[..., None], rgb(0.21, 0.105, 0.045), np.where((hue > -0.5)[..., None], rgb(0.27, 0.245, 0.185), rgb(0.075, 0.095, 0.055))), 0.65 * step(1.9, 2.5, fleck))
    return {"color": c, "normal": lean(m.n, 1.3), "ao": m.a, "rough": 0.95}


@material("cotton-plain", 0.29, 1024, ["stretch_poplin"], True, notes=CLOTH + "Plain cotton: shirts, blouses, aprons, sheets.")
def cotton(T):
    m = T.spread("stretch_poplin", 1)
    return {"color": toward(m.c, (0.64, 0.635, 0.62), 0.05, 0.6), "normal": m.n, "ao": m.a, "rough": 0.88}


@material("cotton-print", 0.29, 1024, ["stretch_poplin"], True, ss=2, notes=CLOTH + "Small sprigged print for dresses and pinafores: pale sprigs on a mid grey ground, so a tint gives a one-colour print. The pattern is invented.")
def cotton_print(T):
    m = T.spread("stretch_poplin", 1)
    P = T.w / 8
    x = (T.x + 0.5 * P * (np.floor(T.y / P) % 2)) % P - P / 2
    y = T.y % P - P / 2
    x, y = np.broadcast_arrays(x, y)
    x, y = x + 0.00007 * T.noise("bleed", 0.006, 0.001, 0.5), y + 0.00007 * T.noise("bleed2", 0.006, 0.001, 0.5)
    flower = rosette(x - 0.001, y - 0.0052, 5, 0.0062)
    eye = np.hypot(x - 0.001, y - 0.0052)
    stem = np.where((y < 0.0045) & (y > -0.0135), np.abs(x - 0.001 + 0.0028 * np.sin((y + 0.0135) * 170)), 1)
    leaf = lambda cx, cy, a: 1 - np.hypot(((x - cx) * np.cos(a) + (y - cy) * np.sin(a)) / 0.0042, (-(x - cx) * np.sin(a) + (y - cy) * np.cos(a)) / 0.0016)
    dot = np.minimum(np.hypot(x - 0.0135, y + 0.009), np.hypot(x + 0.0135, y - 0.010))
    ink = np.maximum.reduce([step(0, 0.10, flower) * (1 - step(0.0013, 0.0009, eye)), step(0.0007, 0.0003, stem), step(0, 0.15, leaf(0.0052, -0.0045, 0.7)), step(0, 0.15, leaf(-0.0050, -0.0075, 2.5)), step(0.0013, 0.0009, dot)])
    ink = ink * (0.90 + 0.06 * T.noise("faded", 0.01, 0.001, 0.4))
    c = mix(rgb(0.23, 0.23, 0.23), rgb(0.62, 0.61, 0.58), np.clip(ink, 0, 1)) * even(grey(m.c), 16)[..., None]
    return {"color": c, "normal": m.n, "ao": m.a, "rough": 0.88}


@material("linen", 0.27, 1024, ["rough_linen"], True, notes=CLOTH + "Slubbed linen: collars, aprons, tablecloths, blinds.")
def linen(T):
    m = T.spread("rough_linen", 1)
    return {"color": toward(m.c, (0.60, 0.578, 0.52), 0.05, 0.9), "normal": m.n, "ao": m.a, "rough": 0.88}


@material("oilskin", 0.6, 1024, ["stretch_poplin"], True, ss=1, notes="Cotton dressed with linseed oil, for foul-weather coats, aprons and hats: creased and shiny. Yellow-ochre as it stands (oilskins were also black); the hue is a guess.")
def oilskin(T):
    m = T.spread("stretch_poplin", 2)
    ridge = lambda k, big, small, along: 1 - np.abs(T.noise(k, big, small, 1.3, along=along))
    h = 0.0022 * T.noise("fold", 0.35, 0.05, 1.5) + 0.0006 * np.clip(ridge("crease", 0.16, 0.012, 0.6), -1, 1) + 0.0004 * np.clip(ridge("crease2", 0.10, 0.008, 1.8), -1, 1)
    worn = step(0.45, 1.0, np.clip(ridge("crease", 0.16, 0.012, 0.6), -1, 1)) * step(-0.5, 1, T.noise("rubbed", 0.3, 0.04, 1))
    tone = T.noise("tone", 0.35, 0.01, 1.1)
    c = rgb(0.335, 0.185, 0.038) * (1 + 0.10 * tone - 0.14 * worn)[..., None] * (0.9 + 0.1 * even(grey(m.c), 12))[..., None]
    c = mix(c, c * rgb(0.60, 0.52, 0.45), 0.6 * step(0.6, 2.2, T.noise("grime", 0.4, 0.01, 1)))
    return {"color": c, "normal": bump(T.normal(h), lean(m.n, 0.35)), "ao": T.occlusion(h, 0.02), "rough": np.clip(0.30 + 0.05 * tone + 0.16 * worn, 0.15, 0.7)}


@material("knit", 0.256, 1024, tint=True, ss=2, notes=CLOTH + "Hand-knit stocking stitch, 4.6 x 3.6 mm: jerseys, mitts, stockings, caps, shawls. Rows run along u.")
def knit(T):
    pw, ph = T.w / 56, T.h / 72
    x0 = T.x + 0.0005 * T.noise("pull", 0.05, 0.010, 1)
    y0 = T.y + 0.0004 * T.noise("pull2", 0.05, 0.010, 1)
    i, j = np.floor(x0 / pw), np.floor(y0 / ph)
    fx, fy = x0 / pw - i - 0.5, y0 / ph - j
    best, tilt, along = np.full(x0.shape, 0, np.float32), np.zeros(x0.shape, np.float32), np.zeros(x0.shape, np.float32)
    t = np.radians(24)
    for side in (-1, 1):
        for q in (-1, 0, 1, 2):
            dx, dy = (fx - side * 0.245) * pw, (fy - q + 0.5) * ph
            a, b = dx * np.cos(t) - side * dy * np.sin(t), side * dx * np.sin(t) + dy * np.cos(t)
            z = np.sqrt(np.clip(1 - (a / 0.00128) ** 2 - (b / 0.0034) ** 2, 0, None)) * (1 - 0.10 * b / 0.0034)
            hit = z > best
            best, tilt, along = np.where(hit, z, best), np.where(hit, a, tilt), np.where(hit, b * side, along)
    ply = np.sin((along + tilt * 0.9) * 2 * np.pi / 0.0021)
    fuzz = T.noise("fuzz", 0.004, 0.0004, 0.3)
    r = T.rng("yarn").uniform(-1, 1, (72, 56)).astype(np.float32)[j.astype(int) % 72, i.astype(int) % 56]
    h = 0.0013 * best + 0.00011 * ply * best + 0.00005 * fuzz
    c = 0.30 * (0.42 + 0.58 * best ** 0.7) * (1 + 0.05 * ply * best + 0.06 * fuzz + 0.05 * r + 0.05 * T.noise("tone", 0.12, 0.01, 1))
    return {"color": np.maximum(c, 0.02)[..., None] * rgb(1.0, 0.985, 0.955), "height": h, "ao": np.clip(0.45 + 0.55 * best, 0, 1), "rough": 0.95}


@material("leather", 0.4, 1024, ["brown_leather"], True, notes="Worn oiled leather: boots, harness, aprons, satchels.")
def leather(T):
    m = T.spread("brown_leather", 1)
    scuff = step(0.8, 2.2, T.noise("scuff", 0.15, 0.003, 0.9, along=1.5))
    c = toward(m.c, (0.052, 0.030, 0.018), 0.8, 1.1) * (1 + 0.10 * T.noise("tone", 0.3, 0.02, 1.2))[..., None]
    return {"color": mix(c, rgb(0.150, 0.105, 0.072), 0.35 * scuff), "normal": m.n, "ao": m.a, "rough": np.clip(0.46 + 0.20 * scuff + 0.05 * T.noise("polish", 0.2, 0.02, 1), 0, 1)}


@material("horse-hair", 0.3, 1024, tint=True, ss=2, notes=CLOTH + "Short coat, lying down v. For manes and tails stretch it along v.")
def hair(T):
    sway = 0.0010 * T.noise("sway", 0.12, 0.03, 1.3)
    a = sum(k * T.noise(f"hair{i}", big, small, 0.45, up=up) for i, (k, big, small, up) in enumerate([(1, 0.010, 0.0006, 13), (0.7, 0.005, 0.00035, 18), (0.5, 0.03, 0.002, 6)]))
    a = tap((a / a.std()).astype(np.float32), T.x + sway, T.y, T.w)
    lock = T.noise("lock", 0.07, 0.012, 1.0, up=2.5)
    c = 0.30 * (1 + 0.20 * a + 0.08 * lock)
    return {"color": np.clip(c, 0.05, 1)[..., None] * rgb(1.0, 0.97, 0.93), "height": 0.00010 * a + 0.0004 * lock, "ao": np.clip(0.9 + 0.12 * a, 0.5, 1), "rough": np.clip(0.50 - 0.03 * a, 0, 1)}


@material("felt-hat", 0.3, 1024, ["acg:Fabric034"], True, notes=CLOTH + "Fur or wool felt: bowlers, soft hats, saddle pads.")
def felt_hat(T):
    m = T.spread("acg:Fabric034", 1)
    return {"color": np.maximum(toward(m.c, (0.040, 0.039, 0.039), 0.1, 0.9), 0.008), "normal": lean(m.n, 0.45), "ao": m.a, "rough": 0.86}

# ---------------------------------------------------------------- skies

SKIES = {
    "overcast-fog": ("kloofendal_misty_morning_puresky", "Fog-grey overcast without features or shadows."),
    "overcast-bright": ("mud_road_puresky", "Bright overcast, soft cloud all over."),
    "broken-cloud": ("kloofendal_48d_partly_cloudy_puresky", "Broken fair-weather cloud, the sun high at the edge of a cloud."),
    "clear-morning": ("qwantani_morning_puresky", "Clear morning, haze at the horizon."),
    "low-sun": ("table_mountain_2_puresky", "Sun just above the horizon under broken cloud."),
}
LOWER = " The lower half is a blurred reflection of the sky, not ground: darken it to the colour of the street before lighting with it."


def look_up(h, w):
    """Unit vector and solid angle of every pixel of a sky, as three.js maps it: the middle of the picture is +x, u runs toward +z, y is up."""
    up, turn = (0.5 - (np.arange(h) + 0.5) / h)[:, None] * np.pi, ((np.arange(w) + 0.5) / w - 0.5)[None] * 2 * np.pi
    return np.stack(np.broadcast_arrays(np.cos(up) * np.cos(turn), np.sin(up), np.cos(up) * np.sin(turn)), -1), np.cos(up) * 2 * np.pi ** 2 / (h * w)


def sky(name):
    """Fetch one 2k sky, copy it to web/public/sky/ and work out where its sun is and how bright."""
    ident, notes = SKIES[name]
    url, who = ph_api("files", ident)["hdri"]["2k"]["hdr"]["url"], ph_api("info", ident)["authors"]
    path = ROOT / f"sources/sky/{ident}/{ident}.hdr"
    if not path.exists():
        get(url, path)
    SKY.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(path, SKY / f"{name}.hdr")
    im = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float64)
    way, area = look_up(*im.shape[:2])
    L = im @ np.array([0.2126, 0.7152, 0.0722])
    d = way[np.unravel_index(np.argmax(L), L.shape)]
    for _ in range(3):  # centre of the glare
        near = way @ d > np.cos(np.radians(1.5))
        d = (way * (area * L ** 2 * near)[..., None]).sum((0, 1))
        d /= np.linalg.norm(d)
    angle = np.degrees(np.arccos(np.clip(way @ d, -1, 1)))
    ring = np.median(im[(angle > 3) & (angle < 5)], 0)
    beam = ((im - ring) * (area * (angle < 2.5))[..., None]).sum((0, 1))  # on a surface facing the sun
    dome = (im * (area * np.maximum(way[..., 1], 0))[..., None]).sum((0, 1)) - beam * max(d[1], 0)  # on level ground, without the sun
    row = lambda v, n=3: [round(float(x), n) for x in v]
    seen = beam @ [0.2126, 0.7152, 0.0722] > 0.05 * (dome @ [0.2126, 0.7152, 0.0722])
    deg = lambda x: round(float(np.degrees(x)) % 360, 1)
    sun = {"dir": row(d, 4), "elevation_deg": round(float(np.degrees(np.arcsin(d[1]))), 1), "azimuth_deg": deg(np.arctan2(d[2], d[0])), "bearing_deg": deg(np.arctan2(d[0], -d[2]))}
    print(f"{name:20} {'sun' if seen else 'brightest'} {sun}  beam {row(beam)}  dome {row(dome)}", flush=True)
    return name, {"file": f"{name}.hdr", "px": [im.shape[1], im.shape[0]], "sun": {**sun, "irradiance": row(beam)} if seen else None, "brightest": None if seen else sun, "sky_irradiance": row(dome),
                  "source_url": PH + ident, "download_url": url, "author": ", ".join(f"{k} ({v})" if v != "All" else k for k, v in who.items()) + ", Poly Haven", "licence": "CC0 1.0", "notes": notes + LOWER}


# ---------------------------------------------------------------- contact sheet

def light(c, n, arm, sun=(-0.45, 0.62, 0.64)):
    """Sun and sky on a surface seen from +z, with the same GGX and Lambert terms three.js uses."""
    unit = lambda v: np.array(v, np.float32) / np.linalg.norm(v)
    L, V = unit(sun), unit((0, 0, 1))
    H, n = unit(L + V), n / np.linalg.norm(n, axis=-1, keepdims=True)
    dot = lambda v, lo=0.0: np.clip(n @ v, lo, 1)[..., None]
    nl, nv, nh, up = dot(L), dot(V, 0.05), dot(H), (n[..., 1:2] + 1) / 2
    ao, r, metal = arm[..., 0:1], np.clip(arm[..., 1:2], 0.05, 1), arm[..., 2:3]
    f0, a2 = 0.04 * (1 - metal) + c * metal, r ** 4
    g = 0.5 / np.maximum(nl * np.sqrt(nv * nv * (1 - a2) + a2) + nv * np.sqrt(nl * nl * (1 - a2) + a2), 1e-4)
    spec = a2 / (np.pi * (nh * nh * (a2 - 1) + 1) ** 2) * g * (f0 + (1 - f0) * (1 - V @ H) ** 5)
    sky = rgb(0.27, 0.25, 0.23) + (rgb(0.92, 0.98, 1.08) - rgb(0.27, 0.25, 0.23)) * up
    return (c * (1 - metal) / np.pi + spec) * nl * 7.2 * rgb(1, 0.96, 0.88) + (c * (1 - metal) + f0 * (1 - 0.7 * r)) * sky * 0.9 * ao


def film(x, exposure=0.55):
    x = x * exposure
    return srgb(np.clip(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0, 1))


def sheet(path, size=320, columns=3):
    """Every set on a 1 m ball, on a 4 x 4 m wall, and close up at its own pixels; then the skies, whole
    and looking toward the sun. Reads the finished files."""
    cells, skies = [], SKY / "manifest.json"

    def cell(ims, text):
        c = np.full((size + 26, size * 3 + 18, 3), 255, np.uint8)
        x = 0
        for im in ims:
            c[:size, x:x + im.shape[1]] = film(im) * 255
            x += im.shape[1] + 4
        cv2.putText(c, text, (4, size + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1, cv2.LINE_AA)
        cells.append(c)

    for name, e in json.loads((OUT / "manifest.json").read_text()).items():
        load = lambda k: np.asarray(Image.open(OUT / e["maps"][k]).convert("RGBA"))
        c, n, arm = LIN[load("color")[..., :3]], load("normal")[..., :3].astype(np.float32) / 127.5 - 1, load("arm")[..., :3].astype(np.float32) / 255
        a = load("color")[..., 3:].astype(np.float32) / 255
        c = c * a + rgb(0.02, 0.025, 0.04) * (1 - a)
        (tw, th), lit = e["tile_m"], light(c, n, arm)
        w, h = max(1, round(size * tw / 4)), max(1, round(size * th / 4))
        wall = np.tile(cv2.resize(lit, (w, h), interpolation=cv2.INTER_AREA), (size // h + 1, size // w + 1, 1))[:size, :size]
        near = np.tile(lit, (size // lit.shape[0] + 1, size // lit.shape[1] + 1, 1))[:size, :size]
        k = max(1, int(1.35 * c.shape[1] / tw / size))  # texels per pixel on the ball
        fit = lambda m: cv2.resize(m, None, fx=1 / k, fy=1 / k, interpolation=cv2.INTER_AREA) if k > 1 else m
        y, x = np.mgrid[0:size, 0:size].astype(np.float32)
        x, y = (x + 0.5) / size * 2.1 - 1.05, 1.05 - (y + 0.5) / size * 2.1
        z = np.sqrt(np.clip(1 - x * x - y * y, 0, 1))
        lat, lon = np.arcsin(np.clip(y, -1, 1)), np.arctan2(x, np.maximum(z, 1e-4))
        at = lambda m: tap(np.ascontiguousarray(fit(m)), lon * 0.5 * np.ones(1, np.float32), lat * 0.5 * tw / th, tw)
        N = np.stack([x, y, z], -1)
        U = np.stack([np.cos(lon), 0 * lon, -np.sin(lon)], -1)
        t = at(n)
        ball = light(at(c), U * t[..., :1] + np.cross(N, U) * t[..., 1:2] + N * t[..., 2:], at(arm))
        ball = np.where((x * x + y * y < 1)[..., None], ball, 0.16)
        cell((ball, wall, near), f"{name}   {tw:g} x {th:g} m   {c.shape[1]} px")
    for name, e in json.loads(skies.read_text()).items() if skies.exists() else ():
        im = cv2.imread(str(SKY / e["file"]), cv2.IMREAD_UNCHANGED)[..., ::-1] * 2.2 / grey(np.array(e["sky_irradiance"], np.float32))
        sun = e["sun"] or e["brightest"]
        a, (y, x) = np.radians(sun["azimuth_deg"]), np.mgrid[0.7:-0.3:size * 1j, -0.5:0.5:size * 1j]  # 53 degrees wide, horizon low
        turn, up = a + np.arctan(x), np.arctan2(y, np.hypot(1, x))
        view = cv2.remap(im, ((turn / 2 / np.pi + 0.5) % 1 * im.shape[1] - 0.5).astype(np.float32), ((0.5 - up / np.pi) * im.shape[0] - 0.5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
        cell((cv2.resize(im, (size * 2, size), interpolation=cv2.INTER_AREA), view), f"{name}   {'sun' if e['sun'] else 'no sun; brightest'} {sun['elevation_deg']} deg up, {sun['azimuth_deg']} deg from +x toward +z")
    cells += [np.full_like(cells[0], 255)] * (-len(cells) % columns)
    Image.fromarray(np.vstack([np.hstack(cells[i:i + columns]) for i in range(0, len(cells), columns)])).save(path)


# ---------------------------------------------------------------- run

def main():
    a = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    a.add_argument("--only", help="comma-separated names of sets and skies (or none)")
    a.add_argument("--jobs", type=int, default=3)
    a.add_argument("--sheet", help="also draw a contact sheet of the finished sets to this file")
    a = a.parse_args()
    only = [*SETS, *SKIES] if a.only is None else [n for n in a.only.split(",") if n and n != "none"]
    if unknown := set(only) - {*SETS, *SKIES}:
        raise SystemExit(f"No such set or sky: {', '.join(sorted(unknown))}")
    for ident in dict.fromkeys(i for n in only if n in SETS for i in SETS[n][1]["scans"]):
        fetch(ident), credit(ident)

    def record(folder, known, made):
        """Bring the manifest in a folder up to date with what was just made."""
        if made:
            book = folder / "manifest.json"
            done = {**(json.loads(book.read_text()) if book.exists() else {}), **dict(made)}
            book.write_text(json.dumps({n: done[n] for n in known if n in done}, indent=1) + "\n")

    with ProcessPoolExecutor(a.jobs) as pool:
        record(OUT, SETS, list(pool.map(write, [n for n in only if n in SETS])))
    record(SKY, SKIES, [sky(n) for n in only if n in SKIES])
    if a.sheet:
        sheet(a.sheet)


if __name__ == "__main__":
    main()
