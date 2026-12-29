import * as THREE from "three";

import type { XY } from "../../../data/types";
import type { SignSlot } from "../../buildings/front";
import type { Built } from "../../buildings/house";
import { rng, type Rng, type V3 } from "../../buildings/mesher";
import { inside } from "../../buildings/occupancy";
import { roofHeight } from "../../buildings/roof";
import type { About, Ctx } from "../../layer";
import { resample } from "../../paths";
import type { RGB, Shape } from "./mesh";
import { along, Wires, type Glow } from "./wire";

/** A point on the building line of a street, one for every metre of its centre line. */
export interface Kerb {
  s: number;
  x: number;
  y: number;
  /** From the road towards the houses. */ nx: number;
  ny: number;
  /** Along the centre line. */ dx: number;
  dy: number;
  /** A side street opens here, or another street runs into this one. */ mouth: boolean;
  /** A footpath without a kerb runs along the houses (before City Hall). */ path: boolean;
}
export interface Side {
  street: number;
  id: string;
  name: string;
  side: 1 | -1;
  /** Width of the footway, 0 for none, and whether it is raised behind a kerb. */ walk: number;
  raised: boolean;
  pts: Kerb[];
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;

/** Both sides of every street, measured on the plan in use. Asked again for each year, but only measured again when another plan is. */
export class Streets {
  private key = "";
  private list: Side[] = [];
  constructor(private ctx: Ctx) {}

  /** The map of the streets in short: which of them lies at a few points across each, and how far from its edge. */
  private look() {
    const { world, street } = this.ctx;
    return world.streets
      .map((s) =>
        resample(s.centre, 14)
          .map(([x, y]) =>
            [-7, -4, 0, 4, 7]
              .map((o) => {
                const [z, e] = street(x + o, y + o);
                return `${z}${e.toFixed(0)}`;
              })
              .join(),
          )
          .join(),
      )
      .join();
  }
  /** True when another map has come since the sides were measured. */
  changed() {
    return this.look() !== this.key;
  }

  *sides(year: number): Generator<void, Side[]> {
    const { streets } = this.ctx.world,
      key = this.look();
    yield;
    if (key !== this.key) {
      const list: Side[] = [];
      for (let i = 0; i < streets.length; i++) {
        list.push(this.measure(i, 1), this.measure(i, -1));
        yield;
      }
      this.key = key;
      this.list = list;
    }
    return this.list
      .filter((v) => year >= streets[v.street - 1].from && year < streets[v.street - 1].to)
      .map((v) => {
        const f = streets[v.street - 1].footway.filter(([y]) => y <= year).pop();
        return {
          ...v,
          walk: f && f[1] !== "none" ? f[2] : 0,
          raised: !!f && f[1] !== "none" && f[1] !== "earth" && f[1] !== "gravel",
        };
      });
  }

