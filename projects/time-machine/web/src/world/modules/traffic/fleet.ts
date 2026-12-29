import { CARDS, TAXIS, type Card } from "./cards";
import {
  between,
  BLACK,
  BOARDS,
  clothes,
  COACH,
  CREAM,
  enamel,
  FREIGHT,
  horse,
  mud,
  near,
  one,
  pick,
  pile,
  ROPE,
  uniform,
  WHEELS,
  type Dress,
  type Hand,
  type R,
} from "./dress";
import type { Load } from "./rig";
import type { Rgb } from "./stock";
import type { Able } from "./track";

export interface Kind {
  id: string;
  model: string;
  rig: "cart" | "sled" | "wagon" | "motor" | "tram";
  /** Half its width, and metres a second on a level road. */
  half: number;
  speed: number;
  able: Able;
  dress: (r: R, year: number, stands: boolean) => Dress;
  about: (year: number, stands: boolean) => Card;
}

/** What each sort can manage: a horse and cart turn on the spot, a bus needs the whole width of a crossing and keeps to the main streets. */
const HAUL: Able = { turn: 2.2, climb: 0.23, round: true, busy: 0 },
  COACHES: Able = { turn: 2.8, climb: 0.2, round: false, busy: 0 },
  CARS: Able = { turn: 3.4, climb: 0.3, round: false, busy: 0 },
  LONG: Able = { turn: 5, climb: 0.14, round: false, busy: 0.25 },
  BUSES: Able = { ...LONG, turn: 6, busy: 0.6 };

/** A driver on the box or the seat, holding the reins. */
const driver = (r: R, at: Hand["at"], turn = 0, paint = clothes(r)): Hand => ({
  at,
  turn,
  clip: "sit",
  paint,
  reins: true,
});
/** A man on foot at the horse's shoulder, on the side away from the traffic, or by its head while it stands. */
const leader = (r: R, at: number): Hand => ({
  at: [at + 0.85, 0.74, 0],
  clip: "walk",
  paint: clothes(r),
});
/** Metres a load sticks out behind. */
const OVER: Record<string, number> = { boards: 1, logs: 1.45, hay: 0.2 };

const LONG_CART = 2.2,
  SLIDE = 2.1;
