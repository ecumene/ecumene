import type { V3 } from "../../buildings/mesher";
import { bend, C, once, Shape, type RGB } from "./mesh";

export interface Stick {
  h: number;
  r0: number;
  r1: number;
  top: "point" | "flat" | "slant";
  tint: RGB;
  crook: number;
  band?: [number, number];
}
/** A tree trunk with its bark off, never quite straight. Forty centimetres of it are in the ground. */
export const stick = (k: Stick) =>
  once(
    `stick${JSON.stringify(k)}`,
    () =>
      new Shape((s) => {
        const a = k.crook * 2.4,
          bend = (y: number) => {
            const t = Math.max(0, y / k.h);
            return [
              Math.sin(a) * 0.05 * Math.sin(Math.PI * t) + 0.012 * Math.sin(9 * t + a),
              Math.cos(a * 1.7) * 0.05 * Math.sin(Math.PI * t) + 0.012 * Math.cos(8 * t + a),
            ];
          };
        const body = k.top === "point" ? k.h - 0.3 : k.h,
          ys = [-0.4, 0, k.h * 0.14, k.h * 0.3, k.h * 0.46, k.h * 0.62, k.h * 0.8, body],
          radius = (y: number) =>
            y < 0.05 ? k.r0 * 1.04 : k.r0 + (k.r1 - k.r0) * (y / k.h) ** 0.9,
          pts = ys.map((y): V3 => [bend(y)[0], y, bend(y)[1]]),
          rr = ys.map(radius);
        if (k.top === "point") {
          const [x, z] = bend(body);
          pts.push([x, k.h - 0.11, z], [x, k.h, z]);
          rr.push(k.r1 * 0.62, 0.012);
        }
        s.ink("pole", k.tint, { age: 0.6 }).slide(a * 1.3, a * 0.4);
        s.pipe(
          pts,
          (t) => rr[Math.round(t * (rr.length - 1))],
          k.r0 < 0.14 ? 8 : 10,
          k.top !== "point",
        );
        if (k.band) {
          const [y0, y1] = k.band,
            n = 5;
          s.ink("paint", C.white, { age: 0.78 });
          s.pipe(
            Array.from({ length: n }, (_, i): V3 => {
              const y = y0 + ((y1 - y0) * i) / (n - 1);
              return [bend(y)[0], y, bend(y)[1]];
            }),
            (t) => radius(y0 + (y1 - y0) * t) + 0.004,
            10,
          );
        }
      }),
  );

export type Glaze = "white" | "green" | "brown";
const GLAZE: Record<Glaze, RGB> = {
  white: C.porcelain,
  green: C.glassy,
  brown: [0.075, 0.035, 0.02],
};
const bell = (s: Shape, x: number, y: number, z: number, g: Glaze) => {
  s.ink("enamel", GLAZE[g], { gloss: 0.6, age: 0.25 });
  s.put(x, y, z, [0, 0, 0], () => {
    s.turn(
      [
        [0.034, 0.03],
        [0.045, 0.055],
        [0.03, 0.095],
        [0, 0.13],
      ],
      5,
    );
  });
};

export interface Arm {
  shape: Shape;
  /** Where each wire is tied, from the middle of the arm. */ pins: V3[];
}
/** Squared cross-arm bolted to the front of a pole, with wooden pins, insulators and flat iron braces. `half` puts pins on one end only. */
export const arm = (
  len: number,
  pins: number,
  glaze: Glaze,
  o: { r?: number; brace?: "flat" | "vee" | "none"; half?: boolean; tint?: RGB } = {},
): Arm =>
  once(`arm${len}${pins}${glaze}${JSON.stringify(o)}`, () => {
    const z = (o.r ?? 0.1) + 0.03,
      half = len / 2,
      xs: number[] = [],
      per = pins / 2,
      step = per > 1 ? (half - 0.09 - 0.24) / (per - 1) : 0;
    for (let i = 0; i < per; i++) {
      const x = per > 1 ? 0.24 + step * i : half - 0.08;
      if (!o.half) xs.push(-x);
      xs.push(x);
    }
    const shape = new Shape((s) => {
      s.ink("wood", o.tint ?? [0.2, 0.18, 0.15], { age: 0.6 }).slide(len * 3.1);
      s.box(-half, half, -0.055, 0.055, z - 0.045, z + 0.045, "x", "");
      for (const x of xs) {
        s.ink("wood", C.oak);
        s.rod([x, 0.05, z], [x, 0.11, z], 0.014, 0.012, 3);
        bell(s, x, 0.07, z, glaze);
      }
      const reach = o.brace === "vee" ? 0.42 : 0.34,
        drop = o.brace === "vee" ? 0.5 : 0.36;
      if (o.brace !== "none" && len > 0.9) {
        s.ink("iron", C.iron);
        for (const q of [-1, 1])
          s.rod([q * reach, -0.03, z + 0.05], [q * 0.02, -drop, z], 0.011, 0.011, 4);
      }
      s.ink("iron", C.iron);
      s.rod([0, 0, z + 0.04], [0, 0, z + 0.075], 0.018, 0.018, 5, true);
    });
    return { shape, pins: xs.map((x): V3 => [x, 0.155, z]) };
  });

