import { add, cross, mul, sub, type Rng, type V3 } from "../../buildings/mesher";
import {
  at,
  between,
  CINDER,
  CONCRETE,
  PLAIN,
  stand,
  WOOD,
  type Pen,
  type Pose,
  type RGB,
} from "./mesh";

/** How each thing in a yard is made. Sizes are real ones, in metres. */
export const IRON: RGB = [0.045, 0.042, 0.04],
  ZINC: RGB = [0.25, 0.255, 0.262],
  GREY: RGB = [0.225, 0.208, 0.178],
  DARK: RGB = [0.1, 0.09, 0.075],
  PALE: RGB = [0.4, 0.31, 0.2],
  ROPE: RGB = [0.27, 0.215, 0.14];
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const up: V3 = [0, 1, 0];

/** A cask of about 30 gallons. What is in it: water, slops, ashes, or nothing with the head on. */
export function barrel(
  pen: Pen,
  P: Pose,
  r: Rng,
  full: "water" | "slops" | "ashes" | "none",
  h = 0.84,
  mid = 0.285,
) {
  const end = mid * 0.84,
    n = 12,
    R = (y: number) => end + (mid - end) * (1 - ((2 * y) / h - 1) ** 2),
    line = [0, 0.27, 0.73, 1].map((t): [number, number] => [R(t * h), t * h]),
    wood = shade(r() < 0.4 ? DARK : GREY, 0.8 + r() * 0.4);
  pen.foot = P.o[1];
  pen
    .ink(wood)
    .shift(r() * 2, r() * 2)
    .turn(P, line, n, true);
  const lip = full === "none" ? h - 0.03 : h * 0.6;
  pen.detail(() => {
    pen.ink(shade(wood, 0.8)).turn(
      P,
      [
        [end, h],
        [end - 0.022, h],
      ],
      n,
    );
    pen.ink(shade(wood, 0.5)).turn(
      P,
      [
        [end - 0.022, h],
        [R(lip) - 0.03, lip],
      ],
      n,
      true,
      true,
    );
  });
  if (full === "none") pen.ink(shade(wood, 0.9)).disc(P, end - 0.02, lip, n);
  else if (full === "ashes")
    pen.ink([1, 1, 1], CINDER).turn(
      P,
      [
        [R(lip) - 0.03, h * 0.78],
        [0.02, h * 0.9],
      ],
      n,
    );
  else
    pen
      .ink(full === "water" ? [0.012, 0.014, 0.012] : [0.03, 0.026, 0.02], PLAIN, 0, 0.06)
      .disc(P, R(lip) - 0.03, h * (0.72 + r() * 0.12), n);
  // Iron hoops, or split withies on a fish cask.
  const hoop = r() < 0.55;
  pen.detail(() => {
    for (const t of hoop ? [0.05, 0.3, 0.7, 0.95] : [0.04, 0.1, 0.32, 0.68, 0.9, 0.96]) {
      const y = t * h,
        w = hoop ? 0.017 : 0.012;
      (hoop ? pen.ink(IRON, PLAIN, 0.55, 0.75, 0.35) : pen.ink(shade(PALE, 0.45))).turn(
        P,
        [
          [R(y) + 0.007, y - w],
          [R(y) + 0.007, y + w],
        ],
        n,
      );
    }
  });
}

