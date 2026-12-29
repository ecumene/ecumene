import type { Bridge } from "../../data/types";
import type { Kit } from "./arena";
import { cross, sub, unit, type V2, type V3 } from "./mesher";

/**
 * Covered walkways over the streets: a steel truss behind a band of glass, between two bands of metal panel. Where they run and the height of their roofs come
 * from today's map and the laser survey; the panels and the masts from street pictures of 2016 and 2017. The glass itself is left out, so the sky shows through.
 */
export function spans({ m, site, b, row }: Kit, list: Bridge[]) {
  const own = m.sid;
  for (const q of list) {
    m.sid = row(q.unit ?? 0, Math.max(q.from, b.from), Math.min(q.to, b.to));
    const D = [0];
    for (let i = 1; i < q.path.length; i++)
      D.push(
        D[i - 1] + Math.hypot(q.path[i][0] - q.path[i - 1][0], q.path[i][1] - q.path[i - 1][1]),
      );
    const all = D[D.length - 1],
      base = (d: number) => q.floor[0] + ((q.floor[1] - q.floor[0]) * d) / all,
      W = q.w / 2,
      LOW = 1.05,
      HIGH = q.h - 0.95,
      axis = (i: number): V2 => {
        const a = q.path[i],
          c = q.path[i + 1],
          L = D[i + 1] - D[i];
        return [(c[0] - a[0]) / L, (c[1] - a[1]) / L];
      };
    /** A point d metres along the walkway, z to its right, y above its floor. */
    const at = (i: number, d: number, z: number, y: number): V3 => {
      const [u, v] = axis(i),
        a = q.path[i],
        s = d - D[i];
      return [a[0] + u * s + v * z, base(d) + y, -(a[1] + v * s - u * z)];
    };
    const rod = (a: V3, c: V3, r: number, ch: "trim" | "sash" | "accent", n = 4) => {
      const d = unit(sub(c, a)),
        u = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
        w = cross(d, u),
        p = (o: V3, k: number): V3 => {
          const g = ((k + 0.5) * 2 * Math.PI) / n;
          return [0, 1, 2].map((j) => o[j] + r * (Math.cos(g) * u[j] + Math.sin(g) * w[j])) as V3;
        };
      for (let k = 0; k < n; k++)
        m.quad("paint", ch, p(a, k + 1), p(a, k), p(c, k), p(c, k + 1), 0.05);
    };
    for (let i = 0; i + 1 < q.path.length; i++) {
      const d0 = D[i] - (i ? W * 0.6 : 0),
        d1 = D[i + 1] + (i + 2 < q.path.length ? W * 0.6 : 0),
        n = Math.max(1, Math.round((d1 - d0) / 2.7)),
        x = (k: number) => d0 + ((d1 - d0) * k) / n;
      m.quad(
        "paint",
        "wall",
        at(i, d0, W, -0.3),
        at(i, d0, -W, -0.3),
        at(i, d1, -W, -0.3),
        at(i, d1, W, -0.3),
        0.35,
      );
      m.quad(
        "paint",
        "trim",
        at(i, d0, W, 0),
        at(i, d1, W, 0),
        at(i, d1, -W, 0),
        at(i, d0, -W, 0),
        0.4,
      );
      m.quad(
        "tar",
        "roof",
        at(i, d0, W, q.h),
        at(i, d1, W, q.h),
        at(i, d1, -W, q.h),
        at(i, d0, -W, q.h),
        0.1,
      );
      m.quad(
        "paint",
        "trim",
        at(i, d0, W, HIGH),
        at(i, d0, -W, HIGH),
        at(i, d1, -W, HIGH),
        at(i, d1, W, HIGH),
        0.5,
      );
      for (const s of [1, -1]) {
        // Seen from outside: the right side runs forward, the left side back.
        const face = (z: number, y0: number, y1: number, out: boolean) => {
          const [a, c] = s > 0 === out ? [d0, d1] : [d1, d0];
          m.quad(
            "paint",
            "wall",
            at(i, a, s * z, y0),
            at(i, c, s * z, y0),
            at(i, c, s * z, y1),
            at(i, a, s * z, y1),
            0.08,
          );
        };
        face(W, -0.3, LOW, true);
        face(W, HIGH, q.h + 0.12, true);
        face(W - 0.1, 0, LOW, false);
        face(W - 0.1, HIGH, q.h, false);
        for (let k = 0; k <= n; k++) {
          rod(at(i, x(k), s * (W - 0.05), LOW), at(i, x(k), s * (W - 0.05), HIGH), 0.07, "sash");
          if (k < n)
            rod(
              at(i, x(k + (k % 2)), s * (W - 0.16), LOW),
              at(i, x(k + 1 - (k % 2)), s * (W - 0.16), HIGH),
              0.085,
              "trim",
            );
        }
        rod(
          at(i, d0, s * (W - 0.03), (LOW + HIGH) / 2),
          at(i, d1, s * (W - 0.03), (LOW + HIGH) / 2),
          0.035,
          "sash",
        );
        const e = s * (W + 0.012);
        for (let k = 1; k < n; k++)
          for (const [y0, y1] of [
            [-0.3, LOW],
            [HIGH, q.h + 0.12],
          ]) {
            const [a, c] = s > 0 ? [x(k) - 0.012, x(k) + 0.012] : [x(k) + 0.012, x(k) - 0.012];
            m.quad(
              "dark",
              "raw",
              at(i, a, e, y0),
              at(i, c, e, y0),
              at(i, c, e, y1),
              at(i, a, e, y1),
            );
          }
      }
    }
    const seg = (d: number) => {
        let i = 0;
        while (i < q.path.length - 2 && D[i + 1] < d) i++;
        return i;
      },
      ground = (p: V3) => site.ground(p[0], -p[2], b);
    for (const t of q.posts ?? [])
      for (const z of [-W * 0.55, W * 0.55]) {
        const d = t * all,
          a = at(seg(d), d, z, -0.3);
        rod([a[0], ground(a) - 0.3, a[2]], a, 0.45, "accent", 12);
      }
    if (q.mast) {
      const d = q.mast[0] * all,
        i = seg(d),
        up = q.mast[1],
        way = q.mast[0] > 0.5 ? -1 : 1;
      for (const z of [-W - 0.75, W + 0.75]) {
        const p = at(i, d, z, 0),
          foot: V3 = [p[0], ground(p) - 0.3, p[2]],
          lean = at(i, d + way * 1.6, z, 0),
          tip: V3 = [lean[0], up, lean[2]];
        rod(foot, tip, 0.5, "accent", 14);
        for (const k of [9, 15, 21, 27]) {
          const e = d + way * k;
          if (e > 1 && e < all - 1)
            rod([tip[0], up - 0.6, tip[2]], at(seg(e), e, z < 0 ? -W : W, -0.1), 0.035, "accent");
        }
        const back = at(i, d - way * 7, z * 1.1, 0),
          hold: V3 = [
            foot[0] + (tip[0] - foot[0]) * 0.72,
            foot[1] + (tip[1] - foot[1]) * 0.72,
            foot[2] + (tip[2] - foot[2]) * 0.72,
          ];
        rod([back[0], ground(back) - 0.2, back[2]], hold, 0.13, "accent", 8);
      }
      const a = at(i, d + way * 1.2, -W - 0.75, 0),
        c = at(i, d + way * 1.2, W + 0.75, 0);
      rod([a[0], up - 2.6, a[2]], [c[0], up - 2.6, c[2]], 0.16, "accent", 8);
    }
  }
  m.sid = own;
}
