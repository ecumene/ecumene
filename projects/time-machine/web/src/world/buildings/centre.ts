import type { Channel } from "../../engine/materials";
import type { Kit } from "./arena";
import { capitals, solid } from "./letters";
import { cross, Frame, unit, type V2, type V3 } from "./mesher";
import { tools } from "./tools";

/**
 * The Convention Centre between New Gower Street and Water Street, in its two states: as built with the arena in 2001, and as enlarged later (`stage` 2), when the
 * New Gower Street side got its dark front with an orange and a blue box. Outlines: air photograph of 2003 and today's map. Heights: the laser survey of 2020.
 * The harbour end follows pictures of the first building; the later walls all follow street pictures of 2016 and 2017. The first street front is a guess.
 */
const P = (x: number, y: number, h: number): V3 => [x, h, -y];
const outset = (path: V2[], d: number): V2[] =>
  path.map((p, i) => {
    const a = path[Math.max(0, i - 1)],
      b = path[Math.min(path.length - 1, i + 1)],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] + ((b[1] - a[1]) / L) * d, p[1] - ((b[0] - a[0]) / L) * d];
  });
/** East corner, south to north: the harbour front, the drum over the steps, the rounded brick corner, and the north side up to the walkway. */
const FRONT: V2[] = [
    [14.78, -241.51],
    [32.3, -209.92],
  ],
  DRUM: V2[] = [
    [26.38, -206.41],
    [27.97, -203.48],
    [28.29, -201.95],
    [28.21, -200.31],
    [27.64, -198.63],
    [26.73, -197.07],
    [25.7, -196],
    [24.47, -195.2],
  ],
  ROUND: V2[] = [
    [24.47, -195.2],
    [24.66, -192.8],
    [24.2, -190.82],
    [23.29, -188.98],
    [21.84, -187.54],
    [16.2, -184.3],
  ],
  NORTH: V2[] = [
    [16.2, -184.3],
    [9.93, -180.76],
    [5.14, -184.28],
    [2.82, -181.78],
    [0.22, -180.07],
    [-3.71, -178.97],
    [-2.9, -173.89],
    [-12.39, -168.5],
    [-13.93, -171.56],
    [-15.1, -173.05],
    [-18.52, -176.43],
    [-20.8, -177.31],
    [-22.02, -176.56],
    [-24.05, -179.68],
    [-22.81, -180.5],
  ];
const TOP = 20.5,
  FLOOR = 9.6;

