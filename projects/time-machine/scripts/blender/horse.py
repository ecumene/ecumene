"""A harnessed draught pony with walk and stand loops, from the Rocketbox horse (MIT).

    python horse.py WORK OUT [coat ...]        black (horse.glb), bay, chestnut, grey (horse_COAT.glb); about 25 s each, no Blender needed

WORK is filled by fetch_rocketbox.py. The source is a slim riding horse. One half of it is smoothed, given shorter and heavier legs, a deeper
barrel, a thicker neck and a hanging tail, then mirrored; both sides share one texture. Coat, mane, tail, harness (tack.py) and motion (gait.py)
are made here. Metres, Z up, facing -Y here; in the file Y is up and the horse faces +Z, its origin on the ground under the middle of the trunk.
In the file's asset.extras: withers (height), shaft_loops (where the shafts go through, x y z), animations (walk.speed in metres a second).
A new coat: a line in COATS. Another build: the third column of JOINTS (places) and the fourth (thickness). Without harness: export(..., harness=False).
"""
import glob, os, sys, time
if __name__ == '__main__': WORK, OUT = (os.path.abspath(a) for a in sys.argv[1:3]); os.environ.setdefault('NUMBA_CACHE_DIR', f'{WORK}/numba'); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw
from rig import *
from cloth import Field
from tailor import Piece, borrow, thin
from fabric import noise, mix, hexc, smooth, band
from bake import bake, openness, sample
from glb import GLB, jpg, png, split
import gait, tack

NPZ, TEX = 'npz/Horse_Brown_01.npz', 'dl/rocketbox/avatars/Horse_Brown_01'
SIDE = {'Clavicle': 'Scapula', 'UpperArm': 'Humerus', 'Forearm': 'Forearm', 'Hand': 'Cannon', 'Finger0': 'Pastern', 'Finger01': 'Hoof', 'Thigh': 'Femur', 'Calf': 'Tibia', 'Foot': 'HindCannon', 'Toe0': 'HindPastern', 'Toe01': 'HindHoof'}
FORE = ['Scapula', 'Humerus', 'Forearm', 'Cannon', 'Pastern', 'Hoof']; HIND = ['Femur', 'Tibia', 'HindCannon', 'HindPastern', 'HindHoof']

# joint: parent, place in the source, place in this horse, girth (sideways, front to back) around the line to the next joint
K = .93
JOINTS = {
    'Pelvis': (None, (0, .724, 1.26), (0, .673, 1.172), (1.10, 1.04), 'Spine'), 'Spine': ('Pelvis', (0, .51, 1.443), (0, .474, 1.342), (1.08, 1.02), 'Spine1'),
    'Spine1': ('Spine', (0, .172, 1.412), (0, .160, 1.313), (1.07, 1.03), 'Spine2'), 'Spine2': ('Spine1', (0, -.16, 1.391), (0, -.149, 1.294), (1.08, 1.04), None),
    'Neck': ('Spine2', (0, -.326, 1.047), (0, -.303, .972), (1.10, 1.05), 'Neck1'), 'Neck1': ('Neck', (0, -.488, 1.26), (0, -.460, 1.172), (1.20, 1.10), 'Neck2'),
    'Neck2': ('Neck1', (0, -.76, 1.608), (0, -.718, 1.492), (1.24, 1.13), 'Head'), 'Head': ('Neck2', (0, -1.026, 1.836), (0, -.955, 1.694), (1.08, 1.04), None), 'Jaw': ('Head', (0, -1.016, 1.661), (0, -.944, 1.527), (1.08, 1.04), None),
    'Ear': ('Head', (.0835, -1.10, 1.931), (.080, -1.022, 1.783), (.96, .96), None),
    'Scapula': ('Spine2', (.057, -.437, 1.444), (.060, -.400, 1.352), (1.08, 1.05), 'Humerus'), 'Humerus': ('Scapula', (.142, -.623, 1.143), (.147, -.572, 1.055), (1.08, 1.06), 'Forearm'),
    'Forearm': ('Humerus', (.145, -.435, .801), (.150, -.402, .740), (1.16, 1.16), 'Cannon'), 'Cannon': ('Forearm', (.148, -.448, .485), (.152, -.414, .449), (1.24, 1.24), 'Pastern'),
    'Pastern': ('Cannon', (.149, -.474, .192), (.153, -.438, .180), (1.26, 1.24), 'Hoof'), 'Hoof': ('Pastern', (.149, -.518, .088), (.153, -.478, .084), (1.26, 1.12), None),
    'Femur': ('Pelvis', (.129, .724, 1.26), (.128, .673, 1.172), (1.10, 1.06), 'Tibia'), 'Tibia': ('Femur', (.172, .586, .909), (.172, .548, .848), (1.12, 1.12), 'HindCannon'),
    'HindCannon': ('Tibia', (.156, .759, .541), (.157, .713, .505), (1.22, 1.22), 'HindPastern'), 'HindPastern': ('HindCannon', (.135, .734, .169), (.141, .690, .164), (1.25, 1.22), 'HindHoof'), 'HindHoof': ('HindPastern', (.130, .716, .089), (.137, .670, .084), (1.24, 1.12), None),
    'Tail': ('Pelvis', (0, .811, 1.421), (0, .770, 1.322), (1.0, 1.0), 'Tail1'), 'Tail1': ('Tail', (0, 1.019, 1.385), (0, .872, 1.190), (.85, .85), 'Tail2'), 'Tail2': ('Tail1', (0, 1.295, 1.363), (0, .902, .975), (.62, .62), 'Tail3'), 'Tail3': ('Tail2', (0, 1.638, 1.358), (0, .905, .745), (.5, .5), 'end')}
