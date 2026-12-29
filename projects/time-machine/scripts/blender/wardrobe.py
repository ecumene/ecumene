"""The wardrobe: garments that can be put on any Rocketbox body. Donor garments come from other Rocketbox avatars, the rest is drawn here.

Every function takes a Dresser, makes one or more pieces, lets them hang on the standing body and adds them to it, so call them from the
skin outwards. Heights are given for a man of 1.81 m and scaled to the body with d.z().
"""
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from rig import *
from cloth import Field
from tailor import *
from fabric import *

NPZ, TEX, CACHE = 'npz', 'dl/rocketbox/avatars', 'cache'      # set by people.py; CACHE keeps finished drapes, so a change of colour does not drape again
REF = dict(ankle=.102, knee=.497, hip=.895, waist=1.015, chest=1.321, shoulder=1.428, neck=1.521, head=1.587)
_cache, textures = {}, set()


def avatar(name):
    if name not in _cache: _cache[name] = Avatar(f'{NPZ}/{name}.npz')
    return _cache[name]


def texture(name, part, kind, size=1024):
    import glob
    textures.add(name)
    f = sorted(glob.glob(f'{TEX}/{name}/*_{part}_{kind}.tga'))[0]; return np.asarray(Image.open(f).convert('RGBA').resize((size, size), Image.LANCZOS)).astype(float) / 255


def donor(name, box, drop=None, largest=False):
    """Faces of an avatar's clothes inside UV boxes (u0,u1,v0,v1); boxes are mirrored left/right. drop: function of face colour. largest: whole UV island with most faces in the boxes."""
    J = avatar(name); m = Mesh(J.V, J.F, J.UV, J.W, J.MI).weld(); m = m.sub(m.part == 0); u, v = m.UV.mean(1).T; k = np.zeros(len(u), bool)
    for a, b, c, e in box: k |= ((u > a) & (u < b) | (u > 1 - b) & (u < 1 - a)) & (v > c) & (v < e)
    if drop is not None: t = texture(name, 'body', 'color'); k &= ~drop(sample_faces(t, u, v))
    if largest: l = islands(m); k = l == np.bincount(l[k]).argmax()
    return J, m.sub(k)


def no_lids(A, m, hem_z):
    """Drop the closing faces game models have inside hems and cuffs (their normals run along the body instead of out of it)."""
    N = m.fnormals(); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); C = m.V[m.F].mean(1); r = C - [0, A.head('Spine2')[1], 0]; r[:, 2] = 0; r /= np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-9); bad = (C[:, 2] < hem_z) & ((N * r).sum(1) < .25)
    for s in 'LR':
        e, h = A.head(f'{s} Forearm'), A.head(f'{s} Hand'); x = (h - e) / np.linalg.norm(h - e); t = (C - e) @ x; q = C - e - t[:, None] * x; q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9); on = (np.sign(C[:, 0]) == np.sign(e[0])) & (np.abs(C[:, 0]) > np.abs(e[0])) & (t > np.linalg.norm(h - e) * .72); bad |= on & ((N * q).sum(1) < .3)
    return m.sub(~bad)


def sample_faces(t, u, v): n = len(t); return t[np.clip(((1 - v) * n).astype(int), 0, n - 1), np.clip((u * n).astype(int), 0, n - 1), :3]


# What to keep of each body: hands and shoes (UV boxes, mirrored), and modern collars that must not hold period clothes away.
BASES = {
    # bearded man; his knitted cap (lower edge in head UVs) is pressed onto a skull and painted as hair, so that any other hat fits over it
    'Delivery_Male_01': dict(hands=[(0, .225, 0, .15)], shoes=[(.225, .47, 0, .145), (.252, .3, .14, .275), (.3, .47, .14, .225)], collar=[(.3, .5, .89, 1), (.44, .5, .08, .14)],
                             hat=([0, .07, .14, .22, .35, .5], [.822, .81, .76, .68, .628, .63]), skull=((0, -.018, 1.70), (.080, .102, .100)), hair='Male_Child_01'),
    # man of about sixty, dark hair, grey beard (Gardener_Male_01 has the same head, but gloves)
    'Male_Adult_05': dict(hands=[(0, .24, 0, .175)], shoes=[(.205, .39, 0, .137), (.245, .30, .14, .275)], form='Male_Adult_14'),
    # woman of about fifty, hair drawn back; pony tail, ear rings and pearls are left out, see bun()
    'Female_Adult_02': dict(hands=[(0, .2, .7, 1)], shoes=[(.15, .3, .71, 1)], form='Female_Adult_17', drop=[(.70, .90, .05, .28), (.25, .30, .18, .22), (.15, .17, .24, .30)], cards=False, tail=(0, .142, 1.655)),
    # clean-shaven man of about thirty, short dark hair
    'Male_Adult_07': dict(hands=[(0, .225, 0, .15)], shoes=[(.21, .39, 0, .14), (.25, .295, .14, .27)], form='Male_Adult_14'),
    # woman of about forty, brown hair in a low knot
    'Female_Adult_09': dict(hands=[(0, .2, .7, 1)], shoes=[(.148, .303, .72, 1)], form='Female_Adult_17'),
    # girl of about ten, fair pony tail
    'Female_Child_01': dict(hands=[(0, .2, .7, 1)], shoes=[(.148, .32, .72, 1)]),
    # boy of about ten
    'Male_Child_01': dict(hands=[(0, .23, 0, .15)], shoes=[(.22, .39, 0, .14), (.25, .3, .14, .27)], form='Male_Child_02'),
}


def boxes(u, v, bx):
    k = np.zeros(len(u), bool)
    for a, b, c, e in bx: k |= ((u > a) & (u < b) | (u > 1 - b) & (u < 1 - a)) & (v > c) & (v < e)
    return k


class Base(Avatar):
    """A body from the library: its head, hands and shoes are kept, its modern clothes only serve as the form the new ones hang on."""
    def __init__(s, name):
        super().__init__(f'{NPZ}/{name}.npz'); s.name = name; i = BASES[name]; b = s.MI == 0; l = islands(Mesh(s.V, s.F, s.UV)); n = np.bincount(l); u, v = (np.bincount(l, s.UV.mean(1)[:, k])[l] / n[l] for k in (0, 1))   # whole UV islands, by their middle
        s.is_hand = b & boxes(u, v, i['hands']); s.is_shoe = b & boxes(u, v, i['shoes']) & ~s.is_hand; s.is_collar = b & boxes(u, v, i.get('collar', ())); s.is_head = s.MI == 1; s.is_card = s.MI == 2
        for a0, a1, b0, b1 in i.get('drop', ()): s.is_head &= ~((u > a0) & (u < a1) & (v > b0) & (v < b1))     # by the middle of whole UV islands
        s.gone = (s.MI == 1) & ~s.is_head | (s.is_card if not i.get('cards', True) else False); s.is_card &= bool(i.get('cards', True)); s.tail = i.get('tail'); s.other = i.get('form'); s.plug(s.tail) if s.tail else None
        s.tex = {k: texture(name, 'head', k, 1024)[..., :3] for k in ('color', 'normal', 'specular')}
        if 'hat' in i: s.hat_to_hair(*i['hat'], *i['skull'], i['hair'])

    def complexion(s, lips=.6, grime=0.0, tone=(1, 1, 1), seed=9):
        """Tone down painted lips, add street dirt, shift the skin colour. The faces are photographs of people of today."""
        T = s.tex['color']; n = len(T); x, y = np.meshgrid((np.arange(n) + .5) / n, 1 - (np.arange(n) + .5) / n); m = s.W[:, [s.b(q) for q in ('MUpperLip', 'MBottomLip', 'LMouthCorner', 'RMouthCorner')]].sum(1); f = s.is_head & (m[s.F].min(1) > .5) & (s.UV[..., 1].min(1) > .32)
        if f.any() and lips < 1:
            u = s.UV[f].reshape(-1, 2); lo, hi = u.min(0) - .02, u.max(0) + .02; w = smooth(x, lo[0], lo[0] + .03) * smooth(-x, -hi[0], -hi[0] + .03) * smooth(y, lo[1], lo[1] + .03) * smooth(-y, -hi[1], -hi[1] + .03); skin_ = np.median(T[int(n * .42):int(n * .55), int(n * .30):int(n * .40)].reshape(-1, 3), 0); red = T[..., 0] / np.maximum(T[..., 1], .02) - skin_[0] / skin_[1]; k = w * smooth(red, .02, .30) * (1 - lips); g = skin_ / skin_.mean() * T.mean(2, keepdims=True); T = T + (g - T) * k[..., None]
        T = T * np.asarray(tone)
        if grime: p = np.stack([x.ravel(), y.ravel()], 1); g = smooth(noise(p, .16, 4, seed), .05, .9).reshape(n, n) * grime; T = T * (1 - g[..., None] * np.array([.55, .62, .70]))
        s.tex['color'] = np.clip(T, 0, 1); return s

    def plug(s, at, near=.05):
        """Close the hole a pony tail leaves in the scalp, so that the head is solid and the hole does not show."""
        q = np.round(s.V * 1e5).astype(np.int64); _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); k = np.where(s.is_head)[0]; F = inv[s.F[k]]; E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); U = np.concatenate([s.UV[k][:, [0, 1]], s.UV[k][:, [1, 2]], s.UV[k][:, [2, 0]]]); _, i, c = np.unique(np.sort(E, 1), axis=0, return_inverse=True, return_counts=True); b = c[i.reshape(-1)] == 1; E, U = E[b], U[b]; P = s.V[first]; b = np.linalg.norm(P[E].mean(1) - at, axis=1) < near; E, U = E[b], U[b]
        if not len(E): return
        c = P[E[:, 0]].mean(0); n = len(s.V); s.V = np.concatenate([s.V, [c]]); s.W = np.concatenate([s.W, s.W[first[E[:, 0]]].mean(0)[None]]); add = np.stack([first[E[:, 1]], first[E[:, 0]], np.full(len(E), n)], 1); uv = np.stack([U[:, 1], U[:, 0], np.repeat(U[:, 0].mean(0)[None], len(E), 0)], 1); m = len(E); s.F = np.concatenate([s.F, add]); s.UV = np.concatenate([s.UV, uv]); s.MI = np.concatenate([s.MI, np.ones(m, s.MI.dtype)])
        for a, v in dict(is_hand=False, is_shoe=False, is_collar=False, is_head=True, is_card=False, gone=False).items(): setattr(s, a, np.concatenate([getattr(s, a), np.full(m, v)]))

    def stand(s):
        """The body as a dressmaker's form. BASES can name another avatar in close-fitting clothes, whose body then stands in below the neck."""
        if not s.other: return Mesh(s.form(), s.F, s.UV, s.W, s.MI).sub(~(s.is_card | s.gone)).weld()
        J = avatar(s.other); W = np.pad(J.W, ((0, 0), (0, len(s.bones) - J.W.shape[1]))); m = Mesh(J.V, J.F, J.UV, W, J.MI); m = m.sub(m.part < 2); m.V = skin(m.V, m.W, s.rest @ np.linalg.inv(J.rest)); n, h = s.head('Neck'), s.head('Head')
        m.V = m.V + (h + [0, -.01, .06] - m.V) * (.30 * smooth(m.V[:, 2], n[2] + .01, h[2]))[:, None]; return join([m, Mesh(s.V, s.F, s.UV, s.W, s.MI).sub(s.is_head)]).weld()       # its own head is shrunk away inside this one, so that the form stays closed

    def form(s):
        """The modern collar is laid flat against the neck, the mesh stays closed."""
        V = s.V.copy()
        if s.is_collar.any():
            k = np.setdiff1d(np.unique(s.F[s.is_collar]), np.unique(s.F[~s.is_collar])); n = np.unique(s.F[s.is_head]); n = n[s.V[n, 2] < s.head('Head')[2] + .02]; V[k] = s.V[n[cKDTree(s.V[n]).query(s.V[k])[1]]]
        return V

    def hat_to_hair(s, ux, vx, centre, radii, other):
        """Press a modelled hat onto the skull and cover it with the hair of another head (all heads share one UV layout)."""
        F = s.F[s.is_head]; U = s.UV[s.is_head]; uv = np.zeros((len(s.V), 2)); uv[F.ravel()] = U.reshape(-1, 2); on = np.zeros(len(s.V), bool); on[F.ravel()] = True
        k = on & (uv[:, 1] > np.interp(np.abs(uv[:, 0] - .5), ux, vx) - .004) & (uv[:, 1] > .6); c = np.array(centre); q = np.linalg.norm((s.V - c) / radii, axis=1); s.V = np.where(k[:, None], c + (s.V - c) / np.maximum(q, 1)[:, None], s.V)
        T = s.tex; n = len(T['color']); x, y = np.meshgrid((np.arange(n) + .5) / n, 1 - (np.arange(n) + .5) / n); p = np.stack([x.ravel(), y.ravel()], 1)
        edge = np.interp(np.abs(p[:, 0] - .5), ux, vx) + .012 * noise(p, (.004, .03, 1), 2, 5) + .008 * noise(p, .03, 2, 6) - .008; t = (smooth(p[:, 1] - edge, -.006, .012) * (p[:, 1] > .58)).reshape(n, n, 1)
        own = T['color'][int(n * .385):int(n * .415), int(n * .02):int(n * .13)].reshape(-1, 3); own = own[own.mean(1) < .22]; new = {q: texture(other, 'head', q, n)[..., :3] for q in ('color', 'normal', 'specular')}
        if len(own) > 50: h = new['color'][int(n * .12):int(n * .30), int(n * .05):int(n * .25)].reshape(-1, 3).mean(0); new['color'] = new['color'] * (own.mean(0) * 1.15 / h)
        for q in T: T[q] = T[q] * (1 - t) + new[q] * t


