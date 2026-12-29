import type { Rng, V3 } from "../../buildings/mesher";
import type { RGB } from "./mesh";

/**
 * Hens, goats, dogs and cats as rings of skin along a spine and limbs: x forward, y up, z to the right, in metres, feet at 0.
 * Every ring hangs on a bone, or between two.
 */
export const BONES = 12;
/** body, neck, head, tail, then upper legs and lower legs: fore right, fore left, hind right, hind left. */
export const BODY = 0,
  NECK = 1,
  HEAD = 2,
  TAIL = 3,
  LEG = 4,
  SHIN = 8;
export type Beast = "hen" | "goat" | "dog" | "cat";
/** Joints the bones turn about. */
export type Joints = Record<number, V3>;

interface Ring {
  p: V3;
  w: number;
  h: number;
  c: RGB;
  a: number;
  b?: number;
  k?: number;
}
/** x, y, half width, half height, colour, bone, second bone and its share. */
type Row = [number, number, number, number, RGB, number, number?, number?];

export class Skin {
  p: number[] = [];
  n: number[] = [];
  c: number[] = [];
  b: number[] = [];
  i: number[] = [];
  /** A tube through rings that all lie across the direction of travel. `side` is the way its width goes. */
  tube(rings: Ring[], sides: number, under = 1, side: V3 = [0, 0, 1]) {
    const s0 = this.p.length / 3,
      last = rings.length - 1;
    rings.forEach((r, j) => {
      const a = rings[Math.max(0, j - 1)].p,
        b = rings[Math.min(last, j + 1)].p,
        d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        L = Math.hypot(...d) || 1,
        up: V3 = [
          (side[1] * d[2] - side[2] * d[1]) / L,
          (side[2] * d[0] - side[0] * d[2]) / L,
          (side[0] * d[1] - side[1] * d[0]) / L,
        ];
      for (let i = 0; i < sides; i++) {
        const t = (i / sides) * Math.PI * 2,
          c = Math.cos(t),
          s = Math.sin(t),
          x = c * r.w,
          y = s * r.h,
          nx = c / Math.max(r.w, 0.002),
          ny = s / Math.max(r.h, 0.002),
          N = Math.hypot(nx, ny),
          end = j === 0 ? -0.5 : j === last ? 0.5 : 0,
          low = up[1] * s < -0.25 ? under : 1;
        for (let q = 0; q < 3; q++) {
          this.p.push(r.p[q] + side[q] * x + up[q] * y);
          this.n.push((side[q] * nx + up[q] * ny) / N + (d[q] / L) * end);
          this.c.push(r.c[q] * low);
        }
        this.b.push(r.a, r.b ?? r.a, r.k ?? 0);
      }
    });
    for (let j = 0; j < last; j++)
      for (let i = 0; i < sides; i++) {
        const a = s0 + j * sides + i,
          b = s0 + j * sides + ((i + 1) % sides),
          c = a + sides,
          e = b + sides;
        this.i.push(a, c, b, b, c, e);
      }
    for (let i = 2; i < sides; i++) {
      this.i.push(s0, s0 + i - 1, s0 + i);
      const e = s0 + last * sides;
      this.i.push(e, e + i, e + i - 1);
    }
  }
  rows(rows: Row[], sides: number, z = 0, under = 1) {
    this.tube(
      rows.map(([x, y, w, h, c, a, b, k]) => ({ p: [x, y, z], w, h, c, a, b, k })),
      sides,
      under,
    );
  }
}
const mix = (a: RGB, b: RGB, k: number): RGB => [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ],
  EYE: RGB = [0.008, 0.007, 0.006];

