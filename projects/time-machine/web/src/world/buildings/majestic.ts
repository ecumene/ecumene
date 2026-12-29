import type { Kit } from "./arena";
import { capitals, solid } from "./letters";
import { Frame, type V2, type V3 } from "./mesher";
import { tools } from "./tools";

/**
 * The Majestic Theatre, on the point between Duckworth Street and New Gower Street. Its outline is today's map's and its heights come from the laser survey of 2020.
 * The pilasters, windows and dome follow photographs of about 1950, 1977, 2005 and 2023. The shop windows of the first years and all colours before 2003 are guesses.
 */
const P = (x: number, y: number, h: number): V3 => [x, h, -y];
/** Middle of the eight-sided tower, half its width, the ledge over the ground floor, the foot of the tower's cornice, and the hall's wall head. */
const T: V2 = [97.4, 89.1],
  HALF = 3.15,
  LEDGE = 18.4,
  EAVES = 29.1,
  HEAD = 26.7;
const ring = (a: number): V2[] =>
  Array.from({ length: 8 }, (_, k) => {
    const g = ((-153.5 + 45 * k) * Math.PI) / 180,
      r = a / Math.cos(Math.PI / 8);
    return [T[0] + r * Math.cos(g), T[1] + r * Math.sin(g)];
  });
const HALL: V2[] = [
  [99.79, 88.06],
  [100.35, 87.35],
  [123.3, 105.4],
  [118.1, 113.7],
  [105.5, 119.2],
  [95, 91.6],
  [95.84, 91.28],
];
const DOME: V2[] = [
  [3.5, 29.75],
  [3.44, 30.4],
  [3.05, 31.3],
  [2.3, 32],
  [1.2, 32.42],
  [0.05, 32.55],
];
const FLOOR = 15;

