import * as THREE from "three";

import type { Street } from "../../../data/types";
import type { V3 } from "../../buildings/mesher";
import { roofHeight } from "../../buildings/roof";
import { LAMP, poleCard } from "./cards";
import { SURE, type RGB } from "./mesh";
import {
  arcLamp,
  arm,
  boxTransformer,
  canTransformer,
  cobraLamp,
  cutouts,
  gasBracket,
  gasPost,
  globeLamp,
  hoodLamp,
  rack,
  saucerLamp,
  sidePins,
  standard,
  stick,
  type Arm,
  type Glaze,
  type Lamp,
} from "./poles";
import { joined, onKerb, type Kerb, type Plan, type Side } from "./site";
import { along } from "./wire";

type Kind = Parameters<typeof poleCard>[0];
/** One arm: how far below the top, how long, how many insulators. */
interface Bar {
  down: number;
  len: number;
  pins: number;
  glaze: Glaze;
  vee?: boolean;
  half?: boolean;
}
/** How the poles of a line are made from some year on. */
interface Make {
  kind: Kind;
  gap: number;
  h: number;
  r: [number, number];
  tint?: RGB;
  flat?: boolean;
  arms: Bar[];
  /** Arms of every second pole, where they differ. */ other?: Bar[];
  /** Share of the insulators that carry a wire. */ fill?: number;
  /** Wires tied to pins in the pole itself. */ ties?: number;
  /** Cable slung from rings on a wire, this far below the top. */ cable?: number;
  rack?: boolean;
  can?: "box" | "can";
  band?: [number, number];
  twin?: boolean;
  cobra?: boolean;
  sure?: number;
}
const bar =
  (pins: number, len: number, glaze: Glaze = "brown", o: Partial<Bar> = {}) =>
  (down: number): Bar => ({ down, len, pins, glaze, ...o });
const four = bar(4, 1.8),
  two = bar(2, 0.8),
  short4 = bar(4, 1.4),
  ten = bar(10, 3, "white"),
  eight = bar(8, 2.5, "white"),
  six = bar(6, 1.8, "white"),
  half = bar(6, 2, "white", { half: true }),
  vee = bar(4, 1.7, "brown", { vee: true });
/** Peeled trunks, pale when new and soon grey with weather and coal smoke; from the 1930s soaked in creosote. */
const PAINTED: RGB = [0.27, 0.3, 0.27],
  OLD: RGB = [0.125, 0.107, 0.088],
  NEW: RGB = [0.3, 0.245, 0.17],
  WORN: RGB[] = [
    [0.14, 0.126, 0.108],
    [0.122, 0.107, 0.09],
    [0.105, 0.09, 0.075],
    [0.088, 0.073, 0.06],
  ],
  TARRED: RGB[] = [
    [0.078, 0.056, 0.04],
    [0.092, 0.07, 0.052],
    [0.066, 0.05, 0.038],
  ];

/**
 * The lines by street and side (1 is right of the centre line, which is south on New Gower and Water Streets), each with its make from a year on; null
 * where a line is taken down. Arms and insulators are counted on the photographs named in cards.ts.
 */
