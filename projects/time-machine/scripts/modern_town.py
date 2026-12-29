"""The last state of the slider: today's roads and footprints, less what is newer than 2000. Used by build_world.py.

data/reference/terrain/osm-{roads,buildings}.geojson give lines, outlines and measured heights (OpenStreetMap contributors, ODbL; laser survey, Open Government
Licence - Canada). data/plan/modern.json says when each building went up, what it looks like and which outlines are too new:
  {"streets": {"from": year, "skip": [osm id of a road that is newer], "src": [...]}, "skip": [osm id...], "paved": [outline of open ground laid with asphalt...], "squares": [the same, with concrete...], "lawns": [the same, with grass...], "buildings": [entry...]}
  "stands": [places on the plans that the map of today leaves out though they are still there], "ends": {place on the plans: [year it went, basis, src]}
  entry: {"id", "osm": [ids] or "outline": [[x, y]...], "address", "from", "to", "fromBasis", "fromSrc", "walls", "use", "storeys", "row": houses in a terrace,
          "stair": {"across": [x, y] along a terrace whose houses step back one by one, "wide": metres of one, "face": [x, y] the way the fronts look}, "colours": looks of its houses in turn,
          "look": {...}, "modern": {...}, "parts": [{"osm" or "outline", "storeys", "modern"}], "signs": [letters painted on a wall, as in photos.json], "basis", "src"}
Today's outlines without an entry are built plainly and marked as guesses. Heights are floors times 3.4 m unless given."""
import json, math, re
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, unary_union
from shapely.strtree import STRtree
# Half the carriageway and the width of each footway by kind of road, metres.
ROADS = {"primary": (4.4, 2.0), "secondary": (5.4, 1.9), "secondary_link": (3.0, 0), "tertiary": (4.9, 2.0), "residential": (3.6, 1.6), "service": (2.7, 0), "pedestrian": (3.0, 0)}
ONEWAY = {"secondary": 3.6, "tertiary": 4.0, "residential": 3.0}
END = 2028  # as in structures.py
LATER = 2001  # the arena opened: from here on the ground is that of today's map


def features(root, name): return json.loads((root / f"data/reference/terrain/{name}.geojson").read_text())["features"]
def described(root): f = root / "data/plan/modern.json"; return json.loads(f.read_text()) if f.exists() else {}
def flat(g): return [] if g.is_empty else [g] if g.geom_type == "Polygon" else [p for p in getattr(g, "geoms", []) if p.geom_type == "Polygon"]


def streets(root, frame, start, only=None):
    """Today's roads as street entries like those of streets.txt, in metres, and the ground between them as blocks. With `only`, just the roads newer than 2000, and the blocks they leave with all the rest."""
    groups = {}; late = set(described(root).get("streets", {}).get("skip", [])) - set(only or [])
    for f in features(root, "osm-roads"):
        p = f["properties"]; kind = p.get("highway")
        if f["id"] in late or kind not in ROADS or p.get("service") == "driveway" or p.get("bridge") == "yes" or p.get("layer", "0") not in ("0", None): continue
        lines = [f["geometry"]["coordinates"]] if f["geometry"]["type"] == "LineString" else f["geometry"]["coordinates"]
        for l in lines:
            if len(l) > 1 and LineString(l).intersects(frame): groups.setdefault((p.get("name") or "", kind, p.get("oneway") == "yes"), []).append(LineString(l))
    out, taken = [], []
    for (name, kind, one), ls in sorted(groups.items(), key=lambda kv: (list(ROADS).index(kv[0][1]), kv[0])):
        m = linemerge(ls) if len(ls) > 1 else ls[0]; half, walk = ROADS[kind]; half = ONEWAY.get(kind, half) if one else half
        for i, l in enumerate([m] if m.geom_type == "LineString" else m.geoms):
            l = l.intersection(frame.buffer(12)); l = l if l.geom_type == "LineString" else max(l.geoms, key=lambda g: g.length)
            if l.length < 6: continue
            slug = re.sub(r"[^a-z]+", "-", (name or kind).lower().replace("'", "")).strip("-"); name_ = name.replace("'", "’").replace("Barters", "Barter’s")
            new = [f for f in features(root, "osm-roads") if f["id"] in (only or []) and f["geometry"]["type"] == "LineString" and LineString(f["geometry"]["coordinates"]).intersection(l.buffer(1)).length > 6]
            if only is None or new: out.append(dict(id=f"now-{slug}-{'new-' if only is not None else ''}{sum(s['id'].startswith(f'now-{slug}-') for s in out)}", name=name_, kind="street" if walk else "lane", names=[], half=(half + walk) * 1.06, metres=True, px=[list(c) for c in l.simplify(.15).coords], **{"from": start, "to": END}, walk=walk))
            taken.append(l.buffer(half + walk, cap_style=2 if kind == "service" else 1, join_style=1))
    return out, flat(frame.difference(unary_union(taken)).buffer(-.4).buffer(.4))


