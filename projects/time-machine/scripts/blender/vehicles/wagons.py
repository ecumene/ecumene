"""Four-wheeled horse vehicles: a tradesman's delivery wagon, a closed cab, an open carriage, a hearse, a baker's wagon.

Delivery wagon: photographs 2764 and 2763 (Marshall Studios, about the 1940s), 2762 and 2757 of Memorial University. City of St. John's Archives:
the hearse follows 01-21-010 and 01-12-019 (J. T. Martin's), the baker's wagon 01-13-047 (J. B. Ayre's, 46 New Gower Street). Cabs and carriages wait in
a row in 04-21-006 and 04-21-022, too far off to copy, so those two follow the usual coachbuilder's patterns of their time.
"""
import math
import numpy as np
from kit import *
from wheels import *


def elliptic(b, c, L=.46, H=.10, axis=X, w=.042, **k):
    """An elliptic spring, leaves bolted in the middle, lying along `axis` with its middle at c."""
    n = 9 if b.d == 2 else 5; t = np.linspace(-1, 1, n)[:, None]; up = Z; k = dict(skin='iron', slot='raw', wear=.3) | k
    for s in (1, -1):
        for i in range(3 if b.d == 2 else 1): f = 1 - .26 * i; b.sweep(np.asarray(c) + axis * t * L * f + up * (s * (H * (1 - (t * f) ** 2) - .007 * i)), rect(w, .006 if b.d == 2 else .014), up, **k)
    if b.d == 2: [b.rod([np.asarray(c) + axis * L * e - np.cross(axis, up) * w * .6, np.asarray(c) + axis * L * e + np.cross(axis, up) * w * .6], .010, 6, caps=(True, True), **k) for e in (1, -1)]; [b.timber(np.asarray(c) + (0, 0, s * H) - axis * .03, np.asarray(c) + (0, 0, s * H) + axis * .03, w * 1.25, .03, up, c=.003, **k) for s in (1, -1)]


def pole_shafts(b, x0, z0, x1, z1, y=(.40, .335), w=.040, h=.050, slot='trim', skin='gloss', bend=.14, tip=.82):
    """Bent shafts with a cross bar and a splinter bar behind it, straps where the harness holds them."""
    n = 12 if b.d == 2 else 6 if b.d else 3; t = np.linspace(0, 1, n); dip = -bend * np.exp(-((t - .16) / .15) ** 2) + .02 * np.sin(math.pi * t)
    for s in (1, -1):
        p = np.stack([x0 + (x1 - x0) * t, s * (y[0] + (y[1] - y[0]) * t), z0 + (z1 - z0) * t ** .72 + dip * (z1 - z0) * .5], 1); b.sweep(p, rect(w, h, .012 if b.d else 0), scale=(1 - (1 - tip) * t)[:, None], end=.008 if b.d == 2 else 0, skin=skin, slot=slot, wear=.35)
        if b.d == 2: q = p[-1]; b.sweep([p[-2], q + (.004, 0, 0)], disc(.024, 8), Z, caps=(False, True), skin='bright', slot='brass', wear=.3); m = p[int(n * .62)]; b.sweep([m - (.10, 0, 0), m + (.10, 0, 0)], rect(w * .95, h * 1.02, .010), Z, skin='leather', slot='raw')
    a = x0 + (x1 - x0) * .10; b.timber((a, -y[0] - .02, z0 + (z1 - z0) * .10), (a, y[0] + .02, z0 + (z1 - z0) * .10), w, h, X, c=.006, skin=skin, slot=slot)


def carriage_lamp(b, x, y, z, s, h=.24):
    """A coach lamp: square lantern with a chimney and a bull's eye, on an iron arm."""
    if not b.d: return
    b.timber((x, y, z), (x, y, z + h * .55), .11, .11, X, c=.008, skin='gloss', slot='black', wear=.2); b.lathe([(.05, h * .55), (.055, h * .60), (.028, h * .72), (.030, h * .88), (.040, h * .92), (0, h * .96)], (x, y, z), Z, n=8, skin='bright', slot='brass'); b.timber((x + .056, y, z + .02), (x + .060, y, z + .02 + h * .42), .085, .004, X, c=0, skin='bright', slot='lamp', wear=0); b.timber((x, y + s * .056, z + .02), (x, y + s * .060, z + .02 + h * .42), .085, .004, X, c=0, skin='bright', slot='lamp', wear=0); b.rod([(x, y - s * .02, z + .03), (x - .02, y - s * .14, z - .02)], .010, 6, skin='iron', slot='raw')