type Row = [street: string, side: 1 | -1, eras: [from: number, make: Make | null][]];
const LINES: Row[] = [
  [
    "water",
    1,
    [
      [
        1856,
        {
          kind: "telegraph",
          gap: 44,
          h: 7,
          r: [0.1, 0.075],
          tint: NEW,
          arms: [short4(0.35)],
          fill: 0.5,
          sure: SURE.guess,
        },
      ],
      [
        1880,
        {
          kind: "telegraph",
          gap: 42,
          h: 7.4,
          r: [0.105, 0.08],
          tint: NEW,
          arms: [short4(0.35), short4(0.85)],
          fill: 0.6,
        },
      ],
      [
        1886,
        {
          kind: "telephone",
          gap: 40,
          h: 8.4,
          r: [0.115, 0.085],
          tint: NEW,
          arms: [0.35, 0.9].map(six),
          fill: 0.6,
        },
      ],
      [
        1893,
        {
          kind: "telephone",
          gap: 36,
          h: 10,
          r: [0.15, 0.11],
          arms: [0.35, 0.95, 1.55].map(eight),
          fill: 0.6,
        },
      ],
      [
        1900,
        {
          kind: "telephone",
          gap: 33,
          h: 12,
          r: [0.17, 0.125],
          arms: [0.35, 0.95, 1.55, 2.15, 2.75].map(ten),
          fill: 0.62,
        },
      ],
      [
        1922,
        {
          kind: "telephone",
          gap: 33,
          h: 7.2,
          r: [0.17, 0.15],
          flat: true,
          arms: [],
          cable: 0.45,
          sure: SURE.printed,
        },
      ],
      [
        1928,
        {
          kind: "telephone",
          gap: 33,
          h: 7.2,
          r: [0.17, 0.15],
          flat: true,
          tint: PAINTED,
          arms: [],
          cable: 0.45,
          sure: SURE.printed,
        },
      ],
      [
        1936,
        { kind: "telephone", gap: 33, h: 8.6, r: [0.16, 0.13], arms: [short4(0.35)], cable: 1.3 },
      ],
      [
        1966,
        { kind: "electric", gap: 35, h: 9.6, r: [0.15, 0.12], arms: [], cable: 1.2, cobra: true },
      ],
    ],
  ],
  [
    "water",
    -1,
    [
      [
        1885,
        { kind: "electric", gap: 44, h: 8, r: [0.12, 0.09], tint: NEW, arms: [two(0.35)], fill: 1 },
      ],
      [
        1893,
        {
          kind: "electric",
          gap: 38,
          h: 10,
          r: [0.15, 0.115],
          arms: [four(0.3), two(0.85), four(1.4)],
          fill: 0.9,
        },
      ],
      [
        1900,
        {
          kind: "electric",
          gap: 35,
          h: 11.5,
          r: [0.17, 0.125],
          arms: [four(0.3), two(0.78), four(1.26), two(1.74), four(2.22), two(2.7), four(3.18)],
          fill: 0.85,
        },
      ],
      [
        1936,
        {
          kind: "electric",
          gap: 35,
          h: 11.4,
          r: [0.18, 0.135],
          arms: [0.3, 1, 1.7].map(four),
          rack: true,
          can: "can",
          band: [1.55, 2.1],
          cable: 3.6,
        },
      ],
      [
        1966,
        {
          kind: "electric",
          gap: 36,
          h: 11,
          r: [0.165, 0.125],
          arms: [vee(0.3), vee(1.05)],
          rack: true,
          can: "can",
          cable: 3.2,
          cobra: true,
        },
      ],
    ],
  ],
  [
    "new-gower",
    1,
    [
      [1886, { kind: "electric", gap: 46, h: 6.4, r: [0.09, 0.07], tint: NEW, arms: [], ties: 4 }],
      [
        1893,
        {
          kind: "electric",
          gap: 42,
          h: 8.6,
          r: [0.13, 0.1],
          arms: [short4(0.35), short4(0.95)],
          fill: 0.65,
        },
      ],
      [
        1903,
        {
          kind: "electric",
          gap: 38,
          h: 9.6,
          r: [0.15, 0.13],
          arms: [two(0.42), four(1.12), four(1.82), two(2.52)],
          other: [four(0.35), four(0.95)],
          fill: 0.9,
        },
      ],
      [
        1915,
        {
          kind: "electric",
          gap: 36,
          h: 9.6,
          r: [0.155, 0.135],
          arms: [two(0.42), four(1.12), four(1.82), two(2.52)],
          other: [four(0.35), four(0.95)],
          fill: 0.9,
          can: "box",
        },
      ],
      [
        1936,
        {
          kind: "electric",
          gap: 31,
          h: 10,
          r: [0.155, 0.125],
          arms: [0.35, 1, 1.65, 2.3].map(four),
          other: [0.35, 1, 1.65].map(four),
          fill: 0.85,
          cable: 3.3,
          can: "box",
        },
      ],
      [
        1946,
        {
          kind: "electric",
          gap: 31,
          h: 10.4,
          r: [0.155, 0.125],
          arms: [0.35, 1, 1.65, 2.3].map(vee),
          other: [0.35, 1, 1.65].map(four),
          fill: 0.8,
          cable: 3.5,
          can: "can",
          rack: true,
        },
      ],
      [
        1966,
        {
          kind: "electric",
          gap: 31,
          h: 10.6,
          r: [0.155, 0.12],
          arms: [0.35, 1.05, 1.75].map(vee),
          fill: 0.75,
          cable: 3.5,
          can: "can",
          rack: true,
          cobra: true,
        },
      ],
      [1972, { kind: "steel", gap: 35, h: 9, r: [0.1, 0.05], arms: [] }],
    ],
  ],
  [
    "new-gower",
    -1,
    [
      [
        1893,
        {
          kind: "telephone",
          gap: 44,
          h: 8,
          r: [0.11, 0.085],
          arms: [bar(4, 1.4, "white")(0.3)],
          fill: 0.7,
        },
      ],
      [
        1908,
        {
          kind: "telephone",
          gap: 41,
          h: 9,
          r: [0.12, 0.095],
          arms: [half(0.3), half(0.9)],
          fill: 0.8,
          twin: true,
        },
      ],
      [
        1936,
        {
          kind: "telephone",
          gap: 40,
          h: 9.4,
          r: [0.13, 0.1],
          arms: [bar(4, 1.6, "white")(0.35)],
          cable: 1.2,
        },
      ],
      [1952, { kind: "telephone", gap: 42, h: 9, r: [0.13, 0.1], arms: [], cable: 0.5 }],
      [1966, null],
      [1972, { kind: "steel", gap: 35, h: 9, r: [0.1, 0.05], arms: [] }],
    ],
  ],
  [
    "duckworth",
    -1,
    [
      [
        1886,
        {
          kind: "telephone",
          gap: 42,
          h: 8,
          r: [0.11, 0.085],
          tint: NEW,
          arms: [bar(4, 1.4, "white")(0.35)],
          fill: 0.7,
        },
      ],
      [
        1893,
        {
          kind: "electric",
          gap: 38,
          h: 9.4,
          r: [0.14, 0.11],
          arms: [four(0.3), four(0.9)],
          fill: 0.7,
        },
      ],
      [
        1900,
        {
          kind: "electric",
          gap: 35,
          h: 11,
          r: [0.16, 0.12],
          arms: [0.3, 0.9, 1.5, 2.1].map(four),
          fill: 0.8,
        },
      ],
      [
        1936,
        {
          kind: "electric",
          gap: 34,
          h: 10.8,
          r: [0.16, 0.125],
          arms: [0.3, 1, 1.7].map(four),
          cable: 3,
          can: "can",
          rack: true,
        },
      ],
      [
        1966,
        {
          kind: "electric",
          gap: 35,
          h: 10.6,
          r: [0.16, 0.12],
          arms: [vee(0.3)],
          cable: 2.8,
          can: "can",
          rack: true,
          cobra: true,
        },
      ],
    ],
  ],
];
const side = (from: number): Row[2] => [
  [
    from,
    {
      kind: "electric",
      gap: 38,
      h: 8,
      r: [0.12, 0.095],
      arms: [short4(0.3), two(0.85)],
      fill: 0.75,
      sure: SURE.guess,
    },
  ],
  [
    1922,
    {
      kind: "electric",
      gap: 36,
      h: 8.8,
      r: [0.13, 0.1],
      arms: [four(0.3), two(0.95)],
      fill: 0.9,
      sure: SURE.guess,
    },
  ],
  [
    1940,
    {
      kind: "electric",
      gap: 34,
      h: 9.2,
      r: [0.135, 0.105],
      arms: [vee(0.3)],
      rack: true,
      cable: 2,
      can: "can",
      sure: SURE.likely,
    },
  ],
  [
    1966,
    {
      kind: "electric",
      gap: 36,
      h: 9.8,
      r: [0.14, 0.11],
      arms: [bar(2, 1.2)(0.25)],
      rack: true,
      cable: 2.2,
      can: "can",
      cobra: true,
      sure: SURE.likely,
    },
  ],
];
const lane: Row[2] = [
  [
    1908,
    {
      kind: "electric",
      gap: 33,
      h: 7.1,
      r: [0.105, 0.085],
      tint: OLD,
      arms: [two(0.35), two(0.9)],
      fill: 1,
      twin: true,
      sure: SURE.guess,
    },
  ],
  [
    1936,
    {
      kind: "electric",
      gap: 32,
      h: 7.8,
      r: [0.12, 0.095],
      arms: [two(0.3)],
      rack: true,
      twin: true,
      sure: SURE.guess,
    },
  ],
  [
    1966,
    {
      kind: "electric",
      gap: 34,
      h: 8.4,
      r: [0.13, 0.1],
      arms: [],
      rack: true,
      cable: 1.6,
      cobra: true,
      sure: SURE.guess,
    },
  ],
];
for (const [id, s, from] of [
  ["barters-hill", -1, 1893],
  ["queen", 1, 1893],
  ["adelaide", 1, 1893],
  ["adelaide-upper", 1, 1900],
  ["gower", 1, 1893],
  ["george", 1, 1896],
  ["holdsworth", 1, 1900],
  ["lime", -1, 1900],
  ["carters-hill", 1, 1900],
  ["wickford", 1, 1903],
  ["becks-cove-hill", 1, 1900],
  ["becks-cove", 1, 1896],
  ["codners-cove", 1, 1900],
  ["stewarts-cove", 1, 1900],
] as const)
  LINES.push([id, s, side(from)]);
