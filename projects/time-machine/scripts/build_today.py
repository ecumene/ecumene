#!/usr/bin/env python3
"""The rest of today's town: the addresses, houses and roads of St. John's and Mount Pearl on today's map, for the places nobody has looked up yet.

  python3 scripts/build_today.py        needs duckdb, numpy, scipy, opencv, shapely, pyproj and rasterio

Reads one release of Overture Maps. Its rows for this area are kept in sources/overture/ and fetched when missing, and so are the heights read from the federal lidar of 2020. Writes web/public/today/:
  today.json      streets with their towns, names of roads and buildings, and how the other files are laid out
  addresses.bin   number, letter and place of each address, and whether its house is clear, only likely, or not there
  boxes.bin       houses as plain boxes. One that is not a rectangle is cut into a few. They stand on the ground as the site draws it, so run this again after scripts/blender/harbour/land.py
  roads.bin       the middle lines of the roads, but for those still being built
  land.bin        the ground from where far-1964.bin ends to the edge of the city
World frame: metres, x east and y north of 47.5615 N, 52.7122 W. Heights: metres above mean sea level."""
import collections, difflib, heapq, json, math, os, pathlib, re, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import cv2, duckdb, numpy as np, shapely
from pyproj import Transformer
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely.ops import substring

ROOT = pathlib.Path(__file__).resolve().parents[1]; SRC, OUT, FAR = ROOT / "sources/overture", ROOT / "web/public/today", ROOT / "web/public/models/harbour"
RELEASE = "2026-12-16.0"; AREA = (-52.95, 47.40, -52.60, 47.68)
LAT0, LON0 = 47.5615, -52.7122; MX, MY = 111320 * math.cos(math.radians(LAT0)), 111180
X0, Y0, X1, Y1 = -15400, -17900, 4800, 7900          # what is kept
CELL = 1024                                         # boxes come in squares of this size, so that those out of sight are not drawn
TOWNS = {"ST. JOHN'S": "St. John’s", "MOUNT PEARL": "Mount Pearl", "GOULDS": "Goulds", "SHEA HEIGHTS": "Shea Heights", "KILBRIDE": "Kilbride"}
LIDAR = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/NRCAN-St_Johns_2020_2-1m-{}.tif"
MRDEM = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/mrdem-30/mrdem-30-dtm.tif"
MSL = .355                                          # lidar heights to heights above mean sea level, see build_terrain.py
AGENT = "Mozilla/5.0 (compatible; today-script)"
WORDS = dict(ST="Street", RD="Road", PL="Place", DR="Drive", AVE="Avenue", CRES="Crescent", LANE="Lane", CRT="Court", LINE="Line", HILL="Hill", SQ="Square", TERR="Terrace", CIR="Circle", EXTEN="Extension", CLOSE="Close", HTS="Heights", BLVD="Boulevard", PATH="Path",
             WAY="Way", TURN="Turn", LOOP="Loop", LANDNG="Landing", FIELD="Field", ROW="Row", WOODS="Woods", HWY="Highway", COVE="Cove", PK="Park", GDNS="Gardens", ESTATE="Estate", N="North", S="South", E="East", W="West")
# Kinds of road, widest first, and half the width of each, metres: both ways together, then one way only.
ROADS = [("motorway", 5.6, 5.6), ("trunk", 5.6, 5.0), ("primary", 5.6, 4.6), ("secondary", 5.4, 4.4), ("tertiary", 4.9, 4.0), ("residential", 4.0, 3.2), ("unclassified", 3.6, 3.0), ("living_street", 3.4, 3.0), ("pedestrian", 3.0, 3.0), ("service", 2.5, 2.2)]
NAMELESS = re.compile(r"^[a-z]|drive thru|walkway|overpass|pedestrian|corridor|^Subway$|^Access to")  # what a part is, and no name of a street
HIDDEN = {"is_under_construction", "is_abandoned"}
# The register and the map write some streets differently. This is how the street directory of Elections Newfoundland and Labrador (April 2025) has them; those the site knows from its own plans keep the name they have there.
RIGHT = """Barter’s Hill|Barter’s Hill Place|Beaver Brook Drive|Bishops Cove|Buckmaster’s Circle|Burns Place|Castle Bridge Drive|Castors Drive|Clift’s-Baird’s Cove|Collier’s Lane|Craig Dobbin’s Way|Dawe’s Avenue|Dick’s Square|Donnelly’s Lane|Donovan’s Road|Dooling’s Line|Exploits Place|Fahey’s Row|Fair Haven Place|Fitzpatrick Avenue|Green Acre Drive|Heffernan’s Line|Hunt’s Lane|Jaycee Place
    Kenna’s Hill|King’s Bridge Court|King’s Bridge Road|King’s Road|LaManche Place|L’Anse aux Meadows Crescent|LeDrew Place|LeDrew’s Road|LeMarchant Road|Lions Road|MacBeth Drive|MacDonald Drive|MacKenzie Street|MacLaren Place|MacLeod Place|MacPherson Avenue|Maunder’s Lane|McDonald’s Lane|McGrath Crescent|Mercer’s Drive|Mercer’s Lane|Mountain View Drive|Nagle’s Place|O’Brien’s Hill|Parker’s Pond Road|Parrell’s Lane
    Parsons Road|Power’s Court|Rennie’s Mill Road|Road de Luxe|Robert’s Road|Shriners Road|Stamp’s Lane|St. Andrew’s Avenue|St. Andrew’s Place|Stanley’s Lane|St. Michael’s Avenue|Sugarloaf Place|Sugarloaf Road|Symonds Place|Taaffe’s Lane|Tree Top Drive|Veteran’s Road"""
# Slips of the register, then of the map, that only the directory shows to be the same street.
MEANT = {"Allan Square": "Allan’s Square", "Anne Jeannette Place": "Ann-Jeannette Place", "Arnolds Loop": "Arnold Loop", "Carlton Drive": "Carleton Drive", "Drugget Place": "Druggett Place", "Hill Of Chips": "Hill O’Chips", "Kimberley Row": "Kimberly Row", "Lintros Place": "Lintrose Place", "McNabs Lane": "MacNab’s Lane", "Willicott Lane": "Willicott’s Lane", "Murrin Drive": "Marlin Drive", "Parkview Drive": "Parkridge Drive"}
PRIVATE = {"a52a69da-3a54-446b-a9f6-9a4a78046671"}   # a house that somebody gave the name of a person
SHED = {"shed", "garage", "garages", "greenhouse", "hut", "carport", "roof", "outbuilding"}


