"""Outlines of quays and finger piers by period, for web/src/world/modules/harbour/wharves.ts to build in timber.

Stewart's Cove to Beck's Cove (piers 30 to 47): the WATERFRONT traces of Page's plan of 1856 and of every insurance plan (data/plan/<year>), set in place the way scripts/build_world.py sets the houses.
Sheets 6 and 8 on either side: data/plan/around, the nearest year there is. Farther off, and the South Side: shore.py. From FILL on the edge of the filled land is the water line of the lidar.
Run: python -B -I wharves.py DIR [--draw YEAR picture.png], DIR as for land.py. Writes web/public/models/harbour/wharves.json."""
import json, math, pathlib, re, sys
import cv2, numpy as np
HERE = pathlib.Path(__file__).resolve().parent; sys.path[:0] = [str(HERE), str(HERE.parents[1])]
import build_world as bw, plan_tool as pt, shore, structures
from shapely import contains_xy, make_valid
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, unary_union
ROOT = shore.ROOT; DATA, OUT = ROOT / "web/public/data", ROOT / "web/public/models/harbour"; st = shore.st
G = json.loads((DATA / "ground.json").read_text()); NX, NY, STEP = G["nx"], G["ny"], G["step"]; GX, GY = np.meshgrid(G["x0"] + STEP * np.arange(NX), G["y0"] + STEP * np.arange(NY)); FILL = G["eras"][1][0]
# Years for which each plan stands. The quay and the stub of pier 36 on the plan of 1893 are on slips of about 1910; the wharves burned in 1846 had been built again by 1856.
STATES = [(1850, 1869, 1856), (1869, 1892, 1880), (1892, 1911, 1893), (1911, 1920, 1914), (1920, 1936, 1925), (1936, FILL, 1946)]
# Firm lettered across the yard behind each pier, and what its stores and wharves were for by the words printed on them
WHO = {1880: {"30 32": ("Messrs J. & W. Stewart", "general"), "33 35 36": ("Edwin Duder", "fish"), "37": ("", "fish"), "38": ("M. Monroe", "fish"), "39": ("Boyd & McDougall & Templeton", "fish"), "40": ("", "lumber"), "42": ("Alan Goodridge & Sons", "fish"), "43 44": ("P. & L. Tessier", "fish"), "47": ("Bowring Bro’s", "general")},
       1893: {"30 32": ("C. F. Bennett And Co", "general"), "33 35": ("Newfoundland Produce Co", "general"), "36": ("", "fish"), "37 38 39": ("Bishop Sons & Co", "fish"), "40": ("", "lumber"), "42 43 44": ("Goodridge And Sons", "fish")},
       1914: {"30 32": ("C. F. Bennett & Co.", "general"), "33 35": ("Newfoundland Produce Co.", "general"), "36": ("", "fish"), "37 38 39": ("Bishop Sons & Co. Ltd", "fish"), "42 43 44": ("Alan Goodridge And Sons", "fish")},
       1925: {"30 32": ("Munroe Export Co. Limited", "fish"), "33": ("Newfoundland Produce Co. Limited", "coal"), "35": ("Newfoundland Produce Co. Limited", "general"), "37 38": ("H. & M. Bishop", "fish"), "39": ("Cashin & Co. Limited", "general"), "40 42": ("Goodridge Estate", "coal"), "43": ("A. H. Murray & Co. Ltd", "coal"), "44 46": ("A. H. Murray & Co. Ltd", "fish")},
       1946: {"30 32": ("Monroe Export Co. Limited", "general"), "33 35": ("Crosbie & Co.", "fish"), "37 38": ("T. Hallett Ltd", "fish"), "39": ("Cashin & Co.", "general"), "42": ("", "coal"), "44 46": ("A. H. Murray & Co. Ltd", "general")}}
NOTE = {(1925, "30"): "Tug Boat Office", (1946, "30"): "Tug Boat Office", (1925, "33"): "Wooden Trestle 10' High", (1925, "43"): "Wooden Trestle", (1946, "42"): "Wooden Trestle; Deck Head", (1925, "35"): "Freight Shed", (1946, "35"): "Fish & Oil in Drums", (1914, "35"): "Steel Constn", (1880, "40"): "Lumber Yard"}
height = lambda f: np.fromfile(DATA / f, "<u2").reshape(NY, NX) * G["scale"] + G["offset"]
unst = lambda p: ((p[0] - 190) * shore.C + p[1] * shore.S, (p[0] - 190) * shore.S - p[1] * shore.C)
rnd = lambda c: [[round(float(x), 2), round(float(y), 2)] for x, y in c]
geoms = lambda g: list(g.geoms) if hasattr(g, "geoms") else [g]
polys = lambda g: [p for p in geoms(g) if p.geom_type == "Polygon" and p.area > .3]
inland = np.subtract(st(0, -260), st(0, 0)); close = lambda line, way: Polygon(list(line) + [tuple(np.add(line[-1], way)), tuple(np.add(line[0], way))]).buffer(0)


