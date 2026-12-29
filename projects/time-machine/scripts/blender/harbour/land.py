"""The far ground: hills, harbour shores and the town round the 700 m square of ground.json, as one mesh that gets coarser with distance, with a picture of its slopes and one of what grows or lies on it.

  python land.py DIR [--tris 60000]

DIR holds dtm.npy and dsm.npy, Natural Resources Canada's 1 m lidar of 2020 (HRDEM St. John's; the address is in scripts/build_terrain.py) as int16 centimetres, rows south to north from x -2600, y -2400,
and what town.py wrote. Beyond the lidar hills.bin (25 m) is used. Heights are metres above mean sea level. Writes web/public/models/harbour/: far-1850.bin and far-1964.bin (before and after the harbour was filled), far.json, far-relief.webp, far-cover.webp."""
import json, math, pathlib, sys
import cv2, numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from scipy import ndimage
from shapely import contains_xy
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
import shore
ROOT = shore.ROOT; DATA, OUT = ROOT / "web/public/data", ROOT / "web/public/models/harbour"
STEP, N = 4, 2049; X0, Y0 = -350 - STEP * 900, -350 - STEP * 880; HALF = 350; MSL = .355; DEEP = -6.0
TX0, TY0, TSIZE = -1500, -1750, 4096; TPX = 2048                  # the two pictures cover this square


def smooth(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)


def grids(dtm):
    h = json.loads((DATA / "hills.json").read_text()); hills = np.fromfile(DATA / "hills.bin", "<u2").reshape(h["ny"], h["nx"]) * h["scale"] + h["offset"]
    X, Y = X0 + np.arange(N) * STEP, Y0 + np.arange(N) * STEP; U, V = np.meshgrid((X - h["x0"]) / h["step"], (Y - h["y0"]) / h["step"])
    z = ndimage.map_coordinates(hills, [V, U], order=1, mode="nearest").astype(np.float32)
    raw = np.load(dtm, mmap_mode="r"); a = np.array(raw, dtype=np.float32) / 100 + MSL; good = a > -200; a[~good] = 0
    # mean of the 4 m round each point, and how much of it the lidar saw
    w = cv2.blur(good.astype(np.float32), (5, 5)); a = cv2.blur(a, (5, 5)) / np.maximum(w, 1e-3); i0, j0 = (X + 2600).astype(int), (Y + 2400).astype(int); inx, iny = (i0 >= 0) & (i0 < raw.shape[1]), (j0 >= 0) & (j0 < raw.shape[0])
    L, W = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32); L[np.ix_(iny, inx)] = a[np.ix_(j0[iny], i0[inx])]; W[np.ix_(iny, inx)] = w[np.ix_(j0[iny], i0[inx])]
    # let the lidar fade out over 200 m towards its edge
    edge = ndimage.distance_transform_edt(np.pad(W > .95, 1)[:, :])[1:-1, 1:-1] * STEP; m = smooth(edge / 200) * (W > .95); return X, Y, z * (1 - m) + L * m


def join(X, Y, z, era, cut):
    """Meet the near ground exactly at its border and grow away from it over 130 m. `cut`: where the quay's edge is taken away, on both sides of the border alike."""
    g = json.loads((DATA / "ground.json").read_text()); near = np.fromfile(DATA / g["eras"][era][1], "<u2").reshape(g["ny"], g["nx"]) * g["scale"] + g["offset"]
    U, V = np.meshgrid(np.clip((X - g["x0"]) / g["step"], 0, g["nx"] - 1), np.clip((Y - g["y0"]) / g["step"], 0, g["ny"] - 1)); at = near[V.round().astype(int), U.round().astype(int)]
    i, j = np.clip(((np.clip(X, -HALF, HALF) - X0) / STEP).round().astype(int), 0, N - 1), np.clip(((np.clip(Y, -HALF, HALF) - Y0) / STEP).round().astype(int), 0, N - 1); far = z[np.ix_(j, i)]
    dx, dy = np.maximum(0, np.abs(X) - HALF), np.maximum(0, np.abs(Y) - HALF); d = np.hypot(*np.meshgrid(dx, dy)); wet = at < -3.9; off = np.where(wet | (far < -1), 0, at - far); out = z + off * (1 - smooth(d / 130)); out[d == 0] = at[d == 0]; out[cut] = DEEP; return out, d, near, g


