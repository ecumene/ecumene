import type { Street, World, XY } from "../../../data/types";
import type { V3 } from "../../buildings/mesher";
import { resample } from "../../paths";
import { carWireCard } from "./cards";
import type { Pole } from "./lines";
import { SURE } from "./mesh";
import { hanger } from "./poles";
import { joined, type Plan } from "./site";

/** Metres from the rails to the streetcar's wire. */
export const WIRE = 5.7;
/** The streetcars ran from May 1900 to September 1948. */
const FROM = 1900,
  TO = 1949,
  hyp = Math.hypot;

/** Middle of the track, a point for every metre: the Water Street line, and the belt line along Queen's Road, New Gower Street and Adelaide Street until it joins it. */
export function carLines(streets: World["streets"]): { id: "water" | "belt"; pts: XY[] }[] {
  const line = (s: Street) => resample(s.centre, 1).map(([x, y]) => ({ x, y })),
    nearest = (l: XY[], [x, y]: XY) =>
      l.reduce((b, p, i) => (hyp(p[0] - x, p[1] - y) < hyp(l[b][0] - x, l[b][1] - y) ? i : b), 0);
  /** The middle of a street, with its pieces past the edge of the main sheet if there are any. */
  const mid = (id: string, whole = true): XY[] => {
    const own = streets.find((s) => s.id === id);
    return own
      ? joined(
          line(own),
          whole
            ? streets
                .filter(
                  (s) => s !== own && s.name === own.name && s.from < own.to && s.to > own.from,
                )
                .map(line)
            : [],
        ).map(({ x, y }) => [x, y])
      : [];
  };
  /** Round the corner where one line ends and the next begins. */
  const turn = (a: XY[], b: XY[], cut = 11): XY[] => {
    const p = a[a.length - 1 - cut],
      q = b[cut],
      c = b[0];
    return [
      ...a.slice(0, -cut - 1),
      ...Array.from({ length: 17 }, (_, i): XY => {
        const t = i / 16,
          u = 1 - t;
        return [
          u * u * p[0] + 2 * u * t * c[0] + t * t * q[0],
          u * u * p[1] + 2 * u * t * c[1] + t * t * q[1],
        ];
      }),
      ...b.slice(cut + 1),
    ];
  };
  const water = mid("water"),
    queens = mid("gower").reverse(),
    gower = mid("new-gower").reverse(),
    adelaide = mid("adelaide", false);
  if (![water, queens, gower, adelaide].every((l) => l.length > 30)) return [];
  const belt = turn(
    turn(
      turn(
        queens,
        gower.slice(nearest(gower, queens[queens.length - 1]), nearest(gower, adelaide[0]) + 1),
        6,
      ),
      adelaide,
    ),
    water.slice(nearest(water, adelaide[adelaide.length - 1])).slice(0, 14),
  );
  return [
    { id: "water", pts: water },
    { id: "belt", pts: resample(belt, 1) },
  ];
}

interface Hold {
  at: V3;
  /** Metres out of square with the track. */ skew: number;
}

