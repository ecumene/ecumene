import type { XY } from "../../../data/types";
import { rng, type Rng, type V3 } from "../../buildings/mesher";
import type { Ctx } from "../../layer";
import { at, CONCRETE, PLAIN, stand, WOOD, type Pen, type Pose, type RGB } from "./mesh";
import { BEYOND, HOUSE, PAVED, STREET, type Plot } from "./plot";

/** A line on an insurance plan, from scripts/build_yards.py. */
export interface Line {
  year: number;
  block: string;
  kind: "lot" | "street" | "gate" | "bank" | "wall";
  ink: "solid" | "dashed" | "hachures";
  note: string;
  pts: XY[];
}
export type Style =
  | "boards"
  | "palings"
  | "pickets"
  | "sticks"
  | "rails"
  | "chain"
  | "pipe"
  | "wall"
  | "snow";
/** One straight fence. `gate` is how far along it a gate stands, -1 for none; `side` is where its posts are. */
export interface Bar {
  a: XY;
  b: XY;
  gate: number;
  style: Style;
  tall: number;
  side: 1 | -1;
  line: Line | null;
  seed: string;
  tint: RGB;
  paint: number;
}

const pickBy = <T>(r: number, list: [T, number][]) => {
  let s = r * list.reduce((n, v) => n + v[1], 0);
  for (const [v, w] of list) if ((s -= w) <= 0) return v;
  return list[list.length - 1][0];
};
const lerp = (a: XY, b: XY, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const long = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Twice the area of a triangle, with the sign of its turning. */
const area = (p: XY, q: XY, r: XY) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
export const meet = (a: XY, b: XY, c: XY, d: XY) =>
  area(a, b, c) * area(a, b, d) < 0 && area(c, d, a) * area(c, d, b) < 0;

/** The plan each block is fenced by: the one that agrees best with the houses standing now, or the last when none are left. */
export function plansNow(
  ctx: Ctx,
  sheets: Record<string, number[]>,
  year: number,
): Map<string, number> {
  const stand = Map.groupBy(ctx.built(), (b) => b.b.block),
    first = (plan: number) =>
      ({ 1880: 0, 1889: 1885, 1893: 1891, 1914: 1902, 1925: 1920, 1946: 1936, 1968: 1958 })[plan] ??
      plan;
  return new Map(
    Object.entries(sheets).map(([block, plans]) => {
      const near = plans.findLast((p) => first(p) <= year) ?? plans[0],
        fit = (p: number) =>
          (stand.get(block) ?? []).reduce((n, { b }) => n + (b.shown.includes(p) ? 1 : -1), 0) +
          (p === near ? 0.5 : 0);
      return [block, stand.has(block) ? plans.reduce((a, p) => (fit(p) > fit(a) ? p : a)) : near];
    }),
  );
}

const WOODS: [RGB, number, number][] = [
  [[0.215, 0.2, 0.172], 0, 6],
  [[0.115, 0.104, 0.088], 0, 5],
  [[0.058, 0.052, 0.045], 0, 2.5],
  [[0.56, 0.55, 0.5], 0.7, 1.5],
  [[0.17, 0.042, 0.03], 0.74, 1],
  [[0.045, 0.1, 0.065], 0.72, 0.7],
  [[0.4, 0.29, 0.12], 0.7, 0.4],
];
const PICKETS: [RGB, number, number][] = [
  [[0.62, 0.61, 0.57], 0.86, 5],
  [[0.05, 0.11, 0.07], 0.84, 1.5],
  [[0.2, 0.19, 0.16], 0, 1.5],
];
/** What a fence is made of and how it looks. Photographs of the 1940s to 1960s show most of them bare and black with coal smoke, a few white. They show timber rails along the bank of Codner's Lane, and `iron` pipe on a concrete kerb along Livingstone Street. */
function dress(
  r: Rng,
  kind: string,
  L: number,
  year: number,
  iron: boolean,
): Pick<Bar, "style" | "tall" | "tint" | "paint" | "side"> {
  const late = year >= 1950,
    gap = kind === "gate" || (kind === "street" && L < 4.5),
    style: Style =
      kind === "wall" || kind === "snow"
        ? kind
        : kind === "bank"
          ? iron
            ? "pipe"
            : "rails"
          : gap
            ? pickBy(r(), [
                ["boards", 8],
                ["palings", late ? 4 : 2],
              ])
            : year >= 1966
              ? pickBy(r(), [
                  ["chain", kind === "street" ? 5 : 1],
                  ["palings", 4],
                  ["boards", 2],
                  ["pickets", 1],
                ])
              : kind === "street"
                ? pickBy(r(), [
                    ["boards", late ? 2 : 4],
                    ["palings", late ? 6 : 4],
                    ["sticks", year < 1900 ? 3 : 1],
                    ["pickets", 1.2],
                    ["rails", 0.8],
                  ])
                : pickBy(r(), [
                    ["boards", late ? 3 : 6],
                    ["palings", late ? 7 : 4],
                    ["sticks", year < 1900 ? 3 : 1.4],
                  ]);
  const tall = {
    boards: gap ? 1.95 + r() * 0.3 : 1.5 + r() * 0.5,
    palings: 1.2 + r() * 0.4,
    pickets: 0.95 + r() * 0.2,
    sticks: 1.3 + r() * 0.35,
    rails: 1.05,
    chain: 1.8,
    pipe: 1.02,
    wall: 1.3,
    snow: 1.2,
  }[style];
  const [tint, paint] = pickBy(
    r(),
    (style === "pickets" ? PICKETS : kind === "bank" ? WOODS.slice(0, 3) : WOODS).map(
      ([c, p, often]) => [[c, p] as const, often],
    ),
  );
  return { style, tall, tint, paint, side: r() < 0.5 ? 1 : -1 };
}

/** Along New Gower Street below the slope beside City Hall, where snow fences kept children on sleds out of the traffic. */
const SLEDS = {
  from: 1970,
  to: 1975,
  line: [
    [33, 2],
    [58, 49],
  ] as [XY, XY],
};

/** Where fences stand in a year: on the lines of the plan in force, and between backyards where houses meet. */
export function fences(
  ctx: Ctx,
  plot: Plot,
  lines: Line[],
  plans: Map<string, number>,
  year: number,
  winter: boolean,
): Bar[] {
  const out: Bar[] = [],
    cells = new Map<string, XY[]>(),
    key = (x: number, y: number) => `${Math.floor(x / 4)},${Math.floor(y / 4)}`;
  for (const d of plot.doors)
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1]) {
        const k = key(d[0] + i * 4, d[1] + j * 4);
        (cells.get(k) ?? cells.set(k, []).get(k)!).push(d);
      }
  const door = (x: number, y: number) =>
    (cells.get(key(x, y)) ?? []).some((d) => Math.hypot(d[0] - x, d[1] - y) < 0.95);
  const ok = (x: number, y: number) => {
    const w = plot.what(x, y);
    return (
      w !== HOUSE &&
      w !== BEYOND &&
      w !== PAVED &&
      !plot.walked(x, y) &&
      !door(x, y) &&
      (w !== STREET || ctx.street(x, y)[1] < 0.5)
    );
  };
  /** Posts stand on the yard's side of a fence along a street, and its gate swings that way. */
  const inward = (a: XY, b: XY, side: 1 | -1): 1 | -1 => {
    const L = long(a, b),
      m = lerp(a, b, 0.5),
      nx = (b[1] - a[1]) / L,
      ny = -(b[0] - a[0]) / L,
      u = plot.open(m[0] + nx, m[1] + ny),
      v = plot.open(m[0] - nx, m[1] - ny);
    return u === v ? side : u ? 1 : -1;
  };
  /** Neighbouring blocks draw the same edge twice, and a bank is drawn beside the wall that holds it. */
  const double = (p: XY, q: XY) =>
    [0.2, 0.5, 0.8].every((t) =>
      out.some(
        (o) =>
          near(o, ...lerp(p, q, t)) <
          (o.style === "wall" ? 1.8 : o.line?.kind === "bank" ? 1.5 : 0.45),
      ),
    );
  /** A house just behind the line: its steps come down on the strip between, which photographs 10279 and 10280 show open to the street. */
  const stoop = (m: XY, a: XY, b: XY) => {
    const L = long(a, b),
      nx = (b[1] - a[1]) / L,
      ny = -(b[0] - a[0]) / L;
    return [0.4, 0.9, 1.4, 1.9, 2.4, 2.9].some(
      (d) =>
        plot.what(m[0] + nx * d, m[1] + ny * d) === HOUSE ||
        plot.what(m[0] - nx * d, m[1] - ny * d) === HOUSE,
    );
  };
  /** The parts of a line where a fence can stand, run up to the walls at each end. */
  const lay = (a: XY, b: XY, line: Line | null, seed: string, kind: string) => {
    const L = long(a, b),
      n = Math.max(2, Math.ceil(L / 0.2)),
      reach = (t: number, q: number) => {
        for (let d = 0.04; d < 0.45; d += 0.04)
          if (plot.what(...lerp(a, b, t + (q * d) / L)) === HOUSE) return t + (q * (d + 0.02)) / L;
        return t;
      };
    for (let i = 0, s = -1; i <= n + 1; i++) {
      const m = lerp(a, b, i / n),
        good =
          i <= n &&
          (kind === "wall"
            ? plot.what(...m) !== HOUSE
            : ok(...m) && !(kind === "street" && stoop(m, a, b)));
      if (good && s < 0) s = i;
      if (good || s < 0) continue;
      const u = reach(s / n, -1),
        v = reach((i - 1) / n, 1),
        whole = (v - u) * L;
      s = -1;
      if (whole < (kind === "bank" ? 3 : 0.75)) continue;
      const r = rng(seed + Math.round(u * L)),
        look = dress(r, kind, whole, year, line?.year === 1968);
      if (kind === "street" && whole > 9 && r() < (year >= 1950 ? 0.45 : 0.15)) continue;
      // Long fences are made of lengths, so each can be clicked and drawn by itself.
      const parts = Math.max(1, Math.round(whole / 7));
      for (let k = 0; k < parts; k++) {
        const p = lerp(a, b, u + ((v - u) * k) / parts),
          q = lerp(a, b, u + ((v - u) * (k + 1)) / parts);
        if (!out.some((o) => meet(p, q, o.a, o.b)) && !double(p, q))
          out.push({
            a: p,
            b: q,
            gate:
              (kind === "gate" && whole > 1.16) ||
              (kind === "bank" && out.filter((o) => o.line?.kind === "bank").length % 4 === 1)
                ? whole / parts / 2
                : -1,
            line,
            seed: `${seed}${k}`,
            ...look,
            side: inward(p, q, look.side),
          });
      }
    }
  };
  const first = ({ kind }: Line) => (kind === "wall" ? 0 : kind === "bank" ? 1 : 2);
  for (const [i, line] of [...lines.entries()].sort(([, a], [, b]) => first(a) - first(b))) {
    if (
      line.year !== plans.get(line.block) ||
      (line.kind === "bank" && (year < 1920 || year >= 1966 || line.block === "42"))
    )
      continue;
    for (let k = 0; k + 1 < line.pts.length; k++) {
      let [a, b] = [line.pts[k], line.pts[k + 1]];
      const L = long(a, b),
        m = lerp(a, b, 0.5);
      if (L < 0.6) continue;
      // Once houses are pulled down, the fences go with them.
      if (year >= 1958 && line.kind !== "wall" && plot.toWall(...m) > 9) continue;
      // A line along a street is its edge: the fence stands just behind it. A retaining wall stands where the ground begins to fall, clear of the street.
      if (line.kind !== "lot" && line.kind !== "gate") {
        const nx = -(b[1] - a[1]) / L,
          ny = (b[0] - a[0]) / L,
          clear = (d: number) => {
            let n = 0;
            for (let t = 0.05; t < 1; t += 0.1) {
              const x = a[0] + (b[0] - a[0]) * t - nx * d,
                y = a[1] + (b[1] - a[1]) * t - ny * d;
              if (plot.what(x, y) !== STREET && !plot.walked(x, y)) n++;
            }
            return n;
          };
        const q =
          line.kind === "wall"
            ? -[0.6, 0.9, 1.2, 1.5, 1.8, 2.1].reduce((d, e) => (clear(e) > clear(d) ? e : d))
            : plot.open(m[0] + nx * 0.8, m[1] + ny * 0.8)
              ? 0.14
              : -0.14;
        a = [a[0] + nx * q, a[1] + ny * q];
        b = [b[0] + nx * q, b[1] + ny * q];
      }
      lay(a, b, line, `${line.year}${line.block}${i}-${k}`, line.kind);
    }
  }
  if (winter && year >= SLEDS.from && year < SLEDS.to)
    lay(...SLEDS.line, null, "snow fence", "snow");
  // Two houses side by side: a fence from where they meet, out across the yard.
  const share = year < 1900 ? 0.55 : year < 1966 ? 0.7 : 0.8;
  plot.walls.forEach((w, i) => {
    if (w.kind !== "out")
      for (const end of [0, 1]) {
        const p = end ? w.b : w.a,
          v = plot.walls.find(
            (v, j) =>
              j > i &&
              v.built !== w.built &&
              v.kind !== "out" &&
              Math.min(long(v.a, p), long(v.b, p)) < 0.6 &&
              v.n[0] * w.n[0] + v.n[1] * w.n[1] > 0.8,
          );
        if (!v) continue;
        const seed = `party${w.seed}${end}`,
          r = rng(seed);
        if (r() > share) continue;
        const nx = (w.n[0] + v.n[0]) / 2,
          ny = (w.n[1] + v.n[1]) / 2,
          from: XY = [p[0] + nx * 0.12, p[1] + ny * 0.12],
          most = 4 + r() * 5;
        let d = 0.3;
        for (; d < most; d += 0.2) {
          const x = from[0] + nx * d,
            y = from[1] + ny * d;
          if (!plot.open(x, y) || !ok(x, y) || out.some((o) => near(o, x, y) < 0.15)) break;
        }
        if (d > 1.7) lay(from, [from[0] + nx * d, from[1] + ny * d], null, seed, "party");
      }
  });
  return out;
}

