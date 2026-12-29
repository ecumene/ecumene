import type { XY } from "../../../data/types";
import type { Ctx } from "../../layer";
import { flow, Paths, resample, type Way } from "../../paths";
import { busy } from "./fleet";

/** One direction along a driving line. `u` is always metres travelled from where this direction begins. */
export interface Lane {
  way: Way;
  dir: 1 | -1;
  street: string;
  length: number;
  /** Metres from wall to wall. */
  wide: number;
  /** How much traffic it has beside Water Street, and whether anything may stand at its kerb. */
  busy: number;
  parks: boolean;
  /** Steepest climb or fall over ten metres. */
  steep: number;
  /** Runs to or from the edge of the map, so vehicles may come in or go out there. */
  enter: boolean;
  leave: boolean;
  turns: Turn[];
}
/** A curve from one lane into another. `r` is its tightest radius. */
export interface Turn {
  at: number;
  to: Lane;
  on: number;
  pts: XY[];
  r: number;
  round: boolean;
}
/** What a vehicle can manage: how tight it turns, how steep it climbs, whether it turns about in the road; and how busy the streets are that it keeps to. */
export interface Able {
  turn: number;
  climb: number;
  round: boolean;
  busy: number;
}

const hyp = Math.hypot,
  MID = 1.2;
/** In the plan after 1975: streets where all traffic runs the way the line is drawn, those of them with two lanes and no waiting, and paths for people only. */
const ONE_WAY =
    /^now-(new-gower|queens-road-1|duckworth-street-1|adelaide|queen-street|george-street-0|bishops-cove|secondary-link)/,
  FAST = /^now-(new-gower|queens-road|duckworth-street-1|secondary-link)/,
  ON_FOOT = /^now-pedestrian/;
/** Half the way between two lanes that run side by side. */
const BESIDE = 1.75;

export function spot(l: Lane, u: number) {
  const p = Paths.point(l.way, l.dir > 0 ? u : l.way.length - u);
  return l.dir > 0 ? p : { x: p.x, y: p.y, dx: -p.dx, dy: -p.dy };
}

/** Every lane vehicles use in one year and how each leads into others. */
export class Net {
  readonly lanes: Lane[] = [];
  private open = new Map<Able, Set<Lane>>();
  constructor(
    private readonly ctx: Ctx,
    readonly paths: Paths,
    readonly year: number,
  ) {
    const { streets, bounds } = ctx.world,
      one = (way: Way) => ONE_WAY.test(streets[way.street - 1].id);
    for (const way of [
      ...paths.ways.filter((w) => w.kind === "drive" && !one(w)),
      ...streets.flatMap((s, i) =>
        ONE_WAY.test(s.id) && year >= s.from && year < s.to ? [...this.oneWay(i + 1)] : [],
      ),
    ]) {
      const s = streets[way.street - 1],
        f = one(way) ? 1 : flow(way, year);
      if (!f || way.length < 14 || ON_FOOT.test(s.id)) continue;
      const h = way.pts.map(([x, y]) => ctx.ground(x, y));
      let steep = 0;
      for (let i = 5; i < h.length; i++)
        steep = Math.max(steep, Math.abs(h[i] - h[i - 5]) / (way.at[i] - way.at[i - 5]));
      // A street that comes near the edge of the map runs on out of it; the coves stop at the harbour.
      const edge = (last: boolean) => {
        const i = last ? h.length - 1 : 0,
          [x, y] = way.pts[i];
        return (
          s.kind === "street" &&
          h[i] > 1.5 &&
          Math.min(x - bounds[0], y - bounds[1], bounds[2] - x, bounds[3] - y) < 22
        );
      };
      this.lanes.push({
        way,
        dir: f,
        street: s.id,
        wide: Math.min(way.room, s.half * 2 + 1),
        busy: busy(s.name),
        parks: !FAST.test(s.id),
        length: way.length,
        steep,
        enter: edge(f < 0),
        leave: edge(f > 0),
        turns: [],
      });
    }
    const box = this.lanes.map((l) => {
      const x = l.way.pts.map((p) => p[0]),
        y = l.way.pts.map((p) => p[1]);
      return [Math.min(...x) - 7, Math.min(...y) - 7, Math.max(...x) + 7, Math.max(...y) + 7];
    });
    this.lanes.forEach((a, i) =>
      this.lanes.forEach((b, j) => {
        if (
          i === j ||
          box[i][0] > box[j][2] ||
          box[j][0] > box[i][2] ||
          box[i][1] > box[j][3] ||
          box[j][1] > box[i][3]
        )
          return;
        if (a.way.street === b.way.street && a.dir !== b.dir && a.way.id >= 0) {
          if (
            !a.leave &&
            a.way.room > 8.5 &&
            !(a.dir > 0 ? a.way.next : a.way.prev).some(
              (n) => paths.ways[n.way].street !== a.way.street,
            )
          ) {
            const t = this.about(a, b);
            if (t) a.turns.push({ ...t, to: b, round: true });
          }
        } else this.join(a, b);
      }),
    );
    for (const l of this.lanes) l.turns.sort((p, q) => p.at - q.at);
  }

