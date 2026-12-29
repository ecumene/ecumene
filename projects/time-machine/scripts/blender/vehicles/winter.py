"""Winter vehicles: the slide, the catamaran, a passenger sleigh and a delivery sleigh.

Slide: a row of them loaded with cases on Duckworth Street, 1929 (Memorial University, photographs 2706 and 2798). Catamaran: two short sleds
one behind the other with men sitting on the load, Cavendish Square (2765). Passenger sleigh: 2761, about 1890.
"""
import math
import numpy as np
from kit import *


def runner(b, prof, y, w=.07, shoe=True, **k):
    """A solid runner cut from plank to an outline of (forward, up), shod with a strip of iron."""
    b.slab(prof, (0, y + w / 2, 0), X, Z, w, **k)
    if shoe and b.d: n = len(prof) // 2; b.sweep([(x, y, z - .004) for x, z in prof[:n]], rect(w * .82, .010), Z, skin='iron', slot='raw', wear=.75)


def shafts(b, a, c, w=.07, h=.085, y=(.42, .335), bow=.03, tip=.55, **k):
    """Two poles from the front of a sled up along the horse."""
    n = 8 if b.d == 2 else 4 if b.d else 2; t = np.linspace(0, 1, n)[:, None]
    for s in (1, -1): p = np.array([a[0], y[0] * s, a[1]]) * (1 - t) + np.array([c[0], y[1] * s, c[1]]) * t; p[:, 2] -= bow * 4 * t[:, 0] * (1 - t[:, 0]); b.sweep(p, rect(w, h, .018 if b.d else 0), scale=1 + (tip - 1) * t, end=.012 if b.d == 2 else 0, **k)


def slide(d):
    b = Build(d, 61); b.look = dict(skin='wood', slot='raw', wear=.55); a = np.linspace(0, 1, 7 if d == 2 else 4 if d else 2); low = [(-.98, .02), (-.90, 0), (.62, 0)] + [(.62 + .52 * math.sin(t * 1.25), .42 * (1 - math.cos(t * 1.25))) for t in a[1:]]; top = [(x - .06 - .05 * i / len(low), z + .155) for i, (x, z) in enumerate(low)][::-1]; top[-1] = (-.98, .10); top[-2] = (-.90, .155)
    for s in (1, -1): runner(b, low + top, s * .40)
    for x in (-.72, -.02, .56): b.timber((x, -.50, .20), (x, .50, .20), .09, .10, X, c=.010); [b.timber((x, s * .40, .12), (x, s * .40, .30), .085, .07, X, wear=.4) for s in (1, -1)] if d else None; b.timber((x, -.54, .315), (x, .54, .315), .085, .06, X, c=.008)
    n = 5 if d else 1; w = 1.06 / n; r = b.rng.normal(0, .03, (n, 2))
    for i in range(n): y = -.53 + w * (i + .5); b.timber((-1.18 + r[i, 0], y, .360), (.98 + r[i, 1], y, .360), w - (.010 if d else 0), .030, c=.004, wear=.75)
    shafts(b, (.86, .33), (3.02, 1.20), wear=.5); b.timber((1.02, -.44, .385), (1.02, .44, .385), .055, .07, X, c=.008)
    if d:
        for s in (1, -1): b.strap([(.78, s * .455, .24), (.98, s * .462, .36), (1.12, s * .455, .44)], .045, .010, up=v3(0, s, 0), skin='iron', wear=.4); b.rod([(.86, s * .39, .33), (.86, s * .47, .33)], .013, 6, caps=(True, True), skin='iron')
        b.rod(spline([(.98, -.30, .40), (1.02, -.10, .30), (1.0, .12, .28), (.98, .30, .40)], 10 if d == 2 else 5), .010, 6, skin='iron', wear=.5)
    if d == 2:
        for x in (-.72, -.02, .56): [b.rod([(x, y, .372), (x, y, .379)], .010, 6, caps=(False, True), skin='iron') for y in (-.42, -.21, 0, .21, .42)]
        irons = [(2.30, .905), (1.85, .72)]; [b.rod([(x - .03, s * (.372), z), (x - .03, s * .40, z + .03), (x + .03, s * .40, z + .045), (x + .03, s * .372, z + .015)], .006, 6, skin='iron') for x, z in irons for s in (1, -1)]
    return b


