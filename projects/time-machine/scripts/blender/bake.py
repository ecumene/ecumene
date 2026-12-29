"""Bake all garment pieces of one person into a single texture atlas: colour, normal and occlusion/roughness/metal.

The normal map holds the difference between the fine draped cloth and the coarse mesh, in the tangent frame three.js derives
from UVs (no tangents needed in the file), or, for a piece made with smooth=True, in averaged frames that the file must carry. Occlusion comes from the distance field of the dressed body.
"""
import numpy as np
from numba import njit
from scipy import ndimage
from scipy.spatial import cKDTree
from tailor import metric


# ---------------------------------------------------------------- packing
def _skyline(sz, W, H):
    order = sorted(range(len(sz)), key=lambda i: (-sz[i][1], -sz[i][0])); sky = [[0, 0, W]]; pos = [None] * len(sz)
    for i in order:
        w, h = sz[i]; best = None
        for k in range(len(sky)):
            x = sky[k][0]
            if x + w > W: break
            y, rem, j = 0, w, k
            while rem > 0: y = max(y, sky[j][1]); rem -= sky[j][2]; j += 1
            if y + h <= H and (best is None or (y + h, x) < best[:2]): best = (y + h, x, y)
        if best is None: return None
        t, x, y = best; pos[i] = (x, y); new = []
        for a, b, c in sky:                                   # replace the covered part of the skyline
            if a + c <= x or a >= x + w: new.append([a, b, c]); continue
            if a < x: new.append([a, b, x - a])
            if a + c > x + w: new.append([x + w, b, a + c - x - w])
        new.append([x, t, w]); new.sort(); sky = [new[0]]
        for s in new[1:]:
            if s[1] == sky[-1][1]: sky[-1][2] += s[2]
            else: sky.append(s)
    return pos


def pack(sizes, size, pad=5):
    """Largest common scale (pixels per metre) at which all rectangles fit in a square."""
    lo, hi, best = 20.0, 6000.0, None
    for _ in range(26):
        k = (lo * hi) ** .5; sz = [(int(np.ceil(w * k)) + 2 * pad, int(np.ceil(h * k)) + 2 * pad) for w, h in sizes]; p = _skyline(sz, size, size) if max(max(s) for s in sz) <= size else None
        if p is None: hi = k
        else: lo, best = k, (k, p)
    return best


# ---------------------------------------------------------------- rasterising in UV space
@njit(cache=True)
def _raster(T, A, out, tri):
    H, W, K = out.shape
    for t in range(len(T)):
        x0, y0, x1, y1, x2, y2 = T[t, 0, 0], T[t, 0, 1], T[t, 1, 0], T[t, 1, 1], T[t, 2, 0], T[t, 2, 1]; ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(ar) < 1e-9: continue
        for y in range(max(0, int(min(y0, y1, y2) - .5)), min(H - 1, int(max(y0, y1, y2) + .5)) + 1):
            for x in range(max(0, int(min(x0, x1, x2) - .5)), min(W - 1, int(max(x0, x1, x2) + .5)) + 1):
                px, py = x + .5, y + .5; a = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / ar; b = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / ar; c = 1 - a - b
                if a < -1e-4 or b < -1e-4 or c < -1e-4: continue
                tri[y, x] = t
                for k in range(K): out[y, x, k] = a * A[t, 0, k] + b * A[t, 1, k] + c * A[t, 2, k]


def openness(field, P, N, reach=.3, rays=28, floor=True):
    """Share of the half-dome above each point that is not blocked by cloth, body or ground nearby."""
    i = np.arange(rays) + .5; z = np.sqrt(1 - i / rays); r = np.sqrt(1 - z * z); a = i * 2.399963; D = np.stack([r * np.cos(a), r * np.sin(a), z], 1)       # cosine weighted
    t = np.cross(N, np.where(np.abs(N[:, 2:3]) < .9, [[0, 0, 1.]], [[1., 0, 0]])); t /= np.linalg.norm(t, axis=1, keepdims=True); b = np.cross(N, t); o = np.zeros(len(P)); st = reach * np.array([.05, .12, .25, .5, 1.0])
    for d in D:
        w = t * d[0] + b * d[1] + N * d[2]; v = np.ones(len(P))
        for s in st:
            q = P + N * .005 + w * s; e = field.at(q)
            if floor: e = np.minimum(e, q[:, 2])
            v = np.minimum(v, np.clip((e + .002) / (.42 * s), 0, 1))
        o += v
    return o / rays


def sample(img, uv):
    """Bilinear lookup of an image (rows from the top) at UVs (v up)."""
    H, W = img.shape[:2]; x, y = np.clip(uv[:, 0], 0, 1) * W - .5, (1 - np.clip(uv[:, 1], 0, 1)) * H - .5
    return np.stack([ndimage.map_coordinates(img[..., k], [y, x], order=1, mode='nearest') for k in range(img.shape[2])], 1)