/** The bare wire over the track and the thin ones across the street that carry it, from pole to pole or to an eye in a house wall. */
export function* carWires(plan: Plan, poles: Pole[]): Generator<void> {
  const { year, wires } = plan;
  if (year < FROM || year >= TO) return;
  /** What can hold the wire on one side of the track, with nothing between. */
  const anchor = ([x, h, z]: V3, nx: number, ny: number): Hold | null => {
    let pole: Hold | null = null,
      wall: Hold | null = null,
      near = 13;
    const y = -z,
      high = h + 1.2,
      reaches = (at: V3) => plan.passes(at, [x, h, z], 0.12);
    for (const p of poles) {
      const u = (p.x - x) * nx + (p.y - y) * ny,
        skew = Math.abs((p.y - y) * nx - (p.x - x) * ny),
        at: V3 = [p.x - nx * p.r, Math.min(p.ground + p.h - 0.5, high), -(p.y - ny * p.r)];
      if (u > 2.5 && u < 13 && skew < Math.min(8, pole?.skew ?? 8) && p.h > 6.6 && reaches(at))
        pole = { at, skew };
    }
    if (pole && pole.skew < 4) return pole;
    for (const w of plan.walls) {
      const d = nx * w.nx + ny * w.ny,
        t = ((w.x - x) * w.nx + (w.y - y) * w.ny) / d,
        s = (x + nx * t - w.x) * w.dx + (y + ny * t - w.y) * w.dy;
      if (d > -0.5 || t < 2.5 || t > near || s < 0.3 || s > w.L - 0.3) continue;
      near = t;
      const at: V3 = [x + nx * t, Math.min(high, plan.eave(w, s) - 0.4), -(y + ny * t)];
      wall = at[1] > h + 0.1 && reaches(at) ? { at, skew: 4 } : null;
    }
    return wall ?? pole;
  };
  for (const { id, pts } of carLines(plan.ctx.world.streets)) {
    const card = carWireCard(id),
      end = pts.length - 1,
      way = (i: number) => {
        const a = pts[Math.max(0, i - 2)],
          b = pts[Math.min(end, i + 2)],
          L = hyp(b[0] - a[0], b[1] - a[1]) || 1;
        return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      };
    /** How sharply the track turns within ten metres, and to which side; 0 where it is as good as straight. */
    const bend = pts.map((_, i) => {
      const [ax, ay] = way(Math.max(0, i - 5)),
        [bx, by] = way(Math.min(end, i + 5)),
        v = ax * by - ay * bx;
      return Math.abs(v) > 0.22 ? Math.sign(v) : 0;
    });
    const hung: { p: V3; i: number }[] = [],
      over = (i: number, up = 0): V3 => [pts[i][0], plan.floor(...pts[i]) + WIRE + up, -pts[i][1]],
      run = (i: number) => {
        const p = over(i),
          last = hung.at(-1);
        if (last)
          wires.hang(
            last.p,
            p,
            hyp(p[0] - last.p[0], p[2] - last.p[2]) ** 2 * 0.0002,
            0.005,
            SURE.likely,
          );
        hung.push({ p, i });
      };
    for (let want = 4; want < end - 1;) {
      // On a bend the wire is pulled outwards every few metres; on the straight it is carried from both sides.
      const turn = bend[want],
        reach = turn ? 1 : 9,
        from = hung.at(-1)?.i ?? 0;
      let best: { i: number; ends: V3[] } | null = null,
        cost = 30;
      for (let i = Math.max(from + 4, want - reach); i <= Math.min(end, want + reach); i++) {
        const [dx, dy] = way(i),
          ends = (turn ? [turn] : [1, -1]).map((q) => anchor(over(i, 0.1), dy * q, -dx * q)),
          c = Math.abs(i - want) * 0.25 + ends.reduce((s, e) => s + (e?.skew ?? 20), 0);
        if (c < cost && ends.every((e) => e)) {
          cost = c;
          best = { i, ends: ends.map((e) => e!.at) };
        }
      }
      if (best) {
        const [x, y] = pts[best.i],
          [dx, dy] = way(best.i),
          top = over(best.i, 0.1);
        for (const e of best.ends) wires.hang(e, top, 0.12, 0.0038, SURE.likely);
        run(best.i);
        plan.put("small", hanger(), plan.pose(x, y, dx, dy, { h: top[1] - 0.1 }), SURE.likely);
        plan.tell(x, y, top[1] - 0.2, 0.4, 0.2, card);
      }
      // With nothing near to hold it the wire still follows the track, round a bend and over a rise.
      else if (want - from >= (turn ? 6 : 32)) run(want);
      const at = best?.i ?? want,
        step = best ? (turn ? 6 : 31) : turn ? 2 : 8,
        next = bend.findIndex((v, i) => v !== 0 && i >= at + (best ? 6 : 1));
      want = next < 0 ? at + step : Math.min(at + step, next);
      yield;
    }
    if (id === "belt") run(end);
  }
}
