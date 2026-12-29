import type { V3 } from "../../buildings/mesher";
import { C, once, Shape, type RGB } from "./mesh";

/** Things fixed to a shopfront or leaning on it. Widths are rounded so that fronts nearly alike share one shape. */
const wide = (w: number) => Math.round(w * 10) / 10;

/** Scallops along the bottom of a strip of cloth hanging from y, `w` wide. */
const valance = (s: Shape, w: number, y: number, z: number, h: number) => {
  const n = Math.max(3, Math.round(w / 0.24));
  s.sheet(
    (u, v) => {
      const wave = Math.abs(Math.sin(Math.PI * u * n));
      return [
        (u - 0.5) * w,
        y - (1 - v) * h * (0.62 + 0.38 * wave),
        z + 0.012 * Math.sin(u * n * 2.1),
      ];
    },
    n * 3,
    1,
    w,
    h,
  );
};

/** Canvas awning let down over a shop window: the roller at y = 0, the front bar `drop` lower and `out` metres from the wall (Water Street, 1900s). With `stripe` every second breadth is of that colour. */
export const awning = (w0: number, out: number, drop: number, tint: RGB, stripe: RGB | null) => {
  const w = wide(w0),
    d = wide(drop);
  return once(
    `awning${w}${out}${d}${tint}${stripe}`,
    () =>
      new Shape((s) => {
        s.ink("wood", C.oak, { age: 0.6 });
        s.box(-w / 2, w / 2, -0.05, 0.06, 0.02, 0.13, "x", "z0");
        const n = stripe ? Math.max(5, Math.round(w / 0.3) | 1) : 1;
        for (let i = 0; i < n; i++) {
          s.ink("canvas", i % 2 && stripe ? stripe : tint, { age: 0.35 }).slide(i * 0.13);
          s.sheet(
            (u, v) => [
              ((i + u) / n - 0.5) * w,
              -d * (1 - v) -
                0.045 * Math.sin(Math.PI * v) * (0.6 + 0.4 * Math.sin(Math.PI * ((i + u) / n))),
              0.08 + (out - 0.08) * (1 - v),
            ],
            stripe ? 1 : 6,
            3,
            w / n,
            out,
          );
        }
        s.ink("canvas", stripe ?? tint, { age: 0.4 });
        valance(s, w, -d + 0.01, out + 0.012, 0.19);
        s.ink("iron", C.iron, { age: 0.7 });
        s.rod(
          [-w / 2 - 0.03, -d - 0.03, out - 0.022],
          [w / 2 + 0.03, -d - 0.03, out - 0.022],
          0.013,
          0.013,
          5,
          true,
        );
        for (const x of [-w / 2 + 0.03, w / 2 - 0.03])
          s.rod([x, -d - 0.26, 0.02], [x, -d - 0.03, out - 0.022], 0.011, 0.011, 5);
      }),
  );
};

/** The white blinds of the 1880s: a short canopy with a dark scalloped edge, and a canvas let down from it almost to the footway, `high` metres in all, against the sun (Water Street). */
export const blind = (w0: number, high0: number) => {
  const w = wide(w0),
    high = wide(high0);
  return once(
    `blind${w}${high}`,
    () =>
      new Shape((s) => {
        const out = 0.62,
          d = 0.3,
          parts = Math.max(1, Math.round(w / 1.9));
        s.ink("canvas", [0.09, 0.08, 0.075], { age: 0.4 });
        s.sheet(
          (u, v) => [(u - 0.5) * w, -d * (1 - v), 0.04 + (out - 0.04) * (1 - v)],
          2,
          1,
          w,
          out,
        );
        valance(s, w, -d + 0.01, out + 0.02, 0.2);
        s.ink("iron", C.iron);
        s.rod(
          [-w / 2, -d - 0.03, out - 0.02],
          [w / 2, -d - 0.03, out - 0.02],
          0.012,
          0.012,
          5,
          true,
        );
        for (const q of [-1, 1])
          s.rod(
            [q * (w / 2 - 0.03), -d - 0.24, 0.02],
            [q * (w / 2 - 0.03), -d - 0.03, out - 0.02],
            0.01,
            0.01,
            4,
          );
        for (let i = 0; i < parts; i++) {
          const a = (i / parts - 0.5) * w + 0.03,
            b = ((i + 1) / parts - 0.5) * w - 0.03;
          s.ink("canvas", [0.66, 0.63, 0.55], { age: 0.06 }).slide(i * 0.17);
          s.sheet(
            (u, v) => [
              a + (b - a) * u + 0.02 * (1 - v) * Math.sin(i * 2.2),
              -d - (high - d) * (1 - v),
              out -
                0.01 +
                (0.045 * Math.sin(u * 11 + i) + 0.025 * Math.sin(u * 23 + i * 2)) *
                  (0.25 + 0.75 * (1 - v)),
            ],
            16,
            3,
            b - a,
            high,
          );
          s.ink("wood", C.grey);
          s.rod([a, -high, out], [b, -high, out], 0.014, 0.014, 4);
        }
      }),
  );
};

