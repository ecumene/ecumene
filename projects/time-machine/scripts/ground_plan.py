"""Streets, footways and kerbs from the traced block outlines. Used by build_world.py.

For every plan year it writes web/public/data/ground/YEAR.png, a map of the sheet at 0.25 m per pixel, north up:
  red    distance to the street line, 128 + 8 per metre, higher inside the street
  green  distance to the nearest building, 32 per metre
  blue   what the ground is: 0 yard, 1.. street number in world.json, 250 quay or wharf, 251 water, 252 paved lot, 253 lawn, 254 square laid with concrete, 255 open hillside
"""
import json, math
import cv2, numpy as np
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import linemerge, unary_union
YARD, QUAY, WATER, LOT, LAWN, SQUARE, OPEN = 0, 250, 251, 252, 253, 254, 255
FINE, STEP = 0.125, 0.25


def read_streets(path):
    out = []
    for line in path.read_text().splitlines():
        if not line.strip() or line.startswith("#"): continue
        i, name, kind, names, half, pts, *span = [v.strip() for v in line.split("|")]; a, _, z = (span[0] if span else "").partition("-"); metres = pts.startswith("m "); pts = pts.removeprefix("m ")
        alt = [(int(a), int(b), n.strip()) for r in filter(None, (v.strip() for v in names.split(";"))) for (a, b), n in [(r.split("=")[0].split("-"), r.split("=")[1])]]
        out.append(dict(id=i, name=name, kind=kind, names=alt, half=float(half), metres=metres, **{"from": int(a or 1850), "to": int(z or 2028)}, px=np.array([[float(v) for v in p.split(",")] for p in pts.split()])))
    return out


def polys(g): return [] if g.is_empty else [g] if g.geom_type == "Polygon" else [p for p in g.geoms if p.geom_type == "Polygon"]


