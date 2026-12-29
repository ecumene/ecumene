import type { Basis, Cite } from "../../../data/types";
import { END } from "../../../years";
import type { Maker, RGB, Scheme } from "./kit";

/** What a pier was mostly used for. */
export type Trade = "fish" | "general" | "coal" | "ships" | "lumber";
/** Something that lies about on the wharves. `size` is metres along the pier, across it and up. `share`: how often it is met with, by trade. */
export interface Goods {
  name: string;
  size: [number, number, number];
  from: number;
  to: number;
  share: Partial<Record<Trade, number>>;
  season?: "summer" | "winter";
  paint?: Scheme[];
  build: (m: Maker, r: () => number) => void;
  title: string;
  text: string;
  cites?: Cite[];
  basis: Basis;
}

const photo = (...n: number[]): Cite[] => n.map((i) => ({ id: `photo-mun-${i}` }));
type P = [number, number, number];
/** Paint of everything that has none of its own: hull is coal, deck iron, trim new wood, house whitewash, sail old canvas. */
export const PLAIN: Scheme = {
  hull: [0.02, 0.02, 0.021],
  deck: [0.045, 0.042, 0.04],
  trim: [1.35, 1.2, 0.92],
  house: [0.5, 0.49, 0.45],
  sail: [0.3, 0.265, 0.205],
  funnel: [0.2, 0.1, 0.05],
  bottom: [0.155, 0.042, 0.028],
  spar: [1.1, 0.85, 0.55],
};

const barrel = (m: Maker, x: number, z: number, h = 0.74, r = 0.27) => {
  m.use("barrel");
  m.turned(
    [x, 0, z],
    [
      [r * 0.84, 0],
      [r, h * 0.3],
      [r, h * 0.7],
      [r * 0.84, h],
      [r * 0.77, h],
      [r * 0.77, h - 0.03],
    ],
    9,
    { v: 1 },
  );
};
/** A cask on its side from a to b, a little off the ground on chocks. */
const cask = (m: Maker, a: P, b: P, r: number) => {
  const mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  m.use("barrel");
  m.pole(a, mid, r * 0.82, r, 9, { foot: true, upright: true });
  m.pole(b, mid, r * 0.82, r, 9, { foot: true, upright: true });
};
const box = (
  m: Maker,
  x: number,
  y: number,
  z: number,
  l: number,
  h: number,
  w: number,
  turn = 0,
) => {
  const c = (Math.cos(turn) * l) / 2,
    s = (Math.sin(turn) * l) / 2;
  m.beam([x - c, y + h / 2, z - s], [x + c, y + h / 2, z + s], w, h, { under: false });
};
/** A heap: `at(u, v)` runs from the middle out; ragged round the edge. */
const heap = (m: Maker, l: number, w: number, h: number, r: () => number, n = 7, rough = 0.3) => {
  const bump = Array.from({ length: (n + 1) * (n + 1) }, () => r());
  m.sheet(
    n,
    n,
    (i, j) => {
      const x = (i / n) * 2 - 1,
        z = (j / n) * 2 - 1,
        b = bump[i * (n + 1) + j],
        e = Math.max(Math.abs(x), Math.abs(z)),
        k = e === 0 ? 1 : e / Math.hypot(x, z),
        d = Math.hypot(x, z) * k;
      return [
        x * k * (l / 2) * (0.96 - rough * 0.4 + rough * 0.5 * b),
        Math.max(-0.02, h * Math.pow(1 - d * d, 0.85) * (1.05 - rough + rough * 1.1 * b)),
        z * k * (w / 2) * (0.96 - rough * 0.4 + rough * 0.5 * b),
      ];
    },
    (i, j) => [(i / n) * l, (j / n) * w],
  );
};
/** Half the outline of a split cod, nape to tail, metres. */
const COD: [number, number][] = [
  [-0.262, 0.05],
  [-0.235, 0.112],
  [-0.17, 0.126],
  [-0.03, 0.098],
  [0.12, 0.044],
  [0.27, 0.03],
];
/** One split cod, cut from the eighteen painted on its skin, lying flat with its edges a little up. */
const cod = (m: Maker, x: number, z: number, turn: number, r: () => number) => {
  const c = Math.cos(turn),
    s = Math.sin(turn),
    k = 0.82 + r() * 0.3,
    way: P = [c, 0, s],
    u = ((Math.floor(r() * 3) + 0.5) * 2) / 3 - (x * c + z * s),
    v = (Math.floor(r() * 6) + 0.5) / 3 - (x * s - z * c),
    y = 0.035 + r() * 0.02;
  m.use("fish", "bare", 0.8 + r() * 0.2);
  m.face(
    [...COD, ...COD.map(([a, b]): [number, number] => [a, -b]).reverse()]
      .map(([a, b]): P => [x + (a * c - b * s) * k, y, z + (a * s + b * c) * k])
      .reverse(),
    way,
    { normal: [0, 1, 0], u0: u, v0: v },
  );
};
/** A flat coil of rope: turns laid side by side, so many deep. */
const coil = (
  m: Maker,
  x: number,
  y: number,
  z: number,
  out: number,
  hole: number,
  deep: number,
) => {
  const rope = 0.045,
    turns = Math.round((out - hole) / rope),
    edge: [number, number][] = [];
  for (let k = 0; k < deep; k++)
    edge.push([out - rope * 0.35, y + k * rope], [out, y + (k + 0.5) * rope]);
  for (let k = 0; k < turns; k++)
    edge.push(
      [out - (k + 0.5) * rope, y + deep * rope + 0.008],
      [out - (k + 1) * rope, y + deep * rope - 0.01],
    );
  m.use("rope");
  m.turned([x, 0, z], [...edge, [hole, y]], 14, { cap: false });
};

