import type { V3 } from "../../buildings/mesher";
import { bend, C, once, Shape, type RGB } from "./mesh";

const TAU = Math.PI * 2,
  wave = (a: number, k: number) =>
    0.5 * Math.sin(a * k + 1.7) +
    0.3 * Math.sin(a * k * 2.3 + 0.4) +
    0.2 * Math.sin(a * k * 5.1 + 2.9);

export type Heaped =
  | "apples"
  | "potatoes"
  | "turnips"
  | "cabbage"
  | "coal"
  | "ash"
  | "onions"
  | "none";
const HEAP: Record<Heaped, RGB> = {
  apples: [0.34, 0.075, 0.03],
  potatoes: [0.25, 0.18, 0.11],
  turnips: [0.36, 0.27, 0.17],
  cabbage: [0.15, 0.24, 0.085],
  coal: [0.012, 0.012, 0.013],
  ash: [0.2, 0.19, 0.18],
  onions: [0.38, 0.2, 0.07],
  none: [0, 0, 0],
};
/** A domed heap filling something round. */
const heaped = (s: Shape, r: number, y: number, h: number, what: Heaped) => {
  s.ink("heap", HEAP[what], { age: 0.3, gloss: what === "apples" ? 0.35 : 0, ao: 0.95 }).slide(
    r * 3.3,
    y,
  );
  const n = 5;
  s.turn(
    Array.from({ length: n + 1 }, (_, i): [number, number] => {
      const t = 1 - i / n;
      return [r * t, y + h * (1 - t * t)];
    }),
    14,
  );
};

/** A barrel standing on its end. `head` and `belly` are radii; hoops of split wood, or of iron. */
export const cask = (
  h: number,
  head: number,
  belly: number,
  tint: RGB,
  hoop: "wood" | "iron",
  open: Heaped | null = null,
) =>
  once(
    `cask${h}${head}${tint}${hoop}${open}`,
    () =>
      new Shape((s) => {
        const n = 16,
          r = (y: number) =>
            head + (belly - head) * Math.sin(Math.PI * Math.min(1, Math.max(0, y / h))) ** 0.85,
          ys = [0, 0.16, 0.5, 0.84, 1].map((t) => t * h);
        s.ink("wood", tint, { age: 0.6 }).slide(h * 7.7);
        s.turn(
          ys.map((y) => [r(y), y]),
          n,
          { staves: true },
        );
        s.turn(
          [
            [head, h],
            [head - 0.018, h],
          ],
          n,
        );
        s.turn(
          [
            [head - 0.018, h],
            [head - 0.02, h - (open ? h * 0.3 : 0.035)],
          ],
          n,
          { ao: (y) => (y > h - 0.01 ? 1 : 0.45) },
        );
        if (open && open !== "none") heaped(s, head - 0.012, h - 0.045, 0.075, open);
        else if (open) {
          s.ink("wood", C.black, { ao: 0.3 });
          s.disc(head - 0.02, h * 0.7, 14);
        } else {
          s.ink("wood", tint).slide(h * 3.1);
          s.disc(head - 0.018, h - 0.035, 16);
        }
        const bands =
            hoop === "wood"
              ? [0.02, 0.095, 0.27, 0.68, 0.82, 0.925]
              : h > 0.9
                ? [0.015, 0.13, 0.31, 0.64, 0.82, 0.935]
                : [0.02, 0.2, 0.74, 0.92],
          w = hoop === "wood" ? 0.03 : h > 0.9 ? 0.045 : 0.034,
          d = hoop === "wood" ? 0.011 : 0.004;
        if (hoop === "wood")
          s.ink("wood", [tint[0] * 0.62, tint[1] * 0.55, tint[2] * 0.48], { age: 0.6 });
        else s.ink("iron", C.iron, { age: 1 });
        bands.forEach((b, i) => {
          const y0 = b * h,
            y1 = y0 + w;
          s.slide(i * 0.37);
          s.turn(
            [
              [r(y0) + d, y0],
              [r(y1) + d, y1],
              ...(hoop === "wood"
                ? ([
                    [r(y1) + d, y1],
                    [r(y1) - 0.002, y1 + 0.002],
                  ] as [number, number][])
                : []),
            ],
            n,
            { along: true },
          );
        });
      }),
  );
export const flourBarrel = () => cask(0.73, 0.22, 0.262, C.pale, "wood");
export const openBarrel = (w: Heaped) => cask(0.7, 0.215, 0.258, C.stave, "wood", w);
/** Molasses, rum or beer: oak and iron, as high as a man's chest. */
export const puncheon = () => cask(1.02, 0.33, 0.42, C.oak, "iron");
export const keg = () => cask(0.56, 0.17, 0.215, C.oak, "iron");