for (const [id, s] of [
  ["cuddihys", 1],
  ["finns", 1],
  ["notre-dame", -1],
  ["simms", 1],
  ["lion-square", 1],
  ["dammerills", 1],
  ["codners-lane", -1],
  ["moore", 1],
  ["james", -1],
] as const)
  LINES.push([id, s, lane]);

// The streets as they were laid out again in the 1970s, New Gower Street with a carriageway each way and its lamps along the outer kerbs.
const steel: Row[2] = [[1975, { kind: "steel", gap: 38, h: 9, r: [0.1, 0.05], arms: [] }]],
  late: Row[2] = [
    [
      1975,
      {
        kind: "electric",
        gap: 37,
        h: 10,
        r: [0.145, 0.11],
        arms: [bar(2, 1.2)(0.25)],
        rack: true,
        cable: 2.2,
        can: "can",
        cobra: true,
        sure: SURE.likely,
      },
    ],
  ];
/** Every street with poles: those above, the new ones of the 1970s, and those past the edge of the main sheet, which get what a street or a lane has here. */
const rows = (streets: Street[]): Row[] => [
  ...LINES,
  ...streets.flatMap(({ id, name, kind }): Row[] =>
    id.startsWith("now-")
      ? name && kind === "street"
        ? [[id, 1, /^(New Gower|Harbour|Queen)/.test(name) ? steel : late]]
        : []
      : id.startsWith("a-")
        ? [[id, 1, kind === "street" ? side(1900) : lane]]
        : [],
  ),
];