def _edge_points(m, V, step=.004):
    B = m.boundary()
    if not len(B): return None
    a, b = V[B[:, 0]], V[B[:, 1]]; n = max(2, int(np.ceil(np.linalg.norm(a - b, axis=1).max() / step))); t = np.linspace(0, 1, n)[:, None, None]; return (a + (b - a) * t).reshape(-1, 3)


def _seam_points(m, V, step=.004):
    """Edges inside the garment where the UVs are cut: these are where the tailor's seams run."""
    F = m.F; E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); U = np.concatenate([m.UV[:, [0, 1]], m.UV[:, [1, 2]], m.UV[:, [2, 0]]]); f = E[:, 0] > E[:, 1]
    E = np.where(f[:, None], E[:, ::-1], E); U = np.where(f[:, None, None], U[:, ::-1], U); o = np.lexsort(E.T); E, U = E[o], U[o]; s = (E[1:] == E[:-1]).all(1) & (np.abs(U[1:] - U[:-1]).max((1, 2)) > 1e-4); e = E[1:][s]
    if not len(e): return None
    a, b = V[e[:, 0]], V[e[:, 1]]; n = max(2, int(np.ceil(np.linalg.norm(a - b, axis=1).max() / step))); t = np.linspace(0, 1, n)[:, None, None]; return (a + (b - a) * t).reshape(-1, 3)


def tangents(m, V, UV, isl):
    """Directions of u and v on the surface, averaged at every vertex within its UV island: (triangles, 3, 6)."""
    a, b, c = (V[m.F[:, k]] for k in range(3)); p, q = UV[:, 1] - UV[:, 0], UV[:, 2] - UV[:, 0]; det = p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]; s = np.sign(det)[:, None]; T = ((b - a) * q[:, 1:] - (c - a) * p[:, 1:]) * s; B = ((c - a) * p[:, :1] - (b - a) * q[:, :1]) * s
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12); area = np.linalg.norm(m.fnormals(), axis=1, keepdims=True); G = np.concatenate([unit(T), unit(B)], 1) * area; key = m.F * (isl.max() + 1) + isl[:, None]; _, i = np.unique(key, return_inverse=True); i = i.reshape(-1, 3); S = np.zeros((i.max() + 1, 6))
    for k in range(3): np.add.at(S, i[:, k], G)
    return S[i]


def layout(pieces, size, pad=5):
    """Give every UV island of every piece its own place in the atlas. Texel density is even (times piece.res)."""
    rects, own = [], []
    for p in pieces:
        p.src = p.low.UV.copy(); isl = metric(p.low); p.cloth = p.low.UV.copy(); p.isl = isl; p.T = tangents(p.low, p.Xl, p.src, isl) if hasattr(p.fabric, 'normal') else None
        if p.extra.get('turn'):                                # slanting islands are turned to fill their rectangle
            for i in range(isl.max() + 1):
                Q = p.cloth[isl == i]; t = np.radians(np.arange(0, 180, 4)); c, s = np.cos(t), np.sin(t); q = Q.reshape(-1, 2); a = np.ptp(q[:, :1] * c - q[:, 1:] * s, 0) * np.ptp(q[:, :1] * s + q[:, 1:] * c, 0); j = a.argmin(); Q = Q @ np.array([[c[j], s[j]], [-s[j], c[j]]]); p.cloth[isl == i] = Q - Q.reshape(-1, 2).min(0)
        for i in range(isl.max() + 1): w, h = p.cloth[isl == i].reshape(-1, 2).max(0) * p.res; rects.append((w, h)); own.append((p, i))
    k, pos = pack(rects, size, pad)
    for (p, i), (x, y), (w, h) in zip(own, pos, rects): s = p.isl == i; p.low.UV[s] = (p.cloth[s] * p.res * k + [x + pad, y + pad]) / size
    return k


