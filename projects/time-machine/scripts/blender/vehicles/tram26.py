"""The later streetcar of St. John's, 1926 to 1948: a steel car on four wheels, numbers 11 to 14.

After photographs 01-13-045 (No. 11 from the right, December 1944), 01-12-009 (No. 11 from the front), 07-06-001 (No. 13, 1948) and 01-11-012
(No. 14, 1947) of the City of St. John's Archives: riveted sides, eight windows with bars outside them, bowed ends, folding doors on the left side only.
"""
import math
import numpy as np
from kit import *
from tram import WIRE, mast, truck, wheel

L, E, W = 3.58, 4.08, 1.12                                    # to the corner posts, to the middle of the bowed end, and half the width
SKIRT, FLOOR, BELT, SILL, RAIL, HEAD, EAVE, RISE = .66, .88, 1.60, 1.66, 2.11, 2.62, 2.82, .42
BOW = (W * W + (E - L) ** 2) / (2 * (E - L)); SPAN = math.asin(W / BOW)
WINDOWS = [(-2.55 + i * .6375 + .049, -2.55 + (i + 1) * .6375 - .049) for i in range(8)]; ENDS = [(2.70, 3.42), (-3.42, -2.70)]
POST, PANE = (.224, .303), (.303, .921)                       # shares of the half front, from the middle outwards
WHEELS = 1.37


def at(t, z, e=1, out=0.0):
    """A point on the bowed end `e`: t from -1 at its right corner to 1 at its left one."""
    a = t * SPAN; return v3(e * (E - BOW + (BOW + out) * math.cos(a)), e * (BOW + out) * math.sin(a), z)


def across(t, e): a = t * SPAN; return e * v3(-math.sin(a), math.cos(a), 0)


def side(b, s, **k):
    """One side as a sheet of steel, cut out for windows and, on the left, for the doors."""
    o = (0, s * (W - .01) + .02, 0); box = lambda x0, x1, z0, z1: [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]; lights = [box(x0, x1, SILL, HEAD) for x0, x1 in WINDOWS + (ENDS if s < 0 else [])]
    b.slab(box(-L, L, SKIRT, EAVE), o, X, Z, .04, holes=(lights if b.d else [box(WINDOWS[0][0], WINDOWS[-1][1], SILL, HEAD)]) + ([box(x0, x1, FLOOR + .02, HEAD) for x0, x1 in ENDS] if s > 0 and b.d else []), **k)