/** Nailed box of rough boards; `gap` between them shows it is a crate. Without a lid it can hold a heap. */
export const crate = (
  w: number,
  h: number,
  d: number,
  tint: RGB,
  gap = 0,
  fill: Heaped | null = null,
) =>
  once(
    `crate${w}${h}${d}${tint}${gap}${fill}`,
    () =>
      new Shape((s) => {
        const rows = Math.max(2, Math.round(h / 0.15)),
          k = h / rows,
          a = w / 2,
          b = d / 2,
          t = 0.018;
        s.ink("wood", tint, { age: 0.6 });
        if (gap) {
          s.ink("wood", C.black, { ao: 0.4 });
          s.box(
            -a + 0.03,
            a - 0.03,
            0.01,
            h - 0.03,
            -b + 0.03,
            b - 0.03,
            "x",
            fill ? "y0y1" : "y0",
          );
          s.ink("wood", tint, { age: 0.6 });
        }
        for (let j = 0; j < rows; j++) {
          const y0 = j * k + 0.002,
            y1 = (j + 1) * k - Math.max(0.003, gap);
          s.slide(j * 0.71 + w);
          s.box(-a, a, y0, y1, b - t, b, "x", gap ? "z0" : "z0y0");
          s.box(-a, a, y0, y1, -b, -b + t, "x", gap ? "z1" : "z1y0");
          s.box(a - t, a, y0, y1, -b + t, b - t, "z", "x0z0z1y0");
          s.box(-a, -a + t, y0, y1, -b + t, b - t, "z", "x1z0z1y0");
        }
        for (const q of [-1, 1])
          for (const z of [-1, 1]) {
            s.slide(q + z * 2.3);
            s.box(
              q * (a - 0.045) - 0.035,
              q * (a - 0.045) + 0.035,
              0,
              h,
              z > 0 ? b : -b - 0.014,
              z > 0 ? b + 0.014 : -b,
              "y",
              z > 0 ? "z0" : "z1",
            );
          }
        if (fill) {
          s.ink("heap", HEAP[fill], { age: 0.3, gloss: fill === "apples" ? 0.35 : 0 }).slide(w, d);
          const y = h - 0.05;
          s.sheet(
            (u, v) => [
              -a + 0.02 + u * (w - 0.04),
              y + 0.05 * Math.max(0, Math.sin(Math.PI * u) * Math.sin(Math.PI * v)) ** 0.7,
              b - 0.02 - v * (d - 0.04),
            ],
            5,
            4,
            w,
            d,
            false,
          );
        } else {
          const n = Math.max(2, Math.round(d / 0.16));
          for (let i = 0; i < n; i++) {
            const z0 = -b + (d * i) / n + 0.002,
              z1 = -b + (d * (i + 1)) / n - 0.003;
            s.slide(i * 0.53 + h);
            s.box(-a, a, h - 0.004, h + 0.014, z0, z1, "x");
          }
        }
      }),
  );
/** Tea chest: thin wood bound with tin along the edges. */
export const teaChest = () =>
  once(
    "teaChest",
    () =>
      new Shape((s) => {
        const a = 0.24,
          h = 0.52;
        s.ink("wood", [0.33, 0.25, 0.15], { age: 0.5 });
        s.box(-a, a, 0, h, -a * 0.85, a * 0.85, "x");
        s.ink("zinc", [0.36, 0.36, 0.35], { age: 0.9 });
        const e = 0.018,
          b = a * 0.85;
        for (const q of [-1, 1])
          for (const z of [-1, 1])
            s.box(
              Math.min(q * a, q * (a - 0.035)) - (q > 0 ? 0 : 0.002),
              Math.max(q * a, q * (a - 0.035)) + (q > 0 ? 0.002 : 0),
              0,
              h + 0.002,
              Math.min(z * b, z * (b - 0.035)) - (z > 0 ? 0 : 0.002),
              Math.max(z * b, z * (b - 0.035)) + (z > 0 ? 0.002 : 0),
              "y",
            );
        for (const z of [-1, 1])
          for (const y of [0, h - e])
            s.box(
              -a,
              a,
              y,
              y + e,
              z * b - (z > 0 ? 0.03 : 0.003),
              z * b + (z > 0 ? 0.003 : 0.03),
              "x",
              "",
            );
      }),
  );
/** Shallow box of bottles for a baker, brewer or mineral-water maker. */
export const bottleCrate = (glass: RGB) =>
  once(
    `bottles${glass}`,
    () =>
      new Shape((s) => {
        const a = 0.23,
          b = 0.155,
          h = 0.2;
        s.ink("wood", C.pale, { age: 0.7 });
        for (const z of [-b, b - 0.014]) {
          s.slide(z * 9);
          s.box(-a, a, 0, h, z, z + 0.014, "x", "");
        }
        for (const x of [-a, a - 0.018]) s.box(x, x + 0.018, 0, h + 0.03, -b, b, "z", "");
        s.ink("enamel", glass, { gloss: 0.8, age: 0 });
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 4; j++)
            s.put(-0.175 + i * 0.07, 0.015, -0.108 + j * 0.072, [0, 0, 0], () => {
              s.turn(
                [
                  [0.03, 0.14],
                  [0.013, 0.21],
                  [0.013, 0.245],
                  [0, 0.246],
                ],
                5,
              );
            });
      }),
  );

/** A jute sack sewn flat across the mouth, so that its corners stand up like ears. `ends` 1: standing on its bottom; 2: lying, sewn at both ends. h runs from the bottom to the mouth. */
const jute = (s: Shape, H: number, wide: number, thick: number, ends: 1 | 2, sag: number) =>
  s.lump(
    (a, h) => {
      const t = a * TAU,
        c = Math.cos(t),
        z = Math.sin(-t),
        belly =
          ends === 1
            ? Math.sqrt(Math.max(0, 1 - Math.max(0, (h - 0.3) / 0.7) ** 2.2)) *
              Math.min(1, 0.8 + h * 1.6)
            : Math.sqrt(Math.max(0, 1 - Math.abs(2 * h - 1) ** 2.6)),
        seam =
          ends === 1 ? Math.max(0, h - 0.75) * 4 : Math.max(0, Math.abs(2 * h - 1) - 0.6) * 2.5;
      const w = wide * (0.93 + 0.07 * belly) * (ends === 1 ? Math.min(1, 0.88 + h * 1.2) : 1),
        d = 0.012 + (thick - 0.012) * belly,
        x = Math.sign(c) * Math.abs(c) ** 0.72 * w * (1 + 0.03 * wave(h * 7, 1)),
        fold = 0.014 * seam * Math.sin(c * 9 + 1) + 0.012 * belly * wave(t * 2 + h * 6, 2);
      return [
        x + 0.015 * Math.sin(h * 3),
        H * h + 0.05 * seam * Math.abs(c) ** 4 * (h > 0.5 ? 1 : -1),
        Math.sign(z) * Math.abs(z) ** 0.8 * d * (z < 0 ? sag : 1) + fold,
      ];
    },
    16,
    8,
    0.9,
  );
/** Sack of flour, meal or potatoes standing against something. */
export const sack = (tint: RGB = C.sack, plump = 1) =>
  once(
    `sack${tint}${plump}`,
    () =>
      new Shape((s) => {
        s.ink("canvas", tint, { age: 0.4 });
        jute(s, 0.76, 0.215 * plump, 0.15 * plump, 1, 1);
      }),
  );
