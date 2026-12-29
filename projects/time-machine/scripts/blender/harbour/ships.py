"""Ships and boats seen in St. John's harbour between 1850 and 2000, for web/src/world/modules/harbour/ships.ts.

  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python ships.py

Forms follow photographs of the harbour (Memorial University, arch_geog collection): schooners 3119, 3131, 2970, 3065; sealing steamers 3080, 3029, 3168; coastal steamers 3005, 3002, 3003;
Red Cross liners 3026, 3042, 3071; tugs 3034, 2935; tramps 3036, 3047, 3051; a brigantine 3130. Sizes are those usual for each kind of ship. Later types are drawn from general knowledge of the kind.
Nothing here stands for one named ship. Writes ships.bin and ships.json to web/public/models/harbour."""
import math, pathlib, sys
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from shape import Shape, V, pack, unit
OUT = pathlib.Path(__file__).resolve().parents[3] / "web/public/models/harbour"
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


class Hull:
    """Hull form. t runs from 0 at the stern to 1 at the stem. `sheer` is the height of the deck edge aft, amidships and forward."""
    def __init__(h, L, B, sheer, bow="raked", rake=2., over=2., stern="transom", wide=.6, entry=(.62, 2.1), run=(.34, 2.), flat=.9, flare=.12):
        h.L, h.B, h.sheer, h.bow, h.rake, h.over, h.stern, h.wide, h.entry, h.run, h.flat, h.flare = L, B, sheer, bow, rake, over, stern, wide, entry, run, flat, flare
    def edge(h, t): a, m, f = h.sheer; t = np.asarray(t, float); return np.where(t < .42, m + (a - m) * ((.42 - t) / .42)**2, m + (f - m) * (np.maximum(t - .42, 0) / .58)**2.1)
    def deck_half(h, t):
        t = np.asarray(t, float); tb, pb = h.entry; ts, ps = h.run; fore = 1 - np.maximum(0, (t - tb) / (1 - tb))**pb; a = np.clip((ts - t) / ts, 0, 1)
        aft = h.wide + (1 - h.wide) * (1 - a**ps) if h.stern == "transom" else np.sqrt(np.maximum(0, 1 - a**2.6)); return h.B / 2 * np.minimum(fore, aft)
    def water_half(h, t): t = np.asarray(t, float); tb, pb = h.entry; ts = h.run[0] + .08; return h.B / 2 * h.flat * np.minimum(1 - np.maximum(0, (t - tb + .10) / (1.1 - tb))**(pb * .8), 1 - np.clip((ts - t) / ts, 0, 1)**1.7)
    def at(h, t, y, side=1, inset=0.):
        t, y = np.broadcast_arrays(np.asarray(t, float), np.asarray(y, float)); e = h.edge(t); q = np.clip(y / e, 0, 1); up = np.maximum(0, y - e); w, d = h.water_half(t), h.deck_half(t); half = w + (d - w) * q**.8 + up * h.flare * smooth(.6, 1, t) * np.minimum(1, d / 1.5) - inset
        top = h.edge(1.) + 1.; k = np.clip(y / top, 0, 1); fwd = {"clipper": 1 - k**2, "raked": 1 - k, "spoon": (1 - k)**2, "plumb": (1 - k) * .12}[h.bow] * -h.rake; aft = h.over * (1 - np.clip(y / h.edge(0.), 0, 1))**.7
        return np.stack([-h.L / 2 + h.L * t + fwd * smooth(.62, 1, t) + aft * smooth(.36, 0, t), y, side * np.maximum(0, half)], -1)
    def ts(h, s, t0=0., t1=1., n=None): n = n or (31, 15, 9)[2 - s.fine]; u = np.linspace(0, 1, n); u = .55 * u + .45 * (.5 - .5 * np.cos(math.pi * u)); return t0 + (t1 - t0) * u

    def shell(h, s, rows, t0=0., t1=1., inset=0., n=None):
        """A band of the side between two heights; each height is a number or a function of t."""
        t = h.ts(s, t0, t1, n); f = lambda v: v(t) if callable(v) else np.full_like(t, v); Y = np.stack([f(r) for r in rows], 1)
        for side in (1, -1): P = h.at(t[:, None], Y, side, inset); s.grid(P, away=P.mean((0, 1)) * V(1, 1, 0) + V(0, 0, (4 if inset else -4) * side), U=np.stack([P[..., 0], Y], -1))
    def deck(h, s, height, t0=0., t1=1., camber=.02, inset=.02, n=None):
        t = h.ts(s, t0, t1, n); y = height(t) if callable(height) else np.full_like(t, height); half = h.at(t, y, 1, inset)[:, 2]; x = h.at(t, y, 1)[:, 0]; k = np.linspace(-1, 1, 5 if s.fine else 3); P = np.stack([np.repeat(x[:, None], len(k), 1), y[:, None] + camber * h.B * (1 - k**2), half[:, None] * k], -1); s.grid(P, away=V(0, -50, 0), U=P[..., [0, 2]])
    def across(h, s, t, y0, y1, out):
        a, b = h.at(t, y0), h.at(t, y1); s.face([a, b, b * V(1, 1, -1), a * V(1, 1, -1)], (0, 0, 1), (out, 0, 0))
    def wood(h, s, rail=.75, boot=.18, band=.0):
        """Wooden hull with bulwarks, planked deck and rail cap. `band` is the height of a painted strake under the rail."""
        lift = lambda d: (lambda t: h.edge(t) + d); s.use("hull", "bottom"); h.shell(s, [-.5, boot]); s.use("hull", "hull"); h.shell(s, [boot, lambda t: h.edge(t) * .5 + boot / 2, lift(-band)] if s.fine else [boot, lift(-band)])
        s.use("hull", "trim"); (h.shell(s, [lift(-band), lift(0)]) if band else None); s.use("hull", "hull"); h.shell(s, [lift(0), lift(rail)])
        if s.fine: a = h.at(.0, .1)[0] + .15; s.use("timber", "bottom"); s.beam((a, -.5, 0), (a - h.over * .25, float(h.edge(0.)) * .62, 0), .16, .85, (1, 0, 0))
        if h.stern == "transom":
            ys = [boot + .3, h.edge(0.) * .55, float(h.edge(0.)), float(h.edge(0.)) + rail]; r = [h.at(0., y) for y in ys]; s.face(r + [p * V(1, 1, -1) for p in r[::-1]], (0, 0, 1), (-1, 0, .001))
        s.use("deck"); h.deck(s, h.edge)
        if s.fine:
            s.use("painted", "house"); h.shell(s, [lift(.02), lift(rail)], inset=.13); s.use("painted", "trim"); t = h.ts(s)
            for side in (1, -1): a, b = h.at(t, h.edge(t) + rail + .05, side, -.05), h.at(t, h.edge(t) + rail + .05, side, .2); s.grid(np.stack([a, b], 1), away=V(0, -50, 0)); c = a - V(0, .1, 0); s.grid(np.stack([c, a], 1), away=V(0, 0, -99 * side))
        y = np.linspace(-.4, h.edge(1.) + rail, 5); s.use("timber", "hull"); p = h.at(np.ones(5), y); [s.beam(a, b, .24, .3, (1, 0, 0), False) for a, b in zip(p, p[1:])]


def noisy(k, seed=0): v = np.sin(np.arange(k) * 12.9898 + seed * 4.1) * 43758.5453; return v - np.floor(v)


def furled(s, a, b, r, seed=0, gaskets=True):
    """A sail rolled and lashed along a spar."""
    a, b = V(*a), V(*b); d = unit(b - a); side = unit(np.cross(d, (0, 1, 0))); up = np.cross(side, d); n, m = (15, 8) if s.fine == 2 else (5, 4) if s.fine else (2, 4); u = np.linspace(0, 1, n); g = noisy(n * (m + 1), seed).reshape(n, m + 1); g[:, -1] = g[:, 0]; t = np.linspace(0, 2 * math.pi, m + 1)
    fat = r * (.72 + .28 * np.sin(math.pi * u)**.5) * (1 + .13 * np.cos(u * (n - 1) / 2 * 2 * math.pi)); R = fat[:, None] * (.82 + .32 * g); P = a + (b - a) * u[:, None, None] + (np.cos(t)[None, :, None] * side + np.sin(t)[None, :, None] * up * 1.25) * R[..., None] + up * r * .5; s.use("canvas", "sail"); s.grid(P, away=(a + b) / 2, close="v")
    if s.fine == 2 and gaskets:
        for k in range(1, n - 1, 2): s.line([P[k, j] * 1.0 for j in range(m + 1)], .03, "rope")


def sail(s, corners, belly, slack=0., seed=0):
    """A sail with corners tack, clew, peak, throat (or tack, clew, head). `belly` metres of curve; `slack` folds it as when it hangs to dry."""
    c = [V(*p) for p in corners]; tri = len(c) == 3; n = (11, 7, 3)[2 - s.fine]; u = np.linspace(0, 1, n); n0 = unit(np.cross(c[1] - c[0], c[-1] - c[0])); P = np.empty((n, n, 3)); w = noisy(9, seed)
    for i, a in enumerate(u):
        for j, b in enumerate(u):
            foot, head = c[0] + (c[1] - c[0]) * a, (c[2] if tri else c[3] + (c[2] - c[3]) * a); p = foot + (head - foot) * b; f = math.sin(math.pi * a) ** .8 * math.sin(math.pi * min(1, b * .9 + .1)) ** .7
            P[i, j] = p + n0 * (belly * f + slack * (math.sin(a * 19 + w[0] * 6 + b * 2) * .5 + math.sin(a * 41 + w[1] * 6) * .22) * (.3 + .7 * (1 - b))) - V(0, 1, 0) * slack * .8 * math.sin(math.pi * a) * (1 - b)
    s.use("canvas", "sail"); W = np.linalg.norm(c[1] - c[0]); H = np.linalg.norm(c[-1] - c[0]); s.grid(P, U=np.stack(np.meshgrid(u * W, u * H, indexing="ij"), -1))


