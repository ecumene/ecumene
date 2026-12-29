import type { Part, XY } from "../../../data/types";
import type { Built } from "../../buildings/house";
import { cross, rng, unit, type Rng, type V3 } from "../../buildings/mesher";
import { roofHeight } from "../../buildings/roof";
import type { Home } from "./animals";
import type { Beast } from "./beasts";
import type { Card, Kind } from "./cards";
import type { Bar } from "./fences";
import {
  at,
  CINDER,
  CONCRETE,
  EARTH,
  stand,
  STONE,
  WOOD,
  type Pen,
  type Pose,
  type RGB,
} from "./mesh";
import type { Plot, Wall } from "./plot";
import * as T from "./things";
import { droop } from "./washing";

/** Something that can be clicked, and walked into when it is solid: round, `r` metres wide each way, from height `low` up. What lies flat may have an outline instead, and some have a card of their own. */
export interface Thing {
  kind: Kind;
  x: number;
  y: number;
  r: number;
  low: number;
  tall: number;
  solid: boolean;
  poly?: XY[];
  card?: Card;
}
/** A clothes line between two points in the scene, pushed up by a pole at `prop` of the way (0 for none). `used` when washing hangs on it. */
export interface Rope {
  a: V3;
  b: V3;
  prop: number;
  used: boolean;
  seed: string;
}
/** What the ground is like in a spot: trodden earth, ashes, gravel. */
export interface Mark {
  x: number;
  y: number;
  r: number;
  what: "earth" | "ash" | "gravel";
  k: number;
}
/** A dug bed: middle, direction of the rows, length and width. */
export interface Bed {
  x: number;
  y: number;
  d: XY;
  w: number;
  deep: number;
  seed: string;
}
export interface Work {
  year: number;
  block: string;
  kind: string;
  x: number;
  y: number;
}

/** How likely a house is to have a thing in its yard, from year to year. All of it is judgement; the cards say so. */
const WHEN: Partial<Record<Kind, [number, number][]>> = {
  water: [
    [1850, 0.62],
    [1890, 0.55],
    [1914, 0.4],
    [1935, 0.28],
    [1950, 0.14],
    [1966, 0.03],
    [1975, 0],
  ],
  slops: [
    [1850, 0.42],
    [1900, 0.32],
    [1925, 0.2],
    [1945, 0.1],
    [1958, 0],
  ],
  privy: [
    [1850, 0.36],
    [1890, 0.32],
    [1914, 0.24],
    [1935, 0.12],
    [1955, 0.04],
    [1966, 0],
  ],
  wood: [
    [1850, 0.55],
    [1900, 0.42],
    [1935, 0.34],
    [1950, 0.24],
    [1966, 0.08],
    [1980, 0.12],
    [2000, 0.08],
  ],
  tub: [
    [1850, 0.42],
    [1900, 0.42],
    [1935, 0.34],
    [1950, 0.16],
    [1960, 0],
  ],
  bucket: [
    [1850, 0.6],
    [1914, 0.5],
    [1950, 0.3],
    [1966, 0.06],
    [1980, 0],
  ],
  ash: [
    [1850, 0.12],
    [1900, 0.2],
    [1945, 0.18],
    [1960, 0.06],
    [1970, 0],
  ],
  line: [
    [1850, 0.42],
    [1900, 0.5],
    [1966, 0.55],
    [1985, 0.4],
    [2000, 0.3],
  ],
  coop: [
    [1850, 0.2],
    [1914, 0.16],
    [1945, 0.14],
    [1958, 0.03],
    [1966, 0],
  ],
  garden: [
    [1850, 0.34],
    [1890, 0.18],
    [1914, 0.12],
    [1945, 0.12],
    [1966, 0.08],
    [1980, 0.14],
    [2000, 0.18],
  ],
  box: [
    [1850, 0.2],
    [1914, 0.3],
    [1950, 0.24],
    [1966, 0.1],
    [2000, 0.05],
  ],
  ladder: [
    [1850, 0.1],
    [1914, 0.18],
    [1940, 0.32],
    [1964, 0.34],
    [1975, 0.05],
    [1985, 0],
  ],
  oil: [
    [1948, 0],
    [1955, 0.1],
    [1966, 0.42],
    [1985, 0.5],
    [2000, 0.4],
  ],
  drum: [
    [1938, 0],
    [1950, 0.16],
    [1966, 0.12],
    [1985, 0.02],
  ],
  aerial: [
    [1954, 0],
    [1957, 0.25],
    [1962, 0.62],
    [1975, 0.6],
    [1985, 0.4],
    [1995, 0.1],
    [2000, 0.03],
  ],
  dryer: [
    [1960, 0],
    [1970, 0.08],
    [1990, 0.16],
    [2000, 0.12],
  ],
  pail: [
    [1850, 0.2],
    [1890, 0.26],
    [1935, 0.22],
    [1950, 0.15],
    [1960, 0],
  ],
};
const chance = (kind: Kind, year: number) => {
  const c = WHEN[kind] ?? [];
  if (!c.length) return 0;
  if (year <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++)
    if (year < c[i][0]) {
      const [a, p] = c[i - 1],
        [b, q] = c[i];
      return p + ((q - p) * (year - a)) / (b - a);
    }
  return c[c.length - 1][1];
};
const LIVED = new Set(["D", "S+D", "S"]);

/** Puts things in the yards: against walls, along fences, out in the open, each where it fits and leaves a way past. */
export class Props {
  readonly things: Thing[] = [];
  readonly ropes: Rope[] = [];
  readonly marks: Mark[] = [];
  readonly beds: Bed[] = [];
  /** Where people come out into the yard. */
  readonly starts: XY[] = [];
  readonly homes: Home[] = [];
  /** Flat tops a cat might sit on, and yards with room for a beast. */
  private perches: V3[] = [];
  private yards: { p: XY; near: XY; out: number; seed: string }[] = [];

  constructor(
    private plot: Plot,
    private ground: (x: number, y: number) => number,
    private pen: (x: number, y: number) => Pen,
    private year: number,
  ) {}