def gear(d, seed, front=.50, rear=.60, x1=1.16, track=.66, slot='second', spring=.10, perch=True):
    """Under a light wagon: rear axle, perch, springs. The front half that turns is another part."""
    b = Build(d, seed); g = dict(skin='gloss', slot=slot, wear=.4); b.timber((0, -track + .04, rear), (0, track - .04, rear), .055, .06, X, c=.006, **g)
    for s in (1, -1): b.rod([(0, s * (track - .06), rear), (0, s * (track + .06), rear)], .022, 8, skin='iron', slot='raw'); elliptic(b, (0, s * (track - .17), rear + .03 + spring), axis=X, H=spring) if d else None
    if perch: b.timber((0, 0, rear), (x1, 0, front + .10), .045, .055, **g)
    return b


def turntable(d, seed, front=.50, x1=1.16, track=.62, slot='second', spring=.10, top=.86, shaft=None):
    """The front axle with its springs, ring and shafts: all of it swings with the horse."""
    b = Build(d, seed); g = dict(skin='gloss', slot=slot, wear=.4); b.timber((x1, -track + .04, front), (x1, track - .04, front), .055, .06, X, c=.006, **g)
    for s in (1, -1): b.rod([(x1, s * (track - .06), front), (x1, s * (track + .06), front)], .020, 8, skin='iron', slot='raw'); elliptic(b, (x1, s * (track - .20), front + .03 + spring), axis=X, H=spring) if d else None
    z = front + .06 + 2 * spring; b.timber((x1, -track + .10, z), (x1, track - .10, z), .07, .05, X, c=.006, **g); d and b.lathe([(.27, 0), (.30, 0), (.30, .022), (.27, .022)], (x1, 0, z + .03), Z, n=24 if d == 2 else 12, skin='iron', slot='raw')
    if d: [b.timber((x1 - .04, s * .30, front + .05), (x1 + .36, s * .39, front + .06), .045, .045, **g) for s in (1, -1)]
    pole_shafts(b, x1 + .22, front + .02, *(shaft or (3.35, 1.12)), slot=slot); return b


