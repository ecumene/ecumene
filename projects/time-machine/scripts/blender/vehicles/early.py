"""The first motor vehicles of these streets, and the bicycle, after photographs in the Geography Collection of Memorial University.

3894: an open touring car of about 1905, driver on the right, pale tyres on twelve-spoked wheels, brass lamps, a deep tub of a back seat. 2766: Ford cars and a van in
Springdale Street. 2800: a British lorry with an open cab carrying relief goods in 1929. 2901: a lorry of about 1930 with a closed cab and a long low body. 2790: a bicycle.
"""
import math
import numpy as np
from bodywork import *
from kit import *
from wheels import *

HIDE, BRASS = dict(skin='leather', slot='black', wear=.3), dict(skin='bright', slot='brass', wear=.3)


def bonnet(b, x0, x1, w0, w1, z0, t0, t1, e=.42, slot='main', louvres=0):
    """A lifting bonnet drawn from the scuttle to the radiator."""
    n, m = (7, 13) if b.d == 2 else (3, 7) if b.d else (2, 5); th = np.linspace(0, math.pi, m); rows = [[(x0 + (x1 - x0) * u, (w0 + (w1 - w0) * u) * np.sign(math.cos(a)) * abs(math.cos(a)) ** e, z0 + ((t0 + (t1 - t0) * u) - z0) * max(0, math.sin(a)) ** e) for a in th] for u in np.linspace(0, 1, n)]; b.sheet(rows, flip=True, skin='gloss', slot=slot, wear=.2)
    if b.d == 2:
        for i in range(louvres):
            x = x0 + (x1 - x0) * (.25 + .55 * i / max(1, louvres - 1)); w = w0 + (w1 - w0) * (x - x0) / (x1 - x0); [b.timber((x, s * (w + .001), z0 + .08), (x, s * (w + .001), z0 + (t0 - z0) * .62), .012, .010, up=v3(0, s, 0), c=0, skin='gloss', slot='black') for s in (1, -1)]
        for x in (x0 + .01, x1 - .01): u = (x - x0) / (x1 - x0); b.sweep([(x, (w0 + (w1 - w0) * u + .003) * np.sign(math.cos(a)) * abs(math.cos(a)) ** e, z0 + (t0 + (t1 - t0) * u - z0 + .003) * max(0, math.sin(a)) ** e) for a in th], rect(.02, .004), up=X, caps=(False, False), skin='gloss', slot=slot)


def radiator(b, x, w, z0, z1, k, cap=True, e=.40):
    """A shell with a dark honeycomb in it."""
    th = np.linspace(0, math.pi, 13 if b.d == 2 else 7); arc = [(w * np.sign(math.cos(a)) * abs(math.cos(a)) ** e, z0 + (z1 - z0) * max(0, math.sin(a)) ** e) for a in th]; b.slab(arc, (x - .06, 0, 0), Y, Z, .055, skin='iron', slot='black', wear=0); b.sweep([(x - .02, y, z) for y, z in arc + arc[:1]], rect(.07, .035, .008 if b.d == 2 else 0), up=X, caps=(False, False), **k)
    if b.d == 2: [b.timber((x - .003, -w * .86, z), (x - .003, w * .86, z), .004, .006, X, c=0, skin='iron', slot='grey') for z in np.linspace(z0 + .06, z1 - .08, 9)]
    if cap and b.d: b.lathe([(.028, 0), (.028, .035), (.018, .045), (0, .045)], (x - .03, 0, z1 + .012), Z, n=8, **k)


def drum(b, x, y, z, r, k, deep=.14, slot='lamp'):
    """A headlamp on a forked post."""
    for s in (1, -1): b.lathe([(.02, -deep), (r * .7, -deep * .9), (r, -deep * .2), (r * 1.08, 0), (r * 1.02, .015)], (x, s * y, z), X, n=16 if b.d == 2 else 8, crease=50, **k); b.lathe([(r * .98, .006), (0, .022)], (x, s * y, z), X, n=14 if b.d == 2 else 7, skin='bright', slot=slot, wear=0); b.d and b.rod([(x - deep * .4, s * y, z - r), (x - deep * .4, s * y * .9, z - r - .16)], .014, 5, **DARK)


