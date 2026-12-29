"""Pressed steel: motor bodies drawn from their side and plan lines, with everything that is screwed to them."""
import math
import numpy as np
from kit import *
from wheels import *

CHROME, GLOSS = dict(skin='bright', slot='raw', wear=.15), dict(skin='gloss', slot='main', wear=.12)
BLACK, DARK = dict(skin='gloss', slot='black', wear=.2), dict(skin='iron', slot='raw', wear=.2)


def line(tab):
    """A smooth curve through a table that never overshoots it."""
    x, y = (np.array(a, float) for a in zip(*tab)); h = np.diff(x); s = np.diff(y) / h; m = np.r_[s[0], np.where(s[1:] * s[:-1] > 0, 2 * s[1:] * s[:-1] / (s[1:] + s[:-1] + 1e-12), 0), s[-1]] if len(x) > 2 else np.r_[s, s]
    def f(q): q = np.clip(np.asarray(q, float), x[0], x[-1]); i = np.clip(np.searchsorted(x, q, 'right') - 1, 0, len(h) - 1); t = (q - x[i]) / h[i]; return (2 * t ** 3 - 3 * t ** 2 + 1) * y[i] + (t ** 3 - 2 * t ** 2 + t) * h[i] * m[i] + (-2 * t ** 3 + 3 * t ** 2) * y[i + 1] + (t ** 3 - t ** 2) * h[i] * m[i + 1]
    return f


