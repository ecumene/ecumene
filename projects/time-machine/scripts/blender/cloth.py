"""Cloth draping: position-based dynamics (XPBD, many small steps) against a distance field of the body.

A garment is drawn in the A-pose, where its rest lengths are taken. It is then moved to a natural standing pose and
left to settle under gravity, which is what makes the folds at elbows, armpits, crotch and boot tops.
"""
import numpy as np
from numba import njit, prange
from scipy import ndimage
from scipy.spatial import cKDTree


# ---------------------------------------------------------------- distance field
class Field:
    """Signed distance to a body on a grid (negative inside). Several closed meshes can be merged, and open cloth added."""
    def __init__(self, lo, hi, h=0.008):
        self.h = h; self.lo = np.asarray(lo, float); self.n = np.ceil((np.asarray(hi) - self.lo) / h).astype(int) + 1
        self.d = np.full(self.n, 1.0, np.float32)

    @staticmethod
    def samples(V, F, s):
        a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
        L = np.maximum(np.maximum(np.linalg.norm(b - a, axis=1), np.linalg.norm(c - b, axis=1)), np.linalg.norm(a - c, axis=1))
        n = np.maximum(np.ceil(L / s).astype(int), 1); P, N = [], []
        fn = np.cross(b - a, c - a); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
        for k in np.unique(n):
            i = np.where(n == k)[0]; u, v = np.meshgrid(np.arange(k + 1), np.arange(k + 1)); m = u + v <= k; u, v = u[m] / k, v[m] / k
            P.append((a[i, None] * (1 - u - v)[None, :, None] + b[i, None] * u[None, :, None] + c[i, None] * v[None, :, None]).reshape(-1, 3))
            N.append(np.repeat(fn[i], len(u), 0))
        return np.concatenate(P), np.concatenate(N)

    def _band(self, P, N, band):
        X = self.points(); idx = np.floor((P - self.lo) / self.h).astype(int); ok = ((idx >= 0) & (idx < self.n)).all(1)
        occ = np.zeros(self.n, bool); occ[tuple(idx[ok].T)] = True; near = ndimage.binary_dilation(occ, iterations=int(band / self.h) + 1)
        d, i = cKDTree(P).query(X[near], workers=8); return occ, near, d, i, X

    def points(self):
        return np.stack(np.meshgrid(*[self.lo[k] + self.h * np.arange(self.n[k]) for k in range(3)], indexing='ij'), -1)

    def add_solid(self, V, F, band=0.12, grow=0.0):
        """Merge a (nearly) closed mesh. Inside is whatever the outside air cannot reach."""
        P, N = self.samples(V, F, self.h * 0.45); occ, near, d, i, X = self._band(P, N, band)
        # voxels touched by the surface, using the voxel centre as the cell
        idx = np.round((P - self.lo) / self.h).astype(int); ok = ((idx >= 0) & (idx < self.n)).all(1); shell = np.zeros(self.n, bool); shell[tuple(idx[ok].T)] = True
        lab, k = ndimage.label(~shell); out = lab == lab[0, 0, -1]; out |= lab == lab[0, 0, 0]
        inside = ~out & ~shell; s = np.ones(self.n, np.float32); s[inside] = -1
        far = ndimage.distance_transform_edt(~inside) * self.h; sd = np.where(inside, -ndimage.distance_transform_edt(inside) * self.h, far).astype(np.float32)
        q = X[near]; sg = np.where(shell[near], np.sign(np.einsum('ij,ij->i', q - P[i], N[i]) + 1e-9), s[near]); sd[near] = d * sg
        self.d = np.minimum(self.d, sd - grow); return self

    def add_sheet(self, V, F, thick=0.003, band=0.06, depth=0.025):
        """Merge cloth that has already been draped. What lies up to `depth` behind it counts as inside, so the next layer always ends up on top."""
        P, N = self.samples(V, F, self.h * 0.45); _, near, d, i, X = self._band(P, N, band); t = self.d[near]; s = np.einsum('ij,ij->i', X[near] - P[i], N[i])
        E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); e, c = np.unique(E, axis=0, return_counts=True); e = e[c == 1]; rim = np.zeros(len(P), bool)
        if len(e): q = V[e]; q = np.concatenate([q[:, 0] + (q[:, 1] - q[:, 0]) * k for k in (0, .25, .5, .75, 1)]); rim = cKDTree(q).query(P, distance_upper_bound=.004)[0] < .004
        back = (s < 0) & ~(rim[i] & (-s < .75 * d)); v = np.where(back, -d, d) - thick; self.d[near] = np.where(back & (d > depth), t, np.minimum(t, v)); return self

    def smooth(self, s=0.6): self.d = ndimage.gaussian_filter(self.d, s); return self

    def at(self, P):
        return ndimage.map_coordinates(self.d, ((np.asarray(P) - self.lo) / self.h).reshape(-1, 3).T, order=1, mode='nearest').reshape(np.asarray(P).shape[:-1])

    def grad(self, P, e=0.006):
        g = np.stack([self.at(P + e * np.eye(3)[k]) - self.at(P - e * np.eye(3)[k]) for k in range(3)], -1); return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)

    def push(self, P, d, it=8):
        """Move points that are closer than d (number or one per point) to the body out to distance d."""
        P = P.copy(); d = np.broadcast_to(np.asarray(d, float), (len(P),))
        for _ in range(it):
            s = self.at(P); k = s < d
            if not k.any(): break
            P[k] += self.grad(P[k]) * (d[k] - s[k])[:, None] * 0.9
        return P