def body(d):
    b = Build(d, 91); g = dict(skin='gloss', slot='main', wear=.3); sash = dict(skin='gloss', slot='second', wear=.25); near = d == 2; T = np.linspace(-1, 1, 17 if near else 9 if d else 5)
    for s in (1, -1):
        side(b, s, **g); y = s * (W + .012)
        for z, h in ((BELT, .075), (SKIRT + .035, .06), (EAVE - .09, .035)) if d else (): b.timber((-L, y, z), (L, y, z), .026, h, c=.004, **g)
        if near:
            for z in (BELT - .06, BELT + .024, BELT - .024, SKIRT + .09, EAVE - .05): b.rivets([(x, s * (W + (.024 if abs(z - BELT) < .03 else .009)), z) for x in np.arange(-L + .06, L, .115) if s < 0 or z > BELT + .1 or not 2.62 < abs(x) < 3.5], Y * s, **g)
            for x in (-L + .04, L - .04, *(w[0] - .049 for w in WINDOWS[::2]), 2.60): b.rivets([(x, s * (W + .009), z) for z in np.arange(SKIRT + .16, BELT - .08, .115)], Y * s, **g)
        for x0, x1 in WINDOWS + (ENDS if s < 0 else []):
            # The upper sash is dark in every photograph; the lower one slides behind it.
            if not d: continue
            m = (x0 + x1) / 2; b.timber((x0, s * (W - .055), (RAIL + HEAD) / 2), (x1, s * (W - .055), (RAIL + HEAD) / 2), .006, HEAD - RAIL, c=0, skin='cloth', slot='black', wear=0)
            b.timber((x0, s * (W - .03), RAIL), (x1, s * (W - .03), RAIL), .035, .045, c=0, **sash)
            if near: [b.timber((x, s * (W - .035), SILL), (x, s * (W - .035), HEAD), .035, .03, Y, c=0, **sash) for x in (x0 + .017, x1 - .017)]; [b.timber((x0, s * (W - .035), z), (x1, s * (W - .035), z), .03, .035, c=0, **sash) for z in (SILL + .017, HEAD - .017)]
        if d:   # Four bars outside the lower sashes, on brackets.
            for x0, x1 in [(-2.62, 2.58)] + (ENDS if s < 0 else []): [b.rod([(x0 - .03, s * (W + .055), z), (x1 + .03, s * (W + .055), z)], .008, 6, skin='gloss', slot='grey', wear=.5) for z in (1.74, 1.845, 1.95, 2.055)]
            for x in [w[0] - .049 for w in WINDOWS] + [2.53] + ([2.69, 3.43, -2.69, -3.43] if s < 0 else []): b.timber((x, s * (W + .05), 1.71), (x, s * (W + .05), 2.085), .028, .012, Y, c=0, skin='gloss', slot='grey', wear=.5); near and [b.timber((x, s * (W + .005), z), (x, s * (W + .05), z), .028, .008, c=0, skin='gloss', slot='grey', wear=.5) for z in (1.72, 2.075)]
    b.timber((-L, 0, FLOOR - .05), (L, 0, FLOOR - .05), 2 * W - .1, .08, c=0, skin='wood', slot='dark', wear=.5); b.timber((-L, 0, FLOOR), (L, 0, FLOOR), 2 * W - .1, .02, c=0, skin='wood', slot='raw', wear=.8); b.slab([(-1.0, -W + .06), (1.0, -W + .06), (1.0, W - .06), (-1.0, W - .06)], (L - .9, 0, FLOOR + .011), X, Y, .002, both=False, skin='wood', slot='raw')
    for e in (1, -1):
        # The bowed end: dash, flared apron with an iron edge, window posts, header.
        b.sheet([[at(t, z, e, .01) for z in ((.86, 1.23, BELT) if d else (.60, BELT))] for t in T], thick=.02, flip=False, **g); b.sheet([[at(t, z, e, o) for z, o in ((HEAD, .012), (EAVE + .02, .012))] for t in T], thick=.02, flip=False, **g)
        if d: b.sheet([[at(t, z, e, o) for z, o in ((.60, .075), (.72, .045), (.875, .014))] for t in T], thick=.008, flip=False, skin='gloss', slot='grey', wear=.6); b.sweep([at(t, .585, e, .05) for t in T], rect(.07, .05), Z, skin='iron', slot='raw', wear=.2); [b.sweep([at(t, z, e, .022) for t in T], rect(.03, h), Z, **g) for z, h in ((SILL - .025, .07), (HEAD + .02, .035))]
        for s in (1, -1):
            for t0, t1, k in ((.984, 1.0, g), (.921, .984, dict(skin='gloss', slot='trim', wear=.35)), (*POST, dict(skin='gloss', slot='trim', wear=.35))): b.sheet([[at(s * t, z, e, .012) for z in (SILL, HEAD + .01)] for t in ((t0, t1) if s > 0 else (-t1, -t0))], thick=.055, flip=False, **k)
            if near: b.rivets([at(s * t, z, e, .011) for t in (.96, .26) for z in np.arange(.94, BELT - .08, .115)], at(s * .5, 0, e) - at(0, 0, e) * .7, **g)
            b.timber((e * L, e * s * (W - .02), SKIRT), (e * L, e * s * (W - .02), EAVE), .07, .07, X, c=.012 if near else 0, **g)
            if d: q = at(s * .62, 2.73, e, .02); n = unit(at(s * .62, 0, e, 1) - at(s * .62, 0, e)); b.lathe([(.055, 0), (.052, .03), (.035, .05)], q, n, n=10 if near else 6, **g); b.lathe([(.036, .048), (.024, .062), (0, .066)], q, n, n=8 if near else 5, skin='bright', slot='amber' if e > 0 else 'tail', wear=0)
        if near: b.rivets([at(t, z, e, .011) for z in (.90, BELT - .06) for t in np.arange(-.95, .97, .092)], X * e, **g)
        if not d: continue
        # Headlamp, the catcher that winds the trolley rope, hand brake, controller.
        o = at(0, 1.26, e); n = 16 if near else 8; b.lathe([(.05, 0), (.07, .05), (.145, .10), (.15, .20), (.128, .212)], o, X * e, n=n, skin='gloss', slot='black', wear=.4); b.lathe([(.130, .208), (.07, .218), (0, .222)], o, X * e, n=n, skin='bright', slot='lamp', wear=0); q = at(.285, 1.25, e, .01); u = unit(at(.285, 0, e, 1) - at(.285, 0, e)); b.lathe([(.11, 0), (.115, .05), (.11, .10), (.05, .115), (0, .118)], q, u, n=n, skin='iron', slot='raw', wear=.2)
        if near:
            b.rod([(e * 3.72, -e * .30, FLOOR), (e * 3.72, -e * .30, FLOOR + .98)], .018, 8, skin='bright', slot='brass'); b.lathe([(.16, -.012), (.17, 0), (.16, .012)], (e * 3.72, -e * .30, FLOOR + .98), Z, n=12, skin='bright', slot='brass'); b.timber((e * 3.74, e * .34, FLOOR), (e * 3.74, e * .34, FLOOR + .92), .26, .30, X, c=.02, skin='gloss', slot='black')
            # Below: hangers, the gate near the rail that drops the tray behind it, braces.
            for z, x in ((.13, 3.86), (.21, 3.88)): b.timber((e * x, -.92, z), (e * x, .92, z), .05, .035, X, c=.004, skin='wood', slot='raw', wear=.7)
            for y in (-.62, .62): b.rod([(e * 3.86, y, .11), (e * 3.84, y, .60)], .014, 6, skin='iron', slot='raw'); b.rod([(e * 3.84, y, .36), (e * 3.3, y * .9, .58)], .012, 6, skin='iron', slot='raw')
            b.rod([(e * 3.85, -.62, .38), (e * 3.85, .62, .38)], .012, 6, skin='iron', slot='raw')
        for y in np.linspace(-.72, .72, 7 if near else 3): b.timber((e * 3.45, y, .15), (e * 2.85, y, .27), .05 if near else .12, .022, c=0, skin='wood', slot='raw', wear=.7)
        # Doors on the left side, front and back, folding in the middle; a step under each.
        x0, x1 = ENDS[0 if e > 0 else 1]; m = (x0 + x1) / 2; y = W - .07
        for a, c in ((x0, m - .004), (m + .004, x1)): b.slab([(a, FLOOR + .02), (c, FLOOR + .02), (c, HEAD), (a, HEAD)], (0, y + .017, 0), X, Z, .034, holes=[[(a + .055, z0), (c - .055, z0), (c - .055, z1), (a + .055, z1)] for z0, z1 in ((1.03, 1.55), (1.66, 2.55))], **sash)
        b.rod([(m - .13, y + .06, 1.05), (m - .13, y + .06, 2.45)], .014, 7, skin='gloss', slot='white', wear=.3); b.timber((x0 - .02, W + .06, .42), (x1 + .02, W + .06, .42), .26, .03, c=.004, skin='wood', slot='raw', wear=.8); b.sheet([[(x, W + .014, z) for z in (.52, .86)] for x in (x0 - .05, x1 + .05)], thick=.008, flip=True, skin='gloss', slot='grey', wear=.7); [b.timber((x, W - .02, .42), (x, W - .02, .70), .05, .02, X, c=0, skin='iron', slot='raw') for x in (x0, x1)]
    if d:   # Benches along both sides, rails to hold on by, and a lit ceiling.
        for s in (1, -1): b.timber((-2.5, s * .82, FLOOR + .42), (2.5, s * .82, FLOOR + .42), .44, .07, c=.02 if near else 0, skin='leather', slot='brown'); b.timber((-2.5, s * 1.02, FLOOR + .58), (2.5, s * 1.02, FLOOR + .58), .05, .28, c=0, skin='wood', slot='varnish'); b.timber((-2.5, s * .66, FLOOR + .2), (2.5, s * .66, FLOOR + .2), .03, .38, c=0, skin='wood', slot='varnish'); b.rod([(-2.6, s * .55, 2.60), (2.6, s * .55, 2.60)], .014, 6, skin='bright', slot='raw')
        b.sheet([[(x, y, EAVE + .02 + .20 * (1 - (y / W) ** 2)) for y in np.linspace(-W + .05, W - .05, 5)] for x in (-L, L)], flip=True, skin='gloss', slot='inside', wear=0)
    return b


