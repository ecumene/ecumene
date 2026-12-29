"""Write a vehicle to a GLB: one node for each part and level of detail (`body.2` close by, `body.0` far off), and its measurements as extras.

Positions are 16-bit in half millimetres, texture coordinates 16-bit in 1/2048 metre, and `_SURF` holds surface, paint slot, openness and wear.
"""
import json, struct
import numpy as np

STEP, UVSTEP = .0005, 1 / 2048


class Pack:
    def __init__(s, spec): s.spec, s.j, s.bin = spec, dict(asset=dict(version='2.0', generator='st-johns vehicles'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[]), bytearray()

    def acc(s, a, typ, target=None, norm=False, minmax=False):
        a = np.ascontiguousarray(a); s.bin += b'\0' * (-len(s.bin) % 4); v = dict(buffer=0, byteOffset=len(s.bin), byteLength=a.nbytes); w = a.itemsize * (a.shape[1] if a.ndim > 1 else 1)
        if target: v['target'] = target
        if target == 34962: v['byteStride'] = w
        s.bin += a.tobytes(); s.j['bufferViews'].append(v); n = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)[typ]; d = dict(bufferView=len(s.j['bufferViews']) - 1, componentType={'f4': 5126, 'u4': 5125, 'u2': 5123, 'i2': 5122, 'u1': 5121, 'i1': 5120}[a.dtype.str[1:]], count=len(a), type=typ)
        if norm: d['normalized'] = True
        if minmax: d['min'], d['max'] = a[:, :n].min(0).tolist(), a[:, :n].max(0).tolist()
        s.j['accessors'].append(d); return len(s.j['accessors']) - 1

    def part(s, name, build, extra=None, done=None):
        """Add a part. Points are stored as x forward, y up, z to the right."""
        V, N, UV, S, F = done or weld(*build.arrays()); turn = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1); pad = lambda a: np.concatenate([a, np.zeros((len(a), 1), a.dtype)], 1); assert np.abs(V).max() < 32767 * STEP and np.abs(UV).max() < 32767 * UVSTEP, (name, np.abs(V).max(), np.abs(UV).max())
        at = dict(POSITION=s.acc(pad(np.round(turn(V) / STEP).astype('<i2')), 'VEC3', 34962, minmax=True), NORMAL=s.acc(pad(np.round(turn(N) * 127).astype('i1')), 'VEC3', 34962, norm=True), TEXCOORD_0=s.acc(np.round(UV / UVSTEP).astype('<i2'), 'VEC2', 34962), _SURF=s.acc(np.round(S * [1, 1, 255, 255]).clip(0, 255).astype('u1'), 'VEC4', 34962)); at |= extra or {}
        s.j['meshes'].append(dict(name=name, primitives=[dict(attributes=at, indices=s.acc(F.ravel().astype('<u2' if len(V) < 65535 else '<u4'), 'SCALAR', 34963))])); s.j['nodes'].append(dict(name=name, mesh=len(s.j['meshes']) - 1, scale=[STEP] * 3)); s.j['scenes'][0]['nodes'].append(len(s.j['nodes']) - 1); return len(F), len(V)

    def skinned(s, name, build, W):
        """A part moved by bones: four of them to a corner, in 255ths."""
        V, N, UV, S, F = build.arrays(); j = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, j, 1); w = w / w.sum(1, keepdims=True); q = np.floor(w * 255 + .5).astype(int); q[:, 0] += 255 - q.sum(1); j = np.where(q > 0, j, 0); V, N, UV, S, F, j, q = weld(V, N, UV, S, F, j, q)
        return s.part(name, None, dict(JOINTS_0=s.acc(j.astype('u1'), 'VEC4', 34962), WEIGHTS_0=s.acc(q.astype('u1'), 'VEC4', 34962, norm=True)), (V, N, UV, S, F))

    def table(s, name, rows):
        """Plain numbers that go with the model, reached through the scene's extras."""
        s.spec[name] = [s.acc(np.asarray(rows, '<f4').ravel(), 'SCALAR'), *rows.shape]

    def save(s, path):
        s.j['scenes'][0]['extras'] = s.spec; s.bin += b'\0' * (-len(s.bin) % 4); s.j['buffers'] = [dict(byteLength=len(s.bin))]; t = json.dumps(s.j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
        with open(path, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(t) + len(s.bin)) + struct.pack('<II', len(t), 0x4E4F534A) + t + struct.pack('<II', len(s.bin), 0x004E4942) + bytes(s.bin))
        return 28 + len(t) + len(s.bin)


def weld(V, N, UV, S, F, *more):
    """Join corners that are the same in every respect and drop the unused ones."""
    key = np.concatenate([np.round(V / STEP), np.round(N * 127), np.round(UV / UVSTEP), S[:, :2], np.round(S[:, 2:] * 60), *(np.asarray(m) for m in more)], 1).astype(int); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); F = inv.reshape(-1)[F]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    used, F = np.unique(F, return_inverse=True); i = first[used]; return (V[i], N[i], UV[i], S[i], F.reshape(-1, 3), *(m[i] for m in more))
