import * as THREE from "three";

/**
 * The shapes and colours of three birds: herring gull, street pigeon and house sparrow, built from measurements in metres. All three have the same
 * vertices in the same order, so one mesh can show any of them. Each is made twice, standing with wings folded and flying with wings spread.
 */
interface Kind {
  /** From rump to tip of the bill: how far forward in flight; how far forward and how high when standing; half height and half width there. */
  rings: [fly: number, x: number, y: number, high: number, wide: number][];
  /** Where the wing joins, half the span beyond it, and at ten places along it the front edge and the depth. */
  shoulder: [x: number, y: number, z: number];
  span: number;
  lead: number[];
  chord: number[];
  /** Length of the tail, its half width closed and spread, and how far the folded wing tips pass the rump. */
  tail: [long: number, shut: number, open: number];
  past: number;
  /** Hip when standing, how far apart the feet are, thickness of the leg, length of the toes. */
  hip: [x: number, y: number];
  apart: number;
  leg: number;
  toe: number;
  webbed: boolean;
}
export const KINDS: Kind[] = [
  {
    rings: [
      [-0.225, -0.21, 0.134, 0.003, 0.006],
      [-0.15, -0.137, 0.151, 0.038, 0.042],
      [-0.08, -0.07, 0.165, 0.058, 0.062],
      [0, 0.002, 0.182, 0.07, 0.071],
      [0.07, 0.062, 0.205, 0.066, 0.064],
      [0.12, 0.098, 0.238, 0.05, 0.048],
      [0.16, 0.112, 0.273, 0.038, 0.036],
      [0.195, 0.122, 0.301, 0.036, 0.032],
      [0.225, 0.144, 0.315, 0.033, 0.028],
      [0.25, 0.168, 0.314, 0.021, 0.018],
      [0.258, 0.176, 0.312, 0.012, 0.009],
      [0.285, 0.203, 0.306, 0.0095, 0.006],
      [0.302, 0.219, 0.297, 0.002, 0.002],
    ],
    shoulder: [0.075, 0.03, 0.042],
    span: 0.62,
    lead: [0, 0.022, 0.048, 0.06, 0.052, 0.032, -0.002, -0.05, -0.095, -0.145],
    chord: [0.15, 0.165, 0.17, 0.16, 0.14, 0.122, 0.1, 0.075, 0.048, 0.01],
    tail: [0.19, 0.036, 0.1],
    past: 0.165,
    hip: [0, 0.122],
    apart: 0.032,
    leg: 0.0052,
    toe: 0.056,
    webbed: true,
  },
  {
    rings: [
      [-0.115, -0.1, 0.055, 0.002, 0.005],
      [-0.07, -0.06, 0.073, 0.026, 0.03],
      [-0.03, -0.027, 0.088, 0.042, 0.044],
      [0.01, 0.008, 0.106, 0.05, 0.049],
      [0.05, 0.038, 0.128, 0.046, 0.043],
      [0.08, 0.052, 0.154, 0.033, 0.03],
      [0.1, 0.057, 0.175, 0.023, 0.02],
      [0.118, 0.063, 0.191, 0.0215, 0.0185],
      [0.134, 0.075, 0.199, 0.0195, 0.0165],
      [0.147, 0.087, 0.1975, 0.011, 0.009],
      [0.151, 0.091, 0.196, 0.006, 0.005],
      [0.163, 0.102, 0.192, 0.0045, 0.0035],
      [0.17, 0.108, 0.188, 0.0012, 0.001],
    ],
    shoulder: [0.048, 0.02, 0.034],
    span: 0.285,
    lead: [0, 0.014, 0.028, 0.03, 0.022, 0.006, -0.016, -0.044, -0.066, -0.092],
    chord: [0.095, 0.112, 0.118, 0.112, 0.1, 0.088, 0.072, 0.052, 0.032, 0.006],
    tail: [0.145, 0.03, 0.078],
    past: 0.085,
    hip: [0, 0.06],
    apart: 0.02,
    leg: 0.003,
    toe: 0.03,
    webbed: false,
  },
  {
    rings: [
      [-0.052, -0.046, 0.021, 0.001, 0.002],
      [-0.032, -0.028, 0.031, 0.014, 0.015],
      [-0.012, -0.01, 0.04, 0.021, 0.022],
      [0.008, 0.008, 0.05, 0.0238, 0.0235],
      [0.026, 0.022, 0.061, 0.022, 0.021],
      [0.038, 0.029, 0.071, 0.0182, 0.0172],
      [0.046, 0.033, 0.079, 0.0166, 0.0156],
      [0.054, 0.038, 0.0865, 0.0166, 0.0152],
      [0.063, 0.0465, 0.09, 0.0146, 0.013],
      [0.07, 0.0535, 0.0885, 0.0086, 0.0076],
      [0.0725, 0.056, 0.0878, 0.0052, 0.0046],
      [0.078, 0.0615, 0.0862, 0.0034, 0.003],
      [0.083, 0.0665, 0.0843, 0.0006, 0.0006],
    ],
    shoulder: [0.024, 0.009, 0.0165],
    span: 0.105,
    lead: [0, 0.005, 0.009, 0.01, 0.008, 0.004, -0.003, -0.012, -0.02, -0.029],
    chord: [0.04, 0.05, 0.053, 0.052, 0.048, 0.044, 0.038, 0.03, 0.02, 0.006],
    tail: [0.066, 0.0105, 0.024],
    past: 0.019,
    hip: [0, 0.03],
    apart: 0.0095,
    leg: 0.0012,
    toe: 0.015,
    webbed: false,
  },
];