function hen(s: Skin, r: Rng): Joints {
  // Common farmyard colours: red-brown, white, black, speckled grey, buff.
  const [c, hackle, tail]: RGB[] = [
      [
        [0.16, 0.055, 0.022],
        [0.25, 0.1, 0.035],
        [0.03, 0.022, 0.016],
      ],
      [
        [0.62, 0.6, 0.53],
        [0.66, 0.63, 0.55],
        [0.58, 0.56, 0.5],
      ],
      [
        [0.022, 0.022, 0.024],
        [0.035, 0.03, 0.026],
        [0.016, 0.017, 0.022],
      ],
      [
        [0.2, 0.2, 0.19],
        [0.3, 0.3, 0.29],
        [0.1, 0.1, 0.1],
      ],
      [
        [0.36, 0.2, 0.075],
        [0.42, 0.25, 0.1],
        [0.2, 0.1, 0.04],
      ],
    ][Math.floor(r() ** 1.3 * 5)] as RGB[],
    red: RGB = [0.36, 0.022, 0.016],
    horn: RGB = [0.42, 0.27, 0.07],
    k = 0.94 + r() * 0.14;
  s.rows(
    [
      [-0.165, 0.285, 0.02, 0.025, tail, BODY],
      [-0.13, 0.26, 0.048, 0.058, c, BODY],
      [-0.07, 0.228, 0.076, 0.082, c, BODY],
      [0.0, 0.21, 0.086, 0.088, c, BODY],
      [0.062, 0.218, 0.08, 0.086, c, BODY],
      [0.103, 0.252, 0.06, 0.066, mix(c, hackle, 0.5), BODY, NECK, 0.4],
      [0.122, 0.3, 0.041, 0.045, hackle, NECK],
      [0.134, 0.345, 0.028, 0.031, hackle, NECK, HEAD, 0.4],
      [0.146, 0.378, 0.023, 0.025, hackle, HEAD],
      [0.167, 0.382, 0.016, 0.017, mix(hackle, red, 0.7), HEAD],
      [0.18, 0.378, 0.007, 0.008, horn, HEAD],
      [0.2, 0.37, 0.002, 0.002, horn, HEAD],
    ],
    10,
    0,
    0.8,
  );
  s.rows(
    [
      [-0.12, 0.28, 0.02, 0.03, tail, BODY],
      [-0.17, 0.33, 0.016, 0.052, tail, BODY],
      [-0.22, 0.375, 0.01, 0.055, tail, BODY],
      [-0.25, 0.4, 0.003, 0.02, tail, BODY],
    ],
    7,
  );
  for (const q of [-1, 1]) {
    s.tube(
      [
        { p: [0.055, 0.236, q * 0.07], w: 0.006, h: 0.02, c, a: BODY },
        { p: [0.0, 0.234, q * 0.086], w: 0.012, h: 0.05, c: mix(c, tail, 0.15), a: BODY },
        { p: [-0.075, 0.24, q * 0.073], w: 0.011, h: 0.04, c: mix(c, tail, 0.35), a: BODY },
        { p: [-0.15, 0.262, q * 0.036], w: 0.003, h: 0.008, c: mix(c, tail, 0.6), a: BODY },
      ],
      6,
    );
    const L = LEG + (q > 0 ? 0 : 1),
      z = q * 0.04;
    s.rows(
      [
        [0.005, 0.17, 0.035, 0.042, c, BODY],
        [0.0, 0.125, 0.022, 0.026, c, L],
        [-0.004, 0.085, 0.008, 0.009, horn, L],
        [0.004, 0.012, 0.006, 0.006, horn, L],
      ],
      6,
      z,
    );
    for (const [x, w] of [
      [0.05, 0],
      [0.042, 0.02],
      [0.042, -0.02],
      [-0.025, 0],
    ])
      s.tube(
        [
          { p: [0.002, 0.012, z], w: 0.005, h: 0.005, c: horn, a: L },
          { p: [x, 0.004, z + w], w: 0.003, h: 0.003, c: horn, a: L },
        ],
        4,
      );
    s.tube(
      [
        { p: [0.166, 0.388, q * 0.0155], w: 0.0025, h: 0.0035, c: EYE, a: HEAD },
        { p: [0.171, 0.388, q * 0.0145], w: 0.0025, h: 0.0035, c: EYE, a: HEAD },
      ],
      4,
    );
    s.rows(
      [
        [0.176, 0.366, 0.004, 0.006, red, HEAD],
        [0.177, 0.35, 0.005, 0.007, red, HEAD],
      ],
      4,
      q * 0.006,
    );
  }
  s.rows(
    [
      [0.128, 0.402, 0.002, 0.008, red, HEAD],
      [0.15, 0.41, 0.0035, 0.013, red, HEAD],
      [0.176, 0.402, 0.002, 0.008, red, HEAD],
    ],
    4,
  );
  for (let i = 0; i < s.p.length; i++) s.p[i] *= k;
  return {
    [NECK]: [0.1 * k, 0.26 * k, 0],
    [HEAD]: [0.138 * k, 0.355 * k, 0],
    [LEG]: [0.004 * k, 0.15 * k, 0.04 * k],
    [LEG + 1]: [0.004 * k, 0.15 * k, -0.04 * k],
  };
}