/** A tub, of staves or galvanised iron, sometimes with a wash board standing in it. */
export function tub(pen: Pen, P: Pose, r: Rng, zinc: boolean, board: boolean) {
  const a = zinc ? 0.26 : 0.28,
    b = zinc ? 0.32 : 0.34,
    h = zinc ? 0.27 : 0.31,
    n = 14;
  pen.foot = P.o[1];
  const skin = (k: number) =>
    zinc ? pen.ink(shade(ZINC, k), PLAIN, 0.14, 0.42, 0.65) : pen.ink(shade(GREY, k));
  skin(1)
    .shift(r(), r())
    .turn(
      P,
      [
        [a, 0],
        [b, h],
      ],
      n,
      !zinc,
    );
  pen.detail(() => {
    skin(0.7).turn(
      P,
      [
        [b - (zinc ? 0.004 : 0.02), h],
        [a - (zinc ? 0.004 : 0.02), 0.04],
      ],
      n,
      !zinc,
      true,
    );
    skin(1.05).turn(
      P,
      [
        [b, h],
        [b - (zinc ? 0.012 : 0.02), h],
      ],
      n,
    );
    if (zinc) {
      skin(1).turn(
        P,
        [
          [b + 0.008, h - 0.016],
          [b + 0.008, h],
        ],
        n,
      );
      for (const q of [-1, 1])
        pen
          .ink(shade(ZINC, 0.8), PLAIN, 0.3, 0.5, 0.6)
          .bend(
            [
              at(P, q * (b - 0.02), h - 0.07, -0.05),
              at(P, q * (b + 0.035), h - 0.05, -0.045),
              at(P, q * (b + 0.035), h - 0.05, 0.045),
              at(P, q * (b - 0.02), h - 0.07, 0.05),
            ],
            0.006,
            4,
          );
    } else
      for (const t of [0.2, 0.75])
        pen.ink(IRON, PLAIN, 0.7, 0.7, 0.4).turn(
          P,
          [
            [a + (b - a) * t + 0.006, h * t - 0.014],
            [a + (b - a) * t + 0.007, h * t + 0.014],
          ],
          n,
        );
  });
  pen.ink([0.1, 0.105, 0.1], PLAIN, 0, 0.08).disc(P, a + (b - a) * 0.7 - 0.02, h * 0.7, n);
  if (board) {
    const Q = between(at(P, -0.02, 0.05, 0.08), at(P, 0.02, 0.62, -0.26), P.x);
    pen.ink(shade(PALE, 0.8));
    for (const z of [-0.17, 0.155]) pen.box(Q, 0, 0.66, -0.011, 0.011, z, z + 0.018, "x");
    pen.box(Q, 0.5, 0.64, -0.009, 0.009, -0.16, 0.16, "z");
    pen.detail(() => {
      for (let i = 0; i < 9; i++)
        pen
          .ink(ZINC, PLAIN, 0, 0.35, 0.7)
          .rod(
            at(Q, 0.12 + i * 0.042, 0, -0.16),
            at(Q, 0.12 + i * 0.042, 0, 0.16),
            0.013,
            0.013,
            5,
            false,
          );
    });
  }
}

export const bucket = (pen: Pen, P: Pose, r: Rng, zinc: boolean, lid = false) =>
  pen.detail(() => {
    const a = 0.1,
      b = 0.145,
      h = 0.26,
      n = 12,
      skin = (k: number) =>
        zinc ? pen.ink(shade(ZINC, k), PLAIN, 0.2, 0.42, 0.65) : pen.ink(shade(GREY, k * 0.9));
    pen.foot = P.o[1];
    skin(1)
      .shift(r(), r())
      .turn(
        P,
        [
          [a, 0],
          [b, h],
        ],
        n,
        !zinc,
      );
    if (lid) {
      skin(1.05).turn(
        P,
        [
          [b + 0.008, h - 0.02],
          [b + 0.008, h + 0.004],
          [0.03, h + 0.03],
        ],
        n,
      );
      pen.ink(DARK).box(P, -0.02, 0.02, h + 0.02, h + 0.05, -0.012, 0.012);
    } else {
      skin(0.6).turn(
        P,
        [
          [b - 0.004, h],
          [a - 0.004, 0.02],
        ],
        n,
        false,
        true,
      );
      pen.ink([0.03, 0.032, 0.03], PLAIN, 0, 0.08).disc(P, a + (b - a) * 0.6, h * 0.6, n);
    }
    const high = r() < 0.3,
      t = high ? 1 : -0.25,
      k = r() < 0.5 ? 1 : -1;
    pen.ink(shade(IRON, 1.6), PLAIN, 0.5, 0.6, 0.5).bend(
      Array.from({ length: 8 }, (_, i) => {
        const w = (i / 7) * Math.PI;
        return at(
          P,
          Math.cos(w) * b,
          h - 0.02 + Math.sin(w) * 0.15 * t,
          k * Math.sin(w) * (high ? 0.03 : b + 0.02),
        );
      }),
      0.0035,
      4,
    );
  });

