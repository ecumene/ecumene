import type { V3 } from "../../buildings/mesher";
import { bend, C, once, Shape, type RGB } from "./mesh";

const TAU = Math.PI * 2,
  STONE: RGB = [0.26, 0.25, 0.235];

/** Iron hydrant, hardly over knee height, under a broad bonnet with a square nut (Casey Street, 1900s). The `late` ones are taller, with a round bonnet and bands of paint (Barter's Hill, 1960s). `ways` is how many hoses it takes. */
export const hydrant = (ways: 1 | 2 | 3, late: boolean) =>
  once(
    `hydrant${ways}${late}`,
    () =>
      new Shape((s) => {
        const body: RGB = late ? [0.3, 0.3, 0.29] : [0.105, 0.105, 0.1],
          cap: RGB = late ? [0.24, 0.028, 0.02] : C.black,
          y = late ? 0.62 : 0.39,
          r = late ? 0.105 : 0.092,
          n = 14;
        s.ink("enamel", body, { gloss: 0.1, age: 0.45 });
        s.turn(
          [
            [0.15, -0.2],
            [0.15, 0.035],
            [0.15, 0.035],
            [0.12, 0.05],
            [r + 0.012, 0.1],
            [r, 0.2],
            [r, y - 0.09],
            [r, y - 0.09],
            [r + 0.022, y - 0.085],
            [r + 0.022, y - 0.06],
            [r + 0.022, y - 0.06],
            [r - 0.004, y - 0.055],
            [r - 0.004, y + 0.075],
          ],
          n,
        );
        s.ink("enamel", cap, { gloss: 0.2, age: 0.35 });
        if (late)
          s.turn(
            [
              [r - 0.004, y + 0.075],
              [r + 0.03, y + 0.078],
              [r + 0.03, y + 0.1],
              [r + 0.03, y + 0.1],
              [r + 0.01, y + 0.105],
              [r - 0.005, y + 0.16],
              [r - 0.05, y + 0.205],
              [0.03, y + 0.222],
              [0.03, y + 0.222],
              [0, y + 0.222],
            ],
            n,
          );
        else
          s.turn(
            [
              [r - 0.004, y + 0.075],
              [0.135, y + 0.082],
              [0.14, y + 0.09],
              [0.14, y + 0.12],
              [0.14, y + 0.12],
              [0.125, y + 0.135],
              [0.04, y + 0.165],
              [0.04, y + 0.165],
              [0, y + 0.166],
            ],
            n,
          );
        const top = late ? y + 0.22 : y + 0.165;
        s.box(-0.022, 0.022, top, top + 0.045, -0.022, 0.022, "y");
        const nozzle = (turn: number, q: number) =>
          s.put(0, y, 0, [0, turn, 0], () => {
            s.put(0, 0, r - 0.02, [Math.PI / 2, 0, 0], () => {
              s.ink("enamel", body, { gloss: 0.1, age: 0.45 });
              s.turn(
                [
                  [q, 0],
                  [q, 0.06],
                ],
                9,
              );
              s.ink("enamel", cap, { gloss: 0.2, age: 0.35 });
              s.turn(
                [
                  [q, 0.055],
                  [q + 0.012, 0.058],
                  [q + 0.012, 0.085],
                  [q + 0.012, 0.085],
                  [q * 0.4, 0.092],
                  [q * 0.4, 0.092],
                  [q * 0.34, 0.12],
                  [q * 0.34, 0.12],
                  [0, 0.121],
                ],
                9,
              );
            });
          });
        if (ways > 1) {
          nozzle(Math.PI / 2, 0.038);
          nozzle(-Math.PI / 2, 0.038);
        }
        if (ways !== 2) nozzle(0, 0.052);
      }),
  );

