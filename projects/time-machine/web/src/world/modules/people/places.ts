import type { XY } from "../../../data/types";
import type { Built } from "../../buildings/house";
import type { Ctx } from "../../layer";
import { Paths, type Way } from "../../paths";

/** Somewhere a person can go to or stand: a point, which way out is (a unit vector away from the wall), and the walking line in front of it. `run` is how much wall there is beside it, to the left (seen from the street) when positive. */
export interface Spot {
  x: number;
  y: number;
  nx: number;
  ny: number;
  way: Way;
  s: number;
  run?: number;
}
/** A door: x, y is on the threshold. `floor` is how high it is, `steps` how many lead up to it and `rise` how high each is. Those of a `high` one cannot be walked. */
export interface Door extends Spot {
  floor: number;
  steps: number;
  rise: number;
  high: boolean;
  shop: boolean;
}
/** Room by the wall for a few to stand together. `out` is the direction away from the wall. */
export interface Nook {
  x: number;
  y: number;
  out: number;
}
/** A way that can be taken from `at` on another way: joined at `s`, then followed in direction `dir`. `gap` is how far apart they are; `end` is 1 at the end of the other way, -1 at its start. */
export interface Turn {
  at: number;
  way: Way;
  s: number;
  dir: 1 | -1;
  gap: number;
  end: 1 | 0 | -1;
}

/** Doorsteps as buildings/house.ts makes them. A sill higher than HIGH may have a railed landing with steps to one side: people stand there, but come and go by the door only. */
const RISE = 0.2,
  TREAD = 0.27,
  TOP = 0.35,
  HIGH = 0.45,
  LANDING = 0.95;
const len = Math.hypot,
  square = (x: number, y: number) => Math.floor(x * 4) * 8192 + Math.floor(y * 4);

/** Where people go in one year's streets: doors, shop windows, wall ends to lean on, and which walking line leads to which. */
export class Places {
  readonly walks: Way[];
  readonly doors: Door[] = [];
  readonly windows: Spot[] = [];
  readonly posts: Spot[] = [];
  readonly turns = new Map<Way, Turn[]>();
  /** How many people a metre of each way has, before hour and weather. */
  readonly busy = new Map<Way, number>();
  private cells = new Map<number, [Way, number][]>();
  /** Squares of a quarter of a metre that doorsteps and landings take up. */
  private steps = new Set<number>();

  constructor(
    private ctx: Ctx,
    private year: number,
  ) {
    for (const b of ctx.built()) this.block(b);
    const own = new Map(
      ctx
        .paths()
        .ways.filter((w) => w.kind === "walk")
        .map((w) => [w.id, this.mend(w)]),
    );
    this.walks = [...own.values()];
    for (const w of this.walks) {
      this.turns.set(w, []);
      w.pts.forEach(([x, y], k) => {
        const c = this.cell(x, y);
        (this.cells.get(c) ?? this.cells.set(c, []).get(c)!).push([w, w.at[k]]);
      });
    }
    for (const w of this.walks)
      for (const end of [-1, 1] as const)
        for (const j of end > 0 ? w.next : w.prev) {
          // Lines run on into a crossing, so people turn where the two come closest.
          const o = own.get(j.way)!;
          let gap = Infinity,
            at = 0,
            s = 0;
          for (let a = 0; a <= Math.min(8, w.length); a += 2)
            for (let b = Math.max(0, j.at - 6); b <= Math.min(o.length, j.at + 6); b += 2) {
              const u = end > 0 ? w.length - a : a,
                p = Paths.point(w, u),
                q = Paths.point(o, b),
                d = len(p.x - q.x, p.y - q.y);
              if (d + a * 0.1 < gap) {
                gap = d;
                at = u;
                s = b;
              }
            }
          const p = Paths.point(w, at),
            q = Paths.point(o, s);
          if (!this.open(p.x, p.y, q.x, q.y)) continue;
          // The few metres a line runs on past a crossing lead nowhere.
          if ((j.forward ? o.length - s : s) > 10)
            this.turns.get(w)!.push({ at, way: o, s, dir: j.forward ? 1 : -1, gap, end });
          if (j.forward)
            this.turns.get(o)!.push({ at: s, way: w, s: at, dir: end > 0 ? -1 : 1, gap, end: 0 });
        }
    for (const b of ctx.built()) this.house(b);
    // Shops draw people, houses a few; a lane has its own children and neighbours. Once the houses had gone people still came by, to the offices, the buses and their cars.
    const late = Math.min(1, Math.max(0, (year - 1950) / 16));
    const life = new Map<Way, number>();
    for (const d of this.doors) life.set(d.way, (life.get(d.way) ?? 0) + (d.shop ? 2.2 : 1));
    for (const w of this.walks) {
      const s = ctx.world.streets[w.street - 1],
        main = /New Gower|Water|Duckworth/.test(s.name) ? 1 : 0;
      this.busy.set(
        w,
        Math.min(
          0.2,
          0.015 +
            (0.035 + 0.035 * late) * main +
            ((life.get(w) ?? 0) / Math.max(20, w.length)) * (main ? 0.55 : 0.45),
        ),
      );
    }
  }

