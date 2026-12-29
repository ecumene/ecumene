import type { Ctx } from "../../layer";
import { spot, type Lane, type Net } from "./track";

/** A place at the kerb: `x`, `y` is the middle of what stands there. */
export interface Berth {
  lane: Lane;
  u: number;
  x: number;
  y: number;
  yaw: number;
  long: number;
  half: number;
  pull: number;
}

const ease = (t: number) => (t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * (3 - 2 * t));
/** Half the width a lane needs, how far before a standing vehicle others begin to draw out, how far beyond it they stay out until their rear wheels are past, and room left beside a curve, where rear wheels cut the corner. */
const LANE = 1.4,
  DRAW = 8,
  TAIL = 4,
  CORNER = 1.9;

/** Where things may stand along the streets of one year, and how the traffic steps round them. */
export class Kerb {
  readonly berths: Berth[] = [];
  /** What each lane has to step round: where, how long, and how far. */
  private byLane = new Map<Lane, { u: number; long: number; pull: number }[]>();
  /** Points on every curve, where curves leave and join each lane, and doors. */
  private corners: number[] = [];
  private joints = new Map<Lane, number[]>();
  private doors: [number, number][];
  /** Vehicles stand on the side they drive on: to the left of the lane until 1947. */
  private readonly left: 1 | -1;
  constructor(
    private readonly ctx: Ctx,
    private readonly net: Net,
    /** Metres the lanes of a street are moved out from its middle, to leave room for rails. */ private readonly out: (
      street: string,
    ) => number,
  ) {
    this.left = net.year < 1947 ? 1 : -1;
    for (const l of net.lanes) this.joints.set(l, []);
    for (const l of net.lanes)
      for (const t of l.turns) {
        this.joints.get(l)!.push(t.at);
        this.joints.get(t.to)!.push(t.on);
        t.pts.forEach(([x, y], i) => {
          if (i % 3 === 0) this.corners.push(x, y);
        });
      }
    this.doors = ctx.built().flatMap((b) => b.doors.map((d) => [d[0], -d[2]] as [number, number]));
  }

  /** Sideways step of a lane at `u`, to the left of the way it runs. */
  aside = (l: Lane, u: number) => {
    let k = 0;
    for (const b of this.byLane.get(l) ?? [])
      k = Math.max(
        k,
        b.pull * ease((Math.abs(u - b.u) - b.long / 2 - (u > b.u ? TAIL : 1)) / DRAW),
      );
    return this.left * (this.out(l.street) * ease((6 - Math.min(u, l.length - u)) / 6) - k);
  };

  private foot(l: Lane) {
    const s = this.ctx.world.streets[l.way.street - 1],
      f = s.footway.filter(([y]) => y <= this.net.year).pop();
    return f && f[1] !== "none" ? f[2] : 0;
  }
  /** Metres from the lane out to where something `half` wide just clears the footway. */
  private reach(l: Lane, u: number, want: number) {
    const p = spot(l, u);
    for (let k = 0; k < 8; k += 0.1) {
      const [n, e] = this.ctx.street(p.x - p.dy * k * this.left, p.y + p.dx * k * this.left);
      if (n !== l.way.street) return null;
      if (e <= want) return k > 0.4 ? k : null;
    }
    return null;
  }