/** Public water fountain of the town: a fluted iron column under a cap like a hat, a lever at its side, on a slab that is always wet (Casey Street, 1900s; Barter's Hill, 1960s). */
export const fountain = (late: boolean) =>
  once(
    `fountain${late}`,
    () =>
      new Shape((s) => {
        const tint: RGB = late ? [0.1, 0.115, 0.11] : [0.06, 0.065, 0.06];
        s.ink("concrete", STONE);
        s.box(-0.34, 0.34, -0.2, 0.045, -0.3, 0.42);
        s.ink("enamel", tint, { gloss: 0.15, age: 0.42 });
        s.turn(
          [
            [0.185, 0.04],
            [0.185, 0.085],
            [0.185, 0.085],
            [0.165, 0.1],
            [0.135, 0.2],
            [0.128, 0.27],
            [0.15, 0.285],
            [0.15, 0.315],
            [0.15, 0.315],
            [0.112, 0.335],
          ],
          14,
        );
        s.turn(
          [
            [0.112, 0.33],
            [0.104, 0.84],
          ],
          12,
          { staves: true },
        );
        s.turn(
          [
            [0.104, 0.83],
            [0.128, 0.845],
            [0.128, 0.87],
            [0.205, 0.885],
            [0.21, 0.9],
            [0.21, 0.9],
          ],
          16,
        );
        if (late) s.ink("enamel", C.white, { gloss: 0.2, age: 0.3 });
        s.turn(
          [
            [0.21, 0.9],
            [0.205, 0.915],
            [0.165, 0.965],
            [0.09, 1.005],
            [0.035, 1.015],
            [0.035, 1.015],
            [0.03, 1.045],
            [0, 1.05],
          ],
          16,
        );
        s.ink("iron", C.iron);
        s.pipe(
          bend(
            [
              [0, 0.7, 0.08],
              [0, 0.705, 0.15],
              [0, 0.68, 0.19],
              [0, 0.63, 0.195],
            ],
            6,
          ),
          0.02,
          6,
          true,
        );
        s.pipe(
          bend(
            [
              [-0.09, 0.76, 0],
              [-0.16, 0.77, 0.01],
              [-0.2, 0.84, 0.02],
              [-0.215, 0.93, 0.03],
            ],
            6,
          ),
          0.011,
          5,
        );
        s.put(-0.217, 0.93, 0.03, [0, 0, 0], () => {
          s.turn(
            [
              [0, 0],
              [0.021, 0.012],
              [0.021, 0.028],
              [0, 0.04],
            ],
            7,
          );
        });
        s.box(-0.1, 0.1, 0.045, 0.06, 0.12, 0.3, "x");
      }),
  );

/** Fire-alarm box in its iron cottage, on the face of a pole with its cable in a pipe. The lettering is printed matter, stuck on at z = 0.166. */
export const alarmBox = () =>
  once(
    "alarmBox",
    () =>
      new Shape((s) => {
        s.ink("enamel", C.red, { gloss: 0.3, age: 0.32 });
        s.box(-0.13, 0.13, -0.18, 0.13, 0.02, 0.15, "y", "z0");
        s.box(-0.145, 0.145, -0.2, -0.18, 0.01, 0.165, "x", "");
        s.box(-0.105, 0.105, -0.155, 0.105, 0.15, 0.163, "y", "z0");
        s.face(
          [
            [-0.155, 0.13, 0.17],
            [0.155, 0.13, 0.17],
            [0, 0.235, 0.17],
          ],
          [1, 0, 0],
        );
        for (const q of [1, -1]) {
          const e: V3[] = [
            [q * 0.155, 0.13, 0.17],
            [q * 0.155, 0.13, 0.01],
            [0, 0.235, 0.01],
            [0, 0.235, 0.17],
          ];
          s.face(q > 0 ? e : e.reverse(), [0, 0, 1]);
        }
        s.face(
          [
            [-0.155, 0.13, 0.01],
            [0.155, 0.13, 0.01],
            [0.155, 0.13, 0.17],
            [-0.155, 0.13, 0.17],
          ],
          [1, 0, 0],
        );
        s.ink("iron", C.iron);
        s.pipe(
          [
            [0, 0.2, 0.05],
            [0, 2.4, 0.05],
          ],
          0.016,
          5,
        );
        s.ink("wood", C.oak);
        s.box(-0.1, 0.1, -0.28, 0.3, -0.03, 0.02, "y", "z0");
      }),
  );

