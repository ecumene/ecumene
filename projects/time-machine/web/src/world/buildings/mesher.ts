import * as THREE from "three";

import { channel, type Channel } from "../../engine/materials";

export type V3 = [number, number, number];
export type V2 = [number, number];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Surfaces a building can be made of. Each becomes one mesh per block. */
export type Skin =
  | "clapboard"
  | "clapWorn"
  | "clapBare"
  | "shingleNew"
  | "ashlar"
  | "board"
  | "shingleWall"
  | "brick"
  | "stone"
  | "concrete"
  | "render"
  | "ironclad"
  | "paint"
  | "shingle"
  | "slate"
  | "tar"
  | "metal"
  | "roofBoard"
  | "brickPaint"
  | "vinyl"
  | "asbestos"
  | "asphaltShingle"
  | "panel"
  | "brickNew"
  | "glass"
  | "iron"
  | "dark";

/** A number of its own for each window, from where it is, to choose its curtains. */
export const paneSeed = (p: ArrayLike<number>) => {
  const v = p[0] * 12.9898 + p[1] * 78.233 + p[2] * 37.719,
    f = Math.sin(v) * 43758.5453;
  return Math.round((f - Math.floor(f)) * 900) / 10;
};

/** Growing vertex buffers for one skin. */
class Bucket {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  sid: number[] = [];
  chan: number[] = [];
  grime: number[] = [];
  index: number[] = [];
  pane: number[] = [];
  seed: number[] = [];
}

/** Collects triangles by skin for one building at a time. Points are scene metres. */
export class Mesher {
  readonly buckets = new Map<Skin, Bucket>();
  sid = 0;
  /** Shift of the texture for the building being made, so neighbours do not show the same boards. Whole courses only going up. */
  shift: V2 = [0, 0];

  private bucket(s: Skin) {
    let b = this.buckets.get(s);
    if (!b) this.buckets.set(s, (b = new Bucket()));
    return b;
  }

  /** A flat polygon (counter-clockwise seen from outside), optionally with holes. Texture runs along `u` and `v` from `origin`, in metres. */
  face(
    skin: Skin,
    ch: Channel,
    pts: V3[],
    n: V3,
    origin: V3,
    u: V3,
    v: V3,
    grime: (p: V3) => number = () => 0,
    holes: V3[][] = [],
  ) {
    const b = this.bucket(skin),
      all = [pts, ...holes],
      flat = all.map((r) =>
        r.map((p) => {
          const d = sub(p, origin);
          return new THREE.Vector2(dot(d, u), dot(d, v));
        }),
      );
    const start = b.pos.length / 3,
      c = channel(ch);
    all.forEach((r, i) =>
      r.forEach((p, j) => {
        b.pos.push(...p);
        b.nor.push(...n);
        b.uv.push(flat[i][j].x + this.shift[0], flat[i][j].y + this.shift[1]);
        b.sid.push(this.sid);
        b.chan.push(c);
        b.grime.push(grime(p));
      }),
    );
    const flip = dot(cross(u, v), n) < 0;
    let tris: number[][];
    if (!holes.length && pts.length === 4)
      tris = [
        [0, 1, 2],
        [0, 2, 3],
      ];
    else if (!holes.length && pts.length === 3) tris = [[0, 1, 2]];
    else {
      tris = THREE.ShapeUtils.triangulateShape(flat[0], flat.slice(1));
      if (flip) tris = tris.map(([a, x, y]) => [a, y, x]);
    }
    for (const t of tris) b.index.push(start + t[0], start + t[1], start + t[2]);
  }

  /** Quad from four corners, counter-clockwise from outside; u runs from a to b. */
  quad(
    skin: Skin,
    ch: Channel,
    a: V3,
    b: V3,
    c: V3,
    d: V3,
    grime: number | ((p: V3) => number) = 0,
  ) {
    const u = unit(sub(b, a)),
      n = unit(cross(sub(b, a), sub(d, a))),
      v = cross(n, u);
    this.face(skin, ch, [a, b, c, d], n, a, u, v, typeof grime === "number" ? () => grime : grime);
  }