def rows(kind, theme):
    """Rows of one theme for this area. The release is one set of large files, so ask its index which of them has the area."""
    f = SRC / f"{kind}.parquet"
    if not f.exists():
        ask = lambda u: json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": AGENT}), timeout=60)); base = f"https://stac.overturemaps.org/{RELEASE}/{theme}/{kind}/"; c = ask(base + "collection.json"); W, S, E, N = AREA
        found = [l["href"] for l, b in zip([l for l in c["links"] if l["rel"] == "item"], c["extent"]["spatial"]["bbox"][1:]) if b[0] < E and b[2] > W and b[1] < N and b[3] > S]; urls = [ask(urllib.parse.urljoin(base, h))["assets"]["aws"]["href"] for h in found]; SRC.mkdir(parents=True, exist_ok=True)
        d = duckdb.connect(); d.execute("install httpfs; load httpfs; install spatial; load spatial"); d.execute(f"copy (select * from read_parquet({urls}) where bbox.xmin < {E} and bbox.xmax > {W} and bbox.ymin < {N} and bbox.ymax > {S}) to '{f}' (format parquet)"); print("fetched", kind, "from", urls)
    return f


def metres(wkb): return shapely.transform(shapely.from_wkb([bytes(w) for w in wkb]), lambda p: np.c_[(p[:, 0] - LON0) * MX, (p[:, 1] - LAT0) * MY])
def plain(s): return re.sub(r"[^a-z0-9]", "", s.lower())
def curly(s): return re.sub("['`´]", "’", s)
SLIPS = dict(Buiding="Building", Enviroment="Environment", Minature="Miniature", Condominums="Condominiums", Condiminiums="Condominiums", Pentacostal="Pentecostal", Refridgeration="Refrigeration", Industial="Industrial", Employement="Employment", Rothemere="Rothermere", Fedex="FedEx", Exxonmobil="ExxonMobil")
def written(s):
    """The name of a building, without the slips of the pen that the map has in some of them."""
    return re.sub(r"[A-Za-z]+", lambda m: SLIPS.get(m[0], m[0]), curly(s)).strip()
def spelled(s, known={}):
    """The one way a street is written here, whichever way the register or the map has it."""
    if not known: known |= {plain(n.strip()): n.strip() for n in RIGHT.replace("\n", "|").split("|")} | {plain(s["name"]): s["name"] for s in json.loads((ROOT / "web/public/data/world.json").read_text())["streets"] if s.get("name")}
    s = MEANT.get(s, s); return known.get(plain(s), s)
def named(s):
    """The name of a road as it is spoken: "Motion Bay Rd", "Mcgrath's Lane" and "Prince WIlliam Place" on the map are slips of the hand."""
    if not s or NAMELESS.search(s): return ""
    w = re.sub(r"\bMc[a-z]", lambda m: "Mc" + m[0][2].upper(), re.sub(r"\b([A-Z])([A-Z])(?=[a-z]{2})", lambda m: m[1] + m[2].lower(), curly(s))).split(); i = len(w)
    while i > 1 and w[i - 1] in ("Rd", "Ave", "Pl", "St", "Dr", "Cres", "N", "S", "E", "W"): i -= 1; w[i] = WORDS[w[i].upper()]
    return spelled(" ".join(w))
def smooth(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the ground as it is drawn
class Drawn:
    """A mesh made by land.py, as heights on the grid its corners lie on. Between them it is flat, so this is the very surface that is drawn."""
    def __init__(self, xyz, tri, x0, y0, step, nx, ny):
        self.x0, self.y0, self.step, z = x0, y0, step, np.full((ny, nx), np.nan, np.float32); P = xyz[tri]
        for (ax, ay, az), (bx, by, bz), (cx, cy, cz) in P:
            i0, i1 = math.ceil((min(ax, bx, cx) - x0) / step - 1e-6), math.floor((max(ax, bx, cx) - x0) / step + 1e-6); j0, j1 = math.ceil((min(ay, by, cy) - y0) / step - 1e-6), math.floor((max(ay, by, cy) - y0) / step + 1e-6); D = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if i1 < i0 or j1 < j0 or abs(D) < 1e-9 or i0 < 0 or j0 < 0 or i1 >= nx or j1 >= ny: continue
            x, y = x0 + np.arange(i0, i1 + 1) * step, y0 + np.arange(j0, j1 + 1)[:, None] * step; u, v = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / D, ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / D; w = 1 - u - v; m = (u > -1e-4) & (v > -1e-4) & (w > -1e-4); z[j0:j1 + 1, i0:i1 + 1][m] = (u * az + v * bz + w * cz)[m]
        self.z = z
    def at(self, x, y): return ndimage.map_coordinates(np.nan_to_num(self.z, nan=-6), [(np.asarray(y) - self.y0) / self.step, (np.asarray(x) - self.x0) / self.step], order=1, mode="nearest")


def mesh(file, info, scale, offset):
    raw = (file).read_bytes(); n = info["vertices"]; q = np.frombuffer(raw, "<u2", n * 3).reshape(n, 3); return q * np.array(scale) + np.array(offset), np.frombuffer(raw, "<u4", offset=n * 6).reshape(-1, 3)


# ---------------------------------------------------------------- lidar
TO = Transformer.from_crs(4326, 3979, always_xy=True)
def grid_of(x, y): return np.stack(TO.transform(LON0 + np.asarray(x, float) / MX, LAT0 + np.asarray(y, float) / MY), -1)
def lidar(): os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_USERAGENT=AGENT, GDAL_HTTP_MAX_RETRY="4", GDAL_HTTP_RETRY_DELAY="1"); import rasterio; return rasterio


def tall(P, ids):
    """Height of the roof over the ground beside it for each outline, from the lidar at 2 m; nan where it saw none. Kept by the number of the building in the release."""
    f = SRC / "heights.json"; known = json.loads(f.read_text()) if f.exists() else {}; miss = [i for i, k in enumerate(ids) if k not in known]
    if miss: known |= {ids[i]: None if np.isnan(v) else round(float(v), 2) for i, v in zip(miss, survey(P[miss]))}; f.write_text(json.dumps(known))
    return np.array([np.nan if known[k] is None else known[k] for k in ids])


