import * as THREE from "three";

import { sendShape } from "../../../engine/upload";
import { add, cross, dot, mul, sub, unit, type V3 } from "../../buildings/mesher";
import type { Heights } from "../../ground/heights";

/** Surfaces: wood is a texture set of its own, STONE to CINDER are packed by scripts/build_yards.py, PLAIN (iron, paint, enamel, rope) has no picture. Every picture covers 2 m and darkens the ink. CAST is the concrete again, but evened out, so that the ink is the colour one sees. */
export const WOOD = 0,
  STONE = 1,
  CONCRETE = 2,
  EARTH = 3,
  GRAVEL = 4,
  ASPHALT = 5,
  CINDER = 6,
  PLAIN = 7,
  CAST = 8;
export type RGB = [number, number, number];

/** A place and three directions, to build a thing in its own coordinates. */
export interface Pose {
  o: V3;
  x: V3;
  y: V3;
  z: V3;
}
export const at = (p: Pose, x: number, y: number, z: number): V3 =>
  [0, 1, 2].map((k) => p.o[k] + p.x[k] * x + p.y[k] * y + p.z[k] * z) as V3;
/** Standing on the ground at east x, north y, height h, with its front turned `turn` radians from south; `lean` tips it, metres sideways and forwards for a metre up. */
export function stand(
  x: number,
  y: number,
  h: number,
  turn = 0,
  lean: [number, number] = [0, 0],
): Pose {
  const c = Math.cos(turn),
    s = Math.sin(turn),
    X: V3 = [c, 0, -s],
    Z: V3 = [s, 0, c],
    up = unit([X[0] * lean[0] + Z[0] * lean[1], 1, X[2] * lean[0] + Z[2] * lean[1]]),
    z = unit(cross(X, up));
  return { o: [x, h, -y], x: cross(up, z), y: up, z };
}
/** From one point to another: x runs along, y is as near up as it can be. */
export function between(a: V3, b: V3, up: V3 = [0, 1, 0]): Pose {
  const x = unit(sub(b, a)),
    z = unit(cross(x, Math.abs(dot(x, up)) > 0.99 ? [up[1], up[2], up[0]] : up));
  return { o: a, x, y: cross(z, x), z };
}

/** Height of the ground as it is drawn: two flat triangles to a square of the height grid. ctx.ground bends between the corners, which is up to a hand's breadth off. */
export const drawn =
  ({ grid, node }: Heights) =>
  (x: number, y: number) => {
    const { x0, y0, step, nx, ny } = grid,
      u = Math.max(0, Math.min(nx - 1.001, (x - x0) / step)),
      v = Math.max(0, Math.min(ny - 1.001, (y - y0) / step)),
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      p = node(i + 1, j),
      q = node(i, j + 1);
    if (a + b <= 1) {
      const o = node(i, j);
      return o + a * (p - o) + b * (q - o);
    }
    const o = node(i + 1, j + 1);
    return o + (1 - a) * (q - o) + (1 - b) * (p - o);
  };

type Numbers = Float32Array | Int8Array | Uint8Array | Uint32Array;
/** What a vertex carries: name, numbers for each, kept as fractions of the largest value or not. */
const FIELDS = [
  ["position", 3, false],
  ["normal", 4, true],
  ["uv", 2, false],
  ["aCol", 4, true],
  ["aMat", 4, true],
] as const;

/** Growing buffers of one mesh, in scene metres. */
export class Bin {
  n = 0;
  m = 0;
  pos = new Float32Array(0);
  nor = new Int8Array(0);
  uv = new Float32Array(0);
  col = new Uint8Array(0);
  mat = new Uint8Array(0);
  idx = new Uint32Array(0);
  private get lists(): Numbers[] {
    return [this.pos, this.nor, this.uv, this.col, this.mat];
  }

