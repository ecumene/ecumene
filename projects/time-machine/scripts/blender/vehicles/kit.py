"""Joinery and smithing for the vehicle models: timbers, turned and bent parts, sheets, and what the vehicle material needs at every corner.

Models are in metres, x forward, y left, z up, with the ground at z = 0. Every corner carries a surface (skins.py), a paint slot, how
open it is to the sky, and how worn it is. `d` is the level of detail: 2 close by, 1 across the street, 0 far off.
"""
import math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon
from notices import RECTS

SKINS = ['wood', 'paint', 'iron', 'leather', 'canvas', 'rope', 'gloss', 'rubber', 'bright', 'cloth', 'fur', 'plates', 'stencil', 'hay', 'coal', 'boughs', 'bark', 'notice']
# Paint slots: 0 as it comes, 1 to 3 the vehicle's own colours, 8 and up fixed colours that the material knows (see material.ts); 19 marks reins, which come and go.
SLOT = dict(raw=0, main=1, second=2, trim=3, brass=8, black=9, cream=10, brown=11, white=12, dark=13, red=14, varnish=15, steel=16, straw=17, grey=18, reins=19, lamp=20, tail=21, inside=22, amber=23, deal=24, hay=25)
X, Y, Z = np.eye(3)
v3 = lambda *a: np.array(a, float)
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


class Section:
    """Outline of a bar, seen along it. Points come in pairs of (sideways, up) with their own outward directions; `segs` are the pairs joined by a face."""
    def __init__(s, P, N, v, segs, ring): s.P, s.N, s.v, s.segs, s.ring = np.array(P, float), np.array(N, float), np.array(v, float), segs, ring


def rect(w, h, c=0.0):
    a, b, c = w / 2, h / 2, min(c, w * .3, h * .3); P = [(a, -b + c), (a, b - c), (a - c, b), (-a + c, b), (-a, b - c), (-a, -b + c), (-a + c, -b), (a - c, -b), (a, -b + c)]; N = [(1, 0), (1, 0), (0, 1), (0, 1), (-1, 0), (-1, 0), (0, -1), (0, -1), (1, 0)]
    v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.array(P), axis=0), axis=1))]; segs = [(0, 1), (2, 3), (4, 5), (6, 7)] + ([(1, 2), (3, 4), (5, 6), (7, 8)] if c > 0 else []); return Section(P, N, v, segs, list(range(8)) if c > 0 else [0, 2, 4, 6])


def disc(r, n, ry=None, turn=0.0):
    ry = r if ry is None else ry; a = np.linspace(0, 2 * math.pi, n + 1) + turn; P = np.stack([r * np.cos(a), ry * np.sin(a)], 1); N = unit(np.stack([np.cos(a) / r, np.sin(a) / ry], 1)); return Section(P, N, np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))], [(i, i + 1) for i in range(n)], list(range(n)))


def outline(pts, crease=40.0, closed=True):
    """Any outline, counter-clockwise; corners sharper than `crease` degrees stay sharp."""
    p = np.array(pts, float); n = len(p); q = np.roll(p, -1, 0); e = unit(q - p); f = np.stack([e[:, 1], -e[:, 0]], 1); P, N, v, segs = [], [], [], []; L = 0.0; m = n if closed else n - 1; cos = math.cos(math.radians(crease))
    at = lambda i, j: unit(f[i] + f[j]) if (f[i] * f[j]).sum() > cos else None
    for i in range(m):
        a, b = at(i, (i - 1) % n) if closed or i else None, at(i, (i + 1) % n) if closed or i < m - 1 else None; k = len(P); P += [p[i], q[i]]; N += [f[i] if a is None else a, f[i] if b is None else b]; l = np.linalg.norm(q[i] - p[i]); v += [L, L + l]; L += l; segs.append((k, k + 1))
    return Section(P, N, v, segs, [i * 2 for i in range(m)] + ([] if closed else [2 * m - 1]))