  /** A walking line with every point that runs into the corner of a house moved out into the street. */
  private mend(w: Way): Way {
    const pts = w.pts.map((p, k): XY => {
      const [x, y] = p,
        { dx, dy } = Paths.point(w, w.at[k]);
      if (this.depth(x, y) > 0.45) return p;
      for (let d = 0.2; d < 3; d += 0.2)
        for (const q of [d, -d])
          if (this.depth(x - dy * q, y + dx * q) > 0.6) return [x - dy * q, y + dx * q];
      return p;
    });
    return { ...w, pts };
  }
  private cell(x: number, y: number) {
    return Math.floor(x / 8) * 1000 + Math.floor(y / 8);
  }
  /** The nearest point of a walking line within about 12 m. */
  near(
    x: number,
    y: number,
    side?: (w: Way) => boolean,
  ): { way: Way; s: number; d: number } | null {
    let best: { way: Way; s: number; d: number } | null = null;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const [way, s] of this.cells.get(this.cell(x + i * 8, y + j * 8)) ?? []) {
          if (side && !side(way)) continue;
          const p = Paths.point(way, s),
            d = len(p.x - x, p.y - y);
          if (!best || d < best.d) best = { way, s, d };
        }
    return best;
  }
  /** Whether a straight walk between two points stays in the street. */
  open(ax: number, ay: number, bx: number, by: number) {
    const n = Math.ceil(len(bx - ax, by - ay) / 0.5);
    for (let k = 1; k < n; k++)
      if (!this.free(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n)) return false;
    return true;
  }
  /** How far a point is from the walls, in metres; less than 0 when it is not in a street or on somebody's steps. */
  depth(x: number, y: number) {
    const [street, depth] = this.ctx.street(x, y);
    return !street ? -1 : this.steps.has(square(x, y)) ? -0.3 : depth;
  }
  /** Whether a person can stand at a point: in a street, off the walls. */
  free(x: number, y: number, room = 0.25) {
    return this.depth(x, y) > room;
  }
  /** The same close to a wall, where the map of the streets is too coarse. */
  bare(x: number, y: number) {
    return this.free(x, y, 0.1) && !this.ctx.taken(x, y, this.year);
  }

  /** Where people can stand and talk beside a walking line: by the wall, so that others can pass, and not before a door. */
  nook(w: Way, s: number): Nook | null {
    if (w.room < 3 || s < 0 || s > w.length) return null;
    const p = Paths.point(w, s);
    for (let k = 0; k < 2.6; k += 0.2)
      for (const q of [k, -k]) {
        const x = p.x - p.dy * q,
          y = p.y + p.dx * q,
          [street, d] = this.ctx.street(x, y);
        if (
          street !== w.street ||
          d < 0.65 ||
          d > 0.95 ||
          this.doors.some((o) => o.way === w && len(o.x - x, o.y - y) < 1.4)
        )
          continue;
        const left =
          this.depth(x - p.dy * 0.5, y + p.dx * 0.5) > this.depth(x + p.dy * 0.5, y - p.dx * 0.5);
        return { x, y, out: Math.atan2(left ? p.dx : -p.dx, left ? -p.dy : p.dy) };
      }
    return null;
  }

  /** Walls of a house, and its doors, each with the wall it is in, how high its sill is over the ground and how many steps that makes. Doors are given by a point 0.4 m in front of them. */
  private walls(b: Built) {
    const edges = b.b.parts.flatMap((p) =>
      p.poly.map((a, i) => {
        const c = p.poly[(i + 1) % p.poly.length],
          L = len(c[0] - a[0], c[1] - a[1]) || 1;
        return {
          a,
          L,
          dx: (c[0] - a[0]) / L,
          dy: (c[1] - a[1]) / L,
          front: p.front.includes(i) && p.kind === "main",
        };
      }),
    );
    const doors = b.doors.flatMap(([x, floor, z]) => {
      const e = edges.find((e) => {
        const s = (x - e.a[0]) * e.dx + (-z - e.a[1]) * e.dy,
          d = (x - e.a[0]) * e.dy - (-z - e.a[1]) * e.dx;
        return s > 0 && s < e.L && Math.abs(d - 0.4) < 0.03;
      });
      if (!e) return [];
      const nx = e.dy,
        ny = -e.dx,
        wx = x - nx * 0.4,
        wy = -z - ny * 0.4,
        up = floor - this.ctx.ground(wx, wy);
      return [
        {
          x: wx,
          y: wy,
          nx,
          ny,
          floor,
          up,
          steps: up < 0.1 ? 0 : Math.min(12, Math.max(1, Math.ceil(up / RISE))),
        },
      ];
    });
    return { edges, doors };
  }
  /** Notes the ground that a house's doorsteps cover. */
  private block(b: Built) {
    for (const { x, y, nx, ny, floor, up, steps } of this.walls(b).doors) {
      if (!steps) continue;
      const high = up >= HIGH,
        out = Math.max(high ? LANDING : 0, TOP + (steps - 1) * TREAD) + 0.15,
        ground = (s: number) => this.ctx.ground(x - ny * s, y + nx * s),
        down = high ? Math.ceil((floor - Math.min(ground(-1), ground(1))) / RISE) * TREAD : 0,
        left = ground(1) < ground(-1);
      for (let s = -0.7 - (left ? 0 : down); s <= 0.7 + (left ? down : 0); s += 0.2)
        for (let d = 0.05; d < out; d += 0.2)
          this.steps.add(square(x - ny * s + nx * d, y + nx * s + ny * d));
    }
  }

  private house(b: Built) {
    const { edges, doors } = this.walls(b),
      signs = b.signs.map((s): { at: XY; w: number } => ({ at: [s.at[0], -s.at[2]], w: s.w }));
    for (const { up, ...d } of doors) {
      const out = TOP + d.steps * TREAD + 0.4,
        line = this.near(d.x + d.nx * 1.4, d.y + d.ny * 1.4);
      if (!line || line.d > 6 || !this.free(d.x + d.nx * out, d.y + d.ny * out)) continue;
      this.doors.push({
        ...d,
        high: up >= HIGH,
        rise: up / Math.max(1, d.steps),
        shop: signs.some((s) => len(s.at[0] - d.x, s.at[1] - d.y) < s.w / 2 + 0.7),
        way: line.way,
        s: line.s,
      });
    }
    for (const e of edges) {
      if (!e.front) continue;
      const nx = e.dy,
        ny = -e.dx;
      const put = (list: Spot[], s: number, out: number, run?: number) => {
        const x = e.a[0] + e.dx * s + nx * out,
          y = e.a[1] + e.dy * s + ny * out,
          line = this.near(x, y);
        if (
          line &&
          line.d < 5 &&
          this.bare(x, y) &&
          !this.doors.some((d) => len(d.x - x, d.y - y) < 1.1)
        )
          list.push({ x, y, nx, ny, way: line.way, s: line.s, run });
      };
      for (const g of signs) {
        const s = (g.at[0] - e.a[0]) * e.dx + (g.at[1] - e.a[1]) * e.dy,
          d = (g.at[0] - e.a[0]) * nx + (g.at[1] - e.a[1]) * ny;
        if (Math.abs(d) < 0.2 && s > 0 && s < e.L)
          for (const k of [-0.3, 0.3]) put(this.windows, s + g.w * k, 0.85);
      }
      if (e.L > 2) {
        put(this.posts, 0.38, 0.2, e.L - 0.76);
        put(this.posts, e.L - 0.38, 0.2, 0.76 - e.L);
      }
    }
  }
}