END = (None, (0, 1.99, 1.36), (0, .895, .52))                             # tip of the tail
AT = np.array([0, -.15, 0])                                                # moves the origin under the middle of the trunk, where the carts expect it
PAIRED = set(FORE + HIND + ['Ear'])
BONES = ['Root'] + [n + s for n in JOINTS for s in (('L', 'R') if n in PAIRED else ('',))]; IX = {b: i for i, b in enumerate(BONES)}


def _side(n, s): return n + (s if n in PAIRED else '')


def joint(b):
    """Where a bone of this horse turns (metres)."""
    if b == 'Root': return np.zeros(3)
    n = b if b in JOINTS else b[:-1]; p = np.array(JOINTS[n][2], float) + AT; return p * [-1, 1, 1] if b not in JOINTS and b[-1] == 'R' else p


PARENT = np.array([-1] + [IX[_side(JOINTS[n][0], s)] if JOINTS[n][0] else 0 for n in JOINTS for s in (('L', 'R') if n in PAIRED else ('',))])
REST = np.repeat(np.eye(4)[None], len(BONES), 0); REST[:, :3, 3] = [joint(b) for b in BONES]


# ---------------------------------------------------------------- body
def loop(m):
    """One round of Loop subdivision: positions and weights smoothed, UVs split along their edges."""
    E, inv = m.edges(); inv = inv.reshape(3, -1); n = len(m.V); opp = np.stack([m.F[:, 2], m.F[:, 0], m.F[:, 1]]); cnt = np.bincount(inv.ravel(), minlength=len(E)); rim = cnt == 1; X = np.concatenate([m.V, m.W], 1)
    s = np.zeros((len(E), X.shape[1])); np.add.at(s, inv.ravel(), X[opp.ravel()]); e = np.where(rim[:, None], (X[E[:, 0]] + X[E[:, 1]]) / 2, .375 * (X[E[:, 0]] + X[E[:, 1]]) + .125 * s)
    val = np.bincount(E.ravel(), minlength=n); nb = np.zeros_like(X); np.add.at(nb, E[:, 0], X[E[:, 1]]); np.add.at(nb, E[:, 1], X[E[:, 0]]); b = np.where(val > 3, 3 / (8 * np.maximum(val, 1)), 3 / 16)[:, None]; v = (1 - val[:, None] * b) * X + b * nb
    B = E[rim]; r = np.zeros(n, bool); r[B.ravel()] = True; q = np.zeros_like(X); np.add.at(q, B[:, 0], X[B[:, 1]]); np.add.at(q, B[:, 1], X[B[:, 0]]); v = np.where(r[:, None], .75 * X + .125 * q, v)
    o = m.subdivide(); Y = np.concatenate([v, e]); o.V, o.W = Y[:, :3], Y[:, 3:]; return o


def swap(W):
    """Weights for the other side of the body."""
    o = [IX[b[:-1] + dict(L='R', R='L')[b[-1]]] if b[:-1] in PAIRED else IX[b] for b in BONES]; return W[:, o]


def mirror(m): return Mesh(m.V * [-1, 1, 1], m.F[:, ::-1], m.UV[:, ::-1], None if m.W is None else swap(m.W), m.part)


def _frame(a, b):
    """Matrix whose columns are: along the bone, sideways, and square to both."""
    t = np.asarray(b, float) - a; l = np.linalg.norm(t); t = t / l; x = np.array([1., 0, 0]); x -= t * (x @ t); x /= np.linalg.norm(x); return np.stack([t, x, np.cross(t, x)], 1), l