const meterHead = (s: Shape, x: number, y: number) =>
  s.put(x, y, 0, [0, 0, 0], () => {
    s.ink("enamel", [0.2, 0.21, 0.21], { gloss: 0.3, age: 0.15 });
    s.box(-0.055, 0.055, 0, 0.17, -0.042, 0.042, "y", "");
    s.put(0, 0.17, 0, [Math.PI / 2, 0, 0], () => {
      s.turn(
        [
          [0.055, -0.042],
          [0.055, 0.042],
        ],
        10,
      );
    });
    s.ink("zinc", C.zinc);
    for (const z of [0.043, -0.043])
      s.put(0, 0.172, z, [z > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0], () => {
        s.disc(0.053, 0, 10);
      });
    s.ink("enamel", [0.06, 0.07, 0.07], { gloss: 0.85, age: 0 });
    for (const z of [0.045, -0.045])
      s.put(0, 0.172, z, [z > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0], () => {
        s.disc(0.041, 0, 10);
      });
    s.ink("zinc", C.zinc);
    s.box(-0.02, 0.02, 0.07, 0.1, 0.042, 0.055, "y");
    s.box(-0.026, 0.026, 0.02, 0.05, 0.042, 0.046, "y");
  });
/** Parking meter with one head or two (New Gower Street, 1968). */
export const meter = (heads: 1 | 2) =>
  once(
    `meter${heads}`,
    () =>
      new Shape((s) => {
        s.ink("zinc", C.zinc, { age: 0.7 });
        s.rod([0, -0.1, 0], [0, 1.08, 0], 0.028, 0.028, 8, true);
        if (heads === 1) meterHead(s, 0, 1.08);
        else {
          s.rod([-0.085, 1.06, 0], [0.085, 1.06, 0], 0.02, 0.02, 6, true);
          meterHead(s, -0.08, 1.08);
          meterHead(s, 0.08, 1.08);
        }
      }),
  );

/** Street letter box of the Canadian post after 1949. */
export const letterBox = () =>
  once(
    "letterBox",
    () =>
      new Shape((s) => {
        s.ink("enamel", [0.36, 0.022, 0.02], { gloss: 0.45, age: 0.14 });
        const w = 0.25,
          d = 0.24,
          y0 = 0.16,
          y1 = 0.92;
        s.box(-w, w, y0, y1, -d, d, "y", "");
        s.put(0, y1, 0, [0, 0, Math.PI / 2], () => {
          s.put(0, 0, 0, [0, -Math.PI / 2, 0], () => {
            s.turn(
              [
                [d, -w],
                [d, w],
              ],
              12,
              { arc: 0.5 },
            );
          });
        });
        for (const q of [1, -1])
          s.face(
            Array.from({ length: 13 }, (_, i): V3 => {
              const t = (i / 12) * Math.PI;
              return [q * w, y1 + d * Math.sin(t), -q * d * Math.cos(t)];
            }),
            [0, 0, 1],
          );
        s.box(-w + 0.04, w - 0.04, y1 - 0.02, y1 + 0.13, 0.15, d + 0.012, "x", "");
        s.ink("iron", C.iron);
        for (const x of [-w + 0.03, w - 0.03])
          for (const z of [-d + 0.03, d - 0.03])
            s.box(x - 0.02, x + 0.02, 0, y0, z - 0.02, z + 0.02, "y");
      }),
  );

