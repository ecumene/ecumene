"""The rest of the town as W. P. Ryan's city map of 1922 draws it: every tinted cell inside ink lines becomes a plain house, and the gaps between the blocks become streets.

  python town.py OUTDIR      writes houses.npy (x, y, half length, half width, turn, stone 0/1, in a row 0/1) and streets.png for land.py

The map is placed with the matrix scripts/build_terrain.py found round sheet 7, bent by shifts found tile by tile against the City's building outlines of today (median miss 1.6 m in the old town).
Along the Battery and the South Side, where few old houses are left, the shifts were read by eye against the shore and are good to about 10 m."""
import math, pathlib, sys
import cv2, numpy as np
from scipy import ndimage
from scipy.interpolate import RBFInterpolator
from shapely import contains_xy
from shapely.geometry import Polygon
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import shore
MAP = shore.ROOT / "sources/maps/ryan-1922-city-map/ryan-1922-city-map.jpg"
FIT = np.array([[.389293238, .420992492, -3131.30863], [.440023688, -.413351686, -845.270823]])
# x, y on the plain fit, then how far to move. Found by matching 420 m tiles of the map with today's outlines; the last rows were read by eye.
BEND = """-240 1130 -16 -30|-30 1130 -14 -28|180 1130 -8 -21|390 1130 -2 -8|600 1130 2 -4|810 1130 5 -2|1020 1340 13 5|-240 920 -16 -28|-30 920 -12 -25|180 920 -6 -18|390 920 -2 -11|600 920 1 -7|810 920 4 -3|180 710 -4 -14|390 710 -1 -11|600 710 2 -9|810 710 5 -4|180 500 -1 -9|390 500 1 -9|600 500 2 -8|-450 290 -15 -18|-240 290 -15 -12
|-30 290 -7 -7|180 290 2 -3|390 290 5 -1|-660 80 -15 -13|-450 80 -15 -14|-240 80 -12 -10|-30 80 -4 -6|180 80 2 -1|390 80 4 0|-450 -130 -14 -9|-240 -130 -12 -8|-30 -130 2 0|180 -130 2 1|390 -130 3 2|-450 -340 -12 -6|-240 -340 -11 -5|-30 -340 3 3|-660 -550 -12 -7|-450 -550 -11 -5|-240 -550 -8 -1|-30 -550 3 4|-660 -760 -11 -7|-240 -760 -1 4
|1300 860 5 10|1450 800 25 40|1650 700 45 45|1790 600 45 45|300 -620 0 0|700 -250 0 0|1000 30 0 0|1300 230 5 10|1540 370 10 35|60 -900 0 0|-300 -1300 0 0"""
STONE = 22  # how much darker than the paper the tint for stone, concrete and brick is, in LAB lightness
P = np.array([[float(v) for v in r.split()] for r in BEND.replace("\n", "").split("|")]); shift = RBFInterpolator(P[:, :2], P[:, 2:], kernel="thin_plate_spline", smoothing=3)


def world(px):
    p = np.asarray(px, float) @ FIT[:, :2].T + FIT[:, 2]; return p + shift(p)


