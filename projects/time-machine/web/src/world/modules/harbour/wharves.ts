import * as THREE from "three";

import type { XY } from "../../../data/types";
import { STATIC } from "../../../engine/sun";
import type { Ctx } from "../../layer";
import { Maker, type Batch, type Kit, type RGB } from "./kit";
import { BASE } from "./land";
import { MIRRORED } from "./mirror";

/** Top of the timber decks. The quays of the insurance plans stand ten feet above low water. */
export const DECK = 1.6;
const DETAIL = 190,
  BAY = 60;

export interface Deck {
  n: string;
  f: number;
  t: number;
  near: 0 | 1;
  turn: number;
  poly: XY[];
}
interface Face {
  n: string;
  f: number;
  t: number;
  near: 0 | 1;
  kind: "crib" | "trestle" | "wall";
  line: XY[];
}
interface Plan {
  decks: Deck[];
  faces: Face[];
  nodes: Record<string, { down: number[]; up: number[] }>;
  /** Middle, direction of the bow in degrees from east, length and beam that fit, first and last year. */ berths: [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ][];
}
interface Piece {
  f: number;
  t: number;
  near: boolean;
  id: number;
  fine: number;
  plain: number;
  at: THREE.Vector3;
  r: number;
}
/** A corner of a deck triangle with its height. */
type Tri = [number, number, number, number, number, number, number, number, number];

