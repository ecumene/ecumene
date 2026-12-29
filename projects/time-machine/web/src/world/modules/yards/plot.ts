import type { XY } from "../../../data/types";
import { pending } from "../../../engine/materials";
import type { Built } from "../../buildings/house";
import type { Ctx } from "../../layer";

export const YARD = 0,
  STREET = 1,
  HOUSE = 2,
  BEYOND = 3,
  PAVED = 4;
/** The land this module looks after: everything north-west of Water Street. South of it lie the wharves. */
const X0 = -142,
  Y0 = -166,
  X1 = 192,
  Y1 = 202,
  WATER: [XY, XY] = [
    [54, -200],
    [228, 104],
  ];
export const CELL = 0.25;
const NX = Math.round((X1 - X0) / CELL),
  NY = Math.round((Y1 - Y0) / CELL);

/** Which open ground is paved for cars. The street module does not say, so this looks in the picture it paints the ground from. */
export class Paved {
  private px: Uint8ClampedArray | null = null;
  private w = 0;
  private h = 0;
  private file = "";
  constructor(private ctx: Ctx) {}

  /** Fetch the picture of a year. Before 1975 nothing is paved but streets, and there is nothing to wait for. */
  setYear(year: number) {
    const file = this.ctx.world.ground?.maps.findLast(([y]) => y <= year && y >= 1975)?.[1] ?? "";
    if (file === this.file) return;
    this.file = file;
    this.px = null;
    if (!file) return;
    pending.push(
      (async () => {
        const im = await createImageBitmap(await (await fetch(`data/${file}`)).blob(), {
            colorSpaceConversion: "none",
            premultiplyAlpha: "none",
          }),
          c = new OffscreenCanvas(im.width, im.height).getContext("2d", {
            willReadFrequently: true,
          })!;
        c.drawImage(im, 0, 0);
        if (this.file === file) {
          this.w = im.width;
          this.h = im.height;
          this.px = c.getImageData(0, 0, im.width, im.height).data;
        }
        im.close();
      })().catch((e) => {
        console.warn("Paved ground", e);
        this.file = "";
      }),
    );
  }
  get ready() {
    return !this.file || !!this.px;
  }
  at(x: number, y: number) {
    const k = this.code(x, y);
    return k === LOT || k === SQUARE;
  }
  /** Laid with concrete for people on foot. */
  square(x: number, y: number) {
    return this.code(x, y) === SQUARE;
  }
  private code(x: number, y: number) {
    const { px, w, h } = this,
      box = this.ctx.world.ground?.box;
    if (!px || !box) return 0;
    const u = (x - box[0]) / (box[2] - box[0]),
      v = (box[3] - y) / (box[3] - box[1]);
    return u >= 0 && v >= 0 && u < 1 && v < 1
      ? px[(Math.floor(v * h) * w + Math.floor(u * w)) * 4 + 2]
      : 0;
  }
}
const LOT = 252,
  SQUARE = 254;

/** Outline of a wall that looks onto open ground: from a to b, with n pointing away from the house. */
export interface Wall {
  a: XY;
  b: XY;
  L: number;
  d: XY;
  n: XY;
  built: Built;
  kind: "main" | "ext" | "out";
  use: string;
  eave: number;
  seed: string;
}

/** What covers the ground, in quarter metres: houses, streets, open yard, and what has been put there since. */
export class Plot {
  readonly kind = new Uint8Array(NX * NY);
  /** Distance to the nearest wall in 1/40 m, up to 25 m. */
  private wall = new Uint16Array(NX * NY);
  /** 1 where something stands, 2 near a door or a walking line, 3 on the walking line itself. */
  readonly used = new Uint8Array(NX * NY);
  readonly walls: Wall[] = [];
  doors: XY[] = [];

  constructor(
    private ctx: Ctx,
    readonly built: Built[],
    readonly paved: Paved,
  ) {}