# ---- delivery wagon ----
def van_body(d):
    """An open boarded body with low flared sides, a seat with iron arms over the front, a dash board and a folding hood."""
    b = Build(d, 72); b.look = dict(skin='gloss', slot='main', wear=.35); z = .93; x0, x1 = -.78, 1.55
    b.timber((x0, 0, z), (x1, 0, z), .92, .035, c=0, skin='wood', slot='raw', wear=.7)
    for s in (1, -1):
        b.timber((x0, s * .40, z - .045), (x1, s * .40, z - .045), .05, .07, slot='second', c=.006)
        n = 2 if d else 1; H = .34; h = H / n
        for i in range(n): f = (i + .5) * h; b.timber((x0, s * (.465 + f * .32), z + .02 + f), (1.02, s * (.465 + f * .32), z + .02 + f), .020, h - (.004 if d == 2 else 0), up=v3(0, s * .32, 1), c=.003)
        for x in (x0 + .03, -.18, .42, .99) if d else (): b.timber((x, s * .468, z - .03), (x, s * .590, z + .37), .045, .024, up=v3(0, s, -.32), slot='second', c=.004)
        d and b.timber((x0 - .01, s * .585, z + .375), (1.03, s * .585, z + .375), .045, .026, slot='second', c=.005)
        b.timber((1.02, s * .465, z + .10), (x1, s * .465, z + .10), .020, .20, c=.003)
    b.timber((x0 - .005, -.56, z + .19), (x0 - .005, .56, z + .19), .020, .34, c=.003); d and b.timber((x0 - .02, -.60, z + .375), (x0 - .02, .60, z + .375), .045, .026, X, slot='second', c=.005)
    # Dash, foot board, seat with its iron arms and leather squab.
    b.sheet([[(x1 + .02, y, z), (x1 + .10, y, z + .16), (x1 + .14, y, z + .34)] for y in np.linspace(-.47, .47, 3)], thick=.016, flip=True, skin='leather', slot='black', wear=.4); b.timber((.70, 0, z + .42), (1.14, 0, z + .42), 1.02, .035, c=.004, slot='second')
    if d: b.blob((.91, 0, z + .48), (.22, .50, .055), square=.45, n=12 if d == 2 else 8, seed=3, skin='leather', slot='black', wear=.6); [b.timber((x, s * .46, z + .02), (x, s * .47, z + .40), .04, .03, X, slot='second') for x in (.74, 1.10) for s in (1, -1)]
    if d:
        for s in (1, -1): b.rod([(1.12, s * .51, z + .44), (1.10, s * .53, z + .62), (.90, s * .53, z + .68), (.72, s * .52, z + .66), (.66, s * .50, z + .44)], .011, 6, skin='iron', slot='raw')
        b.sheet([[(.66 - .03 * k, y, z + .44 + .30 * k) for y in np.linspace(-.50, .50, 3)] for k in np.linspace(0, 1, 4)], thick=.035, flip=False, skin='leather', slot='black', wear=.5)
        # The hood lies folded behind the seat.
        for i in range(4 if d == 2 else 2): q = i * .055 * (1 if d == 2 else 2); b.sweep([(.56 - q, -.53, z + .52), (.40 - q, -.55, z + .74 - q * .5), (.36 - q, 0, z + .77 - q * .5), (.40 - q, .55, z + .74 - q * .5), (.56 - q, .53, z + .52)], rect(.05, .028, .008 if d == 2 else 0), up=X, skin='canvas', slot='dark', wear=.6)
        [carriage_lamp(b, 1.30, s * .60, z + .16, s, .20) for s in (1, -1)]; [b.rod([(1.35, s * .47, z - .02), (1.42, s * .56, z - .22), (1.52, s * .56, z - .22), (1.55, s * .47, z - .06)], .010, 6, skin='iron', slot='raw') for s in (1, -1)]
    return b


# ---- closed cab ----
def panel(b, pts, y, s, t=.02, **k): b.slab([(x, z) for x, z in pts], (0, y * s + (t / 2 if s > 0 else t / 2), 0), X, Z, t, **k)