@njit(cache=True)
def _colour(I, J, n):
    m = len(I); col = np.empty(m, np.int64); mask = np.zeros(n, np.uint64)
    for k in range(m):
        used = mask[I[k]] | mask[J[k]]; c = 0
        while (used >> np.uint64(c)) & np.uint64(1): c += 1
        col[k] = c; b = np.uint64(1) << np.uint64(c); mask[I[k]] |= b; mask[J[k]] |= b
    return col


@njit(parallel=True, fastmath=True, cache=True)
def _dist(x, w, I, J, L, aS, aC, s, e):
    for k in prange(s, e):
        i, j = I[k], J[k]; dx, dy, dz = x[i, 0] - x[j, 0], x[i, 1] - x[j, 1], x[i, 2] - x[j, 2]; l = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12
        c = l - L[k]; a = aS[k] if c > 0 else aC[k]
        if a < 0: continue
        ws = w[i] + w[j]
        if ws <= 0: continue
        g = -c / (ws + a) / l; wi, wj = w[i] * g, w[j] * g
        x[i, 0] += wi * dx; x[i, 1] += wi * dy; x[i, 2] += wi * dz; x[j, 0] -= wj * dx; x[j, 1] -= wj * dy; x[j, 2] -= wj * dz


@njit(parallel=True, fastmath=True, cache=True)
def _collide(x, xp, w, D, lo, h, gap, mu):
    nx, ny, nz = D.shape
    for i in prange(len(x)):
        if w[i] == 0: continue
        fx, fy, fz = (x[i, 0] - lo[0]) / h, (x[i, 1] - lo[1]) / h, (x[i, 2] - lo[2]) / h
        ix, iy, iz = int(fx), int(fy), int(fz)
        if ix < 0 or iy < 0 or iz < 0 or ix > nx - 2 or iy > ny - 2 or iz > nz - 2: continue
        tx, ty, tz = fx - ix, fy - iy, fz - iz
        c000, c100, c010, c110 = D[ix, iy, iz], D[ix + 1, iy, iz], D[ix, iy + 1, iz], D[ix + 1, iy + 1, iz]
        c001, c101, c011, c111 = D[ix, iy, iz + 1], D[ix + 1, iy, iz + 1], D[ix, iy + 1, iz + 1], D[ix + 1, iy + 1, iz + 1]
        x00, x10, x01, x11 = c000 + tx * (c100 - c000), c010 + tx * (c110 - c010), c001 + tx * (c101 - c001), c011 + tx * (c111 - c011)
        y0, y1 = x00 + ty * (x10 - x00), x01 + ty * (x11 - x01); d = y0 + tz * (y1 - y0) - gap[i]
        if d >= 0: continue
        gx = ((c100 - c000) * (1 - ty) + (c110 - c010) * ty) * (1 - tz) + ((c101 - c001) * (1 - ty) + (c111 - c011) * ty) * tz
        gy = (x10 - x00) * (1 - tz) + (x11 - x01) * tz; gz = y1 - y0; g = np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9
        gx, gy, gz = gx / g, gy / g, gz / g; p = min(-d, 0.004)
        x[i, 0] += gx * p; x[i, 1] += gy * p; x[i, 2] += gz * p
        mx, my, mz = x[i, 0] - xp[i, 0], x[i, 1] - xp[i, 1], x[i, 2] - xp[i, 2]; dn = mx * gx + my * gy + mz * gz
        mx -= dn * gx; my -= dn * gy; mz -= dn * gz; mt = np.sqrt(mx * mx + my * my + mz * mz) + 1e-12; f = min(1.0, mu * p / mt)
        x[i, 0] -= mx * f; x[i, 1] -= my * f; x[i, 2] -= mz * f


