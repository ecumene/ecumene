import * as THREE from "three";

import { Frame, Mesher, type V2 } from "./mesher";

/** Windows and doors. Each distinct size and pattern is modelled once and drawn many times. Origin: middle of the sill on the wall face, x right, y up, z out. */
export type Sash =
  | "12/12"
  | "8/8"
  | "9/9"
  | "6/9"
  | "6/6"
  | "4/4"
  | "2/2"
  | "2/1"
  | "1/1"
  | "3/3"
  | "fixed"
  | "casement"
  | "picture"
  | "office"
  | "offices";
export type Head = "plain" | "cap" | "cornice" | "pediment" | "none";
export interface WindowSpec {
  kind: "window";
  w: number;
  h: number;
  sash: Sash;
  head: Head;
  depth: number;
  casing: number;
}
export interface DoorSpec {
  kind: "door";
  w: number;
  h: number;
  transom: number;
  side: number;
  head: Head;
  depth: number;
  panels: 4 | 5 | 6 | 2;
  glazed: boolean;
  casing: number;
}
export type Spec = WindowSpec | DoorSpec;
export const specKey = (s: Spec) => Object.values(s).join("|");

const O = new Frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
const GRID: Record<Sash, [V2, V2]> = {
  "12/12": [
    [4, 3],
    [4, 3],
  ],
  "8/8": [
    [4, 2],
    [4, 2],
  ],
  "9/9": [
    [3, 3],
    [3, 3],
  ],
  "6/9": [
    [3, 2],
    [3, 3],
  ],
  "6/6": [
    [3, 2],
    [3, 2],
  ],
  "4/4": [
    [2, 2],
    [2, 2],
  ],
  "3/3": [
    [3, 1],
    [3, 1],
  ],
  "2/2": [
    [2, 1],
    [2, 1],
  ],
  "2/1": [
    [2, 1],
    [1, 1],
  ],
  "1/1": [
    [1, 1],
    [1, 1],
  ],
  fixed: [
    [3, 2],
    [0, 0],
  ],
  casement: [
    [2, 3],
    [0, 0],
  ],
  picture: [
    [1, 1],
    [0, 0],
  ],
  office: [
    [1, 1],
    [0, 0],
  ],
  offices: [
    [2, 1],
    [0, 0],
  ],
};
const OFFICE = (s: Sash) => s === "office" || s === "offices";

export function casing(
  m: Mesher,
  f: Frame,
  w: number,
  h: number,
  c: number,
  head: Head,
  sill = true,
) {
  const x = -w / 2,
    z = 0.026;
  m.box("paint", "trim", f, x - c, sill ? -0.01 : 0, 0, c, h + 0.01, z, "kb");
  m.box("paint", "trim", f, x + w, sill ? -0.01 : 0, 0, c, h + 0.01, z, "kb");
  m.box("paint", "trim", f, x - c, h, 0, w + 2 * c, c * 1.15, z + 0.004, "k");
  const top = h + c * 1.15;
  if (head === "cap")
    m.box("paint", "trim", f, x - c - 0.03, top, 0, w + 2 * c + 0.06, 0.035, 0.07, "k", 0.15);
  if (head === "cornice" || head === "pediment")
    m.moulding(
      "paint",
      "trim",
      f,
      x - c - 0.05,
      x + w + c + 0.05,
      top,
      [
        [0.03, 0],
        [0.045, 0.05],
        [0.09, 0.085],
        [0.11, 0.1],
        [0.11, 0.125],
        [0.0, 0.15],
      ],
      0.1,
    );
  if (head === "pediment") {
    const y = top + 0.14,
      half = w / 2 + c + 0.05,
      rise = 0.17;
    m.face(
      "paint",
      "trim",
      [f.at(-half, y, 0.06), f.at(half, y, 0.06), f.at(0, y + rise, 0.06)],
      f.z,
      f.at(0, y, 0),
      f.x,
      f.y,
    );
    for (const s of [-1, 1]) {
      const a = f.at(s * half, y, 0),
        b = f.at(0, y + rise + 0.03, 0),
        a1 = f.at(s * half, y, 0.11),
        b1 = f.at(0, y + rise + 0.03, 0.11);
      if (s < 0) m.quad("paint", "trim", a1, b1, b, a, 0.15);
      else m.quad("paint", "trim", b1, a1, a, b, 0.15);
    }
  }
  if (sill)
    m.moulding(
      "paint",
      "trim",
      f,
      x - c - 0.03,
      x + w + c + 0.03,
      -0.06,
      [
        [0.03, 0],
        [0.06, 0.006],
        [0.075, 0.03],
        [0.07, 0.045],
        [0, 0.062],
      ],
      0.12,
    );
}

