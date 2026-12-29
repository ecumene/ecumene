#!/usr/bin/env python3
"""Lines the insurance plans draw between and round the yards, in metres, for the yards module (web/public/data/yards.json).

  build_yards.py              read data/plan/YEAR/BLOCK.txt, move every line onto its ink, write the file
  build_yards.py --draw DIR   also draw the lines over each sheet, to be checked by eye
  build_yards.py --skins      pack the few surfaces the module needs besides wood (web/public/models/yards), from web/public/textures

Five kinds of line come out:
  lot     a thin line in a yard, solid or dashed ('fence' in the trace files, and EXTRA below)
  street  the street line where no building stands on it: the outer edge of open ground
  gate    a gap between two buildings that the plan closes with a line
  bank    the top of a steep bank, drawn with hachures
  wall    a wall that is lettered as one
and the buildings where a cooper, carpenter, wheelwright or builder worked, whose stock lay in the yard.
The key of the plans does not say what a lot line was on the ground, so the website calls the fence on it likely, not printed.
The 1893 and 1946 traces were carried over from 1914 and 1925: a line is kept for those years only where the sheet has ink under it.
Lines are moved with the houses round them, as build_world.py moves the houses of one sheet onto those of 1914. The map of 1846 is left out: it is
good to about 2 m, shows few yards, and most of what it shows burned that June.
Needs numpy, opencv and shapely; run scripts/plan_tool.py first if the plans have never been read."""
import json, pathlib, re, sys
from collections import defaultdict
import cv2, numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_world, plan_tool as pt, structures

OUT = pt.ROOT / "web/public/data/yards.json"
TEXTURES, SKINS = pt.ROOT / "web/public/textures", pt.ROOT / "web/public/models/yards"
# Surfaces one above the other in the packed pictures, each 512 px for 2 m: name, texture set, corner of the piece taken (metres).
LAYERS = [("stone", "stone-rubble", 0, 0), ("concrete", "concrete-old", 0, 0), ("earth", "yard-earth", 1.7, .2), ("gravel", "macadam", .1, 1.9), ("asphalt", "asphalt-old", .1, 1.0), ("cinders", "macadam", 1.6, 1.7)]
YEARS = ["1880", "1889", "1893", "1914", "1925", "1946", "1968"]
BLOCKS = ["41", "42", "43A", "43B", "44", "45", "46", "47", "48", "49", "50", "51", "51A", "52", "52A", "WICKFORD", "LIVINGSTONE"]
CARRIED = {"1893", "1946"}
# Lines the traces leave out, read from the sheets for this file: year, block, dashed or solid, what it is, sheet pixels.
EXTRA = [
    ("1893", "42", "dashed", "between the yards of Finn's Lane and those of Simms Street", "596,593 893,565"),
    ("1893", "42", "dashed", "between the yards of 8 and 2 Finn's Lane", "802,524 802,572"),
    ("1893", "42", "dashed", "east of 8 Finn's Lane", "702,453 709,527"),
    ("1893", "42", "dashed", "yard line behind the stable between Simms Street and Lion Square", "534,796 575,790"),
    ("1914", "44", "solid", "south side of the court between 32 to 22 and 20 Dammerill's Lane", "1700,619 1955,602"),
    ("1914", "44", "solid", "end of the court in front of 22 Dammerill's Lane", "1955,574 1955,602"),
    ("1946", "42", "solid", "limit of the lots of 12 and 10 Finn Street, whose houses are gone", "374,517 396,639 485,628"),
    ("1946", "42", "solid", "north side of Simm Street, where 22 to 16 are gone", "372,790 535,765"),
]

# Carried lines that landed on other ink, seen on the drawings: year, block, a point the line passes. The second one had found the compass.
WRONG = [("1893", "41", (290, 750)), ("1893", "44", (1935, 284))]


# Lot lines of the plan where a photograph shows open ground without a fence: year, block, a point the line passes, the photograph.
OPEN = [("1946", "42", (455, 777), "ich_avalon/10279, taken from here in the 1940s")]


# Trades whose stock lay about in the yard: what the plans print, as it is written in the trace files.
WORKS = {"cooper": r"\bcooper", "carpenter": r"\bcarp\b|\bcarpenter", "box": r"\bboxwood|\bbox factory", "wheels": r"\bwheelwright|\bcarriage", "contractor": r"\bcontractor", "smith": r"\bb\.? ?sm\b|\bblacksmith"}


# Notes of the traces that place a line on a street, not between yards.
ON_STREET = re.compile(r"street line|street wall|\bon [A-Z]\w+('s)? \w* ?(St|Lane|Square|Hill)\b|front line|front of the yard|side of [A-Z]\w+('s)? (St|Lane|Hill)\b")


