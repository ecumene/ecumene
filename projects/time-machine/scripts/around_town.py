"""The streets just past the edge of sheet 7, so that nobody looks into a void. Used by build_world.py.

data/plan/around/YEAR/SHEET.json, made by around_plan.py, outlines the neighbouring sheets of the insurance plans of 1880, 1914 and 1946. This takes the buildings within NEAR metres of
sheet 7, and along the main streets as far as LONG metres, and gives them the same form as the ones traced by hand. They were outlined by machine and checked by eye, and no house
histories were gathered for them, so world.json marks them "around"."""
import json, re
from collections import defaultdict
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree
NEAR, LONG = 40, 90
# The corner of McBride's Hill closes the view along Water Street: two banks and the great shops beyond them.
CORNER = Polygon([(255, 120), (345, 120), (345, 246), (317, 246), (286, 221), (255, 213)])
MAIN = re.compile(r"^(new gower|water|duckworth|gower|queen'?s road|george|livingstone|lime|barter'?s|carter'?s|adelaide)", re.I)
MARK = {"tar": "P", "felt": "F", "shingle": "x", "slate": "o", "metal": "m"}
WHAT = {"D": "House", "S": "Shop", "S+D": "Shop and house", "stable": "Stable", "warehouse": "Warehouse", "factory": "Factory", "public": "Public building", "shed": "Shed", "church": "Church"}
# The fire of 8 July 1892 stopped at Carter's Hill and Beck's Cove: everything east of them burned. Rebuilding filled the streets within about two years.
FIRE, REBUILT = 1892, 1894
FIRE_SRC = [{"id": "prowse-1895-fire-plan"}]
REBUILT_SRC = [{"id": "heritage-nl-fire-1892"}]


def hash_(s): return sum(ord(c) * (i + 1) for i, c in enumerate(s))


def good(poly): P = Polygon(poly).buffer(0); return P if P.geom_type == "Polygon" else max(P.geoms, key=lambda g: g.area, default=Polygon())


def burned(streets):
    """Ground east of Beck's Cove and Carter's Hill, from the centre lines on sheet 7 (metres, the one by the water first)."""
    line = [tuple(p) for p in streets[0]]; line = line if line[0][1] < line[-1][1] else line[::-1]
    for s in streets[1:]: s = [tuple(p) for p in s]; line += s if Point(line[-1]).distance(Point(s[0])) < Point(line[-1]).distance(Point(s[-1])) else s[::-1]
    top = line[-1]; return Polygon(line + [(top[0], top[1] + 2000), (top[0] + 3000, top[1] + 2000), (top[0] + 3000, line[0][1] - 400), (line[0][0], line[0][1] - 400)]).buffer(0)