const KINDS: Kind[] = [
  {
    id: "long-cart",
    model: "long-cart",
    rig: "cart",
    half: 0.86,
    speed: 1.35,
    able: HAUL,
    about: CARDS["long-cart"],
    dress: (r, year, stands) => {
      const full = r() < (stands ? 0.4 : 0.72),
        what = pick(r, FREIGHT),
        sides = r() < 0.3 && !full,
        rides = r() < (full ? 0.3 : 0.7),
        u = r(),
        loose = stands && !full && u < 0.3;
      return {
        ...horse(r),
        paint: [pick(r, WHEELS), near(r, pick(r, BOARDS)), ROPE],
        dirt: mud(r, year),
        age: between(r, 0.7, 1),
        without: sides ? [] : ["boards"],
        loads: full ? pile(r, what, LONG_CART) : [],
        over: full ? OVER[what] : 0,
        laden: full ? 1 : 0.2,
        pace: between(r, 0.92, 1.12),
        loose,
        crew: stands
          ? !loose && r() < 0.4
            ? [leader(r, 1.62)]
            : []
          : [rides ? driver(r, [0.74, 0.44, 0.97], 52) : leader(r, 1.62)],
      };
    },
  },
  {
    id: "box-cart",
    model: "box-cart",
    rig: "cart",
    half: 0.86,
    speed: 1.3,
    able: HAUL,
    about: CARDS["box-cart"],
    dress: (r, year, stands) => {
      const what = pick(r, [
          ["coal", 5],
          ["firewood", 2],
          ["sacks", 2],
        ] as const),
        full = r() < 0.6,
        loose = stands && !full && r() < 0.5;
      return {
        ...horse(r),
        paint: [near(r, pick(r, BOARDS)), pick(r, BOARDS), ROPE],
        dirt: Math.min(1, mud(r, year) + 0.15),
        age: between(r, 0.7, 1),
        loads: full
          ? pile(r, what, 1.6).map(
              (l): Load => ({ ...l, at: [l.at![0], l.at![1], what === "coal" ? 0.24 : 0.03] }),
            )
          : [],
        laden: full ? 1 : 0.2,
        pace: between(r, 0.92, 1.08),
        loose,
        crew: stands ? (!loose && r() < 0.3 ? [leader(r, 1.62)] : []) : [leader(r, 1.62)],
      };
    },
  },
  {
    id: "wagon",
    model: "wagon",
    rig: "wagon",
    half: 0.74,
    speed: 2.3,
    able: COACHES,
    about: CARDS.wagon,
    dress: (r, year, stands) => ({
      ...horse(r),
      paint: [near(r, pick(r, BOARDS)), pick(r, WHEELS), ROPE],
      dirt: mud(r, year) * 0.8,
      age: between(r, 0.4, 0.8),
      loads: r() < 0.7 ? pile(r, one(r, ["boxes", "cans", "tubs", "barrels", "sacks"]), 1.3) : [],
      laden: 0.4,
      pace: between(r, 0.85, 1.15),
      crew: stands && r() < 0.6 ? [] : [driver(r, [0.9, 0.18, 1.44])],
    }),
  },
  {
    id: "cab",
    model: "cab",
    rig: "wagon",
    half: 0.76,
    speed: 2.5,
    able: COACHES,
    about: CARDS.cab,
    dress: (r, year, stands) => ({
      ...horse(r),
      paint: [
        near(r, pick(r, COACH)),
        pick(r, [
          [BLACK, 3],
          [[0.16, 0.12, 0.03], 1],
          [[0.12, 0.02, 0.015], 1],
        ]),
        CREAM,
      ],
      dirt: mud(r, year) * 0.6,
      age: between(r, 0.3, 0.7),
      pace: between(r, 0.85, 1.15),
      crew: stands && r() < 0.5 ? [] : [driver(r, [1.22, 0.1, 1.34])],
    }),
  },
  {
    id: "carriage",
    model: "carriage",
    rig: "wagon",
    half: 0.8,
    speed: 2.7,
    able: COACHES,
    about: CARDS.carriage,
    dress: (r, year, stands) => ({
      ...horse(r),
      paint: [
        near(r, pick(r, COACH)),
        pick(r, [
          [BLACK, 2],
          [[0.12, 0.02, 0.015], 1.4],
          [[0.18, 0.13, 0.035], 1],
        ]),
        CREAM,
      ],
      dirt: mud(r, year) * 0.55,
      age: between(r, 0.25, 0.65),
      pace: between(r, 0.85, 1.15),
      crew: stands && r() < 0.6 ? [] : [driver(r, [1.04, 0.08, 1.28])],
    }),
  },
  {
    id: "hearse",
    model: "hearse",
    rig: "wagon",
    half: 0.76,
    speed: 1.1,
    able: COACHES,
    about: CARDS.hearse,
    dress: (r, year, stands) => ({
      ...horse(r),
      coat: [
        [0.016, 0.014, 0.013],
        [0.011, 0.01, 0.01],
        [0.55, 0.52, 0.48],
      ],
      socks: 0,
      paint: [BLACK, BLACK, CREAM],
      dirt: mud(r, year) * 0.4,
      age: 0.2,
      crew: stands ? [] : [driver(r, [1.3, 0, 1.48], 0, uniform([0.012, 0.012, 0.013]))],
    }),
  },
  {
    id: "hand-cart",
    model: "hand-cart",
    rig: "cart",
    half: 0.55,
    speed: 1.1,
    able: HAUL,
    about: CARDS["hand-cart"],
    dress: (r, year) => ({
      paint: [near(r, pick(r, BOARDS)), pick(r, WHEELS), ROPE],
      dirt: mud(r, year),
      age: between(r, 0.6, 1),
      loads: r() < 0.6 ? pile(r, one(r, ["boxes", "sacks", "barrels"]), 1.3).slice(0, 4) : [],
    }),
  },
  {
    id: "barrow",
    model: "barrow",
    rig: "cart",
    half: 0.4,
    speed: 1,
    able: HAUL,
    about: CARDS.barrow,
    dress: (r, year) => ({
      paint: [near(r, pick(r, BOARDS)), [0.27, 0.26, 0.23], ROPE],
      dirt: Math.min(1, mud(r, year) + 0.2),
      age: between(r, 0.7, 1),
    }),
  },
  {
    id: "bicycle",
    model: "bicycle",
    rig: "cart",
    half: 0.3,
    speed: 4,
    able: HAUL,
    about: CARDS.bicycle,
    dress: (r, year) => ({
      paint: [near(r, year < 1950 ? BLACK : enamel(r, year)), BLACK, CREAM],
      dirt: mud(r, year) * 0.6,
      age: between(r, 0.3, 0.9),
      lean: 14,
    }),
  },

  {
    id: "slide",
    model: "slide",
    rig: "sled",
    half: 0.58,
    speed: 1.45,
    able: HAUL,
    about: CARDS.slide,
    dress: (r, _, stands) => {
      const full = r() < (stands ? 0.5 : 0.75),
        what = pick(r, FREIGHT),
        rides = r() < 0.4;
      return {
        ...horse(r),
        paint: [near(r, pick(r, BOARDS)), pick(r, BOARDS), ROPE],
        dirt: 0.35,
        age: between(r, 0.7, 1),
        loads: full ? pile(r, what, SLIDE) : [],
        over: full ? OVER[what] : 0,
        laden: full ? 0.8 : 0.2,
        pace: between(r, 0.92, 1.12),
        crew: stands
          ? r() < 0.4
            ? [leader(r, 2.26)]
            : []
          : [rides ? driver(r, [0.78, 0.36, 0.4], 48) : leader(r, 2.26)],
      };
    },
  },
  {
    id: "catamaran",
    model: "catamaran",
    rig: "sled",
    half: 0.6,
    speed: 1.35,
    able: HAUL,
    about: CARDS.catamaran,
    dress: (r) => {
      const what = pick(r, [
        ["logs", 3],
        ["firewood", 2],
        ["boughs", 0.7],
      ] as const);
      return {
        ...horse(r),
        paint: [ROPE, ROPE, ROPE],
        dirt: 0.3,
        age: 1,
        loads: pile(r, what, 2.4),
        over: OVER[what],
        laden: 1,
        crew: [leader(r, 2.36)],
      };
    },
  },
  {
    id: "sleigh",
    model: "sleigh",
    rig: "sled",
    half: 0.5,
    speed: 2.8,
    able: HAUL,
    about: CARDS.sleigh,
    dress: (r, _, stands) => ({
      ...horse(r),
      paint: [
        near(r, pick(r, COACH)),
        pick(r, [
          [[0.16, 0.12, 0.03], 1],
          [[0.12, 0.02, 0.015], 1],
        ]),
        CREAM,
      ],
      dirt: 0.12,
      age: between(r, 0.2, 0.6),
      pace: between(r, 0.85, 1.15),
      crew: stands ? [] : [driver(r, [-0.32, 0.2, 0.62])],
    }),
  },
  {
    id: "van-sleigh",
    model: "van-sleigh",
    rig: "sled",
    half: 0.58,
    speed: 2.1,
    able: HAUL,
    about: CARDS["van-sleigh"],
    dress: (r, _, stands) => ({
      ...horse(r),
      paint: [near(r, pick(r, BOARDS)), pick(r, BOARDS), ROPE],
      dirt: 0.25,
      age: between(r, 0.4, 0.9),
      loads: pile(r, one(r, ["boxes", "cans", "tubs", "sacks"]), 1.2),
      laden: 0.4,
      pace: between(r, 0.88, 1.12),
      crew: stands && r() < 0.5 ? [] : [driver(r, [0.42, 0.14, 0.92])],
    }),
  },

  {
    id: "tram",
    model: "tram",
    rig: "tram",
    half: 1.08,
    speed: 5.2,
    able: LONG,
    about: CARDS.tram,
    dress: (_, year) => ({
      paint:
        year < 1926
          ? [[0.17, 0.028, 0.018], CREAM, [0.05, 0.04, 0.03]]
          : [[0.02, 0.036, 0.024], CREAM, [0.05, 0.04, 0.03]],
      dirt: 0.35,
      age: 0.35,
      lamps: 1,
      without: [year < 1926 ? "arch" : "deck"],
      crew: [{ at: [3.45, 0.1, 0.86], clip: "stand", paint: uniform([0.014, 0.018, 0.03]) }],
    }),
  },
];