  /** The lanes of a one-way street, cut where its line doubles back. */
  private *oneWay(street: number): Generator<Way> {
    const s = this.ctx.world.streets[street - 1],
      [x0, y0, x1, y1] = this.ctx.world.bounds,
      runs: XY[][] = [[]];
    resample(s.centre, 2).forEach((p, i, l) => {
      const a = l[i - 1],
        b = l[i + 1];
      if (p[0] < x0 || p[1] < y0 || p[0] > x1 || p[1] > y1) return void runs.push([]);
      runs[runs.length - 1].push(p);
      if (a && b && (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]) < 0)
        runs.push([]);
    });
    for (const line of runs)
      if (line.length > 7)
        for (const side of s.id.includes("new-gower") ? ([-1, 1] as const) : ([0] as const)) {
          const pts = line.map(([x, y], i): XY => {
              const a = line[Math.max(0, i - 2)],
                b = line[Math.min(line.length - 1, i + 2)],
                L = hyp(b[0] - a[0], b[1] - a[1]) || 1,
                k = (side * BESIDE) / L;
              return [x + (b[1] - a[1]) * k, y - (b[0] - a[0]) * k];
            }),
            at = [0];
          for (let i = 1; i < pts.length; i++)
            at.push(at[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
          yield {
            id: -1,
            street,
            kind: "drive",
            side,
            pts,
            at,
            length: at[at.length - 1],
            room: s.half * 2,
            next: [],
            prev: [],
          };
        }
  }

  /** Free for wheels: in a street, with no building, and a little way off the walls. */
  free(x: number, y: number, room = 1.0) {
    const [n, e] = this.ctx.street(x, y);
    return n > 0 && e > room && !this.ctx.taken(x, y, this.year);
  }

  private join(a: Lane, b: Lane) {
    // Where the two lines meet, or would if they ran on a little.
    let best = 100,
      ua = 0,
      ub = 0;
    const look = (u0: number, u1: number, v0: number, v1: number, step: number) => {
      for (let u = Math.max(0, u0); u <= Math.min(a.length, u1); u += step) {
        const p = spot(a, u);
        for (let v = Math.max(0, v0); v <= Math.min(b.length, v1); v += step) {
          const q = spot(b, v),
            d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
          if (d < best) {
            best = d;
            ua = u;
            ub = v;
          }
        }
      }
    };
    look(0, 1e9, 0, 1e9, 6);
    if (best < 100) look(ua - 5, ua + 5, ub - 5, ub + 5, 1);
    if (best > 49) return;
    const p = spot(a, ua),
      q = spot(b, ub),
      cos = p.dx * q.dx + p.dy * q.dy;
    if (
      cos < -0.86 ||
      ua < 5 ||
      b.length - ub < 9 ||
      (a.way.street === b.way.street && cos > 0.9 && ua < a.length - 6)
    )
      return;
    if (Math.abs(cos) < 0.94) {
      const k = p.dx * q.dy - p.dy * q.dx,
        t = ((q.x - p.x) * q.dy - (q.y - p.y) * q.dx) / k,
        s = ((q.x - p.x) * p.dy - (q.y - p.y) * p.dx) / k;
      if (Math.abs(t) < 9 && Math.abs(s) < 9) {
        ua += t;
        ub += s;
      }
    }
    const turn = this.curve(a, b, ua, ub, cos);
    if (turn) a.turns.push({ ...turn, to: b, round: false });
  }

  /** The easiest curve between two lanes that stays clear of walls. */
  private curve(a: Lane, b: Lane, ua: number, ub: number, cos: number) {
    let best: { at: number; on: number; pts: XY[]; r: number } | null = null,
      top = 0;
    const straight = cos > 0.94;
    for (const f of straight ? [6, 9] : [8, 6, 4, 10])
      for (const g of straight ? [6, 9] : [8, 6, 4, 10]) {
        const at = Math.max(2, Math.min(a.length, ua - f)),
          on = Math.max(0, Math.min(b.length - 5, ub + g)),
          p = spot(a, at),
          q = spot(b, on),
          d = hyp(q.x - p.x, q.y - p.y);
        if (d < 2 || (q.x - p.x) * p.dx + (q.y - p.y) * p.dy < 1) continue;
        const k = d * (straight ? 0.33 : 0.42),
          pts = bend(
            [p.x, p.y],
            [p.x + p.dx * k, p.y + p.dy * k],
            [q.x - q.dx * k, q.y - q.dy * k],
            [q.x, q.y],
          ),
          r = tightest(pts),
          score = Math.min(r, 9) - 0.12 * (f + g);
        if (
          r < 2.2 ||
          score <= top ||
          !pts.every(([x, y], i) => i % 2 > 0 || this.free(x, y, 1.35))
        )
          continue;
        top = score;
        best = { at, on, pts, r };
      }
    return best;
  }

  /** Turning about where a street ends, at the foot of a cove. */
  private about(a: Lane, b: Lane) {
    for (let at = a.length - 3; at > Math.max(8, a.length - 26); at -= 3) {
      const p = spot(a, at);
      let u = 0,
        d = 12;
      for (let v = 0; v < b.length - 9; v++) {
        const q = spot(b, v),
          e = hyp(q.x - p.x, q.y - p.y);
        if (e < d) {
          d = e;
          u = v;
        }
      }
      if (d === 12) continue;
      // Swing wide enough for a horse and shafts to come round.
      const q = spot(b, u),
        sx = (q.x - p.x) / d,
        sy = (q.y - p.y) / d,
        w = Math.max(0, 5.2 - d) / 2,
        P = (f: number, s: number): XY => [p.x + p.dx * f - sx * s, p.y + p.dy * f - sy * s],
        Q = (f: number, s: number): XY => [q.x + p.dx * f + sx * s, q.y + p.dy * f + sy * s];
      const pts = [
        ...bend(P(0, 0), P(2.4, 0), P(3.2, w), P(5, w)),
        ...bend(P(5, w), P(8.6, w), Q(8.6, w), Q(5, w)).slice(1),
        ...bend(Q(5, w), Q(3.2, w), Q(2.4, 0), Q(0, 0)).slice(1),
      ];
      if (pts.every(([x, y]) => this.free(x, y, 1.2) && this.ctx.ground(x, y) > 1.3))
        return { at, on: u, pts, r: tightest(pts) };
    }
    return null;
  }

  ok(t: Turn, can: Able) {
    return t.r >= can.turn && (can.round || !t.round) && t.to.steep <= can.climb && t.to.wide > 7;
  }
  /** Lanes from which a vehicle that can do this much always finds its way out again. */
  usable(can: Able) {
    let set = this.open.get(can);
    if (set) return set;
    set = new Set(
      this.lanes.filter((l) => l.steep <= can.climb && l.wide > 7 && l.busy >= can.busy),
    );
    for (let n = -1; n !== set.size;) {
      n = set.size;
      for (const l of set)
        if (!l.leave && !l.turns.some((t) => this.ok(t, can) && set!.has(t.to))) set.delete(l);
    }
    this.open.set(can, set);
    return set;
  }

  /** The lane nearest to a point that runs roughly the way something is heading. */
  near(x: number, y: number, dx: number, dy: number, can: Able) {
    let best: { lane: Lane; u: number } | null = null,
      top = 2.2;
    for (const l of this.usable(can))
      for (let u = 0; u <= l.length; u += 2) {
        const p = spot(l, u),
          d = hyp(p.x - x, p.y - y);
        if (d < top && p.dx * dx + p.dy * dy > 0.8) {
          top = d;
          best = { lane: l, u };
        }
      }
    return best;
  }
}

function bend(a: XY, b: XY, c: XY, d: XY): XY[] {
  const n = Math.max(6, Math.ceil(hyp(d[0] - a[0], d[1] - a[1]) / 0.6));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      s = 1 - t,
      k = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
    return [0, 1].map((q) => a[q] * k[0] + b[q] * k[1] + c[q] * k[2] + d[q] * k[3]) as XY;
  });
}
const radius = (a: XY, b: XY, c: XY) => {
  const k = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * 2;
  return k < 1e-6
    ? 1e6
    : (hyp(b[0] - a[0], b[1] - a[1]) *
        hyp(c[0] - b[0], c[1] - b[1]) *
        hyp(c[0] - a[0], c[1] - a[1])) /
        k;
};
function tightest(p: XY[]) {
  let r = 1e6;
  for (let i = 2; i + 2 < p.length; i++) r = Math.min(r, radius(p[i - 2], p[i], p[i + 2]));
  return r;
}