/** The same lying on its side, sagging, its long way across. */
export const sackLying = (tint: RGB = C.sack) =>
  once(
    `lying${tint}`,
    () =>
      new Shape((s) => {
        s.ink("canvas", tint, { age: 0.4 });
        s.put(-0.37, 0.085, 0, [-Math.PI / 2, 0, -Math.PI / 2], () => {
          jute(s, 0.74, 0.22, 0.115, 2, 0.75);
        });
      }),
  );

/** Round wicker basket with a hoop handle, full or empty. */
export const basket = (r: number, fill: Heaped | null) =>
  once(
    `basket${r}${fill}`,
    () =>
      new Shape((s) => {
        const h = r * 0.95;
        s.ink("wicker", [0.27, 0.18, 0.095], { age: 0.4 });
        s.turn(
          [
            [r * 0.72, 0],
            [r * 0.86, h * 0.5],
            [r, h],
          ],
          16,
          { along: true },
        );
        s.turn(
          [
            [r * 0.985, h],
            [r * 0.7, 0.03],
          ],
          16,
          { along: true, ao: (y) => 0.35 + 0.65 * (y / h) },
        );
        s.turn(
          [
            [r * 0.99, h - 0.012],
            [r + 0.013, h],
            [r * 0.99, h + 0.013],
          ],
          16,
          { along: true },
        );
        if (fill) heaped(s, r * 0.95, h - 0.03, r * 0.32, fill);
        else s.disc(r * 0.72, 0.03, 12);
        s.ink("wood", [0.2, 0.13, 0.07]);
        s.pipe(
          Array.from({ length: 9 }, (_, i): V3 => {
            const t = (i / 8) * Math.PI;
            return [Math.cos(t) * r, h + Math.sin(t) * r * 1.15, 0];
          }),
          0.012,
          5,
        );
      }),
  );
/** Galvanised pail. */
export const pail = () =>
  once(
    "pail",
    () =>
      new Shape((s) => {
        s.ink("zinc", C.zinc, { age: 0.45 });
        s.turn(
          [
            [0.095, 0],
            [0.095, 0.02],
            [0.14, 0.25],
            [0.148, 0.254],
            [0.148, 0.262],
          ],
          14,
        );
        s.turn(
          [
            [0.146, 0.262],
            [0.092, 0.012],
          ],
          14,
          { ao: (y) => 0.35 + 0.65 * (y / 0.26) },
        );
        s.disc(0.093, 0.013, 12, [1, 0, 0], 0.35);
        s.ink("iron", C.iron);
        s.pipe(
          Array.from({ length: 8 }, (_, i): V3 => {
            const t = (i / 7) * Math.PI;
            return [Math.cos(t) * 0.148, 0.24 - Math.sin(t) * 0.04, 0.02 + Math.sin(t) * 0.14];
          }),
          0.004,
          4,
        );
      }),
  );
/** Wash tub, or a bath when it is made longer by the stamp. */
export const tub = () =>
  once(
    "tub",
    () =>
      new Shape((s) => {
        s.ink("zinc", C.zinc, { age: 0.4 });
        s.turn(
          [
            [0.25, 0],
            [0.31, 0.26],
            [0.322, 0.265],
            [0.322, 0.275],
          ],
          18,
        );
        s.turn(
          [
            [0.318, 0.275],
            [0.245, 0.012],
          ],
          18,
          { ao: (y) => 0.35 + 0.65 * (y / 0.27) },
        );
        s.disc(0.247, 0.013, 14, [1, 0, 0], 0.4);
        for (const q of [-1, 1])
          s.pipe(
            bend(
              [
                [q * 0.3, 0.2, -0.07],
                [q * 0.345, 0.215, -0.05],
                [q * 0.345, 0.215, 0.05],
                [q * 0.3, 0.2, 0.07],
              ],
              6,
            ),
            0.007,
            4,
          );
      }),
  );
export const kettle = () =>
  once(
    "kettle",
    () =>
      new Shape((s) => {
        s.ink("zinc", [0.4, 0.41, 0.41], { age: 0.3 });
        s.turn(
          [
            [0.095, 0],
            [0.105, 0.02],
            [0.095, 0.1],
            [0.05, 0.145],
            [0.045, 0.15],
            [0.02, 0.165],
            [0.012, 0.185],
            [0, 0.188],
          ],
          12,
        );
        s.rod([0.085, 0.05, 0], [0.17, 0.13, 0], 0.02, 0.011, 6);
        s.ink("iron", C.iron);
        s.pipe(
          Array.from({ length: 7 }, (_, i): V3 => {
            const t = (i / 6) * Math.PI;
            return [Math.cos(t) * 0.075, 0.13 + Math.sin(t) * 0.11, 0];
          }),
          0.006,
          4,
        );
      }),
  );

const broomHead = (s: Shape, y: number) => {
  s.ink("straw", C.straw, { age: 0.3 });
  s.put(0, y, 0, [0, 0, Math.PI / 2], () => {
    s.lump(
      (a, h) => {
        const t = a * TAU,
          w = 0.035 + 0.095 * Math.min(1, h * 1.35) ** 0.9;
        return [h * 0.4, Math.cos(t) * w * (h < 0.04 ? 0.6 : 1), Math.sin(t) * (0.028 + 0.008 * h)];
      },
      10,
      4,
      0.4,
    );
  });
  s.ink("rope", C.red);
  for (const [q, w] of [
    [0.1, 0.082],
    [0.15, 0.104],
  ])
    s.box(-w, w, y + q, y + q + 0.008, -0.034, 0.034, "x", "");
};
/** A bundle of new corn brooms, heads up, leaning in a corner or hung by the door. */
export const brooms = () =>
  once(
    "brooms",
    () =>
      new Shape((s) => {
        [
          [-0.13, 0.02, 0.09, 0.4],
          [0.03, -0.03, -0.02, -0.5],
          [0.12, 0.06, -0.1, 1.2],
        ].forEach(([x, z, lean, turn], i) =>
          s.put(x, 0, z, [0, turn, lean], () => {
            s.ink("wood", C.pale).slide(i * 0.6);
            s.rod([0, 0, 0], [0, 1.02 + i * 0.05, 0], 0.012, 0.012, 5, true);
            broomHead(s, 0.95 + i * 0.05);
          }),
        );
        s.ink("rope", C.hemp);
        s.turn(
          [
            [0.12, 0.62],
            [0.13, 0.63],
            [0.12, 0.64],
          ],
          9,
        );
      }),
  );
