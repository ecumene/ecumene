#!/usr/bin/env python3
"""Work out how sheet 7 of each plan year maps onto the next (1880, 1889, 1893, 1914, 1925, 1946, 1968) and write data/plan/align.json.

Every edition was redrawn from the same base, so matching details are found automatically: first a rough fit from distinctive points, then thousands
of small patches of ink, then a smooth third-order map through the patches that agree. Run with one or more pairs (1914:1925) or none for all.
Needs numpy and opencv."""
import json, sys
import cv2, numpy as np
import plan_tool as pt
PAIRS = ["1914:1925", "1914:1893", "1893:1880", "1880:1889", "1925:1946", "1946:1968"]


def ink(y):
    g = cv2.cvtColor(pt.sheet(y), cv2.COLOR_BGR2GRAY); return np.clip(cv2.medianBlur(g, 31).astype(np.float32) - g, 0, 85)


def rough(A, B):
    sift = cv2.SIFT_create(60000, contrastThreshold=.02); small = lambda i: cv2.resize(np.clip(i * 3, 0, 255).astype(np.uint8), None, fx=.6, fy=.6, interpolation=cv2.INTER_AREA)
    (ka, da), (kb, db) = sift.detectAndCompute(small(A), None), sift.detectAndCompute(small(B), None)
    g = [p for p, q in cv2.FlannBasedMatcher(dict(algorithm=1, trees=5), dict(checks=80)).knnMatch(da, db, k=2) if p.distance < .78 * q.distance]
    a, b = np.float32([ka[p.queryIdx].pt for p in g]) / .6, np.float32([kb[p.trainIdx].pt for p in g]) / .6
    M, ok = cv2.estimateAffine2D(a, b, ransacReprojThreshold=12, maxIters=20000, confidence=.9999)
    s = np.sqrt(abs(np.linalg.det(M[:, :2]))); assert ok.sum() >= 15 and .97 < s < 1.03, f"no reliable match ({ok.sum()} points, scale {s:.2f})"
    return lambda p: p @ M[:, :2].T + M[:, 2]


def dense(A, B, f):
    A, B = (cv2.GaussianBlur(np.minimum(i, 55), (0, 0), 1.6) for i in (A, B))
    for half, reach in ((60, 70), (60, 30)):
        src, dst = [], []
        for y in range(half + 20, A.shape[0] - half - 20, 56):
            for x in range(half + 20, A.shape[1] - half - 20, 56):
                t = A[y - half:y + half, x - half:x + half]
                if t.std() < 5: continue
                u, v = f(np.array([[x, y]], float))[0].round().astype(int); x0, y0 = u - half - reach, v - half - reach
                if x0 < 0 or y0 < 0 or u + half + reach > B.shape[1] or v + half + reach > B.shape[0]: continue
                _, m, _, loc = cv2.minMaxLoc(cv2.matchTemplate(B[y0:v + half + reach, x0:u + half + reach], t, cv2.TM_CCOEFF_NORMED))
                if m > .42: src.append((x, y)); dst.append((loc[0] + x0 + half, loc[1] + y0 + half))
        s, d = np.array(src, float), np.array(dst, float); w = np.ones(len(s), bool)
        for _ in range(12): K = np.linalg.lstsq(pt.terms(s[w]), d[w], rcond=None)[0]; e = np.linalg.norm(pt.terms(s) @ K - d, axis=1); w = e < max(2.5, 2.5 * np.median(e[w]))
        f = lambda p, K=K: pt.terms(p) @ K
    return s[w], d[w], np.median(e[w]), len(s)


if __name__ == "__main__":
    F = pt.PLAN / "align.json"; out = json.loads(F.read_text()) if F.exists() else {}
    for pair in sys.argv[1:] or PAIRS:
        a, b = pair.split(":"); A, B = ink(a), ink(b); s, d, e, n = dense(A, B, pt.mapping(a, "1914") if b == "1968" else rough(A, B))
        for k, p, q in ((f"{a}>{b}", s, d), (f"{b}>{a}", d, s)): out[k] = np.linalg.lstsq(pt.terms(p), q, rcond=None)[0].round(4).tolist()
        print(f"{a} to {b}: {len(s)} of {n} patches agree, middle error {e:.1f} px = {e * .115:.2f} m", flush=True)
        F.write_text(json.dumps(out) + "\n")
