"""Pictures of wild plants for the yards: one sheet of eight squares, each a plant seen from the side on nothing.

  Blender --background --factory-startup --python-exit-code 1 --python scripts/blender/yards/plants.py -- DIR
  python scripts/blender/yards/sheet.py DIR web/public/models/yards/plants.webp      (needs Pillow and numpy)

Everything is modelled here blade by blade, so there is nothing to license. A colour slide of Wickford Street of about 1952 shows what
grew on this hill: long tawny grass, dark scrub, and a sycamore or two by the houses. The colours are the plant's own, darkened only
where other leaves hide the sky; the sun is left to the scene.
"""
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

PX = 1024
V = Vector


class Mesh:
    """Points, faces and a colour for every point."""

    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def strip(self, line, wide, side, low, high):
        """A blade along points, with a half width and a sideways direction, coloured from its foot to its tip."""
        k, n = len(self.v), len(line) - 1
        for i, (p, w) in enumerate(zip(line, wide)):
            t = i / n
            for s in (-1, 1):
                self.v.append(p + side * (w * s))
                self.c.append([a + (b - a) * t for a, b in zip(low, high)])
        self.f += [(k + 2 * i, k + 2 * i + 1, k + 2 * i + 3, k + 2 * i + 2) for i in range(n)]

    def rod(self, a, b, ra, rb, colour, n=5):
        d = (b - a).normalized()
        x = d.orthogonal().normalized()
        y = d.cross(x)
        k = len(self.v)
        for i in range(n):
            q = x * math.cos(i / n * math.tau) + y * math.sin(i / n * math.tau)
            self.v += [a + q * ra, b + q * rb]
            self.c += [colour, colour]
        self.f += [(k + 2 * i, k + 2 * ((i + 1) % n), k + 2 * ((i + 1) % n) + 1, k + 2 * i + 1) for i in range(n)]

    def leaf(self, foot, tip, across, outline, colour, rib):
        """A leaf folded a little along its rib. `outline` gives half widths at places along it, both as fractions of its length."""
        L = (tip - foot).length
        d, up = (tip - foot) / L, (tip - foot).cross(across).normalized()
        k, n = len(self.v), len(outline)
        for t, w in outline:
            m = foot + d * (t * L) - up * (0.12 * L * t * t)
            self.v += [m + across * (w * L) + up * (0.25 * w * L), m, m - across * (w * L) + up * (0.25 * w * L)]
            self.c += [colour, [c * rib for c in colour], colour]
        for i in range(n - 1):
            a = k + 3 * i
            self.f += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]


def mixed(r, a, b, spread=0.25):
    t, k = r.random(), 1 + (r.random() - 0.5) * 2 * spread
    return [(p + (q - p) * t) * k for p, q in zip(a, b)]


STRAW, GOLD, GREEN, DARK, WOOD = (0.36, 0.27, 0.13), (0.24, 0.14, 0.05), (0.085, 0.12, 0.03), (0.03, 0.052, 0.016), (0.075, 0.06, 0.047)


