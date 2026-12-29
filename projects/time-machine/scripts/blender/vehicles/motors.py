"""Motor vehicles from the 1930s to the 2010s: ordinary types of their time, not any one maker's car.

Which kinds stood in these streets follows photographs of Water Street about 1949 and 1959 (Ingenium, CN Images X-31330, X-45259), of a taxi
stand (Memorial University 2797), a lorry (2901), a panel van (ICH Avalon 10263), and Water Street in 1962 in colour (bus, van, taxi, estate car).
"""
import math
import numpy as np
from bodywork import *
from kit import *
from wheels import *

# ---- 1930s: narrow bodies, separate wings ----
def old(c, posts, bays, solid, seams, seats, roof=None, wings='main', grill=True, tail=None, nose=None, trunk=False):
    """Body, wings, running boards and lamps of a car of the middle 1930s, built on the lines `c`."""
    def body(d):
        b = Build(d, 101); c.shell(b); c.cabin(b, posts, roof=roof, solid=solid); c.inside(b, seats); wb, r = c.wb, c.r; R = r + .075
        wing(b, [(wb + R + .10, r - .10), (wb + R + .03, r + .16), (wb + .24, r + R - .10), (wb - .06, r + R - .02), (wb - .36, r + R - .16), (wb - .60, r + .14), (wb - .84, r + .01), (wb - 1.02, r)], c.track - .20, c.track + .13, slot=wings)
        wing(b, [(R + .16, r), (R + .02, r + .16), (.22, r + R - .09), (-.04, r + R), (-.32, r + R - .14), (-R - .05, r + .10), (-R - .10, r - .12)], c.track - .18, c.track + .14, slot=wings)
        for s in (1, -1): b.timber((wb - 1.0, s * (c.track - .02), r - .015), (R + .12, s * (c.track - .02), r - .015), .27, .03, c=.006 if d == 2 else 0, skin='rubber', slot='black', wear=.4); d and b.strap([(wb - 1.0, s * (c.track + .118), r - .012), (R + .12, s * (c.track + .118), r - .012)], .02, .036, **CHROME)
        if grill: x = c.x1; w = float(c.plan(x - .02)); zt = float(c.top(x)); grille(b, x + .035, w * .86, c.low + .10, zt + .04, 15 if d == 2 else 7, upright=True, bow=.07)
        for s in (1, -1): b.lathe([(.02, -.24), (.075, -.17), (.112, -.03), (.118, .02), (.108, .03)], (c.x1 - .16, s * .40, r + R + .06), X, n=16 if d == 2 else 8, crease=60, skin='bright' if d else 'gloss', slot='grey' if d else 'main'); b.lathe([(.108, .024), (.06, .036), (0, .040)], (c.x1 - .16, s * .40, r + R + .06), X, n=14 if d == 2 else 7, skin='bright', slot='lamp', wear=0); d and b.rod([(c.x1 - .22, s * .40, r + R - .02), (c.x1 - .30, s * .30, r + R - .16)], .02, 6, skin='gloss', slot=wings)
        if d: [b.lathe([(.045, -.05), (.05, 0), (.045, .012)], (c.x0 + .12, s * (c.track - .02), r + .34), -X, n=10, **CHROME) or b.lathe([(.044, .010), (0, .018)], (c.x0 + .12, s * (c.track - .02), r + .34), -X, n=10, skin='bright', slot='tail', wear=0) for s in (1, -1)]
        c.seams(b, seams); c.handles(b, [x + .05 for x in seams[:-1]], q=.88); c.mirror(b); c.wipers(b)
        for e, z in ((1, r + .05), (0, r + .06)): n = 9 if d == 2 else 5; e_ = 1 if e else -1; x = (wb + R + .20) if e else -R - .22; b.sweep([(x - e_ * .10 * q * q, q * (c.track + .10), z) for q in np.linspace(-1, 1, n)], rect(.03, .085, .008 if d == 2 else 0), Z, **CHROME); d and [b.rod([(x - e_ * .02, s * .40, z), (x - e_ * .30, s * .38, z + .02)], .016, 5, **DARK) for s in (1, -1)]
        c.plate(b, wb + R + .24, r + .17, 9); c.plate(b, c.x0 - .02, r + .42, 9, False); underneath(b, wb, c.track, r, c.x0 + .1, c.x1 - .1)
        if d == 2:   # louvres and mascot
            for s in (1, -1):
                for i in range(12): x = c.xfb + .22 + i * .05; p = c.side(x, .52) * [1, s, 1]; b.timber(p + (0, 0, -.10), p + (0, 0, .10), .012, .010, up=v3(0, s, 0), c=0, skin='gloss', slot='black')
            b.sweep([(c.x1 + .02, 0, zt + .06), (c.x1 - .02, 0, zt + .12), (c.x1 - .16, 0, zt + .14)], rect(.02, .03, .006), Z, **CHROME)
        if tail: tail(b, c)
        return b
    def glass(d): b = Build(d, 102); c.glass(b, bays); return b
    return body, glass


