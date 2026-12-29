#!/usr/bin/env python3
"""Outline the sheets of the insurance plans that lie around sheet 7. Outlines come from the inked walls and the colour washes; everything a program cannot see comes from a small hand file.

  around_plan.py trace YEAR SHEET                        read data/plan/around/YEAR/SHEET.txt, write SHEET.json beside it, print the fit and what looks wrong
  around_plan.py view  YEAR SHEET x0 y0 x1 y1 OUT.jpg [--zoom N] [--bare]    crop of the scan with a pixel ruler and the numbered outlines of the last trace
  around_plan.py draw  YEAR SHEET OUT.jpg [x0 y0 x1 y1] [--zoom N]           SHEET.json carried back onto the scan: the check of the finished file
  around_plan.py map   YEAR OUT.jpg [x0 y0 x1 y1] [--scale N]                every sheet of the year and sheet 7 on one map in metres (N px per metre)

The hand file holds one feature per line, fields split by '|', points as x,y in pixels of the sheet at 200 dpi (x right, y down), '#' starts a comment:
  page | PDF page [| degrees to turn it counter-clockwise]
  tie | what | x,y | x,y            the same corner on this sheet and on sheet 7 (its pixels)
  town | what | x,y | x,y           a corner that still stands: this sheet, and metres in the world frame
  block | id | points               street line round the block. Only colour inside a block, or drawn with whole or fixed, becomes a building
  street | name | kind | points [| half width in metres]     centre line; kind is street, lane, cove or steps. The width is measured to the blocks if not given
  wharf | number | points     shore | points     height | feet | x,y
  whole | points                    one building with this outline: walls and lettering inside it are ignored, its edges move to the ink
  fixed | points                    the same, but kept exactly where drawn
  cut | points                      a wall the program missed
  join | points                     the outlines at these points are one building
  open | points                     the outlines at these points are not buildings
  usual | block or * | storeys | roof mark | use        what to assume in a block where nothing was read
  is | points | storeys | roof mark | use [| label [numbers] | kind | walls]    what the plan prints for the buildings at these points; '-' leaves a field alone
Storeys: "2.5" as printed, "3;4" where front and back differ (the larger counts), "2?" for a guess. House numbers go in square brackets, one group per point: [12;14,16].
Roof marks as printed: P gravel or tar, o slate, x shingle, M metal, F felt, mansard for a flat top with slanting strokes (oP if its sides are slate). Without a mark: shingle, felt on sheds. Walls "stone/brick": stone with a brick front. Needs numpy, opencv, shapely 2, pdftoppm. The scan is kept in sources/plans/cache, or in $AROUND_CACHE."""
import json, math, os, pathlib, re, subprocess, sys
from collections import defaultdict
import cv2, numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import plan_tool as pt
OUT = pt.PLAN / "around"; CACHE = pathlib.Path(os.environ.get("AROUND_CACHE", pt.CACHE))
WALLS = ["wood", "wood", "brick", "stone", "shed"]; COVER = {"P": "tar", "o": "slate", "x": "shingle", "M": "metal", "7": "metal", "F": "felt", "mansard": "shingle", "oP": "slate"}; HOUSE = ("D", "S", "S+D", "other", "public", "church")


# ---- the scan: ink, washes, wall lines

def put(f, write):
    """Write a cache file under another name, then rename it: a run going on beside this one never reads half a file."""
    f.parent.mkdir(parents=True, exist_ok=True); t = f.with_name(f"{f.stem}.{os.getpid()}{f.suffix}"); write(t); t.replace(f)