def tub(b, plan, z0, z1, flare=.03, slot='main', back=0.0, rim=True):
    """A body side bent round the seats. `plan` is half of it, from the front to the middle of the back; `back` is how much higher it stands behind."""
    n = (25, 13, 7)[2 - b.d]; p = spline([(x, y) for x, y in plan], n); p = np.concatenate([p, p[::-1][1:] * [1, -1]]); xs = p[:, 0]; hi = back * np.clip((xs.max() - xs) / (xs.max() - xs.min()), 0, 1) ** 3; q = (0, .25, .6, 1) if b.d else (0, 1); c = [xs.mean(), 0]; f = lambda i, u: 1 + (flare * math.sin(u * 1.8)) / max(.3, np.linalg.norm(p[i] - c)); rows = [[(c[0] + (p[i, 0] - c[0]) * f(i, u), p[i, 1] * f(i, u), z0 + (z1 + hi[i] - z0) * u) for u in q] for i in range(len(p))]
    b.sheet(rows, flip=False, thick=.022, skin='gloss', slot=slot, wear=.2); rim and b.sweep([r[-1] for r in rows], disc(.017, 6 if b.d == 2 else 3), caps=(False, False), **HIDE)


def seat(b, x, z, w, y=0.0, deep=.46, tall=.44, k=HIDE):
    """A buttoned seat: cushion and back, pleated when close."""
    b.timber((x - deep / 2, y, z - .07), (x + deep / 2, y, z - .07), w, .15, c=.03 if b.d == 2 else 0, **k); n = 25 if b.d == 2 else 3; ys = np.linspace(-w / 2, w / 2, n); pl = lambda u: .012 * abs(math.cos(u * 26)) if b.d == 2 else 0; b.sheet([[(x - deep / 2 + .05 - .13 * v - pl(u) * (1 - v * .3), y + u, z + tall * v) for v in ((0, .15, .5, .85, 1) if b.d == 2 else (0, 1))] for u in ys], thick=.10, flip=True, **k)


def wheel_column(b, x, y, z, foot, r=.20, tilt=.62):
    """Steering wheel on its column. `foot` is where the column ends below."""
    if not b.d: return
    o, ax = v3(x, y, z), unit(np.asarray(foot, float) - (x, y, z)); a = unit(np.cross(ax, Y)); b.sweep([o + r * (math.cos(q) * a + math.sin(q) * Y) for q in np.linspace(0, 2 * math.pi, 19 if b.d == 2 else 9)], disc(.013, 6 if b.d == 2 else 4), up=ax, caps=(False, False), skin='rubber', slot='dark'); [b.rod([o + r * e, o + ax * .03, o - r * e], .008, 4, **DARK) for e in (a, Y)]; b.rod([o, foot], .018, 6, **DARK)


def screen(b, x, w, z0, z1, k, lean=0.0):
    """The frame of a flat windscreen in two halves."""
    m = (z0 + z1) / 2; at = lambda z: x - lean * (z - z0); [b.rod([(at(z0) , s * w, z0 - .06), (at(z1), s * w, z1)], .013, 5, **k) for s in (1, -1)]; [b.rod([(at(z), -w, z), (at(z), w, z)], .010, 5, **k) for z in (z0, m, z1)]


def boards(b, x0, x1, y0, y1, z):
    [b.timber((x0, s * (y0 + y1) / 2, z), (x1, s * (y0 + y1) / 2, z), y1 - y0, .035, c=.004 if b.d == 2 else 0, skin='wood', slot='dark', wear=.4) for s in (1, -1)]; b.d and [b.sheet([[(x, s * (y0 - .09), z + .24), (x, s * y0, z)] for x in (x0 + .02, x1 - .02)], flip=s < 0, thick=.006, **BLACK) for s in (1, -1)]


