import type { Load } from "./rig";
import type { Rgb } from "./stock";

export type R = () => number;
/** Someone who goes with a vehicle: on it (forward, left and up from its origin, turned to the left in degrees) or on foot beside it. */
export interface Hand {
  at: [number, number, number];
  turn?: number;
  clip: "sit" | "wheel" | "stand" | "walk";
  paint: [Rgb, Rgb, Rgb];
  reins?: boolean;
}
/** How one vehicle is painted, loaded, harnessed and manned. */
export interface Dress {
  paint: [Rgb, Rgb, Rgb];
  dirt: number;
  age: number;
  snow?: number;
  lamps?: number;
  /** Colours of the horse: coat, mane and legs, markings; how much white it has on its legs, and its size beside the others. */
  coat?: [Rgb, Rgb, Rgb];
  socks?: number;
  tall?: number;
  without?: string[];
  loads?: Load[];
  crew?: Hand[];
  /** Standing without its horse, shafts on the ground. */
  loose?: boolean;
  /** Leaning to the right, in degrees. */
  lean?: number;
  /** Metres its load sticks out behind. */
  over?: number;
  /** How heavily loaded, 0 to 1, and how it goes beside others of its kind. */
  laden?: number;
  pace?: number;
}

type Weighted<T> = readonly (readonly [T, number])[];
export const pick = <T>(r: R, list: Weighted<T>): T => {
  let t = r() * list.reduce((s, [, n]) => s + n, 0);
  for (const [v, n] of list) if ((t -= n) <= 0) return v;
  return list[list.length - 1][0];
};
export const one = <T>(r: R, list: readonly T[]): T => list[Math.floor(r() * list.length)];
export const between = (r: R, a: number, b: number) => a + r() * (b - a);
/** The same paint a little lighter or darker, as no two pots were alike. */
export const near = (r: R, c: Rgb, by = 0.15): Rgb => {
  const k = 1 - by + r() * 2 * by;
  return [c[0] * k, c[1] * k, c[2] * k];
};

const COATS: Weighted<[Rgb, Rgb, Rgb]> = [
  [
    [
      [0.05, 0.022, 0.011],
      [0.012, 0.01, 0.009],
      [0.5, 0.46, 0.41],
    ],
    5,
  ],
  [
    [
      [0.026, 0.015, 0.01],
      [0.011, 0.01, 0.009],
      [0.5, 0.46, 0.41],
    ],
    4,
  ],
  [
    [
      [0.016, 0.014, 0.013],
      [0.011, 0.01, 0.01],
      [0.55, 0.52, 0.48],
    ],
    3,
  ],
  [
    [
      [0.11, 0.042, 0.015],
      [0.085, 0.034, 0.013],
      [0.58, 0.53, 0.46],
    ],
    2,
  ],
  [
    [
      [0.32, 0.31, 0.285],
      [0.17, 0.16, 0.15],
      [0.42, 0.4, 0.38],
    ],
    1.6,
  ],
  [
    [
      [0.17, 0.165, 0.16],
      [0.045, 0.043, 0.042],
      [0.45, 0.43, 0.41],
    ],
    1,
  ],
  [
    [
      [0.2, 0.125, 0.062],
      [0.022, 0.018, 0.015],
      [0.5, 0.45, 0.38],
    ],
    1,
  ],
];
export const horse = (r: R) => ({
  coat: pick(r, COATS),
  socks: r() < 0.45 ? 0 : r(),
  tall: between(r, 0.94, 1.03),
});

/** Wheels were whitened, painted red or blue, or left to the weather. */
export const WHEELS: Weighted<Rgb> = [
  [[0.46, 0.45, 0.41], 5],
  [[0.27, 0.26, 0.23], 3],
  [[0.17, 0.028, 0.018], 2],
  [[0.035, 0.055, 0.095], 1.4],
  [[0.2, 0.14, 0.055], 1],
];
export const BOARDS: Weighted<Rgb> = [
  [[0.055, 0.085, 0.12], 2],
  [[0.16, 0.035, 0.022], 2],
  [[0.05, 0.085, 0.055], 2],
  [[0.24, 0.225, 0.19], 2],
  [[0.11, 0.085, 0.055], 2],
];
export const ROPE: Rgb = [0.3, 0.28, 0.24],
  BLACK: Rgb = [0.014, 0.014, 0.015],
  CREAM: Rgb = [0.5, 0.47, 0.38];
