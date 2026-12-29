import * as THREE from "three";

import { TODAY } from "../../data/known";
import { loadCity, type Blank, type City } from "../../data/today";
import type { XY } from "../../data/types";
import { pending } from "../../engine/materials";
import type { Hub } from "../../engine/viewer";
import { inside, pushOut } from "../buildings/occupancy";
import type { Ctx, Layer } from "../layer";
import { Boxes } from "./boxes";
import { Lattice } from "./lattice";
import { Letters } from "./letters";
import { MAP, Roads } from "./roads";

/** How far the hills reach that are always there, west, south, east and north. Beyond them lies the rest of the city. */
const HILLS = [-3950, -3870, 4242, 4322];
/** Radius of the sheet of plan round a place, metres. */
const SHEET = 105;
/** How far from the place the line goes round its road, metres. */
const ROAD = 900;
/** The least height of the ground, in metres, on which somebody can walk out in the city: lower down is the harbour. */
const SHORE = 0.35;
/** Side of the squares in which houses are looked for near a building of the site, metres. */
const SQUARE = 32,
  square = (x: number, y: number) => Math.floor(x / SQUARE) * 65536 + Math.floor(y / SQUARE);
/** The squares that a rectangle touches. */
function* squares(x0: number, y0: number, x1: number, y1: number) {
  for (let i = Math.floor(x0 / SQUARE); i <= Math.floor(x1 / SQUARE); i++)
    for (let j = Math.floor(y0 / SQUARE); j <= Math.floor(y1 / SQUARE); j++) yield i * 65536 + j;
}
/** Points on an even grid over a box of the map, three or more each way. */
function over(c: City, i: number): XY[] {
  const [n, m] = [c.a[i], c.b[i]].map((half) => Math.max(3, Math.min(20, Math.round(half / 2)))),
    out: XY[] = [];
  for (let p = 0; p < n; p++)
    for (let q = 0; q < m; q++) {
      const a = ((2 * p + 1) / n - 1) * c.a[i],
        b = ((2 * q + 1) / m - 1) * c.b[i];
      out.push([c.x[i] + a * c.cos[i] - b * c.sin[i], c.y[i] + a * c.sin[i] + b * c.cos[i]]);
    }
  return out;
}
const frame = (ring: XY[]): [number, number, number, number] => {
  const xs = ring.map((p) => p[0]),
    ys = ring.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
/** Points on an even grid within an outline. */
function under(ring: XY[]): XY[] {
  const [x0, y0, x1, y1] = frame(ring),
    step = Math.max(0.8, Math.sqrt((x1 - x0) * (y1 - y0)) / 10),
    out: XY[] = [];
  for (let x = x0 + step / 2; x < x1; x += step)
    for (let y = y0 + step / 2; y < y1; y += step) if (inside(ring, x, y)) out.push([x, y]);
  return out;
}

/**
 * Today's map of the whole city: a box for every house, and the roads painted on the ground. From the year the map was made on it stands in for all that the site has not looked up;
 * where the site has buildings of its own, those stay. It is fetched when a year of it is first shown, or when somebody looks for an address.
 */
export class Today implements Layer {
  readonly group = new THREE.Group();
  city: City | null = null;
  /** Whether the map is shown now. */
  on = false;
  private year = 0;
  private boxes: Boxes | null = null;
  private roads: Roads | null = null;
  private letters: Letters | null = null;
  private opening: Promise<City> | null = null;
  private wide: Lattice | null = null;
  private near: Lattice | null = null;
  private outer: Promise<void> | null = null;
  private beyond = false;
  /** When the land beyond the hills may be asked for again after it did not come, and how often it did not. */
  private again = 0;
  private failed = 0;
  /** The place nobody has looked up that is gone round, and how much of its sheet of plan is there. */
  private place: Blank | null = null;
  private laid = 0;
  /** For each house that is left out, the points at which the site has something of its own. */
  private shared = new Map<number, XY[]>();

  constructor(private ctx: Ctx) {}

  setYear(year: number) {
    this.year = year;
    if (year >= TODAY && !this.city)
      pending.push(
        this.open().then(
          () => {},
          (e) => console.warn("No map of today", e),
        ),
      );
    this.show();
  }

  /** Fetch the map and put it up. */
  open(): Promise<City> {
    return (this.opening ??= (async () => {
      const city = await loadCity();
      this.own(city);
      this.boxes = new Boxes(city);
      this.boxes.group.visible = false;
      this.letters = new Letters(city, this.ground);
      this.group.add(this.boxes.group, this.letters.mesh);
      this.roads = new Roads(city);
      this.city = city;
      this.ctx.lie = this.ground;
      await this.letters.cut();
      this.show();
      return city;
    })().catch((e) => {
      this.opening = null;
      throw e;
    }));
  }

  private show() {
    const on = !!this.city && this.year >= TODAY;
    if (on === this.on) return;
    this.on = on;
    MAP.uToday.value = on ? 1 : 0;
    this.boxes!.group.visible = this.letters!.mesh.visible = on;
    this.ctx.far?.plain(!on);
    this.ctx.shadows();
  }

  /** Leave out the houses where the site has a building or a landmark of its own: those that stand on one for a good part, and those that cover most of one. */
  private own(city: City) {
    const { far, taken, world } = this.ctx,
      mine: { rings: XY[][]; mark: number }[] = [
        ...world.buildings
          .filter((b) => TODAY >= b.from && TODAY < b.to)
          .map((b) => ({
            rings: b.parts.filter((p) => p.kind !== "out").map((p) => p.poly),
            mark: 1,
          })),
        ...(far?.outlines(TODAY) ?? []).map((ring) => ({ rings: [ring], mark: 2 })),
      ];
    const near = new Set(
        mine.flatMap(({ rings }) => rings.flatMap((r) => [...squares(...frame(r))])),
      ),
      there = new Map<number, number[]>();
    const leave = (i: number, mark: number, at: XY[]) => {
      city.hidden.fill(mark, ...city.span(i));
      this.shared.set(i, at);
    };
    for (let i = 0, end = 0; i < city.marks.length; i = end) {
      end = city.span(i)[1];
      let close = false;
      for (let k = i; k < end; k++) {
        const e = Math.hypot(city.a[k], city.b[k]);
        for (const s of squares(city.x[k] - e, city.y[k] - e, city.x[k] + e, city.y[k] + e))
          if (near.has(s)) {
            close = true;
            const l = there.get(s);
            if (l) l.push(k);
            else there.set(s, [k]);
          }
      }
      if (!close) continue;
      // Each part of a house counts as much as the ground it takes up, and then again all alike, because a small part can be all that the site has.
      const own: XY[] = [],
        great: XY[] = [];
      let ground = 0,
        held = 0,
        parts = 0;
      for (let k = i; k < end; k++) {
        const all = over(city, k),
          size = city.a[k] * city.b[k];
        let n = 0;
        for (const p of all) {
          const mark = taken(...p, TODAY) ? own : far?.covers(...p, TODAY) ? great : null;
          if (mark) {
            mark.push(p);
            n++;
          }
        }
        ground += size;
        held += (size * n) / all.length;
        parts += n / all.length;
      }
      if (held > ground * 0.35 || parts > (end - i) * 0.35)
        leave(i, great.length > own.length ? 2 : 1, [...own, ...great]);
    }
    for (const { rings, mark } of mine) {
      const all = rings.flatMap(under),
        on = new Map<number, XY[]>();
      for (const p of all)
        for (const h of new Set(
          (there.get(square(...p)) ?? [])
            .filter((k) => city.on(k, ...p))
            .map((k) => city.span(k)[0]),
        )) {
          const l = on.get(h);
          if (l) l.push(p);
          else on.set(h, [p]);
        }
      for (const [h, at] of on)
        if (at.length > all.length / 2 && !city.hidden[h]) leave(h, mark, at);
    }
  }
  /** Points at which to ask what the site has at a place: the place itself first, and for a house that is left out those that it shares with the site, the nearest first. */
  at(b: Blank): XY[] {
    return b.kind !== "address" && b.kind !== "house"
      ? []
      : [
          [b.x, b.y],
          ...[...(this.shared.get(b.house) ?? [])].sort(
            (p, q) => Math.hypot(p[0] - b.x, p[1] - b.y) - Math.hypot(q[0] - b.x, q[1] - b.y),
          ),
        ];
  }

  /** Whether a point lies in the square of the detailed ground. */
  square(x: number, y: number) {
    const { x0, y0, step, nx, ny } = this.ctx.heights.grid;
    return x > x0 && y > y0 && x < x0 + step * (nx - 1) && y < y0 + step * (ny - 1);
  }
  /** Height of the ground anywhere, as far as it is known. */
  ground = (x: number, y: number) => {
    if (this.square(x, y)) return this.ctx.floor(x, y);
    const near = this.near?.at(x, y) ?? NaN,
      h = near === near ? near : (this.lie()?.at(x, y) ?? NaN);
    return h === h ? h : this.ctx.floor(x, y);
  };
  /** Heights of the whole country, coarse, for flying over it. */
  private lie() {
    if (!this.wide && this.ctx.far && this.city) {
      const [x0, y0, x1, y1] = this.city.info.frame;
      this.ctx.far.lay(
        (this.wide = new Lattice(
          x0,
          y0,
          40,
          Math.ceil((x1 - x0) / 40) + 1,
          Math.ceil((y1 - y0) / 40) + 1,
        )),
      );
    }
    return this.wide;
  }

  /** Get a place ready to be looked at: its roads, the lie of the land, and the ground itself when it is beyond the hills. */
  async look(x: number, y: number) {
    if (!this.city) return;
    const [a, b, c, d] = HILLS,
      far = Math.min(x - a, y - b, c - x, d - y) < 1200;
    this.roads!.look(x, y);
    if (this.ctx.engine.still) this.roads!.work(1e6);
    if (far && !this.beyond && (this.outer || performance.now() > this.again))
      await (this.outer ??= Promise.resolve(this.ctx.far?.beyond(this.city.info.land)).then(
        () => {
          this.beyond = true;
          this.wide = this.near = null;
        },
        (e) => {
          console.warn("No land beyond the hills", e);
          this.outer = null;
          this.again = performance.now() + Math.min(60000, 2000 * 2 ** this.failed++);
        },
      ));
    if (
      !this.near ||
      Math.abs(x - this.near.x0 - 600) > 300 ||
      Math.abs(y - this.near.y0 - 600) > 300
    )
      this.ctx.far?.lay(
        (this.near = new Lattice(Math.round(x) - 600, Math.round(y) - 600, 4, 301, 301)),
      );
    if (this.on) this.letters!.look(x, y, this.place ? SHEET - 6 : 0, this.place);
  }

  /** Lay the sheet of plan round a place, or take it away. The lettering is done again for it, because names are dark on paper and pale on tar. */
  mark(b: Blank | null) {
    this.place = b;
    if (b) MAP.uSheet.value.set(b.x, b.y, SHEET, this.laid);
    if (this.boxes) this.boxes.u.uChosen.value = b ? b.house : -1;
    if (!this.on) this.letters?.forget();
    else if (b) this.letters?.look(b.x, b.y, SHEET - 6, b, true);
    else this.letters?.again();
  }
  /** Whether the visitor may go out into the city now. */
  outside(on: boolean) {
    this.ctx.far?.outside(on);
  }
  /** The house under the pointer. */
  point(house: number) {
    if (this.boxes) this.boxes.u.uOver.value = house;
  }

  tick(dt: number) {
    this.roads?.work(6);
    const want = this.place && this.on ? 1 : 0;
    this.laid = this.ctx.engine.still ? want : this.laid + (want - this.laid) * Math.min(1, dt * 4);
    if (Math.abs(want - this.laid) < 0.004) this.laid = want;
    MAP.uSheet.value.w = this.laid;
  }

  /** The first house along a ray that no hill hides, as its first box, and how far off it is. A landmark counts, though its box is not drawn. */
  house(o: THREE.Vector3, d: THREE.Vector3, far: number) {
    if (!this.on) return null;
    const hit = this.city!.pick([o.x, -o.z, o.y], [d.x, -d.z, d.y], far);
    if (!hit) return null;
    for (let t = 12; t < hit.away - 6; t += Math.max(6, t * 0.03))
      if (o.y + d.y * t < this.ground(o.x + d.x * t, -o.z - d.z * t) - 1) return null;
    return { house: this.city!.span(hit.box)[0], away: hit.away };
  }

  /** What the site tells about the landmark at a place, if there is one. */
  known(b: Blank) {
    for (const [x, y] of this.at(b)) {
      const l = this.ctx.far?.covers(x, y, TODAY);
      if (l) return l;
    }
    return null;
  }
  /** The landmark in place of a house, if there is one. */
  great(house: number) {
    return this.city!.hidden[house] === 2 ? this.known(this.city!.house(house)) : null;
  }
  /** What to go round at a place: its house with some of the street, or the spot on the road. */
  hub(b: Blank): Hub {
    // What lies on the ground is seen from higher up, so that no house stands before it.
    const c = this.city!;
    if (b.house < 0)
      return {
        x: b.x,
        y: b.y,
        z: this.ground(b.x, b.y) + 2,
        r: b.kind === "road" ? 80 : 26,
        h: 4,
        down: b.kind === "road" ? -34 : -55,
      };
    const [f, t] = c.span(b.house),
      all = Array.from({ length: t - f }, (_, k) => c.corners(f + k)).flat(),
      xs = all.map((p) => p[0]),
      ys = all.map((p) => p[1]),
      [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    let low = Infinity,
      high = -Infinity;
    for (let i = f; i < t; i++) {
      low = Math.min(low, c.z[i] - c.drop[i]);
      high = Math.max(high, c.z[i] + c.h[i]);
    }
    return {
      x: (x0 + x1) / 2,
      y: (y0 + y1) / 2,
      z: (low + high) / 2,
      r: Math.max(24, Math.hypot(x1 - x0, y1 - y0) / 2 + 12),
      h: (high - low) / 2,
      near: Math.hypot(x1 - x0, y1 - y0) / 2,
    };
  }
  /** The house nearest to a point, within the length of a street. */
  nearest(x: number, y: number): Blank | null {
    const c = this.city!;
    let best = -1,
      near = 150;
    for (const { from, to, box } of c.cells)
      if (x > box[0] - near && y > box[1] - near && x < box[3] + near && y < box[4] + near)
        for (let i = from; i < to; i++) {
          const d = Math.hypot(c.x[i] - x, c.y[i] - y);
          if (d < near && !c.hidden[i]) {
            near = d;
            best = i;
          }
        }
    return best < 0 ? null : c.house(best);
  }
  /** Compass bearing in which one looks at the front of a place. */
  facing(b: Blank) {
    const c = this.city!;
    if (b.house >= 0) {
      const i =
          b.address >= 0 && !c.loose(b.address) ? Math.max(b.house, c.boxAt(b.x, b.y)) : b.house,
        [fx, fy] = c.front(i);
      return (Math.atan2(-fx, -fy) * 180) / Math.PI;
    }
    const r = c.roadBy(b.x, b.y, 40);
    return r ? (Math.atan2(-r.uy, r.ux) * 180) / Math.PI : 0;
  }
  /** What the line goes round at a place: the walls and roofs of its house from the ground up, or the road where there is no house. Null when the map has neither. */
  shape(b: Blank): THREE.BufferGeometry | null {
    const c = this.city!,
      pos: number[] = [],
      quad = (p: number[][]) => {
        for (const k of [0, 1, 2, 0, 2, 3]) pos.push(...p[k]);
      },
      [f, t] = b.house < 0 ? [0, 0] : c.span(b.house);
    if (b.house < 0)
      for (let r = 0; r < c.name.length; r++)
        if (c.info.names[c.name[r]] === b.street)
          for (let i = c.start[r]; i + 1 < c.start[r + 1]; i++) {
            const [ax, ay, bx, by] = [c.rx[i], c.ry[i], c.rx[i + 1], c.ry[i + 1]],
              L = Math.hypot(bx - ax, by - ay);
            if (
              Math.min(Math.hypot(ax - b.x, ay - b.y), Math.hypot(bx - b.x, by - b.y)) > ROAD ||
              L < 0.1
            )
              continue;
            // In steps, because the road goes up and down with the ground, and a little past each corner, so that no notch is left there.
            const w = c.half[r],
              ux = (bx - ax) / L,
              uy = (by - ay) / L,
              n = Math.ceil(L / 12),
              rim = (k: number, s: number) => {
                const d = k === 0 ? -w * 0.4 : k === n ? L + w * 0.4 : (L * k) / n,
                  x = ax + ux * d - uy * w * s,
                  y = ay + uy * d + ux * w * s;
                return [x, this.ground(x, y) + 0.1, -y];
              };
            for (let k = 0; k < n; k++)
              quad([rim(k, -1), rim(k + 1, -1), rim(k + 1, 1), rim(k, 1)]);
          }
    for (let i = f; i < t; i++) {
      const ring = c.corners(i),
        top = c.z[i] + c.h[i],
        up = ring.map(([x, y]) => [x, top, -y]),
        foot = ring.map(([x, y]) => [x, Math.min(top, this.ground(x, y)), -y]);
      quad(up);
      ring.forEach((_, k) => quad([foot[k], foot[(k + 1) % 4], up[(k + 1) % 4], up[k]]));
    }
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeBoundingBox();
    return g;
  }

  /** Whether a house of the map stands at a point. */
  stands(x: number, y: number) {
    return this.on && this.city!.round(x, y, 0.05).length > 0;
  }
  /** Keep somebody who walks out of the houses, and far out of the harbour too: that ends at the nearest shore. */
  clear(x: number, y: number, r: number): [number, number] {
    if (!this.on) return [x, y];
    const [a, b] = pushOut(
      this.city!.round(x, y, r + 0.3).map((i) => this.city!.corners(i)),
      x,
      y,
      r,
    );
    if (this.square(a, b) || this.ground(a, b) > SHORE) return [a, b];
    for (let far = 0.3; far < 900; far *= 1.3)
      for (let k = 0; k < 24; k++) {
        const t = (k * Math.PI) / 12,
          u = a + Math.cos(t) * far,
          v = b + Math.sin(t) * far;
        if (this.ground(u, v) > SHORE && !this.stands(u, v)) return [u, v];
      }
    return [a, b];
  }
}