S35 = Car(2.85, .36, 0, .70, [(-.62, .40), (-.50, .54), (-.10, .67), (.60, .71), (1.45, .69), (1.95, .60), (2.40, .42), (3.05, .27), (3.12, .24)], [(-.62, .70), (-.45, .92), (.0, 1.08), (.8, 1.13), (1.9, 1.14), (3.0, 1.12), (3.12, 1.08)], [(-.62, .03), (-.2, .10), (1.9, .09), (3.12, .05)], (-.18, .06, 1.56, 1.80), (1.76, .59), low=.40, mid=.75, tuck=.05, bevel=.10, inset=.05, bulge=(.12, .05), dome=.17)
S40 = Car(2.95, .35, .42, .74, [(-1.10, .46), (-.98, .62), (-.6, .80), (0, .90), (.9, .92), (2.5, .92), (3.1, .90), (3.42, .84), (3.62, .72), (3.71, .60), (3.76, .44)], [(-1.10, .64), (-.9, .82), (-.4, .98), (.2, 1.04), (1.2, 1.06), (2.1, 1.04), (2.9, 1.0), (3.4, .95), (3.62, .88), (3.72, .80), (3.76, .73)], [(-1.10, .04), (-.7, .10), (-.2, .10), (2.0, .10), (2.5, .20), (3.2, .20), (3.55, .16), (3.76, .04)], (-.60, .16, 1.50, 1.98), (1.70, .62), low=.25, mid=.55, tuck=.07, bevel=.12, inset=.13, bulge=(.16, .10), dome=.17, crease=48)
S50 = Car(2.92, .345, .405, .75, [(-1.14, .62), (-1.06, .76), (-.8, .88), (0, .935), (1.0, .94), (2.2, .935), (2.92, .92), (3.4, .885), (3.58, .85), (3.68, .79), (3.735, .70), (3.76, .58)], [(-1.14, .74), (-1.0, .86), (-.5, .97), (.3, 1.02), (1.2, 1.03), (2.0, 1.02), (2.9, 1.0), (3.4, .96), (3.58, .92), (3.68, .87), (3.735, .81), (3.76, .75)], [(-1.14, .03), (-.8, .10), (-.2, .11), (2.0, .08), (2.4, .12), (3.2, .11), (3.6, .07), (3.76, .02)], (-.46, .20, 1.46, 2.0), (1.66, .63), low=.24, mid=.56, tuck=.08, bevel=.11, inset=.12, bulge=(.18, .13), dome=.15, crease=48)
B55 = Car(2.52, .315, .375, .62, [(-.86, .52), (-.78, .64), (-.4, .74), (0, .77), (1.0, .78), (1.9, .775), (2.52, .76), (2.9, .715), (3.04, .67), (3.12, .60), (3.16, .52), (3.18, .44)], [(-.86, .70), (-.72, .82), (-.3, .93), (.3, .97), (1.2, .98), (1.8, .97), (2.5, .94), (2.9, .90), (3.05, .86), (3.14, .79), (3.18, .72)], [(-.86, .04), (-.5, .09), (-.1, .10), (1.75, .07), (2.1, .11), (2.8, .10), (3.18, .03)], (-.30, .10, 1.24, 1.68), (1.56, .54), low=.22, mid=.52, tuck=.07, bevel=.09, inset=.10, bulge=(.13, .09), dome=.13, crease=48)
A60 = Car(3.0, .345, .40, .78, [(-1.34, .80), (-1.25, .90), (-.6, .97), (0, .98), (1.2, .98), (2.4, .97), (3.0, .96), (3.6, .93), (3.86, .88), (3.92, .80)], [(-1.34, .78), (-1.2, .92), (-.6, .97), (.2, .95), (1.4, .96), (2.4, .95), (3.2, .92), (3.7, .88), (3.92, .80)], [(-1.34, .02), (-1.0, .02), (-.3, .05), (2.0, .04), (2.6, .07), (3.4, .06), (3.92, .02)], (-.40, .14, 1.42, 1.94), (1.42, .68), low=.23, mid=.58, tuck=.07, bevel=.05, inset=.10, bulge=(.14, .16), crease=28, flat=.4, dome=.085)
E60 = Car(3.0, .345, .40, .78, [(-1.34, .86), (-1.25, .93), (-.6, .97), (0, .98), (1.2, .98), (2.4, .97), (3.0, .96), (3.6, .93), (3.86, .88), (3.92, .80)], [(-1.34, .92), (-1.2, .95), (-.6, .95), (.2, .95), (1.4, .96), (2.4, .95), (3.2, .92), (3.7, .88), (3.92, .80)], [(-1.34, .02), (-.3, .04), (2.0, .04), (2.6, .07), (3.4, .06), (3.92, .02)], (-1.26, -1.02, 1.42, 1.94), (1.45, .70), low=.23, mid=.58, tuck=.07, bevel=.05, inset=.10, bulge=(.04, .16), crease=28, flat=.4, dome=.085)
S72 = Car(2.82, .335, .385, .74, [(-1.20, .72), (-1.12, .82), (-.5, .89), (0, .90), (1.2, .905), (2.3, .90), (2.82, .89), (3.4, .85), (3.64, .80), (3.70, .72)], [(-1.20, .74), (-1.1, .86), (-.5, .91), (.3, .90), (1.4, .90), (2.2, .89), (3.0, .86), (3.5, .82), (3.70, .74)], [(-1.20, .02), (-.6, .03), (-.2, .05), (1.9, .04), (2.4, .06), (3.3, .05), (3.70, .01)], (-.46, .26, 1.28, 1.88), (1.37, .62), low=.22, mid=.55, tuck=.08, bevel=.045, inset=.10, bulge=(.10, .11), crease=26, flat=.5, dome=.09)
H82 = Car(2.40, .285, .335, .66, [(-.68, .70), (-.62, .76), (-.2, .79), (0, .795), (1.0, .80), (1.9, .795), (2.4, .785), (2.88, .75), (3.06, .70), (3.10, .64)], [(-.68, .84), (-.6, .88), (0, .89), (.9, .88), (1.6, .87), (2.4, .82), (2.9, .77), (3.10, .70)], [(-.68, .02), (-.3, .04), (1.6, .03), (2.0, .05), (2.8, .04), (3.10, .01)], (-.62, -.16, 1.00, 1.64), (1.35, .57), low=.20, mid=.52, tuck=.07, bevel=.035, inset=.09, bulge=(.07, .08), crease=26, flat=.6, dome=.075)
S88 = Car(2.62, .30, .35, .70, [(-1.02, .74), (-.95, .82), (-.4, .86), (0, .865), (1.1, .87), (2.1, .865), (2.62, .86), (3.2, .83), (3.46, .78), (3.50, .72)], [(-1.02, .88), (-.95, .92), (-.4, .92), (.3, .91), (1.3, .90), (2.0, .89), (2.8, .84), (3.3, .78), (3.50, .72)], [(-1.02, .015), (-.5, .02), (-.1, .04), (1.7, .03), (2.2, .045), (3.1, .035), (3.50, .01)], (-.32, .28, 1.18, 1.80), (1.39, .61), low=.20, mid=.53, tuck=.07, bevel=.03, inset=.09, bulge=(.08, .09), crease=24, flat=.7, dome=.08)
S96 = Car(2.56, .31, .36, .70, [(-.94, .60), (-.84, .74), (-.4, .84), (0, .86), (1.1, .865), (2.0, .86), (2.56, .84), (3.0, .74), (3.26, .56), (3.32, .42)], [(-.94, .82), (-.8, .93), (-.3, .95), (.3, .94), (1.3, .92), (1.9, .90), (2.6, .82), (3.1, .70), (3.32, .58)], [(-.94, .04), (-.5, .06), (-.1, .07), (1.7, .05), (2.2, .09), (3.0, .07), (3.32, .02)], (-.46, .24, 1.08, 1.94), (1.42, .57), low=.20, mid=.55, tuck=.09, bevel=.09, inset=.12, bulge=(.15, .15), crease=40, dome=.11)
V90 = Car(2.85, .32, .37, .74, [(-.80, .84), (-.74, .88), (-.2, .90), (0, .905), (1.2, .91), (2.2, .905), (2.85, .89), (3.3, .84), (3.54, .76), (3.60, .66)], [(-.80, .98), (-.7, 1.0), (.3, 1.0), (1.4, .99), (2.2, .98), (2.8, .92), (3.3, .84), (3.60, .72)], [(-.80, .02), (-.3, .03), (2.0, .04), (2.5, .06), (3.2, .05), (3.60, .01)], (-.74, -.56, 1.40, 2.24), (1.68, .71), low=.22, mid=.58, tuck=.07, bevel=.05, inset=.08, bulge=(.05, .11), crease=26, flat=.6, dome=.09)
P85 = Car(3.0, .37, .43, .78, [(-1.22, .93), (-1.15, .96), (0, .975), (1.2, .98), (2.3, .975), (3.0, .97), (3.55, .94), (3.78, .90), (3.82, .84)], [(-1.22, 1.06), (-.6, 1.07), (.4, 1.08), (1.4, 1.08), (2.2, 1.07), (3.0, 1.03), (3.6, .98), (3.82, .92)], [(-1.22, .0), (.4, .0), (.8, .03), (2.0, .03), (2.6, .05), (3.5, .04), (3.82, .01)], (.62, .74, 1.64, 2.10), (1.80, .69), low=.34, mid=.66, tuck=.05, bevel=.04, inset=.08, bulge=(.02, .09), crease=26, flat=.6, dome=.09)

X14 = Car(2.66, .355, .42, .78, [(-.92, .66), (-.84, .79), (-.45, .885), (0, .91), (1.1, .915), (2.0, .91), (2.66, .90), (3.1, .84), (3.36, .70), (3.43, .54)], [(-.92, 1.10), (-.78, 1.13), (-.2, 1.125), (.7, 1.10), (1.6, 1.08), (2.1, 1.065), (2.7, 1.03), (3.2, .95), (3.43, .82)], [(-.92, .02), (-.5, .02), (1.9, .04), (2.3, .075), (3.0, .07), (3.43, .02)], (-.86, -.60, 1.12, 2.02), (1.69, .63), low=.27, mid=.72, tuck=.075, bevel=.075, inset=.10, bulge=(.09, .15), crease=34, flat=.2, dome=.115)


def car(c, posts, bays, solid, seams, seats, dress, roof=None, trim=None, frame=None, blind=False):
    """A car with its wings in one with the body. `dress` adds what tells one maker's year from another."""
    def body(d):
        b = Build(d, 103); c.shell(b); c.cabin(b, posts, roof=roof, solid=solid, trim=trim, frame=frame, blind=blind); c.inside(b, seats); c.lips(b); c.lids(b); c.seams(b, seams); c.handles(b, [x + .06 for x in seams[:-1]]); c.mirror(b); c.wipers(b); d and underneath(b, c.wb, c.track, c.r, c.x0 + .2, c.x1 - .2, False); dress(b, c); return b
    def glass(d): b = Build(d, 104); c.glass(b, bays, blind); return b
    return body, glass