/** Coachbuilders' colours. */
export const COACH: Weighted<Rgb> = [
  [BLACK, 4],
  [[0.055, 0.01, 0.01], 2],
  [[0.012, 0.028, 0.018], 2],
  [[0.012, 0.018, 0.04], 1.4],
];
/** Paint of motors by the year they were made: black and dark first, pale and in two tones in the fifties, then earth colours, then white, grey, red and blue. */
const MOTOR: [number, Weighted<Rgb>][] = [
  [
    1900,
    [
      [BLACK, 7],
      [[0.02, 0.034, 0.022], 1.5],
      [[0.012, 0.018, 0.036], 1.5],
      [[0.055, 0.012, 0.012], 1],
    ],
  ],
  [
    1934,
    [
      [BLACK, 5],
      [[0.013, 0.02, 0.04], 2],
      [[0.02, 0.032, 0.026], 1.6],
      [[0.05, 0.05, 0.05], 1.3],
      [[0.055, 0.014, 0.014], 1.3],
      [[0.17, 0.15, 0.115], 0.8],
    ],
  ],
  [
    1949,
    [
      [BLACK, 2.5],
      [[0.05, 0.1, 0.11], 1.6],
      [[0.02, 0.035, 0.07], 1.6],
      [[0.17, 0.25, 0.2], 1.3],
      [[0.3, 0.29, 0.25], 1.6],
      [[0.12, 0.12, 0.12], 1.2],
      [[0.12, 0.02, 0.018], 1.1],
      [[0.16, 0.23, 0.27], 1.2],
    ],
  ],
  [
    1957,
    [
      [[0.5, 0.49, 0.45], 2.4],
      [[0.14, 0.24, 0.3], 1.8],
      [[0.02, 0.035, 0.07], 1.2],
      [[0.26, 0.05, 0.035], 1.2],
      [[0.14, 0.24, 0.16], 1.2],
      [BLACK, 1],
      [[0.36, 0.3, 0.19], 1.2],
      [[0.36, 0.13, 0.09], 0.7],
    ],
  ],
  [
    1968,
    [
      [[0.45, 0.43, 0.38], 2],
      [[0.16, 0.095, 0.035], 1.5],
      [[0.07, 0.1, 0.045], 1.5],
      [[0.3, 0.18, 0.03], 1.4],
      [[0.03, 0.075, 0.18], 1.5],
      [[0.2, 0.03, 0.022], 1.3],
      [[0.1, 0.045, 0.025], 1.2],
    ],
  ],
  [
    1979,
    [
      [[0.52, 0.52, 0.5], 2.2],
      [[0.2, 0.02, 0.016], 2],
      [[0.03, 0.055, 0.13], 1.8],
      [[0.2, 0.205, 0.21], 1.6],
      [[0.27, 0.23, 0.17], 1.4],
      [[0.12, 0.07, 0.035], 1],
      [BLACK, 0.8],
    ],
  ],
  [
    1989,
    [
      [[0.55, 0.55, 0.54], 2.2],
      [[0.17, 0.016, 0.016], 1.8],
      [[0.02, 0.06, 0.05], 1.7],
      [[0.025, 0.045, 0.11], 1.8],
      [[0.24, 0.245, 0.25], 1.8],
      [[0.07, 0.09, 0.13], 1.2],
      [BLACK, 1.2],
      [[0.1, 0.02, 0.025], 1],
    ],
  ],
  [
    2005,
    [
      [[0.66, 0.66, 0.65], 2.4],
      [BLACK, 2.2],
      [[0.07, 0.072, 0.075], 2.2],
      [[0.34, 0.345, 0.35], 2],
      [[0.2, 0.014, 0.014], 1.1],
      [[0.018, 0.04, 0.11], 1.2],
      [[0.03, 0.05, 0.06], 0.6],
    ],
  ],
];
export const enamel = (r: R, made: number) =>
  near(r, pick(r, MOTOR.findLast(([y]) => y <= made)![1]));

const JACKETS: readonly Rgb[] = [
    [0.03, 0.028, 0.027],
    [0.062, 0.045, 0.031],
    [0.055, 0.055, 0.057],
    [0.016, 0.021, 0.032],
    [0.085, 0.068, 0.047],
    [0.022, 0.018, 0.016],
  ],
  TROUSERS: readonly Rgb[] = [
    [0.028, 0.027, 0.027],
    [0.05, 0.042, 0.034],
    [0.022, 0.024, 0.03],
    [0.07, 0.064, 0.056],
  ],
  CAPS: readonly Rgb[] = [
    [0.045, 0.036, 0.028],
    [0.022, 0.021, 0.021],
    [0.075, 0.062, 0.046],
    [0.05, 0.05, 0.052],
  ];
export const clothes = (r: R): [Rgb, Rgb, Rgb] => [
  near(r, one(r, JACKETS)),
  near(r, one(r, TROUSERS)),
  near(r, one(r, CAPS)),
];
export const uniform = (c: Rgb): [Rgb, Rgb, Rgb] => [c, c, c];