def scan(y, n, page=0, turn=0):
    """The sheet at 200 dpi, its ink, its washes and its wall lines (strength and direction). Kept in the cache folder."""
    f = CACHE / f"around-{y}-{n}-page{page}-{turn}.png"; z = f.with_suffix(".npz")
    def render(t):
        subprocess.run(["pdftoppm", "-r", "200", "-f", str(page), "-l", str(page), "-singlefile", "-png", pt.ROOT / f"sources/plans/{y}/{y}.pdf", t.with_suffix("")], check=True)
        if turn: cv2.imwrite(str(t), np.rot90(cv2.imread(str(t)), turn // 90))
    if not f.exists(): put(f, render)
    im = cv2.imread(str(f))
    if not z.exists():
        keep = pt.CACHE, pt.sheet; raw = f"around-raw-{os.getpid()}"; pt.CACHE, pt.sheet = CACHE, lambda _: im                 # plan_tool only knows sheet 7
        try: ink, cls = pt.layers(raw)
        finally: pt.CACHE, pt.sheet = keep; (CACHE / f"{raw}.npz").unlink(missing_ok=True)
        F, A = lines(ink); put(z, lambda t: np.savez_compressed(t, ink=ink.astype(np.uint8), wash=wash(cls, ink), F=(np.clip(F, 0, 1) * 255).astype(np.uint8), A=A))
    d = np.load(z); return im, d["ink"].astype(np.float32), d["wash"], d["F"].astype(np.float32) / 255, d["A"]


def wash(cls, ink):
    """Wash class with the ink taken out: under and beside ink a pixel takes the class of the nearest clean one (and is marked with 8). Specks, and wash that runs over a wall, do not count as clean."""
    square = lambda n: np.ones((n, n), np.uint8); on = (cls > 0).astype(np.uint8); clean = (cv2.dilate((ink > 16).astype(np.uint8), square(5)) == 0) & ((on == 0) | (cv2.morphologyEx(on, cv2.MORPH_OPEN, square(7)) > 0))
    k = cv2.distanceTransformWithLabels((~clean).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)[1]; t = np.zeros(k.max() + 1, np.uint8); t[k[clean]] = cls[clean]; c = t[k]
    votes = np.stack([cv2.blur((c == i).astype(np.float32), (7, 7)) for i in range(5)]); on = (votes.argmax(0) > 0).astype(np.uint8); on = cv2.morphologyEx(cv2.morphologyEx(on, cv2.MORPH_CLOSE, square(5)), cv2.MORPH_OPEN, square(9))
    votes[0] = 0; return np.where(on > 0, votes.argmax(0), 0).astype(np.uint8) | (~clean).astype(np.uint8) << 3


def bar(L, a, off=0.0, soft=.7):
    """Filter for a one-pixel line L long at angle a, moved sideways by off."""
    r = L // 2 + 7; y, x = np.mgrid[-r:r + 1, -r:r + 1].astype(np.float32); c, s = math.cos(a), math.sin(a); u, v = x * c + y * s, -x * s + y * c - off
    k = np.exp(-v * v / (2 * soft * soft)) * (np.abs(u) <= L / 2); return k / k.sum()


TURNS = 48
def lines(ink, L=27, side=4.5, cap=50):
    """How much each pixel looks like part of a wall: ink along a 3 m line, less the ink just beside it, which is what lettering has."""
    b = np.minimum(ink, cap).astype(np.float32) / cap; best = np.full(b.shape, -1, np.float32); arg = np.zeros(b.shape, np.uint8)
    for i in range(TURNS):
        a = math.pi * i / TURNS; f = cv2.filter2D(b, -1, bar(L, a)) - .8 * np.maximum(cv2.filter2D(b, -1, bar(L, a, side)), cv2.filter2D(b, -1, bar(L, a, -side))); k = f > best; best[k] = f[k]; arg[k] = i
    return best, arg


# ---- wall lines to straight segments (rows of x0, y0, x1, y1)

def segments(F, A, lo=.22, least=15):
    a = A.astype(np.float32) * math.pi / TURNS; h, w = F.shape; xx, yy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32)); ridge = F > lo; C = []
    for o in (-1.2, 1.2): ridge &= F >= cv2.remap(F, xx - np.sin(a) * o, yy + np.cos(a) * o, cv2.INTER_LINEAR) - .004
    for i in range(TURNS):
        d = (A.astype(int) - i) % TURNS; m = ridge & ((d <= 1) | (d == TURNS - 1)); k, lab, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(m.astype(np.uint8), np.ones((2, 2), np.uint8)), connectivity=8)
        ok = np.hypot(st[:, 2], st[:, 3]) >= least; ok[0] = False; y, x = np.where(ok[lab] & m); l = lab[y, x]; o = np.argsort(l, kind="stable"); y, x, l = y[o], x[o], l[o]; cut = np.where(np.diff(l))[0] + 1
        for s, e in zip(np.r_[0, cut], np.r_[cut, len(l)]):
            if e - s < least * .7: continue
            P = np.c_[x[s:e], y[s:e]].astype(float); q = F[y[s:e], x[s:e]]; c = np.average(P, axis=0, weights=q); u = np.linalg.eigh(np.cov((P - c).T, aweights=q))[1][:, 1]; t, r = (P - c) @ u, (P - c) @ [-u[1], u[0]]
            if np.ptp(t) >= least and np.sqrt((r * r).mean()) < 1.3: C.append((np.ptp(t), c + u * t.min(), c + u * t.max(), P.astype(int)))
    C.sort(key=lambda c: -c[0]); used = np.zeros(F.shape, np.uint8); out = []
    for _, p, q, P in C:
        if used[P[:, 1], P[:, 0]].mean() < .45: cv2.line(used, tuple(p.round().astype(int).tolist()), tuple(q.round().astype(int).tolist()), 1, 5); out.append((*p, *q))
    return np.array(out)


def square(S, near=12, slack=1.0):
    """Turn short walls dead parallel or square to a longer wall beside them, if that moves their ends by less than a pixel."""
    a, b = S[:, :2], S[:, 2:]; L = np.hypot(*(b - a).T); th = np.arctan2(*(b - a).T[::-1]); G = [LineString(s.reshape(2, 2)) for s in S]; T = STRtree(G); out = S.copy()
    for i in np.where(L < 60)[0]:
        for j in sorted((j for j in T.query(G[i].buffer(near), "intersects") if L[j] > max(40, 1.4 * L[i])), key=lambda j: -L[j]):
            d = (th[j] - th[i] + math.pi / 4) % (math.pi / 2) - math.pi / 4
            if abs(math.sin(d)) * L[i] / 2 < slack: c = (a[i] + b[i]) / 2; v = np.array([math.cos(th[i] + d), math.sin(th[i] + d)]) * L[i] / 2; out[i] = *(c - v), *(c + v); break
    return out


def inked(ink, a, b, reach=1.5):
    """Share of the line ab that lies on ink."""
    a, b = np.array(a, float), np.array(b, float); L = math.dist(a, b); q = a + (b - a) * np.linspace(.04, .96, max(3, int(L)))[:, None]; v = np.array([a[1] - b[1], b[0] - a[0]]) / max(L, 1e-6); o = np.linspace(-reach, reach, 4)[:, None]
    return float((cv2.remap(ink, (q[:, 0] + v[0] * o).astype(np.float32), (q[:, 1] + v[1] * o).astype(np.float32), cv2.INTER_LINEAR).max(0) > 20).mean())


def bridge(S, ink, gap=42):
    """Rejoin walls broken by lettering or a junction: pieces in one line with some ink between them."""
    a, b = S[:, :2], S[:, 2:]; L = np.hypot(*(b - a).T); u = (b - a) / L[:, None]; E = [(i, (a[i], b[i])[e], (-u[i], u[i])[e]) for i in range(len(S)) for e in (0, 1)]; T = STRtree([Point(e[1]) for e in E]); out = []
    for k, (i, p, d) in enumerate(E):
        for m in T.query(Point(p).buffer(gap)):
            j, q, f = E[m]; v = q - p; g = np.hypot(*v)
            if m <= k or i == j or max(L[i], L[j]) < 30 or d @ f > -.985 or g < 1 or v @ d < -2 or max(abs(v[0] * d[1] - v[1] * d[0]), abs(v[0] * f[1] - v[1] * f[0])) > 2 + .05 * g: continue
            if g < 11 or inked(ink, p, q) > .42: out.append((*p, *q))
    return np.array(out).reshape(-1, 4)