def dress40(b, c):
    c.bumper(b, True, .46, over=.34); c.bumper(b, False, .48, over=.32); c.lamp(b, 3.62, .60, .79, .098, deep=.10); c.lamp(b, -.98, .60, .74, .045, False)
    grille(b, c.x1 + .035, .36, .40, .80, 9 if b.d == 2 else 5, bow=.10); c.strip(b, .86, 1.1, 3.4); c.plate(b, c.x1 + .13, .58, 12); c.plate(b, c.x0 - .03, .66, 12, False)
    b.d and b.sweep([(c.x1 - .02, 0, .86), (3.3, 0, 1.13), (2.5, 0, 1.23), (2.1, 0, 1.17)], rect(.018, .02), Z, **CHROME)


def dress50(b, c):
    c.bumper(b, True, .44, .12, over=.36); c.bumper(b, False, .46, .12, over=.34); c.lamp(b, 3.725, .60, .77, .096, deep=.06); c.lamp(b, -1.10, .60, .80, .05, False); grille(b, c.x1 + .055, .56, .52, .70, 3, bow=.13, t=.034); b.d and [b.timber((c.x1 + .02 - .12 * (y / .56) ** 2, y, .52), (c.x1 + .02 - .12 * (y / .56) ** 2, y, .70), .025, .02, Y, c=0, **CHROME) for y in np.linspace(-.45, .45, 7)]
    c.strip(b, .62, 1.05, 3.45); c.strip(b, .55, -.85, -.40); b.d and b.sweep([(3.70, 0, .84), (3.55, 0, .98), (2.9, 0, 1.09), (2.1, 0, 1.115)], rect(.02, .022), Z, **CHROME); c.plate(b, c.x1 + .16, .58, 17); c.plate(b, c.x0 - .03, .70, 17, False); b.d and b.sweep([(c.x0 + .06, -.62, .60), (c.x0 - .01, 0, .60), (c.x0 + .06, .62, .60)], rect(.03, .03), Z, **CHROME)


def dress55(b, c):
    c.bumper(b, True, .42, .10, over=.26); c.bumper(b, False, .43, .10, over=.26); c.lamp(b, 3.14, .50, .74, .085, deep=.06); c.lamp(b, 3.165, .47, .56, .035, slot='amber', deep=.02); c.lamp(b, -.82, .52, .72, .04, False); grille(b, c.x1 + .045, .33, .50, .76, 8 if b.d == 2 else 4, bow=.08); c.strip(b, .70, .0, 2.9, .016); c.plate(b, c.x1 + .13, .44, 18); c.plate(b, c.x0 - .03, .62, 18, False); b.d and b.sweep([(3.12, 0, .84), (2.9, 0, .96), (2.4, 0, 1.03), (1.8, 0, 1.045)], rect(.016, .018), Z, **CHROME)


def dress60(b, c):
    c.bumper(b, True, .45, .15, .06, .09, .4); c.bumper(b, False, .47, .15, .06, .09, .4); [c.lamp(b, c.x1 + .015, y, .69, .075) for y in (.70, .52)]; c.lamp(b, c.x0 - .01, .72, .72, .075, False); grille(b, c.x1 + .035, .62, .58, .78, 6 if b.d == 2 else 3, bow=.03); c.strip(b, .80, c.x0 + .1, c.x1 - .1, .026); c.strip(b, .97, c.x0 + .15, c.x1 - .1, .016); b.d and c.strip(b, .03, .45, 2.55, .03)
    c.plate(b, c.x1 + .14, .47, 20); c.plate(b, c.x0 - .03, .62, 20, False); b.d and b.timber((c.x0 - .012, -.60, .72), (c.x0 - .012, .60, .72), .02, .12, X, c=0, skin='bright', slot='grey')


def rack(b, x0, x1, y, z0, z1, k):
    """Rails and bars on the roof."""
    if b.d: [b.sweep([(x0 - .06, s * y, z0), (x0, s * y, z1), (x1, s * y, z1), (x1 + .06, s * y, z0)], disc(.011, 5), **k) for s in (1, -1)]; [b.rod([(x, -y, z1), (x, y, z1)], .010, 5, **k) for x in np.linspace(x0 + .2, x1 - .2, 3)]


def dress60_estate(b, c):
    dress60(b, c); rack(b, -.85, .75, .56, 1.415, 1.48, CHROME)


def dress72(b, c):
    c.bumper(b, True, .44, .12, .06, .06, .34, .03, over=.30); c.bumper(b, False, .46, .12, .06, .06, .34, .03); c.lamp(b, c.x1 + .01, .62, .66, .085); grille(b, c.x1 + .025, .48, .57, .75, 9 if b.d == 2 else 4, bow=.01, t=.012); c.box_lamp(b, c.x0 - .01, .46, .76, .64, .76, False); c.box_lamp(b, c.x1 - .02, .74, .80, .56, .64, slot='amber', wrap=.05); c.strip(b, .55, c.x0 + .1, c.x1 - .1, .022); c.plate(b, c.x1 + .11, .44, 22); c.plate(b, c.x0 - .03, .60, 22, False); b.d and c.strip(b, .03, .42, 2.40, .03)


def dress82(b, c):
    k = dict(skin='rubber', slot='dark', wear=.2); c.bumper(b, True, .43, .15, .07, .06, .30, .02, **k); c.bumper(b, False, .44, .15, .07, .06, .30, .02, **k); c.box_lamp(b, c.x1 - .01, .42, .64, .55, .69); grille(b, c.x1 + .012, .38, .55, .69, 7 if b.d == 2 else 3, bow=.0, t=.010, skin='rubber', slot='dark'); c.box_lamp(b, c.x0 - .015, .50, .72, .62, .80, False); c.box_lamp(b, c.x1 - .02, .645, .70, .55, .68, slot='amber', wrap=.06); c.strip(b, .48, c.x0 + .06, c.x1 - .1, .045, **k); c.plate(b, c.x1 + .10, .42, 27); c.plate(b, c.x0 - .03, .70, 27, False)


def dress88(b, c):
    k = dict(skin='gloss', slot='second', wear=.2); c.bumper(b, True, .43, .18, .08, .08, .36, .03, **k); c.bumper(b, False, .45, .18, .08, .08, .36, .03, **k); c.box_lamp(b, c.x1 - .005, .44, .73, .58, .70); grille(b, c.x1 + .018, .40, .57, .71, 8 if b.d == 2 else 4, bow=.0, t=.010); c.box_lamp(b, c.x0 - .015, .40, .78, .66, .82, False); c.box_lamp(b, c.x1 - .02, .73, .78, .58, .70, slot='amber', wrap=.08); c.strip(b, .46, c.x0 + .06, c.x1 - .1, .040, skin='rubber', slot='dark'); c.plate(b, c.x1 + .12, .43, 29); c.plate(b, c.x0 - .03, .60, 29, False)


def dress96(b, c):
    k = dict(skin='gloss', slot='main', wear=.15); c.bumper(b, True, .36, .22, .10, .07, .42, .10, **k); c.bumper(b, False, .42, .24, .09, .06, .40, .07, **k); c.box_lamp(b, c.x1 - .085, .34, .64, .52, .635, wrap=.16); grille(b, c.x1 + .02, .24, .50, .58, 4, bow=.02, t=.008, frame=False); c.box_lamp(b, c.x0 + .03, .40, .74, .70, .84, False, wrap=.10); c.strip(b, .42, c.x0 + .10, c.x1 - .2, .045, skin='rubber', slot='dark'); c.plate(b, c.x1 + .14, .36, 30); c.plate(b, c.x0 - .03, .62, 30, False)


