"""The first electric streetcars of St. John's, from 1900: one short car on a four-wheeled truck.

After the car in photograph 2753 (Rawlins' Cross; Memorial University): closed ends with three windows, a round dash with a lamp on it, a raised
deck along the roof, one trolley pole.
"""
import math
import numpy as np
from kit import *
from wheels import *

B, P, W = 2.76, 4.02, 1.03          # half the body, half the car at the dash, half its width
FLOOR, SILL, HEAD, EAVE = .84, 1.60, 2.46, 2.78
WIRE = 5.7                          # height of the trolley wire above the rail


def nose(n, z=0.0, grow=0.0):
    """Outline of the end platform on the plan, from its left corner round to its right one."""
    p = np.array([(B, W), (3.18, W - .01), (3.52, W - .07), (3.80, W - .26), (3.96, .46), (P, 0), (3.96, -.46), (3.80, -W + .26), (3.52, -W + .07), (3.18, -W + .01), (B, -W)]); q = spline(p, n); c = np.array([3.0, 0]); return c + (q - c) * (1 + grow)


def arched(x0, x1, z0, z1, n=5, r=.10):
    """A window opening with rounded upper corners."""
    a = np.linspace(0, math.pi / 2, n); return [(x0, z0), (x1, z0)] + [(x1 - r + r * math.cos(t), z1 - r + r * math.sin(t)) for t in a] + [(x0 + r - r * math.sin(t), z1 - r + r * math.cos(t)) for t in a]


BAYS = [(-B + .16 + i * .905, -B + .16 + i * .905 + .765) for i in range(6)]