/** Four legs of a goat or dog. `hoof` gives a dark cloven foot, else a paw. */
function legs(
  s: Skin,
  c: RGB,
  sock: RGB,
  z: number,
  k: number,
  hoof: boolean,
  fore: number,
  hind: number,
  high: number,
  joints: Joints,
) {
  const foot: RGB = hoof ? [0.03, 0.025, 0.02] : sock;
  for (const q of [1, -1]) {
    const F = q > 0 ? 0 : 1,
      H = F + 2,
      zz = q * z,
      w = k * 0.022;
    s.rows(
      [
        [fore + 0.0, high * 0.86, w * 1.7, w * 3.4, c, BODY],
        [fore, high * 0.7, w * 1.75, w * 2.4, c, BODY, LEG + F, 0.7],
        [fore - 0.005, high * 0.56, w * 1.25, w * 1.6, c, LEG + F],
        [fore, high * 0.42, w * 1.05, w * 1.25, mix(c, sock, 0.4), LEG + F, SHIN + F, 0.5],
        [fore + 0.004, high * 0.24, w * 0.75, w * 0.82, sock, SHIN + F],
        [fore, high * 0.1, w * 0.85, w * 0.95, sock, SHIN + F],
        [fore + 0.014, high * 0.045, w * (hoof ? 1 : 1.3), w * (hoof ? 1.2 : 1.7), foot, SHIN + F],
        [fore + 0.018, 0, w * (hoof ? 1.05 : 1.2), w * (hoof ? 1.35 : 1.6), foot, SHIN + F],
      ],
      8,
      zz,
    );
    s.rows(
      [
        [hind + 0.02, high * 0.9, w * 2, w * 4.4, c, BODY],
        [hind + 0.035, high * 0.73, w * 2, w * 4, c, BODY, LEG + H, 0.7],
        [hind + 0.045, high * 0.58, w * 1.6, w * 2.6, c, LEG + H],
        [hind - 0.02, high * 0.42, w * 1.05, w * 1.4, mix(c, sock, 0.3), LEG + H],
        [hind - 0.06, high * 0.34, w * 0.9, w * 1.1, mix(c, sock, 0.6), LEG + H, SHIN + H, 0.6],
        [hind - 0.045, high * 0.18, w * 0.75, w * 0.85, sock, SHIN + H],
        [hind - 0.04, high * 0.08, w * 0.85, w * 0.95, sock, SHIN + H],
        [hind - 0.024, high * 0.04, w * (hoof ? 1 : 1.3), w * (hoof ? 1.2 : 1.7), foot, SHIN + H],
        [hind - 0.02, 0, w * (hoof ? 1.05 : 1.2), w * (hoof ? 1.35 : 1.6), foot, SHIN + H],
      ],
      8,
      zz,
    );
    joints[LEG + F] = [fore, high * 0.76, zz];
    joints[SHIN + F] = [fore, high * 0.42, zz];
    joints[LEG + H] = [hind + 0.03, high * 0.78, zz];
    joints[SHIN + H] = [hind - 0.055, high * 0.35, zz];
  }
}
const ears = (
  s: Skin,
  x: number,
  y: number,
  z: number,
  out: V3,
  w: number,
  c: RGB,
  bone = HEAD,
) => {
  for (const q of [-1, 1])
    s.tube(
      [
        { p: [x, y, q * z], w: w * 0.5, h: 0.007, c, a: bone },
        {
          p: [x + out[0] * 0.5, y + out[1] * 0.5, q * (z + out[2] * 0.55)],
          w,
          h: 0.007,
          c,
          a: bone,
        },
        {
          p: [x + out[0], y + out[1], q * (z + out[2])],
          w: w * 0.2,
          h: 0.003,
          c: mix(c, [0, 0, 0], 0.3),
          a: bone,
        },
      ],
      6,
      1,
      [1, 0, 0],
    );
};
const eyes = (s: Skin, x: number, y: number, z: number, d: number) => {
  for (const q of [-1, 1])
    s.tube(
      [
        { p: [x - d, y, q * z], w: d * 0.6, h: d, c: EYE, a: HEAD },
        { p: [x + d, y - d * 0.3, q * (z - d * 0.4)], w: d * 0.6, h: d, c: EYE, a: HEAD },
      ],
      5,
    );
};