def dress14(b, c):
    """A crossover of the 2010s: dark sills, wheel openings and lower bumpers, lamps drawn back along the wings, rails on the roof."""
    k = dict(skin='gloss', slot='main', wear=.1); u = dict(skin='rubber', slot='dark', wear=.1); c.bumper(b, True, .58, .24, .10, .07, .46, .11, **k); c.bumper(b, True, .39, .16, .10, .06, .46, .11, **u); c.bumper(b, False, .64, .24, .09, .06, .42, .08, **k); c.bumper(b, False, .43, .20, .09, .06, .42, .08, **u)
    c.box_lamp(b, c.x1 + .005, .42, .77, .79, .91, wrap=.17); grille(b, c.x1 + .035, .38, .70, .87, 4, bow=.03, t=.014); c.box_lamp(b, c.x0 - .005, .56, .78, .88, 1.09, False, wrap=.075); c.strip(b, .06, c.x0 + .10, c.x1 - .24, .15, **u); c.plate(b, c.x1 + .15, .52, 30); c.plate(b, c.x0 - .03, .86, 30, False); b.d and [b.sweep([(-.42, s * .60, 1.625), (-.36, s * .60, 1.70), (.90, s * .60, 1.70), (.96, s * .60, 1.625)], disc(.014, 5), skin='rubber', slot='black') for s in (1, -1)]
    if b.d: [b.sweep([(w + (c.ra + .02) * math.cos(t), s * (float(c.plan(w)) + .002), c.r + (c.ra + .02) * math.sin(t)) for t in np.linspace(-.12, math.pi + .12, 13 if b.d == 2 else 7)], rect(.06, .02), up=v3(0, s, 0), **u) for w in (0, c.wb) for s in (1, -1)]


def dress90(b, c):
    k = dict(skin='gloss', slot='second', wear=.2); c.bumper(b, True, .42, .22, .09, .07, .36, .04, **k); c.bumper(b, False, .42, .22, .08, .07, .30, .02, **k); c.box_lamp(b, c.x1 - .02, .42, .72, .60, .73, wrap=.06); grille(b, c.x1 + .015, .38, .60, .73, 5, bow=.01, t=.012); c.box_lamp(b, c.x0 - .015, .74, .86, .70, .98, False); c.strip(b, .40, c.x0 + .06, c.x1 - .1, .05, skin='rubber', slot='dark'); c.plate(b, c.x1 + .13, .42, 31); c.plate(b, c.x0 - .03, .66, 31, False); rack(b, -.35, 1.05, .58, 1.635, 1.71, dict(skin='rubber', slot='black'))


def dress85(b, c):
    c.bumper(b, True, .50, .17, .06, .07, .30, .02); c.bumper(b, False, .50, .15, .06, .07, .20, .0); c.box_lamp(b, c.x1 - .005, .56, .82, .74, .90); grille(b, c.x1 + .015, .54, .73, .91, 6 if b.d == 2 else 3, bow=.0, t=.014); c.box_lamp(b, c.x0 - .012, .82, .93, .66, .96, False); c.strip(b, .74, c.x0 + .06, c.x1 - .1, .030); c.plate(b, c.x1 + .11, .50, 28); c.plate(b, c.x0 - .08, .52, 28, False)
    # The box: open, with a floor and inner sides.
    b.timber((c.x0 + .04, 0, .70), (.60, 0, .70), 1.86, .04, c=0, skin='gloss', slot='main'); b.timber((.60, 0, .90), (.64, 0, .90), 1.80, .40, c=0, **GLOSS); [b.timber((c.x0 + .02, s * .915, .88), (.60, s * .915, .88), .03, .38, c=0, **GLOSS) for s in (1, -1)]


def open_box(c):
    """A pick-up: the load box behind the cab has no lid."""
    shell = c.shell
    def cut(b, slot='main'):
        t = Build(b.d, 9); keep = c.xrb; c.xrb = c.x0 + .05; shell(t, slot); c.xrb = keep; b.add(t); d = float(c.top(1)); b.timber((.62, 0, d - .02), (.66, 0, d - .02), 1.80, .06, c=0, **GLOSS)
    c.shell = cut; return c


def dress62(b, c):
    c.bumper(b, True, .46, .16, .06, .07, .30, .03); c.bumper(b, False, .46, .14, .06, .06, .20, .0); c.lamp(b, c.x1 + .012, .68, .84, .085); grille(b, c.x1 + .02, .54, .70, .94, 5 if b.d == 2 else 3, bow=.02, t=.022); c.box_lamp(b, c.x0 - .012, .78, .88, .74, .92, False); c.plate(b, c.x1 + .11, .46, 21); c.plate(b, c.x0 - .03, .62, 21, False)
    if b.d: b.timber((c.x0 - .008, 0, .60), (c.x0 - .008, 0, 1.86), .012, .010, X, c=0, skin='rubber', slot='black'); b.rod([(c.x0 - .03, .06, .98), (c.x0 - .05, .06, 1.12)], .010, 5, **CHROME)


def dress70(b, c):
    """A lorry of the 1960s to the 1990s with a closed box."""
    c.bumper(b, True, .56, .20, .06, .07, .20, .02, skin='gloss', slot='grey'); c.lamp(b, c.x1 + .012, .72, .94, .09); grille(b, c.x1 + .02, .56, .78, 1.06, 6 if b.d == 2 else 3, bow=.02, t=.022); c.plate(b, c.x1 + .11, .56, 23); x0, x1, z0, z1, w = -1.75, 1.52, .98, 2.86, 1.12; g = dict(skin='gloss', slot='second', wear=.3); [b.timber((x0 + .1, s * .42, .82), (c.x1 - .4, s * .42, .82), .08, .20, c=0, **DARK) for s in (1, -1)]
    b.timber((x0, 0, z0 - .03), (x1, 0, z0 - .03), 2 * w, .08, c=0, **DARK); b.timber((x0, 0, (z0 + z1) / 2), (x1, 0, (z0 + z1) / 2), 2 * w, z1 - z0, c=.03, **g)
    if b.d: [b.timber((x, s * (w + .002), z), (y, s * (w + .002), z), .012, .05, c=0, skin='bright', slot='grey') for x, y, z in ((x0, x1, z0 + .03), (x0, x1, z1 - .03)) for s in (1, -1)]; b.timber((x0 - .004, 0, z0 + .02), (x0 - .004, 0, z1 - .06), .014, .010, X, c=0, skin='rubber', slot='black'); [b.rod([(x0 - .02, s * .14, z0 + .05), (x0 - .02, s * .14, z1 - .08)], .014, 5, **CHROME) for s in (1, -1)]; [b.timber((x0 - .012, s * .84, z0 - .02), (x0 - .012, s * .98, z0 - .02), .03, .07, X, c=0, skin='bright', slot='tail', wear=0) for s in (1, -1)]; b.timber((x0 + .08, -.95, .62), (x0 + .08, .95, .62), .06, .10, X, c=0, **DARK); [b.timber((x0 + .08, s * .5, .64), (x0 + .08, s * .5, .94), .06, .03, X, c=0, **DARK) for s in (1, -1)]; [b.rod([(0, s * .6, c.r), (0, s * 1.0, c.r)], .07, 8, **DARK) for s in (1, -1)]; b.rod([(.4, -.62, .66), (1.1, -.62, .66)], .18, 10, caps=(True, True), **DARK)


M62 = Car(2.80, .35, .42, .78, [(-1.05, .90), (-.98, .94), (0, .95), (1.2, .955), (2.2, .95), (2.8, .945), (3.3, .92), (3.52, .87), (3.56, .80)], [(-1.05, 1.10), (.4, 1.11), (1.4, 1.10), (2.2, 1.10), (2.8, 1.08), (3.3, 1.04), (3.50, .99), (3.56, .92)], [(-1.05, .0), (1.0, .02), (2.0, .03), (2.6, .07), (3.3, .05), (3.56, .01)], (-1.03, -.98, 1.50, 1.90), (1.96, .78), low=.30, mid=.66, tuck=.06, bevel=.07, inset=.09, bulge=(.02, .10), crease=34, flat=.3, dome=.14)
T70 = Car(3.70, .42, .48, .84, [(1.66, .96), (1.70, .98), (2.6, .985), (3.7, .98), (4.2, .96), (4.42, .92), (4.46, .86)], [(1.66, 1.30), (2.9, 1.30), (3.7, 1.26), (4.3, 1.21), (4.46, 1.14)], [(1.66, .0), (2.9, .03), (3.4, .07), (4.2, .05), (4.46, .01)], (1.70, 1.76, 2.50, 2.92), (2.12, .74), low=.52, mid=.86, tuck=.05, bevel=.05, inset=.08, bulge=(.02, .10), crease=28, flat=.5, dome=.10)


