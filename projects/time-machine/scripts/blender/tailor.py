"""Tailoring tools: refit a garment to another body, cut it along a line, borrow skin weights, turn the raw edges in, drape it.

A garment piece is a coarse mesh (exported) and the same mesh subdivided (carries the folds, used for baking). Both share UVs.
"""
import numpy as np
from scipy.spatial import cKDTree
from rig import Mesh, skin, unskin, grid, join
from cloth import Field, drape


def refit(m, donor, body, girth=None):
    """Move a garment from the donor's body to another body. Each bone carries its part of the cloth.
    girth: None for adults of the same build, or a number that scales the cloth around the bones (lengths then follow the bones)."""
    S = body.rest @ np.linalg.inv(donor.rest)
    if girth is not None:
        for i in range(len(donor.bones)):
            k = np.where(donor.parent == i)[0]; r = girth
            if len(k):
                a = (np.linalg.inv(donor.rest[i]) @ donor.rest[k][:, :, 3].T)[0]; b = (np.linalg.inv(body.rest[i]) @ body.rest[k][:, :, 3].T)[0]; j = np.argmax(a)
                if a[j] > .03: r = b[j] / a[j]
            S[i] = body.rest[i] @ np.diag([r, girth, girth, 1]) @ np.linalg.inv(donor.rest[i])
    m = m.copy(); m.V = skin(m.V, m.W, S); return m


def cut(m, g, snap=0.2):
    """Cut a mesh along the line g = 0 and keep the side where g > 0 (one g per vertex). Leaves a clean edge without slivers."""
    g = np.array(g, float); m = m.copy(); E, _ = m.edges(); a, b = E.T; x = (g[a] > 0) != (g[b] > 0)
    a, b = a[x], b[x]; t = g[a] / (g[a] - g[b]); best = np.ones(len(m.V)); to = np.full(len(m.V), -1)
    for p, q, s in ((a, b, t), (b, a, 1 - t)):
        for e in np.where(s < snap)[0]:
            if s[e] < best[p[e]]: best[p[e]] = s[e]; to[p[e]] = q[e]
    k = np.where(to >= 0)[0]; V0 = m.V.copy(); m.V[k] += (V0[to[k]] - V0[k]) * best[k, None]; g[k] = 0
    if m.W is not None: W0 = m.W.copy(); m.W[k] += (W0[to[k]] - W0[k]) * best[k, None]
    s = np.sign(g); sf = s[m.F]; keep = (sf >= 0).all(1) & (sf > 0).any(1); mixed = np.where((sf > 0).any(1) & (sf < 0).any(1))[0]
    V, W = list(m.V), None if m.W is None else list(m.W); F, U, P, new = [], [], [], {}
    for f in mixed:
        poly = []
        for c in range(3):
            i, j = m.F[f, c], m.F[f, (c + 1) % 3]; ui, uj = m.UV[f, c], m.UV[f, (c + 1) % 3]
            if s[i] >= 0: poly.append((i, ui))
            if s[i] * s[j] < 0:
                r = g[i] / (g[i] - g[j]); key = (min(i, j), max(i, j))
                if key not in new:
                    new[key] = len(V); V.append(m.V[i] + (m.V[j] - m.V[i]) * r)
                    if W is not None: W.append(m.W[i] + (m.W[j] - m.W[i]) * r)
                poly.append((new[key], ui + (uj - ui) * r))
        for c in range(1, len(poly) - 1): F.append([poly[0][0], poly[c][0], poly[c + 1][0]]); U.append([poly[0][1], poly[c][1], poly[c + 1][1]]); P.append(m.part[f])
    F = np.concatenate([m.F[keep], np.array(F, int).reshape(-1, 3)]); U = np.concatenate([m.UV[keep], np.array(U, float).reshape(-1, 3, 2)]); P = np.concatenate([m.part[keep], np.array(P, int)])
    r = Mesh(np.array(V), F, U, None if W is None else np.array(W), P); return r.sub(np.ones(len(F), bool))


def tidy(m, frac=.05):
    """Drop loose scraps: connected parts with fewer than `frac` of the triangles."""
    import scipy.sparse as sp
    from scipy.sparse.csgraph import connected_components
    n = len(m.V); F = m.F; _, l = connected_components(sp.coo_matrix((np.ones(len(F) * 3), (F.ravel(), np.roll(F, 1, 1).ravel())), (n, n)), False); f = l[F[:, 0]]; c = np.bincount(f, minlength=l.max() + 1); return m.sub(c[f] >= frac * len(F))


def layers(V, N, reach=.018, side=.006, least=.0012):
    """How high each vertex lies above cloth of the same garment under it (collar on shoulder, front on front), in metres. Added to a piece's gap, it keeps such layers in order."""
    t = cKDTree(V); h = np.zeros(len(V))
    for a in range(0, len(V), 4000):
        q, j = t.query(V[a:a + 4000], k=48, distance_upper_bound=reach); ok = np.isfinite(q); j = np.where(ok, j, 0); D = V[a:a + 4000, None] - V[j]; n = N[a:a + 4000, None]; up = (D * n).sum(2); flat = np.linalg.norm(D - up[..., None] * n, axis=2)
        h[a:a + 4000] = np.where(ok & (flat < side) & (up > least), up, 0).max(1)
    return h