# ---- about 1905 ----
def car05(d):
    b = Build(d, 201); r, wb = .42, 2.35; [b.timber((-.55, s * .36, .60), (2.45, s * .36, .60), .05, .11, c=0, skin='gloss', slot='second') for s in (1, -1)]; underneath(b, wb, .68, r, -.45, 2.35)
    bonnet(b, 1.52, 2.20, .33, .31, .66, 1.10, 1.06, .34, louvres=9); radiator(b, 2.29, .32, .62, 1.10, BRASS); b.timber((1.50, 0, .98), (1.50, 0, 1.00), .03, .84, X, c=0, skin='gloss', slot='main'); b.timber((1.50, -.42, .90), (1.50, .42, .90), .035, .52, c=.006, **GLOSS)
    drum(b, 2.44, .43, .88, .115, BRASS, .20); [b.timber((1.56, s * .50, 1.06), (1.56, s * .50, 1.24), .12, .12, X, c=.01 if d == 2 else 0, **BRASS) or b.lathe([(.05, 0), (.03, .05), (.02, .09), (0, .09)], (1.56, s * .50, 1.24), Z, n=8, **BRASS) or b.timber((1.622, s * .50, 1.09), (1.622, s * .50, 1.21), .08, .004, X, c=0, skin='bright', slot='lamp', wear=0) for s in (1, -1)]
    b.timber((.30, 0, .70), (1.50, 0, .70), .86, .10, c=0, **GLOSS); b.timber((.40, 0, .82), (1.06, 0, .82), .92, .20, c=.02 if d == 2 else 0, **GLOSS)
    for s in (1, -1):    # two bucket seats
        y = s * .24; a = np.linspace(-1.9, 1.9, 13 if d == 2 else 5); top = lambda q: 1.46 - .16 * (q / 1.9) ** 2; b.sheet([[(.72 - .27 * math.cos(q) * (1 + .12 * v), y + .23 * math.sin(q) * (1 + .06 * v), .92 + (top(q) - .92) * v) for v in (0, .5, 1)] for q in a], thick=.05, flip=False, **HIDE); b.sheet([[(.72 - .285 * math.cos(q) * (1 + .12 * v), y + .245 * math.sin(q) * (1 + .06 * v), .90 + (top(q) - .90) * v) for v in (0, .5, 1)] for q in a], flip=False, **GLOSS); b.blob((.78, y, .94), (.26, .22, .08), square=.5, **HIDE)
    tub(b, [(.42, .50), (.10, .57), (-.30, .58), (-.56, .50), (-.68, .30), (-.72, 0)], .72, 1.26, .10, back=.24); seat(b, -.30, 1.02, .92, deep=.46, tall=.42); b.timber((-.5, 0, .72), (.40, 0, .72), .96, .06, c=0, **GLOSS)
    wing(b, [(2.86, .66), (2.72, .82), (2.48, .92), (2.24, .92), (2.02, .80), (1.86, .60), (1.76, .46)], .50, .80, slot='black'); wing(b, [(.56, .46), (.46, .60), (.32, .80), (.08, .93), (-.14, .94), (-.36, .84), (-.48, .70)], .50, .80, slot='black'); boards(b, .52, 1.80, .46, .74, .42)
    wheel_column(b, 1.16, -.26, 1.28, (1.62, -.26, .66)); d and [b.rod([(1.12, -.50, .66), (1.06, -.53, 1.10)], .012, 5, **BRASS), b.rod([(1.22, -.50, .66), (1.18, -.53, 1.02)], .012, 5, **BRASS)]; plate_back(b, -.76, .62, 1); return b


