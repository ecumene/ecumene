"""A small mesh builder for ships and landmarks, run in Blender's Python for its ray casting.

Points are x forward, y up from the water, z to starboard, in metres. Every vertex has a normal, a place on its texture in metres, a layer of the
texture array of skins.py, the part of the ship whose paint it takes, and how much of the sky it sees past the rest of the ship. The order of layers and paints is that of kit.ts."""
import math
import numpy as np
SKINS = ["planks", "timber", "hull", "plates", "deck", "canvas", "iron", "rope", "crib", "fish", "lumps", "clapboard", "roof", "concrete", "stone", "painted", "barrel", "ribbed", "glass", "stack"]
PARTS = ["bare", "hull", "trim", "house", "deck", "funnel", "bottom", "spar", "sail"]
V = lambda *a: np.array(a, float)
unit = lambda a: np.asarray(a, float) / max(1e-9, float(np.linalg.norm(a)))


class Shape:
    """`fine` is 2 for a ship alongside, 1 across the harbour, 0 far away, where thin things become lines."""
    def __init__(s, fine=2): s.fine = fine; s.P, s.N, s.U, s.K, s.I = [], [], [], [], []; s.count = 0; s.L = dict(P=[], D=[], U=[], K=[], I=[]); s.lines = 0; s.use("painted", "hull")
    def use(s, skin, part="bare"): s.k = (SKINS.index(skin), PARTS.index(part)); return s

    def add(s, P, N, U, I):
        P, N, U, I = (np.asarray(v, float) for v in (P, N, U, I)); I = I.astype(int).reshape(-1, 3)
        # triangles turn the way their normals point
        a, b, c = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]; g = np.cross(b - a, c - a); keep = np.linalg.norm(g, axis=1) > 1e-7; I, g = I[keep], g[keep]; back = (g * N[I].sum(1)).sum(1) < 0; I[back] = I[back][:, [0, 2, 1]]
        s.P.append(P); s.N.append(N); s.U.append(U); s.K.append(np.tile(s.k, (len(P), 1))); s.I.append(I + s.count); s.count += len(P)

    def face(s, pts, along=None, out=None):
        """Flat polygon; its boards run `along`; its front looks towards `out`."""
        P = np.array(pts, float); n = np.zeros(3)
        for i in range(len(P)): n += np.cross(P[i] - P[0], P[(i + 1) % len(P)] - P[0])
        n = unit(n)
        if out is not None and n @ out < 0: n = -n
        u = unit(P[1] - P[0] if along is None else along); u = unit(u - n * (u @ n)); v = np.cross(n, u); s.add(P, np.tile(n, (len(P), 1)), np.c_[P @ u, P @ v], [(0, i, i + 1) for i in range(1, len(P) - 1)])

    def grid(s, P, away=None, U=None, close=False, flat=False):
        """Smooth surface through an m x n array of points, facing away from `away` (a point, or an axis given as 'x')."""
        P = np.asarray(P, float); m, n = P.shape[:2]
        if U is None: du = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]; dv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2).mean(0))]; U = np.stack(np.meshgrid(du, dv, indexing="ij"), -1)
        ga, gb = np.gradient(P, axis=0), np.gradient(P, axis=1)
        if close == "u": ga[0] = ga[-1] = (P[1] - P[-2]) / 2
        if close == "v": gb[:, 0] = gb[:, -1] = (P[:, 1] - P[:, -2]) / 2
        N = np.cross(ga, gb); L = np.linalg.norm(N, axis=2, keepdims=True); N = N / np.maximum(L, 1e-9)
        bad = L[..., 0] < 1e-9
        if bad.any(): N[bad] = unit(N[~bad].mean(0))
        if away is not None:
            ref = P * V(1, 0, 0) if isinstance(away, str) else np.asarray(away, float)
            if ((P - ref) * N).sum() < 0: N = -N
        q = lambda i, j: i * n + j; I = [t for i in range(m - 1) for j in range(n - 1) for t in ((q(i, j), q(i + 1, j), q(i + 1, j + 1)), (q(i, j), q(i + 1, j + 1), q(i, j + 1)))]
        s.add(P.reshape(-1, 3), N.reshape(-1, 3), np.asarray(U, float).reshape(-1, 2), I)

    def beam(s, a, b, wide, tall, up=(0, 1, 0), ends=True):
        a, b = V(*a), V(*b); d = unit(b - a); z = unit(np.cross(d, up)); y = np.cross(z, d)
        if s.fine == 0 and max(wide, tall) < .3: return s.line([a, b], (wide + tall) / 2)
        c = [z * wide / 2 * p + y * tall / 2 * q for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for i in range(4): p, q = c[i], c[(i + 1) % 4]; s.face([a + p, b + p, b + q, a + q], d, p + q)
        if ends: s.face([a + p for p in c], z, -d); s.face([b + p for p in c], z, d)

    def box(s, x0, x1, y0, y1, z0, z1, top=True, bottom=False, along=(1, 0, 0)):
        for z, o in ((z0, -1), (z1, 1)): s.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], (1, 0, 0), (0, 0, o))
        for x, o in ((x0, -1), (x1, 1)): s.face([(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)], (0, 0, 1), (o, 0, 0))
        if top: s.face([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], along, (0, 1, 0))
        if bottom: s.face([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], along, (0, -1, 0))

    def pole(s, a, b, r0, r1=None, sides=8, cap=True, foot=False, staves=False):
        a, b = V(*a), V(*b); r1 = r0 if r1 is None else r1
        if s.fine == 0 and max(r0, r1) < .3: return s.line([a, b], r0 + r1)
        n = max(4, sides if s.fine == 2 else (sides + 1) // 2); d = unit(b - a); x = unit(np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0))); y = np.cross(d, x); t = np.linspace(0, 2 * math.pi, n + 1); ring = np.cos(t)[:, None] * x + np.sin(t)[:, None] * y; L = np.linalg.norm(b - a); w = t * max(r0, r1)
        U = np.concatenate([np.c_[w, 0 * w], np.c_[w, 0 * w + L]]) if staves else np.concatenate([np.c_[0 * w, w], np.c_[0 * w + L, w]])
        s.add(np.concatenate([a + ring * r0, b + ring * r1]), np.concatenate([ring, ring]), U, [q for i in range(n) for q in ((i, i + 1, n + 2 + i), (i, n + 2 + i, n + 1 + i))])
        if cap: s.face(b + ring[:-1] * r1, x, d)
        if foot: s.face(a + ring[:-1] * r0, x, -d)

    def turned(s, at, profile, sides=10, axis=(0, 1, 0), cap=True):
        """A lathe shape: (radius, distance along the axis)."""
        n = max(5, sides if s.fine == 2 else (sides + 1) // 2); d = unit(axis); x = unit(np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0))); y = np.cross(d, x); t = np.linspace(0, 2 * math.pi, n + 1); P = np.array([[V(*at) + d * h + (x * math.cos(q) + y * math.sin(q)) * r for q in t] for r, h in profile]); big = max(r for r, _ in profile)
        U = np.array([[(q * big, h) for q in t] for r, h in profile]); s.grid(P, away=V(*at) + d * np.mean([h for _, h in profile]), U=U, close="v")
        if cap and profile[-1][0] > .02: s.face(P[-1][:-1], x, d)

    def line(s, pts, thick, skin=None, part=None):
        """A rope, rail or thin spar for the rope material."""
        P = np.array(pts, float); d = np.gradient(P, axis=0) if len(P) > 1 else P; d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9); at = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; k = (s.k[0] if skin is None else SKINS.index(skin), s.k[1] if part is None else PARTS.index(part)); n = s.lines; L = s.L
        for p, q, u in zip(P, d, at):
            for e in (-1, 1): L["P"].append(p); L["D"].append((*q, e)); L["U"].append((u, 0)); L["K"].append((*k, 255, max(1, min(255, round(thick / 2 / .25 * 255)))))
        for i in range(len(P) - 1): a = n + 2 * i; L["I"].extend([(a, a + 2, a + 3), (a, a + 3, a + 1)])
        s.lines += 2 * len(P)

    def rope(s, a, b, thick=.03, sag=0., part="bare"):
        a, b = V(*a), V(*b); n = 7 if sag > .05 and s.fine == 2 else 2; t = np.linspace(0, 1, n)[:, None]; s.line(a + (b - a) * t - V(0, 1, 0) * sag * 4 * t * (1 - t), thick, "rope", part)

    def rail(s, pts, high=1.0, bars=3, every=1.6, part="house", close=False):
        """Iron stanchions and rails round the edge of a deck."""
        if s.fine == 0: return
        P = [V(*p) for p in pts] + ([V(*pts[0])] if close else []); bars = bars if s.fine == 2 else 2
        for k in range(1, bars + 1): s.line([p + V(0, high * k / bars, 0) for p in P], .035 if k == bars else .022, "painted", part)
        for a, b in zip(P, P[1:]):
            L = np.linalg.norm(b - a); n = max(1, round(L / (every if s.fine == 2 else every * 2)))
            for i in range(n): p = a + (b - a) * i / n; s.line([p, p + V(0, high, 0)], .035, "painted", part)

    def bake(s, rays=40, reach=14., seed=1):
        """Finish the mesh: how much sky each vertex sees. Asked from a step inside its faces, for the corners of a wall lie under the eaves and on the deck and would darken the whole of it."""
        from mathutils import Vector
        from mathutils.bvhtree import BVHTree
        P, N, U, K, I = (np.concatenate(v) for v in (s.P, s.N, s.U, s.K, s.I)); tree = BVHTree.FromPolygons([Vector(p) for p in P], I.tolist()); rng = np.random.default_rng(seed)
        z = np.sqrt((np.arange(rays) + .5) / rays); t = np.arange(rays) * 2.39996; r = np.sqrt(1 - z * z); D = np.c_[r * np.cos(t), r * np.sin(t), z]; shade = np.empty(len(P)); seen = {}
        T = P[I]; big = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1)[:, None] + 1e-9; into, w = np.zeros_like(P), np.full((len(P), 1), 1e-9)
        for k in range(3): np.add.at(into, I[:, k], (T.mean(1) - T[:, k]) * big); np.add.at(w, I[:, k], big)
        into /= w; far = np.linalg.norm(into, axis=1, keepdims=True); into *= np.minimum(.5, .9 / np.maximum(far, 1e-6))
        for i, (p, n) in enumerate(zip(P, N)):
            key = (*np.round(p, 2), *np.round(n, 1))
            if key not in seen:
                x = unit(np.cross(n, (0, 1, 0) if abs(n[1]) < .9 else (1, 0, 0))); y = np.cross(n, x); a = rng.random() * 6.28; ca, sa = math.cos(a), math.sin(a); R = [Vector(x * (d[0] * ca - d[1] * sa) + y * (d[0] * sa + d[1] * ca) + n * d[2]) for d in D]
                # inside a flat wall, or at the point itself where the surface curves away and the step would end within the hull
                seen[key] = max(sum(tree.ray_cast(Vector(q), d, reach)[0] is None for d in R) for q in (p + into[i] + n * .035, p + n * .035)) / rays
            shade[i] = seen[key]
        return dict(P=P, N=N, U=U, K=np.c_[K, np.round(np.clip(shade, .08, 1) * 255), np.zeros(len(P))], I=I)