  tri(a: number, b: number, c: number) {
    this.idx[this.m++] = a;
    this.idx[this.m++] = b;
    this.idx[this.m++] = c;
  }
  room(verts: number, index: number) {
    const more = <T extends Numbers>(a: T, need: number): T => {
      if (need <= a.length) return a;
      const b = new (a.constructor as new (n: number) => T)(Math.max(need, a.length * 2));
      b.set(a);
      return b;
    };
    const n = this.n + verts;
    this.pos = more(this.pos, n * 3);
    this.nor = more(this.nor, n * 4);
    this.uv = more(this.uv, n * 2);
    this.col = more(this.col, n * 4);
    this.mat = more(this.mat, n * 4);
    this.idx = more(this.idx, this.m + index);
  }
  /** Add everything another bin holds. */
  join(o: Bin) {
    this.room(o.n, o.m);
    const from = this.n,
      mine = this.lists;
    o.lists.forEach((a, k) => mine[k].set(a.subarray(0, o.n * FIELDS[k][1]), from * FIELDS[k][1]));
    for (let i = 0; i < o.m; i++) this.idx[this.m + i] = o.idx[i] + from;
    this.n += o.n;
    this.m += o.m;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    this.lists.forEach((a, k) => {
      const [name, size, whole] = FIELDS[k];
      g.setAttribute(name, new THREE.BufferAttribute(a.slice(0, this.n * size), size, whole));
    });
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.m), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
  /** Let go of the numbers when they have gone where they are used. The counts stay. */
  drop() {
    this.pos = this.uv = new Float32Array(0);
    this.nor = new Int8Array(0);
    this.col = this.mat = new Uint8Array(0);
    this.idx = new Uint32Array(0);
  }
}

/** One square of the yards: its south-west corner, what is always drawn in it, and what only shows from close by. */
export interface Square {
  x: number;
  y: number;
  far: Bin;
  fine: Bin;
}

/** Everything solid, cut in squares, so that what lies behind the viewer costs nothing. Each of a few pieces of town is one draw call, and they are changed one after another when the year changes. */
export class Squares {
  readonly group = new THREE.Group();
  private near: { x: number; y: number; id: number }[][] = [];
  private seen: [number, number] = [1e9, 0];
  /** `size` is the width of a square; its small things are drawn from `reach` metres. The town is halved at `mid` both ways. */
  constructor(
    private mat: THREE.Material,
    private size: number,
    private reach: number,
    private mid: [number, number],
    private dress: (m: THREE.Mesh) => void,
  ) {}

  *fill(all: Square[]) {
    for (let k = 0; k < 4; k++) {
      const some = all.filter(
          (s) => Number(s.x > this.mid[0]) + 2 * Number(s.y > this.mid[1]) === k,
        ),
        sum = (f: (b: Bin) => number) => some.reduce((n, s) => n + f(s.far) + f(s.fine), 0),
        near: Squares["near"][number] = [];
      const mesh = new THREE.BatchedMesh(
        Math.max(1, some.length * 2),
        Math.max(
          1,
          sum((b) => b.n),
        ),
        Math.max(
          1,
          sum((b) => b.m),
        ),
        this.mat,
      );
      mesh.sortObjects = mesh.frustumCulled = mesh.matrixAutoUpdate = false;
      this.dress(mesh);
      for (const { x, y, far, fine } of some) {
        if (far.m) mesh.addInstance(mesh.addGeometry(far.geometry()));
        if (fine.m) {
          const id = mesh.addInstance(mesh.addGeometry(fine.geometry()));
          mesh.setVisibleAt(id, false);
          near.push({ x, y, id });
        }
        far.drop();
        fine.drop();
        yield;
      }
      sendShape(mesh.geometry);
      const old = this.group.children[k] as THREE.BatchedMesh | undefined;
      mesh.visible = some.length > 0;
      if (old) {
        this.group.children[k] = mesh;
        mesh.parent = this.group;
        old.parent = null;
        old.dispose();
      } else this.group.add(mesh);
      this.near[k] = near;
      this.seen = [1e9, 0];
      yield;
    }
  }
  tick(x: number, y: number) {
    if (Math.hypot(x - this.seen[0], y - this.seen[1]) < 3) return;
    this.seen = [x, y];
    const { size, reach } = this;
    this.group.children.forEach((m, k) => {
      for (const s of this.near[k])
        (m as THREE.BatchedMesh).setVisibleAt(
          s.id,
          Math.hypot(Math.max(s.x - x, x - s.x - size, 0), Math.max(s.y - y, y - s.y - size, 0)) <
            reach,
        );
    });
  }
}