def grass(m, r, blades, tall, dry, spread, heads):
    """A tussock: stiff in the middle, falling over at the edge, last year's blades lying round its foot."""
    for i in range(blades):
        a, d = r.random() * math.tau, spread * r.random() ** 0.62
        low = i % 4 == 0
        foot = V((math.cos(a) * d, math.sin(a) * d * 0.5, 0))
        h = tall * ((0.08 + 0.2 * r.random()) if low else (0.32 + 0.68 * r.random() ** 0.8) * (1 - 0.35 * d / spread))
        way = a + (r.random() - 0.5) * 1.3
        way = V((math.cos(way), math.sin(way) * 0.6, 0))
        bend, droop = h * (1.2 + r.random() if low else (0.1 + 0.8 * r.random() ** 2) * (0.35 + d / spread)), 0.3 * r.random() ** 2
        line = [foot + way * (bend * t * t) + V((0, 0, h * (t - droop * t ** 3))) for t in (0, 0.2, 0.4, 0.6, 0.8, 1)]
        w = 0.0009 + 0.0013 * r.random()
        q = r.random() * math.pi
        c = mixed(r, STRAW, GOLD, 0.35) if r.random() < (0.9 if low else dry) else mixed(r, GREEN, DARK, 0.35)
        m.strip(line, [w, w, w * 0.95, w * 0.85, w * 0.6, 0.0003], V((math.cos(q), 0.6 * math.sin(q), 0)), [v * 0.42 for v in c], [v * 1.12 for v in c])
    for _ in range(heads):
        a, d = r.random() * math.tau, spread * 0.8 * math.sqrt(r.random())
        foot, way = V((math.cos(a) * d, math.sin(a) * d * 0.5, 0)), V((math.cos(a), math.sin(a) * 0.5, 0))
        h, bend, full = tall * (0.9 + 0.42 * r.random()), 0.04 + 0.16 * r.random(), r.random()
        point = lambda t: foot + way * (bend * t ** 2.4) + V((0, 0, h * t))
        c = mixed(r, STRAW, GOLD)
        for i in range(6):
            m.rod(point(i / 6), point((i + 1) / 6), 0.0009, 0.0007, c, 3)
        # The seeds hang in a loose, thin plume.
        for i in range(26 + int(20 * full)):
            t = 0.8 + 0.2 * r.random()
            p, q = point(t), r.random() * math.tau
            e = p + V((math.cos(q), math.sin(q), 1.1 + r.random())).normalized() * ((0.012 + 0.032 * full) * (1.03 - t) / 0.2 + 0.004)
            m.rod(p, e, 0.0004, 0.0004, c, 3)
            m.leaf(p + (e - p) * 0.8, e + (e - p).normalized() * 0.005, V((1, 0, 0)), [(0, 0.05), (0.5, 0.16), (1, 0.03)], mixed(r, STRAW, GOLD, 0.35), 1)


LANCE = [(0, 0.02), (0.18, 0.1), (0.42, 0.13), (0.7, 0.09), (0.9, 0.035), (1, 0.003)]
NARROW = [(0, 0.02), (0.25, 0.07), (0.5, 0.075), (0.8, 0.04), (1, 0.003)]
HEART = [(0, 0.03), (0.08, 0.27), (0.25, 0.37), (0.48, 0.33), (0.72, 0.19), (0.9, 0.06), (1, 0.004)]
MAPLE = [(0, 0.03), (0.06, 0.24), (0.16, 0.44), (0.26, 0.3), (0.42, 0.52), (0.5, 0.36), (0.62, 0.22), (0.78, 0.17), (0.92, 0.07), (1, 0.004)]


def put_leaf(m, r, at, out, size, outline, colour, hang=0.35):
    """One leaf on its stalk, turned any way but mostly broad side out."""
    d = (out + V((0, 0, -hang * r.random()))).normalized()
    across = d.cross(V((0.25 * (r.random() - 0.5), -1, 0.5 * (r.random() - 0.35)))).normalized()
    foot, k = at + d * (size * 0.25), 0.72 + 0.5 * r.random()
    m.rod(at, foot, 0.0011, 0.0009, [c * 0.8 for c in colour], 3)
    m.leaf(foot, foot + d * size, across, outline, [c * k for c in colour], 1.35)