def body():
    """The smoothed, reshaped body. Returns the left half (used for everything) and the whole."""
    d = np.load(NPZ); src = [str(b).replace('horse ', '') for b in d['bones']]; W = np.zeros((len(d['V']), len(BONES)))
    for i, b in enumerate(src):
        s = ''
        if b[:2] in ('L ', 'R '): s, b = b[0], SIDE[b[2:]]
        elif b.startswith('Ear'): b, s = 'Ear', b[-1]
        elif b.startswith('Xtra'): b = 'Jaw' if 'Mouth' in b else 'Head'
        W[:, IX[b + s]] += d['W'][:, i]
    m = Mesh(d['V'], d['F'], d['UV'], W, d['MI']).weld(); h = m.sub(m.V[m.F][..., 0].min(1) > -1e-4); h.V[np.abs(h.V[:, 0]) < 1e-4, 0] = 0
    mid = h.V[:, 0] == 0; h.W = np.where(mid[:, None], (h.W + swap(h.W)) / 2, h.W)
    w = join([h, mirror(h)]); part = np.repeat([0, 1], len(h.F)); w.part = part; w = loop(w.weld())
    for _ in range(3): w.W = .5 * w.W + .5 * (w.neighbours() @ w.W)                                        # softer joints
    w.W /= w.W.sum(1, keepdims=True); S = np.repeat(np.eye(4)[None], len(BONES), 0)
    for b in BONES[1:]:
        n = b if b in JOINTS else b[:-1]; s = b[-1] if n != b else ''; f = np.array([-1, 1, 1]) if s == 'R' else np.ones(3); _, a, a2, (gx, gy), nx = JOINTS[n]; a, a2 = np.array(a) * f, (np.array(a2) + AT) * f
        if nx: e = JOINTS.get(nx, END); A, l = _frame(a, np.array(e[1]) * f); B, l2 = _frame(a2, (np.array(e[2]) + AT) * f); k = l2 / l
        else: A = B = np.eye(3)[:, [2, 0, 1]]; k = K * (gx + gy) / 2 if n in ('Head', 'Jaw', 'Ear', 'Spine2') else a2[2] / a[2]
        S[IX[b], :3, :3] = B @ np.diag([k, gx * K, gy * K]) @ A.T; S[IX[b], :3, 3] = a2 - S[IX[b], :3, :3] @ a
    w.V = skin(w.V, w.W, S); w.V[np.abs(w.V[:, 0]) < 1e-6, 0] = 0
    w.V = sculpt(w); return w


def bump(P, c, r):
    """Soft blob 0..1 around a point."""
    q = np.sqrt((((P - c) / r) ** 2).sum(1)); return np.where(q < 1, (1 - q * q) ** 2, 0)


def sculpt(w):
    V = w.V.copy(); s = np.sign(V[:, 0]); A = np.abs(V * [1, 0, 0]) + V * [0, 1, 1]
    # hooves: flat soles, front wall at about 52 degrees, sides flaring a little to the ground
    for n in ('Hoof', 'HindHoof'):
        k = np.clip((w.W[:, IX[n + 'L']] + w.W[:, IX[n + 'R']]) * 1.5, 0, 1); c = np.array(JOINTS[n][2]) + AT; z0 = c[2]; z = V[:, 2]; t = np.clip((z0 - z) / z0, 0, 1) * k; dy = V[:, 1] - c[1]; low = np.clip((.020 - z) / .012, 0, 1) * k
        V[:, 0] = s * (c[0] + (A[:, 0] - c[0]) * (1 + .05 * t)); V[:, 1] = c[1] + dy * np.where(dy < 0, 1 - .20 * t, 1 - .02 * t); V[:, 2] = z * (1 - low)
    V[:, 2] = np.maximum(V[:, 2], 0); return V


# ---------------------------------------------------------------- landmarks and coat
def uv_point(h, u, v):
    """The place on the body that carries a texture coordinate."""
    a, b, c = h.UV[:, 0], h.UV[:, 1] - h.UV[:, 0], h.UV[:, 2] - h.UV[:, 0]; d = b[:, 0] * c[:, 1] - c[:, 0] * b[:, 1]; d = np.where(np.abs(d) < 1e-12, 1e-12, d); q = np.array([u, v]) - a
    p, r = (q[:, 0] * c[:, 1] - c[:, 0] * q[:, 1]) / d, (b[:, 0] * q[:, 1] - q[:, 0] * b[:, 1]) / d; i = np.where((p >= -1e-6) & (r >= -1e-6) & (p + r <= 1 + 1e-6))[0][0]; V = h.V[h.F[i]]; return V[0] * (1 - p[i] - r[i]) + V[1] * p[i] + V[2] * r[i]