def reach(S, far=13, near=6):
    """Lengthen loose ends to where they would meet another wall: long walls by up to `far` px, short ones by `near`."""
    a, b = S[:, :2], S[:, 2:]; L = np.hypot(*(b - a).T); u = (b - a) / L[:, None]; k = np.where(L > 30, far, near); ext = np.zeros((len(S), 2)); G = [LineString(s.reshape(2, 2)) for s in S]; cand = defaultdict(list)
    for i, j in zip(*STRtree(G).query([g.buffer(far) for g in G], "intersects")):
        den = u[i, 0] * u[j, 1] - u[i, 1] * u[j, 0]
        if i == j or abs(den) < .25: continue
        w = a[j] - a[i]; s = (w[0] * u[j, 1] - w[1] * u[j, 0]) / den; t = (w[0] * u[i, 1] - w[1] * u[i, 0]) / den; ej = max(-t, t - L[j], 0)
        if ej <= k[j]: cand[i, 0].append((-s, j, int(t > L[j] / 2), ej)); cand[i, 1].append((s - L[i], j, int(t > L[j] / 2), ej))
    for (i, e), c in cand.items():
        for group in ([q for q in c if L[q[1]] > 30], c):                         # a long wall does not stop at a letter
            if any(-11 <= q[0] <= .5 and q[3] == 0 for q in group): break
            q = min((q for q in group if -11 <= q[0] <= k[i]), key=lambda q: max(q[0], 0) + q[3], default=None)
            if q: ext[i, e] = max(ext[i, e], q[0] + .7); ext[q[1], q[2]] = max(ext[q[1], q[2]], q[3] + .7 if q[3] else 0); break
    return [LineString([a[i] - u[i] * max(ext[i, 0], 0), b[i] + u[i] * max(ext[i, 1], 0)]) for i in range(len(S))]


def knots(L, ink, gap=9):
    """Short ties from wall ends that stop just short of another wall."""
    T = STRtree(L); out = []
    for i, l in enumerate(L):
        met = [any(L[j].distance(Point(l.coords[e])) < .3 for j in T.query(Point(l.coords[e]).buffer(1), "intersects") if j != i) for e in (0, -1)]
        for e in (0, -1):
            p = Point(l.coords[e])
            if met[e] or (l.length < 26 and not met[1 + e]): continue
            near = [(L[j].distance(p) + (0 if L[j].length > 24 else 4), j) for j in T.query(p.buffer(gap), "intersects") if j != i]
            if not near: continue
            g = L[min(near)[1]]; h = np.array(g.interpolate(g.project(p)).coords[0]); v = h - np.array(p.coords[0]); d = np.hypot(*v); u = v / max(d, 1e-6); w = np.array(l.coords[e]) - np.array(l.coords[-1 - e])
            if u @ w / l.length > -.3 and (d < 2.5 or inked(ink, p.coords[0], h) > .6): out.append(LineString([p.coords[0], h + u * .5]))
    return out


def rdp(P, eps):
    if len(P) < 3: return P
    d = P[-1] - P[0]; n = np.hypot(*d); q = P - P[0]; e = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / n if n else np.hypot(*q.T); i = int(e.argmax())
    return np.vstack([rdp(P[:i + 1], eps)[:-1], rdp(P[i:], eps)]) if e[i] > eps else P[[0, -1]]


def paint(shape, L, w):
    m = np.zeros(shape, np.uint8)
    for l in L: cv2.polylines(m, [np.round(np.array(l.coords) * 16).astype(np.int32)], False, 1, w, shift=4)
    return m