def catamaran(d):
    """Two sleds joined by crossed chains; the bunks of both carry the load between upright stakes."""
    b = Build(d, 62); b.look = dict(skin='wood', slot='raw', wear=.55); n = 5 if d == 2 else 3 if d else 2; a = np.linspace(0, 1.15, n)[1:]
    for k, x0 in enumerate((.82, -.86)):
        low = [(x0 - .34 - .27 * math.sin(t), .24 * (1 - math.cos(t))) for t in a[::-1]] + [(x0 - .34, 0), (x0 + .32, 0)] + [(x0 + .32 + .33 * math.sin(t), .32 * (1 - math.cos(t))) for t in a]; top = [(x0 + (x - x0) * .92, z + .15) for x, z in low][::-1]
        for s in (1, -1): runner(b, low + top, s * .36, .075)
        for x in (x0 - .20, x0 + .20) if d else (): b.timber((x, -.40, .17), (x, .40, .17), .07, .08, X, c=.008)
        b.timber((x0, -.58, .315), (x0, .58, .315), .13, .13, X, c=.016); [b.timber((x0, s * .36, .15), (x0, s * .36, .30), .11, .09, X) for s in (1, -1)] if d else None
        for s in (1, -1): b.sweep([(x0, s * .535, .36), (x0, s * .555, .92)], disc(.030, 7 if d == 2 else 4), X, scale=[1.1, .75], caps=(False, True), wear=.5)
        b.timber((x0 + .56, -.40, .26), (x0 + .56, .40, .26), .06, .06, X, c=.006)
    if d: [b.rod([(.36, s * .30, .24), (-.05, 0, .20), (-.40, -s * .30, .24)], .011, 6, skin='iron', wear=.5) for s in (1, -1)]
    for s in (1, -1): b.sweep(np.stack([np.linspace(-1.35, 1.25, 4), np.full(4, s * .43), [.405, .41, .405, .41]], 1), disc(.036, 7 if d == 2 else 4), Z, caps=(True, True), wear=.6)
    shafts(b, (1.36, .27), (3.12, 1.20), y=(.37, .335), wear=.5)
    return b


def fur(b, c, half, seed, n=None, wisps=700):
    b.blob(c, half, square=.75, lumpy=.10, n=n or (18, 10, 6)[2 - b.d], seed=seed, skin='fur', slot='brown', wear=.3); b.d == 2 and b.wisps(c, half, wisps, (.03, .06), .004, .3, seed, skin='fur', slot='brown')


def sleigh(d):
    """A light passenger sleigh: iron-shod runners that sweep up to the dash, a curved body, one seat, robes."""
    b = Build(d, 63); g = dict(skin='gloss', slot='second', wear=.3); m = (14, 8, 4)[2 - d]; t = np.linspace(0, 1, m)
    for s in (1, -1):
        y = s * .46; curve = np.concatenate([[(-1.12, .05), (-1.02, 0), (-.2, 0)], [(.42 + .74 * math.sin(q * 1.95), .60 * (1 - math.cos(q * 1.95))) for q in t]]); P = np.stack([curve[:, 0], np.full(len(curve), y) - s * np.clip(curve[:, 1] - .2, 0, 1) * .10, curve[:, 1] + .022], 1); b.sweep(P, rect(.036, .046, .008 if d == 2 else 0), up=Y, **g); b.sweep(P - (0, 0, .012), rect(.044, .026), up=Y, skin='iron', slot='raw', wear=.7) if d else None
        for x0, x1, z1 in ((-.78, -.62, .44), (-.18, -.10, .42), (.46, .38, .46)): b.sweep([(x0, y, .03), ((x0 + x1) / 2, y - s * .03, .24), (x1, y - s * .09, z1)], rect(.034, .036, .008 if d == 2 else 0), up=X, scale=[1, .8, 1], **g); d and b.rod([(x0 - .16, y, .04), (x1 + .02, y - s * .10, z1 - .02)], .009, 6, skin='iron', slot='raw')
        b.sweep([(-.86, y - s * .09, .455), (.40, y - s * .09, .455)], rect(.036, .046), **g)
    for x in (-.62, -.10, .38): b.timber((x, -.40, .455), (x, .40, .455), .045, .045, X, **g)
    # Body: floor, sides that sweep from the dash down to the door and up to the back.
    b.timber((-.80, 0, .488), (.55, 0, .488), .74, .024, c=0, skin='wood', slot='raw', wear=.7); xs = np.linspace(-.86, .72, 15 if d == 2 else 8 if d else 4); lid = np.interp(xs, [-.86, -.60, -.30, -.02, .16, .36, .56, .72], [1.24, 1.16, .92, .78, .66, .66, .80, 1.02])
    for s in (1, -1):
        rows = [[(x + .05 * q * (x < -.5) * -2, s * (.36 + .10 * q ** .7 - .04 * max(0, x - .4)), .49 + (h - .49) * q) for q in np.linspace(0, 1, 5 if d == 2 else 3)] for x, h in zip(xs, lid)]; b.sheet(rows, thick=.018, flip=s > 0, skin='gloss', slot='main', wear=.25)
        if d: b.sweep([(r[-1][0], r[-1][1], r[-1][2]) for r in rows], disc(.013, 8 if d == 2 else 4), Z, skin='gloss', slot='second', wear=.4, caps=(True, True))
    q = np.linspace(0, 1, 7 if d == 2 else 4); b.sheet([[(.40 + .42 * u ** 1.3, y, .49 + .54 * u ** 1.15) for y in np.linspace(-.44, .44, 3)] for u in q], thick=.018, flip=True, skin='gloss', slot='main', wear=.3); b.sheet([[(-.82 - .10 * u, y, .52 + .74 * u) for y in np.linspace(-.43, .43, 5 if d == 2 else 3)] for u in q], thick=.018, flip=False, skin='gloss', slot='main', wear=.25)
    if d: b.sheet([[(-.76 - .09 * u, y, .76 + .46 * u + .02 * math.sin(3 * u)) for y in np.linspace(-.41, .41, 5)] for u in q], flip=True, skin='leather', slot='second', wear=.4); b.rod([(.82, -.44, 1.05), (.86, 0, 1.06), (.82, .44, 1.05)], .012, 6, skin='iron', slot='raw')
    b.timber((-.80, 0, .72), (-.24, 0, .72), .80, .07, c=.01 if d == 2 else 0, skin='leather', slot='second', wear=.5); b.timber((-.26, -.40, .60), (-.26, .40, .60), .02, .22, skin='gloss', slot='main')
    fur(b, (-.42, 0, .775), (.36, .345, .075), 7); fur(b, (-.02, 0, .62), (.10, .34, .16), 8, wisps=300); fur(b, (-.94, 0, 1.16), (.07, .37, .15), 9, wisps=300)
    shafts(b, (.92, .60), (3.16, 1.17), .036, .046, (.44, .345), .02, .8, skin='gloss', slot='second', wear=.35); d and b.timber((1.06, -.43, .655), (1.06, .43, .655), .04, .045, X, skin='gloss', slot='second', wear=.35)
    if d: [b.rod([(.92, s * .44, .60), (.98, s * .42, .46), (1.02, s * .42, .42)], .010, 6, skin='iron', slot='raw') for s in (1, -1)]
    return b