def cab_body(d):
    """A four-wheeled closed cab: a door and windows each side, rounded lower panels, the driver's box in front."""
    b = Build(d, 74); g = dict(skin='gloss', slot='main', wear=.18); w = .58; z0, z1 = .60, 1.98; dark = dict(skin='gloss', slot='black', wear=.2); m = 7 if d == 2 else 4
    # Lower body: a hollow curve from the sill up to the waist, front and back.
    side = [(-.62, 1.26), (-.66, 1.10), (-.60, .84), (-.42, .66), (-.24, .60), (.60, .60), (.76, .70), (.88, .90), (.92, 1.12), (.90, 1.26)]
    door = [(-.02, .64), (.50, .64), (.50, 1.26), (-.02, 1.26)]
    for s in (1, -1):
        b.slab(side, (0, s * w + .012, 0), X, Z, .024, crease=60, **g)
        if d: b.slab(door, (0, s * (w + .010) + .006, 0), X, Z, .012, **(g | dict(slot='second')))
        for x0, x1 in ((-.62, -.52), (-.08, -.02), (.50, .56), (.86, .92)): b.timber((x0 + (x1 - x0) / 2, s * w, 1.24), (x0 + (x1 - x0) / 2 + (.03 if x0 < -.5 else 0), s * (w - .01), z1 - .02), x1 - x0, .035, Y, c=.004, **dark)
        for x0, x1 in ((-.62, .92),): b.timber((x0, s * w, z1 - .05), (x1, s * w, z1 - .05), .035, .10, **dark); b.timber((x0, s * (w + .006), 1.265), (x1, s * (w + .006), 1.265), .040, .03, **dark)
        if d:
            b.rod([(.44, s * (w + .03), 1.17), (.44, s * (w + .055), 1.17), (.36, s * (w + .055), 1.165)], .010, 6, skin='bright', slot='brass'); b.timber((.08, s * (w + .10), .46), (.44, s * (w + .10), .46), .20, .014, skin='iron', slot='raw', wear=.7); [b.rod([(x, s * (w + .10), .46), (x, s * (w - .02), .60)], .010, 6, skin='iron', slot='raw') for x in (.10, .42)]
    q = np.linspace(-w, w, 3)
    lo = [(-.62, 1.26), (-.66, 1.10), (-.60, .84), (-.42, .66), (-.24, .60)]; b.sheet([[(x, y, z) for y in q] for x, z in lo], thick=.02, flip=False, **g); hi = [(.60, .60), (.76, .70), (.88, .90), (.92, 1.12), (.90, 1.26)]; b.sheet([[(x, y, z) for y in q] for x, z in hi], thick=.02, flip=False, **g); b.timber((-.24, 0, .61), (.60, 0, .61), 2 * w, .03, c=0, **dark)
    b.sheet([[(-.62 + .05 * k, y, 1.26 + .70 * k) for y in q] for k in (0, 1)], thick=.02, flip=False, **dark) ; b.timber((.90, -w, 1.90), (.90, w, 1.90), .03, .14, **dark); [b.timber((.90, y, 1.24), (.90, y, 1.96), .06, .035, X, c=.004, **dark) for y in (-w + .03, 0, w - .03)]
    # Roof, slightly domed, over the sides; seats and lining.
    r = np.linspace(-1, 1, m); b.sheet([[(x, y * (w + .035), z1 + .06 * (1 - y * y) * (1 - .25 * abs(x - .15))) for y in r] for x in np.linspace(-.66, .98, 4)], thick=.035, flip=False, skin='canvas', slot='black', wear=.4)
    if d: [b.timber((x, 0, .92), (x + .40, 0, .92), 2 * w - .08, .16, c=.02, skin='leather', slot='dark') for x in (-.55, .44)]; b.sheet([[(-.55 + .03 * k, y, 1.0 + .5 * k) for y in q] for k in (0, 1)], flip=True, skin='leather', slot='dark')
    # Box seat for the driver.
    b.timber((1.02, 0, 1.24), (1.46, 0, 1.24), .84, .05, **dark); b.timber((1.0, 0, 1.0), (1.36, 0, 1.0), .74, .42, c=.01, **g); b.sheet([[(1.36, y, .74), (1.62, y, .74), (1.86, y, .86), (1.92, y, 1.02)] for y in np.linspace(-.40, .40, 3)], thick=.022, flip=True, **dark)
    if d: b.blob((1.24, 0, 1.30), (.24, .42, .06), square=.45, n=12 if d == 2 else 8, seed=4, skin='leather', slot='black'); [b.rod([(1.42, s * .42, 1.25), (1.38, s * .44, 1.42), (1.12, s * .44, 1.46), (1.04, s * .43, 1.25)], .011, 6, skin='iron', slot='raw') for s in (1, -1)]; [carriage_lamp(b, .98, s * (w + .13), 1.26, s) for s in (1, -1)]
    return b


def cab_glass(d):
    b = Build(d, 75); w = .575
    for s in (1, -1): [b.slab([(x0, 1.28), (x1, 1.28), (x1, 1.88), (x0, 1.88)], (0, s * w, 0), X, Z, .004, both=False, skin='gloss', slot='raw') for x0, x1 in ((-.52, -.08), (-.02, .50), (.56, .86))]
    [b.slab([(y0, 1.27), (y1, 1.27), (y1, 1.84), (y0, 1.84)], (.90, 0, 0), Y, Z, .004, both=False, skin='gloss', slot='raw') for y0, y1 in ((-.54, -.02), (.02, .54))]; return b