def photo(name, colour=.8, relief=.8, part='body', blur=26, mend=()):
    """Wrinkles, seams and pocket edges from the donor's own photographic texture, without its colour: pass as Cloth(detail=...). mend: UV boxes of labels, studs and modern pockets to leave out."""
    from scipy.ndimage import gaussian_filter
    import bake
    t = texture(name, part, 'color', 2048); n = len(t); hole = np.zeros((n, n))
    for a, b, c, e in mend: hole[int((1 - e) * n):int((1 - c) * n), int(a * n):int(b * n)] = 1
    if len(mend):          # filled from the cloth around, from far to near
        h, fill = gaussian_filter(hole, 2)[..., None], t.mean((0, 1))
        for s in (64, 32, 14): w = gaussian_filter(1 - hole, s)[..., None]; k = np.clip(w / .3, 0, 1); fill = fill * (1 - k) + k * gaussian_filter(t * (1 - hole)[..., None], (s, s, 0)) / np.maximum(w, 1e-3)
        t = t * (1 - h) + h * fill
    L = t[..., :3].mean(2) + .02; b = gaussian_filter(L, blur); D = np.clip(L / b, .45, 1.7) ** colour; N = texture(name, part, 'normal', 2048)[..., :3] * 2 - 1
    if len(mend): N = N * (1 - h) + h * [0, 0, 1.0]
    def col(uv): return bake.sample(D[..., None], uv)[:, 0]
    def nrm(uv): n = bake.sample(N, uv); n[:, :2] *= relief; n[:, 2] = np.maximum(n[:, 2], .25); return n / n[:, 2:]
    return col, nrm


class Dresser:
    """One body in its standing pose, with a distance field that grows with every garment put on."""
    def __init__(s, base, idle, frame=0, shrink=.008, girth=None, margin=.3, arms=9):
        s.A = base; s.girth = girth; s.G = s.lift_arms(base.pose(idle, frame), arms); s.S = base.skin_mats(s.G); s.whole = base.stand(); s.P = skin(s.whole.V, s.whole.W, s.S)
        s.f = Field(s.P.min(0) - margin, s.P.max(0) + margin, .008).add_solid(s.P, s.whole.F, grow=-shrink); s.pieces = []
        for k in ([base.is_head] if base.other else []) + [base.is_hand]: m = Mesh(base.V, base.F, base.UV, base.W).sub(k); s.f.add_solid(skin(m.V, m.W, s.S), m.F)      # bare skin is where it is
        s.f.smooth(.7)
        h = {k: base.head(b)[2] for k, b in dict(ankle='L Foot', knee='L Calf', hip='L Thigh', waist='Spine', chest='Spine2', shoulder='L UpperArm', neck='Neck', head='Head').items()}
        s.zk, s.zv = np.array([0, *REF.values(), 1.815]), np.array([0, *h.values(), base.V[:, 2].max()]); s.k = s.zv[-1] / 1.815; s.mid = base.head('Spine2')[1]
        s.body_mesh = s.whole.subdivide(); s.body_X = skin(s.body_mesh.V, s.body_mesh.W, s.S)

    def lift_arms(s, G, deg):
        """Hold the arms a little away from the body while dressing, so sleeves and side seams have room. The clothes are skinned back afterwards."""
        A = s.A; G = G.copy()
        for sd, sg in (('L', -1), ('R', 1)):
            i0 = A.b(f'{sd} UpperArm'); T = np.eye(4); T[:3, :3] = rot([0, 1, 0], sg * deg); p = G[i0, :3, 3]; T[:3, 3] = p - T[:3, :3] @ p
            for i in range(len(A.bones)):
                j = i
                while j >= 0 and j != i0: j = A.parent[j]
                if j == i0: G[i] = T @ G[i]
        return G

    def z(s, z): return np.interp(z, s.zk, s.zv)

    def wear(s, p, sheet=.003, **k):
        import time, hashlib, os
        t = time.time()
        if p.X is None:
            h = hashlib.sha1(p.high.V.tobytes() + p.high.F.tobytes() + s.f.d.tobytes() + s.S.tobytes() + np.asarray(p.gap, float).tobytes())
            for q in sorted(k): h.update(q.encode() + (np.asarray(k[q], float).tobytes() if k[q] is not None else b''))
            c = f'{CACHE}/{p.name}_{h.hexdigest()[:16]}.npy'
            if CACHE and os.path.exists(c): p.X = np.load(c)
            else:
                p.settle(s.S, s.f, **k)
                if CACHE: os.makedirs(CACHE, exist_ok=True); np.save(c, p.X)
        if sheet: s.f.add_sheet(p.X, p.high.F, sheet)
        s.pieces.append(p); print(f'  {p.name}: {len(p.low.F)} triangles, {len(p.high.V)} cloth points, {time.time() - t:.1f} s', flush=True); return p

    def add_bones(s, names, parent, rests):
        """Extra bones (skirt). They follow their parent until person.motion() swings them."""
        A = s.A; A.add_bones(names, [parent] * len(names), rests); p = s.G[A.b(parent.split(' ', 1)[1])] @ np.linalg.inv(A.rest[A.ix[parent]]); s.G = np.concatenate([s.G, p @ rests]); s.S = A.skin_mats(s.G); n = len(A.bones)
        for m in [s.whole, s.body_mesh] + [l for q in s.pieces for l in q.lv]: m.W = np.pad(m.W, ((0, 0), (0, n - m.W.shape[1])))

    def cast(s, x, z, gap=.004, start=-.6):
        """Depth y of the front of the dressed body at (x, z), standing pose."""
        P = np.stack([x, np.full(len(x), start) + s.mid, z], 1)
        for _ in range(90): P[:, 1] += np.clip(s.f.at(P) - gap, -.004, .03) * .8
        return P[:, 1]

    def ring(s, a, z, c, gap=.004, far=.6, field=None):
        """Radius of the dressed body around the axis c in directions a at heights z, measured from outside."""
        f = field or s.f; D = np.stack([np.cos(a), np.sin(a), 0 * a], 1); o = np.stack([0 * a + c[0], 0 * a + c[1], z], 1); r = np.full(len(a), far)
        for _ in range(160): r -= np.clip(f.at(o + D * r[:, None]) - gap, -.004, .02) * .7
        return r

    def trunk(s, shrink=.008):
        """Distance field of the dressed body without its arms (for skirts and aprons, which hang under the arms)."""
        A = s.A; f = Field(s.f.lo, s.f.lo + (s.f.n - 1) * s.f.h, s.f.h); arms = [A.b(f'{q} {b}') for q in 'LR' for b in ('UpperArm', 'Forearm', 'Hand')] + [i for i, b in enumerate(A.bones) if 'Finger' in b]; P = s.P.copy(); w = s.whole.W[:, arms].sum(1)
        for q, sg in (('L', 1), ('R', -1)): k = (np.sign(s.whole.V[:, 0]) == np.sign(A.head(f'{q} UpperArm')[0])) & (w > .5); c = s.G[A.b(f'{q} UpperArm'), :3, 3] + [-.03 * np.sign(A.head(f'{q} UpperArm')[0]), 0, -.02]; P[k] = c + (P[k] - c) * np.minimum(.03 / np.maximum(np.linalg.norm(P[k] - c, axis=1, keepdims=True), 1e-6), 1)
        f.add_solid(P, s.whole.F, grow=-shrink)
        for p in s.pieces:
            h = p.high; k = (h.W[:, arms].sum(1) < .35)[h.F].all(1)
            if k.sum() > 50 and p.X[:, 2].max() > s.z(.5): f.add_sheet(p.X, h.F[k], .003)
        return f

    def neck_radius(s, a, z, c, tol=.005):
        """Distance from the neck axis c to the skin in directions a at heights z, on the standing body."""
        A = s.A; m = Mesh(A.V, A.F, A.UV, A.W, A.MI).sub(A.is_head); X = skin(m.V, m.W, s.S); P = Field.samples(X, m.F, .003)[0]; P = P[P[:, 2] < s.G[A.b('Head'), 2, 3] + .03]; t = np.arctan2(P[:, 1] - c[1], P[:, 0] - c[0]); q = np.hypot(P[:, 0] - c[0], P[:, 1] - c[1]); r = np.full(len(a), np.nan)
        for i in range(len(a)): k = (np.abs((t - a[i] + np.pi) % (2 * np.pi) - np.pi) < .12) & (np.abs(P[:, 2] - z[i]) < tol) & (q < .1); r[i] = np.median(q[k]) if k.any() else np.nan
        ok = np.isfinite(r); return np.interp(np.arange(len(a)), np.where(ok)[0], r[ok])

    def trim(s):
        """Remove what can never be seen: cloth and skin under other cloth."""
        for i, p in enumerate(s.pieces):
            outer = [(q.high, q.X, *q.extra.get('loose', ())) for q in s.pieces[i + 1:] if q.extra.get('covers', True)]
            if p.extra.get('trim', True):
                e = p.Xl[np.unique(p.low.boundary())].copy()
                for o, Y, *_ in outer:
                    if len(e) and not len(o.boundary()): q, j = cKDTree(Y).query(e); e = e[((Y[j] - e) * o.normals(Y)[j]).sum(1) < -.002]          # an edge inside a closed shape (rolled kerchief) is never seen
                if 'hem_if' in p.extra: e = e[p.extra['hem_if'](e)]
                p.extra['edge'] = e if len(e) else np.full((1, 3), 9.); h = hidden(p.low, p.Xl, outer) if outer else np.zeros(1, bool)
                if h.any() and not h.all(): p.keep(~h)

    def weights(s, X, k=8, soft=.02, only=None):
        if only is None: return borrow(X, s.body_X, s.body_mesh.W, k, soft)
        ok = s.body_mesh.W[:, [s.A.b(b) for b in only]].sum(1) > .5; return borrow(X, s.body_X[ok], s.body_mesh.W[ok], k, soft)

    def rigid(s, bone, n): W = np.zeros((n, len(s.A.bones))); W[:, s.A.b(bone)] = 1; return W

    def fixed(s, name, m, X, fabric, bone=None, W=None, **k):
        """A stiff piece that is not draped: m carries topology and UVs, X the standing positions."""
        m = m.copy(); m.W = s.rigid(bone, len(X)) if W is None else W; m.V = unskin(X, m.W, s.S); p = Piece(name, m, fabric, up=k.pop('up', 0), **k)
        p.X = X if len(p.lv) == 1 else skin(p.high.V, p.high.W, s.S); return p


# ---------------------------------------------------------------- men and boys
def leg_centre(A, V):
    """Centre of the leg at the height of each vertex, from the bones."""
    c = np.zeros((len(V), 2))
    for s in 'LR':
        p = np.array([A.head(f'{s} {b}') for b in ('Foot', 'Calf', 'Thigh')]); k = (V[:, 0] > 0) == (s == 'L')
        for a in range(2): c[k, a] = np.interp(V[k, 2], p[:, 2], p[:, a])
    return c


def trousers(d, fabric, donor_name='Male_Adult_14', width=1.12, top=None, bottom=None, flare=0.0, scale=1.025, name='trousers', sub=1, up=2, bend=.55, res=.85, **k):
    J, m = donor(donor_name, [(0, .28, .57, 1.01)]); m = refit(m, J, d.A, d.girth); m = m.subdivide(sub)
    if top is not None: m = cut(m, d.z(top) - m.V[:, 2])
    if bottom is not None: m = cut(m, m.V[:, 2] - d.z(bottom))
    z = m.V[:, 2]; c = leg_centre(d.A, m.V); f = 1 + (width - 1) * smooth(d.z(.90) - z, 0, .22 * d.k) + flare * smooth(d.z(.6) - z, 0, .3 * d.k); m.V[:, :2] = c + (m.V[:, :2] - c) * f[:, None]
    p = Piece(name, m, fabric, up=up, res=res); t = p.high.V[:, 2].max()
    return d.wear(p, scale=scale, bend=bend, long_bend=.4, pin=smooth(p.high.V[:, 2], t - .07 * d.k, t - .02 * d.k), **k)


TORSO = {'Male_Adult_14': [(.33, .67, .14, .83)], 'Male_Adult_13': [(.36, .64, .155, .945)]}


def torso(d, donor_name='Male_Adult_13', ease=.004, sub=1, relax=2):
    """Body of a shirt or cardigan without sleeves or collar, eased off the skin: the block that shirts and waistcoats are cut from."""
    J, m = donor(donor_name, TORSO[donor_name]); m = refit(m, J, d.A, d.girth); m = m.subdivide(sub); m.V = m.smooth(m.V, relax); m.V += m.normals() * ease; return m


