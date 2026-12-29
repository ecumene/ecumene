import type { Street, XY } from "../../../data/types";
import { rng, type V3 } from "../../buildings/mesher";
import type { Ctx } from "../../layer";
import { resample } from "../../paths";
import type { Card } from "./cards";
import { CONCRETE, EARTH, PLAIN, type Pen, type RGB } from "./mesh";
import type { Props } from "./props";
import type { Tree } from "./trees";

/** Streets that had lines on them, the first year of any, and the year yellow took the place of white down the middle. */
const MAIN =
    /^(New Gower Street|Water Street|Duckworth Street|Queen’s Road|Barter’s Hill|Harbour Drive)$/,
  FIRST = 1950,
  YELLOW = 1971,
  ISLAND = 1975;
const WHITE: RGB = [0.5, 0.495, 0.47],
  GOLD: RGB = [0.52, 0.3, 0.035],
  TAR: RGB = [0.115, 0.113, 0.11];
const SEEN = [{ id: "look-hf613" }];
const LINES: Card = {
  title: "Lines on the road",
  basis: "guess",
  cites: SEEN,
  text: (y) =>
    y < YELLOW
      ? "White lines down the middle of the busy streets. That this street had them in these years is a guess, and so is the year they turned yellow."
      : "A photograph of about 1980 shows yellow lines on the patched asphalt of New Gower Street. How they ran here is partly a guess.",
};
const CROSSING: Card = {
  title: "Crossing",
  basis: "guess",
  cites: SEEN,
  text: "Two white lines across the road, as a photograph of New Gower Street of about 1980 shows them. Which corners had them, and from what year, is a guess.",
};
const MIDDLE: Card = {
  title: "Island in New Gower Street",
  basis: "photo",
  cites: SEEN,
  text: "A photograph of about 1980 shows the widened street as two one-way roads, with islands of grass and concrete between them. Where they lie comes from today’s map.",
};

const hyp = Math.hypot,
  turn = ([x, y]: XY): XY => [y, -x];