export function centre({ m, site, b, p, out, row }: Kit): number {
  const own = m.sid,
    second = row(1),
    later = p.modern!.stage === 2,
    foot = (x: number, y: number) => site.ground(x, y, b) - 0.5,
    { wall, lid, frame, span, block, post, glazing, louvre } = tools(m, P, [0.434, 0, -0.901]);
  const panel = (
    f: Frame,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    ch: "wall" | "trim" | "door" | "shop" | "roof",
    z = 0,
  ) =>
    m.quad("paint", ch, f.at(x0, y0, z), f.at(x1, y0, z), f.at(x1, y1, z), f.at(x0, y1, z), 0.08);
  /** Joints of large panels. */
  const joints = (
    f: Frame,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    w: number,
    h: number,
    z = 0.012,
  ) => {
    for (let k = 1; y0 + h * k < y1 - 0.2; k++)
      m.quad(
        "dark",
        "raw",
        f.at(x0, y0 + h * k, z),
        f.at(x1, y0 + h * k, z),
        f.at(x1, y0 + h * k + 0.022, z),
        f.at(x0, y0 + h * k + 0.022, z),
      );
    for (let r = 0; y0 + h * r < y1 - 0.2; r++)
      for (let x = x0 + w * (r % 2 ? 1 : 0.5); x < x1 - 0.2; x += w)
        m.quad(
          "dark",
          "raw",
          f.at(x, y0 + h * r, z),
          f.at(x + 0.022, y0 + h * r, z),
          f.at(x + 0.022, Math.min(y1, y0 + h * (r + 1)), z),
          f.at(x, Math.min(y1, y0 + h * (r + 1)), z),
        );
  };

  // Red brick with two buff bands, and pale metal above it.
  const brick = (path: V2[], top: number, band = 0) => {
    if (later) {
      wall("concrete", "raw", path, foot, 6, 0.2);
      wall("paint", "wall", path, 6, top + 0.4, 0.06);
      for (let i = 0; i + 1 < path.length; i++)
        if (span(path[i], path[i + 1]) > 3)
          joints(
            frame(path[i], path[i + 1], 0),
            0,
            span(path[i], path[i + 1]),
            6,
            top + 0.4,
            2.6,
            0.95,
          );
      return;
    }
    wall("brickNew", "wall", path, foot, top - band, 0.12);
    if (band) wall("paint", "trim", path, top - band, top + 0.4, 0.06);
    for (const h of [11.2, 13])
      if (h < top - band) wall("brickNew", "shop", outset(path, 0.02), h, h + 0.35, 0.1);
  };
  const west: V2[] = later
    ? []
    : [
        [-22.81, -180.5],
        [-34.54, -199.65],
        [-39.5, -207.5],
        [-19.2, -218.7],
        [-19.2, -227],
        [0.8, -238.2],
        [5.5, -233.2],
        [14.78, -241.51],
      ];
  if (!later) brick(FRONT, TOP, 2.3);
  brick(ROUND, 15);
  brick(NORTH, TOP, 5.2);
  wall(
    "paint",
    "trim",
    [
      [32.3, -209.92],
      [8.4, -199.8],
      [16.2, -184.3],
    ],
    14.6,
    TOP + 0.4,
  );
  wall(
    "brickNew",
    "wall",
    [
      [32.3, -209.92],
      [26.38, -206.41],
    ],
    foot,
    14.6,
  );
  {
    const f = frame([8.4, -199.8], [16.2, -184.3], 0),
      L = span([8.4, -199.8], [16.2, -184.3]);
    glazing(f, 1, L - 1, 17.4, 19, 9, 1, 0.03);
  }
  {
    const f = frame(NORTH[5], NORTH[6], 0);
    glazing(f, 0.4, span(NORTH[5], NORTH[6]) - 0.4, 10, 19.4, 3, 8, 0.03);
  }
  for (let i = 1; i < 5; i++) {
    const f = frame(ROUND[i - 1], ROUND[i], 0);
    glazing(f, 0.1, span(ROUND[i - 1], ROUND[i]) - 0.1, 8.4, 13.2, 1, 4, 0.03);
  }

  // The drum over the entrance: dark glass, a round canopy, and a band of blue glass.
  m.sid = second;
  for (let i = 0; i + 1 < DRUM.length; i++) {
    const f = frame(DRUM[i], DRUM[i + 1], 0),
      L = span(DRUM[i], DRUM[i + 1]);
    glazing(f, 0, L, 9, 11.6, 1, 2, 0);
    m.glass(
      f.at(0, 12.2, 0),
      f.at(L, 12.2, 0),
      f.at(L, 14.4, 0),
      f.at(0, 14.4, 0),
      1,
      1,
      3,
      undefined,
      "accent",
    );
  }
  wall("paint", "trim", DRUM, foot, 9, 0.2);
  wall("paint", "trim", DRUM, 11.6, 12.2);
  wall("paint", "trim", DRUM, 14.4, 15.3);
  if (!later) {
    const rim = outset(DRUM, 1.7);
    wall("paint", "trim", rim, 11.75, 12.1);
    lid("paint", "trim", [...rim, ...[...DRUM].reverse()], 12.1);
    lid("paint", "trim", [...rim, ...[...DRUM].reverse()], 11.75, 0.4, false);
  }
  {
    const low = foot(33.5, -199) + 0.6,
      n = Math.max(2, Math.round((9 - low) / 0.17)),
      rise = (9 - low) / n,
      arc = DRUM.slice(1, 7),
      at = (k: number) => outset(arc, 1.8 + 0.36 * k);
    lid("concrete", "raw", [...at(0), ...[...outset(arc, -0.5)].reverse()], 9);
    for (let k = 0; k < n; k++) {
      wall("concrete", "raw", at(k), 9 - rise * (k + 1), 9 - rise * k, 0.3);
      lid("concrete", "raw", [...at(k + 1), ...[...at(k)].reverse()], 9 - rise * (k + 1), 0.15);
    }
    out.all.doors.push({ at: P(...outset(arc, 1.2)[2], 9), from: b.from, to: b.to });
  }

  // The harbour front: a wide arch, blue glass over a low arcade.
  if (!later) {
    const f = frame(FRONT[0], FRONT[1], 0),
      L = span(...(FRONT as [V2, V2])),
      g = Math.min(foot(16, -243), foot(34, -211)) + 0.5,
      xm = L * 0.45,
      r = 13,
      up = 8.6,
      spring = g + 1,
      n = 20,
      arcAt = (k: number, w: number): V2 => {
        const t = Math.PI * (1 - k / n);
        return [xm + (r + w) * Math.cos(t), spring + (up + w * 0.8) * Math.sin(t)];
      },
      inner = Array.from({ length: n + 1 }, (_, k) => arcAt(k, 0));
    const cut = spring + 2.9,
      pane = inner.filter(([, y]) => y >= cut);
    m.sid = second;
    m.face(
      "glass",
      "accent",
      [...pane].reverse().map(([x, y]) => f.at(x, y, 0.03)),
      f.z,
      f.at(0, 0),
      f.x,
      f.y,
    );
    {
      const b0 = m.buckets.get("glass")!,
        k = pane.length,
        v = b0.pos.length / 3 - k;
      for (let i = 0; i < k; i++) {
        const [x, y] = [...pane].reverse()[i];
        b0.uv[(v + i) * 2] = (x - xm + r) / 2;
        b0.uv[(v + i) * 2 + 1] = (y - cut) / 1.5;
        b0.pane.push((x - xm + r) / (2 * r), (y - cut) / (up - 2.9), 326, up - 2.9);
        b0.seed.push(4.2);
      }
    }
    for (let x = xm - r + 2; x < xm + r - 1; x += 2) {
      const h = spring + up * Math.sqrt(Math.max(0, 1 - ((x - xm) / r) ** 2));
      if (h > cut + 0.3) m.box("paint", "sash", f, x - 0.04, cut, 0.03, 0.08, h - cut, 0.06, "ktb");
    }
    for (const y of [cut + 1.6, cut + 3.4]) {
      const w = r * Math.sqrt(Math.max(0, 1 - ((y - spring) / up) ** 2));
      m.box("paint", "sash", f, xm - w, y, 0.03, 2 * w, 0.08, 0.06, "klr");
    }
    m.sid = own;
    for (let k = 0; k < n; k++) {
      const [a, c, d, e] = [arcAt(k, 0), arcAt(k + 1, 0), arcAt(k + 1, 0.9), arcAt(k, 0.9)];
      m.quad(
        "brickNew",
        "shop",
        f.at(...a, 0.2),
        f.at(...c, 0.2),
        f.at(...d, 0.2),
        f.at(...e, 0.2),
        0.1,
      );
      m.quad(
        "brickNew",
        "shop",
        f.at(...a, 0),
        f.at(...c, 0),
        f.at(...c, 0.2),
        f.at(...a, 0.2),
        0.3,
      );
      m.quad(
        "brickNew",
        "shop",
        f.at(...e, 0.2),
        f.at(...d, 0.2),
        f.at(...d, 0),
        f.at(...e, 0),
        0.2,
      );
    }
    const bays = 8,
      bw = (2 * r - 2.4) / bays;
    for (let k = 0; k < bays; k++) {
      const x = xm - r + 1.2 + bw * k,
        h = 2.0,
        c = Array.from(
          { length: 7 },
          (_, i): V2 => [
            x + bw / 2 - (bw / 2 - 0.35) * Math.cos((i * Math.PI) / 6),
            g + h + 0.5 * Math.sin((i * Math.PI) / 6),
          ],
        );
      solid(m, "raw", f, [[x + 0.35, g], [x + bw - 0.35, g], ...[...c].reverse()], [], 0.02);
      m.face(
        "dark",
        "raw",
        [
          f.at(x + 0.35, g, 0.03),
          f.at(x + bw - 0.35, g, 0.03),
          ...[...c].reverse().map(([a, e]) => f.at(a, e, 0.03)),
        ],
        f.z,
        f.at(0, 0),
        f.x,
        f.y,
      );
      m.box("iron", "raw", f, x + 0.35, g + 0.9, 0.03, bw - 0.7, 0.05, 0.05, "");
      for (let q = x + 0.5; q < x + bw - 0.4; q += 0.22)
        m.box("iron", "raw", f, q, g, 0.03, 0.025, 0.95, 0.03, "tbk");
    }
    m.box("brickNew", "shop", f, xm - r + 0.4, cut - 0.35, 0, 2 * r - 0.8, 0.35, 0.12, "k", 0.15);
    // The tall slab with the name, wide in the middle and narrow at both ends.
    const E = L + 0.9,
      s: V2[] = [
        [E - 2, g - 0.5],
        [E, g - 0.5],
        [E, 23.2],
        [E - 2, 23.2],
        [E - 3.6, 18.4],
        [E - 4.7, 14.5],
        [E - 6.1, 10.4],
        [E - 3.8, 7.1],
      ],
      F = new Frame(f.at(0, 0, 0.1), f.x, f.y, f.z);
    m.sid = second;
    const depth = 2.3;
    m.face(
      "paint",
      "trim",
      s.map(([x, y]) => F.at(x, y, depth)),
      F.z,
      F.at(0, 0),
      F.x,
      F.y,
      () => 0.06,
    );
    m.face(
      "paint",
      "trim",
      [...s].reverse().map(([x, y]) => F.at(x, y, 0)),
      [-F.z[0], 0, -F.z[2]],
      F.at(0, 0),
      F.x,
      F.y,
      () => 0.06,
    );
    s.forEach((a, i) => {
      const c = s[(i + 1) % s.length];
      m.quad(
        "paint",
        "trim",
        F.at(...a, depth),
        F.at(...a, 0),
        F.at(...c, 0),
        F.at(...c, depth),
        0.08,
      );
    });
    joints(F, E - 1.95, E, g, 23, 1.2, 1.2, depth + 0.012);
    const G = new Frame(F.at(0, 0, depth), F.x, F.y, F.z);
    for (let k = 0; k < 3; k++)
      solid(
        m,
        "door",
        G,
        [
          [E - 4 + k * 0.85, 11],
          [E - 3.25 + k * 0.85, 11],
          [E - 3.15 + k * 0.85, 11.6 + k * 0.08],
          [E - 3.55 + k * 0.85, 12.1 + k * 0.08],
        ],
        [],
        0.05,
      );
    capitals(m, "door", (x) => ({ f: G, x }), "ST. JOHN'S", E - 2.75, 10.05, 0.72, {
      squeeze: 0.62,
      pen: 0.18,
    });
    capitals(m, "door", (x) => ({ f: G, x }), "CONVENTION CENTRE", E - 2.75, 9.4, 0.36, {
      squeeze: 0.66,
    });
    m.sid = own;
  }

  if (!later) {
    brick(west, TOP, 5.2);
    const f = frame(west[0], west[1], 0),
      L = span(west[0], west[1]);
    glazing(f, 1.5, L - 1.5, 16, 17.6, 12, 1, 0.03);
    glazing(f, 5, 11, FLOOR, 12.6, 4, 2, 0.03);
    {
      const q = frame(west[2], west[3], 0),
        W = span(west[2], west[3]);
      louvre(q, W * 0.3, 16.4, 3, 1.6);
    }
    lid(
      "tar",
      "roof",
      [...FRONT, [8.4, -199.8], [16.2, -184.3], ...NORTH.slice(1), ...west.slice(1, -1)],
      TOP,
    );
  } else {
    // The dark front of the enlargement along New Gower Street, north to south.
    const S = m.sid,
      flat = (a: V2, c: V2, top: number, base = 3.8) => {
        const f = frame(a, c, 0),
          L = span(a, c);
        wall("paint", "door", [a, c], base ? 9.9 + base : foot, top);
        if (base) {
          wall("concrete", "raw", [a, c], foot, 9.9, 0.2);
          glazing(f, 0.02, L - 0.02, 9.9, 9.9 + base, Math.max(1, Math.round(L / 1.1)), 1, -0.05);
        }
        joints(f, 0, L, 9.9 + base, top, 2.6, 0.95);
        return { f, L };
      };
    const q: V2[] = [
      [-22.81, -180.5],
      [-34.54, -199.65],
      [-39.05, -197.08],
      [-45.48, -207.03],
      [-47.08, -206.42],
      [-52.49, -214.33],
      [-51.19, -215.79],
      [-56.1, -222.82],
      [-53.45, -224.82],
      [-57.37, -230.57],
      [-58.93, -229.18],
      [-64.39, -238.14],
      [-61.64, -240.37],
      [-66.46, -249.15],
      [-67.43, -249.5],
      [-66.21, -256.31],
      [-64.13, -256.11],
      [-61.71, -257.98],
      [-63.36, -261.38],
      [-58.98, -264.4],
      [-51.53, -268.8],
      [-49.68, -266.85],
      [-40.65, -271.77],
      [-34.57, -269.4],
      [-34.34, -270.06],
      [-22.8, -266.34],
      [-22.78, -265.13],
      [-7.5, -259.45],
      [5.27, -252.39],
      [6.45, -253.43],
      [17.2, -244.5],
      [14.78, -241.51],
    ];
    m.sid = second;
    const main = flat(q[0], q[1], 18.7, 4.2);
    capitals(
      m,
      "trim",
      (x) => ({ f: main.f, x }),
      "ST. JOHN'S CONVENTION CENTRE",
      main.L * 0.52,
      16.2,
      1.0,
      { pen: 0.19, deep: 0.1, squeeze: 0.8 },
    );
    for (let k = 0; k < 2; k++)
      out.all.doors.push({
        at: main.f.at(main.L * (0.5 + 0.25 * k), site.ground(-30, -192, b), 1),
        from: b.from,
        to: b.to,
      });
    {
      const f = frame(q[2], q[3], 0),
        L = span(q[2], q[3]);
      wall("concrete", "raw", [q[2], q[3]], foot, 9.9);
      glazing(f, 0, L, 9.9, TOP - 0.3, 9, 6, -0.02);
      wall("paint", "sash", [q[2], q[3]], TOP - 0.3, TOP + 0.3);
      wall("paint", "door", [q[1], q[2]], 9, TOP);
    }
    // Porch: folded dark plates on two thick legs.
    {
      const c: V2[] = [
          [-45.4, -193.9],
          [-40.2, -183.1],
          [-30.3, -187.9],
          [-35.5, -198.7],
        ].reverse() as V2[],
        h = (x: number, y: number) => 14.6 + 0.09 * (x + 30.3) * -1 * 0.6 + 0.02 * (y + 190);
      lid("paint", "door", c, (x, y) => h(x, y) + 0.7);
      lid("paint", "door", c, h, 0.35, false);
      wall("paint", "door", [...c].reverse().concat([c[3]]).reverse(), h, (x, y) => h(x, y) + 0.7);
      for (const [x, y] of [
        [-40.5, -192.5],
        [-37.8, -187.2],
      ])
        post("door", P(x, y, foot(x, y)), P(x, y, 14.9), 0.75, 10);
    }
    /** A box that leans out: narrower at its foot than at its top. */
    const boxed = (a: V2, c: V2, back: V2[], top: number, ch: "wall" | "shop") => {
      const f = frame(a, c, 0),
        L = span(a, c),
        g = Math.min(foot(...a), foot(...c)),
        lean = 0.9,
        pts: V2[] = [
          [lean, g],
          [L - lean, g],
          [L, top],
          [0, top],
        ];
      m.face(
        "paint",
        ch,
        pts.map(([x, y]) => f.at(x, y, 0)),
        f.z,
        f.at(0, 0),
        f.x,
        f.y,
        () => 0.08,
      );
      m.quad(
        "paint",
        ch,
        f.at(lean, g, -3),
        f.at(lean, g, 0),
        f.at(0, top, 0),
        f.at(0, top, -3),
        0.1,
      );
      m.quad(
        "paint",
        ch,
        f.at(L - lean, g, 0),
        f.at(L - lean, g, -3),
        f.at(L, top, -3),
        f.at(L, top, 0),
        0.1,
      );
      lid("paint", ch, [a, c, ...back], top);
      joints(f, lean, L - lean, 13.8, top, 2.6, 0.95);
      return { f, L, g };
    };
    {
      const { f, L } = boxed(
        q[4],
        q[5],
        [
          [-49.5, -216.4],
          [-44.1, -208.5],
        ],
        21.6,
        "wall",
      );
      panel(f, L * 0.3, L * 0.82, 13.2, 18.4, "shop", 0.05);
      m.glass(
        f.at(L * 0.35, 13.8, 0.08),
        f.at(L * 0.77, 13.8, 0.08),
        f.at(L * 0.77, 17.9, 0.08),
        f.at(L * 0.35, 17.9, 0.08),
        1,
        1,
        3,
        undefined,
        "accent",
      );
      glazing(f, L * 0.28, L * 0.8, FLOOR, 12.9, 4, 2, 0.03);
    }
    flat(q[6], q[7], 20.2, 3.6);
    flat(q[8], q[9], 20.2, 3.6);
    {
      const { f, L } = boxed(
          q[10],
          q[11],
          [
            [-61.4, -240],
            [-55.9, -231],
          ],
          21.8,
          "shop",
        ),
        F = (y: number, x: number) => new Frame(f.at(x, y, 0), [0, -1, 0], f.x, f.z),
        x = L * 0.66;
      glazing(f, L * 0.42, L * 0.72, FLOOR, 13.2, 3, 1, 0.03);
      (["S", "J", "C", "C"] as const).forEach((c, i) => {
        m.sid = i < 2 ? row(2 + i) : second;
        capitals(
          m,
          i < 2 ? "wall" : "trim",
          () => ({ f: F(20.6 - i * 1.5, x - 0.8), x: 0 }),
          c,
          0,
          0,
          1.7,
          { pen: 0.2, deep: 0.14, squeeze: 0.95 },
        );
      });
      m.sid = second;
    }
    {
      const { f, L } = flat(q[12], q[13], 20.2, 3.6);
      louvre(f, L * 0.2, 15.2, 4.2, 2.6);
    }
    // The glass box at the south-west corner.
    for (const [i, n] of [
      [13, 1],
      [14, 5],
      [15, 2],
    ]) {
      const f = frame(q[i], q[i + 1], 0),
        L = span(q[i], q[i + 1]);
      wall("concrete", "raw", [q[i], q[i + 1]], foot, 9.6);
      glazing(f, 0, L, 9.6, 14.6, n, 1, 0);
      glazing(f, 0, L, 14.9, TOP, n, 3, 0.25);
      m.box("paint", "sash", f, 0, 14.6, 0, L, 0.3, 0.5, "k");
      wall("paint", "sash", [q[i], q[i + 1]], TOP, TOP + 0.25);
    }
    for (let i = 16; i < 24; i++) flat(q[i], q[i + 1], TOP, 0);
    harbour(q);
    m.sid = S;
    lid(
      "tar",
      "roof",
      [...FRONT, [8.4, -199.8], [16.2, -184.3], ...NORTH.slice(1), ...q.slice(1, -1)],
      TOP - 0.05,
    );
    wall(
      "paint",
      "trim",
      [
        [-34.54, -199.65],
        [-28.5, -203],
        [-17, -184],
        [-22.81, -180.5],
      ].reverse() as V2[],
      18.6,
      TOP,
    );
  }
  /** The later walls on Waldegrave Street and Water Street. In the first set of colours: brown-grey (wall), silver (trim), orange (door), blue-grey (shop), window frames (sash). */
  function harbour(q: V2[]) {
    m.sid = own;
    /** A wall whose head stands out over the street, on a concrete base. Gives the axes of its face. */
    const leaning = (
      a: V2,
      c: V2,
      h0: number,
      head: number,
      by: number,
      ch: Channel,
      back = 2.6,
    ) => {
      const f = frame(a, c, 0),
        L = span(a, c),
        g = Math.min(foot(...a), foot(...c)),
        up = unit([f.z[0] * by, head - h0, f.z[2] * by] as V3),
        G = new Frame(f.at(0, h0, 0), f.x, up, cross(f.x, up));
      if (h0 > g)
        for (const [x0, x1, z0, z1] of [
          [0, L, 0, 0],
          [0, 0, -back, 0],
          [L, L, 0, -back],
        ])
          m.quad(
            "concrete",
            "raw",
            f.at(x0, g, z0),
            f.at(x1, g, z1),
            f.at(x1, h0, z1),
            f.at(x0, h0, z0),
            0.2,
          );
      m.quad(
        "paint",
        ch,
        f.at(0, h0, 0),
        f.at(L, h0, 0),
        f.at(L, head, by),
        f.at(0, head, by),
        0.06,
      );
      m.quad(
        "paint",
        ch,
        f.at(0, h0, -back),
        f.at(0, h0, 0),
        f.at(0, head, by),
        f.at(0, head, -back),
        0.1,
      );
      m.quad(
        "paint",
        ch,
        f.at(L, h0, 0),
        f.at(L, h0, -back),
        f.at(L, head, -back),
        f.at(L, head, by),
        0.1,
      );
      m.quad(
        "paint",
        ch,
        f.at(L, TOP - 0.2, -back),
        f.at(0, TOP - 0.2, -back),
        f.at(0, head, -back),
        f.at(L, head, -back),
        0.1,
      );
      m.quad(
        "dark",
        "raw",
        f.at(0, head, by),
        f.at(L, head, by),
        f.at(L, head, -back),
        f.at(0, head, -back),
      );
      return { f, G, L, H: Math.hypot(head - h0, by) };
    };
    // The blue-grey block and the long bowed wall over the garage, from New Gower Street down to Water Street.
    {
      const { G, L, H } = leaning(
        q[24],
        q[25],
        Math.min(foot(...q[24]), foot(...q[25])),
        21.4,
        1.5,
        "shop",
      );
      joints(G, 0, L, 0, H, 2.6, 0.95);
      for (const x of [2.4, 6]) louvre(G, x, H - 7.2, 2.9, 4.3);
      glazing(G, 0.3, 1.4, 2, 7.5, 1, 4, 0.03);
      flat2([q[25], q[26]], foot, TOP);
    }
    function flat2(path: V2[], low: number | ((x: number, y: number) => number), head: number) {
      wall("paint", "wall", path, low, head, 0.06);
      for (let i = 0; i + 1 < path.length; i++)
        joints(
          frame(path[i], path[i + 1], 0),
          0,
          span(path[i], path[i + 1]),
          typeof low === "number" ? low : 9,
          head,
          2.6,
          0.95,
        );
    }
    {
      const path = q.slice(26, 29),
        far = span(path[0], path[1]),
        all = far + span(path[1], path[2]),
        piece = (x0: number, x1: number, put: (f: Frame, a: number, c: number) => void) => {
          if (x0 < far) put(frame(path[0], path[1], 0), x0, Math.min(x1, far));
          if (x1 > far) put(frame(path[1], path[2], 0), Math.max(x0, far) - far, x1 - far);
        },
        mouth = 10.9;
      flat2(path, 8.5, TOP);
      piece(0, mouth, (f, a, c) =>
        m.quad(
          "concrete",
          "raw",
          f.at(a, 3, 0),
          f.at(c, 3, 0),
          f.at(c, 8.5, 0),
          f.at(a, 8.5, 0),
          0.2,
        ),
      );
      piece(mouth, all, (f, a, c) => {
        m.quad(
          "dark",
          "raw",
          f.at(a, 3, -1.6),
          f.at(c, 3, -1.6),
          f.at(c, 8.5, -1.6),
          f.at(a, 8.5, -1.6),
        );
        m.quad(
          "concrete",
          "raw",
          f.at(a, 8.5, 0),
          f.at(c, 8.5, 0),
          f.at(c, 8.5, -1.6),
          f.at(a, 8.5, -1.6),
          0.4,
        );
      });
      for (const x of [mouth, 17.6, 24.3, all - 0.6])
        piece(x, x + 0.6, (f, a) =>
          m.box("concrete", "raw", f, a, 3, -0.9, 0.6, 5.5, 0.92, "b", 0.2),
        );
      piece(0, 9.8, (f, a, c) => {
        m.quad(
          "metal",
          "raw",
          f.at(a, 5, 0.14),
          f.at(c, 5, 0.14),
          f.at(c, 9.1, 0.14),
          f.at(a, 9.1, 0.14),
          0.05,
        );
        m.quad(
          "metal",
          "raw",
          f.at(c, 5, 0.14),
          f.at(c, 5, 0),
          f.at(c, 9.1, 0),
          f.at(c, 9.1, 0.14),
        );
        for (let y = 5.2; y < 9; y += 0.3)
          for (let x = a; x < c - 0.3; x += 0.6)
            m.quad(
              "dark",
              "raw",
              f.at(x, y + 0.07 * Math.sin(x * 1.7 + y), 0.15),
              f.at(Math.min(c, x + 0.6), y + 0.07 * Math.sin((x + 0.6) * 1.7 + y), 0.15),
              f.at(Math.min(c, x + 0.6), y + 0.03 + 0.07 * Math.sin((x + 0.6) * 1.7 + y), 0.15),
              f.at(x, y + 0.03 + 0.07 * Math.sin(x * 1.7 + y), 0.15),
            );
      });
      piece(12.6, all - 0.6, (f, a, c) =>
        glazing(f, a, c, 10, 12, Math.max(1, Math.round((c - a) / 1.4)), 2, 0.03),
      );
      for (let k = 0; k < 5; k++)
        piece(1.9 + k * 1.55, 2.5 + k * 1.55, (f, a, c) => glazing(f, a, c, 9.7, 16.8, 1, 4, 0.03));
    }
    // The orange wall on the corner, with the name.
    {
      const { G, L, H } = leaning(q[29], q[30], 5.9, 21.4, 0.8, "door", 4);
      wall("paint", "door", [q[28], q[29]], foot, 21.4);
      joints(G, 0, L, 0, H, 2, 0.62);
      glazing(G, 0.25, 2.9, 3.7, 11.9, 2, 6, 0.03);
      const at = (x: number) => ({ f: G, x });
      (["S", "J", "C", "C"] as const).forEach((c, i) => {
        m.sid = i < 2 ? row(2 + i) : second;
        capitals(m, i < 2 ? "wall" : "door", at, c, 4.85 + i * 1.22, 9.5, 1.7, {
          pen: 0.24,
          deep: 0.16,
          squeeze: 0.8,
        });
      });
      m.sid = second;
      ["ST. JOHN'S", "CONVENTION", "CENTRE"].forEach((t, i) =>
        capitals(m, "door", at, t, 4.3, 8.1 - i * 0.92, 0.66, {
          pen: 0.24,
          deep: 0.12,
          squeeze: 0.86,
          gap: 1.5,
          start: true,
        }),
      );
      m.sid = own;
    }
    // Glass bay, brown wall with a tall window, and the silver corner with an iceberg drawn in dots.
    const [a, c] = FRONT as [V2, V2],
      L = span(a, c),
      u: V2 = [(c[0] - a[0]) / L, (c[1] - a[1]) / L],
      pt = (s: number, z: number): V2 => [a[0] + u[0] * s + u[1] * z, a[1] + u[1] * s - u[0] * z],
      f = frame(a, c, 0),
      ground = Math.min(foot(...pt(4, 2)), foot(...pt(30, 2)));
    wall("paint", "door", [q[30], pt(1.9, 0)], foot, 21.4);
    {
      const bay = [pt(1.9, 0), pt(2.1, 1.3), pt(8.9, 1.1), pt(9.6, -0.4)];
      wall("concrete", "raw", bay, foot, 6.1, 0.2);
      wall("paint", "sash", bay, 8.8, 10);
      wall("paint", "sash", bay, 20.4, 20.7);
      lid("paint", "sash", bay, 20.7);
      for (let i = 0; i < 3; i++) {
        const g = frame(bay[i], bay[i + 1], 0),
          W = span(bay[i], bay[i + 1]),
          n = Math.max(1, Math.round(W / 1.6));
        glazing(g, 0, W, 6.1, 8.8, n, 1, 0);
        glazing(g, 0, W, 10, 20.4, n, 6, 0);
      }
    }
    flat2([pt(9.6, -0.4), pt(21.4, -0.4)], 6, TOP);
    wall("concrete", "raw", [pt(9.6, -0.4), pt(21.4, -0.4)], foot, 6, 0.2);
    glazing(new Frame(f.at(0, 0, -0.4), f.x, f.y, f.z), 13, 19.6, 9.7, 17.4, 3, 5, 0.03);
    {
      const { G, L: W, H } = leaning(pt(21.4, 0.5), pt(L + 0.6, 0.5), 4.7, 21.5, 1, "trim", 3.4);
      joints(G, 0, W, 0, H, 2.6, 0.95);
      m.quad(
        "dark",
        "raw",
        G.at(2, 0.05, 0.01),
        G.at(W - 2.6, 0.05, 0.01),
        G.at(W - 2.6, 3.6, 0.01),
        G.at(2, 3.6, 0.01),
      );
      glazing(G, 2, W - 2.6, 0.1, 3.6, 7, 1, 0.05);
      out.all.doors.push({ at: P(...pt(28, 2), foot(...pt(28, 2)) + 0.5), from: b.from, to: b.to });
      const top = (x: number) => {
        const T: V2[] = [
          [1.4, 6.6],
          [2.6, 8.7],
          [3.8, 11.6],
          [5, 13.1],
          [6, 11.6],
          [7.4, 14],
          [8.8, 12.2],
          [9.8, 9.6],
          [11.4, 8.2],
          [12.6, 6.6],
        ];
        let i = 1;
        while (i < T.length - 1 && T[i][0] < x) i++;
        return x < T[0][0] || x > T.at(-1)![0]
          ? 0
          : T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (x - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
      };
      for (let y = 5.5; y < 14.7; y += 0.34)
        for (let x = 0.5 + (Math.round(y / 0.34) % 2) * 0.17; x < W - 0.4; x += 0.34) {
          const h = top((x * 13.6) / W),
            berg = y < h && y > 6.7,
            r =
              y < 6.7
                ? 0.125
                : berg
                  ? (x * 2.1 + y * 1.3) % 3 < 0.9
                    ? 0.075
                    : 0.03
                  : 0.095 + 0.025 * Math.sin(x * 1.9 + y);
          m.quad(
            "paint",
            "sash",
            G.at(x - r, y - r, 0.02),
            G.at(x + r, y - r, 0.02),
            G.at(x + r, y + r, 0.02),
            G.at(x - r, y + r, 0.02),
          );
        }
    }
    // Steps from the pavement up to the door in the bay.
    {
      const g = ground + 0.5,
        n = Math.max(3, Math.round((6.1 - g) / 0.17)),
        s0 = 9.8;
      m.box("concrete", "raw", f, 7.6, g - 0.5, 0, s0 - 7.6, 6.6 - g, 2.6, "b", 0.15);
      for (let k = 0; k < n; k++)
        m.box(
          "concrete",
          "raw",
          f,
          s0 + k * 0.32,
          g - 0.5,
          0,
          0.32,
          6.1 - ((6.1 - g) * (k + 1)) / n - g + 0.5,
          2.6,
          "bk",
          0.15,
        );
      for (const z of [0.2, 2.5]) {
        post("sash", f.at(7.7, 7.05, z), f.at(s0, 7.05, z), 0.03, 5);
        post("sash", f.at(s0, 7.05, z), f.at(s0 + n * 0.32, g + 0.95, z), 0.03, 5);
        for (const x of [7.7, s0]) post("sash", f.at(x, 6.1, z), f.at(x, 7.05, z), 0.03, 5);
        post("sash", f.at(s0 + n * 0.32, g, z), f.at(s0 + n * 0.32, g + 0.95, z), 0.03, 5);
      }
      out.all.doors.push({ at: f.at(9, 6.1, 1.8), from: b.from, to: b.to });
    }
    m.sid = second;
  }
  // Fans and air handling on the roof.
  for (const r of [
    [
      [-14, -190],
      [-6, -194.5],
      [-7.5, -197],
      [-15.5, -192.5],
    ],
    [
      [-13, -223.5],
      [6, -234.5],
      [4.5, -237.5],
      [-14.5, -226.5],
    ],
    ...(later
      ? [
          [
            [-46, -259],
            [-37, -264],
            [-40, -269.5],
            [-49, -264.5],
          ],
        ]
      : []),
  ] as V2[][])
    block("vinyl", "trim", [...r].reverse(), TOP - 0.2, TOP + 2.4, "tar", "roof");
  lid(
    "tar",
    "roof",
    [[26.38, -206.41], ...DRUM.slice(1), ...ROUND.slice(1), [8.4, -199.8], [32.3, -209.92]],
    14.6,
  );
  out.planes.push({ poly: p.poly, planes: [{ at: p.poly[0], into: [0, 1], base: TOP, slope: 0 }] });
  out.top = Math.max(out.top, 24);
  out.floor = FLOOR;
  return FLOOR;
}