def rim(W, L, gap=3.5, least=200):
    """The edge of the washes wherever no wall line was found, tied to the nearest walls."""
    near = paint(W.shape, L, int(2 * gap)); T = STRtree(L); out = []
    for c in cv2.findContours(cv2.dilate(((W & 7) > 0).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)[0]:
        if cv2.contourArea(c) < least: continue
        c = c[:, 0].astype(float); far = near[c[:, 1].astype(int), c[:, 0].astype(int)] == 0
        if far.all(): j = int(np.hypot(*(c - c[0]).T).argmax()); out.append(LineString(np.vstack([rdp(c[:j + 1], 1.5), rdp(np.vstack([c[j:], c[:1]]), 1.5)[1:]]))); continue
        s = int(np.where(~far)[0][0]); c, far = np.roll(c, -s, 0), np.roll(far, -s); e = np.diff(np.r_[0, far.astype(int), 0])
        for i, j in zip(np.where(e > 0)[0], np.where(e < 0)[0]):
            if j - i < 3: continue
            p = list(rdp(c[i:j], 1.5))
            for end in (0, -1): q = Point(p[end]); h = L[T.nearest(q)]; h = np.array(h.interpolate(h.project(q)).coords[0]); v = h - p[end]; p.insert(0 if end == 0 else len(p), h + v / max(np.hypot(*v), 1e-6) * .6)
            out.append(LineString(p))
    return out


# ---- segments to rooms, rooms to buildings

def tint(polys, W):
    """Share of each outline in each wash class (0 bare paper), judged by the pixels clear of ink where there are enough."""
    m = np.zeros(W.shape, np.int32); n = 5 * (len(polys) + 1)
    for i in sorted(range(len(polys)), key=lambda i: -Polygon(polys[i].exterior).area): cv2.fillPoly(m, [np.round(np.array(polys[i].exterior.coords)[:-1] * 16).astype(np.int32)], i + 1, shift=4)
    count = lambda ok: np.bincount(m[ok] * 5 + (W[ok] & 7), minlength=n).reshape(-1, 5)[1:].astype(float); t, every = count((m > 0) & (W < 8)), count(m > 0); few = t.sum(1) < np.maximum(8, .04 * every.sum(1)); t[few] = every[few]
    return t / np.maximum(t.sum(1, keepdims=True), 1)


def boxed(p, ink):
    """A small box left uncoloured with a figure in it: a porch or shed."""
    if not 180 < p.area < 1200 or p.area < .7 * p.minimum_rotated_rectangle.area: return False
    c = tidy(p, 2); e = [(math.dist(a, b), inked(ink, a, b, 2)) for a, b in zip(c, np.roll(c, -1, 0))]; q = p.buffer(-3.5); x0, y0, x1, y1 = (int(v) for v in p.bounds); m = np.zeros((y1 - y0, x1 - x0), np.uint8)
    if q.is_empty or q.geom_type != "Polygon" or min(s for d, s in e if d > 6) < .45 or sum(d * s for d, s in e) < .8 * sum(d for d, _ in e): return False
    cv2.fillPoly(m, [(np.array(q.exterior.coords) - [x0, y0]).round().astype(np.int32)], 1); return m.any() and .04 < (ink[y0:y1, x0:x1][m > 0] > 20).mean() < .5


def full(p): return p.area / p.minimum_rotated_rectangle.area


def notch(p, q):
    """True if a stroke of lettering cut p from its neighbour q: p is no rectangle, and the two together have the better shape."""
    if p.area > 1500 or full(p) > .85: return False
    u = unary_union([p, q])
    return u.geom_type == "Polygon" and ((full(q) < .85 and full(u) > .92) or (p.area < .5 * q.area and u.area / u.convex_hull.area > q.area / q.convex_hull.area + .01))


def rooms(P, t, ink, soft, need=.5, small=300):
    """Merge coloured faces across borders that carry no ink, and scraps. `soft` marks the edges taken from the wash alone. Returns {number: outline}, {number: wash shares}."""
    t = t.copy()
    for i in np.where(t[:, 0] > .5)[0]:
        if boxed(P[i], ink): t[i] = 0, 1, 0, 0, 0
    Q = {i: P[i] for i in range(len(P)) if 1 - t[i, 0] > .5 or P[i].area < 1500}; T = {i: t[i] * P[i].area for i in Q}; pale = {i for i in Q if 1 - t[i, 0] <= .5}; known, edge = {}, {}
    def loose(c, every=2.0):                                                      # share of a line that no wall backs
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(np.array(c), axis=0).T))]; s = np.arange(0, d[-1], every); c = np.array(c); x, y = (np.clip(np.round(np.interp(s, d, c[:, k])).astype(int), 0, soft.shape[1 - k] - 1) for k in (0, 1)); return float(soft[y, x].mean())
    def border(a, b):
        k = (a, b) if a < b else (b, a)
        if k not in known:
            g = Q[a].intersection(Q[b]); n = s = l = 0
            for c in (list(l.coords) for l in getattr(g, "geoms", [g]) if l.geom_type == "LineString" and not l.is_empty):
                for p, q in zip(c, c[1:]): d = math.dist(p, q); n += d; s += d * inked(ink, p, q) if d > 1 else d * .5; l += d * loose([p, q])
            known[k] = n, s / max(n, 1e-6), l / max(n, 1e-6)
        return known[k]
    while True:
        ids = list(Q); tree = STRtree([Q[i] for i in ids]); todo = []; drop = set()
        for i in ids:
            N = [(j, *border(i, j)) for j in (ids[k] for k in tree.query(Q[i], "intersects")) if j != i and not (i in pale and j in pale)]; N = [q for q in N if q[1] > 2]; a, L = Q[i].area, Q[i].length; C = [q for q in N if q[0] not in pale]; inner = sum(q[1] for q in C) > .93 * L
            for j, n, s, l in N:
                if i in pale:                                                     # bare patch in a wash: lettering, unless it is a closed yard
                    if (s < .35 and n > .3 * L) or (inner and a < 1200) or (a < 700 and n > .3 * L and (l > .7 or notch(Q[i], Q[j]))): todo.append((1, s, i, j))
                elif j not in pale:
                    if 4 * a / L < 5 or (inner and a < small): todo.append((0, -n, i, j))
                    elif s < need: todo.append((2, s, i, j))
                    elif n > .25 * L and T[i][1:].argmax() == T[j][1:].argmax() and notch(Q[i], Q[j]): todo.append((3, -n, i, j))
            if i not in edge: edge[i] = loose(Q[i].exterior.coords)
            if i not in pale and a < 2 * small and C and edge[i] > .3 and max(q[2] for q in C) > .6: drop.add(i)  # smudge outside a wall, usually a street number
        done = set(drop)
        for i in drop: del Q[i], T[i]
        for _, _, i, j in sorted(todo):
            if i in done or j in done: continue
            U = unary_union([Q[i], Q[j]])
            if U.geom_type != "Polygon": continue
            a, b = (j, i) if i in pale or Q[j].area >= Q[i].area else (i, j); T[a] = T[a] + T[b]; Q[a] = U; done |= {i, j}; del Q[b], T[b]
        for k in [k for k in known if k[0] in done or k[1] in done]: del known[k]
        for i in done: edge.pop(i, None)
        if not done: break
    keep = [i for i in Q if i not in pale and Q[i].area >= 150 and not (Q[i].area < small and edge[i] > .3)]; return crosses({i: Q[i] for i in keep}, {i: T[i] / max(T[i].sum(), 1e-6) for i in keep})


def crosses(Q, T):
    """The X that marks a stable cuts it into triangles that meet in the middle: put them together again. Also returns which ones had a cross."""
    X = set()
    for c in [c for i in list(Q) if Q[i].area < 6000 for c in Q[i].exterior.coords[:-1]]:
        g = [i for i in Q if i not in X and Q[i].area < 6000 and Q[i].distance(Point(c)) < 4]
        if len(g) < 3: continue
        H = unary_union([Q[i] for i in g]).convex_hull; g = [i for i in Q if i not in X and Q[i].intersects(H) and Q[i].intersection(H).area > .9 * Q[i].area]; U = unary_union([Q[i].buffer(1, join_style=2) for i in g]).buffer(-1, join_style=2); k = np.array(H.simplify(4).exterior.coords)[:-1]
        if U.geom_type != "Polygon" or U.area < .9 * H.area or not 4 <= len(k) <= 6 or not Point(c).within(U.buffer(-5)): continue
        W = unary_union([Q[i].exterior for i in g]); arms = [np.mean([W.distance(Point(*(np.array(c) + (q - c) * v))) < 2.5 for v in np.linspace(.15, .85, 12)]) > .8 for q in k]          # walls that run from the middle to the corners
        if sum(arms) >= min(4, len(k)) - 1: j = g[0]; T[j] = sum(T[i] * Q[i].area for i in g) / sum(Q[i].area for i in g); [Q.pop(i) for i in g]; Q[j] = U; X.add(j)
    return Q, T, X