def van_sleigh(d):
    """A tradesman's box sleigh: a painted body with low sides on plank runners, a seat board across the front."""
    b = Build(d, 64); b.look = dict(skin='paint', slot='second', wear=.5); a = np.linspace(0, 1, 7 if d == 2 else 4 if d else 2); low = [(-1.0, .03), (-.90, 0), (.52, 0)] + [(.52 + .54 * math.sin(t * 1.3), .46 * (1 - math.cos(t * 1.3))) for t in a[1:]]; top = [(x - .05, z + .11) for x, z in low][::-1]
    for s in (1, -1):
        runner(b, low + top, s * .42, .055)
        for x in (-.70, .0, .55): b.timber((x, s * .42, .08), (x, s * .40, .36), .05, .06, X)
    for x in (-.70, 0, .55): b.timber((x, -.46, .36), (x, .46, .36), .06, .06, X, c=.006)
    b.look = dict(skin='paint', slot='main', wear=.5); n = 3 if d else 1; H = .40; h = H / n
    b.timber((-1.02, 0, .405), (.92, 0, .405), .92, .026, c=0, skin='wood', slot='raw', wear=.7)
    for s in (1, -1):
        for i in range(n): f = (i + .5) * h; b.timber((-1.02, s * (.465 + f * .24), .415 + f), (.92, s * (.465 + f * .24), .415 + f), .022, h - (.004 if d else 0), up=v3(0, s * .24, 1), c=.003)
        for x in (-.92, -.05, .82) if d else (): b.timber((x, s * .485, .37), (x, s * .59, .85), .05, .028, up=v3(0, s, -.24), slot='second', c=.004)
        d and b.timber((-1.03, s * .572, .835), (.93, s * .572, .835), .045, .026, slot='second', c=.004)
    for x in (.92, -1.02): [b.timber((x, -.455 - f * .24, .415 + f), (x, .455 + f * .24, .415 + f), .022, h - (.004 if d else 0), c=.003) for f in [(i + .5) * h for i in range(n)]]
    b.timber((.42, -.60, .90), (.42, .60, .90), .30, .032, skin='wood', slot='raw', c=.006, wear=.7); [b.timber((.42, s * .56, .70), (.42, s * .56, .885), .26, .026, up=X, slot='second') for s in (1, -1)]
    shafts(b, (.86, .36), (3.10, 1.19), .056, .07, wear=.5, skin='paint', slot='second'); d and b.timber((1.02, -.44, .415), (1.02, .44, .415), .05, .06, X, slot='second')
    return b


sled = lambda name, title, f, horse, deck, size, tail, tip, **k: dict(name=name, title=title, parts=dict(body=f), horse=horse, deck=deck, size=size, tail=tail, tip=tip, **k)
MODELS = [
    sled('slide', 'Slide', slide, 2.26, [-.10, .376, 2.1, 1.0], [4.3, 1.1, 1.3], -1.2, 3.05), sled('catamaran', 'Catamaran', catamaran, 2.36, [-.02, .44, 2.6, .9], [4.6, 1.2, 1.3], -1.45, 3.15),
    sled('sleigh', 'Sleigh', sleigh, 2.40, [-.5, .80, .6, .8], [4.3, .98, 1.3], -1.15, 3.2), sled('van-sleigh', 'Delivery sleigh', van_sleigh, 2.34, [-.35, .42, 1.3, .9], [4.2, 1.2, 1.2], -1.05, 3.12),
]
