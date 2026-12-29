"""Churches, colleges and other landmarks of the skyline, from data/plan/around/landmarks.json, as one mesh.

    python -I landmarks.py [landmarks.json]

Each record gives a building's parts as boxes, prisms and drums with heights, roofs and a few words on their windows. This turns them into walls,
roofs and openings and writes web/public/models/harbour/landmarks.bin (drawn by town.ts with the rest of the far town) and landmarks.json (cards).
"""
import json, math, os, re, sys
import urllib.parse
from pathlib import Path
import numpy as np
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import triangulate

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
OUT = f"{REPO}/web/public/models/harbour"
WALL, ROOF, HOLE, DIAL = 0, 1, 2, 3

# Linear reflectance. Names are the ones used in the records; anything else falls to the first word it contains.
STONE = {"bluestone": (.150, .150, .145), "granite": (.270, .260, .240), "cathedral-stone": (.125, .118, .106), "sandstone-buff": (.300, .250, .175), "rubble-dark": (.115, .106, .093), "brick-red": (.165, .064, .042), "brick-accrington": (.215, .072, .046),
    "brick-dark": (.110, .050, .036), "brick-buff": (.30, .235, .15), "clapboard-white": (.560, .560, .520), "clapboard-dark": (.085, .070, .055), "cream-render": (.420, .370, .280), "concrete": (.300, .290, .270), "sandstone-red": (.190, .110, .082), "sandstone": (.24, .19, .14),
    "white": (.60, .60, .56), "brick": (.165, .064, .042), "stone": (.16, .15, .135), "wood": (.20, .17, .13), "clapboard": (.30, .28, .24), "shingle": (.12, .108, .092), "glass": (.05, .065, .075), "steel": (.22, .23, .235), "iron": (.10, .095, .09), "render": (.42, .39, .34), "red": (.20, .05, .034), "grey": (.23, .23, .225), "cream": (.44, .39, .29), "yellow": (.40, .29, .10), "green": (.05, .10, .065)}
COVER = {"slate-purple": (.080, .066, .076), "slate": (.070, .073, .080), "shingle": (.115, .106, .092), "copper-green": (.150, .270, .215), "metal": (.190, .205, .200), "felt": (.050, .047, .044), "tar": (.040, .038, .036), "red": (.17, .05, .032), "stone": (.15, .14, .125), "wood": (.12, .108, .092), "tile": (.17, .07, .045), "gravel": (.13, .12, .11)}
GLASS, LOUVRE, DIALS = (.020, .022, .025), (.045, .042, .038), {"white": (.62, .60, .54), "black": (.03, .03, .03)}


def colour(name, table, spare):
    if not name: return spare
    if name in table: return table[name]
    return next((c for k, c in table.items() if k in name), spare)


class Mesh:
    def __init__(s): s.pos, s.nor, s.uv, s.who, s.wall, s.idx = [], [], [], [], [], []

    def face(s, pts, uv, col, kind, seed=0):
        """Flat polygon, anticlockwise from outside."""
        p = np.array(pts, float); n = np.zeros(3)
        for a, b in zip(p, np.roll(p, -1, 0)): n += np.cross(a, b)
        l = np.linalg.norm(n)
        if l < 1e-6: return
        n /= l; k = len(s.pos); c = [round(255 * math.sqrt(max(0, min(1, v)))) for v in col]
        for q, t in zip(p, uv): s.pos.append((q[0], q[2], -q[1])); s.nor.append((n[0], n[2], -n[1])); s.uv.append(t); s.who.append((s.span[0], s.span[1], seed, 3)); s.wall.append((*c, kind))
        s.idx += [(k, k + i, k + i + 1) for i in range(1, len(pts) - 1)]

    def upright(s, a, b, z0, za, zb, col, kind=WALL, seed=0, u0=0.0):
        """A wall over the line from a to b (its outside to the right), its top at za and zb."""
        L = math.dist(a, b)
        if L < .05 or max(za, zb) - z0 < .05: return
        s.face([(*a, z0), (*b, z0), (*b, zb), (*a, za)], [(u0, z0), (u0 + L, z0), (u0 + L, zb), (u0, za)], col, kind, seed)