class Car:
    """Lines of one car. x runs forward from the rear axle; `plan` is half its width, `top` the height of its shoulder, `crown` how much higher the middle is."""
    def __init__(s, wb, r, ra, track, plan, top, crown, cab, roof, low=.24, mid=.55, tuck=.06, bevel=.07, arch=1.0, crease=32, inset=.07, bulge=(.10, .08), flat=0.0, dome=.12):
        s.wb, s.r, s.ra, s.track, s.low, s.mid, s.tuck, s.bevel, s.crease, s.inset, s.bulge, s.flat, s.dome = wb, r, ra, track, low, mid, tuck, bevel, crease, inset, bulge, flat, dome; s.plan, s.top, s.crown = line(plan), line(top), line(crown); s.x0, s.x1 = plan[0][0], plan[-1][0]; s.xrb, s.xrt, s.xft, s.xfb = cab; s.zr, s.wr = roof; s.arch = arch

    def bottom(s, x, d):
        z = s.low
        for w in (0, s.wb):
            if d and abs(x - w) < s.ra: z = max(z, s.r + math.sqrt(s.ra ** 2 - (x - w) ** 2) * s.arch)
        return z

    def side(s, x, q, d=2):
        """A point of the left side, q from the sill (0) to the shoulder (1)."""
        w, zt, zb = float(s.plan(x)), float(s.top(x)), s.bottom(x, d); z = zb + (zt - zb) * q; k = (z - s.mid) / (s.mid - s.low) if z < s.mid else (z - s.mid) / max(.1, zt - s.mid); return np.array([x, w - (s.tuck * k * k if z < s.mid else .5 * s.inset * (1 - s.flat) * k * k), z])

    def ring(s, x, d):
        n = (6, 4, 3)[2 - d]; low = [s.side(x, q, d) for q in np.linspace(0, 1, n)]; w, zt = low[-1][1], low[-1][2]; r = min(s.bevel, w * .5); k = (5, 3, 2)[2 - d]; arc = [np.array([x, w - r + r * math.cos(a), zt - r * .0 + r * .75 * math.sin(a)]) for a in np.linspace(0, math.pi / 2, k)[1:]]; m = (5, 3, 2)[2 - d]; c = float(s.crown(x)); deck = [np.array([x, (w - r) * (1 - t), zt + .75 * r + (c - .75 * r) * (1 - (1 - t) ** 2)]) for t in np.linspace(0, 1, m)[1:]]; return low, arc, deck

    def stations(s, d):
        a = s.ra; near = lambda w: [w - a, *(w + a * np.sin(np.linspace(-1.35, 1.35, 11 if d == 2 else 5))), w + a]; ends = [v for e in (0, .025, .06, .11, .18, .27) for v in (s.x0 + e, s.x1 - e)]; mids = [s.xrb, s.xfb, *np.linspace(s.x0 + .3, s.x1 - .3, 16 if d == 2 else 7)]
        if not d: return np.array([v for v in (s.x0, s.x0 + .15, 0, s.xrb, (s.xrb + s.xfb) / 2, s.xfb, s.wb, s.x1 - .12, s.x1) if s.x0 <= v <= s.x1])
        x = [v for v in sorted([*ends, *mids, *near(0), *near(s.wb)]) if s.x0 <= v <= s.x1]; keep = [x[0]]
        for v in x[1:]:
            if v - keep[-1] > (.018 if d == 2 else .04): keep.append(v)
        keep[-1] = s.x1; return np.array(keep)

    def shell(s, b, slot='main', second=None):
        """Sides, bonnet and boot in one skin, open where the cabin is; the front and the back are closed flat."""
        d = b.d; xs = s.stations(d); V, F = [], []
        for x in xs: low, arc, deck = s.ring(x, d); half = low + arc + deck; ring = half + [p * [1, -1, 1] for p in half[-2::-1]]; n = len(ring); nl = len(low) + len(arc); V += ring
        for i in range(len(xs) - 1):
            mid = (xs[i] + xs[i + 1]) / 2; open_ = s.xrb < mid < s.xfb
            for j in range(n - 1):
                if open_ and nl - 1 <= j < n - nl: continue
                a = i * n + j; F.append((a, a + 1, a + n + 1, a + n))
        V = np.array(V)
        for i in (0, len(xs) - 1):    # flat ends, in level strips
            c, k, m = i * n, n // 2, len(V); V = np.concatenate([V, V[c:c + k + 1] * [1, 0, 1]]); F += [f for j in range(k) for f in ((c + j, c + j + 1, m + j + 1, m + j), (c + n - 1 - j, c + n - 2 - j, m + j + 1, m + j))]
        s.fair(b, V, F, crease=s.crease, **(GLOSS | dict(slot=slot)))

    @staticmethod
    def fair(b, V, F, crease, **k):
        """Add a closed skin whose faces must look outward: turned by where the middle of the body is."""
        T = np.array([t for f in F for t in ([f] if len(f) == 3 else [(f[0], f[1], f[2]), (f[0], f[2], f[3])])]); c = V[T].mean(1); g = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); mid = np.stack([np.clip(c[:, 0], V[:, 0].min() + .8, V[:, 0].max() - .8), 0 * c[:, 1], np.full(len(c), .5)], 1); bad = (g * (c - mid)).sum(1) < 0; T[bad] = T[bad][:, ::-1]; b.mesh(V, T.tolist(), crease=crease, **k)

    # ---- cabin ----
    def wall(s, x, f, out=0.0):
        """A point of the left side of the cabin: x at the waist, f from the waist (0) to the gutter (1)."""
        u = (x - s.xrb) / (s.xfb - s.xrb); X_ = s.xrb + (s.xrt - s.xrb) * f + u * ((s.xfb + (s.xft - s.xfb) * f) - (s.xrb + (s.xrt - s.xrb) * f)); p = s.side(x, 1); y0 = p[1] - s.inset * .5; return np.array([X_, y0 + (s.wr - y0) * max(0, f) ** 1.25 + .018 * math.sin(math.pi * f) + out, p[2] + .01 + (s.zr - s.dome - p[2]) * f])

    def screen(s, front, f, y):
        """A point of the front or back glass: f from the sill to the header, y across from -1 to 1. The sill follows the bonnet, the header the roof."""
        p, q = (s.wall(s.xfb if front else s.xrb, g) for g in (f, 0)); c = 1 - y * y; bow = s.bulge[1] if front else -s.bulge[0]; return np.array([p[0] + bow * c * (1 - .5 * f), y * (p[1] - .02), p[2] + (s.deck(q[0] + bow * c, y * (q[1] - .02)) - q[2]) * (1 - f) + .3 * s.dome * c ** .3 * f])

    def deck(s, x, y):
        """Height of the bonnet or boot at a place."""
        w, zt = s.side(x, 1)[1:]; r = min(s.bevel, w * .5); y = min(abs(y), w); return zt + .75 * (math.sqrt(max(0, r * r - (y - w + r) ** 2)) if y > w - r else r + (float(s.crown(x)) / .75 - r) * (1 - (y / (w - r)) ** 2))

    def cabin(s, b, posts, slot='main', roof=None, frame=None, solid=(), post=.055, ends=.06, trim=None, blind=False):
        """A domed roof, posts and the rims of the glass. `posts` are places along the waist; `solid` are stretches closed with steel; `blind` closes the back but for two small windows."""
        d = b.d; g = GLOSS | dict(slot=roof or slot); fr = frame or g; lining = dict(skin='cloth', slot='inside', wear=0); m, n = (13, 11) if d == 2 else (7, 5) if d else (5, 3); L = s.xfb - s.xrb; top = []
        for u in .5 - .5 * np.cos(np.linspace(0, math.pi, n)): q = s.wall(s.xrb + L * u, 1); k = abs(2 * u - 1); e = 1 if u > .5 else 0; top.append([(q[0] + (1 if e else -1) * s.bulge[e] * .5 * math.cos(a) ** 2 * k ** 8, q[1] * math.sin(a) * (1 - .02 * k ** 6 / max(q[1], .1)), q[2] + s.dome * (.3 + .7 * (1 - k ** 3)) * max(0, math.cos(a)) ** .6) for a in np.linspace(-1, 1, m) * math.pi / 2])
        b.sheet(top, **g); d and b.sheet([[(x, y * .96, z - .035) for x, y, z in r[::2]] for r in top[::2]], flip=True, **lining); at = [s.xrb + .02, *posts, s.xfb - .02]
        for sd in (1, -1):
            f_ = np.array([1, sd, 1])
            for p in at: b.sweep([s.wall(p, f) * f_ for f in np.linspace(-.02, 1.0, 5 if d == 2 else 3)], rect(post if p in posts else ends, .045, .008 if d == 2 else 0), up=v3(0, sd, 0), caps=(False, False), **(fr if p in posts else g))
            for a, c in solid: w = lambda o: [[s.wall(a + (c - a) * t, f, o) * f_ for f in np.linspace(0, 1, 5 if d == 2 else 3)] for t in np.linspace(0, 1, 5 if d == 2 else 2)]; b.sheet(w(.004), flip=sd > 0, **g); d and b.sheet(w(-.03), flip=sd < 0, **lining)
            b.sweep([s.wall(u, 1, -.006) * f_ + (0, 0, -.016) for u in np.linspace(s.xrb, s.xfb, 7 if d == 2 else 3)], rect(.045, .05, .010 if d == 2 else 0), Z, **g); d and b.sweep([s.wall(u, 0, .010) * f_ for u in np.linspace(s.xrb, s.xfb, 7 if d == 2 else 3)], rect(.05, .030, .006 if d == 2 else 0), Z, **(trim or fr)); d == 2 and b.sweep([s.wall(u, 1, .012) * f_ + (0, 0, -.002) for u in np.linspace(s.xrb, s.xfb, 7)], rect(.022, .014), Z, **(trim or g))
        if blind: b.sheet([[s.screen(0, f, y) + (-.01, 0, 0) for f in (-.05, .5, 1)] for y in np.linspace(-1, 1, 9 if d == 2 else 3)], thick=.02, flip=True, **g); [b.sheet([[s.screen(0, f, sd * y) + (-.018, 0, 0) for f in (.34, .82)] for y in (.12, .74)], flip=sd > 0, skin='gloss', slot='black', wear=0) for sd in (1, -1)]
        for e in (1, 0):    # header and sill of the two screens
            for f in (0, 1) if d else (1,): b.sweep([s.screen(e, f, y) + (0, 0, -.012 if f else .006) for y in np.sin(np.linspace(-1, 1, 11 if d == 2 else 5) * math.pi / 2)], rect(.045, .04, .008 if d == 2 else 0), Z, **(g if f else fr))

    def glass(s, b, bays, blind=False):
        d = b.d; k = dict(skin='gloss', slot='raw')
        for sd in (1, -1): f_ = np.array([1, sd, 1]); [b.sheet([[s.wall(a + (c - a) * t, f, -.012) * f_ for f in ((0, .5, 1) if d == 2 else (0, 1))] for t in (0, 1)], flip=sd > 0, **k) for a, c in bays]
        for e in (1,) if blind else (1, 0): b.sheet([[s.screen(e, f, y) for f in np.linspace(0, 1, 4 if d == 2 else 2)] for y in np.linspace(-1, 1, 9 if d == 2 else 3)], flip=not e, **k)

    def inside(s, b, seats, slot='brown', skin='leather'):
        """Floor, linings, dash, seats and steering wheel, wheel houses, and a dark box that closes the view under the body."""
        w = float(s.plan(s.wb * .5)); d = b.d; black = dict(skin='rubber', slot='black', wear=0); zf = .36; b.timber((s.x0 + .10, 0, (s.low + s.r * 1.4) / 2), (s.x1 - .12, 0, (s.low + s.r * 1.4) / 2), 2 * (s.track - .16), s.r * 1.4 - s.low, c=0, **black); b.timber((s.xrb - .05, 0, zf - .02), (s.xfb + .05, 0, zf - .02), 2 * w - .24, .04, c=0, **black)
        zb = float(s.top(s.xfb)); b.timber((s.xfb - .30, 0, zb - .06), (s.xfb + .02, 0, zb - .06), 2 * w - .30, .16, c=.02 if d == 2 else 0, skin='rubber', slot='dark', wear=.1); b.timber((s.xrb + .01, 0, float(s.top(s.xrb)) - .05), (s.xrb + .20, 0, float(s.top(s.xrb)) - .05), 2 * float(s.plan(s.xrb)) - .30, .08, c=0, skin='cloth', slot='dark')
        if d: xs = np.linspace(s.xrb, s.xfb, 5); [b.sheet([[(x, sd * (float(s.plan(x)) - .075), zf), (x, sd * (float(s.plan(x)) - s.inset - .045), float(s.top(x)))] for x in xs], flip=sd < 0, skin='cloth', slot='dark', wear=0) for sd in (1, -1)]; [b.timber((x, -q, (zf + zb) / 2), (x, q, (zf + zb) / 2), .02, zb - zf, c=0, skin='cloth', slot='dark', wear=0) for x in (s.xfb - .01, s.xrb + .06) for q in [float(s.plan(x)) - .13]]
        for x, z in seats:
            b.timber((x - .24, 0, z - .06), (x + .26, 0, z - .06), 2 * w - .40, .16, c=.04 if d == 2 else 0, skin=skin, slot=slot, wear=.3); b.sweep([(x - .22, 0, z + .02), (x - .36, 0, z + .50)], rect(2 * w - .40, .12, .03 if d == 2 else 0), up=X, skin=skin, slot=slot, wear=.3)
        for wx in (0, s.wb):
            if not s.ra or not d or wx - s.ra < s.x0: continue
            y1, y0 = float(s.plan(wx)) - s.tuck - .02, s.track - .20; arc = [(wx + (s.ra + .004) * math.cos(a), s.r + (s.ra + .004) * math.sin(a) * s.arch) for a in np.linspace(0, math.pi, 11 if d == 2 else 7)]
            for sd in (1, -1): b.sheet([[(x, sd * y, z) for y in (y0, y1)] for x, z in arc], flip=sd < 0, **black); b.slab(arc, (0, sd * y0, 0), X, Z, .004, **black)
        if d:
            x, z = seats[0]; o = np.array([x + .47, .36, z + .36]); ax = unit(v3(-.9, 0, .55)); a = unit(np.cross(ax, Y)); t = np.linspace(0, 2 * math.pi, 17 if d == 2 else 9); k = dict(skin='rubber', slot='dark'); b.sweep([o + .19 * (math.cos(q) * a + math.sin(q) * Y) for q in t], disc(.012, 6 if d == 2 else 4), up=ax, caps=(False, False), **k); b.rod([o - .19 * a, o + .19 * a], .010, 5, **k); b.rod([o, o - ax * .5], .018, 6, **k)

    def lids(s, b):
        """Shut lines of the bonnet and the boot."""
        if b.d < 2: return
        for x0, x1 in ((s.xfb + s.bulge[1] + .06, s.x1 - .10), (s.xrb - s.bulge[0] - .06, s.x0 + .08)):
            if abs(x1 - x0) < .3: continue
            p = lambda x, y: (x, y * float(s.plan(x)), s.deck(x, y * float(s.plan(x))) + .0015); k = dict(skin='rubber', slot='black', wear=0); [b.sweep([p(x, sd * .74) for x in np.linspace(x0, x1, 8)], rect(.007, .003), Z, **k) for sd in (1, -1)]; b.sweep([p(x1, y) for y in np.linspace(-.74, .74, 9)], rect(.007, .003), Z, **k)

    # ---- things screwed on ----
    def seams(s, b, at, slot='black'):
        """Shut lines of the doors, following the side."""
        if b.d < 2: return
        for x in at:
            for sd in (1, -1): p = np.array([s.side(x, q) * [1, sd, 1] for q in np.linspace(.04, .99, 9)]); b.sweep(p + v3(0, sd * .0015, 0), rect(.007, .004), up=v3(0, sd, 0), skin='rubber', slot=slot, wear=0)

    def strip(s, b, q, x0, x1, h=.022, t=.012, **k):
        """A moulding along the side at a fraction `q` of its height."""
        runs, sec = [[]], outline([(h / 2, 0), (h / 2 - .002, t), (-h / 2 + .002, t), (-h / 2, 0)], closed=False)
        for x in s.stations(b.d):    # broken where a wheel opening cuts it, and on the same points as the body so that it never sinks in
            p = s.side(x, q, 0)
            if x0 < x < x1 and p[2] - h > s.bottom(x, 2): runs[-1].append(p)
            elif runs[-1]: runs.append([])
        for r in runs: [b.sweep(np.array(r) * [1, sd, 1], sec, up=v3(0, sd, 0), caps=(False, False), **(CHROME | k)) for sd in (1, -1) if len(r) > 1]

    def lips(s, b, **k):
        """Rolled edges of the wheel openings."""
        if not b.d: return
        for w in (0, s.wb):
            if w - s.ra < s.x0: continue
            x = [w + s.ra * 1.002, *(w + s.ra * .998 * np.cos(np.linspace(.06, math.pi - .06, 15 if b.d == 2 else 7))), w - s.ra * 1.002]
            for sd in (1, -1): b.sweep([s.side(q, .02) * [1, sd, 1] + v3(0, sd * .004, 0) for q in x], rect(.022, .016, .004 if b.d == 2 else 0), up=v3(0, sd, 0), caps=(False, False), **(GLOSS | k))

    def bumper(s, b, front, z, h=.10, t=.05, off=.07, wrap=.30, bow=.06, over=None, **k):
        """A bar round one end, following the plan."""
        e = 1 if front else -1; x = s.x1 if front else s.x0; w = float(s.plan(x - e * .22)) + .015; n = 13 if b.d == 2 else 7 if b.d else 3; ys = np.linspace(-1, 1, n); P = [(x + e * (off - bow * q * q), q * w * .97, z) for q in ys]; P = [(x - e * wrap, -w - .02, z), (x - e * .06, -w * 1.0, z)] + P[1:-1] + [(x - e * .06, w * 1.0, z), (x - e * wrap, w + .02, z)] if wrap else P
        b.sweep(P, rect(t, h, min(t, h) * .3 if b.d else 0), Z, **(CHROME | k))
        if over and b.d: [b.sweep([(x + e * (off + .03), y, z - h * .6), (x + e * (off + .045), y, z + h * .2), (x + e * (off + .02), y, z + h * 1.1)], rect(.05, .06, .015), up=Y, **(CHROME | k)) for y in (-over, over)]

    def lamp(s, b, x, y, z, r, front=True, deep=.05, rim=True, slot=None, sides=(1, -1)):
        e = 1 if front else -1; n = 18 if b.d == 2 else 9 if b.d else 6
        for sd in sides: o = (x, sd * y, z); rim and b.d and b.lathe([(r * 1.02, -deep), (r * 1.16, 0), (r * 1.10, .018), (r, .020)], o, X * e, n=n, crease=50, **CHROME); b.lathe([(r, .010), (r * .6, .026), (0, .030)] if b.d else [(r, 0), (0, .02)], o, X * e, n=n, crease=60, skin='bright', slot=slot or ('lamp' if front else 'tail'), wear=0)

    def box_lamp(s, b, x, y0, y1, z0, z1, front=True, slot=None, sides=(1, -1), t=.025, wrap=0.0):
        """Square or upright lamps, wrapped a little round the corner."""
        e = 1 if front else -1
        for sd in sides: b.sheet([[(x + e * t - e * wrap * k ** 2, sd * (y0 + (y1 - y0) * k), z) for z in (z0, z1)] for k in (0, .5, 1)], thick=t, flip=(sd > 0) != front, skin='bright', slot=slot or ('lamp' if front else 'tail'), wear=0)

    def plate(s, b, x, z, cell, front=True, y=0.0, w=.32, h=.16):
        if not b.d: return
        e = 1 if front else -1; u, v = (cell % 4) / 4, 1 - (cell // 4 + 1) / 8; b.put([(x, y + e * w / 2 * a, z + h / 2 * c) for a, c in ((1, 1), (-1, 1), (-1, -1), (1, -1))], np.tile((e, 0, 0), (4, 1)), [(u + .25, v + .125), (u, v + .125), (u, v), (u + .25, v)], [(0, 1, 2), (0, 2, 3)], skin='plates', slot='raw', wear=.1)

    def handles(s, b, xs, z=None, q=.86):
        if b.d < 2: return
        for x in xs:
            for sd in (1, -1): p = s.side(x, q) * [1, sd, 1]; b.sweep([p, p + (.0, sd * .032, 0), p + (.11, sd * .034, 0), p + (.12, sd * .006, 0)], rect(.018, .012, .003), Z, **CHROME)

    def mirror(s, b, sides=(1,), x=None):
        if not b.d: return
        for sd in sides: p = s.wall((x or s.xfb) - .16, .06) * [1, sd, 1]; b.rod([p, p + (.02, sd * .09, .03)], .008, 5, **CHROME); b.lathe([(.058, -.012), (.060, 0), (0, .014)], p + (.02, sd * .12, .05), X, n=10, **CHROME)

    def wipers(s, b):
        if b.d < 2: return
        for y in (-.32, .30): p = s.wall(s.xfb, .02); o = np.array([p[0] + s.bulge[1] * (1 - (y / p[1]) ** 2) + .02, y, p[2] + .01]); e = o + v3(-(s.xfb - s.xft) * .24, .26, (s.zr - o[2]) * .22); b.rod([o, (o + e) / 2 + (.012, 0, .008), e], .005, 4, skin='rubber', slot='black')


def wing(b, path, y0, y1, drop=.10, inner=.0, slot='main', thick=.012):
    """A separate mudguard: a crowned strip that follows the wheel, turned down at its outer edge."""
    n, m = ((18, 7), (9, 4), (5, 3))[2 - b.d]; p = spline(path, n); t = unit(np.gradient(p, axis=0)); nr = np.stack([-t[:, 1], t[:, 0]], 1); nr *= np.sign(nr[:, 1].sum() + 1e-9); q = np.linspace(0, 1, m); k = drop * np.clip((q - .55) / .45, 0, 1) ** 2 + .03 * (1 - q) ** 2 * (inner > 0)
    for s in (1, -1): b.sheet([[(p[i, 0] - nr[i, 0] * h, s * (y0 + (y1 - y0) * u), p[i, 1] - nr[i, 1] * h) for u, h in zip(q, k)] for i in range(n)], thick=thick, flip=(s > 0) == (p[-1, 0] < p[0, 0]), skin='gloss', slot=slot, wear=.2)


def underneath(b, wb, track, r, x0, x1, springs=True):
    """Axles, frame rails, springs and the silencer pipe."""
    [b.rod([(x, -track, r), (x, track, r)], .035, 6, skin='iron', slot='raw') for x in (0, wb)]; [b.timber((x0, s * .38, r + .06), (x1, s * .38, r + .06), .06, .11, c=0, skin='iron', slot='raw') for s in (1, -1)]
    if b.d: b.lathe([(0, -.13), (.13, -.10), (.13, .10), (0, .13)], (0, 0, r), X, n=10, skin='iron', slot='raw'); springs and [b.sweep([(x - .5, s * .42, r + .06), (x, s * .42, r - .02), (x + .5, s * .42, r + .06)], rect(.06, .04), skin='iron', slot='raw') for x in (0, wb) for s in (1, -1)]


def grille(b, x, w, z0, z1, bars, upright=False, bow=.04, t=.02, back=True, frame=True, **k):
    """Bars across or upright in an opening at the front."""
    k = CHROME | k; f = lambda y: x + bow * (1 - (y / w) ** 2) - bow
    if back: b.sheet([[(f(y) - .02, y, z) for z in (z0, z1)] for y in np.linspace(-w, w, 7)], flip=False, skin='rubber', slot='black', wear=0)
    if not b.d: return
    if upright: [b.sweep([(f(y), y, z0), (f(y), y, z1)], rect(t, t * .8), Y, **k) for y in np.linspace(-w, w, bars)]
    else: [b.sweep([(f(y), y, z) for y in np.linspace(-w, w, 7)], rect(t, t * .8), Z, **k) for z in np.linspace(z0, z1, bars)]
    if frame and b.d == 2: P = [(f(y), y, z) for y, z in [*((q, z1) for q in np.linspace(-w, w, 7)), *((q, z0) for q in np.linspace(w, -w, 7))]]; b.sweep(P + P[:1], rect(.025, .03), X, caps=(False, False), **k)


def motor(name, title, parts, wb, r, track, size, tail, tip, seat, front='wheel', rear='wheel', **k):
    w = [[front, wb, track], [front, wb, -track], [rear, 0, track], [rear, 0, -track]]; return dict(name=name, title=title, parts=parts, wheels=w, radius=r, steer=wb, size=size, tail=tail, tip=tip, seat=seat, **k)
