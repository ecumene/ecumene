import * as THREE from "three";

import { add, cross, mul, sub, unit, type V3 } from "../../buildings/mesher";
import { layer, SKINS, type Skin } from "./skin";

export type RGB = [number, number, number];
/** Keep what is made, by name. */
const kept = new Map<string, unknown>();
export const once = <T>(name: string, make: () => T): T => {
  let v = kept.get(name) as T | undefined;
  if (v === undefined) kept.set(name, (v = make()));
  return v;
};
/** A smooth line through a few points. */
export const bend = (pts: V3[], n: number): V3[] =>
  new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)))
    .getPoints(n)
    .map((p) => [p.x, p.y, p.z]);
/** Mean colours in linear light. */
export const C = {
  grey: [0.24, 0.22, 0.19],
  pale: [0.43, 0.34, 0.22],
  stave: [0.3, 0.225, 0.14],
  oak: [0.13, 0.085, 0.05],
  tarred: [0.05, 0.043, 0.036],
  white: [0.72, 0.7, 0.65],
  black: [0.022, 0.022, 0.023],
  iron: [0.034, 0.031, 0.031],
  rust: [0.12, 0.05, 0.024],
  zinc: [0.48, 0.49, 0.5],
  sack: [0.31, 0.235, 0.14],
  canvas: [0.46, 0.42, 0.34],
  hemp: [0.28, 0.21, 0.12],
  straw: [0.4, 0.3, 0.13],
  porcelain: [0.7, 0.69, 0.66],
  glassy: [0.055, 0.13, 0.11],
  red: [0.32, 0.03, 0.022],
  green: [0.032, 0.075, 0.048],
  opal: [0.8, 0.77, 0.7],
} satisfies Record<string, RGB>;

let count = 0;
interface Ink {
  skin: Skin;
  tint: RGB;
  gloss: number;
  age: number;
  glow: number;
  ao: number;
}
type Grain = "x" | "y" | "z";

/**
 * A small thing built once round its own origin and stamped into the scene as often as needed: x to the right of whoever faces it, y up, z towards them.
 * Every surface has its texture laid along the grain, in metres.
 */
export class Shape {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly t: number[] = [];
  readonly c: number[] = [];
  readonly m: number[] = [];
  readonly i: number[] = [];
  private k: Ink = { skin: "wood", tint: C.grey, gloss: 0, age: 0.5, glow: 0, ao: 1 };
  private su = 0;
  private sv = 0;
  private at: THREE.Matrix4 | null = null;

  /** Tells shapes apart when two years are compared. */
  readonly id = ++count;
  constructor(draw?: (s: Shape) => void) {
    draw?.(this);
  }