def ccw(P): return P if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1])) > 0 else P[::-1]
def pieces(g): return [q for q in (g.geoms if hasattr(g, "geoms") else [g]) if q.geom_type == "Polygon" and q.area > .02]


class Part:
    """One mass of a building: its outline, roof planes and walls."""
    def __init__(s, p, ground):
        s.p, r = p, p.get("roof") or {}; s.roof = r.get("shape", "flat"); s.z0, s.ze, s.zt = ground + p["base"], ground + p["eaves"], ground + max(p["top"], p["eaves"]); s.turn = math.radians(p.get("turn", 0)); s.ground = ground
        if p["shape"] == "box":
            c, n, (x, y), w, d = math.cos(s.turn), math.sin(s.turn), p["centre"], p["width"] / 2, p["depth"] / 2; s.ring = [(x + u * c - v * n, y + u * n + v * c) for u, v in ((-w, -d), (w, -d), (w, d), (-w, d))]
        elif p["shape"] == "cylinder": s.ring = [(p["centre"][0] + math.cos(t) * p["diameter"] / 2, p["centre"][1] + math.sin(t) * p["diameter"] / 2) for t in np.linspace(0, 2 * math.pi, 17)[:-1]]
        else: s.ring = [tuple(q) for q in p["footprint"]]
        s.ring = ccw(s.ring); s.shape = Polygon(s.ring).buffer(0); s.mid = (s.shape.centroid.x, s.shape.centroid.y)
        # The ridge runs along the given side, or along the length of the building.
        if r.get("ridge_runs_along") == "depth": s.dir = s.turn + math.pi / 2
        elif r.get("ridge_runs_along") == "width" or (p["shape"] == "box" and p["width"] >= p["depth"]): s.dir = s.turn
        elif p["shape"] == "box": s.dir = s.turn + math.pi / 2
        elif "ridge_deg" in p or "ridge_deg" in r: s.dir = math.radians(p.get("ridge_deg", r.get("ridge_deg")))
        else: q = list(s.shape.minimum_rotated_rectangle.exterior.coords); a, b = (q[0], q[1]), (q[1], q[2]); e = a if math.dist(*a) >= math.dist(*b) else b; s.dir = math.atan2(e[1][1] - e[0][1], e[1][0] - e[0][0])

    def axes(s, a): c, n = math.cos(a), math.sin(a); return (lambda x, y: x * c + y * n), (lambda x, y: -x * n + y * c), (lambda u, v: (u * c - v * n, u * n + v * c))

    def planes(s):
        """The roof as (polygon, height at a point) pairs that fill the outline."""
        U, V, back = s.axes(s.dir); us, vs = [U(*q) for q in s.ring], [V(*q) for q in s.ring]; u0, u1, v0, v1 = min(us), max(us), min(vs), max(vs); vm, half, up = (v0 + v1) / 2, (v1 - v0) / 2, s.zt - s.ze; big = lambda *P: Polygon([back(*q) for q in P])
        if up < .05 or s.roof in ("flat", "none", "spire"): return [(s.shape, lambda x, y: s.ze)]
        if s.roof == "gable":
            f = lambda x, y: s.zt - up * abs(V(x, y) - vm) / half
            return [(q, f) for lo, hi in ((v0 - 1, vm), (vm, v1 + 1)) for q in pieces(s.shape.intersection(big((u0 - 1, lo), (u1 + 1, lo), (u1 + 1, hi), (u0 - 1, hi))))]
        if s.roof == "lean-to":
            a = math.radians(s.p["roof"].get("rises_towards_deg", math.degrees(s.dir) + 90)); W = s.axes(a)[0]; w = [W(*q) for q in s.ring]; return [(s.shape, lambda x, y: s.ze + up * (W(x, y) - min(w)) / (max(w) - min(w)))]
        if s.roof == "hip":
            k = up / half; e = min(half, (u1 - u0) / 2); out = [([(u0, v0), (u1, v0), (u1 - e, vm), (u0 + e, vm)], lambda x, y: s.ze + k * (V(x, y) - v0)), ([(u1, v1), (u0, v1), (u0 + e, vm), (u1 - e, vm)], lambda x, y: s.ze + k * (v1 - V(x, y))),
                ([(u0, v1), (u0, v0), (u0 + e, vm)], lambda x, y: s.ze + up * (U(x, y) - u0) / e), ([(u1, v0), (u1, v1), (u1 - e, vm)], lambda x, y: s.ze + up * (u1 - U(x, y)) / e)]
            return [(q, f) for P, f in out for q in pieces(s.shape.intersection(big(*P)))]
        return [(s.shape, lambda x, y: s.ze)]

    def build(s, m, wall, trim, cover):
        deep = s.z0 - (4 if s.p["base"] < 1.5 else 0); edge = LineString(s.ring + s.ring[:1]).buffer(.02)
        for poly, high in s.planes():
            q = ccw([tuple(c[:2]) for c in poly.exterior.coords][:-1])
            for a, b in zip(q, q[1:] + q[:1]):
                if edge.contains(LineString([a, b])):
                    m.upright(a, b, deep, high(*a), high(*b), wall)
                    if s.roof == "none": m.upright(b, a, deep, high(*b), high(*a), tuple(v * .7 for v in wall))
            if s.roof == "none": continue
            U = s.axes(s.dir)[0]
            for t in triangulate(poly):
                if poly.contains(t.representative_point()): c = ccw([tuple(v[:2]) for v in t.exterior.coords][:-1]); m.face([(*v, high(*v)) for v in c], [(U(*v), high(*v) * 1.5) for v in c], cover, ROOF)
        up = s.zt - s.ze
        if up > .05 and s.roof in ("pyramid", "cone", "spire", "mansard"): s.point(m, cover, up)
        if s.p["shape"] == "box" and s.p["base"] < 1.5 and s.roof != "none": s.course(m, trim)

    def point(s, m, cover, up):
        x, y = s.mid; ring, z = s.ring, s.ze
        if s.roof == "mansard":
            inner = ccw([tuple(c[:2]) for c in s.shape.buffer(-min(1.6, up * .45), join_style=2).exterior.coords][:-1])
            if len(inner) == len(ring):
                k = min(range(len(inner)), key=lambda i: math.dist(inner[i], ring[0])); inner = inner[k:] + inner[:k]; zi = s.ze + up * .8
                for i in range(len(ring)): a, b, c, d = ring[i], ring[(i + 1) % len(ring)], inner[(i + 1) % len(ring)], inner[i]; m.face([(*a, z), (*b, z), (*c, zi), (*d, zi)], [(0, 0), (math.dist(a, b), 0), (math.dist(a, b), 3), (0, 3)], cover, ROOF)
                ring, z = inner, zi
        elif s.roof == "spire":
            # Eight sides on a square tower, their corners cut back over the angles of the wall.
            w = min(math.dist(ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))) if len(ring) == 4 else math.sqrt(s.shape.area); n = int(s.p["roof"].get("sides", 8)); r = w * .5 / math.cos(math.pi / n) * .94; t0 = s.turn + math.pi / n; ring = [(x + math.cos(t0 + 2 * math.pi * i / n) * r, y + math.sin(t0 + 2 * math.pi * i / n) * r) for i in range(n)]
        for a, b in zip(ring, ring[1:] + ring[:1]): L = math.dist(a, b); m.face([(*a, z), (*b, z), (x, y, s.zt)], [(0, 0), (L, 0), (L / 2, s.zt - z)], cover, ROOF)

    def course(s, m, trim):
        """A band of dressed stone under the eaves."""
        for i, (a, b) in enumerate(s.sides()):
            if s.roof == "gable" and i in s.ends(): continue
            m.upright(*out(a, b, .12), s.ze - .55, s.ze, s.ze, trim)

    def sides(s): return list(zip(s.ring, s.ring[1:] + s.ring[:1]))
    def ends(s):
        """Which sides lie across the ridge."""
        c, n = math.cos(s.dir), math.sin(s.dir); return [i for i, (a, b) in enumerate(s.sides()) if abs((b[0] - a[0]) * c + (b[1] - a[1]) * n) < .5 * math.dist(a, b)]