class Mast:
    """A mast of one, two or three spars. `heads` are the heights of their tops above the water."""
    def __init__(m, s, x, foot, heads, r, rake=.0, spar="spar"):
        m.s, m.x, m.foot, m.heads, m.rake, m.r = s, x, foot, heads, rake, r; s.use("timber", spar); lo = foot
        for i, h in enumerate(heads):
            k = r * (1, .62, .42)[i]; off = 0 if i == 0 else k + r * (1, .7)[i - 1] * .8; s.pole(m.at(lo, off), m.at(h, off), k, k * .72, 9); lo = h - (heads[0] - foot) * (.13 if i == 0 else .1)
            if i + 1 < len(heads) and s.fine == 2: s.use("timber", "house"); s.beam(m.at(lo) - V(0, 0, 1.0), m.at(lo) + V(0, 0, 1.0), .14, .12); s.beam(m.at(lo) - V(.5, .1, 0), m.at(lo) + V(.9, -.1, 0), .5, .1); s.beam(m.at(h, .1) - V(.3, 0, 0), m.at(h, .1) + V(.5, 0, 0), .3, .22); s.use("timber", spar)
    def at(m, y, fwd=0.): return V(m.x - m.rake * (y - m.foot) + fwd, y, 0)
    def shrouds(m, hull, head, n=4, gap=.62, rail=.75, rat=True, aft=.2, top=None):
        s = m.s
        if s.fine == 0: return
        for side in (1, -1):
            ends = []
            for i in range(n):
                t = (m.x - aft - i * gap + hull.L / 2) / hull.L; y = float(hull.edge(t)) + rail; p = hull.at(t, y, side, -.06); q = m.at(head) + V(0, 0, side * m.r * .5); d = unit(q - p); s.line([p, q], .034, "rope", "hull"); ends.append((p + d * .8, q))
                if s.fine == 2:
                    # Chain plates on the side, and two deadeyes with a lanyard between.
                    s.line([hull.at(t, y - .95, side, -.03), hull.at(t, y - .1, side, -.04), p + V(0, .1, 0)], .05, "iron", "deck"); [s.line([p + d * a, p + d * (a + .17)], .16, "timber", "hull") for a in (.08, .72)]; s.line([p + d * .2, p + d * .75], .07, "rope")
            if s.fine == 2: k = float(hull.edge((m.x + hull.L / 2) / hull.L)); [s.rope(m.at(head + .4 - .5 * j) + V(0, 0, side * .16), V(m.x - .45 + .3 * j, k + rail + .1, side * (.5 + .25 * j)), .022) for j in range(4)]
            if rat and n > 1:
                a, b = ends[0], ends[-1]; k = int((head - a[0][1]) / (.42 if s.fine == 2 else 1.3)); [s.line([a[0] + (a[1] - a[0]) * f, b[0] + (b[1] - b[0]) * f], .022 if s.fine == 2 else .035, "rope") for f in np.linspace(0, .9, k)]
        if top: [s.line([m.at(head) + V(0, .2, .95 * side), m.at(top)], .022, "rope") for side in (1, -1)]
    def yard(m, y, long, brace=0., r=None, sail_=True, seed=1):
        s = m.s; r = r or long * .0105; d = V(math.sin(brace), 0, math.cos(brace)); c = m.at(y, m.r + r + .1); s.use("timber", "spar"); [s.pole(c, c + d * long / 2 * k, r, r * .45, 7) for k in (1, -1)]
        if sail_: furled(s, c - d * long * .46 + V(0, r, 0), c + d * long * .46 + V(0, r, 0), .085 + long * .0045, seed)
        if s.fine:
            for k in (1, -1):
                e = c + d * long * .47 * k; s.rope(e, m.at(y + long * .24), .022); s.rope(e, m.at(max(m.foot + 2, y - long * .55), -long * .55) + V(0, 0, .4 * k), .02, .3)
                if s.fine == 2: s.rope(c + d * .4 * k - V(0, .1, 0), e, .02, .8)


def gaff_sail(s, mast, tack, boom, head, state, seed=0, gaff=None, wide=.19):
    """Boom, gaff and sail abaft a mast. state: furled, drying, set or none."""
    a = mast.at(tack, -mast.r - .1); swing = {"set": .30, "drying": .10}.get(state, 0); d = V(-math.cos(swing), .05, math.sin(swing)); b = a + d * boom; gaff = gaff or boom * .62; s.use("timber", "spar"); s.pole(a, b, wide * .7, wide * .55, 7)
    if state in ("furled", "none"):
        g = a + V(-.1, wide * 1.4 + .28, 0); e = g + unit(b - a) * gaff
        if state == "furled": furled(s, a + unit(b - a) * .2 + V(0, wide * .7, 0), a + unit(b - a) * boom * .97 + V(0, wide * .7, 0), .25 + boom * .006, seed)
        s.use("timber", "spar"); s.pole(g + V(0, .32, 0), e + V(0, .32, 0), wide * .6, wide * .42, 6)
    else:
        th = mast.at(head, -mast.r - .1); lift = .62 if state == "set" else .5; e = th + V(-math.cos(lift) * math.cos(swing), math.sin(lift), math.cos(lift) * math.sin(swing)) * gaff; s.use("timber", "spar"); s.pole(th, e, wide * .6, wide * .42, 6); sail(s, [a + V(0, .25, 0), b + V(0, .25, 0), e, th], boom * (.06 if state == "set" else .03), .16 if state == "drying" else 0, seed)
        s.rope(e, mast.at(mast.heads[0] - .3), .03); s.rope(th, mast.at(mast.heads[0] - .5), .03)
    s.rope(b - unit(b - a) * .4, mast.at(mast.heads[0] - .4), .028, .15)
    if s.fine == 2: s.rope(b - unit(b - a) * boom * .12, V(b[0] + boom * .1, tack - 1.2, 0), .05)
    return b


def hatch(s, x, y, long, wide, high=.45):
    s.use("timber", "house"); s.box(x - long / 2, x + long / 2, y, y + high, -wide / 2, wide / 2, top=False); s.use("planks"); s.box(x - long / 2 + .02, x + long / 2 - .02, y + high - .06, y + high + .05, -wide / 2 + .02, wide / 2 - .02, along=(0, 0, 1))


def house(s, x0, x1, half, y, high, panes=0, size=(.42, .6), sill=.95, skin="painted", paint="house", roof=.12, over=.18, front=0, door=True, half1=None):
    """A deckhouse with windows (or ports, if they are small) in its sides."""
    s.use(skin, paint); s.box(x0, x1, y, y + high, -half, half, top=False); s.use("painted", "deck"); s.box(x0 - over, x1 + over, y + high, y + high + roof, -half - over, half + over, bottom=s.fine == 2)
    if not s.fine: return
    w, hh = size; s.use("glass")
    for z, o in ((half + .015, 1), (-half - .015, -1)):
        for x in (np.arange(panes) + .5) / max(1, panes) * (x1 - x0 - .6) + x0 + .3: s.face([(x - w / 2, y + sill, z), (x + w / 2, y + sill, z), (x + w / 2, y + sill + hh, z), (x - w / 2, y + sill + hh, z)], (1, 0, 0), (0, 0, o))
    for z in (np.arange(front) + .5) / max(1, front) * (2 * half - .3) - half + .15: s.face([(x1 + .015, y + sill, z - w / 2), (x1 + .015, y + sill, z + w / 2), (x1 + .015, y + sill + hh, z + w / 2), (x1 + .015, y + sill + hh, z - w / 2)], (0, 0, 1), (1, 0, 0))
    if door and s.fine == 2 and high > 1.9: s.use("timber", "trim"); s.face([(x0 - .015, y + .15, -.35), (x0 - .015, y + .15, .35), (x0 - .015, y + 1.85, .35), (x0 - .015, y + 1.85, -.35)], (0, 1, 0), (-1, 0, 0))


def funnel(s, x, y, high, r, rake=.06, bands=((.72, .86),), oval=1.25):
    """Funnel with a black top; `bands` are stripes in the second colour, as fractions of its height."""
    n = (17, 10, 6)[2 - s.fine]; t = np.linspace(0, 2 * math.pi, n); ring = lambda h, k=1.: np.stack([x - rake * h + np.cos(t) * r * oval * k, np.full(n, y + h), np.sin(t) * r * k], -1); cuts = sorted({0., .86, 1., *(v for b in bands for v in b)})
    for a, b in zip(cuts, cuts[1:]): s.use("plates", "deck" if a >= .86 - 1e-6 and not any(p <= a < q for p, q in bands) else "trim" if any(p <= a < q for p, q in bands) else "funnel"); s.grid(np.stack([ring(a * high), ring(b * high)]), away=V(x - rake * high / 2, y + high / 2, 0), close="v", U=np.stack(np.meshgrid([a * high, b * high], t * r, indexing="ij")[::-1], -1))
    s.use("iron", "deck"); s.face(ring(high * .985, .94)[:-1], (1, 0, 0), (0, 1, 0))
    if s.fine == 2: s.use("painted", "funnel"); s.pole((x + r * oval + .16, y, 0), (x + r * oval + .16 - rake * high, y + high * 1.02, 0), .09, .09, 6)
    if s.fine:
        for a in (.7, 2.4, 3.9, 5.6): s.line([ring(high * .84)[0] * 0 + V(x - rake * high * .84 + math.cos(a) * r * oval, y + high * .84, math.sin(a) * r), V(x + math.cos(a) * high * .5, y + .3, math.sin(a) * min(high * .4, r * 4))], .025, "rope")


