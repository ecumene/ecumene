"""Blender (headless): turn Rocketbox FBX files into plain .npz files that the tailor can read.

  Blender --background --factory-startup --python extract_rocketbox.py -- avatar <avatar_dir> <out.npz>
  Blender --background --factory-startup --python extract_rocketbox.py -- clips  <anim_dir>   <out_dir> [name ...]

Avatar file: vertices, triangles, UVs, weights and bones, in metres, Z up, facing -Y, in the A-pose the model is bound in.
Clip file: every bone's rotation and position relative to its parent, per frame (30 fps).
Avatars and clips share one skeleton (3ds Max Biped), so a clip can be copied to any avatar bone by bone.
"""
import bpy, sys, os, glob
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]

def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.fbx_import(filepath=path)
    return [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]

def M(m): return np.array(m, dtype=np.float64)

def avatar(d, out):
    name = os.path.basename(d.rstrip('/'))
    arm = load(os.path.join(d, name + '.fbx'))
    bones = [b.name for b in arm.data.bones]
    parent = np.array([bones.index(b.parent.name) if b.parent else -1 for b in arm.data.bones])
    W = M(arm.matrix_world)
    # the armature is scaled 0.01 (cm to m): keep rotations pure and put the scale in the translations
    rest = np.stack([W @ M(b.matrix_local) for b in arm.data.bones])
    s = np.linalg.norm(rest[:, :3, 0], axis=1)
    rest[:, :3, :3] /= s[:, None, None]
    V, F, UV, MI, WG, mats = [], [], [], [], [], []
    base = 0
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        me = o.data; mw = M(o.matrix_world)
        co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        V.append(co @ mw[:3, :3].T + mw[:3, 3])
        me.calc_loop_triangles()
        tl = np.array([t.loops[:] for t in me.loop_triangles]); tv = np.array([t.vertices[:] for t in me.loop_triangles])
        uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        F.append(tv + base); UV.append(uv[tl]); base += len(co)
        MI.append(np.array([t.material_index for t in me.loop_triangles]) + len(mats))
        mats += [m.name for m in me.materials]
        gi = [bones.index(g.name) if g.name in bones else -1 for g in o.vertex_groups]
        w = np.zeros((len(co), len(bones)))
        for v in me.vertices:
            for g in v.groups:
                if gi[g.group] >= 0: w[v.index, gi[g.group]] += g.weight
        WG.append(w / np.maximum(w.sum(1, keepdims=True), 1e-9))
    np.savez_compressed(out, V=np.concatenate(V), F=np.concatenate(F), UV=np.concatenate(UV), MI=np.concatenate(MI),
                        W=np.concatenate(WG).astype(np.float32), bones=np.array(bones), parent=parent, rest=rest, mats=np.array(mats))
    print('AVATAR', name, sum(map(len, V)), 'verts', sum(map(len, F)), 'tris', mats, 'height', round(float(np.concatenate(V)[:, 2].max()), 3))

def clips(d, outdir, names):
    os.makedirs(outdir, exist_ok=True)
    for f in sorted(glob.glob(os.path.join(d, '*.fbx'))):
        n = os.path.basename(f)[:-4]
        if names and n not in names: continue
        arm = load(f)
        act = arm.animation_data.action; a, b = [int(round(x)) for x in act.frame_range]
        pbs = [p for p in arm.pose.bones if not p.name.endswith('Nub')]
        W = M(arm.matrix_world); sc = np.linalg.norm(W[:3, 0])
        Q = np.zeros((b - a + 1, len(pbs), 4)); T = np.zeros((b - a + 1, len(pbs), 3))
        for i, fr in enumerate(range(a, b + 1)):
            bpy.context.scene.frame_set(fr)
            for j, p in enumerate(pbs):
                m = p.parent.matrix.inverted() @ p.matrix if p.parent else arm.matrix_world @ p.matrix
                q = m.to_quaternion(); Q[i, j] = (q.w, q.x, q.y, q.z)
                T[i, j] = np.array(m.to_translation()) * (sc if p.parent else 1.0)
        for i in range(1, len(Q)):                       # keep quaternions on one side so they interpolate cleanly
            flip = (Q[i] * Q[i - 1]).sum(-1) < 0; Q[i][flip] *= -1
        np.savez_compressed(os.path.join(outdir, n + '.npz'), Q=Q.astype(np.float32), T=T.astype(np.float32),
                            bones=np.array([p.name for p in pbs]), fps=bpy.context.scene.render.fps)
        print('CLIP', n, Q.shape)

if args[0] == 'avatar': avatar(args[1], args[2])
else: clips(args[1], args[2], args[3:])
