"""Turn the harnessed horse and the dressed man of scripts/blender/horse.py and people.py into herds that can be drawn many at a time: one mesh in
three levels of detail, one sheet of pictures, and a table of bone matrices with the ways of moving that vehicles need. Trotting, sitting on a
cart and sitting at a wheel are made here.
Run with numpy, scipy and Pillow: python herd.py [horse] [carter]
"""
import io, json, os, struct, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, '..')]; sys.dont_write_bytecode = True
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation, Slerp
from pack import Pack

WEB = os.path.join(HERE, '../../../web/public/models'); OUT = f'{WEB}/vehicles'
# glTF has y up and faces z; a vehicle faces x with z to its right.
AXES = np.array([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 0, 1.0]]); UVS = 8
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
to_linear = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); to_srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 0) ** (1 / 2.4) - .055)
step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


class Glb:
    """A skinned model: its pieces, joints, pictures and clips."""
    def __init__(s, path):
        b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; s.j = json.loads(b[20:20 + n]); s.bin = b[28 + n:]; j = s.j; sk = j['skins'][0]; s.joints = sk['joints']; s.names = [j['nodes'][i]['name'] for i in s.joints]; s.ibm = s.read(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
        s.up = {c: i for i, q in enumerate(j['nodes']) for c in q.get('children', [])}; s.parts = [{k: s.read(a) for k, a in p['attributes'].items()} | dict(F=s.read(p['indices']).reshape(-1, 3).astype(int)) for m in j['meshes'] for p in m['primitives']]
        for p in s.parts:
            w = p['WEIGHTS_0'].astype(float); p['W'] = np.zeros((len(w), len(s.joints))); np.add.at(p['W'], (np.arange(len(w))[:, None], p['JOINTS_0'].astype(int)), w); p['W'] /= p['W'].sum(1, keepdims=True)
        s.rest = [(np.array(q.get('translation', [0, 0, 0]), float), np.array(q.get('rotation', [0, 0, 0, 1]), float), np.array(q.get('scale', [1, 1, 1]), float)) for q in j['nodes']]
    def read(s, i):
        a = s.j['accessors'][i]; v = s.j['bufferViews'][a['bufferView']]; t = np.dtype({5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1', 5122: '<i2', 5120: 'i1'}[a['componentType']]); c = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride') or c * t.itemsize
        q = np.lib.stride_tricks.as_strided(np.frombuffer(s.bin, t, offset=o, count=((a['count'] - 1) * st + c * t.itemsize) // t.itemsize), (a['count'], c), (st, t.itemsize)).copy(); return q / np.iinfo(t).max if a.get('normalized') else q
    def picture(s, i): v = s.j['bufferViews'][s.j['images'][i]['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(s.bin[o:o + v['byteLength']]))
    def locals(s, clip, times):
        """Turn, place and size of every node at each moment."""
        T, R, S = (np.repeat(np.array([r[k] for r in s.rest])[None], len(times), 0) for k in range(3)); a = next(q for q in s.j['animations'] if q['name'] == clip)
        for c in a['channels']:
            q = a['samplers'][c['sampler']]; t, v = s.read(q['input']).ravel().astype(float), s.read(q['output']).astype(float); n = c['target']['node']; x = np.clip(times, t[0], t[-1]); how = c['target']['path']
            if how == 'rotation': R[:, n] = Slerp(t, Rotation.from_quat(v))(x).as_quat() if len(t) > 1 else v[0]
            else: (T if how == 'translation' else S)[:, n] = np.stack([np.interp(x, t, v[:, k]) for k in range(3)], 1)
        return T, R, S
    def world(s, T, R, S):
        """Global matrices of every node, for each moment."""
        n = len(s.j['nodes']); G = np.zeros(T.shape[:1] + (n, 4, 4)); L = np.zeros_like(G); L[..., :3, :3] = Rotation.from_quat(R.reshape(-1, 4)).as_matrix().reshape(R.shape[:2] + (3, 3)) * S[:, :, None, :]; L[..., :3, 3] = T; L[..., 3, 3] = 1; done = set()
        def go(i):
            if i in done: return
            if i in s.up: go(s.up[i]); G[:, i] = G[:, s.up[i]] @ L[:, i]
            else: G[:, i] = L[:, i]
            done.add(i)
        for i in range(n): go(i)
        return G
    def seconds(s, clip): return max(s.j['accessors'][q['input']]['max'][0] for a in s.j['animations'] if a['name'] == clip for q in a['samplers'])
    def clip(s, clip, frames): return s.world(*s.locals(clip, np.linspace(0, s.seconds(clip), frames + 1)))


def thin(P, A, weights, F, goals):
    """Lighter versions of a mesh, as lists of triangles."""
    with tempfile.TemporaryDirectory() as d:
        with open(f'{d}/in', 'wb') as f: f.write(np.array([len(P), F.size, A.shape[1], len(goals)], '<i4').tobytes() + np.array(goals, '<i4').tobytes() + np.array(weights, '<f4').tobytes() + P.astype('<f4').tobytes() + A.astype('<f4').tobytes() + F.astype('<u4').tobytes())
        subprocess.run(['node', f'{HERE}/thin.mjs', f'{d}/in', f'{d}/out'], check=True); b = np.fromfile(f'{d}/out', '<u4'); out = []
    while len(b): n = b[0]; out.append(b[1:1 + n].reshape(-1, 3).astype(int)); b = b[1 + n:]
    return out


def covered(uv, F, px, grow=5):
    """The part of a picture that some triangles use."""
    im = Image.new('L', (px, px)); d = ImageDraw.Draw(im); q = np.asarray(uv) * px
    for t in F: d.polygon([tuple(q[i]) for i in t], fill=255)
    return np.asarray(im.filter(ImageFilter.MaxFilter(grow))) > 0


def sheet(name, layers, px):
    """Side by side: colour with a fourth value in the mask, slope with roughness, metal in the mask; read by loadSkins()."""
    n = len(layers); C, N, M = (np.zeros((px, px * n, 3)) for _ in range(3)); note = []
    for i, (label, color, alpha, normal, rough, metal, mean) in enumerate(layers): k = slice(i * px, (i + 1) * px); C[:, k] = color; N[:, k] = np.dstack([normal[..., :2], rough]); M[:, k] = np.dstack([alpha, metal, 0 * alpha]); note.append(dict(name=label, size=UVS, mean=[round(float(v), 4) for v in mean]))
    for k, a, q in (('color', C, 82), ('normal', N, 84), ('mask', M, 84)): Image.fromarray((a.clip(0, 1) * 255 + .5).astype('u1')).save(f'{OUT}/{name}-{k}.webp', quality=q, method=6)
    json.dump(dict(px=px, cols=n, skins=note), open(f'{OUT}/{name}.json', 'w')); return sum(os.path.getsize(f'{OUT}/{name}-{k}.webp') for k in ('color', 'normal', 'mask'))


def arr(im, px=None): im = im.convert('RGB') if im.mode != 'RGBA' else im; im = im.resize((px, px), Image.LANCZOS) if px and im.size[0] != px else im; return np.asarray(im, float) / 255


def write(name, title, parts, goals, clips, extra):
    """parts: [dict(P, N, uv, W, F, surf (layer, slot, open, wear), more)]; clips: {name: (matrices, seconds, metres a second)}, already in the axes of vehicles."""
    J = parts[0]['W'].shape[1]; spec = dict(name=name, title=title, parts=[name], bones=J + 1, hand=J, clips={}) | extra; rows, start = [], 0
    for k, (M, sec, v) in clips.items(): spec['clips'][k] = [start, len(M) - 1, round(sec, 3), v]; rows.append(M); start += len(M)
    M = np.concatenate(rows); one = np.tile(np.eye(4), (len(M), 1, 1, 1)); M = np.concatenate([M, one], 1); p = Pack(spec); say = []
    for d in (2, 1, 0):
        V, N, UV, S, F, W, n = [], [], [], [], [], [], 0
        for q, g in zip(parts, goals):
            f = q['F'] if g[d] >= len(q['F']) else thin(q['P'], np.concatenate([q['N'], q['uv'] * 2], 1), [.35] * 3 + [.8] * 2, q['F'], [g[d]])[0]
            if not len(f) or not g[d]: continue
            u, f = np.unique(f, return_inverse=True); V.append(q['P'][u]); N.append(q['N'][u]); UV.append(np.stack([q['uv'][u, 0], 1 - q['uv'][u, 1]], 1) * UVS); S.append(q['surf'][u]); W.append(np.concatenate([q['W'][u], np.zeros((len(u), 1))], 1) if q['W'].shape[1] == J else q['W'][u]); F.append(f.reshape(-1, 3) + n); n += len(u)
        if d and 'reins' in extra: V, N, UV, S, F, W = reins(V, N, UV, S, F, W, n, extra['reins'], J)
        V, N, UV, S, F, W = (np.concatenate(a) for a in (V, N, UV, S, F, W)); j = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, j, 1); w /= w.sum(1, keepdims=True); q = np.floor(w * 255 + .5).astype(int); q[:, 0] += 255 - q.sum(1); j = np.where(q > 0, j, 0)
        # Pack turns x forward, y left, z up into the axes of the file.
        back = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1); say.append(p.part(f'{name}.{d}', None, dict(JOINTS_0=p.acc(j.astype('u1'), 'VEC4', 34962), WEIGHTS_0=p.acc(q.astype('u1'), 'VEC4', 34962, norm=True)), (back(V), back(N), UV, S, F)))
    spec.pop('reins', None); p.table('moves', M[..., :3, :].astype('<f4').reshape(len(M), -1)); size = p.save(f'{OUT}/{name}.glb'); print(f'{name}: {say} {M.shape} {size / 1024:.0f} KB', {k: v[:2] for k, v in spec['clips'].items()})


def reins(V, N, UV, S, F, W, n, r, J):
    """Two lines from the saddle rings, gathered there and drawn out by the scene to whoever holds them."""
    for sd in (1, -1):
        k = 9; t = np.linspace(0, 1, k); o = np.array([r['at'][0], r['at'][1], -sd * r['at'][2]]); P = np.stack([o + (0, dy - .10 * 4 * a * (1 - a), sd * r['at'][2] * a * .55) for a in t for dy in (.011, -.011)]); V.append(P); N.append(np.tile([.35 * 1, .3, -sd * .9], (2 * k, 1))); UV.append(np.stack([np.repeat(t, 2) * .5 + r['uv'][0], np.tile([0, .02], k) + r['uv'][1]], 1) * UVS)
        S.append(np.tile([1, 19, 1, .2], (2 * k, 1))); w = np.zeros((2 * k, J + 1)); w[:, r['bone']] = 1 - np.repeat(t, 2); w[:, J] = np.repeat(t, 2); W.append(w); i = np.arange(k - 1) * 2; f = np.concatenate([np.stack([i, i + 1, i + 3], 1), np.stack([i, i + 3, i + 2], 1)]); F.append(np.concatenate([f, f[:, ::-1]]) + n); n += 2 * k
    return V, N, UV, S, F, W


def turned(p): return dict(P=p['POSITION'] @ AXES[:3, :3].T, N=unit(p['NORMAL'] @ AXES[:3, :3].T), uv=p['TEXCOORD_0'].astype(float), W=p['W'], F=p['F'])


# ---- horse ----
def trot(h, seconds=.74, stride=2.2, fps=36, drop=.055, bob=.030):
    """Two beats, legs in diagonal pairs, a moment off the ground between them. Built on the walk's own kinematics (scripts/blender/gait.py)."""
    import gait as g
    n = int(round(seconds * fps)); TAU = 2 * np.pi; B = .37; start = dict(HL=0.0, FR=.02, HR=.5, FL=.52); th = dict(F=g.keys([0, .12, .45, .75, 1], [6, -8, -24, -12, 30]), H=g.keys([0, .12, .45, .75, 1], [8, -7, -22, -10, 34])); foot = dict(F=('Hoof', 'Pastern'), H=('HindHoof', 'HindPastern')); reach = dict(F=(-.42, -.42 + stride * B), H=(-.40, -.40 + stride * B)); dt = 1e-3
    def stance(k, sd, u): y0, y1 = reach[k]; phi = 46 * max(0, (u - .72) / .28) ** 1.7; t = float(th[k](u)); c, f = h.fetlock(foot[k][0] + sd, foot[k][1] + sd, h.toe[foot[k][0] + sd] + [y0 + (y1 - y0) * u, 0], phi, t); return f, t, phi
    def trunk(t):
        up = -bob * np.cos(2 * TAU * (t - .20)); yaw = -2.0 * np.cos(TAU * t); T = {'Pelvis': g.turn(1.0 * np.cos(2 * TAU * (t - .1)), -1.6 * np.cos(TAU * (t - .3)), yaw)}
        for b in ('Spine', 'Spine1', 'Spine2'): T[b] = g.turn(0, .8 * np.cos(TAU * (t - .3)), -.8 * yaw)
        nod = .8 * np.cos(2 * TAU * t); T['Neck'] = g.turn(-5 + nod, 0, -.3 * yaw); T['Neck1'] = g.turn(-3 + nod, 0, 0); T['Neck2'] = g.turn(-1, 0, 0); T['Head'] = g.turn(5 - nod, 0, 0); T['EarL'], T['EarR'] = g.turn(4), g.turn(4)
        for i, b in enumerate(('Tail', 'Tail1', 'Tail2', 'Tail3')): T[b] = g.turn(3 * np.sin(2 * TAU * t - .8 * i) - (9 if i == 0 else 3), 3.0 * np.sin(TAU * t - .7 * i))
        return T, np.array([0, 0, -drop + up])
    def leg(G, k, sd, u): f, t, p = stance(k, sd, u); x = h.J[foot[k][0] + sd][0] * .9; return (h.fore(G, sd, -10 * np.cos(np.pi * u), f, t, p, foot_x=x) if k == 'F' else h.hind(G, sd, f, t, p, foot_x=x)), f
    out = []
    for i in range(n + 1):
        t = i / n; G = h.frame(*trunk(t))
        for (k, sd), t0 in start.items():
            q = (t - t0) % 1.0
            if q < B: leg(G, k, sd, q / B); continue
            r = (q - B) / (1 - B); ends = []
            for u, e in ((1.0, -1), (0.0, 1)): tt = t0 + u * B; a, f = leg(h.frame(*trunk(tt)), k, sd, u); a2, f2 = leg(h.frame(*trunk(tt + e * dt)), k, sd, u + e * dt / B); ends.append((a, f, (f2 - f) / (e * dt) * (1 - B), {m: (a2[m] - a[m]) / (e * dt) * (1 - B) for m in a}))
            (a0, f0, v0, d0), (a1, f1, v1, d1) = ends; P = g.hermite(r, f0, f1, v0 * [.8, .6], v1 * [.8, 1]); e = r * r * (3 - 2 * r); r0, r1 = (a0['theta'] - a0['can'], a0['phi'] - a0['theta']), (a1['theta'] - a1['can'], a1['phi'] - a1['theta'])
            lift, bend, flex = (.15, 34, 12) if k == 'F' else (.13, 38, 18); P[1] += lift * g.hump(r, .45, 1.4); rel = (r0[0] + (r1[0] - r0[0]) * e + bend * g.hump(r, .38, 1.2), r0[1] + (r1[1] - r0[1]) * e + flex * g.hump(r, .42, 1.2)); x = h.J[foot[k][0] + sd][0] * .9
            if k == 'F': h.fore(G, sd, 10 * np.cos(np.pi * r), P, hum=g.hermite(r, a0['hum'], a1['hum'], d0['hum'] * .5, d1['hum'] * .5) + 9 * g.hump(r, .5, 1), rel=rel, foot_x=x)
            else: h.hind(G, sd, P, rel=rel, foot_x=x)
        out.append(G)
    return np.array(out), seconds, round(stride / seconds, 3)


def horse():
    bay, black = Glb(f'{WEB}/animals/horse_bay.glb'), Glb(f'{WEB}/animals/horse.glb'); px = 1024; parts = [turned(p) for p in bay.parts]; use = [covered(p['uv'] % 1.0001, p['F'], px) for p in parts]; lum = lambda a: a @ [.2126, .7152, .0722]
    # Two coats of one horse tell which parts are body, which are dark legs and mane, and which are white.
    a, b = to_linear(arr(bay.picture(0), px)), to_linear(arr(black.picture(0), px)); white = step(lum(b), .07, .17); red = (a[..., 0] + .004) / (b[..., 0] + .004); points = (1 - step(red, 1.35, 2.3)) * (1 - white); body = (1 - white) * (1 - points); base = lum(a); fine = np.ones((px, px))
    for w in (body, points, white): k = (w > .6) & use[0]; m = base[k].mean(); fine = np.where(w > .5, base / m, fine)
    arm, slope = arr(bay.picture(2), px), arr(bay.picture(1), px); layers = [('coat', to_srgb(np.dstack([(fine * .4).clip(0, 1), points, white])), arm[..., 0], slope, arm[..., 1], arm[..., 2] * 0, (.4, .4, .4))]
    c, n, r = arr(bay.picture(3), px), arr(bay.picture(4), px), arr(bay.picture(5), px); layers.append(('harness', c, r[..., 0], n, r[..., 1], r[..., 2], to_linear(c)[use[1]].mean(0)))
    c, r = arr(bay.picture(6), px), arr(bay.picture(7), px); solid = c[..., 3] > .5; layers.append(('hair', c[..., :3], c[..., 3], np.full((px, px, 3), (.5, .5, 1.0)), r[..., 1], 0 * r[..., 2], to_linear(c[..., :3])[solid & use[2]].mean(0)))
    size = sheet('horse', layers, px)
    for i, (p, slot) in enumerate(zip(parts, (4, 0, 5))): p['surf'] = np.tile([i, slot, 1.0, .2], (len(p['P']), 1))
    # Bone matrices from the clips in the file, and a trot from the same joints.
    skin = lambda G: AXES @ (G[:, bay.joints] @ bay.ibm) @ AXES.T; clips = dict(stand=(skin(bay.clip('idle', 100)), bay.seconds('idle'), 0), walk=(skin(bay.clip('walk', 30)), bay.seconds('walk'), bay.j['asset']['extras']['animations']['walk']['speed']))
    import gait; from types import SimpleNamespace
    # The kinematics are written with z up, facing -y.
    C = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.0]]); rest = C.T @ np.linalg.inv(bay.ibm) @ C; ix = {n: i for i, n in enumerate(bay.names)}; parent = [bay.joints.index(bay.up[j]) if bay.up.get(j) in bay.joints else -1 for j in bay.joints]; q = bay.parts[0]
    h = gait.Horse(bay.names, parent, rest, SimpleNamespace(W=q['W'], V=q['POSITION'] @ C[:3, :3]), ix); G, sec, v = trot(h); clips['trot'] = (AXES @ (C @ G @ np.linalg.inv(rest) @ C.T) @ AXES.T, sec, v); print('trot: reach missed by', round(h.miss, 3))
    hv = parts[1]['P']; loop = bay.j['asset']['extras']['shaft_loops'][0]; ring = hv[(hv[:, 1] > 1.30) & (abs(hv[:, 0] - loop[2]) < .16) & (hv[:, 2] < -.04)]; at = [float(ring[:, 0].mean()), float(ring[:, 1].max()) - .02, float(-ring[:, 2].mean())]
    leather = parts[1]['uv'][(hv[:, 1] > 1.0) & (hv[:, 1] < 1.2)].mean(0); write('horse', 'Horse', parts, [(800, 2600, 8000), (260, 1500, 5200), (220, 760, 2400)], clips, dict(rein=[round(x, 3) for x in at], reins=dict(at=at, bone=ix['Spine2'], uv=[float(leather[0]) * .3, 1 - float(leather[1])]), loop=[round(loop[2], 3), round(loop[1], 3), round(loop[0], 3)], size=[2.25, .84, 1.88], tail=-.78, tip=1.47)); print('rein ring', at, 'sheet', size // 1024, 'KB')


# ---- carter, driver ----
KEEP = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [f'{s}_{b}' for s in 'LR' for b in ('Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe0')]


def garments(p):
    """Which vertices are jacket, trousers and cap, told apart by where each separate piece of cloth is worn."""
    P, F = p['POSITION'], p['F']; _, w = np.unique(np.round(P * 2000).astype(int), axis=0, return_inverse=True); w = w.ravel(); f = w[F]; n = w.max() + 1
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    _, lab = connected_components(coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (n, n)), False); lab = lab[w]; out = np.zeros(len(P), int)
    for i in np.unique(lab):
        m = lab == i; a, b = P[m].min(0), P[m].max(0)
        if b[0] - a[0] > .9: out[m] = 1
        elif a[1] < .3 and b[1] > .8: out[m] = 2
        elif a[1] > 1.6 and b[1] - a[1] > .02: out[m] = 3
    return out


def carter():
    """The labourer of about 1890, standing, walking, sitting on a cart with the reins, and sitting at a wheel. His place when he sits is the seat under him."""
    g = Glb(f'{WEB}/people/labourer_1890.glb'); px = 1024; names = [n.replace('Bip01_', '') for n in g.names]; keep = [names.index(k) for k in KEEP]; node = {n: j for n, j in zip(names, g.joints)}; up = {j: g.up.get(j) for j in g.joints}
    idle = g.clip('idle', 90); first = idle[0]; skin = lambda G: G[:, g.joints] @ g.ibm
    def under(j): out = [j]; [out.extend(under(c)) for c in g.j['nodes'][j].get('children', [])]; return out
    def turn(G, bone, R): j = node[bone]; o = G[j, :3, 3].copy(); T = np.eye(4); T[:3, :3] = R; T[:3, 3] = o - R @ o; k = under(j); G[k] = T @ G[k]
    # Fingers half closed, as round a rein; they and the face go stiff so, and follow hand and head.
    first = first.copy(); at = lambda b: first[node[b], :3, 3]
    for s, m in (('L', -1), ('R', 1)):
        axis = unit(at(f'{s}_Finger1') - at(f'{s}_Finger4')) * np.radians(m * 32)
        for i in '1234': [turn(first, f'{s}_Finger{i}{j}', Rotation.from_rotvec(axis * k).as_matrix()) for j, k in (('', 1), ('1', 1.3), ('2', .8))]
    S0 = skin(first[None])[0]; to = []
    for i, j in enumerate(g.joints):
        k = j
        while g.joints.index(k) not in keep: k = up[k]
        to.append(keep.index(g.joints.index(k)))
    D = np.stack([np.eye(4) if i in keep else np.linalg.inv(S0[keep[to[i]]]) @ S0[i] for i in range(len(names))]); parts = []
    for p in g.parts:
        M = np.einsum('vj,jab->vab', p['W'], D); p['POSITION'] = np.einsum('vab,vb->va', M[:, :3, :3], p['POSITION']) + M[:, :3, 3]; p['NORMAL'] = unit(np.einsum('vab,vb->va', M[:, :3, :3], p['NORMAL'])); W = np.zeros((len(p['W']), len(keep)))
        for i, t in enumerate(to): W[:, t] += p['W'][:, i]
        p['W'] = W; parts.append(turned(p))
    # Pictures: garments that may be dyed are brought to one middling grey.
    c, n, r = arr(g.picture(0), px), arr(g.picture(1), px), arr(g.picture(2), px); lin = to_linear(c); cut = garments(g.parts[0]); grey = np.array([.2126, .7152, .0722])
    for q in (1, 2, 3): f = parts[0]['F'][(cut[parts[0]['F']] == q).all(1)]; m = covered(parts[0]['uv'], f, px); lin[m] *= .18 / (lin[m] @ grey).mean()
    layers = [('clothes', to_srgb(lin), r[..., 0], n, r[..., 1], 0 * r[..., 2], (.18, .18, .18))]; c, n, r = arr(g.picture(3), px), arr(g.picture(4), px), arr(g.picture(5), px); layers.append(('head', c, r[..., 0], n, r[..., 1], 0 * r[..., 2], (.2, .2, .2))); size = sheet('carter', layers, px)
    parts[0]['surf'] = np.stack([0 * cut, cut, 0 * cut + 1.0, 0 * cut + .2], 1); shade = g.parts[1].get('COLOR_0'); k = len(parts[1]['P']); parts[1]['surf'] = np.stack([np.ones(k), np.zeros(k), np.ones(k) if shade is None else np.asarray(shade, float)[:, :3].mean(1), np.zeros(k)], 1)

    def aim(G, bone, child, way): a = unit(G[node[child], :3, 3] - G[node[bone], :3, 3]); b = unit(np.array(way, float)); v = np.cross(a, b); turn(G, bone, Rotation.from_rotvec(unit(v) * np.arctan2(np.linalg.norm(v), a @ b)).as_matrix())
    def sat(n, lean, thigh, calf, arm, fore, sway):
        out = []
        for i in range(n + 1):
            G = idle[int(round(i / n * 90))].copy(); t = 2 * np.pi * i / n; turn(G, 'Spine', Rotation.from_euler('xyz', [lean + .6 * np.sin(t), sway * np.sin(t), .5 * sway * np.cos(t)], degrees=True).as_matrix()); turn(G, 'Neck', Rotation.from_euler('xyz', [-lean * .8, 0, 0], degrees=True).as_matrix())
            for s, m in (('L', 1), ('R', -1)):
                f = np.array([m, 1, 1]); aim(G, f'{s}_Thigh', f'{s}_Calf', f * thigh); aim(G, f'{s}_Calf', f'{s}_Foot', f * calf); aim(G, f'{s}_UpperArm', f'{s}_Forearm', f * arm); aim(G, f'{s}_Forearm', f'{s}_Hand', f * fore + (0, .015 * np.sin(t + m), 0))
            G[:, :3, 3] += np.array([0, .115, 0]) - G[node['Pelvis'], :3, 3]; out.append(G)
        return np.array(out)
    B = np.linalg.inv(np.array([g.ibm[i] for i in keep])); fit = lambda G: AXES @ (G[:, [g.joints[i] for i in keep]] @ np.linalg.inv(B)) @ AXES.T
    sit, wheel = sat(48, 9, (.20, -.16, 1), (.02, -1, .10), (.20, -.86, .42), (-.24, -.02, 1), 1.5), sat(24, -8, (.13, .12, 1), (.02, -.72, .62), (.22, -.62, .62), (-.12, .34, 1), .6); hold = lambda G: [round(float(v), 3) for v in (AXES[:3, :3] @ (G[0, node['L_Hand'], :3, 3] + G[0, node['R_Hand'], :3, 3]) / 2)]
    walk = g.clip('walk', 32); clips = dict(stand=(fit(idle), g.seconds('idle'), 0), walk=(fit(walk), g.seconds('walk'), g.j['asset']['extras']['animations']['walk']['speed']), sit=(fit(sit), 6.0, 0), wheel=(fit(wheel), 5.0, 0))
    write('carter', 'Carter', parts, [(520, 2200, 7200), (130, 420, 1500)], clips, dict(hold=dict(sit=hold(sit), wheel=hold(wheel), stand=hold(idle), walk=hold(walk)), size=[.6, .6, 1.7], tail=-.3, tip=.3)); print('sheet', size // 1024, 'KB', hold(sit), hold(wheel))


if __name__ == '__main__':
    for n in sys.argv[1:] or ['horse', 'carter']: globals()[n]()
