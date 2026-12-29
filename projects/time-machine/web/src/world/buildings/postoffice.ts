import type { Building, XY } from "../../data/types";
import type { Built, Site } from "./house";
import { cross, Frame, sub, unit, type Mesher, type Skin, type V2, type V3 } from "./mesher";
import type { Placements } from "./openings";

/**
 * The General Post Office on Water Street, 1882 to 1959. The insurance plans give its outline, its storeys and a "Wood Cupola 20' over" on the corner tower;
 * photograph 2870 shows the rest: the tower's four gables, the glazed lantern with its dome, the columned porch and the gable over it, and the wing of about 1920.
 * Heights were read off the photograph against the width the plan gives the tower.
 */
interface Kit {
  m: Mesher;
  places: Placements;
  site: Site;
  b: Building;
  out: Built;
}
type Paint = "raw" | "trim" | "wall" | "roof" | "sash";

const scene = (x: number, y: number, h: number): V3 => [x, h, -y];
const wallOf = (poly: XY[], i: number, y: number) => {
  const a = poly[i],
    c = poly[(i + 1) % poly.length],
    L = Math.hypot(c[0] - a[0], c[1] - a[1]),
    d: V2 = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];
  return {
    a,
    d,
    L,
    f: new Frame(scene(a[0], a[1], y), [d[0], 0, -d[1]], [0, 1, 0], [d[1], 0, d[0]]),
  };
};
const flat = (m: Mesher, skin: Skin, ch: Paint, pts: V3[], grime = 0.15, up = false) => {
  let p = pts,
    n = unit(cross(sub(p[1], p[0]), sub(p[p.length - 1], p[0])));
  if (up && n[1] < 0) {
    p = [...pts].reverse();
    n = unit(cross(sub(p[1], p[0]), sub(p[p.length - 1], p[0])));
  }
  const u = unit(sub(p[1], p[0]));
  m.face(skin, ch, p, n, p[0], u, cross(n, u), () => grime);
};

/** A gable standing on a wall, with its mouldings and a roof running `back` into the building: down to a point where it dies into another slope, or `whole` over a flat roof. */
function gable(
  m: Mesher,
  f: Frame,
  x0: number,
  x1: number,
  y: number,
  rise: number,
  back: number,
  hole?: V3[],
  whole = false,
) {
  const xm = (x0 + x1) / 2,
    o = 0.24,
    T: V3[] = [f.at(x0, y), f.at(x1, y), f.at(xm, y + rise)];
  m.face("brick", "raw", T, f.z, f.at(0, 0), f.x, f.y, () => 0.12, hole ? [hole] : []);
  m.moulding(
    "paint",
    "trim",
    f,
    x0 - o,
    x1 + o,
    y - 0.3,
    [
      [0.03, 0],
      [0.08, 0.06],
      [0.1, 0.16],
      [0.26, 0.22],
      [0.3, 0.34],
      [0, 0.38],
    ],
    0.12,
  );
  for (const s of [-1, 1]) {
    const foot = f.at(xm + s * (xm - x0 + o), y + 0.06),
      top = f.at(xm, y + rise + 0.14),
      along = s < 0 ? unit(sub(top, foot)) : unit(sub(foot, top)),
      F = new Frame(s < 0 ? foot : top, along, cross(f.z, along), f.z),
      L = Math.hypot(...sub(top, foot));
    m.box("paint", "trim", F, 0, -0.24, 0, L, 0.24, 0.26, "k", 0.12);
    flat(
      m,
      "slate",
      "roof",
      [
        f.at(xm + s * (xm - x0 + o), y + 0.08, 0.28),
        f.at(xm, y + rise + 0.16, 0.28),
        f.at(xm, y + rise + 0.16, -back),
        ...(whole ? [f.at(xm + s * (xm - x0 + o), y + 0.08, -back)] : []),
      ],
      0.2,
      true,
    );
    if (whole && s > 0)
      flat(
        m,
        "brick",
        "raw",
        [f.at(x1, y, -back), f.at(x0, y, -back), f.at(xm, y + rise + 0.1, -back)],
        0.2,
      );
  }
}
/** A stone arch over an opening: short straight pieces round a half circle. */
function arch(m: Mesher, f: Frame, x: number, y: number, r: number) {
  const n = 7,
    w = 0.2;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * i) / n,
      b = (Math.PI * (i + 1)) / n,
      p = (t: number, q: number) => f.at(x + Math.cos(t) * q, y + Math.sin(t) * q, 0.05);
    m.quad("paint", "sash", p(a, r), p(a, r + w), p(b, r + w), p(b, r), 0.12);
  }
  m.face(
    "paint",
    "trim",
    Array.from({ length: n + 1 }, (_, i) =>
      f.at(x + Math.cos((Math.PI * i) / n) * r, y + Math.sin((Math.PI * i) / n) * r, 0.02),
    ),
    f.z,
    f.at(x, y),
    f.x,
    f.y,
    () => 0.1,
  );
}