  /** Whether something `long` and `half` wide can stand beside a lane at `u`, clear of corners, its neighbours and, unless it is known to have stood there, doors. */
  fit(l: Lane, u: number, long: number, half: number, known = false): Berth | null {
    const foot = this.foot(l),
      want = foot ? foot + half + 0.25 : half + 1.25,
      a = long / 2 - 0.3;
    if (u < a + 5 || u > l.length - a - 5 || (!foot && l.way.room < 7.4)) return null;
    const k0 = this.reach(l, u - a, want),
      k1 = this.reach(l, u + a, want),
      km = this.reach(l, u, want);
    if (
      k0 === null ||
      k1 === null ||
      km === null ||
      Math.abs(k0 - k1) > 1 ||
      Math.abs((k0 + k1) / 2 - km) > 0.35
    )
      return null;
    const p = spot(l, u - a),
      q = spot(l, u + a),
      k = this.left,
      ax = p.x - p.dy * k0 * k,
      ay = p.y + p.dx * k0 * k,
      bx = q.x - q.dy * k1 * k,
      by = q.y + q.dx * k1 * k,
      x = (ax + bx) / 2,
      y = (ay + by) / 2,
      L = Math.hypot(bx - ax, by - ay) || 1,
      dx = (bx - ax) / L,
      dy = (by - ay) / L,
      pull = Math.max(0, LANE + this.out(l.street) - (Math.min(k0, k1, km) - half));
    if (
      pull > 1.7 ||
      (pull > 0.25 && this.joints.get(l)!.some((v) => Math.abs(v - u) < long / 2 + DRAW))
    )
      return null;
    const gap = (px: number, py: number) =>
      Math.hypot(
        Math.max(0, Math.abs((px - x) * dx + (py - y) * dy) - long / 2),
        Math.max(0, Math.abs((py - y) * dx - (px - x) * dy) - half),
      );
    // Parts of one street overlap on the plan, so neighbours may belong to another lane.
    for (const b of this.berths)
      if (Math.hypot(b.x - x, b.y - y) < (b.long + long) / 2 + 2) {
        const c = Math.cos(b.yaw),
          s = Math.sin(b.yaw);
        for (let e = -b.long / 2; e <= b.long / 2 + 0.1; e += b.long / 4)
          for (const q of [-b.half, b.half])
            if (gap(b.x + c * e - s * q, b.y + s * e + c * q) < 0.6) return null;
      }
    for (let i = 0; i < this.corners.length; i += 2)
      if (gap(this.corners[i], this.corners[i + 1]) < CORNER) return null;
    if (!known) for (const d of this.doors) if (gap(d[0], d[1]) < 1.4) return null;
    for (const s of [-1, 1])
      for (const e of [-1, 0, 1])
        if (
          !this.net.free(
            x + dx * e * long * 0.5 - dy * s * half,
            y + dy * e * long * 0.5 + dx * s * half,
            foot ? foot - 0.1 : 0.6,
          )
        )
          return null;
    return { lane: l, u, x, y, yaw: Math.atan2(dy, dx), long, half, pull };
  }
  /** The free place at the kerb nearest to a point, if there is one within `far` metres. */
  beside(x: number, y: number, long: number, half: number, far = 11): Berth | null {
    const near: [number, Lane, number][] = [],
      k = 3 * this.left;
    for (const l of this.net.lanes)
      if (l.parks)
        for (let u = long / 2 + 5; u < l.length - long / 2 - 5; u += 1) {
          const p = spot(l, u),
            d = Math.hypot(p.x - p.dy * k - x, p.y + p.dx * k - y);
          if (d < far) near.push([d, l, u]);
        }
    for (const [, l, u] of near.sort((a, b) => a[0] - b[0])) {
      const b = this.fit(l, u, long, half, true);
      if (b) return b;
    }
    return null;
  }
  /** Something will stand there. Every lane that passes close by has to step round it. */
  take(b: Berth) {
    this.berths.push(b);
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw);
    for (const l of this.net.lanes) {
      let u = -1,
        near = 6;
      for (let v = 0; v <= l.length; v += 1) {
        const p = spot(l, v),
          d = Math.hypot(p.x - b.x, p.y - b.y);
        if (d < near && p.dx * c + p.dy * s > 0.9) {
          near = d;
          u = v;
        }
      }
      if (u < 0 && l !== b.lane) continue;
      const p = spot(l, u),
        out = ((b.y - p.y) * p.dx - (b.x - p.x) * p.dy) * this.left,
        pull = l === b.lane ? b.pull : LANE + this.out(l.street) - (out - b.half);
      if (pull <= 0 || out < 0) continue;
      const list = this.byLane.get(l),
        one = { u: l === b.lane ? b.u : u, long: b.long, pull };
      if (list) list.push(one);
      else this.byLane.set(l, [one]);
    }
  }
}
