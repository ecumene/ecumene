import type { Building, Cite, XY } from "../../../data/types";
import { rng, type Rng, type V3 } from "../../buildings/mesher";
import type { Ctx } from "../../layer";
import { bus } from "./bus";
import type { Card } from "./cards";
import { colour, type Cars, type Parked } from "./cars";
import { CONCRETE, PLAIN, stand, type Pen, type Pose, type RGB } from "./mesh";
import { PAVED, YARD, type Plot } from "./plot";
import { inside, type Props } from "./props";
import type { Cover } from "./soil";
import { rock } from "./things";

/** Ground covered evenly with something, and how thickly; `over` covers paving as well. */
export interface Sheet {
  poly: XY[];
  what: Cover;
  k: number;
  over?: boolean;
}

/** The way New Gower Street runs, in radians from east. Lots between it and George Street follow it. */
const ALONG = 1.094;
/** Rough parking where the hillside was cleared, as a photograph stamped February 1967 shows it. Corners from the street uphill. */
const HILL = {
  from: 1966,
  to: 1970,
  poly: [
    [12, -53],
    [35, -8],
    [9, 7],
    [-18, 20],
    [-43, -18],
    [-13, -60],
  ] as XY[],
  full: 0.66,
};
/** Where the buses stood: middle of the first, and the step to the next. */
const BUSES = {
  from: 1960,
  to: 1975,
  first: [23.5, -105.3] as XY,
  step: [1.73, 3.27] as XY,
  count: 4,
  heading: ALONG - Math.PI / 2,
};
/** Paved, but for people on foot: the corner between the arena and City Hall, where the letters of the city's name stand now. */
const WALKED: { from: number; poly: XY[] }[] = [
  {
    from: 2001,
    poly: [
      [-44, -92],
      [-22, -92],
      [2, -66],
      [-10, -44],
      [-34, -58],
    ],
  },
];
/** The arena's building site: ground was broken in October 1998 and it opened in May 2001. */
const PITS: { from: number; to: number; poly: XY[] }[] = [
  {
    from: 1999,
    to: 2001,
    poly: [
      [-62, -154],
      [-36, -98],
      [-43, -70],
      [-72, -54],
      [-100, -62],
      [-137, -122],
      [-120, -158],
      [-90, -171],
    ],
  },
];
/** How much of the bare ground is still to be seen, years after the house has gone. */
const BARE: [number, number][] = [
  [0, 1],
  [4, 0.9],
  [9, 0.72],
  [13, 0.5],
  [22, 0],
];
const fade = (age: number) => {
  const i = BARE.findIndex(([a]) => a > age);
  if (i < 1) return i < 0 ? 0 : 1;
  const [a, p] = BARE[i - 1],
    [b, q] = BARE[i];
  return p + ((q - p) * (age - a)) / (b - a);
};

const LOT: Card = {
  title: "Car park on cleared ground",
  basis: "photo",
  cites: [{ id: "phyne-2014" }],
  text: "The last house between here and Livingstone Street was gone before the end of 1966. A city photograph stamped February 1967 shows the bare gravel packed with cars, before City Hall was built. Number, makes and colours are typical, not recorded.",
};
const MODERN: Card = {
  title: "Car park",
  basis: "guess",
  text: "Today’s map shows open paved ground here, where houses and shops stood. How many cars were on it in these years is a guess.",
};
const LEFT: Card = {
  title: "Front steps",
  basis: "guess",
  text: "Concrete steps left standing where a house was pulled down. City photographs show the cleared lots strewn with stones; that steps were left here is a guess.",
};