/** Split junks of firewood, their ends to the front (z), `L` long and `H` high. */
export function woodpile(pen: Pen, P: Pose, r: Rng, L: number, H: number) {
  const deep = 0.42,
    s = 0.12,
    age = 0.55 + r() * 0.4,
    top = (x: number) => H * (0.55 + 0.45 * Math.min(1, Math.min(x, L - x) / 0.45));
  pen.foot = P.o[1];
  pen
    .ink([0.022, 0.019, 0.015])
    .box(P, 0.12, L - 0.12, -0.05, H * 0.55, 0.05, deep - 0.075, "x", "y0z0");
  for (let row = 0; row * s < H; row++)
    for (let x = (row % 2) * 0.05 + r() * 0.03; x < L - 0.05;) {
      const w = s * (0.7 + r() * 0.75),
        y = row * s;
      if (y + s * 0.6 > top(x + w / 2)) {
        x += w;
        continue;
      }
      // Whole sticks, halves and quarters, with bark on the round side.
      const h = s * (0.9 + r() * 0.35),
        end = x < 0.13 || x + w > L - 0.13,
        crown = y + s * 1.6 > top(x + w / 2),
        out = deep + (r() - 0.5) * 0.07,
        z0 = end || crown ? 0.02 : out - 0.075,
        j = () => (r() - 0.5) * 0.03,
        k = 0.7 + r() * 0.5;
      const form = r(),
        birch = r() < 0.35,
        m = x + w / 2,
        sm = 0.004,
        q: [number, number][] =
          form < 0.3
            ? [
                [m - w * 0.2, y],
                [m + w * 0.22, y + j() * 0.4],
                [x + w - sm, y + h * 0.42],
                [m + w * 0.24, y + h * 0.94],
                [m - w * 0.2, y + h],
                [x + sm, y + h * 0.52],
              ]
            : form < 0.62
              ? [
                  [x + sm, y + j()],
                  [x + w - sm, y + j()],
                  [x + w * 0.93, y + h * 0.5],
                  [m + w * (r() - 0.5) * 0.4, y + h * 0.98],
                  [x + w * 0.1, y + h * (0.4 + r() * 0.3)],
                ]
              : [
                  [x + sm, y + j()],
                  [x + w - sm, y + j()],
                  [x + w * (0.75 + r() * 0.24), y + h + j()],
                  [x + w * r() * 0.25 + sm, y + h * (0.75 + r() * 0.25)],
                ],
        bark = form < 0.3 ? 1 : 2;
      pen
        .ink(shade([0.27, 0.2, 0.125], age * k))
        .shift(r() * 2, r() * 2)
        .face(
          q.map(([u, v]) => at(P, u, v, out)),
          P.y,
        );
      for (let i = 1; i < q.length; i++) {
        const e = q[(i + 1) % q.length],
          seen =
            (crown && i > 1 && i < q.length - 1) ||
            (x < 0.13 && i === q.length - 1) ||
            (x + w > L - 0.13 && i === 1),
          side = () => {
            pen
              .ink(
                form < 0.3 || i === bark
                  ? shade(birch ? [0.36, 0.335, 0.29] : [0.13, 0.102, 0.078], 0.6 + r() * 0.5)
                  : shade([0.21, 0.16, 0.105], age * k),
              )
              .face(
                [at(P, ...q[i], out), at(P, ...q[i], z0), at(P, ...e, z0), at(P, ...e, out)],
                P.z,
              );
          };
        if (seen) side();
        else pen.detail(side);
      }
      x += w;
    }
}

export function choppingBlock(pen: Pen, P: Pose, r: Rng) {
  const R = 0.19 + r() * 0.05,
    h = 0.36 + r() * 0.1;
  pen.foot = P.o[1];
  pen
    .ink([0.15, 0.125, 0.095])
    .shift(r() * 2, 0)
    .turn(
      P,
      [
        [R * 1.08, -0.05],
        [R, 0.08],
        [R * 0.98, h],
      ],
      11,
      true,
    );
  pen.ink([0.36, 0.28, 0.185]).disc(P, R * 0.98, h, 11);
  // The axe is left in the block.
  const e = at(P, 0.05, h - 0.02, 0),
    t = at(P, 0.52, h + 0.42, 0.06);
  pen.ink([0.33, 0.24, 0.14]).rod(e, t, 0.016, 0.014, 6);
  const Q = between(e, t, P.z);
  pen.ink([0.12, 0.115, 0.11], PLAIN, 0.45, 0.4, 0.75);
  pen.box(Q, -0.01, 0.075, -0.012, 0.012, -0.11, 0.035, "x");
  pen.detail(() => {
    for (let i = 0; i < 12; i++) {
      const a = r() * 6.3,
        d = R + 0.05 + r() * 0.55,
        C = at(P, Math.cos(a) * d, 0.012, Math.sin(a) * d);
      pen
        .ink(shade([0.42, 0.33, 0.21], 0.7 + r() * 0.5))
        .box(
          stand(C[0], -C[2], C[1], r() * 6),
          -0.05 - r() * 0.04,
          0.05,
          -0.008,
          0.008,
          -0.014,
          0.014,
          "x",
          "y0",
        );
    }
  });
}