/** Distance from a point to a fence. */
export function near(o: { a: XY; b: XY }, x: number, y: number) {
  const dx = o.b[0] - o.a[0],
    dy = o.b[1] - o.a[1],
    t = Math.max(
      0,
      Math.min(1, ((x - o.a[0]) * dx + (y - o.a[1]) * dy) / (dx * dx + dy * dy || 1)),
    );
  return Math.hypot(x - o.a[0] - dx * t, y - o.a[1] - dy * t);
}

const IRON: RGB = [0.05, 0.047, 0.044],
  ZINC: RGB = [0.34, 0.345, 0.35],
  PIPE: RGB = [0.085, 0.087, 0.088],
  SLAT: RGB = [0.3, 0.09, 0.05];
type Ground = (x: number, y: number) => number;

/** Build one fence. `wire` gets the mesh of a chain-link fence, which is seen through. */
export function raise(pen: Pen, wire: Pen, bar: Bar, ground: Ground, year: number) {
  if (bar.style === "wall") {
    retain(pen, bar, ground);
    return;
  }
  const L = long(bar.a, bar.b),
    r = rng(bar.seed),
    old = year >= 1940 ? 1.6 : 1,
    d: XY = [(bar.b[0] - bar.a[0]) / L, (bar.b[1] - bar.a[1]) / L],
    turn = Math.atan2(d[1], d[0]),
    g = (s: number) => ground(bar.a[0] + d[0] * s, bar.a[1] + d[1] * s);
  const { style, tall: H } = bar,
    boards = style === "boards",
    snow = style === "snow",
    squared = boards || !!bar.paint || bar.line?.kind === "bank",
    iron = style === "pipe" || style === "chain",
    lean = iron ? 0 : (r() - 0.5) * 0.16 * old,
    wave = r() * 9,
    sway = (s: number): [number, number] =>
      iron ? [0, 0] : [0, lean + 0.035 * Math.sin(s * 0.9 + wave)];
  const foot = (s: number, off = 0) =>
      stand(
        bar.a[0] + d[0] * s + d[1] * off,
        bar.a[1] + d[1] * s - d[0] * off,
        g(s),
        turn,
        sway(s),
      ),
    wood = (k: number) =>
      pen.ink((snow ? SLAT : bar.tint).map((c) => c * k) as RGB, WOOD, bar.paint * (snow ? 0 : 1));
  const zinc = () =>
      style === "pipe"
        ? pen.ink(PIPE, PLAIN, 0.5, 0.45, 0.3)
        : pen.ink(ZINC, PLAIN, 0.22, 0.45, 0.6),
    up = (s: number, h: number, off: number): V3 => at(foot(s), 0, h, off),
    back = bar.side * 0.06;
  for (const [s0, s1] of bar.gate < 0
    ? [[0, L]]
    : [
        [0, bar.gate - 0.52],
        [bar.gate + 0.52, L],
      ]) {
    if (s1 - s0 < 0.12) continue;
    pen.foot = g((s0 + s1) / 2);
    const n = Math.max(1, Math.round((s1 - s0) / (iron ? 2.6 : 2.1))),
      posts = Array.from(
        { length: n + 1 },
        (_, i) => s0 + ((s1 - s0) * i) / n + (i && i < n && !iron ? (r() - 0.5) * 0.3 : 0),
      );
    for (const s of posts) {
      pen.foot = g(s);
      if (iron) {
        zinc().rod(up(s, -0.1, 0), up(s, H + 0.03, 0), 0.028, 0.028, 6);
        continue;
      }
      wood(0.8 + r() * 0.3).shift(r() * 2, r() * 2);
      const h = style === "rails" ? 1.12 : H - 0.02 - r() * 0.12;
      if (squared)
        pen.box(
          foot(s),
          -0.045,
          0.045,
          -0.12,
          h,
          back - 0.045 + bar.side * 0.045,
          back + 0.045 + bar.side * 0.045,
          "y",
          "y0",
        );
      else
        pen.rod(
          up(s, -0.12, back + bar.side * 0.045),
          up(s, h, back + bar.side * 0.045),
          0.055,
          0.045,
          6,
        );
    }
    for (const h of {
      rails: squared ? [0.28, 0.64, 1] : [0.5, 0.98],
      chain: [H],
      pipe: [0.52, 1],
      snow: [],
    }[style as string] ?? [0.32, H - 0.34])
      for (let i = 0; i < n; i++) {
        pen.foot = g(posts[i]);
        const slack = iron ? 0 : 0.06,
          off = iron ? 0 : back * 0.5,
          a = up(posts[i], h + (r() - 0.5) * slack, off),
          b = up(posts[i + 1], h + (r() - 0.5) * slack, off);
        if (iron) zinc().rod(a, b, 0.021, 0.021, 5, false);
        else {
          wood(0.75 + r() * 0.35).shift(r() * 2, r() * 2);
          if ((style === "rails" && !squared) || style === "sticks") pen.rod(a, b, 0.042, 0.034, 5);
          else pen.beam(a, b, 0.085, 0.04, "x0x1");
        }
      }
    if (style === "rails") continue;
    if (style === "pipe") {
      for (let i = 0; i < n; i++) kerb(pen, bar, d, posts[i], posts[i + 1], ground);
      continue;
    }
    if (style === "chain") {
      for (let i = 0; i < n; i++)
        wire
          .shift(posts[i], 0)
          .face(
            [
              up(posts[i], 0.03, 0.03),
              up(posts[i + 1], 0.03, 0.03),
              up(posts[i + 1], H, 0.03),
              up(posts[i], H, 0.03),
            ],
            [d[0], 0, -d[1]],
          );
      continue;
    }
    let last = 0;
    const front = -bar.side * 0.012,
      rough = { boards: 0.09, pickets: 0.02, snow: 0.02, sticks: 0.34 }[style as string] ?? 0.13;
    for (let s = s0; s < s1 - 0.03;) {
      const w = Math.min(
          boards
            ? 0.12 + r() * 0.09
            : snow
              ? 0.038
              : style === "pickets"
                ? 0.07
                : 0.055 + r() * 0.03,
          s1 - s,
        ),
        gap = boards
          ? r() < 0.1 * old
            ? r() * 0.05
            : r() * 0.012
          : snow
            ? 0.05
            : style === "pickets"
              ? 0.06
              : 0.045 + r() * 0.05;
      last = last * 0.6 + (r() - 0.5) * rough;
      let h = H + last;
      const lost = r();
      if (lost < 0.012 * old && !snow) {
        s += w + gap;
        continue;
      }
      if (lost < 0.035 * old) h *= 0.45 + r() * 0.4;
      const P = foot(s + w / 2),
        k = (0.78 + r() * 0.42) * (r() < 0.04 * old ? 1.5 : 1),
        tip = (r() - 0.5) * 0.02 * old;
      pen.foot = g(s);
      wood(k).shift(r() * 2, r() * 2);
      P.y = [P.y[0] + P.x[0] * tip, P.y[1], P.y[2] + P.x[2] * tip];
      if (style === "sticks")
        pen.rod(
          at(P, 0, -0.06, front),
          at(P, tip * 2, h, front + (r() - 0.5) * 0.05),
          0.02 + r() * 0.012,
          0.011 + r() * 0.006,
          4,
          false,
        );
      else
        slat(pen, P, w, h, front, {
          thick: boards ? 0.024 : 0.019,
          point:
            style === "pickets"
              ? 0.07
              : style === "palings" && bar.seed.length % 3 === 0
                ? 0.05
                : 0,
          rake: (r() - 0.5) * (boards ? 0.03 : 0.015),
          sides: !boards || gap > 0.016 || s <= s0 || s + w + gap >= s1,
        });
      s += w + gap;
    }
    if (snow)
      for (const h of [0.15, 0.6, 1.05])
        pen.ink(IRON, PLAIN, 0.5, 0.6, 0.4).bend(
          posts.map((s) => up(s, h, 0.014)),
          0.004,
          3,
        );
  }
  if (bar.gate >= 0 && !iron && !snow && bar.line?.kind !== "bank")
    gate(pen, bar, foot, ground, wood, r);
}