def out(a, b, d): L = math.dist(a, b); n = ((b[1] - a[1]) / L * d, -(b[0] - a[0]) / L * d); return (a[0] + n[0], a[1] + n[1]), (b[0] + n[0], b[1] + n[1])


def opening(m, a, b, at, z, w, h, head, trim, dark=GLASS, seed=0, rim=.22):
    """A window or belfry opening `at` metres along a wall, sill at z, h high to the tip of its head."""
    L = math.dist(a, b)
    if at - w / 2 < .15 or at + w / 2 > L - .15: return
    for grow, off, col, kind in ((rim, .05, trim, WALL), (0, .11, dark, HOLE)):
        p, q = out(a, b, off); d = ((q[0] - p[0]) / L, (q[1] - p[1]) / L); W, lo, hi = w / 2 + grow, z - grow * .6, z + h + grow; spring = hi - (W if head == "round" else W * 1.5 if head == "pointed" else 0)
        top = [(W * math.cos(t), spring + W * math.sin(t)) for t in np.linspace(0, math.pi, 7)] if head == "round" else [(W, spring), (W * .62, spring + (hi - spring) * .58), (0, hi), (-W * .62, spring + (hi - spring) * .58), (-W, spring)] if head == "pointed" else [(W, hi), (-W, hi)]
        P = [(-W, lo), (W, lo)] + top; m.face([(p[0] + d[0] * (at + u), p[1] + d[1] * (at + u), v) for u, v in P], [(at + u, v) for u, v in P], col, kind, seed if kind == HOLE else 0)


