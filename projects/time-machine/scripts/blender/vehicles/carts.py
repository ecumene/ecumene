"""Two-wheeled carts and things pushed by hand.

The long cart follows a row of them on Duckworth Street about 1949 (Ingenium, CN Images X-31411) and photographs 2702, 2704 (Water Street,
before the 1892 fire), 2716 (New Gower Street) and MUN Folklore 10220 (brewery carts, side view), scaled from the horses in them.
"""
import math
import numpy as np
from kit import *
from wheels import *

TILT = 5.0  # degrees the shafts rise towards the horse


def frame(b, tail, front, tip, spread=(.47, .43, .34), z=0.0, w=.085, h=.105, lift=.10):
    """Two long side timbers that run on as shafts, with a slight upward bend over the horse's length."""
    n = 9 if b.d == 2 else 5 if b.d else 3; x = np.r_[tail, np.linspace(front, tip, n - 1)]
    for s in (1, -1):
        y = np.interp(x, [tail, front, tip], spread) * s; t = np.clip((x - front) / (tip - front), 0, 1); k = 1 - .42 * t ** .8
        b.sweep(np.stack([x, y, z + lift * t ** 1.7], 1), rect(w, h, .016 if b.d == 2 else 0), scale=np.stack([k, k], 1), end=.012 if b.d == 2 else 0, wear=.55)


def irons(b, x, z, up=0.05):
    """Hooks and a staple for the ridge chain, breeching and tug on each shaft."""
    if b.d < 2: return
    for xx, k in ((x, 1.0), (x - .62, .8), (x + .30, .8)):
        for s in (1, -1): y = np.interp(xx, [.9, 2.35], [.415, .34]) * s; o = v3(xx, y + s * .030, z(xx)); b.rod([o + v3(-.03, 0, -.02), o + v3(-.03, s * .022, .01), o + v3(-.03, s * .024, .045 * k), o + v3(.03, s * .024, .045 * k), o + v3(.03, s * .022, .01), o + v3(.03, 0, -.02)], .005, 6, skin='iron', wear=.4)


def crook(b, x, y, z, much=.012):
    """Points along a pole that is not quite straight."""
    n = len(x); r = b.rng.normal(0, much, (n, 2)); r[[0, -1]] *= .5; return np.stack([x, np.broadcast_to(y, n) + r[:, 0], np.broadcast_to(z, n) + r[:, 1] * .6], 1)


def lash(b, x, y, z, w, h):
    """A few turns of rope round two crossing timbers."""
    for k in (-.012, .012): b.rod([(x + k, y - w, z), (x + k * .3, y - w * .9, z + h), (x - k * .3, y + w * .9, z + h), (x - k, y + w, z), (x - k, y + w * .9, z - h), (x + k, y - w * .9, z - h), (x + k, y - w, z)], .0075, 5, skin='rope', uv='rope')