/** Rail in front of a shop window, `w` wide: two bars on bent legs (290 Water Street, 1910s), or spiked bars. */
export const guard = (w: number, spikes: boolean) =>
  once(
    `guard${w.toFixed(1)}${spikes}`,
    () =>
      new Shape((s) => {
        const h = spikes ? 0.78 : 0.86,
          n = Math.max(2, Math.round(w / 1.3) + 1);
        s.ink("iron", C.black, { age: 0.6 });
        for (const y of spikes ? [0.12, h - 0.12] : [0.48, h])
          s.rod([-w / 2, y, 0], [w / 2, y, 0], 0.014, 0.014, 6, true);
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + (w * i) / (n - 1);
          s.rod([x, -0.05, 0], [x, h, 0], 0.016, 0.016, 6);
          if (!spikes) s.rod([x, 0.5, 0], [x, 0.36, -0.24], 0.01, 0.01, 4);
        }
        if (spikes)
          for (let x = -w / 2 + 0.06; x < w / 2; x += 0.12) {
            s.rod([x, 0.06, 0], [x, h, 0], 0.008, 0.008, 4);
            s.rod([x, h, 0], [x, h + 0.075, 0], 0.017, 0.002, 4);
          }
      }),
  );
/** Iron for taking the mud off boots, beside a step. */
export const scraper = () =>
  once(
    "scraper",
    () =>
      new Shape((s) => {
        s.ink("iron", C.iron, { age: 0.9 });
        for (const q of [-1, 1]) {
          s.rod([q * 0.11, -0.05, 0], [q * 0.11, 0.17, 0], 0.011, 0.009, 5);
          s.pipe(
            Array.from({ length: 8 }, (_, i): V3 => {
              const t = i * 0.75,
                r = 0.03 * (1 - i / 10);
              return [q * (0.11 + 0.024 - r * Math.cos(t)), 0.17 + r * Math.sin(t), 0];
            }),
            0.006,
            4,
          );
        }
        s.box(-0.11, 0.11, 0.085, 0.12, -0.004, 0.004, "x", "");
        s.ink("concrete", STONE);
        s.box(-0.17, 0.17, -0.1, 0.02, -0.06, 0.06);
      }),
  );
/** Round iron plate over a coal hole. */
export const coalPlate = () =>
  once(
    "coalPlate",
    () =>
      new Shape((s) => {
        s.ink("concrete", STONE);
        s.turn(
          [
            [0.235, -0.05],
            [0.235, 0.004],
            [0.235, 0.004],
            [0.18, 0.006],
          ],
          16,
        );
        s.ink("iron", C.iron, { age: 0.8, gloss: 0.25 });
        s.disc(0.18, 0.006, 16);
        for (const r of [0.05, 0.105, 0.16])
          s.turn(
            [
              [r + 0.009, 0.005],
              [r + 0.006, 0.013],
              [r - 0.006, 0.013],
              [r - 0.009, 0.005],
            ],
            14,
          );
        for (let i = 0; i < 8; i++) {
          const t = (i / 8) * TAU;
          s.rod(
            [Math.cos(t) * 0.055, 0.008, Math.sin(t) * 0.055],
            [Math.cos(t) * 0.155, 0.008, Math.sin(t) * 0.155],
            0.006,
            0.006,
            4,
          );
        }
      }),
  );
/** Boarded hatch to a cellar, almost flush with the ground (J. Nugent's, 65 New Gower Street, 1910s). */
export const hatch = () =>
  once(
    "hatch",
    () =>
      new Shape((s) => {
        s.ink("wood", C.grey, { age: 0.8 });
        s.box(-0.47, 0.47, -0.05, 0.035, -0.33, 0.33, "x");
        for (let i = 0; i < 5; i++) {
          s.slide(i * 0.77);
          s.box(-0.43, 0.43, 0.03, 0.052, -0.3 + i * 0.12, -0.186 + i * 0.12, "x", "y0");
        }
        s.ink("iron", C.iron, { age: 0.9 });
        for (const x of [-0.28, 0.28]) s.box(x - 0.02, x + 0.02, 0.05, 0.057, -0.32, 0.18, "z");
        s.pipe(
          Array.from({ length: 7 }, (_, i): V3 => {
            const t = (i / 6) * Math.PI;
            return [Math.cos(t) * 0.05, 0.058, 0.2 + Math.sin(t) * 0.05];
          }),
          0.006,
          4,
        );
      }),
  );