# ---- open carriage ----
def victoria(d):
    """An open carriage: a deep curved body with one seat, folding leather hood down behind it, the driver up in front."""
    b = Build(d, 76); g = dict(skin='gloss', slot='main', wear=.15); dark = dict(skin='leather', slot='black', wear=.35); m = 14 if d == 2 else 8 if d else 4; q = np.linspace(-1, 1, 5 if d == 2 else 3)
    line = spline([(-.62, 1.16), (-.66, .98), (-.52, .74), (-.28, .58), (.06, .50), (.36, .50), (.58, .58), (.72, .76), (.82, .98)], m); b.sheet([[(x, y * .50, z) for y in q] for x, z in line], thick=.022, flip=False, **g)
    lid = np.interp(line[:, 0], [-.66, -.45, -.1, .10, .5, .82], [1.22, 1.10, .92, .62, .56, .98])
    for s in (1, -1):
        t = np.linspace(0, 1, 4 if d else 2); b.sheet([[(x, s * (.50 + .03 * u), z + max(0, h - z) * u) for u in t] for (x, z), h in zip(line, lid)], thick=.020, flip=s > 0, **g); d and b.sweep([(x, s * .535, max(z, h) + .006) for (x, z), h in zip(line, lid)], disc(.013, 6), Z, caps=(True, True), skin='gloss', slot='trim')
        d and b.sheet([[(x, s * (.55 + .05 * math.sin(math.pi * u)), z) for u in t] for x, z in ((-.78, 1.16), (-.40, 1.28), (-.02, 1.24), (.18, 1.06))], thick=.016, flip=s < 0, **dark)
    b.timber((-.52, 0, .84), (-.02, 0, .84), .94, .12, c=.02, skin='leather', slot='second'); d and b.blob((-.27, 0, .93), (.26, .46, .065), square=.4, n=14 if d == 2 else 8, seed=5, skin='leather', slot='second', wear=.3); b.sheet([[(-.58 - .05 * u, y * .46, .92 + .42 * u) for y in q] for u in np.linspace(0, 1, 5)], thick=.05, flip=True, skin='leather', slot='second')
    if d:
        for i in range(5 if d == 2 else 3): a = i * .06; b.sweep([(-.50 - a * .4, -.56, 1.05), (-.72 - a, -.57, 1.20 + a * .55), (-.80 - a, 0, 1.24 + a * .6), (-.72 - a, .57, 1.20 + a * .55), (-.50 - a * .4, .56, 1.05)], rect(.07, .034, .010 if d == 2 else 0), up=X, **dark)
    # Driver's seat on irons over the front axle, with a foot board.
    b.timber((.86, 0, 1.18), (1.26, 0, 1.18), .82, .05, skin='gloss', slot='black'); d and b.blob((1.06, 0, 1.24), (.22, .41, .055), square=.45, n=12 if d == 2 else 8, seed=6, skin='leather', slot='black'); [b.rod([(.92, s * .34, 1.16), (.84, s * .34, .95), (.78, s * .34, .80)], .014, 6, skin='iron', slot='raw') for s in (1, -1)]; [b.rod([(1.22, s * .34, 1.16), (1.30, s * .34, .90), (1.16, s * .34, .82)], .014, 6, skin='iron', slot='raw') for s in (1, -1)]
    b.sheet([[(1.20, y, .82), (1.50, y, .82), (1.70, y, .96), (1.74, y, 1.12)] for y in np.linspace(-.38, .38, 3)], thick=.02, flip=True, skin='gloss', slot='black')
    if d: b.rod([(1.24, -.42, 1.20), (1.04, -.43, 1.36), (.86, -.42, 1.22)], .010, 6, skin='iron', slot='raw'); b.rod([(1.24, .42, 1.20), (1.04, .43, 1.36), (.86, .42, 1.22)], .010, 6, skin='iron', slot='raw'); [carriage_lamp(b, .98, s * .56, 1.06, s, .22) for s in (1, -1)]
    for s in (1, -1):   # wings over the wheels
        for x, r, z, a0, a1 in ((0, .56, .50, 25, 155), (1.20, .44, .42, 25, 150)): t = np.radians(np.linspace(a0, a1, 9 if d == 2 else 4)); b.sheet([[(x + (r + .07) * math.cos(a), s * y, z + (r + .07) * math.sin(a)) for y in (.60, .78)] for a in t], thick=.012, flip=s > 0, **dark)
    b.timber((-.30, 0, .52), (.90, 0, .56), .06, .07, skin='gloss', slot='second'); return b