export const GOODS: Goods[] = [
  {
    name: "barrels",
    size: [2.5, 1.35, 0.76],
    from: 1850,
    to: 1955,
    share: { fish: 3, general: 5, coal: 0.5, ships: 1.5 },
    title: "Barrels",
    basis: "likely",
    build(m, r) {
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 2; j++)
          if (i + j * 4 !== 5)
            barrel(m, -0.93 + i * 0.6 + r() * 0.05, -0.32 + j * 0.6 + r() * 0.05);
      cask(m, [0.95, 0.27, 0.08], [0.95, 0.27, 0.8], 0.27);
    },
    text: "Flour, pork, herring, molasses and seal oil all came and went in barrels, which the coopers of the town made and mended on the merchants’ premises.",
  },
  {
    name: "puncheons",
    size: [2.9, 1.25, 0.95],
    from: 1850,
    to: 1940,
    share: { general: 2.6, fish: 1 },
    title: "Molasses puncheons",
    basis: "likely",
    build(m) {
      m.use("timber");
      for (const z of [-0.36, 0.36])
        m.beam([-1.4, 0.05, z], [1.4, 0.05, z], 0.14, 0.1, { under: false });
      for (const x of [-0.95, 0, 0.95]) cask(m, [x, 0.52, -0.56], [x, 0.52, 0.56], 0.44);
    },
    text: "Molasses came from the West Indies in puncheons of a hundred gallons or so, in ships that had carried salt fish out.",
  },
  {
    name: "drums",
    size: [2.0, 1.2, 0.62],
    from: 1850,
    to: 1935,
    share: { fish: 2.6, general: 0.6 },
    title: "Fish casks",
    basis: "likely",
    build(m) {
      for (const [x, z, y] of [
        [-0.7, -0.3, 0],
        [-0.1, -0.32, 0],
        [0.5, -0.28, 0],
        [-0.65, 0.28, 0],
        [-0.05, 0.3, 0],
        [-0.4, 0, 0.58],
      ] as P[]) {
        m.use("barrel");
        m.turned(
          [x, y, z],
          [
            [0.27, 0],
            [0.285, 0.28],
            [0.27, 0.56],
          ],
          9,
          { v: 1 },
        );
      }
    },
    text: "Dried cod for Brazil was screwed down into small casks called drums; fish for Europe went loose in the hold.",
  },
  {
    name: "crates",
    size: [2.6, 1.7, 1.35],
    from: 1860,
    to: 1985,
    share: { general: 5, ships: 0.6, fish: 0.6 },
    title: "Packing cases",
    basis: "likely",
    build(m, r) {
      for (const [x, y, z, l, h, w, fresh] of [
        [-0.7, 0, -0.2, 1.1, 0.75, 0.9, 1],
        [0.55, 0, -0.3, 0.95, 0.62, 0.75, 0],
        [-0.6, 0.75, -0.15, 0.8, 0.5, 0.6, 1],
        [0.6, 0, 0.5, 0.7, 0.45, 0.5, 1],
        [-0.55, 0, 0.62, 0.9, 0.4, 0.5, 0],
      ]) {
        m.use("timber", fresh ? "trim" : "bare", 0.72 + r() * 0.28);
        const t = (r() - 0.5) * 0.12;
        box(m, x, y, z, l, h, w, t);
        for (const q of [-0.42, 0.42])
          box(m, x + q * l * Math.cos(t), y, z + q * l * Math.sin(t), 0.07, h + 0.015, w + 0.03, t);
      }
    },
    text: "Dry goods, tools and provisions came by steamer in wooden cases and were carted up the coves to the shops of Water Street.",
  },
  {
    name: "deals",
    size: [5.0, 1.35, 1.05],
    from: 1850,
    to: 1975,
    share: { coal: 2.2, general: 1.2, ships: 1.6, lumber: 2 },
    title: "Lumber",
    basis: "photo",
    cites: photo(2950),
    build(m, r) {
      for (let k = 0; k < 6; k++) {
        m.use("planks", k % 2 ? "trim" : "bare", 0.75 + r() * 0.25);
        m.beam(
          [-2.4 + r() * 0.15, 0.13 + k * 0.155, 0],
          [2.4 - r() * 0.2, 0.13 + k * 0.155, 0],
          1.2 - r() * 0.06,
          0.125,
          { under: false },
        );
        m.use("timber");
        for (const x of [-1.6, 0, 1.6])
          m.beam([x, 0.055 + k * 0.155, -0.6], [x, 0.055 + k * 0.155, 0.6], 0.06, 0.035, {
            under: false,
          });
      }
      for (let k = 0; k < 3; k++) {
        m.use("timber", "trim");
        m.beam(
          [-2.2 + r() * 0.3, 1.0 + k * 0.03, -0.35 + k * 0.33],
          [2.1, 1.0 + k * 0.03, -0.2 + k * 0.28],
          0.2,
          0.035,
        );
      }
    },
    text: "Sawn boards and deals, landed from schooners for the lumber yards and for the repairs the wharves always needed.",
  },
  {
    name: "stacks",
    size: [5.4, 3.3, 1.85],
    from: 1850,
    to: 1900,
    share: { lumber: 9 },
    title: "Stacks of lumber",
    basis: "printed",
    cites: [{ id: "plan-1880", page: 8 }],
    build(m, r) {
      for (const z of [-0.82, 0.82])
        for (let k = 0; k < 8; k++) {
          const y = 0.16 + k * 0.215,
            l = 2.55 - r() * 0.2;
          m.use("planks", k % 3 === 1 ? "bare" : "trim", 0.7 + r() * 0.3);
          m.beam([-l, y, z], [l - r() * 0.15, y, z], 1.5 - r() * 0.05, 0.175, { under: false });
          m.use("timber", "bare", 0.8);
          for (const x of [-2, 0, 2])
            m.beam([x, y - 0.108, z - 0.77], [x, y - 0.108, z + 0.77], 0.09, 0.04, {
              under: false,
            });
        }
    },
    text: "The insurance plan of 1880 marks a lumber yard here and prints stacks six feet high the whole length of the wharf, and twelve feet and more behind it.",
  },
  {
    name: "baulks",
    size: [6.2, 2.2, 0.55],
    from: 1850,
    to: 1962,
    share: { ships: 1.6, coal: 1.2, lumber: 1 },
    title: "Squared timber",
    basis: "photo",
    cites: photo(2950),
    build(m, r) {
      for (let k = 0; k < 9; k++) {
        const y = k < 6 ? 0.13 : 0.39,
          z = k < 6 ? -0.85 + k * 0.33 : -0.55 + (k - 6) * 0.42,
          a = (r() - 0.5) * 0.28;
        m.use("timber", "bare", 0.75 + r() * 0.25);
        m.beam([-2.9 + r() * 0.5, y, z - a], [2.9 - r() * 0.5, y, z + a], 0.25, 0.25, {
          under: false,
        });
      }
    },
    text: "Baulks of pine and birch for wharf work. A photograph of the dockyard shows them lying in just such loose fans.",
  },
  {
    name: "coal",
    size: [4.6, 3.0, 1.25],
    from: 1850,
    to: 1962,
    share: { coal: 7 },
    title: "Coal",
    basis: "likely",
    build(m, r) {
      m.use("lumps", "hull");
      heap(m, 4.6, 3.0, 1.25, r, 8);
    },
    cites: photo(2948),
    text: "Coal came from Cape Breton and from Britain and was sold off the wharves by the ton. Nearly every fire in the town burned it, and the snow about the coal wharves was black.",
  },
  {
    name: "pile",
    size: [2.7, 1.8, 1.25],
    from: 1850,
    to: 1950,
    share: { fish: 5 },
    title: "Dry cod under canvas",
    basis: "photo",
    cites: photo(2942, 2940),
    build(m, r) {
      m.use("timber");
      for (const x of [-1.05, 0, 1.05])
        m.beam([x, 0.05, -0.75], [x, 0.05, 0.75], 0.12, 0.1, { under: false });
      m.use("stack");
      box(m, 0, 0.1, 0, 2.3, 0.95, 1.4);
      // The canvas lies on top and hangs down over the sides, in folds at the corners.
      const cut = [-1, -0.985, -0.95, -0.5, 0, 0.5, 0.95, 0.985, 1],
        fall = [0.62, 0.3, 0.03, 0, 0, 0, 0.03, 0.3, 0.62],
        wave = Array.from({ length: 81 }, () => r() - 0.5);
      m.use("canvas", "sail");
      m.sheet(
        8,
        8,
        (i, j) => {
          const out = Math.max(fall[i], fall[j]),
            f = 1 + out * 0.1 * wave[i * 9 + j] * 2;
          return [
            cut[i] * 1.28 * f,
            1.13 -
              out * (1 + 0.3 * wave[j * 9 + i]) -
              0.05 * Math.abs(wave[i * 9 + j]) * (out ? 0 : 1),
            cut[j] * 0.83 * f,
          ];
        },
        (i, j) => [
          cut[i] * 1.3 + (cut[i] < 0 ? -1 : 1) * fall[i],
          cut[j] * 0.85 + (cut[j] < 0 ? -1 : 1) * fall[j],
        ],
      );
      m.use("stone");
      for (const [x, z] of [
        [-0.8, 0.3],
        [0.7, -0.35],
        [0.1, 0.5],
      ])
        m.turned(
          [x, 1.1, z],
          [
            [0.13, 0],
            [0.15, 0.07],
            [0.07, 0.15],
          ],
          6,
        );
    },
    text: "Dried cod was piled on the wharf and covered with canvas against rain and dew until it was shipped. A photograph shows a merchant’s premises on Water Street white with fish spread out and in piles.",
  },
  {
    name: "spread",
    size: [4.0, 2.4, 0.05],
    from: 1850,
    to: 1945,
    share: { fish: 4.5 },
    season: "summer",
    title: "Cod spread to dry",
    basis: "photo",
    cites: [{ id: "photo-mun-archives-395" }, ...photo(2942)],
    build(m, r) {
      for (let row = 0; row < 4; row++)
        for (let x = -1.95 + r() * 0.2, k = row; x < 1.95; x += 0.2 + r() * 0.07, k++)
          if (r() < 0.95)
            cod(
              m,
              x,
              -0.9 + row * 0.6 + (r() - 0.5) * 0.07,
              ((k % 2 ? 1 : -1) * Math.PI) / 2 + (r() - 0.5) * 0.35,
              r,
            );
    },
    text: "In dry weather the merchants gave the fish a last airing, laid out in rows on the wharves with a path left between. Photographs of Tessier’s and Ayre’s wharves in the 1880s show them white with it. At a sign of rain, and at night, it was piled up and covered.",
  },
  {
    name: "tubs",
    size: [2.7, 2.5, 0.86],
    from: 1850,
    to: 1915,
    share: { fish: 2.2 },
    title: "Tubs",
    basis: "photo",
    cites: [{ id: "photo-mun-archives-395" }],
    build(m, r) {
      for (const [x, z] of [
        [-0.66, -0.6],
        [0.62, -0.62],
        [-0.02, 0.56],
      ]) {
        const turn = r() * 3;
        m.use("barrel");
        m.turned(
          [x, 0, z],
          [
            [0.54, 0],
            [0.61, 0.4],
            [0.6, 0.84],
            [0.555, 0.84],
            [0.55, 0.77],
          ],
          16,
          { v: 0.9, cap: false },
        );
        m.use("planks", "trim", 0.8);
        m.face(
          Array.from(
            { length: 12 },
            (_, k): P => [
              x + Math.cos((k * Math.PI) / 6) * 0.555,
              0.775,
              z - Math.sin((k * Math.PI) / 6) * 0.555,
            ],
          ),
          [Math.cos(turn), 0, Math.sin(turn)],
          { normal: [0, 1, 0] },
        );
      }
    },
    text: "Great tubs four feet across, hooped with wood, stand on Ayre’s wharf in a photograph of the 1880s. It does not show what was in them.",
  },
  {
    name: "barrow",
    size: [2.2, 0.75, 0.62],
    from: 1850,
    to: 1945,
    share: { fish: 3.4, general: 0.3 },
    title: "Handbarrow of dry cod",
    basis: "photo",
    cites: photo(2940),
    build(m, r) {
      m.use("timber", "bare", 0.9);
      for (const z of [-0.27, 0.27]) m.beam([-1.08, 0.2, z], [1.08, 0.2, z], 0.06, 0.08);
      for (const x of [-0.42, 0, 0.42]) m.beam([x, 0.23, -0.27], [x, 0.23, 0.27], 0.12, 0.03);
      for (const x of [-0.5, 0.5])
        for (const z of [-0.27, 0.27])
          m.beam([x, 0.2, z], [x, 0, z], 0.06, 0.06, { up: [1, 0, 0], ends: false });
      for (let k = 0; k < 5; k++) {
        m.use(k === 4 ? "fish" : "stack", "bare", 0.75 + k * 0.06);
        const a = (r() - 0.5) * 0.2;
        m.beam(
          [-0.55 + k * 0.05, 0.28 + k * 0.065, a],
          [0.55 - k * 0.04, 0.28 + k * 0.065, -a],
          0.62 - k * 0.06,
          0.066,
        );
      }
    },
    text: "Two men carried fish between ship, scales and store on a barrow like this one. The photograph it follows shows a load on the hook of the scales.",
  },
  {
    name: "rope",
    size: [2.0, 1.1, 0.3],
    from: 1850,
    to: END,
    share: { ships: 4, general: 1.4, fish: 1, coal: 0.6 },
    title: "Rope and blocks",
    basis: "guess",
    build(m, r) {
      coil(m, -0.48, 0, 0, 0.5, 0.17, 3);
      coil(m, 0.52, 0, 0.12, 0.38, 0.08, 1);
      let a: P = [-0.02, 0.03, -0.3];
      for (let k = 0; k < 7; k++) {
        const b: P = [a[0] + 0.13 + r() * 0.05, 0.03, a[2] + (r() - 0.55) * 0.13];
        m.pole(a, b, 0.022, 0.022, 5);
        a = b;
      }
      m.use("timber", "spar");
      box(m, 0.5, 0, -0.44, 0.34, 0.12, 0.22, 0.5);
      box(m, 0.1, 0, 0.5, 0.3, 0.12, 0.2, -0.8);
    },
    text: "Hawsers and running gear lay coiled wherever a ship was fitting out. The ropewalk in the west end of the town supplied most of it.",
  },
  {
    name: "anchor",
    size: [3.0, 1.9, 0.9],
    from: 1850,
    to: 1950,
    share: { ships: 2.4, general: 0.4 },
    title: "Anchor and chain",
    basis: "guess",
    build(m, r) {
      m.use("iron", "deck");
      m.pole([-1.3, 0.75, 0], [1.25, 0.1, 0], 0.065, 0.085, 7);
      m.pole([1.25, 0.1, 0], [0.95, 0.09, 0.85], 0.085, 0.05, 6);
      m.pole([1.25, 0.1, 0], [0.95, 0.09, -0.85], 0.085, 0.05, 6);
      for (const z of [-0.8, 0.8])
        m.face(
          [
            [1.05, 0.02, z - 0.15],
            [0.75, 0.03, z * 1.08 - 0.02],
            [0.95, 0.2, z * 1.1],
          ],
          [1, 0, 0],
        );
      m.use("timber");
      m.pole([-1.1, 0, -0.75], [-1.1, 1.35, 0.75], 0.07, 0.07, 6, { cap: true });
      m.use("lumps", "deck");
      const [a, b] = [0.9, 0.7];
      for (let k = 0; k < 3; k++) {
        const x = -0.2 + r() * 0.5,
          z = 0.55 - k * 0.1;
        m.turned(
          [x, 0, z],
          [
            [a / 2 - k * 0.08, 0],
            [b / 2 - k * 0.08, 0.09 + k * 0.05],
            [0.05, 0.15 + k * 0.05],
          ],
          8,
        );
      }
    },
    text: "Spare ground tackle for the schooners. Where on the wharves it lay in a given year is not recorded.",
  },
  {
    name: "spars",
    size: [8.4, 1.3, 0.75],
    from: 1850,
    to: 1945,
    share: { ships: 2.2 },
    title: "Spars",
    basis: "photo",
    cites: photo(2942),
    build(m, r) {
      m.use("timber");
      for (const x of [-2.6, 2.4]) {
        m.beam([x, 0.18, -0.6], [x, 0.18, 0.6], 0.2, 0.2);
        for (const z of [-0.5, 0.5]) m.beam([x, 0.1, z], [x, 0, z], 0.2, 0.2, { up: [1, 0, 0] });
      }
      for (let k = 0; k < 4; k++) {
        const z = -0.42 + k * 0.28;
        m.use("timber", k % 2 ? "spar" : "bare");
        m.pole([-4.1 + r(), 0.4, z], [4.0 - r() * 1.4, 0.4, z + 0.06], 0.12 + r() * 0.03, 0.08, 7, {
          cap: true,
          foot: true,
        });
      }
    },
    text: "Booms, gaffs and spare topmasts, laid on blocks to keep them straight and dry.",
  },
  {
    name: "pelts",
    size: [3.2, 2.2, 0.75],
    from: 1863,
    to: 1945,
    share: { ships: 1.5, general: 1.5, coal: 1 },
    season: "winter",
    title: "Seal pelts",
    basis: "photo",
    cites: photo(2943, 2945),
    build(m, r) {
      for (let k = 0; k < 16; k++) {
        const ring = k < 9 ? 1 : 0.5,
          t = k * 2.4,
          x = Math.cos(t) * 1.15 * ring,
          z = Math.sin(t) * 0.72 * ring,
          y = k < 9 ? 0.05 + r() * 0.12 : 0.3 + r() * 0.25,
          a = r() * 3,
          c = Math.cos(a),
          s = Math.sin(a),
          l = 0.62,
          w = 0.36;
        m.use("canvas", k % 3 ? "house" : "deck", 0.7 + r() * 0.3);
        m.sheet(
          4,
          2,
          (i, j) => {
            const u = (i / 4) * 2 - 1,
              v = j - 1,
              o = w * Math.sqrt(Math.max(0.03, 1 - u * u));
            return [
              x + c * u * l - s * v * o,
              y + 0.13 * (1 - v * v) * (1 - u * u * 0.6) - 0.05,
              z + s * u * l + c * v * o,
            ];
          },
          (i, j) => [i * 0.3, j * 0.35],
        );
      }
    },
    text: "The sealing steamers came home from late March on and threw their pelts, skin and fat together, on to the merchants’ wharves to be counted and weighed. Photographs show men sorting them in heaps like these.",
  },
  {
    name: "truck",
    size: [1.5, 0.6, 1.1],
    from: 1895,
    to: 1965,
    share: { general: 1.8 },
    title: "Hand truck",
    basis: "photo",
    cites: photo(2949),
    build(m) {
      m.use("timber", "bare", 0.85);
      for (const z of [-0.2, 0.2]) m.beam([-0.55, 0.16, z], [0.62, 1.0, z], 0.05, 0.06);
      for (const k of [0.15, 0.5, 0.82])
        m.beam(
          [-0.55 + 1.17 * k, 0.16 + 0.84 * k, -0.2],
          [-0.55 + 1.17 * k, 0.16 + 0.84 * k, 0.2],
          0.08,
          0.025,
        );
      m.use("iron", "deck");
      for (const z of [-0.27, 0.27])
        m.pole([-0.34, 0.15, z - 0.025], [-0.34, 0.15, z + 0.025], 0.15, 0.15, 10, {
          cap: true,
          foot: true,
        });
      m.beam([-0.72, 0.03, 0], [-0.52, 0.05, 0], 0.42, 0.02);
      m.use("timber");
      m.beam([0.5, 0.45, 0], [0.62, 0, 0], 0.05, 0.05, { up: [0, 0, 1] });
    },
    text: "Longshoremen wheeled cases and sacks into the sheds on two-wheeled trucks.",
  },
  {
    name: "sacks",
    size: [2.2, 1.5, 0.85],
    from: 1880,
    to: 1980,
    share: { general: 2.6, coal: 0.8 },
    title: "Sacks on a tray",
    basis: "photo",
    cites: photo(2949),
    build(m, r) {
      m.use("timber");
      m.beam([-1, 0.13, 0], [1, 0.13, 0], 1.25, 0.05);
      for (const x of [-0.8, 0, 0.8]) m.beam([x, 0.05, -0.62], [x, 0.05, 0.62], 0.1, 0.1);
      m.use("canvas", "sail");
      for (const [x, y, z, a] of [
        [-0.55, 0.16, -0.3, 0],
        [0.4, 0.16, -0.3, 0.1],
        [-0.5, 0.16, 0.32, 0.1],
        [0.45, 0.16, 0.3, -0.1],
        [-0.1, 0.4, -0.05, 1.5],
        [0.6, 0.4, 0, 1.4],
        [0.15, 0.63, 0, 0.2],
      ]) {
        const c = Math.cos(a),
          s = Math.sin(a),
          f = 0.9 + r() * 0.2;
        m.sheet(
          4,
          4,
          (i, j) => {
            const u = (i / 4) * 2 - 1,
              t = (j / 4) * Math.PI,
              w = 0.24 * Math.pow(1 - u * u * u * u * 0.9, 0.5);
            const px = u * 0.44 * f,
              pz = -Math.cos(t) * w;
            return [x + c * px - s * pz, y + Math.sin(t) * w * 0.95, z + s * px + c * pz];
          },
          (i, j) => [i * 0.2, j * 0.14],
        );
      }
    },
    text: "Flour, sugar, salt and cement came in sacks and went ashore on wooden trays slung from the ship’s derrick. The photograph this follows is of a steamer pier near the middle of the twentieth century.",
  },
  {
    name: "trays",
    size: [2.1, 1.5, 0.95],
    from: 1925,
    to: 1975,
    share: { general: 2.6 },
    title: "Cargo trays",
    basis: "photo",
    cites: photo(2949),
    build(m, r) {
      for (let k = 0; k < 6; k++) {
        const a = (r() - 0.5) * 0.1,
          y = 0.04 + k * 0.145;
        m.use("timber", k === 5 ? "trim" : "bare", 0.7 + r() * 0.3);
        for (const z of [-0.55, 0.55])
          m.beam([-0.95, y, z], [0.95, y, z], 0.1, 0.08, { under: false });
        m.beam([-0.98, y + 0.065, a], [0.98, y + 0.065, -a], 1.28, 0.04);
      }
      m.use("rope");
      m.turned(
        [-0.3, 0.9, 0],
        [
          [0.3, 0],
          [0.33, 0.06],
          [0.2, 0.1],
          [0.12, 0.05],
        ],
        9,
        { cap: false },
      );
    },
    text: "Wooden trays for slinging cargo, stacked with their ropes, as in a photograph of a steamer pier near the middle of the twentieth century.",
  },
  {
    name: "oil",
    size: [2.4, 1.4, 0.9],
    from: 1922,
    to: END,
    share: { ships: 2.4, general: 1.6, coal: 1.8, fish: 1.2 },
    title: "Oil drums",
    basis: "guess",
    paint: [
      [0.1, 0.028, 0.02],
      [0.02, 0.06, 0.12],
      [0.035, 0.07, 0.04],
      [0.05, 0.05, 0.05],
      [0.3, 0.17, 0.03],
    ].map((c) => ({ ...PLAIN, hull: c as RGB })),
    build(m, r) {
      m.use("ribbed", "hull");
      const drum = (x: number, z: number) => {
        m.use("painted", r() < 0.7 ? "hull" : "funnel");
        m.turned(
          [x, 0, z],
          [
            [0.285, 0],
            [0.285, 0.28],
            [0.3, 0.3],
            [0.285, 0.32],
            [0.285, 0.56],
            [0.3, 0.58],
            [0.285, 0.6],
            [0.285, 0.88],
            [0.26, 0.865],
          ],
          10,
        );
      };
      for (const [x, z] of [
        [-0.85, -0.3],
        [-0.2, -0.33],
        [0.42, -0.28],
        [-0.5, 0.3],
        [0.15, 0.32],
      ])
        drum(x, z);
      m.use("painted", "hull");
      m.pole([0.95, 0.29, -0.4], [0.95, 0.29, 0.48], 0.285, 0.285, 10, { cap: true, foot: true });
    },
    text: "Forty-five gallon drums of fuel and lubricating oil came with the motor boats and stayed on the wharves as long as the boats did.",
  },
  {
    name: "wooden boxes",
    size: [2.6, 1.3, 1.3],
    from: 1946,
    to: 1984,
    share: { fish: 5, ships: 0.8 },
    title: "Fish boxes",
    basis: "likely",
    build(m, r) {
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) {
          const n = 2 + Math.floor(r() * 3);
          for (let k = 0; k < n; k++) {
            const x = -0.85 + i * 0.86,
              z = -0.3 + j * 0.6,
              t = (r() - 0.5) * 0.08;
            m.use("timber", r() < 0.3 ? "trim" : "bare", 0.6 + r() * 0.3);
            box(m, x, k * 0.3, z, 0.76, 0.26, 0.46, t);
            for (const q of [-0.36, 0.36])
              box(m, x + q * Math.cos(t), k * 0.3 + 0.02, z + q * Math.sin(t), 0.05, 0.28, 0.48, t);
          }
        }
    },
    text: "Wooden boxes for iced fish from the draggers.",
  },
  {
    name: "boxes",
    size: [2.6, 1.3, 1.3],
    from: 1976,
    to: END,
    share: { fish: 6, ships: 1 },
    title: "Fish boxes",
    basis: "likely",
    paint: [
      [0.2, 0.23, 0.24],
      [0.02, 0.09, 0.22],
      [0.34, 0.15, 0.03],
    ].map((c) => ({ ...PLAIN, hull: c as RGB })),
    build(m, r) {
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) {
          const n = 2 + Math.floor(r() * 3);
          for (let k = 0; k < n; k++) {
            m.use("painted", "hull", 0.85);
            box(m, -0.85 + i * 0.86, k * 0.3, -0.3 + j * 0.6, 0.78, 0.27, 0.48, (r() - 0.5) * 0.08);
          }
        }
    },
    text: "Plastic boxes for iced fish took the place of wooden ones in the 1970s and 1980s.",
  },
  {
    name: "twine",
    size: [3.2, 2.0, 0.7],
    from: 1870,
    to: 1966,
    share: { fish: 1.2, ships: 1.6 },
    title: "Nets",
    basis: "likely",
    paint: [
      [0.42, 0.27, 0.17],
      [0.22, 0.19, 0.16],
      [0.7, 0.62, 0.5],
    ].map((c) => ({ ...PLAIN, spar: c as RGB })),
    build(m, r) {
      m.use("rope", "spar");
      heap(m, 3.2, 2.0, 0.62, r, 9, 0.9);
      m.use("timber", "bare", 0.8);
      for (let k = 0; k < 8; k++) {
        const x = -1.2 + r() * 2.4,
          z = -0.5 + r();
        m.pole([x, 0.3 + r() * 0.2, z], [x + 0.12, 0.3 + r() * 0.2, z + 0.08], 0.05, 0.05, 6, {
          cap: true,
          foot: true,
        });
      }
    },
    text: "Cotton and hemp nets, barked brown against rot, with wooden floats.",
  },
  {
    name: "nets",
    size: [3.4, 2.2, 0.85],
    from: 1963,
    to: END,
    share: { fish: 5, ships: 3 },
    title: "Trawl net",
    basis: "likely",
    paint: [
      [0.09, 0.25, 0.14],
      [0.62, 0.25, 0.09],
      [0.07, 0.2, 0.26],
    ].map((c) => ({ ...PLAIN, spar: c as RGB })),
    build(m, r) {
      m.use("rope", "spar");
      heap(m, 3.4, 2.2, 0.75, r, 9, 0.9);
      m.use("painted", "funnel");
      for (let k = 0; k < 9; k++)
        m.turned(
          [-1.3 + r() * 2.6, 0.12 + r() * 0.42, -0.6 + r() * 1.2],
          [
            [0.03, 0],
            [0.1, 0.05],
            [0.1, 0.12],
            [0.03, 0.17],
          ],
          6,
        );
    },
    text: "Trawls were hauled out on the quay to be mended. Nylon and polythene took the place of cotton and hemp in the 1960s, and nets turned from brown to green and orange.",
  },
  {
    name: "doors",
    size: [2.8, 1.0, 1.35],
    from: 1950,
    to: 2000,
    share: { ships: 1.6, fish: 1.6 },
    title: "Trawl doors",
    basis: "likely",
    build(m) {
      for (const z of [-0.18, 0.12]) {
        m.use("timber", "bare", 0.7);
        m.beam([-1.2, 0.62, z], [1.2, 0.62, z + 0.05], 0.07, 1.05);
        m.use("iron", "funnel");
        for (const y of [0.1, 1.14]) m.beam([-1.24, y, z + 0.02], [1.24, y, z + 0.05], 0.12, 0.09);
        for (const x of [-0.7, 0.1, 0.8])
          m.beam([x, 0.08, z + 0.05], [x, 1.16, z + 0.06], 0.1, 0.1, { up: [1, 0, 0] });
      }
    },
    text: "A pair of doors spreads the mouth of the trawl as it is towed. They wear out on the bottom and lie about rusting.",
  },
  {
    name: "pallets",
    size: [2.6, 1.3, 1.3],
    from: 1962,
    to: END,
    share: { general: 5, fish: 1.5, coal: 2 },
    title: "Pallets",
    basis: "guess",
    build(m, r) {
      for (const [x, n] of [
        [-0.66, 8],
        [0.68, 5],
      ])
        for (let k = 0; k < n; k++) {
          const y = k * 0.145,
            a = (r() - 0.5) * 0.06;
          m.use("timber", r() < 0.4 ? "trim" : "bare", 0.75);
          m.beam([x - 0.58, y + 0.13, a], [x + 0.58, y + 0.13, -a], 1.0, 0.022);
          m.beam([x - 0.58, y + 0.012, a], [x + 0.58, y + 0.012, -a], 0.95, 0.022, {
            under: false,
          });
          for (const z of [-0.45, 0, 0.45])
            m.beam([x - 0.57, y + 0.07, z], [x + 0.57, y + 0.07, z], 0.09, 0.09, { under: false });
        }
    },
    text: "After the harbour was filled in, cargo was moved by fork-lift truck on pallets.",
  },
];
