import type { Building, Part, XY } from "../../data/types";
import type { Channel } from "../../engine/materials";
import type { Built, Site } from "./house";
import { capitals, heavy, solid } from "./letters";
import { Frame, type Mesher, type Skin, type V2, type V3 } from "./mesher";
import { tools } from "./tools";

/**
 * The arena on New Gower Street, opened in 2001. Its outline is today's map's; every roof height was read from the laser survey of 2020; walls, colours and
 * lettering are from a photograph of 2004 and street pictures of 2016 and 2017. Louvres, joints and the number of steps are close, not counted.
 * Everything is set out along the street: s metres north-east from the middle of the ice, t metres south-east towards the street. Heights are above the sea.
 */
export interface Kit {
  m: Mesher;
  site: Site;
  b: Building;
  p: Part;
  out: Built;
  /** Another line of colours for the same building (Look.units), and the years it shows. */ row: (
    unit: number,
    from?: number,
    to?: number,
  ) => number;
}

const C: V2 = [-86, -110],
  U: V2 = [0.43382, 0.901],
  V: V2 = [0.901, -0.43382];
const town = (s: number, t: number): XY => [C[0] + U[0] * s + V[0] * t, C[1] + U[1] * s + V[1] * t];
const P = (s: number, t: number, h: number): V3 => {
  const [x, y] = town(s, t);
  return [x, h, -y];
};
/** Set back from or out of a line of points by d (out is to the right as the line runs). */
const shift = (path: V2[], d: number): V2[] =>
  path.map((p, i) => {
    const a = path[Math.max(0, i - 1)],
      b = path[Math.min(path.length - 1, i + 1)],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / L) * d, p[1] + ((b[0] - a[0]) / L) * d];
  });
/** Points along a line of points, evenly spaced. */
const even = (path: V2[], n: number): V2[] => {
  const L = [0];
  for (let i = 1; i < path.length; i++)
    L.push(L[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  return Array.from({ length: n + 1 }, (_, k) => {
    const d = (L.at(-1)! * k) / n;
    let i = 1;
    while (i < L.length - 1 && L[i] < d) i++;
    const u = (d - L[i - 1]) / (L[i] - L[i - 1]);
    return [
      path[i - 1][0] + (path[i][0] - path[i - 1][0]) * u,
      path[i - 1][1] + (path[i][1] - path[i - 1][1]) * u,
    ];
  });
};
/** A bend through three points. */
const bend = (a: V2, b: V2, c: V2, n: number): V2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n,
      q: V2 = [2 * b[0] - (a[0] + c[0]) / 2, 2 * b[1] - (a[1] + c[1]) / 2];
    return [
      (1 - u) ** 2 * a[0] + 2 * u * (1 - u) * q[0] + u * u * c[0],
      (1 - u) ** 2 * a[1] + 2 * u * (1 - u) * q[1] + u * u * c[1],
    ];
  });

const SW: V2[] = [
  [-31.5, -37.4],
  [-36, -32.6],
  [-40, -28],
  [-43, -23],
  [-45.3, -17],
  [-46.8, -10.5],
  [-47.4, -3.5],
  [-47, 3.5],
  [-45.9, 10],
  [-43.6, 16.2],
  [-40, 21.4],
  [-35.2, 25.8],
  [-29.5, 29],
  [-23, 30.6],
  [-18, 30.8],
];
const NE: V2[] = [
  [23.5, 30.8],
  [31, 29.8],
  [37, 27.2],
  [42.4, 23.4],
  [47, 18.5],
  [50.4, 12.8],
  [52.6, 6],
  [53.6, -1],
  [53.6, -8],
  [52.9, -14.8],
  [51.1, -22.5],
  [45, -28.4],
  [38, -33.2],
  [37.5, -37.4],
];
/** Roofs: the two rounded ends fall evenly to the street, the bay between them is a shallow bow about two metres higher. */
const ends = (t: number) => 29.3 - (t + 30) * 0.048,
  BOW: V2[] = [
    [-37.4, 29.2],
    [-34, 29.8],
    [-25, 30.2],
    [-16, 30.4],
    [-7, 30.25],
    [2, 29.7],
    [11, 28.9],
    [20, 27.7],
    [30.8, 26.1],
  ];
const FLOOR = 12.9,
  LOW = 15.2,
  HOOD = 14.85,
  HIGH = 22.2,
  SCREEN: V2[] = bend([-44, 29.9], [-38.1, 34.6], [-30.9, 37.9], 8),
  PORCH: V2[] = bend([-49.6, 23.6], [-39.9, 34.2], [-29.6, 38.6], 12);