def weeds(m, r):
    """Stems with narrow leaves all the way up, some of them gone to seed: fireweed, goldenrod, dock."""
    for i in range(21):
        a, d = r.random() * math.tau, 0.24 * math.sqrt(r.random())
        foot, h, lean = V((math.cos(a) * d, math.sin(a) * d * 0.6, 0)), 0.34 + 0.52 * r.random(), V((math.cos(a), math.sin(a) * 0.5, 0)) * (0.06 + 0.2 * r.random())
        point = lambda t: foot + lean * (t * t) + V((0, 0, h * t))
        dock, c = i % 6 == 0, mixed(r, (0.075, 0.105, 0.035), (0.05, 0.075, 0.026))
        stem = (0.12, 0.05, 0.03) if dock else mixed(r, (0.09, 0.08, 0.04), (0.1, 0.058, 0.04))
        for k in range(8):
            m.rod(point(k / 8), point((k + 1) / 8), 0.0026 - 0.0002 * k, 0.0024 - 0.0002 * k, stem, 5)
        n = 9 if dock else 38
        for k in range(n):
            t = 0.05 + 0.78 * k / n
            q = k * 2.4 + r.random()
            size = (0.19 if dock else 0.085) * (1 - 0.5 * t) * (0.7 + 0.5 * r.random())
            # The lowest leaves wither first.
            put_leaf(m, r, point(t), V((math.cos(q), math.sin(q), 0.35)), size, LANCE if dock else NARROW, mixed(r, (0.19, 0.13, 0.05), (0.1, 0.06, 0.03)) if t < 0.1 + 0.3 * r.random() else c, 0.7)
        plume, reach = i % 3 != 1, 0.02 + 0.02 * r.random()
        for k in range(150 if plume else 24):
            t = 0.78 + 0.22 * r.random()
            q, tone = r.random() * math.tau, mixed(r, (0.13, 0.052, 0.03), (0.085, 0.04, 0.026)) if dock else mixed(r, (0.21, 0.165, 0.075), (0.13, 0.1, 0.05))
            p = point(t)
            e = p + V((math.cos(q), math.sin(q), 0.7)) * (reach * (1.04 - t) / 0.26 * r.random() ** 0.5)
            m.leaf(e, e + V((math.cos(q) * 0.004, 0, 0.007)), V((1, 0, 0)), [(0, 0.12), (0.5, 0.36), (1, 0.05)], tone, 1)