def cowl(s, x, y, z, high=1.8, r=.24, face=1):
    """A ventilator."""
    if not s.fine: return
    s.use("painted", "house"); s.pole((x, y, z), (x, y + high, z), r * .8, r * .8, 7, cap=False); s.turned((x - .1 * face, y + high + r * .4, z), [(r * .7, -r * .6), (r * 1.1, 0), (r * 1.35, r * .8), (r * 1.5, r * 1.2)], 8, (face, .25, 0), cap=False); s.use("painted", "bottom"); s.turned((x - .1 * face, y + high + r * .4, z), [(r * 1.3, r * 1.0), (.01, r * .9)], 8, (face, .25, 0), cap=False)


def boat(s, x, y, z, long, wide, deep, paint="house", cover=True, turn=0., inside="bare", fore=0., nest=0, flat=False):
    """An open boat, keel at y; covered with canvas if carried on deck. `fore` is the share of its length decked at the bow; `nest` 1 for one hidden in a stack but for its rim, 2 for the one on top, its thwarts taken out; `flat` gives it the flat bottom and straight sides of a dory."""
    n = (7 if nest else 13, 5, 3)[2 - s.fine]; c, q = math.cos(turn), math.sin(turn); t = .5 - .5 * np.cos(np.linspace(0, math.pi, n)); half = wide / 2 * np.sqrt(np.maximum(0, 1 - np.abs(2 * t - 1)**2.4)); rise = deep * (1 + .28 * (2 * t - 1)**2); place = lambda a, b, h: V(x, y, z) + np.stack([a * c - b * q, h, a * q + b * c], -1); a = (t - .5) * long
    s.use("hull", paint)
    for side in (1, -1): P = np.stack([place(a * k0, side * half * k1, rise * k2 + .02) for k0, k1, k2 in (((.8, .02, 0), (.82, .58, .02), (.91, .79, .5), (1., 1., 1.)) if flat else ((.86, .04, 0), (.9, .66, .1), (.96, .93, .32), (1., 1., 1.)))[2 * (nest in (1, 2)):]], 1); s.grid(P, away=V(x, y + deep * 1.2, z))
    if s.fine == 0 or nest in (1, 3): return
    if cover: s.use("canvas", "sail"); s.grid(np.stack([place(a, half * k, rise + .16 * (1 - k * k)) for k in (-1, 0, 1)], 1), away=V(x, y - 9, z)); return
    # the floor lies above the water a boat floats in
    low, w0 = (deep * .1, .56) if flat else (deep * .28, .8); low = max(low, .07 - y) if paint == "hull" else low
    s.use("deck", inside); s.grid(np.stack([place(a * .88, half * k * w0, low + 0 * a) for k in (-1, 1)], 1), away=V(x, y - 9, z))
    for side in (1, -1): s.grid(np.stack([place(a * .88, side * half * w0, low - .02 + 0 * a), place(a * .985, side * half * .96, rise)], 1), away=place(0., side * 9., 0.))
    if fore: e = np.linspace(1 - fore, 1, 5); b = wide / 2 * np.sqrt(np.maximum(0, 1 - np.abs(2 * e - 1)**2.4)); up = deep * (1 + .28 * (2 * e - 1)**2) + .01; s.use("painted", "trim"); s.grid(np.stack([place((e - .5) * long, b * k, up + .05 * (1 - k * k)) for k in (-1, 0, 1)], 1), away=V(x, y - 9, z)); s.beam(place((.5 - fore) * long, -b[0], up[0]), place((.5 - fore) * long, b[0], up[0]), .06, .12)
    if s.fine == 2 and not nest: s.use("timber", "trim"); w1 = .35 if flat else .41; [s.beam(place(v * long, -wide * w1, deep * .74), place(v * long, wide * w1, deep * .74), .22, .04) for v in (-.24, 0., .24)]


def dories(s, x, y, z, n, turn=0.):
    """Dories nested one in another."""
    for k in range(n if s.fine else 1): boat(s, x, y + .17 * k, z, 4.9, 1.45, .56, "funnel", False, turn, "funnel", nest=0 if not s.fine else 2 if k == n - 1 else 1 if k else 3, flat=True)


def davits(s, x, y, z, long, side):
    boat(s, x, y + 1.1, z, long, long * .28, .8)
    if s.fine: s.use("iron", "house"); [s.line([(x + k, y - .2, z - side * .75), (x + k, y + 2.4, z - side * .75), (x + k, y + 2.9, z - side * .4), (x + k, y + 2.95, z)], .11, "painted", "house") for k in (-long * .38, long * .38)]


def windlass(s, x, y):
    if s.fine < 2: return
    s.use("timber", "hull"); [s.beam((x, y, z), (x, y + .95, z), .22, .3, (1, 0, 0)) for z in (-.95, .95)]; s.pole((x, y + .6, -1.35), (x, y + .6, 1.35), .23, .23, 8, foot=True); s.use("iron", "deck"); s.pole((x, y + .6, -.25), (x, y + .6, .25), .3, .3, 10)


def anchor(s, p, side=1):
    if s.fine < 2: return
    x, y, z = p; s.use("iron", "deck"); s.pole((x, y - 1.5, z), (x, y + .1, z), .055, .05, 5); s.pole((x - .55, y - 1.15, z), (x, y - 1.5, z), .05, .06, 5); s.pole((x, y - 1.5, z), (x + .55, y - 1.15, z), .06, .05, 5); s.use("timber"); s.pole((x, y, z - .8), (x, y, z + .8), .07, .06, 5)


# ---- sailing craft

def sprit(s, h, long, steeve=.24, jib=0., rail=.75, y=None):
    """Bowsprit, with a jib boom when `jib` is given. Returns its outer end."""
    y = float(h.edge(1.)) + rail if y is None else y; d = V(math.cos(steeve), math.sin(steeve), 0); a = V(h.L / 2 - 2.2, y - .15 - .55, 0); b = a + d * (long + 2.2); s.use("timber", "spar"); s.pole(a, b, .20, .13, 8); e = b
    if jib: s.pole(b - d * 2 + V(0, .3, 0), b + d * jib + V(0, .3, 0), .13, .08, 7); e = b + d * jib + V(0, .3, 0)
    if s.fine:
        k = b - d * .3; foot = k + V(-.3, -1.7, 0); [s.line([k, h.at(.93, float(h.edge(.93)), q)], .035, "iron", "deck") for q in (1, -1)]; s.line([k, h.at(1., .6)], .05, "iron", "deck")
        if jib: s.line([k, foot], .10, "timber", "spar"); s.line([e, foot, h.at(1., .9)], .04, "iron", "deck")
    return e