/** Upright boards side by side on one side of a pose, seen from outside: from x0 to x1, with a top that may slope. */
export function boarding(
  pen: Pen,
  P: Pose,
  x0: number,
  x1: number,
  y0: number,
  ya: number,
  yb: number,
  r: Rng,
  c: RGB,
  paint = 0,
) {
  const n = Math.max(1, Math.round((x1 - x0) / 0.15)),
    w = (x1 - x0) / n,
    top = (x: number) => ya + ((yb - ya) * (x - x0)) / (x1 - x0);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w + 0.003,
      b = x0 + (i + 1) * w - 0.003,
      z = (i % 2) * 0.003 + r() * 0.003,
      d = y0 + (r() < 0.2 ? r() * 0.05 : 0);
    pen
      .ink(shade(c, 0.8 + r() * 0.38), WOOD, paint)
      .shift(r() * 2, r() * 2)
      .face([at(P, a, d, z), at(P, b, d, z), at(P, b, top(b), z), at(P, a, top(a), z)], P.y);
  }
}

/** A closet of boards with a lean-to roof and a door on a latch. */
export function privy(pen: Pen, P: Pose, r: Rng, c: RGB, paint: number) {
  const w = 1.05 + r() * 0.15,
    d = 1.1 + r() * 0.15,
    hf = 2.05 + r() * 0.15,
    hb = hf - 0.28,
    X = w / 2,
    Z = d / 2,
    side = (x: number, z: number, dir: V3): Pose => ({
      o: at(P, x, 0, z),
      x: dir,
      y: P.y,
      z: [
        dir[1] * P.y[2] - dir[2] * P.y[1],
        dir[2] * P.y[0] - dir[0] * P.y[2],
        dir[0] * P.y[1] - dir[1] * P.y[0],
      ],
    }),
    minus = (v: V3): V3 => mul(v, -1);
  pen.foot = P.o[1];
  pen
    .ink([0.012, 0.011, 0.01])
    .box(P, -X + 0.02, X - 0.02, 0, hb - 0.05, -Z + 0.02, Z - 0.03, "y", "y0");
  boarding(pen, side(X, Z, minus(P.z)), 0, d, -0.35, hf, hb, r, c, paint);
  boarding(pen, side(-X, -Z, P.z), 0, d, -0.35, hb, hf, r, c, paint);
  boarding(pen, side(X, -Z, minus(P.x)), 0, w, -0.35, hb, hb, r, c, paint);
  const F = side(-X, Z, P.x),
    dw = 0.68,
    x0 = (w - dw) / 2;
  boarding(pen, F, 0, x0, -0.35, hf, hf, r, c, paint);
  boarding(pen, F, x0 + dw, w, -0.35, hf, hf, r, c, paint);
  boarding(pen, F, x0, x0 + dw, 1.86, hf, hf, r, c, paint);
  pen
    .ink(shade(c, 0.7), WOOD, paint)
    .box(F, x0 - 0.02, x0 + dw + 0.02, -0.3, 0.06, -0.02, 0.05, "x", "y0");
  const ajar = r() < 0.35 ? 0.25 + r() * 0.5 : 0,
    o = at(F, x0 + 0.01, 0.1, 0.012),
    dx = Math.cos(ajar),
    dz = Math.sin(ajar),
    D: Pose = {
      o,
      x: add(mul(F.x, dx), mul(F.z, dz)),
      y: P.y,
      z: add(mul(F.z, dx), mul(F.x, -dz)),
    },
    tone = shade(c, 0.85 + r() * 0.3);
  boarding(pen, D, 0, dw - 0.02, 0, 1.74, 1.74, r, tone, paint);
  pen.ink(shade(tone, 0.7), WOOD, paint).box(D, 0, dw - 0.02, 0, 1.74, -0.022, -0.001, "y");
  pen.ink([0.008, 0.008, 0.008], PLAIN, 0, 1);
  for (const q of [-1, 0, 1])
    pen.box(
      D,
      dw / 2 - 0.018 + q * 0.09,
      dw / 2 + 0.012 + q * 0.09,
      1.5,
      1.62,
      0.006,
      0.009,
      "y",
      "z0",
    );
  pen.ink(IRON, PLAIN, 0.7, 0.7, 0.4);
  for (const y of [0.25, 1.45]) pen.box(D, -0.01, 0.4, y, y + 0.035, 0.007, 0.013, "x", "z0");
  pen.ink(shade(PALE, 0.5)).box(D, dw - 0.13, dw - 0.08, 0.86, 0.96, 0.006, 0.04, "y", "z0");
  const a = at(P, 0, hf + 0.045, Z + 0.12),
    b = at(P, 0, hb + 0.0, -Z - 0.1),
    R = between(b, a, P.y),
    len = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  pen.foot = -1e9;
  pen
    .ink([0.032, 0.031, 0.03], WOOD)
    .shift(r(), r())
    .box(R, 0, len, -0.02, 0.025, -X - 0.09, X + 0.09, "z");
}