class Raster:
    def __init__(self, bounds):
        self.x0, self.y0, self.x1, self.y1 = bounds; self.w, self.h = round((self.x1 - self.x0) / FINE), round((self.y1 - self.y0) / FINE)
    def px(self, pts): p = np.asarray(pts, float); return np.c_[(p[:, 0] - self.x0) / FINE, (self.y1 - p[:, 1]) / FINE]
    def fill(self, geoms, im=None, value=1):
        im = np.zeros((self.h, self.w), np.uint8) if im is None else im
        for g in geoms:
            for p in polys(g):
                cv2.fillPoly(im, [np.round(self.px(r.coords) * 16).astype(np.int32) for r in (p.exterior, *p.interiors)], value, cv2.LINE_8, 4)
        return im
    def far(self, mask): return cv2.distanceTransform((mask == 0).astype(np.uint8), cv2.DIST_L2, 5) * FINE  # metres to the nearest set pixel
    def half(self, a): return cv2.resize(a.astype(np.float32), (self.w // 2, self.h // 2), interpolation=cv2.INTER_AREA)


def zones(R, streets, blocks, quay, water, year=1914):
    """Which street of that year each open pixel belongs to: the nearest centre line, measured in half widths."""
    solid = R.fill(blocks); best = np.full((R.h, R.w), 9, np.float32); zone = np.full((R.h, R.w), OPEN, np.uint8); mid = np.zeros((R.h, R.w), np.float32)
    for n, s in enumerate(streets, 1):
        if not s["from"] <= year < s["to"]: continue
        q = R.px(s["m"]); pad = s["half"] / FINE + 3; (a, b), (c, d) = np.maximum(np.floor(q.min(0) - pad), 0).astype(int), np.minimum(np.ceil(q.max(0) + pad), (R.w, R.h)).astype(int)  # only the ground the street can reach
        if c <= a or d <= b: continue
        im = np.zeros((d - b, c - a), np.uint8); cv2.polylines(im, [np.round((q - (a, b)) * 16).astype(np.int32)], False, 1, 1, cv2.LINE_8, 4)
        if not im.any(): continue
        w = (slice(b, d), slice(a, c)); far = R.far(im); k = far / s["half"]; hit = (k < 1) & (k < best[w]) & (solid[w] == 0); best[w][hit] = k[hit]; zone[w][hit] = n; mid[w][hit] = far[hit]
    zone[solid == 1] = YARD
    if quay: zone[(R.fill(quay) == 1) & (zone != YARD)] = QUAY
    if water: zone[(R.fill(water) == 1)] = WATER
    return zone


def town(R, zone, now):
    """Ground between today's roads: paved round the buildings and service roads, grass beyond, as on the hill north of New Gower Street; all paved downtown."""
    yard = zone == YARD; far = R.far(R.fill(now["built"])); drive = np.full((R.h, R.w), 99, np.float32)
    lines = [np.round(R.px(s["m"] if "m" in s else s["px"]) * 16).astype(np.int32) for s in now["streets"] if not s["walk"]]
    if lines: im = np.zeros((R.h, R.w), np.uint8); cv2.polylines(im, lines, False, 1, 1, cv2.LINE_8, 4); drive = R.far(im)
    ys, xs = np.mgrid[0:R.h, 0:R.w]; X, Y = R.x0 + xs * FINE, R.y1 - ys * FINE; uphill = (Y - 12) * .474 - (X - 53) * .88 > 6  # north-west of New Gower Street
    out = zone.copy(); out[yard & ~uphill] = LOT; out[yard & uphill & ((far < 2.2) | (drive < 9))] = LOT; out[yard & uphill & (far >= 2.2) & (drive >= 9)] = LAWN
    for what, rings in ((LOT, now.get("paved", [])), (LAWN, now.get("lawns", [])), (SQUARE, now.get("squares", []))):
        for r in rings: im = np.zeros((R.h, R.w), np.uint8); cv2.fillPoly(im, [np.round(R.px(r) * 16).astype(np.int32)], 1, cv2.LINE_8, 4); out[(im > 0) & np.isin(out, [LAWN, LOT, *now.get("foot", [])])] = what
    return out


def outline(mask, R, tol=.25):
    """Vector outline of a raster region, in metres."""
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cs = [c for c in cs if len(c) > 8]
    if not cs: return []
    c = max(cs, key=cv2.contourArea)[:, 0].astype(float); return [[round(R.x0 + (x + .5) * FINE, 2), round(R.y1 - (y + .5) * FINE, 2)] for x, y in np.array(LineString(c).simplify(tol / FINE).coords)]


def footways(R, zone, streets, blocks, width):
    """Raised walks along the street line. width(street) gives metres, 0 for none. Returns (walk polygons, kerb lines) per street."""
    solid = unary_union([b.buffer(.01) for b in blocks]); out = {}
    for b in blocks:
        for poly in polys(b):
            ring = list(poly.exterior.coords)[:-1]; n = len(ring); tag = []
            for i in range(n):  # which street each edge faces
                a, c = ring[i], ring[(i + 1) % n]; L = math.dist(a, c); votes = {}
                if L > .02:
                    nx, ny = (c[1] - a[1]) / L, -(c[0] - a[0]) / L
                    if not poly.exterior.is_ccw: nx, ny = -nx, -ny
                    for t in np.linspace(.08, .92, max(3, int(L))):
                        x, y = a[0] + (c[0] - a[0]) * t + nx * 1.2, a[1] + (c[1] - a[1]) * t + ny * 1.2; u, v = int((x - R.x0) / FINE), int((R.y1 - y) / FINE)
                        if 0 <= u < R.w and 0 <= v < R.h and 0 < zone[v, u] < 200: votes[zone[v, u]] = votes.get(zone[v, u], 0) + 1
                tag.append(max(votes, key=votes.get) if votes else 0)
            wide = [width(streets[t - 1]) if t else 0 for t in tag]
            for i in range(n):
                if not wide[i]: continue
                a, c = ring[i], ring[(i + 1) % n]; L = math.dist(a, c)
                if L < .05: continue
                strip = LineString([a, c]).buffer(-wide[i] if poly.exterior.is_ccw else wide[i], single_sided=True, join_style=2); parts = [strip]
                j = (i + 1) % n
                if wide[j]: # close the gap at an outer corner
                    parts.append(Point(c).buffer(max(wide[i], wide[j]) * 1.02, 6))
                out.setdefault(tag[i], []).append(unary_union(parts))
    # Walks meet at corners, so kerbs follow the outside of all of them together.
    near = solid.buffer(.06); clean = {t: unary_union(gs).difference(solid).buffer(.02).buffer(-.02).simplify(.03) for t, gs in out.items()}; every = unary_union([g.buffer(.02) for g in clean.values()]).buffer(-.02); edge = every.boundary.difference(near); walks, done = {}, None
    for t, g in clean.items():
        g = g if done is None else g.difference(done); done = g if done is None else unary_union([done, g]); ps = [p for p in polys(g) if p.area > .6]
        kerb = edge.intersection(unary_union(ps).buffer(.05)) if ps else LineString(); lines = [l for l in ([kerb] if kerb.geom_type == "LineString" else getattr(kerb, "geoms", [])) if l.geom_type == "LineString" and not l.is_empty]
        merged = linemerge(lines) if len(lines) > 1 else (lines[0] if lines else LineString()); walks[t] = (ps, [l for l in ([merged] if merged.geom_type == "LineString" else merged.geoms) if l.length > .8])
    return walks


def write(year, R, zone, built, folder):
    street = (zone > 0) & (zone < 200); sdf = np.where(street, R.far(~street), -R.far(street)); far = R.far(R.fill(built)); far[R.fill(built) == 1] = 0
    r = np.clip(128 + 8 * R.half(sdf), 0, 255); g = np.clip(32 * R.half(far), 0, 255); b = zone[1::2, 1::2][: R.h // 2, : R.w // 2]
    folder.mkdir(parents=True, exist_ok=True); f = folder / f"{year}.png"
    cv2.imwrite(str(f), np.dstack([b.astype(np.uint8), np.round(g).astype(np.uint8), np.round(r).astype(np.uint8)]), [cv2.IMWRITE_PNG_COMPRESSION, 9]); return f