/** The same tied head down in a bundle and hung by the door, as at W. Bowman's, 51 New Gower Street. */
export const broomBundle = () =>
  once(
    "broomBundle",
    () =>
      new Shape((s) => {
        [
          [-0.05, 0.05, 0.3],
          [0.05, 0.03, -0.4],
          [0, 0.11, 1.4],
        ].forEach(([x, z, turn], i) =>
          s.put(x, 0, z, [0, turn, Math.PI + 0.05 * (i - 1)], () => {
            s.ink("wood", C.pale).slide(i * 0.6);
            s.rod([0, 0, 0], [0, 1.02, 0], 0.012, 0.012, 5, true);
            broomHead(s, 0.95);
          }),
        );
        s.ink("rope", C.hemp);
        s.turn(
          [
            [0.09, -0.86],
            [0.1, -0.85],
            [0.09, -0.83],
          ],
          9,
        );
      }),
  );
/** Handled tools tied together: shovels, forks. */
export const shovels = () =>
  once(
    "shovels",
    () =>
      new Shape((s) => {
        for (let i = 0; i < 5; i++)
          s.put(-0.1 + i * 0.05, 0, (i % 2) * 0.05, [0, i * 1.1, 0.08 - i * 0.04], () => {
            s.ink("wood", C.pale).slide(i * 0.43);
            s.rod([0, 0.32, 0], [0, 1.25, 0], 0.016, 0.015, 5);
            s.rod([-0.05, 1.25, 0], [0.05, 1.25, 0], 0.013, 0.013, 5, true);
            s.ink("iron", [0.12, 0.12, 0.125], { age: 0.6 });
            s.sheet(
              (u, v) => [
                (-0.11 + u * 0.22) * (v < 0.15 ? 0.55 + v * 3 : 1),
                0.33 - v * 0.33,
                0.03 * Math.sin(Math.PI * u) - 0.02,
              ],
              4,
              3,
              0.22,
              0.33,
            );
          });
      }),
  );
export const stovePipes = () =>
  once(
    "stovePipes",
    () =>
      new Shape((s) => {
        s.ink("iron", [0.085, 0.09, 0.096], { gloss: 0.3, age: 0.3 });
        [
          [0, 0, 0.9],
          [0.17, 0.03, 0.62],
          [0.09, 0.15, 0.75],
        ].forEach(([x, z, h], i) =>
          s.put(x, 0, z, [0, 0, 0.03 * (i - 1)], () => {
            s.turn(
              [
                [0.076, 0],
                [0.076, h],
              ],
              12,
            );
            s.turn(
              [
                [0.072, h],
                [0.072, h - 0.3],
              ],
              12,
              { ao: (y) => (y > h - 0.1 ? 0.8 : 0.2) },
            );
            s.turn(
              [
                [0.08, 0.06],
                [0.084, 0.07],
                [0.08, 0.08],
              ],
              12,
            );
          }),
        );
      }),
  );
/** A coil of rope as it comes from the walk. */
export const coil = (r = 0.27) =>
  once(
    `coil${r}`,
    () =>
      new Shape((s) => {
        s.ink("rope", C.hemp, { age: 0.4 });
        const out: [number, number][] = [],
          q = 0.027,
          n = 6;
        for (let j = 0; j < n; j++)
          out.push(
            [r - 0.01, j * 2 * q],
            [r + 0.012, (j * 2 + 0.6) * q],
            [r + 0.012, (j * 2 + 1.4) * q],
            [r - 0.01, (j * 2 + 2) * q],
          );
        out.push([r - 0.08, n * 2 * q + 0.014], [r - 0.15, n * 2 * q - 0.004]);
        s.turn(out, 16, { along: true });
        s.turn(
          [
            [r - 0.15, n * 2 * q - 0.004],
            [r - 0.15, 0.02],
          ],
          14,
          { along: true, ao: (y) => 0.3 + y * 1.8 },
        );
      }),
  );
/** A bolt of duck or a rolled sail, lying. */
export const roll = (tint: RGB, r = 0.09, len = 0.95) =>
  once(
    `roll${tint}${r}`,
    () =>
      new Shape((s) => {
        s.ink("canvas", tint, { age: 0.4 });
        s.put(-len / 2, r, 0, [0, 0, -Math.PI / 2], () => {
          s.turn(
            [
              [r * 0.95, 0],
              [r, 0.04],
              [r * 0.98, len * 0.5],
              [r, len - 0.04],
              [r * 0.95, len],
            ],
            12,
            { along: true },
          );
          for (const [y, q] of [
            [len, 1],
            [0, -1],
          ] as const)
            s.put(0, y, 0, [q > 0 ? 0 : Math.PI, 0, 0], () => {
              s.disc(r * 0.95, 0, 12, [1, 0, 0], 0.8);
            });
        });
      }),
  );