def lines(g):
    if g.is_empty: return []
    ls = [q for q in geoms(g) if q.geom_type == "LineString"]; m = linemerge(ls) if len(ls) > 1 else (ls[0] if ls else g)
    return sorted((q for q in geoms(m) if q.geom_type == "LineString" and q.length > .4), key=lambda q: unst(q.centroid.coords[0]))


# ---- what the plans show

def frames():
    """For each plan year, sheet pixels to metres as the houses are placed: the matrix of the sheet, then the shift that lays its buildings over those of 1914."""
    M = bw.transforms(); raw = {}
    for y in {y for *_, y in STATES}: raw[y] = bw.parts_of([{**r, "year": y} for f in sorted((pt.PLAN / str(y)).glob("*.txt")) for r in pt.read(str(y), f.stem) if r["kind"] == "building"], M[str(y)])
    shift = structures.shifts(raw)
    def at(y):
        m, s = M[str(y)], shift.get(y)
        def go(p):
            q = np.asarray(p, float) @ m[:, :2].T + m[:, 2]; return [tuple(np.add(v, s.at(tuple(v)))) for v in q] if s else [tuple(v) for v in q]
        return go
    return {y: at(y) for y in raw}


def sheet(y, go):
    """Piers of one plan as (number, polygon, what is printed), the quay line behind them, and what lies piled there."""
    piers, edge, piles = [], None, []
    who = {k: v for ks, v in WHO.get(y, {}).items() for k in ks.split()}
    for l in (pt.PLAN / f"{y}/WATERFRONT.txt").read_text().splitlines():
        if not l.startswith("wharf"): continue
        _, name, pts = (q.strip() for q in l.split("|")); p = go([tuple(map(float, q.split(","))) for q in pts.split()])
        if name.startswith("harbour"): edge = p; continue
        if "no pier" in name: continue
        no = re.match(r"\d+", name)[0]
        if y == 1856: m = re.match(r"\d+ ([^,(]+?)(?:, (.+))?$", name); info = dict(n=f"1856 {name}", who=m[1] if m else name[3:], trade="general")
        else: w = who.get(no, ("", "")); info = {k: v for k, v in dict(n=no, who=w[0], trade=w[1], note=NOTE.get((y, no), "")).items() if v}
        piers.append((Polygon(p).buffer(0), dict(info, y=y, p=pt.PAGE.get(str(y), 0))))
    for f in ("53", "54", "WATERFRONT"):
        for r in pt.read(str(y), f) if (pt.PLAN / f"{y}/{f}.txt").exists() else ():
            note = r.get("note", ""); kind = re.search(r"\b(lumber|coal)", note, re.I)
            if r["kind"] != "pile" or not kind or "nderground" in note: continue
            # on the long pile of 1880 the scan reads 10' high at the yard and 6' high out on the pier
            cuts = [(r["pts"], 3.1 if "10'" in note else 4.1 if "12'" in note else 1.9)] if not ("13" in note and y == 1880) else [([(1562, 2506), (1635, 2505), (1641, 2745), (1570, 2745)], 3.1), ([(1573, 2765), (1642, 2765), (1645, 2990), (1580, 2990)], 1.85)]
            piles += [dict(kind=kind[1].lower(), h=h, y=y, p=pt.PAGE[str(y)], poly=rnd(go(p))) for p, h in cuts]
    return piers, edge, piles


def beside(y, n):
    """Shore and piers of a neighbouring sheet, from the traced year nearest to y."""
    have = [int(p.parent.name) for p in pt.PLAN.glob(f"around/*/{n}.json")]; year = min(have, key=lambda v: (abs(v - y), v)); d = json.loads((pt.PLAN / f"around/{year}/{n}.json").read_text())
    names = [l.split("|")[1].strip() for l in (pt.PLAN / f"around/{year}/{n}.txt").read_text().splitlines() if re.match(r"\s*wharf\s*\|", l)]
    return [tuple(p) for p in d["shore"]], [(Polygon(p).buffer(0), dict(n=re.match(r"\d+", k)[0], y=year, p=d["page"][0] if isinstance(d["page"], list) else d["page"])) for k, p in zip(names, d["wharves"]) if len(p) > 2 and re.match(r"\d+", k)]