/** Draws into a bin with a colour, a surface and a height the damp rises from. What only shows from close by goes into another. */
export class Pen {
  /** Colour is absolute and linear. `over` is how much of it is paint on bare wood, or rust on iron. */
  private c: RGB = [0.24, 0.22, 0.19];
  private over = 0;
  private layer = WOOD;
  private rough = 1;
  private metal = 0;
  private su = 0;
  private sv = 0;
  /** Height of the ground here: wood goes dark and green just above it. */
  foot = -1e9;
  private to: Bin;
  constructor(
    readonly bin = new Bin(),
    readonly fine = new Bin(),
  ) {
    this.to = bin;
  }
  /** Vertices so far where it draws now. */
  get n() {
    return this.to.n;
  }
  room(verts: number, index: number) {
    this.to.room(verts, index);
  }

  ink(c: RGB, layer = WOOD, over = 0, rough = 1, metal = 0) {
    this.c = c;
    this.layer = layer;
    this.over = over;
    this.rough = rough;
    this.metal = metal;
    return this;
  }
  /** Move the picture, so that no two boards look alike. */
  shift(u: number, v: number) {
    this.su = u;
    this.sv = v;
    return this;
  }

  vert(p: V3, n: V3, u: number, v: number, k = 1) {
    const b = this.to,
      i = b.n++,
      damp = this.foot < -1e8 ? 0 : Math.exp(-Math.max(0, p[1] - this.foot) / 0.22);
    b.pos[i * 3] = p[0];
    b.pos[i * 3 + 1] = p[1];
    b.pos[i * 3 + 2] = p[2];
    b.nor[i * 4] = n[0] * 127;
    b.nor[i * 4 + 1] = n[1] * 127;
    b.nor[i * 4 + 2] = n[2] * 127;
    b.uv[i * 2] = (u + this.su) / 2;
    b.uv[i * 2 + 1] = (v + this.sv) / 2;
    // Square roots, so that 8 bits are enough for dark colours.
    for (let q = 0; q < 3; q++)
      b.col[i * 4 + q] = Math.min(255, Math.sqrt(Math.max(0, this.c[q] * k)) * 255);
    b.col[i * 4 + 3] = this.over * 255;
    b.mat[i * 4] = this.rough * 255;
    b.mat[i * 4 + 1] = this.metal * 255;
    b.mat[i * 4 + 2] = damp * 255;
    b.mat[i * 4 + 3] = this.layer;
    return i;
  }
  tri(a: number, b: number, c: number) {
    this.to.tri(a, b, c);
  }
  /** Draw something that is left out from far away. */
  detail(f: () => void) {
    const was = this.to;
    this.to = this.fine;
    f();
    this.to = was;
  }

  /** Flat polygon, counter-clockwise from outside. The grain runs along `g`. */
  face(pts: V3[], g: V3, k = 1) {
    this.room(pts.length, (pts.length - 2) * 3);
    const n = unit(cross(sub(pts[1], pts[0]), sub(pts[pts.length - 1], pts[0]))),
      s = cross(n, g),
      o = pts[0],
      u = (p: V3, d: V3) => (p[0] - o[0]) * d[0] + (p[1] - o[1]) * d[1] + (p[2] - o[2]) * d[2];
    const at0 = this.vert(o, n, 0, 0, k);
    for (let i = 1; i < pts.length; i++) this.vert(pts[i], n, u(pts[i], g), u(pts[i], s), k);
    for (let i = 2; i < pts.length; i++) this.tri(at0, at0 + i - 1, at0 + i);
  }