/** A hen house on short legs with a lath run in front. `fall` is how the ground slopes to the right and to the front. */
export function coop(pen: Pen, P: Pose, r: Rng, c: RGB, fall: [number, number]) {
  const w = 1.1,
    d = 0.75,
    hf = 0.95,
    hb = 0.72;
  pen.foot = P.o[1];
  const M = mul(P.z, -1),
    N = mul(P.x, -1);
  pen
    .ink([0.015, 0.013, 0.01])
    .box(P, -w / 2 + 0.02, w / 2 - 0.02, 0.12, hb - 0.04, -d + 0.02, -0.03, "x");
  boarding(pen, { o: at(P, w / 2, 0, 0), x: M, y: P.y, z: P.x }, 0, d, 0.08, hf, hb, r, c);
  boarding(pen, { o: at(P, -w / 2, 0, -d), x: P.z, y: P.y, z: N }, 0, d, 0.08, hb, hf, r, c);
  boarding(pen, { o: at(P, w / 2, 0, -d), x: N, y: P.y, z: M }, 0, w, 0.08, hb, hb, r, c);
  const F = { ...P, o: at(P, -w / 2, 0, 0) };
  boarding(pen, F, 0, 0.38, 0.08, hf, hf, r, c);
  boarding(pen, F, 0.7, w, 0.08, hf, hf, r, c);
  boarding(pen, F, 0.38, 0.7, 0.5, hf, hf, r, c);
  pen
    .ink([0.032, 0.031, 0.03])
    .beam(at(P, 0, hb + 0.03, -d - 0.08), at(P, 0, hf + 0.05, 0.12), 0.03, w + 0.16);
  // Legs, and a run that follows the ground.
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05])
    for (const z of [-d + 0.05, -0.05])
      pen
        .ink(shade(c, 0.7))
        .box(P, x - 0.035, x + 0.035, -0.45, 0.12, z - 0.035, z + 0.035, "y", "y0y1");
  const run = 1.5,
    wide = w + 0.2,
    h = 0.72,
    g = (x: number, y: number, z: number) => at(P, x, y + x * fall[0] + z * fall[1], z),
    lath = (a: V3, b: V3) =>
      pen
        .ink(shade(c, 0.75 + r() * 0.4))
        .shift(r(), r())
        .beam(a, b, 0.035, 0.014);
  pen.ink(shade(c, 0.9)).beam(g(-0.02, 0.02, 0.42), at(P, -0.02, 0.16, 0), 0.02, 0.24);
  for (const q of [-1, 1])
    for (const y of [0.05, h]) lath(g((q * wide) / 2, y, 0), g((q * wide) / 2, y, run));
  for (const y of [0.05, h]) lath(g(-wide / 2, y, run), g(wide / 2, y, run));
  for (let z = 0.09; z < run; z += 0.12)
    for (const q of [-1, 1]) lath(g((q * wide) / 2, -0.04, z), g((q * wide) / 2, h + 0.02, z));
  for (let x = -wide / 2; x <= wide / 2; x += 0.12)
    lath(g(x, -0.04, run), g(x, h + 0.02 + r() * 0.02, run));
  for (let x = -wide / 2 + 0.1; x < wide / 2; x += 0.2)
    lath(g(x, h + 0.02, 0), g(x, h + 0.02, run));
}

/** From its foot on the ground to where it rests on the eave. */
export function ladder(pen: Pen, foot: V3, head: V3, r: Rng) {
  const P = between(foot, head, [0.01, 1, 0]),
    L = Math.hypot(head[0] - foot[0], head[1] - foot[1], head[2] - foot[2]) + 0.7,
    w = 0.2,
    c = r() < 0.4 ? DARK : GREY;
  pen.foot = foot[1];
  for (const q of [-1, 1])
    pen
      .ink(shade(c, 0.9 + r() * 0.2))
      .shift(r(), r())
      .rod(at(P, -0.05, 0, q * w), at(P, L, 0, q * w * 0.86), 0.033, 0.027, 6);
  for (let s = 0.3; s < L - 0.1; s += 0.3)
    pen.ink(shade(c, 0.8 + r() * 0.4)).rod(at(P, s, 0, -w), at(P, s, 0, w), 0.016, 0.016, 5, false);
}