/** Pins driven into the pole itself, one side and then the other, where a line has only a few wires and no arms. */
export const sidePins = (n: number, r: number): Arm =>
  once(`sidePins${n}${r}`, () => {
    const at = Array.from(
      { length: n },
      (_, i): V3 => [(i % 2 ? -1 : 1) * (r + 0.09), -i * 0.21, 0],
    );
    return {
      pins: at.map(([x, y]): V3 => [x, y + 0.09, 0]),
      shape: new Shape((s) => {
        for (const [x, y] of at) {
          s.ink("iron", C.iron);
          s.pipe(
            [
              [Math.sign(x) * (r - 0.02), y - 0.04, 0],
              [x, y - 0.03, 0],
              [x, y + 0.03, 0],
            ],
            0.011,
            4,
          );
          bell(s, x, y - 0.01, 0, "white");
        }
      }),
    };
  });

/** Upright iron rack with spools, for the low wires of the 1930s and later. */
export const rack = (n: number): Arm =>
  once(`rack${n}`, () => ({
    pins: Array.from({ length: n }, (_, i): V3 => [0.02, -i * 0.2, 0.25]),
    shape: new Shape((s) => {
      s.ink("zinc", C.zinc, { age: 0.9 });
      s.box(-0.025, 0.025, -(n - 1) * 0.2 - 0.09, 0.09, 0.12, 0.135, "y", "");
      s.box(-0.02, 0.02, -(n - 1) * 0.2 - 0.09, -(n - 1) * 0.2 - 0.075, 0.13, 0.28, "z", "");
      s.box(-0.02, 0.02, 0.075, 0.09, 0.13, 0.28, "z", "");
      s.rod([0, -(n - 1) * 0.2 - 0.08, 0.25], [0, 0.08, 0.25], 0.007, 0.007, 4);
      for (let i = 0; i < n; i++) {
        s.ink("enamel", GLAZE.brown, { gloss: 0.6, age: 0.2 });
        s.put(0, -i * 0.2, 0.25, [0, 0, 0], () => {
          s.turn(
            [
              [0.037, -0.036],
              [0.022, 0],
              [0.037, 0.036],
              [0, 0.036],
            ],
            6,
          );
        });
      }
    }),
  }));

/** Ribbed iron transformer hung by hooks from a small arm, as on New Gower Street about 1925. */
export const boxTransformer = () =>
  once(
    "boxTransformer",
    () =>
      new Shape((s) => {
        s.ink("iron", [0.045, 0.045, 0.045], { age: 0.7 });
        s.box(-0.19, 0.19, -0.62, 0, 0.16, 0.44, "y", "");
        s.box(-0.215, 0.215, -0.02, 0.05, 0.135, 0.465, "x", "");
        for (let i = 0; i < 5; i++) {
          const x = -0.15 + i * 0.075;
          s.box(x - 0.012, x + 0.012, -0.57, -0.05, 0.44, 0.475, "y", "z0");
        }
        for (const q of [-1, 1])
          for (let i = 0; i < 3; i++) {
            const z = 0.21 + i * 0.09,
              x = q * 0.19;
            s.box(
              Math.min(x, x + q * 0.03),
              Math.max(x, x + q * 0.03),
              -0.57,
              -0.05,
              z - 0.012,
              z + 0.012,
              "y",
              "",
            );
          }
        for (const x of [-0.11, 0.11]) {
          s.pipe(
            [
              [x, 0.03, 0.17],
              [x, 0.24, 0.17],
              [x, 0.29, 0.13],
              [x, 0.26, 0.09],
            ],
            0.012,
            4,
          );
          s.ink("enamel", GLAZE.brown, { gloss: 0.5 });
          s.rod([x, 0.0, 0.4], [x * 1.3, 0.1, 0.52], 0.022, 0.016, 6, true);
          s.ink("iron", C.iron);
        }
      }),
  );
