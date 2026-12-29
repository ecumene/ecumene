"""Plain houses beyond the traced streets, with their heights and the years they stood.

  python roofs.py DIR      DIR as for land.py, with houses.npy from town.py. Writes web/public/models/harbour/town.bin and town.json.

Houses on Ryan's map of 1922 that still have a roof in the lidar of 2020 keep its height; the others get the height of their nearest neighbours that do. Flat blocks of the lidar that the map does not have are later buildings.
When each house went or came is not known: those years are spread at random over the time it happened in.
How far the town reached is known better. Blocks inside the heavy outlines of the Admiralty's chart of 1862 are taken as built by 1850; a photograph of about 1883 (Memorial University, archives 446) shows houses thinning out
up the hill west of the town and fields beyond, so the rest are spread over the years to 1920, sooner near the old blocks. What the fire of 8 July 1892 burnt is taken from the plan in D. W. Prowse's History of 1895, page 522."""
import json, math, pathlib, sys
import cv2, numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely import contains_xy
from shapely.geometry import Polygon
from shapely.ops import unary_union
import shore
X0, Y0, MSL = -2600, -2400, .355; rng = np.random.default_rng(3)
# Read on a copy of the chart 1012 pixels wide; north is up and a pixel is 5.53 m, by the Roman Catholic cathedral and Fort Amherst (good to about 25 m)
BLOCKS = [(118 + (u - 283) * 5.53, 668 - (v - 583) * 5.53) for u, v in ((207, 872), (213, 845), (221, 815), (223, 795), (231, 770), (243, 735), (254, 705), (262, 683), (266, 640), (250, 633), (270, 612), (287, 595), (299, 580), (313, 556), (327, 531), (343, 514), (372, 502), (405, 508), (430, 515), (470, 498), (470, 545), (400, 580), (330, 670), (290, 760), (265, 810), (240, 885))]
# Read on a copy of the fire plan 1500 pixels wide, and placed by four churches
FIRE = [(651, 388), (690, 395), (725, 412), (765, 430), (800, 425), (845, 405), (900, 388), (960, 380), (1012, 376), (1020, 420), (1060, 430), (1105, 430), (1120, 458), (1185, 478), (1292, 480), (1262, 520), (1250, 545), (1200, 545), (1180, 530), (1105, 512), (1040, 530), (1000, 530), (960, 555), (880, 560), (830, 575), (775, 595), (755, 560), (757, 520), (742, 505), (728, 470), (700, 440)]
CHURCHES = np.array([(861, 378, 130, 662), (1107, 397, 740, 1143), (413, 657, -345, -871), (553, 769, 154, -804)], float)


def burnt():
    """The outline of the fire in metres."""
    u, v, x, y = CHURCHES.T; M = np.block([[u[:, None], -v[:, None], np.ones((4, 1)), np.zeros((4, 1))], [v[:, None], u[:, None], np.zeros((4, 1)), np.ones((4, 1))]]); (a, b, c, d), *_ = np.linalg.lstsq(M * np.r_[np.ones(4), -np.ones(4)][:, None], np.r_[x, y], rcond=None)
    q = np.array(FIRE, float); print("fire plan off by", np.round(np.hypot(a * u - b * v + c - x, -(b * u + a * v + d) - y)), "m at the churches"); return Polygon(np.c_[a * q[:, 0] - b * q[:, 1] + c, -(b * q[:, 0] + a * q[:, 1] + d)]).buffer(0)


def begun(h):
    """First year of each house of 1922."""
    from shapely import distance, points
    d = distance(Polygon(BLOCKS).buffer(0), points(h[:, :2])); u, v = rng.random(len(h)), rng.random(len(h)); south = (h[:, 1] < h[:, 0] * .83 - 560) & (h[:, 1] < h[:, 0] * .83 - 480); battery = (h[:, 0] > 1200) & (h[:, 1] > 500)
    grown = np.where(d < 1, np.where(u < .85, 1850, 1850 + 35 * v), np.where(d < 170, 1856 + 45 * v * (.4 + .6 * d / 170), np.where(u < .12, 1850 + 34 * v, 1884 + 36 * v**.8))); return np.where(south, np.where(u < .6, 1850, 1855 + 45 * v), np.where(battery, np.where(u < .5, 1850, 1865 + 50 * v), grown))