# ---- hearse ----
def hearse_body(d):
    """An open funeral wagon: a long deck with a moulded and lined edge, the coffin on it under flowers, a high seat in front."""
    b = Build(d, 78); g = dict(skin='gloss', slot='main', wear=.08); line = dict(skin='gloss', slot='trim', wear=.1); near = d == 2; x0, x1, w, z = -.74, 1.42, .47, 1.02
    plan = lambda o: [(x0 - o + .13, -w - o), (x1, -w - o), (x1, w + o), (x0 - o + .13, w + o), (x0 - o, w + o - .13), (x0 - o, -w - o + .13)]; at = z
    for o, h in ((0, .05), (.022, .04), (.045, .045), (.025, .035)) if d else ((.03, .17),):
        b.slab(plan(o), (0, 0, at), X, Y, h, **g); at += h
        if d: q = plan(o + .002); b.sweep([(x, y, at - .010) for x, y in [q[1], q[0], q[5], q[4], q[3], q[2]]], rect(.005, .009), Z, **line)
    # The coffin, broad at the shoulders, with bars to carry it by and white flowers on the lid.
    P = np.array([(-.62, -.15), (.72, -.285), (1.30, -.20), (1.30, .20), (.72, .285), (-.62, .15)]); lid = lambda k, m: [((x - .34) * k + .34, y * m) for x, y in P]
    b.slab(P, (0, 0, at + .02), X, Y, .30, skin='gloss', slot='black', wear=.05); b.slab(lid(1.035, 1.09), (0, 0, at + .32), X, Y, .035, skin='gloss', slot='black', wear=.05); b.slab(lid(.93, .80), (0, 0, at + .355), X, Y, .035, skin='gloss', slot='black', wear=.05)
    if d:
        for s in (1, -1):
            for u, v in ((-.46, -.02), (.10, .54), (.80, 1.16)): y = lambda x: s * (np.interp(x, P[:3, 0], -P[:3, 1]) + .012); b.rod([(u, y(u) + s * .035, at + .19), (v, y(v) + s * .035, at + .19)], .013, 7, caps=(True, True), skin='bright', slot='raw', wear=.1); [b.lathe([(.022, 0), (.022, .02), (.014, .05)], (x, y(x), at + .19), Y * s, n=8 if near else 5, skin='bright', slot='raw', wear=.1) for x in (u + .06, v - .06)]
            # Turned pins along the edge keep it from shifting.
            for x in (x0 + .16, .32, x1 - .10): b.lathe([(.026, 0), (.026, .02), (.012, .03), (.020, .06), (.020, .10), (.010, .12), (.020, .15), (0, .175)], (x, s * (w - .04), at), Z, n=8 if near else 5, skin='bright', slot='cream', wear=.1)
        b.blob((.30, 0, at + .42), (.62, .17, .07), square=.9, lumpy=.18, n=14 if near else 8, seed=4, skin='boughs', slot='raw'); r = np.random.default_rng(5)
        for _ in range(38 if near else 9): u, v = r.uniform(-.92, .92), r.uniform(-.85, .85); q = r.uniform(.030, .050) * (1 if near else 1.9); b.blob((.30 + .62 * u, .17 * v, at + .42 + .07 * math.sqrt(max(0, 1 - max(abs(u), abs(v)) ** 2)) + q * .3), (q, q, q * .55), square=1, lumpy=.35, n=6 if near else 5, seed=int(r.integers(99)), skin='cloth', slot='white', wear=0)
    # A box under the seat with a hollow front, side panels that sweep up to it, a cushion, a rail behind, and a foot board.
    b.timber((x1, 0, z + .20), (1.86, 0, z + .20), .74, .40, c=.01 if near else 0, **g); b.timber((x1 + .02, 0, z + .43), (1.96, 0, z + .43), .92, .045, c=.006 if near else 0, **g)
    for s in (1, -1): q = spline([(x1 - .02, z + .02), (x1 - .01, z + .22), (x1 + .06, z + .40), (x1 + .04, z + .62), (x1 + .16, z + .66), (x1 + .34, z + .56), (x1 + .52, z + .44), (x1 + .50, z + .22), (x1 + .62, z + .02)], 20 if near else 9); b.slab(q, (0, s * .455 + .012, 0), X, Z, .024, crease=50, **g); d and b.sweep([(x, s * .470, h) for x, h in q[1:-1]], rect(.005, .010), Y, **line)
    if d: b.blob((1.68, 0, z + .49), (.23, .42, .055), square=.45, n=12 if near else 8, seed=8, skin='leather', slot='black'); b.rod([(x1 + .06, .43, z + .62), (x1 + .02, .43, z + .78), (x1 + .02, -.43, z + .78), (x1 + .06, -.43, z + .62)], .012, 6, skin='iron', slot='raw')
    b.sheet([[(1.90, y, z + .02), (2.20, y, z + .02), (2.42, y, z + .14), (2.50, y, z + .36)] for y in np.linspace(-.40, .40, 3)], thick=.022, flip=True, **g); return b