/** Cart wheel leaning on a wall: elm and ash with an iron tyre. Its axle is along z. */
export const wheel = (r = 0.58, tint: RGB = [0.3, 0.055, 0.035]) =>
  once(
    `wheel${r}${tint}`,
    () =>
      new Shape((s) =>
        s.put(0, r, 0, [Math.PI / 2, 0, 0], () => {
          const n = 24,
            w = 0.032;
          s.ink("iron", C.iron, { age: 1 });
          s.turn(
            [
              [r, -w],
              [r, w],
            ],
            n,
            { along: true },
          );
          s.ink("paint", tint, { age: 0.72 });
          s.turn(
            [
              [r, w],
              [r - 0.012, w],
              [r - 0.065, w * 0.8],
              [r - 0.065, w * 0.8],
              [r - 0.065, -w * 0.8],
              [r - 0.065, -w * 0.8],
              [r - 0.012, -w],
              [r, -w],
            ],
            n,
            { along: true },
          );
          for (let i = 0; i < 12; i++) {
            const t = (i / 12) * TAU,
              c = Math.cos(t),
              z = Math.sin(t);
            s.slide(i * 0.3);
            s.rod([c * 0.07, 0.02, z * 0.07], [c * (r - 0.06), 0, z * (r - 0.06)], 0.018, 0.013, 5);
          }
          s.turn(
            [
              [0.04, -0.13],
              [0.065, -0.12],
              [0.085, -0.03],
              [0.085, 0.05],
              [0.062, 0.13],
              [0.062, 0.13],
              [0.03, 0.14],
              [0, 0.14],
            ],
            12,
          );
          s.ink("iron", C.iron, { age: 1 });
          for (const y of [-0.09, 0.09])
            s.turn(
              [
                [0.073, y - 0.016],
                [0.077, y - 0.014],
                [0.073, y + 0.016],
              ],
              12,
            );
        }),
      ),
  );
/** Iron bars, tyres and old shoes by a forge door. */
export const scrap = () =>
  once(
    "scrap",
    () =>
      new Shape((s) => {
        s.ink("iron", C.rust, { age: 0.7 });
        for (let i = 0; i < 5; i++)
          s.put(-0.5 + i * 0.09, 0, 0, [-0.16 - i * 0.012, 0, 0.05 * (i - 2)], () => {
            s.box(-0.02, 0.02, 0, 1.5 + 0.17 * ((i * 7) % 3), -0.007, 0.007, "y", "");
          });
        for (const [x, r] of [
          [0.2, 0.42],
          [0.34, 0.36],
        ])
          s.put(x, r, 0.04, [Math.PI / 2 - 0.14, 0, 0], () => {
            s.turn(
              [
                [r, -0.03],
                [r, 0.03],
              ],
              20,
            );
            s.turn(
              [
                [r - 0.01, 0.03],
                [r - 0.01, -0.03],
              ],
              20,
            );
          });
        for (let i = 0; i < 7; i++)
          s.put(
            -0.1 + ((i * 37) % 50) / 60,
            0.015 + (i % 3) * 0.02,
            0.16 + ((i * 23) % 20) / 90,
            [i * 1.3, i * 2, 0],
            () => {
              s.pipe(
                Array.from({ length: 7 }, (_, j): V3 => {
                  const t = -2.3 + (j / 6) * 4.6;
                  return [Math.sin(t) * 0.055, 0, Math.cos(t) * 0.065];
                }),
                0.009,
                4,
              );
            },
          );
      }),
  );

const boot = (s: Shape, tint: RGB) => {
  s.ink("leather", tint, { gloss: 0.35, age: 0.3 });
  s.lump(
    (a, h) => {
      const t = a * TAU;
      return [
        Math.cos(t) * (0.044 + 0.008 * h),
        0.05 + h * 0.24,
        Math.sin(-t) * (0.058 + 0.004 * h) - 0.03,
      ];
    },
    7,
    2,
    0.3,
  );
  s.ink("leather", C.black, { ao: 0.4 });
  s.put(0, 0.292, -0.03, [0, 0, 0], () => {
    s.disc(0.046, 0, 7);
  });
  s.ink("leather", tint, { gloss: 0.35, age: 0.3 });
  s.lump(
    (a, h) => {
      const t = a * TAU,
        w = [0.03, 0.043, 0.046, 0.049, 0.026][Math.round(h * 4)],
        k = [0.048, 0.064, 0.055, 0.038, 0.024][Math.round(h * 4)];
      return [Math.cos(t) * w, 0.012 + k + Math.sin(t) * k, -0.095 + h * 0.29];
    },
    7,
    4,
    0.3,
  );
  s.ink("leather", C.black);
  s.box(-0.042, 0.042, 0, 0.014, -0.09, 0.185, "z", "");
  s.box(-0.036, 0.036, -0.026, 0, -0.095, -0.02, "z", "");
};
/** Pairs of boots hung by their laces from a line; the line is at y = 0. */
export const bootString = (n = 4) =>
  once(
    `boots${n}`,
    () =>
      new Shape((s) => {
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * 0.24,
            d = 0.24 + 0.05 * (i % 2);
          for (const q of [-1, 1])
            s.put(x + q * 0.055, -d - 0.27 - (q > 0 ? 0.05 : 0), 0.04, [0.75, q * 0.5, 0], () => {
              boot(s, i % 3 ? [0.03, 0.022, 0.018] : [0.12, 0.06, 0.03]);
            });
          s.ink("rope", C.hemp);
          for (const q of [-1, 1]) s.rod([x, 0, 0.02], [x + q * 0.055, -d, 0.1], 0.003, 0.003, 3);
        }
      }),
  );
/** Rabbits hung by the hind legs from a hoop, as J. Nugent showed them at 65 New Gower Street. */
export const rabbits = (n = 4) =>
  once(
    `rabbits${n}`,
    () =>
      new Shape((s) => {
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * 0.13,
            d = 0.1 + 0.05 * ((i * 7) % 3),
            tone = 0.75 + 0.12 * (i % 4);
          s.ink("rope", C.hemp);
          s.rod([x, 0, 0], [x, -d, 0.02], 0.003, 0.003, 3);
          s.ink("hair", [0.24 * tone, 0.185 * tone, 0.13 * tone], { age: 0.3 });
          s.put(x, -d - 0.44, 0.04, [0, i * 1.9, 0], () => {
            s.lump(
              (a, h) => {
                const t = a * TAU,
                  w =
                    h < 0.2
                      ? 0.032 + 0.05 * Math.sin((h / 0.2) * 1.57) * 0.5
                      : h < 0.72
                        ? 0.05 + 0.016 * Math.sin(((h - 0.2) / 0.52) * Math.PI)
                        : 0.05 * (1 - (h - 0.72) / 0.28) + 0.012;
                return [Math.cos(t) * w, h * 0.45, Math.sin(-t) * w * 0.85];
              },
              7,
              6,
              0.4,
            );
            for (const q of [-1, 1]) {
              s.rod([q * 0.015, 0.02, 0], [q * 0.03, -0.09, -0.01], 0.011, 0.005, 4);
              s.rod([q * 0.03, 0.14, 0.02], [q * 0.035, 0.02, 0.05], 0.011, 0.007, 4);
              s.rod([q * 0.02, 0.36, 0], [0.004 * q, 0.46, 0], 0.017, 0.008, 4);
            }
          });
        }
      }),
  );