interface Motor {
  half: number;
  speed?: number;
  able?: Able;
  /** When it was made, for its paint. */ made: number;
  wheel: Hand["at"] | null;
  paint?: (r: R, body: Rgb) => [Rgb, Rgb, Rgb];
  loads?: (r: R) => Load[];
  dress?: Partial<Dress>;
}
const RIMS: Rgb = [0.014, 0.014, 0.015],
  WHITE: Rgb = [0.48, 0.46, 0.4],
  KHAKI: Rgb = [0.065, 0.065, 0.035];
const twoTone =
  (share: number) =>
  (r: R, body: Rgb): [Rgb, Rgb, Rgb] => [
    body,
    r() < share ? near(r, one(r, [WHITE, WHITE, [0.04, 0.15, 0.18], [0.03, 0.05, 0.09]])) : body,
    body,
  ];
const wings = (r: R, body: Rgb): [Rgb, Rgb, Rgb] => [body, r() < 0.7 ? RIMS : body, body];
const freight = (deck: number) => (r: R) => (r() < 0.7 ? pile(r, pick(r, FREIGHT), deck) : []);

/** Motors by model: how wide, how fast, where the driver sits: 0.94 m under the roof, or a cap comes through it. */
const MOTORS: Record<string, Motor> = {
  "car-05": {
    half: 0.85,
    speed: 4.6,
    made: 1905,
    wheel: [0.8, -0.24, 1.02],
    paint: (r, b) => [
      b,
      near(
        r,
        pick(r, [
          [[0.09, 0.03, 0.02], 2],
          [CREAM, 1],
        ]),
      ),
      b,
    ],
  },
  "tourer-20": { half: 0.86, speed: 5.6, made: 1920, wheel: [0.94, -0.28, 1.02] },
  "van-20": {
    half: 0.86,
    speed: 5.4,
    made: 1920,
    wheel: [1.06, -0.28, 1.02],
    paint: (r) => [
      near(r, pick(r, BOARDS)),
      pick(r, [
        [[0.16, 0.12, 0.04], 1],
        [RIMS, 1],
      ]),
      RIMS,
    ],
  },
  "lorry-20": {
    half: 1.02,
    speed: 4.4,
    able: LONG,
    made: 1920,
    wheel: [2.22, -0.34, 1.3],
    paint: (r) => [near(r, pick(r, BOARDS)), [0.05, 0.02, 0.015], RIMS],
    loads: freight(3.2),
  },
  "lorry-30": {
    half: 0.97,
    speed: 6,
    able: LONG,
    made: 1934,
    wheel: [1.76, -0.3, 1.08],
    paint: wings,
    loads: freight(2.7),
  },
  "sedan-35": { half: 0.86, made: 1934, wheel: [1.02, 0.32, 0.8] },
  "sedan-40": { half: 0.93, made: 1940, wheel: [1.12, 0.36, 0.74] },
  "sedan-50": { half: 0.95, made: 1950, wheel: [1.16, 0.36, 0.72], paint: twoTone(0.35) },
  "small-55": { half: 0.79, made: 1953, wheel: [0.94, 0.32, 0.63] },
  "sedan-60": { half: 0.99, made: 1960, wheel: [1.1, 0.38, 0.49], paint: twoTone(0.5) },
  "estate-60": { half: 0.99, made: 1960, wheel: [1.1, 0.38, 0.55], paint: twoTone(0.6) },
  "sedan-72": { half: 0.91, made: 1972, wheel: [1, 0.36, 0.44] },
  "hatch-82": { half: 0.8, made: 1981, wheel: [0.86, 0.34, 0.42] },
  "sedan-88": {
    half: 0.88,
    made: 1987,
    wheel: [0.98, 0.36, 0.46],
    paint: (r, b) => [b, r() < 0.5 ? [0.1, 0.11, 0.12] : b, b],
  },
  "sedan-96": { half: 0.87, made: 1995, wheel: [1, 0.36, 0.49] },
  "cross-14": { half: 0.92, made: 2014, wheel: [1.14, 0.38, 0.72] },
  "van-90": {
    half: 0.92,
    made: 1990,
    wheel: [1.5, 0.38, 0.74],
    paint: (_, b) => [b, [0.09, 0.08, 0.08], b],
  },
  "pickup-85": { half: 0.99, made: 1985, wheel: [1.16, 0.38, 0.82] },
  "army-lorry": {
    half: 1.03,
    speed: 6.4,
    able: LONG,
    made: 1941,
    wheel: [1.36, 0.34, 1.07],
    paint: () => [KHAKI, [0.1, 0.1, 0.055], KHAKI],
  },
  "lorry-40": {
    half: 1.03,
    speed: 6.4,
    able: LONG,
    made: 1945,
    wheel: [1.36, 0.34, 1.07],
    paint: (r) => [
      near(
        r,
        pick(r, [
          [[0.03, 0.05, 0.04], 1],
          [[0.1, 0.02, 0.016], 1],
          [[0.02, 0.035, 0.07], 1],
        ]),
      ),
      RIMS,
      RIMS,
    ],
    loads: freight(2.4),
  },
  "van-46": { half: 1, speed: 6.8, made: 1946, wheel: [1.36, 0.34, 1.07], paint: wings },
  "mail-62": {
    half: 0.98,
    made: 1960,
    wheel: [1.1, 0.38, 0.8],
    paint: () => [[0.22, 0.015, 0.012], [0.22, 0.015, 0.012], RIMS],
  },
  "lorry-70": {
    half: 1.15,
    speed: 6.6,
    able: LONG,
    made: 1972,
    wheel: [2.16, 0.38, 1.06],
    paint: (r, b) => [b, near(r, [0.5, 0.49, 0.45]), b],
  },
  bus: {
    half: 1.27,
    speed: 6.4,
    able: BUSES,
    made: 1955,
    wheel: [5.48, 0.62, 1.16],
    paint: () => [
      [0.6, 0.6, 0.57],
      [0.24, 0.02, 0.02],
      [0.17, 0.125, 0.045],
    ],
  },
  "bus-75": {
    half: 1.3,
    speed: 6.4,
    able: BUSES,
    made: 1975,
    wheel: [6.43, 0.62, 1.16],
    paint: () => [
      [0.55, 0.55, 0.53],
      [0.03, 0.07, 0.18],
      [0.5, 0.5, 0.48],
    ],
  },
};
const plain = (_: R, body: Rgb): [Rgb, Rgb, Rgb] => [body, body, body];
/** One kind of motor; `at` moves its driver to the other side where the rule of the road asks it. */
const motor = (
  model: string,
  m: Motor,
  id = model,
  about = CARDS[model],
  dress: (r: R) => Partial<Dress> = () => ({}),
): Kind => ({
  id,
  model,
  rig: "motor",
  half: m.half,
  speed: m.speed ?? 7.6,
  able: m.able ?? CARS,
  about,
  dress: (r, year, stands) => ({
    paint: (m.paint ?? plain)(r, enamel(r, m.made)),
    dirt: mud(r, year),
    age: between(r, 0.1, Math.min(0.75, 0.25 + Math.max(0, year - m.made) * 0.03)),
    lamps: stands ? 0 : 1,
    loads: m.loads?.(r),
    laden: 0.3,
    pace: between(r, 0.88, 1.1),
    crew: stands || !m.wheel ? [] : [{ at: m.wheel, clip: "wheel", paint: clothes(r) }],
    ...dress(r),
  }),
});
KINDS.push(...Object.entries(MOTORS).map(([model, m]) => motor(model, m)));
/** Pale cars with a sign on the roof, as photographed in George Street in 1952; before that they looked like any other. */
const PALE: Rgb[] = [
  [0.5, 0.48, 0.42],
  [0.34, 0.36, 0.33],
  [0.4, 0.34, 0.2],
];
KINDS.push(
  ...Object.entries(TAXIS).map(([model, about]) =>
    motor(model, MOTORS[model], `taxi-${model}`, about, (r) => {
      if (model === "sedan-35") return {};
      const c = near(
        r,
        model === "sedan-60"
          ? pick(r, [
              [[0.2, 0.02, 0.016], 1],
              [PALE[0], 1],
            ])
          : one(r, PALE),
      );
      return { paint: [c, c, c] };
    }),
  ),
);
export const kind = new Map(KINDS.map((k) => [k.id, k]));

