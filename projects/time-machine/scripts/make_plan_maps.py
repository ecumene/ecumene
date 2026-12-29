#!/usr/bin/env python3
"""Small clean pictures of plan sheet 7 for the website's map, one per plan year, with the sums that turn metres into places on each picture.
Writes web/public/plans/YEAR.webp and data/plan/maps.json. Needs numpy, opencv and pillow; run scripts/align_plans.py and build_world.py first.
The 1946 and 1968 plans say "unauthorized reproduction prohibited", so those years, and today, are drawn afresh from world.json in the colours of the older plans and over the whole ground one can walk on."""
import json, math, pathlib, re, sys
import cv2, numpy as np
from shapely.affinity import rotate
from shapely.geometry import LineString, Polygon, box as shape_box
from shapely.ops import unary_union
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import plan_tool as pt
import build_world as bw
OUT = pt.ROOT / "web/public/plans"; W = 1200


def clean(im, year):
    """Even out the light, then turn the paper cream and the ink dark."""
    lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB).astype(np.float32); s = 1 / 16; L = cv2.resize(lab[..., 0], None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    L = cv2.GaussianBlur(cv2.dilate(cv2.medianBlur(L.astype(np.uint8), 5), np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 7); L = cv2.resize(L, (im.shape[1], im.shape[0]), interpolation=cv2.INTER_CUBIC)
    k = lab[..., 0] / np.maximum(L, 40); lab[..., 0] = np.clip((k - .32) / .66, 0, 1) * 236
    for c in (1, 2):
        m = float(np.median(lab[..., c])); lab[..., c] = 128 + (lab[..., c] - m) * 1.25 + (1 if c == 1 else 12)
    return cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)


DRAWN = {"1946": "1946", "1968": "1968", "2026": "2026"}
WASH = {"wood": "#edcf62", "shed": "#b3ae9d", "brick": "#e39a93", "brickveneer": "#e39a93", "brickfront": "#e39a93", "stone": "#93c3cd", "concrete": "#93c3cd", "ironclad": "#b3ae9d", "vinyl": "#edcf62", "asbestos": "#edcf62", "stucco": "#edcf62", "glass": "#93c3cd"}


def drawn(year, M):
    """The sheet as the site knows it in one year: outlines, materials, house numbers and street names, on the 1914 sheet's frame."""
    from PIL import Image, ImageDraw, ImageFont
    fonts = pt.ROOT / "web/node_modules"; draft = lambda size, weight=500: (lambda f: (f.set_variation_by_axes([weight]), f)[1])(ImageFont.truetype(str(fonts / "@fontsource-variable/josefin-sans/files/josefin-sans-latin-wght-normal.woff2"), size)); w = json.loads((pt.ROOT / "web/public/data/world.json").read_text()); y = int(year)
    H0, V0 = pt.sheet("1914").shape[:2]; mx, my = int(V0 * .012), int(H0 * .012); V, H = V0 - 2 * mx, H0 - 2 * my; k = 2 * W / V; I = np.linalg.inv(np.vstack([M["1914"], [0, 0, 1]])); px = lambda p: (I[0, 0] * p[0] + I[0, 1] * p[1] + I[0, 2], I[1, 0] * p[0] + I[1, 1] * p[1] + I[1, 2]); at = lambda p: ((px(p)[0] - mx) * k, (px(p)[1] - my) * k)
    # Turned like the sheet of 1914, but as wide as the ground one can walk on, with 25 m to spare.
    pad = 25 * math.hypot(I[0, 0], I[0, 1]); us, vs = zip(*map(px, w["edge"])); mx, my = min(us) - pad, min(vs) - pad; V, H = max(us) + pad - mx, max(vs) + pad - my
    im = Image.new("RGB", (round(V * k), round(H * k)), "#f4ecd2"); d = ImageDraw.Draw(im); ink = "#2a241a"
    def write(text, xy, angle, font, fill=ink):
        a = (angle + 90) % 180 - 90; box = font.getbbox(text); t = Image.new("L", (box[2] - box[0] + 8, box[3] - box[1] + 8)); ImageDraw.Draw(t).text((4 - box[0], 4 - box[1]), text, 255, font); t = t.rotate(-a, expand=True, resample=Image.BICUBIC); im.paste(Image.new("RGB", t.size, fill), (round(xy[0] - t.width / 2), round(xy[1] - t.height / 2)), t)
    if y > 2000:
        for s in w["streets"]:
            if s["from"] <= y < s["to"] and len(s["poly"]) > 2: d.polygon([at(p) for p in s["poly"]], fill="#fbf6e6", outline="#cfc5a5")
    here = [b for b in w["buildings"] if b["from"] <= y < b["to"]]
    for b in here:
        for p in sorted(b["parts"], key=lambda p: p["kind"] == "main"): q = [at(v) for v in p["poly"]]; d.polygon(q, fill=WASH.get(p["walls"], "#edcf62")); d.line(q + q[:1], fill=ink, width=3 if p["kind"] == "main" else 2, joint="curve")
    small = draft(21); page = shape_box(24, 24, im.width - 24, im.height - 24)
    for b in here:
        m = next((p for p in b["parts"] if p["kind"] == "main"), None); a = b.get("address"); a = (next((n for f, n in reversed(a) if f <= y), a[0][1]) if isinstance(a, list) else a) or ""; n = re.match(r"(\d+)", a)
        if not m or not n or not m["front"] or b["id"].count("+"): continue
        u, v = at(m["poly"][m["front"][0]]), at(m["poly"][(m["front"][0] + 1) % len(m["poly"])]); L = math.dist(u, v); c = [sum(t) / len(m["poly"]) for t in zip(*map(at, m["poly"]))]; mid = ((u[0] + v[0]) / 2, (u[1] + v[1]) / 2); r = math.dist(mid, c) or 1
        if L > 26: write(n[1], (mid[0] + (c[0] - mid[0]) / r * 17, mid[1] + (c[1] - mid[1]) / r * 17), math.degrees(math.atan2(v[1] - u[1], v[0] - u[0])), small)
    done = []; houses = unary_union([Polygon([at(v) for v in p["poly"]]).buffer(0) for b in here for p in b["parts"]])
    for s in sorted(w["streets"], key=lambda s: -s["half"]):  # each name where it fits best: inside its street, off the houses, clear of the other names
        if not s["from"] <= y < s["to"] or not s["name"] or len(s["poly"]) < 3: continue
        line = LineString([at(p) for p in s["centre"]]); road = Polygon([at(p) for p in s["poly"]]).buffer(0); name = next((n for a, z, n in s.get("names", []) if a <= y <= z), s["name"]).upper(); f = draft(46 if s["half"] > 6 else 34, 600); long, high = f.getlength(name), f.size * .8; best = None
        for t in range(int(long / 2), int(line.length - long / 2) + 1, 12):
            u, v, c = line.interpolate(t - long / 2), line.interpolate(t + long / 2), line.interpolate(t); ang = math.atan2(v.y - u.y, v.x - u.x); mid = ((u.x + v.x + 2 * c.x) / 4, (u.y + v.y + 2 * c.y) / 4); box = rotate(shape_box(mid[0] - long / 2 - 8, mid[1] - high / 2, mid[0] + long / 2 + 8, mid[1] + high / 2), ang, origin=mid, use_radians=True)
            if any(box.buffer(6).intersects(o) for _, o in done) or any(n == name and math.dist(mid, (o.centroid.x, o.centroid.y)) < 700 for n, o in done) or not page.contains(box): continue
            cost = box.intersection(houses).area * 3 + box.difference(road).area + abs(t - line.length / 2) * .5
            if best is None or cost < best[0]: best = (cost, mid, math.degrees(ang), box)
        if best and best[0] < 1.6 * long * high: write(name, best[1], best[2], f); done.append((name, best[3]))
    m = [I[0, 0] / V, I[0, 1] / V, (I[0, 2] - mx) / V, I[1, 0] / H, I[1, 1] / H, (I[1, 2] - my) / H]
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(OUT / f"{year}.webp", quality=80); return dict(year=y, image=f"plans/{year}.webp", m=[round(float(v), 7) for v in m], aspect=round(H / V, 4), drawn=True)


if __name__ == "__main__":
    M = bw.transforms([]); OUT.mkdir(parents=True, exist_ok=True); keep = {e["year"]: e for e in json.loads((pt.PLAN / "maps.json").read_text())} if (pt.PLAN / "maps.json").exists() else {}; out = []
    for y in sys.argv[1:] or [*(y for y in pt.PAGE if y not in DRAWN), *DRAWN]:
        if y in DRAWN: out.append(drawn(y, M)); print(y, "drawn", (OUT / f"{y}.webp").stat().st_size // 1000, "KB"); continue
        im = clean(pt.sheet(y), y); h, w = im.shape[:2]; mx, my = int(w * .012), int(h * .012); im = im[my:h - my, mx:w - mx]; H, V = im.shape[:2]
        cv2.imwrite(str(OUT / f"{y}.webp"), cv2.resize(im, (W, round(W * H / V)), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 72])
        T = np.vstack([M[y], [0, 0, 1]]); I = np.linalg.inv(T); m = [I[0, 0] / V, I[0, 1] / V, (I[0, 2] - mx) / V, I[1, 0] / H, I[1, 1] / H, (I[1, 2] - my) / H]
        out.append(dict(year=int(y), image=f"plans/{y}.webp", m=[round(float(v), 7) for v in m], aspect=round(H / V, 4))); print(y, (OUT / f"{y}.webp").stat().st_size // 1000, "KB")
    keep.update({e["year"]: e for e in out}); (pt.PLAN / "maps.json").write_text(json.dumps([keep[y] for y in sorted(keep)], indent=1) + "\n")