/** A side of beef or mutton on a hook at y = 0. */
export const carcass = (len = 1.0) =>
  once(
    `carcass${len}`,
    () =>
      new Shape((s) => {
        s.ink("iron", C.zinc);
        s.pipe(
          bend(
            [
              [0, 0.03, 0],
              [0.02, 0, 0],
              [0, -0.05, 0],
              [-0.02, -0.09, 0],
            ],
            6,
          ),
          0.006,
          4,
        );
        s.ink("leather", [0.3, 0.075, 0.055], { gloss: 0.4, age: 0.1 });
        s.put(0, -0.08 - len, 0, [0, 0, 0], () => {
          const wide = [
            0.035, 0.07, 0.105, 0.13, 0.142, 0.14, 0.13, 0.132, 0.142, 0.122, 0.078, 0.045, 0.03,
          ];
          s.lump(
            (a, h) => {
              const t = a * TAU,
                q = h * 12,
                i = Math.min(11, Math.floor(q)),
                w = wide[i] + (wide[i + 1] - wide[i]) * (q - i),
                z = Math.sin(-t);
              return [
                Math.cos(t) * w + 0.035 * Math.sin(h * 6 + 1),
                h * len,
                z * w * (z > 0 ? 0.62 : 0.3),
              ];
            },
            12,
            12,
            0.5,
            (a, h) => {
              const fat = wave(a * TAU + h * 9, 2) + 0.5 * wave(h * 17, 1) > 0.12 && h < 0.85,
                rib = h < 0.4 && Math.round(h * 12) % 2 === 0 && a > 0.55;
              return fat || rib ? [0.33, 0.215, 0.145] : [0.165, 0.042, 0.03];
            },
          );
        });
      }),
  );
export const hams = (n = 3) =>
  once(
    `hams${n}`,
    () =>
      new Shape((s) => {
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * 0.24,
            d = 0.12 + 0.06 * (i % 2);
          s.ink("rope", C.hemp);
          s.rod([x, 0, 0], [x, -d, 0], 0.004, 0.004, 3);
          s.ink("canvas", i % 2 ? [0.42, 0.33, 0.21] : [0.17, 0.075, 0.035], {
            gloss: 0.15,
            age: 0.2,
          });
          s.put(x, -d - 0.36, 0.05, [0, i, 0], () => {
            s.lump(
              (a, h) => {
                const t = a * TAU,
                  w =
                    h > 0.42
                      ? 0.026 + 0.084 * (1 - ((h - 0.42) / 0.58) ** 1.4)
                      : 0.11 * Math.sqrt(1 - ((0.42 - h) / 0.43) ** 2);
                return [
                  Math.cos(t) * w + 0.03 * Math.sin(h * 3),
                  h * 0.38,
                  Math.sin(-t) * w * 0.62,
                ];
              },
              10,
              9,
              0.4,
            );
          });
        }
      }),
  );
/** Dried cod, split and laid flat on one another, tails to the left. */
export const saltFish = () =>
  once(
    "saltFish",
    () =>
      new Shape((s) => {
        const half = [0.06, 0.034, 0.03, 0.05, 0.08, 0.108, 0.128, 0.138, 0.134, 0.112, 0.07];
        for (let i = 0; i < 4; i++) {
          const pale = 1 - 0.09 * ((i * 3) % 4);
          s.ink("leather", [0.37 * pale, 0.285 * pale, 0.16 * pale], { age: 0.25 }).slide(
            i * 0.21,
            i * 0.37,
          );
          s.put(
            [0, 0.05, -0.03, 0.02][i],
            0.008 + i * 0.022,
            [0, 0.03, -0.03, 0.01][i],
            [0, [0.05, -0.16, 0.2, -0.04][i], 0],
            () => {
              s.sheet(
                (u, v) => {
                  const x = 2 * u - 1,
                    w = half[Math.round(v * 10)],
                    up = Math.max(0, v - 0.2) * 0.02;
                  return [
                    (v - 0.5) * 0.6,
                    0.012 +
                      0.016 * x * x * (v > 0.3 ? 1 : 0.3) +
                      up +
                      0.004 * Math.sin(v * 9 + i * 2),
                    -x * w,
                  ];
                },
                5,
                10,
                0.3,
                0.6,
              );
              s.ink("leather", [0.24 * pale, 0.15 * pale, 0.07 * pale], { age: 0.25 });
              s.sheet(
                (u, v) => [
                  -0.2 + v * 0.44,
                  0.017 + 0.02 * v * 0.7 + 0.004 * Math.sin((0.166 + v * 0.733) * 9 + i * 2),
                  -(u - 0.5) * 0.02 * (1 - v * 0.5),
                ],
                1,
                6,
                0.3,
                0.6,
              );
            },
          );
        }
      }),
  );
/** Cloth over a rail at y = 0: blankets, quilts, oilskins, print. `drop` and `w` in metres. */
export const hung = (w: number, drop: number, tint: RGB, skin: "canvas" | "leather" = "canvas") =>
  once(
    `hung${w}${drop}${tint}`,
    () =>
      new Shape((s) => {
        s.ink(skin, tint, { age: 0.2, gloss: skin === "leather" ? 0.45 : 0 });
        s.sheet(
          (u, v) => {
            const x = (u - 0.5) * w,
              q = 1 - v;
            return [
              x * (1 - 0.06 * q),
              -drop * q,
              0.05 +
                (0.022 * Math.sin(u * 17 + w * 7 + 1.3 * Math.sin(u * 5)) +
                  0.014 * Math.sin(u * 7.3 + drop * 5)) *
                  (0.25 + 0.75 * q) +
                0.008 * Math.sin(u * 37 + q * 3),
            ];
          },
          18,
          5,
          w,
          drop,
        );
      }),
  );