/** The line a vehicle follows: points it will pass, added to in front and dropped behind. */
export class Trail {
  readonly x: number[] = [];
  readonly y: number[] = [];
  readonly s: number[] = [];
  /** Radius of the bend at each point. */ readonly r: number[] = [];
  /** Where the line is being continued from. */
  lane: Lane | null = null;
  u = 0;
  get end() {
    return this.s[this.s.length - 1] ?? 0;
  }
  get start() {
    return this.s[0] ?? 0;
  }

  add(x: number, y: number) {
    const n = this.s.length;
    if (n) {
      const d = hyp(x - this.x[n - 1], y - this.y[n - 1]);
      if (d < 0.15) return;
      this.s.push(this.s[n - 1] + d);
    } else this.s.push(0);
    this.x.push(x);
    this.y.push(y);
    this.r.push(1e6);
    if (n > 3)
      this.r[n - 2] = radius(
        [this.x[n - 4], this.y[n - 4]],
        [this.x[n - 2], this.y[n - 2]],
        [x, y],
      );
  }
  /** Follow a lane from where the line now ends, stepping aside for what stands at the kerb. */
  follow(l: Lane, to: number, aside: (l: Lane, u: number) => number) {
    for (let u = this.lane === l ? this.u : to; u < to; u += 1) {
      const p = spot(l, u),
        k = aside(l, u);
      this.add(p.x - p.dy * k, p.y + p.dx * k);
    }
    const p = spot(l, to),
      k = aside(l, to);
    this.add(p.x - p.dy * k, p.y + p.dx * k);
    this.lane = l;
    this.u = to;
  }
  take(t: Turn) {
    for (const [x, y] of t.pts) this.add(x, y);
    this.lane = t.to;
    this.u = t.on;
  }