/** One upright board, flat or pointed at the top. From afar it is a single face; its back and edges only show from close by. */
function slat(
  pen: Pen,
  P: Pose,
  w: number,
  h: number,
  front: number,
  o: { thick: number; point: number; rake: number; sides: boolean },
) {
  const x = w / 2,
    z0 = front - o.thick / 2,
    z1 = front + o.thick / 2,
    y0 = -0.05,
    top: XY[] = o.point
      ? [
          [x, h - o.point],
          [0, h],
          [-x, h - o.point],
        ]
      : [
          [x, h + o.rake],
          [-x, h - o.rake],
        ],
    p = (u: number, v: number, z: number) => at(P, u, v, z),
    end = top.length - 1;
  const one = () =>
      pen.face([p(-x, y0, z1), p(x, y0, z1), ...top.map(([u, v]) => p(u, v, z1))], P.y),
    two = () =>
      pen.face(
        [p(x, y0, z0), p(-x, y0, z0), ...top.toReversed().map(([u, v]) => p(u, v, z0))],
        P.y,
      ),
    [outer, inner] = front > 0 ? [one, two] : [two, one];
  outer();
  pen.detail(() => {
    inner();
    if (o.sides) {
      pen.face([p(x, y0, z1), p(x, y0, z0), p(x, top[0][1], z0), p(x, top[0][1], z1)], P.y);
      pen.face([p(-x, y0, z0), p(-x, y0, z1), p(-x, top[end][1], z1), p(-x, top[end][1], z0)], P.y);
    }
    for (let q = 0; q < end; q++) {
      const [a, b] = [top[q], top[q + 1]];
      pen.face([p(...a, z1), p(...a, z0), p(...b, z0), p(...b, z1)], P.x, 1.1);
    }
  });
}