def boxes(mask, least):
    """Rectangles that fill the patches of a mask: x, y, half length, half width, turn."""
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), connectivity=4); out = []
    def take(ys, xs, depth):
        pts = np.c_[xs, ys].astype(np.float32); (cx, cy), (a, b), t = cv2.minAreaRect(pts); a, b = a + 1, b + 1
        if a < b: a, b, t = b, a, t + 90
        if len(xs) / (a * b) < .74 and depth < 4 and a * b > 150:
            u = np.array([math.cos(math.radians(t)), math.sin(math.radians(t))]); k = (pts - (cx, cy)) @ u; cut = (k.min() + k.max()) / 2
            for q in (k <= cut, k > cut):
                if q.sum() > least / 2: take(ys[q], xs[q], depth + 1)
            return
        if a * b >= least * .8 and b > 4: out.append((X0 + cx + .5, Y0 + cy + .5, a / 2, b / 2, math.radians(t)))
    for i, s in enumerate(ndimage.find_objects(lab), 1):
        if st[i, 4] >= least: ys, xs = np.nonzero(lab[s] == i); take(ys + s[0].start, xs + s[1].start, 0)
    return np.array(out)


def spots(h, k=6):
    """Points spread over a house, for looking up the lidar: (houses, k*k, 2) as column and row."""
    u = (np.arange(k) + .5) / k * 2 - 1; a, b = [v.ravel() for v in np.meshgrid(u, u)]; c, s = np.cos(h[:, 4:5]), np.sin(h[:, 4:5]); p, q = h[:, 2:3] * a, h[:, 3:4] * b; return np.stack([h[:, 0:1] + c * p - s * q - X0, h[:, 1:2] + s * p + c * q - Y0], -1).astype(int)


