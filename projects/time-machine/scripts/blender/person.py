"""Turn a dressed body into a GLB: trim, bake one clothes atlas, keep the photographic head, add the motion clips."""
import time
import numpy as np
from scipy.spatial import cKDTree
from PIL import Image
from rig import *
from cloth import Field
from tailor import *
from fabric import *
from bake import bake, openness, sample, tangents
from glb import GLB, jpg, split
import wardrobe as w


def resize(a, n):
    return np.stack([np.asarray(Image.fromarray(a[..., k].astype(np.float32)).resize((n, n), Image.BOX if a.shape[0] % n == 0 else Image.LANCZOS)) for k in range(a.shape[2])], -1)


class Source:
    """Skin, boots and other parts that keep the avatar's own photographic texture."""
    def __init__(s, name, part='body', tint=(1, 1, 1), rough=(.72, .5), dirt=None, gain=1.0, seed=5):
        s.col, s.nrm, s.spec = (w.texture(name, part, k, 2048)[..., :3] for k in ('color', 'normal', 'specular')); s.tint, s.rough, s.dirt, s.gain, s.seed = np.array(tint), rough, dirt, gain, seed
    def __call__(s, c):
        col = sample(s.col, c['src']) * s.tint; q = sample(s.spec, c['src']).mean(1); r = s.rough[0] - (s.rough[0] - s.rough[1]) * np.clip(q * 2, 0, 1)
        if s.dirt: k, a, z = s.dirt; g = np.clip(a * np.clip(1 - c['X'][:, 2] / z, 0, 1) ** 1.2 * (.8 + .6 * noise(c['P'], .03, 4, s.seed)), 0, 1); col = mix(col, hexc(k), g); r = r + (.95 - r) * g
        return np.clip(col, 0, 1), np.clip(r, .05, 1), 0 * r
    def normal(s, c):
        n = sample(s.nrm, c['src']) * 2 - 1; n[:, :2] *= s.gain; n[:, 2] = np.maximum(n[:, 2], .2); return n / n[:, 2:]


def body_piece(d, faces, name, fabric, res=1.0, **k):
    A = d.A; m = Mesh(A.V, A.F, A.UV, A.W, A.MI).sub(faces).weld(); m = wrists(A, m) if name == 'hands' else m; p = Piece(name, m, fabric, up=0, hem=0, res=res, **k); p.X = skin(m.V, m.W, d.S); return p


def own_clothes(d, tint=(1, 1, 1), dirt=None):
    """The modern clothes of the body as they came, for the last decades of the century."""
    A = d.A; p = body_piece(d, (A.MI == 0) & ~A.is_hand & ~A.is_shoe, 'clothes', Source(A.name, tint=tint, dirt=dirt)); p.extra['covers'] = False; d.pieces.append(p); return p


def tuck(X, N, outer, depth=.005):
    """Skin that touches or pierces the cloth over it goes just under it. X, N: points and normals; changed in place."""
    for o, Y, *_ in outer: n = o.normals(Y); q, j = cKDTree(Y).query(X); gap = ((Y[j] - X) * n[j]).sum(1); k = (q < .018) & (gap < depth) & (gap > -.012) & ((n[j] * N).sum(1) > .3); X[k] -= n[j][k] * (depth - gap[k])[:, None]
    return X


def wrists(A, m, up=.045, du=.014, rings=3):
    """The skin of the hands carried on a little way up the arm, so that no gap opens under a short or a swinging cuff."""
    B = m.boundary(); uv = {(f[k], f[(k + 1) % 3]): (u[k], u[(k + 1) % 3], u[(k + 2) % 3]) for f, u in zip(m.F.tolist(), m.UV) for k in range(3)}; out = [m]; steps = np.linspace(0, 1, rings + 1)
    for s in 'LR':
        h, e = A.head(f'{s} Hand'), A.head(f'{s} Forearm'); b = B[np.linalg.norm(m.V[B].mean(1) - h, axis=1) < .07]
        if not len(b): continue
        v, i = np.unique(b, return_inverse=True); i = i.reshape(-1, 2); n = len(v); a = (e - h) / np.linalg.norm(e - h); X = m.V[v]; r = X - h - ((X - h) @ a)[:, None] * a; W = np.zeros_like(m.W[v]); W[:, A.b(f'{s} Forearm')] = 1; F, U = [], []
        for (p, q), (j, k) in zip(b.tolist(), i.tolist()):
            ua, ub, uc = uv[p, q]; o = np.array([ub[1] - ua[1], ua[0] - ub[0]]); o *= -np.sign(o @ (uc - ua)) * du / max(np.linalg.norm(o), 1e-9)
            for g in range(rings): t0, t1 = o * steps[g], o * steps[g + 1]; F += [[k + g * n, j + g * n, j + g * n + n], [k + g * n, j + g * n + n, k + g * n + n]]; U += [[ub + t0, ua + t0, ua + t1], [ub + t0, ua + t1, ub + t1]]
        out.append(Mesh(np.concatenate([X + a * up * t - r * .32 * t ** .6 for t in steps]), F, U, np.concatenate([m.W[v] * (1 - t) + W * t for t in steps])))
    return join(out).weld()