def turn(poly):
    """Direction the longer side runs, degrees from east."""
    r = np.array(poly.minimum_rotated_rectangle.exterior.coords); d = max((r[1] - r[0], r[2] - r[1]), key=lambda v: np.hypot(*v)); return math.degrees(math.atan2(d[1], d[0])) % 180


def fingers(land, r=6.5):
    """Split land into its solid part and the piers that stick out of it."""
    solid = land.buffer(-r, join_style=2).buffer(r, join_style=2).intersection(land); out = [p for p in polys(land.difference(solid)) if p.area > 26 and p.buffer(-1.2).area > 6]
    return (land.difference(unary_union(out)).buffer(0) if out else land), [(p, dict(n="")) for p in out]


# ---- decks, faces and berths; what stays as it is from one plan to the next is kept once

KEPT = dict(decks={}, faces={}, berths={}, piles={})


def keep(what, f, t, item):
    k = json.dumps(item); had = KEPT[what].setdefault(k, [])
    if had and had[-1][1] == f: had[-1][1] = t
    else: had.append([f, t])


def lay(f, t, land, piers, shoreline, wide, near, mine=lambda g: True):
    """Decks and faces for one state of a stretch of shore: every pier, and a planked strip `wide` metres deep behind the quay. `mine` picks those wanted."""
    piers = [(q, i) for p, i in piers for q in polys(p.difference(land).buffer(0)) if q.area > 8]; out = unary_union([p for p, _ in piers]) if piers else Polygon(); body = unary_union([land, out.buffer(.02)]); by = LineString(shoreline).buffer(1.6)
    rim = body.boundary.intersection(by.union(out.buffer(.5)))
    for p, i in piers:
        if not mine(p): continue
        keep("decks", f, t, dict(i, near=near, turn=round((turn(p) + 90) % 180, 1), poly=rnd(p.simplify(.05).exterior.coords[:-1])))
        for l in lines(p.boundary.intersection(rim.buffer(.12))): keep("faces", f, t, dict(n=i["n"], near=near, kind="trestle" if "Trestle" in i.get("note", "") else "crib", line=rnd(l.simplify(.05).coords)))
    edge = land.boundary.intersection(by.union(out.buffer(.6)))
    for l in filter(mine, lines(edge.difference(out.buffer(.12)))): keep("faces", f, t, dict(n="", near=near, kind="crib", line=rnd(l.simplify(.05).coords)))
    # the strip is cut into bays; on our own sheet all planks run out towards the harbour, so that they do not meet in chevrons
    strip = land.intersection(edge.buffer(wide, cap_style="flat", join_style="mitre", mitre_limit=1.6)); used = Polygon(); bays = []
    for l in lines(edge):
        c = np.array(l.simplify(.3).coords)
        for a, b in zip(c, c[1:]):
            d = b - a; L = np.hypot(*d)
            if L < .6: continue
            bay = strip.intersection(LineString([a, b]).buffer(wide, cap_style="flat")).difference(used); used = used.union(bay); bays.append([round((math.degrees(math.atan2(d[1], d[0])) + 90) % 180, 1), bay])
    for p in polys(strip.difference(used)):
        if bays: k = min(range(len(bays)), key=lambda i: bays[i][1].distance(p.centroid) if not bays[i][1].is_empty else 1e9); bays[k][1] = bays[k][1].union(p.buffer(.02))
    for a, bay in bays:
        for p in polys(bay):
            if mine(p): keep("decks", f, t, dict(n="", near=near, turn=148. if near else a, poly=rnd(p.simplify(.05).exterior.coords[:-1])))