def shirt(d, fabric, donor_name='Male_Adult_14', low=1.24, half=.12, res=.8, **k):
    """Only the part of the shirt that shows in the neck of the waistcoat."""
    m = torso(d, donor_name, .001); x, y, z = m.V.T; m = cut(m, z - d.z(low)); n = d.A.head('Neck'); m = cut(m, np.where(m.V[:, 2] > d.z(1.44), np.hypot(m.V[:, 0], m.V[:, 1] - n[1] - .004) - .073 * d.k, 1.0)); m = cut(m, half * d.k - np.abs(m.V[:, 0])); m = cut(m, d.mid + .02 - m.V[:, 1]); p = Piece('shirt', tidy(m), fabric, up=2, res=res)
    return d.wear(p, scale=1.02, bend=.45, long_bend=.3, pin=smooth(p.high.V[:, 2], d.z(1.44), d.z(1.48)), **k)


def waistcoat(d, fabric, button, v=1.345, low=.955, point=.03, neck=.078, armhole=.105, buttons=6, res=1.0, sub=2, **k):
    m = torso(d, ease=.001, sub=sub, relax=6); x, y, z = m.V.T; front = y < d.mid + .01; K = d.k
    w = neck * K * np.clip((z - d.z(v)) / (d.z(1.50) - d.z(v)), 0, 2) ** .9
    m = cut(m, np.where(front, np.abs(x) - w, d.z(1.515) - z)); x, y, z = m.V.T; front = y < d.mid + .01
    a = d.A.head('L UpperArm'); r = np.sqrt(((np.abs(x) - a[0] - .01) / 1.0) ** 2 + ((z - a[2] + .02 * K) / 1.35) ** 2); m = cut(m, r - armhole * K); x, y, z = m.V.T; front = y < d.mid + .01
    b = np.where(front, d.z(low) - point * K * np.exp(-((np.abs(x) - .05 * K) / (.035 * K)) ** 2) + .012 * K * np.exp(-(x / (.012 * K)) ** 2), d.z(low)); m = tidy(cut(m, z - b))
    p = Piece('waistcoat', m, fabric, up=1, res=res); d.wear(p, scale=1.0, bend=.72, long_bend=.55, pin=smooth(p.high.V[:, 2], d.z(1.46), d.z(1.49)), **k)
    zs = np.linspace(d.z(v) - .018 * K, d.z(low) + .055 * K, buttons); studs(d, p, [(0.002, q) for q in zs], button, .0085 * K); return p


def studs(d, p, spots, fabric, r=.0085, h=.0035, front=True, name='buttons', res=1.5):
    """Round buttons sewn on a draped piece at rest coordinates (x, z) or at vertex numbers of the fine mesh."""
    V, F, U, W, X = [], [], [], [], []; hi = p.high; N = hi.normals(p.X); ok = np.where((hi.V[:, 1] < d.mid) == front)[0]; n = 10; a = np.linspace(0, 2 * np.pi, n, endpoint=False); prof = ((1.0, -.6), (1.0, .55), (.8, 1.0), (.55, .75)); c = 0
    for q in spots:
        i = q if isinstance(q, int) else ok[np.argmin((hi.V[ok, 0] - q[0]) ** 2 + (hi.V[ok, 2] - q[1]) ** 2)]; m = N[i]; t = np.cross([0, 0, 1.], m); t /= np.linalg.norm(t); b = np.cross(m, t); P = p.X[i]
        rows = [P + r * q * (np.cos(a)[:, None] * t + np.sin(a)[:, None] * b) + m * h * s for q, s in prof] + [(P + m * h * .7)[None]]; uv = [np.stack([np.cos(a), np.sin(a)], 1) * q * r * (1 + .25 * (s < 0)) for q, s in prof] + [np.zeros((1, 2))]
        X.append(np.concatenate(rows)); uv = np.concatenate(uv) + [c * 3.2 * r, 0]; f = []
        for j in range(len(prof) - 1):
            for q in range(n): s = (q + 1) % n; f += [[j * n + q, j * n + s, j * n + n + s], [j * n + q, j * n + n + s, j * n + n + q]]
        e = (len(prof) - 1) * n; f += [[e + q, e + (q + 1) % n, e + n] for q in range(n)]; f = np.array(f); F.append(f + c * len(X[0])); U.append(uv[f]); W.append(np.repeat(hi.W[i][None], len(X[0]), 0)); c += 1
    m = Mesh(np.concatenate(X), np.concatenate(F), np.concatenate(U)); return d.wear(d.fixed(name, m, m.V, fabric, W=np.concatenate(W), res=res, hem=0), sheet=0)


def cuffs(d, m, at):
    """Make both sleeves end at a fraction of the forearm (1 = the wrist): cut, or drawn out first if they are shorter. Cutting also removes the closing faces inside them."""
    for s in 'LR':
        e, h = d.A.head(f'{s} Forearm'), d.A.head(f'{s} Hand'); L = np.linalg.norm(h - e); t = (m.V - e) @ (h - e) / L ** 2; on = (np.sign(m.V[:, 0]) == np.sign(e[0])) & (np.abs(m.V[:, 0]) > np.abs(e[0])); end = t[on].max()
        if end < at: q = np.where(on, np.clip(t - .3, 0, None) * (at + .02 - end) / (end - .3), 0); m = m.copy(); m.V += q[:, None] * (h - e); t = t + q
        m = cut(m, np.where(on, (at - t) * L, .05))
    return tidy(m)


def jacket(d, fabric, donor_name='Male_Adult_03', gap=.04, sweep=.09, corner=.12, close=1.19, roll=.12, length=0.0, scale=1.02, sub=1, res=1.0, bend=.58, ease=.06, guide=.0005, canvas=.02, nape=.5, cuff=1.02, **k):
    """Sack coat with notched lapels, worn open. gap: half width of the opening at the top button, sweep: at the hem (rounded fronts)."""
    red = lambda c: c[:, 0] > 1.6 * c[:, 1]
    J, m = donor(donor_name, [(.35, .5, .1, .97), (0, .29, .17, .57)], drop=red if donor_name == 'Male_Adult_03' else None); m = no_lids(J, m, .95); m = refit(m, J, d.A, d.girth); m = m.subdivide(sub); K = d.k; m = cuffs(d, cut(m, m.V[:, 2] - d.z(.822 - length)), cuff)
    for _ in range(2):
        x, y, z = m.V.T; front = (y < d.mid - .015) & (np.abs(x) < .2 * K); zb = d.z(.822 - length); zt = d.z(close); t = np.clip((zt - z) / (zt - zb), 0, 1.2); w = gap * np.clip(1 - (z - zt) / (roll * K), 0, 1) + (sweep - gap) * t ** 1.6 + corner * np.clip((zb + corner * K - z) / (corner * K), 0, 1) ** 3 * .8
        g = np.where(front & (z < zt + roll * K), np.abs(x) - w * K, 1.0); m = cut(m, g) if (g < 0).any() else m
    m = tidy(m)
    # room for the waistcoat underneath
    arm = m.W[:, [d.A.b(f'{s} {b}') for s in 'LR' for b in ('UpperArm', 'Forearm', 'Hand')]].sum(1); f = 1 + ease * (1 - smooth(m.V[:, 2], d.z(1.36), d.z(1.47))) * (1 - arm); m.V[:, 0] *= f; m.V[:, 1] = d.mid + (m.V[:, 1] - d.mid) * f
    p = Piece('jacket', m, fabric, up=2, res=res); h = p.high; X0 = skin(h.V, h.W, d.S); x, y, z = h.V.T
    # keep the step of the lapel edge: raised cloth stays raised
    up = ((h.V - h.smooth(h.V, 60, .6)) * h.normals()).sum(1); p.gap = .004 + np.where(y < d.mid, 1.3 * np.clip(up, 0, .006) * smooth(z, d.z(1.12), d.z(1.2)), layers(h.V, h.normals()) * smooth(z, d.z(1.38), d.z(1.42)))      # and the collar over the back
    # shoulders are held, the collar at the nape firmly, the lapels are stiff (canvas inside), the fronts are only guided (0.0005 lets cloth sag about 2 cm)
    body = (np.abs(x) < .17 * K); lapel = (y < d.mid) & (np.abs(x) < .115 * K); pin = np.where(body, .012 * smooth(z, d.z(1.42), d.z(1.47)), 0) + np.where(body & (y > d.mid), nape * smooth(z, d.z(1.44), d.z(1.49)), 0) + np.where(lapel, canvas * smooth(z, d.z(1.14), d.z(1.24)), 0) + np.where((y < d.mid) & (np.abs(x) < .16 * K), guide, 0)
    sc = scale + (1 - scale) * lapel * smooth(z, d.z(1.12), d.z(1.24)); return d.wear(p, start=X0, scale=sc, bend=bend, long_bend=.42, pin=pin, **k)


def work_jacket(d, fabric, button, donor_name='Gardener_Male_01', low=.86, scale=1.01, ease=.03, buttons=4, cuff=1.03, sub=1, res=1.0, bend=.62, collar=True, **k):
    """Short straight work jacket, done up in front, with a small turned-down collar: canvas, drill or thick wool (photograph 2940)."""
    from scipy.ndimage import median_filter
    J, m = donor(donor_name, [(.305, .447, .28, .605), (.305, .5, .59, .913), (0, .285, .22, .565)]); m = no_lids(J, m, .95); m = refit(m, J, d.A, d.girth); K = d.k; c = m.V[m.F].mean(1); fr = (c[:, 1] < d.mid) & (np.abs(c[:, 0]) < .12 * K); u = m.UV[..., 0].mean(1) > .5; m = unstitch(m, fr & u, fr & ~u).subdivide(sub); m = tidy(cuffs(d, cut(m, m.V[:, 2] - d.z(low)), cuff))
    arm = m.W[:, [d.A.b(f'{s} {b}') for s in 'LR' for b in ('UpperArm', 'Forearm', 'Hand')]].sum(1); f = 1 + ease * (1 - smooth(m.V[:, 2], d.z(1.36), d.z(1.47))) * (1 - arm); m.V[:, 0] *= f; m.V[:, 1] = d.mid + (m.V[:, 1] - d.mid) * f
    # left over right: the edge of the right front is drawn on under the left one, so that nothing shows between the buttons
    x, y, z = m.V.T; u = vertex_uv(m)[:, 0] > .5; fr = (y < d.mid) & (np.abs(x) < .09 * K) & (z < d.z(1.42)); right = u if np.median(x[fr & u]) < 0 else ~u; e = np.zeros(len(x), bool); e[np.unique(m.boundary())] = 1; e = np.where(e & fr & right & (np.abs(x) < .035 * K) & (z > d.z(low) + .01))[0]; e = e[np.argsort(z[e])]
    t = (1 - smooth(np.interp(z, z[e], median_filter(x[e], 7, mode='nearest')) - x, 0, .055 * K)) * (fr & right) * (1 - smooth(z, d.z(1.39), d.z(1.42))); m.V[:, 0] += .028 * K * t; m.V[:, 1] += .004 * K * t
    p = Piece('jacket', m, fabric, up=2, res=res, hem_if=lambda X: ~((X[:, 1] < d.mid) & (np.abs(X[:, 0]) < .12 * K) & (X[:, 2] > d.z(low) + .02)) & (X[:, 2] < d.z(1.40))); h = p.high; x, y, z = h.V.T; p.gap = .004 + layers(h.V, h.normals())
    d.wear(p, scale=scale, bend=bend, long_bend=.45, pin=.5 * smooth(z, d.z(1.42), d.z(1.47)) + .04 * ((y < d.mid) & (np.abs(x) < .05 * K)), **k)
    if collar: edge_collar(d, p, fabric)
    if buttons: v = np.where(((vertex_uv(h)[:, 0] > .5) != (np.median(m.V[fr & u, 0]) < 0)) & (y < d.mid))[0]; studs(d, p, [int(v[np.argmin((x[v] - .006 * K) ** 2 + (z[v] - q) ** 2)]) for q in np.linspace(d.z(1.375), d.z(low) + .10 * K, buttons)], button, .0095 * K)
    return p


def stockings(d, fabric, donor_name='Male_Child_02', box=((0, .28, .56, .76),), ease=.002, res=1.0):
    """Knitted stockings or socks on the bare legs of another avatar."""
    J, m = donor(donor_name, box); m = refit(m, J, d.A, None if J.V[:, 2].max() < 1.5 and d.k < .85 else d.girth); m = m.subdivide(); m.V = m.smooth(m.V, 2); m.V += m.normals() * ease; return d.wear(d.fixed('stockings', m, skin(m.V, m.W, d.S), fabric, W=m.W, up=1, res=res, hem=0), sheet=.001)


def jersey(d, fabric, donor_name='Male_Child_01', box=((.36, .64, .17, .935),), low=.80, half=.13, res=.8, **k):
    """The breast of a knitted jersey with a round neck, as it shows in an open jacket."""
    J, m = donor(donor_name, box); m = refit(m, J, d.A, None if J.V[:, 2].max() < 1.5 and d.k < .85 else d.girth); m = m.subdivide(); K = d.k; m = cut(m, m.V[:, 2] - d.z(low)); m = cut(m, half * K - np.abs(m.V[:, 0])); m = cut(m, d.mid + .03 - m.V[:, 1]); p = Piece('jersey', tidy(m), fabric, up=2, res=res); return d.wear(p, scale=1.01, bend=.5, long_bend=.35, pin=smooth(p.high.V[:, 2], d.z(1.42), d.z(1.47)), **k)