/** The strip of concrete a pipe railing is set in. */
function kerb(pen: Pen, bar: Bar, d: XY, s0: number, s1: number, ground: Ground) {
  const p = (s: number, off: number, h: number): V3 => {
      const x = bar.a[0] + d[0] * s,
        y = bar.a[1] + d[1] * s;
      return [x + d[1] * off, ground(x, y) + h, -(y - d[0] * off)];
    },
    dir: V3 = [d[0], 0, -d[1]],
    w = 0.12,
    h = 0.2;
  pen.ink([0.85, 0.84, 0.8], CONCRETE).shift(s0, 0);
  pen.face([p(s0, w, -0.5), p(s1, w, -0.5), p(s1, w, h), p(s0, w, h)], dir);
  pen.face([p(s1, -w, -0.5), p(s0, -w, -0.5), p(s0, -w, h), p(s1, -w, h)], dir);
  pen.face([p(s0, w, h), p(s1, w, h), p(s1, -w, h), p(s0, -w, h)], dir);
}

/** A concrete wall that holds up a street, cast in lengths, with a pipe rail along its top. */
function retain(pen: Pen, bar: Bar, ground: Ground) {
  const L = long(bar.a, bar.b),
    d: XY = [(bar.b[0] - bar.a[0]) / L, (bar.b[1] - bar.a[1]) / L],
    n = Math.max(1, Math.round(L / 2.4)),
    dir: V3 = [d[0], 0, -d[1]],
    r = rng(bar.seed);
  // Lines were drawn so that the ground falls to their right.
  const spot = (s: number, off: number): XY => [
      bar.a[0] + d[0] * s + d[1] * off,
      bar.a[1] + d[1] * s - d[0] * off,
    ],
    top = (s: number) => Math.max(ground(...spot(s, -0.2)), ground(...spot(s, -1.3))) + 0.26,
    low = (s: number) => Math.min(ground(...spot(s, 0.3)), ground(...spot(s, 0))) - 0.35;
  const p = (s: number, off: number, h: number): V3 => {
    const [x, y] = spot(s, off);
    return [x, h, -y];
  };
  for (let i = 0; i < n; i++) {
    const a = (L * i) / n + (i ? 0.008 : 0),
      b = (L * (i + 1)) / n,
      w = 0.15,
      ta = top(a),
      tb = top(b),
      k = 0.62 + r() * 0.22;
    pen.foot = low((a + b) / 2) + 0.35;
    pen.ink([k, k * 0.985, k * 0.95], CONCRETE).shift(r() * 2, r() * 2);
    pen.face([p(a, w, low(a)), p(b, w, low(b)), p(b, w, tb), p(a, w, ta)], dir);
    pen.face([p(b, -w, low(b)), p(a, -w, low(a)), p(a, -w, ta), p(b, -w, tb)], dir);
    pen.face([p(a, w, ta), p(b, w, tb), p(b, -w, tb), p(a, -w, ta)], dir, 1.1);
    pen.foot = -1e9;
    pen.ink(PIPE, PLAIN, 0.5, 0.45, 0.3);
    pen.rod(p(a, 0, ta - 0.05), p(a, 0, ta + 0.99), 0.03, 0.03, 6);
    if (i === n - 1) pen.rod(p(b, 0, tb - 0.05), p(b, 0, tb + 0.99), 0.03, 0.03, 6);
    for (const h of [0.5, 0.96]) pen.rod(p(a, 0, ta + h), p(b, 0, tb + h), 0.024, 0.024, 6, false);
  }
}