const DECKED: Card = {
  title: "City Hall’s car park",
  basis: "likely",
  cites: [{ id: "look-hf613" }, { id: "city-air" }],
  text: "Cars stand on the open decks beside City Hall on a photograph of about 1980 and on the air photographs since 2003. How many there were, and which ones, is a guess.",
};
/** Rows of bays on the open decks beside City Hall: years, height above the sea, the middle of the first line, which way the row runs, how many bays and how full. */
const BAY = 2.65,
  UP = Math.atan2(55.5, 28.5),
  DECKS: {
    from: number;
    to: number;
    h: number;
    foot: XY;
    turn: number;
    bays: number;
    full: number;
  }[] = [
    {
      from: 1970,
      to: 1999,
      h: 19.02,
      foot: [-2.1, 16.6],
      turn: Math.atan2(76.2, 32),
      bays: 28,
      full: 0.5,
    },
    {
      from: 1970,
      to: 1999,
      h: 19.02,
      foot: [-19.6, 25.5],
      turn: Math.atan2(73.3, 36.5),
      bays: 28,
      full: 0.35,
    },
    { from: 1999, to: 2028, h: 21.76, foot: [17.65, 31.7], turn: UP, bays: 21, full: 0.7 },
    { from: 1999, to: 2028, h: 24.63, foot: [13.75, 35.4], turn: UP, bays: 19, full: 0.36 },
    {
      from: 1999,
      to: 2028,
      h: 24.63,
      foot: [-20.1, 51.8],
      turn: Math.atan2(54.5, 27.3),
      bays: 19,
      full: 0.22,
    },
  ];

/** What came after the houses: bare sites, cars left on them, buses, car parks. */
export class Late {
  readonly sheets: Sheet[] = [];
  readonly parked: Parked[] = [];
  constructor(
    private ctx: Ctx,
    private plot: Plot,
    private props: Props,
    private cars: Cars,
    private ground: (x: number, y: number) => number,
    private pen: (x: number, y: number) => Pen,
    private year: number,
  ) {}

  *lay() {
    if (this.year < 1950) return;
    const gone = this.sites();
    yield;
    if (this.year >= HILL.from && this.year < HILL.to) {
      this.hill();
      yield;
    }
    for (const p of PITS)
      if (this.year >= p.from && this.year < p.to)
        this.sheets.push({ poly: p.poly, what: "gravel", k: 1, over: true });
    if (this.year >= BUSES.from && this.year < BUSES.to) this.buses();
    if (this.year >= 1970) {
      this.decks();
      yield;
    }
    if (this.year >= 1975) yield* this.paved();
    else this.strays(gone);
    yield;
    for (const b of gone) this.litter(b);
  }

  /** Every house that has gone and has nothing in its place. Each can be clicked; the newest are still bare ground. */
  private sites() {
    const { year, plot } = this;
    return this.ctx.world.buildings.filter((b) => {
      if (b.next || b.to > year || b.to < 1950) return false;
      let open = false;
      for (const { poly } of b.parts) {
        const [x, y] = middle(poly),
          w = plot.what(x, y);
        if (w !== YARD && w !== PAVED) continue;
        open = true;
        const k = fade(year - b.to),
          low = this.ground(x, y);
        // The house leaves rubble, and the machines that took it away leave bare earth all round.
        if (w === YARD && k > 0) {
          this.sheets.push({ poly, what: "gravel", k: k * 0.78 });
          this.props.marks.push({ x, y, r: 9, what: "earth", k: k * 0.92 });
        }
        this.props.things.push({
          kind: "site",
          x,
          y,
          r: 0,
          low,
          tall: 0,
          solid: false,
          poly,
          card: story(b),
        });
      }
      return open;
    });
  }