def body(d):
    b = Build(d, 81); g = dict(skin='gloss', slot='main', wear=.25); t = dict(skin='gloss', slot='second', wear=.3); m = 21 if d == 2 else 11 if d else 7
    holes = [arched(x0, x1, SILL, HEAD, 4 if d == 2 else 2) for x0, x1 in BAYS] if d else [[(BAYS[0][0], SILL), (BAYS[-1][1], SILL), (BAYS[-1][1], HEAD), (BAYS[0][0], HEAD)]]
    for s in (1, -1):
        b.slab([(-B, FLOOR), (B, FLOOR), (B, EAVE), (-B, EAVE)], (0, s * (W - .01) + .02, 0), X, Z, .04, holes=holes, crease=50, **g)
        if d == 0: [b.timber((x, s * (W - .01), SILL), (x, s * (W - .01), HEAD), .14, .04, Y, c=0, **g) for x in np.linspace(-B + .1, B - .1, 7)]
        if d:
            for z, h, k in ((SILL - .035, .050, t), (EAVE - .10, .045, t), (FLOOR + .30, .030, t), (FLOOR + .015, .06, g)): b.timber((-B, s * (W + .014), z), (B, s * (W + .014), z), .030, h, c=.005, **k)
            b.sheet([[(x, s * (W + .012 - .05 * math.sin(math.pi * q)), FLOOR + .29 * q) for q in np.linspace(0, 1, 5 if d == 2 else 3)] for x in (-B, B)], flip=s > 0, **g)
            for x in np.linspace(-B + .08, B - .08, 7): b.timber((x, s * (W + .010), FLOOR + .32), (x, s * (W + .010), SILL - .06), .045, .012, Y, c=.003, **t) if d == 2 else None
        for x0, x1 in BAYS if d == 2 else (): b.timber((x0, s * (W - .03), SILL + .012), (x1, s * (W - .03), SILL + .012), .03, .025, c=0, skin='wood', slot='varnish'); b.timber((x0, s * (W - .035), (SILL + HEAD) / 2 + .10), (x1, s * (W - .035), (SILL + HEAD) / 2 + .10), .022, .035, c=0, skin='wood', slot='varnish')
    b.timber((-P + .10, 0, FLOOR - .04), (P - .10, 0, FLOOR - .04), 1.86, .07, c=0, skin='wood', slot='dark', wear=.5); b.timber((-B, 0, FLOOR + .002), (B, 0, FLOOR + .002), 2.0, .02, c=0, skin='wood', slot='raw', wear=.8)
    for e in (1, -1):
        turn = lambda q: np.stack([q[:, 0] * e, q[:, 1] * e], 1)
        # Bulkhead with its door, dash, corner posts, window rail and head rail round the platform.
        b.slab([(-W + .02, FLOOR), (W - .02, FLOOR), (W - .02, EAVE + .10), (-W + .02, EAVE + .10)], (e * (B - .02) - .015, 0, 0), Y, Z, .03, holes=[[(-.36, FLOOR + .02), (.36, FLOOR + .02), (.36, 2.60), (-.36, 2.60)], *([arched(y0, y1, SILL, HEAD, 3) for y0, y1 in ((-.88, -.48), (.48, .88))] if d == 2 else [])], skin='wood', slot='varnish', wear=.2) if d else None
        q = turn(nose(m)); lo = int(m * .13); r = q[lo:m - lo] if d else q
        b.sheet([[(x, y, z) for z in np.linspace(FLOOR - .20, SILL - .04, 3)] for x, y in r], thick=.022, flip=False, **g)
        for z, h, k in ((SILL - .02, .060, t), (EAVE - .11, .16, g), (FLOOR + .30, .022, t)): b.sweep([(x * 1.002, y * 1.006, z) for x, y in (q if z > 2 else r)], rect(.045 if z > 1.4 else .02, h, .006 if d == 2 else 0), Z, **k) if d or z > 1 else None
        for f in ((.13, .30, .415, .585, .70, .87) if d else (.30, .70)): x, y = turn(nose(41))[int(round(f * 40))]; b.timber((x, y, SILL - .04), (x, y, EAVE - .12), .075, .05, up=v3(-y * .3, x, 0), c=.006, **g)
        if d:
            [b.timber((e * (B + .02), s * (W - .03), FLOOR - .2), (e * (B + .02), s * (W - .03), EAVE - .1), .07, .07, X, c=.008, **g) for s in (1, -1)]
            for s in (1, -1): b.timber((e * (B + .10), s * (W - .10), .46), (e * (B + .66), s * (W - .16), .46), .24, .035, c=.004, skin='wood', slot='raw', wear=.8); [b.rod([(e * x, s * (W - .02), .47), (e * x, s * (W - .05), FLOOR - .06)], .014, 6, skin='iron', slot='raw') for x in (B + .12, B + .62)]; b.rod([(e * (B + .06), s * (W + .025), 1.05), (e * (B + .06), s * (W + .055), 1.12), (e * (B + .06), s * (W + .055), 1.72), (e * (B + .06), s * (W + .025), 1.79)], .013, 6, skin='bright', slot='brass')
            # Headlamp, bumper, coupling, hand brake, controller.
            b.lathe([(.05, -.10), (.10, -.06), (.135, .0), (.140, .075), (.125, .085)], (e * (P + .015), 0, 1.24), X * e, n=16 if d == 2 else 8, skin='bright', slot='grey'); b.lathe([(.126, .080), (.06, .090), (0, .092)], (e * (P + .015), 0, 1.24), X * e, n=16 if d == 2 else 8, skin='bright', slot='lamp', wear=0)
            b.sweep([(x * 1.028, y * .96, FLOOR - .10) for x, y in q[lo:m - lo]], rect(.07, .12, .01 if d == 2 else 0), Z, skin='iron', slot='raw', wear=.15); b.rod([(e * (P - .32), -.30 * e, FLOOR), (e * (P - .32), -.30 * e, FLOOR + 1.0)], .018, 8, skin='bright', slot='brass'); b.lathe([(.16, -.012), (.17, 0), (.16, .012)], (e * (P - .32), -.30 * e, FLOOR + 1.0), Z, n=14, skin='bright', slot='brass'); b.timber((e * (P - .34), .28 * e, FLOOR), (e * (P - .34), .28 * e, FLOOR + .92), .26, .30, X, c=.02, skin='gloss', slot='black'); b.rod([(e * (P - .34), .28 * e, FLOOR + .92), (e * (P - .34), .28 * e, FLOOR + .98), (e * (P - .44), .16 * e, FLOOR + 1.0)], .014, 6, skin='bright', slot='brass')
            # Life guard: a slatted tray under the dash.
            for y in np.linspace(-.78, .78, 9 if d == 2 else 5): b.timber((e * (P - .06), y, .52), (e * (P + .26), y, .12), .028, .018, c=0, skin='wood', slot='raw', wear=.6)
            [b.timber((e * x, -.84, z), (e * x, .84, z), .035, .03, X, c=0, skin='iron', slot='raw') for x, z in ((P - .06, .54), (P + .27, .115))]
    if d:   # Benches along the sides, straps, lamps in the ceiling.
        for s in (1, -1):
            b.timber((-B + .1, s * .76, FLOOR + .42), (B - .1, s * .76, FLOOR + .42), .44, .05, c=.01, skin='wood', slot='varnish'); b.timber((-B + .1, s * .97, FLOOR + .66), (B - .1, s * .97, FLOOR + .66), .04, .40, c=0, skin='wood', slot='varnish'); b.timber((-B + .1, s * .60, FLOOR + .2), (B - .1, s * .60, FLOOR + .2), .03, .38, c=0, skin='wood', slot='varnish'); b.rod([(-B + .1, s * .52, 2.62), (B - .1, s * .52, 2.62)], .012, 5, skin='bright', slot='brass')
        b.sheet([[(x, y, EAVE + .02 + .12 * (1 - (y / W) ** 2)) for y in np.linspace(-W + .03, W - .03, 5)] for x in (-B, B)], flip=True, skin='gloss', slot='inside', wear=0)
    return b