  private seek(s: number) {
    let a = 0,
      b = this.s.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (this.s[m] <= s) a = m;
      else b = m;
    }
    return a;
  }
  /** Where the line is `s` metres along it. Past either end it runs on straight. */
  at(s: number): XY {
    const i = this.seek(s),
      j = Math.min(i + 1, this.s.length - 1),
      L = this.s[j] - this.s[i] || 1,
      t = (s - this.s[i]) / L;
    return [this.x[i] + (this.x[j] - this.x[i]) * t, this.y[i] + (this.y[j] - this.y[i]) * t];
  }
  /** The way it heads there, smoothed over a couple of metres. */
  along(s: number): XY {
    const a = this.at(s - MID),
      b = this.at(s + MID),
      L = hyp(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  }
  /** Tightest bend between two distances. */
  bend(from: number, to: number) {
    let r = 1e6;
    for (let i = this.seek(from); i < this.s.length && this.s[i] <= to; i++)
      r = Math.min(r, this.r[i]);
    return r;
  }
  /** Draw the line aside, by `off` metres to its left at `mid` and easing back over `ease` metres each way from `hold` metres round it. */
  swerve(mid: number, off: number, hold: number, ease: number) {
    const n = this.s.map((s, i) => {
      const t = (Math.abs(s - mid) - hold) / ease;
      return t >= 1
        ? null
        : { i, k: off * (t <= 0 ? 1 : 1 - t * t * (3 - 2 * t)), d: this.along(s) };
    });
    for (const p of n)
      if (p) {
        this.x[p.i] -= p.d[1] * p.k;
        this.y[p.i] += p.d[0] * p.k;
      }
  }
  /** Forget what lies more than `s` behind. */
  drop(s: number) {
    const n = this.seek(s) - 1;
    if (n > 40) for (const a of [this.x, this.y, this.s, this.r]) a.splice(0, n);
  }
}