  /** Box from corner to corner in a pose. Faces to leave out are named by axis and side: 'y0' is the bottom. */
  box(
    P: Pose,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    grain: "x" | "y" | "z" = "x",
    skip = "",
  ) {
    const p = (x: number, y: number, z: number) => at(P, x, y, z),
      g = P[grain];
    if (!skip.includes("z1"))
      this.face(
        [p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)],
        grain === "z" ? P.x : g,
      );
    if (!skip.includes("z0"))
      this.face(
        [p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0)],
        grain === "z" ? P.x : g,
      );
    if (!skip.includes("x1"))
      this.face(
        [p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1)],
        grain === "x" ? P.y : g,
      );
    if (!skip.includes("x0"))
      this.face(
        [p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0)],
        grain === "x" ? P.y : g,
      );
    if (!skip.includes("y1"))
      this.face(
        [p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0)],
        grain === "y" ? P.x : g,
      );
    if (!skip.includes("y0"))
      this.face(
        [p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)],
        grain === "y" ? P.x : g,
      );
  }
  /** Squared timber between two points, `h` deep and `w` thick. */
  beam(a: V3, b: V3, h: number, w: number, skip = "") {
    const P = between(a, b),
      L = Math.hypot(...sub(b, a));
    this.box(P, 0, L, -h / 2, h / 2, -w / 2, w / 2, "x", skip);
  }

  /** Round pole, wire or pipe. */
  rod(a: V3, b: V3, ra: number, rb = ra, n = 6, caps = true) {
    const d = sub(b, a),
      L = Math.hypot(...d),
      P = between(a, b);
    this.room((n + 1) * 2 + (caps ? n * 2 : 0), n * 12);
    const s = this.n;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2,
        r = add(mul(P.y, Math.cos(t)), mul(P.z, Math.sin(t))),
        v = t * ra;
      this.vert(add(a, mul(r, ra)), r, 0, v);
      this.vert(add(b, mul(r, rb)), r, L, v);
    }
    for (let i = 0; i < n; i++) {
      const k = s + i * 2;
      this.tri(k, k + 2, k + 1);
      this.tri(k + 1, k + 2, k + 3);
    }
    if (caps)
      for (const [c, r, q] of [
        [b, rb, 1],
        [a, ra, -1],
      ] as const) {
        if (r < 0.012) continue;
        const f = this.n;
        for (let i = 0; i < n; i++) {
          const t = (i / n) * Math.PI * 2 * q,
            e = add(mul(P.y, Math.cos(t)), mul(P.z, Math.sin(t)));
          this.vert(add(c, mul(e, r)), mul(P.x, q), Math.cos(t) * r, Math.sin(t) * r);
        }
        for (let i = 2; i < n; i++) this.tri(f, f + i - 1, f + i);
      }
  }
  /** A pipe or wire through several points. */
  bend(pts: V3[], r: number, n = 5) {
    for (let i = 0; i + 1 < pts.length; i++) this.rod(pts[i], pts[i + 1], r, r, n, false);
  }

  /** Something round, from radii and heights. With `staves` each side is a board of its own shade; `inside` turns the faces inward. */
  turn(P: Pose, line: [number, number][], n = 12, staves = false, inside = false, arc = 1) {
    this.room(line.length * n * 2, line.length * n * 6);
    const q = inside ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * Math.PI * 2 * arc,
        t1 = ((i + 1) / n) * Math.PI * 2 * arc,
        k = staves ? 0.8 + 0.4 * Math.abs((Math.sin(i * 12.9898 + this.su * 7) * 43.7) % 1) : 1;
      let run = 0,
        s = this.n;
      line.forEach(([r, y], j) => {
        const a = line[Math.max(0, j - 1)],
          b = line[Math.min(line.length - 1, j + 1)],
          dr = b[0] - a[0],
          dy = b[1] - a[1],
          L = Math.hypot(dr, dy) || 1;
        if (j) run += Math.hypot(r - line[j - 1][0], y - line[j - 1][1]);
        for (const t of [t0, t1]) {
          const c = Math.cos(t),
            z = Math.sin(t),
            nr = (dy / L) * q,
            ny = (-dr / L) * q;
          this.vert(
            at(P, c * r, y, -z * r),
            [0, 1, 2].map((e) => (P.x[e] * c - P.z[e] * z) * nr + P.y[e] * ny) as V3,
            run + i * 0.37,
            t * r,
            k,
          );
        }
      });
      for (let j = 0; j + 1 < line.length; j++, s += 2) {
        if (inside) {
          this.tri(s, s + 2, s + 1);
          this.tri(s + 1, s + 2, s + 3);
        } else {
          this.tri(s, s + 1, s + 2);
          this.tri(s + 1, s + 3, s + 2);
        }
      }
    }
  }
  /** A smooth surface through rows of points, seen from the side where rows run away and points run to the left. Edges sharper than `crease` (the cosine of the bend) stay sharp. Its picture lies flat, as on the ground. */
  skin(rows: V3[][], crease = 0.7) {
    const m = rows.length - 1,
      n = rows[0].length - 1,
      flat = Array.from({ length: m * n }, (_, k): V3 => {
        const j = Math.floor(k / n),
          i = k % n,
          [a, b, c, d] = [rows[j][i], rows[j + 1][i], rows[j + 1][i + 1], rows[j][i + 1]];
        return cross(sub(d, b), sub(c, a));
      }),
      dir = flat.map(unit);
    this.room(m * n * 4, m * n * 6);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i,
          s = this.n;
        if (Math.hypot(...flat[k]) < 1e-9) continue;
        for (const [dj, di] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]) {
          // Average the faces round this corner, leaving out those beyond a sharp edge.
          let N: V3 = [0, 0, 0];
          for (const q of [-1, 0])
            for (const p of [-1, 0]) {
              const y = j + dj + q,
                x = i + di + p;
              if (y >= 0 && y < m && x >= 0 && x < n && dot(dir[y * n + x], dir[k]) > crease)
                N = add(N, flat[y * n + x]);
            }
          const p = rows[j + dj][i + di];
          this.vert(p, unit(N), p[0], -p[2]);
        }
        this.tri(s, s + 2, s + 1);
        this.tri(s, s + 3, s + 2);
      }
  }
  /** A flat round lid or water surface. */
  disc(P: Pose, r: number, y: number, n = 12) {
    this.face(
      Array.from({ length: n }, (_, i) => {
        const t = (i / n) * Math.PI * 2;
        return at(P, Math.cos(t) * r, y, -Math.sin(t) * r);
      }),
      P.x,
    );
  }

  /** A low heap lying on the ground. `shape` gives its height at 0 (middle) to 1 (edge). */
  heap(
    x: number,
    y: number,
    r: number,
    h: number,
    ground: (x: number, y: number) => number,
    rnd: () => number,
    shape = (t: number) => (1 - t * t) ** 1.3,
    long = 1,
    turn = 0,
    rings = 5,
    n = 14,
  ) {
    const wob = Array.from({ length: n }, () => 0.78 + rnd() * 0.4),
      c = Math.cos(turn),
      s = Math.sin(turn),
      P: V3[] = [];
    this.room(1 + rings * n, rings * n * 6);
    const put = (t: number, i: number): V3 => {
      const a = (i / n) * Math.PI * 2,
        d = t * r * wob[i % n],
        u = Math.cos(a) * d * long,
        v = Math.sin(a) * d,
        X = x + u * c - v * s,
        Y = y + u * s + v * c;
      return [
        X,
        ground(X, Y) - 0.03 + h * (0.85 + 0.3 * rnd()) * shape(t) + (t < 1 ? 0.03 : 0),
        -Y,
      ];
    };
    P.push(put(0, 0));
    for (let k = 1; k <= rings; k++) for (let i = 0; i < n; i++) P.push(put(k / rings, i));
    const id = (k: number, i: number) => (k === 0 ? 0 : 1 + (k - 1) * n + (i % n)),
      N: V3[] = P.map(() => [0, 0, 0]),
      T: number[][] = [];
    for (let k = 0; k < rings; k++)
      for (let i = 0; i < n; i++) {
        if (k)
          T.push(
            [id(k, i), id(k + 1, i), id(k + 1, i + 1)],
            [id(k, i), id(k + 1, i + 1), id(k, i + 1)],
          );
        else T.push([0, id(1, i), id(1, i + 1)]);
      }
    for (const [a, b, d] of T) {
      const f = cross(sub(P[b], P[a]), sub(P[d], P[a]));
      for (const q of [a, b, d]) N[q] = add(N[q], f);
    }
    const s0 = this.n,
      fine = this.layer === CINDER ? 2.2 : 1;
    P.forEach((p, i) => this.vert(p, unit(N[i]), p[0] * fine, -p[2] * fine));
    for (const [a, b, d] of T) this.tri(s0 + a, s0 + b, s0 + d);
  }
}
