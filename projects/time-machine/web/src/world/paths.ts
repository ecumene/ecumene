import type { World, XY } from "../data/types";

/** A line people walk or vehicles drive, with a point every couple of metres. `side` is -1 left of the street's centre line, 1 right, 0 in the middle. */
export interface Way {
  id: number;
  street: number;
  kind: "walk" | "drive";
  side: -1 | 0 | 1;
  pts: XY[];
  /** Distance along the line at each point. */ at: number[];
  length: number;
  /** Free width at the narrowest, metres. */ room: number;
  next: Join[];
  prev: Join[];
}
/** Where another way can be joined: `from` its start (going forward) or its end (going backward). */
export interface Join {
  way: number;
  at: number;
  forward: boolean;
}

const STEP = 2;

/**
 * Lines through the streets for one year, measured from the street edges on the plan: a walking line on each side, on the footway where there is
 * one, and driving lines in between. Newfoundland drove on the left until 2 January 1947, so `keep` says which side a direction uses.
 */
export class Paths {
  readonly ways: Way[] = [];
  constructor(
    readonly world: World,
    street: (x: number, y: number) => [number, number],
    clear: (x: number, y: number) => boolean,
    year: number,
  ) {
    const [bx0, by0, bx1, by1] = world.bounds,
      within = (x: number, y: number) => x > bx0 && y > by0 && x < bx1 && y < by1;
    world.streets.forEach((s, i) => {
      if (year < s.from || year >= s.to) return;
      const foot = s.footway.filter(([y]) => y <= year).pop(),
        walk = foot && foot[1] !== "none" ? foot[2] : 0,
        n = i + 1,
        line = resample(s.centre, STEP).filter(([x, y]) => within(x, y));
      if (line.length < 3) return;
      const dir = line.map((_, k) => {
        const a = line[Math.max(0, k - 1)],
          b = line[Math.min(line.length - 1, k + 1)],
          L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as XY;
      });
      // How far each side is open, measured outward from the centre line.
      const reach = (k: number, q: -1 | 1) => {
        const [x, y] = line[k],
          nx = dir[k][1] * q,
          ny = -dir[k][0] * q;
        let d = 0;
        while (d < 14) {
          const px = x + nx * (d + 0.25),
            py = y + ny * (d + 0.25),
            [z, e] = street(px, py);
          if (z === 0 || e < 0.2) break;
          d += 0.25;
        }
        return d;
      };
      // At a crossing the side street looks like open width, so no point may be much wider than its neighbours usually are.
      const usual = (v: number[]) =>
        v.map((d, k) => Math.min(d, median(v.slice(Math.max(0, k - 9), k + 10)) + 0.4));
      const right = usual(line.map((_, k) => reach(k, 1))),
        left = usual(line.map((_, k) => reach(k, -1))),
        narrow = median(right.map((v, k) => v + left[k]));
      const put = (kind: "walk" | "drive", side: -1 | 0 | 1, off: (k: number) => number) => {
        // Smooth the offsets, then break the line wherever it would run into something.
        const o = smooth(
          line.map((_, k) => off(k)),
          3,
        );
        let run: XY[] = [];
        const end = () => {
          if (run.length > 4) {
            const at = [0];
            for (let k = 1; k < run.length; k++)
              at.push(at[k - 1] + Math.hypot(run[k][0] - run[k - 1][0], run[k][1] - run[k - 1][1]));
            this.ways.push({
              id: this.ways.length,
              street: n,
              kind,
              side,
              pts: run,
              at,
              length: at[at.length - 1],
              room: narrow,
              next: [],
              prev: [],
            });
          }
          run = [];
        };
        line.forEach(([x, y], k) => {
          const p: XY = [x + dir[k][1] * o[k], y - dir[k][0] * o[k]];
          if (clear(p[0], p[1])) run.push(p);
          else end();
        });
        end();
      };
      const edge = walk ? walk * 0.55 : 0.75;
      // Where the other half of the same street runs alongside there is no footway between the two.
      const twin = (q: -1 | 1) =>
        line.filter(([x, y], k) =>
          [5, 7, 9].some((d) => {
            const [z] = street(x + dir[k][1] * q * d, y - dir[k][0] * q * d);
            return z > 0 && z !== n && world.streets[z - 1].name === s.name;
          }),
        ).length >
        line.length / 2;
      if (narrow > 5) {
        if (!twin(1)) put("walk", 1, (k) => Math.max(0.6, right[k] - edge));
        if (!twin(-1)) put("walk", -1, (k) => -Math.max(0.6, left[k] - edge));
      } else put("walk", 0, (k) => (right[k] - left[k]) / 2);
      const road = narrow - 2 * walk;
      if (road > 5.4) {
        put("drive", 1, (k) => (right[k] - left[k]) / 2 + Math.min(road / 4, 2.1));
        put("drive", -1, (k) => (right[k] - left[k]) / 2 - Math.min(road / 4, 2.1));
      } else if (narrow > 3) put("drive", 0, (k) => (right[k] - left[k]) / 2);
    });
    this.join();
  }

  /** Link ends that come close to another way of the same kind. */
  private join() {
    for (const w of this.ways)
      for (const end of [0, 1] as const) {
        const p = w.pts[end ? w.pts.length - 1 : 0],
          out: Join[] = [];
        for (const o of this.ways) {
          if (o === w || o.kind !== w.kind) continue;
          let best = Infinity,
            at = 0;
          o.pts.forEach((q, k) => {
            const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
            if (d < best) {
              best = d;
              at = o.at[k];
            }
          });
          if (best > (w.kind === "walk" ? 13 : 11)) continue;
          if (at < o.length - 4) out.push({ way: o.id, at, forward: true });
          if (at > 4) out.push({ way: o.id, at, forward: false });
        }
        w[end ? "next" : "prev"] = out;
      }
  }

  /** Point and direction at a distance along a way. */
  static point(w: Way, s: number): { x: number; y: number; dx: number; dy: number } {
    s = Math.max(0, Math.min(w.length, s));
    let lo = 0,
      hi = w.at.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (w.at[m] <= s) lo = m;
      else hi = m;
    }
    const a = w.pts[lo],
      b = w.pts[hi],
      L = w.at[hi] - w.at[lo] || 1,
      t = (s - w.at[lo]) / L;
    return {
      x: a[0] + (b[0] - a[0]) * t,
      y: a[1] + (b[1] - a[1]) * t,
      dx: (b[0] - a[0]) / L,
      dy: (b[1] - a[1]) / L,
    };
  }
}

/** Which way traffic runs on a driving line: 1 along the street's centre line, -1 against it, 0 either way. */
export const flow = (w: Way, year: number): -1 | 0 | 1 =>
  w.side === 0 ? 0 : ((year >= 1947 ? w.side : -w.side) as -1 | 1);

export function resample(line: XY[], step: number): XY[] {
  const out: XY[] = [line[0]];
  let left = step;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i],
      [bx, by] = line[i + 1],
      L = Math.hypot(bx - ax, by - ay);
    let d = left;
    while (d <= L) {
      out.push([ax + ((bx - ax) * d) / L, ay + ((by - ay) * d) / L]);
      d += step;
    }
    left = d - L;
  }
  return out;
}
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;
const smooth = (v: number[], r: number) =>
  v.map((_, i) => {
    let s = 0,
      n = 0;
    for (let k = Math.max(0, i - r); k <= Math.min(v.length - 1, i + r); k++) {
      s += v[k];
      n++;
    }
    return s / n;
  });