/** Two posts and a boarded leaf that stands open into the yard. */
function gate(
  pen: Pen,
  bar: Bar,
  foot: (s: number, off?: number) => Pose,
  ground: Ground,
  wood: (k: number) => Pen,
  r: Rng,
) {
  const H = Math.max(1.15, Math.min(1.95, bar.tall)),
    hinge = r() < 0.5 ? -1 : 1;
  for (const q of [-1, 1]) {
    const P = foot(bar.gate + q * 0.52);
    pen.foot = P.o[1];
    wood(0.85)
      .shift(r(), r())
      .box(P, -0.06, 0.06, -0.15, H + 0.12 + r() * 0.05, -0.06, 0.06, "y", "y0");
  }
  if (bar.line?.kind === "gate" || H > 1.85)
    wood(0.8).beam(
      at(foot(bar.gate - 0.56), 0, H + 0.12, 0),
      at(foot(bar.gate + 0.56), 0, H + 0.12, 0),
      0.09,
      0.1,
    );
  const base = foot(bar.gate + hinge * 0.46),
    w = 0.9,
    n = 6,
    open = (deg: number, side: number) => {
      const t = (deg * Math.PI) / 180,
        c = -hinge * Math.cos(t),
        q = Math.sin(t) * side,
        x: V3 = [base.x[0] * c + base.z[0] * q, 0, base.x[2] * c + base.z[2] * q],
        leaf: Pose = { o: base.o, x, y: [0, 1, 0], z: [-x[2], 0, x[0]] },
        far = at(leaf, w, 0, 0);
      return { leaf, lift: Math.max(0.05, ground(far[0], -far[2]) + 0.05 - base.o[1]) };
    };
  // On a bank a leaf can only swing where the ground falls away or lies level, or it stays nearly shut.
  const want = 62 + r() * 50,
    { leaf, lift } = [
      open(want, bar.side),
      open(want * 0.6, bar.side),
      open(want, -bar.side),
      open(24, bar.side),
      open(12, bar.side),
    ].reduce((a, b) => (b.lift < a.lift - 0.1 ? b : a));
  for (let i = 0; i < n; i++) {
    const a = (w * i) / n + 0.006,
      b = (w * (i + 1)) / n - 0.004,
      h = H - 0.03 - r() * 0.04;
    wood(0.8 + r() * 0.35)
      .shift(r() * 2, r() * 2)
      .face(
        [
          at(leaf, a, lift, 0.034),
          at(leaf, b, lift, 0.034),
          at(leaf, b, h, 0.034),
          at(leaf, a, h, 0.034),
        ],
        leaf.y,
      );
    pen.detail(() => pen.box(leaf, a, b, lift, h, 0.012, 0.034, "y", "y0z1"));
  }
  for (const h of [lift + 0.22, H - 0.3])
    wood(0.8)
      .shift(r(), r())
      .box(leaf, 0.02, w - 0.02, h, h + 0.1, -0.014, 0.012, "x");
  wood(0.78).beam(
    at(leaf, 0.06, lift + 0.3, -0.002),
    at(leaf, w - 0.08, H - 0.3, -0.002),
    0.09,
    0.022,
  );
  pen.ink(IRON, PLAIN, 0.65, 0.7, 0.3);
  for (const h of [lift + 0.27, H - 0.25])
    pen.box(leaf, -0.03, 0.34, h - 0.018, h + 0.018, 0.034, 0.039, "x", "z0");
  pen.box(leaf, w - 0.1, w - 0.02, H * 0.55, H * 0.55 + 0.03, 0.034, 0.05, "x", "z0");
}
