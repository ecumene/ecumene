"""Wheels. Each stands on edge with its axle along y through the origin and its outer face to +y."""
import math
import numpy as np
from kit import *


def spoked(d, r=.62, w=.075, n=12, nave=(.115, .32), rim=.085, spoke=(.05, .064), slot='main', nslot=None, dish=.03, tyre=.013, wear=.42, seed=1):
    """A wheelwright's wheel: turned nave with iron hoops, driven spokes, bent or sawn felloes, shrunk iron tyre."""
    b = Build(d, seed); nslot = nslot or slot; seg = (44, 24, 12)[2 - d]; ri = r - tyre; rn, ln = nave; h = w / 2; c = .006
    # Tyre: the running face is scoured bright.
    b.lathe([(ri, -h), (r - .003, -h), (r, -h + .004), (r, h - .004), (r - .003, h), (ri, h)] if d == 2 else [(ri, -h), (r, -h), (r, h), (ri, h)], (0, dish, 0), n=seg, skin='iron', slot='raw', wear=.62)
    fw = h - .003; q = [(ri, fw), (ri - rim + c, fw), (ri - rim, fw - c), (ri - rim, -fw + c), (ri - rim + c, -fw), (ri, -fw)] if d == 2 else [(ri, fw), (ri - rim, fw), (ri - rim, -fw), (ri, -fw)]
    b.lathe(q, (0, dish, 0), n=seg, skin='paint', slot=slot, wear=wear)
    if d == 2:
        for i in range(n // 2): a = 2 * math.pi * (i + .5) / (n // 2) + math.pi / n; u = v3(math.cos(a), 0, math.sin(a)); t = v3(-u[2], 0, u[0]); m = u * (ri - rim / 2) + v3(0, dish, 0); [b.timber(m + v3(0, s * (fw + .0004), 0) - u * rim * .47, m + v3(0, s * (fw + .0004), 0) + u * rim * .47, .0022, .0016, Y, c=0, skin='iron', slot='raw', wear=0) for s in (1, -1)]
    for i in range(n):
        a = 2 * math.pi * i / n; u = v3(math.cos(a), 0, math.sin(a)); p0, p1 = u * rn * .82, u * (ri - rim + .004) + v3(0, dish, 0); sw, sh = spoke; lead = .006 * (1 if i % 2 else -1)
        if d == 2: b.sweep([p0 + v3(0, lead, 0), p0 * .62 + p1 * .38 + v3(0, lead * .5, 0), p1], rect(sw, sh, .011), Y, scale=[(1, 1.04), (.92, .86), (.74, .62)], caps=(False, False), skin='paint', slot=slot, wear=wear * .75)
        elif d: b.sweep([p0, p1], rect(sw * .9, sh * .85), Y, scale=[1, .72], caps=(False, False), skin='paint', slot=slot, wear=wear * .75)
        else: b.sweep([p0, p1], disc(sw * .58, 3), Y, caps=(False, False), skin='paint', slot=slot, wear=wear * .75)
    k = (18, 9, 5)[2 - d]; i0, i1 = -ln * .54, ln * .46
    prof = [(rn * .30, i0), (rn * .66, i0), (rn * .74, i0 + ln * .12), (rn * .98, -ln * .13), (rn, 0), (rn * .98, ln * .11), (rn * .78, i1 - ln * .12), (rn * .72, i1), (rn * .42, i1)] if d == 2 else [(rn * .3, i0), (rn * .7, i0), (rn, 0), (rn * .74, i1), (rn * .3, i1)]
    b.lathe(prof, (0, 0, 0), n=k, grain='along', skin='paint', slot=nslot, wear=wear * .8)
    if d:
        for t, q in ((i0 + .022, .705), (i1 - .02, .755)) + (((-ln * .17, .955), (ln * .15, .945)) if d == 2 else ()): e = .011; b.lathe([(rn * q - .004, t - e), (rn * q + .005, t - e), (rn * q + .005, t + e), (rn * q - .004, t + e)], (0, 0, 0), n=k, skin='iron', slot='raw', wear=.25)
        b.lathe([(rn * .40, i1 - .002), (rn * .40, i1 + .028), (rn * .30, i1 + .036), (0, i1 + .036)], (0, 0, 0), n=k // 2 + 2, skin='iron', slot='raw', wear=.45)
        if d == 2: b.rod([(0, i1 + .016, rn * .62), (0, i1 + .016, -rn * .75)], .007, 6, skin='iron', slot='raw', wear=.5)
    return b


def light(d, r=.5, w=.032, n=14, slot='main', line=None, rubber=False, hub=(.055, .19), rim=.034, spoke=.022, seed=2, wear=.2, dish=.022):
    """A carriage or light wagon wheel: slim oval spokes in an iron-banded hub, narrow tyre of iron or solid rubber."""
    b = Build(d, seed); seg = (40, 22, 12)[2 - d]; t = .022 if rubber else .008; ri = r - t; h = w / 2; o = (0, dish, 0)
    if rubber: b.lathe([(ri, -h * .9), (r - .008, -h * .82), (r, -h * .4), (r, h * .4), (r - .008, h * .82), (ri, h * .9)] if d == 2 else [(ri, -h), (r, -h * .5), (r, h * .5), (ri, h)], o, n=seg, skin='rubber', slot='raw', wear=.3); b.lathe([(ri - .003, -h), (ri + .003, -h)], o, n=seg, skin='iron', slot='raw') if d == 2 else None
    else: b.lathe([(ri, -h), (r, -h), (r, h), (ri, h)], o, n=seg, skin='iron', slot='raw', wear=.6)
    c = .009; b.lathe([(ri, h), (ri - rim + c, h), (ri - rim, h - c), (ri - rim, -h + c), (ri - rim + c, -h), (ri, -h)] if d == 2 else [(ri, h), (ri - rim, h * .6), (ri - rim, -h * .6), (ri, -h)], o, n=seg, crease=50, skin='gloss', slot=slot, wear=wear)
    if line and d == 2: b.lathe([(ri - rim * .42, h + .0006), (ri - rim * .62, h + .0006)], o, n=seg, skin='gloss', slot=line, wear=wear)
    hr, hl = hub
    for i in range(n):
        a = 2 * math.pi * i / n; u = v3(math.cos(a), 0, math.sin(a)); p0, p1 = u * hr * .8, u * (ri - rim + .003) + v3(0, dish, 0)
        if d == 2: b.sweep([p0, p0 * .8 + p1 * .2, p1], disc(spoke * .5, 8, spoke * .66), Y, scale=[(1.0, 1.35), (.92, 1), (.74, .8)], caps=(False, False), skin='gloss', slot=slot, wear=wear)
        else: b.sweep([p0, p1], disc(spoke * .55, 4 if d else 3), Y, scale=[1, .75], caps=(False, False), skin='gloss', slot=slot, wear=wear)
    k = (16, 8, 5)[2 - d]; a, z = -hl * .5, hl * .5
    b.lathe([(hr * .3, a), (hr * .72, a), (hr * .8, a + .03), (hr * 1.18, -.024), (hr * 1.18, .024), (hr * .74, z - .035), (hr * .66, z - .012), (hr * .5, z)] if d else [(hr * .7, a), (hr * 1.1, 0), (hr * .6, z), (0, z)], (0, 0, 0), n=k, skin='gloss', slot=slot, wear=wear)
    if d: b.lathe([(hr * .56, z - .014), (hr * .56, z + .012), (hr * .44, z + .02), (0, z + .02)], (0, 0, 0), n=max(6, k // 2), skin='bright' if rubber else 'iron', slot='brass' if rubber else 'raw', wear=.4)
    return b


def wire(d, r=.34, w=.032, n=32, hub=(.018, .1), rim='steel', cross=3, seed=3, tyre=None):
    """A bicycle or light car wheel with steel spokes and a pneumatic tyre."""
    b = Build(d, seed); t = tyre or w; seg = (36, 20, 10)[2 - d]; c = r - t / 2; k = (10, 6, 4)[2 - d]
    b.lathe([(c + t / 2 * math.cos(a), t / 2 * math.sin(a)) for a in np.linspace(-math.pi, math.pi, k + 1)], (0, 0, 0), n=seg, crease=80, skin='rubber', slot='raw', wear=.3)
    ri = r - t; b.lathe([(ri + .004, t * .32), (ri - .006, t * .30), (ri - .011, 0), (ri - .006, -t * .30), (ri + .004, -t * .32)], (0, 0, 0), n=seg, crease=60, skin='bright', slot=rim, wear=.35)
    if d:
        m = n if d == 2 else n // 2; hr, hl = hub
        for i in range(m): s = 1 if i % 2 else -1; a = 2 * math.pi * i / m; e = a + (1 if i % 4 < 2 else -1) * cross * 2 * math.pi / n; b.rod([v3(math.cos(e) * hr, s * hl * .38, math.sin(e) * hr), v3(math.cos(a) * (ri - .008), 0, math.sin(a) * (ri - .008))], .0011 if r < .4 and w < .06 else .002, 4 if d == 2 else 3, skin='bright', slot='steel', wear=.3)
        b.lathe([(0, -hl / 2), (hr * .6, -hl / 2), (hr, -hl * .38), (hr * .55, -hl * .3), (hr * .55, hl * .3), (hr, hl * .38), (hr * .6, hl / 2), (0, hl / 2)], (0, 0, 0), n=10 if d == 2 else 5, skin='bright', slot='steel', wear=.3)
    return b


def tyre(b, r, w, bead, n, tread=0, white=None, tone='raw'):
    """A motor tyre: shoulders, side walls, and grooves when close. `white` is the inner and outer radius of a white wall."""
    d = b.d; h = w / 2; sh = min(.03, w * .2); side = [(bead, h * .72), (bead + (r - bead) * .38, h), (r - sh * 1.5, h * .97), (r - sh * .35, h * .80), (r, h * .60)]; prof = side + [(r, -h * .60)] + [(a, -t) for a, t in side[::-1][1:]]
    if d == 0: prof = [(bead, h * .8), (r - sh, h), (r, h * .6), (r, -h * .6), (r - sh, -h), (bead, -h * .8)]
    b.lathe(prof, (0, 0, 0), n=n, crease=48, skin='rubber', slot=tone, wear=.3)
    if tread and d == 2:
        for t in np.linspace(-.42, .42, tread): b.lathe([(r + .0006, h * t + .0022), (r + .0006, h * t - .0022)], (0, 0, 0), n=n, skin='rubber', slot='black', wear=0)
    if white and d: b.lathe([(white[0], h * .93 + .003), ((white[0] + white[1]) / 2, h + .0035), (white[1], h + .002)], (0, 0, 0), n=n, crease=80, skin='rubber', slot='white', wear=.3)


def pressed(d, r=.33, w=.16, rim=.2, slot='main', cap='bright', capr=.085, dish=.02, holes=0, white=None, seed=4, trim=None, tread=4, bolts=0, style='disc'):
    """A pressed steel motor wheel with hub cap: plain disc, slotted, or with the bolt circle showing."""
    b = Build(d, seed); seg = (32, 18, 10)[2 - d]; h = w / 2; tyre(b, r, w, rim + .012, seg, tread, white)
    lip = [(rim + .014, h * .74), (rim + .006, h * .78), (rim - .004, h * .70), (rim - .014, h * .42)]; face = [(rim - .03, h * .30 - dish), (rim * .62, h * .42 - dish * .2), (capr * 1.25, h * .50), (capr * 1.05, h * .50), (0, h * .50)]
    if style == 'open': face = [(rim - .02, 0), (rim * .55, h * .1), (capr * 1.2, h * .25), (0, h * .25)]
    b.lathe(lip + face if d else [(rim + .012, h * .74), (rim * .7, h * .35), (0, h * .45)], (0, 0, 0), n=seg, crease=30, skin='gloss' if slot != 'steel' else 'bright', slot=slot, wear=.2)
    if d: b.lathe([(rim + .012, -h * .74), (rim - .012, -h * .6), (rim * .5, -h * .2), (0, -h * .2)], (0, 0, 0), n=seg // 2, skin='iron', slot='raw', wear=.1)
    if trim and d: b.lathe([(rim + .010, h * .80), (rim - .002, h * .90), (rim - trim, h * .62), (rim - trim - .004, h * .50)], (0, 0, 0), n=seg, crease=50, skin='bright', slot='raw', wear=.15)
    if cap: z = h * .50; b.lathe([(capr, z), (capr * .97, z + .014), (capr * .80, z + .030), (capr * .4, z + .038), (0, z + .040)] if d else [(capr, z), (0, z + .03)], (0, 0, 0), n=seg // 2 + 4 if d else 6, crease=50, skin=cap, slot='raw' if cap == 'bright' else slot, wear=.2)
    if holes and d == 2:
        for i in range(holes): a = 2 * math.pi * (i + .5) / holes; u = v3(math.cos(a), 0, math.sin(a)); t = v3(-u[2], 0, u[0]); q = u * (rim - .032); b.sweep([q - t * .022 + v3(0, h * .36 - dish, 0), q + t * .022 + v3(0, h * .36 - dish, 0)], rect(.016, .004, .001), Y, skin='rubber', slot='black', wear=0)
    if bolts and d == 2:
        for i in range(bolts): a = 2 * math.pi * i / bolts; b.lathe([(.010, h * .44), (.010, h * .56), (0, h * .56)], (math.cos(a) * rim * .5, 0, math.sin(a) * rim * .5), n=6, skin='bright', slot='steel', wear=.5)
    return b


def artillery(d, r=.38, w=.09, n=10, slot='main', rim=.29, capr=.05, seed=5, solid=False, tone='raw', stout=1.0):
    """An early motor wheel: wooden spokes in a pressed hub, clincher or solid tyre."""
    b = Build(d, seed); seg = (34, 20, 10)[2 - d]; h = w / 2
    if solid: b.lathe([(rim, h * .8), (r - .012, h * .86), (r, h * .6), (r, -h * .6), (r - .012, -h * .86), (rim, -h * .8)], (0, 0, 0), n=seg, skin='rubber', slot='raw', wear=.45)
    else: tyre(b, r, w, rim - .004, seg, 3, tone=tone)
    b.lathe([(rim, h * .55), (rim + .012, h * .72), (rim + .004, h * .76), (rim - .008, h * .52), (rim - .030, h * .36), (rim - .030, -h * .36), (rim - .008, -h * .52), (rim + .004, -h * .76)], (0, 0, 0), n=seg, skin='gloss', slot=slot, wear=.25)
    for i in range(n):
        a = 2 * math.pi * (i + .5) / n; u = v3(math.cos(a), 0, math.sin(a)); b.sweep([u * capr * 1.1, u * (rim - .02)], disc(.020 * stout, 8 if d == 2 else 4 if d else 3, .024 * stout), Y, scale=[(1.15, 1.1), (.72, .8)], caps=(False, False), skin='gloss', slot=slot, wear=.2)
    k = (14, 8, 5)[2 - d]; b.lathe([(0, -.05), (capr * 1.7, -.05), (capr * 1.75, .018), (capr * 1.1, .03), (capr, .062), (capr * .8, .075), (0, .078)] if d else [(capr * 1.6, 0), (0, .06)], (0, 0, 0), n=k, crease=30, skin='gloss', slot=slot, wear=.2)
    if d: b.lathe([(capr * .86, .06), (capr * .82, .085), (capr * .6, .094), (0, .096)], (0, 0, 0), n=k, crease=50, skin='bright', slot='brass' if solid or r > .36 else 'raw', wear=.2)
    return b