def hat(d):
    """The driver's silk hat, over the cap that every driver wears."""
    b = Build(d, 79); n = 16 if d == 2 else 8; b.lathe([(0, .19), (.108, .19), (.112, .183), (.100, .08), (.104, .012), (.168, .004), (.170, -.004), (.10, -.006)][::-1], (0, 0, 0), Z, n=n, crease=50, skin='gloss', slot='black', wear=.05); b.lathe([(.1055, .012), (.1045, .05)], (0, 0, 0), Z, n=n, skin='cloth', slot='black'); return b


# ---- baker's wagon ----
def baker_body(d):
    """A closed box in two tiers under an arched roof that runs on over the driver's seat."""
    b = Build(d, 77); g = dict(skin='gloss', slot='main', wear=.3); t = dict(skin='gloss', slot='second', wear=.3); near = d == 2; z, mid, top = .80, 1.42, 2.04; x0, xb, x1 = -1.02, .62, 1.50; w, v = .47, .53; m = 9 if near else 5 if d else 3
    b.timber((x0, 0, z), (x1 + .06, 0, z), 2 * w - .04, .04, c=0, skin='wood', slot='raw', wear=.7); front = spline([(x1, z), (x1 - .02, z + .16), (1.22, z + .34), (1.02, mid - .06), (.98, mid)], 9 if near else 4)
    for s in (1, -1):
        b.timber((x0, s * .36, z - .05), (x1, s * .36, z - .05), .05, .07, c=.004, **t)
        b.slab([(x0, z), *front, (x0, mid)], (0, s * w + .011, 0), X, Z, .022, crease=50, **g); b.slab([(x0, mid), (xb, mid), (xb, top), (x0, top)], (0, s * v + .011, 0), X, Z, .022, **g); b.timber((x0, s * (w + .04), mid), (1.0, s * (w + .04), mid), .10, .045, c=.006 if near else 0, **t)
        if d:
            # Raised frames on both tiers.
            for a, c, lo, hi, y in ((x0 + .06, -.24, z + .09, mid - .07, w), (-.14, .56, z + .09, mid - .07, w), (x0 + .06, xb - .06, mid + .10, top - .09, v)): [b.timber((a, s * (y + .015), h), (c, s * (y + .015), h), .010, .022, c=0, **t) for h in (lo, hi)]; [b.timber((h, s * (y + .015), lo), (h, s * (y + .015), hi), .022, .010, Y, c=0, **t) for h in (a, c)]
            b.timber((x1 - .06, s * w, z + .12), (1.40, s * v, top - .02), .04, .035, Y, c=.004 if near else 0, **t); carriage_lamp(b, 1.30, s * (v + .08), z + .46, s, .20); [b.rod([(1.34, s * .42, z - .02), (1.42, s * .54, z - .20), (1.54, s * .54, z - .20), (1.57, s * .42, z - .06)], .010, 6, skin='iron', slot='raw')]
    b.slab([(-w, z), (w, z), (v, mid), (v, top), (-v, top), (-v, mid)], (x0 - .011, 0, 0), Y, Z, .022, **g); b.slab([(-v, mid - .1), (v, mid - .1), (v, top), (-v, top)], (xb - .011, 0, 0), Y, Z, .022, **g)
    if d: b.timber((x0 - .014, 0, z + .06), (x0 - .014, 0, top - .05), .014, .012, Y, c=0, **t); [b.timber((x0 - .014, s * .07, 1.36), (x0 - .014, s * .07, 1.50), .02, .03, Y, skin='bright', slot='brass') for s in (1, -1)]; [b.timber((x0 - .014, s * .06, h), (x0 - .014, s * .42, h), .012, .022, X, c=0, **t) for s in (1, -1) for h in (z + .10, mid - .08, mid + .10, top - .10)]; b.slab([(-.26, mid + .16), (.26, mid + .16), (.26, top - .14), (-.26, top - .14)], (xb + .012, 0, 0), Y, Z, .006, both=False, skin='gloss', slot='dark')
    b.sheet([[(x, y * (v + .06), top + .15 * (1 - abs(y) ** 2.2)) for y in np.linspace(-1, 1, m)] for x in np.linspace(x0 - .05, 1.52, 3)], thick=.03, flip=False, skin='canvas', slot='white', wear=.4); d and b.slab([(q * (v + .02), top + .14 * (1 - abs(q) ** 2.2)) for q in np.linspace(-1, 1, m)][::-1] + [(-v, top - .06), (v, top - .06)], (1.42, 0, 0), Y, Z, .02, **g)
    # Seat across the front, foot board turned up.
    b.timber((.66, 0, z + .46), (1.06, 0, z + .46), 2 * w - .04, .035, c=.004 if near else 0, **t); d and b.blob((.87, 0, z + .51), (.20, .43, .05), square=.45, n=12 if near else 8, seed=3, skin='leather', slot='black', wear=.6); b.sheet([[(x1, y, z), (x1 + .10, y, z + .06), (x1 + .20, y, z + .24)] for y in np.linspace(-.44, .44, 3)], thick=.02, flip=True, **t); return b


