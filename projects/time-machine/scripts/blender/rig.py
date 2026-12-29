"""Skeleton, skinning and mesh helpers for Rocketbox avatars (plain numpy, no Blender).

Units are metres, Z up, the person faces -Y. Files come from extract_rocketbox.py.
"""
import numpy as np

SHUT = np.array([[.0035, -.0009, 0], [-.0113, .0029, -.0001]])                       # how far the lower and the upper lid travel in a blink of the clips
FACE = ('Eye', 'Jaw', 'Lip', 'Mouth', 'Tongue', 'Masseter', 'Caninus', 'Cheek', 'Eyebrow', 'Nose')


def q2m(q):
    q = q / np.linalg.norm(q, axis=-1, keepdims=True)
    w, x, y, z = np.moveaxis(q, -1, 0)
    return np.stack([np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], -1),
                     np.stack([2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], -1),
                     np.stack([2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1)], -2)


def m2q(m):
    """Rotation matrices (...,3,3) to quaternions w,x,y,z."""
    m = np.asarray(m); s = m.shape[:-2]; m = m.reshape(-1, 3, 3)
    t = np.stack([m[:, 0, 0] + m[:, 1, 1] + m[:, 2, 2], m[:, 0, 0], m[:, 1, 1], m[:, 2, 2]], 1); k = t.argmax(1)
    q = np.empty((len(m), 4)); r = np.arange(len(m))
    for c in range(4):
        i = r[k == c]
        if not len(i): continue
        a = m[i]
        if c == 0:
            w = np.sqrt(np.maximum(1 + a[:, 0, 0] + a[:, 1, 1] + a[:, 2, 2], 1e-12)) * 2
            q[i] = np.stack([w / 4, (a[:, 2, 1] - a[:, 1, 2]) / w, (a[:, 0, 2] - a[:, 2, 0]) / w, (a[:, 1, 0] - a[:, 0, 1]) / w], 1)
        else:
            j = c - 1; u, v = (j + 1) % 3, (j + 2) % 3
            w = np.sqrt(np.maximum(1 + a[:, j, j] - a[:, u, u] - a[:, v, v], 1e-12)) * 2
            o = np.empty((len(i), 4)); o[:, 0] = (a[:, v, u] - a[:, u, v]) / w; o[:, 1 + j] = w / 4
            o[:, 1 + u] = (a[:, u, j] + a[:, j, u]) / w; o[:, 1 + v] = (a[:, v, j] + a[:, j, v]) / w; q[i] = o
    return q.reshape(*s, 4)


def rot(axis, deg):
    a = np.radians(deg); x, y, z = np.asarray(axis, float) / np.linalg.norm(axis); c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


class Avatar:
    lids = .20                                                  # how far the eyes are closed at rest (0: the wide stare of the bind pose, 1: shut)

    def __init__(self, path):
        d = np.load(path)
        self.V, self.F, self.UV, self.MI, self.W = d['V'].copy(), d['F'], d['UV'], d['MI'], d['W'].astype(np.float64)
        self.bones = [str(b).replace('Bip02', 'Bip01') for b in d['bones']]      # the children are named Bip02
        self.parent = d['parent'].copy(); self.rest = d['rest'].copy(); self.mats = [str(m) for m in d['mats']]
        self.ix = {b: i for i, b in enumerate(self.bones)}
        self.dparent = self.parent.copy()                      # parents used when reading clips
        if 'Bip01 Pelvis' in self.ix:                          # legs hang from the pelvis, not from the spine
            for s in 'LR': self.parent[self.ix[f'Bip01 {s} Thigh']] = self.ix['Bip01 Pelvis']

    def b(self, n): return self.ix['Bip01 ' + n]
    def head(self, n): return self.rest[self.b(n), :3, 3]

    def add_bones(self, names, parents, rests):
        for n, p, r in zip(names, parents, rests):
            self.ix[n] = len(self.bones); self.bones.append(n)
            self.parent = np.append(self.parent, self.ix[p]); self.dparent = np.append(self.dparent, self.ix[p]); self.rest = np.concatenate([self.rest, r[None]])
        self.W = np.pad(self.W, ((0, 0), (0, len(self.bones) - self.W.shape[1])))

    def pose(self, clip=None, frame=0, ref=None):
        """Global bone matrices (nb,4,4) for one clip frame; the rest pose if clip is None."""
        if clip is None: return self.rest.copy()
        return self.poses(clip, [frame], ref)[0]

    def poses(self, clip, frames, ref=None):
        """Copy a clip's joint rotations onto this body. Bone lengths stay the avatar's own; the face moves by offsets."""
        fr = np.asarray(frames); n = len(fr); G = np.zeros((n, len(self.bones), 4, 4)); G[..., 3, 3] = 1
        loc = np.einsum('bij,bjk->bik', np.linalg.inv(self.rest[np.maximum(self.dparent, 0)]), self.rest)
        pel = self.ix['Bip01 Pelvis']; ref = ref or clip
        k = self.rest[pel, 2, 3] / clip.pelvis_z
        for i, name in enumerate(self.bones):
            p = self.dparent[i]; j = clip.ix.get(name)
            if j is None:                                       # a bone the clip knows nothing about (skirt, props): follow the parent
                G[:, i] = G[:, p] @ loc[i]; continue
            R = q2m(clip.Q[fr, j]); T = np.broadcast_to(loc[i, :3, 3], (n, 3)).copy()
            if p < 0:
                T = clip.T[fr, j] * k
            elif any(s in name for s in FACE):
                T = T + (clip.T[fr, j] - ref.T[0, ref.ix[name]]) * (1 - self.lids if 'EyeBlink' in name else 1)
                if 'EyeBlink' in name: T = T + self.lids * SHUT[int(name.endswith('Top'))]
            G[:, i, :3, :3] = G[:, p, :3, :3] @ R if p >= 0 else R
            G[:, i, :3, 3] = (G[:, p] @ np.concatenate([T, np.ones((n, 1))], 1)[..., None])[:, :3, 0] if p >= 0 else T
            if name.endswith('Thigh'):
                off = np.linalg.inv(self.rest[pel]) @ self.rest[i][:, 3]
                G[:, i, :3, 3] = (G[:, pel] @ off)[:, :3]
        return G

    def skin_mats(self, G): return G @ np.linalg.inv(self.rest)