# ---- lorries, vans, bus ----
LC = Car(3.4, .40, 0, .78, [(1.02, .78), (1.10, .82), (1.6, .84), (2.05, .82), (2.4, .64), (3.0, .48), (3.62, .38), (3.72, .32)], [(1.02, 1.36), (1.6, 1.38), (2.1, 1.36), (2.8, 1.30), (3.5, 1.24), (3.72, 1.16)], [(1.02, .04), (2.1, .08), (2.6, .12), (3.4, .10), (3.72, .05)], (1.06, 1.12, 1.76, 2.08), (2.02, .66), low=.56, mid=.95, tuck=.03, bevel=.14, inset=.05, bulge=(.05, .10), dome=.15)


def lorry(bed, slot2='second', khaki=False):
    c = LC
    def body(d):
        b = Build(d, 105); c.shell(b); c.cabin(b, [2.0, 1.10], solid=[(1.06, 1.24)]); wb, r = c.wb, c.r; R = r + .11
        b.timber((c.x0 + .06, 0, .62), (c.x1 - .1, 0, .62), 1.0, .30, c=0, skin='rubber', slot='black'); b.timber((1.08, 0, .62), (2.1, 0, .62), 1.5, .05, c=0, skin='rubber', slot='black'); b.timber((1.62, 0, 1.30), (2.02, 0, 1.30), 1.30, .14, c=0, skin='gloss', slot='dark'); [b.timber((1.16, 0, .98), (1.62, 0, .98), 1.30, .18, c=.03 if d == 2 else 0, skin='leather', slot='brown'), b.sweep([(1.20, 0, 1.06), (1.12, 0, 1.52)], rect(1.30, .10, .02 if d == 2 else 0), up=X, skin='leather', slot='brown')]
        if d: o = np.array([1.66, .34, 1.42]); t = np.linspace(0, 2 * math.pi, 15); b.sweep([o + .21 * (math.cos(q) * unit(v3(.5, 0, .86)) + math.sin(q) * Y) for q in t], disc(.013, 5), up=X, caps=(False, False), skin='rubber', slot='black')
        wing(b, [(wb + R + .06, r - .02), (wb + R + .02, r + .22), (wb + .24, r + R - .04), (wb - .04, r + R + .03), (wb - .34, r + R - .10), (wb - .62, r + .20), (wb - .90, r + .10), (wb - 1.15, r + .09)], .50, 1.02, slot=slot2)
        for s in (1, -1):
            b.timber((wb - 1.10, s * .88, r + .08), (1.10, s * .88, r + .08), .27, .03, c=0, skin='rubber', slot='black'); b.timber((-.95, s * .42, r + .20), (wb + .55, s * .42, r + .20), .07, .17, c=0, **DARK)
            if khaki: b.d and b.lathe([(.05, -.12), (.10, 0), (.10, .02)], (wb + .40, s * .66, r + R + .10), X, n=10, skin='gloss', slot='main') or b.d and b.lathe([(.098, .012), (0, .02)], (wb + .40, s * .66, r + R + .10), X, n=10, skin='bright', slot='lamp', wear=0)
        if not khaki: c.lamp(b, wb + .36, .70, r + R + .06, .10, deep=.14)
        b.sweep([(wb + R + .16 - .05 * q * q, q * .98, r + .06) for q in np.linspace(-1, 1, 7 if d else 3)], rect(.05, .13, .01 if d == 2 else 0), Z, **(DARK if khaki else CHROME)); grille(b, c.x1 + .04, .30, .70, 1.18, 9 if d == 2 else 5, bow=.06, **(DARK if khaki else {}))
        c.seams(b, [1.16, 1.98]); c.handles(b, [1.24], q=.86); c.mirror(b, (1, -1)); c.wipers(b); c.plate(b, wb + R + .20, r + .20, 13); underneath(b, wb, .72, r, -1.0, wb + .5); [b.rod([(0, s * .62, r), (0, s * .95, r)], .06, 8, **DARK) for s in (1, -1)]
        if d: b.rod([(.35, -.55, .62), (1.0, -.55, .62)], .16, 10, caps=(True, True), **DARK)
        bed(b); return b
    def glass(d): b = Build(d, 106); c.glass(b, [(1.28, 1.96)]); return b
    return body, glass


def sills(b, z):
    """Timbers along the frame that carry the body."""
    [b.timber((-1.55, s * .42, (.68 + z) / 2), (.90, s * .42, (.68 + z) / 2), .09, z - .68, c=0, skin='wood', slot='dark', wear=.3) for s in (1, -1)]


def flat(b):
    """A wooden flat with stakes and a head board."""
    z = .98; sills(b, z - .14); k = dict(skin='wood', slot='raw', wear=.6); [b.timber((x, -.98, z - .09), (x, .98, z - .09), .08, .10, X, c=0, **k) for x in ((-1.55, -.8, 0, .7) if b.d else (-1.4, .6))]; n = 9 if b.d == 2 else 1; w = 2.0 / n
    for i in range(n): b.timber((-1.75, -1 + w * (i + .5), z - .02), (.92, -1 + w * (i + .5), z - .02), w - (.008 if n > 1 else 0), .035, c=.003 if b.d == 2 else 0, **k)
    p = dict(skin='paint', slot='second', wear=.5); [b.timber((.90, -.98, z + .12 + i * .22), (.90, .98, z + .12 + i * .22), .03, .15, c=0, **p) for i in range(3 if b.d else 1)]; [b.timber((.93, y, z - .05), (.93, y, z + .66), .06, .05, X, c=0, **p) for y in (-.7, 0, .7)]
    for s in (1, -1): b.timber((-1.76, s * 1.01, z - .05), (.94, s * 1.01, z - .05), .03, .10, c=0, **p); b.d and [b.timber((x, s * .985, z - .02), (x, s * .985, z + .40), .06, .045, Y, c=0, **p) for x in (-1.6, -.75, .1)]; b.d and [b.timber((-1.74, s * .955, z + q), (.88, s * .955, z + q), .022, .12, c=0, **p) for q in (.16, .33)]
    b.d and [b.timber((-1.605, s * .60, .88), (-1.605, s * .74, .88), .03, .08, X, c=0, skin='bright', slot='tail', wear=0) for s in (1, -1)]


def tilt(b):
    """An army body: low steel sides under a canvas tilt."""
    z = .94; sills(b, z - .03); k = dict(skin='gloss', slot='main', wear=.35); b.timber((-1.7, 0, z), (.92, 0, z), 2.0, .06, c=0, **k); [b.timber((-1.7, s * 1.0, z + .24), (.92, s * 1.0, z + .24), .03, .44, c=0, **k) for s in (1, -1)]; b.timber((-1.7, -1.0, z + .24), (-1.7, 1.0, z + .24), .03, .44, c=0, **k); b.timber((.92, -1.0, z + .24), (.92, 1.0, z + .24), .03, .44, c=0, **k)
    m = 11 if b.d == 2 else 5; a = np.linspace(0, math.pi, m); prof = [(-1.02 * abs(math.cos(t)) ** .45 * np.sign(math.cos(t)), z + .42 + .98 * math.sin(t) ** .55) for t in a]; xs = np.linspace(-1.72, .94, 9 if b.d == 2 else 3); b.sheet([[(x, y, q + .018 * math.cos(x * 7.4)) for y, q in prof] for x in xs], thick=.012, flip=True, skin='canvas', slot='second', wear=.5); b.slab([(y, q) for y, q in prof], (.93, 0, 0), Y, Z, .01, skin='canvas', slot='second'); b.d and b.slab([(-.98, z + .44), (.98, z + .44), (.94, z + .95), (-.94, z + .95)], (-1.72, 0, 0), Y, Z, .01, skin='canvas', slot='second')