EYE_UV, BIT_UV = (.133, .433), (.108, .333)
COATS = dict(                                                             # body, lower legs, mane and tail, muzzle, hooves, blaze width
    black=dict(body='#251c18', legs='#191514', hair='#1a1716', muzzle='#3c3029', hoof='#8c7c66', blaze=1.0),       # the horse in photograph 2706
    bay=dict(body='#5b3420', legs='#1f1917', hair='#191615', muzzle='#4a362b', hoof='#5b5146', blaze=.45),
    chestnut=dict(body='#6e3f24', legs='#653a22', hair='#7a5233', muzzle='#6b4a38', hoof='#8c7c66', blaze=.8),
    grey=dict(body='#a19d95', legs='#6d6a66', hair='#b3afa6', muzzle='#4f4a47', hoof='#6b6257', blaze=0))


class Coat:
    """Horse hair over the source's own light and shade (veins, folds, nostril, eye) and its muscle normal map."""
    def __init__(s, look, eye, bit, gain=1.1, seed=3):
        read = lambda k: np.asarray(Image.open(glob.glob(f'{TEX}/*{k}.tga')[0]).convert('RGB'), np.float32) / 255; s.col, s.nrm = read('color'), read('bump'); s.look = {k: hexc(v) if isinstance(v, str) else v for k, v in look.items()}; s.eye, s.bit, s.gain, s.seed = eye, bit, gain, seed
        from scipy import ndimage
        l = s.col.mean(2); s.lum = l[..., None]; s.soft = ndimage.gaussian_filter(l, 34)[..., None]; s.ax = np.array([0, bit[1] - eye[1], bit[2] - eye[2]]); s.ax /= np.linalg.norm(s.ax); s.fwd = np.array([0, s.ax[2], -s.ax[1]])
    def __call__(s, c):
        P, uv, N, k = c['P'], c['src'], c['N'], s.look; src = sample(s.col, uv); lum, soft = sample(s.lum, uv)[:, 0], sample(s.soft, uv)[:, 0]; z = P[:, 2]; q = (P - s.eye) @ s.ax; f = (P - s.eye) @ s.fwd; ishead = smooth(-P[:, 1], .98, 1.12)
        dark = smooth(src[:, 2] - src[:, 0], -.03, .02) * smooth(z, 1.12, 1.2)                                                               # the painted mane and dark skin are bluish, the coat is brown
        det = np.clip((lum + .02) / (soft * .75 + .055 + .02), .35, 2.0); det = 1 + (det - 1) * (.85 + .15 * ishead)
        leg = 1 - smooth(z + .03 * noise(P, .07, 2, s.seed), .34, .66); nose = smooth(q + .02 * noise(P, .05, 2, s.seed + 1), .20, .36) * ishead
        col = mix(np.repeat(k['body'][None], len(P), 0), k['legs'], leg); col = mix(col, k['muzzle'], .75 * nose); crest = smooth(z - (1.60 - .55 * np.clip(P[:, 1] + .86, 0, 1)), 0, .05) * dark * (P[:, 1] > -1.15); col = mix(col, k['hair'], np.clip(crest + dark * .85, 0, 1))
        slow = noise(P, .30, 3, s.seed + 2); fine = noise(P, (.004, .022, .006), 2, s.seed + 3); col = col * det[:, None] * (1 + .10 * slow + .07 * fine)[:, None]
        h = .00018 * fine; r = .60 + .05 * slow + .05 * fine - .05 * (det - 1) + .12 * leg + .08 * dark
        if k['blaze']:
            w = np.interp(q, [-.115, -.075, -.03, .06, .17, .25, .31, .36], [0, .024, .036, .024, .019, .026, .034, .030]) * k['blaze']; e = np.abs(P[:, 0]) + .007 * noise(P, (.006, .03, .03), 3, s.seed + 5) + .004 * noise(P, .03, 2, s.seed + 6); t = (1 - smooth(e, w - .004, w + .004)) * smooth(N @ s.fwd, .25, .5) * (q < .355) * (w > 0) * (P[:, 1] < s.eye[1] + .12); col = mix(col, hexc('#cfc6b8') * (1 + .07 * fine + .05 * slow)[:, None] * np.clip(det, .6, 1.15)[:, None], t)
        hoof = 1 - smooth(z - .006 * noise(P, .02, 2, s.seed + 7), .074, .084); ringed = noise(P * [0, 0, 1], .008, 2, s.seed + 8); col = mix(col, k['hoof'] * (1 + .10 * ringed + .12 * noise(P, (.006, .006, .06), 2, s.seed + 9))[:, None], hoof); r = r * (1 - hoof) + hoof * (.55 + .05 * ringed); h = h + .0004 * ringed * hoof
        mud = np.clip((1 - z / .55), 0, 1) ** 1.6 * (.55 + .7 * noise(P, .05, 4, s.seed + 10)) * .55 + .25 * np.clip(1 - z / .03, 0, 1); mud = np.clip(mud, 0, .8); col = mix(col, hexc('#6e604c'), mud); r = r + (.92 - r) * mud
        d = np.hypot((uv[:, 0] - EYE_UV[0]) / .0115, (uv[:, 1] - EYE_UV[1]) / .0070); eye = 1 - smooth(d, .75, 1.05); col = mix(col, src * .8 + [.012, .008, .006], eye); r = r + (.09 - r) * eye; s.last = eye; return np.clip(col, 0, 1), np.clip(r, .06, 1), h
    def normal(s, c):
        n = sample(s.nrm, c['src']) * 2 - 1; n[:, 2] = np.maximum(n[:, 2], .35); x = np.abs(c['P'][:, 0]); g = s.gain * smooth(x, .004, .030) * (1 - .6 * s.last); n[:, :2] *= g[:, None]; return n / n[:, 2:]