WORDS = {w: i + 1 for i, w in enumerate("one two three four five six seven eight nine ten".split())}
def number(text, noun):
    f = re.search(rf"\b({'|'.join(WORDS)}|\d+)\b(?: \w+)? {noun}", text); return None if not f else WORDS.get(f[1]) or int(f[1])


def dress(m, s, wall, trim, rnd, church):
    """Windows, clocks, buttresses, pinnacles and crosses, as far as the words on the part tell."""
    p, text = s.p, (s.p.get("windows") or "").lower(); H = s.ze - s.z0; head = "round" if "round-headed" in text or "round-arched" in text else "pointed" if "pointed" in text or "lancet" in text else "flat"; gap = re.search(r"([\d.]+) m (?:apart|bay)|bays about ([\d.]+)", text); gap = float(gap[1] or gap[2]) if gap else None; rows = number(text, "rows"); sides = s.sides(); tower = p["shape"] != "cylinder" and s.shape.area < 105 and H > 11
    if "stages" in p: staged(m, s, trim)
    elif tower and church:
        n = 3 if "three" in text else 1 if "one" in text else 2; h = re.search(r"([\d.]+) m high", text); h = float(h[1]) if h else min(7, H * .24)
        for a, b in sides:
            L = math.dist(a, b); w = min(1.3, L * .5 / n)
            for i in range(n): opening(m, a, b, L / 2 + (i - (n - 1) / 2) * w * 1.75, s.ze - h - 1.1, w, h, "pointed" if head == "flat" else head, trim, LOUVRE)
            for f in (.42, .2): opening(m, a, b, L / 2, s.z0 + H * f, .8, min(2.6, H * .12), "pointed" if head == "flat" else head, trim)
    elif rows:
        storey = H / rows
        for a, b in sides:
            L = math.dist(a, b); n = int(L / (gap or 3.0))
            for i in range(n):
                for k in range(rows): opening(m, a, b, (i + .5) * L / n, s.z0 + (k + .30) * storey, 1.05, min(2.1, storey * .55), head, trim, seed=rnd())
    elif text and p["shape"] == "cylinder" and "slit" not in text:
        for a, b in sides: opening(m, a, b, math.dist(a, b) / 2, s.ze - H * .42, min(1.1, math.dist(a, b) * .4), H * .3, head, trim)
    elif text or church:
        high = "clerestory" in text; h = 3.0 if high else H * (.62 if "tall" in text or "large" in text else .34 if "small" in text else .52); z = s.ze - h - 1.0 if high else s.z0 + (H - h) * .55; w = .75 if "small" in text else 1.25; pair = any(q in text for q in ("pair", "two-light"))
        for i, (a, b) in enumerate(sides):
            L = math.dist(a, b)
            if i in s.ends() and s.roof == "gable":
                n = 5 if "five" in text else 3 if "three" in text else 1
                if s.z0 + H < s.ground + 5 or L < 5: continue
                if n > 1:
                    for k in range(n): c = k - (n - 1) / 2; opening(m, a, b, L / 2 + c * 1.9, s.z0 + H * .28, 1.15, (H * .78) * (1 - .14 * abs(c)), "pointed" if head == "flat" else head, trim)
                elif any(q in text for q in ("large", "great", "tall", "one")): opening(m, a, b, L / 2, s.z0 + H * .32, min(4.2, L * .3), H * .8, head if head != "flat" else "pointed", trim, rim=.35)
                continue
            n = int(L / (gap or 4.5))
            for k in range(n):
                c = (k + .5) * L / n
                for d in ((-.55, .55) if pair else (0,)): opening(m, a, b, c + d, z, w if not pair else .8, h, head if head != "flat" else "pointed" if church else "flat", trim)
                if "buttress" in text and k: pier(m, a, b, k * L / n, .7, .75, s.z0 - 3, s.z0 + H * .82, wall)
    if "upside down" in (p.get("wall_note") or ""):  # a row of heavy corbels under a parapet
        for a, b in sides:
            n = max(1, int(math.dist(a, b) / 1.0))
            for i in range(n): pier(m, a, b, (i + .5) * math.dist(a, b) / n, .5, .4, s.z0, s.ze + .4, wall)
    if "clock" in p: dial(m, s, p["clock"])
    if "pinnacle" in text:
        for x, y in s.ring if len(s.ring) == 4 else []: cx, cy = x + (s.mid[0] - x) * .12, y + (s.mid[1] - y) * .12; spike(m, cx, cy, s.turn, .55, s.ze - .5, s.ze + 1.2, s.ze + 3.4, trim)
    if "cross" in p: cross(m, s, s.ground + p["cross"]["top"], trim)