class Clip:
    def __init__(self, path):
        d = np.load(path); self.Q, self.T, self.fps = d['Q'].astype(np.float64), d['T'].astype(np.float64), int(d['fps'])
        self.bones = [str(b) for b in d['bones']]; self.ix = {b: i for i, b in enumerate(self.bones)}
        self.pelvis_z = 0.8952                                   # hip height of the skeleton the clips were made on
        r = self.T[:, self.ix['Bip01 Pelvis']]; self.travel = float(np.linalg.norm(r[-1, :2] - r[0, :2]))
    def __len__(self): return len(self.Q)


def skin(V, W, S):
    """Linear blend skinning: vertices, weights (n,nb), skin matrices (nb,4,4)."""
    M = np.einsum('nb,bij->nij', W, S)
    return np.einsum('nij,nj->ni', M[:, :3, :3], V) + M[:, :3, 3]


def unskin(V, W, S):
    M = np.linalg.inv(np.einsum('nb,bij->nij', W, S))
    return np.einsum('nij,nj->ni', M[:, :3, :3], V) + M[:, :3, 3]


# ---------------------------------------------------------------- triangle meshes
class Mesh:
    """Triangle mesh with per-corner UVs (UV seams do not split vertices), weights and a part id per triangle."""
    def __init__(self, V, F, UV=None, W=None, part=None):
        self.V = np.asarray(V, float); self.F = np.asarray(F, int)
        self.UV = np.zeros((len(self.F), 3, 2)) if UV is None else np.asarray(UV, float)
        self.W = W; self.part = np.zeros(len(self.F), int) if part is None else np.asarray(part, int)

    def copy(self): return Mesh(self.V.copy(), self.F.copy(), self.UV.copy(), None if self.W is None else self.W.copy(), self.part.copy())

    def sub(self, keep):
        """Keep a subset of triangles and drop unused vertices."""
        F = self.F[keep]; u, inv = np.unique(F, return_inverse=True)
        m = Mesh(self.V[u], inv.reshape(-1, 3), self.UV[keep], None if self.W is None else self.W[u], self.part[keep]); m.src = u
        return m

    def weld(self, tol=1e-5):
        q = np.round(self.V / tol).astype(np.int64); _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1); F = inv[self.F]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
        return Mesh(self.V[first], F[ok], self.UV[ok], None if self.W is None else self.W[first], self.part[ok])

    def edges(self):
        E = np.sort(np.concatenate([self.F[:, [0, 1]], self.F[:, [1, 2]], self.F[:, [2, 0]]]), 1)
        return np.unique(E, axis=0, return_inverse=True)

    def subdivide(self, n=1):
        m = self
        for _ in range(n):
            E, inv = m.edges(); inv = inv.reshape(3, -1); k = len(m.F); nv = len(m.V)
            V = np.concatenate([m.V, (m.V[E[:, 0]] + m.V[E[:, 1]]) / 2])
            W = None if m.W is None else np.concatenate([m.W, (m.W[E[:, 0]] + m.W[E[:, 1]]) / 2])
            a, b, c = m.F.T; ab, bc, ca = inv[0] + nv, inv[1] + nv, inv[2] + nv
            F = np.concatenate([np.stack(t, 1) for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
            u = m.UV; uab, ubc, uca = (u[:, 0] + u[:, 1]) / 2, (u[:, 1] + u[:, 2]) / 2, (u[:, 2] + u[:, 0]) / 2
            UV = np.concatenate([np.stack(t, 1) for t in ((u[:, 0], uab, uca), (uab, u[:, 1], ubc), (uca, ubc, u[:, 2]), (uab, ubc, uca))])
            m2 = Mesh(V, F, UV, W, np.tile(m.part, 4)); m2.coarse_edges = E; m = m2
        return m

    def fnormals(self):
        a, b, c = self.V[self.F[:, 0]], self.V[self.F[:, 1]], self.V[self.F[:, 2]]
        return np.cross(b - a, c - a)

    def normals(self, V=None):
        V = self.V if V is None else V
        a, b, c = V[self.F[:, 0]], V[self.F[:, 1]], V[self.F[:, 2]]; n = np.cross(b - a, c - a); N = np.zeros_like(V)
        for k in range(3): np.add.at(N, self.F[:, k], n)
        l = np.linalg.norm(N, axis=1, keepdims=True); return np.where(l > 1e-14, N / np.maximum(l, 1e-14), [[0, 0, 1.]])

    def neighbours(self):
        import scipy.sparse as sp
        E, _ = self.edges(); n = len(self.V); o = np.ones(len(E))
        A = sp.coo_matrix((o, (E[:, 0], E[:, 1])), (n, n)); A = (A + A.T).tocsr()
        return sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A

    def smooth(self, X, it=1, lam=0.5, keep=None):
        A = self.neighbours(); X = X.copy()
        for _ in range(it):
            Y = X + lam * (A @ X - X)
            X = Y if keep is None else np.where(keep[:, None], X, Y)
        return X

    def boundary(self):
        E = np.concatenate([self.F[:, [0, 1]], self.F[:, [1, 2]], self.F[:, [2, 0]]]); key = np.sort(E, 1)
        _, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
        return E[cnt[inv.reshape(-1)] == 1]


def join(meshes):
    V, F, UV, W, P = [], [], [], [], []; n = 0
    for i, m in enumerate(meshes):
        V.append(m.V); F.append(m.F + n); UV.append(m.UV); W.append(m.W); P.append(m.part); n += len(m.V)
    return Mesh(np.concatenate(V), np.concatenate(F), np.concatenate(UV), None if W[0] is None else np.concatenate(W), np.concatenate(P))


def grid(P, uv=None, W=None, close_u=False):
    """Mesh from a (nv, nu, 3) grid of points. close_u joins the last column to the first."""
    nv, nu = P.shape[:2]; V = P.reshape(-1, 3); I = np.arange(nv * nu).reshape(nv, nu); cols = nu if close_u else nu - 1
    if uv is None:
        u = np.linspace(0, 1, cols + 1); v = np.linspace(0, 1, nv); uv = np.stack(np.meshgrid(u, v), -1)
    F, U = [], []
    j, i = np.meshgrid(np.arange(nv - 1), np.arange(cols), indexing='ij'); j, i = j.ravel(), i.ravel(); i1 = (i + 1) % nu
    a, b, c, d = I[j, i], I[j, i1], I[j + 1, i1], I[j + 1, i]; ua, ub, uc, ud = uv[j, i], uv[j, i + 1], uv[j + 1, i + 1], uv[j + 1, i]
    alt = ((i + j) % 2 == 0)[:, None]                            # alternate the diagonals so the cloth has no bias
    f1 = np.where(alt, np.stack([a, b, c], 1), np.stack([a, b, d], 1)); f2 = np.where(alt, np.stack([a, c, d], 1), np.stack([b, c, d], 1))
    t1 = np.where(alt[..., None], np.stack([ua, ub, uc], 1), np.stack([ua, ub, ud], 1)); t2 = np.where(alt[..., None], np.stack([ua, uc, ud], 1), np.stack([ub, uc, ud], 1))
    return Mesh(V, np.concatenate([f1, f2]), np.concatenate([t1, t2]), W)
