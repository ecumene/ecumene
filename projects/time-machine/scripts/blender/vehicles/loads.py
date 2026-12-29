"""What the vehicles carried: casks, cases, sacks, fish, firewood, sawn boards, coal, hay, boughs, luggage. Each stands on z = 0 at its own middle."""
import math
import numpy as np
from kit import *


def barrel(d, h=.74, r=.215, belly=.265, slot='raw', seed=21, bung=True):
    """A tight cask: staves, chimes past the heads, hoops of wood or iron."""
    b = Build(d, seed); n = (18, 10, 7)[2 - d]; t = np.linspace(0, 1, 9 if d == 2 else 5 if d else 3); R = r + (belly - r) * np.sin(np.pi * t) ** .9; at = lambda q: np.interp(q, t, R)
    b.lathe([(R[i], t[i] * h) for i in range(len(t))], (0, 0, 0), Z, n=n, crease=60, grain='along', skin='wood', slot=slot, wear=.5)
    for z, s in ((h, 1), (0, -1)):
        ring = [(r, z), (r - .022, z), (r - .026, z - s * .032)] if d else [(r, z)]; b.lathe((ring + [(0, z - s * .032)])[::s], (0, 0, 0), Z, n=n, skin='wood', slot='raw', wear=.5)
    iron = seed % 2 > 0
    for q in ((.045, .16, .30, .70, .84, .955) if d == 2 else (.06, .30, .70, .94) if d else ()): e = .021 if iron else .017; u, v = max(0, q - e), min(1, q + e); b.lathe([(at(u) - .004, u * h), (at(u) + .005, u * h), (at(v) + .005, v * h), (at(v) - .004, v * h)], (0, 0, 0), Z, n=n, skin='iron' if iron else 'wood', slot='raw' if iron else 'brown', wear=.45)
    if d == 2 and bung: b.lathe([(.020, 0), (.020, .010), (0, .010)], (belly - .004, 0, h * .5), X, n=8, skin='wood', slot='brown')
    return b


def puncheon(d): b = Build(d, 22); q = barrel(d, 1.02, .30, .385, seed=23); b.add(q, place(-.51, 0, .385) @ np.array([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 0, 1.0]])); return b