def bake(pieces, field, size=1024, ss=2, mid=0.0, ao_albedo=.35):
    """Returns colour, normal, orm images (uint8-range floats) and writes atlas UVs into piece.low.UV."""
    k = layout(pieces, size); N = size * ss; col = np.zeros((N, N, 3), np.float32); hgt = np.zeros((N, N), np.float32); rough = np.zeros((N, N), np.float32); aoi = np.ones((N, N), np.float32); nrm = np.zeros((N, N, 3), np.float32); nrm[..., 2] = 1; full = np.zeros((N, N), bool); metal = np.zeros((N, N), np.float32)
    px = N / size * k
    for p in pieces:
        lo, hi, X, Xl = p.low, p.high, p.X, p.Xl; own = p.extra.get('N'); Nl = lo.normals(Xl) if own is None else own; Nh = hi.normals(X) if own is None else p.lift(own); p.Nl = Nl; UV = p.lift_uv(lo.UV); cl = p.lift_uv(p.cloth); F = hi.F
        ao = openness(field, X, Nh); p.ao = ao
        seams = lo.copy(); seams.UV = p.src; far = np.full(len(hi.V), 1.0); ep, sp = _edge_points(lo, lo.V), _seam_points(seams, lo.V)
        seam_free = p.extra.get('smooth'); p.tan = tangents(lo, Xl, lo.UV, p.isl) if seam_free else None; ed = far if ep is None else cKDTree(ep).query(hi.V, distance_upper_bound=.2)[0]; sd = far if sp is None else cKDTree(sp).query(hi.V, distance_upper_bound=.2)[0]
        att = np.concatenate([Nh, p.lift(Nl), X, hi.V, np.minimum(ed, 1)[:, None], np.minimum(sd, 1)[:, None], ao[:, None]], 1)
        A = np.concatenate([att[F], cl, p.lift_uv(p.src)] + ([] if p.T is None else [p.lift_uv(p.T)]) + ([p.lift_uv(p.tan)] if seam_free else []), 2).astype(np.float64); T = np.stack([UV[..., 0] * N, (1 - UV[..., 1]) * N], -1)
        out = np.zeros((N, N, A.shape[2]), np.float32); tri = np.full((N, N), -1, np.int64); _raster(T, A, out, tri); m = tri >= 0; o = out[m].astype(np.float64); del out
        c = dict(uv=o[:, 15:17], P=o[:, 9:12], X=o[:, 6:9], edge=o[:, 12], seam=o[:, 13], ao=o[:, 14], mid=mid, src=o[:, 17:19], N=o[:, :3])
        rgb, r, h = p.fabric(c)[:3]
        extra = p.fabric.normal(c) if p.T is not None else None                                 # normal map that came with the source texture, turned into a direction
        if extra is not None:
            n = o[:, :3] / np.maximum(np.linalg.norm(o[:, :3], axis=1, keepdims=True), 1e-6); a, b = o[:, 19:22], o[:, 22:25]; a = a - n * (a * n).sum(1, keepdims=True); a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9); d = np.cross(n, a); d *= np.where((d * b).sum(1, keepdims=True) < 0, -1, 1); o[:, :3] = n * extra[:, 2:] + a * extra[:, :1] + d * extra[:, 1:2]
        # tangent frame of the coarse triangle, exactly as three.js builds it
        n, nl = o[:, :3], o[:, 3:6]; n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6); nl = nl / np.maximum(np.linalg.norm(nl, axis=1, keepdims=True), 1e-6); f = tri[m] % len(lo.F); a, b, d = Xl[lo.F[f, 0]], Xl[lo.F[f, 1]], Xl[lo.F[f, 2]]; ua, ub, ud = lo.UV[f, 0], lo.UV[f, 1], lo.UV[f, 2]
        e1, e2 = np.cross(d - a, nl), np.cross(nl, b - a); t = e1 * (ub - ua)[:, :1] + e2 * (ud - ua)[:, :1]; q = e1 * (ub - ua)[:, 1:] + e2 * (ud - ua)[:, 1:]; s = 1 / np.sqrt(np.maximum(np.maximum((t * t).sum(1), (q * q).sum(1)), 1e-20))[:, None]; t *= s; q *= s
        tt, tq, qq, nt, nq = (t * t).sum(1), (t * q).sum(1), (q * q).sum(1), (n * t).sum(1), (n * q).sum(1); det = np.maximum(tt * qq - tq * tq, 1e-6); x, y = (nt * qq - nq * tq) / det, (nq * tt - nt * tq) / det; z = np.maximum((n * nl).sum(1), .15)
        if seam_free: a, b = o[:, -6:-3], o[:, -3:]; a = a - nl * (a * nl).sum(1, keepdims=True); a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9); d = np.cross(nl, a); d *= np.where((d * b).sum(1, keepdims=True) < 0, -1, 1); x, y = (n * a).sum(1), (n * d).sum(1)          # the file carries these directions
        nrm[m] = np.stack([x, y, z], 1); shade = 1 - ao_albedo * (1 - np.clip(o[:, 14] * 1.15, 0, 1)); col[m] = rgb * shade[:, None]; rough[m] = r; hgt[m] = h * p.res; aoi[m] = o[:, 14]; metal[m] = getattr(p.fabric, 'metal', 0); full |= m
    i = ndimage.distance_transform_edt(~full, return_distances=False, return_indices=True); fill = lambda a: a[i[0], i[1]]
    hgt = fill(hgt); gy, gx = np.gradient(hgt); nrm = fill(nrm); nrm[..., 0] -= gx * px * nrm[..., 2]; nrm[..., 1] += gy * px * nrm[..., 2]; nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    down = lambda a: a.reshape(size, ss, size, ss, -1).mean((1, 3)); nrm = down(nrm); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    orm = np.concatenate([down(fill(aoi)), down(fill(rough)), down(fill(metal))], 2)
    return down(fill(col)) * 255, nrm * 127.5 + 127.5, orm * 255, k
