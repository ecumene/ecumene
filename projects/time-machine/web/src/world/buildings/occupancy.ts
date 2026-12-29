import type { XY } from "../../data/types";

/** Which building covers a point. Used to keep windows off party walls and people off houses. */
export class Occupancy<T> {
  private cells = new Map<string, { poly: XY[]; tag: T }[]>();
  constructor(private cell = 6) {}
  add(poly: XY[], tag: T) {
    const xs = poly.map((p) => p[0]),
      ys = poly.map((p) => p[1]),
      c = this.cell,
      item = { poly, tag };
    for (let i = Math.floor(Math.min(...xs) / c); i <= Math.floor(Math.max(...xs) / c); i++)
      for (let j = Math.floor(Math.min(...ys) / c); j <= Math.floor(Math.max(...ys) / c); j++) {
        const k = `${i},${j}`;
        (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(item);
      }
  }
  *near(x: number, y: number) {
    yield* this.cells.get(`${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`) ?? [];
  }
  find(x: number, y: number, ok: (tag: T) => boolean = () => true): T | undefined {
    for (const { poly, tag } of this.near(x, y)) if (ok(tag) && inside(poly, x, y)) return tag;
    return undefined;
  }
}

export function inside(poly: XY[], x: number, y: number) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i],
      [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

/** Move a circle of radius r out of every polygon it touches. */
export function pushOut(polys: Iterable<XY[]>, x: number, y: number, r: number): XY {
  const list = [...polys];
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const poly of list) {
      let best = Infinity,
        bx = 0,
        by = 0,
        nx = 0,
        ny = 0;
      for (let i = 0; i < poly.length; i++) {
        const [ax, ay] = poly[i],
          [cx, cy] = poly[(i + 1) % poly.length],
          dx = cx - ax,
          dy = cy - ay,
          L = dx * dx + dy * dy || 1,
          t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)),
          px = ax + dx * t,
          py = ay + dy * t,
          d = Math.hypot(x - px, y - py);
        if (d < best) {
          best = d;
          bx = px;
          by = py;
          const k = Math.sqrt(L);
          nx = dy / k;
          ny = -dx / k;
        }
      }
      const within = inside(poly, x, y);
      if (!within && best >= r) continue;
      moved = true;
      if (within || best < 1e-4) {
        x = bx + nx * r;
        y = by + ny * r;
      } else {
        x = bx + ((x - bx) / best) * r;
        y = by + ((y - by) / best) * r;
      }
    }
    if (!moved) break;
  }
  return [x, y];
}