def pack(shapes, out, name):
    """Write shapes ({name: [solid, lines] by detail}) as name.bin and name.json. Per vertex: place 3 x int16, spare; normal 4 x int8; texture 2 x int16 in 128ths of a metre; skin 4 x uint8. Lines have direction and side in place of the normal."""
    import json
    raw, info = bytearray(), {}
    def put(P, N, U, K, I):
        P, U, I = np.asarray(P, float), np.asarray(U, float), np.asarray(I, int); scale = max(1e-6, float(np.abs(P).max()) / 32000); at = len(raw); U = U - np.floor(U.min(0) / 12) * 12
        for a in (np.c_[np.round(P / scale), np.zeros(len(P))].astype("<i2"), np.round(np.c_[N, np.zeros(len(P))][:, :4] * 127).astype("i1"), np.clip(np.round(U * 128), -32768, 32767).astype("<i2"), np.asarray(K).astype("u1"), I.astype("<u2")): raw.extend(a.tobytes())
        while len(raw) % 4: raw.append(0)
        assert len(P) < 65536; return [at, len(P), I.size, round(scale, 8)]
    for n, details in shapes.items(): info[n] = [[put(**s) if s else None, put(l["P"], l["D"], l["U"], l["K"], l["I"]) if l["P"] else None] for s, l in details]
    (out / f"{name}.bin").write_bytes(raw); (out / f"{name}.json").write_text(json.dumps(info, separators=(",", ":"))); return info, len(raw)