def turned_collar(d, fabric, back=1.560, front=1.500, stand=.026, leaf=.055, gapw=4, point=.018, res=1.4, name='collar'):
    """A soft turned-down collar that lies on whatever is worn round the neck. gapw: half opening in front in degrees, point: extra length of the tips."""
    from scipy.ndimage import gaussian_filter
    K = d.k; a, c, z0, _, r0 = neck_ring(d, back, front, .003, 56); rows = []
    for t in (0, .5, 1):                                                   # the band round the neck; its ends draw back behind the leaf, so that only skin shows in the opening
        g = np.radians(gapw + 17 * (1 - t) ** .5); q = np.linspace(-np.pi / 2 + g, 1.5 * np.pi - g, 57); z, r = (np.interp((q + np.pi / 2) % (2 * np.pi), np.r_[a, a[0] + 2 * np.pi] + np.pi / 2, np.r_[v, v[0]]) for v in (z0, r0)); D = np.stack([np.cos(q), np.sin(q), 0 * q], 1); rows.append(np.stack([0 * q + c[0], 0 * q + c[1], z], 1) + D * r[:, None] + [0, 0, stand * K * t])
    f = np.clip(-np.sin(q), 0, 1); L = (leaf + point * f ** 6) * K; rows.append(rows[-1] + D * .0035 + [0, 0, .003]); p = rows[-1] + D * .003 - [0, 0, .001]; rows.append(p); n = 10
    for j in range(n):                                                     # the leaf falls from the fold and rests on the shoulders
        w = D * (.55 + .5 * j / n) + np.array([0, 0, -1.]); gr = d.f.grad(p); near = np.clip(1 - (d.f.at(p) - .006) / .012, 0, 1)[:, None]; w -= near * np.minimum((w * gr).sum(1, keepdims=True), 0) * gr; w /= np.linalg.norm(w, axis=1, keepdims=True); p = d.f.push(p + w * (L / n)[:, None], .006, 3); rows.append(p.copy())
    P = np.array(rows); P[5:] = gaussian_filter(P, (.6, .8, 0), mode='nearest')[5:]; l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]); m = grid(P, np.stack(np.meshgrid(np.linspace(0, .38, 57), l), -1)); face_out(m, np.array([0, 0, 1.])); return d.wear(d.fixed(name, m, m.V, fabric, W=d.weights(m.V, only=('Neck', 'Spine2', 'L Clavicle', 'R Clavicle')), up=1, res=res, hem=.006), sheet=.002)


def edge_collar(d, p, fabric, stand=.022, leaf=.052, point=.010, gapw=9, low=1.395, res=1.4, name='jacket_collar'):
    """A turned-down collar sewn to the neck edge of the draped coat or jacket p: it stands up at the back and lies flat along the open front. low: height of the lowest point of the opening."""
    from scipy.ndimage import gaussian_filter, gaussian_filter1d
    import copy
    fabric = copy.copy(fabric); fabric.detail = None; K = d.k; X = p.X[np.unique(p.high.boundary())]; c = d.G[d.A.b('Neck'), :3, 3]; X = X[(X[:, 2] > d.z(low)) & (np.linalg.norm(X[:, :2] - c[:2], axis=1) < .15 * K)]; a = (np.arctan2(X[:, 1] - c[1], X[:, 0] - c[0]) + np.pi / 2) % (2 * np.pi); i = np.argsort(a); g = np.radians(gapw); q = np.linspace(g, 2 * np.pi - g, 57)
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9); E = gaussian_filter1d(np.stack([np.interp(q, a[i], X[i, j]) for j in range(3)], 1), 1.2, axis=0, mode='nearest'); T = unit(np.gradient(E, axis=0)); D = unit((E - c) * [1, 1, 0]); f = 1 - smooth(np.minimum(q, 2 * np.pi - q), np.radians(40), np.radians(95)); N = unit(gaussian_filter1d(d.f.grad(E) * f[:, None] + D * (1 - f)[:, None], 2, axis=0, mode='nearest')); U = np.cross(T, N); U = unit(U * np.sign(np.median(U[20:37, 2])))
    st = ((stand * (1 - f) + .003 * f) * K)[:, None]; L = (leaf + point * f ** 2) * K; rows = [d.f.push(E - U * .005, .0025, 3)] + [d.f.push(E + U * st * t, .003, 3) for t in (.1, .55, 1)]; rows.append(rows[-1] + N * .0035 + U * .003); P = rows[-1] + N * .003 - U * .001; rows.append(P); n = 10
    for j in range(n):                                                     # the leaf turns over at the fold and lies on the shoulders and along the opening
        w = -U + (D * (.55 + .5 * j / n) + [0, 0, -.3]) * (1 - f)[:, None]; gr = d.f.grad(P); near = np.clip(1 - (d.f.at(P) - .006) / .012, 0, 1)[:, None]; w -= near * np.minimum((w * gr).sum(1, keepdims=True), 0) * gr; P = d.f.push(P + unit(w) * (L / n)[:, None], .006, 3); rows.append(P.copy())
    P = np.array(rows); P[6:] = gaussian_filter(P, (.6, 1.0, 0), mode='nearest')[6:]; P[:6] = gaussian_filter(P, (0, 1.0, 0), mode='nearest')[:6]; l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]); m = grid(P, np.stack(np.meshgrid(np.linspace(0, .42, 57), l), -1)); n = m.normals(); m = Mesh(m.V, m.F[:, ::-1], m.UV[:, ::-1]) if (n.reshape(len(P), 57, 3)[8:] * N).sum() < 0 else m
    return d.wear(d.fixed(name, m, m.V, fabric, W=borrow(m.V, p.X, p.high.W), up=1, res=res, hem=.006), sheet=.002)


def neckerchief(d, fabric, back=1.565, front=1.502, width=.040, thick=.016, tails=.10, res=1.3, seed=3):
    """A cotton kerchief rolled into a band, tied in front, ends tucked or hanging."""
    K = d.k; nu, nb = 56, 12; a = np.linspace(0, 2 * np.pi, nu, endpoint=False) - np.pi / 2; c = d.G[d.A.b('Neck'), :3, 3]; zb, zf = d.z(back) + c[2] - d.A.head('Neck')[2], d.z(front) + c[2] - d.A.head('Neck')[2]
    dirs = np.stack([np.cos(a), np.sin(a), 0 * a], 1); s = (1 + np.sin(a)) / 2; z = zf + (zb - zf) * s ** .8; o = np.stack([0 * a + c[0], 0 * a + c[1], z], 1)
    from scipy.ndimage import gaussian_filter1d
    r = gaussian_filter1d(d.neck_radius(a, z, c) + .004, 2.0, mode='wrap'); C = o + dirs * r[:, None]; T = np.roll(C, -1, 0) - np.roll(C, 1, 0); T /= np.linalg.norm(T, axis=1, keepdims=True); U = np.cross(T, dirs); U = np.where((U[:, 2:] < 0), -U, U); U = .75 * U + .25 * np.array([0, 0, 1.]); U /= np.linalg.norm(U, axis=1, keepdims=True); O = np.cross(U, T); O *= np.sign((O * dirs).sum(1, keepdims=True))
    b = np.linspace(0, 2 * np.pi, nb, endpoint=False); rng = np.random.default_rng(seed); ph = rng.uniform(0, 6, 4); P = np.zeros((nb, nu, 3)); knot = np.exp(-((np.abs((a + np.pi / 2 + np.pi) % (2 * np.pi) - np.pi)) / .22) ** 2)
    for i, q in enumerate(b):
        f = 1 + .16 * np.sin(3 * q + 2 * a + ph[0]) + .10 * np.sin(5 * q - 3 * a + ph[1]) + .05 * np.sin(4 * a + ph[2]); wv = width / 2 * K * (1 - .45 * knot) * (1 + .10 * np.sin(2 * a + ph[3])); P[i] = C + U * (np.sin(q) * wv * f)[:, None] + O * ((np.cos(q) + .55) * thick / 2 * K * (1 + .3 * knot) * f)[:, None]
    for p in d.pieces:          # the band presses the collar and shirt under it down
        q, j = cKDTree(C).query(p.X); du, do = ((p.X - C[j]) * U[j]).sum(1), ((p.X - C[j]) * O[j]).sum(1); p.X = p.X - O[j] * ((1 - smooth(np.abs(du) / (width / 2 * K), .85, 1.25)) * (1 - smooth(do / (thick * K), .9, 1.7)) * (q < .04) * np.clip(do + .3 * thick * K, 0, None))[:, None]
    uv = np.stack(np.meshgrid(np.linspace(0, .42, nu + 1), np.linspace(0, .10, nb + 1)), -1); G = np.concatenate([P, P[:1]]); m = grid(G, uv, close_u=True); m = m.weld(1e-6); fix_out(m, C.mean(0)); X = m.V; W = d.weights(X, only=('Neck', 'Head', 'Spine2', 'L Clavicle', 'R Clavicle'))
    d.wear(d.fixed('neckerchief', m, X, fabric, W=W, up=1, res=res, hem=0, loose=(.03, 0, .004)), sheet=.001)
    kn = C[np.argmin(np.abs(a + np.pi / 2))] + O[np.argmin(np.abs(a + np.pi / 2))] * thick * .75 * K; th, fi = np.meshgrid(np.linspace(0, np.pi, 8), np.linspace(0, 2 * np.pi, 13)[:-1], indexing='ij'); rr = 1 + .12 * np.sin(3 * fi + 2 * th) + .08 * np.sin(5 * th + fi)
    S = np.stack([np.sin(th) * np.cos(fi) * .0165 * rr, np.sin(th) * np.sin(fi) * .012 * rr, np.cos(th) * .0185 * rr], -1) * K; m = grid(S, np.stack(np.meshgrid(np.linspace(0, .07, 13), np.linspace(0, .05, 8)), -1), close_u=True).weld(1e-6); fix_out(m, np.zeros(3)); X = m.V + kn; d.wear(d.fixed('knot', m, X, fabric, W=np.repeat(d.weights(kn[None], only=('Neck', 'Spine2')), len(X), 0), up=1, res=res, hem=0, loose=(.03, 0, .004)), sheet=.001)
    if tails:
        for sgn, ln in ((1, tails), (-1, tails * .8)):
            nv, nw = 7, 5; t = np.linspace(0, 1, nv)[:, None]; q = np.linspace(-1, 1, nw)[None]; w = (.014 + .022 * t) * K; P = np.stack([kn[0] + sgn * (.001 + .036 * t ** 1.5 * K) + q * w, 0 * q + kn[1] - .004 - .004 * t, kn[2] - .006 - ln * K * t * np.ones_like(q)], -1); P[..., 1] += .003 * np.sin(q * 5) * t
            m = grid(P, np.stack(np.meshgrid(np.linspace(0, .07, nw), np.linspace(ln, 0, nv)), -1)); face_out(m, np.array([0, -1., 0])); m.W = np.repeat(d.weights(kn[None], only=('Neck', 'Spine2')), len(m.V), 0); m.W = np.where((m.V[:, 2] < kn[2] - .03)[:, None], d.weights(m.V, only=('Spine2', 'Spine1')), m.W); X = m.V.copy(); m.V = unskin(X, m.W, d.S); p = Piece('tail', m, fabric, up=2, gap=.003, res=res, hem=0); d.wear(p, scale=1.0, bend=.4, long_bend=.3, pin=(p.lift(np.repeat(t[:, 0], nw)) < .08).astype(float), seconds=.8)


def fix_out(m, c):
    """Make all faces point away from c (closed shapes)."""
    f = m.V[m.F].mean(1) - c
    if (np.einsum('ij,ij->i', f, m.fnormals()) > 0).mean() < .5: m.F = m.F[:, ::-1].copy(); m.UV = m.UV[:, ::-1].copy()


def face_out(m, n):
    if (m.fnormals() @ n).mean() < 0: m.F = m.F[:, ::-1].copy(); m.UV = m.UV[:, ::-1].copy()


# Hats as profiles from the band to the middle of the crown: (outwards from the band, up from the band) in metres, for front, side and back.
def tie(d, fabric, top=1.492, low=1.09, knot=.016, wide=.040, name='tie'):
    """A necktie on whatever is worn: the knot in the opening of the collar, the blade down the front. knot, wide: half widths."""
    K = d.k; t = np.linspace(0, 1, 26); z = d.z(top) + (d.z(low) - d.z(top)) * t; w = K * np.interp(t, [0, .07, .11, .97, 1], [knot, knot * .85, knot * .72, wide, wide * .55]); u = np.linspace(-1, 1, 5); X = u * w[:, None]; Z = z[:, None] - .004 * K * (1 - np.abs(u)) * (t[:, None] > .97) + 0 * X
    from scipy.ndimage import gaussian_filter1d
    Y = d.cast(X.ravel(), Z.ravel(), .004).reshape(X.shape); Y = np.minimum(gaussian_filter1d(Y, 1.5, axis=0, mode='nearest'), Y.max(1, keepdims=True)); Y -= .007 * K * np.interp(t, [0, .05, .09, .13], [.8, 1, .6, 0])[:, None] * (1 - .5 * np.abs(u)); m = grid(np.stack([X, Y, Z], -1), np.stack(np.meshgrid(u * wide, t * (top - low)), -1)); face_out(m, np.array([0, -1., 0]))
    return d.wear(d.fixed(name, m, m.V, fabric, W=d.weights(m.V, only=('Spine1', 'Spine2', 'Neck')), up=1, res=1.4, hem=.004), sheet=.002)