def schooner(s, sails="furled", L=29., topmasts=True, engine=False):
    h = Hull(L, L * .247, (2.0, 1.2, 2.75), "clipper", 2.7, 2.9, "transom", .56, (.55, 2.0), (.36, 1.9)); h.wood(s, .72, .2, .16); e = lambda x: float(h.edge((x + L / 2) / L)); k = L / 29
    fore, main = Mast(s, 5.4 * k, 1, [e(5) + 17.6 * k] + ([e(5) + 25.5 * k] if topmasts else []), .20 * k, .035), Mast(s, -4.0 * k, 1, [e(-4) + 18.6 * k] + ([e(-4) + 27 * k] if topmasts else []), .21 * k, .045)
    end = sprit(s, h, 5.6 * k); [m.shrouds(h, m.heads[0] - 2.2, 3, .62, .72, True, .25, m.heads[-1] - .4 if topmasts else None) for m in (fore, main)]
    by = e(-4) + 1.9; gaff_sail(s, fore, e(5) + 2.0, 7.9 * k, e(5) + 14.4 * k, sails, 1); gaff_sail(s, main, by, 14.2 * k, e(-4) + 14.6 * k, sails, 2, 8.6 * k)
    tops = [m.at(m.heads[0] - 1.9) for m in (fore, main)]; s.rope(tops[0], end - V(.2, 0, 0), .04); s.rope(tops[0], end - V(3.0, .7, 0), .04); s.rope(tops[0] + V(0, 1.4, 0), tops[1] + V(0, 1.6, 0), .03, .1)
    if topmasts: s.rope(fore.at(fore.heads[1] - .4), end, .03); s.rope(fore.at(fore.heads[1] - .4), main.at(main.heads[0] - .2), .024); [s.rope(m.at(m.heads[1] - .4), h.at((m.x - 3.4 * k + L / 2) / L, e(m.x) + .7, q), .024) for m in (fore, main) for q in (1, -1)]
    if sails == "furled": furled(s, end - V(4.2, .86, 0), end - V(.6, .02, 0), .22, 5)
    else:
        a, st = end - V(.3, 0, 0), tops[0]; sail(s, [a, a + V(-5.6 * k, .3, .5), st + (a - st) * .16], .45, 0 if sails == "set" else .14, 7); a = end - V(3.0, .7, 0); sail(s, [a, a + V(-4.6 * k, .7, .4), st + (a - st) * .2], .4, 0 if sails == "set" else .14, 8)
        if topmasts and sails == "set": sail(s, [main.at(main.heads[0] - 1), main.at(main.heads[0] - 1, -7.2 * k) + V(0, 3.4 * k, 2.2), main.at(main.heads[1] - .8)], .3, 0, 9)
    y = e(9 * k); windlass(s, 9.2 * k, y); hatch(s, .6 * k, e(0) + .05, 2.6, 2.3); hatch(s, 3.0 * k, e(2) + .05, 1.4, 1.4)
    s.use("painted", "house"); s.box(7.1 * k, 8.3 * k, y - .3, y + 1.25, -.55, .55); house(s, -11.0 * k, -6.4 * k, 1.75, e(-8) + .02, 1.05, 3, (.34, .3), .45, over=.1); s.use("glass"); s.box(-9.0 * k, -8.0 * k, e(-8) + 1.2, e(-8) + 1.45, -.45, .45)
    if s.fine == 2: s.use("painted", "house"); [s.beam((x, e(5) + 3.0, q * 2.75 * k), (x + 1.1, e(5) + 3.0, q * 2.75 * k), .04, .42) for x in (3.7 * k,) for q in (1, -1)]
    if engine: house(s, -11.6 * k, -9.4 * k, 1.15, e(-9) + 1.05, 1.95, 2, (.5, .55), 1.05, front=3)
    if s.fine == 2: s.use("timber", "spar"); s.turned((-12.3 * k, e(-12) + .75, 0), [(.46, -.05), (.5, 0), (.46, .05)], 12, (1, 0, 0)); s.box(-13.0 * k, -12.4 * k, e(-12), e(-12) + .8, -.3, .3); [anchor(s, h.at(.92, e(L * .42) + .9, q, -.35), q) for q in (1, -1)]
    dories(s, -.6 * k, e(0) + .1, 2.1 * k, 2); s.use("timber", "house"); [s.beam((-14.2 * k, e(-14) + .6, q), (-16.2 * k, e(-14) + 1.2, q), .14, .16) for q in (-1.4, 1.4)]; boat(s, -15.9 * k, e(-14) + .15, 0, 4.6, 1.5, .6, "house", False, math.pi / 2)
    if s.fine == 2:
        for x, z in ((2.0, -1.9), (2.5, -1.5), (-2.2, 1.7), (-2.7, 1.9), (-1.9, -2.0)): s.use("barrel"); s.turned((x * k, e(x) + .06, z * k), [(.23, 0), (.28, .22), (.285, .38), (.23, .74)], 9)
        s.use("rope"); s.turned((9.9 * k, e(10) + .08, -1.3), [(.34, 0), (.36, .1), (.33, .2), (.2, .2)], 9)


def square(s, m, h, yards, rail, state=0.):
    for i, (y, long) in enumerate(yards): m.yard(y, long, state, seed=i + 3)


def brigantine(s):
    L = 33.; h = Hull(L, 7.9, (2.3, 1.5, 3.1), "clipper", 2.4, 2.2, "transom", .6, (.58, 2.2), (.34, 2.0), .94); h.wood(s, 1.0, .3); e = lambda x: float(h.edge((x + L / 2) / L)); f = Mast(s, 7.2, 1, [e(7) + 13.5, e(7) + 21.5, e(7) + 28.5], .25, .02); m = Mast(s, -5.2, 1, [e(-5) + 17.5, e(-5) + 27], .23, .04)
    square(s, f, h, ((e(7) + 9.6, 15.5), (e(7) + 14.2, 13.6), (e(7) + 17.2, 12.6), (e(7) + 21.6, 9.8), (e(7) + 24.8, 7.6)), 1., .25); f.shrouds(h, e(7) + 11.6, 4, .6, 1.0, True, .1, f.heads[1] - .8); m.shrouds(h, e(-5) + 15.5, 4, .6, 1.0, True, .2, m.heads[1] - .5); end = sprit(s, h, 5., .3, 4.2, 1.0)
    for y, a in ((13.2, 5.2), (21, 2.4), (27.8, 0)): s.rope(f.at(e(7) + y), end - V(a, a * .3, 0), .035)
    s.rope(f.at(e(7) + 13), m.at(e(-5) + 3), .035); s.rope(m.at(e(-5) + 16.8), f.at(e(7) + 12), .03); s.rope(m.at(e(-5) + 26.4), f.at(e(7) + 20.5), .025); gaff_sail(s, m, e(-5) + 2.2, 13.4, e(-5) + 13.6, "furled", 4, 8.4); furled(s, end - V(7.2, 2.1, 0), end - V(1.6, .5, 0), .2, 6)
    windlass(s, 11, e(11)); house(s, 2.2, 5.2, 1.7, e(3), 1.9, 2, (.35, .4), 1.0); hatch(s, -.6, e(0) + .05, 3, 2.4); house(s, -13.6, -9.2, 1.9, e(-11), 1.1, 3, (.34, .3), .45, over=.1); boat(s, 3.7, e(3) + 2.05, 0, 5.2, 1.7, .7); [anchor(s, h.at(.93, e(14) + 1.0, q, -.4), q) for q in (1, -1)]
    if s.fine == 2: s.use("timber", "spar"); s.turned((-14.4, e(-14) + .8, 0), [(.5, -.05), (.54, 0), (.5, .05)], 12, (1, 0, 0))


def barque(s):
    L = 46.; h = Hull(L, 9.3, (2.9, 2.1, 3.9), "clipper", 2.6, 2.4, "transom", .62, (.62, 2.3), (.30, 2.2), .95); h.wood(s, 1.15, .5, .0); e = lambda x: float(h.edge((x + L / 2) / L)); f, m, z = Mast(s, 13.2, 1, [e(13) + 13.5, e(13) + 23, e(13) + 32], .29, .02), Mast(s, -1., 1, [e(0) + 14.5, e(0) + 24.5, e(0) + 34], .30, .03), Mast(s, -14., 1, [e(-14) + 15.5, e(-14) + 25], .23, .045)
    for a, q in ((f, 0), (m, 1)): square(s, a, h, ((a.foot + e(a.x) + 9 + q * .6, 18.5), (a.foot + e(a.x) + 13.8 + q, 16.2), (a.foot + e(a.x) + 17 + q, 15.2), (a.foot + e(a.x) + 22 + q, 12), (a.foot + e(a.x) + 26.4 + q, 9)), 1.15, .22)
    f.shrouds(h, e(13) + 11.8, 5, .55, 1.15, True, .1, f.heads[1] - 1); m.shrouds(h, e(0) + 12.8, 5, .55, 1.15, True, .1, m.heads[1] - 1); z.shrouds(h, e(-14) + 13.6, 4, .55, 1.15, True, .1, z.heads[1] - .6); end = sprit(s, h, 6., .3, 5., 1.15)
    for y, a in ((13, 6.4), (22.4, 3), (31.2, 0)): s.rope(f.at(e(13) + y), end - V(a, a * .3, 0), .04); s.rope(m.at(e(0) + y + 1), f.at(e(13) + max(3, y - 10.5)), .035)
    s.rope(z.at(e(-14) + 24.5), m.at(e(0) + 14), .03); s.rope(z.at(e(-14) + 15), m.at(e(0) + 4), .035); gaff_sail(s, z, e(-14) + 2.6, 10.6, e(-14) + 12.4, "furled", 5, 7); furled(s, end - V(8.6, 2.5, 0), end - V(2, .6, 0), .22, 6)
    windlass(s, 18.2, e(18)); house(s, 6.4, 10.4, 2.1, e(8), 2.0, 3, (.35, .4), 1.05); hatch(s, 2.6, e(2) + .05, 3, 2.6); hatch(s, -7, e(-7) + .05, 2.6, 2.4); house(s, -20.4, -16.2, 2.3, e(-18), 1.2, 3, (.36, .32), .5, over=.12); boat(s, 8.4, e(8) + 2.2, 1.0, 6.2, 1.8, .75); boat(s, 8.4, e(8) + 2.2, -1.0, 6.2, 1.8, .75); [anchor(s, h.at(.94, e(21) + 1.1, q, -.4), q) for q in (1, -1)]