export function reveal(m: Mesher, f: Frame, w: number, h: number, d: number) {
  const x = -w / 2,
    X = w / 2;
  m.quad("paint", "trim", f.at(x, 0, 0), f.at(x, 0, -d), f.at(x, h, -d), f.at(x, h, 0), 0.12);
  m.quad("paint", "trim", f.at(X, 0, -d), f.at(X, 0, 0), f.at(X, h, 0), f.at(X, h, -d), 0.12);
  m.quad("paint", "trim", f.at(x, h, -d), f.at(X, h, -d), f.at(X, h, 0), f.at(x, h, 0), 0.3);
  m.quad("paint", "trim", f.at(x, 0, 0), f.at(X, 0, 0), f.at(X, 0, -d), f.at(x, 0, -d), 0.25);
}

/** One sash: outer frame, glazing bars and a pane of glass behind them. */
export function sash(
  m: Mesher,
  f: Frame,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  cols: number,
  rows: number,
  rail = 0.045,
  foot = rail,
  bar = 0.02,
  ch: "sash" | "shop" | "door" = "sash",
  whole?: { w: number; h: number },
  office = false,
) {
  const t = 0.034;
  m.box("paint", ch, f, x, y, z - t, rail, h, t, "kltb");
  m.box("paint", ch, f, x + w - rail, y, z - t, rail, h, t, "krtb");
  m.box("paint", ch, f, x + rail, y, z - t, w - 2 * rail, foot, t, "klrb");
  m.box("paint", ch, f, x + rail, y + h - rail, z - t, w - 2 * rail, rail, t, "klrt");
  const gw = w - 2 * rail,
    gh = h - foot - rail,
    bz = z - t * 0.8,
    bt = t * 0.62;
  for (let i = 1; i < cols; i++)
    m.box("paint", ch, f, x + rail + (gw * i) / cols - bar / 2, y + foot, bz, bar, gh, bt, "ktb");
  for (let j = 1; j < rows; j++)
    m.box(
      "paint",
      ch,
      f,
      x + rail,
      y + foot + (gh * j) / rows - bar / 2,
      bz,
      gw,
      bar,
      bt * 0.96,
      "klr",
    );
  // `whole` is the window this sash belongs to, centred on x = 0 with its sill at y = 0, so curtains hang across both sashes.
  m.glass(
    f.at(x + rail, y + foot, bz + 0.004),
    f.at(x + w - rail, y + foot, bz + 0.004),
    f.at(x + w - rail, y + h - rail, bz + 0.004),
    f.at(x + rail, y + h - rail, bz + 0.004),
    cols,
    rows,
    office ? 3 : ch === "shop" ? 1 : ch === "door" ? 2 : 0,
    whole && {
      ...whole,
      x0: (x + rail) / whole.w + 0.5,
      x1: (x + w - rail) / whole.w + 0.5,
      y0: (y + foot) / whole.h,
      y1: (y + h - rail) / whole.h,
    },
    office ? "accent" : "raw",
  );
}

function windowParts(m: Mesher, s: WindowSpec) {
  const { w, h, depth: d } = s,
    [up, low] = GRID[s.sash];
  if (s.head !== "none") casing(m, O, w, h, s.casing, s.head);
  reveal(m, O, w, h, d);
  if (!low[0]) {
    sash(
      m,
      O,
      -w / 2,
      0,
      -d * 0.45,
      w,
      h,
      up[0],
      up[1],
      0.05,
      0.05,
      0.02,
      "sash",
      { w, h },
      OFFICE(s.sash),
    );
    return;
  }
  const mid = h * (s.sash === "6/9" ? 0.58 : 0.5);
  sash(
    m,
    O,
    -w / 2,
    mid - 0.018,
    -d * 0.35,
    w,
    h - mid + 0.018,
    up[0],
    up[1],
    0.042,
    0.036,
    0.02,
    "sash",
    { w, h },
  );
  sash(
    m,
    O,
    -w / 2,
    0,
    -d * 0.35 - 0.036,
    w,
    mid + 0.018,
    low[0],
    low[1],
    0.042,
    0.07,
    0.02,
    "sash",
    { w, h },
  );
}