/** Round oil-filled transformer of the 1940s and later. */
export const canTransformer = () =>
  once(
    "canTransformer",
    () =>
      new Shape((s) => {
        s.put(0, -0.75, 0.36, [0, 0, 0], () => {
          s.ink("enamel", [0.27, 0.29, 0.29], { age: 0.42 });
          s.turn(
            [
              [0, 0],
              [0.2, 0],
              [0.205, 0.02],
              [0.205, 0.66],
              [0.225, 0.665],
              [0.225, 0.69],
              [0.17, 0.74],
              [0, 0.755],
            ],
            14,
          );
          s.box(-0.05, 0.05, 0.12, 0.6, -0.26, -0.19, "y", "");
          s.ink("enamel", GLAZE.brown, { gloss: 0.6 });
          s.put(0.08, 0.73, 0, [0, 0, -0.25], () => {
            s.turn(
              [
                [0.03, 0],
                [0.045, 0.03],
                [0.026, 0.05],
                [0.042, 0.08],
                [0.024, 0.1],
                [0.034, 0.13],
                [0.012, 0.18],
                [0, 0.18],
              ],
              7,
            );
          });
          for (const q of [-1, 0, 1])
            s.rod([q * 0.08, 0.56, 0.19], [q * 0.08, 0.55, 0.25], 0.02, 0.02, 6, true);
        });
      }),
  );
/** Two fuse boxes on the arm above a transformer. */
export const cutouts = () =>
  once(
    "cutouts",
    () =>
      new Shape((s) => {
        s.ink("enamel", GLAZE.brown, { gloss: 0.4, age: 0.3 });
        for (const x of [-0.22, 0.22])
          s.box(x - 0.035, x + 0.035, -0.22, 0.02, 0.15, 0.23, "y", "");
      }),
  );

/** Four-cornered steel pole laced with flat bars, as at the Adelaide Street corner in the 1940s, and its height. */
export const LATTICE = 7.6;
export const lattice = () =>
  once(
    "lattice",
    () =>
      new Shape((s) => {
        const h = LATTICE,
          w = (y: number) => 0.17 - 0.09 * (y / h),
          P = (y: number, i: number): V3 => {
            const q = w(y),
              c = [
                [-1, 1],
                [1, 1],
                [1, -1],
                [-1, -1],
              ][i % 4];
            return [c[0] * q, y, c[1] * q];
          };
        s.ink("enamel", [0.16, 0.17, 0.165], { age: 0.55 });
        for (let i = 0; i < 4; i++) s.pipe([P(-0.3, i), P(h / 2, i), P(h, i)], 0.022, 4);
        const n = 14;
        for (let j = 0; j < n; j++)
          for (let i = 0; i < 4; i++) {
            const a = (h * j) / n,
              b = (h * (j + 1)) / n;
            s.rod(P(a, i + (j % 2)), P(b, i + 1 - (j % 2)), 0.011, 0.011, 3);
          }
        s.ink("concrete", [0.3, 0.29, 0.27]);
        s.box(-0.32, 0.32, -0.3, 0.07, -0.32, 0.32);
      }),
  );

/** A lamp: the solid part, its glass, and where the light comes from. All are built round the place where it is fixed, reaching out along z. */
export interface Lamp {
  shape: Shape;
  glass?: Shape;
  light: V3;
  name: string;
}
const glassy = (f: (s: Shape) => void) =>
  new Shape((s) => {
    s.ink("wood", [1, 1, 1]);
    f(s);
  });

