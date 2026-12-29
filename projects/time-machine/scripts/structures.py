"""Follow every building through the plans. Used by build_world.py.

The same outline on two plans is one building. This file brings the other sheets into line with the 1914 one house by house, finds how long each building
lasted, notes what changed (raised, a shop front, a new roof, rebuilt) and dates the changes. A state is a year the plans describe. The 1893 sheet gives
two: the paper of September 1893 and the slips pasted over it between August 1902 and about 1911.
"""
import json, math
from collections import defaultdict
import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree

SLIPS = 1907
STATES = [1846, 1856, 1880, 1889, 1893, SLIPS, 1914, 1925, 1946, 1968, 2000]
SHEET = {SLIPS: 1893}
CHAIN = [(1925, 1914), (1946, 1925), (1968, 1946), (1893, 1914), (1880, 1893), (1889, 1880), (1856, 1880), (1846, 1880)]
RANK = {1914: 0, 1925: 1, 1893: 2, SLIPS: 2, 1946: 3, 1880: 4, 1889: 5, 1968: 6, 2000: 6, 1856: 7, 1846: 8}  # which sheet's outline to build, best first
START, END = 1850, 2028  # the first year of the slider, and the year after its last (web/src/years.ts has the same)
PITCHED, FLAT = {"x", "o", "mansard"}, {"P", "F"}


def sheet_of(state): return SHEET.get(state, state)


# ---- bringing the sheets into line -------------------------------------------------------------------------------------------------------------------

class Shift:
    """How far one sheet is off, place by place, from the houses it shares with a better one."""
    def __init__(self, rows=(), reach=12.0): self.r = np.array(rows, float).reshape(-1, 4); self.s = reach; self.mid = np.median(self.r[:, 2:], 0) if len(self.r) else np.zeros(2)
    def at(self, p):
        if not len(self.r): return np.zeros(2)
        w = np.exp(-((self.r[:, 0] - p[0]) ** 2 + (self.r[:, 1] - p[1]) ** 2) / (2 * self.s**2)); return ((self.r[:, 2:] * w[:, None]).sum(0) + self.mid * .05) / (w.sum() + .05)
    def pts(self, ps): return [(float(x + d[0]), float(y + d[1])) for x, y in ps for d in [self.at((x, y))]]
    def poly(self, P):
        if not len(self.r) or P.is_empty: return P
        if P.geom_type != "Polygon": return P.__class__([self.poly(g) for g in P.geoms])
        return Polygon(self.pts(P.exterior.coords), [self.pts(r.coords) for r in P.interiors])


def shifts(parts):
    """parts is {sheet: [part]}. Returns {sheet: Shift}, all of them bringing outlines onto the 1914 sheet."""
    def mains(y):
        d = defaultdict(list)
        for p in parts[y]:
            if p["kind"] == "main": d[p["place"]].append(p["P"])
        return {k: v[0] for k, v in d.items() if len(v) == 1}
    out = {1914: Shift()}; at = {1914: mains(1914)}
    for s, t in CHAIN:
        if s not in parts: continue
        while t not in at: t = next((b for a, b in CHAIN if a == t), 1914)
        A, B, rows = at[t], mains(s), []
        for k in A.keys() & B.keys():
            a, b = A[k], B[k]; dx, dy = a.centroid.x - b.centroid.x, a.centroid.y - b.centroid.y
            if .8 < a.area / b.area < 1.25 and math.hypot(dx, dy) < (9 if s < 1880 else 4): rows.append((b.centroid.x, b.centroid.y, dx, dy))
        f = Shift(rows); rows = [r for r in rows if math.hypot(*(f.at(r[:2]) - r[2:])) < (3 if s < 1880 else 1.2)]; out[s] = f = Shift(rows, 25 if s < 1880 else 12)
        at[s] = {**{k: f.poly(P) for k, P in B.items()}, **{k: A[k] for k in A.keys() & B.keys()}}
    return out


# ---- one building, several plans ---------------------------------------------------------------------------------------------------------------------

class Track:
    """One outline that kept its height, walls, roof and kind of ground floor over a run of states."""
    def __init__(self, part, state): self.place, self.block, self.kind, self.rows, self.prev, self.change, self.next = part["place"], part["block"], part["kind"], {state: part}, None, [], None; self.born = self.died = None; self.around = part.get("around", False)
    @property
    def first(self): return min(self.rows)
    @property
    def last(self): return max(self.rows)
    def best(self): return min(self.rows, key=lambda y: (RANK[y], y))
    def known(self, field, bad=("?", "", None)): return next((self.rows[y][field] for y in sorted(self.rows, key=lambda y: RANK[y]) if self.rows[y][field] not in bad), None)


def shop(p): return p["use"] in ("S", "S+D")
def wall(p): return "wood" if p["walls"] in ("wood", "shed", "?") else p["walls"]