/** Petrol pump with a glass globe at the kerb (New Gower Street, about 1925). */
export const petrolPump = () =>
  once(
    "petrolPump",
    () =>
      new Shape((s) => {
        s.ink("concrete", STONE);
        s.box(-0.4, 0.4, -0.2, 0.1, -0.35, 0.35);
        s.ink("enamel", [0.27, 0.026, 0.02], { gloss: 0.35, age: 0.3 });
        s.turn(
          [
            [0.25, 0.1],
            [0.25, 0.19],
            [0.25, 0.19],
            [0.18, 0.24],
            [0.165, 0.32],
            [0.155, 1.6],
            [0.19, 1.66],
            [0.2, 1.7],
            [0.2, 1.7],
            [0.1, 1.77],
            [0.06, 1.8],
            [0.06, 1.88],
            [0, 1.88],
          ],
          16,
        );
        s.box(-0.1, 0.1, 0.95, 1.35, 0.13, 0.172, "y");
        s.ink("enamel", C.white, { gloss: 0.6, age: 0.1 });
        s.put(0, 1.52, 0.15, [Math.PI / 2, 0, 0], () => {
          s.turn(
            [
              [0.1, 0],
              [0.1, 0.02],
              [0.1, 0.02],
              [0, 0.021],
            ],
            14,
          );
        });
        s.ink("enamel", C.opal, { gloss: 0.8, age: 0, glow: 0.6 });
        s.turn(
          [
            [0.05, 1.86],
            [0.12, 1.92],
            [0.165, 2.02],
            [0.165, 2.1],
            [0.12, 2.2],
            [0.05, 2.245],
            [0, 2.25],
          ],
          14,
        );
        s.ink("leather", C.black, { gloss: 0.2 });
        s.pipe(
          bend(
            [
              [0.15, 1.45, 0.02],
              [0.25, 1.3, 0.05],
              [0.28, 0.75, 0.1],
              [0.22, 0.4, 0.12],
              [0.19, 0.8, 0.12],
              [0.17, 1.15, 0.1],
            ],
            16,
          ),
          0.018,
          6,
        );
        s.ink("zinc", [0.3, 0.2, 0.08]);
        s.rod([0.17, 1.12, 0.1], [0.17, 1.3, 0.11], 0.016, 0.022, 6, true);
        s.ink("iron", C.iron);
        s.pipe(
          [
            [-0.15, 1.1, 0],
            [-0.25, 1.1, 0],
            [-0.25, 0.9, 0],
            [-0.33, 0.9, 0],
          ],
          0.013,
          5,
          true,
        );
      }),
  );

/** Steel post for signs. */
export const signPost = (h: number) =>
  once(
    `signPost${h}`,
    () =>
      new Shape((s) => {
        s.ink("zinc", C.zinc, { age: 0.75 });
        s.rod([0, -0.3, 0], [0, h, 0], 0.03, 0.03, 8, true);
      }),
  );

