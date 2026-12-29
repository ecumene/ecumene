"""Harness for the horse: straps laid on a distance field of the body, collar with hames, pad, breeching, blinkered bridle, reins.

Everything is made for the left side (x > 0) and mirrored on export; pieces that end on x = 0 meet their mirror image there.
Follows the horse in Memorial University photograph 2706 (seen in the photo: collar with light hames and knobs, pad with girth, strap
to the shaft, studded back strap, loin strap, breeching, blinkers, browband rosettes). Strap widths are guesses.
"""
import numpy as np
from scipy.interpolate import CubicSpline
from rig import Mesh, grid, join
from cloth import Field
from tailor import Piece, borrow
from fabric import noise, mix, hexc, smooth, Plain

FLIP = np.array([-1., 1, 1])


class Band:
    """Harness leather running along u: polished top, pale worn edges, a line of stitching inside each edge."""
    def __init__(s, base='#2a2019', w=.03, off=.01, rough=.46, stitch=.0035, wear=.35, seed=1): s.base, s.w, s.off, s.rough, s.st, s.wear, s.seed = hexc(base), w, off, rough, stitch, wear, seed
    def __call__(s, c):
        P, (u, v) = c['P'], c['uv'].T; e = np.minimum(v - s.off, s.w - v + s.off); g = noise(P, .004, 2, s.seed); t = noise(P, .07, 4, s.seed + 1)
        col = np.repeat(s.base[None], len(P), 0) * (1 + .06 * g + .18 * t)[:, None]; k = s.wear * np.exp(-np.abs(e) / .0022) * (.6 + .5 * t); col = mix(col, np.minimum(s.base * 2.4 + .05, 1), np.clip(k, 0, 1)); h = .00025 * g
        r = s.rough + .10 * t + .06 * g + .12 * k
        if s.st: q = np.exp(-((e - s.st) / .0008) ** 2) * (np.sin(u * 2 * np.pi / .006) > -.4); col = mix(col, hexc('#8d7a58'), .5 * q); h = h - .0004 * np.exp(-((e - s.st) / .001) ** 2)
        return np.clip(col, 0, 1), np.clip(r, .1, 1), h


class Metal(Plain):
    metal = 1.0


def leather(w, thick, sink=.006, **k): return Band(w=w, off=sink + thick, **k)


BRASS, STEEL, IRON = Metal('#9c7d45', rough=.34, var=.14), Metal('#b4aea2', rough=.36, var=.12), Metal('#6b6661', rough=.52, var=.2)


def cap(m):
    """Close the holes of a mesh with fans."""
    B = m.boundary(); nxt = {b: a for a, b in B}; V, F = list(m.V), [m.F]; seen = set()
    for a in list(nxt):
        if a in seen: continue
        ring = [a]; seen.add(a); b = nxt[a]
        while b != a and b in nxt and b not in seen: ring.append(b); seen.add(b); b = nxt[b]
        c = len(V); V.append(m.V[ring].mean(0)); F.append(np.array([[ring[i], ring[(i + 1) % len(ring)], c] for i in range(len(ring))]))
    return np.array(V), np.concatenate(F)


def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