def differences(a, b):
    """What a later plan shows changed about the same outline."""
    out = []
    if a["drawn"] and b["drawn"] and abs(a["storeys"] - b["storeys"]) > .3: out.append("raised" if b["storeys"] > a["storeys"] else "lowered")
    if a["kind"] == "main":
        if wall(a) != wall(b) and "?" not in (a["walls"], b["walls"]): out.append("walls")
        # A half storey is an attic under a gable, whatever covers it; the sheets of 1946 and 1968 often leave out the mansard symbol.
        half = any(q["storeys"] % 1 >= .4 for q in (a, b)); m, n = a["mark"] == "mansard", b["mark"] == "mansard"
        if a["mark"] and b["mark"] and (m != n and not (m and b["year"] in (1946, 1968)) if m or n else not half and (a["mark"] in FLAT) != (b["mark"] in FLAT) and {a["mark"], b["mark"]} <= PITCHED | FLAT): out.append("roof")
        if shop(a) != shop(b) and a["use"] != "other" and b["use"] != "other" and max(a["year"], b["year"]) != 1856: out.append("shop" if shop(b) else "noshop")
    return out


def overlap(a, b): i = a.intersection(b).area; return i / (a.area + b.area - i) if i else 0


def follow(parts, known, slips, cover):
    """parts is {state: [part]} on the common frame, known is {state: blocks traced}, slips the ground hidden by pasted slips on the 1893 sheet, cover {state: ground traced}."""
    tracks = []
    def blank(p, s): return max((q for q in cover if q < s and p["P"].intersection(cover[q]).area > .6 * p["P"].area), default=None)  # the last plan that shows this ground without the building
    for block in sorted({b for v in known.values() for b in v}):
        live, before = [], None
        for s in [s for s in STATES if block in known.get(s, ())]:
            cur = [p for p in parts.get(s, []) if p["block"] == block]; pairs = sorted(((overlap(t.rows[t.last]["P"], p["P"]), i, j) for i, t in enumerate(live) for j, p in enumerate(cur) if t.place == p["place"] and (t.kind == "main") == (p["kind"] == "main")), reverse=True); gone, done, nxt = set(), set(), []
            for v, i, j in pairs:
                if i in gone or j in done or v < (.35 if live[i].last < 1880 else .55 if live[i].kind == "main" else .45): continue
                t, p = live[i], cur[j]; gone.add(i); done.add(j); d = differences(t.rows[t.last], p)
                if d: n = Track(p, s); n.prev, n.change, t.next, t.died, n.born = t, d, n, (t.last, s), (t.last, s); tracks.append(t); nxt.append(n)
                else: t.rows[s] = p; nxt.append(t)
            for i, t in enumerate(live):
                if i in gone: continue
                hidden = s == 1893 and not slips.is_empty and t.rows[t.last]["P"].intersection(slips).area > .3 * t.rows[t.last]["P"].area
                if hidden: nxt.append(t)
                else: t.died = (t.last, s); tracks.append(t)
            for j, p in enumerate(cur):
                if j not in done: n = Track(p, s); n.born = (blank(p, s) if before is None else before, s); nxt.append(n)
            live, before = nxt, s
        for t in live: t.died = (t.last, None); tracks.append(t)
    return tracks


# ---- dates -------------------------------------------------------------------------------------------------------------------------------------------

def date(lo, hi, place, block, what, events):
    """When something happened between two states: a documented year if there is one ("sure": how many years later than the plans allow it may be), otherwise the middle. Returns (year, basis, sources)."""
    for e in events:
        if what in e["what"] and (e.get("place") == place or block in e.get("blocks", ()) or place in e.get("places", ())) and (lo or 0) < e["year"] <= (hi or 9999) + e.get("sure", 0): return e["year"], e["basis"], e.get("src")
    if lo is None: return 1800, "guess", None
    if hi is None: return END, "printed", None
    return (lo + hi) // 2 + 1, "guess", None


def settle_dates(tracks, events, burned):
    for t in tracks:
        lo, hi = t.born; first = t.prev is None
        t.frm = date(lo, hi, t.place, t.block, "built" if first else "changed", events)
        if lo is None and hi > 1846 and t.frm[0] == 1800 and not burned.is_empty and t.rows[t.first]["P"].intersection(burned).area > .5 * t.rows[t.first]["P"].area: t.frm = (1847, "guess", None)  # nothing here can be older than the fire of 9 June 1846
        lo, hi = t.died; t.to = date(lo, hi, t.place, t.block, "changed" if t.next else "gone", events)
    for t in tracks:
        if t.next: t.to = t.next.frm
    # A building cannot stand where another already does: what it replaced went first.
    tree = STRtree([t.poly for t in tracks])
    for i, t in enumerate(tracks):
        for j in tree.query(t.poly):
            o = tracks[j]
            if j == i or o.next is t or t.next is o or o.frm[0] >= t.frm[0] or o.to[0] <= t.frm[0] or o.last >= t.first: continue
            if o.poly.intersection(t.poly).area > .15 * min(o.poly.area, t.poly.area): o.to = (max(o.last + 1, t.frm[0]), t.frm[1], t.frm[2]) if o.to[1] == "guess" else o.to; t.frm = (max(t.frm[0], o.to[0]), t.frm[1], t.frm[2])