def cuffs_follow(d, hands):
    """A close cuff and the skin under it bend alike, so that a turned hand does not come out through the cloth: the cuff follows the hand, and the wrist carried on up the arm follows the sleeve."""
    A = d.A; arm = [A.b(f'{s} {b}') for s in 'LR' for b in ('Forearm', 'Hand')]; m = Mesh(A.V, A.F, A.UV, A.W, A.MI).sub(A.is_hand).weld(); t = cKDTree(skin(m.V, m.W, d.S)); Xs, Ws = [np.zeros((0, 3))], [np.zeros((0, len(A.bones)))]
    for p in d.pieces:
        Y = p.Xl; w = p.low.W; near = np.min([np.linalg.norm(Y - d.G[A.b(f'{s} Hand'), :3, 3], axis=1) for s in 'LR'], 0); on = w[:, arm].sum(1) > .5; q, j = t.query(Y); k = (1 - smooth(near, .035 * d.k, .075 * d.k)) * (1 - smooth(q, .012, .030)) * on; p.low.W = w * (1 - k[:, None]) + m.W[j] * k[:, None]; on &= near < .10; Xs.append(Y[on]); Ws.append(p.low.W[on])
    Xs, Ws = np.concatenate(Xs), np.concatenate(Ws)
    if len(Xs): q, j = cKDTree(Xs).query(hands.X); k = (q < .025) & (t.query(hands.X)[0] > 1e-4); hands.low.W[k] = Ws[j[k]]


def slerp(a, b, t):
    d = (a * b).sum(-1, keepdims=True); b = np.where(d < 0, -b, b); h = np.arccos(np.clip(np.abs(d), 0, 1)); s = np.sin(h); q = np.where(s > 1e-5, (np.sin((1 - t) * h) * a + np.sin(t * h) * b) / np.maximum(s, 1e-9), a + (b - a) * t); return q / np.linalg.norm(q, axis=-1, keepdims=True)


def calmed(clip, calm):
    """A copy of a clip in which some joints swing less around their mean: calm={'UpperArm': .5, 'Thigh': .85}."""
    import copy
    c = copy.copy(clip); c.Q = clip.Q.copy()
    for part, f in calm.items():
        for b, i in clip.ix.items():
            if b.endswith(part): q = c.Q[:, i]; q = np.where((q * q[:1]).sum(-1, keepdims=True) < 0, -q, q); m = q.mean(0); m /= np.linalg.norm(m); c.Q[:, i] = slerp(np.broadcast_to(m, q.shape), q, f)
    return c


def motion(A, clip, fps=15, walk=False, scale=1.0, crop=None, arms=0, calm=None):
    """Global bone matrices for a clip, resampled; a walk is kept on the spot and its speed returned (metres per second).
    arms: degrees the arms are held away from the body (needed over wide skirts). calm: see calmed(); shorter steps lower the speed. A skirt, if there is one, gets its swing here."""
    stride = lambda c: np.mean([np.ptp(g[:, A.b(f'{s} Foot'), 1, 3] - g[:, A.b('Pelvis'), 1, 3]) for g in [A.poses(c, range(len(c)))] for s in 'LR']); full = clip; clip = calmed(clip, calm) if calm else clip; short = stride(clip) / stride(full) if walk and calm else 1
    n = len(clip) if crop is None else crop; m = max(2, int(round((n - 1) / clip.fps * fps)) + 1); fr = np.round(np.linspace(0, n - 1, m)).astype(int); G = A.poses(clip, fr); pel = A.b('Pelvis'); dur = (n - 1) / clip.fps; info = dict(loop=True, seconds=round(dur, 3))
    if walk:
        t = np.linspace(0, 1, m)[:, None]; dr = G[-1, pel, :2, 3] - G[0, pel, :2, 3]; G[:, :, :2, 3] -= (t * dr)[:, None]; info['speed'] = round(float(np.linalg.norm(dr) / dur * scale * short), 3)
    G[:, :, :2, 3] -= G[:, pel, :2, 3].mean(0)
    if arms: G = np.stack([w.Dresser.lift_arms(type('o', (), dict(A=A))(), g, arms) for g in G])
    if hasattr(A, 'skirt'): A.skirt.moving = walk; G = A.skirt.swing(G, (m - 1) / dur)
    return G, (m - 1) / dur, info