/** Four-sided gas lantern standing on its point at y = 0: iron bars, hipped top, vent and knob. */
const lantern = (s: Shape, y: number, z: number) =>
  s.put(0, y, z, [0, 0, 0], () => {
    const a = 0.105,
      b = 0.185,
      h = 0.44,
      K = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ];
    s.ink("iron", C.iron, { age: 0.6 });
    for (let i = 0; i < 4; i++) {
      const [p, q] = K[i],
        [u, v] = K[(i + 1) % 4];
      s.rod([p * a, 0.05, q * a], [p * b, 0.05 + h, q * b], 0.011, 0.011, 4);
      s.rod([p * a, 0.05, q * a], [u * a, 0.05, v * a], 0.012, 0.012, 4);
      s.rod([p * b, 0.05 + h, q * b], [u * b, 0.05 + h, v * b], 0.015, 0.015, 4);
      s.rod([0, -0.02, 0], [p * a, 0.05, q * a], 0.012, 0.01, 4);
    }
    s.put(0, 0.05 + h, 0, [0, Math.PI / 4, 0], () => {
      const q = Math.SQRT2;
      s.turn(
        [
          [0.21 * q, 0],
          [0.21 * q, 0.012],
          [0.21 * q, 0.012],
          [0.075 * q, 0.15],
          [0.075 * q, 0.15],
          [0.07 * q, 0.2],
          [0.07 * q, 0.2],
          [0.1 * q, 0.205],
          [0.03 * q, 0.25],
          [0, 0.255],
        ],
        4,
        {},
      );
    });
    s.turn(
      [
        [0.0, 0.74],
        [0.022, 0.755],
        [0.026, 0.78],
        [0.012, 0.8],
        [0, 0.83],
      ],
      6,
    );
    s.ink("enamel", C.opal, { glow: 1, age: 0 });
    s.turn(
      [
        [0, 0.14],
        [0.018, 0.15],
        [0.026, 0.2],
        [0.014, 0.25],
        [0, 0.262],
      ],
      6,
    );
    s.ink("iron", C.iron);
    s.rod([0, 0, 0], [0, 0.15, 0], 0.008, 0.008, 4);
  });
const panes = (y: number, z: number) =>
  glassy((s) => {
    const a = 0.105,
      b = 0.185,
      h = 0.44,
      K = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ];
    for (let i = 0; i < 4; i++) {
      const [p, q] = K[i],
        [u, v] = K[(i + 1) % 4];
      s.face(
        [
          [p * a, y + 0.05, z + q * a],
          [u * a, y + 0.05, z + v * a],
          [u * b, y + 0.05 + h, z + v * b],
          [p * b, y + 0.05 + h, z + q * b],
        ],
        [0, 1, 0],
      );
    }
  });

/** Cast-iron gas lamp with the bar for the lamplighter's ladder. */
export const gasPost = (): Lamp =>
  once("gasPost", () => ({
    name: "gas",
    light: [0, 3.24, 0],
    glass: panes(3.04, 0),
    shape: new Shape((s) => {
      s.ink("iron", C.iron, { age: 0.55 });
      s.put(0, 0, 0, [0, Math.PI / 8, 0], () => {
        s.turn(
          [
            [0.2, -0.2],
            [0.2, 0.1],
            [0.2, 0.1],
            [0.175, 0.13],
            [0.165, 0.42],
            [0.165, 0.42],
            [0.18, 0.45],
            [0.15, 0.5],
          ],
          8,
        );
      });
      s.turn(
        [
          [0.15, 0.5],
          [0.1, 0.56],
          [0.082, 0.66],
          [0.095, 0.7],
          [0.095, 0.73],
          [0.07, 0.77],
          [0.06, 0.95],
          [0.05, 2.62],
          [0.068, 2.65],
          [0.068, 2.7],
          [0.046, 2.74],
          [0.046, 2.88],
          [0.075, 2.93],
          [0.075, 2.96],
          [0.03, 3.02],
          [0, 3.03],
        ],
        10,
      );
      s.rod([-0.38, 2.79, 0], [0.38, 2.79, 0], 0.013, 0.013, 5, true);
      for (const q of [-1, 1])
        s.put(q * 0.39, 2.77, 0, [0, 0, 0], () => {
          s.turn(
            [
              [0, 0],
              [0.022, 0.01],
              [0.022, 0.03],
              [0, 0.04],
            ],
            6,
          );
        });
      lantern(s, 3.04, 0);
    }),
  }));