class Build:
    """The triangles of one part of a vehicle at one level of detail."""
    def __init__(s, d, seed=1): s.d, s.rng, s.V, s.N, s.UV, s.S, s.F, s.n = d, np.random.default_rng(seed), [], [], [], [], [], 0; s.look = dict(skin='wood', slot='raw', wear=.3)

    def put(s, V, N, UV, F, skin=None, slot=None, wear=None, ao=1.0):
        """Take in triangles. Each is turned so that its front is on the side its normals point to."""
        V, N, F = np.asarray(V, float), unit(np.asarray(N, float)), np.array(F, int).reshape(-1, 3); k = len(V); q = s.look; skin, slot, wear = skin or q['skin'], slot if slot is not None else q['slot'], q['wear'] if wear is None else wear
        g = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); ok = np.linalg.norm(g, axis=1) > 1e-11; F, g = F[ok], g[ok]; back = (g * N[F].mean(1)).sum(1) < 0; F[back] = F[back][:, ::-1]
        S = np.zeros((k, 4)); S[:, 0] = SKINS.index(skin); S[:, 1] = SLOT[slot] if isinstance(slot, str) else slot; S[:, 2] = ao; S[:, 3] = wear
        UV = np.asarray(UV, float); s.V.append(V); s.N.append(N); s.UV.append(UV - 2 * np.round(UV.mean(0) / 2)); s.S.append(S); s.F.append(F + s.n); s.n += k

    # ---- bars ----
    def sweep(s, path, sec, up=Z, scale=None, caps=(True, True), end=0.0, u0=None, uv=None, **k):
        """A bar of constant or tapering section along a path. `end` chamfers its ends."""
        p = np.array(path, float); m = len(p); t = np.empty_like(p); t[1:-1] = p[2:] - p[:-2]; t[0], t[-1] = p[1] - p[0], p[-1] - p[-2]; t = unit(t); up = np.broadcast_to(np.asarray(up, float), p.shape); a = unit(np.cross(t, up)); b = np.cross(a, t)
        sc = np.ones((m, 2)) if scale is None else np.asarray(scale, float).reshape(m, -1) * np.ones((1, 2)); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; q = p.copy()
        if end: q[0] += t[0] * end; q[-1] -= t[-1] * end
        ring = lambda i, o, g: o + a[i] * (sec.P[:, :1] * sc[i, 0] * g) + b[i] * (sec.P[:, 1:] * sc[i, 1] * g); nr = lambda i: a[i] * sec.N[:, :1] + b[i] * sec.N[:, 1:]
        K = len(sec.P); u0 = s.rng.random() * 3 if u0 is None else u0; v0 = s.rng.random() * 3; V = np.concatenate([ring(i, q[i], 1) for i in range(m)]); N = np.concatenate([nr(i) for i in range(m)]); UV = np.concatenate([np.stack([np.full(K, u0 + L[i]), v0 + sec.v], 1) for i in range(m)])
        if uv == 'rope': r = np.abs(sec.P).max(); UV = np.concatenate([np.stack([sec.v / sec.v[-1] * .2, np.full(K, L[i] * .2 / (2 * math.pi * r * sc[i, 0]))], 1) for i in range(m)])
        F = [f for i in range(m - 1) for x, y in sec.segs for f in ((i * K + x, (i + 1) * K + x, (i + 1) * K + y), (i * K + x, (i + 1) * K + y, i * K + y))]
        half = max(1e-6, np.abs(sec.P).max()); g = 1 - min(.5, end / half) if end else 1; V, N, UV = [V], [N], [UV]; n = m * K; r = sec.ring
        for e, i, sg in ((0, 0, -1), (1, m - 1, 1)):
            if not caps[e]: continue
            V.append(ring(i, p[i], g)); N.append(np.tile(t[i] * sg, (K, 1))); UV.append(np.stack([np.full(K, u0 + L[i] + .02 * sg), v0 + sec.v], 1))
            if end: F += [f for y, z in sec.segs for f in ((i * K + y, n + y, n + z), (i * K + y, n + z, i * K + z))]
            F += [(n + r[0], n + r[j], n + r[j + 1]) for j in range(1, len(r) - 1)]; n += K
        s.put(np.concatenate(V), np.concatenate(N), np.concatenate(UV), F, **k)

    def timber(s, a, b, w, h, up=Z, c=.006, taper=1.0, sag=0.0, **k):
        """A squared timber from a to b, w wide and h deep, edges eased; `taper` is its size at b, `sag` bends it down in the middle."""
        a, b = np.asarray(a, float), np.asarray(b, float); c = c if s.d == 2 else 0
        n = 2 if taper == 1 and not sag else 3 if s.d < 2 else 5; t = np.linspace(0, 1, n)[:, None]; p = a + (b - a) * t; p[:, 2] -= sag * 4 * t[:, 0] * (1 - t[:, 0]); s.sweep(p, rect(w, h, c), up, scale=1 + (taper - 1) * t, end=c, **k)

    def rod(s, path, r, n=8, scale=None, caps=(False, False), up=Z, **k):
        """Round iron or a pole. `n` sides close by, fewer further off."""
        p = np.array(path, float); t = p[-1] - p[0]; up = X if abs(unit(t)[2]) > .92 and up is Z else up
        s.sweep(p, disc(r, max(3, n if s.d == 2 else n // 2 + 1 if s.d else 3)), up, scale=scale, caps=caps, **k)

    def strap(s, path, w, t, up=Z, **k):
        """Flat iron or leather that lies on its side: `w` across, `t` thick, its flat facing `up`."""
        s.sweep(path, rect(w, t), up, **k)

    # ---- turned parts ----
    def lathe(s, prof, o, axis=Y, n=16, crease=35.0, grain='around', arc=2 * math.pi, start=0.0, **k):
        """Turn a profile of (radius, distance along the axis) about an axis; the outside is on the left going along the axis."""
        q = np.array(prof, float); e = unit(np.diff(q, axis=0)); f = np.stack([e[:, 1], -e[:, 0]], 1); cos = math.cos(math.radians(crease)); R, M, W = [], [], []; L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; segs = []
        for i in range(len(e)):
            a = unit(f[i] + f[i - 1]) if i and (f[i] * f[i - 1]).sum() > cos else f[i]; b = unit(f[i] + f[i + 1]) if i < len(e) - 1 and (f[i] * f[i + 1]).sum() > cos else f[i]
            segs.append((len(R), len(R) + 1)); R += [q[i], q[i + 1]]; M += [a, b]; W += [L[i], L[i + 1]]
        R, M, W = np.array(R), np.array(M), np.array(W); axis = unit(np.asarray(axis, float)); a = unit(np.cross(axis, X if abs(axis[0]) < .9 else Z)); b = np.cross(axis, a); K = len(R); th = start + np.linspace(0, arc, n + 1); rm = max(1e-3, np.abs(R[:, 0]).max()); u0, v0 = s.rng.random(2) * 3
        dirs = np.cos(th)[:, None] * a + np.sin(th)[:, None] * b; V = np.concatenate([np.asarray(o, float) + dv * R[:, :1] + axis * R[:, 1:] for dv in dirs]); N = np.concatenate([dv * M[:, :1] + axis * M[:, 1:] for dv in dirs])
        UV = np.concatenate([np.stack([np.full(K, u0 + t * rm), v0 + W], 1) for t in th]); UV = UV[:, ::-1] if grain == 'along' else UV; F = []
        for i in range(n):
            for x, y in segs:
                A, B, C, D = i * K + x, i * K + y, (i + 1) * K + y, (i + 1) * K + x
                if R[y, 0] > 1e-6: F.append((A, B, C))
                if R[x, 0] > 1e-6: F.append((A, C, D))
        s.put(V, N, UV, F, **k)

    # ---- sheets ----
    def sheet(s, P, uv=None, thick=0.0, flip=False, closed=False, crease=None, swap=False, **k):
        """A smooth surface through a grid of points (rows, columns, 3). With `thick` it has a back and edges."""
        P = np.asarray(P, float); a, b = P.shape[:2]
        if closed: P = np.concatenate([P, P[:, :1]], 1); b += 1
        du = np.gradient(P, axis=0); dv = np.gradient(P, axis=1)
        if closed: dv[:, 0] = dv[:, -1] = (P[:, 1] - P[:, -2]) / 2
        N = np.cross(du, dv); bad = np.linalg.norm(N, axis=-1) < 1e-9
        if bad.any(): c = P.mean((0, 1)); N[bad] = (P - c)[bad] * (-1 if flip else 1) + (0, 0, 1e-9)
        N = unit(N) * (-1 if flip else 1)
        if uv is None: U = np.concatenate([np.zeros((1, b)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1), 0)]).mean(1, keepdims=True) * np.ones((1, b)); W = np.concatenate([np.zeros((a, 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=-1), 1)], 1); uv = np.stack([U, W], -1) + s.rng.random(2) * 3; uv = uv[..., ::-1] if swap else uv
        i, j = np.meshgrid(np.arange(a - 1), np.arange(b - 1), indexing='ij'); q = (i * b + j).ravel(); F = np.concatenate([np.stack([q, q + b, q + b + 1], 1), np.stack([q, q + b + 1, q + 1], 1)]); s.put(P.reshape(-1, 3), N.reshape(-1, 3), uv.reshape(-1, 2), F, **k)
        if thick:
            s.put((P - N * thick).reshape(-1, 3), -N.reshape(-1, 3), uv.reshape(-1, 2), F, **k)
            for A, M, w, c in ((P[0], N[0], uv[0], P[1]), (P[:, -1], N[:, -1], uv[:, -1], P[:, -2]), (P[-1], N[-1], uv[-1], P[-2]), (P[:, 0], N[:, 0], uv[:, 0], P[:, 1])):
                n = len(A); e = unit(A - c); x = np.arange(n - 1); s.put(np.concatenate([A, A - M * thick]), np.concatenate([e, e]), np.concatenate([w, w + thick]), np.concatenate([np.stack([x, n + x, n + x + 1], 1), np.stack([x, n + x + 1, x + 1], 1)]), **k)

    def slab(s, pts, o, a, b, thick, holes=(), crease=30.0, both=True, u0=None, turn=False, **k):
        """A flat piece cut to an outline, with holes: points are (along a, along b) from o; it is `thick` towards a x b."""
        o, a, b = np.asarray(o, float), unit(np.asarray(a, float)), unit(np.asarray(b, float)); n = np.cross(a, b); rings = [np.array(pts, float)] + [np.array(h, float) for h in holes]; area = lambda r: .5 * (r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1]).sum()
        rings = [r[::-1] if (area(r) < 0) == (i == 0) else r for i, r in enumerate(rings)]; Q = np.concatenate(rings); F = np.array(tessellate_polygon([[Vector((x, y, 0)) for x, y in r] for r in rings])); t = Q[F]; g = (t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1]); F = F[np.abs(g) > 1e-10]
        P = o + Q[:, :1] * a + Q[:, 1:] * b; w = Q[:, ::-1] if turn else Q; w = w + (s.rng.random(2) * 3 if u0 is None else u0); s.put(P + n * thick, np.tile(n, (len(P), 1)), w, F, **k)
        if both: s.put(P, np.tile(-n, (len(P), 1)), w, F, **k)
        for r in rings:
            sec = outline(r, crease); R = o + sec.P[:, :1] * a + sec.P[:, 1:] * b; M = sec.N[:, :1] * a + sec.N[:, 1:] * b; c = len(R); f = [z for x, y in sec.segs for z in ((x, y, c + y), (x, c + y, c + x))]; w = np.stack([sec.v, 0 * sec.v], 1) + s.rng.random(2) * 3; s.put(np.concatenate([R, R + n * thick]), np.concatenate([M, M]), np.concatenate([w, w + [0, thick]]), f, **k)

    def board(s, name, o, a, b, w, h, **k):
        """A lettered board (notices.py), w wide along a and h high along b, its middle at o, looking towards a x b."""
        o, a, b = (np.asarray(q, float) for q in (o, a, b)); n = np.cross(a, b); x0, y0, x1, y1 = (q / 512 for q in RECTS[name]); P = [o + a * w * i + b * h * j for j in (-.5, .5) for i in (-.5, .5)]; s.put(P, [n] * 4, [(x0, 1 - y1), (x1, 1 - y1), (x0, 1 - y0), (x1, 1 - y0)], [(0, 1, 3), (0, 3, 2)], **dict(skin='notice', slot='raw', wear=.1) | k)

    def letters(s, text, o, a, b, h, face='Times New Roman Bold', **k):
        """Painted letters with capitals h high, as flat shapes along a with b up, their middle at o."""
        import bpy
        c = bpy.data.curves.new('text', 'FONT'); c.font = bpy.data.fonts.load(f'/System/Library/Fonts/Supplemental/{face}.ttf', check_existing=True); c.resolution_u = 1 if s.d < 2 else 2; out = []
        for t in ('H', text): c.body = t; q = bpy.data.objects.new('text', c); m = q.to_mesh(); m.calc_loop_triangles(); out.append((np.array([v.co[:2] for v in m.vertices]), [tuple(f.vertices) for f in m.loop_triangles])); bpy.data.objects.remove(q)
        (H, _), (V, F) = out; V = (V - [(V[:, 0].min() + V[:, 0].max()) / 2, np.ptp(H[:, 1]) / 2]) * h / np.ptp(H[:, 1]); a, b = np.asarray(a, float), np.asarray(b, float); s.put(np.asarray(o, float) + V[:, :1] * a + V[:, 1:] * b, np.tile(np.cross(a, b), (len(V), 1)), V + s.rng.random(2) * 3, F, **k)

    def rivets(s, P, n, r=.011, **k):
        """Rivet heads at the points P: four low faces each, shaded as if round."""
        P = np.asarray(P, float); n = unit(np.asarray(n, float)); a = unit(np.cross(n, Z if abs(n[2]) < .8 else X)); q = np.stack([a, np.cross(n, a)]); q = np.concatenate([q, -q]); m = len(P); V = np.concatenate([P[:, None] + q * r, P[:, None] + n * r * .6], 1).reshape(-1, 3); N = np.tile(np.concatenate([q * .8 + n * .6, n[None]]), (m, 1))
        s.put(V, N, V[:, [0, 2]] + V[:, [1]], (np.arange(m)[:, None, None] * 5 + np.array([(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)])).reshape(-1, 3), **k)

    def wisps(s, c, half, n, size, wide=.012, lift=.5, seed=0, **k):
        """Stalks or twigs that stand out all over a rounded heap, so its edge is not a smooth line."""
        r = np.random.default_rng(seed); a, e = r.uniform(0, 2 * math.pi, n), np.arcsin(r.uniform(-.35, 1, n)); o = np.stack([np.cos(a) * np.cos(e), np.sin(a) * np.cos(e), np.sin(e)], 1); p = np.asarray(c, float) + o * np.asarray(half) * r.uniform(.90, 1.0, (n, 1)); t = unit(o * lift + r.normal(0, .55, (n, 3))); L = r.uniform(*size, (n, 1)); w = unit(np.cross(t, o + r.normal(0, .2, (n, 3)))) * wide; V = np.stack([p - w, p + w, p + t * L], 1).reshape(-1, 3); q = r.random((n, 1, 2)) * 3; uv = (q + np.array([(0, 0), (.03, 0), (.015, .3)])).reshape(-1, 2); f = np.arange(3 * n).reshape(-1, 3); N = np.repeat(unit(o + (0, 0, .4)), 3, 0); s.put(V, N, uv, f, **k); s.put(V - N * .001, -N, uv, f, **k)

    def blob(s, c, half, square=.6, lumpy=.0, n=None, seed=0, turn=0.0, floor=None, **k):
        """A stuffed thing: sack, cushion, bundle. `square` 1 is an egg, smaller is boxier."""
        n = n or (14 if s.d == 2 else 8 if s.d else 5); m = n // 2 + 1; r = np.random.default_rng(seed); th = np.linspace(0, 2 * math.pi, n + 1)[:-1]; ph = np.linspace(-math.pi / 2, math.pi / 2, m); f = lambda x, e: np.sign(x) * np.abs(x) ** e; cp, sp = f(np.cos(ph), square), f(np.sin(ph), square); D = np.stack([np.outer(cp, f(np.cos(th), square)), np.outer(cp, f(np.sin(th), square)), np.outer(sp, np.ones(n))], -1)
        if lumpy: D *= 1 + lumpy * sum(np.sin(D @ r.normal(0, 3.5, 3) + r.random() * 6) for _ in range(4))[..., None] / 2
        P = D * np.asarray(half); co, si = math.cos(turn), math.sin(turn); P = np.stack([P[..., 0] * co - P[..., 1] * si, P[..., 0] * si + P[..., 1] * co, P[..., 2]], -1) + np.asarray(c, float)
        if floor is not None: P[..., 2] = np.maximum(P[..., 2], floor)
        s.sheet(P, closed=True, flip=True, **k)

    def mesh(s, V, F, uv=None, crease=40.0, box=None, **k):
        """Any triangles or quads; normals are smoothed across edges flatter than `crease`, texture laid on from the side each face looks to."""
        V = np.asarray(V, float); T = np.array([t for f in F for t in ([f] if len(f) == 3 else [(f[0], f[1], f[2]), (f[0], f[2], f[3])])]); a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]; g = np.cross(b - a, c - a); ar = np.linalg.norm(g, axis=1); T, g = T[ar > 1e-12], g[ar > 1e-12]; f = unit(g)
        corner = T.ravel(); face = np.repeat(np.arange(len(T)), 3); order = np.argsort(corner, kind='stable'); start = np.searchsorted(corner[order], np.arange(len(V) + 1)); N = np.zeros((len(corner), 3)); cos = math.cos(math.radians(crease))
        for i in range(len(V)):
            w = order[start[i]:start[i + 1]]
            if len(w): fi = face[w]; near = f[fi] @ f[fi].T > cos; N[w] = near @ g[fi]
        N = unit(N)
        if uv is None: ax = np.abs(f).argmax(1)[face]; q = V[corner]; w = np.where(ax[:, None] == 0, q[:, [1, 2]], np.where(ax[:, None] == 1, q[:, [0, 2]], q[:, [0, 1]])); w = w + s.rng.random(2) * 3
        else: w = np.asarray(uv, float)[corner]
        key = np.concatenate([corner[:, None], np.round(N * 200).astype(int), np.round(w * 2000).astype(int)], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); s.put(V[corner[first]], N[first], w[first], inv.reshape(-1, 3), **k)

    # ---- joining ----
    def add(s, o, M=None):
        """Put another part's triangles in this one, moved by a 4 x 4 matrix."""
        V, N, UV, S, F = o.arrays(); M = np.eye(4) if M is None else M; R = M[:3, :3]; s.V.append(V @ R.T + M[:3, 3]); s.N.append(unit(N @ np.linalg.inv(R))); s.UV.append(UV); s.S.append(S.copy()); s.F.append((F[:, ::-1] if np.linalg.det(R) < 0 else F) + s.n); s.n += len(V)

    def mark(s): return len(s.V)
    def mirror(s, since):
        """Repeat everything made after `since` on the other side (y to -y)."""
        for i in range(since, len(s.V)):
            f = [1, -1, 1]; V = s.V[i]; s.V.append(V * f); s.N.append(s.N[i] * f); s.UV.append(s.UV[i]); s.S.append(s.S[i].copy()); lo = sum(len(x) for x in s.V[:i]); s.F.append(s.F[i][:, ::-1] - lo + s.n); s.n += len(V)
    def move(s, since, M):
        for i in range(since, len(s.V)): s.V[i] = s.V[i] @ M[:3, :3].T + M[:3, 3]; s.N[i] = unit(s.N[i] @ np.linalg.inv(M[:3, :3]))

    def arrays(s): return (np.concatenate(s.V), np.concatenate(s.N), np.concatenate(s.UV), np.concatenate(s.S), np.concatenate(s.F)) if s.V else (np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 2)), np.zeros((0, 4)), np.zeros((0, 3), int))
    @property
    def tris(s): return sum(len(f) for f in s.F)