  /** Stones, a few bricks and boards, now and then the front steps. */
  private litter(b: Building) {
    const { year, ground, plot } = this,
      r = rng(`${b.place}gone`),
      k = fade(year - b.to),
      poly = b.parts[0].poly;
    if (!k || !plot.open(...middle(poly))) return;
    const xs = poly.map((p) => p[0]),
      ys = poly.map((p) => p[1]),
      x0 = Math.min(...xs),
      y0 = Math.min(...ys),
      some = (): XY => [x0 + r() * (Math.max(...xs) - x0), y0 + r() * (Math.max(...ys) - y0)];
    for (let i = 0, n = 26 * k; i < n; i++) {
      const p = some(),
        pen = this.pen(...p),
        low = ground(...p),
        form = r();
      if (!inside(poly, ...p) || !plot.free(p, 0.12)) continue;
      if (form < 0.62) rock(pen, p[0], p[1], low - 0.02, 0.05 + r() ** 3 * 0.22, r);
      else
        pen.detail(() => {
          pen.foot = low;
          if (form < 0.86)
            pen
              .ink([0.23, 0.075, 0.045], CONCRETE)
              .box(
                stand(p[0], p[1], low, r() * 6, [r() - 0.5, r() - 0.5]),
                -0.11,
                0.11,
                -0.03,
                0.035,
                -0.05,
                0.05,
                "x",
                "y0",
              );
          else {
            const L = 0.4 + r() * 1.3;
            pen
              .ink([0.13, 0.12, 0.1])
              .shift(r() * 2, r() * 2)
              .box(
                stand(p[0], p[1], low, r() * 6),
                -L / 2,
                L / 2,
                0.005,
                0.03,
                -0.07,
                0.07,
                "x",
                "y0",
              );
          }
        });
    }
    if (r() > 0.12 * k) return;
    const front = b.parts[0].front[0],
      a = poly[front],
      c = poly[(front + 1) % poly.length];
    if (!a || !c) return;
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]),
      n: XY = [(c[1] - a[1]) / L, (a[0] - c[0]) / L],
      t = 0.25 + r() * 0.5,
      p: XY = [a[0] + (c[0] - a[0]) * t - n[0] * 0.4, a[1] + (c[1] - a[1]) * t - n[1] * 0.4];
    if (!plot.free(p, 0.7)) return;
    const pen = this.pen(...p),
      low = ground(...p),
      P = stand(p[0], p[1], low, Math.atan2(n[0], -n[1]));
    pen.foot = low;
    pen.ink([0.66, 0.65, 0.62], CONCRETE).shift(r(), r());
    for (let i = 0; i < 3; i++)
      pen.box(P, -0.55, 0.55, -0.3, 0.17 * (i + 1), -0.75, 0.36 - i * 0.28, "x", "y0");
    this.props.add("steps", p[0], p[1], 0.6, low, 0.55);
    this.props.things[this.props.things.length - 1].card = LEFT;
  }

  /** Something on wheels: `long` and `wide`, its front towards `turn`. It stands the way the ground slopes. */
  private park(
    kind: "car" | "bus",
    p: XY,
    turn: number,
    [long, wide]: [number, number],
    make: (pen: Pen, P: Pose) => void,
    on = YARD,
    card?: Card,
  ) {
    const c = Math.cos(turn),
      s = Math.sin(turn),
      { plot, ground } = this;
    if (!plot.freeBox(p, [c, s], long + 0.3, wide + 0.35, on)) return false;
    const h = (u: number, v: number) => ground(p[0] + c * u - s * v, p[1] + s * u + c * v),
      a = long * 0.3,
      b = wide * 0.42,
      [fl, fr, bl, br] = [h(a, b), h(a, -b), h(-a, b), h(-a, -b)],
      pitch = (fl + fr - bl - br) / (4 * a),
      roll = (fl + bl - fr - br) / (4 * b);
    if (Math.hypot(pitch, roll) > (on === PAVED ? 0.13 : 0.24) || Math.abs(fl + br - fr - bl) > 0.3)
      return false;
    make(this.pen(...p), stand(p[0], p[1], (fl + fr + bl + br) / 4 - 0.01, turn, [-pitch, roll]));
    for (const k of [-0.34, 0, 0.34]) {
      const x = p[0] + c * long * k,
        y = p[1] + s * long * k;
      this.props.things.push({
        kind,
        x,
        y,
        r: wide * 0.52,
        low: ground(x, y),
        tall: kind === "bus" ? 2.8 : 1.4,
        solid: true,
        card,
      });
    }
    plot.stampBox(p, [c, s], long, wide);
    return true;
  }
  private motor(p: XY, turn: number, r: Rng, on = YARD, card?: Card) {
    const f = this.cars.pick(this.year, r),
      paint = colour(this.year, r),
      seed = r();
    return (
      !!f &&
      this.park(
        "car",
        p,
        turn,
        [f.long, f.wide],
        (_, pose) => this.parked.push({ model: f.model, pose, paint, seed }),
        on,
        card,
      )
    );
  }

  /** Cars on the gravel below Livingstone Street: the first rank one behind another along the street, then side by side. */
  private hill() {
    const { poly, full } = HILL,
      r = rng("hill lot"),
      c = Math.cos(ALONG),
      s = Math.sin(ALONG),
      u = poly.map(([x, y]) => x * c + y * s),
      v = poly.map(([x, y]) => y * c - x * s),
      top = Math.max(...v);
    this.sheets.push({ poly, what: "gravel", k: 0.95 });
    for (
      let b = Math.min(...v) + 1.6, k = 0;
      b < top;
      b += k === 0 ? 5 : k % 3 === 0 ? 10.5 : 5.5, k++
    ) {
      const step = k ? 2.7 : 6;
      for (let a = Math.min(...u) + r() * 2; a < Math.max(...u); a += step + r() * 0.35) {
        const off = b + (r() - 0.5) * 0.7,
          p: XY = [a * c - off * s, a * s + off * c];
        if (r() < full && inside(poly, ...p))
          this.motor(
            p,
            ALONG + (k ? Math.PI / 2 : 0) + (r() < 0.6 ? Math.PI : 0) + (r() - 0.5) * 0.14,
            r,
            YARD,
            LOT,
          );
      }
    }
  }

  private buses() {
    const r = rng("united"),
      { first, step, count, heading } = BUSES,
      paint: RGB = [0.4, 0.25, 0.03],
      trim: RGB = [0.03, 0.03, 0.03],
      c = Math.cos(heading),
      s = Math.sin(heading),
      spot = (i: number, u: number): XY => [
        first[0] + step[0] * i + c * u,
        first[1] + step[1] * i + s * u,
      ];
    this.sheets.push({
      poly: [spot(-1.3, -7), spot(count + 0.3, -7), spot(count + 0.3, 10), spot(-1.3, 10)],
      what: "gravel",
      k: 0.86,
    });
    for (let i = 0; i < count; i++) {
      const k = (r() - 0.5) * 1.6,
        turn = heading + (r() - 0.5) * 0.12,
        p = spot(i, k);
      if (r() < 0.88)
        this.park("bus", p, turn, [8.7, 2.4], (pen, P) =>
          bus(
            pen,
            { ...P, o: [P.o[0] - P.x[0] * 0.7, P.o[1] - P.x[1] * 0.7, P.o[2] - P.x[2] * 0.7] },
            r,
            paint,
            trim,
          ),
        );
    }
  }

  /** Cars on the open decks beside City Hall, nose to the wall, between painted lines. */
  private decks() {
    const { year } = this,
      r = rng("city hall decks");
    for (const { from, to, h, foot, turn, bays, full } of DECKS) {
      if (year < from || year >= to) continue;
      const c = Math.cos(turn),
        s = Math.sin(turn),
        at = (a: number, b: number): XY => [foot[0] + c * a - s * b, foot[1] + s * a + c * b];
      for (let i = 0; i <= bays; i++) {
        const l = at(i * BAY, 0),
          pen = this.pen(...l);
        pen.foot = -1e9;
        pen
          .ink([0.5, 0.5, 0.47], PLAIN, 0, 0.85)
          .box(stand(l[0], l[1], h, turn), -0.05, 0.05, 0.004, 0.012, -2.4, 2.4, "x", "y0");
        if (i === bays || r() > full) continue;
        const p = at((i + 0.5) * BAY + (r() - 0.5) * 0.25, (r() - 0.5) * 0.3),
          f = this.cars.pick(year, r),
          paint = colour(year, r),
          seed = r(),
          way = turn + (r() < 0.75 ? 1 : -1) * (Math.PI / 2) + (r() - 0.5) * 0.05;
        if (f) {
          this.parked.push({ model: f.model, pose: stand(p[0], p[1], h, way), paint, seed });
          this.props.things.push({
            kind: "car",
            x: p[0],
            y: p[1],
            r: f.wide * 0.52,
            low: h,
            tall: 1.4,
            solid: false,
            card: DECKED,
          });
        }
      }
    }
  }

  /** One car here and there on an empty site near a street. */
  private strays(gone: Building[]) {
    let n = 14;
    for (const b of gone) {
      const r = rng(`${b.place}stray`),
        poly = b.parts[0].poly,
        p = middle(poly),
        age = this.year - b.to;
      if (
        n <= 0 ||
        r() > (age < 12 ? 0.22 : 0.08) ||
        ![0, 1, 2, 3, 4, 5].some(
          (i) => this.ctx.street(p[0] + Math.cos(i * 1.05) * 8, p[1] + Math.sin(i * 1.05) * 8)[0],
        )
      )
        continue;
      const e = poly
        .map((a, i) => {
          const c = poly[(i + 1) % poly.length];
          return [Math.hypot(c[0] - a[0], c[1] - a[1]), Math.atan2(c[1] - a[1], c[0] - a[0])];
        })
        .reduce((a, q) => (q[0] > a[0] ? q : a));
      if (this.motor(p, e[1] + (r() - 0.5) * 0.5, r)) n--;
    }
  }

  /** Marked bays on paved ground, two ranks nose to nose and then a lane, wherever five or more fit side by side. */
  private *paved() {
    const { plot, ground } = this,
      c = Math.cos(ALONG),
      s = Math.sin(ALONG),
      bay = 2.65,
      deep = 5.1,
      at = (a: number, b: number): XY => [a * c - b * s, a * s + b * c],
      r = rng("bays");
    let left = 128 - this.parked.length;
    const stripe = (a: number, b: number) => {
      const p = at(a, b - deep / 2),
        pen = this.pen(...p);
      pen.foot = -1e9;
      pen.ink([0.5, 0.5, 0.48], PLAIN, 0, 0.85).detail(() => {
        for (let i = 0; i < 6; i++) {
          const e = (k: number, w: number): V3 => {
            const [x, y] = at(a + w, b - deep / 2 + (deep * k) / 6);
            return [x, ground(x, y) + 0.012, -y];
          };
          pen.face([e(i, 0.05), e(i + 1, 0.05), e(i + 1, -0.05), e(i, -0.05)], [-s, 0, -c]);
        }
      });
    };
    for (let row = 0, b = -190; b < 120; b += row++ % 2 ? 11.9 : deep) {
      const nose = row % 2 ? -1 : 1,
        run: number[] = [],
        close = () => {
          if (run.length >= 5) {
            for (const a of [...run, run[run.length - 1] + bay]) stripe(a - bay / 2, b);
            for (const a of run)
              if (
                left > 0 &&
                r() < 0.58 &&
                this.motor(
                  at(a + (r() - 0.5) * 0.25, b + (r() - 0.5) * 0.4),
                  ALONG + (Math.PI / 2) * (r() < 0.75 ? nose : -nose) + (r() - 0.5) * 0.05,
                  r,
                  PAVED,
                  MODERN,
                )
              )
                left--;
          }
          run.length = 0;
        };
      for (let a = -240; a < 220; a += bay)
        if (
          plot.freeBox(at(a, b - nose * 2), [c, s], bay, deep + 4, PAVED) &&
          !plot.paved.square(...at(a, b - nose * 2)) &&
          !WALKED.some((w) => this.year >= w.from && inside(w.poly, ...at(a, b)))
        )
          run.push(a);
        else close();
      close();
      yield;
    }
  }
}