type Curve = [number, number][];
/** What goes about and what stands at the kerb: how common each is by year, on wheels or, once snow lies, on runners. The first number is for what goes; standing ones are as common unless told otherwise. */
const SHARES: { kind: string; when?: "wheels" | "snow"; go: Curve; stand?: Curve }[] = [
  {
    kind: "long-cart",
    when: "wheels",
    go: [
      [1850, 8],
      [1910, 8],
      [1930, 5],
      [1945, 2.8],
      [1955, 0.6],
      [1961, 0],
    ],
    stand: [
      [1850, 8],
      [1915, 8],
      [1935, 5],
      [1949, 3],
      [1957, 0.4],
      [1961, 0],
    ],
  },
  {
    kind: "box-cart",
    when: "wheels",
    go: [
      [1850, 2.5],
      [1910, 2],
      [1935, 0.8],
      [1948, 0],
    ],
    stand: [
      [1850, 2],
      [1910, 1.4],
      [1935, 0.4],
      [1948, 0],
    ],
  },
  {
    kind: "wagon",
    when: "wheels",
    go: [
      [1876, 0],
      [1890, 1.2],
      [1910, 3],
      [1930, 2.6],
      [1945, 1.5],
      [1952, 0.3],
      [1956, 0],
    ],
  },
  {
    kind: "carriage",
    when: "wheels",
    go: [
      [1850, 0.8],
      [1880, 1.6],
      [1905, 1.6],
      [1918, 0.5],
      [1928, 0],
    ],
  },
  {
    kind: "cab",
    when: "wheels",
    go: [
      [1862, 0],
      [1885, 0.7],
      [1898, 1.5],
      [1914, 1.2],
      [1922, 0.4],
      [1928, 0],
    ],
  },
  {
    kind: "hearse",
    when: "wheels",
    go: [
      [1880, 0],
      [1895, 0.12],
      [1942, 0.12],
      [1947, 0],
    ],
    stand: [[1850, 0]],
  },
  {
    kind: "slide",
    when: "snow",
    go: [
      [1850, 9],
      [1910, 9],
      [1932, 5.5],
      [1947, 2.8],
      [1956, 0.4],
      [1961, 0],
    ],
  },
  {
    kind: "catamaran",
    when: "snow",
    go: [
      [1850, 2.6],
      [1915, 2.4],
      [1940, 1],
      [1951, 0],
    ],
  },
  {
    kind: "sleigh",
    when: "snow",
    go: [
      [1850, 1.5],
      [1900, 3],
      [1918, 1.5],
      [1932, 0.4],
      [1940, 0],
    ],
  },
  {
    kind: "van-sleigh",
    when: "snow",
    go: [
      [1876, 0],
      [1895, 1.4],
      [1930, 1.8],
      [1947, 0.8],
      [1954, 0],
    ],
  },
  {
    kind: "hand-cart",
    go: [[1850, 0]],
    stand: [
      [1850, 1.2],
      [1915, 1.2],
      [1945, 0.4],
      [1956, 0],
    ],
  },
  {
    kind: "barrow",
    go: [[1850, 0]],
    stand: [
      [1850, 1],
      [1915, 0.9],
      [1945, 0.3],
      [1958, 0],
    ],
  },
  {
    kind: "bicycle",
    go: [[1850, 0]],
    stand: [
      [1891, 0],
      [1899, 1.2],
      [1938, 2],
      [1960, 1],
      [2000, 0.8],
    ],
  },
  {
    kind: "car-05",
    go: [
      [1903, 0],
      [1906, 0.5],
      [1912, 0.8],
      [1917, 0.4],
      [1921, 0],
    ],
  },
  {
    kind: "tourer-20",
    go: [
      [1911, 0],
      [1916, 1.6],
      [1922, 4],
      [1928, 4.5],
      [1934, 1.4],
      [1939, 0],
    ],
  },
  {
    kind: "van-20",
    go: [
      [1915, 0],
      [1920, 1],
      [1930, 1.4],
      [1937, 0.2],
      [1940, 0],
    ],
  },
  {
    kind: "lorry-20",
    go: [
      [1917, 0],
      [1922, 0.9],
      [1931, 1],
      [1939, 0],
    ],
  },
  {
    kind: "lorry-30",
    go: [
      [1928, 0],
      [1933, 1.8],
      [1941, 1.6],
      [1948, 0.4],
      [1952, 0],
    ],
  },
  {
    kind: "sedan-35",
    go: [
      [1932, 0],
      [1936, 2.8],
      [1942, 3.2],
      [1949, 1.2],
      [1955, 0],
    ],
  },
  {
    kind: "taxi-sedan-35",
    go: [
      [1930, 0],
      [1934, 0.8],
      [1943, 1],
      [1949, 0],
    ],
  },
  {
    kind: "sedan-40",
    go: [
      [1938, 0],
      [1941, 2],
      [1948, 4.4],
      [1953, 2],
      [1959, 0],
    ],
  },
  {
    kind: "lorry-40",
    go: [
      [1937, 0],
      [1941, 1.2],
      [1948, 2.6],
      [1956, 1.5],
      [1965, 0],
    ],
  },
  {
    kind: "army-lorry",
    go: [
      [1940, 0],
      [1941.5, 2.4],
      [1944.5, 2.4],
      [1946, 0],
    ],
  },
  {
    kind: "van-46",
    go: [
      [1945, 0],
      [1948, 1.2],
      [1956, 1],
      [1963, 0],
    ],
  },
  {
    kind: "bus",
    go: [
      [1947.5, 0],
      [1949, 1.1],
      [1968, 1],
      [1976, 0],
    ],
    stand: [[1850, 0]],
  },
  {
    kind: "sedan-50",
    go: [
      [1948, 0],
      [1951, 4],
      [1957, 4.4],
      [1963, 1.4],
      [1968, 0],
    ],
  },
  {
    kind: "taxi-sedan-50",
    go: [
      [1949, 0],
      [1952, 1.1],
      [1958, 0.9],
      [1961, 0],
    ],
  },
  {
    kind: "small-55",
    go: [
      [1950, 0],
      [1955, 2.4],
      [1962, 2],
      [1970, 0],
    ],
  },
  {
    kind: "mail-62",
    go: [
      [1954, 0],
      [1958, 0.35],
      [1980, 0.3],
      [1986, 0],
    ],
  },
  {
    kind: "sedan-60",
    go: [
      [1957, 0],
      [1960, 3.5],
      [1966, 5],
      [1971, 2],
      [1976, 0],
    ],
  },
  {
    kind: "estate-60",
    go: [
      [1957, 0],
      [1961, 1],
      [1968, 1.2],
      [1975, 0],
    ],
  },
  {
    kind: "taxi-sedan-60",
    go: [
      [1958, 0],
      [1961, 0.9],
      [1968, 0.9],
      [1972, 0],
    ],
  },
  {
    kind: "lorry-70",
    go: [
      [1959, 0],
      [1964, 1],
      [2000, 0.9],
    ],
  },
  {
    kind: "sedan-72",
    go: [
      [1967, 0],
      [1971, 5],
      [1979, 6],
      [1985, 2],
      [1990, 0],
    ],
  },
  {
    kind: "taxi-sedan-72",
    go: [
      [1970, 0],
      [1973, 0.9],
      [1983, 0.8],
      [1987, 0],
    ],
  },
  {
    kind: "pickup-85",
    go: [
      [1974, 0],
      [1978, 0.9],
      [1990, 1.4],
      [2000, 1.6],
      [2010, 0.8],
      [2018, 0],
    ],
  },
  {
    kind: "bus-75",
    go: [
      [1973, 0],
      [1977, 1],
      [2000, 0.9],
    ],
    stand: [[1850, 0]],
  },
  {
    kind: "hatch-82",
    go: [
      [1977, 0],
      [1981, 2.6],
      [1989, 3],
      [1996, 0.6],
      [2003, 0],
    ],
  },
  {
    kind: "sedan-88",
    go: [
      [1983, 0],
      [1987, 4],
      [1994, 5],
      [2000, 2.6],
      [2010, 0.2],
      [2013, 0],
    ],
  },
  {
    kind: "taxi-sedan-88",
    go: [
      [1985, 0],
      [1988, 0.8],
      [2000, 0.8],
      [2010, 0],
    ],
  },
  {
    kind: "van-90",
    go: [
      [1986, 0],
      [1989, 1.6],
      [2000, 1.8],
      [2010, 1],
      [2018, 0],
    ],
  },
  {
    kind: "sedan-96",
    go: [
      [1991, 0],
      [1995, 3],
      [2000, 6],
      [2010, 6.5],
      [2026, 3.6],
    ],
  },
  {
    kind: "cross-14",
    go: [
      [2004, 0],
      [2010, 2],
      [2018, 5],
      [2026, 6],
    ],
  },
];
/** Before the streets were ploughed, most motors were laid up while snow lay. */
const PLOUGHED: Curve = [
  [1922, 0],
  [1930, 0.3],
  [1942, 0.75],
  [1955, 1],
];
/** How many go about and how many stand, all told. A photograph of Water Street in June 1962 shows it packed with motors. */
const GOING: Curve = [
    [1850, 15],
    [1890, 23],
    [1914, 28],
    [1935, 30],
    [1950, 44],
    [1962, 62],
    [1974, 62],
    [1976, 64],
    [2000, 68],
  ],
  STANDING: Curve = [
    [1850, 16],
    [1890, 27],
    [1914, 33],
    [1935, 38],
    [1950, 76],
    [1962, 124],
    [1974, 118],
    [1976, 96],
    [2000, 104],
  ];