def main():
    out = pathlib.Path(sys.argv[1]); L = cv2.cvtColor(cv2.imread(str(MAP)), cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32); H, W = L.shape
    small = cv2.resize(L, None, fx=.125, fy=.125, interpolation=cv2.INTER_AREA); paper = cv2.GaussianBlur(ndimage.percentile_filter(small, 72, size=23), (0, 0), 6); D = cv2.resize(paper, (W, H), interpolation=cv2.INTER_CUBIC) - L
    ink = cv2.morphologyEx((D > 38).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((2, 2), np.uint8)); w = 1 - cv2.dilate(ink, np.ones((2, 2), np.uint8)).astype(np.float32); tint = cv2.blur(D * w, (5, 5)) / np.maximum(cv2.blur(w, (5, 5)), .04)
    cell = cv2.morphologyEx(((tint > 6) & (tint < 45) & (ink == 0)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); n, lab, st, _ = cv2.connectedComponentsWithStats(cell, connectivity=4); dark = ndimage.median(tint, lab, np.arange(n)); near = cv2.dilate(ink, np.ones((3, 3), np.uint8)); grown = cv2.dilate(cell, np.ones((5, 5), np.uint8))
    rows = []
    def take(ys, xs, depth, stone):
        pts = np.c_[xs, ys].astype(np.float32); (cx, cy), (a, b), turn = cv2.minAreaRect(pts); a, b = a + 1, b + 1
        if a < b: a, b, turn = b, a, turn + 90
        if len(xs) / (a * b) < .7 and depth < 2 and a * b > 60:
            u = np.array([math.cos(math.radians(turn)), math.sin(math.radians(turn))]); k = (pts - (cx, cy)) @ u; cut = 0
            for q in (k <= cut, k > cut):
                if q.sum() > 12: take(ys[q], xs[q], depth + 1, stone)
            return
        if a * b < 26 or b < 3.2 or a / b > 7: return
        rows.append((cx, cy, a / 2 + .6, b / 2 + .6, turn, stone))
    for i, s in enumerate(ndimage.find_objects(lab), 1):
        if not 16 < st[i, 4] < 7000: continue
        # a real house has ink nearly all the way round it
        s = tuple(slice(max(0, q.start - 3), q.stop + 3) for q in s); me = (lab[s] == i).astype(np.uint8); ring = (cv2.dilate(me, np.ones((5, 5), np.uint8)) > 0) & (me == 0)
        if near[s][ring].mean() < .62: continue
        ys, xs = np.nonzero(me); take(ys + s[0].start, xs + s[1].start, 0, dark[i] > STONE)
    R = np.array(rows, float); c = world(R[:, :2]); t = np.radians(R[:, 4]); tip = world(R[:, :2] + 10 * np.c_[np.cos(t), np.sin(t)]) - c; k = np.hypot(*tip.T) / 10; turn = np.arctan2(tip[:, 1], tip[:, 0])
    # a house with others against its long sides stands in a row
    side = np.c_[-np.sin(t), np.cos(t)] * (R[:, 3:4] + 2.5); touch = lambda q: grown[np.clip(q[:, 1].round().astype(int), 0, H - 1), np.clip(q[:, 0].round().astype(int), 0, W - 1)]; row = (touch(R[:, :2] + side) + touch(R[:, :2] - side)) > 0
    A = np.c_[c, R[:, 2] * k, R[:, 3] * k, turn, R[:, 5], row]; keep = (np.abs(A[:, 0] - 700) < 2600) & (np.abs(A[:, 1]) < 2000); A = A[keep]
    x, y, a, b = A[:, :4].T
    # letters, hachures and railway sidings also look like small cells
    A = A[(a * b > 7.5) & ~((a > 5 * b) & (b < 3.5)) & ~((x > 1450) & (y > 850)) & ~contains_xy(Polygon(shore.water()).buffer(0).buffer(-1), x, y) & ~contains_xy(Polygon(shore.RIVER).buffer(9), x, y) & ~contains_xy(Polygon(shore.HEAD).buffer(2), x, y)]
    np.save(out / "houses.npy", A); print(len(A), "houses,", int(A[:, 5].sum()), "of stone or brick,", int(A[:, 6].sum()), "in rows")
    # streets: paper no more than about 18 m wide between lines, joined to the open ground
    line = cv2.dilate(ink, np.ones((2, 2), np.uint8)); _, free, fs, _ = cv2.connectedComponentsWithStats((line == 0).astype(np.uint8), connectivity=4); open_ = free == 1 + int(np.argmax(fs[1:, 4])); disc = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (29, 29)); street = (cv2.morphologyEx(line, cv2.MORPH_CLOSE, disc) > 0) & open_
    street = cv2.morphologyEx(street.astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)); cv2.imwrite(str(out / "streets.png"), street * 255)


if __name__ == "__main__": main()