def rest_normals(N, W, S):
    M = np.einsum('nb,bij->nij', W, S)[:, :3, :3]; n = np.einsum('nij,nj->ni', np.linalg.inv(M), N); return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def rest_tangents(N, TB, W, S):
    """Tangents with sign for the file, brought back to the rest pose. TB: directions of u and v (n, 6)."""
    a = TB[:, :3] - N * (N * TB[:, :3]).sum(1, keepdims=True); a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9); g = np.where((np.cross(N, a) * TB[:, 3:]).sum(1) < 0, -1.0, 1.0); return np.concatenate([rest_normals(a, W, S), g[:, None]], 1)


GARMENT = dict(apron_bib='apron', jacket_collar='jacket', bowler_brim='bowler', knot='neckerchief', tail='neckerchief', cap_peak='cap', boycap='cap', boycap_peak='cap', shoes='boots', yoke='bodice', waistband='apron', bow='apron', fringe='shawl', bodice_buttons='buttons', throat_buttons='buttons')


def export(d, path, clips, scale=1.0, hands=None, shoes=None, atlas=1024, head_size=1024, head_ao=.75, seed=1, extras=None, quality=88, debug=None):
    t0 = time.time(); A = d.A; d.trim()
    outer = [(p.high, p.X, *p.extra.get('loose', ())) for p in d.pieces if p.extra.get('covers', True)]; extra = []
    for flag, fab, nm, res in ((A.is_hand, Source(A.name) if hands is None else hands, 'hands', 1.5), (A.is_shoe, Source(A.name) if shoes is None else shoes, 'shoes', 1.0)):
        if fab is False or not flag.any(): continue
        p = body_piece(d, flag, nm, fab, res)
        if nm == 'hands': cuffs_follow(d, p); X = tuck(p.X.copy(), p.low.normals(p.X), outer, .007); k = np.min([np.linalg.norm(p.X - d.G[A.b(f'{s} Hand'), :3, 3], axis=1) for s in 'LR'], 0) < .07 * d.k; p.X[k] = X[k]
        h = hidden(p.low, p.X, outer, reach=.06)
        if nm == 'hands': C = p.X[p.low.F].mean(1); h &= np.min([np.linalg.norm(C - d.G[A.b(f'{s} Hand'), :3, 3], axis=1) for s in 'LR'], 0) < .045 * d.k          # only what is up the sleeve
        p.keep(~h); extra.append(p)
    pieces = d.pieces + extra
    for p in pieces: p.extra['smooth'] = True
    # distance field of the whole dressed person, for occlusion
    f = Field(d.f.lo, d.f.lo + (d.f.n - 1) * d.f.h, d.f.h); f.add_solid(d.P, d.whole.F, grow=-.012)
    for p in pieces:
        if len(p.high.V) > 500: P, N = Field.samples(p.X, p.high.F, .004); _, near, dd, _, _ = f._band(P, N, .06); f.d[near] = np.minimum(f.d[near], dd - .002)
    col, nrm, orm, k = bake(pieces, f, atlas, mid=d.mid); print(f'  baked {len(pieces)} pieces at {k:.0f} px per metre, {time.time() - t0:.1f} s', flush=True)
    if debug: Image.fromarray(np.clip(np.concatenate([col, nrm, orm], 1), 0, 255).astype(np.uint8)).save(debug, quality=90)
    g = GLB(); g.skeleton(A.bones, A.parent, A.rest, scale=scale); V, N, U, W, F, T, n, spans = [], [], [], [], [], [], 0, []
    names = [GARMENT.get(p.name, p.name) for p in pieces]
    for name, p in sorted(zip(names, pieces), key=lambda q: names.index(q[0])):
        spans.append([name, n, n]) if not spans or spans[-1][0] != name else None
        m = p.low; W4 = thin(m.W); parts = [(m, p.Xl, p.Nl, W4, p.tan)]
        if p.hem_w: h = hem(m, p.Xl, W4, p.Nl, p.hem_w, p.thick, p.extra.get('edge')); parts += [(h, h.V, h.normals(), h.W, tangents(h, h.V, h.UV, islands(h)))] if h is not None else []
        for q, X, Nq, Wq, tan in parts:
            i, uv, fc, c = split(q, True); T.append(rest_tangents(Nq[i], tan.reshape(-1, 6)[c], Wq[i], d.S)); V.append(unskin(X[i], Wq[i], d.S)); N.append(rest_normals(Nq[i], Wq[i], d.S)); U.append(uv); W.append(Wq[i]); F.append(fc + n); n += len(i); spans[-1][2] = n
    cloth = g.material('clothes', g.image(jpg(col, quality)), g.image(jpg(nrm, quality)), g.image(jpg(resize(orm, atlas // 2), 85)), double=True)
    prims = [dict(V=np.concatenate(V), N=np.concatenate(N), UV=np.concatenate(U), W=np.concatenate(W), F=np.concatenate(F), T=np.concatenate(T), material=cloth)]
    # head: photographic texture, occlusion as vertex colour
    T = A.tex; spec = T['specular'].mean(2, keepdims=True); rough = np.clip(.80 - 1.3 * spec, .35, .9); horm = np.concatenate([np.ones_like(rough), rough, 0 * rough], 2)
    hm = Mesh(A.V, A.F, A.UV, A.W, A.MI).sub(A.is_head).weld(); X = skin(hm.V, hm.W, d.S); hid = hidden(hm, X, outer, reach=.05, margin=.012, rings=2); hm = hm.sub(~hid); X = skin(hm.V, hm.W, d.S); Nh = hm.normals(X)
    hm.V = unskin(tuck(X, Nh, outer), hm.W, d.S)
    ao = openness(f, X + Nh * .004, Nh, reach=.12); ao = np.clip(ao * 1.25, 0, 1); ao = hm.smooth(ao[:, None], 2)[:, 0]; c = 1 - head_ao * (1 - ao); part = lambda *n: hm.W[:, [A.b(b) for b in n]].sum(1) > .3; c = np.where(part('REye', 'LEye'), np.maximum(c, .7), np.where(part('MJaw', 'MTongue'), np.maximum(c, .35), c))          # eyes stay light, teeth show only when he talks
    head = g.material('head', g.image(jpg(T['color'] * 255, 90)), g.image(jpg(resize(T['normal'], head_size // 2) * 255, 88)), g.image(jpg(resize(horm, head_size // 2) * 255, 85)))
    i, uv, fc, q = split(hm, True); W4 = thin(hm.W); prims.append(dict(V=hm.V[i], N=rest_normals(Nh[i], W4[i], d.S), T=rest_tangents(Nh[i], tangents(hm, skin(hm.V, hm.W, d.S), hm.UV, islands(hm)).reshape(-1, 6)[q], W4[i], d.S), UV=uv, W=W4[i], F=fc, C=np.stack([c[i]] * 3 + [np.ones(len(i))], 1), material=head))
    if A.is_card.any() and 'cards' in A.tex:
        cm = Mesh(A.V, A.F, A.UV, A.W, A.MI).sub(A.is_card); i, uv, fc = split(cm); W4 = thin(cm.W); mt = g.material('hair', g.image(A.tex['cards'], 'image/png'), rough=.6, alpha='MASK', cutoff=.45, double=True); prims.append(dict(V=cm.V[i], N=cm.normals()[i], UV=uv, W=W4[i], F=fc, material=mt))
    g.mesh(A.name, prims, dict(pieces=spans)); info = {}          # which vertices of the first primitive are which garment, so a crowd can change their colours
    lazy = [i for i, b in enumerate(A.bones) if b.startswith('Skirt')]
    for nm, G, fps, x in clips: g.animation(nm, G, fps, x, lazy=lazy if x['seconds'] > 4 else ()); info[nm] = x
    size = g.save(path, dict(extras or {}, animations=info, height=round(float(d.P[:, 2].max() * scale), 3))); tri = sum(len(p['F']) for p in prims); print(f'  {path.split("/")[-1]}: {tri} triangles, {size / 1e6:.2f} MB, {time.time() - t0:.1f} s', flush=True); return size, tri