def pts(s): return [np.array([float(v) for v in p.split(",")]) for p in s.split()]


def fit(ink, line, reach):
    """Move a polyline onto the ink. Returns it with the share of its length that has ink under it."""
    seg = [pt.edge_fit(ink, a, b, reach) for a, b in zip(line, line[1:])]
    if not seg: return line, 0.0
    out = [seg[0][0]] + [pt.meet(*seg[i][:2], *seg[i + 1][:2], line[i + 1]) for i in range(len(seg) - 1)] + [seg[-1][1]]
    long = [np.linalg.norm(b - a) for a, b in zip(line, line[1:])]
    return out, sum(s[2] * l for s, l in zip(seg, long)) / (sum(long) or 1)


def dashed(ink, line):
    """True when the ink along a line comes and goes."""
    L = LineString(line); n = max(8, int(L.length)); p = np.array([L.interpolate(i / (n - 1), normalized=True).coords[0] for i in range(n)], np.float32)
    lit = max(((cv2.remap(ink, (p[:, 0] + dx)[None], (p[:, 1] + dy)[None], cv2.INTER_LINEAR)[0] > 18).mean() for dx in (-1, 0, 1) for dy in (-1, 0, 1)))
    return lit < .8


def street_edges(rows, ink, have):
    """Parts of the block outline with no building on them and ink under them."""
    built = unary_union([Polygon(r["snap"]).buffer(3.5) for r in rows if r["kind"] == "building" and len(r["snap"]) > 2]); known = unary_union([LineString(h).buffer(4) for h in have]) if have else Polygon()
    for r in rows:
        if r["kind"] != "block": continue
        ring = r["pts"] + r["pts"][:1]
        for a, b in zip(ring, ring[1:]):
            if a == b: continue
            open_ = LineString([a, b]).difference(built).difference(known)
            for g in getattr(open_, "geoms", [open_]):
                if g.length < 14: continue
                line, on = fit(ink, [np.array(g.coords[0]), np.array(g.coords[-1])], 5)
                if on > .55: yield line


def tidy(note):
    note = re.sub(r"^(solid|dashed)\s*(line|lot line|yard line|front line|back limit|north limit)?\s*[:,]?\s*", lambda m: "" if (m[2] or "line") == "line" else m[2] + " ", note).strip()
    return re.sub(r"\s*\(?arb(itrary)?\s*\d+\)?", " a shed", re.sub(r"about \d+ px( long)?", "a little", note)).strip(" ,;")


def piece(name, which, x, y, size, px=512):
    """A 2 m square of a texture. One cut from a larger repeat has its edges blended so that it repeats too."""
    im = cv2.imread(str(TEXTURES / name / f"{which}.webp")).astype(np.float32); k = im.shape[0] / size; n = round(2 * k); lap = 0 if n == im.shape[0] else n // 8
    im = np.roll(im, (-round(y * k), -round(x * k)), (0, 1))[: n + lap, : n + lap]
    for _ in range(2):
        if lap: w = np.linspace(0, 1, lap)[None, :, None]; im = np.concatenate([im[:, :lap] * w + im[:, n : n + lap] * (1 - w), im[:, lap:n]], 1)
        im = im.transpose(1, 0, 2)
    return cv2.resize(im, (px, px), interpolation=cv2.INTER_AREA)


def skins():
    info = json.loads((TEXTURES / "manifest.json").read_text()); colour, relief, credit = [], [], {}
    for name, src, x, y in LAYERS:
        size = info[src]["tile_m"][0]; c, n, a = (piece(src, w, x, y, size) for w in ("color", "normal", "arm"))
        if name == "cinders":  # Clinker from a coal fire: darker, more contrast, rusty here and there.
            g = c.mean(2, keepdims=True); rust = cv2.GaussianBlur(np.pad(np.random.default_rng(4).normal(0, 1, (512, 512)).astype(np.float32), 32, "wrap"), (0, 0), 5)[32:-32, 32:-32]; rust = np.clip(rust / rust.std() - 1.1, 0, 1)[..., None]
            c = np.clip((g - g.mean()) * 1.5 + g.mean() * .62, 8, 255) * np.array([.97, .98, 1.0]); c = c * (1 - rust * .6) + np.array([34, 52, 92]) * rust * .6
        colour.append(c); relief.append(np.dstack([a[..., 1], n[..., 1], n[..., 2]]))  # blue, green, red: roughness, normal y, normal x
        credit[name] = {"from": src, "sources": info[src]["sources"], "licence": info[src]["licence"]}
    SKINS.mkdir(parents=True, exist_ok=True)
    for f, stack, q in (("skin-color", colour, 82), ("skin-relief", relief, 86)): cv2.imwrite(str(SKINS / f"{f}.webp"), np.clip(np.vstack(stack), 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, q])
    (SKINS / "LICENSES.json").write_text(json.dumps({"skin-color.webp, skin-relief.webp": {"made_by": "scripts/build_yards.py --skins", "layers": credit}}, indent=1)); print({f.name: f.stat().st_size for f in SKINS.iterdir()})


