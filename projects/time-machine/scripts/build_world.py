#!/usr/bin/env python3
"""Turn the traced plans, the ground survey and the evidence files into the data the website loads (web/public/data).

Reads data/plan/YEAR/*.txt (through plan_tool.py), data/plan/{streets.txt,paving.json,dates.json,looks.json,photos.json,modern.json} and data/reference/. See web/src/data/types.ts
for the output. structures.py follows each building from plan to plan, ground_plan.py draws the streets. Needs numpy, shapely, opencv."""
import hashlib, json, math, pathlib, re, sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import around_town as at
import plan_tool as pt
import ground_plan as gp
import modern_town as mt
import structures as st
ROOT = pt.ROOT; REF = ROOT / "data/reference"; OUT = ROOT / "web/public/data"
OLD = ("1846", "1856")  # printed town maps, already warped onto the 1914 sheet


def fit(src, dst, affine=True):
    """Least-squares affine map from sheet pixels (y down) to metres (y up)."""
    A = np.c_[np.asarray(src, float), np.ones(len(src))]; return np.linalg.lstsq(A, np.asarray(dst, float), rcond=None)[0].T


def transforms(_=None):
    """One 2x3 matrix per sheet, pixels to metres. The 1914 and 1925 sheets are tied to the ground by the survey, the others to 1914 by scripts/align_plans.py."""
    M = {y: np.array(v["matrix"], float).reshape(-1, 3)[:2] for y, v in json.loads((REF / "terrain/plan-transform.json").read_text()).items() if y.isdigit()}
    grid = np.array([(x, y) for x in range(200, 2700, 100) for y in range(200, 3000, 100)], float)
    for y in pt.PAGE:
        if y not in M: M[y] = fit(grid, np.c_[pt.mapping(y, "1914")(grid), np.ones(len(grid))] @ M["1914"].T)
    return {**M, **{y: M["1914"] for y in OLD}}


ROOF = {"P": "tar", "F": "felt", "x": "shingle", "o": "slate", "m": "metal", "mansard": "shingle"}
WALLS = {"?": "wood", "bricknogged": "brick", "roughcast": "stucco"}  # the brick-nogged houses of blocks 43B and 54 are coloured as brick
USES = ("D", "S", "S+D", "stable", "warehouse", "factory", "public", "shed", "church")


def parts_of(rows, M):
    out = []
    for r in rows:
        P = Polygon([tuple(M @ np.array([x, y, 1.0])) for x, y in r["pts"]])
        if not P.is_valid: P = P.buffer(0)
        if P.geom_type != "Polygon" or P.area < 1: continue
        P = P.simplify(.12); marks = [m for m in re.sub(r"[?\s]", "", r["roof"]).split(";") if m]; mark = "mansard" if "mansard" in marks else marks[0] if marks else ""; top = next((m for m in marks if m != "mansard"), "")
        mark = mark or ("x" if str(r["year"]) in ("1880", "1889") and r["walls"].strip() in ("wood", "?", "") else "")  # no letter on a wooden house of the first plans means shingles
        nums = [float(v) for v in re.findall(r"\d+(?:\.\d+)?", r["storeys"])]; shed = r["walls"] == "shed"; walls = re.split(r"[;/]", r["walls"])[0].strip()
        out.append(dict(place=r["place_id"], kind=r["part"], P=Polygon(P.exterior), poly=list(P.exterior.coords)[:-1], cover=ROOF.get(mark, "felt" if shed else "shingle"), storeys=max(nums) if nums else 1 if r["part"] != "main" else 2, drawn=bool(nums), walls=walls, mark=mark, top=top, shed=shed, use=re.split(r"[;/]", r["use"])[0].strip(),
                        street=r["street"], label=r["label"], number=r["number"], note=r["note"], block=r["block"], year=r["year"]))
    return out


def key(name):
    """'New Gower St' and 'NEW GOWER' both give 'newgower'."""
    return re.sub(r"[^a-z]", "", re.sub(r"\b(street|st)\b\.?", "", re.split(r"[/;,]", name.lower())[0]))