def staged(m, s, trim):
    """The Basilica's towers: five stages parted by bands, each with openings of its own."""
    z = [s.z0] + [s.ground + v for v in s.p["stages"]]
    for a, b in s.sides():
        L = math.dist(a, b)
        for v in z[1:]: m.upright(*out(a, b, .28), v - .55, v, v, trim); m.face([(*q, v) for q in (*out(a, b, .28), b, a)], [(0, 0)] * 4, trim, ROOF)
        for e in (0, L - .9): p, q = out(a, b, .14); d = ((q[0] - p[0]) / L, (q[1] - p[1]) / L); m.upright((p[0] + d[0] * e, p[1] + d[1] * e), (p[0] + d[0] * (e + .9), p[1] + d[1] * (e + .9)), z[0], z[5], z[5], trim)
        opening(m, a, b, L / 2, z[0] + 3, 1.2, 2.6, "round", trim)
        for u in (-.85, .85): opening(m, a, b, L / 2 + u, z[1] + 2.6, .7, 5.6, "round", trim)
        opening(m, a, b, L / 2, z[2] + 1.2, 1.5, 3.6, "round", trim)
        for u in (-1.35, 1.35): opening(m, a, b, L / 2 + u, z[4] + .7, 1.5, 3.7, "round", trim, LOUVRE)


def pier(m, a, b, at, w, d, z0, z1, col):
    L = math.dist(a, b); e = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); p, q = [(a[0] + e[0] * (at + u), a[1] + e[1] * (at + u)) for u in (-w / 2, w / 2)]; P, Q = out(p, q, d); m.upright(P, Q, z0, z1 - d, z1 - d, col); m.upright(p, P, z0, z1, z1 - d, col); m.upright(Q, q, z0, z1 - d, z1, col); m.face([(*P, z1 - d), (*Q, z1 - d), (*q, z1), (*p, z1)], [(0, 0)] * 4, col, ROOF)


def spike(m, x, y, turn, r, z0, z1, z2, col):
    P = [(x + math.cos(turn + math.pi / 4 + k * math.pi / 2) * r * 1.41, y + math.sin(turn + math.pi / 4 + k * math.pi / 2) * r * 1.41) for k in range(4)]
    for a, b in zip(P, P[1:] + P[:1]): m.upright(a, b, z0, z1, z1, col); m.face([(*a, z1), (*b, z1), (x, y, z2)], [(0, 0)] * 3, col, ROOF)