/** Boards put up over a shop window for the night and barred across. The bottom left corner is at the origin. */
export const shutters = (w0: number, h0: number, tint: RGB) => {
  const w = wide(w0),
    h = wide(h0);
  return once(
    `shutters${w}${h}${tint}`,
    () =>
      new Shape((s) => {
        const n = Math.max(2, Math.round(w / 0.34));
        for (let i = 0; i < n; i++) {
          const x0 = (w * i) / n + 0.004,
            x1 = (w * (i + 1)) / n - 0.004;
          s.ink("paint", tint, { age: 0.36 }).slide(i * 0.77, i * 0.31);
          s.box(x0, x1, 0, h, 0, 0.03, "y", "z0");
          s.box(x0 + 0.06, x1 - 0.06, 0.12, h - 0.12, 0.03, 0.036, "y", "z0");
        }
        s.ink("iron", C.iron, { age: 0.8 });
        s.box(-0.04, w + 0.04, h * 0.52, h * 0.52 + 0.05, 0.036, 0.046, "x", "");
      }),
  );
};

/** Iron rail on two brackets for hanging goods from; what hangs is on it at y = 0, z = 0.19. */
export const rail = (w0: number) => {
  const w = wide(w0);
  return once(
    `rail${w}`,
    () =>
      new Shape((s) => {
        s.ink("iron", C.iron, { age: 0.7 });
        s.rod([-w / 2 - 0.05, 0, 0.19], [w / 2 + 0.05, 0, 0.19], 0.009, 0.009, 5, true);
        for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) {
          s.rod([x, 0.01, 0], [x, 0, 0.2], 0.008, 0.008, 4);
          s.rod([x, -0.16, 0], [x, 0, 0.17], 0.006, 0.006, 4);
        }
      }),
  );
};

/** Painted board leaning on a wall, its bottom edge at the origin; the print goes on at z = 0.016. */
export const board = (w: number, h: number) =>
  once(
    `board${w}${h}`,
    () =>
      new Shape((s) => {
        s.ink("wood", [0.16, 0.13, 0.1], { age: 0.6 });
        s.box(-w / 2 - 0.015, w / 2 + 0.015, 0, h + 0.03, -0.012, 0.012, "x");
      }),
  );
/** Two boards hinged at the top, standing on the footway; the print goes on the front one, which leans back by LEAN. */
export const LEAN = 0.17;
export const easel = (w: number, h: number) =>
  once(
    `easel${w}${h}`,
    () =>
      new Shape((s) => {
        for (const q of [1, -1])
          s.put(0, 0, q * 0.21, [0, q > 0 ? 0 : Math.PI, 0], () => {
            s.put(0, 0, 0, [-LEAN, 0, 0], () => {
              s.ink("wood", [0.16, 0.13, 0.1], { age: 0.6 });
              s.box(-w / 2 - 0.03, w / 2 + 0.03, 0.13, 0.19 + h, -0.012, 0.012, "x", "");
              for (const x of [-w / 2 - 0.02, w / 2 + 0.02])
                s.box(x - 0.018, x + 0.018, 0, 0.2 + h, -0.016, 0.016, "y");
            });
          });
      }),
  );

/** Head of a traffic signal on the side of a pole, three lenses under visors, `lit` counted from the top (Queen Street at Water Street, 1962). */
export const signal = (lit: 0 | 2) =>
  once(
    `signal${lit}`,
    () =>
      new Shape((s) => {
        s.ink("enamel", [0.03, 0.032, 0.028], { gloss: 0.2, age: 0.35 });
        s.box(-0.15, 0.15, -0.46, 0.46, 0.1, 0.3, "y", "");
        for (const y of [0.34, -0.34]) s.rod([0, y, -0.05], [0, y, 0.12], 0.02, 0.02, 6);
        const LENS: RGB[] = [
          [0.75, 0.035, 0.02],
          [0.75, 0.33, 0.02],
          [0.04, 0.55, 0.25],
        ];
        for (let i = 0; i < 3; i++)
          s.put(0, 0.3 - i * 0.3, 0.3, [Math.PI / 2, 0, 0], () => {
            const on = i === lit;
            s.ink("enamel", LENS[i].map((v) => v * (on ? 1 : 0.13)) as RGB, {
              gloss: 0.7,
              age: 0,
              glow: on ? 0.8 : 0,
            });
            s.turn(
              [
                [0.095, 0.004],
                [0.06, 0.022],
                [0, 0.03],
              ],
              10,
            );
          });
        s.ink("enamel", [0.03, 0.032, 0.028], { gloss: 0.2, age: 0.35 });
        for (let i = 0; i < 3; i++) {
          const y = 0.3 - i * 0.3,
            n = 8;
          s.sheet(
            (u, v): V3 => {
              const t = Math.PI * (1.08 - 1.16 * u);
              return [
                0.115 * Math.cos(t),
                y + 0.115 * Math.sin(t),
                0.3 + 0.19 * v * (0.35 + 0.65 * Math.max(0, Math.sin(t))),
              ];
            },
            n,
            1,
            0.35,
            0.19,
          );
        }
      }),
  );