/** A 200-gallon tank on legs, for an oil stove. */
export function oilTank(pen: Pen, P: Pose, r: Rng) {
  const L = 1.5,
    a = 0.33,
    b = 0.54,
    y0 = 0.42,
    n = 18,
    paint: [RGB, number][] = [
      [[0.33, 0.34, 0.35], 0.3],
      [[0.13, 0.035, 0.022], 0.35],
      [[0.05, 0.05, 0.05], 0.45],
    ],
    [c, rust] = paint[Math.floor(r() * 3)],
    S = 0.22;
  pen.foot = P.o[1];
  // Straight sides with round top and bottom.
  const ring = Array.from({ length: n }, (_, i): [number, number, number, number] => {
    const t = ((i + 0.5) / n) * Math.PI * 2,
      s = Math.sin(t);
    return [Math.cos(t) * a, y0 + b + s * a + Math.sign(s) * S, Math.cos(t), s];
  });
  pen.ink(c, PLAIN, rust, 0.55, 0);
  const s0 = pen.n;
  pen.room((n + 1) * 2, n * 6);
  for (let i = 0; i <= n; i++) {
    const [z, y, nz, ny] = ring[i % n],
      N: V3 = add(mul(P.z, nz), mul(P.y, ny));
    for (const x of [-L / 2, L / 2]) pen.vert(at(P, x, y, z), N, x, i * 0.1);
  }
  for (let i = 0; i < n; i++) {
    const k = s0 + i * 2;
    pen.tri(k, k + 2, k + 1);
    pen.tri(k + 1, k + 2, k + 3);
  }
  pen.face(ring.map(([z, y]) => at(P, L / 2, y, z)).reverse(), P.y);
  pen.face(
    ring.map(([z, y]) => at(P, -L / 2, y, z)),
    P.y,
  );
  for (const x of [-0.52, 0.52])
    for (const z of [-0.24, 0.24])
      pen
        .ink(IRON, PLAIN, 0.6, 0.6, 0.4)
        .rod(at(P, x, -0.06, z), at(P, x, y0 + 0.08, z), 0.024, 0.024, 6, false);
  pen.rod(at(P, 0.5, y0 + 2 * b + 0.08, 0), at(P, 0.5, y0 + 2 * b + 0.32, 0), 0.026, 0.026, 6);
  pen.bend(
    [at(P, -0.6, y0 + 0.02, 0), at(P, -0.6, y0 - 0.2, 0), at(P, -0.6, y0 - 0.2, -0.42)],
    0.008,
    4,
  );
}

export function drum(pen: Pen, P: Pose, r: Rng) {
  const c: RGB[] = [
    [0.03, 0.06, 0.11],
    [0.2, 0.04, 0.025],
    [0.045, 0.05, 0.045],
    [0.24, 0.2, 0.07],
  ];
  pen.foot = P.o[1];
  const R = 0.29,
    h = 0.88;
  pen.ink(c[Math.floor(r() * 4)], PLAIN, 0.45 + r() * 0.5, 0.55, 0.1).turn(
    P,
    [
      [R, 0],
      [R, 0.27],
      [R + 0.012, 0.29],
      [R, 0.31],
      [R, 0.57],
      [R + 0.012, 0.59],
      [R, 0.61],
      [R, h],
      [R - 0.014, h],
      [R - 0.014, h - 0.02],
    ],
    16,
  );
  pen.disc(P, R - 0.014, h - 0.02, 16);
}

/** A receiving aerial on a mast, turned the way the transmitter lay. */
export function aerial(pen: Pen, foot: V3, r: Rng, tall: number) {
  const lean = (r() - 0.5) * 0.16,
    top: V3 = [foot[0] + lean, foot[1] + tall, foot[2] + (r() - 0.5) * 0.12],
    turn = 0.5 + (r() - 0.5) * 0.5,
    X: V3 = [Math.cos(turn), (r() - 0.5) * 0.1, -Math.sin(turn)],
    Z: V3 = [Math.sin(turn), 0, Math.cos(turn)],
    c = () => pen.ink([0.3, 0.3, 0.305], PLAIN, 0.12, 0.4, 0.8);
  pen.foot = -1e9;
  c().rod(foot, top, 0.017, 0.015, 5, false);
  const boom = (h: number, L: number, n: number, w: number) => {
    const m = add(foot, mul([top[0] - foot[0], top[1] - foot[1], top[2] - foot[2]], h));
    c().rod(add(m, mul(X, -L / 2)), add(m, mul(X, L / 2)), 0.011, 0.011, 4);
    for (let i = 0; i < n; i++) {
      const p = add(m, mul(X, L * (i / (n - 1) - 0.5))),
        k = w * (1.08 - 0.3 * (i / (n - 1)));
      c().rod(add(p, mul(Z, -k / 2)), add(p, mul(Z, k / 2)), 0.006, 0.006, 4, false);
    }
  };
  boom(0.97, 1.5, r() < 0.5 ? 4 : 5, 1.65);
  if (r() < 0.3) boom(0.72, 0.9, 3, 1.9);
  const wire = pen.ink([0.03, 0.03, 0.03], PLAIN, 0, 0.6, 0);
  for (const q of r() < 0.4 ? [1, -1] : [])
    wire.rod(
      add(foot, mul(up, tall * 0.62)),
      [foot[0] + q * 1.5, foot[1] - 0.5, foot[2] + 0.5],
      0.004,
      0.004,
      3,
      false,
    );
}