def berths(f, t, solid, piers, line):
    """Places where a ship can lie: along both sides of every pier and along open quay, as [x, y, direction of the bow, length, beam], clear of everything built."""
    solid = solid.buffer(.45); found = []
    def slot(c, u, L, B): return Polygon([tuple(c + u * a * L + np.array([-u[1], u[0]]) * b * B) for a, b in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))])
    def try_(edge, u, side, room):
        # `edge` is a point on the pier's face, u the way along it, side the way out over the water
        for B in (15.6, 9.6, 7.4):
            for L in range(int(min(108, room)), 15, -3):
                if L < B * 3 and B > 8: break
                c = edge + side * (B / 2 + .75)
                if not slot(c, u, L, B).intersects(solid): return found.append([round(float(v), 1) for v in (*c, math.degrees(math.atan2(u[1], u[0])), L, B)])
    for p, _ in piers:
        r = np.array(p.minimum_rotated_rectangle.exterior.coords)[:4]; a, b = (r[1] - r[0], r[2] - r[1]); (long, wide) = (a, b) if np.hypot(*a) > np.hypot(*b) else (b, a); Lp = np.hypot(*long)
        if Lp < 17 or p.area < 60: continue
        u, w, c = long / Lp, wide / np.hypot(*wide), np.array(p.centroid.coords[0]); u = u if solid.buffer(-3).distance((slot(c + u * (Lp / 2 + 4), u, 1, 1))) > solid.buffer(-3).distance((slot(c - u * (Lp / 2 + 4), u, 1, 1))) else -u; half = np.hypot(*wide) / 2
        for q in (1, -1):
            for push in (0, 5, 10):
                n = len(found); try_(c + u * push + w * q * half, u, w * q, Lp + 26)
                if len(found) > n and found[-1][3] >= 20: break
                if len(found) > n: found.pop()
    for a, b in zip(line, line[1:]):
        a, b = np.array(a), np.array(b); d = b - a; L = np.hypot(*d)
        if L < 24: continue
        u = d / L
        for k in np.arange(max(L % 62, 1) / 2 + 30 if L > 62 else L / 2, L, 62):
            for q in (1, -1): try_(a + u * k, u, np.array([-u[1], u[0]]) * q, min(L + 10, 60))
    for b in found: keep("berths", f, t, b)


def fix(land, f):
    """Nodes of the 2 m ground that must go under the deck, and nodes that must come up to it, as runs of (gap, length). On the outermost row the deck reaches farther back, as the far ground beyond is coarser."""
    z = height(f); zone = contains_xy(Polygon([st(-440, -30), st(340, -30), st(340, 300), st(-440, 300)]), GX, GY); rim = np.maximum(abs(GX), abs(GY)) > 349; under = lambda b: contains_xy(land.buffer(-b, join_style="mitre"), GX, GY); hold = np.where(rim, under(shore.BACK), under(2.2))
    def runs(m):
        i = np.flatnonzero(m.ravel())
        if not len(i): return []
        cut = np.flatnonzero(np.diff(i) > 1); a, b = np.r_[i[0], i[cut + 1]], np.r_[i[cut], i[-1]] + 1; return np.c_[a - np.r_[0, b[:-1]], b - a].ravel().tolist()
    down, up = ~hold & zone & (z > -3.9), hold & zone & (z < .8); print("  nodes down", int(down.sum()), "up", int(up.sum())); return dict(down=runs(down), up=runs(up))


# ---- the north side from plan to plan

NEAR = box(-20, -352, 372, 142); far = shore.quay(); at = frames(); nodes = {}; houses = [(b["from"], b["to"], unary_union([Polygon(p["poly"]).buffer(0) for p in b["parts"]])) for b in json.loads((DATA / "world.json").read_text())["buildings"]]
nearest = lambda line, p: min(range(len(line)), key=lambda i: math.dist(line[i], p)); inside = lambda g: NEAR.intersects(g.centroid)
sl, sp = fingers(close(shore.SOUTH, -1.2 * inland)); hl, hp = fingers(Polygon(shore.HEAD).buffer(0))
for f, t, y in STATES:
    piers, edge, piles = sheet(y, at[y]); (w6, p6), (e8, p8) = beside(y, 6), beside(y, 8); a, b = unst(edge[0])[0], unst(edge[-1])[0]
    w6 = [p for p in w6 if unst(p)[0] < a]; e8 = [p for p in e8 if unst(p)[0] > b]; west, east = far[:nearest(far, w6[0])], far[nearest(far, e8[-1]) + 1:]
    own = unary_union([p for p, _ in piers]); piers += [(p, i) for p, i in p6 + p8 if p.intersection(own).area < .3 * p.area]
    line = west + w6 + edge + e8 + east; whole = Polygon([*line, (line[-1][0], 2200), (-1500, 2200), (-1500, line[0][1])]); whole = whole if whole.is_valid else unary_union(polys(make_valid(whole))); _, spurs = fingers(whole); spurs = [(p, i) for p, i in spurs if p.distance(LineString(w6 + edge + e8)) > 1]; land = whole.difference(unary_union([p for p, _ in spurs])).buffer(0)
    print(y, len(piers), "piers", len(spurs), "spurs", "" if LineString(line).is_simple else "the shoreline crosses itself")
    lay(f, t, land, piers + spurs, line, 5.2, 1, inside)
    if y == 1914: lay(1850, FILL, land, piers + spurs, line, 9.5, 0, lambda g: not inside(g))
    over = [p for h0, h1, p in houses if h0 < t and h1 > f and p.distance(LineString(line)) < 60 and p.difference(land).area > 2]
    berths(f, t, unary_union([land, sl, hl, *over] + [p for p, _ in piers + spurs + sp + hp]), piers + spurs + sp + hp, []); nodes[f] = fix(land, "ground-1850.bin")
    for p in piles: keep("piles", f, t, p)