# ---------------------------------------------------------------- mane, tail, feather
def hair_picture(base, size=512, seed=4):
    """Four locks side by side: two dense, one loose, one short and fuzzy. Roots at the top. Returns colour with alpha, and shade/roughness."""
    k = 4; S = size * k; r = np.random.default_rng(seed); im = Image.new('L', (S, S), 0); hue = Image.new('L', (S, S), 128); d, h = ImageDraw.Draw(im), ImageDraw.Draw(hue); W = S / 4
    for col, (n, clump, lo, wave, wd) in enumerate(((330, .42, .62, .018, 2.1), (270, .30, .50, .030, 2.0), (120, .15, .40, .045, 1.8), (330, .0, .30, .020, 1.7))):
        for i in range(n):
            x0 = r.uniform(.05, .95); L = r.uniform(lo, .985) * (1 - .35 * abs(x0 - .5) * (col < 3)); t = np.linspace(0, 1, 26); ph, am = r.uniform(0, 6.3, 2), r.normal(0, wave, 2); x = x0 + (.5 + r.normal(0, .10) - x0) * clump * t ** 1.4 + am[0] * np.sin(3.1 * t + ph[0]) * t + am[1] * np.sin(6.5 * t + ph[1]) * t; x = np.clip(x, .03, .97); y = t * L * S; q = int(np.clip(128 + r.normal(0, 40), 40, 225)); w = wd * k * r.uniform(.7, 1.25)
            for a in range(25):
                ww = max(1, int(round(w * (1 - .75 * t[a] ** 3)))); c = [(col + x[a]) * W, y[a], (col + x[a + 1]) * W, y[a + 1]]; d.line(c, 255, ww); h.line(c, int(np.clip(q + 26 * t[a], 0, 255)), ww)
    down = lambda i: np.asarray(i, np.float32).reshape(size, k, size, k).mean((1, 3)); a = down(im) / 255; hv = np.asarray(hue, np.float32) * (np.asarray(im) > 0); v = hv.reshape(size, k, size, k).sum((1, 3)) / np.maximum((np.asarray(im) > 0).reshape(size, k, size, k).sum((1, 3)), 1); v = np.where(a > .02, v, 128); v = np.round(v / 6) * 6
    c = np.clip(hexc(base)[None, None] * (v / 128)[..., None] ** 1.1, 0, 1) * 255; o = np.clip((v / 128 - .62) * 1.35, .10, 1); return np.concatenate([c, np.clip(a * 1.35, 0, 1)[..., None] * 255], 2), np.stack([o, np.clip(.86 - .22 * o, 0, 1), 0 * o], 2) * 255