def case(d, w=.62, l=.44, h=.40, seed=24, mark=6, battens=True):
    """A nailed deal case with a merchant's stencil on its sides."""
    b = Build(d, seed); n = 3 if d == 2 else 1; t = .018
    if not d: b.timber((-w / 2, 0, h / 2), (w / 2, 0, h / 2), l, h, c=0, skin='wood', slot='deal', wear=.4)
    else:
        for i in range(n): q = (i + .5) * h / n; g = .004 if d == 2 else 0; [b.timber((-w / 2, s * (l / 2 - t / 2), q), (w / 2, s * (l / 2 - t / 2), q), t, h / n - g, up=Z, c=.002, skin='wood', slot='deal', wear=.45) for s in (1, -1)]; [b.timber((s * (w / 2 - t / 2), -l / 2 + t, q), (s * (w / 2 - t / 2), l / 2 - t, q), t, h / n - g, up=Z, c=.002, skin='wood', slot='deal', wear=.45) for s in (1, -1)]
        for i in range(n): q = -l / 2 + (i + .5) * l / n; b.timber((-w / 2, q, h - t / 2 + .001), (w / 2, q, h - t / 2 + .001), l / n - (.004 if d == 2 else 0), t, c=.002, skin='wood', slot='deal', wear=.5)
        b.timber((-w / 2, 0, .008), (w / 2, 0, .008), l - .01, .014, c=0, skin='wood', slot='deal')
        if battens and d == 2: [b.timber((s * (w / 2 - .04), -l / 2 - .008, .004), (s * (w / 2 - .04), -l / 2 - .008, h - .004), .045, .016, up=Y, c=.002, skin='wood', slot='deal', wear=.5) or b.timber((s * (w / 2 - .04), l / 2 + .008, .004), (s * (w / 2 - .04), l / 2 + .008, h - .004), .045, .016, up=Y, c=.002, skin='wood', slot='deal', wear=.5) for s in (1, -1)]
        # The stencil lies on the boards: one cell of the lettering sheet on each long side.
        u, v = (mark % 2) * .5, 1 - (mark // 2 + 1) / 8; W, H = w * .70, min(h * .55, w * .70 * .25)
        for s in (1, -1): y = s * (l / 2 + .0012); q = [(-W / 2 * s, y, h * .5 - H / 2), (W / 2 * s, y, h * .5 - H / 2), (W / 2 * s, y, h * .5 + H / 2), (-W / 2 * s, y, h * .5 + H / 2)][::-1 if s > 0 else 1]; q = [(W / 2 * s, y, h * .5 - H / 2), (-W / 2 * s, y, h * .5 - H / 2), (-W / 2 * s, y, h * .5 + H / 2), (W / 2 * s, y, h * .5 + H / 2)]; b.put(q, np.tile((0, s, 0), (4, 1)), [(u, v), (u + .5, v), (u + .5, v + .125), (u, v + .125)], [(0, 1, 2), (0, 2, 3)], skin='stencil', slot='raw', wear=0)
    return b


def sack(d, l=.74, w=.44, h=.22, seed=30, slot='raw'):
    b = Build(d, seed); b.blob((0, 0, h * .5), (l / 2, w / 2, h / 2), square=.62, lumpy=.07, seed=seed, floor=.004, skin='canvas', slot=slot, wear=.6)
    if d == 2: b.blob((l / 2 + .02, .02, h * .46), (.055, .085, .05), square=.7, lumpy=.2, n=8, seed=seed + 1, skin='canvas', slot=slot, wear=.7); b.lathe([(.040, -.008), (.046, 0), (.040, .008)], (l / 2 - .015, .015, h * .47), X, n=8, skin='rope', slot='raw')
    return b


def sacks(d):
    """Seven full sacks thrown up in two layers."""
    b = Build(d, 31); r = np.random.default_rng(5)
    for i, (x, y, z, a) in enumerate([(-.62, -.22, 0, 3), (-.60, .23, 0, -4), (.14, -.21, 0, 176), (.16, .24, 0, 5), (-.35, -.05, .20, 84), (.12, .03, .20, 95), (-.14, .02, .385, 12)]): b.add(sack(d if i > 3 or d < 2 else 1, .76, .45, .225, 32 + i), place(x, y, z, a, r.normal(0, 3), r.normal(0, 3)))
    return b


def fish(d):
    """Split salt cod, dry, laid head and tail in layers under a stone."""
    b = Build(d, 40); r = np.random.default_rng(8); lay = (7, 5, 3)[2 - d]; k = (10, 6, 4)[2 - d]
    for i in range(lay):
        for j in range(4 if d else 2):
            t = np.linspace(0, 1, k)[:, None]; wide = np.interp(t[:, 0], [0, .06, .28, .55, .86, .93, 1], [.05, .115, .135, .10, .028, .030, .062]); L = r.uniform(.50, .62); a = (0 if (i + j) % 2 else 180) + r.normal(0, 9) + (90 if i % 3 == 2 else 0); x, y = ((-.25, -.16), (.26, -.15), (-.26, .17), (.25, .16))[j if d else j * 3]; z = i * (.046, .064, .11)[2 - d] + .008
            P = np.stack([np.stack([(t[:, 0] - .5) * L, s * wide, .022 * (1 - s * s) + .012 * np.sin(t[:, 0] * 7 + i + s) + .014 * abs(s) * r.uniform(.3, 1)], 1) for s in ((-1, -.45, 0, .45, 1) if d == 2 else (-1, 0, 1))], 1); m = b.mark(); b.sheet(P, thick=.012 if d == 2 and i > lay - 3 else 0, flip=False, skin='canvas', slot='cream', wear=.35); b.move(m, place(x + r.normal(0, .03), y + r.normal(0, .02), z, a))
    return b


def firewood(d):
    """Junks of birch and fir, sawn and split, stacked crosswise to the road."""
    b = Build(d, 41); r = np.random.default_rng(9); rows = 5 if d == 2 else 4 if d else 2; per = 11 if d == 2 else 7 if d else 3; W, H = 1.55, .52
    for i in range(rows):
        for j in range(per - (i % 2)):
            q = W / per * .52 * r.uniform(.85, 1.1); x = -W / 2 + (j + .5 + .5 * (i % 2)) * W / per; z = (i + .5) * H / rows; L = r.uniform(.68, .80); a = r.normal(0, .02, 4); split = r.random() < .6; n = 5 if d == 2 else 4
            p = [((math.cos(t) * q * (.9 if split else 1), math.sin(t) * q * (.75 if split else 1))) for t in np.linspace(0, 2 * math.pi, n + 1)[:-1] + r.random() * 3]; b.sweep([(x + a[0], -L / 2 + a[2], z + .01), (x + a[1], L / 2 + a[2], z + .01)], outline(p, 20), Z, skin='bark' if not split else 'wood', slot='raw', wear=.35)
    return b


def boards(d):
    """Sawn deals, longer than the cart."""
    b = Build(d, 42); r = np.random.default_rng(10); lay, per = ((6, 4), (4, 3), (1, 1))[2 - d]; W, H, L = .74, .21, 3.4
    if not d: b.timber((-L / 2, 0, H / 2), (L / 2, 0, H / 2), W, H, c=0, skin='wood', slot='straw'); return b
    for i in range(lay):
        for j in range(per): w = W / per; e = r.normal(0, .06, 2); y = -W / 2 + (j + .5) * w; b.timber((-L / 2 + e[0], y + r.normal(0, .006), (i + .5) * H / lay), (L / 2 + e[1], y + r.normal(0, .006), (i + .5) * H / lay), w - .008, H / lay - .004, c=.002 if d == 2 else 0, skin='wood', slot='straw', wear=.25)
    for x in (-1.0, .95): b.rod([(x, -W / 2 - .01, 0), (x, -W / 2 - .01, H + .008), (x, W / 2 + .01, H + .008), (x, W / 2 + .01, 0)], .009, 6, up=X, skin='rope', slot='raw', uv='rope')
    return b


def heap(d, l, w, h, skin, seed, slot='raw', rough=.06, wear=.4):
    b = Build(d, seed); n, m = ((22, 14), (12, 8), (6, 4))[2 - d]; r = np.random.default_rng(seed); x, y = np.linspace(-1, 1, n), np.linspace(-1, 1, m); X_, Y_ = np.meshgrid(x, y, indexing='ij'); z = h * np.clip(1 - np.abs(X_) ** 2.6, 0, 1) ** .7 * np.clip(1 - np.abs(Y_) ** 2.4, 0, 1) ** .7; z += r.normal(0, rough * h, z.shape) * (z > .02 * h); b.sheet(np.stack([X_ * l / 2, Y_ * w / 2, z], -1), flip=False, skin=skin, slot=slot, wear=wear); return b


def coal(d):
    b = heap(d, 1.68, .84, .24, 'coal', 43, rough=.10)
    if d == 2:
        r = np.random.default_rng(3)
        for _ in range(26): x, y = r.uniform(-.68, .68), r.uniform(-.32, .32); q = r.uniform(.025, .055); b.blob((x, y, .24 * (1 - abs(x / .84) ** 2.6) ** .7 * (1 - abs(y / .42) ** 2.4) ** .7), (q, q * .8, q * .7), square=.4, lumpy=.3, n=5, seed=int(r.integers(99)), skin='coal', slot='raw')
    return b


def hay(d):
    """Loose hay forked up high and roped down."""
    b = Build(d, 44); c, half = (0, 0, .50), (1.16, .66, .56); b.blob(c, half, square=.86, lumpy=.12, n=(24, 14, 8)[2 - d], seed=4, floor=.0, skin='hay', slot='hay', wear=.4)
    if d: b.wisps(c, half, 520 if d == 2 else 90, (.06, .20) if d == 2 else (.12, .26), .004 if d == 2 else .012, .35, 6, skin='hay', slot='hay'); [b.rod(spline([(x, -.66, .02), (x, -.69, .45), (x, -.44, .97), (x, 0, 1.08), (x, .44, .97), (x, .69, .45), (x, .66, .02)], 14 if d == 2 else 8), .009, 5, up=X, skin='rope', slot='raw', uv='rope') for x in (-.48, .46)]
    return b


def boughs(d):
    """Fir boughs, for banking houses and laying in flakes and stores."""
    b = Build(d, 45); r = np.random.default_rng(12); c, half = (0, 0, .29), (.84, .48, .32); b.blob(c, (.74, .40, .27), square=.8, lumpy=.18, n=(14, 9, 6)[2 - d], seed=5, floor=.0, skin='boughs', slot='raw')
    for _ in range((44, 16, 0)[2 - d]):
        a, e = r.uniform(0, 2 * math.pi), r.uniform(-.3, 1.2); q = np.array([math.cos(a) * math.cos(e) * .78, math.sin(a) * math.cos(e) * .45, .28 + math.sin(e) * .30]); t = unit(np.array([math.cos(a) * r.uniform(.4, 1.2), math.sin(a) * r.uniform(.4, 1.2), r.uniform(-.25, .35)])); L = r.uniform(.22, .42); w = unit(np.cross(t, (0, 0, 1))) * r.uniform(.05, .09); up = unit(np.cross(w, t)); up = up if up[2] > 0 else -up
        P = [q - t * .06 - w * .5, q - t * .06 + w * .5, q + t * L * .6 + w - up * .02, q + t * L * .6 - w - up * .02, q + t * L - up * .07]; f = np.array([(0, 1, 2), (0, 2, 3), (3, 2, 4)]); uv = r.random(2) + np.array([(0, 0), (.12, 0), (.24, .3), (-.1, .3), (.06, .5)]); b.put(P, np.tile(up, (5, 1)), uv, f, skin='boughs', slot='raw'); b.put(np.array(P) - up * .004, np.tile(-up, (5, 1)), uv, f, skin='boughs', slot='raw')
    if d: b.wisps(c, half, 620 if d == 2 else 110, (.07, .20) if d == 2 else (.14, .28), .007 if d == 2 else .02, .5, 7, skin='boughs', slot='raw')
    return b


def trunk(d):
    b = Build(d, 46); b.timber((-.42, 0, .20), (.42, 0, .20), .46, .40, c=.01, skin='leather', slot='brown', wear=.5); b.sheet([[(x, y, .40 + .07 * (1 - (y / .23) ** 2)) for y in np.linspace(-.23, .23, 5 if d else 3)] for x in (-.42, .42)], thick=.0, flip=False, skin='leather', slot='brown', wear=.5)
    if d:
        for x in (-.28, 0, .28): b.sweep([(x, -.236, 0), (x, -.236, .40), (x, 0, .478), (x, .236, .40), (x, .236, 0)], rect(.045, .012), X, skin='wood', slot='straw', wear=.4)
        for s in (1, -1): b.rod([(s * .425, -.07, .26), (s * .45, -.05, .24), (s * .45, .05, .24), (s * .425, .07, .26)], .010, 6, skin='leather', slot='raw')
    return b


def tub(d): return barrel(d, .46, .24, .262, seed=47, bung=False)


def can(d):
    """A dairyman's milk can."""
    b = Build(d, 48); n = (16, 9, 6)[2 - d]; b.lathe([(.15, 0), (.155, .01), (.155, .40), (.10, .50), (.085, .56), (.095, .57), (.095, .62), (.06, .65), (0, .655)], (0, 0, 0), Z, n=n, crease=45, skin='bright', slot='grey', wear=.5)
    if d == 2: [b.rod([(0, s * .10, .50), (0, s * .19, .52), (0, s * .19, .42), (0, s * .155, .38)], .008, 6, up=X, skin='bright', slot='grey') for s in (1, -1)]
    return b


def tarp(d):
    """Something square under an old sail, corded down."""
    b = Build(d, 49); n = (17, 9, 7)[2 - d]; t = np.linspace(-1, 1, n); A, B = np.meshgrid(t, t, indexing='ij'); fall = lambda q, e: np.clip((np.abs(q) - e) / (1 - e), 0, 1); u, v = fall(A, .60), fall(B, .52); down = np.clip(u + v, 0, 1); out = lambda q, e, w, f: np.sign(q) * (np.minimum(np.abs(q) / e, 1) * w + f)
    z = .50 * (1 - down) + (1 - down) * (.012 * np.sin(A * 9 + B * 4) + .010 * np.sin(B * 13 - A * 3)); b.sheet(np.stack([out(A, .60, .70, .05 * u * (1 + np.sin(B * 17))), out(B, .52, .42, .05 * v * (1 + np.sin(A * 15))), np.maximum(z, .003)], -1), skin='canvas', slot='raw', wear=.7)
    if d: [b.rod([(x, -.50, .01), (x, -.445, .49), (x, 0, .522), (x, .445, .49), (x, .50, .01)], .008, 5, up=X, skin='rope', slot='raw', uv='rope') for x in (-.36, .38)]
    return b


def logs(d):
    """Long sticks for a wharf or a flake, on their way out of the woods."""
    b = Build(d, 50); r = np.random.default_rng(15)
    for i, (y, z) in enumerate([(-.30, .09), (-.10, .09), (.10, .09), (.30, .09), (-.20, .26), (0, .265), (.20, .26), (-.09, .43), (.10, .43)][:9 if d else 5]): L = r.uniform(3.6, 4.4); e = r.uniform(-.2, .2); q = r.uniform(.075, .098); b.rod([(-L / 2 + e, y + r.normal(0, .02), z), (e, y, z + r.normal(0, .012)), (L / 2 + e, y + r.normal(0, .03), z)], q, 9 if d == 2 else 5, scale=[1.08, 1, .82], caps=(True, True), skin='bark', slot='raw', wear=.3)
    if d: [b.rod([(x, -.42, 0), (x, -.40, .20), (x, -.16, .54), (x, .17, .54), (x, .40, .20), (x, .42, 0)], .010, 5, up=X, skin='iron', slot='raw') for x in (-.62, .60)]
    return b


PARTS = dict(barrel=barrel, puncheon=puncheon, case=lambda d: case(d), chest=lambda d: case(d, .78, .52, .50, 25, 14), box=lambda d: case(d, .46, .32, .26, 26, 1, False), tea=lambda d: case(d, .50, .46, .48, 27, 2, False), sack=sack, sacks=sacks, fish=fish, firewood=firewood, boards=boards, coal=coal, hay=hay, boughs=boughs, trunk=trunk, tub=tub, can=can, tarp=tarp, logs=logs)
MODELS = [dict(name='loads', title='Loads', parts=PARTS, loose=list(PARTS), size=[2, 1, 1], tail=-1, tip=1, ground=False)]