def halves(P, n):
    """Cut a terrace across its length into n houses."""
    r = P.minimum_rotated_rectangle; c = list(r.exterior.coords)[:4]; a, b = (c[0], c[1]) if math.dist(c[0], c[1]) > math.dist(c[1], c[2]) else (c[1], c[2]); w = (c[2][0] - c[1][0], c[2][1] - c[1][1]) if (a, b) == (c[0], c[1]) else (c[3][0] - c[2][0], c[3][1] - c[2][1]); out = []
    for i in range(n):
        p, q = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in (i / n, (i + 1) / n)]; g = P.intersection(Polygon([p, q, (q[0] + w[0], q[1] + w[1]), (p[0] + w[0], p[1] + w[1])]))
        out += [max(flat(g), key=lambda v: v.area)] if flat(g) else []
    return out


def strips(P, across, wide):
    """Cut a terrace whose houses step back one by one along its party walls, which run square to `across`."""
    L = math.hypot(*across); u = (across[0] / L, across[1] / L); v = (-u[1], u[0]); s = [x * u[0] + y * u[1] for x, y in P.exterior.coords]; lo, hi = min(s), max(s); n = max(1, round((hi - lo) / wide)); w = (hi - lo) / n
    band = lambda a, b: Polygon([(p * u[0] + q * v[0], p * u[1] + q * v[1]) for p, q in ((a, -900), (b, -900), (b, 900), (a, 900))]); cut = [flat(P.intersection(band(lo + i * w, lo + (i + 1) * w))) for i in range(n)]
    return [max(c, key=lambda g: g.area) for c in cut if c]


def inset(P, d): g = flat(P.buffer(-d, join_style=2)); return max(g, key=lambda v: v.area) if g else P


def shaped(P, m):
    """The description of a modern building with the outlines of floors that stand back or out, and of the machine room, worked out."""
    m = json.loads(json.dumps(m)); xy = lambda g: [[round(x, 2), round(y, 2)] for x, y in ring(g)]; top = P
    for t in m["tiers"]:
        if t.get("back"): t["poly"] = xy(inset(P, t["back"]))
        top = inset(P, t.get("back") or 0)
    if m.get("plant"):
        lo, hi = 0.0, 30.0
        for _ in range(18): d = (lo + hi) / 2; g = flat(top.buffer(-d, join_style=2)); lo, hi = (d, hi) if g and max(v.area for v in g) > top.area * m["plant"][1] else (lo, d)
        m["room"] = xy(inset(top, lo))
    return m


def ring(P): P = P.simplify(.15); P = Polygon(P.exterior); r = list(P.exterior.coords)[:-1]; return r if P.exterior.is_ccw else r[::-1]


def sides(P, roads, others):
    """Edges that face a road within reach, longest first, and edges against another building."""
    r = ring(P); front, party = [], []
    for i, a in enumerate(r):
        b = r[(i + 1) % len(r)]; L = math.dist(a, b)
        if L < .4: continue
        n = ((b[1] - a[1]) / L, -(b[0] - a[0]) / L); at = lambda f, d: Point(a[0] + (b[0] - a[0]) * f + n[0] * d, a[1] + (b[1] - a[1]) * f + n[1] * d)
        if sum(others.contains(at(f, .4)) for f in (.2, .5, .8)) >= 2: party.append(i); continue
        if L > 2 and roads.intersects(LineString([at(.5, .3), at(.5, 14)])): front.append((L - 1.5 * at(.5, 0).distance(roads), i))
    return [i for _, i in sorted(front, reverse=True)], party