# the South Side and the head of the harbour; the last stretch towards the Narrows is bare rock
lay(1850, FILL, sl, sp, [q for q in shore.SOUTH if q[0] < 1400], 9.5, 0); lay(1850, FILL, hl, hp, shore.HEAD, 9.5, 0)

# the filled land, with a concrete edge as far as the rocks
M = shore.modern(pathlib.Path(sys.argv[1]) / "dtm.npy"); quays = Polygon([(-20, -700), (300, -700), (1440, 300), (1440, 520), (1560, 700), (1560, 950), (-20, 950)])
for near, wide, zone in ((1, 5.2, NEAR), (0, 9.5, quays.difference(NEAR))):
    edge = M.boundary.intersection(zone).intersection(quays)
    for l in lines(edge):
        if l.length > 5: keep("faces", FILL, shore.END, dict(n="", near=near, kind="wall", line=rnd(l.coords)))
    strip = M.intersection(edge.buffer(wide, cap_style="flat", join_style="mitre", mitre_limit=1.6))
    # cut up so that no piece goes all the way round a hole
    for x in range(-60, 1600, 40):
        for y in range(-960, 1000, 40):
            for p in polys(strip.intersection(box(x, y, x + 40, y + 40))): keep("decks", FILL, shore.END, dict(n="", near=near, turn=0, poly=rnd(p.exterior.coords[:-1])))
for l in lines(M.boundary.intersection(quays)):
    if l.length > 60: berths(FILL, shore.END, M, [], rnd(l.simplify(1.2).coords))
nodes[FILL] = fix(M, dict(G["eras"])[FILL])

rows = {k: [dict(json.loads(i), f=f, t=t) if k != "berths" else [*json.loads(i), f, t] for i, spans in v.items() for f, t in spans] for k, v in KEPT.items()}
OUT.mkdir(parents=True, exist_ok=True); (OUT / "wharves.json").write_text(json.dumps(dict(rows, nodes=nodes), separators=(",", ":"))); print({k: len(v) for k, v in rows.items()}, (OUT / "wharves.json").stat().st_size // 1024, "KB")
if "--draw" in sys.argv:
    k = 4; y = int(sys.argv[sys.argv.index("--draw") + 1]); X0, Y1 = 80, 60; im = np.full((340 * k, 280 * k, 3), 255, np.uint8); P = lambda c: np.array([((x - X0) * k, (Y1 - v) * k) for x, v in c]).round().astype(int); on = lambda d: d["f"] <= y < d["t"]
    for d in filter(on, rows["decks"]): cv2.fillPoly(im, [P(d["poly"])], (212, 226, 236) if d["n"] == "" else (170, 200, 220)); cv2.polylines(im, [P(d["poly"])], True, (150, 150, 150), 1)
    for h0, h1, p in houses:
        if h0 <= y < h1: [cv2.polylines(im, [P(q.exterior.coords)], True, (120, 120, 120), 1) for q in polys(p)]
    for d in filter(on, rows["faces"]): cv2.polylines(im, [P(d["line"])], False, {"crib": (0, 0, 220), "trestle": (220, 0, 200), "wall": (200, 90, 0)}[d["kind"]], 2)
    for d in filter(on, rows["piles"]): cv2.polylines(im, [P(d["poly"])], True, (0, 140, 0), 2)
    for x, v, a, L, B, f, t in rows["berths"]:
        if f <= y < t: cv2.polylines(im, [P([(x + math.cos(math.radians(a)) * p * L / 2 - math.sin(math.radians(a)) * q * B / 2, v + math.sin(math.radians(a)) * p * L / 2 + math.cos(math.radians(a)) * q * B / 2) for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1))])], True, (230, 190, 80), 1)
    cv2.imwrite(sys.argv[sys.argv.index("--draw") + 2], im)