def outline(y, n, H):
    """Every building of the sheet as [polygon in sheet pixels, wash shares, crossed, drawn by hand]."""
    im, ink, W, F, A = scan(y, n, *H["page"]); S = segments(F, A); fit = lambda p, q, r: [np.array(v) for v in pt.edge_fit(ink, p, q, r)[:2]]; hand, holes = [], []
    for kind in ("whole", "fixed"):
        for P in H[kind]:
            P = [np.array(p) for p in P]; E = [fit(P[i - 1], P[i], 5) if kind == "whole" else [P[i - 1], P[i]] for i in range(len(P))]; P = [pt.meet(*E[i], *E[(i + 1) % len(P)], P[i]) for i in range(len(P))]; holes.append(Polygon(P)); hand += [LineString([P[i - 1], P[i]]) for i in range(len(P))]
    S = square(S); S = np.vstack([S, bridge(S, ink)]); cuts = np.array([np.ravel(fit(np.array(a), np.array(b), 3)) for c in H["cut"] for a, b in zip(c, c[1:])]).reshape(-1, 4)
    L = reach(np.vstack([S, cuts])); hand += L[len(S):]; L = L[:len(S)]; L += knots(L, ink); R = rim(W, L + hand); ink = np.maximum(ink, paint(ink.shape, hand, 3).astype(np.float32) * 255)
    if holes: U = unary_union([h.buffer(-2.5) for h in holes]); clear = lambda Z: [g for l in Z for g in getattr(l.difference(U), "geoms", [l.difference(U)]) if g.geom_type == "LineString" and not g.is_empty]; L, R = clear(L), clear(R)
    P = [p for p in polygonize(unary_union(L + R + hand)) if p.area > 6]; t = tint(P, W); at = STRtree(P)
    for h in holes:
        for i in at.query(h.representative_point(), "intersects"): t[i, 0] = min(t[i, 0], .1)
    Q, T, X = rooms(P, t, ink, paint(ink.shape, R, 3)); find = lambda p: [i for i in Q if Q[i].contains(Point(p))]
    for g in H["join"]:
        k = [i for p in g for i in find(p)]
        if len(k) < 2: print("join found fewer than two outlines at", g); continue
        U = unary_union([Q[i].buffer(1, join_style=2) for i in k]).buffer(-1, join_style=2); T[k[0]] = sum(T[i] * Q[i].area for i in k) / sum(Q[i].area for i in k); X |= {k[0]} if X & set(k) else set(); [Q.pop(i, None) for i in k]; Q[k[0]] = max(getattr(U, "geoms", [U]), key=lambda g: g.area)
    for p in (p for g in H["open"] for p in g):
        for i in find(p): del Q[i]
    drawn = STRtree(holes) if holes else None
    return [[Polygon(tidy(trim(Q[i]))), T[i], i in X, bool(holes) and len(drawn.query(Q[i].representative_point(), "intersects")) > 0] for i in Q]


def trim(p, r=1.6):
    """Without the spikes and slits left where two walls almost coincide."""
    for d in (-r, r): q = p.buffer(d, join_style=2).buffer(-d, join_style=2); q = max(getattr(q, "geoms", [q]), key=lambda g: g.area); p = Polygon(q.exterior) if q.area > .85 * p.area else p
    return p


def tidy(p, eps=1.3):
    """Corners of an outline without the points that lie on straight walls, starting at a real corner."""
    c = np.array(p.exterior.coords)[:-1]; far = int(np.hypot(*(c - c.mean(0)).T).argmax()); c = np.roll(c, -far, 0); k = int(np.hypot(*(c - c[0]).T).argmax()); c = np.vstack([rdp(c[:k + 1], eps)[:-1], rdp(np.vstack([c[k:], c[:1]]), eps)[:-1]]); return c if len(c) > 2 and Polygon(c).is_valid else np.array(p.simplify(eps).exterior.coords)[:-1]


# ---- the hand file, the ground

def read(y, n):
    H = defaultdict(list); f = OUT / str(y) / f"{n}.txt"
    for ln, line in enumerate(f.read_text().splitlines() if f.exists() else [], 1):
        line = re.sub(r"(^|\s)#.*", "", line)
        if not line.strip(): continue
        v = [s.strip() for s in line.split("|")]; k = v[0]; pts = lambda s: [tuple(float(a) for a in p.split(",")) for p in s.split()]
        try:
            if k == "page": H[k] = [int(a) for a in v[1:]]
            elif k in ("tie", "town"): H[k].append((v[1], *pts(v[2]), *pts(v[3])))
            elif k in ("block", "wharf"): H[k].append((v[1], pts(v[2])))
            elif k == "height": H[k].append((float(v[1]), *pts(v[2])))
            elif k == "street": H[k].append((v[1], v[2], pts(v[3]), float(v[4]) if len(v) > 4 else None))
            elif k in ("shore", "whole", "fixed", "cut", "join", "open"): H[k].append(pts(v[1]))
            elif k == "usual": H[k].append(v[1:5])
            elif k == "is": H[k].append((pts(v[1]), (v[2:] + ["-"] * 6)[:6], ln))
            else: raise ValueError(f"unknown word '{k}'")
        except Exception as e: sys.exit(f"{f}:{ln}: {e}")
    if "page" not in H: H["page"] = [int(n) + 1]
    return H


NEAR = 170                                                                        # px, about 20 m: how far one control point's pull reaches
class Ground:
    """Sheet pixels to world metres. One similarity through all control points gives `m`. Outlines are placed by the same fit made afresh at every point with the near control weighing most, so the sheet meets sheet 7 and still follows the real town farther off."""
    def __init__(s, y, H):
        from build_world import transforms
        M7 = transforms()[str(y)]; s.M7 = M7; s.names = [t[0] for t in H["tie"]] + [t[0] for t in H["town"]]; s.kind = ["tie"] * len(H["tie"]) + ["town"] * len(H["town"])
        s.src = np.array([t[1] for t in H["tie"] + H["town"]], float).reshape(-1, 2); s.dst = np.array([M7 @ [*t[2], 1] for t in H["tie"]] + [t[2] for t in H["town"]], float).reshape(-1, 2)
        if len(s.src) < 4: sys.exit("needs at least four control points (tie, town) in the hand file")
        s.z, s.w = s.src @ [1, -1j], s.dst @ [1, 1j]; a, b = s.solve(np.ones((1, len(s.z)))); s.a, s.b = a[0], b[0]; s.m = np.array([[s.a.real, s.a.imag, s.b.real], [s.a.imag, -s.a.real, s.b.imag]])
    def solve(s, k): zc, wc = (k @ s.z) / k.sum(1), (k @ s.w) / k.sum(1); dz, dw = s.z - zc[:, None], s.w - wc[:, None]; a = (k * dw * dz.conj()).sum(1) / (k * abs(dz)**2).sum(1); return a, wc - a * zc
    def __call__(s, p, skip=None):
        z = np.asarray(p, float).reshape(-1, 2) @ [1, -1j]; k = 1 / (abs(z[:, None] - s.z)**2 + NEAR**2)**2
        if skip is not None: k[:, skip] = 0
        a, b = s.solve(k); w = a * z + b; return np.c_[w.real, w.imag]
    def back(s, w):
        w = np.asarray(w, float).reshape(-1, 2) @ [1, 1j]; z = (w - s.b) / s.a
        for _ in range(12): z = z + (w - s(np.c_[z.real, -z.imag]) @ [1, 1j]) / s.a
        return np.c_[z.real, -z.imag]
    def report(s):
        e = s.src @ s.m[:, :2].T + s.m[:, 2] - s.dst; g = s(s.src) - s.dst; r = lambda v: math.sqrt((v**2).sum(1).mean()); tie = np.array(s.kind) == "tie"; left = np.array([s(p, i)[0] - q for i, (p, q) in enumerate(zip(s.src, s.dst))])
        for i in range(len(s.src)): print(f"  {s.kind[i]:4s} {s.names[i][:52]:52s} one fit {np.hypot(*e[i]):5.2f} m   placed {np.hypot(*g[i]):5.2f} m   if left out {np.hypot(*left[i]):5.2f} m")
        return f"{int(tie.sum())} corners shared with sheet 7 and {int((~tie).sum())} corners of buildings that still stand. One similarity through all of them (m: {abs(s.a):.5f} m/px, turned {math.degrees(np.angle(s.a)):.2f} deg) misses by {r(e):.2f} m rms, {np.hypot(*e.T).max():.2f} m at worst. The outlines are placed by the same fit weighted to the nearest control (within about {NEAR * abs(s.a):.0f} m): {r(g):.2f} m rms, {r(g[tie]) if tie.any() else 0:.2f} m on the sheet 7 corners. Leaving each point out in turn it is missed by {r(left):.2f} m rms."