/** Parts, so the shader can move them. */
const TRUNK = 0,
  NECK = 1,
  LEFT = 2,
  RIGHT = 3,
  FOLDED = 4,
  LEG = 5,
  OTHER = 6;
const ROUND = 10,
  OUT = [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.74, 0.85, 0.93, 1],
  DEEP = [0, 0.18, 0.5, 0.8, 1];
type P = [number, number, number];
interface Shape {
  stand: P[];
  fly: P[];
  part: number[];
  weight: number[];
  uv: [number, number][];
  index: number[];
}

function shape(k: Kind): Shape {
  const s: Shape = { stand: [], fly: [], part: [], weight: [], uv: [], index: [] };
  const put = (a: P, b: P, part: number, weight: number, u: number, v: number) => {
    s.stand.push(a);
    s.fly.push(b);
    s.part.push(part);
    s.weight.push(weight);
    s.uv.push([u, v]);
    return s.part.length - 1;
  };
  const grid = (n: number, m: number, at: number, flip: boolean) => {
    for (let i = 0; i + 1 < n; i++)
      for (let j = 0; j + 1 < m; j++) {
        const a = at + i * m + j,
          b = a + 1,
          c = a + m,
          d = c + 1;
        s.index.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
      }
  };
  const R = k.rings,
    lean = R.map((_, i) => {
      const a = R[Math.max(0, i - 1)],
        b = R[Math.min(R.length - 1, i + 1)];
      return Math.atan2(b[2] - a[2], b[1] - a[1]);
    });
  // The body, from rump to bill, with the seam along the belly.
  let at = 0;
  R.forEach(([fx, x, y, high, wide], i) => {
    for (let j = 0; j <= ROUND; j++) {
      const a = (j / ROUND) * 2 * Math.PI - Math.PI / 2,
        up = Math.sin(a) * high,
        side = Math.cos(a) * wide,
        t = lean[i];
      put(
        [x - Math.sin(t) * up, y + Math.cos(t) * up, side],
        [fx, up, side],
        i > 4 ? NECK : TRUNK,
        i > 4 ? Math.min(1, (i - 4) / 3) : 0,
        i / (R.length - 1),
        0.375 * (1 - Math.abs((j / ROUND) * 2 - 1)),
      );
    }
  });
  grid(R.length, ROUND + 1, at, false);
  // Spread wings. Standing, they are drawn in to the shoulder.
  for (const side of [-1, 1]) {
    at = s.part.length;
    OUT.forEach((o, i) =>
      DEEP.forEach((d) => {
        const c = k.chord[i];
        put(
          [R[4][1], R[4][2], side * R[4][4] * 0.5],
          [
            k.shoulder[0] + k.lead[i] - c * d,
            k.shoulder[1] + 0.32 * c * d * (1 - d) * (1 - 0.6 * o) + 0.015 * c,
            side * (k.shoulder[2] + k.span * o),
          ],
          side < 0 ? LEFT : RIGHT,
          o,
          0.01 + 0.48 * o,
          0.39 + 0.23 * d,
        );
      }),
    );
    grid(OUT.length, DEEP.length, at, side > 0);
  }
  // Folded wings lie along the flanks, their tips over the tail.
  const back: [number, number] = [Math.cos(lean[0] * 0.55), Math.sin(lean[0] * 0.55)],
    line = (t: number): [x: number, y: number, a: number, wide: number, high: number] => {
      if (t > 0) {
        const i = Math.min(3, Math.floor(t)),
          f = t - i,
          a = R[i],
          b = R[i + 1],
          m = (n: number) => a[n] + (b[n] - a[n]) * f;
        return [m(1), m(2), lean[i] + (lean[i + 1] - lean[i]) * f, m(4), m(3)];
      }
      return [
        R[0][1] + back[0] * t * k.past,
        R[0][2] + back[1] * t * k.past,
        lean[0] * 0.55,
        R[1][4] * 0.55,
        R[1][3] * 0.5,
      ];
    };
  const LIE = [4.15, 3.6, 2.8, 2, 1.1, 0, -0.5, -1],
    TALL = [0.2, 0.62, 0.78, 0.8, 0.95, 1.35, 0.8, 0.12],
    BULGE = [0.86, 1.06, 1.08, 1.08, 1.06, 1.05, 0.6, 0.2];
  for (const side of [-1, 1]) {
    at = s.part.length;
    LIE.forEach((t, i) => {
      const [x, y, a, wide, high] = line(t);
      for (let j = 0; j < 4; j++) {
        const q = (j / 3) * 2 - 1,
          up = high * (0.24 + (t < 0.5 ? 0.35 : 0)) + high * TALL[i] * q,
          out =
            wide * BULGE[i] * (1 - 0.42 * Math.max(0, q) ** 2 - 0.1 * Math.min(0, q) ** 2) +
            k.leg * 0.5;
        put(
          [x - Math.sin(a) * up, y + Math.cos(a) * up, side * out],
          [R[2][0], 0, 0],
          FOLDED,
          0,
          0.01 + (0.57 * i) / (LIE.length - 1),
          0.86 - (0.21 * j) / 3,
        );
      }
    });
    grid(LIE.length, 4, at, side > 0);
  }
  at = s.part.length;
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 5; j++) {
      const q = j / 2 - 1,
        L = k.tail[0] * i * (1 - 0.08 * q * q),
        a = lean[0] * 0.55;
      put(
        [
          R[1][1] - Math.cos(a) * L,
          R[1][2] - Math.sin(a) * L + R[1][3] * 0.25,
          q * (i ? k.tail[1] : R[1][4] * 0.6),
        ],
        [R[1][0] - L, R[1][3] * 0.2, q * (i ? k.tail[2] : R[1][4] * 0.6)],
        TRUNK,
        0,
        0.64 + 0.35 * i,
        0.65 + (0.2 * j) / 4,
      );
    }
  grid(2, 5, at, false);
  // Legs: three-sided, bent at the heel. Each foot is four faces: four thin toes, or two webs and a hind toe. In flight all are drawn up into the feathers.
  for (const side of [-1, 1]) {
    at = s.part.length;
    const hidden: P = [R[2][0], -R[2][3] * 0.5, 0],
      [hx, hy] = k.hip,
      z = side * k.apart,
      part = side < 0 ? LEG : OTHER;
    for (const [x, y, w] of [
      [hx + 0.02 * hy, hy, 2.2],
      [hx - 0.13 * hy, hy * 0.55, 1.15],
      [hx, k.leg, 0.9],
    ])
      for (let j = 0; j < 3; j++) {
        const a = (j / 3) * 2 * Math.PI;
        put(
          [x + Math.cos(a) * k.leg * w, y, z + Math.sin(a) * k.leg * w],
          hidden,
          part,
          1 - y / hy,
          0.25,
          0.95,
        );
      }
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 3; j++) {
        const a = at + i * 3 + j,
          b = at + i * 3 + ((j + 1) % 3);
        s.index.push(a, b, a + 3, b, b + 3, a + 3);
      }
    const ankle: P = [hx, k.leg * 1.3, z],
      tips = [
        [0.74, -0.6],
        [1, 0],
        [0.74, 0.6],
        [-0.48, 0.05],
      ].map(([x, q]): P => [hx + k.toe * x, k.leg * 0.35, z + k.toe * q]);
    const thin = (tip: P): P[] => {
      const L = Math.hypot(tip[0] - hx, tip[2] - z),
        x = ((tip[2] - z) / L) * k.leg * 0.9,
        q = ((tip[0] - hx) / L) * k.leg * 0.9;
      return [[hx - x, k.leg * 1.3, z + q], tip, [hx + x, k.leg * 1.3, z - q]];
    };
    for (const face of k.webbed
      ? [[ankle, tips[1], tips[0]], [ankle, tips[2], tips[1]], thin(tips[1]), thin(tips[3])]
      : tips.map(thin))
      s.index.push(...face.map((p) => put(p, hidden, part, 1, 0.75, 0.95)));
  }
  return s;
}