@njit(cache=True)
def _pairs(x, R, r, near, off, maxp):
    """Cloth points closer than r that are not neighbours on the cloth (uniform hash grid). Layers that already lie together in the pattern (lapels, hems) are left alone."""
    n = len(x); lo0, lo1, lo2 = x[:, 0].min(), x[:, 1].min(), x[:, 2].min()
    nx, ny = int((x[:, 0].max() - lo0) / r) + 3, int((x[:, 1].max() - lo1) / r) + 3; nz = int((x[:, 2].max() - lo2) / r) + 3
    cell = np.empty(n, np.int64)
    for i in range(n): cell[i] = (int((x[i, 0] - lo0) / r) + 1) + nx * ((int((x[i, 1] - lo1) / r) + 1) + ny * (int((x[i, 2] - lo2) / r) + 1))
    order = np.argsort(cell); start = np.full(nx * ny * nz + 1, -1, np.int64)
    for k in range(n - 1, -1, -1): start[cell[order[k]]] = k
    A = np.empty(maxp, np.int64); B = np.empty(maxp, np.int64); m = 0; r2 = r * r
    for i in range(n):
        for dz in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    c = cell[i] + dx + nx * (dy + ny * dz)
                    if c < 0 or c >= len(start): continue
                    k = start[c]
                    if k < 0: continue
                    while k < n and cell[order[k]] == c:
                        j = order[k]; k += 1
                        if j <= i: continue
                        d = (x[i, 0] - x[j, 0]) ** 2 + (x[i, 1] - x[j, 1]) ** 2 + (x[i, 2] - x[j, 2]) ** 2
                        if d > r2 or (R[i, 0] - R[j, 0]) ** 2 + (R[i, 1] - R[j, 1]) ** 2 + (R[i, 2] - R[j, 2]) ** 2 < 2.2 * r2: continue
                        bad = False
                        for q in range(off[i], off[i + 1]):
                            if near[q] == j: bad = True; break
                        if bad: continue
                        if m < maxp: A[m] = i; B[m] = j; m += 1
    return A[:m], B[:m]


@njit(fastmath=True, cache=True)
def _repel(x, w, A, B, r):
    for k in range(len(A)):
        i, j = A[k], B[k]; dx, dy, dz = x[i, 0] - x[j, 0], x[i, 1] - x[j, 1], x[i, 2] - x[j, 2]; l = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12
        if l >= r: continue
        ws = w[i] + w[j]
        if ws <= 0: continue
        g = min(r - l, 0.002) / ws / l; a, b = w[i] * g, w[j] * g
        x[i, 0] += a * dx; x[i, 1] += a * dy; x[i, 2] += a * dz; x[j, 0] -= b * dx; x[j, 1] -= b * dy; x[j, 2] -= b * dz


@njit(parallel=True, fastmath=True, cache=True)
def _predict(x, xp, v, w, g, dt):
    for i in prange(len(x)):
        for k in range(3): xp[i, k] = x[i, k]
        if w[i] == 0: continue
        for k in range(3): v[i, k] += g[k] * dt; x[i, k] += v[i, k] * dt


@njit(parallel=True, fastmath=True, cache=True)
def _update(x, xp, v, dt, damp, vmax):
    for i in prange(len(x)):
        s = 0.0
        for k in range(3): v[i, k] = (x[i, k] - xp[i, k]) / dt * damp; s += v[i, k] ** 2
        s = np.sqrt(s)
        if s > vmax:
            for k in range(3): v[i, k] *= vmax / s


