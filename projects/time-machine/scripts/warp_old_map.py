#!/usr/bin/env python3
"""Lay an old town map over sheet 7 of the insurance plans, in the pixel frame of the 1914 sheet (200 dpi, x right, y down, 1 px = 0.116 m).

  warp_old_map.py YEAR            fit the map, print the errors, write sources/plans/cache/YEAR.png (2791 x 3286 px)
  warp_old_map.py YEAR --report   print the errors of every method and of every point, write nothing

Reads data/plan/old-maps/YEAR.json:
  file       the picture of the map, path from the project folder
  points     [[x_map, y_map, x_1914, y_1914, "what it is"], ...]
  model      ["affine"], ["second order"], ["thin plate", smoothing] or ["local", reach, smoothing]
             "local" = affine, plus a correction that follows the points nearby and fades to nothing further off than about `reach` pixels.
             Without this key the method with the smallest held-out error is taken, and affine unless another one beats it by 5 %.
  method, error_m   the same for people: what was done, and the error at points that were held out, in metres
Other keys are ignored. 'plan_tool.py view YEAR ...' and 'check YEAR ...' work once the picture is there.

From Python:  f = Fit("1856");  f.to_1914([[x, y], ...]);  f.to_map([[x, y], ...])
Needs numpy and opencv."""
import json, pathlib, sys
import cv2, numpy as np
ROOT = pathlib.Path(__file__).resolve().parent.parent
METRE = .116; SIZE = 2791, 3286
MODELS = [["affine"], ["second order"]] + [["thin plate", s] for s in (0, .03, .1, .3, 1)] + [["local", r, s] for r in (300, 450, 700) for s in (.5, 1, 2)]


def least_squares(B, y): return np.linalg.lstsq(B, y, rcond=None)[0]
def ones(p): return np.c_[np.ones(len(p)), p]
def squares(p): return np.c_[ones(p), p[:, 0] ** 2, p[:, 0] * p[:, 1], p[:, 1] ** 2]


def fit(old, new, model):
    """A function that takes map pixels to 1914 pixels. First the best affine map, then the correction of the chosen model to what is left over."""
    A = least_squares(ones(old), new); affine = lambda p: ones(p) @ A
    q = affine(old); left = new - q; kind, *par = model
    if kind == "affine": return affine
    c, u = q.mean(0), 1000.
    if kind == "second order":
        K = least_squares(squares((q - c) / u), left); correct = lambda p: squares((p - c) / u) @ K
    else:
        if kind == "thin plate": kernel = lambda d: np.where(d > 0, d * d * np.log(np.maximum(d, 1e-12)), 0.); smooth = par[0]
        elif kind == "local": u, smooth = float(par[0]), par[1]; kernel = lambda d: np.exp(-d * d)
        else: sys.exit(f"unknown model {model}")
        w = (q - c) / u; far = lambda a: np.linalg.norm(a[:, None] - w[None], axis=-1); n = len(w)
        M = np.zeros((n + 3, n + 3)); M[:n, :n] = kernel(far(w)) + smooth * np.eye(n); M[:n, n:] = ones(w); M[n:, :n] = ones(w).T
        K = np.linalg.solve(M, np.r_[left, np.zeros((3, 2))]); correct = lambda p: np.c_[kernel(far((p - c) / u)), ones((p - c) / u)] @ K
    def go(p): r = affine(p); return r + correct(r)
    return go


def held_out(old, new, model, radius=0):
    """Error in metres at each point when it, and every other point within `radius` pixels of it, is left out of the fit."""
    e = np.zeros(len(old))
    for i in range(len(old)):
        keep = np.hypot(*(new - new[i]).T) > radius; keep[i] = False
        e[i] = np.hypot(*(fit(old[keep], new[keep], model)(old[i:i + 1])[0] - new[i])) * METRE
    return e


def rms(e): return float(np.sqrt((e ** 2).mean()))