# ---- buildings, streets, the file

def seven(y):
    """Sheet 7 of that year in metres: its buildings and its blocks. Corners moved onto the ink as build_world.py does; kept in the cache."""
    import hashlib
    from build_world import parts_of, transforms
    M = transforms()[str(y)]; ink = None; B, K = [], []
    for f in sorted((pt.PLAN / str(y)).glob("*.txt")):
        keep = CACHE / f"around-seven-{y}-{f.stem}-{hashlib.sha1(f.read_bytes() + pathlib.Path(pt.__file__).read_bytes()).hexdigest()[:12]}.json"
        if not keep.exists():
            if ink is None: ink = pt.layers(str(y))[0]
            [old.unlink(missing_ok=True) for old in CACHE.glob(f"around-seven-{y}-{f.stem}-????????????.json") if old != keep]; rows = pt.snap(pt.read(str(y), f.stem), ink)
            put(keep, lambda t: t.write_text(json.dumps([{**{k: v for k, v in r.items() if k not in ("snap", "support")}, "pts": r.get("snap", r["pts"]), "year": y} for r in rows], default=float)))
        rows = json.loads(keep.read_text()); B += parts_of([r for r in rows if r["kind"] == "building"], M); K += [(r["note"], Polygon([M @ [*p, 1] for p in r["pts"]]).buffer(0)) for r in rows if r["kind"] == "block"]
    return B, K


def half(line, blocks, far=22):
    """Half the distance between the building lines, measured across the centre line every 2 m."""
    U = unary_union(blocks); L = LineString(line); d = []
    for s in np.arange(1, L.length - .5, 2):
        p, q = (np.array(L.interpolate(v).coords[0]) for v in (s - .5, s + .5)); c = (p + q) / 2; n = np.array([p[1] - q[1], q[0] - p[0]]); n = n / np.hypot(*n)
        if U.contains(Point(c)): continue
        hit = [LineString([c, c + n * k * far]).intersection(U) for k in (1, -1)]
        if not any(h.is_empty for h in hit): d.append(sum(h.distance(Point(c)) for h in hit) / 2)
    return round(float(np.median(d)), 2) if len(d) > 2 else None