/** Barber's pole on two brackets: red, white and blue wound round it, a gilt ball at either end. */
export const barberPole = (len: number) =>
  once(
    `barber${len}`,
    () =>
      new Shape((s) => {
        const r = 0.055,
          k = 6,
          n = Math.round(len / 0.12),
          lean = 0.52;
        s.ink("iron", C.iron);
        for (const y of [0.14, len - 0.14]) {
          s.rod([0, y, 0], [0, y, 0.24], 0.011, 0.011, 5);
        }
        s.put(0, 0, 0.24, [0, 0, 0], () => {
          for (let i = 0; i < k; i++) {
            s.ink(
              "enamel",
              [C.red, C.white, [0.03, 0.06, 0.2] as RGB, C.white, C.red, C.white][i],
              { gloss: 0.4, age: 0.28 },
            );
            const id: number[][] = [];
            for (let j = 0; j <= n; j++) {
              const y = (len * j) / n;
              id.push(
                [0, 0.5, 1].map((q) => {
                  const t = ((i + q) / k) * TAU + j * lean;
                  return s.vert(
                    [Math.cos(t) * r, y, -Math.sin(t) * r],
                    [Math.cos(t), 0, -Math.sin(t)],
                    y,
                    t * r,
                  );
                }),
              );
            }
            for (let j = 0; j < n; j++)
              for (let q = 0; q < 2; q++)
                s.i.push(
                  id[j][q],
                  id[j][q + 1],
                  id[j + 1][q + 1],
                  id[j][q],
                  id[j + 1][q + 1],
                  id[j + 1][q],
                );
          }
          s.ink("enamel", [0.42, 0.25, 0.05], { gloss: 0.5, age: 0.3 });
          for (const [y, q] of [
            [len, 1],
            [0, -1],
          ] as const)
            s.put(0, y, 0, [q > 0 ? 0 : Math.PI, 0, 0], () => {
              s.turn(
                [
                  [0.066, 0],
                  [0.066, 0.02],
                  [0.04, 0.03],
                  [0.06, 0.06],
                  [0.05, 0.1],
                  [0, 0.125],
                ],
                10,
              );
            });
        });
      }),
  );
/** Dummy clock hung out over a watchmaker's door. The faces are printed matter, at x = 0.052 either side. */
export const clock = () =>
  once(
    "clock",
    () =>
      new Shape((s) => {
        s.ink("iron", C.iron);
        s.rod([0, 0.42, 0], [0, 0.42, 0.75], 0.014, 0.012, 6);
        s.rod([0, 0.42, 0.42], [0, 0.34, 0.42], 0.01, 0.01, 4);
        s.pipe(
          bend(
            [
              [0, 0.05, 0],
              [0, 0.1, 0.12],
              [0, 0.4, 0.3],
            ],
            6,
          ),
          0.01,
          5,
        );
        s.ink("enamel", [0.4, 0.24, 0.05], { gloss: 0.5, age: 0.35 });
        s.put(0, 0, 0.42, [0, 0, Math.PI / 2], () => {
          s.turn(
            [
              [0.27, -0.05],
              [0.3, -0.045],
              [0.315, 0],
              [0.3, 0.045],
              [0.27, 0.05],
            ],
            20,
          );
        });
        s.pipe(
          Array.from({ length: 11 }, (_, i): V3 => {
            const t = (i / 10) * TAU;
            return [0, 0.35 + 0.04 * Math.sin(t), 0.42 + 0.04 * Math.cos(t)];
          }),
          0.01,
          5,
        );
      }),
  );
/** Oil drum. */
export const drum = (tint: RGB) =>
  once(
    `drum${tint}`,
    () =>
      new Shape((s) => {
        s.ink("enamel", tint, { age: 0.5 });
        const r = 0.29,
          h = 0.88;
        s.turn(
          [
            [r + 0.012, 0],
            [r + 0.012, 0.015],
            [r, 0.02],
            [r, h * 0.33],
            [r + 0.012, h * 0.345],
            [r, h * 0.36],
            [r, h * 0.64],
            [r + 0.012, h * 0.655],
            [r, h * 0.67],
            [r, h - 0.02],
            [r + 0.012, h - 0.015],
            [r + 0.012, h],
          ],
          18,
        );
        s.disc(r, h - 0.012, 16);
      }),
  );