def drape(mesh, X0, field, rest=None, scale=1.0, bend=0.5, long_bend=0.25, stretch=0.0, squash=0.3, gap=0.004, mu=0.35, pin=None, pin_to=None,
          seconds=1.6, sub=24, self_r=0.0065, sew=None, density=0.35, damp=0.985, coarse=(), gravity=9.8, wind=None, slack=None, verbose=False):
    """Settle a garment. X0: start positions. rest: positions rest lengths come from (default mesh.V).
    scale: rest length factor (number, or one per vertex) - above 1 gives spare cloth that turns into folds.
    bend / long_bend: 0 limp .. 1 stiff, at one and at two/four vertices' distance. squash: how strongly cloth resists being pushed together.
    coarse: edge lists of the coarser versions of this mesh (they stop slow stretching and carry the larger-scale stiffness).
    pin: 0..1 per vertex, how firmly it is held to pin_to (default X0). sew: (m,2) vertex pairs pulled together."""
    R = mesh.V if rest is None else rest; n = len(R); E, inv = mesh.edges(); sc = np.broadcast_to(np.asarray(scale, float), (n,))
    F = mesh.F; a = R[F]; area = np.linalg.norm(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]), axis=1) / 2; m = np.zeros(n)
    for k in range(3): np.add.at(m, F[:, k], area / 3)
    m = np.maximum(m * density, 1e-7); w = 1 / m; dt = 1 / 60 / sub; dt2 = dt * dt
    comp = lambda s, big: big * 10 ** (-4 * np.clip(s, 0, 1))      # stiffness 0..1 on a log scale
    I, J, L, S, C = [], [], [], [], []
    def add(A, B, k, st, sq):
        l = np.linalg.norm(R[A] - R[B], axis=1) * k * (sc[A] + sc[B]) / 2; ok = l > 1e-7; I.append(A[ok]); J.append(B[ok]); L.append(l[ok]); S.append(np.full(ok.sum(), st)); C.append(np.full(ok.sum(), sq))
    med = np.median(w)
    add(E[:, 0], E[:, 1], 1.0, stretch * med, comp(squash + 0.5, 30.0) * med)
    # bending: the two far corners of each pair of triangles
    fe = inv.reshape(3, -1); opp = np.stack([F[:, 2], F[:, 0], F[:, 1]]); order = np.argsort(fe.ravel()); fs, os_ = fe.ravel()[order], opp.ravel()[order]
    same = np.where(fs[1:] == fs[:-1])[0]; add(os_[same], os_[same + 1], 1.0, comp(bend, 300.0) * med, comp(bend, 300.0) * med)
    for lev, Ec in enumerate(coarse): add(Ec[:, 0], Ec[:, 1], 1.004, stretch * med, comp(long_bend, 300.0) * med)
    if sew is not None and len(sew): I.append(sew[:, 0]); J.append(sew[:, 1]); L.append(np.zeros(len(sew))); S.append(np.zeros(len(sew))); C.append(np.zeros(len(sew)))
    I, J, L, S, C = map(np.concatenate, (I, J, L, S, C)); col = _colour(I, J, n); o = np.argsort(col, kind='stable'); I, J, L, S, C = I[o], J[o], L[o], S[o], C[o]
    cuts = np.concatenate([[0], np.cumsum(np.bincount(col))]); S, C = S.copy(), C.copy()
    x = X0.astype(np.float64).copy(); xp = x.copy(); v = np.zeros_like(x); g = np.array([0, 0, -gravity], float); gp = np.broadcast_to(np.asarray(gap, float), (n,)).copy()
    D = field.d.astype(np.float32); lo = field.lo; h = field.h
    ring = mesh.neighbours().tocsr(); ring = (ring @ ring).tocsr(); ring = (ring @ ring + ring).tocsr(); near, off = ring.indices.astype(np.int64), ring.indptr.astype(np.int64)
    P0 = X0 if pin_to is None else pin_to; steps = int(seconds * 60); A = B = np.empty(0, np.int64)
    for fr in range(steps):
        ramp = min(1.0, (fr + 1) / 15)
        if self_r > 0 and fr % 2 == 0: A, B = _pairs(x, R, self_r * 1.7, near, off, 40 * n)
        for s in range(sub):
            gg = g * ramp if wind is None else g * ramp + np.asarray(wind) * ramp
            _predict(x, xp, v, w, gg, dt)
            for c in range(len(cuts) - 1): _dist(x, w, I, J, L, S, C, cuts[c], cuts[c + 1])
            if pin is not None: x += (P0 - x) * (pin[:, None] * 0.35)
            if len(A): _repel(x, w, A, B, self_r)
            _collide(x, xp, w, D, lo, h, gp, mu)
            _update(x, xp, v, dt, damp, 2.0)
        if verbose and fr % 20 == 0:
            l = np.linalg.norm(x[E[:, 0]] - x[E[:, 1]], axis=1); print(f'   frame {fr}/{steps} speed {np.linalg.norm(v, axis=1).mean():.3f} pairs {len(A)} deepest {field.at(x).min()*1000:.1f} mm', flush=True)
    return x