def trace(y, n):
    H = read(y, n); G = Ground(y, H); fit = G.report(); print(fit); rows = outline(y, n, H); im, ink, W, *_ = scan(y, n, *H["page"]); B = []
    blocks = {k: Polygon([pt.meet(*a[:2], *b[:2], p) for a, b, p in zip(E[-1:] + E[:-1], E, P)]).buffer(0) for k, P in H["block"] for E in [[pt.edge_fit(ink, P[i], P[(i + 1) % len(P)], 4) for i in range(len(P))]] for P in [[np.array(p) for p in P]]}
    for p, t, crossed, drawn in rows:
        k = max(blocks, key=lambda k: (blocks[k].intersection(p).area, -blocks[k].distance(p)), default=None)
        if k is None or (blocks[k].buffer(2).intersection(p).area < .55 * p.area and not drawn): continue
        ring = blocks[k].exterior; c = list(p.exterior.coords); front = sum(math.dist(a, b) for a, b in zip(c, c[1:]) if max(ring.distance(Point(q)) for q in (a, b, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))) < 6)
        B.append(dict(block=k, p=p, tint=int(t[1:].argmax()) + 1, crossed=crossed, front=front, at=ring.project(p.centroid), read=False, label=""))
    tree = STRtree([b["p"] for b in B]); area = lambda b: b["p"].area * abs(G.a)**2; usual = {u[0]: u[1:] for u in H["usual"]}
    for i, b in enumerate(B): b["walls"] = WALLS[b["tint"]]; b["by"] = [j for j in tree.query(b["p"].buffer(1.5), "intersects") if j != i and b["p"].buffer(1.5).intersection(B[j]["p"]).area > 12]
    hits = defaultdict(list)
    for pts, v, ln in H["is"]:
        note, nums = re.fullmatch(r"(.*?)\s*(?:\[(.+)\])?", v[3]).groups(); nums = (nums or "").split(";")
        for w, q in enumerate(pts):
            i = next((i for i in tree.query(Point(q), "intersects")), None)
            if i is None: print(f"line {ln}: nothing at {q}"); continue
            b = B[i]; hits[i].append(ln); s, mark, use, _, kind, walls = v; b["more"] = {}
            if s != "-": b["storeys"] = max(float(a) for a in s.rstrip("?").split(";")); b["read"] = not s.endswith("?")
            for name, val in (("cover", COVER.get(mark)), ("use", use), ("label", note), ("kind", kind), ("walls", walls.split("/")[0])):
                if val and val != "-": b[name] = val
            for name, val in (("number", nums[w] if len(nums) == len(pts) else ""), ("printed", s if ";" in s else ""), ("roof", "mansard" if mark in ("mansard", "oP") else ""), ("front", walls.partition("/")[2])):
                if val: b["more"][name] = val.strip()
    for i, v in hits.items():
        if len(v) > 1: print(f"lines {v}: all speak of the building at {tuple(round(c) for c in B[i]['p'].representative_point().coords[0])}")
    for b in B:                                                                   # a main building stands on the street line, has a house number, or is big
        b["house"] = b.get("use") in HOUSE and b["walls"] != "shed"; b.setdefault("kind", "main" if not b["crossed"] and ((b["front"] > 14 and area(b) > 14) or (b["walls"] != "shed" and area(b) > 90) or (b["house"] and b["more"].get("number"))) else "")
    while new := [b for b in B if not b["kind"] and not b["crossed"] and any(B[j]["kind"] in ("main", "ext") for j in b["by"])]:
        for b in new: b["kind"] = "ext"
    for b in B: b["kind"] = b["kind"] or ("main" if b["house"] and b.get("storeys", 1) > 1.9 else "out")
    for b in B:
        s, mark, use = usual.get(b["block"], usual.get("*", ["2.5", "P", "D"])); near = max((B[j] for j in b["by"] if B[j]["kind"] == "main"), key=area, default=None)
        b.setdefault("storeys", float(s) if b["kind"] == "main" else 1.5 if b["crossed"] else 1.0); b.setdefault("cover", COVER[mark] if "more" not in b else "felt" if b["walls"] == "shed" else "shingle"); b.setdefault("use", "stable" if b["crossed"] else "shed" if b["kind"] == "out" or b["walls"] == "shed" else use if b["kind"] == "main" else (near or {}).get("use", use))
    out, bad = [], 0
    for k in blocks:
        for i, b in enumerate(sorted((b for b in B if b["block"] == k), key=lambda b: (b["at"], b["kind"] != "main")), 1):
            q = Polygon(np.round(G(np.array(b["p"].exterior.coords)[:-1]), 2)); b["id"] = f"{y}-{n}-{k}-{i}"
            if not q.is_valid: print(b["id"], "crosses itself"); bad += 1; q = q.buffer(0)
            out.append(dict(id=b["id"], block=k, kind=b["kind"], poly=[[round(float(u), 2), round(float(v), 2)] for u, v in (list(q.exterior.coords)[:-1] if q.exterior.is_ccw else list(q.exterior.coords)[:0:-1])], walls=b["walls"], storeys=b["storeys"], read=b["read"], cover=b["cover"], use=b["use"], label=b["label"], **b.get("more", {})))
    B7, K7 = seven(y); T7 = STRtree([p["P"] for p in B7])
    for b in out:
        q = Polygon(b["poly"]); o = sum(q.intersection(B7[j]["P"]).area for j in T7.query(q, "intersects"))
        if o > 1: print(f"{b['id']} lies {o:.1f} m2 over a building of sheet 7"); bad += 1
    cov = np.zeros(W.shape, np.uint8); inside = cov.copy(); [cv2.fillPoly(cov, [np.array(b["p"].exterior.coords).round().astype(np.int32)], 1) for b in B]; [cv2.fillPoly(inside, [np.array(p.exterior.coords).round().astype(np.int32)], 1) for p in blocks.values() if p.geom_type == "Polygon"]
    left = cv2.morphologyEx((((W & 7) > 0) & (inside > 0) & (cv2.dilate(cov, np.ones((7, 7), np.uint8)) == 0)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)); st = cv2.connectedComponentsWithStats(left)[2][1:]
    for s in sorted(st, key=lambda s: -s[4]):
        if s[4] > 220: print(f"colour without a building: x {s[0]}-{s[0] + s[2]}, y {s[1]}-{s[1] + s[3]} ({s[4]} px)"); bad += 1
    P = lambda v: [[round(float(a), 2), round(float(b), 2)] for a, b in G(v)]; world = {k: P(np.array(p.exterior.coords)[:-1]) for k, p in blocks.items()}; around = [Polygon(v).buffer(0) for v in world.values()] + [p for _, p in K7]; streets = []
    for name, kind, line, h in H["street"]:
        w = P(line); h = h or half(w, around); streets.append(dict(name=name, centre=w, half=h, kind=kind))
        if h is None: print(f"no blocks on both sides of {name}: give its half width by hand"); bad += 1
    data = dict(year=y, sheet=n, page=H["page"][0], m=[[round(float(v), 8) for v in r] for r in G.m], fit=fit, buildings=out, streets=streets, blocks=[dict(id=k, poly=v) for k, v in world.items()], wharves=[P(v) for _, v in H["wharf"]], shore=P(H["shore"][0]) if H["shore"] else [], heights=[dict(at=P([p])[0], feet=int(f) if f == int(f) else f) for f, p in H["height"]],
                control=[dict(kind=G.kind[i], name=G.names[i], px=G.src[i].tolist(), world=G.dst[i].round(2).tolist()) for i in range(len(G.src))])
    f = OUT / str(y) / f"{n}.json"; line = lambda v: json.dumps(v, ensure_ascii=False); many = lambda v: "[\n  " + ",\n  ".join(map(line, v)) + "\n ]" if v and isinstance(v[0], (dict, list)) and v != data["m"] and v != data["shore"] else line(v)
    t = f.with_suffix(".part"); t.write_text("{\n " + ",\n ".join(f'"{k}": {many(v) if isinstance(v, list) else line(v)}' for k, v in data.items()) + "\n}\n"); t.replace(f)     # build_world.py may be reading
    put(CACHE / f"around-{y}-{n}.json", lambda t: t.write_text(json.dumps([dict(id=b["id"], kind=b["kind"], p=np.array(b["p"].exterior.coords)[:-1].round(1).tolist(), at=[round(v, 1) for v in b["p"].representative_point().coords[0]]) for b in B])))
    print(f"{f}: {len(out)} buildings ({sum(b['read'] for b in out)} read), {len(streets)} streets, {len(blocks)} blocks, {len(data['wharves'])} wharves, {len(data['heights'])} heights; {bad} things to look at")


# ---- pictures