/** The same lantern on a scrolled bracket out from a wall or a post. */
export const gasBracket = (): Lamp =>
  once("gasBracket", () => ({
    name: "gas",
    light: [0, 0.26, 0.78],
    glass: panes(0.06, 0.78),
    shape: new Shape((s) => {
      s.ink("iron", C.iron, { age: 0.55 });
      s.box(-0.04, 0.04, -0.55, 0.1, 0, 0.025, "y", "");
      s.pipe(
        [
          [0, 0.02, 0],
          [0, 0.03, 0.4],
          [0, 0.03, 0.78],
        ],
        0.016,
        6,
        true,
      );
      const r = 0.24,
        n = 9;
      s.pipe(
        Array.from({ length: n }, (_, i): V3 => {
          const a = (i / (n - 1)) * Math.PI * 0.5;
          return [0, -0.46 + 0.47 * Math.sin(a), 0.03 + 0.62 * (1 - Math.cos(a))];
        }),
        0.011,
        5,
      );
      s.pipe(
        Array.from({ length: 10 }, (_, i): V3 => {
          const a = i * 0.72,
            q = r * 0.42 * (1 - i / 11);
          return [0, -0.1 + q * Math.sin(a), 0.2 + q * Math.cos(a)];
        }),
        0.007,
        4,
      );
      s.rod([-0.26, -0.06, 0.6], [0.26, -0.06, 0.6], 0.011, 0.011, 5, true);
      s.rod([0, -0.06, 0.6], [0, 0.03, 0.6], 0.009, 0.009, 4);
      lantern(s, 0.06, 0.78);
    }),
  }));

/** Arc lamp on hook and chain from a swan-neck, over the plank platform its trimmer stood on (Casey Street, 1900s; Deady's Lane, 1937). */
export const arcLamp = (): Lamp =>
  once("arcLamp", () => ({
    name: "arc",
    light: [0, -0.42, 0.92],
    shape: new Shape((s) => {
      s.ink("iron", C.iron, { age: 0.6 });
      s.pipe(
        bend(
          [
            [0, -0.38, 0.08],
            [0, -0.16, 0.13],
            [0, 0.0, 0.26],
            [0, 0.09, 0.45],
            [0, 0.12, 0.7],
            [0, 0.1, 0.92],
          ],
          11,
        ),
        0.018,
        6,
      );
      s.pipe(
        [
          [0, 0.1, 0.92],
          [0, 0.06, 0.94],
          [0, 0.03, 0.92],
        ],
        0.008,
        4,
      );
      for (let i = 0; i < 4; i++)
        s.put(0, 0.01 - i * 0.034, 0.92, [0, (i % 2) * 1.57, 0], () => {
          s.rod([0.011, 0.016, 0], [0.011, -0.016, 0], 0.004, 0.004, 3);
          s.rod([-0.011, 0.016, 0], [-0.011, -0.016, 0], 0.004, 0.004, 3);
        });
      s.put(0, -0.64, 0.92, [0, 0, 0], () => {
        s.ink("enamel", [0.05, 0.052, 0.05], { age: 0.5 });
        s.turn(
          [
            [0, 0.51],
            [0.02, 0.5],
            [0.022, 0.46],
            [0.13, 0.43],
            [0.135, 0.415],
          ].reverse() as [number, number][],
          12,
        );
        s.turn(
          [
            [0.095, 0.17],
            [0.098, 0.42],
          ],
          12,
        );
        s.turn(
          [
            [0.104, 0.2],
            [0.104, 0.215],
          ],
          12,
        );
        s.turn(
          [
            [0.104, 0.36],
            [0.104, 0.375],
          ],
          12,
        );
        s.turn(
          [
            [0.155, 0.155],
            [0.155, 0.17],
            [0.155, 0.17],
            [0.095, 0.178],
          ],
          12,
        );
        s.turn(
          [
            [0.095, 0.155],
            [0.155, 0.155],
          ],
          12,
        );
        s.ink("enamel", C.opal, { glow: 0.5, gloss: 0.7, age: 0 });
        s.turn(
          [
            [0.035, -0.02],
            [0.09, 0.005],
            [0.118, 0.06],
            [0.112, 0.12],
            [0.092, 0.156],
          ],
          12,
        );
        s.ink("iron", C.iron);
        s.turn(
          [
            [0, -0.05],
            [0.02, -0.045],
            [0.036, -0.02],
            [0.036, -0.012],
          ],
          8,
        );
      });
      // The platform, a metre and a quarter under the lamp.
      s.ink("wood", C.grey, { age: 0.7 });
      for (let i = 0; i < 5; i++) {
        s.slide(i * 0.7);
        const z = 0.12 + i * 0.13;
        s.box(-0.2, 0.2, -1.65, -1.62, z, z + 0.105, "x", "");
      }
      for (const q of [-1, 1])
        s.box(q * 0.13 - 0.022, q * 0.13 + 0.022, -1.71, -1.65, 0.06, 0.78, "z", "");
      s.pipe(
        [
          [0, -1.7, 0.7],
          [0, -2.26, 0.12],
        ],
        0.022,
        4,
      );
    }),
  }));