def roof(d):
    """A smooth roof of painted canvas, rounded down over the ends, with a walk along it and a trolley pole for each way of running."""
    b = Build(d, 92); n, m = ((23, 13), (13, 7), (9, 5))[2 - d]; q = np.sin(np.linspace(-1, 1, m) * math.pi / 2); u = np.sign(v := np.linspace(-1, 1, n)) * np.abs(v) ** .62; rows = []; r = BOW + .07
    top = lambda x, y, X1: EAVE + .01 + RISE * (1 - abs(y / (W + .06)) ** 2.5) * (1 - (1 - min(1, max(0, X1 - abs(x)) / .85)) ** 2.4)
    for i in u: rows.append([(i * (X1 := E - BOW + math.sqrt(r * r - (k * (W + .06)) ** 2)), k * (W + .06), top(i * X1, k * (W + .06), X1)) for k in q])
    b.sheet(rows, thick=.03, flip=False, skin='canvas', slot='grey', wear=.35); edge = np.array([p[0] for p in rows] + rows[-1][1:-1] + [p[-1] for p in rows[::-1]] + rows[0][::-1][1:-1]); d and b.sweep(np.concatenate([edge, edge[:1]]) - (0, 0, .018), rect(.03, .055), Z, skin='gloss', slot='main', wear=.3)
    z = EAVE + RISE + .02
    if d: [b.timber((-1.6, y, z + .05), (2.0, y, z + .05), .13, .025, c=.003, skin='wood', slot='raw', wear=.6) for y in (-.09, .09)]; [b.timber((x, -.24, z + .015), (x, .24, z + .015), .05, .04, X, c=0, skin='wood', slot='raw') for x in np.linspace(-1.5, 1.9, 6 if d == 2 else 3)]
    mast(b, z + .06)
    if d:   # The other pole lies hooked down along the roof.
        b.rod([(.75, .02, z + .15), (2.4, .02, z + .14), (3.72, .02, z + .02)], .020, 6, scale=[1.2, .9, .7], caps=(True, True), skin='iron', slot='raw', wear=.2); b.timber((3.3, -.08, z - .04), (3.3, .12, z - .04), .05, .10, X, c=0, skin='iron', slot='raw'); b.rod([(3.72, .02, z + .02), (E + .06, .22, EAVE - .1), (E + .12, .40, 1.34)], .007, 4, skin='rope', slot='raw', uv='rope')
    return b