function doorParts(m: Mesher, s: DoorSpec) {
  const { w, h, depth: d, transom, side } = s,
    W = w + side * 2,
    H = h + transom,
    z = -d;
  casing(m, O, W, H, s.casing, s.head, false);
  reveal(m, O, W, H, d);
  const x = -w / 2,
    st = 0.11,
    face = z + 0.0,
    back = z - 0.022;
  // Door leaf: stiles and rails stand in front of sunk panels.
  m.quad(
    "paint",
    "door",
    O.at(x, 0, back),
    O.at(x + w, 0, back),
    O.at(x + w, h, back),
    O.at(x, h, back),
    0.1,
  );
  const rails: number[] =
    s.panels === 2
      ? [0, 0.42, 1]
      : s.panels === 5
        ? [0, 0.19, 0.37, 0.56, 0.76, 1]
        : s.panels === 6
          ? [0, 0.4, 0.78, 1]
          : [0, 0.42, 1];
  const cols = s.panels === 5 || s.panels === 2 ? 1 : 2,
    low = 0.2,
    rail = 0.11;
  for (const sx of [x, x + w - st])
    m.box("paint", "door", O, sx, 0, back, st, h, face - back, "ktb", 0.08);
  if (cols === 2) m.box("paint", "door", O, -st / 2, 0, back, st, h, face - back, "ktb", 0.08);
  rails.forEach((r, i) => {
    const y = i === 0 ? 0 : i === rails.length - 1 ? h - rail : r * h - rail / 2;
    m.box(
      "paint",
      "door",
      O,
      x + st,
      y,
      back,
      w - 2 * st,
      i === 0 ? low : rail,
      face - back - 0.0004,
      "klr",
      i === 0 ? 0.35 : 0.08,
    );
  });
  if (s.glazed) {
    const y = rails[rails.length - 2] * h + rail / 2,
      top = h - rail;
    m.glass(
      O.at(x + st, y, back + 0.006),
      O.at(x + w - st, y, back + 0.006),
      O.at(x + w - st, top, back + 0.006),
      O.at(x + st, top, back + 0.006),
      1,
      1,
      2,
    );
  }
  // Knob, letter plate and threshold.
  m.box("iron", "raw", O, x + w - 0.085, h * 0.47, face, 0.05, 0.05, 0.05, "k");
  m.box("paint", "trim", O, -W / 2, 0, z - 0.02, W, 0.035, d + 0.05, "kb", 0.6);
  if (transom > 0.1) {
    m.box("paint", "trim", O, -W / 2, h, z - 0.03, W, 0.07, 0.07, "k");
    sash(
      m,
      O,
      -w / 2,
      h + 0.07,
      z + 0.02,
      w,
      transom - 0.07,
      w > 0.95 ? 3 : 2,
      1,
      0.035,
      0.035,
      0.018,
    );
  }
  if (side > 0.1)
    for (const q of [-1, 1]) {
      const sx = q < 0 ? -W / 2 : w / 2;
      m.box("paint", "trim", O, q < 0 ? sx + side - 0.06 : sx, 0, z - 0.03, 0.06, H, 0.07, "kb");
      m.box("paint", "door", O, sx, 0, z - 0.02, side, h * 0.36, 0.03, "kb", 0.2);
      sash(m, O, sx, h * 0.36, z + 0.012, side, h * 0.64, 1, 3, 0.035, 0.035, 0.018);
    }
}