def facing(P, way, party):
    """Edges that look the given way, the squarest first."""
    r = ring(P); L = math.hypot(*way); out = []
    for i, a in enumerate(r):
        b = r[(i + 1) % len(r)]; d = math.dist(a, b)
        if d > .9 and i not in party: c = ((b[1] - a[1]) * way[0] - (b[0] - a[0]) * way[1]) / d / L; out += [(c * min(d, 4), i)] if c > .5 else []
    return [i for _, i in sorted(out, reverse=True)]


def survivors(root, tracks, frame):
    """Which buildings of the 1968 plan still stood in 2000. Returns {track: None or the entry that replaced it} for those that went, and today's outlines that are new."""
    M = described(root); entries = M.get("buildings", []); osm = {f["id"]: (Polygon(f["geometry"]["coordinates"][0]).buffer(0), f["properties"]) for f in features(root, "osm-buildings")}; named = {i for e in entries for part in [e, *e.get("parts", [])] for i in part.get("osm", [])}; skip = set(M.get("skip", []))
    late = [t for t in tracks if t.died[1] is None and t.died[0] > 1892]; seen = set(M.get("seen", {}).get("places", [])); stood = unary_union([t.poly for t in late if t.place in seen]); tree = STRtree([t.poly for t in late]) if late else None; old, new = [], {}
    for i, (P, p) in osm.items():
        if i in skip or i in named or not P.intersects(frame): continue
        over = [late[j].poly.intersection(P).area / P.area for j in tree.query(P)] if tree else []; cover = sum(over)
        # An old shop with later rooms behind it is still the old shop.
        if cover > .5 or cover > .3 and max(over) > .3: old.append(P)
        elif P.area > 14 and stood.intersection(P).area < .2 * P.area: new[i] = (P, p)
    kept = unary_union(old); shapes = [(unary_union([osm[i][0] for part in [e, *e.get("parts", [])] for i in part.get("osm", []) if i in osm] + [Polygon(part["outline"]) for part in [e, *e.get("parts", [])] if part.get("outline")]), e) for e in entries]
    stands = set(M.get("stands", []))  # still there on the air photographs of today, though the map leaves them out
    gone = {t: next((e for P, e in shapes if P.intersection(t.poly).area > .3 * t.poly.area), None) for t in late if t.place not in stands and kept.intersection(t.poly).area < .5 * t.poly.area}
    return gone, new, osm


# What a plain later building may be made of, and its colours: a guess, but never twice the same side by side.
PLAIN = [("brick", "#7e4334"), ("render", "#c8bda2"), ("brick", "#93604a"), ("panel", "#a9a294"), ("brick", "#6b4538"), ("render", "#a8b0ac"), ("brick", "#a5805f"), ("stone", "#8f887a"), ("render", "#b78f72"), ("brick", "#8a5040")]
TRADES = ("Water Street", "Duckworth Street", "New Gower Street", "George Street", "Queen Street", "Adelaide Street")


def plain(i, P, n, h, shops):
    """A later building nobody has described: shops under punched windows on the shopping streets, bands of glass on the big ones."""
    skin, wall = PLAIN[(int(re.sub(r"\D", "", i) or 0) * 7 + round(P.centroid.x / 9)) % len(PLAIN)]; big = P.area > 900 and n > 3; up = dict(kind="ribbon", bay=1.6) if big else dict(kind="punched", bay=2.7 + .4 * (round(P.centroid.y) % 3), open=.5)
    tiers = [dict(floors=1, h=round(max(3.4, h), 2), kind="glazed", bay=2.3)] + ([dict(floors=n - 1, h=h, **up)] if n > 1 else []) if shops else [dict(floors=n, h=h, **up)]
    return dict(look=dict(wall=wall, glass="#3d474d", sash="#34322f" if big else "#d8d4c8", shopColour=("#2f3b45", "#4a2f2a", "#2f4438", "#5b5348")[round(P.centroid.x) % 4]), modern=dict(skin=skin, tiers=tiers, parapet=.6))