/** The corner tower: two tall floors, a belfry stage with a gable on each side, and the wooden lantern. Returns the height of its floor. */
export function tower({ m, places, site, b, out }: Kit): number {
  const poly = b.parts[0].poly,
    streets = b.parts[0].front,
    ground = (x: number, y: number) => site.ground(x, y, b),
    floor = Math.max(...poly.map(([x, y]) => ground(x, y))) + 2.0,
    up = [5.6, 6.0, 3.9],
    H = up[0] + up[1] + up[2],
    span = { from: b.from, to: b.to };
  for (let i = 0; i < poly.length; i++) {
    const { a, d, L, f } = wallOf(poly, i, floor),
      open = streets.includes(i),
      holes: V3[][] = [],
      g = (s: number) => ground(a[0] + d[0] * s, a[1] + d[1] * s) - floor;
    const window = (x: number, y: number, w: number, h: number) => {
      holes.push([
        f.at(x - w / 2, y),
        f.at(x - w / 2, y + h),
        f.at(x + w / 2, y + h),
        f.at(x + w / 2, y),
      ]);
      places.add(
        { kind: "window", w, h, sash: "2/2", head: "none", depth: 0.18, casing: 0.06 },
        f,
        x,
        y,
        0,
        m.sid,
      );
      arch(m, f, x, y + h, w / 2);
      m.box("stone", "raw", f, x - w / 2 - 0.15, y - 0.16, 0, w + 0.3, 0.16, 0.12, "k", 0.15);
    };
    if (open) {
      window(L / 2, up[0] + 1.15, 1.35, 2.9);
      if (i === 0) {
        const w = 1.4,
          h = 2.9;
        holes.push([
          f.at(L / 2 - w / 2, 0.002),
          f.at(L / 2 - w / 2, h + 0.5),
          f.at(L / 2 + w / 2, h + 0.5),
          f.at(L / 2 + w / 2, 0.002),
        ]);
        places.add(
          {
            kind: "door",
            w,
            h,
            transom: 0.5,
            side: 0,
            head: "none",
            depth: 0.22,
            panels: 4,
            glazed: true,
            casing: 0.08,
          },
          f,
          L / 2,
          0,
          0,
          m.sid,
        );
        arch(m, f, L / 2, h + 0.5, w / 2);
        const rise = -g(L / 2),
          n = Math.max(1, Math.ceil(rise / 0.19));
        for (let k = 0; k < n; k++)
          m.box(
            "stone",
            "raw",
            f,
            L / 2 - 1.2,
            -rise - 0.2,
            0,
            2.4,
            (rise * (k + 1)) / n + 0.18,
            0.5 + (n - 1 - k) * 0.3,
            "kb",
            0.3,
          );
        out.all.doors.push({ at: f.at(L / 2, 0, 0.5), ...span });
      } else window(L / 2, 1.1, 1.35, 2.9);
    }
    for (const s of [-0.52, 0.52]) window(L / 2 + s, up[0] + up[1] + 0.8, 0.68, 1.95);
    m.face(
      "brick",
      "raw",
      [f.at(0, 0), f.at(L, 0), f.at(L, H), f.at(0, H)],
      f.z,
      f.at(0, 0),
      f.x,
      f.y,
      () => 0.12,
      holes,
    );
    if (open)
      m.quad(
        "stone",
        "raw",
        f.at(-0.05, Math.min(g(0), g(L)) - 0.4, 0.08),
        f.at(L + 0.05, Math.min(g(0), g(L)) - 0.4, 0.08),
        f.at(L + 0.05, 0.02, 0.08),
        f.at(-0.05, 0.02, 0.08),
        0.3,
      );
    for (const x of [0, L - 0.5])
      m.box("brick", "raw", f, x, 0.02, 0, 0.5, H - 0.3, 0.1, "kb", 0.1);
    for (const [y, t] of [
      [0.02, 0.16],
      [up[0] - 0.12, 0.2],
      [up[0] + up[1] - 0.18, 0.34],
    ])
      m.moulding(
        "stone",
        "raw",
        f,
        -0.1,
        L + 0.1,
        y,
        [
          [0.02, 0],
          [0.16, t * 0.4],
          [0.18, t * 0.8],
          [0, t],
        ],
        0.2,
      );
    gable(m, f, 0, L, H, 2.1, L / 2);
  }
  const c = poly.reduce<V2>(
      (s, v) => [s[0] + v[0] / poly.length, s[1] + v[1] / poly.length],
      [0, 0],
    ),
    e = wallOf(poly, 0, floor),
    turn = Math.atan2(e.d[1], e.d[0]) + Math.PI / 8;
  const ring = (r: number, y: number): V3[] =>
    Array.from({ length: 8 }, (_, k) =>
      scene(
        c[0] + r * Math.cos(turn + (k * Math.PI) / 4),
        c[1] + r * Math.sin(turn + (k * Math.PI) / 4),
        floor + y,
      ),
    );
  /** A band of the lantern between two heights, eight flat sides. */
  const band = (
    r0: number,
    y0: number,
    r1: number,
    y1: number,
    skin: Skin,
    ch: Paint,
    grime = 0.12,
  ) => {
    const p = ring(r0, y0),
      q = ring(r1, y1);
    for (let k = 0; k < 8; k++) m.quad(skin, ch, p[k], p[(k + 1) % 8], q[(k + 1) % 8], q[k], grime);
  };
  const R = 1.72,
    y0 = H + 0.7,
    sill = H + 2.6,
    head = sill + 2.5,
    top = head + 1.6;
  band(R, y0, R, sill, "paint", "trim");
  band(R + 0.16, sill - 0.12, R + 0.16, sill, "paint", "trim");
  band(R + 0.16, sill, R, sill + 0.03, "paint", "trim");
  const p = ring(R - 0.06, sill),
    q = ring(R - 0.06, head),
    po = ring(R, sill),
    qo = ring(R, head);
  for (let k = 0; k < 8; k++) {
    const j = (k + 1) % 8,
      mix = (u: V3, v: V3, t: number): V3 => [0, 1, 2].map((i) => u[i] + (v[i] - u[i]) * t) as V3;
    m.glass(p[k], p[j], q[j], q[k], 2, 3, 0);
    for (const [t0, t1] of [
      [0, 0.14],
      [0.86, 1],
    ])
      m.quad(
        "paint",
        "trim",
        mix(po[k], po[j], t0),
        mix(po[k], po[j], t1),
        mix(qo[k], qo[j], t1),
        mix(qo[k], qo[j], t0),
        0.1,
      );
    const F = new Frame(
        mix(p[k], p[j], 0.5),
        unit(sub(p[j], p[k])),
        [0, 1, 0],
        unit(cross(unit(sub(p[j], p[k])), [0, 1, 0])),
      ),
      w = Math.hypot(...sub(p[j], p[k]));
    m.box("paint", "sash", F, -0.03, 0, 0, 0.06, head - sill, 0.05, "ktb");
    for (const y of [0.83, 1.66])
      m.box("paint", "sash", F, -w / 2, y - 0.025, 0, w, 0.05, 0.05, "klr");
  }
  band(R, head, R, top - 0.3, "paint", "trim");
  band(R + 0.05, head + 0.1, R + 0.05, head + 0.2, "paint", "trim");
  band(R, top - 0.3, R + 0.42, top - 0.08, "paint", "trim", 0.3);
  band(R + 0.42, top - 0.08, R + 0.45, top + 0.06, "paint", "trim");
  band(R + 0.45, top + 0.06, R - 0.1, top + 0.24, "metal", "raw");
  const D = R - 0.08,
    tall = 2.0;
  let r = D,
    y = top + 0.24;
  for (let k = 1; k <= 5; k++) {
    const t = (k / 5) * 1.42,
      r1 = Math.max(0.16, D * Math.cos(t) ** 0.85),
      y1 = top + 0.24 + tall * Math.sin(t);
    band(r, y, r1, y1, "metal", "raw", 0.08);
    r = r1;
    y = y1;
  }
  for (const [r0, a, r1, z] of [
    [0.17, 0, 0.13, 0.5],
    [0.13, 0.5, 0.26, 0.62],
    [0.26, 0.62, 0.3, 0.82],
    [0.3, 0.82, 0.2, 1.02],
    [0.2, 1.02, 0.07, 1.12],
    [0.07, 1.12, 0.035, 3.1],
  ])
    band(r0, y + a, r1, y + z, "paint", "trim");
  const F = new Frame(scene(c[0], c[1], floor + y), e.f.x, e.f.y, e.f.z);
  m.box("iron", "raw", F, -0.55, 2.35, -0.015, 1.1, 0.03, 0.03, "");
  m.box("iron", "raw", F, -0.015, 2.35, -0.4, 0.03, 0.03, 0.8, "");
  m.box("iron", "raw", F, -0.5, 2.62, -0.012, 0.62, 0.16, 0.024, "");
  out.floor = floor;
  out.top = Math.max(out.top, floor + y + 3);
  out.planes.push({ poly, planes: [{ at: poly[0], into: [0, 1], base: floor + H, slope: 0 }] });
  return floor;
}