def sealer(s):
    """Wooden sealing steamer, barquentine rigged: photographs 3080 and 3168."""
    L = 57.; h = Hull(L, 9.2, (3.3, 2.5, 4.9), "clipper", 3.6, 2.8, "transom", .6, (.6, 2.1), (.32, 2.0), .94); h.wood(s, 1.05, .35, .0); e = lambda x: float(h.edge((x + L / 2) / L)); f, m, z = Mast(s, 15.5, 1, [e(15) + 14, e(15) + 24, e(15) + 32], .30, .02), Mast(s, -1.5, 1, [e(0) + 17.5, e(0) + 29], .29, .035), Mast(s, -17.5, 1, [e(-17) + 14.5, e(-17) + 23], .22, .05)
    square(s, f, h, ((e(15) + 9.4, 18), (e(15) + 14.6, 15.4), (e(15) + 17.0, 14.6), (e(15) + 25.0, 11.4)), 1.05, .3); f.shrouds(h, e(15) + 12.4, 5, .6, 1.05, True, .1, f.heads[1] - 1); m.shrouds(h, e(0) + 15.6, 4, .6, 1.05, True, .1, m.heads[1] - .6); z.shrouds(h, e(-17) + 12.8, 3, .6, 1.05, True, .1, z.heads[1] - .5); end = sprit(s, h, 7.5, .36, 4.2, 1.05)
    for y, a in ((13.6, 6), (23.4, 2.6), (31.4, 0)): s.rope(f.at(e(15) + y), end - V(a, a * .38, 0), .04)
    s.rope(m.at(e(0) + 17), f.at(e(15) + 4), .035); s.rope(m.at(e(0) + 28.4), f.at(e(15) + 22), .025); s.rope(z.at(e(-17) + 22.4), m.at(e(0) + 16), .025); s.rope(z.at(e(-17) + 14), m.at(e(0) + 6), .03)
    gaff_sail(s, m, e(0) + 3.4, 9, e(0) + 14, "none", 4); gaff_sail(s, z, e(-17) + 3.2, 10, e(-17) + 11.6, "furled", 5, 6.6); furled(s, end - V(8.4, 3.0, 0), end - V(1.4, .5, 0), .22, 6)
    for a, y in ((f, f.heads[1] - 2.4), (m, m.heads[1] - 2.0)): s.use("barrel"); s.turned(a.at(y), [(.36, 0), (.42, .5), (.38, 1.1)], 9, cap=False)
    funnel(s, -9.6, e(-9), 8.8, .78, .05, (), 1.1); house(s, -14.8, -6.6, 2.5, e(-10), 2.1, 4, (.36, .4), 1.1); s.use("painted", "house"); s.beam((-3.6, e(-3) + 3.2, -4.3), (-3.6, e(-3) + 3.2, 4.3), 1.7, .1); s.rail([(-4.4, e(-3) + 3.25, -4.3), (-4.4, e(-3) + 3.25, 4.3), (-2.8, e(-3) + 3.25, 4.3), (-2.8, e(-3) + 3.25, -4.3)], close=True); s.use("timber", "house"); [s.beam((x, e(-3), q), (x, e(-3) + 3.2, q), .14, .14, (1, 0, 0)) for x in (-4.2, -3.) for q in (-4.0, 4.0)]
    house(s, 5.6, 10.2, 2.2, e(8), 2.0, 3, (.34, .4), 1.05); hatch(s, 2.4, e(2) + .05, 3, 2.8); windlass(s, 21.5, e(21)); house(s, -26., -21., 2.4, e(-23), 1.2, 3, (.34, .32), .5, over=.12); [cowl(s, x, e(-9) + 2.1, q, 1.5) for x in (-7.4, -12.4) for q in (-1.5, 1.5)]
    for x in (-19.8, -12.4, 1.2):
        for q in (1, -1): davits(s, x, e(x) + 1.2, q * 4.75, 6.6, q)
    s.rail([h.at(t, float(h.edge(t)) + 1.05, 1, .1) for t in (0, .06, .12, .18)], .8); s.rail([h.at(t, float(h.edge(t)) + 1.05, -1, .1) for t in (0, .06, .12, .18)], .8); [anchor(s, h.at(.94, e(26) + .9, q, -.4), q) for q in (1, -1)]


def argus(s):
    """Portuguese banks schooner of steel, four masts, white, with nests of dories on deck."""
    L = 62.; h = Hull(L, 9.9, (3.2, 2.2, 5.0), "spoon", 4.4, 3.4, "transom", .5, (.56, 2.0), (.34, 1.9), .92); h.wood(s, .95, .35, .0); e = lambda x: float(h.edge((x + L / 2) / L)); xs = (19.5, 7.4, -4.8, -17.); ms = [Mast(s, x, 1, [e(x) + 27.5, e(x) + 34.5], .27, .03) for x in xs]; end = sprit(s, h, 4.6, .2, 0, .95)
    for i, m in enumerate(ms): m.shrouds(h, m.heads[0] - 3, 4, .6, .95, True, .2, m.heads[1] - .5); gaff_sail(s, m, e(m.x) + 3.4, 10.6 if i < 3 else 13.4, e(m.x) + 20, "furled", i + 2, 7.2, .17)
    for a, b in zip(ms, ms[1:]): s.rope(a.at(a.heads[0] - 1), b.at(b.heads[0] - 1), .03, .2); s.rope(a.at(a.heads[1] - .3), b.at(b.heads[0]), .024)
    for y, a in ((25.5, 5.6), (25.5, 2.8), (34, 0)): s.rope(ms[0].at(e(19) + y), end - V(a, a * .2, 0), .035)
    furled(s, end - V(5.4, 1.1, 0), end - V(.8, .1, 0), .2, 6); s.use("timber", "house"); house(s, -27.4, -20.4, 2.6, e(-24), 2.2, 5, (.34, .4), 1.1); house(s, -25.8, -22.4, 1.7, e(-24) + 2.3, 2.1, 3, (.5, .6), 1.0, front=4); house(s, 22.6, 25.2, 1.6, e(23), 1.8, 1, (.34, .34), 1.); windlass(s, 26.6, e(26))
    for x in (13.4, 1.4, -10.8):
        for q in (-2.6, 2.6): [dories(s, x + k, e(x) + .1, q, 6) for k in ((-2.6, 2.6) if s.fine else (0,))]
        hatch(s, x, e(x) + .05, 2.6, 2.2)
    s.rail([h.at(t, float(h.edge(t)) + .95, 1, .1) for t in (0, .05, .1, .16, .22)], .75); s.rail([h.at(t, float(h.edge(t)) + .95, -1, .1) for t in (0, .05, .1, .16, .22)], .75); [anchor(s, h.at(.93, e(28) + .6, q, -.3), q) for q in (1, -1)]


# ---- steel ships

def steel(s, h, boot, fore=None, poop=None, bridge=None, high=2.3, rail=1.05, stripe=0., skin="plates", deckpaint="deck", ports=0):
    """Plated hull with raised forecastle, bridge and poop, each given as the stretch of t it covers. Returns the height of the top at t."""
    up = [(a, b, high) for a, b in (r for r in (fore, bridge, poop) if r)]; top = lambda t: float(h.edge(t)) + sum(d for a, b, d in up if a <= t <= b); lift = lambda d: (lambda t: h.edge(t) + d)
    s.use(skin, "bottom"); h.shell(s, [-.6, boot]); s.use(skin, "hull"); h.shell(s, [boot, lambda t: (h.edge(t) + boot) / 2, lift(-stripe)] if s.fine else [boot, lift(-stripe)]); s.use(skin, "trim"); (h.shell(s, [lift(-stripe), lift(0)]) if stripe else None)
    s.use("deck") if deckpaint == "bare" else s.use("painted", deckpaint); h.deck(s, h.edge, camber=.012)
    for a, b, d in up:
        s.use(skin, "hull" if d == high else "house"); n = max(3, int((b - a) * (30, 14, 8)[2 - s.fine]) + 2); h.shell(s, [lift(0), lift(d)], a, b, n=n); s.use("painted", "house"); [h.across(s, t, float(h.edge(t)), float(h.edge(t)) + d, o) for t, o in ((a, -1), (b, 1)) if .002 < t < .998]; s.use("painted", deckpaint) if deckpaint != "bare" else s.use("deck"); h.deck(s, lift(d), a, b, camber=.01, n=n)
        if s.fine: t = np.linspace(a, b, n); [s.rail([h.at(q, float(h.edge(q)) + d, k, .12) for q in t], 1.0, every=1.9) for k in (1, -1)]
    # bulwarks along the open decks
    gaps = sorted([(a, b) for a, b, _ in up] + [(1., 1.)]); at = 0.
    for a, b in gaps:
        if a - at > .02 and rail: s.use(skin, "hull"); n = max(3, int((a - at) * 24) + 2); h.shell(s, [lift(0), lift(rail)], at, a, n=n); s.use("painted", "house"); (h.shell(s, [lift(.02), lift(rail)], at, a, inset=.1, n=n) if s.fine else None)
        at = max(at, b)
    if ports and s.fine == 2:
        s.use("glass")
        for t in np.linspace(.12, .9, ports):
            for k in (1, -1): p = h.at(t, float(h.edge(t)) - .9 - stripe, k, -.02); s.face([p + V(math.cos(a) * .16, math.sin(a) * .16, 0) for a in np.arange(6) * math.pi / 3], (1, 0, 0), (0, 0, k))
    y = np.linspace(-.5, top(1.), 5); p = h.at(np.ones(5), y); s.use(skin, "hull"); [s.beam(a, b, .16, .22, (1, 0, 0), False) for a, b in zip(p, p[1:])]
    if s.fine == 2: s.use("iron", "deck"); [s.beam(h.at(.955, top(.955) - 1.5, k, -.05), h.at(.955, top(.955) - 3.0, k, -.12), .5, .22, (1, 0, 0)) for k in (1, -1)]
    return top


