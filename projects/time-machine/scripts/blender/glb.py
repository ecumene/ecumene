"""Small GLB writer for skinned characters: no compression, 8-bit skin weights, 16-bit rotations, JPEG textures.

Input is Z up, facing -Y. Output is glTF: Y up, facing +Z.
"""
import json, struct, io
import numpy as np
from rig import m2q

C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)          # (x, y, z) -> (x, z, -y)


def jpg(a, q=88, sub=0):
    from PIL import Image
    b = io.BytesIO(); Image.fromarray(np.clip(np.asarray(a) + 0.5, 0, 255).astype(np.uint8)).save(b, 'JPEG', quality=q, subsampling=sub, optimize=True); return b.getvalue()


def png(a):
    from PIL import Image
    b = io.BytesIO(); Image.fromarray(np.clip(np.asarray(a) + 0.5, 0, 255).astype(np.uint8)).save(b, 'PNG', optimize=True); return b.getvalue()


class GLB:
    def __init__(self, generator='st-johns people pipeline'):
        self.j = dict(asset=dict(version='2.0', generator=generator), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497), dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)], skins=[], animations=[])
        self.bin = bytearray()

    def view(self, data, target=None):
        while len(self.bin) % 4: self.bin.append(0)
        v = dict(buffer=0, byteOffset=len(self.bin), byteLength=len(data))
        if target: v['target'] = target
        self.bin += data; self.j['bufferViews'].append(v); return len(self.j['bufferViews']) - 1

    def acc(self, a, typ, target=None, norm=False, minmax=False):
        a = np.ascontiguousarray(a); ct = {np.dtype('float32'): 5126, np.dtype('uint32'): 5125, np.dtype('uint16'): 5123, np.dtype('int16'): 5122, np.dtype('uint8'): 5121, np.dtype('int8'): 5120}[a.dtype]
        d = dict(bufferView=self.view(a.tobytes(), target), componentType=ct, count=len(a), type=typ)
        if norm: d['normalized'] = True
        if minmax: b = a.reshape(len(a), -1); d['min'] = [float(x) for x in b.min(0)]; d['max'] = [float(x) for x in b.max(0)]
        self.j['accessors'].append(d); return len(self.j['accessors']) - 1

    def image(self, data, mime='image/jpeg', clamp=False):
        self.j['images'].append(dict(bufferView=self.view(data), mimeType=mime)); self.j['textures'].append(dict(sampler=int(clamp), source=len(self.j['images']) - 1)); return len(self.j['textures']) - 1

    def material(self, name, color=None, normal=None, orm=None, rough=1.0, metal=0.0, alpha=None, cutoff=0.5, double=False, factor=(1, 1, 1, 1), nscale=1.0, occ=1.0, ext=None):
        p = dict(baseColorFactor=[float(x) for x in factor], roughnessFactor=float(rough), metallicFactor=float(metal))
        if color is not None: p['baseColorTexture'] = dict(index=color)
        m = dict(name=name, pbrMetallicRoughness=p, doubleSided=bool(double))
        if orm is not None: p['metallicRoughnessTexture'] = dict(index=orm); m['occlusionTexture'] = dict(index=orm, strength=float(occ))
        if normal is not None: m['normalTexture'] = dict(index=normal, scale=float(nscale))
        if alpha: m['alphaMode'] = alpha
        if alpha == 'MASK': m['alphaCutoff'] = cutoff
        if ext: m['extensions'] = ext; self.j.setdefault('extensionsUsed', []); self.j['extensionsUsed'] = sorted(set(self.j['extensionsUsed']) | set(ext))
        self.j['materials'].append(m); return len(self.j['materials']) - 1

    def skeleton(self, bones, parent, rest, root='Armature', scale=1.0):
        """rest: global bone matrices, metres, Z up. Returns the joint list. scale is written on the root node."""
        G = np.repeat(np.eye(4)[None], len(bones), 0); G[:, :3, :3] = C @ rest[:, :3, :3] @ C.T; G[:, :3, 3] = rest[:, :3, 3] @ C.T
        self.G = G; self.parent = parent; self.base = len(self.j['nodes']); inv = np.linalg.inv(G); L = np.where(parent[:, None, None] >= 0, inv[np.maximum(parent, 0)] @ G, G)
        for i, b in enumerate(bones):
            q = m2q(L[i, :3, :3]); n = dict(name=b.replace(' ', '_'), translation=[round(float(x), 6) for x in L[i, :3, 3]], rotation=[round(float(x), 6) for x in (q[1], q[2], q[3], q[0])])
            ch = [self.base + int(k) for k in np.where(parent == i)[0]]
            if ch: n['children'] = ch
            self.j['nodes'].append(n)
        self.j['nodes'].append(dict(name=root, children=[self.base + int(k) for k in np.where(parent < 0)[0]], **({} if scale == 1 else dict(scale=[float(scale)] * 3)))); self.root = len(self.j['nodes']) - 1
        self.j['scenes'][0]['nodes'].append(self.root)
        self.j['skins'].append(dict(joints=[self.base + i for i in range(len(bones))], inverseBindMatrices=self.acc(inv.transpose(0, 2, 1).astype(np.float32), 'MAT4'), skeleton=self.base + int(np.where(parent < 0)[0][0])))

    def mesh(self, name, prims, extras=None):
        """prims: list of dicts with V, N, UV (per vertex), W (n, nb), F and material; optional C (colours) and T (tangents with sign)."""
        out = []
        for p in prims:
            V = (p['V'] @ C.T).astype(np.float32); N = p['N'] @ C.T; N = (N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)).astype(np.float32)
            at = dict(POSITION=self.acc(V, 'VEC3', 34962, minmax=True), NORMAL=self.acc(N, 'VEC3', 34962))
            uv = np.stack([p['UV'][:, 0], 1 - p['UV'][:, 1]], 1)
            at['TEXCOORD_0'] = self.acc((np.clip(uv, 0, 1) * 65535 + 0.5).astype(np.uint16), 'VEC2', 34962, norm=True) if uv.min() >= -1e-3 and uv.max() <= 1.001 else self.acc(uv.astype(np.float32), 'VEC2', 34962)
            if p.get('T') is not None: at['TANGENT'] = self.acc(np.concatenate([p['T'][:, :3] @ C.T, p['T'][:, 3:]], 1).astype(np.float32), 'VEC4', 34962)
            if p.get('C') is not None: at['COLOR_0'] = self.acc((np.clip(p['C'], 0, 1) * 255 + 0.5).astype(np.uint8), 'VEC4', 34962, norm=True)
            if p.get('W') is not None:
                j = np.argsort(-p['W'], 1)[:, :4]; w = np.take_along_axis(p['W'], j, 1); w /= np.maximum(w.sum(1, keepdims=True), 1e-9); wi = np.floor(w * 255 + 0.5).astype(int); wi[:, 0] += 255 - wi.sum(1); j = np.where(wi > 0, j, 0)
                at['JOINTS_0'] = self.acc(j.astype(np.uint8), 'VEC4', 34962); at['WEIGHTS_0'] = self.acc(wi.astype(np.uint8), 'VEC4', 34962, norm=True)
            F = p['F'].astype(np.uint16 if len(V) < 65535 else np.uint32).ravel()
            out.append(dict(attributes=at, indices=self.acc(F, 'SCALAR', 34963), material=p['material']))
        self.j['meshes'].append(dict(name=name, primitives=out)); n = dict(name=name, mesh=len(self.j['meshes']) - 1)
        if self.j['skins'] and prims[0].get('W') is not None: n['skin'] = 0
        if extras: n['extras'] = extras
        self.j['nodes'].append(n); self.j['nodes'][self.root]['children'].append(len(self.j['nodes']) - 1); return len(self.j['nodes']) - 1

    def animation(self, name, G, fps, extras=None, tol=2e-4, ttol=1e-4, lazy=(), every=3):
        """G: (frames, bones, 4, 4) global bone matrices, Z up. Channels that never move are stored as one key; bones in `lazy` get every third key."""
        n = len(G); H = np.zeros_like(G); H[..., 3, 3] = 1; H[..., :3, :3] = C @ G[..., :3, :3] @ C.T; H[..., :3, 3] = G[..., :3, 3] @ C.T
        par = self.parent; L = np.where(par[None, :, None, None] >= 0, np.linalg.inv(H[:, np.maximum(par, 0)]) @ H, H); Q = m2q(L[..., :3, :3]); T = L[..., :3, 3]
        for k in range(1, n): f = (Q[k] * Q[k - 1]).sum(-1) < 0; Q[k][f] *= -1
        t = self.acc((np.arange(n) / fps).astype(np.float32)[:, None], 'SCALAR', minmax=True); t1 = self.acc(np.zeros((1, 1), np.float32), 'SCALAR', minmax=True); ch, sm = [], []; few = np.unique(np.r_[np.arange(0, n, every), n - 1]); t3 = self.acc((few / fps).astype(np.float32)[:, None], 'SCALAR', minmax=True) if len(lazy) else None; lazy = set(lazy)
        rest = np.array([self.j['nodes'][self.base + i]['translation'] for i in range(len(par))])
        for i in range(len(par)):
            q = Q[:, i][:, [1, 2, 3, 0]]; still = np.abs(q - q[0]).max() < tol; tk = t3 if i in lazy else t; q = q[:1] if still else q[few] if i in lazy else q
            sm.append(dict(input=t1 if still else tk, output=self.acc(np.round(q * 32767).astype(np.int16), 'VEC4', norm=True), interpolation='LINEAR')); ch.append(dict(sampler=len(sm) - 1, target=dict(node=self.base + i, path='rotation')))
            p = T[:, i]
            if np.abs(p - rest[i]).max() > ttol:
                still = np.abs(p - p[0]).max() < ttol; p = p[:1] if still else p[few] if i in lazy else p
                sm.append(dict(input=t1 if still else tk, output=self.acc(p.astype(np.float32), 'VEC3'), interpolation='LINEAR')); ch.append(dict(sampler=len(sm) - 1, target=dict(node=self.base + i, path='translation')))
        a = dict(name=name, channels=ch, samplers=sm)
        if extras: a['extras'] = extras
        self.j['animations'].append(a)

    def save(self, path, extras=None):
        j = {k: v for k, v in self.j.items() if v != []}
        if extras: j['asset']['extras'] = extras
        while len(self.bin) % 4: self.bin.append(0)
        j['buffers'] = [dict(byteLength=len(self.bin))]; s = json.dumps(j, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(s) + 8 + len(self.bin))); f.write(struct.pack('<II', len(s), 0x4E4F534A) + s); f.write(struct.pack('<II', len(self.bin), 0x004E4942) + bytes(self.bin))
        return 28 + len(s) + len(self.bin)


def split(mesh, corners=False):
    """Turn per-corner UVs into per-vertex UVs by duplicating vertices on seams. Returns V-index map, UV, F (and the corner each new vertex came from)."""
    key = np.concatenate([mesh.F.reshape(-1, 1), np.round(mesh.UV.reshape(-1, 2) * 1e5)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    r = mesh.F.reshape(-1)[first], mesh.UV.reshape(-1, 2)[first], inv.reshape(-1, 3); return (*r, first) if corners else r