  /** What the next surfaces are made of. */
  ink(skin: Skin, tint: RGB, more: Partial<Omit<Ink, "skin" | "tint">> = {}) {
    this.k = { skin, tint, gloss: 0, age: 0.5, glow: 0, ao: 1, ...more };
    return this;
  }
  /** Another piece of the picture, so that no two boards look alike. */
  slide(u: number, v = u * 0.61) {
    this.su = u;
    this.sv = v;
    return this;
  }
  /** Draw something moved and turned. */
  put(x: number, y: number, z: number, turn: [number, number, number], f: () => void) {
    const was = this.at,
      m = new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(...turn, "YXZ"))
        .setPosition(x, y, z);
    this.at = was ? was.clone().multiply(m) : m;
    f();
    this.at = was;
    return this;
  }

  vert(p: V3, n: V3, u: number, v: number, ao = 1): number {
    const { k, at } = this,
      [tu, tv] = SKINS[k.skin],
      e = at?.elements;
    if (e) {
      p = [
        e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12],
        e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13],
        e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14],
      ];
      n = [
        e[0] * n[0] + e[4] * n[1] + e[8] * n[2],
        e[1] * n[0] + e[5] * n[1] + e[9] * n[2],
        e[2] * n[0] + e[6] * n[1] + e[10] * n[2],
      ];
    }
    this.p.push(...p);
    this.n.push(...n);
    this.t.push((u + this.su) / tu, (v + this.sv) / tv);
    this.c.push(...k.tint, k.glow);
    this.m.push(layer(k.skin), k.ao * ao, k.gloss, k.age);
    return this.p.length / 3 - 1;
  }

  /** Flat polygon, counter-clockwise from outside, its grain along g. */
  face(pts: V3[], g: V3, ao: number | number[] = 1) {
    const n = unit(cross(sub(pts[1], pts[0]), sub(pts[pts.length - 1], pts[0]))),
      s = cross(n, g),
      o = pts[0],
      d = (p: V3, a: V3) => (p[0] - o[0]) * a[0] + (p[1] - o[1]) * a[1] + (p[2] - o[2]) * a[2],
      id = pts.map((p, j) =>
        this.vert(p, n, d(p, g), d(p, s), typeof ao === "number" ? ao : ao[j]),
      );
    for (let j = 2; j < id.length; j++) this.i.push(id[0], id[j - 1], id[j]);
    return this;
  }

  /** Box from corner to corner. Faces to leave out are named by axis and side: 'y0' is the bottom. */
  box(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    grain: Grain = "x",
    skip = "y0",
  ) {
    const G: Record<Grain, V3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] },
      g = (across: Grain) => (grain === across ? G[across === "x" ? "z" : "x"] : G[grain]);
    if (!skip.includes("z1"))
      this.face(
        [
          [x0, y0, z1],
          [x1, y0, z1],
          [x1, y1, z1],
          [x0, y1, z1],
        ],
        g("z"),
      );
    if (!skip.includes("z0"))
      this.face(
        [
          [x1, y0, z0],
          [x0, y0, z0],
          [x0, y1, z0],
          [x1, y1, z0],
        ],
        g("z"),
      );
    if (!skip.includes("x1"))
      this.face(
        [
          [x1, y0, z1],
          [x1, y0, z0],
          [x1, y1, z0],
          [x1, y1, z1],
        ],
        g("x"),
      );
    if (!skip.includes("x0"))
      this.face(
        [
          [x0, y0, z0],
          [x0, y0, z1],
          [x0, y1, z1],
          [x0, y1, z0],
        ],
        g("x"),
      );
    if (!skip.includes("y1"))
      this.face(
        [
          [x0, y1, z1],
          [x1, y1, z1],
          [x1, y1, z0],
          [x0, y1, z0],
        ],
        g("y"),
      );
    if (!skip.includes("y0"))
      this.face(
        [
          [x0, y0, z0],
          [x1, y0, z0],
          [x1, y0, z1],
          [x0, y0, z1],
        ],
        g("y"),
      );
    return this;
  }

  /** Something round about the y axis, from radii and heights, bottom to top outside or top to bottom inside. With `staves` every side is a board of its own shade; `along` runs the grain round it. A repeated point makes a sharp edge. */
  turn(
    line: [r: number, y: number][],
    sides = 12,
    o: { staves?: boolean; along?: boolean; arc?: number; ao?: (y: number) => number } = {},
  ) {
    const arc = (o.arc ?? 1) * Math.PI * 2,
      flat = !!o.staves,
      ao = o.ao ?? (() => 1),
      runs = [0];
    for (let j = 1; j < line.length; j++)
      runs.push(runs[j - 1] + Math.hypot(line[j][0] - line[j - 1][0], line[j][1] - line[j - 1][1]));
    const slope = (a: number[], b: number[]): [number, number] => {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [(b[1] - a[1]) / L, -(b[0] - a[0]) / L];
      },
      same = (a: number[], b: number[]) => a[0] === b[0] && a[1] === b[1],
      N = line.map((q, j) => {
        const a = j && !same(line[j - 1], q) ? slope(line[j - 1], q) : null,
          b = j + 1 < line.length && !same(q, line[j + 1]) ? slope(q, line[j + 1]) : null,
          s = a && b ? [a[0] + b[0], a[1] + b[1]] : (a ?? b ?? [1, 0]),
          L = Math.hypot(s[0], s[1]) || 1;
        return [s[0] / L, s[1] / L];
      }),
      most = Math.max(...line.map((q) => q[0])),
      wide =
        most * (flat ? 1 : this.round(most * (o.arc ?? 1), SKINS[this.k.skin][o.along ? 0 : 1]));
    const ring = (t: number, tn: number, side: number, k: number) =>
      line.map(([r, y], j) => {
        const c = Math.cos(t),
          s = Math.sin(t),
          run = runs[j],
          round = side * wide;
        return this.vert(
          [r * c, y, -r * s],
          [N[j][0] * Math.cos(tn), N[j][1], -N[j][0] * Math.sin(tn)],
          o.along ? round : run,
          o.along ? run : round,
          k * ao(y),
        );
      });
    const join = (a: number[], b: number[]) => {
      for (let j = 0; j + 1 < line.length; j++) {
        if (same(line[j], line[j + 1])) continue;
        if (line[j][0] > 1e-5) this.i.push(a[j], b[j], b[j + 1]);
        if (line[j + 1][0] > 1e-5) this.i.push(a[j], b[j + 1], a[j + 1]);
      }
    };
    if (flat)
      for (let i = 0; i < sides; i++) {
        const t0 = (i / sides) * arc,
          t1 = ((i + 1) / sides) * arc,
          own = 0.8 + 0.4 * Math.abs((Math.sin(i * 12.9898 + this.su * 7) * 43.7) % 1),
          was = this.k;
        this.k = { ...was, tint: mul(was.tint, own) };
        const mid = (t0 + t1) / 2;
        join(
          ring(t0, mid * 0.45 + t0 * 0.55, t0 + i * 0.37, 1),
          ring(t1, mid * 0.45 + t1 * 0.55, t1 + i * 0.37, 1),
        );
        this.k = was;
      }
    else {
      let last = ring(0, 0, 0, 1);
      for (let i = 1; i <= sides; i++) {
        const t = (i / sides) * arc,
          now = ring(t, t, t, 1);
        join(last, now);
        last = now;
      }
    }
    return this;
  }
  /** A flat round top at height y. */
  disc(r: number, y: number, sides = 12, grain: V3 = [1, 0, 0], ao = 1) {
    return this.face(
      Array.from({ length: sides }, (_, i) => {
        const t = (i / sides) * Math.PI * 2;
        return [r * Math.cos(t), y, -r * Math.sin(t)] as V3;
      }),
      grain,
      ao,
    );
  }

  /** How far round a thing of this girth a point is, stretched to a whole number of pictures where at least half of one fits, so that no seam runs up a pole. */
  private round(r: number, across: number) {
    const girth = Math.PI * 2 * r,
      n = Math.round(girth / across);
    return n ? (n * across) / girth : 1;
  }

  /** Round rod between two points. */
  rod(a: V3, b: V3, ra: number, rb = ra, sides = 6, caps = false) {
    return this.pipe([a, b], (t) => ra + (rb - ra) * t, sides, caps);
  }
  /** Bent pipe, rope or wire through points, its radius given along it (0 to 1). */
  pipe(pts: V3[], r: number | ((t: number) => number), sides = 6, caps = false) {
    const rad = typeof r === "number" ? () => r : r,
      n = pts.length,
      dir = pts.map((_, j) => unit(sub(pts[Math.min(n - 1, j + 1)], pts[Math.max(0, j - 1)]))),
      first: V3 = Math.abs(dir[0][1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const whole = this.round(rad(0), SKINS[this.k.skin][1]) * rad(0);
    let side = unit(cross(first, dir[0])),
      run = 0,
      last: number[] = [];
    pts.forEach((p, j) => {
      if (j) run += Math.hypot(...sub(p, pts[j - 1]));
      side = unit(
        sub(side, mul(dir[j], side[0] * dir[j][0] + side[1] * dir[j][1] + side[2] * dir[j][2])),
      );
      const up = cross(dir[j], side),
        q = rad(j / Math.max(1, n - 1)),
        now: number[] = [];
      for (let s = 0; s <= sides; s++) {
        const t = (s / sides) * Math.PI * 2,
          e = add(mul(side, Math.cos(t)), mul(up, Math.sin(t)));
        now.push(this.vert(add(p, mul(e, q)), e, run, t * whole));
      }
      if (j)
        for (let s = 0; s < sides; s++)
          this.i.push(last[s], last[s + 1], now[s + 1], last[s], now[s + 1], now[s]);
      last = now;
      if (caps && (j === 0 || j === n - 1)) {
        const w = j ? 1 : -1,
          id = Array.from({ length: sides }, (_, s) => {
            const t = (s / sides) * Math.PI * 2 * w;
            return this.vert(
              add(p, add(mul(side, Math.cos(t) * q), mul(up, Math.sin(t) * q))),
              mul(dir[j], w),
              Math.cos(t) * q,
              Math.sin(t) * q,
            );
          });
        for (let s = 2; s < sides; s++) this.i.push(id[0], id[s - 1], id[s]);
      }
    });
    return this;
  }
  /** A closed lump: for each turn (0 to 1) and height (0 bottom to 1 top) a point, and if wanted a colour. Sacks, hams, rabbits. */
  lump(
    f: (a: number, h: number) => V3,
    sides = 10,
    rings = 6,
    metres = 1,
    tone?: (a: number, h: number) => RGB,
  ) {
    const id: number[][] = [],
      P = Array.from({ length: rings + 1 }, (_, j) =>
        Array.from({ length: sides + 1 }, (_, i) => f((i % sides) / sides, j / rings)),
      );
    P.forEach((row, j) =>
      id.push(
        row.map((p, i) => {
          const l = row[(i - 1 + sides) % sides],
            r = row[(i + 1) % sides],
            d = P[Math.max(0, j - 1)][i],
            u = P[Math.min(rings, j + 1)][i];
          let n = unit(cross(sub(r, l), sub(u, d)));
          if (tone) this.k = { ...this.k, tint: tone((i % sides) / sides, j / rings) };
          return this.vert(p, n, (j / rings) * metres, (i / sides) * metres * 1.6);
        }),
      ),
    );
    const mid = (row: V3[]) =>
        mul(
          row.slice(1).reduce((a, b) => add(a, b)),
          1 / sides,
        ),
      a = mid(P[0]),
      b = mid(P[rings]),
      axis = unit(sub(b, a));
    for (const [row, ids, c, w] of [
      [P[0], id[0], a, -1],
      [P[rings], id[rings], b, 1],
    ] as const)
      if (Math.hypot(...sub(row[0], c)) > 2e-3) {
        const o = this.vert(c, mul(axis, w), 0, 0);
        for (let i = 0; i < sides; i++)
          this.i.push(o, ids[w > 0 ? i : i + 1], ids[w > 0 ? i + 1 : i]);
      }
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < sides; i++)
        this.i.push(
          id[j][i],
          id[j][i + 1],
          id[j + 1][i + 1],
          id[j][i],
          id[j + 1][i + 1],
          id[j + 1][i],
        );
    return this;
  }
  /** A sheet of cloth or paper from a function of u and v (0 to 1), seen from both sides. */
  sheet(
    f: (u: number, v: number) => V3,
    nu: number,
    nv: number,
    w: number,
    h: number,
    both = true,
  ) {
    const e = 1e-3,
      side = (q: 1 | -1) => {
        const id: number[][] = [];
        for (let j = 0; j <= nv; j++) {
          id.push([]);
          for (let i = 0; i <= nu; i++) {
            const u = i / nu,
              v = j / nv,
              p = f(u, v),
              n = unit(cross(sub(f(u + e, v), f(u - e, v)), sub(f(u, v + e), f(u, v - e))));
            id[j].push(this.vert(add(p, mul(n, q * 0.0015)), mul(n, q), u * w, v * h));
          }
        }
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; i++) {
            const a = id[j][i],
              b = id[j][i + 1],
              c = id[j + 1][i + 1],
              d = id[j + 1][i];
            if (q > 0) this.i.push(a, b, c, a, c, d);
            else this.i.push(a, c, b, a, d, c);
          }
      };
    side(1);
    if (both) side(-1);
    return this;
  }
}