def pole_mast(s, x, y, high, r=.24, booms=(), rake=.03, nest=False, stays=None, half=4., paint="spar"):
    """Steel mast with cargo booms: (direction, length, steepness)."""
    m = Mast(s, x, y, [y + high], r, rake, paint)
    for d, long, up in booms:
        for q in (-1, 1): a = V(x + d * .5, y + 1.6, q * .9); b = a + V(d * math.cos(up), math.sin(up), q * .02) * long; s.use("painted", paint); s.pole(a, b, .13, .09, 6); s.rope(b, m.at(y + high * .82), .03)
    if s.fine:
        for q in (-1, 1): [s.rope(m.at(y + high * .86), V(x - .8 * k, y - .1, q * half), .034) for k in (0, 1, 2)]
    for p in stays or []: s.rope(m.at(y + high * .96), p, .032)
    if nest: s.use("barrel"); s.turned(m.at(y + high * .62, .5), [(.45, 0), (.5, 1.1)], 9, cap=False)
    return m


def coastal(s):
    """Coastal mail steamer: photographs 3005, 3002 and 3003."""
    L = 63.; h = Hull(L, 9.2, (2.7, 2.3, 3.3), "plumb", 1.2, 2.6, "counter", .5, (.66, 2.3), (.2, 2.), .97); top = steel(s, h, .45, (.8, 1.), None, None, 2.1, 1.05, 0., deckpaint="bare", ports=16); e = lambda x: top((x + L / 2) / L); y = float(h.edge(.5))
    house(s, -13.5, 11.5, 3.5, y, 2.35, 11, (.44, .55), 1.1); house(s, -9.5, 10.5, 2.9, y + 2.5, 2.25, 8, (.5, .6), 1.0); house(s, 5.0, 9.4, 2.3, y + 4.9, 2.1, 2, (.7, .7), .95, front=5); s.use("timber", "house"); s.beam((8.4, y + 4.95, -4.4), (8.4, y + 4.95, 4.4), 1.5, .1); s.rail([(9.1, y + 5, -4.4), (9.1, y + 5, -2.3)]); s.rail([(9.1, y + 5, 4.4), (9.1, y + 5, 2.3)])
    [s.rail([(-13.5, y + 2.5, 3.6 * q), (11.6, y + 2.5, 3.6 * q)]) for q in (1, -1)]; funnel(s, -1.5, y + 4.8, 8.4, .98, .05, ((.5, .68),)); m0 = pole_mast(s, 19.5, e(19), 18.5, .24, ((-1, 8.5, .62),), nest=True); pole_mast(s, -19., y, 17, .22, ((1, 7.5, .7), ), stays=[(-1.5, y + 12.8, 0)]); s.rope(m0.at(e(19) + 17.8), (30.6, e(30), 0), .032); hatch(s, 15.4, y + .05, 3.6, 3.2); hatch(s, -17., y + .05, 3.2, 3.0)
    for x in (-7.5, -2.6):
        for q in (1, -1): davits(s, x, y + 2.7, q * 4.4, 7., q)
    [cowl(s, x, y + 4.9, q, 1.6, .3) for x in (1.8, -4.8) for q in (-1.8, 1.8)]; house(s, -27.6, -22.2, 2.2, y + .3, 2.0, 2, (.36, .36), 1.1); windlass(s, 26., e(26))


def liner(s):
    """Passenger and mail steamer of the Red Cross kind: photographs 3026, 3042 and 3071."""
    L = 104.; h = Hull(L, 15.4, (5.2, 4.5, 6.4), "plumb", 2.4, 4.2, "counter", .5, (.68, 2.4), (.18, 2.), .97); top = steel(s, h, .9, (.8, 1.), (0, .12), (.26, .7), 2.4, 1.1, 0., deckpaint="bare", ports=30); e = lambda x: top((x + L / 2) / L); y = float(h.edge(.5)) + 2.4
    s.use("plates", "trim"); h.shell(s, [lambda t: h.edge(t) + .1, lambda t: h.edge(t) + 2.42], .26, .7, -.03); h.shell(s, [lambda t: h.edge(t) + .1, lambda t: h.edge(t) + 2.42], .8, 1., -.03)
    house(s, -22.5, 19.5, 5.7, y, 2.5, 19, (.42, .5), 1.2); house(s, -19., 18., 5.0, y + 2.65, 2.4, 14, (.55, .6), 1.05); house(s, 8.5, 17.2, 4.2, y + 5.2, 2.3, 4, (.7, .7), .95, front=6); house(s, 12., 16.4, 2.6, y + 7.6, 2.1, 2, (.7, .7), .9, front=5); s.use("timber", "house"); s.beam((15.2, y + 7.65, -7.2), (15.2, y + 7.65, 7.2), 1.8, .12); [s.rail([(16, y + 7.7, 7.2 * q), (16, y + 7.7, 2.6 * q)]) for q in (1, -1)]
    [s.rail([(-22.5, y + 2.6, 6.2 * q), (19.6, y + 2.6, 6.2 * q)], every=2.2) for q in (1, -1)]; [s.rail([(-19, y + 5.1, 5.6 * q), (8.5, y + 5.1, 5.6 * q)], every=2.2) for q in (1, -1)]; funnel(s, -2., y + 5, 10.5, 1.55, .07, ((.36, .7),)); m0 = pole_mast(s, 32., e(32), 25, .32, ((-1, 11, .75), (1, 9, .8)), nest=True, half=6); pole_mast(s, -33., float(h.edge(.2)), 24, .3, ((-1, 10, .8), (1, 9, .9)), half=6, stays=[(-2, y + 15, 0)]); s.rope(m0.at(e(32) + 24), (51.6, e(51), 0), .035)
    for x in (-15.5, -8.0, 3.8):
        for q in (1, -1): davits(s, x, y + 5.3, q * 6.4, 8.2, q)
    [cowl(s, x, y + 5.2, q, 2.2, .42) for x in (1.8, -6., -12.) for q in (-2.6, 2.6)]; [hatch(s, x, float(h.edge(.5 + x / L)) + .05, 5, 4.6, .8) for x in (26.6, -30.)]; house(s, -50., -43., 3.2, e(-46), 2.1, 2, (.36, .36), 1.1); windlass(s, 46.5, e(46))


def tramp(s):
    """Three-island cargo steamer: photographs 3036, 3047 and 3051."""
    L = 96.; h = Hull(L, 14., (3.9, 3.2, 5.0), "plumb", 1.8, 3.6, "counter", .5, (.74, 2.6), (.16, 2.), .98); top = steel(s, h, 1.1, (.88, 1.), (0, .11), (.4, .64), 2.3, 1.1, 0., ports=0); e = lambda x: top((x + L / 2) / L); y = float(h.edge(.5)) + 2.3
    house(s, -8.4, .8, 4.2, y, 2.3, 5, (.4, .45), 1.15); house(s, 4.2, 11.4, 5.2, y, 2.4, 3, (.5, .55), 1.1, front=6); house(s, 5., 10.8, 3.6, y + 2.5, 2.2, 3, (.55, .6), 1., front=5); s.use("timber", "house"); s.beam((9.6, y + 4.8, -6.6), (9.6, y + 4.8, 6.6), 1.9, .1); s.rail([(8.7, y + 4.85, -6.6), (8.7, y + 4.85, 6.6), (10.5, y + 4.85, 6.6), (10.5, y + 4.85, -6.6)], close=True); funnel(s, -3.4, y + 2.4, 10., 1.15, .04, ((.5, .72),), 1.05)
    m0 = pole_mast(s, 26., float(h.edge(.77)), 23, .3, ((1, 11, .5), (-1, 11, .45)), half=6); pole_mast(s, -26., float(h.edge(.23)), 23, .3, ((1, 11, .45), (-1, 11, .5)), half=6, stays=[(-3.4, y + 12, 0)]); s.rope(m0.at(float(h.edge(.77)) + 22), (47.6, e(47), 0), .035); [hatch(s, x, float(h.edge(.5 + x / L)) + .05, 7.5, 5.4, .9) for x in (32.6, 19.6, -19.4, -32.8)]; [cowl(s, x, y + 2.4, q, 2.1, .4) for x in (-.4, -6.6) for q in (-2.4, 2.4)]
    for x in (-6., 1.6 - 4):
        for q in (1, -1): davits(s, x if x < -5 else 2.2, y + .1, q * 6.2, 7.4, q)
    house(s, -45.5, -40., 3, e(-42), 2., 2, (.36, .36), 1.1); windlass(s, 44., e(44))
    if s.fine: s.use("iron", "deck"); [s.box(x - .8, x + .8, float(h.edge(.5 + x / L)), float(h.edge(.5 + x / L)) + 1.1, z - .7, z + .7) for x in (27.6, 24.4, -24.4, -27.6) for z in (-2.2, 2.2)]