interface Place {
  k: Kerb;
  x: number;
  y: number;
}
/** `at` places the pole, with its lean. */
export interface Pole {
  x: number;
  y: number;
  ground: number;
  h: number;
  r: number;
  k: Kerb;
  side: Side;
  kind: Kind;
  street: string;
  pins: V3[][];
  rack: V3[];
  cable: V3 | null;
  lamp: boolean;
  at: THREE.Matrix4;
}

const point = (p: V3, m: THREE.Matrix4): V3 => {
  const v = new THREE.Vector3(...p).applyMatrix4(m);
  return [v.x, v.y, v.z];
};
const RADIUS: Record<Kind, number> = {
  telegraph: 0.002,
  telephone: 0.0018,
  electric: 0.0045,
  steel: 0.004,
};

/** The lines of one year: poles, arms and wires, and the lamps fixed to them. */
export class Lines {
  readonly poles: Pole[] = [];
  constructor(private plan: Plan) {}

  /**
   * Places along one side about `gap` metres apart, moved a little to clear doors and corners, and nearer together where a bend would bring the wires against a wall.
   * `low` and `wide` tell how high and how far out the lowest arm holds its wires; without them the places are for posts that carry none.
   */
  private *spread(
    s: Side,
    gap: number,
    first: number,
    r: number,
    low = 0,
    wide = 0,
  ): Generator<void, Place[]> {
    // In a lane without a footway the pole stands far enough from the wall for its arms.
    const { plan } = this,
      out: Place[] = [],
      n = s.pts.length,
      more = s.walk ? 0 : Math.max(0, wide - 0.4),
      reach = wide + 0.12,
      off = ({ x, y, k }: Place, q: number): V3 => [
        x + k.nx * q,
        plan.floor(x, y) + low,
        -(y + k.ny * q),
      ],
      open = (a: Place, b: Place) =>
        [-reach, 0, reach].every((q) => plan.passes(off(a, q), off(b, q), gap * 0.014));
    for (let want = first; want < n - 2;) {
      const last = out.at(-1),
        from = Math.max(0, Math.round(want) - 8, last ? Math.ceil(last.k.s + gap * 0.35) : 0),
        cost = ({ s: i }: Kerb) =>
          Math.abs(i - want) * 0.3 + (s.pts[i - 2]?.mouth || s.pts[i + 2]?.mouth ? 1.5 : 0);
      let best: Place | null = null;
      for (const k of s.pts
        .slice(from, Math.ceil(want + 8))
        .filter((v) => !v.mouth)
        .sort((a, b) => cost(a) - cost(b))) {
        const [x, y] = onKerb(s, k, more),
          p = { k, x, y };
        if (
          !plan.free(x, y, r, 1.55) ||
          (low && ![-reach, reach].every((q) => plan.outside(off(p, q))))
        )
          continue;
        // Where no place can be reached from the last pole for a long way, the line begins again.
        if (!last || !low || k.s > last.k.s + gap * 1.4 || open(last, p)) {
          best = p;
          break;
        }
      }
      if (best) {
        out.push(best);
        want = best.k.s + gap;
      } else if (last && want > last.k.s + gap * 0.5 && want <= last.k.s + gap) want -= gap * 0.25;
      else want = Math.max(want, last ? last.k.s + gap : want) + 6;
      yield;
    }
    return out;
  }

  *build() {
    const { plan } = this,
      {
        year,
        ctx: { world },
      } = plan,
      done = new Set<Side>();
    for (const [id, q, eras] of rows(world.streets)) {
      const make = eras.filter(([y]) => y <= year).pop()?.[1],
        own = plan.side(id, q);
      if (!make || !own || done.has(own)) continue;
      const s = this.whole(own, done);
      // Nobody strings a line through a lane whose houses are gone.
      if (
        world.streets[s.street - 1].kind !== "street" &&
        plan.built.filter((b) =>
          b.doors.some(([x, , z]) =>
            s.pts.some((k, i) => i % 6 === 0 && Math.hypot(k.x - x, k.y + z) < 12),
          ),
        ).length < 3
      )
        continue;
      yield* this.line(s, make);
      yield;
    }
    this.links();
    yield;
    yield* this.services();
    yield* this.lamps();
  }