type RGB = [number, number, number];
/** One plumage. Each function is given places from 0 to 1 and gives an sRGB colour: body from rump to bill and belly to back; wing from shoulder to tip and front to back edge. */
interface Look {
  kind: number;
  size: number;
  body: (u: number, v: number) => RGB;
  upper: (s: number, c: number) => RGB;
  under: (s: number, c: number) => RGB;
  folded: (u: number, v: number) => RGB;
  tail: (u: number, v: number) => RGB;
  leg: RGB;
}
const hash = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const mix = (a: RGB, b: RGB, k: number): RGB => {
  const t = Math.min(1, Math.max(0, k));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};
const step = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const spot = (u: number, v: number, x: number, y: number, rx: number, ry: number) =>
  1 - step(0.7, 1.15, Math.hypot((u - x) / rx, (v - y) / ry));
/** Feathers as lines across: darker at each edge. */
const vanes = (x: number, n: number, deep = 0.14) =>
  1 - deep * step(0.6, 1, Math.abs(((x * n) % 1) - 0.5) * 2);
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
/** Dark feather centres in offset rows. */
const chequer = (x: number, y: number) => {
  const row = Math.floor(y),
    a = ((x + (row % 2) * 0.5) % 1) - 0.5,
    b = y - row - 0.5;
  return 0.75 * step(0.42, 0.26, Math.abs(a) + Math.abs(b) * 0.7);
};
const WHITE: RGB = [0.9, 0.9, 0.88],
  BLACK: RGB = [0.13, 0.13, 0.14];

