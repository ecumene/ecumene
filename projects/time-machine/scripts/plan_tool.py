#!/usr/bin/env python3
"""Trace buildings from sheet 7 of the insurance plans (1880, 1889, 1893 as revised to 1902, 1914, 1925, 1946, 1968). All coordinates are sheet pixels at 200 dpi (x right, y down; 1 px = 0.116 m).

  plan_tool.py view  YEAR x0 y0 x1 y1 OUT.png [--zoom N] [--traces BLOCK,BLOCK]   crop with a pixel ruler, optionally with the snapped traces drawn on it
  plan_tool.py check YEAR BLOCK OUT.png       snap data/plan/YEAR/BLOCK.txt to the inked walls, report problems, draw the result
  plan_tool.py carry FROM TO BLOCK            start BLOCK of year TO from the traces of year FROM: moves them, keeps what still fits, marks the rest CHECK
  plan_tool.py export                         snap every block and write data/plan/buildings.json

Trace files hold one feature per line, '#' starts a comment. Footprints have 11 fields:
  place_id | part | number | storeys | walls | roof | street | use | label | note | x,y x,y x,y ...
    place_id  block-street-number, the same in both years for the same building, e.g. 41-newgower-48
    part      main, ext (attached back extension or porch) or out (detached outbuilding). Several lines may share a place_id
    number    street number(s) printed beside it now, ';' between; struck-out older numbers after '/', e.g. 48/46
    storeys   as printed: 1, 1.5, 2, 2.5, 3 ... ; '2;3' when parts of one outline differ; ? if none is printed
    walls     wood, shed (grey), brick, stone, concrete, brickveneer, brickfront, ironclad ...
    roof      printed mark: P (composition), x (shingle), o (slate), m (metal), mansard, F (felt); ? if none is printed
    street    the street its front faces;  use: D dwelling, S store, S+D, stable, warehouse, factory, public, shed, other
    label     every word printed inside, as printed
Other features: 'block | id | polygon' (street line of the block), 'fence | note | polyline', 'bank | note | polyline' (hachures, top of slope),
  'hydrant | note | x,y', 'alarm | note | x,y', 'wharf | number | polygon', 'stairs | note | polygon', 'pile | what | polygon', 'gate | note | polyline'
Needs numpy, opencv, shapely, pdftoppm."""
import json, math, pathlib, subprocess, sys
import cv2, numpy as np
from shapely.geometry import Polygon
ROOT = pathlib.Path(__file__).resolve().parent.parent; PLAN = ROOT / "data/plan"; CACHE = ROOT / "sources/plans/cache"
PAGE = {"1880": 8, "1889": 7, "1893": 7, "1914": 8, "1925": 10, "1946": 9, "1968": 22}  # PDF page of sheet 7; the 1889 page is lying on its side
# The 1968 sheet is drawn at 100 feet to the inch. It is enlarged here onto the 1914 sheet, from 36 corners of buildings that stand on both (0.4 m apart on average).
TO_1914 = np.array([[1.32575, -.05848, -198.73996], [.05251, 1.36485, -224.43362]])


def sheet(y):
    f = CACHE / f"{y}.png"
    if not f.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        subprocess.run(["pdftoppm", "-r", "200", "-f", str(PAGE[y]), "-l", str(PAGE[y]), "-singlefile", "-png", ROOT / f"sources/plans/{'1967-1969/1967-1969' if y == '1968' else y + '/' + y}.pdf", f.with_suffix("")], check=True)
        if y == "1889": cv2.imwrite(str(f), cv2.rotate(cv2.imread(str(f)), cv2.ROTATE_90_COUNTERCLOCKWISE))
        if y == "1968": cv2.imwrite(str(f), cv2.warpAffine(cv2.imread(str(f)), TO_1914, (2791, 3340), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE))
    return cv2.imread(str(f))