/** Streets were mud until the thirties, and the vehicles in them no cleaner. */
export const mud = (r: R, year: number) =>
  year < 1932
    ? between(r, 0.42, 0.85)
    : year < 1947
      ? between(r, 0.28, 0.6)
      : between(r, 0.1, 0.42);

const jog = (r: R, by: number) => (r() - 0.5) * 2 * by;
/** Casks standing in a row, a pile of cases or sacks, fish, wood: loads that fit a deck `long` by about 0.9 metres. Everything is measured from the middle of the deck. */
type Pile = (r: R, long: number) => Load[];
const row =
  (part: string, step: number, wide: number, turn: number, tall: number, high: number): Pile =>
  (r, long) => {
    const n = Math.floor((long + 0.12) / step),
      out: Load[] = [];
    for (let k = 0; k < high; k++)
      for (let i = 0; i < n - k; i++)
        for (const s of wide ? [-1, 1] : [0])
          if (k === 0 || r() < 0.8)
            out.push({
              part,
              at: [
                (i - (n - 1 - k) / 2) * step + jog(r, 0.012),
                s * wide + jog(r, 0.012),
                k * tall,
              ],
              turn: turn + jog(r, 3) + (r() < 0.5 ? 180 : 0),
            });
    return out;
  };
const PILES: Record<string, Pile> = {
  barrels: (r, long) => {
    const n = Math.floor((long + 0.1) / 0.55);
    return Array.from({ length: n }, (_, i) => ({
      part: "barrel",
      at: [(i - (n - 1) / 2) * 0.55, jog(r, 0.05), 0],
      turn: r() * 360,
    }));
  },
  puncheons: (r, long) =>
    (long > 2 ? [-0.53, 0.53] : [0]).map((f) => ({
      part: "puncheon",
      at: [f, 0, 0.01],
      turn: r() < 0.5 ? 0 : 180,
    })),
  cases: row("case", 0.5, 0.31, 90, 0.4, 2),
  chests: row("chest", 0.58, 0, 90, 0.5, 2),
  tea: row("tea", 0.52, 0.24, 0, 0.48, 1),
  boxes: row("box", 0.48, 0.2, 0, 0.26, 3),
  sacks: (r) => [{ part: "sacks", at: [0.2, 0, 0], turn: r() < 0.5 ? 0 : 180 }],
  fish: (r, long) =>
    (long > 2 ? [-0.58, 0.58] : [0]).flatMap((f) =>
      [0, 1].map((k) => ({
        part: "fish",
        at: [f + jog(r, 0.03), jog(r, 0.03), k * 0.27] as [number, number, number],
        turn: k * 180 + jog(r, 4),
      })),
    ),
  firewood: (r) => [{ part: "firewood", at: [0, 0, 0], turn: r() < 0.5 ? 0 : 180 }],
  coal: () => [{ part: "coal", at: [0, 0, 0] }],
  hay: () => [{ part: "hay", at: [0, 0, 0] }],
  boughs: () => [{ part: "boughs", at: [0, 0, 0] }],
  covered: () => [{ part: "tarp", at: [0.1, 0, 0] }],
  trunks: (r) => [
    { part: "trunk", at: [-0.35, 0.02, 0], turn: jog(r, 6) },
    { part: "trunk", at: [0.42, 0, 0], turn: 90 + jog(r, 6) },
    { part: "box", at: [-0.4, 0, 0.5], turn: jog(r, 20) },
  ],
  cans: (r) =>
    [-0.36, 0, 0.36].flatMap((f) =>
      [-0.2, 0.2].map((l) => ({
        part: "can",
        at: [f, l, 0] as [number, number, number],
        turn: r() * 360,
      })),
    ),
  tubs: (r) =>
    [-0.56, 0, 0.56].map((f) => ({ part: "tub", at: [f, jog(r, 0.04), 0], turn: r() * 360 })),
  boards: (r) => [{ part: "boards", at: [-0.55, 0, 0], turn: jog(r, 1.5) }],
  logs: () => [{ part: "logs", at: [-0.75, 0, 0] }],
};
export const pile = (r: R, what: string, long: number): Load[] => PILES[what](r, long);
/** What came up from the wharves and went to the shops, by how common it was. */
export const FREIGHT: Weighted<string> = [
  ["barrels", 5],
  ["cases", 3],
  ["sacks", 3],
  ["puncheons", 1.4],
  ["fish", 2.4],
  ["chests", 1.2],
  ["tea", 0.7],
  ["covered", 1],
  ["trunks", 0.7],
  ["boards", 0.8],
  ["firewood", 1.2],
  ["tubs", 0.7],
  ["boxes", 1],
  ["hay", 0.7],
];