  /** One side of a street in one piece, with whatever parts of the street go on from it. Those are marked as done. */
  private whole(own: Side, done = new Set<Side>()): Side {
    const rest = this.plan.sides.filter(
        (v) => v !== own && v.side === own.side && v.name === own.name && v.name && !done.has(v),
      ),
      pts = joined(
        own.pts,
        rest.map((v) => v.pts),
      ),
      all = new Set(pts);
    done.add(own);
    for (const v of rest) if (v.pts.some((k) => all.has(k))) done.add(v);
    return { ...own, pts: pts.map((k, s) => ({ ...k, s })) };
  }

  private *line(s: Side, m: Make) {
    const { plan } = this,
      r = plan.random(`${s.id}${s.side}${m.kind}`),
      sure = m.sure ?? SURE.likely,
      places = yield* this.spread(
        s,
        m.gap,
        5 + r() * 6,
        0.3,
        m.h - Math.max(0.3, m.cable ?? 0, ...m.arms.map((v) => v.down)),
        Math.max(0.1, ...m.arms.map((v) => v.len / 2)),
      ),
      run: Pole[] = [],
      steel = m.kind === "steel",
      card = poleCard(m.kind, s.id, plan.year);
    places.forEach(({ k, x, y }, i) => {
      const a = places[Math.max(0, i - 1)],
        b = places[Math.min(places.length - 1, i + 1)],
        L = Math.hypot(b.x - a.x, b.y - a.y),
        dx = L ? (b.x - a.x) / L : k.dx,
        dy = L ? (b.y - a.y) / L : k.dy,
        ground = plan.floor(x, y);
      // Wires pull a pole at either end of a line towards them, and every pole stands a little out of true.
      const pull = i === 0 ? 0.012 : i === places.length - 1 ? -0.012 : 0,
        at = plan.pose(x, y, dx, dy, {
          tip: steel ? [0, 0] : [(r() - 0.5) * 0.028 + pull, (r() - 0.5) * 0.034],
        }),
        h = m.h * (steel ? 1 : 0.96 + 0.08 * r());
      const pole: Pole = {
        x,
        y,
        ground,
        h,
        r: m.r[0],
        k,
        side: s,
        kind: m.kind,
        street: s.id,
        pins: [],
        rack: [],
        cable: null,
        lamp: false,
        at,
      };
      run.push(pole);
      this.poles.push(pole);
      if (steel) plan.put("tall", standard(), at, sure, { foot: ground });
      else {
        const crook = Math.floor(r() * 5),
          dyes = plan.year < 1936 ? WORN : TARRED,
          tint = m.tint ?? dyes[Math.floor(r() * dyes.length)];
        plan.put(
          "tall",
          stick({
            h: Math.round(h * 4) / 4,
            r0: m.r[0],
            r1: m.r[1],
            top: m.flat ? "flat" : "point",
            tint,
            crook,
            ...(m.band && r() < 0.6 ? { band: m.band } : {}),
          }),
          at,
          sure,
          { foot: ground },
        );
        if (m.twin && r() < 0.45) {
          const tx = x + dx * 0.5,
            ty = y + dy * 0.5;
          if (plan.free(tx, ty, 0.12, 1.3)) {
            plan.put(
              "tall",
              stick({ h: 6, r0: 0.09, r1: 0.07, top: "slant", tint: OLD, crook: (crook + 2) % 5 }),
              plan.pose(tx, ty, dx, dy, { tip: [(r() - 0.5) * 0.05, (r() - 0.5) * 0.05] }),
              sure,
              { foot: ground },
            );
            plan.hold(tx, ty, 0.12);
          }
        }
      }
      const fit = (a: Arm, down: number, roll = 0) => {
        const w = at
          .clone()
          .multiply(new THREE.Matrix4().makeRotationZ(roll).setPosition(0, h - down, 0));
        plan.put("tall", a.shape, w, sure);
        return a.pins.map((p) => point(p, w));
      };
      for (const v of i % 2 && m.other ? m.other : m.arms)
        pole.pins.push(
          fit(
            arm(v.len, v.pins, v.glaze, { r: m.r[1], brace: v.vee ? "vee" : "flat", half: v.half }),
            v.down,
            (r() - 0.5) * 0.03,
          ),
        );
      if (m.ties) pole.pins.push(fit(sidePins(m.ties, m.r[1]), 0.12));
      const low = Math.max(0.5, ...m.arms.map((v) => v.down)) + 0.55;
      if (m.rack) pole.rack = fit(rack(4), low + (m.can && i % 3 === 1 ? 1.3 : 0.1));
      if (m.can && i % (m.can === "box" ? 2 : 3) === (m.can === "box" ? 0 : 1)) {
        if (m.can === "box") {
          fit(arm(0.9, 2, "brown", { r: m.r[1], brace: "none" }), h * 0.46 - 0.15);
          const w = at
            .clone()
            .multiply(
              new THREE.Matrix4()
                .makeRotationY(s.side > 0 ? -Math.PI / 2 : Math.PI / 2)
                .setPosition(0, h * 0.54, 0),
            );
          for (const q of r() < 0.4 ? [0] : [-0.24, 0.24])
            plan.put(
              "tall",
              boxTransformer(),
              w.clone().multiply(new THREE.Matrix4().makeTranslation(q, 0, 0)),
              sure,
            );
        } else {
          const w = at
            .clone()
            .multiply(
              new THREE.Matrix4()
                .makeRotationY(s.side > 0 ? -1.2 : 1.2)
                .setPosition(0, h - low - 0.05, 0),
            );
          plan.put("tall", canTransformer(), w, sure);
          plan.put(
            "tall",
            cutouts(),
            at.clone().multiply(new THREE.Matrix4().setPosition(0, h - m.arms[0].down + 0.02, 0)),
            sure,
          );
        }
      }
      if (m.cable !== undefined) pole.cable = point([m.r[1] + 0.03, h - m.cable, 0], at);
      plan.hold(x, y, m.r[0] + 0.04);
      plan.tell(x, y, ground, h, m.r[0] + 0.03, card);
      if (m.cobra || steel) {
        const lamp = cobraLamp(steel ? 2.4 : 1.7, plan.year >= 1980);
        this.fix(pole, lamp, steel ? h - 0.6 : Math.min(h - low - 0.3, 7.6), [-k.nx, -k.ny], sure);
      }
    });
    // Which insulators are in use is the same all along the line.
    const used = new Map<string, boolean>(),
      on = (key: string) => {
        let v = used.get(key);
        if (v === undefined) used.set(key, (v = r() < (m.fill ?? 1)));
        return v;
      };
    for (let i = 0; i + 1 < run.length; i++) {
      this.span(run[i], run[i + 1], on);
      yield;
    }
  }