def dial(m, s, c):
    r, z = c.get("diameter", 2) / 2, s.ground + c["centre_height"]; bright = DIALS["white"]
    for a, b in s.sides():
        L = math.dist(a, b); p, q = out(a, b, .2); d = ((q[0] - p[0]) / L, (q[1] - p[1]) / L); at = lambda u, v: (p[0] + d[0] * (L / 2 + u), p[1] + d[1] * (L / 2 + u), z + v)
        m.face([at(r * math.cos(t), r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 13)[:-1]], [(0, 0)] * 12, bright, DIAL)


def cross(m, s, top, col):
    """A cross on the ridge or the tip of the spire."""
    x, y = s.mid; foot = s.zt - .3
    if s.roof == "gable": U, V, back = s.axes(s.dir); us = [U(*q) for q in s.ring]; vm = (min(V(*q) for q in s.ring) + max(V(*q) for q in s.ring)) / 2; x, y = back(max(us) - .3, vm)
    c, n = math.cos(s.dir + math.pi / 2), math.sin(s.dir + math.pi / 2); arm = (top - foot) * .28; zc = foot + (top - foot) * .68; w = .14
    for u0, u1, z0, z1 in ((-w, w, foot, top), (-arm, arm, zc - w, zc + w)):
        P = [(x + c * u0, y + n * u0), (x + c * u1, y + n * u1)]; m.upright(P[0], P[1], z0, z1, z1, col); m.upright(P[1], P[0], z0, z1, z1, col)


SITES = {"wikipedia.org": "Wikipedia", "commons.wikimedia.org": "Photograph, Wikimedia Commons", "heritagenl.ca": "Heritage NL", "historicplaces.ca": "HistoricPlaces.ca", "heritage.nf.ca": "Heritage Newfoundland and Labrador", "court.nl.ca": "Supreme Court of Newfoundland and Labrador", "pc.gc.ca": "Parks Canada", "biographi.ca": "Dictionary of Canadian Biography", "cinematreasures.org": "Cinema Treasures", "exhibits.therooms.ca": "The Rooms, web exhibit", "bisnl.ca": "Benevolent Irish Society", "journals.library.mun.ca": "Memorial University, journal article", "marinelink.com": "Maritime Reporter, December 1983", "erudit.org": "Newfoundland and Labrador Studies, 2014", "skyscraperpage.com": "SkyscraperPage", "cbc.ca": "CBC News", "thecanadianencyclopedia.ca": "The Canadian Encyclopedia", "map.stjohns.ca": "City of St. John’s Map Centre"}
HOW = {"photo": "Its look is from photographs. Sources", "printed": "Its size is from old plans, its look partly a guess. Sources", "likely": "Its look is partly a guess. Sources"}


def link(url, title=None):
    """A web page to cite, under its own title or the name of its site."""
    host = urllib.parse.urlparse(url).netloc; site = next((n for h, n in SITES.items() if host == h or host.endswith("." + h)), host)
    if site == "Wikipedia": title = urllib.parse.unquote(url.rsplit("/", 1)[1]).replace("_", " ") + ", Wikipedia"
    return {"id": url, "url": url, "title": (title or site).replace("'", "’").replace(" - SkyscraperPage.com", ", SkyscraperPage").replace(" - ", ", ")}


def card(l):
    """Title, what happened when, and the sources for one landmark."""
    dates = sorted((d for d in l.get("dates") or [] if (d.get("year") or 0) <= (l["to"] or 3000)), key=lambda d: d["year"]); say = []
    for d in dates[:4]: w = re.sub(r"(\d) 1/2", r"\1½", d["what"].replace("'", "’")); say.append(f"{w[0].upper()}{w[1:]}." if str(d["year"]) in w else f"{d['year']}: {w}.")
    look = (l.get("basis") or {}).get("look", "") if isinstance(l.get("basis") or {}, dict) else str(l["basis"]); src = l.get("source") or []; src = [src] if isinstance(src, dict) else src
    read = [{"id": Path(q["file"]).stem, **({"page": q["printed_page"]} if q.get("printed_page") else {})} for q in src if q.get("kind") == "book" and q.get("file")] + [link(q["url"], q.get("title")) for q in src if q.get("kind") == "web" and q.get("url") and "map.stjohns.ca" not in q["url"]]
    plans = [{"id": f"plan-{q['year']}", "page": f"sheet {q['sheet']}"} if q["kind"] == "plan" else {"id": "plan-1856"} if q["kind"] == "map" else {"id": q["page"], "url": q["page"], "title": "Bird’s-eye view of St. John’s, 1879"} for q in src if q.get("kind") == "plan" or q.get("kind") == "map" and "1856" in q.get("file", "") or q.get("kind") == "drawing" and q.get("page")]
    photos = [{"id": "photo-mun-" + (n := q["id"].split("/")[1]), "url": f"https://collections.mun.ca/digital/collection/arch_geog/id/{n}", "title": f"Photograph {n}, Memorial University"} for q in src if q.get("kind") == "photo" and str(q.get("id", "")).startswith("mun:arch_geog/")] or [link(q["url"]) for q in src if q.get("kind") == "photo" and "commons.wikimedia" in q.get("url", "")]
    basis = "photo" if look.startswith("photo") else "printed" if any(q["kind"] == "plan" for q in src if q.get("kind")) else "likely"; cites = list({c["id"]: c for c in read[:3] + plans[:2] + photos[:2]}.values())
    return dict(title=l["name"].replace("'", "’"), text=" ".join([*([l["say"]] if l.get("say") else []), *say]), cites=cites, basis=basis, how=HOW[basis])