export function majestic({ m, site, b, p, out, row }: Kit): number {
  const own = m.sid,
    foot = (x: number, y: number) => site.ground(x, y, b) - 0.5,
    { wall, lid, frame, span, glazing } = tools(m, P, [0.786, 0, -0.618]);
  /** What follows shows only in these years. */
  const during = (from: number, to: number, make: () => void, unit = 0) => {
    const a = Math.max(from, b.from),
      z = Math.min(to, b.to);
    if (a < z) {
      m.sid = row(unit, a, z);
      make();
      m.sid = own;
    }
  };
  const outset = (path: V2[], d: number): V2[] =>
    path.map((q, i) => {
      const a = path[Math.max(0, i - 1)],
        c = path[Math.min(path.length - 1, i + 1)],
        n = (u: V2, v: V2): V2 => {
          const L = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
          return [(v[1] - u[1]) / L, -(v[0] - u[0]) / L];
        },
        e = n(a, q),
        f = n(q, c),
        k = i && i < path.length - 1 ? 1 + e[0] * f[0] + e[1] * f[1] : 1,
        s: V2 = i === 0 ? f : i === path.length - 1 ? e : [(e[0] + f[0]) / k, (e[1] + f[1]) / k];
      return [q[0] + s[0] * d, q[1] + s[1] * d];
    });
  /** A moulding along the head of a wall. */
  const cornice = (path: V2[], h0: number, h1: number, d: number) => {
    const o = outset(path, d);
    wall("paint", "trim", o, h0 + (h1 - h0) * 0.4, h1, 0.05);
    wall("paint", "trim", outset(path, d * 0.55), h0, h0 + (h1 - h0) * 0.4, 0.15);
    for (let i = 0; i + 1 < path.length; i++) {
      m.quad(
        "paint",
        "trim",
        P(...o[i], h1),
        P(...o[i + 1], h1),
        P(...path[i + 1], h1),
        P(...path[i], h1),
        0.1,
      );
      m.quad(
        "paint",
        "trim",
        P(...path[i], h0 + (h1 - h0) * 0.4),
        P(...path[i + 1], h0 + (h1 - h0) * 0.4),
        P(...o[i + 1], h0 + (h1 - h0) * 0.4),
        P(...o[i], h0 + (h1 - h0) * 0.4),
        0.4,
      );
    }
  };
  const sash = (f: Frame, x: number, y: number, w: number, h: number) => {
    glazing(f, x - w / 2, x + w / 2, y, y + h, w > 1.2 ? 2 : 1, 2, 0.02);
    m.box("paint", "trim", f, x - w / 2 - 0.12, y - 0.1, 0, 0.12, h + 0.2, 0.09, "k");
    m.box("paint", "trim", f, x + w / 2, y - 0.1, 0, 0.12, h + 0.2, 0.09, "k");
    m.box("paint", "trim", f, x - w / 2 - 0.16, y + h, 0, w + 0.32, 0.16, 0.12, "k");
    m.box("paint", "trim", f, x - w / 2 - 0.16, y - 0.16, 0, w + 0.32, 0.1, 0.14, "k");
  };

  // The hall: boards between flat pilasters, eight bays on each street.
  const DUCK = 1,
    GOWER = 4;
  wall("clapboard", "wall", HALL, (x, y) => Math.max(LEDGE, foot(x, y)), HEAD + 0.4, 0.06);
  lid("tar", "raw", HALL, HEAD + 0.3);
  cornice(HALL.slice(1, -1), HEAD, HEAD + 0.6, 0.42);
  // Below the ledge on the other sides, where the ground falls away: the same boards at first, later the ground floor's brick.
  {
    const rest = [...HALL.slice(DUCK + 1), HALL[0]],
      low = (x: number, y: number) => Math.min(LEDGE - 0.05, foot(x, y));
    during(b.from, 1990, () => wall("clapboard", "wall", rest, low, LEDGE));
    during(1990, 2023, () => wall("brickNew", "shop", rest, low, LEDGE));
    during(2023, 2100, () => wall("brickPaint", "shop", rest, low, LEDGE));
  }
  for (const side of [DUCK, GOWER]) {
    const a = HALL[side],
      c = HALL[side + 1],
      f = frame(a, c, 0),
      L = span(a, c),
      low = (x: number) => {
        const u = x / L;
        return Math.max(LEDGE, foot(a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u));
      };
    for (let k = 0; k <= 8; k++) {
      const x = Math.min(L - 0.5, (L * k) / 8),
        h = low(x);
      m.box("paint", "trim", f, x, h, 0, 0.5, HEAD - h, 0.1, "kb");
      m.box("paint", "trim", f, x - 0.08, HEAD - 0.35, 0, 0.66, 0.35, 0.16, "k");
    }
    for (let x = 0.3; x < L; x += 0.62)
      m.box("paint", "trim", f, x, HEAD + 0.02, 0, 0.16, 0.22, 0.2, "kt");
    // Tall windows in some of the bays. The rebuilding of 2023 boarded them over.
    during(b.from, 2023, () => {
      for (const k of side === DUCK ? [1, 2, 4, 5, 6] : [1, 2, 4, 6])
        sash(
          f,
          (L * (k + 0.55)) / 8,
          Math.max(20, low((L * k) / 8) + 2.4),
          1.0,
          side === DUCK ? 2.5 : 2.1,
        );
    });
  }
  {
    const [a, c] = [HALL[DUCK], HALL[DUCK + 1]],
      f = frame(a, c, 0),
      L = span(a, c),
      at = (x: number): V2 => [a[0] + ((c[0] - a[0]) * x) / L, a[1] + ((c[1] - a[1]) * x) / L],
      g = (x: number) => foot(...at(x)) + 0.5;
    /** An opening in the ground floor: glass, or a door. */
    const open = (x: number, w: number, y: number, h: number, door = false) => {
      const q = g(x);
      if (door) {
        m.quad(
          "paint",
          "door",
          f.at(x, q + 0.12, 0.04),
          f.at(x + w, q + 0.12, 0.04),
          f.at(x + w, q + y + h, 0.04),
          f.at(x, q + y + h, 0.04),
          0.1,
        );
        glazing(f, x + 0.18, x + w - 0.18, q + 1.0, q + y + h - 0.2, w > 1.4 ? 2 : 1, 1, 0.05);
        m.box("concrete", "raw", f, x - 0.15, q - 0.3, 0, w + 0.3, 0.42, 0.35, "kb");
      } else glazing(f, x, x + w, q + y, q + y + h, Math.max(1, Math.round(w / 1.1)), 1, 0.03);
    };
    const doors = (list: number[], from: number, to: number) => {
      for (const x of list)
        out.all.doors.push({
          at: f.at(x, g(x), 0.5),
          from: Math.max(from, b.from),
          to: Math.min(to, b.to),
        });
    };
    // Shops along Duckworth Street, in wood at first and in brick by 2003.
    during(b.from, 1990, () => {
      wall("clapboard", "shop", [a, c], foot, LEDGE);
      for (let k = 0; k < 8; k++) {
        const x = (L * k) / 8;
        if (k % 3 === 1) open(x + 1.2, 1.1, 0.2, 2.3, true);
        else open(x + 0.7, 2.6, 0.7, 2.1);
      }
      m.box("paint", "trim", f, 0, LEDGE - 0.4, 0, L, 0.4, 0.16, "k");
    });
    during(1990, 2023, () => {
      wall("brickNew", "shop", [a, c], foot, LEDGE);
      for (const [x, w, y, h] of [
        [2.2, 1.5, 1.3, 1.4],
        [9, 1.7, 1.1, 1.7],
        [24.6, 2.2, 1, 1.8],
      ])
        open(x, w, y, h);
      for (const [x, w] of [
        [6, 1.7],
        [15.6, 1.9],
        [21.4, 1.2],
      ])
        open(x, w, 0.2, 2.3, true);
      m.box("paint", "trim", f, 0, LEDGE - 0.22, 0, L, 0.3, 0.2, "k");
      m.box("dark", "raw", f, 13, LEDGE - 1, 0, 14.6, 0.95, 0.35, "k");
    });
    during(2023, 2100, () => {
      wall("brickPaint", "shop", [a, c], foot, LEDGE);
      for (const [x, w, y, h] of [
        [4.6, 1.8, 0.5, 2.5],
        [7.2, 2.2, 0.5, 2.5],
        [21.4, 1.4, 1.2, 1.2],
        [24, 1.4, 1.2, 1.2],
      ])
        open(x, w, y, h);
      open(12.4, 2, 0.2, 2.6, true);
      open(15.8, 2.2, 0.2, 2.6, true);
      m.box("paint", "trim", f, 0, LEDGE - 0.22, 0, L, 0.3, 0.2, "k");
    });
    doors([6.8, 16.5], b.from, 2023);
    doors([13.4, 16.9], 2023, 2100);
    // The awning and the small sign over the door since 2023.
    during(
      2023,
      2100,
      () => {
        m.box("paint", "wall", f, 11.4, LEDGE - 0.75, 0, 7.6, 0.42, 1.1, "k");
        solid(
          m,
          "shop",
          new Frame(f.at(0, 0, 0.55), f.x, f.y, f.z),
          Array.from({ length: 17 }, (_, i): V2 => {
            const t = (i / 16) * Math.PI;
            return [15.2 + 2.5 * Math.cos(t), LEDGE - 0.33 + 1.1 * Math.sin(t)];
          }),
          [],
          0.1,
        );
        capitals(
          m,
          "trim",
          () => ({ f: new Frame(f.at(0, 0, 0.66), f.x, f.y, f.z), x: 15.2 }),
          "MAJESTIC",
          0,
          LEDGE - 0.15,
          0.62,
          { pen: 0.2, deep: 0.05, squeeze: 0.85 },
        );
      },
      1,
    );
  }

  // The tower, with its door on the point.
  const R = ring(HALF),
    all = [...R, R[0]],
    skirt = all.slice(0, 4);
  wall("clapboard", "wall", all, (x, y) => Math.max(LEDGE, foot(x, y)), EAVES + 0.2, 0.05);
  for (const [i, q] of R.entries()) {
    const f = frame(R[(i + 7) % 8], q, 0),
      L = span(R[(i + 7) % 8], q),
      h = i > 2 && i < 7 ? HEAD : LEDGE;
    m.box("paint", "trim", f, L - 0.13, h, 0, 0.13, EAVES - h, 0.05, "ktb");
    const e = frame(q, R[(i + 1) % 8], 0);
    m.box("paint", "trim", e, 0, h, 0, 0.13, EAVES - h, 0.05, "ktb");
  }
  {
    const o = ring(HALF + 0.42),
      u = ring(HALF + 0.2);
    wall("paint", "trim", [...u, u[0]], EAVES - 0.25, EAVES + 0.15, 0.2);
    lid("paint", "trim", o, EAVES + 0.15, 0.4, false);
    wall("paint", "trim", [...o, o[0]], EAVES + 0.15, 29.75, 0.05);
    lid("paint", "trim", o, 29.75);
  }
  const front = frame(R[0], R[1], 0),
    W = span(R[0], R[1]),
    mid = (k: number): [Frame, number] => {
      const a = R[k],
        c = R[(k + 1) % 8];
      return [frame(a, c, 0), span(a, c)];
    };
  for (const k of [7, 1, 0]) {
    const [f, L] = mid(k),
      show = () => {
        sash(f, L / 2, 27.05, 0.85, 1.45);
        sash(f, L / 2, 24.6, 0.85, 1.5);
      };
    if (k) show();
    else during(b.from, 2023, show);
  }
  during(b.from, 1990, () => {
    wall("clapboard", "shop", skirt, foot, LEDGE);
    wall("clapboard", "shop", [R[7], R[0]], foot, LEDGE);
  });
  during(1990, 2023, () => {
    wall("brickNew", "shop", skirt, foot, LEDGE);
    wall("brickNew", "shop", [R[7], R[0]], foot, LEDGE);
  });
  during(2023, 2100, () => {
    wall("brickPaint", "shop", skirt, foot, LEDGE);
    wall("brickPaint", "shop", [R[7], R[0]], foot, LEDGE);
  });
  {
    const o = outset([R[7], ...all.slice(0, 4)], 0.16);
    wall("paint", "trim", o, LEDGE - 0.25, LEDGE + 0.08);
    lid("paint", "trim", [...o, ...all.slice(0, 4).reverse(), R[7]], LEDGE + 0.08);
  }
  {
    const g = site.ground(...([0, 1].map((i) => (R[0][i] + R[1][i]) / 2) as V2), b) + 0.12,
      x = W * 0.56;
    m.quad(
      "paint",
      "door",
      front.at(x - 0.75, g, 0.04),
      front.at(x + 0.75, g, 0.04),
      front.at(x + 0.75, g + 2.45, 0.04),
      front.at(x - 0.75, g + 2.45, 0.04),
      0.1,
    );
    glazing(front, x - 0.55, x + 0.55, g + 1, g + 2.25, 2, 1, 0.05);
    m.box("paint", "trim", front, x - 0.95, g + 2.45, 0, 1.9, 0.18, 0.16, "k");
    m.box("concrete", "raw", front, x - 1, g - 0.5, 0, 2, 0.5, 0.45, "kb");
    out.all.doors.push({ at: front.at(x, g, 0.55), from: b.from, to: b.to });
  }
  // The dome: sheet metal with ribs in the old photographs, dark shingles with small windows by 2003.
  const shell = (skin: "paint" | "asphaltShingle") => {
    for (let i = 0; i + 1 < DOME.length; i++) {
      const lo = ring(DOME[i][0]),
        hi = ring(DOME[i + 1][0]);
      for (let k = 0; k < 8; k++) {
        const j = (k + 1) % 8;
        m.quad(
          skin,
          "roof",
          P(...lo[k], DOME[i][1]),
          P(...lo[j], DOME[i][1]),
          P(...hi[j], DOME[i + 1][1]),
          P(...hi[k], DOME[i + 1][1]),
          0.08,
        );
      }
    }
  };
  during(b.from, 1990, () => {
    shell("paint");
    for (let i = 0; i + 1 < DOME.length; i++)
      for (let k = 0; k < 24; k++) {
        const at = (n: number, s: number): V3 => {
          const r = ring(DOME[n][0] + 0.03),
            a = r[Math.floor(k / 3)],
            c = r[(Math.floor(k / 3) + 1) % 8],
            u = (k % 3) / 3 + s / Math.max(0.3, DOME[n][0]);
          return P(a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u, DOME[n][1] + 0.02);
        };
        m.quad("paint", "sash", at(i, -0.03), at(i, 0.03), at(i + 1, 0.03), at(i + 1, -0.03), 0.1);
      }
  });
  during(1990, 2100, () => {
    shell("asphaltShingle");
    for (const k of [6, 7, 0, 1, 2]) {
      const [f, L] = mid(k),
        F = new Frame(f.at(L / 2, 0, 0.1), f.x, f.y, f.z),
        w = 0.55;
      m.box("paint", "trim", F, -w, 30, -1.2, 2 * w, 1.25, 1.2, "kb");
      glazing(F, -w + 0.12, w - 0.12, 30.12, 31.1, 1, 2, 0.02);
      m.box("paint", "trim", F, -w - 0.1, 31.22, -1.2, 2 * w + 0.2, 0.1, 1.32, "k");
    }
  });

  // The name over the door: a board while the directories list the theatre, and the tall sign put up for the opening of 2023.
  out.all.signs.push({
    building: b.id,
    edge: 1,
    unit: 0,
    at: front.at(W / 2, LEDGE + 0.42, 0.1),
    right: front.x,
    out: front.z,
    w: W - 0.35,
    h: 0.55,
    from: b.from,
    to: Math.min(2023, b.to),
  });
  during(
    2023,
    2100,
    () => {
      const cap = (w: number, y0: number, y1: number): V2[] => [
          ...Array.from(
            { length: 9 },
            (_, i): V2 => [
              W / 2 + w * Math.cos((i / 8) * Math.PI),
              y1 - w + w * Math.sin((i / 8) * Math.PI),
            ],
          ),
          ...Array.from(
            { length: 9 },
            (_, i): V2 => [
              W / 2 - w * Math.cos((i / 8) * Math.PI),
              y0 + w - w * Math.sin((i / 8) * Math.PI),
            ],
          ),
        ],
        F = (z: number) => new Frame(front.at(0, 0, z), front.x, front.y, front.z);
      solid(m, "wall", F(0.05), cap(0.95, 19.6, 28.6), [], 0.3);
      solid(m, "shop", F(0.35), cap(0.74, 19.85, 28.35), [], 0.05);
      [..."MAJESTIC"].forEach((c, i) =>
        capitals(m, "trim", () => ({ f: F(0.42), x: W / 2 }), c, 0, 26.15 - i * 0.82, 0.62, {
          pen: 0.22,
          deep: 0.06,
          squeeze: 0.95,
        }),
      );
      solid(
        m,
        "wall",
        F(0.41),
        Array.from(
          { length: 12 },
          (_, i): V2 => [
            W / 2 + 0.36 * Math.cos((i / 6) * Math.PI),
            27.55 + 0.26 * Math.sin((i / 6) * Math.PI),
          ],
        ),
        [],
        0.04,
      );
    },
    1,
  );
  out.planes.push({
    poly: p.poly,
    planes: [{ at: p.poly[0], into: [0, 1], base: HEAD + 0.3, slope: 0 }],
  });
  out.top = Math.max(out.top, 32.6);
  out.floor = FLOOR;
  return FLOOR;
}