  /** The wires between two poles of a line. */
  private span(a: Pole, b: Pole, on: (key: string) => boolean) {
    const L = Math.hypot(b.x - a.x, b.y - a.y),
      { plan } = this,
      sure = SURE.likely;
    if (L > 62) return;
    // Of wires side by side, those between go clear of the houses if the outer two do.
    const across = ([p]: [V3, V3, number]) => p[0] * (b.y - a.y) + p[2] * (b.x - a.x),
      lay = (list: [V3, V3, number][], r: number) => {
        list.sort((v, w) => across(v) - across(w));
        const all =
          list.length > 2 && [list[0], list[list.length - 1]].every((w) => plan.passes(...w));
        for (const w of list) if (all || plan.passes(...w)) plan.wires.hang(...w, r, sure);
      };
    a.pins.forEach((pa, j) => {
      const pb = b.pins[j];
      if (!pb) return;
      const n = Math.min(pa.length, pb.length),
        oa = (pa.length - n) >> 1,
        ob = (pb.length - n) >> 1;
      lay(
        Array.from({ length: n }, (_, i) => i)
          .filter((i) => on(`${j} ${i}`))
          .map((i) => [
            pa[i + oa],
            pb[i + ob],
            L * (0.011 + 0.0045 * Math.abs(Math.sin(i * 7.3 + j * 2.9 + a.x))),
          ]),
        RADIUS[a.kind],
      );
    });
    lay(
      a.rack.slice(0, b.rack.length).map((p, i) => [p, b.rack[i], L * (0.013 + 0.001 * i)]),
      0.006,
    );
    if (a.cable && b.cable) {
      const low = (p: V3): V3 => [p[0], p[1] - 0.1, p[2]];
      plan.wire(a.cable, b.cable, L * 0.012, 0.004, sure);
      plan.wire(low(a.cable), low(b.cable), L * 0.013, 0.021, sure);
    }
  }

  /** Where a line ends near another, a few wires run across to the nearest pole they can reach. */
  private links() {
    const { plan } = this,
      ends = new Map<string, Pole[]>(),
      sort = (p: Pole) => (p.kind === "telephone" ? 1 : 0);
    for (const p of this.poles)
      if (p.kind !== "steel") {
        const k = `${p.street}${p.side.side}`;
        (ends.get(k) ?? ends.set(k, []).get(k)!).push(p);
      }
    for (const run of ends.values())
      for (const e of new Set([run[0], run[run.length - 1]])) {
        const from = (e.pins[0] ?? e.rack).slice(0, 4),
          near = this.poles
            .filter((p) => p.street !== e.street && p.kind !== "steel" && sort(p) === sort(e))
            .map((p) => ({ p, d: Math.hypot(p.x - e.x, p.y - e.y) }))
            .filter((v) => v.d < 34)
            .sort((a, b) => a.d - b.d);
        for (const { p, d } of near) {
          const to = p.pins.at(-1) ?? p.rack,
            sag = d * 0.014,
            both = from.slice(0, to.length);
          if (!both.every((a, i) => plan.passes(a, to[i], sag))) continue;
          both.forEach((a, i) => plan.wires.hang(a, to[i], sag, RADIUS[e.kind], SURE.guess));
          if (e.cable && p.cable) plan.wire(e.cable, p.cable, sag, 0.02, SURE.guess);
          break;
        }
      }
  }