def main():
    raw = json.load(open(sys.argv[1] if len(sys.argv) > 1 else f"{REPO}/data/plan/around/landmarks.json")); L = raw if isinstance(raw, list) else raw.get("landmarks") or list(raw.values())[0]; m = Mesh(); cards = []; cuts = [0]
    # Materials read off photographs carry their own reflectance.
    for k, v in ({} if isinstance(raw, list) else raw.get("materials", {})).items():
        if "linear" in v: STONE[k] = COVER[k] = tuple(v["linear"])
    for n, l in enumerate(L):
        if (l["to"] or 3000) <= 1850 or l.get("near"): continue  # gone before the slider starts, or already in the detailed model
        l["from"] = l["from"] or 1850
        m.span = (max(0, min(255, l["from"] - 1850)), 255 if l["to"] is None else max(0, l["to"] - 1850)); church = l.get("kind") in ("church", "chapel", "cathedral"); state = np.random.default_rng(n); rnd = lambda: int(state.integers(0 if not church else 200, 255)); parts = [Part(p, l["ground"]) for p in l["massing"]]
        for s in parts:
            wall = colour(s.p.get("wall"), STONE, STONE["stone"]); trim = colour(s.p.get("trim"), STONE, tuple(min(.6, v * 1.35) for v in wall)); s.build(m, wall, trim, colour((s.p.get("roof") or {}).get("cover"), COVER, COVER["felt"])); dress(m, s, wall, trim, rnd, church)
        cards.append(dict(id=l["id"], first=cuts[-1], count=len(m.idx) - cuts[-1], span=[m.span[0] + 1850, 9999 if l["to"] is None else l["to"]], ring=[[round(x, 1), round(y, 1)] for x, y in l["footprint"]], ground=l["ground"], top=l["top"], **card(l)))
        cuts.append(len(m.idx))
    pos, nor, uv, who, wall, idx = np.array(m.pos, "<f4"), np.round(np.array(m.nor) * 127).astype("i1"), np.array(m.uv, "<f4"), np.array(m.who, "u1"), np.array(m.wall, "u1"), np.array(m.idx, "<u4").reshape(-1); n = len(pos)
    steps = lambda a, kind: np.diff(a.astype("i8"), axis=0, prepend=np.zeros_like(a[:1], "i8")).astype(kind).tobytes()  # each value less the one before it: packs to a third of the size
    open(f"{OUT}/landmarks.bin", "wb").write(steps(np.round(pos * 64), "<i4") + np.c_[nor, np.zeros(n, "i1")].tobytes() + steps((np.clip(uv, -250, 250) * 128).astype("<i2"), "<i2") + who.tobytes() + wall.tobytes() + steps(idx, "<i4"))
    json.dump(dict(vertices=n, triangles=len(idx) // 3, list=cards), open(f"{OUT}/landmarks.json", "w"), separators=(",", ":"), ensure_ascii=False)
    print(len(cards), "landmarks", n, "vertices", len(idx) // 3, "triangles", os.path.getsize(f"{OUT}/landmarks.bin") // 1024, "KB")


if __name__ == "__main__": main()