class Locks:
    """Strips of hair that carry the hair picture."""
    def __init__(s, f, body, seed=6): s.f, s.b, s.r, s.V, s.N, s.UV, s.F, s.W, s.C, s.n = f, body, np.random.default_rng(seed), [], [], [], [], [], [], 0
    def strip(s, P, side, N, w, col, W, shade=(.62, 1.0)):
        """P: centre line; side: across the strip; w: widths; col: which lock of the picture."""
        n = len(P); w = np.asarray(w)[:, None]; u = np.array([col / 4 + .004, col / 4 + .246]); u = u[::-1] if s.r.random() < .5 else u; t = np.linspace(1, 0, n); c = np.linspace(shade[0], shade[1], n) * s.r.uniform(.9, 1.08); X = np.stack([P - side * w / 2, P + side * w / 2], 1).reshape(-1, 3); i = np.arange(n - 1) * 2
        s.V.append(X); s.N.append(np.repeat(N, 2, 0)); s.UV.append(np.stack([np.tile(u, n), np.repeat(t, 2)], 1)); s.F.append(np.concatenate([np.stack([i, i + 1, i + 3], 1), np.stack([i, i + 3, i + 2], 1)]) + s.n); s.W.append(np.repeat(W, 2, 0) if np.ndim(W) == 2 else np.repeat(W[None], 2 * n, 0)); s.C.append(np.repeat(np.clip(c, 0, 1), 2)); s.n += 2 * n
    def fall(s, root, out, L, w, col, lift, lean=(0, 0, 0), n=6, stiff=.45, W=None, shade=(.62, 1.0)):
        """A lock that starts outwards and then hangs along the body."""
        P = [np.asarray(root, float)]; d = tack.unit(np.asarray(out, float)); lean = np.asarray(lean, float)
        for i in range(n):
            p = P[-1]; g = s.f.grad(p[None], .012)[0]; dn = np.array([0, 0, -1.]) + lean; dn = dn - g * min(0, dn @ g) * .9; d = tack.unit(d * stiff + tack.unit(dn) * (1 - stiff)); q = p + d * L / n; h = s.f.at(q[None])[0]; m = lift * min(1, (i + 1) / 2)
            if h < m: q = q + s.f.grad(q[None], .012)[0] * (m - h)
            P.append(q)
        P = np.array(P); T = tack.unit(np.gradient(P, axis=0)); G = s.f.grad(P, .02); S = tack.unit(np.cross(T, G)); t = np.linspace(0, 1, n + 1); s.strip(P, S, tack.unit(G + [0, 0, .25]), w * np.interp(t, [0, .16, .45, .8, 1], [.30, .92, 1.12, 1.0, .75]), col, borrow(P[:1], s.b.V, s.b.W, 6, .02)[0] if W is None else W, shade)
    def done(s): return dict(V=np.concatenate(s.V), N=np.concatenate(s.N), UV=np.concatenate(s.UV), F=np.concatenate(s.F), W=thin(np.concatenate(s.W)), C=np.concatenate(s.C))


def hair(body, f, side=1):
    """Mane (most of it on one side: +1 the horse's left), forelock, tail and feather."""
    l = Locks(f, body); r = l.r; Z, Y = np.array([0, 0, 1.]), np.array([0, 1., 0]); mid = np.abs(body.V[:, 0]) < .012
    top = lambda y: max(body.V[mid & (np.abs(body.V[:, 1] - y) < .03), 2]) if (mid & (np.abs(body.V[:, 1] - y) < .03)).any() else 1.8
    ys = np.linspace(-1.075, -.575, 25); zs = np.array([top(y) for y in ys]); zs = np.convolve(np.r_[zs[0], zs[0], zs, zs[-1], zs[-1]], np.ones(5) / 5, 'valid')
    for lay, (lift, L0, sd, st) in enumerate(((.006, .24, side, 1), (.012, .22, side, 1), (.020, .17, side, 2), (.006, .13, -side, 1), (.012, .11, -side, 2))):
        for i in range(0, len(ys), st):
            y, z = ys[i] + r.normal(0, .006), zs[i]; t = (y + 1.075) / .5; L = L0 * (1 - .35 * abs(t - .4) ** 1.5) * r.uniform(.82, 1.12); l.fall([sd * r.uniform(-.004, .010), y, z - .010], [sd * .85, -.05 + r.normal(0, .15), .62], L, r.uniform(.050, .066), int(r.integers(0, 2)) if lay < 2 else int(r.integers(0, 3)), lift + r.uniform(0, .005), (0, r.normal(.10, .16), 0), 6, .42, shade=(.55, .95) if lay % 3 == 0 else (.72, 1.08))
    for i in range(9): x = r.uniform(-.030, .030); l.fall([x, -1.150 + r.normal(0, .008), top(-1.15) - .008], [x * 6, -1, .55], r.uniform(.15, .22), r.uniform(.040, .055), int(r.integers(0, 3)), .008 + r.uniform(0, .008), (x * 5, -.35, 0), 6, .5)
    # tail: locks leave the dock and fall in a full, tapering switch
    d0, d1, d2 = (joint(b) for b in ('Tail', 'Tail1', 'Tail2')); tw = [np.eye(len(BONES))[IX[b]] for b in ('Tail', 'Tail1', 'Tail2', 'Tail3')]; zt = [1.33, 1.19, .975, .745]
    for i in range(46):
        a = i / 46; s0 = a ** .8 * .95; root = d0 + (d1 - d0) * min(1, s0 * 2) + (d2 - d1) * max(0, s0 * 2 - 1) * .8; ph = np.radians(r.uniform(-115, 115)); o = np.array([np.sin(ph), max(np.cos(ph), -.15), 0]); end = r.uniform(.36, .50); n = 8; z = np.linspace(root[2] + .015, end, n); t = (root[2] - z) / (root[2] - end); ax = np.array([np.interp(z, [.36, .75, .975, 1.19, 1.33], [d2[1] - .015, d2[1] + .012, d2[1] + .010, d1[1] + .012, d0[1] + .02]), 0 * z]).T
        full = np.interp(z, [.36, .55, .85, 1.10, 1.25, 1.34], [.028, .062, .072, .058, .044, .034]) * r.uniform(.55, 1.0); P = np.stack([o[0] * full, ax[:, 0] + o[1] * full, z], 1); P += np.array([r.normal(0, .010), r.normal(0, .006), 0]) * (t ** 2)[:, None]; T = tack.unit(np.gradient(P, axis=0)); G = np.repeat(tack.unit(o + [0, .15, .1])[None], n, 0); S = tack.unit(np.cross(T, G)); W = np.stack([np.interp(z, zt[::-1], np.eye(4)[::-1, k][...]) for k in range(4)], 1) @ np.array(tw)
        l.strip(P, S, G, r.uniform(.050, .075) * np.interp(t, [0, .06, .2, .7, 1], [.12, .6, 1, 1, .8]), int(r.integers(0, 3)), W, (.55, 1.0))
    # feather behind the fetlocks
    for n, m, z0 in (('Cannon', 'Pastern', .245), ('HindCannon', 'HindPastern', .235)):
        for sd in ('L', 'R'):
            c0, c1, c2 = joint(n + sd), joint(m + sd), joint(('Hoof' if n == 'Cannon' else 'HindHoof') + sd)
            for i in range(12):
                z = r.uniform(.125, z0 - .03); c = c1 + (c0 - c1) * (z - c1[2]) / (c0[2] - c1[2]) if z > c1[2] else c1 + (c2 - c1) * (c1[2] - z) / (c1[2] - c2[2]); ph = np.radians(r.uniform(-62, 62)); o = np.array([np.sin(ph), np.cos(ph), 0]); q = c + o * .01; k = np.arange(0, .09, .002); v = l.f.at(q + o * k[:, None]); p = q + o * k[(v > -.003).argmax()]; p = p - o * .004
                l.fall(p, o * .25 - Z, r.uniform(.045, .075), r.uniform(.022, .034), 3, .003, tuple(o * .06), 3, .5, None, (.75, .95))
    return l.done()