/** Height of the steps of a door under a point, or `ground` where there are none. */
export function tread(d: Door, x: number, y: number, ground: number) {
  const out = (x - d.x) * d.nx + (y - d.y) * d.ny,
    i = out < TOP ? 0 : Math.ceil((out - TOP) / TREAD);
  if (!d.steps || i >= d.steps || Math.abs((x - d.x) * d.ny - (y - d.y) * d.nx) > 0.75)
    return out < 0 ? d.floor : ground;
  return Math.max(ground, d.floor - d.rise * i - 0.02);
}
/** Where the feet are of someone who sits: how far ahead of the hips, and how far below. */
export interface Seat {
  ahead: number;
  drop: number;
}
/** A seat for someone so tall at a point on a door's sill, with the feet on the step that suits them best, or null where the sill is too low. */
export function perch(
  d: Door,
  x: number,
  y: number,
  tall: number,
  ground: (x: number, y: number) => number,
): Seat | null {
  // Knees are at ease when bent about square.
  let best: Seat | null = null;
  const at = (x - d.x) * d.nx + (y - d.y) * d.ny,
    miss = (s: Seat) => Math.abs(len(s.ahead, s.drop + 0.03 * tall) - 0.31 * tall);
  for (let i = 1; i <= d.steps; i++) {
    const ahead = TOP + TREAD * (i - 1) + 0.16 - at,
      fx = x + d.nx * ahead,
      fy = y + d.ny * ahead,
      s = { ahead, drop: d.floor - tread(d, fx, fy, ground(fx, fy)) };
    if (s.drop > 0.14 * tall && (!best || miss(s) < miss(best))) best = s;
  }
  return best;
}
/** How far out from the wall a door's steps reach. */
export const reach = (d: Door) => (d.steps ? TOP + (d.steps - 1) * TREAD : 0);