def wagon(name, title, body, front, rear, x1, track, horse, deck, size, tail, tip, seat, n=(12, 14), w=.034, spring=.10, slot='second', shaft=None, rub=False, lift=0, at=None, **more):
    f, r = (lambda d, a=a, k=k, sd=sd: light(d, a, w, k, slot, 'trim', rub, seed=sd) for a, k, sd in ((front, n[0], 3), (rear, n[1], 4)))
    parts = dict(body=body, gear=lambda d: gear(d, 71, front, rear, x1, track, slot, spring), fore=lambda d: turntable(d, 73, front, x1, track, slot, spring, shaft=shaft), front=f, rear=r) | more
    return dict(name=name, title=title, parts=parts, at=dict(body=[(0, 0, lift)]) | (at or {}), wheels=[['front', x1, track + .02, front], ['front', x1, -track - .02, front], ['rear', 0, track + .04, rear], ['rear', 0, -track - .04, rear]], radius=rear, radii=dict(front=front, rear=rear), fore=x1, turns=['fore'], horse=horse, deck=deck, size=size, tail=tail, tip=tip, seat=seat)


MODELS = [
    wagon('wagon', 'Delivery wagon', van_body, .50, .60, 1.16, .66, 2.95, [.02, .95, 1.4, .9], [4.3, 1.45, 1.6], -.85, 3.7, [.90, 0, 1.44]),
    wagon('cab', 'Closed cab', cab_body, .44, .56, 1.36, .66, 3.05, [0, 1, 1, 1], [4.5, 1.48, 2.1], -.72, 3.8, [1.22, 0, 1.34], glass=cab_glass, spring=.07, shaft=(3.42, 1.10)),
    wagon('carriage', 'Open carriage', victoria, .42, .54, 1.24, .66, 2.90, [0, 1, 1, 1], [4.4, 1.56, 1.6], -1.05, 3.65, [1.04, 0, 1.28], spring=.07, rub=True, shaft=(3.28, 1.10)),
    wagon('hearse', 'Hearse', hearse_body, .42, .60, 1.75, .62, 3.62, [0, 1, 1, 1], [5.1, 1.46, 2.3], -.80, 4.37, [1.68, 0, 1.55], spring=.09, shaft=(3.98, 1.10), hat=hat, at=dict(hat=[(1.68, 0, 2.3)])),
    wagon('bread-wagon', 'Baker’s wagon', baker_body, .42, .54, 1.30, .60, 3.08, [0, 1, 1, 1], [4.6, 1.42, 2.2], -1.08, 3.83, [.88, 0, 1.34], spring=.07, shaft=(3.45, 1.10)),
]