/** An oilskin coat on a hanger: Cape Ann yellow. */
export const oilskin = () =>
  once(
    "oilskin",
    () =>
      new Shape((s) => {
        s.ink("leather", [0.46, 0.24, 0.035], { gloss: 0.5, age: 0.15 });
        s.sheet(
          (u, v) => {
            const x = u - 0.5,
              y = v;
            const w = y > 0.86 ? 0.44 - (y - 0.86) * 1.9 : 0.44 + 0.12 * (0.86 - y);
            return [
              x * w,
              -1.05 * (1 - y),
              0.07 +
                0.07 * Math.cos(x * Math.PI) * (0.6 + 0.4 * (1 - y)) +
                0.012 * Math.sin(u * 23) * (1 - y),
            ];
          },
          10,
          7,
          0.5,
          1.05,
        );
        for (const q of [-1, 1])
          s.pipe(
            bend(
              [
                [q * 0.15, -0.11, 0.08],
                [q * 0.235, -0.2, 0.08],
                [q * 0.275, -0.42, 0.09],
                [q * 0.285, -0.66, 0.12],
              ],
              6,
            ),
            (t) => 0.062 - 0.02 * t,
            7,
          );
        s.ink("wood", C.oak);
        s.rod([-0.17, -0.03, 0.07], [0.17, -0.03, 0.07], 0.01, 0.01, 4);
      }),
  );

/** Household and yard things. */
export const trunk = () =>
  once(
    "trunk",
    () =>
      new Shape((s) => {
        s.ink("leather", [0.055, 0.04, 0.03], { age: 0.6 });
        s.box(-0.4, 0.4, 0, 0.38, -0.23, 0.23);
        s.put(0, 0.38, 0, [0, Math.PI / 2, 0], () => {
          s.put(0, 0, 0, [Math.PI / 2, 0, 0], () => {
            s.turn(
              [
                [0.23, -0.4],
                [0.23, 0.4],
              ],
              8,
              { arc: 0.5 },
            );
          });
        });
        for (const q of [1, -1])
          s.face(
            Array.from({ length: 9 }, (_, i): V3 => {
              const t = (i / 8) * Math.PI;
              return [q * 0.4, 0.38 + 0.23 * Math.sin(t), -q * 0.23 * Math.cos(t)];
            }),
            [0, 0, 1],
          );
        s.ink("wood", C.stave);
        for (const x of [-0.3, 0, 0.3]) {
          s.box(x - 0.025, x + 0.025, 0, 0.38, 0.23, 0.245, "y");
        }
        s.ink("iron", [0.2, 0.15, 0.07]);
        s.box(-0.04, 0.04, 0.3, 0.42, 0.23, 0.25);
      }),
  );
export const chair = (tint: RGB = [0.1, 0.055, 0.03]) =>
  once(
    `chair${tint}`,
    () =>
      new Shape((s) => {
        s.ink("paint", tint, { gloss: 0.3, age: 0.55 });
        s.box(-0.2, 0.2, 0.43, 0.46, -0.19, 0.2, "x", "");
        for (const x of [-0.17, 0.17]) {
          s.rod([x * 1.12, 0, 0.19], [x, 0.43, 0.16], 0.014, 0.019, 5);
          s.rod([x * 1.1, 0, -0.22], [x, 0.44, -0.16], 0.014, 0.019, 5);
          s.rod([x, 0.44, -0.16], [x * 1.08, 0.88, -0.25], 0.018, 0.013, 5, true);
          s.rod([x * 1.08, 0.2, 0.18], [x * 1.08, 0.2, -0.2], 0.01, 0.01, 4);
        }
        s.rod([-0.18, 0.24, 0.17], [0.18, 0.24, 0.17], 0.01, 0.01, 4);
        s.box(-0.19, 0.19, 0.76, 0.87, -0.262, -0.24, "x", "");
        for (let i = 0; i < 4; i++) {
          const x = -0.105 + i * 0.07;
          s.rod([x, 0.46, -0.17], [x * 1.05, 0.77, -0.245], 0.007, 0.007, 4);
        }
      }),
  );
/** Box stove for sale. */
export const stove = () =>
  once(
    "stove",
    () =>
      new Shape((s) => {
        s.ink("iron", C.iron, { gloss: 0.2, age: 0.6 });
        s.box(-0.32, 0.32, 0.17, 0.52, -0.19, 0.19, "x", "");
        s.box(-0.36, 0.36, 0.52, 0.55, -0.23, 0.23, "x", "");
        s.box(-0.15, 0.15, 0.24, 0.46, 0.19, 0.205);
        s.turn(
          [
            [0.075, 0.55],
            [0.075, 0.62],
            [0.085, 0.62],
            [0, 0.625],
          ],
          10,
        );
        for (const x of [-0.27, 0.27])
          for (const z of [-0.15, 0.15])
            s.pipe(
              [
                [x, 0.18, z],
                [x * 1.12, 0.09, z * 1.15],
                [x * 1.2, 0, z * 1.25],
              ],
              0.017,
              5,
            );
      }),
  );
export const table = () =>
  once(
    "table",
    () =>
      new Shape((s) => {
        s.ink("wood", C.stave, { age: 0.5 });
        s.box(-0.5, 0.5, 0.72, 0.75, -0.3, 0.3, "x", "");
        s.box(-0.44, 0.44, 0.62, 0.72, 0.24, 0.26);
        s.box(-0.44, 0.44, 0.62, 0.72, -0.26, -0.24);
        for (const x of [-0.42, 0.42])
          for (const z of [-0.23, 0.23]) s.rod([x, 0, z], [x, 0.72, z], 0.02, 0.032, 6);
      }),
  );
