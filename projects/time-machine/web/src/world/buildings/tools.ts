import type { Channel } from "../../engine/materials";
import { cross, Frame, sub, unit, type Mesher, type Skin, type V2, type V3 } from "./mesher";

export type Height = number | ((a: number, b: number) => number);
const high = (h: Height) => (typeof h === "number" ? () => h : h);

/**
 * Hand tools for buildings with a shape of their own. Points are given on the ground plan, (a, b), and `P` puts them in the scene at a height above the sea;
 * walls run so that their outside is on the right. `along` is the way the roof's sheets lie.
 */
export function tools(m: Mesher, P: (a: number, b: number, h: number) => V3, along: V3) {
  /** Walls along a line of points, from one height to another. */
  const wall = (skin: Skin, ch: Channel, path: V2[], low: Height, top: Height, grime = 0.1) => {
    const lo = high(low),
      hi = high(top);
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, c] = [path[i], path[i + 1]];
      m.quad(
        skin,
        ch,
        P(...a, lo(...a)),
        P(...c, lo(...c)),
        P(...c, hi(...c)),
        P(...a, hi(...a)),
        grime,
      );
    }
  };
  /** A roof, floor or ceiling over an outline. */
  const lid = (skin: Skin, ch: Channel, pts: V2[], h: Height, grime = 0.12, up = true) => {
    const f = high(h);
    let r = pts.map(([a, b]) => P(a, b, f(a, b)));
    let n: V3 = [0, 0, 0];
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length];
      n = [
        n[0] + (p[1] - q[1]) * (p[2] + q[2]),
        n[1] + (p[2] - q[2]) * (p[0] + q[0]),
        n[2] + (p[0] - q[0]) * (p[1] + q[1]),
      ];
    });
    n = unit(n);
    if (n[1] > 0 !== up) {
      r = r.reverse();
      n = [-n[0], -n[1], -n[2]];
    }
    const u = unit(
      sub(along, [
        n[0] * (along[0] * n[0] + along[2] * n[2]),
        n[1] * (along[0] * n[0] + along[2] * n[2]),
        n[2] * (along[0] * n[0] + along[2] * n[2]),
      ]),
    );
    m.face(skin, ch, r, n, r[0], u, cross(n, u), () => grime);
  };
  /** Axes of a stretch of wall: x along it as seen from outside, y up from a height, z out of it. */
  const frame = (a: V2, c: V2, h: number) => {
    const o = P(...a, h),
      x = unit(sub(P(...c, h), o));
    return new Frame(o, x, [0, 1, 0], cross(x, [0, 1, 0]));
  };
  const span = (a: V2, c: V2) => Math.hypot(c[0] - a[0], c[1] - a[1]);
  /** A block over an outline (its outside on the right). */
  const block = (
    skin: Skin,
    ch: Channel,
    ring: V2[],
    h0: number,
    h1: number,
    top: Skin = skin,
    tch: Channel = ch,
  ) => {
    wall(skin, ch, [...ring, ring[0]], h0, h1);
    lid(top, tch, ring, h1);
  };
  /** Round post or mast between two points. */
  const post = (ch: Channel, a: V3, c: V3, r: number, n = 8, skin: Skin = "paint") => {
    const d = unit(sub(c, a)),
      u = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
      v = cross(d, u),
      q = (o: V3, k: number): V3 => {
        const g = (k * 2 * Math.PI) / n;
        return [0, 1, 2].map((i) => o[i] + r * (Math.cos(g) * u[i] + Math.sin(g) * v[i])) as V3;
      };
    for (let k = 0; k < n; k++) m.quad(skin, ch, q(a, k + 1), q(a, k), q(c, k), q(c, k + 1), 0.05);
  };
  /** Glass in a wall, with its bars. */
  const glazing = (
    f: Frame,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    cols: number,
    rows: number,
    z = -0.08,
  ) => {
    m.glass(
      f.at(x0, y0, z),
      f.at(x1, y0, z),
      f.at(x1, y1, z),
      f.at(x0, y1, z),
      cols,
      rows,
      3,
      undefined,
      "accent",
    );
    for (let i = 0; i <= cols; i++)
      m.box(
        "paint",
        "sash",
        f,
        x0 + ((x1 - x0) * i) / cols - 0.03,
        y0,
        z,
        0.06,
        y1 - y0,
        0.07,
        "ktb",
      );
    for (let i = 0; i <= rows; i++)
      m.box(
        "paint",
        "sash",
        f,
        x0,
        y0 + ((y1 - y0) * i) / rows - 0.03,
        z,
        x1 - x0,
        0.06,
        0.07,
        "klr",
      );
  };
  const louvre = (f: Frame, x: number, y: number, w: number, h: number) => {
    const n = Math.max(4, Math.round(h / 0.16));
    for (let k = 0; k < n; k++)
      m.box("paint", "sash", f, x, y + (h * k) / n, 0, w, (h / n) * 0.6, 0.05, "kb", 0.2);
    m.quad(
      "dark",
      "raw",
      f.at(x, y, 0.01),
      f.at(x + w, y, 0.01),
      f.at(x + w, y + h, 0.01),
      f.at(x, y + h, 0.01),
    );
  };
  return { wall, lid, frame, span, block, post, glazing, louvre };
}
