import type { Channel } from "../../engine/materials";
import type { Frame, Mesher, V2, V3 } from "./mesher";

/** Solid letters fixed to modern buildings, drawn from a few points each. Heights are of a capital, or of a small letter without its stem. */
type Line = readonly number[];
/** Capitals as pen strokes on a grid 4 wide and 6 high. */
const PEN: Record<string, readonly Line[]> = {
  A: [
    [0, 0, 2, 6, 4, 0],
    [0.7, 2, 3.3, 2],
  ],
  B: [
    [0, 0, 0, 6, 3, 6, 4, 5.2, 4, 3.9, 3, 3.1, 0, 3.1],
    [3, 3.1, 4, 2.2, 4, 0.9, 3, 0, 0, 0],
  ],
  C: [[4, 4.8, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1.2]],
  D: [[0, 0, 0, 6, 2.5, 6, 4, 4.5, 4, 1.5, 2.5, 0, 0, 0]],
  E: [
    [3.8, 0, 0, 0, 0, 6, 3.8, 6],
    [0, 3.1, 3.2, 3.1],
  ],
  F: [
    [0, 0, 0, 6, 3.8, 6],
    [0, 3.1, 3.2, 3.1],
  ],
  G: [[4, 4.8, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.9, 2.3, 2.9]],
  H: [
    [0, 0, 0, 6],
    [4, 0, 4, 6],
    [0, 3, 4, 3],
  ],
  I: [[0.4, 0, 0.4, 6]],
  J: [[3.6, 6, 3.6, 1, 2.6, 0, 1, 0, 0, 1.2]],
  K: [
    [0, 0, 0, 6],
    [4, 6, 0.2, 2.6],
    [1.5, 3.7, 4, 0],
  ],
  L: [[0, 6, 0, 0, 3.6, 0]],
  M: [[0, 0, 0, 6, 2.4, 1.6, 4.8, 6, 4.8, 0]],
  N: [[0, 0, 0, 6, 4, 0, 4, 6]],
  O: [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0]],
  P: [[0, 0, 0, 6, 3, 6, 4, 5.2, 4, 3.7, 3, 2.8, 0, 2.8]],
  R: [
    [0, 0, 0, 6, 3, 6, 4, 5.2, 4, 3.8, 3, 3, 0, 3],
    [2, 3, 4, 0],
  ],
  S: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 4, 1, 3.2, 3, 2.8, 4, 2, 4, 1, 3, 0, 1, 0, 0, 1]],
  T: [
    [0, 6, 4, 6],
    [2, 6, 2, 0],
  ],
  U: [[0, 6, 0, 1, 1, 0, 3, 0, 4, 1, 4, 6]],
  V: [[0, 6, 2, 0, 4, 6]],
  W: [[0, 6, 1.4, 0, 2.8, 4.8, 4.2, 0, 5.6, 6]],
  X: [
    [0, 0, 4, 6],
    [0, 6, 4, 0],
  ],
  Y: [
    [0, 6, 2, 3, 4, 6],
    [2, 3, 2, 0],
  ],
  1: [[0.4, 4.8, 1.8, 6, 1.8, 0]],
  2: [[0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 0, 0, 4, 0]],
  "'": [[0.4, 6, 0.4, 4.6]],
  ".": [[0.4, 0, 0.4, 0.4]],
  "&": [[4, 0, 0.8, 4.6, 1.2, 6, 2.4, 6, 2.8, 4.8, 0, 1.8, 0, 0.8, 1, 0, 2.2, 0, 4, 2.2]],
};
const wide = (c: string) =>
  Math.max(0.8, ...(PEN[c] ?? []).flatMap((l) => l.filter((_, i) => i % 2 === 0)));

/** A line of capitals, middled on x. `at` gives the wall there: the frame and the distance along it, so letters can follow a curve. Each stroke is a bar standing `deep` off the wall. */
export function capitals(
  m: Mesher,
  ch: Channel,
  at: (x: number) => { f: Frame; x: number },
  text: string,
  x: number,
  y: number,
  h: number,
  o: {
    pen?: number;
    gap?: number;
    deep?: number;
    lean?: number;
    squeeze?: number;
    /** Begin at x instead. */ start?: boolean;
  } = {},
) {
  const k = h / 6,
    kx = k * (o.squeeze ?? 1),
    pen = (o.pen ?? 0.17) * h,
    gap = (o.gap ?? 1.7) * kx,
    deep = o.deep ?? 0.05,
    lean = o.lean ?? 0,
    total = [...text.replace(/’/g, "'")].reduce(
      (s, c) => s + (c === " " ? 3 * kx : wide(c) * kx) + gap,
      -gap,
    );
  let X = o.start ? x : x - total / 2;
  for (const c of text.replace(/’/g, "'")) {
    const w = c === " " ? 3 * kx : wide(c) * kx,
      { f, x: u } = at(X + w / 2),
      p = (a: number, b: number, z: number) =>
        f.at(u - w / 2 + a * kx + b * k * lean, y + b * k, z);
    for (const l of PEN[c] ?? [])
      for (let i = 0; i + 3 < l.length; i += 2) {
        const [a, b, c1, d] = [l[i], l[i + 1], l[i + 2], l[i + 3]],
          L = Math.hypot((c1 - a) * kx, (d - b) * k) || 1,
          ux = ((c1 - a) * kx) / L,
          uy = ((d - b) * k) / L,
          q = pen / 2,
          e = q * 0.55,
          r = (s: number, t: number, z: number): V3 => {
            const base = s < 0 ? p(a, b, z) : p(c1, d, z),
              dx = s * e * ux - t * q * uy,
              dy = s * e * uy + t * q * ux;
            return [0, 1, 2].map((k) => base[k] + f.x[k] * dx + f.y[k] * dy) as V3;
          };
        m.quad("paint", ch, r(-1, -1, deep), r(1, -1, deep), r(1, 1, deep), r(-1, 1, deep));
        if (deep > 0.03) {
          m.quad("paint", ch, r(1, 1, 0), r(-1, 1, 0), r(-1, 1, deep), r(1, 1, deep), 0.3);
          m.quad("paint", ch, r(-1, -1, 0), r(1, -1, 0), r(1, -1, deep), r(-1, -1, deep), 0.3);
        }
      }
    X += w + gap;
  }
}