class Tack:
    def __init__(s, body, ix, h=.008):
        s.b, s.ix, s.pieces = body, ix, []; tail = sum(body.W[:, ix[b]] for b in ix if b.startswith('Tail')) > .5; core = body.sub(~tail[body.F].all(1)); V, F = cap(core)
        s.f = Field(V.min(0) - .12, V.max(0) + .12, h).add_solid(V, F).smooth(.5)

    # -------- measuring
    def w(s, **k):
        """Weights for a rigid part: w(Spine2=1)."""
        o = np.zeros(len(s.ix)); [o.__setitem__(s.ix[b], v) for b, v in k.items()]; return o / o.sum()

    def first(s, O, D, d=0.0, far=1.0):
        """Where rays from inside the body first come out (to distance d)."""
        O, D = np.atleast_2d(np.asarray(O, float)), unit(np.atleast_2d(np.asarray(D, float))); O, D = np.broadcast_arrays(O, D); t = np.arange(0, far, .002); v = s.f.at(O[:, None] + D[:, None] * t[None, :, None]) > d; ins = np.cumsum(~v, 1) > 0; k = (v & ins).argmax(1); return O + D * t[k][:, None]

    def snap(s, P, d):
        P = np.array(P, float)
        for _ in range(12): P -= s.f.grad(P, .01) * np.clip(s.f.at(P) - d, -.03, .03)[..., None] * .8
        return P

    @staticmethod
    def curve(P, step, closed=False):
        """Even points on a smooth curve through P. Ends on x = 0 cross it squarely."""
        P = np.asarray(P, float); P = P[np.r_[True, np.linalg.norm(np.diff(P, axis=0), axis=1) > 1e-5]]; a, b = abs(P[0, 0]) < 1e-9 and not closed, abs(P[-1, 0]) < 1e-9 and not closed; n = len(P)
        if closed: P = np.concatenate([P, P[:1]])
        Q = np.concatenate([P[1:2] * FLIP] * int(a) + [P] + [P[-2:-1] * FLIP] * int(b)); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; c = CubicSpline(t, Q, bc_type='periodic' if closed else 'natural'); t0, t1 = t[int(a)], t[len(t) - 1 - int(b)]
        f = np.linspace(t0, t1, 400); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c(f), axis=0), axis=1))]; m = max(2, int(np.ceil(L[-1] / step)) + 1); o = c(np.interp(np.linspace(0, L[-1], m), L, f))
        if a: o[0, 0] = 0
        if b: o[-1, 0] = 0
        return o[:-1] if closed else o

    @staticmethod
    def ends(P): return abs(P[0, 0]) < 1e-9, abs(P[-1, 0]) < 1e-9

    @classmethod
    def soft(s, P, a=None, b=None):
        a, b = s.ends(P) if a is None else (a, b); Q = P.copy(); Q[1:-1] = .5 * P[1:-1] + .25 * (P[:-2] + P[2:])
        if a: Q[0] = .5 * P[0] + .25 * (P[1] + P[1] * FLIP)
        if b: Q[-1] = .5 * P[-1] + .25 * (P[-2] + P[-2] * FLIP)
        return Q

    def tangent(s, P, closed=False):
        if closed: return unit(np.roll(P, -1, 0) - np.roll(P, 1, 0))
        T = np.gradient(P, axis=0); a, b = s.ends(P)
        if a: T[0] = P[1] - P[1] * FLIP
        if b: T[-1] = P[-2] * FLIP - P[-2]
        return unit(T)

    # -------- making
    def add(s, name, mesh, fab, res=1.2, both=True, covers=True):
        """both: the piece also exists on the right side."""
        p = Piece(name, mesh, fab, up=0, hem=0, res=res); p.X = mesh.V.copy(); p.both = both; s.pieces.append(p); return p

    def weights(s, P, W, n):
        """W: None (from the body), one set of weights, or a pair blended from the start to the end of the part."""
        if W is None: w = borrow(P, s.b.V, s.b.W, k=8, soft=.03)
        elif isinstance(W, tuple): t = np.linspace(0, 1, len(P))[:, None]; w = W[0] * (1 - t) + W[1] * t
        else: w = np.repeat(W[None], len(P), 0)
        return np.repeat(w, n, 0)

    def strap(s, name, P, width=.03, thick=.004, fab=None, lift=.001, step=.032, taut=6, free=False, N=None, W=None, both=True, sink=.006, closed=False, sew=True, shut=True, res=1.2, field=None, **k):
        f = field or s.f; P = s.curve(P, step, closed); a, b = s.ends(P) if not closed else (False, False)
        if not free:
            P = s.snap(P, lift)
            for _ in range(taut):
                P = f.push(s.soft(P), lift)
                if a: P[0, 0] = 0
                if b: P[-1, 0] = 0
        if N is None: N = f.grad(P, .014)
        elif callable(N): N = N(P)
        N = np.broadcast_to(np.asarray(N, float), P.shape).copy(); T = s.tangent(P, closed)
        if a: N[0, 0] = 0
        if b: N[-1, 0] = 0
        for _ in range(0 if free else 3): N = s.soft(N, a, b)
        N = unit(N - T * (N * T).sum(1, keepdims=True)); B = np.cross(N, T); E = [P - B * width / 2, P + B * width / 2]
        if not free:
            for i in (0, 1):
                for _ in range(4): E[i] = E[i] - N * np.clip(f.at(E[i]) - lift, -.012, .010)[:, None] * .7
        L, R = E; th = np.full(len(P), thick); sk = np.full(len(P), sink)
        if shut and not closed and not free:
            for i, q in ((0, a), (-1, b)):
                if not q: L[i] -= N[i] * (thick + .004); R[i] -= N[i] * (thick + .004)
        th, sk = th[:, None], sk[:, None]; G = np.stack([L, L + N * th, R + N * th, R] if free else [L - N * sk, L + N * th, R + N * th, R - N * sk], 1); al = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; x = np.array([0, thick, thick + width, 2 * thick + width]) if free else np.array([0, sink + thick, sink + thick + width, 2 * (sink + thick) + width])
        if free: G = np.concatenate([G, G[:, :1]], 1); x = np.r_[x, 2 * thick + 2 * width]
        if closed: G = np.concatenate([G, G[:1]]); al = np.r_[al, al[-1] + np.linalg.norm(P[-1] - P[0])]
        uv = np.stack(np.broadcast_arrays(al[:, None], x[None]), -1); w = s.weights(np.concatenate([P, P[:1]]) if closed else P, W, G.shape[1]); m = grid(G, uv, w); q = G.shape[1]
        n = m.fnormals(); ref = np.concatenate([N, N[:1]]) if closed else N; top = np.abs(m.F % q - 1.5).max(1) < 1; i = m.F[top][:, 0] // q
        if (n[top] * ref[i]).sum() < 0: m.F = m.F[:, ::-1]; m.UV = m.UV[:, ::-1]
        if free or closed: w0 = m.W; m = m.weld(1e-6)
        return s.add(name, m, fab or leather(width, thick, 0 if free else sink, stitch=.0035 if sew else 0, **k), res, both)

    def tube(s, name, P, r, fab, k=6, step=.03, closed=False, up=None, flat=1.0, W=None, both=True, caps=True, res=1.0, raw=False):
        """Round bar or roll along a curve. r: radius (number or one per point); flat: height of the section relative to its width, measured along `up`."""
        P = np.asarray(P, float) if raw else s.curve(P, step, closed); n = len(P); T = s.tangent(P, closed); r = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, np.size(r)), np.atleast_1d(r)); u = np.array([0, 0, 1.]) if up is None else np.asarray(up, float); u = np.broadcast_to(u, P.shape)
        U = u - T * (u * T).sum(1, keepdims=True); bad = np.linalg.norm(U, axis=1) < .15; U[bad] = np.cross(T[bad], [1., 0, 0]); U = unit(U); S = np.cross(T, U); a = np.linspace(0, 2 * np.pi, k + 1); G = P[:, None] + (r[:, None] * np.cos(a))[..., None] * S[:, None] + (r[:, None] * np.sin(a) * flat)[..., None] * U[:, None]
        al = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        if closed: G = np.concatenate([G, G[:1]]); al = np.r_[al, al[-1] + np.linalg.norm(P[-1] - P[0])]
        uv = np.stack(np.broadcast_arrays(al[:, None], a[None] * r.mean() * (1 + flat) / 2), -1); w = s.weights(np.concatenate([P, P[:1]]) if closed else P, W, k + 1); m = grid(G, uv, w); A, B = s.ends(P)
        if caps and not closed:
            for i, sg, q in ((0, -1, A), (-1, 1, B)):
                if q: continue
                j = np.arange(k + 1) + (0 if i == 0 else (n - 1) * (k + 1)); c = len(m.V); m.V = np.concatenate([m.V, (P[i] + sg * T[i] * r[i] * .5)[None]]); m.W = np.concatenate([m.W, m.W[j[:1]]]); F = np.stack([j[:-1], j[1:], np.full(k, c)], 1); F = F[:, ::-1] if i == 0 else F
                o = uv[i, :, 1]; e = np.stack([np.stack([np.full(k, al[i]), o[:-1]], 1), np.stack([np.full(k, al[i]), o[1:]], 1), np.stack([np.full(k, al[i] + sg * r[i]), (o[:-1] + o[1:]) / 2], 1)], 1); e = e[:, ::-1] if i == 0 else e; m.F = np.concatenate([m.F, F]); m.UV = np.concatenate([m.UV, e]); m.part = np.zeros(len(m.F), int)
        c = P[m.F[0] // (k + 1) % n].mean(0); f = m.fnormals()
        if (f[:n] * (m.V[m.F[:n]].mean(1) - P[np.minimum(m.F[:n, 0] // (k + 1), n - 1) % n])).sum() < 0: m.F = m.F[:, ::-1]; m.UV = m.UV[:, ::-1]
        return s.add(name, m.weld(1e-6), fab, res, both)

    def ring(s, name, c, axis, R, r, fab, W, n=12, k=5, both=True, oval=1.0, up=None):
        ax = unit(np.asarray(axis, float)); u = np.array([0, 0, 1.]) if up is None else np.asarray(up, float); u = unit(u - ax * (u @ ax)); v = np.cross(ax, u); a = np.linspace(0, 2 * np.pi, n, endpoint=False); P = c + R * (np.cos(a)[:, None] * u * oval + np.sin(a)[:, None] * v); return s.tube(name, P, r, fab, k, closed=True, W=W, both=both, raw=True, up=ax)

    def buckle(s, name, c, along, N, w, W, fab=BRASS, r=.0032, both=True):
        """A square buckle lying on a strap."""
        t = unit(np.asarray(along, float)); n = unit(np.asarray(N, float)); t = unit(t - n * (t @ n)); b = np.cross(n, t); h, l = w / 2 + .001, w * .30; q = np.array([(-l, -h), (l, -h), (l, h), (-l, h)]); P = c + n * .003 + q[:, :1] * t + q[:, 1:] * b; P = np.concatenate([np.linspace(P[i], P[(i + 1) % 4], 3)[:2] for i in range(4)]); return s.tube(name, P, r, fab, 4, closed=True, W=W, both=both, raw=True, up=n)

    def dome(s, name, C, N, r, h, fab, W, k=8, both=True, res=1.0):
        """Round studs, rosettes and knobs: one low cap for every row of C."""
        C, N = np.atleast_2d(C), np.atleast_2d(N); M = []
        for i, (c, n) in enumerate(zip(C, N)):
            u = unit(np.cross(n, [0, 1., .3])); v = np.cross(n, u); a = np.linspace(0, 2 * np.pi, k + 1); d = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v; G = np.stack([c + d * r - n * .002, c + d * r * .8 + n * h * .6, np.repeat((c + n * h)[None], k + 1, 0)])
            q = np.array([1., .8, .001]); uv = np.stack([.5 + .5 * q[:, None] * np.cos(a), .5 + .5 * q[:, None] * np.sin(a)], -1) * 2 * r; w = W if np.ndim(W) == 1 else W[i]; m = grid(G, uv, np.repeat(w[None], 3 * (k + 1), 0)); f = m.fnormals()
            if (f @ n).sum() < 0: m.F = m.F[:, ::-1]; m.UV = m.UV[:, ::-1]
            M.append(m.weld(1e-6))
        return s.add(name, join(M), fab, res, both)


def harness(body, ix, eye, bit):
    """The whole set. eye: centre of the left eye; bit: corner of the mouth."""
    t = Tack(body, ix); f = t.f; X, Y, Z = np.eye(3); trunk = t.w(Spine2=1); head = t.w(Head=1); ys = -.24                       # ys: where pad and shaft loops sit

    # ---- collar: a padded roll round the root of the neck, a thinner roll in front, hames in the groove
    top, bot = np.array([0, -.500, 1.500]), np.array([0, -.775, 1.085]); O = (top + bot) / 2; U = unit(top - bot); M = np.cross(X, U); M = -M if M[1] > 0 else M; nc = 22; a = np.linspace(0, np.pi, nc); D = np.sin(a)[:, None] * X + np.cos(a)[:, None] * U
    H = t.first(O, D, .0, .6); H = np.array([t.snap(h[None], .002)[0] if 0 < i < nc - 1 else h for i, h in enumerate(H)]); H[[0, -1], 0] = 0
    for _ in range(3): H = t.soft(H); H = f.push(H, .002); H[[0, -1], 0] = 0
    c = (np.cos(a) + 1) / 2; out = .034 + .026 * np.sin(a) + .004 * (1 - c); wide = .046 + .016 * np.sin(a * .5) ** 2 * np.sin(a) + .004                                             # half sizes of the roll
    n = f.grad(H, .02); n[:, 0] = np.where((a < .01) | (a > 3.13), 0, n[:, 0]); n = unit(n - M * (n @ M)[:, None]); k = 10; b = np.linspace(0, 2 * np.pi, k + 1)
    G = np.stack([H + n * (out * (.72 + np.sign(np.cos(q)) * np.abs(np.cos(q)) ** .8 * .98))[:, None] + M * (wide * np.sign(np.sin(q)) * np.abs(np.sin(q)) ** .8)[:, None] for q in b], 1); al = np.r_[0, np.cumsum(np.linalg.norm(np.diff(H, axis=0), axis=1))]
    m = grid(G, np.stack(np.broadcast_arrays(al[:, None], b[None] * .05), -1), np.repeat(trunk[None], G.shape[0] * G.shape[1], 0)); fn = m.fnormals(); ctr = (H + n * (out * .7)[:, None])[m.F[:, 0] // (k + 1)]
    if (fn * (m.V[m.F].mean(1) - ctr)).sum() < 0: m.F = m.F[:, ::-1]; m.UV = m.UV[:, ::-1]
    t.add('collar', m.weld(1e-6), Band('#2b211b', w=9, off=-1, rough=.5, stitch=0, wear=0), .9); fore = H + n * (out * 1.02)[:, None] + M * (wide + .004)[:, None]; fore[[0, -1], 0] = 0; t.tube('forewale', fore, .0175, Band('#33271e', w=9, off=-1, rough=.44, stitch=0, wear=0, seed=4), 7, raw=True, W=trunk, res=.8, up=n)
    hb = H + n * (out * 1.74 + .004)[:, None] + M * (wide * .52)[:, None]; i0, i1 = 3, nc - 2; tip = hb[i0] + U * .150 + X * .050 + M * .012; path = np.concatenate([[tip, hb[i0] + U * .075 + X * .024 + M * .004], hb[i0:i1]])
    t.tube('hame', path, [.0085, .010, .013, .0145, .015, .0145, .012, .009], STEEL, 6, step=.04, up=np.concatenate([n[[i0, i0]], n[i0:i1]]).mean(0) * 0 + X, flat=.62, W=trunk); t.dome('hame knob', tip - unit(tip - path[1]) * .004, unit(tip - path[1]), .017, .024, STEEL, trunk, 8)
    s0 = hb[i0] + U * .012; t.strap('hame strap', [np.r_[0, s0[1:] + U[1:] * .012], (s0 + np.r_[0, s0[1:] + U[1:] * .012]) / 2 + U * .002, s0 + n[i0] * .010], .024, .004, W=trunk, free=True, N=lambda P: U * np.ones((len(P), 1)), step=.03); e = hb[i1 - 1]
    t.tube('hame chain', [np.r_[0, e[1:] - U[1:] * .022], e * [.5, 1, 1] - U * .018, e], .0055, STEEL, 5, step=.02, W=trunk); iq = 13; hook = hb[iq] + n[iq] * .014; t.dome('draught plate', hook - n[iq] * .006, n[iq], .021, .012, STEEL, trunk, 8); it = 7; ter = hb[it] + n[it] * .026; t.ring('hame terret', ter, unit(U + .2 * M), .021, .0036, BRASS, trunk)

    # ---- pad behind the withers, back band down to the shaft loop, girth and belly band
    a = np.radians(np.r_[0, 8, 16, 25, 34, 43, 52, 60, 66]); us = np.array([-1, -.97, -.72, -.3, .25, .72, .97, 1]); G = np.empty((len(a), len(us), 3)); W0 = .078
    for i, q in enumerate(a):
        wd = W0 * (1 - .10 * smooth(np.array([q]), .8, 1.15)[0]); y = ys + us * wd; h = t.first(np.stack([0 * y, y, 0 * y + 1.02], 1), [np.sin(q), 0, np.cos(q)], .001); nn = f.grad(h, .02); nn[:, 0] = 0 if i == 0 else nn[:, 0]; nn = unit(nn); hh = (.010 + .030 * (1 - np.abs(us) ** 3)) * (.55 + .45 * np.exp(-((q - .42) / .40) ** 2)); hh = hh * (1 if i < len(a) - 1 else .25); hh[[0, -1]] = -.006; G[i] = h + nn * hh[:, None]
        if i == 0: G[i, :, 0] = 0
    al = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G[:, 3], axis=0), axis=1))]; ac = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G[3], axis=0), axis=1))]; m = grid(G, np.stack(np.broadcast_arrays(al[:, None], ac[None]), -1), None); m.W = t.weights(m.V, trunk, 1); fn = m.fnormals()
    if (fn[:, 2].sum()) < 0: m.F = m.F[:, ::-1]; m.UV = m.UV[:, ::-1]
    t.add('pad', m, Band('#2a201a', w=ac[-1] - .044, off=.022, rough=.46, stitch=.006), 1.1); over = Field(f.lo, f.lo + (f.n - 1) * f.h, f.h); over.d = f.d.copy(); over.add_sheet(np.concatenate([m.V, m.V * FLIP]), np.concatenate([m.F, m.F[:, ::-1] + len(m.V)]), thick=.0, depth=.06)
    q = np.radians([0, 12, 25, 38, 50, 60]); band = t.first(np.stack([0 * q, 0 * q + ys, 0 * q + 1.02], 1), np.stack([np.sin(q), 0 * q, np.cos(q)], 1), .001); band = over.push(band, .004, 20); band[0, 0] = 0; loop_c = np.array([.366, ys, .975]); lx, lz = .037, .050
    t.strap('back band', np.concatenate([band, [[.352, ys, 1.105], loop_c + [.004, 0, lz + .012]]]), .040, .005, W=trunk, free=True, N=lambda P: unit(P - [0, ys, 1.02]) * [1, 0, 1], step=.04)
    sq = np.array([(1, .72), (.72, 1), (-.72, 1), (-1, .72), (-1, -.72), (-.72, -1), (.72, -1), (1, -.72)]); t.strap('shaft loop', loop_c + np.stack([sq[:, 0] * lx, 0 * sq[:, 0], sq[:, 1] * lz], 1), .036, .007, W=trunk, free=True, closed=True, step=.019, N=lambda P: unit((P - loop_c) * [1, 0, 1])); t.buckle('loop buckle', loop_c + [.008, 0, lz + .075], [0, 0, 1], [1, 0, .25], .040, trunk)
    g = np.radians(np.r_[62:180:15j]); gy = np.interp(g, [1.0, np.pi], [ys + .005, ys - .055]); P = t.first(np.stack([0 * g, gy, 0 * g + 1.02], 1), np.stack([np.sin(g), 0 * g, np.cos(g)], 1), .001); P[-1, 0] = 0; t.strap('girth', P, .058, .005, step=.05, W=None); t.buckle('girth buckle', P[2] + f.grad(P[2:3])[0] * .006, P[3] - P[1], f.grad(P[2:3])[0], .054, borrow(P[2:3], body.V, body.W)[0])
    g = np.radians(np.r_[128:180:8j]); P = t.first(np.stack([0 * g, 0 * g + ys + .03 - .02 * (g - 2.2), 0 * g + 1.02], 1), np.stack([np.sin(g), 0 * g, np.cos(g)], 1), .006); P[-1, 0] = 0; t.strap('belly band', np.concatenate([[loop_c - [.004, 0, lz + .006]], [[.325, ys + .012, .865]], P]), .034, .005, W=trunk, free=True, N=lambda P: unit((P - [0, ys, 1.02]) * [1, 0, 1]), step=.045)
    pt = t.first([[0, ys, 1.02]], [np.sin(.52), 0, np.cos(.52)], .036)[0]; t.ring('pad terret', pt + unit(np.array([.5, 0, .87])) * .020, X * .5 + Y, .021, .0036, BRASS, trunk)

    # ---- back strap with studs, crupper, loin and hip straps, breeching
    y = np.r_[ys + .06:.60:9j]; P = np.stack([0 * y, y, 0 * y], 1); P = t.first(P + Z * 1.1, Z, .001); bw = t.strap; L = t.curve(np.concatenate([P + [.0001, 0, 0]]), .045); L[:, 0] = 0; L = t.snap(L, .001); L[:, 0] = 0
    nn = f.grad(L, .02); nn[:, 0] = 0; nn = unit(nn); m = grid(np.stack([L + X * x - nn * h for x, h in ((0, -.004), (.017, -.003), (.019, .008))], 1), np.stack(np.broadcast_arrays(np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))][:, None], np.array([0, .017, .028])[None]), -1), np.repeat(borrow(L, body.V, body.W, 8, .03), 3, 0)); m.W = (m.W + m.W[:, t_swap(ix)]) / 2
    if m.fnormals()[:, 2].sum() < 0: m.F = m.F[:, ::-1]; m.UV = m.UV[:, ::-1]
    t.add('back strap', m, Band('#2a201a', w=.034, off=-.017, stitch=.0035)); st = t.curve(L[1:-1] + [.0001, 0, 0], .062); st[:, 0] = 0; sn = f.grad(st, .02); sn[:, 0] = 0; sw = borrow(st, body.V, body.W, 8, .03); t.dome('studs', st + unit(sn) * .003, unit(sn), .0085, .006, BRASS, (sw + sw[:, t_swap(ix)]) / 2, 7, both=False)
    e = L[-1]; t.tube('crupper', [e + [.010, -.03, .004], e + [.022, .012, -.012], e + [.047, .050, -.060], e + [.040, .078, -.112], e * [0, 1, 1] + [0, .092, -.130]], .0085, Band('#2a201a', w=9, off=-1, stitch=0, wear=0), 6, step=.028, W=t.w(Pelvis=1, Tail=1)); down = lambda y0, y1, a1, z0=1.0, n=9: t.first(np.stack([0 * (q := np.linspace(0, np.radians(a1), n)), y0 + (y1 - y0) * (q / q[-1]) ** 1.3, 0 * q + z0], 1), np.stack([np.sin(q), 0 * q, np.cos(q)], 1), .001)
    loin = down(.20, .235, 98); loin[0, 0] = 0; t.strap('loin strap', loin, .030, .004, lift=.002, step=.05); hip = down(.44, .50, 98, 1.0); hip[0, 0] = 0; t.strap('hip strap', hip, .030, .004, lift=.002, step=.05)
    q = np.radians(np.r_[-28, -10, 5, 20, 35, 50, 62, 72, 80, 86, 90]); P = t.first(np.stack([0 * q, 0 * q + .33, 0 * q + .965], 1), np.stack([np.cos(q), np.sin(q), 0 * q], 1), .001, .6); P[-1, 0] = 0; keep = P.copy(); t.strap('breeching', P, .066, .008, lift=.003, step=.045, taut=14); fr = t.snap(P[:1], .012)[0]; fw = borrow(fr[None], body.V, body.W)[0]; t.ring('breeching ring', fr, f.grad(fr[None])[0], .024, .0040, STEEL, fw)
    y = np.linspace(fr[1] - .02, ys + .05, 7); P = t.first(np.stack([0 * y, y, np.linspace(fr[2], .985, 7)], 1), X, .001); t.strap('breeching strap', np.concatenate([[t.snap(fr[None], .001)[0]], P[1:], [[.325, ys + .012, .985]]]), .032, .004, lift=.002, step=.055, taut=2)
    c = loin[4]; t.dome('loin rosette', c + f.grad(c[None])[0] * .004, f.grad(c[None])[0], .016, .006, BRASS, borrow(c[None], body.V, body.W)[0]); tug = [hook + n[iq] * .004, hook * .72 + (loop_c + [.022, -.022, .012]) * .28 + [.004, 0, -.006], hook * .35 + (loop_c + [.022, -.022, .012]) * .65 + [.004, 0, -.008], loop_c + [.022, -.022, .012]]; t.strap('tug', tug, .042, .008, W=trunk, free=True, N=lambda P: unit(np.array([1, -.12, .1]) * np.ones((len(P), 1))), step=.05); t.buckle('tug buckle', tug[2] + X * .009, tug[3] - tug[1], X, .042, trunk)
    t.shaft = loop_c; bridle(t, eye, bit, head, ter, pt); return t