# ---------------------------------------------------------------- putting it together
PARTS = [('head', ('Head', 'Jaw'), 1.45), ('ear', ('Ear',), 1.2), ('neck', ('Neck', 'Neck1', 'Neck2'), 1.0), ('foreleg', ('Forearm', 'Cannon', 'Pastern', 'Hoof'), 1.15), ('hindleg', ('Tibia', 'HindCannon', 'HindPastern', 'HindHoof'), 1.1), ('tail', ('Tail', 'Tail1', 'Tail2', 'Tail3'), .5), ('trunk', ('Pelvis', 'Spine', 'Spine1', 'Spine2', 'Scapula', 'Humerus', 'Femur'), .95)]


def creased(m, angle=38):
    """Per-corner normals that keep edges sharper than `angle`, and the mesh split accordingly: vertex index, UV, faces, normals."""
    n = m.fnormals(); u = tack.unit(n); c = np.cos(np.radians(angle)); by = [[] for _ in m.V]
    for f, t in enumerate(m.F):
        for v in t: by[v].append(f)
    N = np.empty((len(m.F), 3, 3))
    for f, t in enumerate(m.F):
        for j, v in enumerate(t): g = np.array(by[v]); g = g[u[g] @ u[f] > c]; N[f, j] = n[g].sum(0)
    N = tack.unit(N); key = np.concatenate([m.F.reshape(-1, 1), np.round(m.UV.reshape(-1, 2) * 1e5), np.round(N.reshape(-1, 3) * 200)], 1).astype(np.int64); _, a, b = np.unique(key, axis=0, return_index=True, return_inverse=True); return m.F.reshape(-1)[a], m.UV.reshape(-1, 2)[a], b.reshape(-1, 3), N.reshape(-1, 3)[a]


def build(coat='black', harness=True):
    w = body(); N = w.normals(); half = w.sub(w.part == 0); Nh = N[half.src]; look = COATS[coat]; eye, bit = uv_point(half, *EYE_UV), uv_point(half, *BIT_UV); fab = Coat(look, eye, bit)
    t = tack.harness(w, IX, eye, bit) if harness else tack.Tack(w, IX); pieces = list(t.pieces); g = np.stack([sum(half.W[:, IX[b + s]] for b in names for s in (('L', 'R') if b in PAIRED else ('',))) for _, names, _ in PARTS], 1)[half.F].sum(1).argmax(1)
    for i, (nm, _, res) in enumerate(PARTS): m = half.sub(g == i); p = Piece(nm, m, fab, up=1, hem=0, res=res, N=Nh[m.src], turn=True, smooth=True); p.X = p.high.V.copy(); p.both = True; p.skin = True; pieces.append(p)
    return w, t, pieces, hair(w, t.f), look