def main():
    if "--skins" in sys.argv: return skins()
    M = build_world.transforms(); rows = {}; draw = pathlib.Path(sys.argv[2]) if sys.argv[1:2] == ["--draw"] else None
    for year in YEARS:
        for block in BLOCKS:
            if (pt.PLAN / year / f"{block}.txt").exists(): rows[year, block] = pt.snap(pt.read(year, block), pt.layers(year)[0])
    parts = defaultdict(list)
    for (year, _), rs in rows.items(): parts[int(year)] += build_world.parts_of([{**r, "pts": r["snap"], "year": int(year)} for r in rs if r["kind"] == "building" and len(r["snap"]) > 2], M[year])
    shift = structures.shifts(parts); place = lambda year, line: [[round(float(v), 2) for v in p] for p in shift[int(year)].pts([M[year] @ [*p, 1] for p in line])]
    out, works = [], []
    for year in YEARS:
        ink, _ = pt.layers(year); reach = 9 if year in CARRIED else 5; mine = []
        for block in BLOCKS:
            have = []
            for r in rows.get((year, block), []):
                if r["kind"] != "building" or len(r["snap"]) < 3: continue
                c = Polygon(r["snap"]).representative_point().coords[0]; works += [[int(year), block, w, *place(year, [c])[0]] for w, look in WORKS.items() if re.search(look, f"{r.get('label') or ''} ; {r.get('note') or ''}", re.I)]
            traced = [(r["kind"], r["note"], [np.array(p) for p in r["pts"]], year not in CARRIED) for r in rows.get((year, block), []) if r["kind"] in ("fence", "gate", "bank")]
            traced += [("fence", f"{how}: {what}", pts(p), True) for y, b, how, what, p in EXTRA if (y, b) == (year, block)]
            for kind, note, line, sure in traced:
                if kind == "bank": mine.append((block, "bank", "hachures", tidy(note), line)); continue
                line, on = fit(ink, line, reach)
                if not sure and on < .42: print(f"{year} {block}: no ink under '{note[:60]}' ({on:.0%})"); continue
                if any((y, b) == (year, block) and LineString(line).distance(Point(p)) < 14 for y, b, p in WRONG): continue
                how = "solid" if note.startswith("solid") else "dashed" if note.startswith("dashed") or dashed(ink, line) else "solid"
                have.append(line); mine.append((block, "gate" if kind == "gate" else "wall" if "CONCRETE WALL" in note else "street" if ON_STREET.search(note) else "lot", how, tidy(note), line))
            if (year, block) in rows: mine += [(block, "street", "dashed" if dashed(ink, e) else "solid", "", e) for e in street_edges(rows[year, block], ink, have)]
        mine = [m for m in mine if not any((y, b) == (year, m[0]) and LineString(m[4]).distance(Point(p)) < 16 for y, b, p, _ in OPEN)]
        out += [[int(year), b, k, h, n, place(year, line)] for b, k, h, n, line in mine]
        if draw:
            im = pt.sheet(year).copy()
            for b, k, h, n, line in mine: cv2.polylines(im, [np.round(line).astype(int)], False, {"lot": (0, 0, 255), "street": (255, 0, 200), "gate": (0, 160, 0), "bank": (255, 0, 0), "wall": (0, 140, 255)}[k], 2)
            cv2.imwrite(str(draw / f"yards-{year}.jpg"), im, [cv2.IMWRITE_JPEG_QUALITY, 85])
        print(year, {k: sum(m[1] == k for m in mine) for k in ("lot", "street", "gate", "bank", "wall")})
    about = "Made by scripts/build_yards.py from the insurance plans (sheet 7). Sheets: the plan years traced for each block. Each line: year of the plan, block, kind (lot, street, gate, bank, wall), solid or dashed on the plan, what the tracer noted, points in metres east and north of 47.5615 N, 52.7122 W. Works: year, trade printed in a building, a point inside it."
    sheets = {b: [int(y) for y in YEARS if (y, b) in rows] for b in BLOCKS}
    OUT.write_text(json.dumps({"about": about, "sheets": sheets, "lines": out, "works": works}, ensure_ascii=False, separators=(",", ":"))); print(OUT, len(out), "lines", OUT.stat().st_size, "bytes")


if __name__ == "__main__": main()