/** A wheel lying against something. y of the pose is its axle. */
export function wheel(pen: Pen, P: Pose, r: Rng, R = 0.6, spokes = 12) {
  const n = 20,
    w = 0.045,
    c = r() < 0.5 ? ([0.16, 0.04, 0.025] as RGB) : GREY;
  pen.foot = -1e9;
  pen.ink(IRON, PLAIN, 0.7, 0.6, 0.6).turn(
    P,
    [
      [R, -w / 2],
      [R, w / 2],
    ],
    n,
  );
  pen.ink(c, WOOD, 0.75).turn(
    P,
    [
      [R, w / 2],
      [R - 0.065, w / 2],
    ],
    n,
  );
  pen.turn(
    P,
    [
      [R - 0.065, w / 2],
      [R - 0.065, -w / 2],
    ],
    n,
    false,
    false,
  );
  pen.turn(
    P,
    [
      [R - 0.065, -w / 2],
      [R, -w / 2],
    ],
    n,
  );
  for (let i = 0; i < spokes; i++) {
    const t = (i / spokes) * Math.PI * 2,
      d = add(mul(P.x, Math.cos(t)), mul(P.z, Math.sin(t)));
    pen.rod(add(P.o, mul(d, 0.06)), add(P.o, mul(d, R - 0.06)), 0.021, 0.016, 5, false);
  }
  pen.turn(
    P,
    [
      [0.075, -0.13],
      [0.09, 0],
      [0.07, 0.14],
      [0.03, 0.14],
    ],
    9,
  );
}

/** Boards or staves laid crosswise in a stack. */
export function stack(
  pen: Pen,
  P: Pose,
  r: Rng,
  L: number,
  wide: number,
  layers: number,
  thick: number,
  w: number,
  c: RGB,
  cross = true,
) {
  pen.foot = P.o[1];
  for (let k = 0; k < layers; k++) {
    const turned = cross && k % 2 === 1,
      across = turned ? L : wide,
      along = turned ? wide : L,
      n = Math.floor(across / (w + 0.02)),
      y = 0.05 + k * (thick + 0.004);
    for (let i = 0; i < n; i++) {
      const o = -across / 2 + (i + 0.5) * (across / n),
        e = (r() - 0.5) * 0.12 * along * (cross ? 0.4 : 0.6),
        hid = k < layers - 1 && i > 0 && i < n - 1;
      if (hid && !cross && k < layers - 2) continue;
      pen.ink(shade(c, 0.75 + r() * 0.5)).shift(r() * 2, r() * 2);
      const top = k === layers - 1,
        skip = `y0${top ? "" : "y1"}`;
      if (turned)
        pen.box(
          P,
          o - w / 2,
          o + w / 2,
          y,
          y + thick,
          -along / 2 + e,
          along / 2 + e,
          "z",
          skip + (top ? "" : i ? "x0" : "") + (top || i === n - 1 ? "" : "x1"),
        );
      else
        pen.box(
          P,
          -along / 2 + e,
          along / 2 + e,
          y,
          y + thick,
          o - w / 2,
          o + w / 2,
          "x",
          skip + (top ? "" : i ? "z0" : "") + (top || i === n - 1 ? "" : "z1"),
        );
    }
  }
  for (const x of [-L * 0.34, L * 0.34])
    pen
      .ink(shade(GREY, 0.7))
      .box(P, x - 0.045, x + 0.045, -0.6, 0.05, -wide / 2 + 0.05, wide / 2 - 0.05, "z", "y0");
}