def eaves(d, seed, rise, drop=.17):
    """The lower roof: canvas on boards, hooded down over both ends."""
    b = Build(d, seed); n, m = ((25, 9), (13, 5), (9, 3))[2 - d]; L = P + .10; x = np.r_[np.linspace(-1, -.72, n // 3), np.linspace(-.6, .6, n - 2 * (n // 3)), np.linspace(.72, 1, n // 3)] * L; rows = []
    for u in x: k = np.clip((abs(u) - 2.95) / (L - 2.95), 0, 1); half = (W + .06) * math.sqrt(max(1e-4, 1 - k ** 2.6)); rows.append([(u, q * half, EAVE + .015 + rise * (1 - abs(q) ** 2.3) * (1 - k ** 2.2) - drop * k ** 2.4 * .35) for q in np.linspace(-1, 1, m)])
    b.sheet(rows, thick=.03, flip=False, skin='canvas', slot='dark', wear=.35)
    if d: e = np.array([r[0] for r in rows] + [r[-1] for r in rows[::-1]]); b.sweep(np.concatenate([e, e[:1]]) - (0, 0, .02), rect(.05, .05), Z, skin='gloss', slot='second', wear=.3)
    return b


def deck(d):
    """Lower roof with the raised deck and its row of small lights."""
    b = eaves(d, 82, .13); n = 17 if d == 2 else 9 if d else 5; H, w, L = .27, .50, 3.35; x = np.linspace(-1, 1, n) * L; k = np.clip((np.abs(x) - 2.7) / (L - 2.7), 0, 1); top = EAVE + .10 + H * (1 - k ** 2.4)
    b.sheet([[(u, q * (w + .05) * (1 - .3 * c ** 2), z + .05 * (1 - q * q)) for q in np.linspace(-1, 1, 7 if d == 2 else 3)] for u, z, c in zip(x, top, k)], thick=.025, flip=False, skin='canvas', slot='dark', wear=.35)
    for s in (1, -1):
        b.sheet([[(u, s * w * (1 - .3 * c ** 2), z) for z in (EAVE + .06, t)] for u, t, c in zip(x, top, k)], thick=0, flip=s > 0, skin='gloss', slot='main')
        if d: [b.timber((u, s * (w + .006), EAVE + .215), (u + .40, s * (w + .006), EAVE + .215), .012, .13, c=0, skin='bright', slot='inside', wear=.1) for u in np.linspace(-2.62, 2.22, 11)]
    return mast(b)


def mast(b, z=EAVE + .42):
    """Trolley base and pole, trailing."""
    b.timber((-.35, 0, z), (.55, 0, z), .30, .05, c=.006, skin='wood', slot='raw')
    if b.d: b.lathe([(.12, 0), (.12, .05), (.05, .08), (.05, .20), (0, .20)], (.10, 0, z + .02), Z, n=10, skin='iron', slot='raw'); [b.rod([(.10, s * .06, z + .16), (.62, s * .06, z + .12)], .022, 6, skin='iron', slot='raw') for s in (1, -1)]
    b.sweep([(.16, 0, z + .20), (-1.45, 0, z + .20 + (WIRE - z - .24) * .53), (-2.95, 0, WIRE - .04)], disc(.026, 7 if b.d == 2 else 4 if b.d else 3), Y, scale=[1.1, .85, .6], caps=(True, True), skin='iron', slot='raw', wear=.2)
    b.d and b.lathe([(.035, -.014), (.050, -.012), (.036, 0), (.050, .012), (.035, .014)], (-2.98, 0, WIRE - .045), Y, n=10, skin='bright', slot='brass'); b.d and b.rod([(-2.90, 0, WIRE - .10), (-3.55, -.05, 4.1), (-P - .02, -.10, 2.75), (-P - .06, -.10, 1.7)], .007, 4, skin='rope', slot='raw', uv='rope'); return b


def truck(d, a=1.0):
    """The iron frame with its springs and motors; `a` is from its middle to an axle."""
    b = Build(d, 84); k = dict(skin='iron', slot='raw', wear=.25); e1 = a + .55
    for s in (1, -1):
        b.timber((-e1, s * .74, .56), (e1, s * .74, .56), .05, .10, **k); d and b.timber((-e1 + .1, s * .74, .30), (e1 - .1, s * .74, .30), .045, .06, **k)
        for x in (-a, a):
            b.timber((x, s * .75, .24), (x, s * .75, .62), .24, .10, X, c=.02 if d == 2 else 0, **k); d and b.lathe([(.085, 0), (.085, .05), (.05, .065), (0, .065)], (x, s * .80, .42), Y * s, n=10, **k)
            for e in (-1, 1): d == 2 and b.rod([(x + e * .26 + .05 * math.cos(w), s * .74 + .05 * math.sin(w), .62 + w * .0075) for w in np.linspace(0, 6 * math.pi, 19)], .011, 3, **k)
        if d: [b.sweep([(x - .42, s * .74, .70), (x, s * .74, .64 + .04), (x + .42, s * .74, .70)], rect(.07, .05), **k) for x in (-e1 - .2, e1 + .2)]
    [b.timber((x, -.72, .40), (x, .72, .40), .10, .10, X, **k) for x in (-e1, e1)]; d and [b.timber((x, 0, .42), (x + .62 * (-1 if x > 0 else 1), 0, .42), .62, .42, c=.05 if d == 2 else 0, **k) for x in (.08 - a, a - .08)]; return b


def wheel(d):
    """A cast iron car wheel: flange inside, seven spokes."""
    b = Build(d, 85); n = (32, 18, 10)[2 - d]; r = .42; b.lathe([(r - .06, .05), (r - .004, .05), (r, -.045), (r + .026, -.052), (r + .026, -.075), (r - .06, -.078)], (0, 0, 0), n=n, skin='bright', slot='grey', wear=.6); b.lathe([(r - .058, -.07), (r - .058, .048)][::-1], (0, 0, 0), n=n, skin='iron', slot='raw')
    for i in range(7 if d else 4): a = 2 * math.pi * i / (7 if d else 4); u = v3(math.cos(a), 0, math.sin(a)); b.sweep([u * .06, u * (r - .05)], rect(.05, .085), Y, scale=[1.1, .85], caps=(False, False), skin='iron', slot='raw')
    b.lathe([(0, -.08), (.095, -.08), (.085, .055), (.05, .07), (0, .07)], (0, 0, 0), n=n // 2, skin='iron', slot='raw'); return b


def glass(d):
    b = Build(d, 86); k = dict(skin='gloss', slot='raw')
    for s in (1, -1):
        if d: [b.slab([(x0, SILL), (x1, SILL), (x1, HEAD), (x0, HEAD)], (0, s * (W - .025), 0), X, Z, .004, both=False, **k) for x0, x1 in BAYS]
        else: b.slab([(-B + .15, SILL), (B - .15, SILL), (B - .15, HEAD), (-B + .15, HEAD)], (0, s * (W - .025), 0), X, Z, .004, both=False, **k)
    m = 21 if d == 2 else 7
    for e in (1, -1): q = nose(m)[int(m * .13):m - int(m * .13)]; b.sheet([[(x * e, y * e, z) for z in (SILL, EAVE - .16)] for x, y in q], flip=False, **k)
    return b


MODELS = [dict(name='tram', title='Streetcar', parts=dict(body=body, deck=deck, truck=truck, wheel=wheel, glass=glass), wheels=[['wheel', 1.0, .55], ['wheel', 1.0, -.55], ['wheel', -1.0, .55], ['wheel', -1.0, -.55]], radius=.42, size=[8.5, 2.2, 3.4], tail=-4.3, tip=4.3, wire=WIRE, seat=[3.45, .1, .86])]