const middle = (poly: XY[]): XY => [
  poly.reduce((s, p) => s + p[0], 0) / poly.length,
  poly.reduce((s, p) => s + p[1], 0) / poly.length,
];

/** The blocks between New Gower Street and Livingstone Street, which the plan of 1968 draws as one empty piece of ground. */
const HILLSIDE = ["41", "42", "43A", "43B", "44", "45", "WICKFORD"];
const USES: Record<string, string> = {
  D: "a house",
  S: "a shop",
  "S+D": "a shop with a dwelling over it",
  stable: "a stable",
  warehouse: "a warehouse",
  factory: "a workshop",
  shed: "a shed",
};
/** What the plans say stood here. */
function story(b: Building): Card {
  const [last, next] = b.died,
    name = typeof b.address === "string" ? b.address : b.address?.at(-1)?.[1],
    what = USES[b.parts[0].use] ?? "a building",
    cites: Cite[] = [{ id: `plan-${last}` }];
  if (next) cites.push({ id: `plan-${next}` });
  const after =
    next === 1968 && HILLSIDE.includes(b.block)
      ? "The plan of 1968 draws the whole hillside as empty ground."
      : next === 2000
        ? "It is gone from today’s map. When it came down is a guess."
        : `The plan of ${next} no longer shows it.`;
  return {
    title: name ? `Site of ${name}` : `Site of ${what}`,
    basis: "printed",
    cites,
    text: `The insurance plan of ${last} shows ${what} here. ${after}`,
  };
}