function goat(s: Skin, r: Rng): Joints {
  const [c, dark]: RGB[] =
      r() < 0.55
        ? [
            [0.55, 0.51, 0.43],
            [0.42, 0.37, 0.29],
          ]
        : r() < 0.5
          ? [
              [0.16, 0.09, 0.05],
              [0.05, 0.035, 0.025],
            ]
          : [
              [0.26, 0.24, 0.215],
              [0.07, 0.062, 0.055],
            ],
    horn: RGB = [0.12, 0.1, 0.08],
    j: Joints = {};
  s.rows(
    [
      [-0.4, 0.585, 0.045, 0.05, c, BODY],
      [-0.35, 0.565, 0.105, 0.115, c, BODY],
      [-0.2, 0.54, 0.148, 0.165, c, BODY],
      [-0.02, 0.515, 0.168, 0.187, c, BODY],
      [0.16, 0.53, 0.142, 0.172, c, BODY],
      [0.29, 0.56, 0.1, 0.145, c, BODY],
      [0.37, 0.615, 0.072, 0.112, c, BODY, NECK, 0.5],
      [0.445, 0.69, 0.056, 0.086, c, NECK],
      [0.505, 0.76, 0.049, 0.068, mix(c, dark, 0.4), NECK, HEAD, 0.4],
      [0.55, 0.805, 0.054, 0.06, dark, HEAD],
      [0.615, 0.795, 0.052, 0.057, dark, HEAD],
      [0.68, 0.745, 0.036, 0.042, mix(c, dark, 0.4), HEAD],
      [0.735, 0.705, 0.028, 0.029, mix(c, dark, 0.4), HEAD],
      [0.752, 0.694, 0.015, 0.015, [0.05, 0.035, 0.03], HEAD],
    ],
    12,
    0,
    0.72,
  );
  // Long hair along the flanks.
  for (const q of [-1, 1])
    s.tube(
      [
        { p: [0.24, 0.47, q * 0.09], w: 0.02, h: 0.07, c, a: BODY },
        { p: [0, 0.42, q * 0.125], w: 0.024, h: 0.1, c, a: BODY },
        { p: [-0.27, 0.46, q * 0.1], w: 0.02, h: 0.07, c, a: BODY },
      ],
      6,
      0.8,
    );
  legs(s, c, dark, 0.09, 1, true, 0.25, -0.29, 0.56, j);
  ears(s, 0.56, 0.82, 0.044, [-0.025, -0.02, 0.12], 0.029, dark);
  eyes(s, 0.625, 0.815, 0.049, 0.009);
  for (const q of [-1, 1])
    s.rows(
      [
        [0.565, 0.845, 0.013, 0.02, horn, HEAD],
        [0.55, 0.905, 0.011, 0.017, horn, HEAD],
        [0.505, 0.955, 0.008, 0.012, horn, HEAD],
        [0.44, 0.975, 0.002, 0.004, horn, HEAD],
      ],
      6,
      q * 0.024,
    );
  s.rows(
    [
      [0.685, 0.715, 0.02, 0.02, c, HEAD],
      [0.682, 0.65, 0.014, 0.018, c, HEAD],
      [0.675, 0.585, 0.002, 0.003, c, HEAD],
    ],
    6,
  );
  s.rows(
    [
      [-0.4, 0.61, 0.018, 0.024, dark, TAIL],
      [-0.45, 0.65, 0.02, 0.022, dark, TAIL],
      [-0.485, 0.655, 0.004, 0.006, dark, TAIL],
    ],
    6,
  );
  s.rows(
    [
      [-0.12, 0.38, 0.03, 0.03, [0.36, 0.23, 0.18], BODY],
      [-0.19, 0.345, 0.062, 0.058, [0.36, 0.23, 0.18], BODY],
      [-0.25, 0.38, 0.03, 0.03, [0.36, 0.23, 0.18], BODY],
    ],
    8,
  );
  return { ...j, [NECK]: [0.34, 0.59, 0], [HEAD]: [0.515, 0.78, 0], [TAIL]: [-0.39, 0.61, 0] };
}