def place(x=0, y=0, z=0, yaw=0.0, pitch=0.0, roll=0.0, scale=(1, 1, 1)):
    """A move as a 4 x 4 matrix; angles in degrees, pitch nose up."""
    a, b, c = (math.radians(t) for t in (yaw, -pitch, roll)); Rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); Ry = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]]); Rx = np.array([[1, 0, 0], [0, math.cos(c), -math.sin(c)], [0, math.sin(c), math.cos(c)]])
    M = np.eye(4); M[:3, :3] = Rz @ Ry @ Rx @ np.diag(scale); M[:3, 3] = x, y, z; return M


def bezier(p0, p1, p2, p3, n=8): t = np.linspace(0, 1, n)[:, None]; return (1 - t) ** 3 * np.asarray(p0, float) + 3 * (1 - t) ** 2 * t * np.asarray(p1, float) + 3 * (1 - t) * t * t * np.asarray(p2, float) + t ** 3 * np.asarray(p3, float)


def spline(pts, n=24, closed=False):
    """A smooth line through points, evenly spaced."""
    p = np.array(pts, float); p = np.concatenate([p[-1:], p, p[:2]]) if closed else np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]]); out = []
    for i in range(1, len(p) - 2):
        a, b, c, e = p[i - 1:i + 3]; t = np.linspace(0, 1, 16, endpoint=False)[:, None]; out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t ** 2 + (3 * b - a - 3 * c + e) * t ** 3))
    q = np.concatenate(out + [p[-2:-1]]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; w = np.linspace(0, L[-1], n, endpoint=not closed); return np.stack([np.interp(w, L, q[:, i]) for i in range(q.shape[1])], 1)


_dirs = None
def openness(parts, reach=.9, rays=40, ground=True):
    """How open every corner is, 0 to 1, by casting rays among all the parts where they stand. parts: [(Build, matrix, keep)]."""
    global _dirs
    if _dirs is None: k = np.arange(rays) + .5; z = np.sqrt(1 - k / rays); th = math.pi * (1 + 5 ** .5) * k; r = np.sqrt(1 - z * z); _dirs = np.stack([r * np.cos(th), r * np.sin(th), z], 1)
    P, T, n = [], [], 0
    for b, M, _ in parts: V, _, _, _, F = b.arrays(); P.append(V @ M[:3, :3].T + M[:3, 3]); T.append(F + n); n += len(V)
    if ground: P.append(np.array([[-30, -30, 0], [30, -30, 0], [30, 30, 0], [-30, 30, 0]], float)); T.append(np.array([[0, 1, 2], [0, 2, 3]]) + n)
    tree = BVHTree.FromPolygons(np.concatenate(P).tolist(), np.concatenate(T).tolist(), all_triangles=True)
    for b, M, keep in parts:
        if not keep: continue
        V, N, _, S, _ = b.arrays(); W = V @ M[:3, :3].T + M[:3, 3]; Nw = unit(N @ np.linalg.inv(M[:3, :3])); key = np.concatenate([np.round(W * 400), np.round(Nw * 6)], 1).astype(int); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); a = np.empty(len(first))
        for j, i in enumerate(first):
            nn = Nw[i] if Nw[i].any() else Z; t = np.cross(nn, X if abs(nn[0]) < .8 else Y); t /= np.linalg.norm(t); bt = np.cross(nn, t); o = Vector(W[i] + nn * .003); hit = 0.0
            for d in _dirs @ np.stack([t, bt, nn]):
                h = tree.ray_cast(o, Vector(d), reach)[3]
                if h is not None: hit += 1 - (h / reach) ** 1.5 * .8
            a[j] = 1 - hit / len(_dirs)
        a = np.clip(a, .06, 1)[inv.ravel()]; i = 0
        for q in b.S: q[:, 2] = a[i:i + len(q)]; i += len(q)