const arm2 = (s: Shape, out: number, rise: number) => {
  s.ink("iron", C.iron, { age: 0.6 });
  s.pipe(
    [
      [0, 0, 0.08],
      [0, rise * 0.6, out * 0.5],
      [0, rise, out],
    ],
    0.017,
    6,
  );
  s.pipe(
    [
      [0, -0.52, 0.1],
      [0, rise * 0.45 - 0.01, out * 0.52],
    ],
    0.01,
    4,
  );
};
/** Bare bulb under a hooded enamel shade on a gooseneck (Hotel Metropole, George Street, 1913). */
export const hoodLamp = (): Lamp =>
  once("hoodLamp", () => ({
    name: "bulb",
    light: [0, -0.14, 0.62],
    shape: new Shape((s) => {
      s.ink("iron", C.iron, { age: 0.6 });
      s.pipe(
        bend(
          [
            [0, 0, 0.08],
            [0, 0.17, 0.16],
            [0, 0.27, 0.32],
            [0, 0.24, 0.5],
            [0, 0.12, 0.6],
            [0, 0.0, 0.62],
          ],
          9,
        ),
        0.013,
        4,
      );
      s.put(0, 0, 0.62, [0, 0, 0], () => {
        s.ink("enamel", [0.03, 0.06, 0.045], { gloss: 0.4, age: 0.35 });
        s.turn(
          [
            [0.17, -0.1],
            [0.06, -0.03],
            [0.03, -0.015],
            [0.03, 0.03],
            [0, 0.035],
          ],
          10,
        );
        s.ink("enamel", C.white, { gloss: 0.4, age: 0.2 });
        s.turn(
          [
            [0.03, -0.035],
            [0.168, -0.102],
          ],
          10,
        );
        s.ink("enamel", C.opal, { glow: 1, gloss: 0.8, age: 0 });
        s.turn(
          [
            [0, -0.155],
            [0.024, -0.145],
            [0.028, -0.115],
            [0.013, -0.06],
          ],
          6,
        );
      });
    }),
  }));
/** Bulb under a wide fluted saucer, on a straight braced arm (Wickford Street and Carter's Hill, 1950s). */
export const saucerLamp = (): Lamp =>
  once("saucerLamp", () => ({
    name: "bulb",
    light: [0, -0.13, 0.98],
    shape: new Shape((s) => {
      arm2(s, 0.98, 0.09);
      s.put(0, 0.02, 0.98, [0, 0, 0], () => {
        s.ink("enamel", C.white, { gloss: 0.4, age: 0.4 });
        s.turn(
          [
            [0.25, -0.05],
            [0.08, -0.012],
            [0.035, 0.0],
            [0.035, 0.085],
            [0, 0.09],
          ],
          12,
        );
        s.turn(
          [
            [0.03, -0.018],
            [0.25, -0.052],
          ],
          12,
        );
        s.ink("enamel", C.opal, { glow: 1, gloss: 0.8, age: 0 });
        s.turn(
          [
            [0, -0.165],
            [0.034, -0.15],
            [0.038, -0.11],
            [0.016, -0.03],
          ],
          6,
        );
      });
    }),
  }));