# Years in which people used the numbers printed on each plan. Most streets were renumbered between 1924 and 1928.
IN_USE = [(1880, 1850), (1889, 1886), (1893, 1893), (1914, 1908), (1925, 1927), (1946, 1939), (1968, 1967)]


def addresses(t):
    """[[from year, '46 New Gower Street']], from the numbers on each plan that shows the building."""
    from build_histories import SLUG, STREET, nums, slug
    out = []
    for y, frm in IN_USE:
        p = t.rows.get(y) or (t.rows.get(st.SLIPS) if y == 1893 else None)
        if not p: continue
        s = SLUG.get(key(p["street"])) or slug(p["street"].split(";")[0]); now = list(dict.fromkeys(n for v in p["number"].split(";") for n in nums(v.split("/")[0]))); now.sort(key=lambda n: int(re.match(r"\d+", n)[0]))
        if not now or not s: continue
        a = f"{' and '.join(now) if len(now) < 3 else now[0] + ' to ' + now[-1]} {STREET[s][0]}"
        if not out or out[-1][1] != a: out.append([frm, a])
    return out


def clean(t):
    p = t.rows[t.best()]; walls = t.known("walls") or "wood"; walls = WALLS.get(walls, walls); mark = t.known("mark") or ""; shed = walls == "shed" or p["use"] == "shed"; heavy = walls in ("brick", "stone")
    # What covered the roof, plan by plan: new felt over old shingles does not make another building.
    said = [(y, ROOF.get(t.rows[y]["top"] if t.rows[y]["mark"] == "mansard" and t.rows[y]["top"] in ("x", "o", "m") else t.rows[y]["mark"])) for y in sorted(t.rows)]; said = [(y, c) for y, c in said if c]; first = "slate" if heavy else "felt" if shed else "shingle"; covers = []
    for (a, c), (z, d) in zip(said, said[1:]):
        if c != d and (not covers or covers[-1][1] != d): covers.append([(a + z) // 2 + 1, d])
    return dict(kind=t.kind, poly=[[round(x, 2), round(y, 2)] for x, y in list(t.poly.exterior.coords)[:-1]], storeys=next((t.rows[y]["storeys"] for y in sorted(t.rows, key=lambda y: st.RANK[y]) if t.rows[y]["drawn"]), p["storeys"]), walls=walls,
                cover=said[0][1] if said else first, use=(lambda u: u if u in USES else "other")(t.known("use", ("?", "", "other", None)) or "other"), front=t.front, party=t.party, **({"mansard": True} if mark == "mansard" else {}), **({"covers": covers} if covers else {}), **({"unmarked": True} if not mark else {}), **({"drawn": False} if not any(r["drawn"] for r in t.rows.values()) else {}))


def records(tracks):
    """Buildings for world.json: a main outline with the extensions that lasted as long, and separate records for those that came or went on their own."""
    by = defaultdict(list); B = []
    for t in tracks: by[t.place].append(t)
    for place, ts in sorted(by.items()):
        groups = defaultdict(list); mains = [t for t in ts if t.kind == "main"]
        for t in ts: groups[t.frm[0], t.to[0], t.first, t.last].append(t)
        lead = lambda g: (0 if any(t.kind == "main" for t in g) else 1, g[0].first)
        for (f, z, first, last), g in sorted(groups.items(), key=lambda kv: lead(kv[1])):
            if z <= st.START or f >= st.END or z <= f: continue
            g.sort(key=lambda t: (t.kind != "main", -t.poly.area)); m = g[0]; root = m
            while root.prev: root = root.prev
            n = sum(b["place"] == place and b["id"].endswith(f"@{first}") for b in B); own = m.kind == "main" or not mains; shown = sorted(y for y in {y for t in g for y in t.rows})
            b = dict(id=f"{place}{'' if own else '+'}{n or ''}@{first}", place=place, block=m.block, **{"from": max(f, st.START)}, to=z, fromBasis=m.frm[1], toBasis=m.to[1], shown=shown, born=list(m.born), died=list(m.died), parts=[clean(t) for t in g])
            if root is not m: b["since"] = max(root.frm[0], 1800); b["change"] = m.change
            if f < st.START: b["since"] = b.get("since", f)
            if m.frm[2]: b["fromSrc"] = m.frm[2]
            if m.to[2]: b["toSrc"] = m.to[2]
            if (a := addresses(m)): b["address"] = a[-1][1] if len(a) == 1 else a
            if m.next: b["next"] = True
            if m.around and m.rows[first].get("standin"): b.update(around=True, standin=True)
            elif m.around: b.update(around=True, sheets={y: r["sheet"] for y, r in sorted(m.rows.items())}, **({"label": l[:60]} if (l := next((r["label"] for r in m.rows.values() if r["label"]), "")) else {}))
            B.append(b)
    return B


CITED = {"ph2717": "photo-mun-2717", "ph2714": "photo-mun-2714", **{f"p{y}": f"plan-{y}" for y in (1880, 1889, 1893, 1914, 1925, 1946, 1968)}}


def looks():
    """What photographs, plans and the laser survey show of single houses: data/reference/house-types.json, then data/plan/looks.json."""
    f = REF / "house-types.json"; seen = json.loads(f.read_text())["overrides"]["items"] if f.exists() else []; shown = {p["id"] for p in listed("photos.json")}
    return [dict(place=e["place"], years=e["years"], look=e["look"], looks=e.get("looks"), basis=e.get("basis", "photo") if e.get("basis_note", "photo") in ("photo", "") else "likely", src=[{"id": CITED.get(k) or (f"photo-mun-{k[2:]}" if f"mun-{k[2:]}" in shown else "look-" + k)} for k in e.get("refs", [])]) for e in seen if e.get("look") or e.get("looks")] + listed("looks.json")


def dress(B, entries):
    """Give buildings the looks read from photographs. An entry: {"place": id or list of ids, "years": [from, to], "look": {...}, "basis": "photo", "src": [{"id", "page"}]}; without years it holds always.
    The shape of a building cannot change within a record, so an entry counts for the records it covers well; "looks": [[year, {...}]] changes paint within one."""
    used = set()
    for b in B:
        for i, e in enumerate(entries):
            if e["id"] != b["id"] if "id" in e else b["place"] not in (e["place"] if isinstance(e["place"], list) else [e["place"]]) or b["parts"][0]["kind"] != "main": continue
            a, z = e.get("years", (0, 9999)); both = min(z, b["to"]) - max(a, b["from"])
            if both < .4 * min(b["to"] - b["from"], z - a): continue
            used.add(i); b["look"] = {**b.get("look", {}), **e.get("look", {})}; b["lookBasis"] = e.get("basis", "photo"); b["lookSrc"] = b.get("lookSrc", []) + [c for c in e.get("src", []) if c not in b.get("lookSrc", [])]
            if e.get("outline"): b["parts"][0].update(poly=e["outline"], front=e["front"], party=e.get("party", []))
            for q in e.get("parts", []): b["parts"].append(dict(kind="ext", poly=q["outline"], storeys=q["storeys"], walls=b["parts"][0]["walls"], cover="tar", use=b["parts"][0]["use"], front=[], party=[], modern=mt.shaped(Polygon(q["outline"]), q["modern"])))
            if e.get("modern"): p = b["parts"][0]; p.update(modern=mt.shaped(Polygon(p["poly"]), e["modern"]), storeys=sum(t["floors"] for t in e["modern"]["tiers"]) if not e.get("storeys") else e["storeys"])
            if e.get("looks"): b["looks"] = sorted(b.get("looks", []) + e["looks"], key=lambda v: v[0])
    for i, e in enumerate(entries):
        if i not in used: print("looks: no building for", e.get("place") or e["id"], e.get("years", ""))
    # Names read off the photographs.
    for p in listed("photos.json"):
        for s in p.get("signs", []):
            on = [b for b in B if b["place"] == s["place"] and b["from"] < s["to"] and s["from"] < b["to"] and b["parts"][0]["kind"] == "main"]
            if not on: print("signs: no building for", s["place"], s["text"])
            for b in on: b.setdefault("signs", []).append({**{k: v for k, v in s.items() if k != "place"}, "basis": "photo", "src": {"id": p["src"]}})


def pictured(p, B, reach=70):
    """Places that fill a good part of a photograph: a fan of lines is drawn from the camera across its picture and each stops at the first wall it meets."""
    if p.get("alone"): return []
    here = [(b["place"], Polygon(b["parts"][0]["poly"])) for b in B if b["from"] <= p["year"] < b["to"] and len(b["parts"][0]["poly"]) > 2 and b["parts"][0]["kind"] in ("main", "ext")]
    at = Point(p["at"]); here = [(k, g) for k, g in here if g.distance(at) < reach and not g.contains(at)]; n, met = 120, Counter()
    for i in range(n):
        a = math.radians(p["bearing"]) + math.atan(((i + .5) / n - p["centre"][0]) / p["lens"]); ray = LineString([p["at"], (p["at"][0] + reach * math.sin(a), p["at"][1] + reach * math.cos(a))])
        near = min(((ray.intersection(g).distance(at), k) for k, g in here if ray.intersects(g)), default=None)
        if near: met[near[1]] += 1
    return [k for k, v in met.most_common(6) if v >= .08 * n]


def listed(name):
    f = pt.PLAN / name; return json.loads(f.read_text()) if f.exists() else []


PAVED = ROOT / "data/plan/paving.json"  # which street had which surface and footway when, with sources


def old_streets(M):
    """The streets of streets.txt with their centre lines in metres."""
    out = gp.read_streets(pt.PLAN / "streets.txt")
    for s in out: s["m"] = (M["1914"] @ np.c_[np.asarray(s["px"], float), np.ones(len(s["px"]))].T).T if not s["metres"] else s["px"]
    return out


def ground(sheets, M, F, years, spans, now=None, A=None):
    """Street maps, footways and kerbs for each state. `A` holds the neighbouring sheets. Returns the parts of world.json that describe the ground."""
    to = lambda y, p: (M[str(y)] @ np.c_[np.asarray(p, float), np.ones(len(p))].T).T; streets = old_streets(M) + (A.streets if A else [])
    if now:  # from then on the streets are today's; a road without a name today keeps the name of the lane it follows
        old = [(s, LineString(s["m"]).buffer(5)) for s in streets if s["to"] > now["start"]]; streets = [{**s, "to": min(s["to"], now["start"])} for s in streets]
        for s in now["streets"] + now["later"]["streets"]:
            line = LineString(s["px"]); same = max(old, key=lambda o: line.intersection(o[1]).length); streets.append({**s, "m": np.array(s["px"]), "name": s["name"] or (same[0]["name"] if line.intersection(same[1]).length > .6 * line.length else "")})
    c = to(1914, [[0, 0], [2791, 0], [2791, 3286], [0, 3286]]); box = [float(v) for v in (np.floor(c.min(0)[0]) - 20, np.floor(c.min(0)[1]) - 20, np.ceil(c.max(0)[0]) + 20, np.ceil(c.max(0)[1]) + 20)]
    if A: z = A.zone.buffer(12).bounds; box = [max(-350.0, min(box[0], math.floor(z[0]))), max(-350.0, min(box[1], math.floor(z[1]))), min(350.0, max(box[2], math.ceil(z[2]))), min(350.0, max(box[3], math.ceil(z[3])))]
    R = gp.Raster(box)
    shape = lambda r: F[r["year"]].poly(Polygon(to(r["year"], r["pts"])).buffer(0)); maps, walks, best = [], [], {}
    paving = json.loads(PAVED.read_text()) if PAVED.exists() else {}; paving.update({t["id"]: paving[t["like"]] for t in streets if t.get("like") in paving})
    def foot(s): return [[1850, "concrete", s["walk"]] if s["walk"] else [1850, "none", 0]] if "walk" in s else paving.get(s["id"], {}).get("footway") or ([[1850, "earth", 2.2], [1928, "concrete", 1.8]] if s["kind"] == "street" else [[1850, "none", 0]])
    wide = lambda s: max(f[2] for f in foot(s)); drawn = defaultdict(dict)
    for y, rows in sheets.items():
        for r in rows:
            if r["kind"] == "block": drawn[r["block"]].setdefault(y, []).append(r)
    def one(y):
        start, end = spans[y]; mid = (max(start, st.START) + min(end, st.END)) / 2; N = now if y == 2000 else now["later"] if y > 2000 else None; blocks = list(N["blocks"]) if N else []; sheet = st.sheet_of(y)
        if not N: blocks += [shape(r) for g in sorted(drawn) for r in drawn[g].get(sheet, [])]
        traced = unary_union(blocks)
        near = {g: min(drawn[g], key=lambda v: (abs(v - sheet), v)) for g in drawn}
        for g in sorted(drawn, key=lambda g: (abs(near[g] - sheet), g)) if not N else ():  # a block not traced for this year keeps the outline of the nearest year, unless it had been cleared or a nearer year draws other blocks on that ground
            if sheet in drawn[g] or g in GONE and mid >= GONE[g]: continue
            more = [p for p in map(shape, drawn[g][near[g]]) if p.intersection(traced).area < .2 * p.area]; blocks += more; traced = unary_union([traced, *more])
        rows = sheets.get(sheet, []); built = [shape(r) for r in rows if r["kind"] == "building"] + (N["built"] if N else []); quay = [shape(r) for r in rows if r["kind"] == "wharf" and len(r["pts"]) > 2]
        if A and not N and (n := A.nearest(sheet)):
            blocks += [B for B in A.blocks[n].values() if B.intersection(traced).area < .2 * B.area]; built += [p["P"] for p in A.parts[n]]; quay += A.quays[n]
        zone = gp.zones(R, streets, blocks, quay, [], mid); zone = gp.town(R, zone, {**N, "streets": now["streets"] + (now["later"]["streets"] if y > 2000 else []), "foot": [i for i, s in enumerate(streets, 1) if s["id"].startswith("now-pedestrian")]}) if N else zone; return y, start, end, zone, gp.write(y, R, zone, built, OUT / "ground"), gp.footways(R, zone, streets, blocks, wide)
    with ThreadPoolExecutor(6) as ex: done = list(ex.map(one, years))
    for y, start, end, zone, f, ways in done:
        maps.append([start, f"ground/{f.name}"]); size = np.bincount(zone.ravel(), minlength=256); view = Polygon([(box[0], box[1]), (box[2], box[1]), (box[2], box[3]), (box[0], box[3])])
        thin = [f"{s['id']} {size[i] * gp.FINE**2 / L:.1f}" for i, s in enumerate(streets, 1) if s["from"] <= (start + end) / 2 < s["to"] and "walk" not in s and (L := LineString(s["m"]).intersection(view).length) > 15 and size[i] * gp.FINE**2 / L < 2]
        if thin: print(f"{y}: streets with next to no ground, metres wide:", ", ".join(thin))
        for i in range(1, len(streets) + 1):
            n = int(size[i])
            if n and (i not in best or abs(y - 1914) < abs(best[i][0] - 1914)): best[i] = (y, n, gp.outline(zone == i, R))
        for t, (ps, ks) in ways.items():
            U = unary_union(ps); lines = []
            for l in ks:
                p = l.interpolate(.5, normalized=True); q = l.interpolate(min(l.length, l.length / 2 + .1)); d = (q.x - p.x, q.y - p.y); n = math.hypot(*d) or 1; left = Point(p.x - d[1] / n * .2, p.y + d[0] / n * .2)
                lines.append([[round(x, 2), round(v, 2)] for x, v in (l.coords if U.contains(left) else list(l.coords)[::-1])])  # the walk lies to the left
            walks.append({"street": int(t), "from": start, "to": end, "polys": [[[round(x, 2), round(v, 2)] for x, v in list(p.exterior.coords)[:-1]] for p in ps], "kerbs": lines})
    out = []; frame = Polygon([(box[0], box[1]), (box[2], box[1]), (box[2], box[3]), (box[0], box[3])])
    for i, s in enumerate(streets, 1):
        m = [tuple(v) for v in s["m"]]; L = [math.dist(a, b) for a, b in zip(m, m[1:])]; ang = [math.atan2(b[1] - a[1], b[0] - a[0]) for a, b in zip(m, m[1:])]; w = sum(l * complex(math.cos(2 * a), math.sin(2 * a)) for l, a in zip(L, ang)); area = best[i][1] * gp.FINE**2 if i in best else 0; line = LineString(m)
        half = min(s["half"], max(1.2, area / max(1, line.intersection(frame).length) / 2)); p = paving.get(s["id"], {})
        out.append({"id": s["id"], "name": s["name"], **({"names": s["names"]} if s["names"] else {}), "from": s["from"], "to": s["to"], "centre": [[round(float(x), 2), round(float(v), 2)] for x, v in m], "half": round(half, 2), "angle": round(math.atan2(w.imag, w.real) / 2, 4),
                    "poly": best[i][2] if i in best else [], "surface": p.get("surface") or ([[1850, "asphalt"]] if "walk" in s else [[1850, "mud"], [1930, "macadam"], [1946, "asphalt"]] if s["kind"] == "street" else [[1850, "mud"], [1950, "asphalt"]]), "footway": foot(s), "kind": s["kind"], **({"src": p["src"]} if p.get("src") else {})})
    return dict(streets=out, walks=walks, ground=dict(box=box, maps=maps))


def snapped(job):
    """One trace file with its corners moved onto the inked lines. Kept until the file or the snapping code changes."""
    y, f = job
    if y in OLD: return [{**r, "year": int(y)} for r in pt.read(y, f.stem)]
    key = hashlib.sha1(f.read_bytes() + pathlib.Path(pt.__file__).read_bytes()).hexdigest()[:16]; keep = pt.CACHE / "snap" / f"{y}-{f.stem}-{key}.json"
    if keep.exists(): return json.loads(keep.read_text())
    rows = pt.snap(pt.read(y, f.stem), pt.layers(y)[0])
    for r in rows: r["pts"] = [[round(float(a), 2), round(float(b), 2)] for a, b in r.pop("snap", r["pts"])]; r["year"] = int(y)
    keep.parent.mkdir(parents=True, exist_ok=True)
    for old in keep.parent.glob(f"{y}-{f.stem}-*.json"): old.unlink()
    keep.write_text(json.dumps(rows, default=float)); return rows


GONE = {}  # blocks cleared in a year


def main(years=None):
    files = [(y, f) for y in (*OLD, *pt.PAGE) if not years or y in years for f in sorted((pt.PLAN / y).glob("*.txt"))]
    for y in {y for y, _ in files} - set(OLD): pt.layers(y)
    with Pool(8) as pool: feats = [r for rows in pool.map(snapped, files, chunksize=1) for r in rows]
    M = transforms(); sheets = defaultdict(list)
    for r in feats: sheets[r["year"]].append(r)
    raw = {y: parts_of([r for r in rows if r["kind"] == "building"], M[str(y)]) for y, rows in sheets.items()}; F = st.shifts(raw)
    for y, ps in raw.items():
        for p in ps: p["P"] = F[y].poly(p["P"]).buffer(0) if y != 1914 else p["P"]
        raw[y] = [p for p in ps if p["P"].geom_type == "Polygon" and p["P"].area > 1]
    slip = lambda p: bool(re.search(r"\b(patch|slip)", p["note"], re.I)) and not re.search(r"\b(not|no|under|beside|before)\b[^,;.]{0,20}\b(patch|slip)", p["note"], re.I)
    parts = {y: ps for y, ps in raw.items() if y != 1893}; slips = unary_union([])
    if 1893 in raw: parts[1893] = [p for p in raw[1893] if not slip(p)]; parts[st.SLIPS] = raw[1893]; slips = unary_union([p["P"].buffer(1) for p in raw[1893] if slip(p)])
    known = {s: {f.stem for y, f in files if int(y) == st.sheet_of(s)} for s in st.STATES if any(int(y) == st.sheet_of(s) for y, _ in files)}
    # The plan of 1856 letters "Rear part of the town" across the ground north of New Gower Street and draws no house there, though the directory of 1864 lists households all over it.
    # So it is no witness for those blocks. Their houses are first drawn one by one in 1880; they stand from the rebuilding after the fire of 1846 on, as a guess, in place of the bare outlines of 1846.
    silent = {b for b in known.get(1880, ()) if not b.endswith("*") and not any(r["kind"] == "building" and r["block"] == b for r in sheets.get(1856, []))} & (known.get(1846, set()) | known.get(1856, set())) - {"WATERFRONT"}
    for y in (1846, 1856):
        if y in known: known[y] -= silent; parts[y] = [p for p in parts.get(y, []) if p["block"] not in silent]; sheets[y] = [r for r in sheets[y] if r["block"] not in silent]
    if silent: print("no houses drawn in 1856, so those of 1880 stand from the start:", ", ".join(sorted(silent)))
    burned = unary_union([F[1846].poly(Polygon([tuple(M["1846"] @ np.array([a, b, 1.0])) for a, b in r["pts"]]).buffer(0)) for r in sheets.get(1846, []) if r["kind"] == "pile" and "burned" in r["note"]])
    if 1846 in parts: parts[1846] = [p for p in parts[1846] if "burned" not in p["note"]]  # gone before the slider begins
    dates = listed("dates.json")
    for e in dates:
        for b in e.get("blocks", ()):
            if "gone" in e["what"]: GONE[b] = e["year"]
    cover = {s: unary_union([F[st.sheet_of(s)].poly(Polygon([tuple(M[str(st.sheet_of(s))] @ np.array([a, b, 1.0])) for a, b in r["pts"]]).buffer(0)) for r in sheets[st.sheet_of(s)] if r["kind"] == "block"]) for s in known}
    hull = unary_union([p["P"] for p in parts[1914 if 1914 in parts else max(parts)]]).convex_hull; roads = old_streets(M); A = at.Around(ROOT, hull, roads, box(-345, -345, 345, 345)); dates = [*dates, *A.events]
    for y in sorted({*A.years, *A.parts}):
        if y not in st.STATES or years and str(y) not in years: continue
        parts.setdefault(y, []).extend(A.parts[y]); known.setdefault(y, set()).update(A.known[y]); cover[y] = unary_union([cover.get(y, Polygon()), A.cover.get(y, Polygon())])
    for e in listed("fixes.json"):  # what a plan leaves out or has wrong about a building, from a better source
        for y in e["plans"]:
            for p in parts.get(y, []):
                if p["place"] in e["places"] and p["kind"] == "main": p.update(e["set"])
    tracks = st.follow(parts, known, slips, cover); st.outlines(tracks); now = None
    if 1968 in known or years is None:  # what became of the town after the last plan
        frame = unary_union([t.poly for t in tracks]).envelope.buffer(20); start = mt.described(ROOT).get("streets", {}).get("from", 1975); gone, new, osm = mt.survivors(ROOT, tracks, frame)
        seen = mt.described(ROOT).get("seen", {}); late = {t for t in gone if t.place in seen.get("places", [])}
        for t in gone: t.died = (seen["year"] if t in late else t.last if t.last < 1968 and not t.around else 1968, st.END - 1 if t in late else 2000)
        now = dict(zip(("streets", "blocks"), mt.streets(ROOT, frame, start))); now.update({k: mt.described(ROOT).get(k, []) for k in ("paved", "squares", "lawns")}); made = mt.buildings(ROOT, new, osm, now["streets"])
        for b in made:  # some of these are gone again
            e = mt.described(ROOT).get("ends", {}).get(b["place"])
            if e and b["to"] == st.END and e[0] > b["from"]: b.update(to=e[0], toBasis=e[1], **({"toSrc": e[2]} if len(e) > 2 else {}))
        stood = [t.poly for t in tracks if t.last == 1968 and t not in gone]; now.update(start=start, built=[Polygon(p["poly"]) for b in made if b["from"] < mt.LATER for p in b["parts"]] + stood)
        # From the year the arena opened: its plaza, the road cut behind it, and what was built since.
        more = mt.described(ROOT).get("later", {}); S2, blocks2 = mt.streets(ROOT, frame, mt.LATER, more.get("roads", [])); now["later"] = {**now, "streets": S2, "blocks": blocks2, "built": [Polygon(p["poly"]) for b in made if b["to"] == st.END for p in b["parts"]] + stood, **{k: now[k] + more.get(k, []) for k in ("paved", "squares", "lawns")}}
    st.settle_dates(tracks, dates, burned)
    if now:  # nothing old can stand on where something new went up
        ends = mt.described(ROOT).get("ends", {})
        for t in tracks:  # the year known for one that stood after the last plan of it
            if t.place in ends and not t.next and t.to[0] > 1968 and ends[t.place][0] > t.frm[0]: t.to = tuple([*ends[t.place], None][:3]); t.died = (t.died[0], st.END - 1)
        for t, e in gone.items():
            if t.place in ends: continue
            if t in late: t.to = ((seen["year"] + st.END) // 2, "guess", None); continue  # photographed in 1984 and gone today: half way
            if not e and t.to[1] == "guess" and t.to[0] < 1985: t.to = (1985, "guess", None)
            if e and t.to[1] == "guess" and t.to[0] > e.get("from", 1985): t.to = (max(t.last + 1, e.get("from", 1985)), e.get("fromBasis", "guess"), e.get("fromSrc"))
    lines = [({key(s["name"])} | {key(n[2]) for n in s["names"] or []}, LineString([tuple(M["1914"] @ np.array([x, y, 1.0])) if not s["metres"] else (x, y) for x, y in s["px"]]), s["from"], s["to"]) for s in gp.read_streets(pt.PLAN / "streets.txt")] + [({key(s["name"])}, s["line"], s["from"], s["to"]) for s in A.streets]
    everything = unary_union([t.poly for t in tracks if not t.around]); far = unary_union([t.poly for t in tracks]).envelope.buffer(30); open_ = {}
    for s in known:
        y = st.sheet_of(s); shape = lambda r: F[y].poly(Polygon([tuple(M[str(y)] @ np.array([a, b, 1.0])) for a, b in r["pts"]]).buffer(0)); drawn = {b: unary_union([shape(r) for r in sheets[y] if r["kind"] == "block" and r["block"] == b]) for b in known[s]}
        drawn.update({b.rstrip("*"): P for b, P in A.blocks.get(s, {}).items()}); drawn.update({b: drawn[b.rstrip("*")] for b in known[s] if b.endswith("*") and b.rstrip("*") in drawn})
        near = defaultdict(list)
        for p in parts[s]: near[p["block"]].append(p["P"])
        open_[s] = far.difference(unary_union([drawn[b] if b in drawn and not drawn[b].is_empty else unary_union(v).buffer(5, join_style=2).buffer(-5, join_style=2) for b, v in near.items()]))
    st.sides(tracks, open_.__getitem__, lines, key); B = records(tracks); A.describe(B, roads); dress(B, looks()); B += made if now else []
    x0, y0, x1, y1 = everything.bounds; order = sorted(known); cut = [st.START] + [GONE.get("42", 1966) if b == 1968 else (a + b) // 2 + 1 for a, b in zip(order, order[1:])] + [st.END]
    spans = {y: (cut[i], cut[i + 1]) for i, y in enumerate(order) if cut[i + 1] > st.START}
    if now: spans[order[-1]] = (spans[order[-1]][0], now["start"]); spans[2000] = (now["start"], mt.LATER); spans[2026] = (mt.LATER, st.END); order += [2000, 2026]
    world = dict(bounds=[round(v, 1) for v in (x0 - 25, y0 - 25, x1 + 25, y1 + 25)], buildings=B, **ground(sheets, M, F, [y for y in order if y in spans and y not in (1846, st.SLIPS, 1889)], spans, now, A), edge=[[round(x, 1), round(y, 1)] for x, y in list(hull.buffer(24).simplify(1).exterior.coords)[:-1]], lines=[], areas=[], spots=[], photos=[{**{k: v for k, v in p.items() if k != "signs"}, "places": p.get("places") or pictured(p, B)} for p in listed("photos.json")], series=listed("series.json"))
    OUT.mkdir(parents=True, exist_ok=True); (OUT / "world.json").write_text(json.dumps(world, separators=(",", ":")))
    print(len(tracks), "tracks,", len(B), "structures,", sum(len(b["parts"]) for b in B), "parts, bounds", world["bounds"], f"{(OUT / 'world.json').stat().st_size / 1e3:.0f} KB")
    print("changes:", dict(Counter(c for t in tracks for c in t.change).most_common())); print("standing in:", {y: sum(b["from"] <= y < b["to"] for b in B) for y in range(1850, st.END, 10)}); return world


if __name__ == "__main__": main(sys.argv[1:] or None)