def belt(d, fabric, at=1.066, height=.034, gap=.0035, name='belt', field=None):
    """A belt round whatever is worn at the waist. field: the trunk without the arms (Skirt.core), or the belt goes round them too."""
    K = d.k; n = 72; a = np.linspace(0, 2 * np.pi, n, endpoint=False) - np.pi / 2; c = d.G[d.A.b('Pelvis')][:2, 3]; v = np.linspace(-.5, .5, 4); z = [np.full(n, d.z(at) + height * K * t) for t in v]; r = np.mean([d.ring(a, q, c, gap, .4, field) for q in z], 0); P = np.array([np.stack([c[0] + r * np.cos(a), c[1] + r * np.sin(a), q], 1) for q in z]); P = np.concatenate([P, P[:, :1]], 1)
    m = grid(P, np.stack(np.meshgrid(np.linspace(0, .75, n + 1), v * height), -1)).weld(1e-6); fix_out(m, np.r_[c, d.z(at)]); return d.wear(d.fixed(name, m, m.V, fabric, W=d.weights(m.V, only=('Pelvis', 'Spine')), up=1, res=1.1, hem=.006), sheet=.002)


HATS = {
    # soft cloth cap: the crown falls forward onto the peak
    'cap': dict(front=1.732, back=1.672, peak=(.046, .34, 1.12), profile=([(0, 0), (.0025, .006), (.019, .009), (.028, .017), (.020, .031), (-.012, .050), (-.050, .064), (None, .076)], [(0, 0), (.0025, .010), (.010, .020), (.018, .038), (.012, .066), (-.014, .090), (-.046, .102), (None, .106)], [(0, 0), (.0025, .012), (.009, .028), (.015, .054), (.008, .090), (-.020, .119), (-.056, .132), (None, .136)]), soft=.0022),
    # close boy's cap with a small round crown
    'boycap': dict(front=1.740, back=1.678, peak=(.036, .38, .95), profile=([(0, 0), (.002, .010), (.008, .022), (.010, .036), (.000, .052), (-.030, .066), (-.062, .072), (None, .076)], [(0, 0), (.002, .012), (.007, .028), (.008, .050), (-.002, .078), (-.026, .096), (-.050, .103), (None, .106)], [(0, 0), (.002, .014), (.007, .036), (.008, .066), (-.004, .104), (-.032, .126), (-.062, .134), (None, .137)]), soft=.0012),
    # bowler: hard felt, curled brim
    'bowler': dict(front=1.738, back=1.690, brim=(.050, .044, .052, .016), profile=([(0, 0), (.001, .012), (.001, .030), (.001, .056), (-.006, .084), (-.026, .104), (-.060, .113), (None, .115)], [(0, 0), (.001, .012), (.003, .036), (.003, .070), (-.006, .104), (-.022, .126), (-.046, .136), (None, .139)], [(0, 0), (.001, .014), (.002, .044), (.002, .084), (-.008, .124), (-.030, .150), (-.060, .160), (None, .163)]), soft=0),
    # soft felt hat of the 1930s to 1950s: medium brim, creased crown
    'trilby': dict(front=1.738, back=1.690, brim=(.058, .050, .054, .014), profile=([(0, 0), (.001, .012), (.000, .036), (-.007, .070), (-.020, .098), (-.038, .112), (-.064, .108), (None, .102)], [(0, 0), (.001, .012), (.001, .044), (-.005, .088), (-.019, .126), (-.040, .143), (-.066, .134), (None, .126)], [(0, 0), (.001, .014), (.001, .052), (-.005, .104), (-.020, .148), (-.044, .167), (-.074, .158), (None, .150)]), soft=0),
    # woman's small close felt hat of the 1930s: hardly any brim, shallow round crown
    'felt': dict(front=1.748, back=1.676, brim=(.022, .010, .014, .003), profile=([(0, 0), (.003, .012), (.006, .030), (.004, .050), (-.008, .068), (-.034, .082), (-.062, .088), (None, .090)], [(0, 0), (.003, .014), (.007, .036), (.005, .064), (-.008, .090), (-.034, .110), (-.060, .118), (None, .121)], [(0, 0), (.003, .016), (.007, .044), (.005, .080), (-.010, .116), (-.040, .142), (-.070, .150), (None, .153)]), soft=0),
}


def hat(d, fabric, style='cap', band=None, res=1.1, seed=11, tilt=0.0, **over):
    """A cap or hat that sits on the head of this body. band: fabric of a ribbon, for stiff hats."""
    from scipy.interpolate import PchipInterpolator
    q = dict(HATS[style], **over); K = d.k; H = d.A.b('Head'); n = 48; a = np.linspace(0, 2 * np.pi, n, endpoint=False) - np.pi / 2; hv = d.whole.V[d.whole.W[:, H] > .5]; top = hv[hv[:, 2] > d.z(1.70)]
    c0 = np.array([0, (top[:, 1].min() + top[:, 1].max()) / 2, 0]); s = (1 - np.sin(a)) / 2; z = d.z(q['back']) + (d.z(q['front']) - d.z(q['back'])) * s; D = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
    f = Field(hv.min(0) - .08, hv.max(0) + .08, .005).add_solid(d.whole.V, d.whole.F); r = np.full(n, .05); o = c0 + np.stack([0 * a, 0 * a, z], 1)
    for _ in range(80): e = f.at(o + D * r[:, None]); r += np.clip(.002 - e, -.01, .02) * .6
    from scipy.ndimage import median_filter, gaussian_filter1d
    r2 = median_filter(r, 9, mode='wrap'); r = gaussian_filter1d(np.where(np.abs(r - r2) > .003, r2, r), 1.2, mode='wrap')                 # a tuft or a gap in the hair must not show in the band
    wf, wb = np.clip(-np.sin(a), 0, 1) ** 1.5, np.clip(np.sin(a), 0, 1) ** 1.5; ws = 1 - wf - wb; m = 16; t = np.linspace(0, 1, m) ** .92; pr = []
    for prof in q['profile']:
        x = np.array([[np.nan if u is None else u, v] for u, v in prof]); pr.append(x)
    R = np.zeros((m, n, 3)); zt = np.mean([z[np.argmax(w)] + p[-1, 1] * K for w, p in ((wf, pr[0]), (ws, pr[1]), (wb, pr[2]))])
    for i in range(n):
        g = wf[i] * pr[0] + ws[i] * pr[1] + wb[i] * pr[2]; rad = r[i] + g[:, 0] * K; h = z[i] + g[:, 1] * K; rad[-1] = 0; h[-1] = zt; l = np.concatenate([[0], np.cumsum(np.hypot(np.diff(rad), np.diff(h)))]); l /= l[-1]; R[:, i, :2] = c0[:2] + D[i, :2] * PchipInterpolator(l, rad)(t)[:, None]; R[:, i, 2] = PchipInterpolator(l, h)(t)
    P = R[:-1]; low = f.at(P) < .0045; R[:-1][low] = f.push(P[low], .0045)
    ln = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(R, axis=0), axis=2).mean(1))]); u = np.linspace(-.5, .5, n + 1); k = 6
    side = grid(R[:k], np.stack(np.meshgrid(u * 2 * np.pi * .10, ln[:k]), -1), close_u=True); m2 = grid(R[k - 1:], None, close_u=True); m2.UV = np.stack([m2.V[m2.F][..., 0], m2.V[m2.F][..., 1]], -1) + 3
    M = join([side, m2]).weld(1e-6); fix_out(M, R[:k].mean((0, 1))); X = skin(M.V, d.rigid('Head', len(M.V)), d.S); p = d.fixed(style, M, X, fabric, bone='Head', up=2, res=res, hem=.012 if q['soft'] else 0)
    if q['soft']:                                                     # soft cloth: shallow folds that run down to the band, more of them above the peak
        h = p.high; an = np.arctan2(h.V[:, 1] - c0[1], h.V[:, 0]); up = h.V[:, 2] - np.interp(an, np.r_[a - 2 * np.pi, a, a + 2 * np.pi], np.tile(z, 3)); w = smooth(up, .006, .02) * (1 - .6 * smooth(up, .06, .11)); L = h.smooth(p.X, 3, .5)
        p.X = L + h.normals(L) * (q['soft'] * w * (1.1 * noise(np.stack([an * .09, up], 1), (.016, .05, 1), 2, seed) + .8 * noise(h.V, .035, 2, seed + 1)))[:, None]
    d.wear(p, sheet=.001); bz = lambda x: np.interp((x + np.pi / 2) % (2 * np.pi), a + np.pi / 2, z, period=2 * np.pi); br = lambda x: np.interp((x + np.pi / 2) % (2 * np.pi), a + np.pi / 2, r, period=2 * np.pi)
    if 'peak' in q:
        depth, drop, half = q['peak']; nu, nv = 21, 5; e = np.linspace(-1, 1, nu); an = -np.pi / 2 + e * half; v = np.linspace(0, 1, nv)[:, None]; w = depth * K * np.sqrt(np.clip(1 - np.abs(e) ** 2.6, 0, 1)) + .002; rr = br(an) - .001 + v * w
        P = c0 + np.stack([np.cos(an) * rr, np.sin(an) * rr, bz(an) + .004 * K - v ** 1.2 * w * drop - .012 * K * v * np.abs(e) ** 2], -1); two_sided(d, P, .0035, np.stack(np.meshgrid(e * .10, v[:, 0] * depth), -1), style + '_peak', fabric, res)
    if 'brim' in q:
        wf_, ws_, wb_, curl = q['brim']; nv = 7; v = np.linspace(0, 1, nv)[:, None]; w = (wf * wf_ + ws * ws_ + wb * wb_) * K; rr = r + .001 + v * w; P = c0 + np.stack([np.cos(a) * rr, np.sin(a) * rr, z + (.002 + v ** 2 * curl * ws - v * .006 * (wf + wb)) * K], -1)
        two_sided(d, np.concatenate([P, P[:, :1]], 1), .004, np.stack(np.meshgrid(np.linspace(0, .6, n + 1), v[:, 0] * .05), -1), style + '_brim', fabric, res)
    if band is not None:
        P = R[:5].copy(); P[..., :2] += D[:, :2] * .0018; P = np.concatenate([P, P[:, :1]], 1); mm = grid(P, np.stack(np.meshgrid(np.linspace(0, .6, n + 1), ln[:5]), -1)).weld(1e-6); fix_out(mm, R[:k].mean((0, 1))); d.wear(d.fixed(style + '_band', mm, skin(mm.V, d.rigid('Head', len(mm.V)), d.S), band, bone='Head', res=res, hem=0), sheet=0)
    return p


def two_sided(d, P, th, uv, name, fabric, res):
    """A stiff plate (peak or brim) with an upper side, an under side and a rim; P: (rows from the band outwards, columns, 3) in the rest pose."""
    up, dn = P + [0, 0, th / 2], P - [0, 0, th / 2]; top = grid(up, uv); face_out(top, np.array([0, 0, 1.])); bot = grid(dn, uv + 1); face_out(bot, np.array([0, 0, -1.])); rim = grid(np.stack([up[-1], dn[-1]]), np.stack([uv[-1] * [1, 0], uv[-1] * [1, 0] + [0, th]]) + 2); c = P.mean((0, 1)); c[1] = max(c[1], P[0, :, 1].mean())
    fix_out(rim, c); m = join([top, bot, rim]); W = d.rigid('Head', len(m.V)); return d.wear(d.fixed(name, m, skin(m.V, W, d.S), fabric, W=W, up=1, res=res, hem=0), sheet=.001)


# ---------------------------------------------------------------- women and girls
def vertex_uv(m):
    """Mean UV of each vertex (only meaningful away from seams)."""
    o = np.zeros((len(m.V), 2)); c = np.zeros(len(m.V))
    for k in range(3): np.add.at(o, m.F[:, k], m.UV[:, k]); np.add.at(c, m.F[:, k], 1)
    return o / np.maximum(c, 1)[:, None]


# blouses to cut bodices from: UV boxes of the main island, ellipse of the neck hole that takes the modern collar away, the V of the opening (middle, foot, half width, slope) and the ends of the cuffs
BLOUSES = {'Female_Adult_15': dict(box=[(.31, .5, .3, .9), (0, .36, .51, .73)], neck=(.5, .575, .084, .052), vee=(.507, .440, .022, .33), cuff=.047)}