const arc = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a: number,
  b: number,
  n: number,
): V2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = ((a + ((b - a) * i) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  });
/** Heavy small letters, one unit high without the stem, as outlines with their holes. */
const HEAVY: Record<string, { w: number; out: V2[][]; holes?: V2[][] }> = {
  m: {
    w: 1.56,
    out: [
      [
        [0, 0],
        [0.31, 0],
        [0.31, 0.6],
        ...arc(0.465, 0.6, 0.155, 0.16, 180, 0, 5),
        [0.62, 0],
        [0.93, 0],
        [0.93, 0.6],
        ...arc(1.09, 0.6, 0.155, 0.16, 180, 0, 5),
        [1.245, 0],
        [1.56, 0],
        [1.56, 0.62],
        [1.53, 0.84],
        [1.42, 0.98],
        [1.24, 1.03],
        [1.06, 0.99],
        [0.9, 0.86],
        [0.8, 0.99],
        [0.62, 1.03],
        [0.44, 0.98],
        [0.31, 0.86],
        [0.31, 1],
        [0, 1],
      ],
    ],
  },
  i: {
    w: 0.32,
    out: [
      [
        [0, 0],
        [0.32, 0],
        [0.32, 1],
        [0, 1],
      ],
      [
        [0, 1.13],
        [0.32, 1.13],
        [0.32, 1.38],
        [0, 1.38],
      ],
    ],
  },
  l: {
    w: 0.32,
    out: [
      [
        [0, 0],
        [0.32, 0],
        [0.32, 1.38],
        [0, 1.38],
      ],
    ],
  },
  n: {
    w: 0.96,
    out: [
      [
        [0, 0],
        [0.32, 0],
        [0.32, 0.58],
        ...arc(0.48, 0.58, 0.16, 0.18, 180, 0, 6),
        [0.64, 0],
        [0.96, 0],
        [0.96, 0.62],
        [0.92, 0.85],
        [0.8, 0.99],
        [0.62, 1.03],
        [0.44, 0.98],
        [0.32, 0.85],
        [0.32, 1],
        [0, 1],
      ],
    ],
  },
  o: {
    w: 1.06,
    out: [arc(0.53, 0.5, 0.53, 0.53, 0, 345, 23)],
    holes: [arc(0.53, 0.5, 0.21, 0.25, 0, 340, 17)],
  },
  e: {
    w: 1.04,
    out: [
      [
        ...arc(0.52, 0.5, 0.52, 0.53, -8, 312, 24),
        ...arc(0.52, 0.47, 0.21, 0.24, 305, 195, 8),
        [0.32, 0.41],
      ],
    ],
    holes: [[[0.32, 0.59], ...arc(0.52, 0.55, 0.2, 0.24, 165, 15, 8), [0.72, 0.59]]],
  },
};
/** A solid shape on a wall: its face `deep` out, and its edges. */
export function solid(m: Mesher, ch: Channel, f: Frame, pts: V2[], holes: V2[][], deep: number) {
  const area = (r: V2[]) =>
      r.reduce((s, a, i) => {
        const b = r[(i + 1) % r.length];
        return s + a[0] * b[1] - b[0] * a[1];
      }, 0),
    out = area(pts) < 0 ? [...pts].reverse() : pts,
    inner = holes.map((r) => (area(r) > 0 ? [...r].reverse() : r)),
    lift = (r: V2[], z: number) => r.map(([x, y]) => f.at(x, y, z));
  m.face(
    "paint",
    ch,
    lift(out, deep),
    f.z,
    f.at(0, 0),
    f.x,
    f.y,
    () => 0.05,
    inner.map((r) => lift(r, deep)),
  );
  for (const r of [out, ...inner]) {
    const a = lift(r, 0),
      b = lift(r, deep);
    r.forEach((_, i) => {
      const j = (i + 1) % r.length;
      m.quad("paint", ch, a[i], a[j], b[j], b[i], 0.25);
    });
  }
}
/** A word in heavy, leaning small letters. `x` is where it begins. Returns where it ends. */
export function heavy(
  m: Mesher,
  ch: Channel,
  at: (x: number) => { f: Frame; x: number },
  text: string,
  x: number,
  y: number,
  h: number,
  lean = 0.2,
  deep = 0.16,
) {
  for (const c of text) {
    const g = HEAVY[c];
    if (!g) continue;
    const { f, x: u } = at(x + (g.w * h) / 2),
      put = (r: V2[]) => r.map(([a, b]): V2 => [u + (a - g.w / 2 + b * lean) * h, y + b * h]);
    g.out.forEach((r, i) => solid(m, ch, f, put(r), i ? [] : (g.holes ?? []).map(put), deep));
    x += (g.w + 0.09) * h;
  }
  return x;
}