/** How well a thing is known: printed or photographed, likely, or a guess. */
export const SURE = { printed: 0, photo: 0, likely: 0.5, guess: 1 } as const;

/** The things of one part of the town, joined into one mesh. */
export class Batch {
  private n = 0;
  private k = 0;
  private p = new Float32Array(3 * 2048);
  private q = new Int8Array(4 * 2048);
  private t = new Float32Array(2 * 2048);
  private c = new Uint8Array(4 * 2048);
  private m = new Uint8Array(4 * 2048);
  private f = new Uint8Array(4 * 2048);
  private i = new Uint32Array(3 * 4096);
  get triangles() {
    return this.k / 3;
  }

  private room(v: number, i: number) {
    const more = <T extends Float32Array | Int8Array | Uint8Array | Uint32Array>(
        a: T,
        need: number,
      ): T => {
        if (need <= a.length) return a;
        const b = new (a.constructor as new (n: number) => T)(Math.max(need, a.length * 2));
        b.set(a);
        return b;
      },
      n = this.n + v;
    this.p = more(this.p, n * 3);
    this.q = more(this.q, n * 4);
    this.t = more(this.t, n * 2);
    this.c = more(this.c, n * 4);
    this.m = more(this.m, n * 4);
    this.f = more(this.f, n * 4);
    this.i = more(this.i, this.k + i);
  }