  /** Lines into the houses: two for the light, one for the telephone, fewer the earlier it is. */
  private *services() {
    const { plan } = this,
      { year } = plan;
    if (year < 1886) return;
    const poles = this.poles.flatMap((p) => {
      const to = (p.rack.length ? p.rack : (p.pins.at(-1) ?? [])).slice(0, 2);
      return p.kind !== "steel" && to.length ? [{ p, to }] : [];
    });
    const share = [
      [1886, 0.05],
      [1893, 0.12],
      [1905, 0.3],
      [1915, 0.45],
      [1925, 0.65],
      [1935, 0.85],
      [1946, 0.97],
    ]
      .filter(([y]) => y <= year)
      .pop()![1];
    let n = 0;
    for (const b of plan.built) {
      const r = plan.random(`service ${b.b.place}`);
      if (r() > share) continue;
      if (++n % 16 === 0) yield;
      let best: { ends: [V3, V3][]; from: V3; d: number } | null = null;
      for (const part of b.b.parts) {
        if (part.kind !== "main") continue;
        for (const e of part.front) {
          const u = part.poly[e],
            v = part.poly[(e + 1) % part.poly.length],
            L = Math.hypot(v[0] - u[0], v[1] - u[1]);
          if (L < 2) continue;
          const nx = (v[1] - u[1]) / L,
            ny = -(v[0] - u[0]) / L,
            t = 0.2 + 0.6 * r(),
            x = u[0] + (v[0] - u[0]) * t,
            y = u[1] + (v[1] - u[1]) * t,
            h = roofHeight(b.planes.find((q) => q.poly === part.poly)?.planes ?? [], x, y) - 0.75;
          if (!Number.isFinite(h) || h < b.floor + 2.8) continue;
          const from: V3 = [x + nx * 0.12, h, -(y + ny * 0.12)];
          for (const { p, to } of poles) {
            const dx = p.x - x,
              dy = p.y - y,
              d = Math.hypot(dx, dy);
            if (d > 27 || d < 1.6 || (best && d >= best.d) || (dx * nx + dy * ny) / d < 0.22)
              continue;
            // Clear of the houses, and high enough over the street for a load of hay.
            const ends = to.map((q, i): [V3, V3] => [[from[0], h + 0.09 - i * 0.21, from[2]], q]);
            if (
              ends.every(
                ([a, q]) =>
                  plan.passes(a, q, d * 0.022) &&
                  [0.35, 0.5, 0.65, 0.8].every((k) => {
                    const [px, ph, pz] = along(a, q, d * 0.022, k);
                    return d * k < 2.5 || ph - plan.floor(px, -pz) > 4.2;
                  }),
              )
            )
              best = { ends, from, d };
          }
        }
      }
      if (!best) continue;
      plan.put(
        "tall",
        sidePins(2, 0.02).shape,
        new THREE.Matrix4().makeTranslation(...best.from),
        SURE.likely,
      );
      for (const [a, q] of best.ends) plan.wires.hang(a, q, best.d * 0.022, 0.0038, SURE.guess);
    }
  }

  /** Fix a lamp to a pole, reaching out towards (dx, dy). */
  private fix(
    p: Pole,
    lamp: Lamp,
    h: number,
    [dx, dy]: [number, number],
    sure: number,
    card = LAMP[lamp.name](this.plan.year),
  ) {
    const at = this.plan.pose(p.x, p.y, dx, dy, { h: p.ground + h });
    this.shine(lamp, at, sure, card);
    p.lamp = true;
  }
  private shine(
    lamp: Lamp,
    at: THREE.Matrix4,
    sure: number,
    card: Pick<ReturnType<(typeof LAMP)[string]>, "title" | "text" | "basis" | "cites">,
    foot?: number,
  ) {
    const { plan } = this,
      l = point(lamp.light, at),
      GLOW: Record<string, [RGB, number]> = {
        gas: [[1, 0.62, 0.26], 1.5],
        arc: [[1.5, 1.7, 2.0], 3.4],
        bulb: [[1, 0.68, 0.34], 1.7],
        globe: [[1, 0.74, 0.42], 2.0],
        mercury: [[0.9, 1.15, 1.1], 2.8],
        sodium: [[1.4, 0.72, 0.2], 3.0],
      },
      [hue, wide] = GLOW[lamp.name];
    plan.put("tall", lamp.shape, at, sure, { foot });
    if (lamp.glass) plan.put("glass", lamp.glass, at, sure);
    plan.glows.push({ at: l, hue, wide });
    plan.tell(l[0], -l[2], l[1] - 0.45, 0.8, 0.3, card);
  }