def bodice(d, fabric, donor_name='Female_Adult_15', low=.985, scale=1.02, sub=1, up=2, bend=.5, res=1.0, wrist=.86, cinch=.80, cuff=.99, button=None, throat=True, name='bodice', **k):
    """Fitted, long-sleeved bodice closed to the throat, cut from a blouse with an open neck: the neck is filled with a yoke(). Add a collar() on top."""
    K = d.k; q = BLOUSES[donor_name]; J, m = donor(donor_name, q['box'], largest=True); m = m.subdivide(sub); u, v = vertex_uv(m).T; a, b, ra, rb = q['neck']; m = cut(m, np.minimum(np.hypot((u - a) / ra, (v - b) / rb) - 1, .5)); u, v = vertex_uv(m).T; a, b, ra, rb = q['vee']; m = cut(m, np.where((v > b) & (v < q['neck'][1]), np.abs(u - a) - ra - rb * (v - b), .02)); u = vertex_uv(m)[:, 0]; m = cut(m, np.clip(np.minimum(u, 1 - u) - q['cuff'], -.02, .02)); m = tidy(m); m = refit(m, J, d.A, d.girth); m = cuffs(d, cut(m, m.V[:, 2] - d.z(low)), cuff); inset = yoke(d, fabric, res=res) if throat else None
    p = Piece(name, m, fabric, up=up, res=res); h = p.high; x, y, z = h.V.T; sc = np.full(len(h.V), float(scale))
    for s in 'LR': e, w_ = d.A.head(f'{s} Forearm'), d.A.head(f'{s} Hand'); t = (h.V - e) @ (w_ - e) / ((w_ - e) @ (w_ - e)); on = np.sign(x) == np.sign(e[0]); sc = np.where(on & (np.abs(x) > np.abs(e[0])), scale + (wrist - scale) * smooth(t, .70, .92), sc)
    sc = sc * np.where(np.abs(x) < .24 * K, 1 - (1 - cinch) * smooth(-z, -d.z(1.13), -d.z(1.07)), 1)
    pin = .02 * smooth(z, d.z(1.40), d.z(1.45)) * (np.abs(x) < .15 * K) + .004 * (y < d.mid) * (np.abs(x) < .06 * K) * (z > d.z(1.12)); d.wear(p, scale=sc, bend=bend, long_bend=.35, pin=pin, **k)
    if button is not None: studs(d, p, [(0, q) for q in np.linspace(d.z(1.285), d.z(1.09), 7)], button, .0060 * K, name='bodice_buttons')
    if button is not None and throat: studs(d, inset, [(0, v) for v in np.linspace(d.z(1.315), d.z(1.485), 5)], button, .0060 * K, name='throat_buttons')
    return p


def own_top(d, fabric, name='bodice', sleeves=True, low=1.0, legs=((0, .301, 0, .40),), scale=1.02, res=1.0, gap=.003):
    """The close-fitting top of the body itself in another cloth: the bodice of a child's frock, or without sleeves the upper part of a pinafore. legs: UV boxes of the trousers, left out."""
    A = d.A; u, v = A.UV.mean(1).T; m = Mesh(A.V, A.F, A.UV, A.W, A.MI).sub((A.MI == 0) & ~A.is_hand & ~A.is_shoe & ~boxes(u, v, legs)).weld().subdivide(); m = cut(m, m.V[:, 2] - d.z(low))
    if not sleeves: m = cut(m, .34 - m.W[:, [A.b(f'{s} {b}') for s in 'LR' for b in ('UpperArm', 'Forearm', 'Hand')]].sum(1)); m = cut(m, np.hypot(m.V[:, 0], (m.V[:, 1] - A.head('Neck')[1]) * .8) - .088 * d.k + .5 * (m.V[:, 2] < d.z(1.36)))
    m = tidy(m); m.V = m.smooth(m.V, 2, .5); p = Piece(name, m, fabric, up=1, res=res, gap=gap); z = p.high.V[:, 2]; return d.wear(p, scale=scale, bend=.5, long_bend=.35, pin=.03 * smooth(z, d.z(1.36), d.z(1.44)))


def neck_ring(d, back, front, gap, n=48):
    """Points around the neck where a collar is sewn on: angles, axis, heights, directions and radii."""
    from scipy.ndimage import gaussian_filter1d
    a = np.linspace(0, 2 * np.pi, n, endpoint=False) - np.pi / 2; b = d.A.b('Neck'); c = d.G[b, :3, 3]; dz = c[2] - d.A.head('Neck')[2]; z = d.z(front) + (d.z(back) - d.z(front)) * (1 + np.sin(a)) / 2 + dz; r = gaussian_filter1d(d.neck_radius(a, z, c, .008) + gap, 2.0, mode='wrap'); D = np.stack([np.cos(a), np.sin(a), 0 * a], 1); return a, c, z, D, r


def yoke(d, fabric, back=1.545, front=1.500, width=(.28, .075, .06), nv=17, res=1.0, name='yoke', gap=.004):
    """Cloth lying close from the neck over breast, shoulders and nape (width: front, side, back)."""
    K = d.k; a, c, z, D, r = neck_ring(d, back, front, .001); f, b = np.clip(-np.sin(a), 0, 1) ** 2, np.clip(np.sin(a), 0, 1) ** 2; L = K * (f * width[0] + b * width[2] + (1 - f - b) * width[1]); p = np.stack([c[0] + D[:, 0] * r, c[1] + D[:, 1] * r, z], 1); path = [p]; m = 48
    for i in range(m): g = d.f.grad(p); w = D * .7 + [0, 0, -.75]; w = w - (w * g).sum(1, keepdims=True) * g; w /= np.linalg.norm(w, axis=1, keepdims=True); p = d.f.push(p + w * (L / m)[:, None], gap, 3); path.append(p)
    from scipy.ndimage import gaussian_filter
    P = np.array(path)[np.round(np.linspace(0, 1, nv) * m).astype(int)]; P[1:] = gaussian_filter(P, (.8, .8, 0), mode=('nearest', 'wrap', 'nearest'))[1:]; P = np.concatenate([P, P[:, :1]], 1); u = np.r_[a, a[0] + 2 * np.pi]; m = grid(P, np.stack(np.meshgrid(u * .11, np.linspace(0, .2, nv)), -1)).weld(1e-6); fix_out(m, P.mean((0, 1)) - [0, 0, .10]); t = np.linalg.norm(m.V[:, None] - P[None, 0], axis=2).min(1) < 1e-4; e = np.linalg.norm(m.V[:, None] - P[None, -1], axis=2).min(1) < 1e-4; X = m.V.copy(); m.W = d.weights(X, only=('Spine2', 'Spine1', 'Neck', 'L Clavicle', 'R Clavicle')); m.V = unskin(X, m.W, d.S); p = Piece(name, m, fabric, up=1, res=res, hem=0, gap=gap)      # drawn taut, so that it spans the hollow between the breasts
    return d.wear(p, start=p.lift(X), rest=p.lift(X), scale=.955, bend=.5, long_bend=.3, pin=np.where(p.lift(t.astype(float)) > .9, 1, .004 * (p.lift(e.astype(float)) > .9)), seconds=.7, self_r=0, sheet=.002)


def collar(d, fabric, back=1.545, front=1.500, height=.036, lean=.10, res=1.2, name='collar', gap=.004, below=.5):
    """Standing collar band around the neck. below: share of its height under the neck line, where a high neck opening covers it; a band sewn on top of a shirt or yoke needs little."""
    K = d.k; a, c, z, D, r = neck_ring(d, back, front, gap, 44); n = len(a); o = np.stack([0 * a + c[0], 0 * a + c[1], z], 1); v = np.linspace(-below, 1 - below, 5); P = np.stack([o + D * (r - lean * height * K * t)[:, None] + [0, 0, height * K * t] for t in v]); P = np.concatenate([P, P[:, :1]], 1)
    m = grid(P, np.stack(np.meshgrid(np.linspace(0, .38, n + 1), v * height), -1)).weld(1e-6); fix_out(m, np.r_[c[:2], z.mean()]); return d.wear(d.fixed(name, m, m.V, fabric, W=d.weights(m.V, only=('Neck', 'Head', 'Spine2')), up=1, res=res, hem=.008), sheet=.002)


def boots(d, fabric, donor_name='Female_Adult_15', box=((.17, .3, .7, 1), (.05, .26, 0, .145)), name='boots', high=.17, res=1.0, heel=((.19, .25, .93, .985), 1.75), slim=1.0):
    """Shoes or boots of another avatar on these feet. heel: UV box of a thin modern heel and how much to widen it. slim: width of the shaft."""
    J = avatar(donor_name); m = Mesh(J.V, J.F, J.UV, J.W, J.MI).weld(); m = m.sub(m.part == 0); l = islands(m); n = np.bincount(l); u, v = (np.bincount(l, m.UV.mean(1)[:, k])[l] / n[l] for k in (0, 1)); k = boxes(u, v, box); hk = boxes(u, v, [heel[0]])[k] if heel else None; m = m.sub(k)
    if heel:
        for sg in (-1, 1): i = np.unique(m.F[hk]); i = i[np.sign(m.V[i, 0]) == sg]; c = m.V[i].mean(0); m.V[i, :2] = c[:2] + (m.V[i, :2] - c[:2]) * [heel[1], heel[1] * .8] + [0, -.006]
    m = refit(m, J, d.A, d.girth); m = cut(m, d.z(high) - m.V[:, 2])
    if slim != 1: c = leg_centre(d.A, m.V); f = 1 - (1 - slim) * smooth(m.V[:, 2], d.z(.09), d.z(.17)); m.V[:, :2] = c + (m.V[:, :2] - c) * f[:, None]
    return d.wear(d.fixed(name, m, skin(m.V, m.W, d.S), fabric, W=m.W, res=res, hem=0), sheet=0)


def bun(d, name, at=None, big=.027, small=.025, uv=(.50, .95, .035, .16), res=1.6, tilt=12):
    """Coil of hair at the back of the head, with the pony tail's own photographic texture."""
    from person import Source
    A = d.A; c = np.array(at if at is not None else A.tail) * 1.0; n, k = 30, 12; a = np.linspace(0, 2 * np.pi, n + 1); b = np.linspace(0, 2 * np.pi, k + 1); a_, b_ = np.meshgrid(a, b, indexing='ij'); t = 1 + .10 * np.sin(3 * b_ + 2 * a_) + .06 * np.sin(5 * a_ + 1.3)
    r = small * t; R = big + r * np.cos(b_); P = np.stack([R * np.cos(a_), r * np.sin(b_) * .95, R * np.sin(a_)], -1) @ rot([1, 0, 0], tilt).T + c; q = np.stack([uv[0] + (uv[1] - uv[0]) * (np.abs((a_ / np.pi) % 2 - 1)), uv[2] + (uv[3] - uv[2]) * np.abs((b_ / np.pi) % 2 - 1)], -1); m = grid(P, q).weld(1e-6)
    f = m.V[m.F].mean(1) - c; ax = f - 0; h = np.hypot(f[:, 0], f[:, 2]); ctr = np.stack([f[:, 0] / h * big, 0 * h, f[:, 2] / h * big], 1); s = np.einsum('ij,ij->i', f - ctr, m.fnormals()).mean(); m = m if s > 0 else Mesh(m.V, m.F[:, ::-1], m.UV[:, ::-1], m.W, m.part)
    plug = grid(np.stack([[c + rot([1, 0, 0], tilt) @ np.array([e * np.cos(x), .008, e * np.sin(x)]) for x in np.linspace(0, 2 * np.pi, 11)] for e in (.03, .012, .0005)]), np.stack(np.meshgrid(np.linspace(.55, .8, 11), [.05, .08, .11]), -1)); face_out(plug, np.array([0, 1., 0])); m = join([m, plug]); return d.wear(d.fixed('bun', m, skin(m.V, d.rigid('Head', len(m.V)), d.S), Source(name, 'head', rough=(.75, .5)), bone='Head', res=res, hem=0, trim=False), sheet=.002)