  /** A sheet of glass with cols by rows panes. `kind` is 0 for a house window, 1 for a shop's, 2 for a door's, 3 for an office's. `win` is the whole window's size and where this sheet's corners lie in it, 0 to 1. */
  glass(
    a: V3,
    b: V3,
    c: V3,
    d: V3,
    cols: number,
    rows: number,
    kind = 0,
    win?: { w: number; h: number; x0: number; y0: number; x1: number; y1: number },
    ch: Channel = "raw",
  ) {
    this.quad("glass", ch, a, b, c, d);
    const k = this.bucket("glass"),
      n = k.uv.length,
      W = win ?? {
        w: Math.hypot(...sub(b, a)),
        h: Math.hypot(...sub(d, a)),
        x0: 0,
        y0: 0,
        x1: 1,
        y1: 1,
      },
      w = W.w + 100 * kind;
    [0, 0, cols, 0, cols, rows, 0, rows].forEach((v, i) => {
      k.uv[n - 8 + i] = v;
    });
    k.pane.push(W.x0, W.y0, w, W.h, W.x1, W.y0, w, W.h, W.x1, W.y1, w, W.h, W.x0, W.y1, w, W.h);
    const seed = paneSeed(a);
    k.seed.push(seed, seed, seed, seed);
  }

  /** Box from a frame: corner o, with edges w along x, h along y, d along z of the frame. `open` lists faces to leave out: l r b t k(back) f. */
  box(
    skin: Skin,
    ch: Channel,
    f: Frame,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    open = "k",
    grime = 0,
  ) {
    const p = (i: number, j: number, k: number) => f.at(x + i * w, y + j * h, z + k * d),
      q = (a: V3, b: V3, c: V3, e: V3) => this.quad(skin, ch, a, b, c, e, grime);
    if (!open.includes("f")) q(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1));
    if (!open.includes("k")) q(p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0));
    if (!open.includes("l")) q(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0));
    if (!open.includes("r")) q(p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1));
    if (!open.includes("t")) q(p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0));
    if (!open.includes("b")) q(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1));
  }

  /** Extrude a profile (z outward, y up; listed bottom to top) along the frame's x axis, with closed ends. Used for cornices, sills and rails. */
  moulding(
    skin: Skin,
    ch: Channel,
    f: Frame,
    x0: number,
    x1: number,
    y: number,
    profile: V2[],
    grime = 0,
    ends = true,
  ) {
    for (let i = 0; i + 1 < profile.length; i++) {
      const [z0, h0] = profile[i],
        [z1, h1] = profile[i + 1];
      this.quad(
        skin,
        ch,
        f.at(x0, y + h0, z0),
        f.at(x1, y + h0, z0),
        f.at(x1, y + h1, z1),
        f.at(x0, y + h1, z1),
        grime,
      );
    }
    if (!ends) return;
    const ring = [...profile, [0, profile[profile.length - 1][1]] as V2, [0, profile[0][1]] as V2];
    const right = ring.map(([z, h]) => f.at(x1, y + h, z)),
      left = ring.map(([z, h]) => f.at(x0, y + h, z)).reverse();
    this.face(skin, ch, right, f.x, f.at(x1, y, 0), mul(f.z, -1), f.y, () => grime);
    this.face(skin, ch, left, mul(f.x, -1), f.at(x0, y, 0), f.z, f.y, () => grime);
  }

  geometry(skin: Skin, size: number): THREE.BufferGeometry {
    const b = this.buckets.get(skin)!,
      g = new THREE.BufferGeometry(),
      k = 1 / size;
    g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
    const n = new Int8Array(b.nor.length);
    for (let i = 0; i < n.length; i++) n[i] = Math.round(b.nor[i] * 127);
    g.setAttribute("normal", new THREE.BufferAttribute(n, 3, true));
    const uv = new Float32Array(b.uv.length);
    for (let i = 0; i < uv.length; i++) uv[i] = b.uv[i] * k;
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("aSid", new THREE.BufferAttribute(new Uint16Array(b.sid), 1));
    g.setAttribute("aChan", new THREE.BufferAttribute(new Uint8Array(b.chan), 1));
    const d = new Uint8Array(b.grime.length);
    for (let i = 0; i < d.length; i++) d[i] = Math.max(0, Math.min(255, b.grime[i] * 255));
    g.setAttribute("aGrime", new THREE.BufferAttribute(d, 1, true));
    if (b.pane.length) {
      g.setAttribute("aPane", new THREE.Float32BufferAttribute(b.pane, 4));
      g.setAttribute("aSeed", new THREE.Float32BufferAttribute(b.seed, 1));
    }
    g.setIndex(
      b.pos.length / 3 > 65535
        ? new THREE.Uint32BufferAttribute(b.index, 1)
        : new THREE.Uint16BufferAttribute(b.index, 1),
    );
    return g;
  }
}