def spray(m, r, size, side_twigs, leaves, leaf, outline, colours, bare=False):
    """A branch end grown in one plane, its leaves turned to the light. A bare one shows its last thin twigs."""
    bark, top = mixed(r, WOOD, (0.1, 0.08, 0.06), 0.1), 3 if bare else 2

    def twig(foot, way, L, thick, deep):
        n = 5
        pts = [foot]
        for i in range(n):
            way = (way + V((r.random() - 0.5, 0.7 * (r.random() - 0.5), r.random() - 0.35)) * 0.22).normalized()
            pts.append(pts[-1] + way * (L / n))
        for i in range(n):
            m.rod(pts[i], pts[i + 1], thick * (1 - 0.13 * i), thick * (1 - 0.13 * (i + 1)), bark, 5)
        at = lambda t: pts[min(n - 1, int(t * n))].lerp(pts[min(n - 1, int(t * n)) + 1], t * n - min(n - 1, int(t * n)))
        if deep:
            count = side_twigs if deep == top else max(3, side_twigs // 2)
            for i in range(count):
                t = 0.14 + 0.8 * (i + r.random() * 0.8) / count
                q = (1 if i % 2 else -1) * (0.45 + 0.65 * r.random())
                w = V((way.x * math.cos(q) - way.z * math.sin(q), 0.5 * (r.random() - 0.5), way.x * math.sin(q) + way.z * math.cos(q)))
                twig(at(t), w.normalized(), L * (0.62 - 0.36 * t) * (0.75 + 0.5 * r.random()), thick * 0.55, deep - 1)
        if not bare:
            for i in range(leaves):
                t = 0.25 + 0.75 * (i + r.random()) / leaves
                q = (1 if i % 2 else -1) * (0.5 + 0.8 * r.random())
                out = V((way.x * math.cos(q) - way.z * math.sin(q), 0.9 * (r.random() - 0.6), way.x * math.sin(q) + way.z * math.cos(q)))
                put_leaf(m, r, at(min(1, t)), out, leaf * (0.65 + 0.5 * r.random()), outline, mixed(r, *colours), 0.6)

    twig(V((0, 0, 0.01)), V((0.04, 0, 1)), size, 0.007 if size > 0.7 else 0.005, top)


LEAFY, GREY = ((0.035, 0.068, 0.018), (0.075, 0.125, 0.035)), ((0.05, 0.085, 0.03), (0.085, 0.125, 0.045))
SHEET = [  # name, metres across, seed, how it grows
    ("straw", 1.0, 3, lambda m, r: grass(m, r, 1300, 0.62, 0.84, 0.25, 40)),
    ("grass", 0.8, 5, lambda m, r: grass(m, r, 1300, 0.46, 0.34, 0.22, 14)),
    ("weeds", 1.0, 7, weeds),
    ("scrub", 1.0, 11, lambda m, r: [grass(m, r, 520, 0.42, 0.7, 0.32, 7), weeds(m, r), spray(m, r, 0.7, 7, 6, 0.055, HEART, GREY)]),
    ("sycamore", 1.1, 13, lambda m, r: spray(m, r, 0.86, 7, 7, 0.125, MAPLE, LEAFY)),
    ("lilac", 0.8, 17, lambda m, r: spray(m, r, 0.62, 8, 7, 0.075, HEART, GREY)),
    ("twigs", 1.1, 13, lambda m, r: spray(m, r, 0.92, 9, 0, 0, HEART, LEAFY, True)),
    ("brush", 0.8, 19, lambda m, r: [spray(m, r, 0.66, 10, 0, 0, HEART, LEAFY, True), spray(m, r, 0.55, 9, 0, 0, HEART, LEAFY, True)]),
]


def material():
    """The colour of each point, darker where the sky is hidden."""
    mat = bpy.data.materials.new("plant")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    col, ao, mul, curve, glow, out = (t.nodes.new(f"ShaderNode{n}") for n in ("VertexColor", "AmbientOcclusion", "VectorMath", "MapRange", "Emission", "OutputMaterial"))
    col.layer_name, ao.samples, ao.inputs["Distance"].default_value = "Col", 8, 0.12
    curve.inputs["To Min"].default_value, curve.inputs["From Max"].default_value = 0.38, 0.85
    mul.operation = "SCALE"
    t.links.new(col.outputs["Color"], mul.inputs[0])
    t.links.new(ao.outputs["AO"], curve.inputs["Value"])
    t.links.new(curve.outputs["Result"], mul.inputs["Scale"])
    t.links.new(mul.outputs["Vector"], glow.inputs["Color"])
    t.links.new(glow.outputs["Emission"], out.inputs["Surface"])
    return mat


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    for o in list(scene.objects):
        bpy.data.objects.remove(o)
    scene.render.engine, scene.cycles.samples, scene.cycles.use_denoising = "CYCLES", 48, False
    scene.render.film_transparent, scene.render.resolution_x, scene.render.resolution_y = True, PX, PX
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode = "PNG", "RGBA"
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    scene.collection.objects.link(cam)
    scene.camera, mat = cam, material()
    for name, across, seed, grow in SHEET:
        m = Mesh()
        grow(m, random.Random(seed))
        data = bpy.data.meshes.new(name)
        data.from_pydata(m.v, [], m.f)
        data.color_attributes.new("Col", "FLOAT_COLOR", "POINT").data.foreach_set("color", [v for c in m.c for v in (*c, 1)])
        data.materials.append(mat)
        o = bpy.data.objects.new(name, data)
        scene.collection.objects.link(o)
        # Seen from the front and a little from above; the foot stands on the lower edge.
        cam.data.ortho_scale = across
        tilt = math.radians(6)
        cam.location = (0, -5 * math.cos(tilt), across / 2 - 0.004 + 5 * math.sin(tilt))
        cam.rotation_euler = (math.pi / 2 - tilt, 0, 0)
        scene.render.filepath = str(folder / f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print(f"{name}: {len(m.f)} faces")
        bpy.data.objects.remove(o)


main(Path(sys.argv[sys.argv.index("--") + 1]))
