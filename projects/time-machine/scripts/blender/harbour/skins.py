"""Surfaces of wharves, ships and distant houses, packed into two pictures for one texture array: colour, and normal x, normal y, roughness.
Made from the CC0 sets in web/public/textures and from drawing. Run: python -I skins.py. Writes skin-colour.webp, skin-relief.webp and skins.json."""
import json, math, pathlib
import cv2, numpy as np
ROOT = pathlib.Path(__file__).resolve().parents[3]; TEX = ROOT / "web/public/textures"; OUT = ROOT / "web/public/models/harbour"
N = 512; SETS = json.loads((TEX / "manifest.json").read_text()); rng = np.random.default_rng(7)
lin = lambda v: np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.clip(v, 0, 1) ** (1 / 2.4) - .055)
Y, X = (np.mgrid[0:N, 0:N] + .5) / N  # y down the picture


def read(name, tile, turn=False):
    """A set redrawn so that one repeat covers `tile` metres (a whole number of repeats). Returns linear colour, normal xy, roughness, shade."""
    s = SETS[name]; k = max(1, round(tile / s["tile_m"][0])); ims = [cv2.cvtColor(cv2.imread(str(TEX / s["maps"][m])), cv2.COLOR_BGR2RGB).astype(np.float32) / 255 for m in ("color", "normal", "arm")]
    ims = [cv2.resize(np.tile(cv2.resize(i, (max(N // k * 2, 16),) * 2, interpolation=cv2.INTER_AREA), (k, k, 1)), (N, N), interpolation=cv2.INTER_AREA) for i in ims]
    if turn: ims = [cv2.rotate(i, cv2.ROTATE_90_CLOCKWISE) for i in ims]
    c, n, a = ims; n = n[..., :2] * 2 - 1
    if turn: n = np.stack([n[..., 1], -n[..., 0]], -1)
    return lin(c), n, a[..., 1], a[..., 0]


def noise(fx, fy=None, octaves=4, seed=0):
    """Tileable value noise, about 0..1."""
    r = np.random.default_rng(seed); out = np.zeros((N, N), np.float32); amp, total = 1., 0.; fy = fy or fx
    for o in range(octaves):
        a, b = max(2, int(fx * 2**o)), max(2, int(fy * 2**o))
        if max(a, b) > N: break
        g = np.pad(r.random((b, a)).astype(np.float32), 2, mode="wrap"); m = cv2.resize(g, ((a + 4) * N // a + 1, (b + 4) * N // b + 1), interpolation=cv2.INTER_CUBIC); ox, oy = 2 * N // a, 2 * N // b
        out += amp * m[oy:oy + N, ox:ox + N]; total += amp; amp *= .5
    return out / total


def slope(h, metres):
    """Normal xy of a height field in metres; y up the picture."""
    k = N / metres; return np.stack([-(np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k / 2], -1)


def bump(n, d):
    v = n + d; return v / np.sqrt(1 + (v**2).sum(-1, keepdims=True)).clip(1)


ROWS = lambda k: ((Y * k).astype(int), Y * k % 1)
grey = lambda c: c.mean(-1, keepdims=True)


def planks(): c, n, r, a = read("wharf-planks", 3); return c * a[..., None]**.7, n, r
def timber(): c, n, r, a = read("wood-bare", 2); return c * a[..., None], n, r


def hull():
    """Painted strakes along u, 12 to 2 m, with puttied seams and a butt here and there."""
    c, n, r, a = read("painted-trim", 2); i, f = ROWS(12); d = np.minimum(f, 1 - f) * 2 / 12
    tone = rng.uniform(.86, 1.06, 12)[i]; h = .0026 * np.clip(1 - d / .014, 0, 1) * -1 + .0011 * noise(3, 24, 3, 1) + rng.uniform(-.0007, .0007, 12)[i]
    butt = np.zeros((N, N), bool)
    for k in range(12): x = int(rng.random() * N); butt |= (i == k) & (abs((np.arange(N)[None] - x + N // 2) % N - N // 2) < 1)
    h = h - .001 * butt; seam = np.clip(1 - d / .009, 0, 1) * .55 + butt * .4
    g = grey(c); g = g / g.mean(); v = .74 * tone[..., None] * (.75 + .25 * g) * (1 - seam[..., None]) * (.93 + .14 * noise(5, 14, 4, 2)[..., None]); return np.repeat(v, 3, -1), bump(n * .4, slope(cv2.GaussianBlur(h.astype(np.float32), (3, 3), 0), 2)), .42 + .25 * noise(8, 8, 3, 3)


def plates():
    """Steel shell plating, three strakes to 4 m, riveted."""
    i, f = ROWS(3); d = np.minimum(f, 1 - f) * 4 / 3; off = np.array([0, .5, .25])[i]; x = (X + off) % 1; e = np.minimum(x, 1 - x) * 4
    h = .004 * (f > .5) * 0 + .0045 * np.clip(d / .012, 0, 1) - .006 * np.exp(-((f - .5) / .33)**2) * np.exp(-((x - .5) / .3)**2) * .7 + .0035 * noise(5, 5, 3, 4)
    riv = np.zeros((N, N), np.float32)
    for row in range(3):
        for off2 in (.05, .11):
            for side in (0, 1):
                y = (row + side) * N / 3 + (off2 if not side else -off2) * N / 4
                for k in range(0, 40): cv2.circle(riv, (int((k + .5) * N / 40), int(y) % N), 1, 1., -1)
    h += .004 * cv2.GaussianBlur(riv, (3, 3), 0); seam = np.clip(1 - np.minimum(d, e) / .012, 0, 1); rust = np.clip(noise(6, 10, 5, 5) * 1.6 - .95, 0, 1) * (.3 + seam)
    v = .72 * (.92 + .16 * noise(4, 7, 4, 6)) * (1 - .35 * seam); c = np.stack([v, v, v], -1); c = c * (1 - rust[..., None] * .45) + rust[..., None] * .45 * np.array([.34, .17, .08]); return c, bump(np.zeros((N, N, 2)), slope(h.astype(np.float32), 4) * .8), .48 + .2 * noise(9, 9, 3, 7) + .2 * rust


def deck():
    """Laid pine deck, planks 125 mm along u, payed with pitch."""
    c, n, r, a = read("wood-bare", 2); i, f = ROWS(16); d = np.minimum(f, 1 - f) * 2 / 16; seam = np.clip(1.4 - d / .0045, 0, 1); tone = rng.uniform(.84, 1.12, 16)[i]
    g = grey(c); v = g / g.mean() * np.array([.36, .32, .26]) * tone[..., None] * (.82 + .36 * noise(5, 5, 4, 8)[..., None]); v = v * (1 - .88 * seam[..., None]); h = -.002 * np.clip(1 - d / .007, 0, 1); return v, bump(n * .6, slope(h.astype(np.float32), 2)), .72 + .12 * noise(6, 6, 3, 9) - .2 * seam


def canvas():
    """Sailcloth: 0.6 m cloths along v, stitched seams, a few patches, mildew and creases."""
    c, n, r, a = read("canvas", 2.4); g = grey(c); g = g / g.mean(); x = X * 4 % 1; d = np.minimum(x, 1 - x) * .6; seam = np.clip(1 - abs(d - .016) / .004, 0, 1)
    h = .0012 * np.clip(1 - d / .02, 0, 1) + .012 * noise(7, 3, 4, 10) + .003 * noise(24, 9, 2, 11); v = .62 * (.8 + .2 * g) * (.84 + .32 * noise(3, 4, 5, 12)[..., None]) * np.array([1., .955, .86]); v = v * (1 - .22 * seam[..., None])
    for k in range(5):
        px, py, w, q = int(rng.random() * (N - 90)), int(rng.random() * (N - 90)), int(rng.uniform(30, 85)), int(rng.uniform(26, 80)); t = rng.uniform(.86, 1.12); v[py:py + q, px:px + w] *= t; h[py:py + q, px:px + w] += .0012
        cv2.rectangle(h, (px, py), (px + w, py + q), float(h[py, px]) - .001, 1)
    return v, bump(n * .35, slope(h.astype(np.float32), 2.4)), np.full((N, N), .88)


def iron():
    c, n, r, a = read("cast-iron", .5); g = grey(c); return np.repeat(g / g.mean() * .5, 3, -1) * .7 + c / c.mean((0, 1)) * .5 * .3, n * .8, r


def rope():
    """Coiled or flaked cordage, strands across u."""
    k = 14; i, f = ROWS(k); u = X * 26 + f * .8; h = np.sqrt(np.clip(1 - (2 * f - 1)**2, 0, 1)) * .012 + .003 * np.sin(u * 2 * np.pi); v = np.array([.30, .235, .15]) * (.35 + 55 * h[..., None]) * (.8 + .4 * noise(8, 8, 3, 13)[..., None]) * rng.uniform(.85, 1.1, k)[i][..., None]
    return v, bump(np.zeros((N, N, 2)), slope(h.astype(np.float32), .5) * .7), np.full((N, N), .93)


def crib():
    """Face of a crib wharf: spruce logs laid up with gaps, seen from the water; 6 courses to 2 m."""
    c, n, r, a = read("wood-bare", 2); i, f = ROWS(6); q = 2 * f - 1; w = .86; round_ = np.sqrt(np.clip(1 - (q / w)**2, 0, 1)); gap = np.clip((abs(q) - w) / .06, 0, 1); g = grey(c)
    v = g / g.mean() * np.array([.165, .15, .13]) * rng.uniform(.72, 1.2, 6)[i][..., None] * (.35 + .65 * round_[..., None]**.6) * (1 - .93 * gap[..., None]) * (.8 + .4 * noise(3, 12, 4, 14)[..., None]); h = round_ * .11; return v, bump(n * .7, slope(h.astype(np.float32), 2)), .9 - .1 * noise(6, 6, 3, 15)


def fish():
    """Eighteen split cod, flesh up, broad at the nape (left) and narrow at the tail, in three columns and six rows; goods.ts cuts them out one by one. The ground between is as dark as their edges."""
    own = np.random.default_rng(23); v = np.full((N, N, 3), (.17, .15, .11)); h = np.zeros((N, N), np.float32); s = N / 2
    half = np.array([(-.27, .03), (-.255, .105), (-.20, .135), (-.12, .132), (-.02, .105), (.09, .062), (.19, .026), (.24, .018), (.275, .045), (.295, .042), (.28, 0)]); shape = np.concatenate([half, half[::-1] * [1, -1]])
    for row in range(6):
        for k in range(3):
            at = np.array([(k + .5) * 2 / 3, (row + .5) / 3]); p = (shape * (1 + own.normal(0, .035, shape.shape)) + at) * s; m = np.zeros((N, N), np.uint8); cv2.fillPoly(m, [np.round(p * 16).astype(int)], 255, cv2.LINE_AA, 4); al = (m / 255.)[..., None]
            core = np.clip(cv2.distanceTransform((m > 127).astype(np.uint8), cv2.DIST_L2, 3) / s / .045, 0, 1); red = own.uniform(.93, 1.0); col = (np.array([.23, .20, .145]) * (1 - core[..., None]) + np.array([.44, .405, .315]) * core[..., None]) * own.uniform(.72, 1.05) * np.array([1, red, red**2])
            # the gap where the backbone was, and the ribs' marks across the thick of the fish
            u, w = (X * 2 - at[0]), (Y * 2 - at[1]); bone = np.clip(1 - abs(w) / .008, 0, 1) * (u > -.24) * (u < .21); ribs = np.clip(np.sin((abs(w) * 1.1 + u) * 150) - .55, 0, 1) * np.clip(1 - abs(w) / .10, 0, 1) * (u > -.22) * (u < .02); col = col * (1 - .42 * bone - .20 * ribs)[..., None]
            v = v * (1 - al) + col * al; h = np.maximum(h, (.004 + .011 * core - .004 * bone) * al[..., 0])
    v = v * (.76 + .48 * noise(26, 26, 3, 16)[..., None]); return v, bump(np.zeros((N, N, 2)), slope(cv2.GaussianBlur(h.astype(np.float32), (3, 3), 0), 2)), np.full((N, N), .84)


def stack():
    """Edge of a pile of dried cod: thin stiff layers, ragged and dark between."""
    k = 30; i, f = ROWS(k); wave = (noise(6, 5, 3, 23) - .5) * .05; f = (Y + wave) * k; i = f.astype(int) % k; f = f % 1; h, v = np.zeros((N, N)), np.zeros((N, N))
    for row in range(k):
        m = i == row; x = (X + rng.random()) % 1; n = rng.integers(3, 5); q = x * n % 1; w = np.minimum(q, 1 - q); thick = np.clip(w * 7, 0, 1) * (.70 + .28 * np.sin(q * 5 + row)); on = abs(f - .5) < thick / 2; part = (x * n).astype(int); t = rng.uniform(.55, 1.1, n + 1)[part]; v = np.where(m, np.where(on, t, .24), v); h = np.where(m & on, .02 * t, h)
    v = v[..., None] * np.array([.33, .30, .225]) * (.7 + .6 * noise(30, 14, 3, 24)[..., None]); return cv2.GaussianBlur(v.astype(np.float32), (3, 3), 0), bump(np.zeros((N, N, 2)), slope(cv2.GaussianBlur(h.astype(np.float32), (3, 3), 0), 1) * .5), np.full((N, N), .88)


def lumps():
    """Broken coal, or beach stones when tinted; about 60 mm lumps in a metre."""
    k = 15; p = (np.stack(np.meshgrid(np.arange(k), np.arange(k)), -1).reshape(-1, 2) + rng.uniform(.1, .9, (k * k, 2))) / k; best = np.full((N, N), 9.); two = best.copy(); who = np.zeros((N, N), int)
    for j, (x, y) in enumerate(p):
        dx, dy = (X - x + .5) % 1 - .5, (Y - y + .5) % 1 - .5; t = rng.uniform(0, 3.1); d = np.hypot(dx * math.cos(t) + dy * math.sin(t), (dy * math.cos(t) - dx * math.sin(t)) * 1.35); near = d < best; two = np.where(near, best, np.minimum(two, d)); best = np.where(near, d, best); who = np.where(near, j, who)
    edge = np.clip((two - best) * 26, 0, 1); f = rng.normal(0, .32, (k * k, 2))[who]; v = np.repeat((.5 * rng.uniform(.6, 1.35, k * k)[who] * (.18 + .82 * edge))[..., None], 3, -1); return v, bump(f * edge[..., None], slope((edge**.5 * .02).astype(np.float32), 1)), .45 + .4 * rng.random(k * k)[who]


def clapboard(): c, n, r, a = read("clapboard-worn", 2.52); g = grey(c); return c / c.mean((0, 1)) * .3 * .7 + np.repeat(g / g.mean(), 3, -1) * .3 * .7 + 0 * a[..., None], n, r
def roof(): c, n, r, a = read("shingle-old", 2); return c * a[..., None], n, r
def concrete(): c, n, r, a = read("concrete-old", 2); return c, n, r
def stone(): c, n, r, a = read("stone-rubble", 2); return c * a[..., None]**.6, n, r
def painted(): c, n, r, a = read("painted-trim", 2); g = grey(c); return np.repeat(g / g.mean() * .74, 3, -1) * (.93 + .14 * noise(4, 6, 4, 17)[..., None]), n * .7, r


def barrel():
    """Staves up v, nineteen to a metre and a half; v runs from head to head, with four pairs of hoops."""
    c, n, r, a = read("wood-bare", 1, True); k = 12; i, f = (X * k).astype(int), X * k % 1; d = np.minimum(f, 1 - f) / k; v = grey(c) / c.mean() * np.array([.235, .185, .125]) * rng.uniform(.75, 1.2, k)[i][..., None] * (1 - .75 * np.clip(1 - d / .004, 0, 1))[..., None]; h = -.003 * np.clip(1 - d / .005, 0, 1)
    for at in (.045, .10, .27, .33, .67, .73, .90, .955):
        m = (abs(Y - at) < .017); v = np.where(m[..., None], np.array([.13, .10, .07]) * (.7 + .5 * noise(20, 4, 3, 18)[..., None]), v); h = np.where(m, .006 * np.sqrt(np.clip(1 - ((Y - at) / .017)**2, 0, 1)), h)
    return v * (.8 + .4 * noise(5, 5, 4, 19)[..., None]), bump(n * .5, slope(h.astype(np.float32), 1)), np.full((N, N), .82)


def ribbed():
    """Pressed steel with upright ribs 0.25 m apart: containers and iron sheds."""
    f = X * 4 % 1; h = .034 * np.clip((abs(f - .5) - .16) / .12, 0, 1); rust = np.clip(noise(7, 3, 5, 20) * 1.8 - 1.12, 0, 1); v = .72 * (.9 + .2 * noise(5, 3, 4, 21)); c = np.stack([v] * 3, -1) * (1 - rust[..., None]) + rust[..., None] * np.array([.3, .15, .07]); return c, bump(np.zeros((N, N, 2)), slope(cv2.GaussianBlur(h.astype(np.float32), (5, 5), 0), 1) * .8), .5 + .3 * rust


def glass(): g = np.full((N, N, 3), .5); return g, slope((.0012 * noise(4, 4, 3, 22)).astype(np.float32), 1), np.full((N, N), .09)


# name: maker, metres a repeat covers across and up, whether it is painted (then the picture only holds light and dark round `mean`)
SKINS = {"planks": (planks, 3, 3, 0), "timber": (timber, 2, 2, 0), "hull": (hull, 2, 2, 1), "plates": (plates, 4, 4, 1), "deck": (deck, 2, 2, 0), "canvas": (canvas, 2.4, 2.4, 1), "iron": (iron, .5, .5, 1), "rope": (rope, .5, .5, 0), "crib": (crib, 2, 2, 0), "fish": (fish, 2, 2, 0),
         "lumps": (lumps, 1, 1, 1), "clapboard": (clapboard, 2.52, 2.52, 1), "roof": (roof, 2, 2, 0), "concrete": (concrete, 2, 2, 0), "stone": (stone, 2, 2, 0), "painted": (painted, 2, 2, 1), "barrel": (barrel, 1, 1, 0), "ribbed": (ribbed, 1, 1, 1), "glass": (glass, 1, 1, 1), "stack": (stack, 1, 1, 0)}

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True); cols, rels, info = [], [], []
    for name, (make, tu, tv, paint) in SKINS.items():
        c, n, r = make(); c = np.clip(c, .002, 1); mean = c.reshape(-1, 3).mean(0); print(name, mean.round(3)); info.append({"name": name, "tile": [tu, tv], "paint": paint, "mean": [round(float(v), 4) for v in mean]})
        cols.append(np.round(srgb(c) * 255)); rels.append(np.round(np.dstack([np.clip(n, -1, 1) * 127.5 + 127.5, np.clip(r, 0, 1) * 255])))
    for name, stack, q in (("skin-colour", cols, 84), ("skin-relief", rels, 88)):
        im = np.vstack(stack).astype(np.uint8); cv2.imwrite(str(OUT / f"{name}.webp"), cv2.cvtColor(im, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_WEBP_QUALITY, q]); print(name, (OUT / f"{name}.webp").stat().st_size // 1024, "KB")
    (OUT / "skins.json").write_text(json.dumps({"size": N, "layers": info}, separators=(",", ":")))