/** A quart or gallon tin can with a lid and a bail, and a glass bottle. */
export const milkCan = () =>
  once(
    "milkCan",
    () =>
      new Shape((s) => {
        s.ink("zinc", [0.55, 0.56, 0.57], { gloss: 0.3, age: 0.3 });
        s.turn(
          [
            [0.075, 0],
            [0.075, 0.17],
            [0.072, 0.18],
            [0.045, 0.21],
            [0.045, 0.235],
            [0.05, 0.235],
            [0.05, 0.25],
            [0.012, 0.258],
            [0.012, 0.272],
            [0, 0.274],
          ],
          12,
        );
        s.ink("iron", C.iron);
        s.pipe(
          Array.from({ length: 8 }, (_, i): V3 => {
            const t = (i / 7) * Math.PI;
            return [Math.cos(t) * 0.078, 0.165 + Math.sin(t) * 0.15, 0];
          }),
          0.003,
          3,
        );
      }),
  );
export const milkBottles = () =>
  once(
    "milkBottles",
    () =>
      new Shape((s) => {
        for (const [x, z] of [
          [-0.05, 0],
          [0.05, 0.02],
          [0, -0.07],
        ])
          s.put(x, 0, z, [0, 0, 0], () => {
            s.ink("enamel", [0.74, 0.73, 0.68], { gloss: 0.85, age: 0 });
            s.turn(
              [
                [0.038, 0],
                [0.04, 0.01],
                [0.04, 0.12],
                [0.022, 0.175],
                [0.022, 0.2],
                [0.026, 0.205],
                [0.026, 0.215],
                [0, 0.216],
              ],
              9,
            );
          });
      }),
  );
/** Ash barrel put out for the scavenger's cart, and the ribbed can that took its place. */
export const ashBarrel = () => cask(0.66, 0.21, 0.25, C.grey, "iron", "ash");
export const ashCan = () =>
  once(
    "ashCan",
    () =>
      new Shape((s) => {
        s.ink("zinc", C.zinc, { age: 0.85 });
        const n = 20,
          r = 0.215;
        s.turn(
          [
            [r * 0.93, 0],
            [r * 0.93, 0.03],
            [r * 0.96, 0.06],
            [r, 0.55],
            [r + 0.012, 0.56],
            [r + 0.012, 0.575],
          ],
          n,
        );
        for (let i = 0; i < 10; i++) {
          const t = (i / 10) * TAU;
          s.rod(
            [Math.cos(t) * r * 0.965, 0.08, Math.sin(t) * r * 0.965],
            [Math.cos(t) * r * 0.998, 0.52, Math.sin(t) * r * 0.998],
            0.012,
            0.012,
            4,
          );
        }
        s.turn(
          [
            [r + 0.022, 0.55],
            [r + 0.022, 0.585],
            [r + 0.01, 0.6],
            [r * 0.5, 0.65],
            [0.02, 0.665],
            [0, 0.666],
          ],
          n,
        );
        s.pipe(
          bend(
            [
              [-0.05, 0.655, 0],
              [-0.04, 0.7, 0],
              [0.04, 0.7, 0],
              [0.05, 0.655, 0],
            ],
            6,
          ),
          0.007,
          4,
        );
        for (const q of [-1, 1])
          s.pipe(
            bend(
              [
                [q * r, 0.4, -0.06],
                [q * (r + 0.05), 0.38, -0.04],
                [q * (r + 0.05), 0.38, 0.04],
                [q * r, 0.4, 0.06],
              ],
              6,
            ),
            0.006,
            4,
          );
      }),
  );
/** Black plastic bags of the 1970s and after, gathered and knotted. */
export const binBags = () =>
  once(
    "binBags",
    () =>
      new Shape((s) => {
        const W = [0.55, 0.93, 1, 0.98, 0.86, 0.6, 0.27, 0.12, 0.13, 0.34],
          H = [0, 0.1, 0.3, 0.5, 0.68, 0.8, 0.86, 0.89, 0.92, 1.04];
        for (const [x, z, k, t] of [
          [-0.2, 0, 1, 0],
          [0.24, 0.05, 0.88, 2],
          [0.03, 0.27, 0.74, 4],
        ])
          s.put(x, 0, z, [0, t, 0], () => {
            s.ink("leather", [0.012, 0.012, 0.014], { gloss: 0.55, age: 0 });
            s.lump(
              (a, h) => {
                const q = a * TAU,
                  i = Math.round(h * 9),
                  w =
                    0.25 *
                    k *
                    W[i] *
                    (1 +
                      0.08 * wave(q + h * 3, 3) +
                      (i > 4 ? 0.16 : 0.035) * Math.sin(q * 7 + h * 4));
                return [
                  Math.cos(q) * w * 1.08 + 0.03 * H[i],
                  H[i] * 0.42 * k + (i === 9 ? 0.03 * Math.sin(q * 2) : 0),
                  Math.sin(-q) * w,
                ];
              },
              16,
              9,
              0.6,
            );
          });
      }),
  );
export const cartons = () =>
  once(
    "cartons",
    () =>
      new Shape((s) => {
        for (const [x, y, z, w, h, d, t] of [
          [0, 0, 0, 0.46, 0.32, 0.34, 0.08],
          [0.05, 0.32, 0, 0.4, 0.26, 0.3, -0.12],
          [-0.48, 0, 0.03, 0.4, 0.42, 0.32, 0.2],
        ])
          s.put(x, y, z, [0, t, 0], () => {
            s.ink("concrete", [0.36, 0.25, 0.145], { age: 0.2 });
            s.box(-w / 2, w / 2, 0, h, -d / 2, d / 2);
            s.ink("concrete", [0.42, 0.31, 0.19]);
            s.box(-w / 2, w / 2, h, h + 0.002, -0.03, 0.03, "x");
          });
      }),
  );
/** Rain butt under a wooden spout; the spout is stamped apart, as long as the wall is high. */
export const butt = () => cask(0.96, 0.29, 0.335, [0.16, 0.13, 0.1], "iron", "none");
export const spout = () =>
  once(
    "spout",
    () =>
      new Shape((s) => {
        s.ink("paint", [0.4, 0.38, 0.33], { age: 0.85 });
        s.box(-0.045, 0.045, 0, 1, 0, 0.09, "y", "");
      }),
  );
