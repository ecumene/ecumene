import * as THREE from "three";

import type { V2 } from "./mesher";

/**
 * A roof is the lowest of a set of sloping planes over the footprint. Each plane rises from an eave line:
 * height = base + slope * (distance inside that line). Two facing planes make a gable, four a hip, a steep pair under a shallow one a mansard.
 */
export interface Plane {
  at: V2;
  into: V2;
  base: number;
  slope: number;
  /** A slope that is not straight, as [distance in, height] from the eave: a flared mansard. It meets the straight one at both ends. */ curve?: V2[];
}

/** Height of a plane above its base at a distance in from its eave, and the distance at which it reaches a height. */
export function climb({ slope, curve }: Plane, d: number): number {
  if (!curve) return slope * d;
  let i = 1;
  while (i < curve.length - 1 && d > curve[i][0]) i++;
  const [a, u] = curve[i - 1],
    [b, v] = curve[i];
  return u + ((v - u) * (d - a)) / (b - a);
}
export function reach({ slope, curve }: Plane, h: number): number {
  if (!curve) return h / slope;
  let i = 1;
  while (i < curve.length - 1 && h > curve[i][1]) i++;
  const [a, u] = curve[i - 1],
    [b, v] = curve[i];
  return a + ((b - a) * (h - u)) / (v - u);
}
const inside = (p: Plane, x: number, y: number) =>
  (x - p.at[0]) * p.into[0] + (y - p.at[1]) * p.into[1];

export const roofHeight = (planes: Plane[], x: number, y: number) => {
  let h = Infinity;
  for (const p of planes) h = Math.min(h, p.base + climb(p, inside(p, x, y)));
  return h;
};

const planeHeight = (p: Plane, [x, y]: V2) =>
  p.base + p.slope * ((x - p.at[0]) * p.into[0] + (y - p.at[1]) * p.into[1]);

/** Keep the part of a convex polygon where a is not above b. */
function clip(poly: V2[], a: Plane, b: Plane): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length],
      dp = planeHeight(b, p) - planeHeight(a, p),
      dq = planeHeight(b, q) - planeHeight(a, q);
    if (dp >= 0) out.push(p);
    if (dp > 1e-9 !== dq > 1e-9 && Math.abs(dp - dq) > 1e-12) {
      const t = dp / (dp - dq);
      if (t > 1e-6 && t < 1 - 1e-6) out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** The part of a polygon farther in than d (side 1) or not so far (side -1). */
function cut(poly: V2[], p: Plane, d: number, side: 1 | -1): V2[] {
  const out: V2[] = [],
    f = ([x, y]: V2) => (inside(p, x, y) - d) * side;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length],
      u = f(a),
      v = f(b);
    if (u >= 0) out.push(a);
    if (u > 0 !== v > 0 && Math.abs(u - v) > 1e-9) {
      const t = u / (u - v);
      if (t > 1e-6 && t < 1 - 1e-6) out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return out;
}

const area2 = (p: V2[]) =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length];
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0);

/** Pieces of the footprint under each plane, with the slope of each; a curved plane is cut into straight strips. */
export function roofFaces(
  poly: V2[],
  planes: Plane[],
): { plane: number; pts: V2[]; slope: number }[] {
  const tris = THREE.ShapeUtils.triangulateShape(
      poly.map(([x, y]) => new THREE.Vector2(x, y)),
      [],
    ),
    out: { plane: number; pts: V2[]; slope: number }[] = [];
  const convex = poly.every((p, i) => {
    const a = poly[(i + 1) % poly.length],
      b = poly[(i + 2) % poly.length];
    return (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]) > -1e-6;
  });
  const pieces = convex
    ? [poly]
    : tris.map((t) => t.map((i) => poly[i]) as V2[]).map((t) => (area2(t) < 0 ? t.reverse() : t));
  for (const piece of pieces)
    planes.forEach((a, i) => {
      let p = piece;
      planes.forEach((b, j) => {
        if (i !== j && p.length > 2) p = clip(p, a, b);
      });
      const add = (pts: V2[], slope: number) => {
        if (pts.length > 2 && Math.abs(area2(pts)) > 0.004) out.push({ plane: i, pts, slope });
      };
      if (!a.curve) return add(p, a.slope);
      a.curve.slice(1).forEach(([d1, h1], k) => {
        const [d0, h0] = a.curve![k],
          last = k + 2 === a.curve!.length;
        let s = k ? cut(p, a, d0, 1) : p;
        if (!last) s = cut(s, a, d1, -1);
        add(s, (h1 - h0) / (d1 - d0));
      });
    });
  return out;
}

/** Top of the wall from a to b: distance along it and height, with a point wherever the roof changes plane. */
export function wallTop(a: V2, b: V2, planes: Plane[]): { s: number; h: number }[] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    ts = new Set([0, 1]);
  const f = planes.map((p) => {
    const h0 = planeHeight(p, a),
      h1 = planeHeight(p, b);
    return [h0, h1 - h0];
  });
  for (let i = 0; i < f.length; i++)
    for (let j = 0; j < i; j++) {
      const d = f[i][1] - f[j][1];
      if (Math.abs(d) > 1e-9) {
        const t = (f[j][0] - f[i][0]) / d;
        if (t > 1e-4 && t < 1 - 1e-4) ts.add(t);
      }
    }
  for (const p of planes)
    if (p.curve) {
      const d0 = inside(p, ...a),
        d1 = inside(p, ...b);
      if (Math.abs(d1 - d0) > 1e-6)
        for (const [d] of p.curve) {
          const t = (d - d0) / (d1 - d0);
          if (t > 1e-4 && t < 1 - 1e-4) ts.add(t);
        }
    }
  const pts = [...ts]
    .sort((x, y) => x - y)
    .map((t) => ({
      s: t * L,
      h: roofHeight(planes, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t),
    }));
  return pts.filter(
    (p, i) =>
      i === 0 ||
      i === pts.length - 1 ||
      Math.abs(
        (pts[i + 1].h - pts[i - 1].h) * ((p.s - pts[i - 1].s) / (pts[i + 1].s - pts[i - 1].s)) +
          pts[i - 1].h -
          p.h,
      ) > 0.004,
  );
}

/** Move each edge outward by its own distance (counter-clockwise footprint). */
export function offset(poly: V2[], by: number[]): V2[] {
  const n = poly.length,
    lines = poly.map((p, i) => {
      const q = poly[(i + 1) % n],
        L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
        d: V2 = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
      return { p: [p[0] + d[1] * by[i], p[1] - d[0] * by[i]] as V2, d };
    });
  return poly.map((old, i) => {
    const a = lines[(i + n - 1) % n],
      b = lines[i],
      den = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    if (Math.abs(den) < 0.08) return b.p;
    const t = ((b.p[0] - a.p[0]) * b.d[1] - (b.p[1] - a.p[1]) * b.d[0]) / den,
      q: V2 = [a.p[0] + a.d[0] * t, a.p[1] + a.d[1] * t];
    return Math.hypot(q[0] - old[0], q[1] - old[1]) > 1.5 ? b.p : q;
  });
}