def long_body(d):
    """Two heavy poles that are frame and shafts in one, two lighter poles between them, and bars laid across on top."""
    b = Build(d, 11); b.look = dict(skin='wood', slot='raw', wear=.55); z = .15; tail, front, tip = -1.72, .80, 2.36; side = lambda x: np.interp(x, [tail, front, tip], (.42, .40, .34)); n = 11 if d == 2 else 5 if d else 3
    x = np.r_[np.linspace(tail, front, n // 2 + 1)[:-1], np.linspace(front, tip, n - n // 2)] if d else np.array([tail, front, tip]); t = np.clip((x - front) / (tip - front), 0, 1); k = np.where(x < front, 1, 1 - .44 * t ** .7)
    for s in (1, -1): b.sweep(crook(b, x, side(x) * s, z + .10 * t ** 1.6, .008), rect(.092, .118, .030 if d else 0), scale=np.stack([k, k], 1), end=.026 if d == 2 else 0, wear=.6)
    for y, back in ((-.135, .05), (.145, -.04)): u = np.linspace(tail - back, front - .02, 6 if d == 2 else 2); b.sweep(crook(b, u, y, z - .006, .007), rect(.076, .084, .024 if d else 0), end=.022 if d == 2 else 0, wear=.6)
    # The bars run past the sides, except where the wheels stand.
    top = z + .062
    for x0, e in ((tail + .17, .62), (tail + .78, .60), (-.40, .54), (.16, .535), (.66, .60)):
        r = b.rng.normal(0, .016, 4); u = np.linspace(-e + r[2], e + r[3], 5 if d == 2 else 2); q = crook(b, u, x0, top + .022, .006); q = np.stack([q[:, 1] + np.interp(u, [-e, e], r[:2]), q[:, 0], q[:, 2]], 1); b.sweep(q, rect(.060, .046, .017 if d else 0), end=.014 if d == 2 else 0, wear=.7)
        if d == 2:
            for y in (-side(x0), -.135, .145, side(x0)): o = v3(x0 + np.interp(y, [-e, e], r[:2]), y, 0); lash(b, o[0], y, z + .035, .052, .062) if abs(y) > .2 and (x0 < -1 or x0 > .5) else b.rod([o + (0, 0, top + .03), o + (0, 0, top + .049)], .011, 6, caps=(False, True), wear=.5)
    # Axle: a hewn beam under the poles, iron arms, plates and bolts.
    b.timber((0, -.555, .025), (0, .555, .025), .125, .125, X, c=.014, wear=.35)
    if d:
        for s in (1, -1):
            b.rod([(0, s * .55, 0), (0, s * .70, 0)], .036, 10, skin='iron', wear=.4); y = side(0) * s
            if d == 2: b.strap([(-.078, y, -.05), (-.078, y, z + .064), (.078, y, z + .064), (.078, y, -.05)], .045, .007, up=np.array([(-1, 0, 0), (-.7, 0, .7), (.7, 0, .7), (1, 0, 0)]), skin='iron', wear=.3)
    irons(b, 1.86, lambda x: z + .10 * np.clip((x - front) / (tip - front), 0, 1) ** 1.6 + .02)
    if d == 2:
        # Sacking and rope stowed under the axle, and an end of line trailing from the tail.
        b.blob((.12, .02, -.10), (.17, .30, .10), square=.8, lumpy=.16, seed=3, skin='canvas', slot='raw', wear=.75); [b.rod([(.12, y, -.17), (.10, y * 1.05, .0), (.05, y * 1.1, .09)], .007, 5, skin='rope', uv='rope') for y in (-.2, .22)]
        b.rod(spline([(tail + .17, .30, top + .05), (tail + .10, .20, top - .03), (tail + .06, .02, top - .09), (tail + .08, -.16, top - .02), (tail + .12, -.33, top + .05)], 14), .007, 5, skin='rope', uv='rope'); b.rod(spline([(tail + .15, .40, top + .03), (tail + .02, .46, top - .10), (tail + .05, .44, top - .34)], 8), .007, 5, skin='rope', uv='rope', caps=(False, True))
    return b


def boards_long(d):
    """Loose side boards, flared outward, with stakes and a bar in front, as on the brewery carts."""
    b = Build(d, 12); b.look = dict(skin='paint', slot='main', wear=.62); z = .215; x0, x1 = -1.05, .60
    for s in (1, -1):
        for i in range(2): h = .15; y = .47 + .063 * i; b.timber((x0, s * (y + .02), z + .085 + i * (h + .006)), (x1, s * (y - .01), z + .085 + i * (h + .006)), .024, h, up=v3(0, s * .3, 1), c=.004)
        if d:
            for x in (x0 + .22, x1 - .3): b.timber((x, s * .455, z), (x, s * .575, z + .37), .055, .022, up=v3(0, s, -.2), skin='wood', slot='raw')
            b.timber((x1 + .02, s * .47, z - .12), (x1 + .02, s * .50, z + .50), .05, .05, X, taper=.8, skin='wood', slot='raw', wear=.5)
    b.timber((x1, -.42, z + .11), (x1, .42, z + .11), .024, .22, up=Z, c=.004)
    if d: b.timber((x1 + .02, -.55, z + .40), (x1 + .02, .55, z + .40), .05, .03, X, skin='wood', slot='raw', wear=.5)
    return b


def cart_wheel(d): return spoked(d, .63, nave=(.135, .34))


def box_body(d):
    """A box cart for coal, ballast and town work: plank box with a tail board that lifts out."""
    b = Build(d, 13); b.look = dict(skin='paint', slot='main', wear=.55); z = .13; tail, front, tip = -.92, .80, 2.36
    b.look = dict(skin='wood', slot='raw', wear=.5); frame(b, tail, front, tip, (.43, .43, .34), z, .08, .10)
    b.timber((0, -.555, .03), (0, .555, .03), .12, .13, X, c=.012, wear=.35)
    for x in (tail + .08, 0, front - .07): b.timber((x, -.50, z + .02), (x, .50, z + .02), .07, .05)
    n = 5 if d else 1
    for i in range(n): w = .86 / n; y = -.43 + w * (i + .5); b.timber((tail - .02, y, z + .062), (front, y, z + .062), w - (.006 if d else 0), .024, c=.003, wear=.7)
    b.look = dict(skin='paint', slot='main', wear=.55); k = 3 if d else 1; H = .44; h = H / k
    for s in (1, -1):
        for i in range(k): f = (i + .5) * h; b.timber((tail, s * (.445 + f * .20), z + .075 + f), (front, s * (.445 + f * .20), z + .075 + f), .024, h - (.005 if d else 0), up=v3(0, s * .2, 1), c=.003)
        for x in (tail + .1, -.05, front - .1) if d else (): b.timber((x, s * .468, z - .03), (x, s * .565, z + .54), .06, .035, up=v3(0, s, -.2), c=.005, slot='second')
        if d == 2: [b.rod([(x, s * (.49 + q * .2), z + q), (x, s * (.505 + q * .2), z + q + .001)], .010, 6, caps=(True, True), skin='iron') for x in (tail + .1, -.05, front - .1) for q in (.12, .27, .42)]
    for x, t in ((front - .012, 0), (tail + .02, 1)):
        for i in range(k): f = (i + .5) * h; e = .435 + f * .2; b.timber((x + t * -.02 * f, -e, z + .075 + f), (x + t * -.02 * f, e, z + .075 + f), .024, h - (.005 if d else 0), c=.003, slot='main' if not t else 'second')
    if d:
        for s in (1, -1):
            b.rod([(0, s * .55, 0), (0, s * .70, 0)], .036, 10, skin='iron', wear=.4)
            b.timber((tail - .012, s * .28, z + .06), (tail - .032, s * .28, z + .53), .05, .022, up=X, skin='wood', slot='raw')
        b.rod([(tail - .05, -.55, z + .50), (tail - .05, .55, z + .50)], .010, 6, skin='iron', caps=(True, True))
    irons(b, 1.86, lambda x: z + .10 * np.clip((x - front) / (tip - front), 0, 1) ** 1.7 + .02)
    return b


def hand_body(d):
    """A porter's hand cart: slatted deck, low rails, two handles and a prop."""
    b = Build(d, 14); b.look = dict(skin='wood', slot='raw', wear=.5); z = .12; x0, x1 = -.80, .78
    for s in (1, -1): b.sweep([(x0, s * .36, z), (x1, s * .36, z), (x1 + .45, s * .33, z + .02), (x1 + .72, s * .31, z + .05)], rect(.05, .07, .010 if d == 2 else 0), scale=[1, 1, .8, .62], end=.006 if d == 2 else 0)
    for x in np.linspace(x0 + .05, x1 - .05, 4 if d else 2): b.timber((x, -.40, z - .045), (x, .40, z - .045), .06, .035)
    for y in np.linspace(-.30, .30, 6) if d else (0,): b.timber((x0, y, z + .02), (x1, y, z + .02), .085 if d else .7, .018, c=.003, wear=.7)
    b.timber((0, -.44, .01), (0, .44, .01), .07, .075, X)
    for s in (1, -1):
        b.look = dict(skin='paint', slot='main', wear=.5); b.timber((x0, s * .385, z + .17), (x1, s * .385, z + .17), .02, .10, c=.003)
        for x in (x0 + .06, 0, x1 - .06) if d else (): b.timber((x, s * .368, z - .02), (x, s * .368, z + .23), .045, .025, up=Y, slot='main')
        b.look = dict(skin='wood', slot='raw', wear=.5)
        if d: b.timber((x1 - .06, s * .30, z - .05), (x1 - .02, s * .30, -.44), .04, .04, X); b.rod([(0, s * .43, 0), (0, s * .52, 0)], .018, 8, skin='iron')
    b.rod([(x1 + .62, -.32, z + .045), (x1 + .62, .32, z + .045)], .016, 8, caps=(True, True))
    return b


def barrow_body(d):
    """A wooden wheelbarrow with loose sides, its wheel ahead."""
    b = Build(d, 15); b.look = dict(skin='wood', slot='raw', wear=.55)
    for s in (1, -1):
        b.sweep([(.66, s * .085, .22), (.20, s * .19, .30), (-.55, s * .29, .42), (-.98, s * .33, .50)], rect(.042, .055, .008 if d == 2 else 0), scale=[1, 1, .9, .62], end=.005 if d == 2 else 0); b.timber((-.32, s * .25, .37), (-.42, s * .30, 0), .045, .045, X)
        b.look = dict(skin='paint', slot='main', wear=.6); P = [[(.28, s * .165, .33), (-.52, s * .285, .44)], [(.34, s * .235, .52), (-.60, s * .37, .66)]]; b.sheet(P, thick=.018, flip=s > 0); b.look = dict(skin='wood', slot='raw', wear=.55)
    for x, y, z in ((.24, .20, .31), (-.12, .25, .365), (-.48, .29, .42)): b.timber((x, -y, z), (x, y, z), .05, .03)
    b.sheet([[(.30, -.16, .345), (.30, .16, .345)], [(-.52, -.275, .455), (-.52, .275, .455)]], thick=.018, flip=True); b.look['skin'] = 'paint'; b.look['slot'] = 'main'; b.sheet([[(.285, -.165, .34), (.285, .165, .34)], [(.40, -.235, .60), (.40, .235, .60)]], thick=.018)
    if d: b.rod([(.60, -.10, .235), (.60, .10, .235)], .012, 6, skin='iron', slot='raw')
    return b


def baker_body(d):
    """A baker's hand cart: a tall cupboard with white panels under a curved top, a drawer below, two handles and a prop. After photograph 01-13-047."""
    b = Build(d, 16); f = dict(skin='gloss', slot='second', wear=.35, c=.004 if d == 2 else 0); x0, x1, w, z0, z1 = -.50, .50, .31, .22, 1.46; rows = (z0 + .02, z0 + .24, z0 + .58, z0 + .91, z1 - .02); cols = np.linspace(x0, x1, 4)
    b.timber((x0 + .02, 0, (z0 + z1) / 2), (x1 - .02, 0, (z0 + z1) / 2), 2 * w - .03, z1 - z0 - .02, c=0, skin='gloss', slot='main', wear=.25)
    if d:
        for s in (1, -1):
            for x in cols: b.timber((x, s * w, z0), (x, s * w, z1), .045, .03, Y, **f)
            for z in rows: b.timber((x0, s * w, z), (x1, s * w, z), .028, .042, **f)
            for z in rows: b.timber((x0 if s < 0 else x1, -w, z), (x0 if s < 0 else x1, w, z), .042, .028, X, **f)
            b.lathe([(.016, 0), (.018, .02), (0, .026)], (.0, s * (w + .012), z0 + .13), Y * s, n=8, skin='bright', slot='brass')
    b.sheet([[(x, y * (w + .035), z1 + .012 + .085 * (1 - y * y)) for y in np.linspace(-1, 1, 7 if d == 2 else 3)] for x in (x0 - .035, x1 + .035)], thick=.022, flip=False, skin='gloss', slot='second', wear=.4); [b.slab([(q * w, z1 + .08 * (1 - q * q)) for q in np.linspace(1, -1, 7)] + [(-w, z1 - .01), (w, z1 - .01)], (x - .006, 0, 0), Y, Z, .012, skin='gloss', slot='second') for x in (x0, x1)] if d else None
    b.look = dict(skin='wood', slot='raw', wear=.5); b.timber((0, -.42, 0), (0, .42, 0), .06, .065, X)
    for s in (1, -1):
        b.sweep([(x0, s * .27, z0 - .05), (x1, s * .27, z0 - .05), (x1 + .40, s * .27, z0 + .06), (x1 + .66, s * .26, z0 + .10)], rect(.042, .06, .008 if d == 2 else 0), scale=[1, 1, .85, .6], end=.005 if d == 2 else 0)
        if d: b.timber((x1 - .04, s * .25, z0 - .08), (x1, s * .25, -.39), .038, .038, X); b.rod([(0, s * .38, 0), (0, s * .47, 0)], .016, 8, skin='iron'); b.timber((0, s * .27, .0), (0, s * .27, z0 - .07), .05, .04, X)
    b.rod([(x1 + .60, -.27, z0 + .095), (x1 + .60, .27, z0 + .095)], .015, 8, caps=(True, True)); return b


def barrow_wheel(d): return spoked(d, .235, .04, 5, (.05, .13), .045, (.032, .034), 'raw', dish=0, tyre=.006, wear=.5, seed=6)
def baker_wheel(d): return light(d, .41, .032, 14, 'second', hub=(.045, .15), spoke=.02, seed=8, wear=.3)
def hand_wheel(d): return spoked(d, .46, .042, 10, (.062, .17), .05, (.028, .036), 'main', dish=.016, tyre=.008, wear=.45, seed=7)


def cart(name, body, z, title, **k):
    """A cart hung on its axle: parts, where they go, and where horse, driver and load belong."""
    return dict(name=name, title=title, parts=dict(body=body, **k.pop('parts', {})), at=dict(body=[(0, 0, z, k.pop('tilt', TILT))]), **k)


MODELS = [
    cart('long-cart', long_body, .63, 'Long cart', parts=dict(boards=boards_long, wheel=cart_wheel), wheels=[['wheel', 0, .72], ['wheel', 0, -.72]], radius=.63, horse=1.62, deck=[-.50, .885, 2.2, .86], size=[4.2, 1.78, 1.27], tail=-1.80, tip=2.36),
    cart('box-cart', box_body, .63, 'Box cart', parts=dict(wheel=cart_wheel), wheels=[['wheel', 0, .72], ['wheel', 0, -.72]], radius=.63, horse=1.62, deck=[-.06, .84, 1.66, .86], size=[3.4, 1.75, 1.35], tail=-.95, tip=2.36),
    cart('hand-cart', hand_body, .46, 'Hand cart', tilt=-3, parts=dict(wheel=hand_wheel), wheels=[['wheel', 0, .52], ['wheel', 0, -.52]], radius=.46, deck=[0, .62, 1.5, .7], size=[2.35, 1.15, .95], tail=-.85, tip=1.5),
    cart('bread-cart', baker_body, .41, 'Baker’s hand cart', tilt=0, parts=dict(wheel=baker_wheel), wheels=[['wheel', 0, .47], ['wheel', 0, -.47]], radius=.41, size=[1.7, 1.0, 1.96], tail=-.54, tip=1.17),
    cart('barrow', barrow_body, 0, 'Wheelbarrow', tilt=0, parts=dict(wheel=barrow_wheel), wheels=[['wheel', .60, 0]], radius=.235, size=[1.75, .75, .68], tail=-1.0, tip=.84),
]