  private k(x: number, y: number) {
    const i = Math.floor((x - X0) / CELL),
      j = Math.floor((y - Y0) / CELL);
    return i < 0 || j < 0 || i >= NX || j >= NY ? -1 : j * NX + i;
  }
  what(x: number, y: number) {
    const k = this.k(x, y);
    return k < 0 ? BEYOND : this.kind[k];
  }
  toWall(x: number, y: number) {
    const k = this.k(x, y);
    return k < 0 ? 0 : this.wall[k] / 40;
  }
  /** Something stands here, or people pass. */
  busy(x: number, y: number) {
    const k = this.k(x, y);
    return k < 0 || this.used[k] === 1 || this.used[k] === 3;
  }
  /** Something stands here, or it is by a door, a gate or a walking line. */
  near(x: number, y: number) {
    const k = this.k(x, y);
    return k < 0 || this.used[k] > 0;
  }
  /** Open ground that a person can walk over. */
  pass(x: number, y: number) {
    const k = this.k(x, y);
    return k >= 0 && (this.kind[k] === YARD || this.kind[k] === PAVED) && this.used[k] !== 1;
  }
  walked(x: number, y: number) {
    const k = this.k(x, y);
    return k >= 0 && this.used[k] === 3;
  }
  open(x: number, y: number) {
    const k = this.k(x, y);
    return k >= 0 && this.kind[k] === YARD;
  }

