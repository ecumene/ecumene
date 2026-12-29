import type { Building, World, XY } from "./types";

/** One place that stood on a piece of ground, and when. `b` is the last form it had there. */
export interface Stood {
  place: string;
  block: string;
  from: number;
  to: number;
  b: Building;
}

const main = (b: Building) => (b.parts.find((p) => p.kind === "main") ?? b.parts[0]).poly;
const boxes = new WeakMap<Building, [number, number, number, number]>();
const box = (b: Building) => {
  let v = boxes.get(b);
  if (!v) {
    const P = main(b),
      x = P.map((p) => p[0]),
      y = P.map((p) => p[1]);
    boxes.set(b, (v = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]));
  }
  return v;
};
const within = (P: XY[], x: number, y: number) => {
  let odd = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [a, b] = P[i],
      [c, d] = P[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) odd = !odd;
  }
  return odd;
};

/** Points spread evenly over a building's floor, and how much ground each stands for. */
function spread(b: Building): [XY[], number] {
  const [x0, y0, x1, y1] = box(b),
    P = main(b),
    step = Math.max(0.8, Math.sqrt(((x1 - x0) * (y1 - y0)) / 900)),
    out: XY[] = [];
  for (let x = x0 + step / 2; x < x1; x += step)
    for (let y = y0 + step / 2; y < y1; y += step) if (within(P, x, y)) out.push([x, y]);
  return [out, step * step];
}

/** What stood on the ground of a building, or on one spot, before the year and after it: the latest first, then the next to come. */
export function onGround(
  world: World,
  spot: Building | XY,
  year: number,
): { before: Stood[]; after: Stood[] } {
  const own = Array.isArray(spot) ? null : spot,
    [pts, each] = own ? spread(own) : [[spot as XY], 1],
    from = own ? own.from : year,
    to = own ? own.to : year + 1,
    [x0, y0, x1, y1] = own ? box(own) : [...pts[0], ...pts[0]],
    met = new Map<string, Stood>();
  for (const b of world.buildings) {
    if (b === own || b.place === own?.place || (b.to > from && b.from < to)) continue;
    const q = box(b);
    if (q[0] > x1 || q[2] < x0 || q[1] > y1 || q[3] < y0) continue;
    const P = main(b),
      n = pts.reduce((k, p) => k + (within(P, p[0], p[1]) ? 1 : 0), 0);
    if (!n || (own && n * each < 7)) continue;
    const key = `${b.place} ${b.to <= from}`,
      had = met.get(key);
    if (!had) met.set(key, { place: b.place, block: b.block, from: b.from, to: b.to, b });
    else {
      if (b.to > had.to) had.b = b;
      had.from = Math.min(had.from, b.from);
      had.to = Math.max(had.to, b.to);
    }
  }
  const all = [...met.values()];
  return {
    before: all.filter((s) => s.to <= from).sort((a, b) => b.to - a.to),
    after: all.filter((s) => s.from >= to).sort((a, b) => a.from - b.from),
  };
}