/** The porch of three pairs of columns before the main doors, its steps, and the gable over the middle of the front. `eave` is the height of the walls above the floor. */
export function porch({ m, places, site, b, out }: Kit, eave: number) {
  const poly = b.parts[0].poly,
    at: XY = [75.5, -120.3],
    i = poly.findIndex((_, k) => {
      const q = poly[(k + 1) % poly.length];
      return Math.hypot(q[0] - at[0], q[1] - at[1]) < 0.8;
    });
  if (i < 0) return;
  const { a, d, L, f } = wallOf(poly, i, out.floor),
    g = (s: number, z: number) =>
      site.ground(a[0] + d[0] * s + d[1] * z, a[1] + d[1] * s - d[0] * z, b) - out.floor,
    X = [5.3, 9.6, 13.7].map((x) => (x * L) / 16.6),
    x0 = X[0] - 1.05,
    x1 = X[2] + 1.05,
    deep = 1.35,
    low = Math.min(g(x0, 2), g(x1, 2));
  m.box("stone", "raw", f, x0, low - 0.4, 0, x1 - x0, 0.36 - low, deep, "kb", 0.25);
  for (const x of X)
    for (const s of [-0.42, 0.42]) {
      const n = 10,
        ring = (r: number, y: number) =>
          Array.from({ length: n }, (_, k) =>
            f.at(
              x + s + r * Math.sin((k * 2 * Math.PI) / n),
              y,
              deep - 0.35 + r * Math.cos((k * 2 * Math.PI) / n),
            ),
          );
      m.box("paint", "sash", f, x + s - 0.28, -0.04, deep - 0.63, 0.56, 1.0, 0.56, "b", 0.2);
      for (const [r0, y0, r1, y1] of [
        [0.24, 0.96, 0.2, 1.12],
        [0.2, 1.12, 0.165, 4.5],
        [0.165, 4.5, 0.28, 4.8],
      ]) {
        const p = ring(r0, y0),
          q = ring(r1, y1);
        for (let k = 0; k < n; k++)
          m.quad("paint", "sash", p[k], p[(k + 1) % n], q[(k + 1) % n], q[k], 0.1);
      }
    }
  m.box("paint", "sash", f, x0, 4.8, 0, x1 - x0, 0.6, deep, "k", 0.15);
  m.moulding(
    "paint",
    "sash",
    f,
    x0 - 0.12,
    x1 + 0.12,
    5.4,
    [
      [deep, 0],
      [deep + 0.18, 0.1],
      [deep + 0.2, 0.22],
      [0, 0.24],
    ],
    0.15,
  );
  m.box("paint", "sash", f, x0, 6.42, deep - 0.28, x1 - x0, 0.14, 0.26, "", 0.15);
  for (let x = x0 + 0.12; x < x1; x += 0.36)
    m.box("paint", "sash", f, x, 5.64, deep - 0.22, 0.13, 0.78, 0.13, "tb", 0.15);
  const rise = -low,
    n = Math.max(1, Math.ceil(rise / 0.19));
  for (let k = 0; k < n; k++)
    m.box(
      "stone",
      "raw",
      f,
      x0 + 0.5,
      low - 0.2,
      deep,
      x1 - x0 - 1,
      (rise * (k + 1)) / n + 0.14,
      0.3 + (n - 1 - k) * 0.31,
      "kb",
      0.3,
    );
  for (const x of [x0, x1 - 0.5])
    m.box(
      "stone",
      "raw",
      f,
      x,
      low - 0.3,
      deep,
      0.5,
      rise * 0.62 + 0.3,
      0.3 + (n - 1) * 0.31,
      "kb",
      0.3,
    );
  const w = 1.1,
    h = 1.5,
    xm = (x0 + x1) / 2,
    y = eave + 0.55;
  places.add(
    { kind: "window", w, h, sash: "2/2", head: "none", depth: 0.16, casing: 0.06 },
    f,
    xm,
    y,
    0,
    m.sid,
  );
  arch(m, f, xm, y + h, w / 2);
  gable(
    m,
    f,
    x0 - 0.5,
    x1 + 0.5,
    eave,
    3.5,
    7,
    [f.at(xm - w / 2, y), f.at(xm - w / 2, y + h), f.at(xm + w / 2, y + h), f.at(xm + w / 2, y)],
    true,
  );
  // A plainer one on the side street, over the part of the wall that stands forward.
  const side = poly.findIndex((p) => Math.hypot(p[0] - 68.9, p[1] + 110.4) < 1);
  if (side >= 0) {
    const s = wallOf(poly, side, out.floor);
    gable(m, s.f, 0, s.L * 0.92, eave, 3.0, 2.4, undefined, true);
  }
}

/** Gables on the street sides of the west wing, before its low mansard. */
export function gables({ m, b, out }: Kit, eave: number) {
  const p = b.parts[0];
  for (const i of p.front) {
    const { L, f } = wallOf(p.poly, i, out.floor);
    gable(m, f, L * 0.16, L * 0.84, eave, 1.6, 2.6);
  }
}