class Skirt:
    """Long skirt on its own ring of bones. The shape comes from a cloth simulation over a petticoat cone, the swing from the legs."""
    def __init__(s, d, waist=1.075, hem=.065, spread=(.30, .32, .40), columns=12, rows=(.80, .56, .33, .10), gather=1.45):
        s.d = d; s.waist, s.hem = d.z(waist), d.z(hem); s.spread = np.array(spread) * d.k; s.n = columns; s.rows = np.array([d.z(r) for r in rows]); s.gather = gather; A = d.A; pel = d.G[A.b('Pelvis')]; s.c = np.array([pel[0, 3], pel[1, 3] + .012 * d.k])
        s.core = d.trunk(); a = np.linspace(0, 2 * np.pi, 72, endpoint=False); s.a = a; s.rw = d.ring(a, np.full(72, s.waist), s.c, .006, .4, s.core); s.angles = 2 * np.pi * np.arange(columns) / columns - np.pi / 2
        rests = []; s.R0 = np.array([[s.radius(np.array([t]), np.array([z]))[0] for z in s.rows] for t in s.angles]); s.pel0 = pel.copy()
        for i, t in enumerate(s.angles):
            for j, z in enumerate(s.rows): M = np.eye(4); M[:3, 3] = [s.c[0] + s.R0[i, j] * np.cos(t), s.c[1] + s.R0[i, j] * np.sin(t), z]; rests.append(np.linalg.inv(pel @ np.linalg.inv(A.rest[A.b('Pelvis')])) @ M)
        s.names = [f'Skirt {i} {j}' for i in range(columns) for j in range(len(rows))]; d.add_bones(s.names, 'Bip01 Pelvis', np.array(rests)); A.skirt = s; s.first = A.ix[s.names[0]]; s.moving = False

    def swing(s, G, fps, drag=.018, ease=.030, hz=1.35, damp=.34):
        """Move the skirt bones of a looping clip: the legs push the cloth out, springs let it lag and settle, the length of the cloth is kept. G: (frames, bones, 4, 4)."""
        A = s.d.A; K = s.d.k; n = len(s.rows); m = s.n; F = len(G); pel = G[:, A.b('Pelvis')]; c, si = np.cos(s.angles), np.sin(s.angles); off = s.pel0[:3, 3] - np.r_[s.c, 0]; dz = s.rows - s.pel0[2, 3]; top = s.waist - s.pel0[2, 3]
        low = np.linspace(.2, 1, n); fwd = pel[:, :3, :3] @ (np.linalg.inv(s.pel0[:3, :3]) @ np.array([0, -1., 0])); yaw = np.unwrap(np.arctan2(fwd[:, 0], -fwd[:, 1])); yaw = yaw - yaw.mean() if F > 200 else yaw * .5                # the skirt turns with the hips, but less in a walk
        J = [[G[:, A.b(f'{q} {b}'), :3, 3] for b in ('Thigh', 'Calf', 'Foot', 'Toe0')] for q in 'LR']; r = np.array([.088, .066, .050, .034]) * K; smp = []
        for leg in J:
            for i in range(3):
                for t in np.linspace(0, 1, 7)[:-1 if i < 2 else 5]: smp.append((leg[i] + (leg[i + 1] - leg[i]) * t, r[i] + (r[i + 1] - r[i]) * t))
        P = np.stack([x[0] for x in smp], 1); rad = np.array([x[1] for x in smp]); cen = pel[:, :3, 3] - off * [1, 1, 0]; q = P - cen[:, None]; co, sn = np.cos(-yaw), np.sin(-yaw); loc = np.stack([q[..., 0] * co[:, None] - q[..., 1] * sn[:, None], q[..., 0] * sn[:, None] + q[..., 1] * co[:, None]], -1); zz = P[..., 2] - pel[:, None, 2, 3]
        reach = lambda loc, zz, rad: np.stack([(loc[..., 0:1] * c + loc[..., 1:2] * si + rad - np.abs(zz - h)[..., None] * (.6 - .5 * np.clip(si, 0, 1)) - np.maximum(np.abs(zz - h) - .13 * K, 0)[..., None] * 1.5).max(1) for h in dz], -1)
        ease = ease * K * (1 + 1.4 * low); sup = reach(loc, zz, rad[None, :, None]) + ease                      # how far the legs reach: (frames, columns, rows)
        shoe = [b.low for b in s.d.pieces if b.name == 'boots'] or [Mesh(A.V, A.F, A.UV, A.W, A.MI).sub(A.is_shoe)]; Vs, Ws = shoe[0].V, shoe[0].W; j = np.where(Ws.max(0) > .05)[0]; Sk = (G[:, j] @ np.linalg.inv(A.rest[j])); X = np.einsum('nb,fbij,nj->fni', Ws[:, j], Sk[..., :3, :], np.concatenate([Vs, np.ones((len(Vs), 1))], 1)); q = X - cen[:, None]; loc = np.stack([q[..., 0] * co[:, None] - q[..., 1] * sn[:, None], q[..., 0] * sn[:, None] + q[..., 1] * co[:, None]], -1); sup = np.maximum(sup, reach(loc, X[..., 2] - pel[:, None, 2, 3], 0) + s.folds() + .024 * K)
        R0 = s.R0[None]; want = np.maximum(R0, sup); want = want - .30 * (want - R0).mean(1, keepdims=True); want = np.maximum(want, sup); back = drag * K * low * si[:, None]; want = want + (back if s.moving else 0)
        sub = 8; dt = 1 / fps / sub; w = 2 * np.pi * hz * (2 - low); lat = np.zeros((F, m, n)); x = want[0].copy(); v = np.zeros_like(x); out = np.zeros_like(want); cyc = max(2, int(np.ceil(4 * fps / F)) + 1); hip = cen[:, :2]; acc = np.gradient(np.gradient(np.concatenate([hip] * 3), 1 / fps, axis=0), 1 / fps, axis=0)[F:2 * F]; push = -(acc[:, :1] * c + acc[:, 1:] * si)[:, :, None] * low * .7; push = np.clip(push, -2, 2)
        for cy in range(cyc):
            for f in range(F):
                g = (f + 1) % F if s.moving else min(f + 1, F - 1)
                for k in range(sub):
                    u = (k + 1) / sub; tg = want[f] * (1 - u) + want[g] * u; lo = sup[f] * (1 - u) + sup[g] * u; v += (w * w * (tg - x) - 2 * damp * w * v + push[f]) * dt; x += v * dt; hit = x < lo - .004; v = np.where(hit, np.maximum(v, 0), v); x = np.maximum(x, lo - .004)
                out[f if not s.moving else g] = x
            if not s.moving and cy: break
        ring = lambda a: .25 * np.roll(a, 1, 1) + .5 * a + .25 * np.roll(a, -1, 1); out = np.maximum(.5 * out + .5 * ring(out), sup - .008)
        # lengths between the rows are kept: where the cloth is pushed out, the hem rises
        rw = s.radius(s.angles, np.full(m, s.waist)); prev = np.broadcast_to(rw, (F, m)); z = np.full((F, m), top); pos = []; pr0, z0 = rw, np.full(m, top); D0 = []
        for j in range(n):
            L = np.hypot(s.R0[:, j] - pr0, dz[j] - z0); dr = np.clip(out[..., j] - prev, -L * .92, L * .92); D0.append(np.stack([s.R0[:, j] - pr0, dz[j] - z0], -1)); z = z - np.sqrt(L * L - dr * dr); prev = prev + dr; pos.append((prev, z, dr)); pr0, z0 = s.R0[:, j], np.full(m, dz[j])
        for i in range(m):
            for j in range(n):
                R, z, dr = pos[j]; b = s.first + i * n + j; a1 = np.arctan2(dr[:, i], pos[j - 1][1][:, i] - z[:, i] if j else top - z[:, i]); a0 = np.arctan2(D0[j][i, 0], -D0[j][i, 1]); t = a1 - a0; ax = np.array([si[i], -c[i], 0.])      # turn about the tangent of the ring, so that the hem leans out
                C, S = np.cos(t), np.sin(t); X = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); Rm = np.eye(3) + S[:, None, None] * X + (1 - C)[:, None, None] * (X @ X); cy_, sy = np.cos(yaw), np.sin(yaw); Y = np.zeros((F, 3, 3)); Y[:, 0, 0] = cy_; Y[:, 0, 1] = -sy; Y[:, 1, 0] = sy; Y[:, 1, 1] = cy_; Y[:, 2, 2] = 1
                M = np.zeros((F, 4, 4)); M[:, 3, 3] = 1; M[:, :3, :3] = Y @ Rm; p = np.stack([R[:, i] * c[i], R[:, i] * si[i], z[:, i]], -1); M[:, :3, 3] = np.einsum('fij,fj->fi', Y, p) + np.stack([cen[:, 0], cen[:, 1], pel[:, 2, 3]], -1); G[:, b] = M
        return G

    def folds(s):
        """How far the draped cloth hangs inside the ring of bones, (columns, rows): a shoe has to stay clear of the innermost folds."""
        X = next(p.X for p in s.d.pieces if p.name == 'skirt'); q = X[:, :2] - s.c; a = np.arctan2(q[:, 1], q[:, 0]); v = np.hypot(*q.T) - s.radius(a, X[:, 2]); near = np.abs((a - s.angles[:, None] + np.pi) % (2 * np.pi) - np.pi) < 1.2 * np.pi / s.n; return np.array([[max(0, -np.quantile(v[k & (np.abs(X[:, 2] - z) < .10 * s.d.k)], .02)) for z in s.rows] for k in near])

    def out(s, a):
        f, b = np.clip(-np.sin(a), 0, 1) ** 2, np.clip(np.sin(a), 0, 1) ** 2; return f * s.spread[0] + b * s.spread[2] + (1 - f - b) * s.spread[1]

    def radius(s, a, z, k=1.0):
        """Smooth outline of the skirt: waist, quick swell over the hips, then a straight flare."""
        w = np.interp(a % (2 * np.pi), np.r_[s.a, 2 * np.pi], np.r_[s.rw, s.rw[0]]); t = np.clip((s.waist - z) / (s.waist - s.hem), 0, 1); h = s.out(a) * k; hip = .055 * s.d.k * (1 - np.exp(-t / .09)) * (1 + .5 * np.clip(np.sin(a), 0, 1)); return w + hip + (np.maximum(h - w - hip, 0)) * t ** .9

    def weights(s, X):
        """Skin weights for cloth points on or over the skirt (standing pose)."""
        n = len(s.rows); a = (np.arctan2(X[:, 1] - s.c[1], X[:, 0] - s.c[0]) + np.pi / 2) / (2 * np.pi) * s.n; i = np.floor(a).astype(int); f = a - i; f = f * f * (3 - 2 * f); W = np.zeros((len(X), len(s.d.A.bones))); r = np.arange(len(X)); z = X[:, 2]; lv = np.r_[s.rows[0] + .55 * (s.waist - s.rows[0]), s.rows]; q = np.interp(-z, -lv, np.arange(n + 1)); j = np.minimum(np.floor(q).astype(int), n - 1); g = q - j
        for c, wc in ((i % s.n, 1 - f), ((i + 1) % s.n, f)):
            for row, wr in ((j - 1, 1 - g), (j, g)): W[r, np.where(row >= 0, s.first + c * n + row, s.d.A.b('Pelvis'))] += wc * wr
        return W

    def field(s, k=.80):
        """What the cloth rests on: the dressed body and a petticoat inside the skirt."""
        d = s.d; f = Field(d.f.lo, d.f.lo + (d.f.n - 1) * d.f.h, d.f.h); a = np.linspace(0, 2 * np.pi, 72, endpoint=False); z = np.linspace(s.waist + .0, s.hem + .06, 40); A_, Z_ = np.meshgrid(a, z); r = s.radius(A_.ravel(), Z_.ravel(), k).reshape(A_.shape) - .012; P = np.stack([s.c[0] + r * np.cos(A_), s.c[1] + r * np.sin(A_), Z_], -1); top = grid(np.stack([P[0], P[0] * [0, 0, 1] + [s.c[0], s.c[1], 0]]), close_u=True); bot = grid(np.stack([P[-1], P[-1] * [0, 0, 1] + [s.c[0], s.c[1], 0]]), close_u=True); m = join([grid(P, close_u=True), top, bot]).weld(1e-6); f.add_solid(m.V, m.F); f.d = np.minimum(f.d, s.core.d); return f

    def make(s, fabric, nu=96, nv=15, pleats=24, up=2, res=.62, bend=.42, name='skirt', seconds=1.8, scale=1.0, **k):
        d = s.d; f = s.field(); u = np.linspace(0, 2 * np.pi, nu + 1) + np.pi / 2; v = np.linspace(0, 1, nv) ** .95; U, V = np.meshgrid(u, v); z = s.waist + .004 - V * (s.waist - s.hem); r = s.radius(U.ravel(), z.ravel()).reshape(U.shape); per = np.array([np.sum(np.hypot(*np.diff(np.stack([r[i] * np.cos(u), r[i] * np.sin(u)]), axis=1))) for i in range(nv)]); full = per * (1 + (s.gather - 1) * (1 - V[:, 0]) ** .7) + .10 * d.k * V[:, 0]
        # pattern: a cone with the full width of cloth; start: the same cloth in pleats
        wid = full.max(); m = grid(np.stack([full[:, None] / (2 * np.pi) * np.cos(U), full[:, None] / (2 * np.pi) * np.sin(U), z], -1), np.stack([(U - u[0]) / (2 * np.pi) * wid, z], -1)).weld(1e-6); m.W = np.zeros((len(m.V), len(d.A.bones))); fix_out(m, np.array([0, 0, z.mean()])); p = Piece(name, m, fabric, up=up, res=res, gap=.004); h = p.high; a = np.arctan2(h.V[:, 1], h.V[:, 0]); zz = h.V[:, 2]
        base = s.radius(a, zz); ex = np.interp(-zz, -z[:, 0], full / per); amp = np.sqrt(np.maximum(ex - 1, 0)) * 2 * base / pleats * .95; q = base + amp * (1 + .45 * np.sin(4 * a + .7) * np.sin(7 * a + 2)) * (np.cos(pleats * a + 1.3 * np.sin(3 * a + 1) + 1.0 * np.sin(5 * a + 2.3)) * .5 + .5); X0 = np.stack([s.c[0] + q * np.cos(a), s.c[1] + q * np.sin(a), zz], 1); rest = h.V.copy(); lay = np.interp(-zz, -z[:, 0], np.concatenate([[0], np.cumsum(np.hypot(np.diff(per / (2 * np.pi)), np.diff(z[:, 0])))])); slope = np.interp(-zz, -z[:, 0], full / (2 * np.pi)); rest[:, 2] = -lay
        p.X = None; p.settle(d.S, f, start=X0, rest=rest, pin=(zz > s.waist - .006).astype(float), bend=bend, long_bend=.25, scale=scale, seconds=seconds, self_r=0, **k) if not s.cached(p, X0, rest, f, bend, seconds) else None
        s.save(p); m.W = s.weights(p.X[:len(m.V)]); s.finish(p); d.wear(p, sheet=.003); s.core.add_sheet(p.X, p.high.F, .003); s.piece = p; return p

    def cached(s, p, *key):
        import hashlib, os
        h = hashlib.sha1(b''.join((q.d if isinstance(q, Field) else np.asarray(q, float)).tobytes() for q in key)); s.file = f'{CACHE}/{p.name}_{h.hexdigest()[:16]}.npy'
        if CACHE and os.path.exists(s.file): p.X = np.load(s.file); return True
        return False

    def save(s, p):
        import os
        if CACHE and not os.path.exists(s.file): os.makedirs(CACHE, exist_ok=True); np.save(s.file, p.X)

    def finish(s, p):
        """Weights are taken from the draped shape, so the rest pose has to be worked back from it."""
        W = p.low.W; p.low.V = unskin(p.Xl, W, s.d.S)
        for i in range(1, len(p.lv)): E = p.lv[i - 1].edges()[0]; q = p.lv[i - 1].W; p.lv[i].W = np.concatenate([q, (q[E[:, 0]] + q[E[:, 1]]) / 2]); p.lv[i].V = unskin(p.X[:len(p.lv[i].V)], p.lv[i].W, s.d.S)

    def apron(s, fabric, half=78, length=.80, top=1.078, nu=36, nv=15, flare=1.45, pleats=9, up=2, res=.85, bend=.45, band=True, bow=True, **k):
        d = s.d; K = d.k; zt = d.z(top); u = np.radians(np.linspace(-half, half, nu)) - np.pi / 2; v = np.linspace(0, 1, nv); U, V = np.meshgrid(u, v); z = zt - V * length * K; f = s.core; r = np.array([d.ring(u, z[i], s.c, .010, .62, f) for i in range(nv)]); from scipy.ndimage import gaussian_filter
        r = np.maximum(gaussian_filter(r, (1, 1.5), mode='nearest'), r - .004); arc = np.sum(np.hypot(*np.diff(np.stack([r[0] * np.cos(u), r[0] * np.sin(u)]), axis=1))); g = 1 + (flare - 1) * 1.0; w = arc * g * (1 + .12 * v); m = grid(np.stack([(U + np.pi / 2) / np.radians(2 * half) * w[:, None], 0 * U, z], -1), np.stack([(U + np.pi / 2) / np.radians(2 * half) * w.mean(), z], -1)); face_out(m, np.array([0, -1., 0])); m.W = np.zeros((len(m.V), len(d.A.bones))); p = Piece('apron', m, fabric, up=up, res=res, gap=.004)
        h = p.high; q = Mesh(np.stack([U, z, r], -1).reshape(-1, 3), m.F, None, None); l = [q]
        for _ in range(up): l.append(l[-1].subdivide())
        a, zz, rr = l[-1].V.T; rr = rr + (np.cos(pleats * 2 * (a + np.pi / 2)) * .5 + .5) * (.006 + .016 * smooth(zt - zz, 0, .10 * K)) * K * np.interp(-zz, -z[:, 0], np.sqrt(np.maximum(w / (r.mean(1) * np.radians(2 * half)) - 1, 0)) + .15); X0 = np.stack([s.c[0] + rr * np.cos(a), s.c[1] + rr * np.sin(a), zz], 1)
        if not s.cached(p, X0, h.V, f, bend): p.settle(d.S, f, start=X0, pin=(zz > zt - .012 * K).astype(float), bend=bend, long_bend=.25, seconds=1.6, self_r=0, **k)
        s.save(p); m.W = s.weights(p.X[:len(m.V)]); s.finish(p); d.wear(p, sheet=.003); f.add_sheet(p.X, p.high.F, .003)
        if band:
            n = 56; a = np.linspace(0, 2 * np.pi, n + 1) - np.pi / 2; h_ = np.array([-.018, -.006, .006, .018]) * K; from scipy.ndimage import gaussian_filter1d
            rr = np.maximum(gaussian_filter1d(d.ring(a[:-1], np.full(n, zt), s.c, .005, .5, f), 1.5, mode='wrap'), 0); rr = np.r_[rr, rr[0]]; P = np.stack([np.stack([s.c[0] + (rr + .001 * (1 - (q / .018 / K) ** 2)) * np.cos(a), s.c[1] + (rr + .001) * np.sin(a), zt + q + 0 * a], -1) for q in h_]); b = grid(P, np.stack(np.meshgrid(np.linspace(0, .75, n + 1), h_), -1)).weld(1e-6); fix_out(b, np.r_[s.c, zt]); W = d.weights(b.V, only=('Pelvis', 'Spine')); d.wear(d.fixed('waistband', b, b.V, fabric, W=W, up=1, res=res, hem=.006), sheet=.002)
            if bow: s.bow(fabric, np.array([s.c[0], s.c[1] + rr[n // 2] + .010 * K, zt]), W[np.argmax(b.V[:, 1])], res)
        return p

    def bow(s, fabric, at, w, res):
        """Apron strings tied behind: two loops and two ends."""
        d = s.d; K = d.k; ms = []
        for sg in (-1, 1):
            t = np.linspace(0, 2 * np.pi, 13); v = np.linspace(-.5, .5, 3); x = sg * (.004 + .045 * (1 - np.cos(t)) / 2); y = .006 + .012 * np.sin(t) ** 1; z = -.012 * (1 - np.cos(t)) / 2 - .010 * np.sin(t); P = np.stack([np.stack([x, y, z + q * .020 * (.6 + .5 * (1 - np.cos(t)) / 2)], -1) for q in v]) * K + at; ms.append(grid(P, np.stack(np.meshgrid(t * .016, v * .02), -1) + [0, .1 * sg]))
            t = np.linspace(0, 1, 7); P = np.stack([np.stack([sg * (.006 + .025 * t) + q * .022, .006 + .010 * np.sin(t * 3), -.24 * t], -1) for q in v]) * K + at; ms.append(grid(P, np.stack(np.meshgrid(t * .24, v * .02), -1) + [.4, .1 * sg]))
        m = join(ms); X = s.d.f.push(m.V, .006); m.V = X; d.wear(d.fixed('bow', m, X, fabric, W=np.where((X[:, 2] < at[2] - .06 * K)[:, None], s.weights(X), np.repeat(w[None], len(X), 0)), up=1, res=res, hem=0), sheet=.002)


def shawl(d, fabric, fringe=None, brooch=None, drop=.66, pin=1.335, front=.34, nu=44, nv=13, up=2, res=.62, bend=.38, scale=1.0, neck=(1.50, .062), fall=.95, seed=2, **k):
    """Square woollen shawl folded to a triangle: over the shoulders, point down the back, pinned on the breast, ends hanging.
    drop: length at the back, front: length of the ends below the pin."""
    K = d.k; c = d.G[d.A.b('Neck'), :3, 3]; dz = c[2] - d.A.head('Neck')[2]; zn, rn = d.z(neck[0]) + dz, neck[1] * K; zp = d.z(pin)
    # neck edge, from the end of one front over the shoulders to the other
    key = [(-1.0, -.020, zp - front * K), (-.80, -.010, zp - front * .45 * K), (-.62, .004, zp), (-.45, -.058, zp + .085 * K), (-.30, -.088, zn - .035 * K), (-.15, -.066, zn + .004 * K), (0, 0, zn + .010 * K)]; key = key + [(-a, -x, z) for a, x, z in key[-2::-1]]; q = np.array(key); from scipy.interpolate import PchipInterpolator as Pc
    s = np.linspace(-1, 1, nu); x = Pc(q[:, 0], q[:, 1])(s) * 1.0; z = Pc(q[:, 0], q[:, 2])(s); y = np.zeros(nu); fr = np.abs(s) > .38; y[fr] = d.cast(x[fr], z[fr], .010); bk = np.abs(s) < .2; y[bk] = c[1] + np.sqrt(np.maximum((rn + .012) ** 2 - x[bk] ** 2, 0)); ok = fr | bk; y = np.interp(s, s[ok], y[ok]); N = np.stack([x, y, z], 1); N = d.f.push(N, .010)
    ang = np.interp(np.abs(s), [0, .15, .30, .45, .62, 1], np.radians([90, 60, 15, -30, -58, -62])); out = np.stack([np.where(s == 0, 1, np.sign(s)) * np.cos(ang), np.sin(ang), 0 * s], 1); L = (drop * (1 - np.abs(s)) ** fall + .035) * K; L = np.maximum(L, .05 * K); P = np.zeros((nv, nu, 3)); P[0] = N; steps = 60; p = N.copy(); path = [p.copy()]
    for i in range(steps):                                                 # let every line of cloth run outwards and down over the body
        t = i / steps; h = L / steps; g = d.f.grad(p); near = np.clip(1 - (d.f.at(p) - .010) / .03, 0, 1)[:, None]; w = out * np.clip(1.25 - 1.6 * t * L[:, None] / .5, .10, 1) + np.array([0, 0, -1.]) * (.35 + 1.3 * t); w -= near * np.minimum((w * g).sum(1, keepdims=True), 0) * g; w /= np.linalg.norm(w, axis=1, keepdims=True); p = d.f.push(p + w * h[:, None], .010, 3); path.append(p.copy())
    path = np.array(path); tv = np.linspace(0, 1, nv); P = path[np.round(tv * steps).astype(int)]
    len_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(N, axis=0), axis=1))]); len_ -= len_.mean(); hang = np.stack([len_ * 1.03, 0 * s, 0 * s], 1); rest = np.stack([hang + np.stack([-np.sign(s) * np.abs(s) ** 3 * .0, 0 * s, -L * t], 1) for t in tv]); m = grid(P, np.stack([rest[..., 0], rest[..., 2]], -1)); fix = m.V[m.F].mean(1) - np.r_[c[:2], 0]; fix[:, 2] = 0
    if ((fix * m.fnormals()).sum(1) > 0).mean() < .5: m.F = m.F[:, ::-1].copy(); m.UV = m.UV[:, ::-1].copy()
    m.W = even(m, d.weights(m.V, k=12, soft=.05), 10); start = m.V.copy(); pat = Mesh(rest.reshape(-1, 3), m.F, m.UV, m.W); m.V = unskin(m.V, m.W, d.S); p = Piece('shawl', m, fabric, up=up, res=res, gap=.006, thick=.004, loose=(.09, .045)); lift = lambda v: p.lift(v); X0 = lift(start); R = lift(pat.V); S = lift(np.repeat(s[None], nv, 0).ravel()); T = lift(np.repeat(tv[:, None], nu, 1).ravel()); p.gap = .006 + .007 * smooth(S, .35, .52) + .006 * smooth(np.abs(S), .12, .22) * (1 - smooth(np.abs(S), .42, .52))      # left front over right front, room for the arms
    hold = np.where((np.abs(np.abs(S) - .62) < .035) & (T < .12), 1.0, 0) + .010 * np.exp(-(T / .10) ** 2) * (np.abs(S) < .62) + .0012 * np.exp(-((np.abs(S) - .28) / .10) ** 2); d.wear(p, start=X0, rest=R, scale=scale, bend=bend, long_bend=.22, pin=hold, seconds=2.0, self_r=.008, **k)
    m.W = even(m, d.weights(p.Xl, k=12, soft=.04), 8); Skirt.finish(type('o', (), dict(d=d))(), p)
    if brooch is not None: studs(d, p, [int(np.argmin(np.abs(S - .62) + T + (S < 0)))], brooch, .012 * K, h=.005, name='brooch')
    if fringe is not None:
        n = 240; r = np.random.default_rng(seed); e = np.linspace(.01, .99, n) * (nu - 1); i = np.floor(e).astype(int); f = (e - i)[:, None]; H = p.Xl.reshape(nv, nu, 3); Wn = m.W.reshape(nv, nu, -1); B = H[-1, i] * (1 - f) + H[-1, i + 1] * f; D = B - (H[-2, i] * (1 - f) + H[-2, i + 1] * f); D /= np.linalg.norm(D, axis=1, keepdims=True); D = D * .5 + [0, 0, -.8]; D /= np.linalg.norm(D, axis=1, keepdims=True); W = Wn[-1, i] * (1 - f) + Wn[-1, i + 1] * f; T_ = H[-1, i + 1] - H[-1, i]; T_ /= np.maximum(np.linalg.norm(T_, axis=1, keepdims=True), 1e-9); V, F, U, WW = [], [], [], []
        for j in range(n):
            ln, w = (.055 + .018 * r.random()) * K, .0026 * K; sw = r.normal(0, .15, 3); d1 = D[j] + sw * [1, 1, .1]; pts = [B[j] - D[j] * .006, B[j] + D[j] * ln * .5, B[j] + (D[j] * .5 + d1 * .5) * ln]; o = len(V) * 1
            for t, pt in enumerate(pts): V += [pt - T_[j] * w * (1 - .35 * t), pt + T_[j] * w * (1 - .35 * t)]
            F += [[o, o + 1, o + 3], [o, o + 3, o + 2], [o + 2, o + 3, o + 5], [o + 2, o + 5, o + 4]]; uu = [(j * .0055, 0), (j * .0055 + .005, 0), (j * .0055, .03), (j * .0055 + .005, .03), (j * .0055, .06), (j * .0055 + .005, .06)]; U += [[uu[a] for a in t_] for t_ in ((0, 1, 3), (0, 3, 2), (2, 3, 5), (2, 5, 4))]; WW += [W[j]] * 6
        q = Mesh(np.array(V), F, U, np.array(WW)); X = d.f.push(q.V, .004); d.wear(d.fixed('fringe', q, X, fringe, W=q.W, res=res * .9, hem=0, covers=False, trim=False), sheet=0)
    return p