/** Numbers in 0..1 that are always the same for the same place. */
export const dice = (seed: number) => {
  let s = Math.floor(seed * 977) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export const within = (p: XY[], x: number, y: number) => {
  let on = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, ay] = p[i],
      [bx, by] = p[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on;
  }
  return on;
};
const from = (l: XY[], x: number, y: number) => {
  let best = Infinity;
  for (let i = 0; i + 1 < l.length; i++) {
    const [ax, ay] = l[i],
      dx = l[i + 1][0] - ax,
      dy = l[i + 1][1] - ay,
      t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
};

/** Quays, finger piers and the made ground along the water, in timber until the harbour was filled in and in concrete after. */
export class Wharves {
  readonly mesh: Batch;
  readonly fill: number;
  private pieces: Piece[] = [];
  private cells = new Map<number, Tri[]>();
  private skin: THREE.BufferAttribute | null = null;
  private moved: number[] = [];
  private shown = "";
  private year = 0;

  private constructor(
    private ctx: Ctx,
    kit: Kit,
    readonly plan: Plan,
  ) {
    this.fill = ctx.heights.grid.eras?.[1]?.[0] ?? 1964;
    const groups = new Map<
        string,
        { decks: Deck[]; faces: Face[]; f: number; t: number; near: boolean }
      >(),
      key = (d: Deck | Face, [x, y]: XY) =>
        `${d.f}|${d.near}|${d.n || `${Math.floor(x / BAY)},${Math.floor(y / BAY)}`}`;
    const put = (d: Deck | Face, at: XY) => {
      const k = key(d, at);
      let g = groups.get(k);
      if (!g) groups.set(k, (g = { decks: [], faces: [], f: d.f, t: d.t, near: !!d.near }));
      return g;
    };
    for (const d of plan.decks) put(d, d.poly[0]).decks.push(d);
    // Long quay lines are cut up so that each piece can be left out when it is out of sight.
    for (const f of plan.faces)
      for (const line of f.n ? [f.line] : cut(f.line, BAY))
        put(f, line[0]).faces.push({ ...f, line });
    const shapes: THREE.BufferGeometry[] = [],
      list = [...groups.values()];
    for (const g of list)
      for (const fine of [true, false]) {
        const m = new Maker(),
          all = plan.decks.filter((d) => d.f <= g.f && d.t >= g.t && d.near === (g.near ? 1 : 0));
        for (const d of g.decks) this.deck(m, d, fine && g.near);
        for (const f of g.faces)
          for (let i = 0; i + 1 < f.line.length; i++)
            this.side(
              m,
              f,
              f.line[i],
              f.line[i + 1],
              all,
              fine && (g.near || this.close(f.line[i])),
            );
        shapes.push(m.geometry());
      }
    const [mesh, ids] = kit.batch(shapes, list.length);
    this.mesh = mesh;
    mesh.castShadow = true;
    mesh.layers.enable(STATIC);
    mesh.layers.enable(MIRRORED);
    const old = kit.scheme({
        bare: [0.8, 0.77, 0.72],
        trim: [1.25, 1.1, 0.86],
        hull: [0.3, 0.27, 0.24],
        house: [0.62, 0.62, 0.58],
        deck: [0.05, 0.05, 0.052],
        funnel: [0.55, 0.36, 0.05],
      }),
      ball = new THREE.Sphere();
    list.forEach((g, i) => {
      const id = mesh.addInstance(ids[i * 2]);
      mesh.setColorAt(id, new THREE.Vector4(old, (i * 0.377) % 1, 0, 0));
      mesh.setVisibleAt(id, false);
      mesh.getBoundingSphereAt(ids[i * 2], ball);
      this.pieces.push({
        f: g.f,
        t: g.t,
        near: g.near,
        id,
        fine: ids[i * 2],
        plain: ids[i * 2 + 1],
        at: ball.center.clone(),
        r: ball.radius,
      });
    });
  }
  static async load(ctx: Ctx, kit: Kit) {
    return new Wharves(ctx, kit, await (await fetch(`${BASE}wharves.json`)).json());
  }

  private close([x, y]: XY) {
    const [x0, y0, x1, y1] = this.ctx.world.bounds;
    return Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, y0 - y, y - y1)) < 130;
  }
  /** Height of the planking or paving at a point of the edge or behind it. */
  private top(d: Deck, x: number, y: number) {
    if (d.n) return DECK;
    const { heights } = this.ctx,
      g = heights.during(x, y, d.f < this.fill ? 1850 : 1969) + 0.03,
      edge = Math.min(
        ...this.plan.faces
          .filter((f) => !f.n && f.f === d.f && f.near === d.near)
          .map((f) => from(f.line, x, y)),
      );
    if (d.f >= this.fill) return d.near ? Math.max(DECK, g) : DECK;
    return edge < 1.2 || !d.near ? DECK : Math.max(DECK - 0.15, g);
  }

  private deck(m: Maker, d: Deck, fine: boolean) {
    const ring = d.poly.map(([x, y]) => new THREE.Vector2(x, y));
    if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
    const h = ring.map((p) => this.top(d, p.x, p.y)),
      a = (d.turn * Math.PI) / 180,
      along: RGB = [Math.cos(a), 0, -Math.sin(a)],
      stone = d.f >= this.fill;
    m.use(stone ? "concrete" : "planks");
    for (const t of THREE.ShapeUtils.triangulateShape(ring, [])) {
      const p = t.map((i): RGB => [ring[i].x, h[i], -ring[i].y]);
      m.face(p, along);
    }
    if (!fine || stone) return;
    // Rotten planks are renewed a few at a time, and the new ones stay pale for some years.
    const r = dice(ring[0].x + ring[0].y * 3),
      b = new THREE.Box2().setFromPoints(ring),
      n = Math.round(((b.max.x - b.min.x) * (b.max.y - b.min.y)) / 38);
    m.use("timber", "trim");
    for (let k = 0; k < n; k++) {
      const x = b.min.x + r() * (b.max.x - b.min.x),
        y = b.min.y + r() * (b.max.y - b.min.y),
        w = 0.2 * (1 + Math.floor(r() * 2)),
        [c, s] = [Math.cos(a), Math.sin(a)],
        on = (q: number, o: number) => within(d.poly, x + c * q - s * o, y + s * q + c * o);
      if (!on(0, 0)) continue;
      const far = 0.8 + r() * 1.2,
        reach = (q: number) => {
          let v = 0;
          while (Math.abs(v) < far && on(v + q * 0.55, w / 2) && on(v + q * 0.55, -w / 2))
            v += q * 0.25;
          return v;
        },
        u0 = reach(-1),
        u1 = reach(1);
      if (u1 - u0 < 1.4) continue;
      const z = (q: number) => (d.n ? DECK : Math.max(...h)) + 0.012 + 0.004 * q,
        p = (q: number, o: number): RGB => [x + c * q - s * o, z(r()), -(y + s * q + c * o)];
      m.shade = 0.75 + r() * 0.25;
      m.face([p(u0, -w / 2), p(u1, -w / 2), p(u1, w / 2), p(u0, w / 2)], along, {
        normal: [0, 1, 0],
      });
    }
  }

  /** One straight stretch of quay or pier side, seen from the water. */
  private side(m: Maker, f: Face, a: XY, b: XY, decks: Deck[], fine: boolean) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.3) return;
    const ux = (b[0] - a[0]) / L,
      uy = (b[1] - a[1]) / L,
      mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      back = decks.some((d) => within(d.poly, mid[0] - uy * 0.5, mid[1] + ux * 0.5)),
      q = back ? 1 : -1;
    // n points out over the water; s runs so that the water is on its right hand.
    const nx = uy * q,
      ny = -ux * q,
      r = dice(a[0] * 3 + a[1]),
      at = (s: number, out: number, up: number): RGB => [
        a[0] + ux * s + nx * out,
        up,
        -(a[1] + uy * s + ny * out),
      ],
      along: RGB = [ux, 0, -uy],
      out: RGB = [nx, 0, -ny],
      wall = (s0: number, s1: number, o: number, lo: number, hi: number) => {
        const p = [at(s0, o, lo), at(s1, o, lo), at(s1, o, hi), at(s0, o, hi)];
        if (q > 0) m.face(p, along, { normal: out });
        else m.face(p.reverse(), along, { normal: out });
      },
      low = -1.1;
    if (f.kind === "wall") {
      m.use("concrete");
      wall(0, L, 0, low, DECK);
      m.beam(at(0, -0.2, DECK + 0.1), at(L, -0.2, DECK + 0.1), 0.4, 0.2, {
        ends: false,
        under: false,
      });
      if (!fine) return;
      for (let s = 2 + r() * 2; s < L - 1; s += 4) {
        m.use("timber", "hull", 0.8);
        m.beam(at(s, 0.14, DECK - 0.1), at(s, 0.14, low), 0.3, 0.28, { up: out });
      }
      for (let s = 9; s < L - 3; s += 18) this.bollard(m, at(s, -0.95, DECK));
      return;
    }
    if (!fine) {
      m.use("crib");
      wall(0, L, 0, low, DECK);
      m.use("timber", "bare", 0.8);
      m.beam(at(0, -0.16, DECK + 0.08), at(L, -0.16, DECK + 0.08), 0.26, 0.2, { under: false });
      for (let s = 1.2; s < L; s += 4.6)
        m.pole(at(s, 0.12, low), at(s, 0.12, DECK + 0.35), 0.17, 0.16, 4, { cap: true });
      return;
    }
    // Photographs of the 1880s show close-set piles, crib work of logs and trestles thick with timber; slides of 1954 show single piles two metres apart under the piers and close-set ones along the quay.
    const late = f.f >= 1925,
      mix = (Number(f.n.match(/\d+/)?.[0] ?? 0) * 7 + 3) % 10,
      piles =
        f.kind === "trestle"
          ? "open"
          : !f.n
            ? late
              ? "close"
              : "logs"
            : late
              ? mix < 6
                ? "open"
                : mix < 9
                  ? "close"
                  : "logs"
              : mix < 5
                ? "close"
                : mix < 8
                  ? "logs"
                  : "open";
    if (piles === "open") {
      const step = late ? 1.85 : 1.2;
      m.use("timber", "bare", 0.6);
      m.beam(at(0, -0.15, DECK - 0.22), at(L, -0.15, DECK - 0.22), 0.3, 0.36);
      for (let s = 0.2, k = 0; s < L + 0.1; s += step, k++) {
        m.use("timber", "bare", 0.6 + r() * 0.4);
        m.pole(at(s + (r() - 0.5) * 0.24, 0.04, low), at(s, 0, DECK - 0.04), 0.165, 0.14, 7);
        m.use("timber", "bare", 0.45);
        m.pole(at(s + 0.3, -2.5, low), at(s + 0.3, -2.5, DECK - 0.1), 0.15, 0.14, 5);
        if (k % 2 === 0) m.beam(at(s, -0.1, DECK - 0.5), at(s, -2.8, DECK - 0.5), 0.26, 0.28);
      }
      // Logs tied along the piles keep boats and drift from going under.
      m.use("timber", "bare", 0.85);
      for (let s = r() * 3; s < L - 3; s += 7.2 + r() * 4) {
        const z = 0.32 + r() * 0.2;
        m.pole(
          at(s, 0.24, z),
          at(Math.min(L, s + 6.8), 0.24, z + (r() - 0.5) * 0.12),
          0.13,
          0.11,
          7,
          { cap: true, foot: true },
        );
      }
    } else {
      m.use("timber", "bare", 0.2);
      wall(0, L, -0.22, low, DECK - 0.05);
      if (piles === "close") {
        for (let s = 0.16; s < L; s += 0.33 + r() * 0.05) {
          m.use("timber", "bare", 0.42 + r() * 0.58);
          m.pole(
            at(s, -0.06 + r() * 0.04, low),
            at(s, -0.06, DECK - 0.03 + r() * 0.05),
            0.155,
            0.145,
            6,
            { cap: true },
          );
        }
        m.use("timber", "bare", 0.85);
        m.beam(at(0, 0.14, 1.12), at(L, 0.14, 1.12), 0.16, 0.24);
      } else
        for (let k = 0; k < 6; k++) {
          // Spruce logs laid up in courses, with the dark of the crib between them.
          const z = DECK - 0.22 - k * 0.33,
            dark = 0.86 - k * 0.07;
          let s = -r() * 5;
          while (s < L) {
            const e = s + 5 + r() * 3.6,
              s0 = Math.max(0, s),
              s1 = Math.min(L, e - 0.04),
              o = -0.11 + (r() - 0.5) * 0.05,
              rad = 0.135 + r() * 0.02;
            m.use("timber", "bare", dark * (0.8 + 0.25 * r()));
            const end = (i: number) => ((i === 0) === q > 0 ? s0 : s1),
              t = (j: number) => (j / 3) * Math.PI;
            if (s1 - s0 > 0.15)
              m.sheet(
                1,
                3,
                (i, j) => at(end(i), o + Math.sin(t(j)) * rad, z - Math.cos(t(j)) * rad),
                (i, j) => [end(i), j * 0.14 + k * 0.37],
              );
            s = e;
          }
        }
      for (let s = 0.12 + r() * 0.4, k = 0; s < L; s += 2.35 + r() * 0.6, k++) {
        const tall = k % 4 === 1 ? 0.62 + r() * 0.25 : 0.08 + r() * 0.22;
        m.use("timber", "bare", 0.95);
        m.pole(at(s, 0.13, low), at(s, 0.12, DECK + tall), 0.15 + r() * 0.02, 0.135, 7, {
          cap: true,
        });
      }
    }
    if (f.n)
      for (let s = 2.4 + r() * 3; s < L - 1.2; s += 9 + r() * 4)
        this.post(
          m,
          at(s, -0.56, DECK - 0.05),
          at(s + (r() - 0.5) * 0.14, -0.56 + (r() - 0.5) * 0.1, DECK + 0.82 + r() * 0.12),
        );
    // A stout post stands at each corner.
    m.use("timber", "bare", 0.9);
    m.pole(at(0, 0.02, low), at(0, 0.02, DECK + 0.3), 0.19, 0.17, 7, { cap: true });
    let s = 0;
    while (s < L) {
      const e = Math.min(L, s + 6 + r() * 4);
      m.use("timber", "bare", 0.95);
      if (e - s > 0.4)
        m.beam(at(s + 0.02, -0.17, DECK + 0.115), at(e - 0.02, -0.17, DECK + 0.115), 0.25, 0.23, {
          under: false,
        });
      s = e;
    }
    for (let k = 14 + r() * 12; k < L - 4; k += 30) {
      m.use("timber", "bare", 0.9);
      for (const o of [-0.21, 0.21])
        m.beam(at(k + o, 0.33, DECK + 0.25), at(k + o, 0.33, low), 0.05, 0.08, { up: out });
      for (let z = DECK + 0.02; z > low; z -= 0.3)
        m.beam(at(k - 0.21, 0.34, z), at(k + 0.21, 0.34, z), 0.035, 0.035);
    }
  }
  /** A mooring post: a foot and more of round timber, black with handling, its top still pale from the saw. */
  private post(m: Maker, a: RGB, b: RGB) {
    m.use("timber", "bare", 0.5);
    m.pole(a, b, 0.185, 0.175, 9);
    m.use("timber", "trim", 0.7);
    m.face(
      Array.from(
        { length: 9 },
        (_, k): RGB => [
          b[0] + Math.cos((k * Math.PI) / 4.5) * 0.176,
          b[1],
          b[2] - Math.sin((k * Math.PI) / 4.5) * 0.176,
        ],
      ),
      [1, 0, 0],
      { normal: [0, 1, 0] },
    );
  }
  private bollard(m: Maker, p: RGB) {
    m.use("iron", "deck");
    m.turned(
      p,
      [
        [0.24, 0],
        [0.24, 0.05],
        [0.15, 0.09],
        [0.14, 0.34],
        [0.23, 0.42],
        [0.24, 0.5],
        [0.14, 0.56],
      ],
      10,
    );
  }

  setYear(year: number) {
    const on = (d: { f: number; t: number }) => year >= d.f && year < d.t,
      state = this.pieces.map((p) => (on(p) ? 1 : 0)).join("");
    this.year = year;
    this.sink(year);
    if (state === this.shown) return false;
    this.shown = state;
    for (const p of this.pieces) this.mesh.setVisibleAt(p.id, on(p));
    this.cells.clear();
    for (const d of this.plan.decks)
      if (on(d) && d.near) {
        const ring = d.poly.map(([x, y]) => new THREE.Vector2(x, y)),
          h = ring.map((p) => this.top(d, p.x, p.y));
        for (const f of THREE.ShapeUtils.triangulateShape(ring, [])) {
          const t = f.flatMap((i) => [ring[i].x, ring[i].y, h[i]]) as Tri;
          for (
            let x = Math.floor(Math.min(t[0], t[3], t[6]) / 4);
            x <= Math.max(t[0], t[3], t[6]) / 4;
            x++
          )
            for (
              let y = Math.floor(Math.min(t[1], t[4], t[7]) / 4);
              y <= Math.max(t[1], t[4], t[7]) / 4;
              y++
            ) {
              const k = x * 4096 + y;
              if (!this.cells.has(k)) this.cells.set(k, []);
              this.cells.get(k)!.push(t);
            }
        }
      }
    return true;
  }

  /** The planks a foot would stand on, or null off the wharves. */
  floor(x: number, y: number): number | null {
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of this.cells.get(
      Math.floor(x / 4) * 4096 + Math.floor(y / 4),
    ) ?? []) {
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy),
        u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d,
        v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
      if (u >= -1e-3 && v >= -1e-3 && u + v <= 1.001) return u * az + v * bz + (1 - u - v) * cz;
    }
    return null;
  }

  /** The nearest point of the water's edge this year, and how far off it is. */
  edge(x: number, y: number): [number, number, number] {
    let best: [number, number, number] = [x, y, Infinity];
    for (const f of this.plan.faces)
      if (this.year >= f.f && this.year < f.t)
        for (let i = 0; i + 1 < f.line.length; i++) {
          const [ax, ay] = f.line[i],
            dx = f.line[i + 1][0] - ax,
            dy = f.line[i + 1][1] - ay,
            t = Math.max(
              0,
              Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)),
            ),
            d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
          if (d < best[2]) best = [ax + dx * t, ay + dy * t, d];
        }
    return best;
  }

  /** Whether any wharf, near or far, stands at a point in a year. */
  stands(x: number, y: number, year: number) {
    return this.plan.decks.some((d) => year >= d.f && year < d.t && within(d.poly, x, y));
  }

  /** The ground is a grid of two metres and slopes raggedly into the water; put its points under the decks, or up to them where the made land is wider. */
  private sink(year: number) {
    const { heights, engine } = this.ctx,
      { nx, ny, x0, y0, step } = heights.grid;
    if (!this.skin) {
      engine.scene.traverse((o) => {
        const p =
          o instanceof THREE.Mesh && !(o instanceof THREE.BatchedMesh)
            ? o.geometry.attributes.position
            : null;
        if (p instanceof THREE.BufferAttribute && p.count === nx * ny) this.skin = p;
      });
      if (!this.skin) return;
    }
    const p = this.skin,
      node = (k: number) => heights.node(k % nx, Math.floor(k / nx)),
      now =
        this.plan.nodes[
          String(
            Object.keys(this.plan.nodes)
              .map(Number)
              .filter((y) => y <= year)
              .pop() ?? 1850,
          )
        ],
      want = new Map<number, number>();
    const each = (runs: number[], h: (k: number) => number) => {
      let k = 0;
      for (let i = 0; i < runs.length; i += 2) {
        k += runs[i];
        for (let e = k + runs[i + 1]; k < e; k++) want.set(k, h(k));
      }
    };
    each(now.down, () => -4);
    each(now.up, (k) =>
      year < this.fill
        ? DECK - 0.1
        : heights.during(x0 + (k % nx) * step, y0 + Math.floor(k / nx) * step, 1969),
    );
    let change = false;
    const set = (k: number, h: number) => {
      if (Math.abs(p.getY(k) - h) > 1e-3) {
        p.setY(k, h);
        change = true;
      }
    };
    for (const k of this.moved) if (!want.has(k)) set(k, node(k));
    want.forEach((h, k) => set(k, h));
    this.moved = [...want.keys()];
    if (change) p.needsUpdate = true;
  }

  /** Fewer timbers on what is far off. */
  detail(eye: THREE.Vector3) {
    for (const p of this.pieces)
      this.mesh.setGeometryIdAt(p.id, eye.distanceTo(p.at) - p.r < DETAIL ? p.fine : p.plain);
  }
}

/** A line in pieces of about `step` metres. */
function cut(line: XY[], step: number) {
  const out: XY[][] = [];
  let run: XY[] = [line[0]],
    left = step;
  for (let i = 0; i + 1 < line.length; i++) {
    let [ax, ay] = line[i];
    const [bx, by] = line[i + 1];
    let L = Math.hypot(bx - ax, by - ay);
    while (L > left) {
      const t = left / L;
      ax += (bx - ax) * t;
      ay += (by - ay) * t;
      run.push([ax, ay]);
      out.push(run);
      run = [[ax, ay]];
      L = Math.hypot(bx - ax, by - ay);
      left = step;
    }
    run.push([bx, by]);
    left -= L;
  }
  if (run.length > 1) out.push(run);
  return out;
}