def van_box(b):
    """The closed box of a delivery van, in one with the cab."""
    x = np.linspace(-1.15, 1.10, 5 if b.d == 2 else 2); m = 13 if b.d == 2 else 7 if b.d else 5; a = np.linspace(0, math.pi, m); prof = [(.90 * np.sign(math.cos(t)) * abs(math.cos(t)) ** .30, 1.20 + .88 * math.sin(t) ** .38) for t in a]; prof = [(.92, .62), (.93, .95)] + prof + [(-.93, .95), (-.92, .62)]
    b.sheet([[(u, y, z) for y, z in prof] for u in x], flip=True, **GLOSS); b.slab(prof, (-1.15, 0, 0), Y, Z, .02, **GLOSS); b.slab(prof, (1.08, 0, 0), Y, Z, .02, **GLOSS); b.timber((-1.15, 0, .62), (1.1, 0, .62), 1.8, .05, c=0, **DARK)
    wing(b, [(.56, .50), (.44, .66), (.20, .86), (-.02, .92), (-.26, .85), (-.46, .66), (-.56, .46)], .82, 1.0, slot='second')
    if b.d: [b.timber((-1.165, y, .68), (-1.165, y, 1.98), .012, .010, X, c=0, skin='rubber', slot='black') for y in (0,)]; [b.slab([(s * .10, 1.45), (s * .56, 1.45), (s * .56, 1.80), (s * .10, 1.80)], (-1.172, 0, 0), Y, Z, .004, skin='rubber', slot='black', wear=0) for s in (1, -1)]; b.rod([(-1.18, .05, 1.20), (-1.20, .05, 1.34)], .010, 5, **CHROME); [b.timber((-1.17, s * .74, .92), (-1.17, s * .82, .92), .03, .10, X, c=0, skin='bright', slot='tail', wear=0) for s in (1, -1)]; b.timber((-1.30, 0, .52), (-1.24, 0, .52), 1.7, .10, c=0, **CHROME)


def rounded(a, b, r, n=4):
    """Outline of a window with round corners, from -a..a and -b..b."""
    return [(sx * (a - r) + r * math.cos(t), sy * (b - r) + r * math.sin(t)) for sx, sy, q in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)) for t in (np.linspace(0, 1, n) + q) * math.pi / 2]


def bus(name, title, half, W, wins, main, upper, door, H, wb, axle, r, seed):
    """A city bus: one rounded shell with round-cornered windows. The first type follows the colour photograph of Water Street in 1962: silver-white above, a red band, olive-gold
    below, black rubber round the wheels, small windows over the large ones. Middle of the body at x = axle + half its wheelbase."""
    xc = axle; z0, zb, zs, zt = .36, .98, 1.14, 2.12; P = 9.0
    Y_ = lambda x: W * max(0, 1 - abs((x - xc) / half) ** P) ** (1 / P); X_ = lambda y: half * max(0, 1 - abs(y / W) ** P) ** (1 / P); k = lambda s, w=.2: dict(skin='gloss', slot=s, wear=w); L0, L1 = xc - half, xc + half; edge = half * .93
    ends = lambda d: Y_(xc + edge) * np.sin(np.linspace(-1, 1, (17, 9, 5)[2 - d]) * math.pi / 2)
    def body(d):
        b = Build(d, seed); arch = r + .115
        def side(z1, z2, slot, out=0.0, xs=None):
            xs = sorted({*(xc + edge * q for q in np.linspace(-1, 1, (27, 9, 3)[2 - d])), *((w + arch * math.sin(t) for w in (0, wb) for t in np.linspace(-1.45, 1.45, (11, 5, 3)[2 - d])) if z1 < arch + r else ())}) if xs is None else xs; bot = lambda x: max(z1, *(r + math.sqrt(max(0, arch ** 2 - (x - w) ** 2)) if abs(x - w) < arch else 0 for w in (0, wb)))
            for sd in (1, -1): b.sheet([[(x, sd * (Y_(x) + out), min(bot(x), z2 - .002)), (x, sd * (Y_(x) + out), z2)] for x in xs], flip=sd > 0, **k(slot))
        def end(z1, z2, slot, out=0.0): [b.sheet([[(xc + e * (X_(y) + out), y * (1 + out), z) for z in (z1, z2)] for y in ends(d)], flip=e < 0, **k(slot)) for e in (1, -1)]
        for z1, z2, sl, o in ((z0, zb, 'trim', 0), (zb, zs, 'second', .003)): side(z1, z2, sl, o); end(z1, z2, sl, o)
        # Window band: a plate with a round-cornered hole for every window, plain wall between.
        cuts = sorted([(a, c, False) for a, c in wins] + ([(door[0], door[1], True)] if door else [])); x = xc - edge
        for a, c, dr in [*cuts, (xc + edge, None, None)]:
            if a - x > .02: side(zs, zt, 'main', 0, np.linspace(x, a, 3 if a - x > .3 and d == 2 else 2))
            if c is None: break
            for sd in (1, -1):
                h = [(main, .07)] + ([(upper, .055)] if upper else []) if not (dr and sd < 0) else []; p, q = v3(a, sd * Y_(a), zs), v3(c, sd * Y_(c), zs); m = (c - a) / 2; o = (p + q) / 2 + (0, 0, (zt - zs) / 2); hz = (zt - zs) / 2; ax = unit(q - p)
                holes = [[(u, w + (z1 + z2) / 2 - o[2]) for u, w in rounded(m - .035, (z2 - z1) / 2, rr, 4 if d == 2 else 2)] for (z1, z2), rr in h]
                b.slab([(-m, -hz), (m, -hz), (m, hz), (-m, hz)], o - np.cross(ax, Z) * (.016 if sd > 0 else 0), ax, Z, .016, holes=holes if d else [], **k('main'))
                if d == 2: [b.sweep([o + ax * u + Z * w + v3(0, sd * .004, 0) for u, w in [*g, g[0]]], rect(.014, .010), up=v3(0, sd, 0), caps=(False, False), skin='rubber', slot='black') for g in holes]
            x = c
        end(zs, main[0] - .02, 'main'); end(main[1] + .14, zt, 'main'); b.sheet([[(xc - X_(y), y, z) for z in (zs, zt)] for y in ends(d)], flip=True, **k('main'))
        for y in (-Y_(xc + edge), 0, Y_(xc + edge)): b.timber((xc + X_(y) - .012, y, main[0] - .03), (xc + X_(y) - .012, y, main[1] + .15), .045, .05, X, c=0, **k('main'))
        # Back windows, dark, following the round end.
        if d: g = np.linspace(-1, 1, 9 if d == 2 else 5); [b.sheet([[(xc - X_(sd * .53 + .43 * u * math.sqrt(1 - .30 * w * w)) - .006, sd * .53 + .43 * u * math.sqrt(1 - .30 * w * w), 1.74 + .30 * w * math.sqrt(1 - .30 * u * u)) for w in g] for u in g], flip=True, skin='gloss', slot='black', wear=0) for sd in (1, -1)]
        # Roof: the outline drawn in ring by ring as it rises.
        q = np.sin(np.linspace(0, 1, (9, 5, 3)[2 - d]) * math.pi / 2); ys = Y_(xc + edge) * q[:-1]; xs = np.linspace(0, edge, (7, 4, 2)[2 - d]); quarter = [(X_(y), y) for y in ys] + [(v, Y_(xc + v)) for v in xs[::-1]]; rim = quarter + [(-u, y) for u, y in quarter[::-1][1:]] ; rim += [(-u, -y) for u, y in rim[1:-1]]
        n = 2.7; rows = [[(xc + u * (1 - t * W / half), y * (1 - t), zt + H * (1 - (1 - t) ** n) ** (1 / n)) for u, y in rim] for t in ((0, .004, .016, .045, .11, .22, .40, .65, 1) if d == 2 else (0, .045, .22, .6, 1) if d else (0, .12, 1))]; b.sheet(rows, closed=True, flip=True, **k('main'))
        if d:
            for w in (0, wb): [b.sweep([(w + arch * math.cos(t), sd * (W + .004), r + arch * math.sin(t)) for t in np.linspace(-.15, math.pi + .15, 13 if d == 2 else 7)], rect(.085, .02), up=v3(0, sd, 0), skin='rubber', slot='black') for sd in (1, -1)]; [b.sheet([[(w + arch * math.cos(t), sd * y, r + arch * math.sin(t)) for y in (.70, W)] for t in np.linspace(0, math.pi, 9)], flip=sd < 0, skin='rubber', slot='black', wear=0) for sd in (1, -1)]; [b.slab([(w + arch * math.cos(t), r + arch * math.sin(t)) for t in np.linspace(0, math.pi, 9)], (0, sd * .70, 0), X, Z, .004, skin='rubber', slot='black', wear=0) for sd in (1, -1)]
            for z in (zb, zs): [b.sweep([(v, sd * (Y_(v) + .004), z) for v in np.linspace(xc - edge, xc + edge, 9)], rect(.022, .012), up=v3(0, sd, 0), **CHROME) for sd in (1, -1)]
            b.timber((L1 + .002, -.50, 2.27), (L1 + .002, .50, 2.27), .07, .24, Z, c=.01, skin='gloss', slot='black'); b.timber((L1 + .036, -.43, 2.27), (L1 + .036, .43, 2.27), .006, .14, Z, c=0, skin='gloss', slot='inside', wear=0); b.sheet([[(xc - X_(y) - .008, y, z) for z in (1.25, 1.39)] for y in np.linspace(-.92, -.12, 6)], flip=True, skin='gloss', slot='black')
            for s in (1, -1): b.lathe([(.10, -.03), (.115, 0), (.10, .015)], (L1 - .004, s * .80, .80), X, n=14, **CHROME); b.lathe([(.098, .010), (0, .03)], (L1 - .004, s * .80, .80), X, n=14, skin='bright', slot='lamp', wear=0); b.lathe([(.05, 0), (.045, .02), (0, .03)], (L0 + .004, s * .82, .84), -X, n=10, skin='bright', slot='tail', wear=0); [b.lathe([(.035, 0), (.03, .04), (0, .05)], (x, s * y, zt + H * (1 - (1 - .34 / W) ** 2.7) ** (1 / 2.7) - .012), Z, n=8, skin='bright', slot='tail' if x < xc else 'amber', wear=0) for x, y in ((L0 + .34, .22), (L1 - .34, .22))]
            [b.rod([(L1 - .20, s * (W - .01), 1.75), (L1 + .06, s * (W + .14), 1.86), (L1 + .06, s * (W + .14), 1.62)], .010, 5, **CHROME) for s in (1, -1)]; [b.timber((L1 + .06, s * (W + .14), 1.60), (L1 + .06, s * (W + .14), 1.84), .13, .025, X, c=0, skin='bright', slot='grey') for s in (1, -1)]
        for e in (1, -1): b.sweep([(xc + e * (X_(y) + .05), y * 1.03, .50) for y in ends(1 if d else 0)], rect(.04, .15, .01 if d == 2 else 0), Z, **CHROME)
        # Inside: floor, seats, poles, ceiling; frame and axles.
        b.timber((xc - edge + .02, 0, .74), (xc + edge - .02, 0, .74), 2 * Y_(xc + edge) - .04, .05, c=0, skin='rubber', slot='dark'); b.timber((L0 + .2, 0, .52), (L1 - .3, 0, .52), 1.3, .30, c=0, **DARK); b.sheet([[(x, y, zt + .10) for y in (-W + .05, W - .05)] for x in (L0 + .15, L1 - .15)], flip=True, skin='gloss', slot='inside', wear=0); d and [b.sheet([[(x, s * (W - .05), z) for z in (.76, main[0] - .04)] for x in (xc - edge, xc + edge)], flip=s < 0, skin='gloss', slot='inside', wear=0) for s in (1, -1)]
        if d: [b.timber((x, s * .72, 1.02), (x + .40, s * .72, 1.02), .80, .10, c=.02 if d == 2 else 0, skin='leather', slot='brown') or b.sweep([(x + .02, s * .72, 1.06), (x - .06, s * .72, 1.50)], rect(.80, .06), up=X, skin='leather', slot='brown') for x in np.arange(L0 + .5, L1 - 2.2, .80) for s in (1, -1)]; [b.rod([(x, s * .30, .76), (x, s * .30, zt + .1)], .016, 5, **CHROME) for x in (xc - .8, xc + 1.6) for s in (1, -1)]; o = np.array([L1 - .62, .62, 1.42]); b.sweep([o + .23 * (math.cos(q) * unit(v3(.75, 0, .6)) + math.sin(q) * Y) for q in np.linspace(0, 2 * math.pi, 13)], disc(.013, 5), up=X, caps=(False, False), skin='rubber', slot='black'); b.timber((L1 - 1.22, .62, 1.10), (L1 - .82, .62, 1.10), .50, .12, c=0, skin='leather', slot='brown')
        [b.rod([(x, -W + .2, r), (x, W - .2, r)], .06, 6, **DARK) for x in (0, wb)]; d and plate_at(b, L0 - .03, .62, 19)
        if d == 2 and door: [b.timber((x, -Y_(x) - .012, .46), (x, -Y_(x) - .012, 2.04), .03, .02, Y, c=0, skin='rubber', slot='black') for x in (door[0], (door[0] + door[1]) / 2, door[1])]; [b.slab([(a, 1.02), (c, 1.02), (c, 1.92), (a, 1.92)], (0, -W - .010, 0), X, Z, .004, skin='gloss', slot='black', wear=0) for a, c in ((door[0] + .07, (door[0] + door[1]) / 2 - .06), ((door[0] + door[1]) / 2 + .06, door[1] - .07))]
        return b
    def glass(d):
        b = Build(d, seed + 1); g = dict(skin='gloss', slot='raw')
        for sd in (1, -1): [b.sheet([[(x, sd * (Y_(x) - .010), z) for z in zz] for x in (a + .02, c - .02)], flip=sd > 0, **g) for a, c in wins for zz in ([main, upper] if upper and d else [main])]
        b.sheet([[(xc + X_(y) - .02, y * .99, z) for z in (main[0] - .02, main[1] + .14)] for y in ends(max(1, d))], flip=False, **g); return b
    wh = lambda d: pressed(d, r, .24, .27, slot='grey', cap=None, dish=.05, bolts=8, style='open', seed=9)
    return motor(name, title, dict(body=body, glass=glass, wheel=wh, twin=lambda d: twin(d, r, .24, .27)), wb, r, W - .18, [2 * half + .1, 2 * W + .1, zt + H + .05], L0 - .10, L1 + .10, [L1 - 1.02, .62, 1.16], rear='twin')