def plate_back(b, x, z, cell, front=False):
    if b.d: u, v = (cell % 4) / 4, 1 - (cell // 4 + 1) / 8; e = 1 if front else -1; b.put([(x, e * .14 * a, z + .07 * c) for a, c in ((1, 1), (-1, 1), (-1, -1), (1, -1))], np.tile((e, 0, 0), (4, 1)), [(u + .25, v + .125), (u, v + .125), (u, v), (u + .25, v)], [(0, 1, 2), (0, 2, 3)], skin='plates', slot='raw')


# ---- the Ford years ----
WB, RT = 2.54, .385
def ford(b, k=BLACK, bon=(1.62, 2.34)):
    """Chassis, bonnet, mudguards, lamps and running boards shared by the light cars of the 1910s and 1920s."""
    d = b.d; [b.timber((-.45, s * .30, .56), (2.42, s * .30, .56), .05, .09, c=0, **DARK) for s in (1, -1)]; underneath(b, WB, .70, RT, -.4, 2.3, False); d and [b.sweep([(x, s * .55, RT + .02), (x, s * .3, RT + .13), (x, 0, RT + .16)], rect(.05, .04), up=X, **DARK) for x in (0, WB) for s in (1, -1)]
    bonnet(b, *bon, .34, .27, .66, 1.12, 1.07, .46, louvres=6); radiator(b, 2.42, .27, .60, 1.10, k if k is not BLACK else dict(skin='gloss', slot='black')); drum(b, 2.58, .36, .90, .105, BLACK)
    wing(b, [(3.0, .60), (2.90, .76), (2.70, .865), (2.50, .875), (2.30, .80), (2.10, .61), (1.96, .47), (1.84, .43)], .54, .85, slot='black'); wing(b, [(.50, .43), (.43, .52), (.31, .73), (.12, .86), (-.06, .875), (-.26, .81), (-.41, .65), (-.46, .50)], .54, .85, slot='black'); boards(b, .46, 1.88, .58, .84, .42); plate_back(b, 2.50, .52, 3, True)


def tourer(d):
    b = Build(d, 202); ford(b); tub(b, [(1.62, .34), (1.50, .47), (1.30, .56), (.80, .575), (.0, .59), (-.34, .57), (-.50, .46), (-.56, .25), (-.57, 0)], .66, 1.16, .03, back=.05); b.timber((-.45, 0, .68), (1.28, 0, .68), 1.04, .04, c=0, skin='wood', slot='dark'); b.timber((1.56, 0, 1.02), (1.62, 0, 1.02), .80, .30, c=0, **BLACK)
    seat(b, .90, .94, 1.06); seat(b, -.18, .96, 1.04, tall=.46); wheel_column(b, 1.16, -.28, 1.22, (1.60, -.28, .72)); screen(b, 1.50, .47, 1.20, 1.84, BLACK, .04)
    if d == 2: [b.strap([(x, s * .592, .70), (x, s * .600, 1.13)], .006, .003, up=v3(0, s, 0), skin='rubber', slot='black', wear=0) for x in (.62, 1.14, -.05, .42) for s in (1, -1)]; [b.rod([(x, s * .605, 1.06), (x + .08, s * .615, 1.06)], .007, 5, **BLACK) for x in (.66, .0) for s in (1, -1)]
    # Hood, up, with its back curtain.
    path = [(1.52, 1.86), (1.0, 1.93), (.3, 1.955), (-.30, 1.925), (-.62, 1.80), (-.70, 1.50), (-.66, 1.20)]; p = spline(path, 15 if d == 2 else 7); m = 11 if d == 2 else 5; rows = []
    for i, (x, z) in enumerate(p): k = np.clip((-.30 - x) / .3, 0, 1); a = np.linspace(-1, 1, m); rows.append([(x + .16 * k * abs(q) ** 6, .62 * q, z - (.17 * abs(q) ** 7 + .02 * q * q) * (1 - k)) for q in a])
    b.sheet(rows, thick=.008, flip=True, skin='canvas', slot='black', wear=.4); [b.sheet([[(x, s * .615, z) for z in (1.20, 1.52, 1.86)] for x in (-.52, -.2, .16)], thick=.006, flip=s > 0, skin='canvas', slot='black', wear=.4) for s in (1, -1)]
    if d: [b.rod([(.28, s * .60, 1.20), (x, s * .60, z)], .010, 5, **BLACK) for x, z in ((.95, 1.88), (.32, 1.91), (-.25, 1.88)) for s in (1, -1)]; [b.rod([(1.48, s * .50, 1.84), (.95, s * .60, 1.88)], .008, 5, **BLACK) for s in (1, -1)]; w = Build(d, 9); tyre(w, .385, .085, .30, 26 if d == 2 else 12, 3); b.add(w, place(x=-.80, z=.86, yaw=90)); [b.rod([(-.55, s * .16, .66), (-.80, s * .16, .60)], .012, 5, **DARK) for s in (1, -1)]
    plate_back(b, -.86, .60, 2); return b


def tourer_glass(d): b = Build(d, 203); b.sheet([[(1.50 - .04 * (z - 1.2), y, z) for z in (1.21, 1.83)] for y in (-.46, .46)], flip=False, skin='gloss', slot='raw'); return b


def van20(d):
    """The light delivery van of the 1920s: the same car under a boarded box with an open-sided cab."""
    b = Build(d, 204); ford(b); g = dict(skin='paint', slot='main', wear=.15); x0, x1 = -.86, .78; [b.timber((x0, s * .62, 1.24), (x1, s * .62, 1.24), .03, 1.14, c=0, **g) for s in (1, -1)]; b.timber((x0, 0, .68), (1.58, 0, .68), 1.24, .05, c=0, **g); b.timber((x1 - .02, 0, 1.24), (x1 + .01, 0, 1.24), 1.22, 1.14, c=0, **g); b.timber((x0 - .01, 0, 1.24), (x0 + .02, 0, 1.24), 1.22, 1.14, c=0, **g)
    m = 9 if d == 2 else 5; b.sheet([[(x, y, 1.80 + .10 * (1 - (y / .68) ** 2)) for y in np.linspace(-.68, .68, m)] for x in (x0 - .05, 1.62)], thick=.025, flip=True, skin='canvas', slot='grey', wear=.4)
    if d: [b.timber((x, s * .642, .72), (x, s * .642, 1.80), .035, .02, up=v3(0, s, 0), c=0, **(g | dict(slot='second'))) for x in (x0 + .03, (x0 + x1) / 2, x1 - .03) for s in (1, -1)]; [b.timber((x0, s * .642, z), (x1, s * .642, z), .02, .035, c=0, **(g | dict(slot='second'))) for z in (.74, 1.18, 1.78) for s in (1, -1)]; b.timber((x0 - .022, 0, .72), (x0 - .022, 0, 1.78), .03, .012, X, c=0, **(g | dict(slot='second')))
    [b.timber((1.0, s * .60, .90), (1.56, s * .50, .90), .025, .42, c=0, **g) for s in (1, -1)]; [b.timber((1.52, s * .50, 1.10), (1.50, s * .56, 1.80), .05, .05, X, c=0, **g) for s in (1, -1)]; b.timber((1.56, 0, .92), (1.62, 0, .92), .82, .50, c=0, **BLACK); seat(b, 1.02, .94, 1.0, tall=.36); wheel_column(b, 1.26, -.28, 1.22, (1.62, -.28, .72), r=.18); screen(b, 1.54, .47, 1.18, 1.78, BLACK); plate_back(b, x0 - .03, .60, 5); return b


def van_glass(d): b = Build(d, 205); b.sheet([[(1.54, y, z) for z in (1.19, 1.77)] for y in (-.46, .46)], flip=False, skin='gloss', slot='raw'); return b


# ---- lorries ----
def lorry20(d):
    """An open-cab lorry on solid tyres, after the lorry with relief goods of 1929."""
    b = Build(d, 206); r, wb = .43, 3.4; [b.timber((-1.35, s * .42, .74), (4.05, s * .42, .74), .07, .16, c=0, **DARK) for s in (1, -1)]; underneath(b, wb, .74, r, -1.1, 3.9); bonnet(b, 2.86, 3.86, .42, .36, .84, 1.44, 1.40, .30, louvres=12); radiator(b, 3.98, .38, .72, 1.46, dict(skin='gloss', slot='second'), e=.28); drum(b, 4.02, .56, 1.12, .11, BLACK)
    wing(b, [(3.98, .74), (3.84, .92), (3.62, 1.02), (3.32, 1.03), (3.06, .92), (2.90, .72), (2.82, .56)], .56, .92, slot='second'); boards(b, 1.98, 2.84, .54, .90, .54)
    arc = [(.66 * np.sign(math.cos(a)) * abs(math.cos(a)) ** .45, .84 + .70 * max(0, math.sin(a)) ** .45) for a in np.linspace(0, math.pi, 13 if d == 2 else 7)]; b.sheet([[(x, y, z) for y, z in arc] for x in (2.58, 2.88)], thick=.02, flip=True, **GLOSS); b.slab(arc, (2.88, 0, 0), Y, Z, .02, **GLOSS); [b.timber((1.92, s * .66, 1.12), (2.36, s * .66, 1.12), .03, .56, c=0, **GLOSS) for s in (1, -1)]; b.timber((1.92, 0, .84), (2.86, 0, .84), 1.32, .05, c=0, skin='wood', slot='dark'); b.timber((1.90, 0, 1.18), (1.94, 0, 1.18), 1.34, .70, c=0, **GLOSS); b.timber((1.96, 0, 1.0), (2.36, 0, 1.0), 1.28, .30, c=0, **GLOSS); seat(b, 2.18, 1.24, 1.24, tall=.36)
    wheel_column(b, 2.52, -.34, 1.50, (2.88, -.34, .90), r=.23); d and [b.rod([(2.40, -.72, .86), (2.34, -.74, 1.34)], .013, 5, **DARK), b.rod([(2.50, -.72, .86), (2.46, -.74, 1.26)], .013, 5, **DARK)]
    z = 1.10; k = dict(skin='wood', slot='raw', wear=.6); [b.timber((-1.75, s * .42, .92), (1.80, s * .42, .92), .09, .20, c=0, skin='wood', slot='dark') for s in (1, -1)]; n = 9 if d == 2 else 1; w = 2.0 / n; [b.timber((-1.95, -1 + w * (i + .5), z - .02), (1.84, -1 + w * (i + .5), z - .02), w - (.008 if n > 1 else 0), .04, c=.003 if d == 2 else 0, **k) for i in range(n)]; [b.timber((x, -.98, z - .07), (x, .98, z - .07), .08, .07, X, c=0, **k) for x in ((-1.7, -.8, .1, 1.0, 1.7) if d else (-1.6, 1.6))]
    p = dict(skin='paint', slot='second', wear=.5); [b.timber((-1.96, s * 1.01, z - .05), (1.86, s * 1.01, z - .05), .03, .13, c=0, **p) for s in (1, -1)]; b.timber((1.84, 0, z + .16), (1.88, 0, z + .16), 1.96, .34, c=0, **p); b.timber((-1.97, 0, z - .05), (-1.94, 0, z - .05), 2.0, .13, c=0, **p); plate_back(b, 4.06, 1.02, 6, True); d and b.timber((-1.985, -.80, .92), (-1.985, -.66, .92), .03, .10, X, c=0, skin='bright', slot='tail', wear=0); return b


L30 = Car(3.45, .40, 0, .74, [(1.36, .70), (1.42, .73), (1.8, .74), (2.32, .72), (2.62, .56), (3.2, .40), (3.72, .32), (3.78, .30)], [(1.36, 1.28), (2.3, 1.28), (2.8, 1.22), (3.72, 1.18), (3.78, 1.14)], [(1.36, .02), (2.3, .05), (2.7, .10), (3.6, .09), (3.78, .05)], (1.40, 1.44, 2.18, 2.30), (1.96, .66), low=.60, mid=.95, tuck=.02, bevel=.09, inset=.05, bulge=(.02, .02), dome=.09)
def lorry30(d):
    """A lorry of about 1930 with a closed cab and a long, low-sided body."""
    c = L30; b = Build(d, 207); c.shell(b); c.cabin(b, [], solid=[(1.40, 1.58)]); r, wb = c.r, c.wb; [b.timber((-1.55, s * .42, .66), (3.85, s * .42, .66), .06, .15, c=0, **DARK) for s in (1, -1)]; underneath(b, wb, .72, r, -1.2, 3.7); b.timber((1.40, 0, .62), (2.4, 0, .62), 1.36, .05, c=0, skin='rubber', slot='black'); b.timber((2.12, 0, 1.18), (2.30, 0, 1.18), 1.24, .14, c=0, skin='gloss', slot='dark'); seat(b, 1.72, 1.0, 1.26, deep=.44, tall=.46); wheel_column(b, 1.98, -.30, 1.32, (2.30, -.30, .74), r=.19)
    b.sheet([[(2.30 + .02 + .16 * t, y, 1.86 - .07 * t) for t in (0, 1)] for y in (-.66, .66)], thick=.015, flip=True, **GLOSS); radiator(b, 3.86, .30, .66, 1.20, CHROME, e=.36); drum(b, 3.86, .44, 1.0, .115, CHROME)
    wing(b, [(3.96, .56), (3.88, .72), (3.68, .86), (3.42, .89), (3.14, .80), (2.86, .58), (2.62, .46), (2.42, .44)], .46, .92, slot='second'); boards(b, 1.46, 2.46, .56, .90, .44); b.sweep([(4.10 - .05 * q * q, q * .90, .50) for q in np.linspace(-1, 1, 7 if d else 3)], rect(.02, .06), Z, **DARK); [b.timber((x, s * (.74 + .003), .62), (x, s * (.74 + .003), 1.26), .006, .004, up=v3(0, s, 0), c=0, skin='rubber', slot='black', wear=0) for x in (1.56, 2.28) for s in (1, -1)] if d == 2 else None; c.handles(b, [1.62], q=.80)
    p = dict(skin='paint', slot='main', wear=.2); z = .92; x0, x1 = -1.75, 1.34; [b.timber((x0 + .1, s * .42, .80), (x1 - .05, s * .42, .80), .08, .14, c=0, skin='wood', slot='dark') for s in (1, -1)]; b.timber((x0, 0, z - .03), (x1, 0, z - .03), 1.86, .05, c=0, skin='wood', slot='raw', wear=.6); [b.timber((x0, s * .93, z + .16), (x1, s * .93, z + .16), .035, .42, c=.004 if d == 2 else 0, **p) for s in (1, -1)]; [b.timber((x, 0, z + .16), (x + .035, 0, z + .16), 1.86, .42, c=0, **p) for x in (x0, x1 - .035)]; d and [b.timber((x, s * .955, z - .05), (x, s * .955, z + .37), .05, .02, up=v3(0, s, 0), c=0, skin='iron', slot='black') for x in (x0 + .1, -.6, .4, x1 - .1) for s in (1, -1)]
    wing(b, [(.62, .52), (.50, .70), (.26, .86), (0, .895), (-.28, .85), (-.50, .68), (-.60, .50)], .70, 1.0, slot='second'); plate_back(b, 3.98, .66, 7, True); plate_back(b, x0 - .02, .74, 7); return b


def lorry30_glass(d): b = Build(d, 208); L30.glass(b, [(1.60, 2.28)]); return b


def disc30(d, r=.40, w=.15, back=False):
    b = pressed(d, r, w, .25, slot='second', cap=None, dish=.05, bolts=5, style='open', seed=209)
    if d == 2: [b.slab([(.045 * math.cos(q) * 1.1, .035 * math.sin(q)) for q in np.linspace(0, 2 * math.pi, 9)[:-1]], (math.cos(a) * .175, .030, math.sin(a) * .175), v3(-math.sin(a), 0, math.cos(a)), v3(-math.cos(a), 0, -math.sin(a)), .003, both=False, skin='rubber', slot='black', wear=0) for a in np.arange(6) * math.pi / 3]
    if back: b.add(pressed(max(0, d - 1), r, w, .25, slot='second', cap=None, dish=0, seed=7), place(y=-w * 1.15))
    return b


# ---- bicycle ----
def bicycle(d):
    """A gentleman's roadster of the 1890s and after. The wheels are parts of their own; the frame stands upright."""
    b = Build(d, 210); r, wb = .345, 1.10; t = lambda *p, q=.0135, k=BLACK: b.rod(list(p), q, 8, **k); hub, crank, seat_, head, low = (0, 0, r), (.43, 0, .285), (.30, 0, .80), (.87, 0, .84), (.905, 0, .70)
    t(crank, seat_); t(seat_, head); t(crank, low, q=.015); t(low, (.86, 0, .90), q=.017); t(seat_, (.275, 0, .90), q=.012, k=CHROME)
    for s in (1, -1): t((0, s * .055, r), (.40, s * .035, .285), q=.008); t((0, s * .055, r), (.30, s * .020, .79), q=.007); t((.912, s * .045, .69), (1.04, s * .052, .44), (wb, s * .052, r), q=.010)
    if d:
        b.sweep([(.905, -.045, .69), (.905, .045, .69)], rect(.03, .02), **BLACK); t((.86, 0, .90), (.845, 0, .98), q=.012, k=CHROME); b.rod(spline([(.66, .27, .93), (.78, .28, .955), (.87, .20, .975), (.875, 0, .975), (.87, -.20, .975), (.78, -.28, .955), (.66, -.27, .93)], 17 if d == 2 else 8), .011, 6, **CHROME); [b.rod([(.64, s * .27, .926), (.76, s * .28, .95)], .017, 6, skin='leather', slot='brown') for s in (1, -1)]
        b.sheet([[(.12 + .30 * u, y * (.105 - .075 * u) , .935 - .02 * abs(y) ** 2 - .012 * math.sin(u * 3.1)) for y in np.linspace(-1, 1, 7)] for u in np.linspace(0, 1, 7)], thick=.02, flip=False, skin='leather', slot='brown', wear=.5); b.lathe([(.095, -.004), (.095, .004), (.075, .004), (.075, -.004), (.095, -.004)], (crank[0], -.045, crank[2]), Y, n=24 if d == 2 else 10, **CHROME); [b.rod([(crank[0], -.045, crank[2]), (crank[0] + .085 * math.cos(a), -.045, crank[2] + .085 * math.sin(a))], .006, 4, **CHROME) for a in np.arange(5) * 1.2566]
        for s in (1, -1): e = v3(crank[0] + s * .115, -s * .075, crank[2] - s * .125); b.rod([(crank[0], -s * .02, crank[2]), (crank[0], -s * .065, crank[2]), e], .008, 5, **CHROME); b.timber(e + (0, -s * .01, 0), e + (0, -s * .10, 0), .07, .025, c=0, skin='rubber', slot='dark')
        [b.rod([(0, -.045, r + q), (crank[0], -.045, crank[2] + q * 2.6)], .004, 4, **DARK) for q in (.035, -.035)]; [b.sweep([(c + (r + .028) * math.cos(a), 0, r + (r + .028) * math.sin(a)) for a in np.linspace(*g, 13 if d == 2 else 7)], outline([(.024, 0), (.012, .010), (-.012, .010), (-.024, 0)], closed=False), up=Y, caps=(False, False), **BLACK) for c, g in ((0, (.7, 3.2)), (wb, (.9, 3.3)))]; b.lathe([(.03, -.05), (.045, 0), (.03, .02)], (.96, 0, .86), X, n=10, **DARK); b.lathe([(.028, .016), (0, .026)], (.96, 0, .86), X, n=10, skin='bright', slot='lamp', wear=0)
    return b


light_wheel = lambda r, w, n, rim, **k: (lambda d: artillery(d, r, w, n, rim=rim, **k))
MODELS = [
    motor('car-05', 'Motor car, about 1905', dict(body=car05, wheel=light_wheel(.42, .10, 12, .33, slot='cream', tone='cream', seed=5)), 2.35, .42, .68, [3.7, 1.7, 1.6], -.80, 2.90, [.80, -.24, 1.02]),
    motor('tourer-20', 'Touring car, about 1920', dict(body=tourer, glass=tourer_glass, wheel=light_wheel(RT, .085, 12, .305, slot='black', seed=6)), WB, RT, .70, [3.9, 1.72, 2.0], -.90, 3.02, [.94, -.28, 1.02]),
    motor('van-20', 'Light delivery van, 1920s', dict(body=van20, glass=van_glass, wheel=light_wheel(RT, .085, 12, .305, slot='black', seed=6)), WB, RT, .70, [3.9, 1.72, 2.0], -.92, 3.02, [1.06, -.28, 1.02]),
    motor('lorry-20', 'Lorry on solid tyres, 1920s', dict(body=lorry20, wheel=light_wheel(.43, .13, 8, .35, slot='second', solid=True, stout=1.7, capr=.075, seed=7), rear=light_wheel(.47, .20, 8, .39, slot='second', solid=True, stout=1.8, capr=.085, seed=8)), 3.4, .43, .78, [6.1, 2.04, 1.95], -2.0, 4.12, [2.22, -.34, 1.30], rear='rear', deck=[-.05, 1.10, 3.4, 1.86]) | dict(wheels=[['wheel', 3.4, .78], ['wheel', 3.4, -.78], ['rear', 0, .78, .47], ['rear', 0, -.78, .47]]),
    motor('lorry-30', 'Lorry, about 1930', dict(body=lorry30, glass=lorry30_glass, wheel=disc30, twin=lambda d: disc30(d, back=True)), 3.45, .40, .76, [5.9, 1.94, 2.0], -1.80, 4.14, [1.76, -.30, 1.08], rear='twin', deck=[-.20, .92, 2.9, 1.74]),
    dict(name='bicycle', title='Bicycle', parts=dict(body=bicycle, wheel=lambda d: wire(d, .345, .034, 32)), wheels=[['wheel', 1.10, 0], ['wheel', 0, 0]], radius=.345, size=[1.8, .56, 1.0], tail=-.35, tip=1.45),
]