# ---- outlines ----------------------------------------------------------------------------------------------------------------------------------------

def outlines(tracks):
    """Give each track the outline from its best sheet, with corners moved onto the neighbours that stood beside it."""
    order = sorted(tracks, key=lambda t: (RANK[t.best()], t.first, t.place)); cells = defaultdict(list); C = 8.0
    def near(p): return [o for i in (-1, 0, 1) for j in (-1, 0, 1) for o in cells[(int(p[0] // C) + i, int(p[1] // C) + j)]]
    for t in order:
        P = t.rows[t.best()]["P"]; ring = list(P.exterior.coords)[:-1]; a, z, base = t.first, t.last, RANK[t.best()]; new = []
        for p in ring:
            best, q = .75, p
            for (u, v, o) in near(p):
                if o is t or RANK[o.best()] == base == 0 or o.last < a or o.first > z: continue
                d = math.dist(p, u)
                if d < best: best, q = d, u
            if q == p:
                best = .5
                for (u, v, o) in near(p):
                    if RANK[o.best()] == base == 0 or o.last < a or o.first > z: continue
                    L2 = (v[0] - u[0]) ** 2 + (v[1] - u[1]) ** 2
                    if L2 < .1: continue
                    k = ((p[0] - u[0]) * (v[0] - u[0]) + (p[1] - u[1]) * (v[1] - u[1])) / L2
                    if 0 < k < 1:
                        f = (u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k); d = math.dist(p, f)
                        if d < best: best, q = d, f
            if not new or math.dist(new[-1], q) > .08: new.append((round(q[0], 3), round(q[1], 3)))
        Q = Polygon(new) if len(new) > 2 else P
        t.poly = Q if Q.is_valid and Q.geom_type == "Polygon" and abs(Q.area - P.area) < .2 * P.area else P
        ring = list(t.poly.exterior.coords)[:-1]; ring = ring if t.poly.exterior.is_ccw else ring[::-1]; t.poly = Polygon(ring)
        for u, v in zip(ring, ring[1:] + ring[:1]):
            for k in {(int((u[0] + (v[0] - u[0]) * f) // C), int((u[1] + (v[1] - u[1]) * f) // C)) for f in np.linspace(0, 1, max(2, int(math.dist(u, v) / 3) + 2))}: cells[k].append((u, v, t))


def sides(tracks, open_at, lines, key):
    """Which edges face a street and which touch a neighbour. Edges on the street in the address come first. `lines` is [(names, centre line, from, to)].
    A plan is a metre or two off in places, so a wall faces the street when the first plan or the best one says so."""
    tree = STRtree([t.poly for t in tracks])
    for i, t in enumerate(tracks):
        ring = list(t.poly.exterior.coords)[:-1]; front, party, a, z = [], [], t.frm[0], t.to[0]; row = t.rows[t.best()]; streets = [open_at(y if y > 1846 else 1880) for y in {t.first, t.best()}]; mid_ = min(max((a + z) / 2, START), END - 1)
        for k, u in enumerate(ring):
            v = ring[(k + 1) % len(ring)]; L = math.dist(u, v)
            if L < .4: continue
            d = ((v[0] - u[0]) / L, (v[1] - u[1]) / L); n = (d[1], -d[0]); hit = 0
            for f in (.15, .35, .5, .65, .85):
                q = Point(u[0] + d[0] * L * f + n[0] * .35, u[1] + d[1] * L * f + n[1] * .35); hit += any(j != i and min(tracks[j].to[0], z) - max(tracks[j].frm[0], a) > .5 * (z - a) and tracks[j].poly.contains(q) for j in tree.query(q))
            if hit >= 3: party.append(k); continue
            if L <= 1.2 or t.kind == "out": continue
            c = ((u[0] + v[0]) / 2, (u[1] + v[1]) / 2); near = any(o.contains(Point(c[0] + n[0] * 1.2, c[1] + n[1] * 1.2)) for o in streets)
            # A house may also stand a step or two back from the street in its address, with its stoop on the strip between.
            if near or (t.kind == "main" and L > 3 and any(o.contains(Point(c[0] + n[0] * 3.4, c[1] + n[1] * 3.4)) for o in streets)):
                ray = LineString([(c[0] + n[0] * 1.2, c[1] + n[1] * 1.2), (c[0] + n[0] * 15, c[1] + n[1] * 15)]); hits = [(ray.project(ray.intersection(l).representative_point()), names) for names, l, f0, f1 in lines if f0 <= mid_ < f1 and ray.intersects(l)]
                here = bool(hits) and key(row["street"]) in min(hits, key=lambda h: h[0])[1]
                if near or here: front.append((here, L, k))
        t.front, t.party = [k for *_, k in sorted(front, reverse=True)], party