  /** Street lamps: gas on posts, then arcs at the crossings and bulbs between, then a lamp on every other pole. */
  private *lamps() {
    const { plan } = this,
      { year } = plan,
      open = (p: Pole) => !p.lamp && p.kind !== "steel";
    if (year < 1908)
      for (const [id, first] of [
        ["water", 14],
        ["new-gower", 20],
        ["duckworth", 10],
        ["queen", 30],
        ["adelaide", 40],
        ["barters-hill", 26],
        ["gower", 30],
        ["george", 34],
        ["lime", 60],
        ["carters-hill", 40],
      ] as const)
        for (const q of [1, -1] as const) {
          const own = plan.side(id, q);
          if (!own) continue;
          const s = this.whole(own),
            wide = id === "water" ? 64 : id === "new-gower" || id === "duckworth" ? 92 : 120;
          if (year < 1893)
            for (const { x, y, k } of yield* this.spread(
              s,
              wide,
              q > 0 ? first : first + wide / 2,
              0.25,
            )) {
              const lamp = gasPost();
              this.shine(
                lamp,
                plan.pose(x, y, k.dx, k.dy),
                SURE.guess,
                LAMP.gas(year),
                plan.floor(x, y),
              );
              plan.tell(x, y, plan.floor(x, y), 3, 0.12, LAMP.gas(year));
              plan.hold(x, y, 0.22);
            }
          else
            this.poles
              .filter((p) => p.street === id && p.side.side === q && open(p))
              .forEach((p, i) => {
                if (i % 3 === (q > 0 ? 0 : 2))
                  this.fix(p, gasBracket(), 3.1, [-p.k.nx, -p.k.ny], SURE.guess);
              });
        }
    const near = (x: number, y: number, reach: number) =>
      this.poles
        .filter(open)
        .map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) }))
        .filter((v) => v.d < reach)
        .sort((a, b) => a.d - b.d)[0]?.p;
    if (year >= 1888 && year < 1938)
      for (const [x, y, from] of ARCS) {
        if (year < from) continue;
        const p = near(x, y, 17);
        if (p && p.h > 6.8) {
          const d = Math.hypot(x - p.x, y - p.y) || 1,
            over = d > 2 ? [(x - p.x) / d, (y - p.y) / d] : [-p.k.nx, -p.k.ny];
          this.fix(
            p,
            arcLamp(),
            Math.min(p.h - 2.1, 5.7),
            [over[0] - p.k.nx, over[1] - p.k.ny],
            SURE.guess,
          );
        }
      }
    if (year >= 1922 && year < 1950) {
      const p = near(68, -76, 24);
      if (p)
        this.fix(
          p,
          year < 1936 ? hoodLamp() : saucerLamp(),
          5,
          [-p.k.nx, -p.k.ny],
          SURE.printed,
          LAMP.george(year),
        );
    }
    if (year >= 1904 && year < 1966) {
      const by = new Map<string, number>();
      for (const p of this.poles) {
        if (!open(p) || p.kind === "telephone") continue;
        const n = by.get(p.street) ?? 0;
        by.set(p.street, n + 1);
        if (n % 2 && year < 1936) continue;
        const lamp = year < 1936 ? hoodLamp() : year >= 1954 && n % 2 ? globeLamp() : saucerLamp();
        this.fix(p, lamp, Math.min(p.h - 1.7, 5.3), [-p.k.nx, -p.k.ny], SURE.guess);
      }
    }
  }

  /** A place on the face of a pole at a height above its foot, looking towards (dx, dy) and `out` metres off the wood. */
  on(p: Pole, h: number, dx: number, dy: number, out = 0): THREE.Matrix4 {
    const [x, y, z] = point([0, h, 0], p.at),
      L = Math.hypot(dx, dy) || 1;
    return this.plan.pose(x + (dx / L) * (p.r + out), -z + (dy / L) * (p.r + out), dx, dy, {
      h: y,
    });
  }
  /** The pole nearest to a place, for hanging something on. */
  near(x: number, y: number, reach: number, fits: (p: Pole) => boolean = () => true) {
    let best: Pole | null = null;
    for (const p of this.poles) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < reach && fits(p)) {
        reach = d;
        best = p;
      }
    }
    return best;
  }
}

/** Crossings with an arc lamp, and the year from which one is supposed there: the main streets first. */
const ARCS: [x: number, y: number, from: number][] = [
  [-17, -118, 1888],
  [21, -48, 1888],
  [37, -16, 1888],
  [66, 42, 1888],
  [92, 76, 1888],
  [66, -178, 1888],
  [120, -57, 1888],
  [200, 62, 1888],
  [161, 118, 1890],
  [4, -81, 1896],
  [-72, -82, 1896],
  [-128, -44, 1896],
  [-66, 67, 1898],
  [99, 124, 1898],
  [30, 166, 1902],
  [-11, 8, 1902],
  [82, -39, 1896],
  [-60, -54, 1906],
  [-26, -29, 1908],
  [74, 104, 1908],
  [150, 68, 1896],
  [150, -18, 1888],
];