const gull = (mantle: RGB, leg: RGB, size: number): Look => ({
  kind: 0,
  size,
  leg,
  body: (u, v) => {
    let c = mix(WHITE, mantle, step(0.6, 0.7, v) * step(0.06, 0.12, u) * step(0.43, 0.38, u));
    c = mix(c, [0.88, 0.72, 0.22], step(0.775, 0.79, u));
    c = mix(c, [0.78, 0.2, 0.1], spot(u, v, 0.93, 0.2, 0.025, 0.2));
    c = mix(c, [0.86, 0.78, 0.4], spot(u, v, 0.675, 0.62, 0.02, 0.085));
    return mix(c, BLACK, spot(u, v, 0.675, 0.62, 0.011, 0.05));
  },
  upper: (s, c) => {
    let k = shade(mantle, vanes(s, 22, 0.1) * (0.96 + 0.08 * hash(Math.floor(s * 22), 1)));
    k = mix(k, BLACK, step(0.76 - 0.14 * c, 0.84 - 0.14 * c, s));
    k = mix(k, WHITE, spot(s, c, 0.955, 0.45, 0.02, 0.35));
    return mix(k, WHITE, step(0.86, 0.93, c) * step(0.8, 0.7, s));
  },
  under: (s, c) =>
    mix(mix(WHITE, [0.74, 0.76, 0.78], step(0.4, 0.8, c)), [0.25, 0.25, 0.26], step(0.84, 0.92, s)),
  folded: (u, v) => {
    let k = shade(mantle, vanes(v + u * 0.25, 7, 0.1));
    k = mix(k, WHITE, step(0.62, 0.66, u) * step(0.74, 0.7, u) * step(0.85, 0.5, v));
    k = mix(k, BLACK, step(0.72, 0.76, u));
    return mix(
      k,
      WHITE,
      Math.max(spot(u, v, 0.84, 0.5, 0.018, 0.4), spot(u, v, 0.93, 0.5, 0.018, 0.4)),
    );
  },
  tail: () => WHITE,
});
const young: Look = {
  ...gull([0.5, 0.45, 0.39], [0.62, 0.5, 0.46], 0.98),
  body: (u, v) => {
    const n = hash(Math.floor(u * 40), Math.floor(v * 14));
    let c = mix([0.72, 0.67, 0.6], [0.42, 0.36, 0.3], 0.25 + 0.5 * n + 0.2 * v);
    c = mix(c, [0.17, 0.15, 0.14], step(0.775, 0.79, u) * (0.75 + 0.25 * u));
    return mix(c, [0.08, 0.07, 0.06], spot(u, v, 0.675, 0.62, 0.015, 0.07));
  },
  upper: (s, c) => {
    const n = hash(Math.floor(s * 26), Math.floor(c * 9));
    return mix(
      mix([0.62, 0.56, 0.48], [0.36, 0.3, 0.25], n),
      [0.2, 0.17, 0.15],
      Math.max(step(0.7, 0.82, s), step(0.72, 0.8, c) * step(0.5, 0.4, s)),
    );
  },
  folded: (u, v) =>
    mix(
      mix([0.66, 0.6, 0.52], [0.36, 0.3, 0.25], hash(Math.floor(u * 22), Math.floor(v * 7))),
      [0.18, 0.15, 0.13],
      step(0.7, 0.76, u),
    ),
  under: (s) => mix([0.6, 0.54, 0.47], [0.4, 0.35, 0.31], s),
  tail: (u) => mix([0.7, 0.65, 0.58], [0.2, 0.17, 0.15], step(0.4, 0.6, u)),
};
const pigeon = (barred: boolean): Look => {
  const slate: RGB = [0.44, 0.48, 0.54],
    pale: RGB = barred ? [0.64, 0.67, 0.71] : [0.42, 0.45, 0.5],
    dark: RGB = [0.17, 0.17, 0.19];
  return {
    kind: 1,
    size: barred ? 1 : 0.97,
    leg: [0.57, 0.33, 0.31],
    body: (u, v) => {
      let c = mix(slate, [0.3, 0.33, 0.39], step(0.4, 0.56, u));
      c = mix(
        c,
        mix(
          [0.24, 0.38, 0.35],
          [0.4, 0.3, 0.41],
          step(0.35, 0.65, v + 0.25 * hash(Math.floor(u * 60), Math.floor(v * 20))),
        ),
        0.75 * step(0.34, 0.4, u) * step(0.56, 0.5, u),
      );
      c = mix(c, WHITE, step(0.62, 0.72, v) * step(0.17, 0.08, u));
      c = mix(c, [0.2, 0.19, 0.19], step(0.76, 0.78, u));
      c = mix(c, [0.82, 0.8, 0.77], spot(u, v, 0.8, 0.8, 0.03, 0.3));
      c = mix(c, [0.85, 0.42, 0.16], spot(u, v, 0.672, 0.62, 0.021, 0.09));
      return mix(c, [0.05, 0.05, 0.05], spot(u, v, 0.672, 0.62, 0.011, 0.05));
    },
    upper: (s, c) => {
      let k = shade(pale, vanes(s, 20));
      if (!barred) k = mix(k, dark, chequer(s * 15, c * 7));
      const bar =
        Math.max(
          step(0.5, 0.54, c) * step(0.66, 0.62, c),
          step(0.77, 0.81, c) * step(0.95, 0.9, c),
        ) * step(0.52, 0.42, s);
      return mix(mix(k, dark, bar), [0.33, 0.35, 0.39], step(0.5, 0.95, s) * 0.85);
    },
    under: (s, c) => mix([0.8, 0.82, 0.85], [0.5, 0.52, 0.56], step(0.6, 1, Math.max(s, c))),
    folded: (u, v) => {
      let k = shade(pale, vanes(v + u * 0.3, 8));
      if (!barred) k = mix(k, dark, chequer(u * 13, v * 5));
      const x = u + 0.12 * v,
        bar = Math.max(
          step(0.46, 0.48, x) * step(0.55, 0.53, x),
          step(0.62, 0.64, x) * step(0.72, 0.7, x),
        );
      return mix(mix(k, dark, bar), [0.24, 0.25, 0.28], step(0.76, 0.82, u));
    },
    tail: (u) => mix([0.46, 0.5, 0.56], dark, step(0.68, 0.76, u)),
  };
};
const sparrow = (cock: boolean): Look => {
  const back: RGB = cock ? [0.47, 0.35, 0.25] : [0.45, 0.37, 0.28],
    belly: RGB = cock ? [0.64, 0.62, 0.58] : [0.57, 0.52, 0.45],
    streak: RGB = [0.18, 0.14, 0.11];
  return {
    kind: 2,
    size: cock ? 1 : 0.96,
    leg: [0.62, 0.47, 0.4],
    body: (u, v) => {
      let c = mix(
        belly,
        mix(
          back,
          streak,
          0.8 * step(0.3, 0.5, Math.abs(((v * 14) % 1) - 0.5) * 2) * step(0.2, 0.3, u),
        ),
        step(0.55, 0.66, v),
      );
      c = mix(c, [0.55, 0.5, 0.44], step(0.6, 0.7, v) * step(0.2, 0.1, u));
      if (cock) {
        c = mix(c, [0.43, 0.28, 0.18], step(0.46, 0.54, v) * step(0.44, 0.52, u));
        c = mix(c, [0.75, 0.74, 0.71], step(0.52, 0.56, u) * step(0.6, 0.52, v));
        c = mix(c, [0.45, 0.45, 0.45], step(0.74, 0.8, v) * step(0.5, 0.56, u));
        c = mix(c, [0.09, 0.08, 0.08], step(0.4, 0.3, v) * step(0.33, 0.42, u));
      } else {
        c = mix(c, [0.41, 0.34, 0.27], step(0.6, 0.7, v) * step(0.42, 0.5, u));
        c = mix(c, [0.67, 0.59, 0.46], spot(u, v, 0.63, 0.74, 0.08, 0.045));
      }
      c = mix(c, cock ? [0.13, 0.12, 0.12] : [0.5, 0.42, 0.33], step(0.76, 0.785, u));
      return mix(c, [0.04, 0.03, 0.03], spot(u, v, 0.675, 0.62, 0.02, 0.08));
    },
    upper: (s, c) => {
      const k = mix(back, streak, 0.75 * (1 - vanes(s, 16, 1)) + 0.25 * c);
      return mix(
        mix(k, [0.86, 0.82, 0.74], step(0.28, 0.32, c) * step(0.4, 0.36, c) * step(0.5, 0.4, s)),
        [0.33, 0.27, 0.22],
        step(0.45, 0.9, s) * 0.6,
      );
    },
    under: () => [0.66, 0.62, 0.56],
    folded: (u, v) => {
      const k = mix(back, streak, 0.75 * (1 - vanes(v + u * 0.4, 5, 1)));
      return mix(
        mix(
          k,
          cock ? [0.82, 0.78, 0.71] : [0.68, 0.61, 0.5],
          step(0.285, 0.305, u) * step(0.345, 0.325, u),
        ),
        [0.34, 0.27, 0.21],
        step(0.62, 0.8, u) * 0.7,
      );
    },
    tail: (_, v) => mix([0.38, 0.31, 0.25], streak, 1 - vanes(v, 5, 1)),
  };
};
/** Herring gull, its brown young, great black-backed gull, two pigeons, cock and hen sparrow. */
export const LOOKS: Look[] = [
  gull([0.67, 0.7, 0.73], [0.8, 0.6, 0.57], 1),
  young,
  gull([0.21, 0.21, 0.23], [0.82, 0.66, 0.62], 1.17),
  pigeon(true),
  pigeon(false),
  sparrow(true),
  sparrow(false),
];