function dog(s: Skin, r: Rng): Joints {
  // A mongrel of the size of a water dog: black, brown or brindled, often with a white breast.
  const c: RGB = (
      [
        [0.018, 0.016, 0.015],
        [0.075, 0.042, 0.022],
        [0.17, 0.105, 0.05],
        [0.03, 0.026, 0.024],
      ] as RGB[]
    )[Math.floor(r() * 4)],
    white: RGB = r() < 0.6 ? [0.5, 0.48, 0.43] : c,
    sock = r() < 0.5 ? mix(c, white, 0.8) : c,
    j: Joints = {};
  s.rows(
    [
      [-0.33, 0.455, 0.035, 0.04, c, BODY],
      [-0.29, 0.445, 0.078, 0.085, c, BODY],
      [-0.15, 0.425, 0.09, 0.098, c, BODY],
      [0.0, 0.405, 0.105, 0.118, c, BODY],
      [0.13, 0.4, 0.108, 0.132, c, BODY],
      [0.225, 0.42, 0.088, 0.122, c, BODY],
      [0.29, 0.475, 0.066, 0.088, c, BODY, NECK, 0.5],
      [0.33, 0.545, 0.055, 0.068, c, NECK],
      [0.36, 0.6, 0.054, 0.06, c, NECK, HEAD, 0.5],
      [0.4, 0.635, 0.058, 0.055, c, HEAD],
      [0.45, 0.63, 0.052, 0.048, c, HEAD],
      [0.495, 0.6, 0.034, 0.033, mix(c, white, 0.2), HEAD],
      [0.55, 0.585, 0.026, 0.026, mix(c, white, 0.3), HEAD],
      [0.572, 0.587, 0.013, 0.013, [0.01, 0.009, 0.009], HEAD],
    ],
    12,
    0,
    1,
  );
  s.rows(
    [
      [0.26, 0.4, 0.05, 0.03, white, BODY],
      [0.29, 0.44, 0.045, 0.045, white, BODY],
      [0.31, 0.5, 0.03, 0.03, white, NECK, BODY, 0.5],
    ],
    7,
  );
  legs(s, c, sock, 0.066, 1.05, false, 0.17, -0.225, 0.44, j);
  ears(s, 0.39, 0.66, 0.045, [0.015, -0.085, 0.022], 0.034, mix(c, [0, 0, 0], 0.35));
  eyes(s, 0.475, 0.645, 0.036, 0.008);
  s.rows(
    [
      [-0.32, 0.47, 0.022, 0.026, c, TAIL],
      [-0.4, 0.46, 0.022, 0.028, c, TAIL],
      [-0.48, 0.48, 0.018, 0.026, c, TAIL],
      [-0.55, 0.53, 0.004, 0.006, mix(c, white, 0.6), TAIL],
    ],
    7,
  );
  return { ...j, [NECK]: [0.26, 0.46, 0], [HEAD]: [0.365, 0.61, 0], [TAIL]: [-0.32, 0.47, 0] };
}