def tug(s):
    """Harbour tug: photographs 3034 and 2935."""
    L = 27.; h = Hull(L, 6.4, (1.5, 1.15, 2.7), "plumb", .9, 1.8, "counter", .5, (.6, 2.2), (.26, 2.), .97); steel(s, h, .25, None, None, None, 2, .85, .0, skin="hull", deckpaint="bare"); y = float(h.edge(.55)); house(s, -7., 5.6, 1.75, y, 2.2, 6, (.42, .5), 1.05); house(s, 2.4, 5.4, 1.45, y + 2.3, 2.1, 2, (.62, .7), .95, front=4); funnel(s, -1.4, y + 2.3, 6.6, .62, .03, ((.62, .8),), 1.); m = pole_mast(s, 6.6, y, 11.5, .13, (), half=2.6, stays=[(13., 3.4, 0), (-1.4, y + 8.6, 0)]); pole_mast(s, -8., y, 8.5, .1, (), half=2.4)
    s.use("iron", "deck"); s.pole((-8.8, y, 0), (-8.8, y + 1., 0), .16, .16, 7); s.beam((-8.8, y + .8, -.7), (-8.8, y + .8, .7), .18, .18); boat(s, -4.6, y + 2.35, .95, 4.2, 1.4, .55); [cowl(s, .8, y + 2.3, q, 1.1, .2) for q in (-1.2, 1.2)]
    if s.fine:
        for k in (1, -1): s.use("rope"); P = h.at(np.linspace(.03, .97, 12), h.edge(np.linspace(.03, .97, 12)) + .1, k, -.12); [s.pole(a, b, .13, .13, 5, cap=False) for a, b in zip(P, P[1:])]


def gun(s, x, y, long=4.4, face=1, shield=True, r=.10):
    s.use("plates", "house")
    if shield: s.box(x - .6, x + .8, y + .5, y + 2.4, -1.2, 1.2)
    s.use("iron", "deck"); s.pole((x, y, 0), (x, y + 1.1, 0), .5, .4, 8); s.pole((x, y + 1.5, 0), (x + face * long, y + 2.0, 0), r * 1.3, r, 7)


def corvette(s):
    """Convoy escort of the Flower class, forecastle carried aft as in the later ships."""
    L = 62.5; h = Hull(L, 10., (2.4, 2.1, 3.5), "raked", 2.6, 2.0, "counter", .5, (.6, 2.1), (.24, 2.), .95); top = steel(s, h, .35, (.44, 1.), None, None, 2.3, 1., ports=14); e = lambda x: top((x + L / 2) / L); y = e(6); s.use("plates", "trim"); h.shell(s, [.35, lambda t: h.edge(t)], .5, .82, -.03)
    house(s, 2.8, 11., 3.0, y, 2.3, 3, (.32, .32), 1.2, skin="plates"); house(s, 5., 10.6, 2.5, y + 2.4, 2.1, 3, (.5, .5), 1., skin="plates", front=5); s.use("plates", "house"); s.box(5.2, 10.8, y + 4.6, y + 5.8, -3.6, 3.6, top=False, bottom=True); gun(s, 18.6, y + 1.5, 4.2); s.use("plates", "house"); s.pole((18.4, y, 0), (18.4, y + 1.5, 0), 2.1, 2.3, 12); funnel(s, -.8, y - .1, 7.2, 1.25, .1, (), 1.35); m = pole_mast(s, 11.8, y, 19, .24, (), .02, True, [(30.6, e(30), 0), (-.8, y + 7, 0)], 3.4, "house")
    s.use("plates", "house"); s.turned((4., y + 6.8, 0), [(.95, 0), (1.05, .6), (1.05, 1.6), (.7, 2.3), (.05, 2.5)], 10); s.pole((4., y + 2.4, 0), (4., y + 6.8, 0), .55, .5, 7); z = float(h.edge(.3)); s.pole((-9.6, z, 0), (-9.6, z + 2.6, 0), 1.4, 1.7, 12); gun(s, -9.6, z + 2.6, 2.2, -1, False, .07); house(s, -14.8, -5., 2.2, z, 2.2, 3, (.32, .32), 1.2, skin="plates"); s.rail([h.at(t, float(h.edge(t)), 1, .1) for t in np.linspace(0, .43, 9)]); s.rail([h.at(t, float(h.edge(t)), -1, .1) for t in np.linspace(0, .43, 9)])
    if s.fine:
        for q in (-1.6, 1.6): s.use("iron", "deck"); [s.pole((x, z + .75, q - .45), (x, z + .75, q + .45), .23, .23, 7, foot=True) for x in np.arange(-29, -21, .62)]; s.beam((-30, z + .4, q), (-21, z + .5, q), 1., .1)
    [davits(s, 1.4, y + .2, q * 4.7, 7, q) for q in (1, -1)]; [s.box(x - .9, x + .9, y + .1, y + 1., z0 - .5, z0 + .5) for x, z0 in ((-3.8, 2.8), (-3.8, -2.8))]; windlass(s, 25., e(25))


def destroyer(s):
    """Flush-decked destroyer with four funnels, of the kind lent in 1940."""
    L = 95.; h = Hull(L, 9.6, (2.5, 3.0, 5.4), "raked", 1.8, 3.2, "counter", .5, (.52, 1.9), (.24, 2.), .94); top = steel(s, h, .35, None, None, None, 2.3, 0., ports=20); e = lambda x: top((x + L / 2) / L); y = e(18); s.use("plates", "trim"); h.shell(s, [.35, lambda t: h.edge(t)], .3, .62, -.03)
    house(s, 14., 25., 3.0, y, 2.4, 4, (.32, .32), 1.2, skin="plates", front=0); house(s, 16., 23., 2.6, y + 2.5, 2.3, 4, (.55, .6), 1., skin="plates", front=6); s.use("plates", "house"); s.box(16.6, 22., y + 4.9, y + 6.1, -2.7, 2.7, top=False, bottom=True); [funnel(s, x, float(h.edge(.55)), k, .85, .07, (), 1.15) for x, k in ((10.4, 7.8), (4.6, 7.6), (-2.2, 7.0), (-8.0, 6.8))]; m = pole_mast(s, 12.6, y, 22, .2, (), .05, True, [(45., e(45), 0)], 3.2, "house"); pole_mast(s, -27., e(-27), 11, .13, (), .04, False, [(10., y + 17, 0)], 3., "house")
    gun(s, 32., e(32), 4.8); gun(s, -36., e(-36), 4.4, -1); house(s, -34.5, -28., 2.4, e(-31), 2.1, 3, (.32, .32), 1.2, skin="plates"); house(s, -20., -13., 2.6, e(-16), 2.2, 3, (.32, .32), 1.2, skin="plates"); gun(s, -16., e(-16) + 2.3, 3.4, -1, False)
    for q in (1, -1): s.rail([h.at(t, float(h.edge(t)), q, .1) for t in np.linspace(0, 1, 26)], every=2.4); davits(s, -5.4, e(-5) + .2, q * 4.3, 7.4, q)
    if s.fine:
        for q in (-1.4, 1.4): s.use("iron", "deck"); [s.pole((x, 3.3, q - .45), (x, 3.3, q + .45), .23, .23, 7, foot=True) for x in np.arange(-45, -38, .62)]


def side_trawler(s, white=False):
    """Side trawler, with gallows at the rail and the wheelhouse abaft the middle."""
    L = 43. if not white else 66.; k = L / 43; h = Hull(L, L * (.19 if not white else .165), (2.5, 1.6, 3.9), "raked", 2.6 * k, 2., "counter", .5, (.58, 2.1), (.24, 2.), .96); top = steel(s, h, .35, (.8, 1.), (0, .3) if white else None, None, 2.1, 1.05, .0, deckpaint="bare" if not white else "deck", ports=10); e = lambda x: top((x + L / 2) / L); y = float(h.edge(.4))
    house(s, -17.5 * k, -4.5 * k, 2.7 * k**.5, e(-12 * k) if white else y, 2.3, 6, (.36, .36), 1.2, skin="plates"); z = (e(-12 * k) if white else y) + 2.4; house(s, -9.5 * k, -4.7 * k, 2.4 * k**.5, z, 2.3, 3, (.7, .75), .95, skin="plates", front=6); funnel(s, -12.2 * k, z, 4.6, 1.0, .08, ((.4, .7),), 1.4); pole_mast(s, 9.5 * k, y, 17 * k, .24, ((-1, 9 * k, .55),), half=3.4 * k, stays=[(L / 2 - .6, e(L / 2 - 1), 0), (-7 * k, z + 2.4, 0)]); pole_mast(s, -18.6 * k, y, 12 * k, .17, (), half=2.6 * k); [davits(s, -14. * k, z, q * 3.2 * k**.5, 5.2, q) for q in (1, -1)]; hatch(s, 4.2 * k, y + .05, 2.4, 2.2)
    if white:
        for x in (.5, 11., 16.):
            for q in (-3., 3.): dories(s, x, float(h.edge(.5 + x / L)) + .1, q, 6)
    else:
        for x in (8.5, -12.5):
            for q in (1, -1):
                w = h.at(.5 + x / L, float(h.edge(.5 + x / L)) + .4, q, .35); s.use("painted", "trim"); s.pole(w + V(-.8, 0, 0), w + V(-.3, 2.6, 0), .13, .13, 6); s.pole(w + V(.8, 0, 0), w + V(.3, 2.6, 0), .13, .13, 6); s.pole(w + V(-.35, 2.6, 0), w + V(.35, 2.6, 0), .13, .13, 6)
        s.use("rope", "funnel"); [s.turned((x, y + .1, q * 2.6), [(.95, 0), (.8, .45), (.25, .7)], 8) for x, q in ((1.2, 1), (-1.6, 1), (6.6, -1))]; s.use("iron", "deck"); s.pole((-3.2, y + .8, -1.4), (-3.2, y + .8, 1.4), .6, .6, 9, foot=True)