class Around:
    """Parts, blocks, streets and quays of the neighbouring sheets, by plan year."""
    def __init__(self, root, hull, old_streets, limit):
        self.years = [y for y in (1880, 1914, 1946) if list((root / f"data/plan/around/{y}").glob("*.json"))]; data = {y: [json.loads(f.read_text()) for f in sorted((root / f"data/plan/around/{y}").glob("*.json"))] for y in self.years}
        self.parts, self.known, self.cover, self.blocks, self.quays = defaultdict(list), defaultdict(set), {}, defaultdict(dict), defaultdict(list); self.streets, self.events = [], []
        if not data: self.zone = hull; return
        long = [LineString(s["centre"]).buffer(s["half"] + 12) for d in data.values() for f in d for s in f["streets"] if MAIN.match(s["name"]) and len(s["centre"]) > 1]
        self.zone = unary_union([hull.buffer(NEAR), CORNER, *[g.intersection(hull.buffer(LONG)) for g in long]]).intersection(limit); by_id = {s["id"]: s["m"] for s in old_streets}
        fire = burned([by_id[i] for i in ("becks-cove", "becks-cove-hill", "carters-hill") if i in by_id]); base = [(good(b["poly"]), f"{f['sheet']}-{b['id']}") for f in data.get(1914, data[self.years[0]]) for b in f["blocks"]]
        def block_of(P):  # blocks go by their number in 1914; what burned in 1892 is a block of its own
            c = P.representative_point(); return next((n for B, n in base if B.contains(c)), None) or f"r{int(c.x // 60)}.{int(c.y // 60)}"
        first = [(good(b["poly"]), b["id"].split("-", 1)[1]) for f in data.get(1914, []) for b in f["buildings"] if b["kind"] == "main"]; tree = STRtree([P for P, _ in first]) if first else None; ashes = set()
        for y in self.years:
            self.cover[y] = unary_union([good(b["poly"]) for f in data[y] for b in f["blocks"]]); self.quays[y] = [good(w) for f in data[y] for w in f["wharves"] if len(w) > 2]
            for f in data[y]:
                for b in f["blocks"]:
                    B = good(b["poly"])
                    if B.intersects(self.zone.buffer(30)): self.blocks[y][block_of(B)] = B
                for b in f["buildings"]:
                    P = good(b["poly"]); P = Polygon(P.exterior).simplify(.12) if not P.is_empty else P
                    if P.is_empty or P.area < 2 or not P.intersects(self.zone): continue
                    block = block_of(P); place = b["id"].split("-", 1)[1] if y == 1914 else b["id"]
                    if fire.contains(P.centroid) and y < FIRE: block += "*"; ashes.add(block)
                    elif y != 1914 and tree is not None and b["kind"] == "main":
                        same = max(((first[i][0].intersection(P).area / first[i][0].union(P).area, first[i][1]) for i in tree.query(P)), default=(0, "")); place = same[1] if same[0] > .3 else place
                    self.known[y].add(block); walls = b["walls"]
                    self.parts[y].append(dict(place=place, kind=b["kind"], P=P, poly=list(P.exterior.coords)[:-1], cover=b["cover"], storeys=float(b["storeys"] or 2), drawn=bool(b.get("read")), walls=walls, mark=MARK.get(b["cover"], "x"), top="", shed=walls == "shed", use=b["use"], street="", label=b.get("label") or "", number="", note="", block=block, year=y, around=True, sheet=[f["sheet"], f.get("page")]))
        if 1880 not in self.years:
            # The neighbouring sheets of 1880 were not outlined, so what burnt in 1892 is given back as plain older houses on the plots of 1914: a guess.
            for p in [p for p in self.parts[1914] if fire.contains(p["P"].centroid)]:
                ashes.add(p["block"] + "*"); solid = p["walls"] not in ("wood", "shed", "?"); big = p["P"].area > 260
                self.parts[1880].append({**p, "block": p["block"] + "*", "walls": ("stone" if hash_(p["place"]) % 3 else "brick") if solid else p["walls"], "storeys": min(p["storeys"], 3.5 if solid else 2.5), "drawn": False, "mark": "o" if solid else p["mark"] if p["kind"] != "main" else "x", "cover": "slate" if solid else "shingle", "use": "warehouse" if big and not p["use"].startswith("S") else p["use"], "label": "", "year": 1880, "standin": True})
            self.known[1880] |= ashes
        if ashes: self.events = [dict(blocks=sorted(ashes), year=FIRE, what=["gone"], basis="printed", src=FIRE_SRC), dict(blocks=sorted(a[:-1] for a in ashes), year=REBUILT, what=["built"], basis="likely", src=REBUILT_SRC)]
        self.lanes(data, old_streets, limit)

    def lanes(self, data, old_streets, limit):
        """Street lines that run on from sheet 7. One that keeps its line from plan to plan is one street; those with a name known on sheet 7 take after it."""
        key = lambda n: re.sub(r"[^a-z]", "", re.sub(r"\b(street|st)\b", "", n.lower())); alike = {}
        for s in old_streets:
            for n in [s["name"], *[v[2] for v in s["names"] or []]]: alike.setdefault(key(n), s["id"])
        reach = self.zone.buffer(40).intersection(limit); ends = {y: ((a + y) // 2 + 1 if a else 1850, (y + z) // 2 + 1 if z else 2028) for a, y, z in zip([None, *self.years], self.years, [*self.years[1:], None])}; n = defaultdict(int)
        for y in self.years:
            for f in data[y]:
                for s in f["streets"]:
                    L = LineString(s["centre"]) if len(s["centre"]) > 1 else LineString(); L = L.intersection(reach); L = L if L.geom_type == "LineString" else max((g for g in getattr(L, "geoms", []) if g.geom_type == "LineString"), key=lambda g: g.length, default=LineString())
                    if L.length < 8: continue
                    old = next((o for o in self.streets if o["name"] == s["name"] and o["to"] == ends[y][0] and o["line"].hausdorff_distance(L) < 3), None)
                    if old: old["to"] = ends[y][1]; continue
                    k = key(s["name"]); n[k] += 1; self.streets.append(dict(id=f"a-{k}-{n[k]}", name=s["name"].replace("'", "’"), like=alike.get(k), kind="street" if s["kind"] == "street" else "lane", names=[], half=float(s["half"]), metres=True, px=[list(c) for c in L.coords], line=L, **{"from": ends[y][0], "to": ends[y][1]}))
        for s in self.streets: s["m"] = [tuple(p) for p in s["px"]]

    def describe(self, B, old_streets):
        """Say what a building is and which street it stands on, as nobody looked up its number: 'Shop on Gower Street'."""
        lines = [(s["line"], s) for s in self.streets] + [(LineString(s["m"]), s) for s in old_streets]
        for b in B:
            if not b.get("around"): continue
            P = Polygon(b["parts"][0]["poly"]); mid = max((b["from"] + min(b["to"], 2001)) / 2, 1851); by = [(L.distance(P) - s["half"], s["name"], s["half"], L) for L, s in lines if s["from"] <= mid < s["to"]]; near = min(by, key=lambda v: v[0], default=(99, "")); what = b.pop("label", "") or WHAT.get(b["parts"][0]["use"], "Building")
            if b["parts"][0]["use"].startswith("S") and near[0] < 4:
                # A corner shop belongs to the wider street, and its main front is the wall on that street.
                near = max((v for v in by if v[0] < 4), key=lambda v: v[2]); ring = b["parts"][0]["poly"]
                b["parts"][0]["front"].sort(key=lambda i: near[3].distance(LineString([ring[i], ring[(i + 1) % len(ring)]]).centroid))
            b["address"] = f"{what} {'on' if near[0] < 4 else 'behind'} {near[1]}" if near[0] < 40 else what

    def nearest(self, year): return min(self.years, key=lambda y: (abs(y - year) + (100 if (y < FIRE) != (year < FIRE) else 0), y)) if self.years else None