/** A local set of axes: x to the right along a wall seen from outside, y up, z out of the wall. */
export class Frame {
  constructor(
    readonly o: V3,
    readonly x: V3,
    readonly y: V3,
    readonly z: V3,
  ) {}
  at(x: number, y: number, z = 0): V3 {
    const { o, x: a, y: b, z: c } = this;
    return [
      o[0] + a[0] * x + b[0] * y + c[0] * z,
      o[1] + a[1] * x + b[1] * y + c[1] * z,
      o[2] + a[2] * x + b[2] * y + c[2] * z,
    ];
  }
  matrix(x: number, y: number, z = 0, m = new THREE.Matrix4()) {
    const p = this.at(x, y, z),
      { x: a, y: b, z: c } = this;
    return m.set(
      a[0],
      b[0],
      c[0],
      p[0],
      a[1],
      b[1],
      c[1],
      p[1],
      a[2],
      b[2],
      c[2],
      p[2],
      0,
      0,
      0,
      1,
    );
  }
}

/** Small repeatable generator, so a house looks the same on every visit. */
export function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
export type Rng = () => number;
export const pick = <T>(r: Rng, list: readonly (readonly [T, number])[]): T => {
  let t = r() * list.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of list) if ((t -= w) <= 0) return v;
  return list[list.length - 1][0];
};

/** Many placed copies of small shapes, joined into one. */
export class Copies {
  private p: number[] = [];
  private n: number[] = [];
  private uv: number[] = [];
  private s: number[] = [];
  private c: number[] = [];
  private g: number[] = [];
  private pane: number[] = [];
  private seed: number[] = [];
  private i: number[] = [];
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, sid: number, seed: number) {
    const a = geo.attributes,
      start = this.p.length / 3,
      v = new THREE.Vector3(),
      turn = new THREE.Matrix3().getNormalMatrix(m),
      sx = Math.hypot(m.elements[0], m.elements[1], m.elements[2]),
      sy = Math.hypot(m.elements[4], m.elements[5], m.elements[6]);
    for (let i = 0; i < a.position.count; i++) {
      v.fromBufferAttribute(a.position, i).applyMatrix4(m);
      this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(a.normal, i).applyMatrix3(turn).normalize();
      this.n.push(v.x * 127, v.y * 127, v.z * 127);
      this.uv.push(a.uv.getX(i), a.uv.getY(i));
      this.s.push(sid);
      this.c.push(a.aChan.getX(i));
      this.g.push(a.aGrime.getX(i) * 255);
      if (a.aPane) {
        const w = a.aPane.getZ(i),
          kind = Math.floor(w / 100 + 0.001) * 100;
        this.pane.push(
          a.aPane.getX(i),
          a.aPane.getY(i),
          kind + (w - kind) * sx,
          a.aPane.getW(i) * sy,
        );
        this.seed.push(seed);
      }
    }
    const x = geo.index!;
    for (let k = 0; k < x.count; k++) this.i.push(start + x.getX(k));
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(this.n), 3, true));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("aSid", new THREE.BufferAttribute(new Uint16Array(this.s), 1));
    g.setAttribute("aChan", new THREE.BufferAttribute(new Uint8Array(this.c), 1));
    g.setAttribute("aGrime", new THREE.BufferAttribute(new Uint8Array(this.g), 1, true));
    if (this.pane.length) {
      g.setAttribute("aPane", new THREE.Float32BufferAttribute(this.pane, 4));
      g.setAttribute("aSeed", new THREE.Float32BufferAttribute(this.seed, 1));
    }
    g.setIndex(this.i);
    return g;
  }
}