def stern_trawler(s):
    """Stern trawler: house forward, working deck and gantry aft."""
    L = 50.; h = Hull(L, 11.2, (3.4, 3.2, 5.0), "raked", 3.4, .6, "transom", .9, (.62, 2.2), (.16, 2.), .96, .2); top = steel(s, h, .4, (.5, 1.), None, None, 2.4, 1.1, .0, deckpaint="deck", ports=8); e = lambda x: top((x + L / 2) / L); y = e(6); r = [h.at(0., v) for v in (.4, 2., 3.4, 4.5)]; s.use("plates", "hull"); s.face(r + [p * V(1, 1, -1) for p in r[::-1]], (0, 0, 1), (-1, 0, 0))
    house(s, 2., 16., 4.4, y, 2.4, 6, (.42, .42), 1.2, skin="plates", front=5); house(s, 6., 14.6, 3.7, y + 2.5, 2.4, 5, (.9, .8), .95, skin="plates", front=7); funnel(s, 3.2, y + 2.4, 3.6, .55, .05, ((.4, .7),), 1.5); pole_mast(s, 9., y + 5, 7, .16, (), 0, half=2.4); a = float(h.edge(.1))
    s.use("painted", "trim"); [s.pole((-21.5, a, q), (-20.8, a + 8.4, q * .92), .28, .24, 7) for q in (-4.4, 4.4)]; s.pole((-20.8, a + 8.3, -4.2), (-20.8, a + 8.3, 4.2), .3, .3, 7, foot=True); [s.pole((1.2, y, q), (.4, y + 6.4, q), .22, .2, 7) for q in (-3.6, 3.6)]; s.pole((.4, y + 6.3, -3.7), (.4, y + 6.3, 3.7), .24, .24, 7, foot=True); [s.rope((-20.8, a + 8.2, q), (.4, y + 6.2, q), .04) for q in (-3., 3.)]
    s.use("iron", "deck"); [s.pole((-4., a + .9, q - 1), (-4., a + .9, q + 1), .75, .75, 10, foot=True) for q in (-2.6, 2.6)]; s.use("rope", "funnel"); s.turned((-13., a + .1, .4), [(1.7, 0), (1.5, .5), (.4, .9)], 9); boat(s, 4.4, y + 2.6, 3.6, 5., 1.9, .8, "trim"); windlass(s, 20., e(20))


def supply(s):
    """Offshore supply boat."""
    L = 62.; h = Hull(L, 13.6, (2.7, 2.6, 5.0), "raked", 4., .4, "transom", .96, (.62, 2.3), (.12, 2.), .97, .25); top = steel(s, h, .5, (.6, 1.), None, None, 2.7, 1.2, .0, ports=6); e = lambda x: top((x + L / 2) / L); y = e(12); r = [h.at(0., v) for v in (.5, 1.6, 2.7, 3.9)]; s.use("plates", "hull"); s.face(r + [p * V(1, 1, -1) for p in r[::-1]], (0, 0, 1), (-1, 0, 0))
    house(s, 8., 22., 5.4, y, 2.6, 6, (.5, .5), 1.2, skin="plates", front=6); house(s, 10., 20.6, 4.8, y + 2.7, 2.6, 5, (.5, .5), 1.2, skin="plates", front=6); house(s, 11.4, 19., 4.4, y + 5.4, 2.6, 6, (1., 1.), .9, skin="plates", front=8); funnel(s, 9.4, y + 2.7, 4.4, .6, .04, ((.4, .75),), 1.5); pole_mast(s, 14., y + 8.1, 7, .2, (), 0, half=3); s.use("planks"); z = float(h.edge(.3)); s.box(-29., 5., z + .05, z + .2, -5.4, 5.4)
    for x, q, p in ((-20, 2.4, "funnel"), (-13, -2.4, "trim"), (-6, 2.2, "hull")): s.use("ribbed", p); s.box(x - 3, x + 3, z + .2, z + 2.6, q - 1.2, q + 1.2)
    boat(s, 9.6, y + 2.9, 5.6, 6, 2.2, 1.1, "funnel")


def container(s):
    """Container ship of the weekly service from Montreal and Halifax."""
    L = 140.; h = Hull(L, 21.5, (7.2, 6.8, 9.0), "raked", 6., 2.5, "counter", .5, (.7, 2.6), (.14, 2.), .98, .3); top = steel(s, h, 1.4, (.9, 1.), (0, .22), None, 2.6, 1.2, .0, ports=0); e = lambda x: top((x + L / 2) / L); y = e(-56); [house(s, -60. + k * .4, -47., 8.6 - k * .15, y + k * 2.8, 2.75, 5, (.6, .7), 1.2, skin="plates", front=8) for k in range(5)]; house(s, -57., -48., 10.4, y + 14, 2.8, 5, (1.2, 1.1), 1., skin="plates", front=14); funnel(s, -61.5, y + 2, 15, 1.7, .0, ((.55, .8),), 1.4); pole_mast(s, -52., y + 16.9, 7, .25, (), 0, half=2.); pole_mast(s, 62., e(62), 9, .25, (), 0, half=3)
    z = float(h.edge(.5)); rng = np.random.default_rng(4); parts = ("hull", "trim", "funnel", "bottom", "house")
    s.use("painted", "deck"); s.box(-40, 52, z, z + 1.6, -9.8, 9.8)
    for x in np.arange(-33.4, 48, 12.7):
        for j in range(8 if s.fine else 1):
            n = rng.integers(1, 4); w = 2.44 if s.fine else 19.5; q = (j - 3.5) * 2.5 if s.fine else 0
            for c in range(n if s.fine else 2): s.use("ribbed", parts[rng.integers(5)]); s.box(x - 6.05, x + 6.05, z + 1.6 + c * 2.6, z + 1.6 + (c + 1) * 2.6 - .04, q - w / 2, q + w / 2)


# ---- small craft

def dory(s):
    boat(s, 0, -.14, 0, 5.4, 1.5, .62, "hull", False, 0, "bare", flat=True)
    if s.fine: s.use("timber"); [s.line([(-1.9, .42, z), (1.4, .5, z * .6)], .05, "timber", "bare") for z in (-.3, .25)]
def punt(s):
    boat(s, 0, -.22, 0, 6.6, 2.0, .86, "hull", False)
    if s.fine: s.use("timber"); [s.line([(-2.4, .5, z), (1.6, .62, z * .5)], .055, "timber", "bare") for z in (-.4, .35)]
def motorboat(s):
    """Open motor boat, decked at the bow, with a low house over the engine."""
    boat(s, 0, -.32, 0, 9.6, 2.7, 1.12, "hull", False, fore=.24); y = .02; s.use("clapboard", "house"); s.box(-3.3, -1.5, y, y + 1.15, -.62, .62, top=False); s.use("painted", "trim"); s.grid([[(-3.4, y + 1.14, z), (-1.4, y + 1.14, z)] if abs(z) > .1 else [(-3.4, y + 1.27, z), (-1.4, y + 1.27, z)] for z in (-.7, 0., .7)], away=V(-2.4, -9, 0))
    if s.fine < 2: return
    s.use("glass"); [s.face([(-2.6, y + .68, q * .635), (-2.2, y + .68, q * .635), (-2.2, y + .98, q * .635), (-2.6, y + .98, q * .635)], (1, 0, 0), (0, 0, q)) for q in (1, -1)]
    s.use("iron", "deck"); s.pole((-1.9, y + 1.2, .35), (-1.9, y + 1.75, .35), .045, .045, 6); s.use("timber", "trim"); s.beam((-4.62, .55, 0), (-3.6, .98, 0), .05, .06)
def longliner(s):
    """Decked fishing boat of 15 to 20 m with the wheelhouse aft of the middle, from the 1960s on."""
    L = 17.; h = Hull(L, 5.2, (1.5, 1.2, 2.5), "raked", 1.9, .5, "transom", .84, (.58, 2.1), (.2, 2.), .96); h.wood(s, .7, .25, .14); y = float(h.edge(.4)); house(s, -5.6, 1.2, 1.7, y, 2.0, 3, (.5, .5), 1.05, front=4); house(s, -2.2, 1., 1.4, y + 2.1, 1.9, 2, (.6, .6), .9, front=4); pole_mast(s, 2.2, y, 9., .11, ((1, 4.4, .6),), half=2.2, stays=[(8.2, 3.2, 0)]); s.use("iron", "trim"); s.pole((3.6, y + .5, -.8), (3.6, y + .5, .8), .35, .35, 8, foot=True)


KINDS = dict(schooner=lambda s: schooner(s), schooner_dry=lambda s: schooner(s, "drying"), schooner_sail=lambda s: schooner(s, "set"), schooner_motor=lambda s: schooner(s, "furled", 27., False, True), brigantine=brigantine, barque=barque, sealer=sealer, argus=argus, coastal=coastal, liner=liner, tramp=tramp, tug=tug, corvette=corvette, destroyer=destroyer,
             trawler=side_trawler, white_motor=lambda s: side_trawler(s, True), stern_trawler=stern_trawler, supply=supply, container=container, dory=dory, punt=punt, motorboat=motorboat, longliner=longliner)

if __name__ == "__main__":
    made = {}
    for n, f in KINDS.items():
        made[n] = []
        for fine in (2, 1, 0): s = Shape(fine); f(s); made[n].append((s.bake((40, 24, 12)[2 - fine], reach=min(14, 4 + 5 * fine)), s.L))
        print(n, [(len(a["P"]), len(a["I"]), len(b["I"])) for a, b in made[n]], flush=True)
    print(pack(made, OUT, "ships")[1] // 1024, "KB")