def unstitch(m, a, b):
    """Give the faces marked b their own copies of the vertices they share with the faces marked a: the two fronts of a coat that was modelled buttoned up."""
    k = np.intersect1d(m.F[a], m.F[b]); new = np.arange(len(m.V)); new[k] = len(m.V) + np.arange(len(k)); F = m.F.copy(); F[b] = new[F[b]]
    return Mesh(np.concatenate([m.V, m.V[k]]), F, m.UV, None if m.W is None else np.concatenate([m.W, m.W[k]]), m.part)


def borrow(P, ref, W, k=6, soft=0.02):
    """Skin weights for points P from the nearest points of a posed reference surface."""
    d, i = cKDTree(ref).query(P, k=k); w = 1 / (d + soft) ** 2; w /= w.sum(1, keepdims=True); return np.einsum('nk,nkb->nb', w, W[i])


def even(m, W, it=8, lam=0.6):
    """Smooth skin weights over a garment, so cloth does not tear between two limbs."""
    A = m.neighbours()
    for _ in range(it): W = W + lam * (A @ W - W)
    return W / W.sum(1, keepdims=True)


def thin(W, n=4):
    """Keep the n largest weights per vertex (what the browser uses)."""
    j = np.argsort(-W, 1)[:, :n]; o = np.zeros_like(W); np.put_along_axis(o, j, np.take_along_axis(W, j, 1), 1); return o / o.sum(1, keepdims=True)


def islands(m):
    """UV island number per triangle."""
    import scipy.sparse as sp
    from scipy.sparse.csgraph import connected_components
    key = np.concatenate([m.F.reshape(-1, 1), np.round(m.UV.reshape(-1, 2) * 1e5)], 1).astype(np.int64); _, c = np.unique(key, axis=0, return_inverse=True); c = c.reshape(-1, 3); n = c.max() + 1
    e = np.concatenate([c[:, [0, 1]], c[:, [1, 2]]]); _, l = connected_components(sp.coo_matrix((np.ones(len(e)), e.T), (n, n)), False); return np.unique(l[c[:, 0]], return_inverse=True)[1].reshape(-1)


def metric(m):
    """Rescale every UV island so that one UV unit is one metre of cloth. Returns the island numbers."""
    isl = islands(m); a = np.linalg.norm(m.fnormals(), axis=1); u = m.UV; p, q = u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]; b = np.abs(p[:, 0] * q[:, 1] - p[:, 1] * q[:, 0])
    for i in range(isl.max() + 1):
        k = isl == i; m.UV[k] *= np.sqrt(a[k].sum() / max(b[k].sum(), 1e-12)); m.UV[k] -= m.UV[k].reshape(-1, 2).min(0)
    return isl


class Piece:
    def __init__(self, name, mesh, fabric, up=2, gap=0.004, res=1.0, hem=0.006, thick=0.003, **extra):
        self.name, self.fabric, self.gap, self.res, self.hem_w, self.thick = name, fabric, gap, res, hem, thick; self.extra = extra
        self.lv = [mesh]
        for _ in range(up): self.lv.append(self.lv[-1].subdivide())
        self.low, self.high, self.X = self.lv[0], self.lv[-1], None

    def lift(self, a):
        """Carry a per-vertex value from the coarse mesh to the fine one."""
        for l in self.lv[:-1]: E = l.edges()[0]; a = np.concatenate([a, (a[E[:, 0]] + a[E[:, 1]]) / 2])
        return a

    def lift_uv(self, u):
        """Carry per-corner values (triangles, 3, k) from the coarse mesh to the fine one."""
        for _ in self.lv[:-1]:
            ab, bc, ca = (u[:, 0] + u[:, 1]) / 2, (u[:, 1] + u[:, 2]) / 2, (u[:, 2] + u[:, 0]) / 2
            u = np.concatenate([np.stack(t, 1) for t in ((u[:, 0], ab, ca), (ab, u[:, 1], bc), (ca, bc, u[:, 2]), (ab, bc, ca))])
        return u

    def settle(self, S, field, start=None, push=True, **k):
        """Put the piece on the standing body and let it hang."""
        h = self.high; X0 = skin(h.V, h.W, S) if start is None else start
        if push: X0 = field.push(X0, self.gap)
        self.X = drape(h, X0, field, coarse=[l.edges()[0] for l in self.lv[:-1]], gap=self.gap, **k); return self

    def keep(self, faces):
        """Drop coarse triangles (hidden under other clothes) and carry the draped positions along."""
        if faces.all(): return self
        t = cKDTree(self.high.V); m = self.low.sub(faces); n = len(self.lv); self.lv = [m]
        for _ in range(n - 1): self.lv.append(self.lv[-1].subdivide())
        self.low, self.high = self.lv[0], self.lv[-1]; self.X = self.X[t.query(self.high.V)[1]]; return self

    @property
    def Xl(self): return self.X[:len(self.low.V)]