def number(n):
    """Its number, painted on both sides and below each headlamp."""
    def make(d):
        b = Build(d, 93)
        if d:
            for e in (1, -1): b.letters(n, at(.10, .985, e, .016), across(.10, e), Z, .165, skin='gloss', slot='white', wear=.3); b.letters(n, (.62 * e, -e * (W + .0125), .985), X * e, Z, .15, skin='gloss', slot='white', wear=.3)
        else: b.sheet([[(9e-3 * i, 9e-3 * j, .7) for j in (0, 1)] for i in (0, 1)], skin='gloss', slot='main')
        return b
    return make


def boards(right, left):
    """Two adverts on the dash at each end, one either side of the lamp."""
    def make(d):
        b = Build(d, 94)
        for e in (1, -1):
            for t, (name, w, h) in ((-.61, right), (.61, left)): b.board(name, at(t, 1.24, e, .03), across(t, e), Z, w, h); d == 2 and b.board(name, at(t, 1.24, e, .022), across(t, e), Z, w + .02, h + .02, skin='wood', slot='dark')
        return b
    return make


def seals(d):
    """What No. 11 had on its side in December 1944."""
    b = Build(d, 95); k = dict(skin='gloss', slot='white', wear=.2); y = -W - .0125; b.letters('BUY T.B. CHRISTMAS SEALS', (.72, y, 1.24), X, Z, .23, face='Arial Rounded Bold', **k) if d else b.slab([(-1.2, 1.16), (2.7, 1.16), (2.7, 1.31), (-1.2, 1.31)], (0, y, 0), X, Z, .001, both=False, skin='gloss', slot='grey')
    c, s = math.cos(.14), math.sin(.14); a, u = v3(c, 0, -s), v3(s, 0, c); o = v3(-2.05, y - .004, 1.12); b.slab([(-.22, -.34), (.22, -.34), (.22, .34), (-.22, .34)], o, a, u, .003, both=False, **k)
    if d: [b.slab([(x - w / 2, z - h / 2), (x + w / 2, z - h / 2), (x + w / 2, z + h / 2), (x - w / 2, z + h / 2)], o - Y * .004, a, u, .002, both=False, skin='gloss', slot='red', wear=.1) for x, z, w, h in ((0, 0, .055, .50), (0, .14, .26, .05), (0, .03, .26, .05))]
    return b