class Fit:
    def __init__(self, year):
        self.info = json.loads((ROOT / f"data/plan/old-maps/{year}.json").read_text()); P = self.info["points"]
        self.old = np.array([p[:2] for p in P], float); self.new = np.array([p[2:4] for p in P], float); self.names = [p[4] for p in P]
        self.model = self.info.get("model") or self.best(); self.to_1914_array = fit(self.old, self.new, self.model)
        self.back = least_squares(ones(self.new), self.old)          # rough way back, made exact in to_map

    def best(self):
        e = {json.dumps(m): rms(held_out(self.old, self.new, m)) for m in MODELS}; a = e['["affine"]']; b = min(e, key=e.get)
        return json.loads(b) if e[b] < .95 * a else ["affine"]

    def to_1914(self, p): return self.to_1914_array(np.asarray(p, float).reshape(-1, 2))

    def to_map(self, p):
        p = np.asarray(p, float).reshape(-1, 2); L = self.back[1:]; m = ones(p) @ self.back
        for _ in range(30):
            step = (p - self.to_1914(m)) @ L; m = m + step
            if abs(step).max() < 1e-4: break
        return m


def picture(f):
    im = cv2.imread(str(ROOT / f.info["file"])); w, h = SIZE; s = 8
    if im is None: sys.exit(f"cannot read {f.info['file']}")
    gx, gy = np.arange(0, w + s, s), np.arange(0, h + s, s); G = np.stack(np.meshgrid(gx, gy), -1)
    m = f.to_map(G.reshape(-1, 2)).reshape(*G.shape).astype(np.float32)   # the way back on a grid of 8 px, in between it is as good as straight
    x, y = np.meshgrid(np.arange(w, dtype=np.float32) / s, np.arange(h, dtype=np.float32) / s)
    m = cv2.remap(m, x, y, cv2.INTER_LINEAR); lo = np.floor(m.reshape(-1, 2).min(0)).astype(int) - 4; lo = np.maximum(lo, 0)
    hi = np.ceil(m.reshape(-1, 2).max(0)).astype(int) + 5; part = im[lo[1]:hi[1], lo[0]:hi[0]]      # opencv cannot remap pictures over 32767 px, a cut-out is safe
    m = (m - lo).astype(np.float32); return cv2.remap(part, m[..., 0], m[..., 1], cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=(255, 255, 255))


def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    year = sys.argv[1]; f = Fit(year); on = np.hypot(*(f.to_1914(f.old) - f.new).T) * METRE; one = held_out(f.old, f.new, f.model); near = held_out(f.old, f.new, f.model, 150)
    say = lambda e: f"{rms(e):.2f} m rms, half of the points within {np.median(e):.2f} m, nine in ten within {np.percentile(e, 90):.2f} m"
    print(f"{year}: {len(f.old)} points, model {f.model}\n  on the points themselves          {say(on)}\n  each point held out               {say(one)}\n  point and neighbours held out     {say(near)}")
    if "--report" in sys.argv:
        print("\nmodel: rms on the points | point held out | point and all others within 150 px (17 m) held out")
        for m in MODELS: print(f"  {str(m):26} {rms(np.hypot(*(fit(f.old, f.new, m)(f.old) - f.new).T) * METRE):5.2f} | {rms(held_out(f.old, f.new, m)):5.2f} | {rms(held_out(f.old, f.new, m, 150)):5.2f}")
        print("\nheld-out error of each point (east, south = where the point really lies, seen from where the fit puts it)")
        for i in np.argsort(-one):
            k = np.arange(len(f.old)) != i; d = (f.new[i] - fit(f.old[k], f.new[k], f.model)(f.old[i:i + 1])[0]) * METRE; print(f"  {one[i]:5.2f} m  east {d[0]:5.2f}  south {d[1]:5.2f}  {f.names[i]}")
        return
    out = ROOT / f"sources/plans/cache/{year}.png"; out.parent.mkdir(parents=True, exist_ok=True); cv2.imwrite(str(out), picture(f)); print("wrote", out)
    ink = out.with_suffix(".npz")
    if ink.exists(): ink.unlink()                   # plan_tool.py keeps the ink of the old picture there


if __name__ == "__main__": main()