/** The same opening seen from far off: flat boards, bars and glass. */
function farParts(m: Mesher, s: Spec) {
  const z = 0.02,
    b = (
      ch: "trim" | "sash" | "door",
      x: number,
      y: number,
      w: number,
      h: number,
      d: number,
      g = 0,
    ) =>
      m.quad(
        "paint",
        ch,
        O.at(x, y, d),
        O.at(x + w, y, d),
        O.at(x + w, y + h, d),
        O.at(x, y + h, d),
        g,
      );
  const W = s.kind === "door" ? s.w + s.side * 2 : s.w,
    H = s.kind === "door" ? s.h + s.transom : s.h,
    c = s.casing,
    x = -W / 2,
    on = s.head !== "none" || s.kind === "door";
  if (on) {
    b("trim", x - c, 0, c, H, z);
    b("trim", x + W, 0, c, H, z);
    b("trim", x - c - 0.03, H, W + 2 * c + 0.06, c * (s.head === "plain" ? 1.15 : 2), 0.05);
  }
  if (s.kind === "door") {
    b("door", -s.w / 2, 0, s.w, s.h, -s.depth, 0.15);
    m.glass(
      O.at(x, s.h + 0.07, -s.depth),
      O.at(-x, s.h + 0.07, -s.depth),
      O.at(-x, H, -s.depth),
      O.at(x, H, -s.depth),
      3,
      1,
      2,
    );
    for (const q of [-1, 1])
      if (s.side > 0.1)
        m.glass(
          O.at(q < 0 ? x : s.w / 2, s.h * 0.36, -s.depth),
          O.at(q < 0 ? -s.w / 2 : -x, s.h * 0.36, -s.depth),
          O.at(q < 0 ? -s.w / 2 : -x, s.h, -s.depth),
          O.at(q < 0 ? x : s.w / 2, s.h, -s.depth),
          1,
          3,
          2,
        );
    b("trim", x, s.h, W, 0.07, -s.depth + 0.02);
    return;
  }
  b("trim", x - c - 0.03, -0.06, W + 2 * c + 0.06, 0.06, 0.07);
  const [up, low] = GRID[s.sash],
    d = -s.depth * 0.6,
    r = 0.05;
  m.glass(
    O.at(x, 0, d),
    O.at(-x, 0, d),
    O.at(-x, H, d),
    O.at(x, H, d),
    up[0],
    up[1] + low[1],
    OFFICE(s.sash) ? 3 : 0,
    undefined,
    OFFICE(s.sash) ? "accent" : "raw",
  );
  b("sash", x, 0, r, H, d + 0.01);
  b("sash", -x - r, 0, r, H, d + 0.01);
  b("sash", x, 0, W, 0.07, d + 0.01);
  b("sash", x, H - r, W, r, d + 0.01);
  const mid = low[0] ? H * (s.sash === "6/9" ? 0.58 : 0.5) : 0;
  if (mid) b("sash", x, mid - 0.025, W, 0.05, d + 0.012);
  for (const [g, y0, y1] of [
    [up, mid, H],
    [low, 0, mid],
  ] as const) {
    for (let i = 1; i < g[0]; i++)
      b("sash", x + (W * i) / g[0] - 0.012, y0, 0.024, y1 - y0, d + 0.008);
    for (let j = 1; j < g[1]; j++)
      b("sash", x, y0 + ((y1 - y0) * j) / g[1] - 0.012, W, 0.024, d + 0.008);
  }
}

export function buildSpec(
  s: Spec,
  far = false,
): Map<"paint" | "glass" | "iron", THREE.BufferGeometry> {
  const m = new Mesher();
  if (far) farParts(m, s);
  else if (s.kind === "window") windowParts(m, s);
  else doorParts(m, s);
  const out = new Map<"paint" | "glass" | "iron", THREE.BufferGeometry>();
  for (const k of ["paint", "glass", "iron"] as const)
    if (m.buckets.has(k)) {
      const g = m.geometry(k, 1);
      g.deleteAttribute("aSid");
      out.set(k, g);
    }
  return out;
}

/** Every place a window or door goes, grouped by its model. Sizes are rounded to a few models and each copy is stretched to its true size. */
export class Placements {
  readonly by = new Map<string, { spec: Spec; at: THREE.Matrix4[]; sid: number[] }>();
  private size = new THREE.Matrix4();
  add(spec: Spec, f: Frame, x: number, y: number, z: number, sid: number) {
    const near = (v: number) => Math.max(0.6, Math.round(v / 0.3) * 0.3),
      s =
        spec.kind === "window"
          ? { ...spec, w: near(spec.w), h: near(spec.h) }
          : { ...spec, w: 0.9, h: 2.1 },
      k = specKey(s);
    let b = this.by.get(k);
    if (!b) this.by.set(k, (b = { spec: s, at: [], sid: [] }));
    b.at.push(f.matrix(x, y, z).multiply(this.size.makeScale(spec.w / s.w, spec.h / s.h, 1)));
    b.sid.push(sid);
  }
}