  /** Read the town, a few rows at a time. */
  *scan() {
    const { ctx, kind, wall, paved } = this,
      [[ax, ay], [bx, by]] = WATER;
    for (let j = 0, k = 0; j < NY; j++) {
      const y = Y0 + (j + 0.5) * CELL;
      for (let i = 0; i < NX; i++, k++) {
        const x = X0 + (i + 0.5) * CELL;
        kind[k] = ctx.street(x, y)[0]
          ? STREET
          : (bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0
            ? BEYOND
            : paved.at(x, y)
              ? PAVED
              : YARD;
      }
      if (j % 12 === 11) yield;
    }
    wall.fill(1000);
    for (const b of this.built)
      for (const p of b.b.parts) {
        this.fill(p.poly, (k) => {
          kind[k] = HOUSE;
          wall[k] = 0;
        });
      }
    yield;
    const near = (k: number, o: number, d: number) => {
      const v = wall[o] + d;
      if (v < wall[k]) wall[k] = v;
    };
    for (let j = 1; j < NY - 1; j++) {
      for (let i = 1, k = j * NX + 1; i < NX - 1; i++, k++)
        if (wall[k]) {
          near(k, k - 1, 10);
          near(k, k - NX, 10);
          near(k, k - NX - 1, 14);
          near(k, k - NX + 1, 14);
        }
      if (j % 90 === 0) yield;
    }
    for (let j = NY - 2; j > 0; j--) {
      for (let i = NX - 2, k = j * NX + i; i > 0; i--, k--)
        if (wall[k]) {
          near(k, k + 1, 10);
          near(k, k + NX, 10);
          near(k, k + NX + 1, 14);
          near(k, k + NX - 1, 14);
        }
      if (j % 90 === 0) yield;
    }
    this.doors = this.built.flatMap((b) => b.doors.map((d): XY => [d[0], -d[2]]));
    // Stables, stores and sheds have a wide door in the middle of the front.
    for (const b of this.built)
      for (const p of b.b.parts)
        if (
          p.kind === "main" &&
          (p.use === "stable" || p.use === "warehouse" || p.walls === "shed")
        )
          for (const e of p.front) {
            const a = p.poly[e],
              c = p.poly[(e + 1) % p.poly.length],
              L = Math.hypot(c[0] - a[0], c[1] - a[1]),
              at = (d: number): XY => [
                (a[0] + c[0]) / 2 + ((c[1] - a[1]) / L) * d,
                (a[1] + c[1]) / 2 - ((c[0] - a[0]) / L) * d,
              ];
            this.doors.push(at(0.4));
            this.stamp(at(0.9), 1.3, 2);
          }
    for (const d of this.doors) this.stamp(d, 0.85, 2);
    for (const w of ctx.paths().ways)
      for (const p of w.pts) {
        this.stamp(p, 0.8, 2);
        this.stamp(p, 0.4, 3);
      }
    yield;
    for (const b of this.built) {
      for (const p of b.b.parts)
        p.poly.forEach((a, i) => {
          const c = p.poly[(i + 1) % p.poly.length],
            L = Math.hypot(c[0] - a[0], c[1] - a[1]);
          if (L < 1.1 || p.front.includes(i)) return;
          const d: XY = [(c[0] - a[0]) / L, (c[1] - a[1]) / L],
            n: XY = [d[1], -d[0]];
          let free = 0;
          for (let t = 0.1; t < 1; t += 0.2)
            if (this.open(a[0] + d[0] * L * t + n[0] * 0.7, a[1] + d[1] * L * t + n[1] * 0.7))
              free++;
          if (free >= 3)
            this.walls.push({
              a,
              b: c,
              L,
              d,
              n,
              built: b,
              kind: p.kind,
              use: p.use,
              eave: b.top,
              seed: `${b.b.place}${p.kind}${i}${Math.round(L * 4)}`,
            });
        });
    }
  }

  /** Every cell whose middle lies inside a polygon. */
  fill(poly: XY[], f: (k: number) => void) {
    const ys = poly.map((p) => p[1]),
      j0 = Math.max(0, Math.floor((Math.min(...ys) - Y0) / CELL)),
      j1 = Math.min(NY - 1, Math.ceil((Math.max(...ys) - Y0) / CELL));
    for (let j = j0; j <= j1; j++) {
      const y = Y0 + (j + 0.5) * CELL,
        cut: number[] = [];
      poly.forEach(([ax, ay], i) => {
        const [bx, by] = poly[(i + 1) % poly.length];
        if (ay > y !== by > y) cut.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      });
      cut.sort((a, b) => a - b);
      for (let c = 0; c + 1 < cut.length; c += 2)
        for (
          let i = Math.max(0, Math.ceil((cut[c] - X0) / CELL - 0.5)),
            e = Math.min(NX - 1, Math.floor((cut[c + 1] - X0) / CELL - 0.5));
          i <= e;
          i++
        )
          f(j * NX + i);
    }
  }
  private round([x, y]: XY, r: number, f: (k: number) => boolean) {
    const i0 = Math.max(0, Math.floor((x - r - X0) / CELL)),
      i1 = Math.min(NX - 1, Math.floor((x + r - X0) / CELL)),
      j0 = Math.max(0, Math.floor((y - r - Y0) / CELL)),
      j1 = Math.min(NY - 1, Math.floor((y + r - Y0) / CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        if (
          Math.hypot(X0 + (i + 0.5) * CELL - x, Y0 + (j + 0.5) * CELL - y) <= r + 0.09 &&
          !f(j * NX + i)
        )
          return false;
    return true;
  }
  /** What stands somewhere counts for more than a way past it. */
  stamp(p: XY, r: number, v = 1) {
    this.round(p, r, (k) => {
      if (this.used[k] !== 1) this.used[k] = v === 1 ? 1 : Math.max(this.used[k], v);
      return true;
    });
  }
  /** Open yard with nothing on it and nobody passing, for a round thing. */
  free(p: XY, r: number) {
    return (
      this.k(p[0], p[1]) >= 0 && this.round(p, r, (k) => this.kind[k] === YARD && !this.used[k])
    );
  }
  /** The same for a rectangle along a direction: w long, d deep, middle at p. */
  freeBox(p: XY, d: XY, w: number, deep: number, on = YARD) {
    return this.box(p, d, w, deep, (k) => k >= 0 && this.kind[k] === on && !this.used[k]);
  }
  stampBox(p: XY, d: XY, w: number, deep: number) {
    this.box(p, d, w, deep, (k) => {
      if (k >= 0) this.used[k] = 1;
      return true;
    });
  }
  private box(p: XY, d: XY, w: number, deep: number, f: (k: number) => boolean) {
    const nu = Math.max(1, Math.ceil(w / 0.2)),
      nv = Math.max(1, Math.ceil(deep / 0.2));
    for (let a = 0; a <= nu; a++)
      for (let b = 0; b <= nv; b++) {
        const u = (a / nu - 0.5) * w,
          v = (b / nv - 0.5) * deep;
        if (!f(this.k(p[0] + d[0] * u - d[1] * v, p[1] + d[1] * u + d[0] * v))) return false;
      }
    return true;
  }

  /**
   * Make sure nobody is shut in. `bars` are the fences as pieces from a to b; this returns, for each, how far along it a gate must stand.
   * Everything a walker can reach from the streets is flooded; a yard left dry gets a gate in a fence between it and the wet side.
   */
  *gates(bars: { a: XY; b: XY; gate: number }[]) {
    const { kind, wall } = this,
      mark = new Uint8Array(NX * NY),
      stack: number[] = [],
      seen: number[] = []; // 1 fence, 2 reached, 3 too small to matter
    for (const { a, b, gate } of bars) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.ceil(L / 0.12);
      for (let i = 0; i <= n; i++) {
        const s = (i / n) * L;
        if (gate >= 0 && Math.abs(s - gate) < 0.6) continue;
        const k = this.k(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
        if (k > NX && k < NX * (NY - 1)) for (const o of [0, 1, -1, NX, -NX]) mark[k + o] = 1;
      }
    }
    const pass = (k: number) =>
        !mark[k] && kind[k] !== HOUSE && kind[k] !== BEYOND && wall[k] >= 12,
      flood = function* (v: number) {
        let n = 0;
        while (stack.length) {
          const k = stack.pop()!;
          n++;
          for (const o of [1, -1, NX, -NX]) {
            const q = k + o;
            if (q > NX && q < NX * (NY - 1) && pass(q)) {
              mark[q] = v;
              stack.push(q);
              if (v === 3) seen.push(q);
            }
          }
          if (n % 40000 === 0) yield n;
        }
        return n;
      };
    for (let k = NX + 1; k < NX * (NY - 1); k++)
      if (kind[k] === STREET && pass(k)) {
        mark[k] = 2;
        if ([1, -1, NX, -NX].some((o) => kind[k + o] === YARD || kind[k + o] === PAVED))
          stack.push(k);
      }
    yield;
    yield* flood(2);
    for (let again = true, turn = 0; again && turn < 12; turn++) {
      again = false;
      for (const bar of bars) {
        const { a, b } = bar,
          L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (bar.gate >= 0 || L < 1.5) continue;
        const d: XY = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
          fit: [number, number][] = [];
        for (let s = 0.75; s <= L - 0.7; s += 0.25) {
          const side = [1, -1].map((q) =>
              this.k(a[0] + d[0] * s - d[1] * 0.75 * q, a[1] + d[1] * s + d[0] * 0.75 * q),
            ),
            m = side.map((k) => (k < 0 ? 9 : pass(k) ? 0 : mark[k]));
          if (m.includes(2) && m.includes(0)) fit.push([s, side[m.indexOf(0)]]);
        }
        if (!fit.length) continue;
        // Gates hang near one end of a fence more often than in the middle.
        const [s, k] = fit[Math.min(fit.length - 1, Math.floor(fit.length * 0.18))];
        mark[k] = 3;
        stack.push(k);
        seen.length = 0;
        seen.push(k);
        let n = 0;
        const run = flood(3);
        for (let r = run.next(); ; r = run.next()) {
          if (r.done) {
            n = r.value;
            break;
          }
          yield;
        }
        if (n * CELL * CELL < 1.6) continue;
        bar.gate = s;
        again = true;
        for (const q of seen) mark[q] = 2;
        yield;
      }
    }
  }
}