def glass(d):
    b = Build(d, 96); k = dict(skin='gloss', slot='raw')
    for s in (1, -1):
        for x0, x1 in (WINDOWS + (ENDS if s < 0 else []) if d else [(WINDOWS[0][0], WINDOWS[-1][1])]): b.slab([(x0, SILL), (x1, SILL), (x1, HEAD), (x0, HEAD)], (0, s * (W - .03), 0), X, Z, .004, both=False, **k)
    for e in (1, -1):
        for t0, t1 in ((-PANE[1], -PANE[0]), (-POST[0], POST[0]), PANE): b.sheet([[at(t, z, e, -.01) for z in (SILL, HEAD)] for t in np.linspace(t0, t1, 4 if d == 2 else 2)], flip=False, **k)
        x0, x1 = ENDS[0 if e > 0 else 1]; m = (x0 + x1) / 2; d and [b.slab([(a + .05, z0), (c - .05, z0), (c - .05, z1), (a + .05, z1)], (0, W - .07, 0), X, Z, .004, both=False, **k) for a, c in ((x0, m), (m, x1)) for z0, z1 in ((1.03, 1.55), (1.66, 2.55))]
    return b


ADS = dict(coal=('coal', .47, .62), ale=('ale', .63, .60), petrol=('petrol', .57, .62), cash=('cash', .60, .53))
MODELS = [dict(name='tram-26', title='Streetcar', parts=dict(body=body, roof=roof, truck=lambda d: truck(d, WHEELS), wheel=wheel, glass=glass, no11=number('11'), no13=number('13'), no14=number('14'), ads11=boards(ADS['coal'], ADS['ale']), ads13=boards(ADS['coal'], ADS['petrol']), ads14=boards(ADS['cash'], ADS['ale']), seals=seals),
               wheels=[['wheel', x, y] for x in (WHEELS, -WHEELS) for y in (.55, -.55)], radius=.42, size=[8.3, 2.4, 3.3], tail=-4.2, tip=4.2, wire=WIRE, seat=[3.42, .34, .9])]
