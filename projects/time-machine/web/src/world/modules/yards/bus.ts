import type { Rng, V3 } from "../../buildings/mesher";
import { at, PLAIN, type Pen, type Pose, type RGB } from "./mesh";

const GLASS: RGB = [0.013, 0.015, 0.016],
  RUBBER: RGB = [0.018, 0.018, 0.019],
  DARK: RGB = [0.01, 0.01, 0.011];

/** A cross-section at x: points on the right side from the bottom to the middle of the roof, then the same on the left. */
const mirrored = (P: Pose, x: number, half: [number, number][]) => [
  ...half.map(([z, y]): V3 => at(P, x, y, z)),
  ...half
    .slice(0, -1)
    .reverse()
    .map(([z, y]): V3 => at(P, x, y, -z)),
];

/** A bus on a lorry's chassis with its engine in front, as school buses and outport buses were in the 1950s and 1960s. */
export function bus(pen: Pen, P: Pose, r: Rng, paint: RGB, trim: RGB) {
  const L = 3.55,
    W = 1.17,
    axle = L + 0.72,
    R = 0.45,
    arch = R + 0.07,
    rust = 0.05 + r() * 0.1,
    body = () => pen.ink(paint, PLAIN, rust, 0.42, 0);
  pen.foot = -1e9;
  const section = (x: number, k = 1, drop = 0) =>
    mirrored(P, x, [
      [W * k, 0.62],
      [W * k, 1.5],
      [W * 0.985 * k, 2.35 - drop * 0.4],
      [W * 0.88 * k, 2.6 - drop],
      [W * 0.6 * k, 2.72 - drop],
      [0, 2.75 - drop],
    ]);
  const shell = [
    section(L, 0.95, 0.26),
    section(L - 0.13, 0.985, 0.07),
    section(L - 0.4),
    section(0.4 - L),
    section(0.13 - L, 0.985, 0.07),
    section(-L, 0.95, 0.26),
  ];
  body().skin(shell, 0.6);
  pen.face([...shell[0]].reverse(), P.y);
  pen.face(shell[5], P.y);
  // Wings and bonnet in one, the wheels cut out of it.
  const front = [
    L + 1.42,
    L + 1.37,
    ...[1.002, 1, 0.7, 0, -0.7, -1, -1.002].map((k) => axle + k * arch),
    L - 0.02,
  ].map((x) => {
    const end = Math.max(0, (x - L - 1.2) / 0.22),
      w = W * (0.96 - 0.05 * end),
      hood = 1.42 - ((x - L) / 1.42) * 0.13 - 0.07 * end,
      d = Math.abs(x - axle),
      low = Math.max(0.58, d < arch * 1.0001 ? R + Math.sqrt(Math.max(0, arch * arch - d * d)) : 0);
    return mirrored(P, x, [
      [w, low],
      [w, Math.max(low + 0.01, 0.98)],
      [w * 0.95, 1.05],
      [0.82, 1.08],
      [0.8, hood - 0.12],
      [0.62, hood],
      [0, hood + 0.03],
    ]);
  });
  body().skin(front, 0.75);
  pen.face([...front[0]].reverse(), P.y);
  pen.ink(DARK, PLAIN, 0, 0.95).box(P, 0.3 - L, L + 1.25, 0.42, 0.75, -W * 0.7, W * 0.7, "x");
  // Windows: a row on each side, the windscreen in two panes, the back.
  const glass = () => pen.ink(GLASS, PLAIN, 0, 0.06),
    pane = (c: V3[], out: boolean, g: V3) => glass().face(out ? c : [c[1], c[0], c[3], c[2]], g);
  for (const s of [-1, 1])
    for (let i = 0; i < 7; i++) {
      const a = L - 0.42 - i * 0.93,
        b = a - 0.82,
        z = s * (W + 0.006);
      pane(
        [
          at(P, b, 1.62, z),
          at(P, a, 1.62, z),
          at(P, a, 2.24, z * 0.992),
          at(P, b, 2.24, z * 0.992),
        ],
        s > 0,
        P.x,
      );
    }
  for (const q of [-1, 1])
    for (const [a, b] of [
      [0.03, W * 0.86],
      [-W * 0.86, -0.03],
    ]) {
      const x = q * (L + 0.008),
        y0 = q > 0 ? 1.48 : 1.58;
      pane([at(P, x, y0, b), at(P, x, y0, a), at(P, x, 2.16, a), at(P, x, 2.16, b)], q > 0, P.z);
    }
  pen.ink(trim, PLAIN, rust, 0.45);
  for (const s of [-1, 1])
    for (const y of [0.92, 1.4])
      pen.box(
        P,
        0.05 - L,
        L - 0.05,
        y,
        y + 0.05,
        s * W - 0.004,
        s * W + 0.018,
        "x",
        s > 0 ? "z0" : "z1",
      );
  for (const x of [axle, 1.7 - L])
    for (const z of [-1, 1]) wheel(pen, P, x, R, z * W * 0.92, z, 0.24);
  pen
    .ink([0.32, 0.32, 0.32], PLAIN, 0.3, 0.4, 0.7)
    .box(P, L + 1.48, L + 1.54, 0.48, 0.7, -W * 0.95, W * 0.95, "z");
  pen.box(P, -L - 0.1, -L - 0.04, 0.48, 0.7, -W * 0.95, W * 0.95, "z");
  pen.detail(() => {
    const X = L + 1.424;
    pen.ink(DARK, PLAIN, 0, 0.8).box(P, X, X + 0.008, 0.72, 1.06, -0.62, 0.62, "z", "x0");
    for (let i = 0; i < 4; i++)
      pen
        .ink([0.4, 0.4, 0.4], PLAIN, 0.2, 0.3, 0.8)
        .box(P, X + 0.008, X + 0.02, 0.76 + i * 0.08, 0.785 + i * 0.08, -0.62, 0.62, "z", "x0");
    for (const s of [-1, 1]) {
      const Q: Pose = { o: at(P, X, 0.89, s * W * 0.7), x: P.z, y: P.x, z: P.y };
      pen.ink([0.42, 0.42, 0.42], PLAIN, 0.1, 0.3, 0.8).turn(
        Q,
        [
          [0.12, -0.03],
          [0.12, 0.016],
          [0.1, 0.02],
        ],
        10,
      );
      pen.ink([0.42, 0.43, 0.42], PLAIN, 0, 0.12, 0.3).disc(Q, 0.1, 0.018, 10);
      pen
        .ink([0.22, 0.012, 0.01], PLAIN, 0, 0.3)
        .box(P, -L - 0.02, -L, 1.2, 1.32, s * W * 0.8 - 0.06, s * W * 0.8 + 0.06, "z", "x1");
    }
    pen
      .ink([0.6, 0.6, 0.56], PLAIN, 0, 0.5)
      .box(P, L + 0.004, L + 0.012, 2.22, 2.36, -0.55, 0.55, "z", "x0");
  });
}

/** `side` is 1 on the right, -1 on the left: the way its cap looks. */
function wheel(pen: Pen, P: Pose, x: number, R: number, z: number, side: number, wide: number) {
  const Q: Pose = {
      o: at(P, x, R, z),
      x: P.x,
      y: [P.z[0] * side, P.z[1] * side, P.z[2] * side],
      z: [P.y[0] * -side, P.y[1] * -side, P.y[2] * -side],
    },
    n = 14;
  pen.ink(RUBBER, PLAIN, 0, 0.85).turn(
    Q,
    [
      [R, -wide],
      [R, -wide * 0.14],
      [R * 0.93, 0],
    ],
    n,
  );
  pen.turn(
    Q,
    [
      [R * 0.93, 0],
      [R * 0.66, 0.004],
    ],
    n,
  );
  pen.ink([0.16, 0.16, 0.165], PLAIN, 0.1, 0.5, 0.2).turn(
    Q,
    [
      [R * 0.66, 0.003],
      [R * 0.36, -0.012],
    ],
    n,
  );
  pen.turn(
    Q,
    [
      [R * 0.36, -0.012],
      [R * 0.29, 0.014],
      [0.004, 0.028],
    ],
    n,
  );
}