def t_swap(ix): n = sorted(ix, key=ix.get); return [ix[b[:-1] + {'L': 'R', 'R': 'L'}[b[-1]]] if b[-1] in 'LR' and b[:-1] + 'L' in ix and b[:-1] + 'R' in ix else ix[b] for b in n]


def bridle(t, eye, bit, head, ter, pt):
    f = t.f; X, Y, Z = np.eye(3); trunk = t.w(Spine2=1); ax = unit(np.array([0, bit[1] - eye[1], bit[2] - eye[2]])); fwd = np.cross(X, ax); fwd = -fwd if fwd[1] > 0 else fwd                    # ax: down the face; fwd: out of the face
    at = lambda d, a: t.first(np.array([0, eye[1], eye[2]]) + ax * d - fwd * .045, np.sin(a) * X + np.cos(a) * fwd, .001, .4)[0]                                                                        # d along the head, a round it (0 = front)
    J = at(-.075, 1.72); mouth = t.snap(np.array([[.09, bit[1] + .012, bit[2] + .010]]), .006)[0]; ring = mouth + f.grad(mouth[None])[0] * .008
    q = np.radians([0, 22, 45, 68, 90]); crown = t.first(np.array([0, eye[1] + .178, eye[2] + .080]) + 0 * q[:, None], np.stack([np.sin(q), 0 * q, np.cos(q)], 1), .001, .5)[::-1]; crown[-1, 0] = 0; crown = np.concatenate([[J], [t.snap((J + crown[:1] * 2) / 3 + X * .02, .001)[0]], crown]); t.strap('crown', crown, .024, .0035, step=.028, W=head); cheek = np.array([at(d, a) for d, a in ((-.080, 1.72), (.0, 1.78), (.08, 1.74), (.16, 1.62), (.235, 1.50))]); t.strap('cheekpiece', np.concatenate([cheek, [mouth]]), .022, .0035, step=.03, W=head)
    brow = np.array([at(-.078, a) for a in (0, .4, .8, 1.2, 1.5, 1.70)]); brow[0, 0] = 0; t.strap('browband', brow, .024, .0035, step=.026, W=head); t.dome('rosette', J + f.grad(J[None])[0] * .005, f.grad(J[None])[0], .024, .010, STEEL, head, 10)
    nose = np.array([at(.185, a) for a in (0, .4, .8, 1.2, 1.6, 2.0, 2.4, 2.8, np.pi)]); nose[[0, -1], 0] = 0; t.strap('noseband', nose, .026, .0035, step=.03, W=head); q = np.radians([100, 125, 148, 165, 180]); th = t.first(np.stack([0 * q, eye[1] + np.linspace(.160, .200, 5), 0 * q + eye[2] - .01], 1), np.stack([np.sin(q), 0 * q, np.cos(q)], 1), .001, .5); th[-1, 0] = 0; th = np.concatenate([(crown[3:4] * .7 + crown[2:3] * .3), th]); t.strap('throat lash', th, .018, .003, step=.035, W=head, sew=False)
    # blinker: a stiff leather plate hung on the cheekpiece, standing off in front of the eye
    G = np.empty((6, 6, 3)); e0 = t.snap(eye[None], .001)[0]
    for i, d in enumerate(np.linspace(-.060, .055, 6)):
        r = 1 - .16 * abs(i - 2.5) / 2.5 * (abs(i - 2.5) > 1.6); back = at(d, 1.74); nn = f.grad(back[None], .02)[0]
        for j, q in enumerate(np.linspace(0, 1, 6)): G[i, j] = back + nn * (.006 + .030 * q ** 1.25) + unit(fwd - nn * (fwd @ nn)) * (.118 * q * r) + X * .010 * q
    uv = np.stack(np.meshgrid(np.linspace(0, .12, 6), np.linspace(0, .115, 6)), -1); m = grid(G, uv, None); m.W = t.weights(m.V, head, 1)
    if (m.fnormals() @ X).sum() < 0: m.F = m.F[:, ::-1]; m.UV = m.UV[:, ::-1]
    b = Mesh(m.V - X * .0045, m.F[:, ::-1], m.UV[:, ::-1] + [.14, 0], m.W); t.add('blinker', join([m, b]), Band('#241b16', w=.108, off=.006, rough=.42, stitch=.007), 1.2)
    # bit, reins to the hames and on to the pad
    t.ring('bit ring', ring + ax * .008, X + .25 * fwd, .033, .0038, STEEL, head, 14); start = ring - fwd * .030 + ax * .006; run = [start, start * .72 + ter * .28 - Z * .012, start * .38 + ter * .62 - Z * .018, ter]; t.strap('rein to the hames', run, .020, .0035, W=(head, trunk), free=True, N=lambda P: unit(np.array([1, .1, .25]) * np.ones((len(P), 1))), step=.09, sew=False)
    b = pt + unit(np.array([.5, 0, .87])) * .020; t.strap('rein to the pad', [ter, ter * .5 + b * .5 - Z * .012, b], .020, .0035, W=trunk, free=True, N=lambda P: unit(np.array([.8, 0, .6]) * np.ones((len(P), 1))), step=.09, sew=False)