def buildings(root, new, osm, roads):
    """Records for world.json of what was built after the 1968 plan."""
    M = described(root); out = []; road = unary_union([LineString(s["px"]) for s in roads if s["name"]]); trade = unary_union([LineString(s["px"]) for s in roads if s["name"] in TRADES]); shape = lambda e: unary_union([osm[i][0] for i in e.get("osm", []) if i in osm]) if e.get("osm") else Polygon(e["outline"])
    entries = [dict(e) for e in M.get("buildings", [])]
    for i, (P, p) in new.items():
        top, mid = p.get("roof_top_m") or 6, p.get("roof_middle_m") or 5; lv = str(p.get("building:levels", "")); small = P.area < 190 and top < 12 or p.get("building") in ("terrace", "house"); n = int(lv) if lv.isdigit() else max(1, round((top - 1.4) / 3 if small else mid / 3.5)); where = " ".join(filter(None, [p.get("housenumber"), (p.get("street") or "").replace("'", "’")]))
        entries.append(dict(id="now-" + i.split("/")[1], osm=[i], address=", ".join(filter(None, [(p.get("name") or "").replace("'", "’"), where])) or None, storeys=n, walls="vinyl" if small else "brick", use="D" if small else "other", basis="guess", row=max(1, round(P.minimum_rotated_rectangle.length / 2 * .72 / 6)) if small and P.area > 95 else 1,
                            **({} if small else (lambda d: {**d, "modern": {**d["modern"], **({"plant": [round(top - mid, 1), .2]} if top - mid > 2.4 else {})}})(plain(i, P, n, round(max(2.8, mid / n), 2), P.distance(trade) < 11)))))
    every = unary_union([shape(e) for e in entries]) if entries else Polygon()
    for e in entries:
        P = shape(e); P = max(flat(P), key=lambda g: g.area) if flat(P) else None
        if P is None: print("modern.json: no outline for", e["id"]); continue
        stair = e.get("stair"); pieces = strips(P, stair["across"], stair["wide"]) if stair else halves(P, e["row"]) if e.get("row", 1) > 1 else [P]
        for k, Q in enumerate(pieces):
            def part(Q, d, kind="main"):
                f, w = sides(Q, road, every.difference(Q.buffer(.05))); f = facing(Q, stair["face"], w) if stair else e.get("front", f) if kind == "main" else f; return dict(kind=kind, poly=[[round(x, 2), round(y, 2)] for x, y in ring(Q)], storeys=d.get("storeys", e.get("storeys", 2)), walls=d.get("walls", e.get("walls", "concrete")), cover=d.get("cover", e.get("cover", "tar" if d.get("modern") or e.get("modern") else "asphalt")), use=e.get("use", "other"), front=f, party=w, **({"modern": shaped(Q, d["modern"])} if d.get("modern") else {}))
            parts = [part(Q, e)] + [part(max(flat(shape(q)), key=lambda g: g.area), q, "ext") for q in e.get("parts", [])]; a, z = e.get("from", 1985), e.get("to", END)
            b = dict(id=f"{e['id']}{f'-{k + 1}' if len(pieces) > 1 else ''}@{2000 if a < LATER else a}", place=f"{e.get('place', e['id'])}{f'-{k + 1}' if len(pieces) > 1 else ''}", block="now", **{"from": a}, to=z, fromBasis=e.get("fromBasis", "guess"), toBasis="printed" if z == END else e.get("toBasis", "guess"), shown=[2000], born=[1968, 2000], died=[2000, None], parts=parts, lookBasis=e.get("basis", "guess"))
            for key in ("fromSrc", "toSrc", "look", "looks", "signs"): b.update({key: e[key]} if e.get(key) else {})
            if e.get("colours"): b["look"] = {**e.get("look", {}), **e["colours"][k % len(e["colours"])]}
            if e.get("src"): b["lookSrc"] = e["src"]
            if e.get("address"): b["address"] = e["address"]
            out.append(b)
    return out