def survey(P):
    rasterio = lidar(); from rasterio.enums import Resampling; from rasterio.features import rasterize; from rasterio.windows import from_bounds
    Q = shapely.transform(P, lambda p: grid_of(p[:, 0], p[:, 1])); c = shapely.get_coordinates(shapely.centroid(Q)); SIDE = 2000; tile = np.floor(c / SIDE).astype(int); h = np.full(len(P), np.nan)
    def one(key):
        ids = np.flatnonzero((tile == key).all(1)); b = shapely.total_bounds(Q[ids]); l, t = math.floor(b[0]) - 8, math.ceil(b[3]) + 8; w, n = (math.ceil(b[2] - l) + 9) // 2, (math.ceil(t - b[1]) + 9) // 2; out = []
        for k in ("dtm", "dsm"):
            with rasterio.open(LIDAR.format(k)) as d: a = d.read(1, window=from_bounds(l, t - n * 2, l + w * 2, t, d.transform), out_shape=(n, w), resampling=Resampling.average, boundless=True, fill_value=d.nodata); a = a.astype(np.float32); a[a < -100] = np.nan; out.append(a)
        up = out[1] - out[0]; small = shapely.buffer(Q[ids], -1.2, join_style="mitre"); small = np.where(shapely.is_empty(small), Q[ids], small); lab = rasterize(((g, i + 1) for i, g in enumerate(small)), out_shape=(n, w), transform=rasterio.transform.from_origin(l, t, 2, 2), dtype="int32", all_touched=False); m = (lab > 0) & np.isfinite(up); i, v = lab[m] - 1, up[m]
        o = np.lexsort((v, i)); i, v = i[o], v[o]; first, count = np.searchsorted(i, np.arange(len(ids))), np.bincount(i, minlength=len(ids)); ok = count > 1; pick = first + np.floor(count * .7).astype(int); res = np.full(len(ids), np.nan); res[ok] = v[np.minimum(pick[ok], len(v) - 1)]; return ids, res
    keys = np.unique(tile, axis=0)
    with ThreadPoolExecutor(8) as pool:
        for ids, res in pool.map(one, keys): h[ids] = res
    return h