  private measure(i: number, side: 1 | -1): Side {
    const { world, street } = this.ctx,
      line = resample(world.streets[i].centre, 1),
      n = line.length,
      [bx0, by0, bx1, by1] = world.ground?.box ?? world.bounds;
    const way = line.map((_, k) => {
      const a = line[Math.max(0, k - 3)],
        b = line[Math.min(n - 1, k + 3)],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    });
    // The map holds the distance to the nearest building line, so each step may be as long as that.
    const far = line.map(([x, y], k) => {
      const nx = way[k][1] * side,
        ny = -way[k][0] * side;
      let d = 0;
      for (let j = 0; j < 60 && d < 16; j++) {
        const [z, e] = street(x + nx * d, y + ny * d);
        if (!z || e < 0.07) break;
        d += Math.max(0.08, e);
      }
      return d;
    });
    const usual = far.map((_, k) => median(far.slice(Math.max(0, k - 9), k + 10))),
      pts = line.map(([x, y], k): Kerb & { own: boolean } => {
        const [dx, dy] = way[k],
          nx = dy * side,
          ny = -dx * side,
          d = Math.min(far[k], usual[k]),
          px = x + nx * d,
          py = y + ny * d,
          [z, e] = street(px - nx, py - ny);
        // Where two streets run together the usual width ends out in the road, further than a metre from any building line a metre in.
        return {
          s: k,
          x: px,
          y: py,
          nx,
          ny,
          dx,
          dy,
          own: z === i + 1,
          path: false,
          mouth:
            Math.abs(e - 1) > 0.45 ||
            far[k] > usual[k] + 0.7 ||
            far[k] < 0.8 ||
            px < bx0 + 2 ||
            py < by0 + 2 ||
            px > bx1 - 2 ||
            py > by1 - 2,
        };
      });
    pts.forEach((k, j) => {
      if (k.own) return;
      k.path = !pts[Math.max(0, j - 7)].own && !pts[Math.min(n - 1, j + 7)].own;
      k.mouth ||= !k.path;
    });
    return {
      street: i + 1,
      id: world.streets[i].id,
      name: world.streets[i].name,
      side,
      walk: 0,
      raised: false,
      pts,
    };
  }
}

/** A street that was drawn in several pieces, as one line: `own` with the pieces that run into its start and on from its end. They overlap a little, so each is cut where the next begins. */
export function joined<T extends { x: number; y: number }>(own: T[], rest: T[][]): T[] {
  const nearest = (l: T[], p: T) =>
    l.reduce(
      (b, q, i) => {
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        return d < b.d ? { d, i } : b;
      },
      { d: 14, i: -1 },
    ).i;
  /** Whether b goes on from point i of a in about the same direction. */
  const follows = (a: T[], i: number, b: T[]) => {
    if (i < 6 || b.length < 7) return false;
    const x = a[i].x - a[i - 6].x,
      y = a[i].y - a[i - 6].y,
      u = b[6].x - b[0].x,
      v = b[6].y - b[0].y;
    return x * u + y * v > 0.5 * Math.hypot(x, y) * Math.hypot(u, v);
  };
  const left = new Set(rest);
  for (let more = true; more;) {
    more = false;
    for (const l of left) {
      const a = nearest(l, own[0]),
        b = nearest(own, l[0]);
      if (follows(l, a, own)) own = [...l.slice(0, a), ...own];
      else if (follows(own, b, l)) own = [...own.slice(0, b), ...l];
      else continue;
      left.delete(l);
      more = true;
    }
  }
  return own;
}

export type Card = Omit<About, "distance">;
/** An upright box that can be clicked: the middle of its foot, its height, half its depth, which way it runs, and half its length. */
export interface Thing {
  at: V3;
  h: number;
  r: number;
  dx: number;
  dy: number;
  half: number;
  card: Card;
}
export interface Item {
  shape: Shape;
  at: THREE.Matrix4;
  sure: number;
  hue: RGB | null;
  foot: number;
  /** Line in the state texture of the building it belongs to, -1 for none. */ own: number;
}
/** Poles and lamps are drawn from far off, small things only near by; paper and glass have their own materials. */
export type Sort = "tall" | "small" | "paper" | "glass";

/** A house wall on a street: its left end as seen from there, the way along it, the way out from it, and the side of the street it stands on. */
export interface Wall {
  b: Built;
  x: number;
  y: number;
  dx: number;
  dy: number;
  nx: number;
  ny: number;
  L: number;
  side: Side;
  /** False for the side of a corner house. */ first: boolean;
  /** Metres along the wall of every door in it. */ doors: number[];
  shops: Shopfront[];
}
/** The span of one shopfront along its wall, and the height of its window heads. `board` counts the name boards of the building; a plain one is not lettered. */
export interface Shopfront {
  s0: number;
  s1: number;
  head: number;
  board: number;
  slot: SignSlot;
}

const UP = new THREE.Vector3(0, 1, 0),
  CELL = 4,
  BLOCK = 16,
  hash = (x: number, y: number) => Math.floor(x / CELL) * 4096 + Math.floor(y / CELL);
/** A roof with the box it fits in: least x and y, greatest x and y. */
type Roof = Built["planes"][number] & { box: [number, number, number, number] };
/** The squares of 16 metres that a box touches. */
const blocks = (x0: number, y0: number, x1: number, y1: number) => {
  const out: number[] = [];
  for (let i = Math.floor(x0 / BLOCK); i <= Math.floor(x1 / BLOCK); i++)
    for (let j = Math.floor(y0 / BLOCK); j <= Math.floor(y1 / BLOCK); j++) out.push(i * 4096 + j);
  return out;
};

/** Everything that stands in or hangs over the streets in one year, before it is drawn. */
export class Plan {
  readonly items: Record<Sort, Item[]> = { tall: [], small: [], paper: [], glass: [] };
  readonly wires = new Wires();
  readonly glows: Glow[] = [];
  readonly things: Thing[] = [];
  readonly built: Built[];
  readonly walls: Wall[] = [];
  private roofs = new Map<number, Roof[]>();
  private held = new Map<number, [number, number, number][]>();
  private doors = new Map<number, XY[]>();
  /** Views in photographs of these years, where nothing may stand right before the lens, or, if the photograph shows its subject clear, before the subject. */
  private views: { x: number; y: number; ax: number; ay: number; far: number; wide: number }[];
  /** Width of the footways by street. */
  private feet = new Map<number, number>();