TINT = {"wood": (90, 200, 250), "shed": (160, 160, 160), "brick": (120, 130, 240), "stone": (210, 190, 120), "concrete": (200, 170, 90)}
def crop(im, box, z): x0, y0, x1, y1 = box; return cv2.resize(im[y0:y1, x0:x1], None, fx=z, fy=z, interpolation=cv2.INTER_CUBIC)
def text(im, s, p, size=.42, col=(200, 30, 0)): p = tuple(int(v) for v in p); cv2.putText(im, s, p, 0, size, (255, 255, 255), 3, cv2.LINE_AA); cv2.putText(im, s, p, 0, size, col, 1, cv2.LINE_AA)
def ring(im, p, box, z, col, w=1, close=True): cv2.polylines(im, [((np.array(p, float) - box[:2] + .5) * z * 8).round().astype(np.int32)], close, col, w, cv2.LINE_AA, shift=3)


def view(y, n, box, out, z, bare):
    H = read(y, n); im = scan(y, n, *H["page"])[0]; o = crop(im, box, z); f = CACHE / f"around-{y}-{n}.json"
    if not bare:
        for k, p in H["block"]: ring(o, p, box, z, (200, 0, 200))
        for b in json.loads(f.read_text()) if f.exists() else []:
            if not (box[0] < b["at"][0] < box[2] and box[1] < b["at"][1] < box[3]): continue
            ring(o, b["p"], box, z, {"main": (0, 0, 230), "ext": (230, 90, 0), "out": (0, 140, 0)}[b["kind"]]); text(o, b["id"].split("-", 3)[3], ((b["at"][0] - box[0]) * z - 8, (b["at"][1] - box[1]) * z + 4), .4)
    cv2.imwrite(out, pt.ruler(o, box[0], box[1], z), [1, 90]); print(out, o.shape[1], "x", o.shape[0])


def draw(y, n, out, box, z):
    D = json.loads((OUT / str(y) / f"{n}.json").read_text()); H = read(y, n); G = Ground(y, H); im = scan(y, n, *H["page"])[0]; box = box or [0, 0, im.shape[1], im.shape[0]]; o = crop(im, box, z); f = o.copy(); q = lambda v: G.back(v)
    for b in D["buildings"]: cv2.fillPoly(f, [((q(b["poly"]) - box[:2] + .5) * z).round().astype(np.int32)], TINT[b["walls"]])
    o = cv2.addWeighted(o, .72, f, .28, 0)
    for b in D["buildings"]: ring(o, q(b["poly"]), box, z, {"main": (0, 0, 230), "ext": (230, 90, 0), "out": (0, 140, 0)}[b["kind"]], 1 if z < 1.5 else 2); c = (q([Polygon(b["poly"]).representative_point().coords[0]])[0] - box[:2]) * z; text(o, f"{b['storeys']:g}" + ("" if b["read"] else "?"), c - [8, -4], .3 + .06 * z)
    for b in D["blocks"]: ring(o, q(b["poly"]), box, z, (200, 0, 200), 2)
    for w in D["wharves"] + [D["shore"]]: ring(o, q(w), box, z, (200, 120, 0), 2, w is not D["shore"]) if w else None
    for s in D["streets"]: p = q(s["centre"]); ring(o, p, box, z, (0, 150, 0), 2, False); text(o, f"{s['name']} {s['half']}", (p[len(p) // 2] - box[:2]) * z, .5, (0, 110, 0))
    for h in D["heights"]: c = (q([h["at"]])[0] - box[:2]) * z; cv2.circle(o, tuple(int(v) for v in c), 5, (0, 0, 0), -1); text(o, f"{h['feet']} ft", c + [6, -4], .5, (0, 0, 0))
    cv2.imwrite(out, o, [1, 88]); print(out, o.shape[1], "x", o.shape[0])


def atlas(y, out, box, k):
    D = [json.loads(f.read_text()) for f in sorted((OUT / str(y)).glob("*.json"))]; B7, K7 = seven(y); P = np.array([p for d in D for b in d["blocks"] for p in b["poly"]] + [p for b in B7 for p in b["poly"]]); box = box or [*(P.min(0) - 15), *(P.max(0) + 15)]; im = np.full((int((box[3] - box[1]) * k), int((box[2] - box[0]) * k), 3), 246, np.uint8)
    q = lambda v: ((np.array(v, float) - [box[0], box[3]]) * [k, -k] * 8).round().astype(np.int32); poly = lambda v, col, edge, w=1: (cv2.fillPoly(im, [q(v)], col, cv2.LINE_AA, shift=3) if col else None, cv2.polylines(im, [q(v)], True, edge, w, cv2.LINE_AA, shift=3))
    for d in D: [poly(b["poly"], (226, 236, 240), (170, 0, 170)) for b in d["blocks"]]; [poly(w, (235, 225, 205), (150, 110, 0)) for w in d["wharves"]]; cv2.polylines(im, [q(d["shore"])], False, (170, 100, 0), 2, cv2.LINE_AA, shift=3) if d["shore"] else None
    for _, p in K7: poly(p.exterior.coords, (214, 240, 214), (120, 0, 120)) if p.geom_type == "Polygon" else None
    for b in B7: poly(b["poly"], TINT.get(b["walls"], (120, 130, 240)), (0, 0, 0))
    for d in D:
        for b in d["buildings"]: poly(b["poly"], TINT[b["walls"]], (0, 0, 200))
        for s in d["streets"]: cv2.polylines(im, [q(s["centre"])], False, (0, 150, 0), 1, cv2.LINE_AA, shift=3); text(im, s["name"], q(s["centre"])[len(s["centre"]) // 2] / 8, .4, (0, 100, 0))
    cv2.imwrite(out, im, [1, 88]); print(out, im.shape[1], "x", im.shape[0], "sheet 7 has black outlines, the others red")


if __name__ == "__main__":
    a = sys.argv[1:]; opt = {k: float(a.pop(a.index(k) + 1)) for k in ("--zoom", "--scale") if k in a}; bare = "--bare" in a; a = [v for v in a if not v.startswith("--")]; whole = lambda v: [int(c) for c in v] or None
    if a[:1] == ["trace"] and len(a) == 3: trace(int(a[1]), int(a[2]))
    elif a[:1] == ["view"] and len(a) == 8: view(int(a[1]), int(a[2]), whole(a[3:7]), a[7], opt.get("--zoom", 2.4), bare)
    elif a[:1] == ["draw"] and len(a) in (4, 8): draw(int(a[1]), int(a[2]), a[3], whole(a[4:]), opt.get("--zoom", 1.0))
    elif a[:1] == ["map"] and len(a) in (3, 7): atlas(int(a[1]), a[2], whole(a[3:]), opt.get("--scale", 4.0))
    else: print(__doc__)