def wide(step, n, x0, y0):
    """Ground heights on a grid far wider than the city, sea at -6."""
    f = SRC / "ground.npz"
    if f.exists() and np.load(f)["z"].shape == (n, n): return np.load(f)["z"]
    rasterio = lidar(); from rasterio.enums import Resampling; from rasterio.windows import from_bounds; X, Y = np.meshgrid(x0 + np.arange(n) * step, y0 + np.arange(n) * step); G = grid_of(X, Y); l, b, r, t = G[..., 0].min() - 60, G[..., 1].min() - 60, G[..., 0].max() + 60, G[..., 1].max() + 60
    def look(url, res):
        w, h = int((r - l) // res), int((t - b) // res); d = rasterio.open(url); a = d.read(1, window=from_bounds(l, t - h * res, l + w * res, t, d.transform), out_shape=(h, w), resampling=Resampling.average, boundless=True, fill_value=d.nodata, masked=True); a = np.ma.filled(a.astype(np.float32), np.nan); a[(a < -100) | (a > 2000)] = np.nan
        good = np.isfinite(a); q = [(t - G[..., 1]) / res - .5, (G[..., 0] - l) / res - .5]; s = ndimage.map_coordinates(np.where(good, a, 0), q, order=1); k = ndimage.map_coordinates(good.astype(np.float32), q, order=1); return np.where(k > .5, s / np.maximum(k, 1e-3), np.nan)
    z, m = look(LIDAR.format("dtm"), 16) + MSL, look(MRDEM, 30); sea = ~np.isfinite(m) | (m < .3); near = ndimage.distance_transform_edt(np.isfinite(z)) * step; k = smooth(near / 300) * np.isfinite(z); out = np.nan_to_num(z) * k + np.nan_to_num(m) * (1 - k); out[sea & (np.nan_to_num(z) < 1.5)] = -6; np.savez_compressed(f, z=out.astype(np.float32)); return out.astype(np.float32)


# ---------------------------------------------------------------- outlines to boxes
def fit(P):
    """The smallest rectangle round an outline: middle, half its length and width, and the direction of its long side."""
    c = shapely.get_coordinates(shapely.oriented_envelope(P))[:4]; e, f = c[1] - c[0], c[2] - c[1]
    if np.hypot(*e) < np.hypot(*f): e, f = f, e
    return (*c.mean(0), np.hypot(*e) / 2, np.hypot(*f) / 2, math.atan2(e[1], e[0]) % math.pi)


def cut(P, most=9):
    """A building with wings, as a few boxes along its main direction that lie side by side."""
    cx, cy, a, b, t = fit(P); c, s = math.cos(t), math.sin(t); Q = shapely.transform(P, lambda p: np.c_[(p[:, 0] - cx) * c + (p[:, 1] - cy) * s, (p[:, 1] - cy) * c - (p[:, 0] - cx) * s]); q = shapely.get_coordinates(shapely.simplify(Q.exterior, .6))
    def lines(v, lo, hi):
        out = [lo]
        for x in sorted(v): out += [x] if x - out[-1] > 1.3 else []
        return np.array([*(out if hi - out[-1] > 1.3 else out[:-1] or [lo]), hi])
    xs, ys = lines(q[:, 0], -a, a), lines(q[:, 1], -b, b)
    if len(xs) > 26: xs = np.linspace(-a, a, 14)
    if len(ys) > 26: ys = np.linspace(-b, b, 14)
    cell = shapely.box(*(v.ravel() for v in np.meshgrid(xs[:-1], ys[:-1])), *(v.ravel() for v in np.meshgrid(xs[1:], ys[1:]))); size = shapely.area(cell).reshape(len(ys) - 1, -1); full = shapely.area(shapely.intersection(cell, Q)).reshape(size.shape) / size > .5; total = (size * full).sum(); out = []
    while full.any() and len(out) < most and (size * full).sum() > .03 * total:
        best = (0,)
        for j in range(full.shape[0]):
            row = np.ones(full.shape[1], bool)
            for k in range(j, full.shape[0]):
                row &= full[k]
                if not row.any(): break
                i = 0
                while i < len(row):
                    if not row[i]: i += 1; continue
                    e = i
                    while e < len(row) and row[e]: e += 1
                    A = (xs[e] - xs[i]) * (ys[k + 1] - ys[j]); best = max(best, (A, j, k + 1, i, e)); i = e
        if best[0] < 5: break
        _, j, k, i, e = best; full[j:k, i:e] = False; u, v = (xs[i] + xs[e]) / 2, (ys[j] + ys[k]) / 2; p, r = (xs[e] - xs[i]) / 2, (ys[k] - ys[j]) / 2; out.append((cx + u * c - v * s, cy + u * s + v * c, *((p, r, t) if p >= r else (r, p, (t + math.pi / 2) % math.pi))))
    return out or [(cx, cy, a, b, t)]


def within(B, x, y):
    """How far points lie outside boxes, metres; below zero inside."""
    dx, dy = x - B[:, 0], y - B[:, 1]; c, s = np.cos(B[:, 4]), np.sin(B[:, 4]); return np.maximum(np.abs(dx * c + dy * s) - B[:, 2], np.abs(dy * c - dx * s) - B[:, 3])


# ---------------------------------------------------------------- the parts
def whole(g, flags, service):
    """A road without the stretches that are given up or still being built. One that passes under another road is drawn, as the bridges lie on the ground here; one that runs on under a building is not."""
    cuts = sorted(tuple(f["between"] or (0, 1)) for f in flags if HIDDEN & set(f["values"]) or "is_tunnel" in f["values"] and (service or np.ptp(f["between"] or (0, 1)) * g.length > 60)); at, out = 0, []
    for a, b in [*cuts, (1, 1)]: out += [substring(g, at, a, normalized=True)] if (a - at) * g.length > 1 else []; at = max(at, b)
    return out


def roads(c):
    kinds = {k: i for i, (k, *_) in enumerate(ROADS)}; r = c.execute(f"""select st_aswkb(geometry), class, names.primary, to_json(coalesce(road_flags, [])), len(list_filter(coalesce(access_restrictions, []), lambda a: a.access_type = 'denied' and a."when".heading = 'backward')) > 0
        from '{rows("segment", "transportation")}' where subtype = 'road' and class in {tuple(kinds)} and coalesce(subclass, '') not in ('driveway', 'parking_aisle', 'alley')""").fetchall(); G = metres([v[0] for v in r]); groups = collections.defaultdict(list)
    for g, (_, kind, name, flags, one) in zip(G, r):
        flags = json.loads(flags); one = bool(one or any("is_link" in f["values"] for f in flags))
        if g.intersects(shapely.box(X0, Y0, X1, Y1)): groups[named(name), kinds[kind], one] += whole(g, flags, kind == "service") if flags else [g]
    out = []
    for (name, kind, one), ls in groups.items():
        if not ls: continue
        m = shapely.line_merge(shapely.union_all(ls)) if len(ls) > 1 else ls[0]; out += [(name, kind, one, g) for g in ([m] if m.geom_type == "LineString" else [v for v in m.geoms if v.geom_type == "LineString"])]
    return out


def addresses(c, lines):
    """The place of each number of each street, and names of roads that the register of addresses spells better. A flat with a letter, such as unit A of 54, is 54A to those who live there. Other flats are not told apart."""
    r = c.execute(f"select number, street, address_levels[2].value, st_x(geometry), st_y(geometry), case when regexp_full_match(unit, '[A-Z]') then unit else '' end from '{rows('address', 'addresses')}' where list_contains(?, address_levels[2].value) order by unit nulls first, id", [list(TOWNS)]).fetchall()
    def street(s):
        w = s.split(); i = len(w)
        while i > 1 and w[i - 1] in WORDS: i -= 1
        full = " ".join([w[0], *(WORDS.get(v.strip(".").upper(), v) if v.strip(".") in ("Ave", "St", "Rd") else v for v in w[1:i]), *(WORDS[v] for v in w[i:])]); return spelled(curly(full))
    all_, bad = collections.defaultdict(list), collections.Counter()
    for number, s, town, lon, lat, unit in r:
        m = re.fullmatch(r"(\d+)(?:\.0)?(?: ([A-Z]|1/2))?", number.strip()); n = m and int(m[1]); x, y = (lon - LON0) * MX, (lat - LAT0) * MY
        if not m or not 0 < n < 65536 or not (X0 < x < X1 and Y0 < y < Y1): bad[number if not m else "outside"] += 1; continue
        all_[street(s), TOWNS[town], n, "½" if m[2] == "1/2" else m[2] or unit].append((x, y))
    # 1072 Topsail Road is in the register twice, two kilometres apart: the one beside the numbers next to it is meant.
    for (s, town, n, _), v in all_.items():
        if len(v) > 1 and max(math.dist(v[0], q) for q in v) > 40: beside = [q for i in range(n - 8, n + 9) if i != n for q in all_.get((s, town, i, ""), [])]; v.sort(key=lambda p: sum(math.dist(p, q) for q in beside)); print("in two places:", n, s)
    all_ = {k: v[0] for k, v in all_.items()}
    # The map has slips such as Geln Abbey Street and Ozark Street, where the numbers are on Ozark Place. A road beside the houses that has no numbers of its own, and nearly the same name or only another last word, is the one meant.
    paths = [(n, g) for n, _, _, g in lines if n]; tree = shapely.STRtree([g for _, g in paths]); mine = {k[0] for k in all_}; other = {}
    def like(s, n): (*a, x), (*b, y) = s.split(), n.split(); return 1 if a and plain("".join(a)) == plain("".join(b)) else difflib.SequenceMatcher(None, plain(s), plain(n)).ratio() if x == y else 0
    for s in sorted(mine - {n for n, *_ in lines}):
        spots = shapely.multipoints([v for k, v in all_.items() if k[0] == s])
        for reach, least in ((60, .84), (150, .95)):
            same = [(like(s, n), n) for n in {paths[i][0] for i in tree.query(spots, predicate="dwithin", distance=reach)} - mine]
            if same and max(same)[0] > least: other[max(same)[1]] = s; break
    print(len(r), "address rows,", len(all_), "addresses; left out", dict(bad)); print(len(other), "roads spelled as in the register, such as", list(other.items())[:5]); return all_, other


def sides(g, p):
    """On which side of its road each point lies, 1 or -1."""
    t = shapely.line_locate_point(g, shapely.points(p)); a, b = (shapely.get_coordinates(shapely.line_interpolate_point(g, np.maximum(v, 0))) for v in (t - 1, t + 1)); return np.where((b[:, 0] - a[:, 0]) * (p[:, 1] - a[:, 1]) > (b[:, 1] - a[:, 1]) * (p[:, 0] - a[:, 0]), 1, -1)


def settle(keys, A, P, shed, lines):
    """The house each number belongs to, or -1; whether the register has the number on that house; and whether the house is clear.
    Four in ten of its places lie on the road or the lawn. Such a number goes to the nearest house within 30 m that is no shed, but rather to one without a number, and never across its road when the odd and even numbers around tell which side is
    meant. Tried on numbers whose house is known, moved off it in the same way, this finds the right one for 90 in 100; the nearest house alone is right for 81. Where the next house is 3 m further off or more, it is right for 97 in 100: that is clear."""
    pts = shapely.points(A); hit, on = shapely.STRtree(P).query(pts, predicate="within"); home = np.full(len(A), -1); home[hit] = on; sure = home >= 0; area = shapely.area(P); mid = shapely.get_coordinates(shapely.centroid(P)); L = np.array([g for *_, g in lines]); called = collections.defaultdict(list); road = np.full(len(A), -1); num = np.array([k[2] for k in keys]); group = collections.defaultdict(list)
    for i, (n, *_) in enumerate(lines): called[n].append(i)
    for i, k in enumerate(keys): group[k[:2]].append(i)
    for (s, _), ids in group.items():
        if s in called: r = np.array(called[s]); q = shapely.STRtree(L[r]).query_nearest(pts[ids], max_distance=120, all_matches=False); road[np.array(ids)[q[0]]] = r[q[1]]
    big = np.flatnonzero(~shed); rest = np.flatnonzero(~sure); k, h = shapely.STRtree(P[big]).query(pts[rest], predicate="dwithin", distance=40); k, h = rest[k], big[h]; far = shapely.distance(pts[k], P[h]); face = np.zeros(len(k), int); m = road[k] >= 0; face[m] = sides(L[road[k[m]]], mid[h[m]])
    def side(weight):
        """The side of its road each of these numbers is on, by the numbers around it, or 0."""
        out, s = np.zeros(len(A), int), np.zeros(len(A)); m = (home >= 0) & (road >= 0); s[m] = sides(L[road[m]], mid[home[m]])
        for ids in group.values():
            ids = np.array(ids); me = ids[~sure[ids] & (road[ids] >= 0)]; by = ids[(weight[ids] > 0) & (road[ids] >= 0) & (home[ids] >= 0)]
            if not len(me) or len(by) < 3: continue
            d = np.hypot(*(A[me][:, None] - A[by][None]).transpose(2, 0, 1)); w = weight[by] / (1 + d / 25) * ((d < 90) & (road[me][:, None] == road[by][None]) & (me[:, None] != by[None])); e = (w * np.where((num[me][:, None] - num[by][None]) % 2 == 0, 1, -1) * s[by]).sum(1); out[me] = np.where(((w > 0).sum(1) >= 3) & (np.abs(e) > .6 * w.sum(1)), np.sign(e), 0)
        return out
    def place(want):
        home[~sure] = -1; full = collections.defaultdict(set); extra = 8 * np.minimum(1, 90 / area[h])
        for i in np.flatnonzero(sure): full[home[i]].add(keys[i][:3])
        cost = lambda j: far[j] + extra[j] * len(full[h[j]] - {keys[k[j]][:3]}); heap = [(cost(j), j) for j in np.flatnonzero(np.where(want[k] == 0, far <= 30, face == want[k]))]; heapq.heapify(heap)
        while heap:
            was, j = heapq.heappop(heap); now = cost(j)
            if home[k[j]] >= 0: continue
            if now > was + 1e-9: heapq.heappush(heap, (now, j)); continue
            home[k[j]] = h[j]; full[h[j]].add(keys[k[j]][:3])
    place(side(sure * 1.)); place(side(np.where(sure, 1, .5)))  # once more, with what the first round found
    other = np.full(len(A), 99.); m = h != home[k]; np.minimum.at(other, k[m], far[m]); clear = sure | (other - shapely.distance(pts, P[home]) >= 3)
    # 12A goes with 12, if that is near.
    at = {k: i for i, k in enumerate(keys)}
    for i in rest:
        if keys[i][3] and (j := at.get((*keys[i][:3], ""))) is not None and home[j] >= 0 and math.dist(A[i], A[j]) < 40: home[i], clear[i] = home[j], clear[j]
    return home, sure, clear


def land(near):
    """The ground outside far-1964.bin, finer where there are houses, and meeting it along its border."""
    sys.path.insert(0, str(ROOT / "scripts/blender/harbour")); from land import rtin
    info = json.loads((FAR / "far.json").read_text()); s = info["states"][-1][1]; V, T = mesh(FAR / s["file"], s, info["scale"], info["offset"]); bx0, by0, bx1, by1 = V[:, 0].min(), V[:, 1].min(), V[:, 0].max(), V[:, 1].max(); inner = Drawn(V, T, bx0, by0, 4, round((bx1 - bx0) / 4) + 1, round((by1 - by0) / 4) + 1)
    STEP, N = 16, 2049; x0, y0 = bx0 - STEP * 960, by0 - STEP * 1100; X, Y = np.meshgrid(x0 + np.arange(N) * STEP, y0 + np.arange(N) * STEP); z = wide(STEP, N, x0, y0); d = np.hypot(np.maximum(0, np.maximum(bx0 - X, X - bx1)), np.maximum(0, np.maximum(by0 - Y, Y - by1))); cx, cy = np.clip(X, bx0, bx1), np.clip(Y, by0, by1)
    edge = inner.at(cx, cy); mine = ndimage.map_coordinates(z, [(cy - y0) / STEP, (cx - x0) / STEP], order=1); wet = (edge < -1) | (z < -1); z = np.where(wet, np.where(edge < -1, np.where(d == 0, edge, z), z), z + (edge - mine) * (1 - smooth(d / 500))).astype(np.float32); z[d == 0] = edge[d == 0]
    hole = (X > bx0) & (X < bx1) & (Y > by0) & (Y < by1); keep = (d == 0) & ~hole; far = ndimage.distance_transform_edt(~near(X, Y)) * STEP; tol = np.clip(1.1 + far * .012, 1.1, 30).astype(np.float32); tol[hole] = 1e6; tol[(z < -1)] = 1e6; F = rtin(z, tol, keep); P = F.reshape(-1, 3, 2)
    mid = P.mean(1); mx, my = x0 + mid[:, 0] * STEP, y0 + mid[:, 1] * STEP; P = P[~((mx > bx0) & (mx < bx1) & (my > by0) & (my < by1)) & ~(z[P[..., 1], P[..., 0]].max(1) < -1)]
    ids, inv = np.unique(P[..., 1].ravel() * N + P[..., 0].ravel(), return_inverse=True); F = inv.reshape(-1, 3); vi, vj = ids % N, ids // N; V = np.c_[x0 + vi * STEP, y0 + vj * STEP, z[vj, vi]]; a, b, c = (V[F[:, k], :2] for k in range(3)); u, v = b - a, c - a; flip = u[:, 0] * v[:, 1] < u[:, 1] * v[:, 0]; F[flip] = F[flip][:, ::-1]
    c = V[F].mean(1); SIDE = 2400; block = np.floor((c[:, 0] - x0) / SIDE).astype(int) * 100 + np.floor((c[:, 1] - y0) / SIDE).astype(int); F = F[np.argsort(block, kind="stable")]; block.sort(); cuts = np.r_[np.flatnonzero(np.diff(block, prepend=-1)), len(F)]
    scale, offset = [.5, .5, .02], [float(x0), float(y0), -20.]; q = ((V - offset) / scale).round().clip(0, 65535).astype("<u2")  # the far rim is half a metre past what 16 bits hold
    V = q * np.array(scale) + offset; a, b, c = (V[F[:, k], :2] for k in range(3)); u, v = b - a, c - a; assert (u[:, 0] * v[:, 1] > u[:, 1] * v[:, 0]).all(), "a triangle of the ground lies upside down"
    (OUT / "land.bin").write_bytes(q.tobytes() + F.astype("<u4").tobytes()); outer = Drawn(V, F, x0, y0, STEP, N, N); print("ground:", len(F), "triangles in", len(cuts) - 1, "blocks")
    g = json.loads((ROOT / "web/public/data/ground.json").read_text()); own = np.fromfile(ROOT / "web/public/data" / g["eras"][-1][1], "<u2").reshape(g["ny"], g["nx"]) * g["scale"] + g["offset"]; half = -g["x0"]
    def drawn(x, y):
        """Height of the ground on show in 2026 at any point."""
        x, y = np.asarray(x, float), np.asarray(y, float); k = (np.abs(x) <= half) & (np.abs(y) <= half); m = (x >= bx0) & (x <= bx1) & (y >= by0) & (y <= by1); return np.where(k, ndimage.map_coordinates(own, [np.clip((y - g["y0"]) / g["step"], 0, g["ny"] - 1), np.clip((x - g["x0"]) / g["step"], 0, g["nx"] - 1)], order=1), np.where(m, inner.at(x, y), outer.at(x, y)))
    return dict(vertices=len(V), triangles=len(F), cuts=cuts.tolist(), scale=scale, offset=offset), drawn


def main():
    OUT.mkdir(parents=True, exist_ok=True); c = duckdb.connect(); c.execute("install spatial; load spatial"); lines = roads(c); found, better = addresses(c, lines); lines = [(better.get(n, n), *v) for n, *v in lines]
    A = np.array(list(found.values())); cell = 50; nx, ny = (X1 - X0) // cell + 1, (Y1 - Y0) // cell + 1; m = np.ones((ny, nx), bool); m[((A[:, 1] - Y0) // cell).astype(int), ((A[:, 0] - X0) // cell).astype(int)] = False; away = ndimage.distance_transform_edt(m) * cell
    off = lambda x, y: away[np.clip((np.asarray(y) - Y0) // cell, 0, ny - 1).astype(int), np.clip((np.asarray(x) - X0) // cell, 0, nx - 1).astype(int)]; inside = lambda x, y: (x > X0) & (x < X1) & (y > Y0) & (y < Y1)
    info, drawn = land(lambda X, Y: inside(X, Y) & (off(X, Y) < 120))
    # Houses: those within half a kilometre of an address of the city, and further out what is nearer to the city than to the next town.
    them = np.array(c.execute(f"select (st_x(geometry) - {LON0}) * {MX}, (st_y(geometry) - {LAT0}) * {MY} from '{rows('address', 'addresses')}' where not coalesce(list_contains(?, address_levels[2].value), false)", [list(TOWNS)]).fetchall())
    b = c.execute(f"select st_aswkb(geometry), height, num_floors, coalesce(class, ''), names.primary, sources[1].dataset, id from '{rows('building', 'buildings')}' where not coalesce(is_underground, false)").fetchall(); P = metres([v[0] for v in b]); P = np.array([max(g.geoms, key=lambda q: q.area) if g.geom_type == "MultiPolygon" else g for g in P]); at = shapely.get_coordinates(shapely.centroid(P)); area = shapely.area(P)
    here, there = cKDTree(A).query(at)[0], cKDTree(them).query(at)[0]; ok = inside(*at.T) & (area > 9) & ((here < 500) | (here < there) & ((here < 1000) | np.array([v[4] is not None for v in b]))); abroad = there < here; P, abroad, b, at, area = P[ok], abroad[ok], [v for v, k in zip(b, ok) if k], at[ok], area[ok]; o = np.lexsort((at[:, 1], np.floor(at[:, 0] / 64), np.floor((at[:, 1] - Y0) / CELL), np.floor((at[:, 0] - X0) / CELL))); P, abroad, b, at, area = P[o], abroad[o], [b[i] for i in o], at[o], area[o]
    h = tall(P, [v[6] for v in b]); shed = np.array([v[3] in SHED for v in b]) | (area < 22); told = np.array([v[1] or (v[2] or 0) * 3.1 or np.nan for v in b], float); seen = h > 1.9; high = np.where(seen, h, np.where(np.isfinite(told), told, np.where(shed, 2.5, np.where(area > 700, 7.5, 6.0)))); most = np.where(shed, 5, 10 + area * .03); tree = seen & (high > most) & ~(told > .7 * high) & np.array([not v[4] for v in b]); high = np.where(tree, np.where(told <= most, told, most), high); high = np.clip(high, 2, 120)  # a small house that seems very high stands under a tree
    print(int(tree.sum()), "roofs under trees;", len(P), "houses; roof seen by the lidar for", round(seen.mean(), 3), ", told for", round((~seen & np.isfinite(told)).mean(), 3))
    B, own, part = [], [], []
    for i, g in enumerate(P):
        box = [fit(g)]
        if area[i] > 70 and area[i] < .87 * 4 * box[0][2] * box[0][3]: box = cut(g)
        B += box; own += [i] * len(box); part += [k > 0 for k in range(len(box))]
    B, own, part = np.array(B), np.array(own), np.array(part); print(len(B), "boxes;", int(part.sum()), "of them wings")
    # The place of each address is moved on to its house, which is how the site finds it.
    keys = list(found); home, sure, clear = settle(keys, A, P, shed, lines); abroad[home[home >= 0]] = False
    # A terrace is one outline with a number for each house, so it is parted half way between the numbers.
    first = np.searchsorted(own, np.arange(len(P))); last = np.searchsorted(own, np.arange(len(P)), "right"); lot = collections.defaultdict(list); src, new = own, []
    for i in np.flatnonzero(sure): k = np.arange(first[home[i]], last[home[i]]); lot[k[within(B[k], *A[i]).argmin()]].append(i)
    for i in range(len(P)):
        units, wings = [], []
        for k in range(first[i], last[i]):
            x, y, a, w, t = B[k]; u = np.sort([(A[q, 0] - x) * math.cos(t) + (A[q, 1] - y) * math.sin(t) for q in lot.get(k, [])]); u = np.clip(u, -a, a); u = np.array([g.mean() for g in np.split(u, np.flatnonzero(np.diff(u) > 1.6) + 1)]) if len(u) else u; e = np.r_[-a, (u[1:] + u[:-1]) / 2, a]
            if len(u) > 1 and np.diff(e).min() > 2.8 and np.diff(e).mean() < 15 and np.diff(e).max() < 26 and w < 12 and high[i] < 16: units += [(x + (p + q) / 2 * math.cos(t), y + (p + q) / 2 * math.sin(t), (q - p) / 2, w, t) for p, q in zip(e, e[1:])]
            else: (units if len(u) and lot.get(k) else wings).append(tuple(B[k]))
        if not units: units, wings = wings[:1], wings[1:]
        near = collections.defaultdict(list)
        for v in wings: near[int(np.argmin([math.dist(v[:2], q[:2]) for q in units]))].append(v)
        for j, v in enumerate(units): new.append((i, False, v)); new += [(i, True, q) for q in near[j]]
    src, part, B = np.array([v[0] for v in new]), np.array([v[1] for v in new]), np.array([v[2] for v in new]); own = np.cumsum(~part) - 1; first = np.flatnonzero(~part); last = np.r_[first[1:], len(B)]; print("with terraces parted:", len(first), "houses,", len(B), "boxes")
    span = np.searchsorted(src, np.arange(len(P) + 1)); places = A.copy(); house = np.full(len(A), -1)
    for i in np.flatnonzero(home >= 0):
        o, Q = span[home[i]], B[span[home[i]]:span[home[i] + 1]]; dx, dy = places[i, 0] - Q[:, 0], places[i, 1] - Q[:, 1]; co, si = np.cos(Q[:, 4]), np.sin(Q[:, 4]); ha, hb = Q[:, 2] - np.minimum(.8, Q[:, 2] / 2), Q[:, 3] - np.minimum(.8, Q[:, 3] / 2); u, v = np.clip(dx * co + dy * si, -ha, ha), np.clip(dy * co - dx * si, -hb, hb); X, Y = Q[:, 0] + u * co - v * si, Q[:, 1] + u * si + v * co; j = np.argmin(np.hypot(X - places[i, 0], Y - places[i, 1])); places[i] = X[j], Y[j]; house[i] = own[o + j]
    at_ = {k: i for i, k in enumerate(keys)}; plain_ = np.array([at_.get((*k[:3], ""), -1) if k[3] else -1 for k in keys]); double = (plain_ >= 0) & (home >= 0) & (house == house[plain_]); state = np.where(home < 0, 1, np.where(clear, 0, 2))
    print("addresses on a house", int(sure.sum()), ", clearly beside one", int((clear & ~sure & (home >= 0)).sum()), ", between houses", int((state == 2).sum()), ", with none", int((state == 1).sum()), "; a letter at the house of its number", int(double.sum()))
    # The side of a house its number is read from: towards the road it is on.
    L = np.array([g for *_, g in lines]); byname = collections.defaultdict(list)
    for i, (n, *_) in enumerate(lines): byname[n].append(i)
    kinds = np.array([v[1] for v in lines]); main_ = np.flatnonzero(kinds < len(ROADS) - 1); near = shapely.STRtree(L[main_]).query_nearest(shapely.points(B[:, :2]), all_matches=False); way = np.zeros((len(B), 2)); toward = lambda g, p: shapely.get_coordinates(shapely.line_interpolate_point(g, shapely.line_locate_point(g, shapely.points(p)))) - p; way[near[0]] = toward(L[main_[near[1]]], B[near[0], :2]); mine = {}
    for i, (s, *_) in enumerate(keys): mine.setdefault(house[i], s) if house[i] >= 0 else None
    for i, s in mine.items():
        for k in range(first[i], last[i]):
            if byname.get(s): g = L[byname[s]]; j = np.argmin(shapely.distance(g, shapely.Point(B[k, :2]))); w = toward(g[j], B[k:k + 1, :2])[0]; way[k] = w if np.hypot(*w) < 120 else way[k]
    co, si = np.cos(B[:, 4]), np.sin(B[:, 4]); u, v = way[:, 0] * co + way[:, 1] * si, way[:, 1] * co - way[:, 0] * si; side = np.where(np.abs(u) / np.maximum(B[:, 2], .1) > np.abs(v) / np.maximum(B[:, 3], .1) * 1.6, np.where(u > 0, 0, 2), np.where(v > 0, 1, 3))
    # On the ground: the roof stands over its middle, and the walls go down to the lowest corner, which the site works out from the size of the box.
    ring = [(0, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)]; ground = np.array([drawn(B[:, 0] + e * B[:, 2] * co - f * B[:, 3] * si, B[:, 1] + e * B[:, 2] * si + f * B[:, 3] * co) for e, f in ring]); dry = np.maximum(ground, 1.6); level = np.array([dry[:, i:k].mean() for i, k in zip(first, last)])[own]; low = np.minimum(np.maximum(ground.min(0), -.5), level)  # sheds on the wharves stand on their planks
    home_cell = np.stack([np.floor((at[src, 0] - X0) / CELL), np.floor((at[src, 1] - Y0) / CELL)], 1).astype(int); order = np.lexsort((np.arange(len(B)), home_cell[:, 1], home_cell[:, 0])); B, src, own, part, side, level, low, home_cell = (v[order] for v in (B, src, own, part, side, level, low, home_cell))
    cells = []; start = np.flatnonzero(np.r_[True, (np.diff(home_cell, axis=0) != 0).any(1)])
    for a, e in zip(start, np.r_[start[1:], len(B)]): cells.append([int(X0 + home_cell[a, 0] * CELL), int(Y0 + home_cell[a, 1] * CELL), int(e - a)])
    org = np.array([[c_[0], c_[1]] for c_ in cells for _ in range(c_[2])]); xy = np.round((B[:, :2] - org + 128) * 50); assert xy.min() >= 0 and xy.max() < 65536; ms = np.array([v[5] == "Microsoft ML Buildings" for v in b]); flags = side | (~part) * 4 | shed[src] * 8 | ms[src] * 16 | seen[src] * 32 | abroad[src] * 64
    u2 = lambda v: np.round(v).astype("<u2").tobytes(); (OUT / "boxes.bin").write_bytes(b"".join([u2(xy[:, 0]), u2(xy[:, 1]), u2((level + 20) / .02), u2(np.minimum(B[:, 2], 600) * 100), u2(np.minimum(B[:, 3], 600) * 100), u2(B[:, 4] / math.pi * 65535), u2(high[src] * 100), u2(np.minimum(level - low, 40) * 100), flags.astype("u1").tobytes()]))
    lead = np.flatnonzero(~part); named = [[int(k), written(b[src[k]][4])] for k in lead[np.r_[True, np.diff(src[lead]) != 0]] if re.search(r"[A-Za-z]", b[src[k]][4] or "") and b[src[k]][4] != "smoke pit" and b[src[k]][6] not in PRIVATE]
    # Addresses by street and number. The files keep one kind of number together, which packs better.
    letters = ["", "½", *[chr(65 + i) for i in range(26)]]; order = sorted(range(len(keys)), key=lambda i: (keys[i][0], keys[i][1], keys[i][2], letters.index(keys[i][3]))); streets = []
    for i in order:
        s, t, *_ = keys[i]
        if not streets or streets[-1][:2] != [s, t]: streets.append([s, t, 0])
        streets[-1][2] += 1
    q = places[order]; (OUT / "addresses.bin").write_bytes(b"".join([u2(np.array([keys[i][2] for i in order])), u2((q[:, 0] - X0) * 2.5), u2((q[:, 1] - Y0) * 2.5), np.array([letters.index(keys[i][3]) + 28 * state[i] + 84 * double[i] for i in order], "u1").tobytes()]))
    # Roads near the addresses, and the main ones everywhere.
    kept = []
    for n, kind, one, g in lines:
        g = g.intersection(shapely.box(X0, Y0, X1, Y1))
        for l in [g] if g.geom_type == "LineString" else [v for v in getattr(g, "geoms", []) if v.geom_type == "LineString"]:
            l = l.simplify(.3); p = np.round(shapely.get_coordinates(l) * 10).astype(int)
            if len(p) > 1 and l.length > 8 and (kind < 5 or off(*l.interpolate(.5, normalized=True).coords[0]) < 700): kept.append((n, kind, one, p))
    kept.sort(key=lambda v: (v[1], v[0])); names = sorted({n for n, *_ in kept if n}); index = {n: i for i, n in enumerate(names)}; steps = np.diff(np.concatenate([p for *_, p in kept]), axis=0, prepend=np.zeros((1, 2), int))
    (OUT / "roads.bin").write_bytes(np.array([v for n, kind, one, p in kept for v in (index.get(n, 65535), kind + (128 if one else 0), len(p))], "<u2").tobytes() + steps[:, 0].astype("<i4").tobytes() + steps[:, 1].astype("<i4").tobytes())
    print(len(kept), "roads,", len(steps), "points;", len(streets), "streets with addresses,", sum(s not in index for s, *_ in streets), "of them with no road of that name;", len(named), "named buildings")
    (OUT / "today.json").write_text(json.dumps(dict(release=RELEASE, frame=[X0, Y0, X1, Y1], letters=letters, streets=streets, boxes=len(B), cells=cells, named=named, roads=len(kept), names=names, kinds=[[k, a, e] for k, a, e in ROADS], land=info,
        licence=["Addresses: Adapted from Statistics Canada, National Address Register, 2024. This does not constitute an endorsement by Statistics Canada of this product. Distributed by OpenAddresses and Overture Maps", "Buildings and roads: © OpenStreetMap contributors, Overture Maps Foundation; Microsoft Global ML Building Footprints; TomTom. ODbL 1.0, and so are boxes.bin and roads.bin", "Heights: Contains information licensed under the Open Government Licence - Canada (Natural Resources Canada, HRDEM lidar, St. John's 2020, and MRDEM)"]), ensure_ascii=False, separators=(",", ":")))
    check(places[order], house[order], B, own); import gzip
    for f in sorted(OUT.iterdir()): print(f"  {f.name:14} {f.stat().st_size / 1e3:8.0f} kB, packed {len(gzip.compress(f.read_bytes(), 9)) / 1e3:7.0f} kB")


def check(A, house, B, own):
    """Look every address up as the site does, by the box it lies in, and see that it finds its own house."""
    co, si = np.cos(B[:, 4]), np.sin(B[:, 4]); ring = np.stack([np.c_[B[:, 0] + e * B[:, 2] * co - f * B[:, 3] * si, B[:, 1] + e * B[:, 2] * si + f * B[:, 3] * co] for e, f in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 1); X, Y = np.round((A[:, 0] - X0) * 2.5) / 2.5 + X0, np.round((A[:, 1] - Y0) * 2.5) / 2.5 + Y0
    i, k = shapely.STRtree(shapely.polygons(ring)).query(shapely.points(X, Y), predicate="intersects"); d = np.array([within(B[q:q + 1], X[p], Y[p])[0] for p, q in zip(i, k)]); best = {}
    for p, q, v in zip(i, k, d): best[p] = min(best.get(p, (9, 0)), (v, q))
    on = np.flatnonzero(house >= 0); print("looked up again: on another house", sum(p in best and own[best[p][1]] != house[p] for p in on), ", on none", sum(p not in best for p in on))


if __name__ == "__main__": main()