def main():
    where = pathlib.Path(sys.argv[1]); raw = [np.array(np.load(where / f, mmap_mode="r"), np.float32) / 100 + MSL for f in ("dtm.npy", "dsm.npy")]; land, top = raw; none = land < -200; land[none] = np.nan; high = np.where(np.isnan(land), 0, top - land); H, W = land.shape
    old = np.load(where / "houses.npy"); look = lambda grid, h: (lambda p: grid[np.clip(p[..., 1], 0, H - 1), np.clip(p[..., 0], 0, W - 1)])(spots(h)); up = look(high, old); there = ((up > 2.3) & (up < 17)).mean(1) > .62; tall = np.array([np.median(u[u > 2.3]) if (u > 2.3).any() else 0 for u in up])
    tree = cKDTree(old[there, :2]); _, near = tree.query(old[:, :2], 9); size = np.where(there, tall, np.median(tall[there][near], 1) * rng.uniform(.86, 1.12, len(old))); big = old[:, 2] * old[:, 3] > 75; size = np.where(big & ~there, np.maximum(size, 8), size)
    # treetops over small roofs read too high: a wooden house was seldom much taller than it was wide, a little more so in a row
    size = np.minimum(size, 2.6 + 1.9 * old[:, 3] + 1.6 * (old[:, 6] > 0)).clip(3.2, 14)
    # long low sheds of the railway, the dock and the wharves
    shed = ~there & (old[:, 2] > 3 * old[:, 3]) & (old[:, 3] > 3.4) & ((old[:, 1] < -540) & (old[:, 0] < 330) & (old[:, 1] > old[:, 0] * .83 - 960)); size = np.where(shed, 5.6, size)
    # later buildings: flat enough to be a roof, not a tree
    soft = cv2.GaussianBlur(high, (0, 0), 1); rough = cv2.blur(np.abs(high - soft), (5, 5)); roof = (high > 2.6) & (rough < .42); roof = cv2.morphologyEx(roof.astype(np.uint8), cv2.MORPH_OPEN, np.ones((4, 4), np.uint8))
    taken = np.zeros_like(roof)
    for h, t in zip(old, there):
        if t: c, s = math.cos(h[4]), math.sin(h[4]); q = np.array([(1, 1), (-1, 1), (-1, -1), (1, -1)]) * (h[2:4] + 1.5) @ np.array([[c, s], [-s, c]]) + h[:2] - [X0, Y0]; cv2.fillPoly(taken, [q.round().astype(int)], 1)
    new = boxes(cv2.morphologyEx(((roof > 0) & (taken == 0)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)), 45); up2 = look(high, new); tall2 = np.median(up2, 1); good = (up2 > 2.3).mean(1) > .7; new, tall2 = new[good], tall2[good]
    water = Polygon(shore.water()).buffer(0); wet = contains_xy(water, new[:, 0], new[:, 1])
    # a roof is smooth inside its edges, a treetop is not; and nobody built on the South Side hills above the road
    inner = new.copy(); inner[:, 2:4] *= .6; smooth = np.median(look(np.abs(high - soft), inner), 1); slope = new[:, 1] < new[:, 0] * .83 - 905; good = (smooth < np.where(slope, .05, .09)); new, tall2, wet = new[good], tall2[good], wet[good]
    # the wharves in the square carry only the sheds of the insurance plans
    decks = [d for d in json.loads((shore.ROOT / "web/public/models/harbour/wharves.json").read_text())["decks"] if d["f"] < 1964]; piers, near = (unary_union([Polygon(d["poly"]).buffer(1 + 2 * d["near"]) for d in decks if d["near"] >= least]) for least in (0, 1))
    dry = ~contains_xy(near, old[:, 0], old[:, 1]) & ~(contains_xy(water.buffer(1), old[:, 0], old[:, 1]) & ~contains_xy(piers, old[:, 0], old[:, 1])); old, size, there = old[dry], size[dry], there[dry]; size = np.where(contains_xy(piers, old[:, 0], old[:, 1]), rng.uniform(3.6, 6.2, len(old)), size)
    ground = lambda h: (lambda g: (np.nanmin(np.where(np.isnan(g), 99, g), 1), np.nanmedian(np.where(np.isnan(g), 0, g), 1)))(look(land, h)); rows = []
    for h, height, stone, row, frm, to in ((old, size, old[:, 5], old[:, 6], begun(old), np.where(there, shore.END, rng.integers(1948, 1976, len(old)))), (new, tall2, new[:, 2] * new[:, 3] > 120, np.zeros(len(new)), np.where(wet, 1966, rng.integers(1951, 1987, len(new))), np.full(len(new), shore.END))):
        lo, mid = ground(h); keep = (np.abs(h[:, 0] - 700) < 2500) & (np.abs(h[:, 1]) < 1950) & (mid > .3)
        rows.append(np.c_[h[:, :5], lo, mid, height, stone, row, frm, to][keep])
    A = np.vstack(rows); block = (np.floor((A[:, 0] + 2000) / 220) * 40 + np.floor((A[:, 1] + 2000) / 220)).astype(int); A = A[np.argsort(block, kind="stable")]; block.sort(); cuts = np.r_[np.flatnonzero(np.diff(block, prepend=-1)), len(A)]
    # stores and fish houses stood along the water, their gables towards it
    from shapely import distance, points
    where_ = points(A[:, :2]); shore_ = (distance(water, where_) < 42) | (A[:, 7] == 5.6); shore_ &= (A[:, 10] < 1923) & ~((A[:, 0] > 1200) & (A[:, 1] > 500)); fire = contains_xy(burnt(), A[:, 0], A[:, 1]) & (A[:, 10] < 1892)
    # 14 bytes a house: place in quarter metres, half sizes in tenths, ground in twentieths, height in tenths, turn in 256ths of half a turn, first and last year from 1850; the top bits of the first half size mark stone, a row, the waterside and the fire
    rec = np.zeros(len(A), dtype=[("x", "<i2"), ("y", "<i2"), ("a", "<u2"), ("b", "u1"), ("turn", "u1"), ("z", "<i2"), ("drop", "u1"), ("h", "u1"), ("f", "u1"), ("t", "u1")]); q = lambda v, hi: np.clip(np.round(v), 0, hi)
    rec["x"], rec["y"] = np.round(A[:, 0] * 4), np.round(A[:, 1] * 4); rec["a"] = q(A[:, 2] * 10, 4095).astype(int) + 4096 * (A[:, 8] > 0) + 8192 * (A[:, 9] > 0) + 16384 * shore_ + 32768 * fire; rec["b"] = q(A[:, 3] * 5, 255); rec["turn"] = np.round(A[:, 4] / math.pi * 256).astype(int) % 256; rec["z"] = np.round(A[:, 6] * 20); rec["drop"] = q((A[:, 6] - A[:, 5]) * 10, 255); rec["h"] = q(A[:, 7] * 5, 255); rec["f"] = q(A[:, 10] - 1850, 255); rec["t"] = q(A[:, 11] - 1850, 255)
    out = shore.ROOT / "web/public/models/harbour"; rec.tofile(out / "town.bin"); (out / "town.json").write_text(json.dumps(dict(count=len(A), cuts=[int(c) for c in cuts]), separators=(",", ":")))
    print(len(old), "of 1922,", int(there.sum()), "still there;", len(new), "later;", len(A), "written,", len(cuts) - 1, "blocks,", (out / "town.bin").stat().st_size // 1024, "KB;", int(shore_.sum()), "by the water,", int(fire.sum()), "burnt; standing in 1850, 1883, 1900:", [int(((A[:, 10] <= y) & (A[:, 10] < 1923)).sum()) for y in (1850, 1883, 1900)], "heights", np.percentile(size, [5, 25, 50, 75, 95]).round(1), np.percentile(tall2, [5, 50, 95, 99]).round(1)); np.save(where / "roofs.npy", A)


if __name__ == "__main__": main()