const along = (l: XY[]): XY[] =>
  l.map((_, k) => {
    const a = l[Math.max(0, k - 2)],
      b = l[Math.min(l.length - 1, k + 2)],
      L = hyp(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  });
interface Line {
  s: Street;
  n: number;
  walk: number;
  pts: XY[];
  dir: XY[];
  /** In the middle of a crossing, by point. */ met: boolean[];
}

/** What was painted on the paved streets, and the island that parts the two halves of New Gower Street. */
export class Roads {
  readonly trees: Tree[] = [];
  private r = rng("paint");
  constructor(
    private ctx: Ctx,
    private props: Props,
    private ground: (x: number, y: number) => number,
    private pen: (x: number, y: number) => Pen,
    private year: number,
    private box: [number, number, number, number],
  ) {}

  *lay() {
    const { ctx, year } = this;
    if (year < FIRST) return;
    const streets = ctx.world.streets
        .map((s, i) => ({ s, n: i + 1 }))
        .filter(({ s }) => year >= s.from && year < s.to && s.name && s.kind === "street"),
      spine = new Map(streets.map(({ s, n }) => [n, resample(s.centre, 2)]));
    const line = (s: Street, n: number, pts: XY[]): Line => {
      const walk = s.footway.filter(([y]) => y <= year).pop()?.[2] ?? 0,
        near = streets.filter((o) => o.s.name !== s.name && o.s.half > 2.6);
      return {
        s,
        n,
        walk,
        pts,
        dir: along(pts),
        met: pts.map(([x, y]) =>
          near.some((o) => {
            const w = Math.max(2.4, o.s.half - 1.4);
            return spine.get(o.n)!.some((q) => hyp(q[0] - x, q[1] - y) < w);
          }),
        ),
      };
    };
    // The middle of a two-way street lies between the lines its traffic follows; the halves of New Gower Street have lines of their own.
    const twin = streets.filter(({ s }) => year >= ISLAND && s.name === "New Gower Street"),
      all: Line[] = twin.map(({ s, n }) => line(s, n, resample(s.centre, 1)));
    for (const w of ctx.paths().ways) {
      const s = ctx.world.streets[w.street - 1];
      if (
        w.kind !== "drive" ||
        w.side !== 1 ||
        !MAIN.test(s.name) ||
        twin.some((t) => t.n === w.street) ||
        s.surface.filter(([y]) => y <= year).pop()?.[1] !== "asphalt"
      )
        continue;
      const walk = s.footway.filter(([y]) => y <= year).pop()?.[2] ?? 0,
        off = Math.min((w.room - 2 * walk) / 4, 2.1),
        pts = resample(w.pts, 1),
        dir = along(pts);
      all.push(
        line(
          s,
          w.street,
          pts.map(([x, y], k): XY => [x - dir[k][1] * off, y + dir[k][0] * off]),
        ),
      );
    }
    yield;
    for (const l of all) {
      const split = twin.some((t) => t.n === l.n);
      this.middle(l, split);
      yield;
      this.corners(l, split);
      yield;
    }
    for (const { s, n } of streets)
      if (!MAIN.test(s.name) && year >= 1958) {
        this.stops(line(s, n, resample(s.centre, 1)), all);
      }
    yield;
    if (all.length > 1 && twin.length > 1) this.island(all[1], all[0]);
  }

  private inside([x, y]: XY) {
    const [x0, y0, x1, y1] = this.box;
    return x > x0 && y > y0 && x < x1 && y < y1;
  }
  /** Paint from a to b, worn by the wheels that cross it. */
  private stripe(a: XY, b: XY, wide: number, c: RGB, wear = 0.35) {
    if (!this.inside(a) || !this.inside(b)) return;
    const L = hyp(b[0] - a[0], b[1] - a[1]),
      n = Math.max(1, Math.round(L / 0.9)),
      d: XY = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
      q = turn(d),
      { ground, r } = this;
    for (let i = 0; i < n; i++) {
      const k = 1 - wear * (0.35 + 0.65 * r()) - (r() < 0.12 ? wear : 0),
        at = (t: number, w: number): V3 => {
          const x = a[0] + d[0] * L * t + q[0] * w,
            y = a[1] + d[1] * L * t + q[1] * w;
          return [x, ground(x, y) + 0.014, -y];
        },
        pen = this.pen(a[0] + d[0] * L * ((i + 0.5) / n), a[1] + d[1] * L * ((i + 0.5) / n));
      if (k < 0.2) continue;
      pen.foot = -1e9;
      pen
        .ink([0, 1, 2].map((e) => TAR[e] + (c[e] - TAR[e]) * k) as RGB, PLAIN, 0, 0.8)
        .face(
          [
            at(i / n, wide / 2),
            at((i + 1) / n, wide / 2),
            at((i + 1) / n, -wide / 2),
            at(i / n, -wide / 2),
          ],
          [d[0], 0, -d[1]],
        );
    }
  }
  private card(a: XY, b: XY, half: number, card: Card) {
    const L = hyp(b[0] - a[0], b[1] - a[1]) || 1,
      q: XY = [((b[1] - a[1]) / L) * half, (-(b[0] - a[0]) / L) * half],
      x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2;
    this.props.things.push({
      kind: "site",
      x,
      y,
      r: 0,
      low: this.ground(x, y),
      tall: 0,
      solid: false,
      card,
      poly: [
        [a[0] + q[0], a[1] + q[1]],
        [b[0] + q[0], b[1] + q[1]],
        [b[0] - q[0], b[1] - q[1]],
        [a[0] - q[0], a[1] - q[1]],
      ],
    });
  }

  /** Down the middle: broken white, later unbroken yellow; between two lanes that go the same way broken white. */
  private middle({ pts, met }: Line, split: boolean) {
    const solid = this.year >= YELLOW && !split,
      c = solid ? GOLD : WHITE,
      [dash, gap] = split ? [3, 6] : [3, 4];
    let run = 0;
    for (let k = 0; k + 1 < pts.length; k++) {
      if (met[k] || met[k + 1]) {
        run = 0;
        continue;
      }
      if (solid || run % (dash + gap) < dash) {
        this.stripe(pts[k], pts[k + 1], 0.12, c);
        if (run % 6 === 0 && this.inside(pts[k]))
          this.card(pts[k], pts[Math.min(pts.length - 1, k + 3)], 0.25, LINES);
      }
      run++;
    }
  }
  /** How far the asphalt goes to one side of a point: to the kerb, or to the island. */
  private reach(p: XY, q: XY, walk: number, most: number) {
    for (let d = 1; d < most; d += 0.2) {
      const [z, e] = this.ctx.street(p[0] + q[0] * d, p[1] + q[1] * d);
      if (!z || e < walk + 0.12) return d - 0.15;
    }
    return most;
  }

  /** Two lines for people to cross between wherever a street runs in, and arrows on the way there. */
  private corners({ pts, dir, met, walk }: Line, split: boolean) {
    if (this.year < 1956) return;
    for (let k = 4; k < pts.length - 4; k++) {
      const into = !met[k] && met[k + 1],
        out = met[k] && !met[k + 1];
      if (!into && !out) continue;
      const s = into ? -1 : 1,
        base = k + (into ? 0 : 1);
      for (const e of [1, 3.4]) {
        const i = Math.round(base + s * e);
        if (!pts[i] || met[i]) continue;
        const p = pts[i],
          q = turn(dir[i]),
          a = this.reach(p, q, walk, split ? 3.6 : 8),
          b = this.reach(p, [-q[0], -q[1]], walk, split ? 3.6 : 8);
        this.stripe(
          [p[0] + q[0] * a, p[1] + q[1] * a],
          [p[0] - q[0] * b, p[1] - q[1] * b],
          0.2,
          WHITE,
          0.45,
        );
      }
      const i = Math.round(base + s * 2.2),
        p = pts[i];
      if (p && this.inside(p)) {
        const q = turn(dir[i]);
        this.card(
          [p[0] + q[0] * 4, p[1] + q[1] * 4],
          [p[0] - q[0] * 4, p[1] - q[1] * 4],
          1.4,
          CROSSING,
        );
      }
      if (!split || !into) continue;
      const j = k - 14;
      if (j < 2 || met[j]) continue;
      const d = dir[j],
        q = turn(d);
      for (const side of [-1.75, 1.75])
        this.arrow([pts[j][0] + q[0] * side, pts[j][1] + q[1] * side], d);
    }
  }
  private arrow(p: XY, d: XY) {
    const q = turn(d),
      at = (u: number, w: number): V3 => {
        const x = p[0] + d[0] * u + q[0] * w,
          y = p[1] + d[1] * u + q[1] * w;
        return [x, this.ground(x, y) + 0.014, -y];
      };
    if (!this.inside(p)) return;
    this.stripe(p, [p[0] + d[0] * 1.9, p[1] + d[1] * 1.9], 0.16, WHITE, 0.4);
    const pen = this.pen(...p);
    pen
      .ink([0.4, 0.395, 0.375], PLAIN, 0, 0.8)
      .face([at(1.9, 0.42), at(2.9, 0), at(1.9, -0.42)], [d[0], 0, -d[1]]);
  }

  /** A bar where a side street must wait, on the side its traffic comes down. */
  private stops({ pts, dir, walk }: Line, mains: Line[]) {
    if (pts.length < 8) return;
    const near = (p: XY) =>
      mains.some((m) =>
        m.pts.some((q) => hyp(q[0] - p[0], q[1] - p[1]) < m.s.half - m.walk * 0.4 + 1.2),
      );
    for (let k = 1; k + 1 < pts.length; k++)
      for (const s of [1, -1]) {
        if (near(pts[k]) || !near(pts[k + s])) continue;
        const d: XY = [dir[k][0] * s, dir[k][1] * s],
          q = turn(d),
          a = this.reach(pts[k], q, walk, 5);
        if (a > 1.4)
          this.stripe(
            [pts[k][0] + q[0] * 0.2, pts[k][1] + q[1] * 0.2],
            [pts[k][0] + q[0] * a, pts[k][1] + q[1] * a],
            0.38,
            WHITE,
            0.45,
          );
      }
  }

  /** Kerbs with grass between them, wherever the two halves lie far enough apart and no street comes in. */
  private island(a: Line, b: Line) {
    const shut = (k: number) => a.met.slice(Math.max(0, k - 5), k + 6).some(Boolean);
    let run: { p: XY; d: XY; w: number }[] = [];
    const end = () => {
      if (run.length > 6) this.kerbed(run);
      run = [];
    };
    a.pts.forEach((p, k) => {
      let best = 99,
        at = 0;
      b.pts.forEach((q, i) => {
        const d = hyp(q[0] - p[0], q[1] - p[1]);
        if (d < best) {
          best = d;
          at = i;
        }
      });
      const w = Math.min(2.6, best / 2 - 3.85);
      if (w < 0.42 || best > 16 || shut(k) || b.met[at] || !this.inside(p)) return end();
      run.push({ p: [(p[0] + b.pts[at][0]) / 2, (p[1] + b.pts[at][1]) / 2], d: a.dir[k], w });
    });
    end();
  }
  private kerbed(run: { p: XY; d: XY; w: number }[]) {
    const { ground, year } = this,
      last = run.length - 1,
      wide = (i: number) => run[i].w * Math.min(1, Math.sqrt((Math.min(i, last - i) + 0.12) / 2.2)),
      grass = Math.max(...run.map((s) => s.w)) > 0.62;
    const at = (i: number, k: number, up: number): V3 => {
      const { p, d } = run[i],
        q = turn(d),
        w = wide(i),
        o = k * w,
        x = p[0] + q[0] * o,
        y = p[1] + q[1] * o;
      return [x, ground(x, y) + up, -y];
    };
    for (let i = 0; i < last; i++) {
      const pen = this.pen(...run[i].p),
        f = (k0: number, u0: number, k1: number, u1: number) =>
          pen.face(
            [at(i, k0, u0), at(i + 1, k0, u0), at(i + 1, k1, u1), at(i, k1, u1)],
            [run[i].d[0], 0, -run[i].d[1]],
          ),
        e = Math.max(0.2, 1 - 0.17 / Math.max(0.2, wide(i)));
      pen.foot = -1e9;
      pen.shift(i, 0).ink([0.36, 0.35, 0.325], CONCRETE);
      f(1, -0.2, 1, 0.14);
      f(1, 0.14, e, 0.155);
      f(-e, 0.155, -1, 0.14);
      f(-1, 0.14, -1, -0.2);
      if (grass) pen.ink([0.21, 0.3, 0.085], EARTH);
      f(e, grass ? 0.13 : 0.155, -e, grass ? 0.13 : 0.155);
      if (i % 9 === 0) this.card(run[i].p, run[Math.min(last, i + 9)].p, run[i].w, MIDDLE);
      if (grass && year >= 1985 && i > 5 && i < last - 5 && i % 13 === 6)
        this.trees.push({
          x: run[i].p[0],
          y: run[i].p[1],
          tall: 3.1 + Math.min(2.4, (year - 1985) * 0.2) + this.r() * 0.8,
          seed: i,
          kind: "island",
        });
    }
  }
}