  add(kind: Kind, x: number, y: number, r: number, low: number, tall: number, solid = true) {
    this.things.push({ kind, x, y, r, low, tall, solid });
    if (solid) this.plot.stamp([x, y], r);
  }

  /** Upright on the ground, or level on a few stones where it slopes. */
  private level(
    p: XY,
    turn: number,
    w: number,
    deep: number,
    pen: Pen,
    r: Rng,
    base: "stones" | "none" = "stones",
  ): Pose {
    const c = Math.cos(turn),
      s = Math.sin(turn),
      h = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
        [0, 0],
      ].map(([u, v]) =>
        this.ground(p[0] + (u * c * w + v * s * deep) / 2, p[1] + (u * s * w - v * c * deep) / 2),
      ),
      lo = Math.min(...h),
      hi = Math.max(...h),
      P = stand(p[0], p[1], hi + 0.005, turn);
    if (base === "stones" && hi - lo > 0.045) {
      pen.foot = lo;
      for (const q of [-1, 1])
        for (const z of [-1, 1]) {
          const x = P.o[0] + ((q * c * w + z * s * deep) / 2) * 0.72,
            y = -P.o[2] + ((q * s * w - z * c * deep) / 2) * 0.72,
            R = 0.11 + (hi - lo) * 0.3;
          if (hi - this.ground(x, y) > 0.03) T.rock(pen, x, y, hi - R * 0.55, R, r);
        }
    }
    return P;
  }
  /** Standing the way the ground slopes. */
  private tipped(p: XY, turn: number, more: [number, number] = [0, 0]): Pose {
    const e = 0.25,
      gx = (this.ground(p[0] + e, p[1]) - this.ground(p[0] - e, p[1])) / (2 * e),
      gy = (this.ground(p[0], p[1] + e) - this.ground(p[0], p[1] - e)) / (2 * e),
      c = Math.cos(turn),
      s = Math.sin(turn);
    return stand(p[0], p[1], this.ground(p[0], p[1]) - 0.004, turn, [
      -(gx * c + gy * s) + more[0],
      -(gx * s - gy * c) + more[1],
    ]);
  }

  /** Difference between the highest and lowest ground under a rectangle. */
  private fall(p: XY, d: XY, wide: number, deep: number) {
    const h = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) =>
      this.ground(
        p[0] + (u * d[0] * wide - v * d[1] * deep) / 2,
        p[1] + (u * d[1] * wide + v * d[0] * deep) / 2,
      ),
    );
    return Math.max(...h) - Math.min(...h);
  }
  /** How far one can walk straight out from a point. */
  private clearTo(p: XY, n: XY, most: number, from = 0.2) {
    for (let d = from; d < most; d += 0.2) {
      const x = p[0] + n[0] * d,
        y = p[1] + n[1] * d;
      if (!this.plot.pass(x, y)) return d;
    }
    return most;
  }

  /** A place against a wall for something so wide and deep, leaving room to pass. */
  private along(
    w: Wall,
    wide: number,
    deep: number,
    r: Rng,
    where: "corner" | "any" = "any",
    gap = 0.05,
  ): { p: XY; s: number; turn: number } | null {
    const turn = Math.atan2(w.d[1], w.d[0]),
      half = wide / 2,
      tries =
        where === "corner"
          ? r() < 0.5
            ? [half + 0.1, w.L - half - 0.1]
            : [w.L - half - 0.1, half + 0.1]
          : Array.from({ length: 9 }, () => half + 0.12 + r() * Math.max(0, w.L - wide - 0.24));
    for (const s of tries) {
      if (s - half < 0.05 || s + half > w.L - 0.05) continue;
      const q = (d: number): XY => [
          w.a[0] + w.d[0] * s + w.n[0] * d,
          w.a[1] + w.d[1] * s + w.n[1] * d,
        ],
        p = q(gap + deep / 2);
      if (!this.plot.freeBox(q(gap + deep / 2 + 0.12), w.d, wide, Math.max(0.1, deep - 0.12)))
        continue;
      if (
        [-0.45, 0, 0.45].some(
          (k) =>
            this.clearTo(
              [p[0] + w.d[0] * wide * k, p[1] + w.d[1] * wide * k],
              w.n,
              deep / 2 + 0.95,
              deep / 2 + 0.1,
            ) <
            deep / 2 + 0.85,
        )
      )
        continue;
      return { p, s, turn };
    }
    return null;
  }
  /** Somewhere in the open for a rectangle, found by trying about a point. */
  private about(
    c: XY,
    reach: number,
    d: XY,
    wide: number,
    deep: number,
    r: Rng,
    tries = 14,
  ): XY | null {
    for (let i = 0; i < tries; i++) {
      const a = r() * Math.PI * 2,
        k = Math.sqrt(r()) * reach,
        p: XY = [c[0] + Math.cos(a) * k, c[1] + Math.sin(a) * k];
      if (this.plot.freeBox(p, d, wide, deep)) return p;
    }
    return null;
  }

  *lay(works: Work[], bars: Bar[]) {
    for (const [x, y] of this.plot.doors) if (this.plot.open(x, y)) this.starts.push([x, y]);
    const { plot, year } = this,
      homes = Map.groupBy(plot.walls, (w) => w.built);
    for (const [built, walls] of homes) {
      this.house(built, walls);
      yield;
    }
    for (const w of works) this.work(w, homes);
    yield;
    for (const b of plot.built) if (year < 1945) this.stable(b, homes.get(b) ?? []);
    yield;
    this.doors();
    this.beasts();
    yield* this.bank(bars);
  }

  /** A goat or two on the open ground in the early years, a few dogs and cats. */
  private beasts() {
    const { year, plot } = this,
      all = this.yards
        .map((y) => ({ ...y, r: rng(`${y.seed}beast`) }))
        .map((y) => ({ ...y, k: y.r() }))
        .sort((a, b) => a.k - b.k),
      some = (
        beast: Beast,
        n: number,
        reach: number,
        ok: (y: (typeof all)[number]) => XY | null,
      ) => {
        for (const y of all) {
          if (n <= 0) break;
          const p = ok(y);
          if (
            p &&
            !this.homes.some((h) => Math.hypot(h.x - p[0], h.y - p[1]) < 14 && h.beast === beast)
          ) {
            this.homes.push({ beast, x: p[0], y: p[1], reach, seed: `${y.seed}${beast}` });
            n--;
          }
        }
      };
    some("goat", year < 1890 ? 4 : year < 1920 ? 2 : year < 1936 ? 1 : 0, 2.6, (y) =>
      y.out > 5.5 && plot.free(y.p, 0.8) ? y.p : null,
    );
    some("dog", year < 1966 ? 4 : 2, 2.2, (y) => (plot.free(y.near, 0.4) ? y.near : null));
    let cats = year < 1966 ? 5 : 2;
    for (const [x, h, z] of this.perches.sort((a, b) => ((a[0] * 7.3) % 1) - ((b[0] * 7.3) % 1)))
      if (
        cats > 0 &&
        !this.homes.some((o) => o.beast === "cat" && Math.hypot(o.x - x, o.y + z) < 25)
      ) {
        this.homes.push({
          beast: "cat",
          x,
          y: -z,
          reach: 0,
          up: h,
          turn: x * 9,
          seed: `cat${x.toFixed(1)}`,
        });
        cats--;
      }
  }

  private house(built: Built, walls: Wall[]) {
    const { year, ground } = this,
      main = built.b.parts.find((p) => p.kind === "main") ?? built.b.parts[0],
      id = built.b.place;
    const roll = (kind: Kind) => {
      const r = rng(`${id}${kind}`);
      return r() < chance(kind, year) ? r : null;
    };
    if (roll("aerial") && built.smoke.length && main.storeys < 4) {
      const r = rng(`${id}mast`),
        c = built.smoke[Math.floor(r() * built.smoke.length)],
        a = r() * 6.28,
        foot: V3 = [c[0] + Math.cos(a) * 0.34, c[1] - 0.7, c[2] + Math.sin(a) * 0.34];
      T.aerial(this.pen(foot[0], -foot[2]), foot, r, 2.3 + r() * 1.4);
      this.things.push({
        kind: "aerial",
        x: foot[0],
        y: -foot[2],
        r: 0.7,
        low: foot[1] + 1.2,
        tall: 2.6,
        solid: false,
      });
    }
    if (!LIVED.has(main.use)) {
      this.trade(built, walls);
      return;
    }
    // The yard is where the walls have most ground before them.
    const yard = walls
      .filter((w) => w.kind !== "out" && w.L > 1.4)
      .map((w) => ({
        w,
        out: this.clearTo([w.a[0] + (w.d[0] * w.L) / 2, w.a[1] + (w.d[1] * w.L) / 2], w.n, 14),
      }))
      .filter((v) => v.out > 1.3)
      .sort((a, b) => Math.min(6, b.out) * b.w.L - Math.min(6, a.out) * a.w.L);
    if (!yard.length) return;
    const [{ w, out }] = yard,
      any = (r: Rng) => yard[Math.floor(r() ** 1.6 * yard.length)].w,
      mid = (d: number, s = w.L / 2): XY => [
        w.a[0] + w.d[0] * s + w.n[0] * d,
        w.a[1] + w.d[1] * s + w.n[1] * d,
      ];
    this.starts.push(mid(0.9));
    this.yards.push({ p: mid(Math.min(out * 0.6, 5)), near: mid(1.3), out, seed: w.seed });
    let r = roll("oil");
    if (r)
      this.against(
        "oil",
        any(r),
        1.6,
        0.8,
        r,
        "any",
        (pen, P, q) => T.oilTank(pen, P, q),
        0.8,
        1.6,
        0.12,
      );
    r = roll("wood");
    if (r) this.wood(any(r), r);
    r = roll("water");
    if (r) {
      const h = 0.8 + r() * 0.12;
      this.against(
        "water",
        any(r),
        0.66,
        0.62,
        r,
        "corner",
        (pen, P, q) => T.barrel(pen, P, q, "water", h, 0.27 + q() * 0.035),
        0.32,
        h,
      );
    }
    r = roll("slops");
    if (r)
      this.against(
        "slops",
        any(r),
        0.62,
        0.6,
        r,
        "any",
        (pen, P, q) => T.barrel(pen, P, q, q() < 0.75 ? "slops" : "ashes", 0.76, 0.265),
        0.3,
        0.8,
      );
    r = roll("tub");
    if (r) this.wash(any(r), r);
    r = roll("box");
    if (r) this.boxes(any(r), r);
    r = roll("bucket");
    if (r)
      for (let i = 0, n = 1 + Math.floor(r() * 2.4); i < n; i++)
        this.pail("bucket", any(r), r, year > 1890 && r() < (year > 1925 ? 0.8 : 0.45), false);
    r = roll("ladder");
    if (r)
      this.ladder(
        built,
        yard.map((v) => v.w),
        r,
      );
    r = roll("drum");
    if (r)
      this.against("drum", any(r), 0.62, 0.6, r, "any", (pen, P, q) => T.drum(pen, P, q), 0.3, 0.9);
    r = roll("privy");
    if (r && out > 3.6) this.privy(w, out, r);
    r = roll("coop");
    if (r && out > 3) this.coop(w, out, r);
    r = roll("garden");
    if (r && out > 4.4) this.garden(w, out, r);
    r = roll("line");
    if (r) for (const v of yard.slice(0, 2)) if (v.out > 4 && this.rope(v.w, r)) break;
    r = roll("dryer");
    if (r && out > 5) {
      const p = this.about(mid(Math.min(out - 2, 4)), 1.5, w.d, 2.6, 2.6, r);
      if (p) this.dryer(p, r);
    }
    r = roll("ash");
    if (r) {
      const p = this.about(mid(Math.min(out * 0.7, 3 + r() * 3)), 2.4, w.d, 1.5, 1.5, r);
      if (p) {
        const R = 0.45 + r() * 0.35,
          h = 0.1 + r() * 0.16,
          pen = this.pen(...p);
        pen.foot = -1e9;
        pen.ink([1, 1, 1], CINDER).heap(p[0], p[1], R, h, ground, r);
        this.add("ash", p[0], p[1], R * 0.75, ground(...p), h, false);
        this.plot.stamp(p, R * 0.8);
        this.marks.push({ x: p[0], y: p[1], r: R * 1.8, what: "ash", k: 1 });
      }
    }
  }

  /** Something level against a wall. */
  private against(
    kind: Kind,
    w: Wall,
    wide: number,
    deep: number,
    r: Rng,
    where: "corner" | "any",
    make: (pen: Pen, P: Pose, r: Rng) => void,
    R: number,
    tall: number,
    gap = 0.05,
    base: "stones" | "none" = "stones",
  ) {
    const spot = this.along(w, wide, deep, r, where, gap);
    if (!spot) return null;
    const pen = this.pen(...spot.p),
      P = this.level(spot.p, spot.turn, wide * 0.8, deep * 0.8, pen, r, base);
    make(pen, P, r);
    this.add(kind, spot.p[0], spot.p[1], R, P.o[1], tall);
    this.plot.stampBox(spot.p, w.d, wide, deep);
    return { ...spot, P, pen };
  }

  private wood(w: Wall, r: Rng) {
    const { ground } = this;
    for (const L of [1.7 + r() * 1.1, 1.3]) {
      const spot = this.along(w, L, 0.5, r);
      if (!spot) continue;
      const H = 0.75 + r() * 0.5,
        a: XY = [
          w.a[0] + w.d[0] * (spot.s - L / 2) + w.n[0] * 0.08,
          w.a[1] + w.d[1] * (spot.s - L / 2) + w.n[1] * 0.08,
        ],
        ha = ground(...a),
        hb = ground(a[0] + w.d[0] * L, a[1] + w.d[1] * L),
        pen = this.pen(...spot.p),
        P = stand(a[0], a[1], ha, spot.turn);
      // The pile follows the ground: its rows slope with it, its ends stand upright.
      T.woodpile(pen, { ...P, x: [P.x[0], (hb - ha) / L, P.x[2]] }, r, L, H);
      for (const k of [-0.33, 0, 0.33])
        this.things.push({
          kind: "wood",
          x: spot.p[0] + w.d[0] * L * k,
          y: spot.p[1] + w.d[1] * L * k,
          r: Math.max(0.3, L / 6),
          low: ground(...spot.p),
          tall: H,
          solid: true,
        });
      this.plot.stampBox(spot.p, w.d, L, 0.5);
      const c = this.about(
        [spot.p[0] + w.n[0] * 1.5, spot.p[1] + w.n[1] * 1.5],
        0.7,
        w.d,
        0.9,
        0.9,
        r,
      );
      if (c) {
        T.choppingBlock(this.pen(...c), stand(c[0], c[1], ground(...c), r() * 6), r);
        this.add("block", c[0], c[1], 0.24, ground(...c), 0.95);
      }
      return;
    }
  }

  private wash(w: Wall, r: Rng) {
    const zinc = this.year > 1900 && r() < (this.year > 1925 ? 0.75 : 0.4),
      bench = r() < 0.6;
    this.against(
      "tub",
      w,
      bench ? 1.0 : 0.72,
      0.72,
      r,
      "any",
      (pen, P, q) => {
        if (bench) {
          pen.foot = P.o[1];
          pen.ink(T.GREY).shift(q(), q()).box(P, -0.48, 0.48, 0.4, 0.435, -0.2, 0.2, "x");
          for (const x of [-0.4, 0.4])
            pen.box(P, x - 0.015, x + 0.015, -0.1, 0.4, -0.17, 0.17, "y", "y0y1");
        }
        T.tub(pen, { ...P, o: at(P, 0, bench ? 0.435 : 0, 0) }, q, zinc, q() < 0.6);
      },
      0.4,
      bench ? 0.8 : 0.5,
    );
    this.pail("bucket", w, r, zinc, false);
  }

  private pail(kind: Kind, w: Wall, r: Rng, zinc: boolean, lid: boolean) {
    const spot = this.along(w, 0.34, 0.34, r);
    if (!spot) return;
    const P = this.tipped(spot.p, r() * 6);
    T.bucket(this.pen(...spot.p), P, r, zinc, lid);
    this.add(kind, spot.p[0], spot.p[1], 0.17, P.o[1], 0.34, false);
    this.plot.stamp(spot.p, 0.17);
  }

  private boxes(w: Wall, r: Rng) {
    const wide = 0.5 + r() * 0.3,
      h = 0.34 + r() * 0.2;
    this.against(
      "box",
      w,
      wide + 0.12,
      0.55,
      r,
      "any",
      (pen, P, q) => {
        T.crate(pen, P, q, wide, h, 0.42);
        if (q() > 0.45) this.perches.push(at(P, 0, h - 0.02, 0));
        else {
          const t = stand(
            P.o[0],
            -P.o[2],
            P.o[1] + h,
            Math.atan2(-P.x[2], P.x[0]) + (q() - 0.5) * 0.5,
          );
          T.crate(pen, t, q, wide * 0.8, h * 0.8, 0.34);
        }
      },
      0.34,
      h * 1.6,
    );
  }

  /** Only where a photograph would show one: on a low back wall, clear of the windows as far as it can be. */
  private ladder(built: Built, walls: Wall[], r: Rng) {
    const w = walls.find((v) => v.kind !== "out" && v.L > 1.6);
    if (!w) return;
    const spot = this.along(w, 0.55, 1.0, r, r() < 0.7 ? "corner" : "any");
    if (!spot) return;
    const top: XY = [w.a[0] + w.d[0] * spot.s, w.a[1] + w.d[1] * spot.s],
      part = built.b.parts.find((p) => p.poly.includes(w.a)) as Part,
      planes = built.planes.find((p) => p.poly === part.poly)?.planes;
    if (!planes) return;
    const eave = roofHeight(planes, top[0] - w.n[0] * 0.05, top[1] - w.n[1] * 0.05),
      run = Math.min(1.15, (eave - this.ground(...top)) * 0.2),
      foot: XY = [top[0] + w.n[0] * (0.26 + run), top[1] + w.n[1] * (0.26 + run)],
      low = this.ground(...foot);
    if (eave - low > 9 || eave - low < 2 || !this.plot.free(foot, 0.2)) return;
    T.ladder(
      this.pen(...foot),
      [foot[0], low, -foot[1]],
      [top[0] + w.n[0] * 0.27, eave + 0.05, -top[1] - w.n[1] * 0.27],
      r,
    );
    this.add("ladder", (foot[0] + top[0]) / 2, (foot[1] + top[1]) / 2, 0.32, low, eave - low);
    this.plot.stamp(foot, 0.35);
  }

  /** At the far end of the yard, its door towards the house. */
  private privy(w: Wall, out: number, r: Rng) {
    const turn = Math.atan2(-w.d[1], -w.d[0]);
    for (let i = 0; i < 12; i++) {
      const s = w.L * r() * 1.3 - w.L * 0.15,
        far = this.clearTo([w.a[0] + w.d[0] * s, w.a[1] + w.d[1] * s], w.n, 14);
      if (far < 3.2) continue;
      const d = Math.min(far, out + 2) - 0.85,
        p: XY = [w.a[0] + w.d[0] * s + w.n[0] * d, w.a[1] + w.d[1] * s + w.n[1] * d];
      if (
        !this.plot.freeBox(p, w.d, 1.35, 1.4) ||
        this.plot.toWall(...p) < 1.1 ||
        this.fall(p, w.d, 1.1, 1.2) > 0.42
      )
        continue;
      const pen = this.pen(...p),
        P = this.level(p, turn, 1.1, 1.15, pen, r, "none"),
        painted = r() < 0.3;
      T.privy(
        pen,
        P,
        r,
        painted ? [0.13, 0.036, 0.026] : r() < 0.6 ? T.GREY : T.DARK,
        painted ? 0.72 : 0,
      );
      this.add("privy", p[0], p[1], 0.72, P.o[1], 2.2);
      this.plot.stampBox(p, w.d, 1.3, 1.35);
      this.marks.push({
        ...xy([p[0] - w.n[0] * 1.2, p[1] - w.n[1] * 1.2]),
        r: 1.3,
        what: "earth",
        k: 1,
      });
      return;
    }
  }
  private coop(w: Wall, out: number, r: Rng) {
    for (let i = 0; i < 12; i++) {
      const s = w.L * r(),
        far = this.clearTo([w.a[0] + w.d[0] * s, w.a[1] + w.d[1] * s], w.n, 14);
      if (far < 3) continue;
      const d = Math.min(far, out + 2) - 1.35,
        c: XY = [w.a[0] + w.d[0] * s + w.n[0] * d, w.a[1] + w.d[1] * s + w.n[1] * d];
      if (!this.plot.freeBox(c, w.d, 1.4, 2.4) || this.fall(c, w.d, 1.3, 2.2) > 0.5) continue;
      // The run lies towards the house, the box behind it.
      const { ground } = this,
        pen = this.pen(...c),
        box: XY = [c[0] + w.n[0] * 0.4, c[1] + w.n[1] * 0.4],
        low = ground(...box),
        P = stand(box[0], box[1], low, Math.atan2(-w.d[1], -w.d[0])),
        slope = (d: XY) => ground(box[0] + d[0], box[1] + d[1]) - low;
      T.coop(pen, P, r, r() < 0.5 ? T.GREY : T.DARK, [
        slope([-w.d[0], -w.d[1]]),
        slope([-w.n[0], -w.n[1]]),
      ]);
      this.add("coop", c[0], c[1], 0.9, P.o[1], 1);
      this.plot.stampBox(c, w.d, 1.4, 2.4);
      for (let i = 0, n = 3 + Math.floor(r() * 4); i < n; i++) {
        const a = r() * 6.28,
          h: XY = [
            c[0] - w.n[0] * 1.6 + Math.cos(a) * 0.8,
            c[1] - w.n[1] * 1.6 + Math.sin(a) * 0.8,
          ];
        if (this.plot.pass(...h))
          this.homes.push({ beast: "hen", x: h[0], y: h[1], reach: 2, seed: `${w.seed}hen${i}` });
      }
      this.marks.push({ x: c[0], y: c[1], r: 2.2, what: "earth", k: 1 });
      return;
    }
  }
  private garden(w: Wall, out: number, r: Rng) {
    for (const [wide, deep] of [
      [5, 4],
      [4, 3],
      [3, 2.4],
    ]) {
      const d = Math.min(out, 11) - deep / 2 - 0.4;
      if (d - deep / 2 < 1.6) continue;
      const p = this.about(
        [w.a[0] + w.d[0] * (w.L / 2) + w.n[0] * d, w.a[1] + w.d[1] * (w.L / 2) + w.n[1] * d],
        1.6,
        w.d,
        wide,
        deep,
        r,
        20,
      );
      if (!p || this.fall(p, w.d, wide, deep) > 1) continue;
      this.beds.push({ x: p[0], y: p[1], d: w.d, w: wide, deep, seed: `${w.seed}bed` });
      this.plot.stampBox(p, w.d, wide, deep);
      this.things.push({
        kind: "garden",
        x: p[0],
        y: p[1],
        r: deep / 2,
        low: this.ground(...p),
        tall: 0.35,
        solid: false,
      });
      return;
    }
  }

  /** From a hook in the wall to a rough pole, or between two poles. */
  private rope(w: Wall, r: Rng) {
    const { ground, plot } = this;
    for (let i = 0; i < 14; i++) {
      const s = 0.3 + r() * (w.L - 0.6),
        bend = (r() - 0.5) * 1.1,
        n: XY = [
          w.n[0] * Math.cos(bend) - w.n[1] * Math.sin(bend),
          w.n[0] * Math.sin(bend) + w.n[1] * Math.cos(bend),
        ],
        hook: XY = [w.a[0] + w.d[0] * s + w.n[0] * 0.03, w.a[1] + w.d[1] * s + w.n[1] * 0.03],
        far = this.clearTo(hook, n, 12);
      if (far < 4.4 || plot.doors.some((d) => Math.hypot(d[0] - hook[0], d[1] - hook[1]) < 1.1))
        continue;
      const L = Math.min(far - 0.4, 5 + r() * 6),
        p: XY = [hook[0] + n[0] * L, hook[1] + n[1] * L];
      if (
        !plot.free(p, 0.18) ||
        this.ropes.some((o) => cross2([o.a[0], -o.a[2]], [o.b[0], -o.b[2]], hook, p))
      )
        continue;
      const base = ground(...p),
        h = 2.35 + r() * 0.5,
        tall = Math.max(h, ground(...hook) + 1.9 - base),
        top = this.pole(p, tall, r, [-n[0] * 0.05, -n[1] * 0.05]),
        from: V3 = [hook[0], Math.max(ground(...hook) + 2.15 + r() * 0.35, base + 2), -hook[1]];
      if (Math.abs(top[1] - from[1]) > 1.6) continue;
      const used = r() < 0.62,
        rope: Rope = {
          a: from,
          b: top,
          prop: used && L > 5.5 && r() < 0.75 ? 0.4 + r() * 0.2 : 0,
          used,
          seed: w.seed,
        };
      this.ropes.push(rope);
      if (rope.prop) this.prop(rope, r);
      this.things.push({
        kind: "line",
        x: p[0],
        y: p[1],
        r: 0.14,
        low: base,
        tall: tall + 0.2,
        solid: true,
      });
      plot.stamp(p, 0.2);
      return true;
    }
    return false;
  }
  /** A long forked stick that holds a full line up. */
  private prop(o: Rope, r: Rng) {
    const top = droop(o.a, o.b, o.prop, true, o.prop),
      k = (r() - 0.5) * 1.1,
      L = Math.hypot(o.b[0] - o.a[0], o.b[2] - o.a[2]),
      n: XY = [(o.b[2] - o.a[2]) / L, (o.b[0] - o.a[0]) / L],
      foot: XY = [top[0] + n[0] * k + 0.15, -top[2] + n[1] * k],
      pen = this.pen(...foot),
      low = this.ground(...foot);
    if (!this.plot.pass(...foot)) return;
    pen.foot = low;
    pen.ink(r() < 0.5 ? [0.26, 0.225, 0.17] : [0.16, 0.14, 0.11], WOOD).shift(r() * 2, r() * 2);
    const a: V3 = [foot[0], low - 0.05, -foot[1]],
      e: V3 = [top[0], top[1] - 0.03, top[2]];
    pen.rod(a, e, 0.024, 0.017, 6);
    for (const q of [-1, 1])
      pen.rod(
        [e[0], e[1] - 0.05, e[2]],
        [e[0] + n[0] * q * 0.05, e[1] + 0.1, e[2] - n[1] * q * 0.05],
        0.012,
        0.009,
        4,
      );
  }
  /** A tree trunk with its bark off, set in the ground. Returns where the line is tied. */
  private pole(p: XY, tall: number, r: Rng, lean: [number, number]): V3 {
    const pen = this.pen(...p),
      low = this.ground(...p),
      a: V3 = [p[0], low - 0.1, -p[1]],
      c: RGB = r() < 0.5 ? [0.2, 0.185, 0.16] : [0.12, 0.108, 0.09],
      k = 0.03,
      m: V3 = [
        p[0] + lean[0] * tall * 0.5 + (r() - 0.5) * k,
        low + tall * 0.55,
        -p[1] - lean[1] * tall * 0.5 + (r() - 0.5) * k,
      ],
      b: V3 = [p[0] + lean[0] * tall, low + tall + 0.12, -p[1] - lean[1] * tall];
    pen.foot = low;
    pen.ink(c, WOOD).shift(r() * 2, r() * 2);
    const R = 0.045 + r() * 0.02;
    pen.rod(a, m, R, R * 0.85, 7, false);
    pen.rod(m, b, R * 0.85, R * 0.66, 7);
    if (r() < 0.6) {
      const q = r() * 6;
      pen.rod(
        [b[0], b[1] - 0.5, b[2]],
        [b[0] + Math.cos(q) * 0.22, b[1] - 0.18, b[2] + Math.sin(q) * 0.22],
        0.02,
        0.013,
        5,
      );
    }
    return [b[0], low + tall, b[2]];
  }
  private dryer(p: XY, r: Rng) {
    const pen = this.pen(...p),
      low = this.ground(...p),
      a = r() * 6,
      H = 1.75;
    pen.foot = -1e9;
    const metal = () => pen.ink([0.55, 0.56, 0.57], 7, 0.05, 0.35, 0.8);
    metal().rod([p[0], low - 0.1, -p[1]], [p[0], low + 2.05, -p[1]], 0.022, 0.022, 7);
    const tips = [0, 1, 2, 3].map((i): V3 => {
      const t = a + (i * Math.PI) / 2;
      return [p[0] + Math.cos(t) * 1.45, low + H + 0.3, -p[1] + Math.sin(t) * 1.45];
    });
    for (const t of tips) metal().rod([p[0], low + H - 0.2, -p[1]], t, 0.012, 0.01, 5);
    pen.ink([0.35, 0.42, 0.5], 7, 0, 0.5);
    for (const k of [0.4, 0.6, 0.8, 1])
      for (let i = 0; i < 4; i++) {
        const e = (t: V3): V3 => [
          p[0] + (t[0] - p[0]) * k,
          low + H - 0.2 + (t[1] - low - H + 0.2) * k,
          -p[1] + (t[2] + p[1]) * k,
        ];
        pen.rod(e(tips[i]), e(tips[(i + 1) % 4]), 0.0025, 0.0025, 3, false);
      }
    this.add("dryer", p[0], p[1], 0.2, low, 2);
    this.plot.stamp(p, 1.4);
  }

  /** Warehouses, workshops and shops with nobody living over them: cases and empty casks. */
  private trade(built: Built, walls: Wall[]) {
    const r = rng(`${built.b.place}trade`),
      yard = walls.filter((w) => w.L > 2.2);
    if (!yard.length || r() > (this.year < 1950 ? 0.5 : 0.25)) return;
    for (let i = 0, n = 1 + Math.floor(r() * 3); i < n; i++) {
      const w = yard[Math.floor(r() * yard.length)];
      if (r() < 0.55 && this.year < 1960)
        this.against(
          "barrel",
          w,
          0.62,
          0.6,
          r,
          "any",
          (pen, P, q) => T.barrel(pen, P, q, "none", 0.78, 0.27),
          0.3,
          0.8,
        );
      else this.boxes(w, r);
    }
  }

  /** The yard of a cooper, carpenter, wheelwright or builder. */
  private work(work: Work, homes: Map<Built, Wall[]>) {
    const built = this.plot.built.find((b) =>
        b.b.parts.some((p) => inside(p.poly, work.x, work.y)),
      ),
      walls = built && homes.get(built)?.filter((w) => w.L > 1.2);
    if (!built || !walls?.length) return;
    const r = rng(`${built.b.place}${work.kind}`),
      any = () => walls[Math.floor(r() * walls.length)],
      many = (n: number, f: () => void) => {
        for (let i = 0; i < n; i++) f();
      };
    if (work.kind === "cooper") {
      many(2, () => {
        const L = 0.95;
        this.against(
          "staves",
          any(),
          1.1,
          1.05,
          r,
          "any",
          (pen, P, q) =>
            T.stack(pen, P, q, L, 0.95, 9 + Math.floor(q() * 8), 0.026, 0.1, [0.33, 0.27, 0.185]),
          0.6,
          0.6,
          0.05,
          "none",
        );
      });
      many(5, () =>
        this.against(
          "staves",
          any(),
          0.6,
          0.58,
          r,
          "any",
          (pen, P, q) => T.barrel(pen, P, q, "none", 0.72 + q() * 0.08, 0.26),
          0.3,
          0.8,
        ),
      );
    } else if (work.kind === "wheels")
      many(3, () => {
        const w = any(),
          R = 0.45 + r() * 0.22,
          spot = this.along(w, R * 2.1, 0.4, r);
        if (!spot) return;
        const low = this.ground(...spot.p),
          q = 0.2,
          up: V3 = [-w.n[0] * q, 1, w.n[1] * q],
          P: Pose = {
            o: [spot.p[0], low + R * 0.98, -spot.p[1]],
            x: [w.d[0], 0, -w.d[1]],
            y: [w.n[0], q, -w.n[1]],
            z: up,
          };
        T.wheel(this.pen(...spot.p), P, r, R, R > 0.55 ? 14 : 12);
        this.add("wheels", spot.p[0], spot.p[1], R * 0.8, low, R * 2);
        this.plot.stampBox(spot.p, w.d, R * 2, 0.4);
      });
    else if (work.kind !== "smith")
      many(2, () => {
        const L = 2.2 + r() * 1.2;
        this.against(
          "lumber",
          any(),
          L,
          0.8,
          r,
          "any",
          (pen, P, q) =>
            T.stack(
              pen,
              P,
              q,
              L,
              0.7,
              5 + Math.floor(q() * 7),
              0.03,
              0.15,
              [0.3, 0.25, 0.175],
              false,
            ),
          0.5,
          0.5,
          0.05,
          "none",
        );
      });
  }

  /** Muck piled by a stable, on the side with room. */
  private stable(b: Built, walls: Wall[]) {
    const own = walls.filter((w) => w.use === "stable" && w.L > 1.5);
    if (!own.length) return;
    const r = rng(`${b.b.place}dung`);
    if (r() > (this.year < 1925 ? 0.85 : 0.45)) return;
    const w = own[Math.floor(r() * own.length)],
      spot = this.along(w, 1.7, 1.4, r);
    if (!spot) return;
    const pen = this.pen(...spot.p),
      h = 0.35 + r() * 0.3;
    pen.foot = -1e9;
    pen
      .ink([0.4, 0.29, 0.17], EARTH)
      .heap(
        spot.p[0],
        spot.p[1],
        0.85,
        h,
        this.ground,
        r,
        (t) => (1 - t ** 3) * (0.8 + 0.2 * r()),
        1.2,
        spot.turn,
        7,
        18,
      );
    pen.detail(() => {
      for (let i = 0; i < 46; i++) {
        const a = r() * 6.3,
          d = Math.sqrt(r()) * 0.95,
          x = spot.p[0] + Math.cos(a) * d,
          y = spot.p[1] + Math.sin(a) * d,
          b = r() * 6.3,
          up = this.ground(x, y) + h * Math.max(0, 1 - d ** 3) * 0.92 + 0.02;
        pen
          .ink([0.36, 0.28, 0.13])
          .rod(
            [x, up, -y],
            [x + Math.cos(b) * 0.16, up + (r() - 0.5) * 0.08, -y + Math.sin(b) * 0.16],
            0.004,
            0.003,
            3,
            false,
          );
      }
    });
    this.add("dung", spot.p[0], spot.p[1], 0.7, this.ground(...spot.p), h);
    this.marks.push(
      { x: spot.p[0], y: spot.p[1], r: 2, what: "earth", k: 1 },
      { x: spot.p[0], y: spot.p[1], r: 1.55, what: "ash", k: 0.7 },
    );
  }

  /** Pails with a lid put out by doors on the lanes, to one side and against the wall. */
  private doors() {
    for (const b of this.plot.built)
      for (const [i, d] of b.doors.entries()) {
        const r = rng(`${b.b.place}pail${i}`),
          x = d[0],
          y = -d[2];
        if (r() > chance("pail", this.year) || b.signs.length) continue;
        const wall = b.b.parts
          .flatMap((p) => p.front.map((e) => [p.poly[e], p.poly[(e + 1) % p.poly.length]] as const))
          .map(([a, c]) => {
            const L = Math.hypot(c[0] - a[0], c[1] - a[1]),
              u: XY = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];
            return {
              a,
              u,
              L,
              s: (x - a[0]) * u[0] + (y - a[1]) * u[1],
              d: (x - a[0]) * u[1] - (y - a[1]) * u[0],
            };
          })
          .find((v) => v.s > 0 && v.s < v.L && v.d > 0.2 && v.d < 0.6);
        if (!wall) continue;
        for (const q of r() < 0.5 ? [1, -1] : [-1, 1]) {
          const s = wall.s + q * (0.95 + r() * 0.3);
          if (s < 0.25 || s > wall.L - 0.25) continue;
          const p: XY = [
            wall.a[0] + wall.u[0] * s + wall.u[1] * 0.2,
            wall.a[1] + wall.u[1] * s - wall.u[0] * 0.2,
          ];
          if (this.plot.walked(...p) || this.plot.busy(...p)) continue;
          for (let k = 0; k < (r() < 0.4 ? 2 : 1); k++) {
            const e: XY = [p[0] + wall.u[0] * q * k * 0.33, p[1] + wall.u[1] * q * k * 0.33],
              P = this.tipped(e, r() * 6);
            T.bucket(this.pen(...e), P, r, this.year > 1900, true);
            this.add("pail", e[0], e[1], 0.17, P.o[1], 0.36, false);
          }
          break;
        }
      }
  }

  /** A steep bank below a rail: field stones to hold it, steps where the rail has a gap, and in the 1950s oil drums stood along its edge. */
  *bank(bars: Bar[]) {
    const { ground, plot, year } = this;
    for (const o of bars) {
      if (o.line?.kind !== "bank") continue;
      const L = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]),
        d: XY = [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L],
        r = rng(`${o.seed}bank`),
        at2 = (s: number, off: number): XY => [
          o.a[0] + d[0] * s + d[1] * off,
          o.a[1] + d[1] * s - d[0] * off,
        ],
        down = ground(...at2(L / 2, 2)) < ground(...at2(L / 2, -2)) ? 1 : -1;
      if (o.gate >= 0) this.steps(at2(o.gate, down * 0.3), [d[1] * down, -d[0] * down], r);
      if (year >= 1948 && o.style === "rails" && r() < 0.45) this.drums(at2, L, o.gate, down, r);
      for (let i = 0; i < L * 1.7; i++) {
        const p = at2(r() * L, down * (0.4 + r() ** 1.4 * 4.6)),
          R = 0.09 + r() ** 2 * 0.3;
        if (plot.free(p, R)) T.rock(this.pen(...p), p[0], p[1], ground(...p) - R * 0.1, R, r);
      }
      yield;
    }
  }
  /** Shoulder to shoulder below the rail, dug in where the bank is steep, and one rolled to the foot of it: so a photograph of Codner's Lane shows them. */
  private drums(
    at2: (s: number, off: number) => XY,
    L: number,
    gate: number,
    down: number,
    r: Rng,
  ) {
    const { ground, plot } = this,
      n = 3 + Math.floor(r() * 4),
      from = 0.35 + r() * Math.max(0, L - 0.7 - n * 0.61),
      row = Array.from({ length: n }, (_, i) => from + i * 0.61)
        .filter((s) => s < L - 0.3 && (gate < 0 || Math.abs(s - gate) > 0.9))
        .filter((s) => plot.free(at2(s, down * 0.7), 0.28))
        .map((s) => ({ s, p: at2(s, down * (0.42 + r() * 0.06)) }));
    for (const { s, p } of row) {
      const P = stand(p[0], p[1], ground(...at2(s, down * 0.72)) - 0.02, r() * 6, [
        (r() - 0.5) * 0.08,
        (r() - 0.5) * 0.08,
      ]);
      T.drum(this.pen(...p), P, r);
      this.add("drums", p[0], p[1], 0.3, P.o[1], 0.9);
    }
    const p = at2(from + 0.8, down * (3 + r() * 1.5)),
      a = r() * 6;
    if (!row.length || !plot.free(p, 0.6)) return;
    const y = unit([
        Math.cos(a),
        (ground(p[0] + Math.cos(a) * 0.4, p[1] + Math.sin(a) * 0.4) -
          ground(p[0] - Math.cos(a) * 0.4, p[1] - Math.sin(a) * 0.4)) /
          0.8,
        -Math.sin(a),
      ]),
      z = unit(cross(y, [0, 1, 0])),
      low = ground(...p);
    T.drum(
      this.pen(...p),
      {
        o: [p[0] - y[0] * 0.44, low + 0.27 - y[1] * 0.44, -p[1] - y[2] * 0.44],
        x: cross(y, z),
        y,
        z,
      },
      r,
    );
    this.add("drums", p[0], p[1], 0.45, low, 0.6);
  }
  /** Rough steps down a bank, a tread to every foot of ground. */
  private steps(top: XY, down: XY, r: Rng) {
    const { ground, plot, year } = this,
      treads: XY[] = [],
      run = 0.3;
    for (let i = 0; i < 22; i++) {
      const p: XY = [top[0] + down[0] * run * i, top[1] + down[1] * run * i];
      if (!plot.pass(...p)) return;
      if (ground(...p) - ground(p[0] + down[0] * run, p[1] + down[1] * run) < 0.1) {
        if (i < 5) continue;
        break;
      }
      treads.push(p);
    }
    if (treads.length < 5) return;
    const conc = year >= 1950,
      mid = treads[treads.length >> 1],
      pen = this.pen(...mid);
    for (const p of treads) {
      const h = ground(...p),
        P = stand(
          p[0],
          p[1],
          h,
          Math.atan2(down[0], -down[1]),
          conc ? [0, 0] : [(r() - 0.5) * 0.05, (r() - 0.5) * 0.05],
        ),
        w = conc ? 0.5 : 0.42 + r() * 0.08;
      pen.foot = h;
      if (conc) pen.ink([0.72, 0.71, 0.68], CONCRETE);
      else pen.ink([0.85, 0.83, 0.78], STONE);
      pen.shift(r() * 2, r() * 2).box(P, -w, w, -0.4, 0.045, -run * 0.62, run * 0.62, "x", "y0");
      plot.stamp(p, 0.5, 2);
    }
    this.things.push({
      kind: "steps",
      x: mid[0],
      y: mid[1],
      r: treads.length * run * 0.5,
      low: ground(...mid),
      tall: 0,
      solid: false,
    });
  }
}
const xy = (p: XY) => ({ x: p[0], y: p[1] });
const cross2 = (a: XY, b: XY, c: XY, d: XY) => {
  const k = (p: XY, q: XY, r: XY) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return k(a, b, c) * k(a, b, d) < 0 && k(c, d, a) * k(c, d, b) < 0;
};
export function inside(poly: XY[], x: number, y: number) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    if (
      poly[i][1] > y !== poly[j][1] > y &&
      x < ((poly[j][0] - poly[i][0]) * (y - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]
    )
      c = !c;
  return c;
}