def rtin(z, tol, keep):
    """Right-triangle mesh of a (2^k + 1) square grid: a triangle is split while its middle is off by more than `tol`."""
    n = z.shape[0] - 1; err = np.zeros_like(z); err[keep] = 1e9; s = 2
    dev = lambda j, i, dj, di: np.abs(z[j, i] - (z[j - dj, i - di] + z[j + dj, i + di]) / 2) / tol[j, i]
    while s <= n:
        h = s // 2; a, b = np.arange(h, n, s), np.arange(0, n + 1, s)
        for J, I, dj, di in ((b, a, 0, h), (a, b, h, 0)):
            j, i = np.meshgrid(J, I, indexing="ij"); e = dev(j, i, dj, di)
            if h > 1:
                q = h // 2
                for u, v in ((-q, -q), (-q, q), (q, -q), (q, q)):
                    jj, ii = j + u, i + v; ok = (jj >= 0) & (jj <= n) & (ii >= 0) & (ii <= n); e = np.maximum(e, np.where(ok, err[np.clip(jj, 0, n), np.clip(ii, 0, n)], 0))
            err[j, i] = np.maximum(err[j, i], e)
        j, i = np.meshgrid(a, a, indexing="ij"); turn = ((j // s + i // s) % 2) == 0; e = np.where(turn, dev(j, i, h, h), dev(j, i, h, -h))
        for u, v in ((-h, 0), (h, 0), (0, -h), (0, h)): e = np.maximum(e, err[j + u, i + v])
        err[j, i] = np.maximum(err[j, i], e); s *= 2
    # corners a, b are the long side, c the right angle; coordinates (i, j)
    T = np.array([[0, 0, n, n, n, 0], [n, n, 0, 0, 0, n]]); done = []
    while len(T):
        m = (T[:, 0:2] + T[:, 2:4]) // 2; small = np.abs(T[:, 0:2] - T[:, 4:6]).sum(1) <= 1; split = ~small & (err[m[:, 1], m[:, 0]] > 1); done.append(T[~split]); t, q = T[split], m[split]
        T = np.vstack([np.hstack([t[:, 4:6], t[:, 0:2], q]), np.hstack([t[:, 2:4], t[:, 4:6], q])])
    return np.vstack(done)


def pictures(where, fill):
    """far-relief: red and green are the slope to the east and north as an angle, blue how sunk the spot is. far-cover: red bare rock, green streets of 1922 and paved quays, blue trees and scrub in 2020."""
    raw = lambda f: np.array(np.load(where / f, mmap_mode="r")[TY0 + 2400:TY0 + 2400 + TSIZE, TX0 + 2600:TX0 + 2600 + TSIZE], dtype=np.float32) / 100 + MSL
    a = np.full((TSIZE, TSIZE), np.nan, np.float32); s = a.copy()
    for f, o in (("dtm.npy", a), ("dsm.npy", s)): r = raw(f); r[r < -200] = np.nan; o[:r.shape[0], :r.shape[1]] = r
    a = np.where(np.isnan(a), 0, a); s = np.where(np.isnan(s), a, s); f = cv2.GaussianBlur(a, (0, 0), 1.1); gy, gx = np.gradient(f); steep = np.degrees(np.arctan(np.hypot(gx, gy)))
    fine = cv2.GaussianBlur(a, (0, 0), .8) - cv2.GaussianBlur(a, (0, 0), 6); rough = np.sqrt(cv2.GaussianBlur(fine ** 2, (0, 0), 5)); sunk = np.clip(.5 + (cv2.GaussianBlur(a, (0, 0), 1) - cv2.GaussianBlur(a, (0, 0), 9)) * .16, 0, 1)
    # the map's streets, put in place by asking where on the map each point lies
    import town
    n = TPX; c = (np.arange(n) + .5) * TSIZE / n; X, Y = np.meshgrid(TX0 + c, TY0 + c); G = 65; g = np.linspace(0, n - 1, G); gx_, gy_ = np.meshgrid(TX0 + (g + .5) * TSIZE / n, TY0 + (g + .5) * TSIZE / n); q = np.c_[gx_.ravel(), gy_.ravel()]; p = q.copy()
    for _ in range(8): p = q - town.shift(p)
    A = np.linalg.inv(town.FIT[:, :2]); px = ((p - town.FIT[:, 2]) @ A.T).reshape(G, G, 2).astype(np.float32); u, v = np.meshgrid(np.arange(n) * (G - 1) / (n - 1), np.arange(n) * (G - 1) / (n - 1)); mx, my = (cv2.remap(px[..., k], u.astype(np.float32), v.astype(np.float32), cv2.INTER_LINEAR) for k in (0, 1))
    streets = cv2.remap(cv2.GaussianBlur(cv2.imread(str(where / "streets.png"), 0), (0, 0), 1.6), mx, my, cv2.INTER_LINEAR).astype(np.float32) / 255; streets *= (mx > 160) & (mx < 8810) & (my > 230) & (my < 4690) & ~((X > 1450) & (Y > 850)); H = np.load(where / "houses.npy"); built = np.zeros((n, n), np.uint8)
    for x, y in H[:, :2]: cv2.circle(built, (int((x - TX0) * n / TSIZE), int((y - TY0) * n / TSIZE)), 13, 1, -1)
    built = cv2.GaussianBlur(built.astype(np.float32), (0, 0), 6); hill = (Y < X * .83 - 930) | (X > 1320) & (Y > 640); small = lambda m: cv2.resize(m.astype(np.float32), (n, n), interpolation=cv2.INTER_AREA)
    rock = np.clip((small(steep) - 27) / 14, 0, 1); rock = np.maximum(rock, np.clip((small(rough) - .17) / .2, 0, 1) * hill) * np.where(hill, 1, 1 - built); streets = np.maximum(streets * (~hill | (Y > 640)), contains_xy(fill, X, Y))  # the ground filled in the 1960s is paved, and lies under water before
    tall = cv2.GaussianBlur(np.clip(s - a, 0, 12), (0, 0), 1.2); tree = small(np.clip((tall - .5) / 1.6, 0, 1)) * (1 - built * (~hill)); enc = lambda t: np.clip(127.5 + np.arctan(t) / (math.pi / 2) * 127.5, 0, 255).round().astype(np.uint8)
    relief = np.dstack([small(sunk) * 255, enc(small(gy)), enc(small(gx))]).round().astype(np.uint8); cover = (np.dstack([tree, np.clip(streets * 1.3, 0, 1), rock]) * 255).round().astype(np.uint8)
    cv2.imwrite(str(OUT / "far-relief.webp"), relief[::-1], [cv2.IMWRITE_WEBP_QUALITY, 88]); cv2.imwrite(str(OUT / "far-cover.webp"), cover[::-1], [cv2.IMWRITE_WEBP_QUALITY, 80]); print("pictures", [(OUT / f).stat().st_size for f in ("far-relief.webp", "far-cover.webp")])


def mesh(name, X, Y, today, era, solid, harbour, quays, holes, want):
    """One state of the land. `solid` is land about the harbour, `harbour` where the lidar's shore does not count, `quays` where the edge is a wharf that wharves.ts draws."""
    GX, GY = np.meshgrid(X, Y); at = lambda g: contains_xy(g, GX, GY); zone = box(-300, -900, 1660, 1200); wet = at(harbour.difference(solid)) | at(holes); land = at(solid.intersection(harbour.buffer(70)).difference(Polygon(shore.MOUTH))); sea = (today < .35) & (GX > -400) & ~land
    z = np.where(land, np.maximum(today, 1.5), today); z = np.where(wet | sea, DEEP, z)
    # the edge is cut back to lie under the deck, so that no slope sticks out into the water
    water = zone.difference(solid); cut = at(water.buffer(shore.BACK, join_style="mitre").intersection(quays).intersection(solid)) | wet; z, d, near, g = join(X, Y, z, era, cut)
    away = np.hypot(np.maximum(0, np.maximum(-150 - GX, GX - 285)), np.maximum(0, np.maximum(-250 - GY, GY - 210))); lo, hi = .0005, .02; border = (d <= STEP * 1.01) & (np.abs(np.maximum(np.abs(GX), np.abs(GY)) - HALF) < STEP * 1.01)
    for _ in range(9):
        k = math.sqrt(lo * hi); tol = np.clip(away * k, .3, 40).astype(np.float32); T = rtin(z.astype(np.float32), tol, border); c = (T[:, 0:2] + T[:, 2:4] + T[:, 4:6]) / 3; cx, cy = X0 + c[:, 0] * STEP, Y0 + c[:, 1] * STEP; T = T[~((np.abs(cx) < HALF) & (np.abs(cy) < HALF))]
        # nothing under the sea
        P = T.reshape(-1, 3, 2); low = z[P[..., 1], P[..., 0]].max(1) < -1; P = P[~low]; lo, hi = (k, hi) if len(P) > want else (lo, k)
    ids, inv = np.unique(P[..., 1].ravel() * N + P[..., 0].ravel(), return_inverse=True); F = inv.reshape(-1, 3); vi, vj = ids % N, ids // N; vx, vy, vz = X0 + vi * STEP, Y0 + vj * STEP, z[vj, vi]
    a, b, c = (np.c_[vx, vy][F[:, k]] for k in range(3)); u, v = b - a, c - a; flip = u[:, 0] * v[:, 1] < u[:, 1] * v[:, 0]; F[flip] = F[flip][:, ::-1]
    # the far ground keeps one more row under the near one, a little lower, so no light shows through the join
    V = list(np.c_[vx, vy, vz]); rim = {(x, y): i for i, (x, y, h) in enumerate(V) if max(abs(x), abs(y)) == HALF and h > -1}; low = {}; skirt = []
    for (x, y), i in rim.items():
        for ux, uy in ((STEP, 0), (0, STEP)):
            q = (x + ux, y + uy)
            if q in rim and max(abs(x + ux / 2), abs(y + uy / 2)) == HALF: skirt.append((i, rim[q]))
    for q in {q for e in skirt for q in e}: x, y, h = V[q]; low[q] = len(V); V.append((x * (1 - 3 / HALF), y * (1 - 3 / HALF), h - 1.2))
    F = np.vstack([F, [t for i, k_ in skirt for t in ((i, k_, low[k_]), (i, low[k_], low[i]))]]); V = np.array(V)
    # in blocks of about 900 m, so that those behind the viewer can be left out
    c = V[F].mean(1); block = (np.floor((c[:, 0] + 8100) / 900) * 100 + np.floor((c[:, 1] + 8100) / 900)).astype(int); F = F[np.argsort(block, kind="stable")]; block.sort(); cuts = np.r_[np.flatnonzero(np.diff(block, prepend=-1)), len(F)]
    q = np.c_[(V[:, 0] + 8000) / .25, (V[:, 1] + 8000) / .25, (V[:, 2] + 20) / .02].round().astype("<u2")
    with open(OUT / f"{name}.bin", "wb") as f: f.write(q.tobytes()); f.write(F.astype("<u4").tobytes())
    print(name, len(F), "triangles", len(V), "vertices", len(cuts) - 1, "blocks", (OUT / f"{name}.bin").stat().st_size, "bytes, off by", round(k, 5), "a metre away"); return dict(file=f"{name}.bin", vertices=len(V), triangles=len(F), cuts=[int(v) for v in cuts]), z


def main():
    where = pathlib.Path(sys.argv[1]); dtm = where / "dtm.npy"; want = int(sys.argv[sys.argv.index("--tris") + 1]) if "--tris" in sys.argv else 60000; OUT.mkdir(parents=True, exist_ok=True); X, Y, today = grids(dtm); zone = box(-300, -900, 1660, 1200)
    harbour, dock, river = Polygon(shore.water()).buffer(0), Polygon(shore.DOCK), Polygon(shore.RIVER).buffer(0); now = shore.modern(dtm); pictures(where, now.intersection(harbour))
    # Finger piers are drawn by the wharf builder, so here the shore runs behind them.
    solid = zone.difference(harbour).buffer(-6.5, join_style=2).buffer(6.5, join_style=2); quays = Polygon([(-300, -900), (300, -900), (1400, 262), (1400, 420), (1310, 1200), (-300, 1200)])
    old, z = mesh("far-1850", X, Y, today, 0, solid, harbour.union(zone.difference(solid)), quays, unary_union([dock, river, Polygon(shore.MOLE)]), want)
    new, _ = mesh("far-1964", X, Y, today, 2, now.union(zone.difference(box(-150, -950, 1650, 1010))), box(-140, -940, 1560, 990), Polygon([(-20, -700), (300, -700), (1440, 300), (1440, 520), (1560, 700), (1560, 1000), (-20, 1000)]), river, want)
    (OUT / "far.json").write_text(json.dumps(dict(states=[[1850, old], [1964, new]], scale=[.25, .25, .02], offset=[-8000, -8000, -20], pictures=[TX0, TY0, TSIZE], licence="Contains information licensed under the Open Government Licence - Canada (Natural Resources Canada, HRDEM lidar, St. John's 2020)")))
    np.savez_compressed(where / "far-grid.npz", z=z.astype(np.float32), today=today.astype(np.float32))


if __name__ == "__main__": main()