/** A packing case, open or nailed up. */
export function crate(pen: Pen, P: Pose, r: Rng, w: number, h: number, d: number) {
  pen.foot = P.o[1];
  const c = shade(PALE, 0.55 + r() * 0.4),
    n = Math.max(2, Math.round(h / 0.14)),
    slab = (Q: Pose, L: number) => {
      for (let i = 0; i < n; i++) {
        const y0 = (h * i) / n + 0.004,
          y1 = (h * (i + 1)) / n - 0.004;
        pen
          .ink(shade(c, 0.8 + r() * 0.35))
          .shift(r() * 2, r() * 2)
          .face([at(Q, 0, y0, 0), at(Q, L, y0, 0), at(Q, L, y1, 0), at(Q, 0, y1, 0)], Q.x);
      }
      pen.detail(() => {
        pen.ink(shade(c, 0.95)).box(Q, 0, L, h - 0.004, h, -0.014, 0, "x", "z0y0z1x0x1");
        for (const x of [0, L - 0.06])
          pen.ink(shade(c, 0.9)).box(Q, x, x + 0.06, 0, h, 0, 0.012, "y", "z0y0");
      });
    },
    M = mul(P.z, -1),
    N = mul(P.x, -1);
  slab({ ...P, o: at(P, -w / 2, 0, d / 2) }, w);
  slab({ o: at(P, w / 2, 0, d / 2), x: M, y: P.y, z: P.x }, d);
  slab({ o: at(P, w / 2, 0, -d / 2), x: N, y: P.y, z: M }, w);
  slab({ o: at(P, -w / 2, 0, -d / 2), x: P.z, y: P.y, z: N }, d);
  pen
    .ink(shade(c, 0.35))
    .box(
      P,
      -w / 2 + 0.02,
      w / 2 - 0.02,
      0.01,
      h - 0.02,
      -d / 2 + 0.02,
      d / 2 - 0.02,
      "x",
      "y0x0x1z0z1",
    );
}

/** A field stone, half in the ground: deep enough that its foot does not show on a bank. */
export const rock = (pen: Pen, x: number, y: number, h: number, R: number, r: Rng) =>
  pen.detail(() => {
    const n = 7,
      P = stand(x, y, h, r() * 6, [(r() - 0.5) * 0.4, (r() - 0.5) * 0.4]),
      wide = Array.from({ length: n }, () => 0.8 + r() * 0.4),
      rows: [number, number][] = [
        [0.72, -1],
        [1, -0.25],
        [1.02, 0.12],
        [0.84, 0.4],
        [0.42, 0.56 + r() * 0.12],
      ],
      k = 0.42 + r() * 0.36,
      red = r() * 0.12;
    const pts = rows.map(([w, v]) =>
        Array.from({ length: n }, (_, i): V3 => {
          const t = ((i + (r() - 0.5) * 0.5) / n) * Math.PI * 2,
            d = R * w * (wide[i] + (r() - 0.5) * 0.16);
          return [Math.cos(t) * d, (v + (r() - 0.5) * 0.12) * R, Math.sin(t) * d * 0.82];
        }),
      ),
      top: V3 = [0, (rows[4][1] + 0.05) * R, 0];
    // Shaded by its own faces: a corner looks the way of the two edges that cross there.
    const look = (j: number, i: number): V3 => {
      const at2 = (a: number, b: number) => (a > 4 ? top : pts[Math.max(0, a)][(b + n) % n]),
        u = sub(at2(j, i + 1), at2(j, i - 1)),
        v = sub(at2(j + 1, i), at2(j - 1, i)),
        m = cross(v, u),
        L = Math.hypot(...m) || 1;
      return add(add(mul(P.x, m[0] / L), mul(P.y, m[1] / L)), mul(P.z, m[2] / L));
    };
    pen.foot = h;
    pen.ink([(0.9 + red) * k, 0.87 * k, (0.8 - red) * k], CONCRETE);
    pen.room(rows.length * (n + 1) + 1, rows.length * n * 6);
    const s0 = pen.n;
    for (let j = 0; j < 5; j++)
      for (let i = 0; i <= n; i++) {
        const p = pts[j][i % n];
        pen.vert(at(P, ...p), look(j, i), i * R * 0.9, p[1] * 1.4 + j * 0.05);
      }
    const peak = pen.vert(at(P, ...top), P.y, 0, 0);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 4; j++) {
        const a = s0 + j * (n + 1) + i,
          b = a + n + 1;
        pen.tri(a, b, a + 1);
        pen.tri(a + 1, b, b + 1);
      }
      const a = s0 + 4 * (n + 1) + i;
      pen.tri(a, peak, a + 1);
    }
  });
