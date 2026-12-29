"""Walk and stand of a horse, made by inverse kinematics: hooves stay where they are put, the joints above follow.

Leg angles are turns about the sideways axis in degrees (positive: the lower end swings back). The walk is the four-beat walk
left hind, left fore, right hind, right fore. In stance the knee is locked; stifle and hock always bend together, as they do in a horse.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

FORE = ['Scapula', 'Humerus', 'Forearm', 'Cannon', 'Pastern', 'Hoof']; HIND = ['Femur', 'Tibia', 'HindCannon', 'HindPastern', 'HindHoof']
TAU = 2 * np.pi


def r2(v, a):
    c, s = np.cos(np.radians(a)), np.sin(np.radians(a)); return np.array([v[0] * c - v[1] * s, v[0] * s + v[1] * c])


def ang(v): return np.degrees(np.arctan2(v[1], v[0]))
def wrap(a): return (a + 180) % 360 - 180


def turn(x=0.0, y=0.0, z=0.0):
    """Rotation: first about X (nod), then Y (roll), then Z (yaw), degrees."""
    a, b, c = np.radians([x, y, z]); X = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]]); Y = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]]); Z = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]]); return Z @ Y @ X


def keys(t, v, periodic=False): return PchipInterpolator(t, v)
def hump(r, peak=.45, sharp=1.5):
    """0 at both ends, 1 at `peak`."""
    p = np.log(.5) / np.log(peak); return np.sin(np.pi * np.clip(r, 0, 1) ** p) ** sharp


def hermite(r, a, b, ma, mb): return (2 * r ** 3 - 3 * r ** 2 + 1) * a + (r ** 3 - 2 * r ** 2 + r) * ma + (-2 * r ** 3 + 3 * r ** 2) * b + (r ** 3 - r ** 2) * mb


class Horse:
    def __init__(s, bones, parent, rest, body, ix):
        s.bones, s.parent, s.ix = bones, parent, ix; s.J = {b: rest[i, :3, 3] for b, i in ix.items()}; s.miss = 0.0; s.toe = {}
        for h in ('Hoof', 'HindHoof'):
            for sd in 'LR': k = (body.W[:, ix[h + sd]] > .5) & (body.V[:, 2] < .012); s.toe[h + sd] = np.array([body.V[k, 1].min(), 0.0])

    def frame(s, turns, move=(0, 0, 0)):
        """Trunk, neck, head and tail from their turns {bone: rotation}; legs are added by fore() and hind()."""
        G = np.repeat(np.eye(4)[None], len(s.bones), 0)
        for i, b in enumerate(s.bones):
            p = s.parent[i]; R = turns.get(b, np.eye(3))
            if p < 0: G[i, :3, :3] = R; G[i, :3, 3] = move; continue
            G[i, :3, :3] = G[p, :3, :3] @ R; G[i, :3, 3] = G[p, :3, 3] + G[p, :3, :3] @ (s.J[b] - s.J[s.bones[p]])
        return G

    def point(s, G, bone, j): i = s.ix[bone]; return G[i, :3, 3] + G[i, :3, :3] @ (s.J[j] - s.J[bone])

    def put(s, G, names, sd, P, A, x0, x1):
        """Write leg bones: P positions (y, z), A angles; x runs from the top joint to the foot."""
        zt = P[0][1]
        for n, p, a in zip(names, P, A): i = s.ix[n + sd]; G[i, :3, :3] = turn(a); G[i, :3, 3] = [x1 + (x0 - x1) * np.clip(p[1] / zt, 0, 1), *p]

    def fetlock(s, hoof, pastern, toe, phi, theta):
        """Coffin joint and fetlock above a hoof standing on (or pivoting over) its toe."""
        c0, f0, t0 = s.J[hoof][1:], s.J[pastern][1:], s.toe[hoof]; c = toe + r2(c0 - t0, phi); return c, c + r2(f0 - c0, theta)

    def fore(s, G, sd, psi, F, theta=None, phi=None, hum=None, rel=None, foot_x=None, C=None):
        """F: fetlock (y, z). hum: angle of the upper arm; None: solved with a straight knee. rel: fetlock and coffin angles relative to the cannon."""
        J = {n: s.J[n + sd][1:] for n in FORE}; top = s.point(G, 'Spine2', 'Scapula' + sd); pitch = np.degrees(np.arctan2(G[s.ix['Spine2'], 2, 1], G[s.ix['Spine2'], 1, 1])); Sc = top[1:]; Sh = Sc + r2(J['Humerus'] - J['Scapula'], psi + pitch); h0, a, b = J['Forearm'] - J['Humerus'], J['Cannon'] - J['Forearm'], J['Pastern'] - J['Cannon']; L1, L2 = np.linalg.norm(h0), np.linalg.norm(a + b); c = 0.0
        if hum is None:
            d = F - Sh; D = np.linalg.norm(d); s.miss = max(s.miss, D - (L1 + L2) * .9995); D = min(D, (L1 + L2) * .9995); q = np.degrees(np.arccos(np.clip((L1 ** 2 + D ** 2 - L2 ** 2) / (2 * L1 * D), -1, 1))); El = Sh + r2(d / np.linalg.norm(d) * L1, q); El2 = Sh + r2(d / np.linalg.norm(d) * L1, -q); El = El if El[0] > El2[0] else El2; hum = wrap(ang(El - Sh) - ang(h0))
        else:
            El = Sh + r2(h0, hum); D = np.linalg.norm(F - El); la, lb = np.linalg.norm(a), np.linalg.norm(b); b0 = wrap(ang(b) - ang(a)); k = np.degrees(np.arccos(np.clip((D * D - la * la - lb * lb) / (2 * la * lb), -1, 1))); c = max(0.0, k - b0); s.slack = min(getattr(s, 'slack', 1), L2 - D)
        al = wrap(ang(F - El) - ang(a + r2(b, c))); Ca = El + r2(a, al); Fe = Ca + r2(b, al + c)
        if rel is not None: theta = al + c + rel[0]; phi = theta + rel[1]
        Co = Fe + r2(J['Hoof'] - J['Pastern'], theta); s.put(G, FORE, sd, [Sc, Sh, El, Ca, Fe, Co], [psi + pitch, hum, al, al + c, theta, phi], top[0], s.J['Hoof' + sd][0] if foot_x is None else foot_x); return dict(hum=hum, c=c, can=al + c, theta=theta, phi=phi)

    def hind(s, G, sd, F, theta=None, phi=None, rel=None, foot_x=None, k=1.02):
        J = {n: s.J[n + sd][1:] for n in HIND}; top = s.point(G, 'Pelvis', 'Femur' + sd); Hp = top[1:]; v1, v2, v3 = J['Tibia'] - J['Femur'], J['HindCannon'] - J['Tibia'], J['HindPastern'] - J['HindCannon']; chain = lambda q: v1 + r2(v2, q) + r2(v3, q * (1 - k)); D = np.linalg.norm(F - Hp); lo, hi = -20.0, 95.0; s.miss = max(s.miss, D - np.linalg.norm(chain(lo)))
        for _ in range(30): m = (lo + hi) / 2; lo, hi = (m, hi) if np.linalg.norm(chain(m)) > D else (lo, m)
        q = (lo + hi) / 2; a = wrap(ang(F - Hp) - ang(chain(q))); St = Hp + r2(v1, a); Ho = St + r2(v2, a + q); can = a + q * (1 - k); Fe = Ho + r2(v3, can)
        if rel is not None: theta = can + rel[0]; phi = theta + rel[1]
        Co = Fe + r2(J['HindHoof'] - J['HindPastern'], theta); s.put(G, HIND, sd, [Hp, St, Ho, Fe, Co], [a, a + q, can, theta, phi], top[0], s.J['HindHoof' + sd][0] if foot_x is None else foot_x); return dict(flex=q, can=can, theta=theta, phi=phi)


def walk(h, seconds=1.18, stride=1.36, fps=30, drop=.030, bob=.011):
    """One stride on the spot. Returns global bone matrices, frames per second and notes (speed in metres per second)."""
    n = int(round(seconds * fps)); fps = n / seconds; dt = 1e-3; BF, BH = .615, .625; start = dict(HL=0.0, FL=.25, HR=.5, FR=.75)
    reach = dict(F=(-.365, -.365 + stride * BF), H=(-.315, -.315 + stride * BH)); heel = dict(F=(.80, 40.0), H=(.76, 44.0))
    th = dict(F=keys([0, .10, .42, .70, .87, 1], [4, -5, -17, -11, 6, 30]), H=keys([0, .10, .42, .68, .86, 1], [5, -4, -15, -9, 8, 33])); foot = dict(F=('Hoof', 'Pastern'), H=('HindHoof', 'HindPastern'))

    def stance(k, sd, u):
        y0, y1 = reach[k]; toe = h.toe[foot[k][0] + sd] + [y0 + (y1 - y0) * u, 0]; u0, p1 = heel[k]; phi = p1 * max(0, (u - u0) / (1 - u0)) ** 1.7; t = float(th[k](u)); c, f = h.fetlock(foot[k][0] + sd, foot[k][1] + sd, toe, phi, t); return f, t, phi

    def trunk(t):
        w, p = bob * np.cos(2 * TAU * (t - .06)), bob * np.cos(2 * TAU * (t - .32)); yaw, roll = -2.6 * np.cos(TAU * t), -2.2 * np.cos(TAU * (t - .32)); front = -1.6 * np.cos(TAU * (t - .25)); fr = 1.4 * np.cos(TAU * (t - .56)) * -1; nod = 2.0 * np.cos(2 * TAU * (t - .07)); T = {}
        T['Pelvis'] = turn(-np.degrees(w - p) / 1.0, roll, yaw)
        for b in ('Spine', 'Spine1', 'Spine2'): T[b] = turn(0, (fr - roll) / 3, (front - yaw) / 3)
        T['Neck'] = turn(2.0 + .3 * nod, -fr * .5, -front * .5); T['Neck1'] = turn(4.0 + .6 * nod, -fr * .3, -front * .3); T['Neck2'] = turn(4.0 + .5 * nod, 0, 0); T['Head'] = turn(-6.0 - .9 * nod, 0, .6 * np.sin(TAU * t)); T['EarL'] = turn(3 * np.sin(TAU * t), 0, 4 * np.sin(TAU * t + 1)); T['EarR'] = turn(3 * np.sin(TAU * t + 2), 0, -4 * np.sin(TAU * t))
        for i, b in enumerate(('Tail', 'Tail1', 'Tail2', 'Tail3')): T[b] = turn(1.2 * np.sin(2 * TAU * t - .7 * i) + (2 if i == 0 else 0), (2.4 + .9 * i) * np.sin(TAU * t - .75 * i - .4))
        return T, np.array([.006 * np.cos(TAU * (t - .42)), 0, -drop + p])

    def leg(G, k, sd, u):
        f, t, p = stance(k, sd, u); x = h.J[foot[k][0] + sd][0] * .93
        return (h.fore(G, sd, 8.0 * -np.cos(np.pi * u), f, t, p, foot_x=x) if k == 'F' else h.hind(G, sd, f, t, p, foot_x=x)), f

    out = []
    for i in range(n + 1):
        t = i / n; T, mv = trunk(t); G = h.frame(T, mv)
        for key, t0 in start.items():
            k, sd = key; B = BF if k == 'F' else BH; q = (t - t0) % 1.0
            if q < B: leg(G, k, sd, q / B); continue
            r = (q - B) / (1 - B); ends = []
            for u, e in ((1.0, -1), (0.0, 1)):                       # posture and speed of the fetlock where the foot leaves and lands
                tt = t0 + u * B; g = h.frame(*trunk(tt)); a, f = leg(g, k, sd, u); g2 = h.frame(*trunk(tt + e * dt)); a2, f2 = leg(g2, k, sd, u + e * dt / B); ends.append((a, f, (f2 - f) / (e * dt) * (1 - B), {m: (a2[m] - a[m]) / (e * dt) * (1 - B) for m in a}))
            (a0, f0, v0, d0), (a1, f1, v1, d1) = ends; v0 = v0 * [1, .8]; F = hermite(r, f0, f1, v0, v1); e = r * r * (3 - 2 * r); rel0, rel1 = (a0['theta'] - a0['can'], a0['phi'] - a0['theta']), (a1['theta'] - a1['can'], a1['phi'] - a1['theta'])
            if k == 'F':
                F[1] += .058 * hump(r, .42, 1.4); rel = (rel0[0] + (rel1[0] - rel0[0]) * e + 22 * hump(r, .36, 1.2), rel0[1] + (rel1[1] - rel0[1]) * e + 8 * hump(r, .40, 1.2)); hum = hermite(r, a0["hum"], a1["hum"], d0["hum"] * .6, d1["hum"] * .6); h.fore(G, sd, 8.0 * np.cos(np.pi * r), F, hum=hum, rel=rel, foot_x=h.J['Hoof' + sd][0] * .93)
            else: F[1] += .070 * hump(r, .44, 1.4); rel = (rel0[0] + (rel1[0] - rel0[0]) * e + 30 * hump(r, .36, 1.2), rel0[1] + (rel1[1] - rel0[1]) * e + 14 * hump(r, .42, 1.2)); h.hind(G, sd, F, rel=rel, foot_x=h.J['HindHoof' + sd][0] * .93)
        out.append(G)
    return np.array(out), fps, dict(loop=True, seconds=seconds, speed=round(stride / seconds, 3))


def stand(h, seconds=10.0, fps=15):
    """Standing with one hind foot resting on its toe: slow breathing and swaying, ears, a look to the side, two swishes of the tail."""
    n = int(round(seconds * fps)); out = []; pulse = lambda t, c, w: np.exp(-(((t - c + .5) % 1 - .5) / w) ** 2)
    for i in range(n + 1):
        t = i / n; T = {}; br = np.sin(2 * TAU * t); sw = np.sin(TAU * t); look = pulse(t, .46, .11); low = .5 - .5 * np.cos(TAU * (t - .05)); T['Pelvis'] = turn(.12 * br, 3.4 + .25 * sw, 1.0); T['Spine'] = turn(0, -1.5, -.4); T['Spine1'] = turn(0, -1.3, -.4); T['Spine2'] = turn(-.10 * br, -.6 - .25 * sw, -.2)
        T['Neck'] = turn(2.5 + 1.0 * low, 0, 1.5 * look); T['Neck1'] = turn(4.5 + 2.0 * low, 0, 3.5 * look); T['Neck2'] = turn(5.0 + 2.2 * low, 0, 5.0 * look); T['Head'] = turn(-7.0 - 2.5 * low + 1.2 * pulse(t, .80, .02) - 1.2 * pulse(t, .84, .02), 2.0 * look, 4.0 * look)
        T['EarL'] = turn(2 * sw, 0, 6 - 34 * pulse(t, .20, .035) + 10 * look); T['EarR'] = turn(-2 * sw, 0, -6 + 40 * pulse(t, .66, .04) + 8 * look)
        for j, b in enumerate(('Tail', 'Tail1', 'Tail2', 'Tail3')): q = t - .010 * j; T[b] = turn(.6 * br, (5 + 3 * j) * (pulse(q, .30, .022) - .9 * pulse(q, .345, .024) + .8 * pulse(q, .78, .022) - .7 * pulse(q, .825, .026)) + .7 * np.sin(TAU * t - j * .5))
        G = h.frame(T, np.array([.010 + .004 * sw, 0, -.010 + .0012 * br]))
        for sd, dy in (('L', -.030), ('R', .035)): c, f = h.fetlock('Hoof' + sd, 'Pastern' + sd, h.toe['Hoof' + sd] + [dy, 0], 0, -4.0); h.fore(G, sd, dy * 60, f, -4.0, 0.0)
        c, f = h.fetlock('HindHoofL', 'HindPasternL', h.toe['HindHoofL'] + [.03, 0], 0, -5.0); h.hind(G, 'L', f, -5.0, 0.0); c, f = h.fetlock('HindHoofR', 'HindPasternR', h.toe['HindHoofR'] + [-.13, 0], 38.0, 14.0); h.hind(G, 'R', f, 14.0, 38.0); out.append(G)
    return np.array(out), fps, dict(loop=True, seconds=seconds)