def hidden(m, X, outer, reach=.03, margin=.022, rings=1):
    """Triangles of m (posed at X) that lie well under one of the outer layers [(mesh, positions[, reach, margin, depth]), ...]. Loose layers (shawls) need a longer reach,
    closed shapes (a rolled kerchief) a depth, so that the cloth is only cut away well inside them."""
    N = m.normals(X); cov = np.zeros(len(X), bool); usual = reach, margin, -.004
    for o, Y, *own in outer:
        reach, margin, depth = (*own, *usual[len(own):]); n = o.normals(Y); d, i = cKDTree(Y).query(X, distance_upper_bound=reach); ok = np.isfinite(d); i = np.where(ok, i, 0); v = Y[i] - X
        B = np.unique(o.boundary()); inner = np.ones(len(Y), bool)
        if len(B): inner = cKDTree(Y[B]).query(Y, distance_upper_bound=margin)[0] > margin
        cov |= ok & inner[i] & ((v * n[i]).sum(1) > depth)
    A = m.neighbours()
    for _ in range(rings): cov &= np.asarray(A @ (~cov).astype(float)).ravel() == 0
    return cov[m.F].all(1)


def hem(m, X, W, N, inward=0.006, thick=0.003, edge=None):
    """Turn the raw edges in: an edge strip and a return strip inside, so the cloth reads as thick. Returns a mesh, or None.
    edge: points on the garment's true edges. Edges that only exist because hidden cloth was cut away get no strip."""
    B = m.boundary()
    if edge is not None and len(B): e = cKDTree(edge).query(X)[0] < 1e-6; B = B[e[B].all(1)]
    if not len(B): return None
    v, inv = np.unique(B, return_inverse=True); inv = inv.reshape(-1, 2); n = len(v)
    opp = {(a, b): c for f in m.F.tolist() for a, b, c in (f, f[1:] + f[:1], f[2:] + f[:2])}; o = np.array([opp[a, b] for a, b in B.tolist()])
    unit = lambda q: q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9); e = unit(X[B[:, 1]] - X[B[:, 0]]); g = X[o] - X[B[:, 0]]; g = unit(g - (g * e).sum(1, keepdims=True) * e)
    d = np.zeros((n, 3)); np.add.at(d, inv[:, 0], g); np.add.at(d, inv[:, 1], g); d = unit(d - (d * N[v]).sum(1, keepdims=True) * N[v])          # into the cloth, square to the edge
    X0 = X[v]; X1 = X0 - N[v] * thick + d * thick * .3; X2 = X1 + d * inward - N[v] * thick * .5
    # where the cloth rolls (a lapel) a straight return strip would come out through it: press it back under the surface
    P, Q = Field.samples(X, m.F, .003); near = cKDTree(P)
    for Y, deep in ((X1, .8), (X2, 1.6)):
        for _ in range(2):
            q, j = near.query(Y, k=24); ok = ((Q[j] * N[v][:, None]).sum(2) > .3) & (q < .02); r = np.arange(n); s = j[r, ok.argmax(1)]; g = deep * thick - ((P[s] - Y) * Q[s]).sum(1); Y += Q[s] * -np.where(ok.any(1) & (g > 0), g, 0)[:, None]
    i, j = inv.T; h = [X1[i] * (1 - a) * (1 - b) + X1[j] * a * (1 - b) + X2[i] * (1 - a) * b + X2[j] * a * b for a in (0, .25, .5, .75, 1) for b in (.3, .65, 1)]; flat = np.ones(len(B), bool)
    for Y in h: q, s = near.query(Y, k=24); r = np.arange(len(B)); ok = (Q[s] * N[v][i][:, None]).sum(2) > .3; s = s[r, ok.argmax(1)]; flat &= ((P[s] - Y) * Q[s]).sum(1) > .5 * thick          # else no return strip there
    XX = np.concatenate([X0, X1, X1, X2])
    uv = {}
    for f in range(len(m.F)):
        for k in range(3): uv[(m.F[f, k], m.F[f, (k + 1) % 3])] = (m.UV[f, k], m.UV[f, (k + 1) % 3], m.UV[f].mean(0))
    F, U = [], []
    for (a, b), (i, j), whole in zip(B, inv, flat):
        ua, ub, um = uv[(a, b)]; da, db = (um - ua) * .12, (um - ub) * .12
        for s, (o, l) in enumerate(((0, n), (2 * n, 3 * n))[:1 + whole]):
            u0, u1, u2, u3 = ua + da * s, ub + db * s, ub + db * (s + 1), ua + da * (s + 1)
            F += [[j + o, i + o, i + l], [j + o, i + l, j + l]]; U += [[u1, u0, u3], [u1, u3, u2]]
    r = Mesh(XX, F, U, None if W is None else np.concatenate([W[v]] * 4)); return r