  /** Copy a shape to a place. `hue` tints it, `foot` is the height of the ground it stands on (mud splashes that far), `sure` how well it is known, `own` the building it belongs to. */
  stamp(s: Shape, at: THREE.Matrix4, sure: number, hue: RGB | null = null, foot = -1e9, own = -1) {
    const v = s.p.length / 3,
      e = at.elements,
      from = this.n;
    this.room(v, s.i.length);
    const { p, q, t, c, m, f, i } = this,
      [hr, hg, hb] = hue ?? [1, 1, 1];
    for (let a = 0, w = from; a < v; a++, w++) {
      const x = s.p[a * 3],
        y = s.p[a * 3 + 1],
        z = s.p[a * 3 + 2],
        nx = s.n[a * 3],
        ny = s.n[a * 3 + 1],
        nz = s.n[a * 3 + 2],
        h = e[1] * x + e[5] * y + e[9] * z + e[13];
      p[w * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      p[w * 3 + 1] = h;
      p[w * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const X = e[0] * nx + e[4] * ny + e[8] * nz,
        Y = e[1] * nx + e[5] * ny + e[9] * nz,
        Z = e[2] * nx + e[6] * ny + e[10] * nz,
        L = 127 / (Math.hypot(X, Y, Z) || 1);
      q[w * 4] = X * L;
      q[w * 4 + 1] = Y * L;
      q[w * 4 + 2] = Z * L;
      t[w * 2] = s.t[a * 2];
      t[w * 2 + 1] = s.t[a * 2 + 1];
      c[w * 4] = Math.min(255, Math.sqrt(s.c[a * 4] * hr) * 255);
      c[w * 4 + 1] = Math.min(255, Math.sqrt(s.c[a * 4 + 1] * hg) * 255);
      c[w * 4 + 2] = Math.min(255, Math.sqrt(s.c[a * 4 + 2] * hb) * 255);
      c[w * 4 + 3] = s.c[a * 4 + 3] * 255;
      m[w * 4] = s.m[a * 4];
      m[w * 4 + 1] = Math.min(1, s.m[a * 4 + 1]) * 255;
      m[w * 4 + 2] = s.m[a * 4 + 2] * 255;
      m[w * 4 + 3] = s.m[a * 4 + 3] * 255;
      f[w * 4] = foot < -1e8 ? 0 : 220 * Math.exp(-Math.max(0, h - foot) / 0.16);
      f[w * 4 + 1] = sure * 255;
      f[w * 4 + 2] = (own + 1) >> 8;
      f[w * 4 + 3] = (own + 1) & 255;
    }
    for (let a = 0; a < s.i.length; a++) i[this.k + a] = from + s.i[a];
    this.n += v;
    this.k += s.i.length;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(),
      n = this.n,
      set = (name: string, a: Float32Array | Int8Array | Uint8Array, size: number, norm: boolean) =>
        g.setAttribute(name, new THREE.BufferAttribute(a.slice(0, n * size), size, norm));
    set("position", this.p, 3, false);
    set("normal", this.q, 4, true);
    set("uv", this.t, 2, false);
    set("aTint", this.c, 4, true);
    set("aMore", this.m, 4, true);
    set("aFoot", this.f, 4, true);
    g.setIndex(new THREE.BufferAttribute(this.i.slice(0, this.k), 1));
    if (n) g.computeBoundingSphere();
    return g;
  }
}