const TILE = 128;
function paint(): THREE.DataTexture {
  const px = new Uint8Array(TILE * TILE * LOOKS.length * 4),
    within = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  LOOKS.forEach((l, n) => {
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const u = (x + 0.5) / TILE,
          v = (y + 0.5) / TILE;
        const c =
          v < 0.385
            ? l.body(u, within(v, 0, 0.375))
            : v < 0.63
              ? u < 0.5
                ? l.upper(within(u, 0.01, 0.49), within(v, 0.39, 0.62))
                : l.under(within(u, 0.51, 0.99), within(v, 0.39, 0.62))
              : v < 0.88
                ? u < 0.61
                  ? l.folded(within(u, 0.01, 0.58), within(v, 0.65, 0.86))
                  : l.tail(within(u, 0.64, 0.99), within(v, 0.65, 0.85))
                : shade(l.leg, u < 0.5 ? 1 : 0.72);
        const k = 0.95 + 0.08 * hash(x, y + n * 200);
        px.set(
          [c[0] * k * 255, c[1] * k * 255, c[2] * k * 255, 255],
          ((n * TILE + y) * TILE + x) * 4,
        );
      }
  });
  const t = new THREE.DataTexture(px, TILE, TILE * LOOKS.length);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** The mesh with one place in the picture per vertex, a table of where each vertex is and faces for each bird, and the painted feathers. */