/** Glass globe under a metal cap (Codner's Lane and Queen Street, 1950s to 1962). */
export const globeLamp = (): Lamp =>
  once("globeLamp", () => ({
    name: "globe",
    light: [0, -0.14, 0.95],
    shape: new Shape((s) => {
      arm2(s, 0.95, 0.1);
      s.put(0, 0.03, 0.95, [0, 0, 0], () => {
        s.ink("enamel", [0.2, 0.2, 0.2], { age: 0.4 });
        s.turn(
          [
            [0.155, -0.09],
            [0.15, -0.05],
            [0.09, 0.02],
            [0.04, 0.05],
            [0.04, 0.08],
            [0, 0.09],
          ],
          12,
        );
        s.ink("enamel", C.opal, { glow: 1, gloss: 0.85, age: 0 });
        s.turn(
          [
            [0, -0.31],
            [0.05, -0.3],
            [0.105, -0.26],
            [0.14, -0.19],
            [0.148, -0.13],
            [0.14, -0.088],
          ],
          12,
        );
      });
    }),
  }));
/** The long flat lamp of the later 1960s and after, on an upswept pipe. `out` is how far it reaches. */
export const cobraLamp = (out: number, sodium: boolean): Lamp =>
  once(`cobra${out}${sodium}`, () => ({
    name: sodium ? "sodium" : "mercury",
    light: [0, 0.42, out + 0.25],
    shape: new Shape((s) => {
      s.ink("zinc", C.zinc, { age: 0.5 });
      s.pipe(
        bend(
          [
            [0, 0, 0.08],
            [0, 0.3, out * 0.3],
            [0, 0.5, out * 0.7],
            [0, 0.55, out],
          ],
          7,
        ),
        0.028,
        5,
      );
      s.ink("enamel", [0.42, 0.43, 0.42], { age: 0.25 });
      const body = (a: number, h: number, w: number, d: number, y: number): V3 => {
        const t = a * Math.PI * 2,
          q = Math.sin(Math.PI * Math.min(0.98, Math.max(0.03, h * 0.9 + 0.06))) ** 0.55;
        return [Math.cos(t) * w * q, y + Math.max(0, Math.sin(t)) * d * q, out - 0.08 + h * 0.66];
      };
      s.lump((a, h) => body(a, h, 0.135, 0.12, 0.52), 8, 6);
      s.ink("enamel", sodium ? [0.95, 0.62, 0.3] : [0.55, 0.72, 0.74], {
        glow: sodium ? 1 : 0.5,
        gloss: 0.8,
        age: 0,
      });
      s.lump(
        (a, h) => {
          const t = a * Math.PI * 2,
            q = Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, h))) ** 0.6;
          return [
            Math.cos(t) * 0.105 * q,
            0.522 + Math.min(0, Math.sin(t)) * 0.085 * q,
            out + 0.13 + h * 0.4,
          ];
        },
        8,
        4,
      );
    }),
  }));
/** Tall tapered steel standard, put up when New Gower Street was widened. */
export const standard = (): Shape =>
  once(
    "standard",
    () =>
      new Shape((s) => {
        s.ink("concrete", [0.32, 0.31, 0.29]);
        s.turn(
          [
            [0.24, -0.3],
            [0.24, 0.12],
            [0.24, 0.12],
            [0, 0.12],
          ],
          12,
        );
        s.ink("enamel", [0.36, 0.37, 0.36], { age: 0.28 });
        s.box(-0.17, 0.17, 0.12, 0.15, -0.17, 0.17);
        s.turn(
          [
            [0.1, 0.15],
            [0.09, 1.2],
            [0.05, 9],
            [0.05, 9],
            [0, 9.03],
          ],
          10,
        );
        s.box(-0.045, 0.045, 0.5, 0.85, 0.085, 0.105, "y");
      }),
  );
/** The bell and clip that hold the streetcar's wire under a wire across the street; the running wire is at y = 0. */
export const hanger = (): Shape =>
  once(
    "hanger",
    () =>
      new Shape((s) => {
        s.ink("iron", C.iron, { age: 0.6 });
        s.turn(
          [
            [0.012, -0.008],
            [0.014, 0.03],
            [0.045, 0.04],
            [0.04, 0.075],
            [0.016, 0.1],
            [0, 0.105],
          ],
          8,
        );
        s.rod([0, 0.008, -0.07], [0, 0.008, 0.07], 0.008, 0.008, 4, true);
      }),
  );