def paper(lab, step=8):
    """Smooth estimate of bare-paper colour (4th-order fit to the lighter, less saturated pixels)."""
    h, w = lab.shape[:2]; s = cv2.resize(lab, (w // step, h // step), interpolation=cv2.INTER_AREA).astype(np.float32)
    yy, xx = np.mgrid[0:s.shape[0], 0:s.shape[1]]; X, Y = xx / s.shape[1] * 2 - 1, yy / s.shape[0] * 2 - 1
    B = np.stack([X**i * Y**j for i in range(5) for j in range(5 - i)], -1).reshape(-1, 15).astype(np.float64); S = s.reshape(-1, 3).astype(np.float64)
    keep = np.ones(len(S), bool)
    for _ in range(12):
        R = S - B @ np.linalg.lstsq(B[keep], S[keep], rcond=None)[0]
        keep = (R[:, 0] > -6) & (R[:, 2] < 4) & (abs(R[:, 1]) < 5) & (R[:, 2] > -10)
    return cv2.resize((S - R).reshape(s.shape).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)


def layers(y):
    """ink darkness (float) and material class (0 paper, 1 wood, 2 brick, 3 stone or concrete, 4 grey wood)."""
    f = CACHE / f"{y}.npz"
    if f.exists(): z = np.load(f); return z["ink"].astype(np.float32), z["cls"]
    im = sheet(y); g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    ink = np.clip(cv2.medianBlur(g, 31).astype(np.float32) - g, 0, 90)
    lab = cv2.cvtColor(cv2.bilateralFilter(im, 7, 30, 7), cv2.COLOR_BGR2LAB).astype(np.float32); D = lab - paper(lab)
    w = (1 - cv2.dilate((ink > 38).astype(np.uint8), np.ones((3, 3), np.uint8))).astype(np.float32)
    L, A, B = (cv2.blur(D[..., i] * w, (9, 9)) / np.maximum(cv2.blur(w, (9, 9)), .02) for i in range(3))
    cls = np.zeros(g.shape, np.uint8); cls[(B > 5.5) & (A < 8) & (A > -6)] = 1; cls[A >= 7] = 2; cls[(A < -4.5) & (B < 4)] = 3
    cls[(cls == 0) & (L < -9) & (B < 5.5) & (B > -14) & (A > -5) & (A < 5)] = 4
    np.savez_compressed(f, ink=ink.astype(np.uint8), cls=cls); return ink, cls


KINDS = ("block", "fence", "bank", "hydrant", "alarm", "wharf", "stairs", "pile", "gate")


def read(y, block):
    rows = []
    for ln, line in enumerate((PLAN / y / f"{block}.txt").read_text().splitlines(), 1):
        if not line.strip() or line.lstrip()[0] == "#": continue
        f = [x.strip() for x in line.split("|")]
        try: pts = [tuple(float(v) for v in p.split(",")) for p in f[-1].split()]; assert all(len(p) == 2 for p in pts)
        except Exception: sys.exit(f"{y}/{block}.txt:{ln}: cannot read the coordinates")
        if f[0] in KINDS:
            if len(f) != 3: sys.exit(f"{y}/{block}.txt:{ln}: '{f[0]}' needs 3 fields")
            rows.append(dict(kind=f[0], note=f[1], pts=pts, line=ln, block=block)); continue
        if len(f) != 11: sys.exit(f"{y}/{block}.txt:{ln}: expected 11 fields, found {len(f)}")
        if f[1] not in ("main", "ext", "out"): sys.exit(f"{y}/{block}.txt:{ln}: part must be main, ext or out")
        if len(pts) < 3 or not Polygon(pts).is_valid: sys.exit(f"{y}/{block}.txt:{ln}: the outline crosses itself or has under 3 corners")
        rows.append(dict(zip(("place_id", "part", "number", "storeys", "walls", "roof", "street", "use", "label", "note"), f[:10]), kind="building", pts=pts, line=ln, block=block))
    return rows


def edge_fit(ink, a, b, reach):
    """Move an edge sideways (each end on its own) to the darkest line within reach. Returns the new ends and how much of the edge lies on ink."""
    a, b = np.array(a, float), np.array(b, float); d = b - a; n = np.linalg.norm(d)
    if n < 4: return a, b, 1.0
    u = d / n; v = np.array([-u[1], u[0]]); reach = min(reach, max(2, n * .35)); t = np.linspace(.06, .94, max(8, int(n * 1.5)))[:, None]
    off = np.arange(-reach, reach + .1, .5); best = (-1, a, b)
    base = a + d * t
    prof = np.stack([cv2.remap(ink, (base[:, 0] + v[0] * o).astype(np.float32)[None], (base[:, 1] + v[1] * o).astype(np.float32)[None], cv2.INTER_LINEAR)[0] for o in off])  # offset x sample
    prof = np.minimum(prof, 55); k = len(off); T = t[:, 0]; idx = np.arange(len(T))
    for i, oa in enumerate(off):
        for j, ob in enumerate(off):
            if abs(oa - ob) > max(3, n * .12): continue
            o = ((oa + (ob - oa) * T) + reach) / .5; lo = np.clip(o.astype(int), 0, k - 2); fr = o - lo
            s = (prof[lo, idx] * (1 - fr) + prof[lo + 1, idx] * fr); sc = s.mean() - .35 * (abs(oa) + abs(ob))
            if sc > best[0]: best = (sc, a + v * oa, b + v * ob, float((s > 20).mean()))
    return best[1], best[2], best[3] if len(best) > 3 else 0.0


def meet(p, q, r, s, old):
    """Where line pq meets line rs; falls back to the midpoint of the loose ends when they are nearly parallel."""
    d1, d2 = q - p, s - r; den = d1[0] * d2[1] - d1[1] * d2[0]
    if abs(den) < .17 * np.linalg.norm(d1) * np.linalg.norm(d2): return (q + r) / 2
    t = ((r[0] - p[0]) * d2[1] - (r[1] - p[1]) * d2[0]) / den; x = p + d1 * t
    return x if np.linalg.norm(x - old) < 11 else (q + r) / 2


def snap(rows, ink, reach=6):
    B = [r for r in rows if r["kind"] == "building"]
    for r in B:
        P = [np.array(p) for p in r["pts"]]; E = [edge_fit(ink, P[i], P[(i + 1) % len(P)], reach) for i in range(len(P))]
        r["snap"] = [meet(E[i - 1][0], E[i - 1][1], E[i][0], E[i][1], P[i]) for i in range(len(P))]; r["support"] = [e[2] for e in E]
    V = [(r, i) for r in B for i in range(len(r["snap"]))]; X = np.array([r["snap"][i] for r, i in V]) if V else np.zeros((0, 2)); done = np.zeros(len(V), bool)
    for k in range(len(V)):  # shared corners
        if done[k]: continue
        g = np.where((np.linalg.norm(X - X[k], axis=1) < 3.2) & ~done)[0]; m = X[g].mean(0); done[g] = True
        for j in g: V[j][0]["snap"][V[j][1]] = m
    for r in B:                 # corners that touch a neighbour's wall
        for i, p in enumerate(r["snap"]):
            for q in B:
                if q is r: continue
                for a, b in zip(q["snap"], q["snap"][1:] + q["snap"][:1]):
                    d = b - a; L = d @ d
                    if L < 9: continue
                    t = (p - a) @ d / L
                    if .02 < t < .98 and 0 < np.linalg.norm(a + d * t - p) < 2.6: r["snap"][i] = p = a + d * t
    for r in B: r["snap"] = [(round(float(x), 2), round(float(y), 2)) for x, y in r["snap"]]
    return rows


def ruler(im, x0, y0, z):
    h, w = im.shape[:2]; m = 34; o = np.full((h + m, w + m, 3), 255, np.uint8); o[m:, m:] = im
    for ax, n, s in ((0, w, x0), (1, h, y0)):
        for v in range(math.ceil(s / 10) * 10, int(s + n / z) + 1, 10):
            p = int((v - s) * z) + m; big = v % 50 == 0
            a, b = ((p, m - (12 if big else 5)), (p, m)) if ax == 0 else ((m - (12 if big else 5), p), (m, p)); cv2.line(o, a, b, (0, 0, 0), 1)
            if big:
                cv2.putText(o, str(v), (p - 14, 14) if ax == 0 else (0, p - 3), 0, .38, (0, 0, 200), 1, cv2.LINE_AA)
                cv2.line(o, (p, m) if ax == 0 else (m, p), (p, h + m) if ax == 0 else (w + m, p), (200, 120, 60), 1)
    return o


COL = {"main": (200, 40, 0), "ext": (30, 30, 220), "out": (20, 130, 20)}


def draw(im, rows, x0, y0, z, names=True):
    q = lambda pts: np.array([((x - x0) * z, (y - y0) * z) for x, y in pts]).round().astype(int)
    for r in rows:
        if r["kind"] != "building":
            p = q(r["pts"]); cv2.polylines(im, [p], r["kind"] in ("block", "wharf", "stairs", "pile"), (170, 0, 170), 1, cv2.LINE_AA) if len(p) > 1 else cv2.circle(im, tuple(int(v) for v in p[0]), 7, (170, 0, 170), 2); continue
        p = q(r.get("snap", r["pts"])); cv2.polylines(im, [p], True, COL[r["part"]], 2, cv2.LINE_AA)
        if names and r["part"] == "main":
            c = p.mean(0); t = r["place_id"].split("-", 1)[1]; cv2.putText(im, t, (int(c[0] - 4 * len(t)), int(c[1])), 0, .42, (255, 255, 255), 3, cv2.LINE_AA); cv2.putText(im, t, (int(c[0] - 4 * len(t)), int(c[1])), 0, .42, (150, 0, 0), 1, cv2.LINE_AA)
    return im


def crop(y, x0, y0, x1, y1, z): return cv2.resize(sheet(y)[y0:y1, x0:x1], None, fx=z, fy=z, interpolation=cv2.INTER_CUBIC)


def view(a):
    z = 4.0; tr = []
    if "--zoom" in a: i = a.index("--zoom"); z = float(a[i + 1]); del a[i:i + 2]
    if "--traces" in a: i = a.index("--traces"); tr = a[i + 1].split(","); del a[i:i + 2]
    y, (x0, y0, x1, y1), out = a[0], map(int, a[1:5]), a[5]
    im = crop(y, x0, y0, x1, y1, z)
    if tr: ink, _ = layers(y); im = draw(im, [r for b in tr for r in snap(read(y, b), ink)], x0, y0, z)
    cv2.imwrite(out, ruler(im, x0, y0, z)); print(out, im.shape[1], "x", im.shape[0])


def check(y, block, out):
    ink, cls = layers(y); rows = snap(read(y, block), ink); B = [r for r in rows if r["kind"] == "building"]
    if not B: sys.exit("no buildings yet")
    P = [Polygon(r["snap"]) for r in B]; bad = 0
    for r, p in zip(B, P):
        if not p.is_valid: print(f"line {r['line']} {r['place_id']}: outline crosses itself after snapping"); bad += 1
        for i, s in enumerate(r["support"]):
            a, b = r["snap"][i], r["snap"][(i + 1) % len(r["snap"])]
            if s < .5 and math.dist(a, b) > 12: print(f"line {r['line']} {r['place_id']} {r['part']}: wall {tuple(map(round, a))} to {tuple(map(round, b))} has ink under only {s:.0%} of it"); bad += 1
        m = np.zeros(cls.shape, np.uint8); cv2.fillPoly(m, [np.array(r["snap"]).round().astype(np.int32)], 1); k = np.bincount(cls[m > 0], minlength=5)
        if k[1:].sum() < .55 * k.sum(): print(f"line {r['line']} {r['place_id']} {r['part']}: only {k[1:].sum() / max(1, k.sum()):.0%} of it is coloured on the plan"); bad += 1
        want = {"wood": (1,), "shed": (4,), "brick": (2,), "stone": (3,), "concrete": (3,)}.get(r["walls"])
        if want and k[1:].sum() > 40 and int(k[1:].argmax()) + 1 not in want: print(f"line {r['line']} {r['place_id']} {r['part']}: you wrote '{r['walls']}' but the colour looks like {['wood', 'brick', 'stone or concrete', 'shed (grey)'][int(k[1:].argmax())]}"); bad += 1
    for i in range(len(P)):
        for j in range(i):
            if P[i].is_valid and P[j].is_valid and (o := P[i].intersection(P[j]).area) > 14: print(f"lines {B[j]['line']} and {B[i]['line']}: {B[j]['place_id']} and {B[i]['place_id']} overlap by {o:.0f} px"); bad += 1
    blk = [r["pts"] for r in rows if r["kind"] == "block"]; m = np.zeros(cls.shape, np.uint8); xs = np.array([p for r in B for p in r["snap"]])
    if blk: [cv2.fillPoly(m, [np.array(b).round().astype(np.int32)], 1) for b in blk]
    else: x0, y0 = xs.min(0).astype(int) - 12; x1, y1 = xs.max(0).astype(int) + 12; m[max(0, y0):y1, max(0, x0):x1] = 1; print("no 'block' outline yet: checking the bounding box instead")
    cov = np.zeros(cls.shape, np.uint8); [cv2.fillPoly(cov, [np.array(r["snap"]).round().astype(np.int32)], 1) for r in B]
    col = ((cls > 0) & (m > 0)).astype(np.uint8); left = cv2.morphologyEx(col & (1 - cv2.dilate(cov, np.ones((5, 5), np.uint8))), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, _, st, _ = cv2.connectedComponentsWithStats(left)
    for s in sorted(st[1:], key=lambda s: -s[4]):
        if s[4] >= 70: print(f"coloured area not traced: x {s[0]}-{s[0] + s[2]}, y {s[1]}-{s[1] + s[3]} ({s[4]} px)"); bad += 1
    print(f"{y} block {block}: {sum(r['part'] == 'main' for r in B)} buildings, {len(B)} outlines, {(col & cov).sum() / max(1, col.sum()):.1%} of coloured area traced, {bad} things to look at")
    ys = np.where(m)[0], np.where(m)[1]; x0, x1, y0, y1 = max(0, ys[1].min() - 25), ys[1].max() + 25, max(0, ys[0].min() - 25), ys[0].max() + 25
    z = min(4, 2300 / (x1 - x0), 1700 / (y1 - y0)); cv2.imwrite(out, ruler(draw(crop(y, x0, y0, x1, y1, z), rows, x0, y0, z), x0, y0, z)); print("drawn:", out)


def terms(p):
    x, y = (p[:, 0] - 1400) / 1400, (p[:, 1] - 1650) / 1650; return np.stack([np.ones_like(x), x, y, x * x, x * y, y * y, x**3, x * x * y, x * y * y, y**3], 1)


def mapping(a, b):
    """Sheet pixels of year a to sheet pixels of year b, through the years in between."""
    K = json.loads((PLAN / "align.json").read_text()); todo = [[a]]
    while todo:
        p = todo.pop(0)
        if p[-1] == b: break
        todo += [p + [k.split(">")[1]] for k in K if k.split(">")[0] == p[-1] and k.split(">")[1] not in p]
    def go(q):
        q = np.array(q, float).reshape(-1, 2)
        for u, v in zip(p, p[1:]): q = terms(q) @ np.array(K[f"{u}>{v}"])
        return q
    return go


def carry(a, b, block):
    f = PLAN / b / f"{block}.txt"
    if f.exists(): sys.exit(f"{f} exists already; delete it first if you want to start again")
    go = mapping(a, b); ink, cls = layers(b); soft = cv2.GaussianBlur(np.minimum(ink, 55), (0, 0), 1.2); rows = snap(read(a, block), layers(a)[0]); B = [r for r in rows if r["kind"] == "building"]
    for r in rows: r["pts"] = [tuple(p) for p in go(r.get("snap", r["pts"]))]
    # Slide the whole block, then each building, to where its walls lie on the most ink.
    def lines(rs): return np.concatenate([np.linspace(p, q, max(4, int(math.dist(p, q) / 2)), endpoint=False) for r in rs for p, q in zip(r["pts"], r["pts"][1:] + r["pts"][:1])])
    def best(rs, reach, step):
        L = lines(rs); s = lambda dx, dy: float(cv2.remap(soft, (L[:, 0] + dx).astype(np.float32)[None], (L[:, 1] + dy).astype(np.float32)[None], cv2.INTER_LINEAR).mean()) - .12 * math.hypot(dx, dy)
        g = np.arange(-reach, reach + .1, step); return max(((s(dx, dy), dx, dy) for dx in g for dy in g))
    _, dx, dy = best(B, 10, 1)
    for r in rows: r["pts"] = [(x + dx, y + dy) for x, y in r["pts"]]
    for r in B: _, ex, ey = best([r], 4, 1); r["pts"] = [(x + ex, y + ey) for x, y in r["pts"]]
    keep = [list(r["pts"]) for r in B]; snap(rows, ink); kinds = ["", "wood", "brick", "stone", "shed"]; n = 0
    out = [f"# Sheet 7, {b}, block {block}. Carried over from {a} by plan_tool.py carry. Every line needs a look: 'same' fits the ink here, 'CHECK' does not."]
    for r, was in zip(B, keep):
        broke = not Polygon(r["snap"]).is_valid
        if broke: r["snap"] = was
        m = np.zeros(cls.shape, np.uint8); cv2.fillPoly(m, [np.array(r["snap"]).round().astype(np.int32)], 1); k = np.bincount(cls[m > 0], minlength=5)[1:]; look = kinds[int(k.argmax()) + 1] if k.sum() > .4 * m.sum() else "no colour"
        fit = np.average(r["support"], weights=[math.dist(p, q) + .1 for p, q in zip(r["snap"], r["snap"][1:] + r["snap"][:1])]); bad = []
        if fit < .72: bad.append(f"walls on ink {fit:.0%}")
        if look != {"concrete": "stone"}.get(r["walls"], r["walls"]) and r["walls"] in ("wood", "shed", "brick", "stone", "concrete"): bad.append(f"colour looks like {look}")
        if broke or max(math.dist(p, q) for p, q in zip(was, r["snap"])) > 7: bad.append("corners moved")
        if (p := Polygon(r["snap"])).is_valid and abs(p.area / Polygon(was).area - 1) > .25: bad.append("size changed")
        n += bool(bad); note = ("CHECK " + ", ".join(bad)) if bad else "same"
        out.append(" | ".join([r[c] for c in ("place_id", "part", "number", "storeys", "walls", "roof", "street", "use", "label")] + [note, " ".join(f"{x:.1f},{y:.1f}" for x, y in r["snap"])]))
    out += [f"{r['kind']} | {r['note']} | " + " ".join(f"{x:.1f},{y:.1f}" for x, y in r["pts"]) for r in rows if r["kind"] != "building"]
    f.parent.mkdir(parents=True, exist_ok=True); f.write_text("\n".join(out) + "\n"); print(f"{f}: {len(B)} outlines carried, block moved {dx:+.0f},{dy:+.0f} px, {len(B) - n} fit as they are, {n} marked CHECK")


def export():
    out = []
    for y in PAGE:
        if not list((PLAN / y).glob("*.txt")): continue
        ink, _ = layers(y)
        for f in sorted((PLAN / y).glob("*.txt")):
            for r in snap(read(y, f.stem), ink):
                r.pop("line"); r["year"] = int(y); r["pts"] = r.pop("snap", r["pts"]); s = r.pop("support", None); r["ink_support"] = round(min(s), 2) if s else None; out.append(r)
    (PLAN / "buildings.json").write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in out) + "\n]\n"); print("wrote", len(out), "features")


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["view"] and len(a) >= 7: view(a[1:])
    elif a[:1] == ["check"] and len(a) == 4: check(*a[1:])
    elif a[:1] == ["carry"] and len(a) == 4: carry(*a[1:])
    elif a == ["export"]: export()
    else: print(__doc__)