def plate_at(b, x, z, cell): u, v = (cell % 4) / 4, 1 - (cell // 4 + 1) / 8; b.put([(x, -.16, z + .08), (x, .16, z + .08), (x, .16, z - .08), (x, -.16, z - .08)], np.tile((-1, 0, 0), (4, 1)), [(u + .25, v + .125), (u, v + .125), (u, v), (u + .25, v)], [(0, 1, 2), (0, 2, 3)], skin='plates', slot='raw')


def twin(d, r, w, rim, slot='grey'):
    b = Build(d, 110); b.add(pressed(d, r, w, rim, slot=slot, cap=None, dish=.07, bolts=6, style='open', seed=6), place(y=.02)); b.add(pressed(max(0, d - 1), r, w, rim, slot=slot, cap=None, dish=0, seed=7), place(y=-w * 1.12)); return b


wheel = lambda r, w, rim, **k: (lambda d: pressed(d, r, w, rim, **k))
P35, G35 = old(S35, [.62], [(.10, .58), (.66, 1.72)], [(-.10, .06)], [-.02, .62, 1.66], [(1.02, .72), (.12, .72)], wings='main')
P40, G40 = car(S40, [.80], [(.06, .74), (.86, 1.86)], [(-.55, .02)], [.04, .80, 1.86], [(1.12, .66), (.18, .66)], dress40)
P50, G50 = car(S50, [.86], [(.14, .80), (.92, 1.90)], [(-.40, .10)], [.06, .86, 1.90], [(1.16, .64), (.22, .64)], dress50, roof='second', trim=CHROME)
P55, G55 = car(B55, [.70], [(.10, .65), (.75, 1.58)], [(-.26, .06)], [.10, .70, 1.58], [(.94, .60), (.16, .60)], dress55)
P60, G60 = car(A60, [.82], [(.10, .77), (.88, 1.84)], [(-.34, .02)], [.04, .82, 1.84], [(1.10, .58), (.20, .58)], dress60, roof='second', trim=CHROME)
PE60, GE60 = car(E60, [.82, -.10], [(-1.16, -.15), (-.05, .77), (.88, 1.84)], [], [.04, .82, 1.84], [(1.10, .58), (.20, .58)], dress60_estate, roof='second', trim=CHROME)
P72, G72 = car(S72, [.74], [(.02, .70), (.80, 1.78)], [(-.42, -.06)], [-.04, .74, 1.78], [(1.0, .54), (.12, .54)], dress72, trim=CHROME)
P82, G82 = car(H82, [.46, .04], [(-.50, .0), (.08, .42), (.51, 1.54)], [], [.46, 1.54], [(.86, .52), (.10, .52)], dress82, frame=BLACK)
P88, G88 = car(S88, [.72], [(.06, .68), (.77, 1.70)], [(-.28, -.0)], [-.02, .72, 1.70], [(.98, .53), (.12, .53)], dress88)
P96, G96 = car(S96, [.70], [(-.06, .66), (.75, 1.78)], [(-.42, -.14)], [-.04, .70, 1.76], [(1.0, .54), (.12, .54)], dress96, frame=BLACK)
P90, G90 = car(V90, [1.12, .28], [(-.66, .23), (.33, 1.07), (1.18, 2.10)], [], [.30, 1.12, 2.10], [(1.50, .66), (.60, .66)], dress90, frame=BLACK)
P14, G14 = car(X14, [.74, -.16], [(-.74, -.21), (-.11, .69), (.79, 1.86)], [], [-.12, .74, 1.84], [(1.10, .74), (.20, .74)], dress14, frame=BLACK)
P85, G85 = car(open_box(P85), [], [(.80, 1.98)], [(.62, .72)], [.74, 1.98], [(1.16, .74)], dress85)
PM, GM = car(M62, [.72], [(.80, 1.80)], [(-1.03, .70)], [.72, 1.82], [(1.10, .74)], dress62, blind=True); PT, GT = car(T70, [], [(1.78, 2.80)], [], [1.86, 2.84], [(2.16, 1.0)], dress70)
LF, LG = lorry(flat); LA, LAG = lorry(tilt, 'main', True); VB, VG = lorry(van_box)
two = lambda P, G, w: dict(body=P, glass=G, wheel=w)

MODELS = [
    motor('sedan-35', 'Closed car, middle 1930s', two(P35, G35, wheel(.36, .15, .215, slot='main', capr=.10, holes=0, seed=11)), 2.85, .36, .70, [4.3, 1.72, 1.78], -.72, 3.42, [1.02, .32, .80]),
    motor('sedan-40', 'Closed car, about 1940', two(P40, G40, wheel(.35, .16, .20, slot='main', capr=.12, trim=.02, seed=12)), 2.95, .35, .74, [4.95, 1.86, 1.72], -1.18, 3.86, [1.12, .36, .74]),
    motor('sedan-50', 'Closed car, about 1950', two(P50, G50, wheel(.345, .17, .20, slot='main', capr=.13, trim=.03, white=(.215, .275), seed=13)), 2.92, .345, .75, [5.0, 1.9, 1.7], -1.22, 3.86, [1.16, .36, .72]),
    motor('small-55', 'British car, middle 1950s', two(P55, G55, wheel(.315, .135, .185, slot='main', capr=.10, seed=14)), 2.52, .315, .62, [4.15, 1.58, 1.6], -.94, 3.28, [.94, .32, .68]),
    motor('sedan-60', 'Closed car, about 1960', two(P60, G60, wheel(.345, .18, .19, slot='steel', cap='bright', capr=.16, white=(.215, .27), seed=15)), 3.0, .345, .78, [5.4, 1.98, 1.47], -1.44, 4.02, [1.10, .38, .66]),
    motor('estate-60', 'Estate car, about 1960', two(PE60, GE60, wheel(.345, .18, .19, slot='steel', cap='bright', capr=.16, white=(.215, .27), seed=15)), 3.0, .345, .78, [5.4, 1.98, 1.52], -1.44, 4.02, [1.10, .38, .66]),
    motor('sedan-72', 'Closed car, 1970s', two(P72, G72, wheel(.335, .18, .19, slot='steel', capr=.12, trim=.02, seed=16)), 2.82, .335, .74, [5.0, 1.82, 1.4], -1.27, 3.78, [1.0, .36, .62]),
    motor('hatch-82', 'Hatchback, early 1980s', two(P82, G82, wheel(.285, .155, .172, slot='steel', capr=.06, holes=8, seed=17)), 2.40, .285, .66, [3.95, 1.6, 1.38], -.76, 3.18, [.86, .34, .60]),
    motor('sedan-88', 'Closed car, late 1980s', two(P88, G88, wheel(.30, .175, .185, slot='steel', capr=.07, holes=10, seed=18)), 2.62, .30, .70, [4.7, 1.76, 1.42], -1.11, 3.60, [.98, .36, .61]),
    motor('sedan-96', 'Closed car, 1990s', two(P96, G96, wheel(.31, .185, .195, slot='steel', capr=.05, holes=9, seed=19)), 2.56, .31, .70, [4.5, 1.74, 1.46], -1.02, 3.44, [1.0, .36, .62]),
    motor('cross-14', 'Crossover, 2010s', two(P14, G14, wheel(.355, .22, .25, slot='steel', capr=.05, holes=5, seed=25)), 2.66, .355, .78, [4.6, 1.86, 1.74], -1.02, 3.56, [1.10, .38, .80]),
    motor('van-90', 'Family van, about 1990', two(P90, G90, wheel(.32, .185, .19, slot='steel', capr=.08, holes=10, seed=20)), 2.85, .32, .74, [4.6, 1.84, 1.74], -.88, 3.72, [1.50, .38, .74]),
    motor('pickup-85', 'Pick-up, 1980s', two(P85, G85, wheel(.37, .21, .20, slot='steel', capr=.08, holes=8, seed=21)), 3.0, .37, .78, [5.2, 1.98, 1.84], -1.30, 3.94, [1.16, .38, .82]),
    motor('lorry-40', 'Lorry, about 1940', two(LF, LG, wheel(.40, .18, .25, slot='second', cap=None, dish=.05, bolts=6, style='open', seed=22)) | dict(twin=lambda d: twin(d, .40, .18, .25, 'second')), 3.4, .40, .80, [5.8, 2.06, 2.1], -1.82, 4.08, [1.36, .34, 1.07], rear='twin', deck=[-.42, .98, 2.5, 1.86]),
    motor('army-lorry', 'Army lorry, 1940s', two(LA, LAG, wheel(.40, .20, .25, slot='main', cap=None, dish=.05, bolts=6, style='open', seed=22)), 3.4, .40, .80, [5.8, 2.06, 2.5], -1.76, 4.08, [1.36, .34, 1.07]),
    motor('van-46', 'Delivery van, 1940s', two(VB, VG, wheel(.40, .18, .25, slot='second', cap=None, dish=.05, bolts=6, style='open', seed=22)), 3.4, .40, .80, [5.4, 2.0, 2.15], -1.34, 4.08, [1.36, .34, 1.07]),
    motor('mail-62', 'Panel van, about 1960', two(PM, GM, wheel(.35, .17, .20, slot='main', capr=.11, seed=23)), 2.80, .35, .78, [4.8, 1.96, 2.0], -1.12, 3.68, [1.10, .38, .80]),
    motor('lorry-70', 'Lorry with a closed box', two(PT, GT, wheel(.42, .22, .27, slot='grey', cap=None, dish=.05, bolts=8, style='open', seed=24)) | dict(twin=lambda d: twin(d, .42, .22, .27)), 3.70, .42, .84, [6.4, 2.3, 2.9], -1.80, 4.60, [2.16, .38, 1.06], rear='twin'),
    bus('bus', 'City bus, about 1960', 4.35, 1.22, [(-1.62 + i * .92, -1.62 + i * .92 + .84) for i in range(8)], (1.30, 1.78), (1.88, 2.04), (5.30, 6.00), .72, 4.35, 2.15, .46, 107),
    bus('bus-75', 'City bus, 1970s to 1990s', 4.85, 1.25, [(-1.90 + i * 1.28, -1.90 + i * 1.28 + 1.20) for i in range(6)], (1.30, 2.02), None, (6.02, 6.86), .60, 4.90, 2.60, .48, 117),
]