  constructor(
    readonly ctx: Ctx,
    readonly year: number,
    readonly sides: Side[],
    readonly winter: boolean,
    readonly weather: string,
  ) {
    this.views = ctx.world.photos
      .filter((p) => !p.alone && Math.abs(p.year - year) <= 12)
      .map((p) => {
        const a = (p.bearing * Math.PI) / 180;
        return {
          x: p.at[0],
          y: p.at[1],
          ax: Math.sin(a),
          ay: Math.cos(a),
          far: p.open ? 26 : 6,
          wide: p.open ? 0.42 : 0.55 / p.lens,
        };
      });
    this.built = ctx.built();
    for (const b of this.built)
      for (const [x, , z] of b.doors) {
        const k = hash(x, -z);
        (this.doors.get(k) ?? this.doors.set(k, []).get(k)!).push([x, -z]);
      }
    for (const b of this.built)
      for (const p of b.planes) {
        const x = p.poly.map((v) => v[0]),
          y = p.poly.map((v) => v[1]),
          box: Roof["box"] = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)],
          roof = { ...p, box };
        for (const k of blocks(...box))
          (this.roofs.get(k) ?? this.roofs.set(k, []).get(k)!).push(roof);
      }
    for (const s of sides) this.feet.set(s.street, s.walk);
    for (const b of this.built) this.front(b);
  }

  /** The street walls of a building, with what opens in them. */
  private front(b: Built) {
    for (const part of b.b.parts)
      if (part.kind === "main")
        part.front.forEach((e, i) => {
          const [x, y] = part.poly[e],
            [u, v] = part.poly[(e + 1) % part.poly.length],
            L = Math.hypot(u - x, v - y);
          if (L < 1.2) return;
          const dx = (u - x) / L,
            dy = (v - y) / L,
            nx = dy,
            ny = -dx,
            mx = (x + u) / 2,
            my = (y + v) / 2,
            [street] = this.ctx.street(mx + nx * 0.7, my + ny * 0.7);
          let side: Side | null = null,
            near = 6;
          for (const q of this.sides)
            if (q.street === street)
              for (const k of q.pts) {
                const d = Math.hypot(k.x - mx, k.y - my) + (k.nx * nx + k.ny * ny > -0.4 ? 5 : 0);
                if (d < near) {
                  near = d;
                  side = q;
                }
              }
          if (!side) return;
          const on = (p: V3, out: number) => {
            const s = (p[0] - x) * dx + (-p[2] - y) * dy;
            return s > 0 && s < L && Math.abs((p[0] - x) * nx + (-p[2] - y) * ny - out) < 0.12
              ? s
              : -1;
          };
          this.walls.push({
            b,
            x,
            y,
            dx,
            dy,
            nx,
            ny,
            L,
            side,
            first: i === 0,
            doors: b.doors.map((p) => on(p, 0.4)).filter((s) => s >= 0),
            shops: b.signs.flatMap((slot, board) => {
              const s = on(slot.at, 0.12);
              if (s < 0 || slot.h > 1) return [];
              const w = slot.w / 2 + 0.24;
              return [
                {
                  s0: Math.max(0, s - w),
                  s1: Math.min(L, s + w),
                  head: slot.at[1] - slot.h / 2 - 0.08,
                  board,
                  slot,
                },
              ];
            }),
          });
        });
  }

  floor(x: number, y: number) {
    return this.ctx.floor(x, y);
  }
  /** Height above sea level of the roof's edge over a place along a wall. */
  eave(w: Wall, s: number) {
    const planes = w.b.planes.find((p) =>
      p.poly.some(([x, y]) => Math.hypot(x - w.x, y - w.y) < 0.05),
    )?.planes;
    return planes ? roofHeight(planes, w.x + w.dx * s, w.y + w.dy * s) : -1e9;
  }
  /** The roofs that reach into a box: least x and y, greatest x and y. */
  private over(x0: number, y0: number, x1: number, y1: number) {
    return [...new Set(blocks(x0, y0, x1, y1).flatMap((k) => this.roofs.get(k) ?? []))].filter(
      ({ box }) => box[0] <= x1 && box[2] >= x0 && box[1] <= y1 && box[3] >= y0,
    );
  }
  /** Whether a point in the air is outside every house. */
  outside([x, h, z]: V3, near = this.over(x, -z, x, -z)) {
    return !near.some((p) => inside(p.poly, x, -z) && roofHeight(p.planes, x, -z) > h);
  }
  /** Whether a wire from a to b, `sag` metres lower in the middle than a straight line, goes clear of every house. */
  passes(a: V3, b: V3, sag: number): boolean {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]),
      near = this.over(
        Math.min(a[0], b[0]),
        -Math.max(a[2], b[2]),
        Math.max(a[0], b[0]),
        -Math.min(a[2], b[2]),
      );
    if (near.length)
      for (let d = 0.15; d < L - 0.15; d += 0.25)
        if (!this.outside(along(a, b, sag, d / L), near)) return false;
    return true;
  }
  /** Hang a wire, unless it would run through a house. */
  wire(a: V3, b: V3, sag: number, r: number, sure: number) {
    if (this.passes(a, b, sag)) this.wires.hang(a, b, sag, r, sure);
  }
  side(id: string, side: 1 | -1) {
    return this.sides.find((s) => s.id === id && s.side === side);
  }

  private around<T>(m: Map<number, T[]>, x: number, y: number, f: (v: T) => boolean) {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const v of m.get(hash(x + i * CELL, y + j * CELL)) ?? []) if (f(v)) return true;
    return false;
  }
  /** Room for something of radius r: no wall, nothing else of ours, no door nearer than `door` metres, and not out in the road where there is a footway to stand on. */
  free(x: number, y: number, r: number, door: number) {
    const [street, e] = this.ctx.street(x, y),
      foot = this.feet.get(street);
    if (foot && e > foot + 0.15) return false;
    if (
      this.views.some((v) => {
        const t = (x - v.x) * v.ax + (y - v.y) * v.ay;
        return t > 0 && t < v.far && Math.abs((x - v.x) * v.ay - (y - v.y) * v.ax) < t * v.wide;
      })
    )
      return false;
    if (
      this.around(this.held, x, y, ([a, b, q]) => Math.hypot(a - x, b - y) < q + r) ||
      this.around(this.doors, x, y, ([a, b]) => Math.hypot(a - x, b - y) < door)
    )
      return false;
    return (
      !this.ctx.taken(x, y, this.year) &&
      ![
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
      ].some(([a, b]) => this.ctx.taken(x + a * 0.8, y + b * 0.8, this.year))
    );
  }
  /** Keep a place, and keep the walker out of it if it is solid. */
  hold(x: number, y: number, r: number, solid = true) {
    const k = hash(x, y);
    (this.held.get(k) ?? this.held.set(k, []).get(k)!).push([x, y, r]);
    if (solid) this.solid.push([x, y, r]);
  }
  readonly solid: [number, number, number][] = [];

  /** Where something is and how it stands: facing (dx, dy), `rise` metres above the ground, following the slope by `lie` (0 upright, 1 flat on it), tipped by a few degrees in x and z. */
  pose(
    x: number,
    y: number,
    dx: number,
    dy: number,
    o: { h?: number; rise?: number; lie?: number; tip?: [number, number]; spin?: number } = {},
  ): THREE.Matrix4 {
    const h = o.h ?? this.floor(x, y) + (o.rise ?? 0),
      q = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(dx, -dy) + (o.spin ?? 0));
    if (o.tip)
      q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(o.tip[0], 0, o.tip[1])));
    if (o.lie) {
      const e = 0.35,
        n = new THREE.Vector3(
          this.floor(x - e, y) - this.floor(x + e, y),
          (2 * e) / o.lie,
          this.floor(x, y + e) - this.floor(x, y - e),
        ).normalize();
      q.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, n));
    }
    return new THREE.Matrix4().compose(new THREE.Vector3(x, h, -y), q, new THREE.Vector3(1, 1, 1));
  }

  put(
    sort: Sort,
    shape: Shape,
    at: THREE.Matrix4,
    sure: number,
    o: { hue?: RGB; foot?: number; own?: number } = {},
  ) {
    this.items[sort].push({
      shape,
      at,
      sure,
      hue: o.hue ?? null,
      foot: o.foot ?? -1e9,
      own: o.own ?? -1,
    });
  }
  /** Something small on the ground. */
  drop(
    shape: Shape,
    x: number,
    y: number,
    dx: number,
    dy: number,
    sure: number,
    o: {
      r?: number;
      lie?: number;
      tip?: [number, number];
      spin?: number;
      hue?: RGB;
      rise?: number;
      solid?: boolean;
    } = {},
  ) {
    this.put("small", shape, this.pose(x, y, dx, dy, { lie: 0.9, ...o }), sure, {
      hue: o.hue,
      foot: this.floor(x, y),
    });
    if (o.r) this.hold(x, y, o.r, o.solid !== false);
  }
  tell(
    x: number,
    y: number,
    h0: number,
    h: number,
    r: number,
    card: Card,
    [dx, dy, half]: [number, number, number] = [1, 0, r],
  ) {
    this.things.push({ at: [x, h0, -y], h, r, dx, dy, half, card });
  }

  /** The nearest place on the kerb to a mark on a plan. */
  kerb(
    x: number,
    y: number,
    reach: number,
    fits: (x: number, y: number) => boolean,
    street?: RegExp,
  ): { side: Side; k: Kerb; x: number; y: number } | null {
    let best: { side: Side; k: Kerb; x: number; y: number } | null = null,
      top = reach;
    for (const side of this.sides) {
      if (street && !street.test(side.name)) continue;
      for (const k of side.pts) {
        if (k.mouth) continue;
        const [px, py] = onKerb(side, k),
          d = Math.hypot(px - x, py - y);
        if (d < top && fits(px, py)) {
          top = d;
          best = { side, k, x: px, y: py };
        }
      }
    }
    return best;
  }

  random(name: string): Rng {
    return rng(`furniture ${name}`);
  }
}

/** Where a pole or post stands: on the edge of an earth footway, behind a kerb of stone or concrete, in a lane without either as near the wall as it will go, and beside a footpath off it. `more` metres further into the street. */
export const onKerb = (s: Side, k: Kerb, more = 0): XY => {
  const q = more + (k.path ? 0.3 : s.walk ? s.walk - (s.raised ? 0.3 : 0.1) : 0.62);
  return [k.x - k.nx * q, k.y - k.ny * q];
};