/** Sitting, with its tail round its feet. */
function cat(s: Skin, r: Rng): Joints {
  const c: RGB = (
      [
        [0.12, 0.09, 0.06],
        [0.02, 0.018, 0.018],
        [0.3, 0.15, 0.055],
        [0.17, 0.165, 0.155],
      ] as RGB[]
    )[Math.floor(r() * 4)],
    white: RGB = r() < 0.5 ? [0.5, 0.48, 0.44] : c;
  s.rows(
    [
      [-0.12, 0.03, 0.05, 0.03, c, BODY],
      [-0.105, 0.085, 0.078, 0.075, c, BODY],
      [-0.055, 0.145, 0.074, 0.08, c, BODY],
      [0.0, 0.2, 0.058, 0.066, c, BODY],
      [0.036, 0.25, 0.042, 0.048, c, BODY, NECK, 0.5],
      [0.055, 0.283, 0.037, 0.04, c, NECK, HEAD, 0.6],
      [0.078, 0.31, 0.044, 0.042, c, HEAD],
      [0.108, 0.31, 0.04, 0.037, c, HEAD],
      [0.133, 0.298, 0.022, 0.021, white, HEAD],
      [0.145, 0.297, 0.008, 0.008, [0.2, 0.09, 0.08], HEAD],
    ],
    10,
  );
  s.rows(
    [
      [0.028, 0.17, 0.034, 0.02, white, BODY],
      [0.052, 0.21, 0.03, 0.025, white, BODY],
      [0.06, 0.255, 0.02, 0.018, white, BODY, NECK, 0.5],
    ],
    7,
  );
  for (const q of [-1, 1]) {
    s.rows(
      [
        [0.025, 0.17, 0.022, 0.03, c, BODY],
        [0.05, 0.1, 0.017, 0.02, c, BODY],
        [0.055, 0.03, 0.014, 0.016, white, BODY],
        [0.066, 0.012, 0.016, 0.022, white, BODY],
        [0.07, 0, 0.013, 0.02, white, BODY],
      ],
      7,
      q * 0.027,
    );
    s.rows(
      [
        [-0.085, 0.09, 0.03, 0.05, c, BODY],
        [-0.03, 0.045, 0.03, 0.045, c, BODY],
        [0.02, 0.018, 0.018, 0.02, white, BODY],
        [0.045, 0.01, 0.012, 0.012, white, BODY],
      ],
      7,
      q * 0.062,
    );
    s.tube(
      [
        { p: [0.075, 0.342, q * 0.026], w: 0.019, h: 0.006, c, a: HEAD },
        { p: [0.072, 0.382, q * 0.032], w: 0.002, h: 0.002, c, a: HEAD },
      ],
      5,
      1,
      [0.4, 0, q],
    );
  }
  eyes(s, 0.13, 0.317, 0.02, 0.006);
  s.tube(
    [
      [-0.12, 0.02, 0],
      [-0.13, 0.016, 0.07],
      [-0.06, 0.014, 0.115],
      [0.03, 0.013, 0.1],
      [0.085, 0.013, 0.05],
    ].map((p, i) => ({ p: p as V3, w: 0.017 - i * 0.0012, h: 0.016, c, a: i > 2 ? TAIL : BODY })),
    6,
    1,
    [0, 1, 0],
  );
  return { [NECK]: [0.036, 0.25, 0], [HEAD]: [0.06, 0.285, 0], [TAIL]: [-0.06, 0.014, 0.115] };
}
export const SHAPES: Record<Beast, (s: Skin, r: Rng) => Joints> = { hen, goat, dog, cat };