export function arena({ m, site, b, p, out, row }: Kit): number {
  const own = m.sid,
    ground = (s: number, t: number) => site.ground(...town(s, t), b);
  const {
      wall,
      lid: top,
      frame,
      span,
      block,
      post,
      glazing,
      louvre,
    } = tools(m, P, [U[0], 0, -U[1]]),
    foot = (s: number, t: number) => ground(s, t) - 0.5;
  const box = (
    skin: Skin,
    ch: Channel,
    s0: number,
    s1: number,
    t0: number,
    t1: number,
    h0: number,
    h1: number,
    lid?: Skin,
    lch?: Channel,
  ) =>
    block(
      skin,
      ch,
      [
        [s0, t1],
        [s1, t1],
        [s1, t0],
        [s0, t0],
      ],
      h0,
      h1,
      lid,
      lch,
    );
  const brick = row(1);

  // The bowl: pale metal panels with rounded ends over a ring of tan block.
  const RIM = 0.45,
    bow = (t: number) => {
      let i = 1;
      while (i < BOW.length - 1 && BOW[i][0] < t) i++;
      const [a, c] = [BOW[i - 1], BOW[i]];
      return a[1] + ((c[1] - a[1]) * (t - a[0])) / (c[0] - a[0]);
    };
  wall("paint", "trim", SW, 17, (_, t) => ends(t) + RIM);
  wall("paint", "trim", NE, 14, (_, t) => ends(t) + RIM);
  wall(
    "paint",
    "trim",
    [
      [37.5, -37.4],
      [23.5, -37.4],
    ],
    17,
    ends(-37.4) + RIM,
  );
  wall(
    "paint",
    "trim",
    [
      [-18, -37.4],
      [-31.5, -37.4],
    ],
    17,
    ends(-37.4) + RIM,
  );
  // Joints between the panels, and the ribbed band along the top edge.
  for (const path of [SW, NE]) {
    const line = even(shift(path, 0.02), 12);
    for (let i = 1; i < 12; i++) {
      const a = line[i],
        f = frame(a, line[i + 1], 0);
      m.quad(
        "dark",
        "raw",
        f.at(-0.03, 17, 0),
        f.at(0.03, 17, 0),
        f.at(0.03, ends(a[1]) - 0.7, 0),
        f.at(-0.03, ends(a[1]) - 0.7, 0),
      );
    }
    const mid = shift(path, 0.02);
    for (let i = 0; i + 1 < mid.length; i++)
      m.quad(
        "dark",
        "raw",
        P(...mid[i], 24.2),
        P(...mid[i + 1], 24.2),
        P(...mid[i + 1], 24.25),
        P(...mid[i], 24.25),
      );
    wall(
      "vinyl",
      "trim",
      shift(path, 0.05),
      (_, t) => ends(t) - 0.75,
      (_, t) => ends(t) + RIM + 0.02,
    );
  }
  top("tar", "roof", [...SW, [-18, -37.4]], (_, t) => ends(t));
  top("tar", "roof", [...NE, [23.5, -37.4]], (_, t) => ends(t));
  wall(
    "paint",
    "trim",
    [
      [-18, 30.8],
      [23.5, 30.8],
    ],
    17,
    26.4,
  );
  wall(
    "paint",
    "trim",
    [
      [23.5, -37.4],
      [-18, -37.4],
    ],
    17,
    29.5,
  );
  for (let i = 0; i + 1 < BOW.length; i++) {
    const [a, c] = [BOW[i], BOW[i + 1]],
      q: V2[] = [
        [-18, c[0]],
        [23.5, c[0]],
        [23.5, a[0]],
        [-18, a[0]],
      ];
    top("tar", "roof", q, (_, t) => bow(t));
    for (const [s, x, y] of [
      [-18, a, c],
      [23.5, c, a],
    ] as [number, V2, V2][])
      m.quad(
        "vinyl",
        "trim",
        P(s, x[0], ends(x[0]) - 0.1),
        P(s, y[0], ends(y[0]) - 0.1),
        P(s, y[0], y[1] + 0.12),
        P(s, x[0], x[1] + 0.12),
        0.1,
      );
  }
  for (const s of [-11.5, 2, 16])
    for (const t of [-11, 2.5])
      box("paint", "roof", s - 1.2, s + 1.2, t - 1.1, t + 1.1, bow(t) - 0.4, bow(t) + 1.2);
  // Air handling machines on the four corners.
  for (const [s, t0, t1, h] of [
    [-25, -34, -20, 3.3],
    [-24.5, 13, 27, 3.2],
    [31.5, -34, -22, 2.6],
    [31.5, 13, 27, 3.3],
  ]) {
    box("vinyl", "roof", s - 2.2, s + 2.2, t0, t1, ends(t1) - 0.4, ends((t0 + t1) / 2) + h);
    box(
      "vinyl",
      "roof",
      s - 7,
      s - 3,
      t0 + 3,
      t0 + 8,
      ends(t1) - 0.4,
      ends((t0 + t1) / 2) + h * 0.6,
    );
  }

  // Ring of block round the foot of it, lower at the north-east end.
  const left: V2[] = [
      [-32.5, -41.3],
      [-32.6, -37.8],
      [-38.2, -34.4],
      [-42, -31],
      [-45.1, -27.1],
      [-47.4, -21.3],
      [-49.1, -15],
      [-53, -15.1],
      [-53.5, -8.9],
      [-57.9, -8.9],
    ],
    front: V2[] = [[-50.4, 22.2], ...bend([-49, 24], [-39, 33.7], [-29.6, 37.7], 10)],
    right: V2[] = [
      [39.1, 28.9],
      [41.4, 33.8],
      [46.6, 30.6],
      [44.8, 28],
      [48.4, 24.6],
      [51.5, 20.7],
      [54.6, 15.5],
      [56.3, 10.1],
      [57.2, 4.3],
      [57.1, -4],
      [56.7, -10.8],
      [55, -16.6],
    ],
    north: V2[] = [
      [55, -16.6],
      [52.1, -22.2],
      [48.2, -27.4],
      [42.6, -31.3],
      [38.6, -33.9],
      [37.9, -39.1],
    ];
  wall("brickNew", "wall", left, foot, 21.6, 0.2);
  const cutL = SCREEN[0],
    cutR = SCREEN.at(-1)!;
  wall("brickNew", "wall", [...front.filter((q) => q[0] < cutL[0] - 0.5), cutL], foot, 21.4, 0.15);
  wall("brickNew", "wall", [cutR, front.at(-1)!], foot, 21.4, 0.15);
  wall("brickNew", "wall", [cutL, shift(SCREEN, -0.4)[0]], foot, LOW, 0.3);
  wall("brickNew", "wall", [shift(SCREEN, -0.4).at(-1)!, cutR], foot, LOW, 0.3);
  wall("brickNew", "wall", right, foot, 17.9, 0.2);
  wall("brickNew", "wall", north, foot, 21.4, 0.2);
  top(
    "tar",
    "roof",
    [...left, [-57.1, 22.9], ...front, [-29.4, 39], [-14, 39], [-14, -36], [-32.5, -36]],
    21.35,
  );
  top("tar", "roof", [[31.1, 32.5], ...right, [31, -16.6]], 17.6);
  top("tar", "roof", [[31, -16], ...north, [31, -39]], 21.1);
  for (const [path, h] of [
    [left, 21.6],
    [front, 21.4],
    [right, 17.9],
  ] as [V2[], number][])
    wall("paint", "trim", shift(path, 0.06), h - 0.12, h + 0.06, 0.1);

  // The hill side: a deep-red metal wall with a flat ledge behind it, higher towards both ends, where a stair box stands.
  const back = (s: number) => -41.3 + (s + 32.5) * 0.0319,
    hill: [number, number, number][] = [
      [-32.5, -10.8, 24.6],
      [-10.8, 17.4, 22.6],
      [17.4, 37.4, 25.6],
    ];
  for (const [s0, s1, h] of hill) {
    const f = frame([s1, back(s1)], [s0, back(s0)], 0),
      L = s1 - s0,
      low = Math.min(foot(s0, back(s0)), foot(s1, back(s1)));
    wall(
      "paint",
      "door",
      [
        [s1, back(s1)],
        [s0, back(s0)],
      ],
      foot,
      h,
      0.15,
    );
    top(
      "tar",
      "roof",
      [
        [s0, back(s0)],
        [s1, back(s1)],
        [s1, -36.4],
        [s0, -36.4],
      ],
      h - 0.4,
    );
    wall(
      "paint",
      "door",
      [
        [s0, back(s0)],
        [s0, -36.4],
      ],
      s0 < -30 ? foot : 20,
      h,
    );
    wall(
      "paint",
      "door",
      [
        [s1, -36.4],
        [s1, back(s1)],
      ],
      s1 > 30 ? foot : 20,
      h,
    );
    wall(
      "paint",
      "door",
      [
        [s0, back(s0) + 0.25],
        [s1, back(s1) + 0.25],
      ],
      h - 0.4,
      h,
    );
    wall(
      "paint",
      "trim",
      [
        [s1, back(s1) - 0.03],
        [s0, back(s0) - 0.03],
      ],
      h - 0.1,
      h + 0.05,
    );
    for (let y = low + 1.1; y < h - 0.3; y += 0.6)
      m.quad(
        "dark",
        "raw",
        f.at(0, y, 0.012),
        f.at(L, y, 0.012),
        f.at(L, y + 0.025, 0.012),
        f.at(0, y + 0.025, 0.012),
      );
  }
  for (const [s0, s1] of [
    [-29.5, -24.4],
    [31.3, 37.2],
  ]) {
    box("paint", "trim", s0, s1, back(s0) + 0.3, -36.4, 22, 27.9, "tar", "roof");
    box("paint", "sash", s0 - 0.06, s1 + 0.06, back(s0) + 0.24, -36.34, 27.7, 27.95, "tar", "roof");
  }
  box("vinyl", "roof", 20, 28, -39, -36.9, 25.2, 27.2);

  // Red metal box of the restaurant on the south-west side, with a glass corner.
  const red: V2[] = [
      [-57.9, -8.9],
      [-57.6, 16.8],
      [-57.1, 22.9],
    ],
    f0 = frame(red[1], red[2], FLOOR);
  wall("brickNew", "wall", red.slice(0, 2), foot, 13.7, 0.2);
  wall("paint", "door", red.slice(0, 2), 13.7, 22.3);
  wall("paint", "door", [red[1], red[2]], 20.2, 22.3);
  wall("brickNew", "wall", [red[1], red[2]], foot, FLOOR + 0.1, 0.2);
  glazing(f0, 0, span(red[1], red[2]), 0.1, 7.3, 4, 6);
  {
    const e: V2 = [-50.4, 22.2],
      f = frame(red[2], e, FLOOR),
      L = span(red[2], e);
    wall("paint", "door", [red[2], e], 20.2, 22.3);
    wall("brickNew", "wall", [red[2], e], foot, FLOOR + 0.1, 0.2);
    glazing(f, 0, 2.4, 0.1, 7.3, 2, 6);
    m.quad("paint", "door", f.at(2.4, 0.1), f.at(L, 0.1), f.at(L, 7.3), f.at(2.4, 7.3), 0.1);
  }
  {
    const f = frame(red[0], red[1], 0),
      L = span(red[0], red[1]);
    for (let y = 13.7; y < 22.1; y += 0.42)
      m.box("paint", "door", f, 0, y, 0, L, 0.1, 0.05, "klr", 0.1);
  }
  top("tar", "roof", [...red, [-50.4, 22.2], [-50.8, -8.9]], 22.1);
  wall(
    "paint",
    "door",
    [
      [-50.4, 22.2],
      [-50.8, -8.9],
    ],
    21.3,
    22.3,
  );

  // The curved screen over the doors that carries the name.
  const face = shift(SCREEN, 0.35),
    run = (path: V2[]) => {
      const D = [0];
      for (let i = 1; i < path.length; i++) D.push(D[i - 1] + span(path[i - 1], path[i]));
      return D;
    },
    along = run(face),
    wide = along.at(-1)!;
  const on = (h: number) => (x: number) => {
    let i = 1;
    while (i < along.length - 1 && along[i] < x) i++;
    return { f: frame(face[i - 1], face[i], h), x: x - along[i - 1] };
  };
  wall("paint", "shop", face, LOW, HIGH, 0.05);
  top("metal", "raw", [...face, ...shift(SCREEN, -0.1).reverse()], HIGH, 0.1);
  wall("paint", "shop", [shift(SCREEN, -0.1)[0], face[0]], LOW, HIGH);
  wall("paint", "shop", [face.at(-1)!, shift(SCREEN, -0.1).at(-1)!], LOW, HIGH);
  const seam = shift(face, 0.012);
  for (let k = 1; k < 8; k++)
    for (let i = 0; i + 1 < seam.length; i++) {
      const y = LOW + ((HIGH - LOW) * k) / 8;
      m.quad(
        "dark",
        "raw",
        P(...seam[i], y),
        P(...seam[i + 1], y),
        P(...seam[i + 1], y + 0.02),
        P(...seam[i], y + 0.02),
      );
    }
  for (let k = 1; k < 7; k++) {
    const { f, x } = on(LOW)((wide * k) / 7);
    m.quad(
      "dark",
      "raw",
      f.at(x - 0.01, 0, 0.012),
      f.at(x + 0.01, 0, 0.012),
      f.at(x + 0.01, HIGH - LOW, 0.012),
      f.at(x - 0.01, HIGH - LOW, 0.012),
    );
  }
  // Doors and box office windows under it.
  top("paint", "shop", [...face, ...shift(SCREEN, -0.3).reverse()], LOW + 0.02, 0.4, false);
  const doors = shift(SCREEN, -0.25);
  for (let i = 0; i + 1 < doors.length; i++) {
    const f = frame(doors[i], doors[i + 1], FLOOR),
      L = span(doors[i], doors[i + 1]),
      way = i >= 3 && i <= 5;
    if (!way) m.quad("paint", "shop", f.at(0, -1), f.at(L, -1), f.at(L, 0.9), f.at(0, 0.9), 0.15);
    glazing(f, 0.06, L - 0.06, way ? 0.05 : 0.9, 2.28, 2, way ? 2 : 3);
    if (way) m.box("paint", "sash", f, 0, 2.25, -0.08, L, 0.16, 0.14, "k");
  }
  const mid = Math.floor(SCREEN.length / 2);
  out.all.doors.push({ at: P(...shift(SCREEN, 1)[mid], FLOOR), from: b.from, to: b.to });

  // Everything below in the second set of colours: red brick (wall), white (trim), navy (door), dark letters (sash), grey block (shop), cream struts (accent).
  m.sid = brick;
  const brim = shift(PORCH, 2.6),
    lip = 0.54;
  top("paint", "trim", [...brim, ...[...PORCH].reverse()], HOOD + lip - 0.1, 0.1);
  top("paint", "trim", [...brim, ...[...PORCH].reverse()], HOOD + 0.1, 0.4, false);
  wall("paint", "trim", brim, HOOD, HOOD + lip, 0.05);
  wall("paint", "trim", [PORCH[0], brim[0]], HOOD, HOOD + lip);
  wall("paint", "trim", [brim.at(-1)!, PORCH.at(-1)!], HOOD, HOOD + lip);
  const edge = run(brim),
    hang = (x: number) => {
      let i = 1;
      while (i < edge.length - 1 && edge[i] < x) i++;
      return { f: frame(brim[i - 1], brim[i], HOOD), x: x - edge[i - 1] };
    },
    E = edge.at(-1)!;
  capitals(m, "door", hang, "BOX OFFICE", E * 0.36, 0.17, 0.3, { lean: 0.16 });
  capitals(m, "door", hang, "GATE 1", E * 0.585, 0.12, 0.4, { lean: 0.16 });
  capitals(m, "door", hang, "BOX OFFICE", E * 0.81, 0.17, 0.3, { lean: 0.16 });

  // The two brick towers on the street, each with a ribbed metal room on top.
  const BR = 22.2;
  for (const [s0, s1, h0, h1, back] of [
    [-29.4, -14.1, -22, -14.1, 37.6],
    [17.5, 32, 17.5, 26, 32.4],
  ]) {
    const F: V2[] = [
      [s0, back],
      [s0, 39],
      [s1, 39],
      [s1, s0 < 0 ? 30.8 : back],
    ];
    wall("brickNew", "wall", F, 12.8, BR, 0.1);
    wall("concrete", "raw", shift(F, 0.05), foot, 12.8, 0.2);
    top(
      "tar",
      "raw",
      [
        [s0, 39],
        [s1, 39],
        [s1, 30.8],
        [s0, 30.8],
      ],
      BR - 0.02,
    );
    wall("paint", "trim", shift(F, 0.08), BR - 0.05, BR + 0.22);
    if (s0 > 0)
      wall(
        "brickNew",
        "wall",
        [
          [s0, 30.8],
          [s0, 39],
        ],
        17.9,
        BR,
        0.1,
      );
    m.sid = own;
    box("vinyl", "trim", h0, h1, 30.8, 38.6, BR, 24.7, "tar", "roof");
    m.sid = brick;
    const f = frame(F[1], F[2], 0),
      L = s1 - s0;
    for (const x of [0.55, 0.56, 0.57])
      glazing(
        f,
        L * (s0 > 0 ? 0.62 : 0.6),
        L * (s0 > 0 ? 0.62 : 0.6) + 0.55,
        13.6 + (x - 0.55) * 270,
        14.9 + (x - 0.55) * 270,
        1,
        1,
        0.02,
      );
    if (s0 > 0) for (const x of [2.4, 6.4, 10.4]) louvre(f, x, 11.4, 1.3, 0.8);
  }
  // Between them, a hall with tall windows and a terrace on its roof, under a light canopy carried on leaning struts.
  const A = -14.1,
    Z = 17.5,
    deck = 18,
    fw = frame([A, 38.6], [Z, 38.6], 0),
    W = Z - A,
    bays = 5,
    bw = (W - 3) / bays;
  wall(
    "concrete",
    "raw",
    [
      [A, 38.65],
      [Z, 38.65],
    ],
    foot,
    12.8,
    0.2,
  );
  for (const x of [0, W - 1.5])
    m.quad(
      "concrete",
      "raw",
      fw.at(x, 12.8, 0.02),
      fw.at(x + 1.5, 12.8, 0.02),
      fw.at(x + 1.5, deck, 0.02),
      fw.at(x, deck, 0.02),
      0.15,
    );
  for (const [y0, y1] of [
    [12.75, 12.95],
    [15.9, deck],
  ])
    m.quad(
      "paint",
      "roof",
      fw.at(1.5, y0),
      fw.at(W - 1.5, y0),
      fw.at(W - 1.5, y1),
      fw.at(1.5, y1),
      0.08,
    );
  for (let k = 0; k < bays; k++) {
    const x = 1.5 + bw * k;
    m.quad(
      "paint",
      "roof",
      fw.at(x, 12.9),
      fw.at(x + 0.5, 12.9),
      fw.at(x + 0.5, 15.9),
      fw.at(x, 15.9),
    );
    m.quad(
      "paint",
      "roof",
      fw.at(x + bw - 0.5, 12.9),
      fw.at(x + bw, 12.9),
      fw.at(x + bw, 15.9),
      fw.at(x + bw - 0.5, 15.9),
    );
    m.sid = own;
    glazing(fw, x + 0.5, x + bw - 0.5, 12.95, 15.9, 5, 4);
    louvre(fw, x + bw / 2 - 0.5, 16.5, 1, 0.6);
    m.sid = brick;
  }
  for (const x of [1.5, W / 3, W / 1.5]) {
    m.quad(
      "dark",
      "raw",
      fw.at(x, 12.9, 0.012),
      fw.at(x + 0.02, 12.9, 0.012),
      fw.at(x + 0.02, deck, 0.012),
      fw.at(x, deck, 0.012),
    );
  }
  m.quad(
    "dark",
    "raw",
    fw.at(1.5, 16.95, 0.012),
    fw.at(W - 1.5, 16.95, 0.012),
    fw.at(W - 1.5, 16.97, 0.012),
    fw.at(1.5, 16.97, 0.012),
  );
  top(
    "concrete",
    "raw",
    [
      [A, 38.6],
      [Z, 38.6],
      [Z, 30.8],
      [A, 30.8],
    ],
    deck - 0.05,
  );
  m.box("paint", "trim", fw, 0, deck + 1, -0.1, W, 0.07, 0.07, "");
  for (let x = 0.1; x < W; x += 0.42)
    m.box("paint", "trim", fw, x, deck, -0.08, 0.035, 1, 0.035, "tbk");
  {
    const lid = (_: number, t: number) => 22.55 - (t - 31) * 0.1,
      q: V2[] = [
        [A + 0.2, 40.3],
        [Z - 3, 40.3],
        [Z - 0.2, 38.6],
        [Z - 0.2, 30.8],
        [A + 0.2, 30.8],
      ];
    top("paint", "trim", q, lid, 0.05);
    top("paint", "roof", q, (a, t) => lid(a, t) - 0.3, 0.45, false);
    wall(
      "paint",
      "trim",
      q.slice(0, 3),
      (a, t) => lid(a, t) - 0.34,
      (a, t) => lid(a, t) + 0.04,
    );
  }
  for (const s of [-7.6, 0.7, 6.1, 13.7]) {
    post("accent", P(s, 38.9, 12.6), P(s, 41.1, 24), 0.13);
    post("accent", P(s, 38.8, 12.6), P(s, 38.8, 21.7), 0.11);
    post("accent", P(s, 38.8, 20.6), P(s, 40.3, 20.6), 0.07, 6);
    m.box(
      "concrete",
      "raw",
      frame([s - 0.4, 38.65], [s + 0.4, 38.65], 0),
      0,
      ground(s, 40) - 0.4,
      0,
      0.8,
      13 - ground(s, 40) + 0.4,
      0.8,
      "kb",
      0.2,
    );
  }
  // The recess of the second gate, beside the north-east tower.
  {
    const a: V2 = [32, 32.4],
      c: V2 = [39.1, 28.9],
      f = frame(a, c, FLOOR),
      L = span(a, c);
    m.sid = own;
    glazing(f, 1, L - 1, 0.05, 2.9, 5, 2);
    for (const [x0, x1, y0, y1] of [
      [0, 1, -3, 5],
      [L - 1, L, -3, 5],
      [1, L - 1, 2.9, 5],
      [1, L - 1, -3, 0.05],
    ])
      m.quad("brickNew", "wall", f.at(x0, y0), f.at(x1, y0), f.at(x1, y1), f.at(x0, y1), 0.15);
    m.sid = brick;
    m.box("paint", "trim", f, -0.3, 3.35, 0, L + 0.6, 0.6, 2.4, "k");
    capitals(m, "door", (x) => ({ f, x }), "GATE 2", L * 0.5, 3.45, 0.4, {
      lean: 0.16,
      deep: 2.44,
    });
    out.all.doors.push({ at: f.at(L / 2, 0, 1), from: b.from, to: b.to });
  }

  // Steps up from the plaza, fanning out from the curve of the doors, with rails and planters.
  const low = Math.min(
      ...shift(PORCH, 8)
        .slice(4, 11)
        .map(([s, t]) => ground(s, t)),
    ),
    n = Math.round((FLOOR - low) / 0.17),
    rise = (FLOOR - low) / n,
    G = PORCH.slice(3),
    ring = (k: number) => shift(G, 3.2 + 0.33 * k);
  top("concrete", "raw", [...ring(0), ...[...shift(G, -0.6)].reverse()], FLOOR, 0.15);
  for (let k = 0; k < n; k++) {
    const a = ring(k),
      c = ring(k + 1),
      h = FLOOR - rise * (k + 1);
    wall("concrete", "raw", a, h, h + rise, 0.3);
    if (k < n - 1) top2(a, c, h);
  }
  function top2(a: V2[], c: V2[], h: number) {
    for (let i = 0; i + 1 < a.length; i++)
      m.quad(
        "concrete",
        "raw",
        P(...c[i], h),
        P(...c[i + 1], h),
        P(...a[i + 1], h),
        P(...a[i], h),
        0.15,
      );
  }
  const far = ring(n);
  for (const i of [0, G.length - 1]) {
    const e = i ? 1 : -1,
      near = shift(G, 0)[i],
      end = far[i],
      f = i ? frame(end, near, 0) : frame(near, end, 0),
      L = span(near, end);
    m.box(
      "concrete",
      "raw",
      f,
      0,
      low - 0.6,
      e > 0 ? 0 : 0,
      L,
      FLOOR + 0.75 - low + 0.6,
      0.4,
      "b",
      0.2,
    );
  }
  for (const i of [1, 2, 4, 5, 7, 8]) {
    if (i >= G.length) continue;
    const a = ring(0)[i],
      c = ring(n - 1)[i],
      up = P(...a, FLOOR + 0.95),
      dn = P(...c, low + 1.05),
      lead = P(...shift(G, 2.5)[i], FLOOR + 0.95);
    post("roof", up, dn, 0.03, 5);
    post("roof", lead, up, 0.03, 5);
    for (const [q, h] of [
      [a, FLOOR],
      [c, low + 0.1],
    ] as [V2, number][])
      post("roof", P(...q, h - 0.1), P(...q, h + 0.95), 0.03, 5);
    const mid2 = ring(Math.floor(n / 2))[i],
      hm = FLOOR - rise * Math.floor(n / 2);
    post("roof", P(...mid2, hm - 0.2), P(...mid2, hm + 0.95), 0.03, 5);
  }

  // The city's name in big letters, put up beside the arena in August 2026. Their height is a guess.
  if (b.to > 2026) {
    m.sid = row(1, 2026, b.to);
    const f = frame(
        ...([
          [-19.7, -75.7],
          [-23.7, -63],
        ].map(([x, y]) => [
          (x - C[0]) * U[0] + (y - C[1]) * U[1],
          (x - C[0]) * V[0] + (y - C[1]) * V[1],
        ]) as [V2, V2]),
        0,
      ),
      L = 13.3,
      g = Math.min(site.ground(-19.7, -75.7, b), site.ground(-23.7, -63, b));
    m.box("concrete", "raw", f, 0, g - 0.4, -1.1, L, 0.75, 1.2, "b", 0.2);
    capitals(m, "trim", (x) => ({ f, x }), "ST. JOHN’S", L / 2, g + 0.36, 2, {
      pen: 0.21,
      deep: 0.02,
      gap: 1.3,
    });
    capitals(
      m,
      "door",
      (x) => ({ f: new Frame(f.at(0, 0, -0.45), f.x, f.y, f.z), x }),
      "ST. JOHN’S",
      L / 2,
      g + 0.35,
      2,
      { pen: 0.26, deep: 0.44, gap: 1.3 },
    );
    m.sid = own;
  }

  // Lamp posts with two round heads.
  for (const [s, t] of [
    [-52, 38],
    [-34, 47],
    [-6, 44.4],
    [16, 44.4],
    [36, 42],
  ]) {
    const g = ground(s, t);
    post("sash", P(s, t, g - 0.2), P(s, t, g + 5.2), 0.075);
    for (const e of [-1, 1]) {
      post("sash", P(s, t, g + 4.95), P(s + e * 0.42, t, g + 4.95), 0.03, 5);
      post("sash", P(s + e * 0.46, t, g + 4.8), P(s + e * 0.46, t, g + 5.0), 0.3, 12);
      top(
        "paint",
        "sash",
        Array.from(
          { length: 10 },
          (_, k): V2 => [
            s + e * 0.46 + 0.3 * Math.cos((k * Math.PI) / 5),
            t + 0.3 * Math.sin((k * Math.PI) / 5),
          ],
        ),
        g + 5,
      );
    }
  }
  // The ramp along the street front, behind a wall with a rail.
  {
    const a = -23.5,
      z = 14,
      hi = 12.7,
      lo2 = ground(z, 42) + 0.15,
      h = (s: number) => hi + ((lo2 - hi) * (s - a)) / (z - a);
    m.quad("concrete", "raw", P(a, 42.3, hi), P(z, 42.3, lo2), P(z, 39, lo2), P(a, 39, hi), 0.15);
    wall(
      "concrete",
      "raw",
      [
        [a, 42.4],
        [z, 42.4],
      ],
      foot,
      (s) => h(s) + 0.25,
      0.2,
    );
    top(
      "concrete",
      "raw",
      [
        [a, 42.4],
        [z, 42.4],
        [z, 42.15],
        [a, 42.15],
      ],
      (s) => h(s) + 0.25,
    );
    wall(
      "concrete",
      "raw",
      [
        [a, 39],
        [a, 42.4],
      ],
      foot,
      hi + 0.25,
      0.2,
    );
    for (let s = a; s < z; s += 4.7) {
      const f = frame([s, 42.45], [s + 0.5, 42.45], 0);
      m.box(
        "concrete",
        "raw",
        f,
        0,
        ground(s, 43) - 0.4,
        -0.35,
        0.5,
        h(s) + 1.35 - ground(s, 43),
        0.4,
        "b",
        0.15,
      );
    }
    for (const e of [0.6, 1.05]) post("door", P(a, 42.25, hi + e), P(z, 42.25, lo2 + e), 0.03, 5);
  }

  // The name, by the years each was up.
  const names: [number, number, string][] = p.modern!.names ?? [];
  for (const [from, to, words] of names) {
    m.sid = row(1, from, to);
    const line = on(LOW);
    if (words.startsWith("mile one")) {
      const star: V2[] = [
          [9.23, 5.45],
          [9.67, 4.85],
          [10.84, 5.35],
          [9.89, 4.4],
          [9.99, 3.62],
          [9.07, 3.68],
          [7.43, 1.3],
          [8.5, 3.84],
          [7.65, 4.12],
          [8.82, 4.64],
        ],
        k = wide / 15,
        { f, x } = line(9 * k);
      heavy(m, "sash", line, "mile", 1.9 * k, 2.8, 1.3 * k);
      heavy(m, "sash", line, "one", 8.9 * k, 2.8, 1.3 * k);
      solid(
        m,
        "door",
        f,
        star.map(([a, c]): V2 => [x + (a - 9) * k, (c - 1.3) * 1.07 + 1.8]),
        [],
        0.22,
      );
      capitals(m, "sash", line, words.slice(9).toUpperCase(), 7.6 * k, 1.55, 0.44, {
        gap: words.length > 16 ? 5.4 : 6.6,
        pen: 0.24,
        deep: 0.1,
        squeeze: 1.05,
      });
    } else {
      const [one, two] = words.split("/");
      capitals(m, "door", line, one.toUpperCase(), wide / 2, 3.7, 1.35, {
        pen: 0.2,
        deep: 0.14,
        gap: 1.5,
        squeeze: 0.72,
      });
      if (two)
        capitals(m, "sash", line, two.toUpperCase(), wide / 2, 2.0, 0.8, {
          pen: 0.2,
          deep: 0.1,
          gap: 3,
        });
    }
  }
  m.sid = own;
  out.planes.push({ poly: p.poly, planes: [{ at: p.poly[0], into: [0, 1], base: 26, slope: 0 }] });
  out.top = Math.max(out.top, 33);
  out.floor = FLOOR;
  return FLOOR;
}