export function plumage() {
  const shapes = KINDS.map(shape),
    n = shapes[0].part.length,
    table = new Float32Array(n * 12 * 4),
    g = new THREE.InstancedBufferGeometry();
  shapes.forEach((s, k) =>
    [s.stand, s.fly].forEach((pose, q) => {
      const b = new THREE.BufferGeometry();
      b.setAttribute("position", new THREE.Float32BufferAttribute(pose.flat(), 3));
      b.setIndex(s.index);
      b.computeVertexNormals();
      const nor = b.attributes.normal;
      b.dispose();
      for (let i = 0; i < n; i++) {
        table.set([...pose[i], s.part[i]], ((k * 4 + q * 2) * n + i) * 4);
        table.set(
          [nor.getX(i), nor.getY(i), nor.getZ(i), s.weight[i]],
          ((k * 4 + q * 2 + 1) * n + i) * 4,
        );
      }
    }),
  );
  // The seam along the belly is two rows of vertices; give both the same normal.
  for (let row = 1; row < 12; row += 2)
    for (let i = 0; i < KINDS[0].rings.length; i++) {
      const a = (row * n + i * (ROUND + 1)) * 4,
        b = a + ROUND * 4,
        m = new THREE.Vector3(
          table[a] + table[b],
          table[a + 1] + table[b + 1],
          table[a + 2] + table[b + 2],
        ).normalize();
      for (const c of [a, b]) table.set(m.toArray(), c);
    }
  const tex = new THREE.DataTexture(table, n, 12, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(shapes[0].uv.flat(), 2));
  g.setIndex(shapes[0].index);
  return { geometry: g, shape: tex, paint: paint() };
}