const at = (c: Curve, y: number) => {
  if (y <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++)
    if (y <= c[i][0]) {
      const [a, v] = c[i - 1],
        [b, w] = c[i];
      return v + ((w - v) * (y - a)) / (b - a);
    }
  return c[c.length - 1][1];
};

export const count = (year: number) => ({
  go: Math.round(at(GOING, year)),
  stand: Math.round(at(STANDING, year)),
});
/** What the holder of ticket `u` (0 to 1) is in a year. The same ticket gives the same vehicle in most years, so few change as the slider moves. */
export function draw(u: number, year: number, snow: boolean, stands: boolean): Kind | null {
  const ploughed = snow ? at(PLOUGHED, year) : 1,
    list = SHARES.filter((s) => !s.when || s.when === (snow ? "snow" : "wheels"))
      .map((s) => {
        const k = kind.get(s.kind)!;
        return { k, w: at((stands && s.stand) || s.go, year) * (k.rig === "motor" ? ploughed : 1) };
      })
      .filter((l) => l.w > 0),
    all = list.reduce((s, l) => s + l.w, 0);
  let t = u * all;
  for (const l of list) if ((t -= l.w) <= 0) return l.k;
  return list[list.length - 1]?.k ?? null;
}

/** How much traffic each street has beside Water Street. */
const BUSY: Record<string, number> = {
  "Water Street": 1,
  "New Gower Street": 1,
  "Duckworth Street": 0.9,
  "Gower Street": 0.8,
  "Queen’s Road": 0.8,
  "Harbour Drive": 0.8,
  "Adelaide Street": 0.7,
  "Queen Street": 0.45,
  "Barter’s Hill": 0.4,
  "Beck’s Cove": 0.4,
  "George Street": 0.35,
  "Stewart’s Cove": 0.35,
  "Holdsworth Street": 0.3,
  "Codner’s Cove": 0.3,
  "Rennie’s Cove": 0.3,
  "Bishop’s Cove": 0.3,
  "Waldegrave Street": 0.3,
  "Carter’s Hill": 0.18,
  "Bates Street": 0.16,
  "Bates Hill": 0.2,
  "Henry Street": 0.14,
  "Livingstone Street": 0.16,
  "Lime Street": 0.1,
  "James Street": 0.08,
  "Flower Hill": 0.08,
  "Notre Dame Street": 0.06,
  "Williams’ Lane": 0.05,
  "Wickford Street": 0.05,
  "Moore Street": 0.03,
};
export const busy = (street: string) => BUSY[street] ?? 0.04;