def export(path, coat='black', clips=None, atlas=1024, quality=88, harness=True, debug=None):
    t0 = time.time(); w, t, pieces, locks, look = build(coat, harness); print(f'  body, harness and hair {time.time() - t0:.1f} s', flush=True); f = Field(t.f.lo, t.f.lo + (t.f.n - 1) * t.f.h, t.f.h); f.d = t.f.d.copy()
    for p in t.pieces:
        P, _ = Field.samples(p.X, p.low.F, .004); P = np.concatenate([P, P * tack.FLIP]) if p.both else P; _, near, dd, _, _ = f._band(P, P, .05); f.d[near] = np.minimum(f.d[near], dd - .002)
    groups = [('horse', [p for p in pieces if getattr(p, 'skin', 0)], atlas), ('harness', t.pieces, atlas // 2)]; g = GLB('st-johns horse pipeline'); g.skeleton(BONES, PARENT, REST); prims, seen = [], []
    for name, group, size in groups:
        if not group: continue
        col, nrm, orm, k = bake(group, f, size); print(f'  {name}: {len(group)} pieces at {k:.0f} px per metre, {time.time() - t0:.1f} s', flush=True); seen.append(np.concatenate([col, nrm, orm], 1)); V, NN, U, W, F, TT, n = [], [], [], [], [], [], 0
        for p in group:
            m = p.low
            if getattr(p, 'skin', 0):
                i, uv, fc, q = split(m, True); nn = p.Nl[i]; a, b = p.tan.reshape(-1, 6)[q, :3], p.tan.reshape(-1, 6)[q, 3:]; a = tack.unit(a - nn * (a * nn).sum(1, keepdims=True)); sg = np.where((np.cross(nn, a) * b).sum(1) < 0, -1.0, 1.0)
                for sd in (1, -1): TT.append(np.concatenate([a * [sd, 1, 1], (sg * sd)[:, None]], 1))
            else: i, uv, fc, nn = creased(m)
            for sd in ((1, -1) if p.both else (1,)): V.append(m.V[i] * [sd, 1, 1]); NN.append(nn * [sd, 1, 1]); U.append(uv); W.append(thin(m.W[i] if sd > 0 else swap(m.W[i]))); F.append((fc if sd > 0 else fc[:, ::-1]) + n); n += len(i)
        small = np.asarray(Image.fromarray(np.clip(orm + .5, 0, 255).astype(np.uint8)).resize((size // 2,) * 2, Image.BOX)); mt = g.material(name, g.image(jpg(col, quality)), g.image(jpg(nrm, quality)), g.image(jpg(small, 85))); prims.append(dict(V=np.concatenate(V), N=np.concatenate(NN), UV=np.concatenate(U), W=np.concatenate(W), F=np.concatenate(F), material=mt, T=np.concatenate(TT) if TT else None))
    if debug: [Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(debug.replace('.jpg', f'_{i}.jpg'), quality=90) for i, a in enumerate(seen)]
    pic, sh = hair_picture(look['hair']); hm = g.material('horse hair', g.image(png(pic), 'image/png', True), orm=g.image(jpg(sh, 80), clamp=True), alpha='MASK', cutoff=.42, double=True); h = locks; prims.append(dict(V=h['V'], N=h['N'], UV=h['UV'], W=h['W'], F=h['F'], C=np.stack([h['C']] * 3 + [np.ones(len(h['C']))], 1), material=hm))
    g.mesh('horse', prims); info = {}
    for nm, G, fps, x in clips or []: g.animation(nm, G, fps, x); info[nm] = x
    q = t.shaft if harness else np.array([.366, -.24, .975]); top = float(w.V[(np.abs(w.V[:, 1] + .43) < .05), 2].max()); ex = dict(animations=info, withers=round(top, 3), shaft_loops=[[round(float(s * q[0]), 3), round(float(q[2]), 3), round(float(-q[1]), 3)] for s in (1, -1)], coat=coat)
    size = g.save(path, ex); tri = sum(len(p['F']) for p in prims); print(f'  {path.split("/")[-1]}: {tri} triangles, {size / 1e6:.2f} MB, {time.time() - t0:.1f} s', flush=True); return size, tri


def motions(w):
    h = gait.Horse(BONES, PARENT, REST, w, IX); return [('walk', *gait.walk(h)), ('idle', *gait.stand(h))]


if __name__ == '__main__':
    NPZ, TEX = f'{WORK}/npz/Horse_Brown_01.npz', f'{WORK}/dl/rocketbox/avatars/Horse_Brown_01'; os.makedirs(OUT, exist_ok=True)
    for coat in sys.argv[3:] or ['black', 'bay']: print(coat, flush=True); export(f'{OUT}/horse{"" if coat == "black" else "_" + coat}.glb', coat, clips=motions(body()))
