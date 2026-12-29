import type { Frame, Mesher, Rng, V2, V3 } from "./mesher";
import { sash } from "./openings";

/** A board a business name can be painted on. */
export interface SignSlot {
  building?: string;
  edge?: number;
  unit?: number;
  /** Nothing is lettered here: shops before plate glass had plain friezes. */ blank?: boolean;
  at: V3;
  right: V3;
  out: V3;
  w: number;
  h: number;
}

/**
 * The ground floor of a street front is written as letters from left to right, as seen from the street:
 *   D house door   d shop door   S shop window   W house window   G gateway   . plain wall
 * Round brackets join parts under one cornice carried on pilasters. "(D.dS)" is no. 57 New Gower Street in photograph 2714:
 * a house door, a piece of clapboard, a shop door and a shop window, all under one cornice.
 */
export type Mark = "D" | "d" | "S" | "W" | "G" | ".";
export interface Piece {
  t: Mark;
  x0: number;
  x1: number;
  g: number;
}
/** old: small panes between flat pilasters, as in the photographs of the 1880s. plate: big panes, consoles and a name board. modern: plain frames and a flat fascia. */
export type Make = "old" | "plate" | "modern";

const FIXED: Record<Make, Partial<Record<Mark, number>>> = {
  old: { D: 0.92, d: 1.04, G: 2.5 },
  plate: { D: 0.92, d: 1.06, G: 2.6 },
  modern: { D: 0.95, d: 1.0, G: 2.6 },
};
const FLEX: Record<Make, Partial<Record<Mark, [number, number, number]>>> = {
  old: { S: [1.6, 0.75, 2.1], W: [1.5, 0.95, 2.6], ".": [0.55, 0.12, 50] },
  plate: { S: [2, 0.8, 4], W: [1.5, 0.95, 2.6], ".": [0.4, 0.1, 50] },
  modern: { S: [2.4, 0.8, 6], W: [1.5, 0.95, 2.6], ".": [0.4, 0.1, 50] },
};
export const PIL: Record<Make, number> = { old: 0.2, plate: 0.18, modern: 0.14 };

/** Where every part of a front lies, in metres from its left end, and the span of each bracketed group with its pilasters. */
export function layout(
  code: string,
  w: number,
  make: Make,
): { pieces: Piece[]; groups: { x0: number; x1: number }[]; pil: number } {
  const marks: { t: Mark; g: number }[] = [];
  let g = -1,
    n = 0;
  for (const c of code) {
    if (c === "(") g = n++;
    else if (c === ")") g = -1;
    else marks.push({ t: c as Mark, g });
  }
  // Pilasters stand at both ends of a group and between its parts.
  const before = (i: number) => (marks[i].g >= 0 ? 1 : 0),
    after = (i: number) => (marks[i].g >= 0 && marks[i + 1]?.g !== marks[i].g ? 1 : 0);
  const count = marks.reduce((s, _, i) => s + before(i) + after(i), 0);
  let pil = PIL[make];
  const need = marks.reduce((s, m) => s + (FIXED[make][m.t] ?? FLEX[make][m.t]![1]), 0),
    squeeze = Math.min(1, w / (need + count * pil));
  pil *= squeeze;
  const size = marks.map((m) => (FIXED[make][m.t] ?? 0) * squeeze),
    flex = marks.map((m) => FLEX[make][m.t]),
    free = new Set(marks.map((_, i) => i).filter((i) => flex[i]));
  let room = w - count * pil - size.reduce((s, v) => s + v, 0);
  while (free.size) {
    const sum = [...free].reduce((s, i) => s + flex[i]![0], 0),
      bad = [...free].find((i) => {
        const v = (room * flex[i]![0]) / sum;
        return v > flex[i]![2] + 1e-6 || v < flex[i]![1] * squeeze - 1e-6;
      });
    if (bad === undefined || free.size === 1) {
      for (const i of free) size[i] = (room * flex[i]![0]) / sum;
      break;
    }
    const v = (room * flex[bad]![0]) / sum;
    size[bad] = v > flex[bad]![2] ? flex[bad]![2] : flex[bad]![1] * squeeze;
    room -= size[bad];
    free.delete(bad);
  }
  const over = w - count * pil - size.reduce((s, v) => s + v, 0);
  let x = Math.max(0, over / 2);
  const pieces: Piece[] = [],
    groups: { x0: number; x1: number }[] = [];
  marks.forEach((m, i) => {
    if (m.g >= 0 && marks[i - 1]?.g !== m.g) groups[m.g] = { x0: x, x1: x };
    x += before(i) * pil;
    pieces.push({ t: m.t, x0: x, x1: x + size[i], g: m.g });
    x += size[i] + after(i) * pil;
    if (m.g >= 0) groups[m.g].x1 = x;
  });
  return { pieces, groups, pil };
}

/** A likely front for a shop of this width when no photograph shows it. */
export function likely(r: Rng, w: number, house: boolean, make: Make): string {
  const of = (...a: string[]) => a[Math.floor(r() * a.length)];
  if (make === "modern")
    return w < 3.4
      ? of("(dS)", "(Sd)")
      : w < 6
        ? house
          ? of("(DSd)", "(SdD)", "(dS)D")
          : of("(SdS)", "(Sd)", "(dS)")
        : w < 9
          ? house
            ? of("(SdS)D", "D(SdS)")
            : of("(SdS)", "(SSd)")
          : of("(SSdSS)", "(SdSSdS)");
  if (w < 3.4) return of("(dS)", "(Sd)");
  if (w < 5) return house ? of("(SdD)", "(DdS)", "(SdS)") : of("(SdS)", "(SdS)", "(dS).");
  if (w < 7)
    return house
      ? of("(SdSD)", "(DSdS)", "(D.dS)", "(SdS).D")
      : of("(SdS)", "(SdS)", "(S.dS)", "(SdS).");
  if (w < 10)
    return house
      ? of("(SdS)WD", "DW(SdS)", "(SdS).D", "(SdSdD)")
      : of("(SdSS)", "(SSdS)", "(SdS)W", "(SdSdS)");
  return house ? of("(SdSSdS)D", "D(SdSSdS)") : of("(SdSSdS)", "(SSdSS)", "(SdSdS)W");
}

export interface FrontOptions {
  code: string;
  make: Make;
  year: number;
  top: number;
  /** Height of the shop window sills above the floor. */
  sill: number;
  /** Clapboards run down below the old shop windows; otherwise panelled woodwork. */
  boarded: boolean;
  /** Panes of the old shop windows: 0.39 by 0.65 m, or small ones of 0.29 by 0.38. */
  big?: boolean;
  ground: (s: number) => number;
}
export interface FrontHooks {
  sign: (s: SignSlot) => void;
  step: (x: number, w: number) => void;
  window: (x: number) => void;
  door: (x: number) => void;
}
export interface Opening {
  s: number;
  y: number;
  w: number;
  h: number;
}

/** Builds the ground floor of a front and returns the parts of the wall it takes out. */
export function groundFront(
  m: Mesher,
  f: Frame,
  w: number,
  o: FrontOptions,
  on: FrontHooks,
): Opening[] {
  const { pieces, groups, pil } = layout(o.code, w, o.make),
    holes: Opening[] = [];
  for (const p of pieces)
    if (p.g < 0) {
      const mid = (p.x0 + p.x1) / 2;
      if (p.t === "W") on.window(mid);
      else if (p.t === "D") on.door(mid);
      else if (p.t === "S" || p.t === "d") {
        groups.push({ x0: p.x0, x1: p.x1 });
        p.g = groups.length - 1;
      } else if (p.t === "G") {
        gate(m, f, p.x0 + 0.1, p.x1 - 0.1, Math.min(o.top - 0.2, 2.5));
        holes.push({ s: mid, y: 0.01, w: p.x1 - p.x0 - 0.2, h: Math.min(o.top - 0.2, 2.5) });
      }
    }
  groups.forEach((g, i) => {
    const inside = pieces.filter((p) => p.g === i);
    holes.push(...(o.make === "old" ? oldShop : plateShop)(m, f, g.x0, g.x1, inside, pil, o, on));
  });
  return holes;
}

/** Shopfronts of the photographs of the 1880s: flat pilasters with a neck and a cap, a plain frieze and one crown moulding, small panes, clapboard wherever there is no opening. */
function oldShop(
  m: Mesher,
  f: Frame,
  x0: number,
  x1: number,
  pieces: Piece[],
  pil: number,
  o: FrontOptions,
  on: FrontHooks,
): Opening[] {
  const C = "shop" as const,
    { top } = o,
    ent = Math.max(0.34, Math.min(0.5, top * 0.17)),
    head = top - ent,
    holes: Opening[] = [],
    crown = 0.15;
  const pilaster = (x: number, pw = pil) => {
    const g = o.ground(x + pw / 2);
    m.box("paint", C, f, x, g - 0.15, 0, pw, head - g + 0.15, 0.045, "kbt", 0.12);
    m.box("paint", C, f, x - 0.012, g - 0.15, 0, pw + 0.024, 0.4, 0.062, "kb", 0.5);
    m.box("paint", C, f, x - 0.008, head - 0.17, 0, pw + 0.016, 0.028, 0.058, "k", 0.15);
    m.moulding(
      "paint",
      C,
      f,
      x - 0.02,
      x + pw + 0.02,
      head - 0.075,
      [
        [0.045, 0],
        [0.06, 0.012],
        [0.075, 0.045],
        [0.075, 0.075],
        [0, 0.075],
      ],
      0.12,
    );
  };
  pilaster(x0);
  pilaster(x1 - pil);
  pieces.forEach((p, i) => {
    const next = pieces[i + 1];
    if (next) pilaster(p.x1, next.x0 - p.x1);
  });
  m.box("paint", C, f, x0, head, 0, x1 - x0, ent - crown, 0.05, "kt", 0.14);
  m.moulding(
    "paint",
    C,
    f,
    x0 - 0.05,
    x1 + 0.05,
    top - crown,
    [
      [0.05, 0],
      [0.07, 0.012],
      [0.085, 0.04],
      [0.13, 0.075],
      [0.175, 0.09],
      [0.18, 0.125],
      [0, 0.15],
    ],
    0.16,
  );
  for (const p of pieces) {
    const W = p.x1 - p.x0,
      mid = (p.x0 + p.x1) / 2,
      g = Math.min(o.ground(p.x0), o.ground(p.x1)) - 0.15;
    if (p.t === "S") {
      const y0 = o.sill,
        h = head - y0,
        z = -0.07,
        tall = o.big,
        rows = Math.max(2, Math.round(h / (tall ? 0.65 : 0.38))),
        cols = Math.max(2, Math.round(W / (tall ? 0.39 : 0.29)));
      holes.push({ s: mid, y: y0, w: W, h });
      lining(m, f, p.x0, p.x1, y0, head, z - 0.035, C);
      sash(m, f, p.x0, y0, z, W, h, cols, rows, 0.042, 0.05, 0.02, C);
      m.moulding(
        "paint",
        C,
        f,
        p.x0,
        p.x1,
        y0 - 0.05,
        [
          [0.0, 0],
          [0.05, 0.006],
          [0.07, 0.03],
          [0.06, 0.045],
          [0, 0.055],
        ],
        0.25,
      );
      if (!o.boarded) {
        m.box("paint", C, f, p.x0, g, 0, W, y0 - 0.05 - g, 0.022, "kblr", 0.45);
        const n = Math.max(1, Math.round(W / 0.62));
        for (let i = 0; i < n; i++)
          panel(
            m,
            f,
            p.x0 + (W * i) / n + 0.07,
            0.09,
            p.x0 + (W * (i + 1)) / n - 0.07,
            y0 - 0.12,
            0.034,
            C,
          );
      }
    } else if (p.t === "W") on.window(mid);
    else if (p.t === "G") {
      gate(m, f, p.x0, p.x1, head);
      holes.push({ s: mid, y: 0.01, w: W, h: head - 0.01 });
    } else if (p.t === "d" || p.t === "D") {
      const shop = p.t === "d",
        z = shop ? -0.26 : -0.17,
        H = Math.min(shop ? 1.75 : 1.85, head - 0.03),
        x = p.x0,
        X = p.x1;
      holes.push({ s: mid, y: 0.002, w: W, h: head - 0.002 });
      lining(m, f, x, X, 0, head, z, C, false);
      m.quad(
        "roofBoard",
        "raw",
        f.at(x, 0.0, 0.03),
        f.at(X, 0.0, 0.03),
        f.at(X, 0.0, z),
        f.at(x, 0.0, z),
        0.5,
      );
      m.quad(
        "roofBoard",
        "raw",
        f.at(x, g, 0.03),
        f.at(X, g, 0.03),
        f.at(X, 0, 0.03),
        f.at(x, 0, 0.03),
        0.6,
      );
      const p0 = 0.055;
      for (const s of [x, X - p0]) m.box("paint", C, f, s, 0, z - 0.02, p0, head, 0.05, "kb", 0.2);
      if (head - H > 0.1) {
        m.box("paint", C, f, x + p0, H, z - 0.02, W - 2 * p0, 0.05, 0.05, "k", 0.15);
        if (shop || head - H < 0.2)
          m.quad(
            "paint",
            C,
            f.at(x + p0, H + 0.05, z),
            f.at(X - p0, H + 0.05, z),
            f.at(X - p0, head, z),
            f.at(x + p0, head, z),
            0.2,
          );
        else
          sash(
            m,
            f,
            x + p0,
            H + 0.05,
            z + 0.02,
            W - 2 * p0,
            head - H - 0.05,
            3,
            1,
            0.035,
            0.035,
            0.018,
            C,
          );
      } else
        m.quad(
          "paint",
          C,
          f.at(x + p0, H, z),
          f.at(X - p0, H, z),
          f.at(X - p0, head, z),
          f.at(x + p0, head, z),
          0.2,
        );
      if (shop)
        for (const k of [0, 1])
          leaf(
            m,
            f,
            x + p0 + (k * (W - 2 * p0)) / 2 + 0.003,
            (W - 2 * p0) / 2 - 0.006,
            H,
            z,
            true,
            k === 0,
          );
      else leaf(m, f, x + p0, W - 2 * p0, H, z, false, true);
      on.step(mid, W);
    }
  }
  return holes;
}

/** One leaf of a door standing with its face at z. */
function leaf(
  m: Mesher,
  f: Frame,
  x: number,
  w: number,
  h: number,
  z: number,
  glazed: boolean,
  knob: boolean,
) {
  const st = Math.min(0.1, w * 0.18),
    back = z - 0.022,
    mid = h * 0.42,
    C = "door" as const;
  m.quad(
    "paint",
    C,
    f.at(x, 0.01, back),
    f.at(x + w, 0.01, back),
    f.at(x + w, h, back),
    f.at(x, h, back),
    0.12,
  );
  for (const s of [x, x + w - st])
    m.box("paint", C, f, s, 0.01, back, st, h - 0.01, 0.022, "ktb", 0.1);
  for (const [y, d] of [
    [0.01, 0.19],
    [mid - 0.06, 0.13],
    [h - 0.1, 0.1],
  ] as const)
    m.box("paint", C, f, x + st, y, back, w - 2 * st, d, 0.0216, "klr", y < 0.1 ? 0.45 : 0.1);
  if (glazed)
    sash(
      m,
      f,
      x + st,
      mid + 0.07,
      back + 0.03,
      w - 2 * st,
      h - 0.1 - mid - 0.07,
      w > 0.7 ? 2 : 1,
      4,
      0.012,
      0.012,
      0.018,
      C,
    );
  else m.box("paint", C, f, x + w / 2 - st / 2, 0.2, back, st, h - 0.3, 0.0212, "ktb", 0.1);
  m.box(
    "iron",
    "raw",
    f,
    knob ? x + w - st * 0.75 : x + st * 0.25,
    h * 0.46,
    z,
    0.045,
    0.045,
    0.045,
    "k",
  );
}

/** Inside faces of an opening, from the wall back to z. */
function lining(
  m: Mesher,
  f: Frame,
  x: number,
  X: number,
  y0: number,
  y1: number,
  z: number,
  C: "shop" | "trim",
  floor = true,
) {
  m.quad("paint", C, f.at(x, y0, 0.0), f.at(x, y0, z), f.at(x, y1, z), f.at(x, y1, 0.0), 0.25);
  m.quad("paint", C, f.at(X, y0, z), f.at(X, y0, 0.0), f.at(X, y1, 0.0), f.at(X, y1, z), 0.25);
  m.quad("paint", C, f.at(x, y1, z), f.at(X, y1, z), f.at(X, y1, 0.0), f.at(x, y1, 0.0), 0.4);
  if (floor)
    m.quad("paint", C, f.at(x, y0, 0.0), f.at(X, y0, 0.0), f.at(X, y0, z), f.at(x, y0, z), 0.3);
}

function gate(m: Mesher, f: Frame, x0: number, x1: number, h: number) {
  const z = -0.1,
    mid = (x0 + x1) / 2;
  lining(m, f, x0, x1, 0, h, z, "trim", false);
  for (const [a, b] of [
    [x0, mid - 0.006],
    [mid + 0.006, x1],
  ])
    m.quad("board", "door", f.at(a, -0.1, z), f.at(b, -0.1, z), f.at(b, h, z), f.at(a, h, z), 0.35);
  for (const y of [0.35, h - 0.45])
    m.box("iron", "raw", f, x0 + 0.05, y, z, x1 - x0 - 0.1, 0.06, 0.012, "k", 0.3);
}

/** Shopfronts of joiner's work from wall to wall: panelled base, large panes, recessed door, name board, consoles and cornice; after 1925 without the ornament. */
function plateShop(
  m: Mesher,
  f: Frame,
  a: number,
  b: number,
  pieces: Piece[],
  pil: number,
  o: FrontOptions,
  on: FrontHooks,
): Opening[] {
  const C = "shop" as const,
    { top } = o,
    modern = o.make === "modern",
    riser = o.sill,
    fascia = modern ? 0.5 : 0.17 * top + 0.16,
    head = top - fascia,
    plate = o.year >= 1905,
    consoles = !modern,
    w = b - a;
  const pilaster = (x: number, pw = pil, end = false) => {
    const g = o.ground(x + pw / 2);
    if (modern) {
      m.box("paint", C, f, x, g - 0.2, 0, pw, head - g + 0.2, 0.035, "kbt", 0.15);
      return;
    }
    m.box("paint", C, f, x, g - 0.2, 0, pw, head + 0.05 - g + 0.2, 0.06, "kbt", 0.12);
    m.box("paint", C, f, x - 0.02, g - 0.2, 0, pw + 0.04, 0.45 - g, 0.085, "kb", 0.55);
    m.box("paint", C, f, x - 0.02, head - 0.02, 0, pw + 0.04, 0.1, 0.09, "k", 0.12);
    // Consoles carry the cornice at the two ends; the name board runs unbroken between them (photographs 2789 and 2793).
    if (consoles && end)
      m.moulding(
        "paint",
        C,
        f,
        x + 0.02,
        x + pw - 0.02,
        head + 0.06,
        [
          [0.06, 0],
          [0.1, 0.02],
          [0.11, 0.36],
          [0.16, 0.66],
          [0.2, 0.88],
          [0.2, 1],
        ].map(([z, y]): V2 => [z, y * (fascia - 0.24)]),
        0.12,
      );
  };
  const thin = (x: number, pw: number) => {
    const g = o.ground(x + pw / 2);
    m.box("paint", C, f, x, g - 0.2, 0, pw, head - g + 0.2, 0.04, "kbt", 0.15);
  };
  pilaster(a, pil, true);
  pilaster(b - pil, pil, true);
  pieces.forEach((p, i) => {
    const n = pieces[i + 1];
    if (n)
      (p.t === "D" || n.t === "D" || p.t === "." || n.t === "." ? pilaster : thin)(
        p.x1,
        n.x0 - p.x1,
      );
  });
  for (const { t, x0, x1 } of pieces) {
    const W = x1 - x0,
      mid = (x0 + x1) / 2,
      g = Math.min(o.ground(x0), o.ground(x1)) - 0.2;
    if (t === "S") {
      m.quad(
        "paint",
        C,
        f.at(x0, g, 0),
        f.at(x1, g, 0),
        f.at(x1, riser, 0),
        f.at(x0, riser, 0),
        0.5,
      );
      if (!modern) {
        const n = Math.max(1, Math.round(W / 0.75));
        for (let i = 0; i < n; i++)
          panel(
            m,
            f,
            x0 + (W * i) / n + 0.07,
            0.1,
            x0 + (W * (i + 1)) / n - 0.07,
            riser - 0.08,
            0.03,
            C,
          );
      }
      m.moulding(
        "paint",
        C,
        f,
        x0,
        x1,
        riser - 0.02,
        [
          [0.0, 0],
          [0.06, 0.012],
          [0.07, 0.04],
          [0.03, 0.055],
        ],
        0.25,
      );
      const cols = plate
          ? Math.max(1, Math.round(W / (modern ? 2.6 : 1.5)))
          : Math.max(1, Math.round(W / 0.66)),
        rows = plate ? 1 : 2,
        y0 = riser + 0.03,
        back = -0.09;
      // Lining of the opening, so nothing shows between the sash and the woodwork round it.
      lining(m, f, x0, x1, y0, head, back, C);
      sash(
        m,
        f,
        x0,
        y0,
        -0.02,
        W,
        head - y0,
        cols,
        rows,
        modern ? 0.032 : 0.05,
        modern ? 0.04 : 0.06,
        0.034,
        C,
      );
    } else if (t === "W") {
      m.quad("paint", C, f.at(x0, g, 0), f.at(x1, g, 0), f.at(x1, head, 0), f.at(x0, head, 0), 0.3);
    } else if (t === ".") {
      m.quad("paint", C, f.at(x0, g, 0), f.at(x1, g, 0), f.at(x1, head, 0), f.at(x0, head, 0), 0.3);
      if (W > 0.3) panel(m, f, x0 + 0.06, 0.2, x1 - 0.06, head - 0.15, 0.03, C);
    } else if (t === "G") {
      gate(m, f, x0, x1, head);
    } else {
      const house = t === "D",
        deep = house ? 0.14 : modern ? 0.75 : 0.62,
        H = Math.min(2.06, head - 0.12),
        z = -deep;
      // Recess: sides, ceiling, floor.
      m.quad(
        "paint",
        C,
        f.at(x0, 0, 0),
        f.at(x0, 0, z),
        f.at(x0, head, z),
        f.at(x0, head, 0),
        0.25,
      );
      m.quad(
        "paint",
        C,
        f.at(x1, 0, z),
        f.at(x1, 0, 0),
        f.at(x1, head, 0),
        f.at(x1, head, z),
        0.25,
      );
      m.quad(
        "paint",
        C,
        f.at(x0, head, z),
        f.at(x1, head, z),
        f.at(x1, head, 0),
        f.at(x0, head, 0),
        0.4,
      );
      const slab = modern ? "concrete" : "stone";
      m.quad(
        slab,
        "raw",
        f.at(x0, 0, 0.02),
        f.at(x1, 0, 0.02),
        f.at(x1, 0, z),
        f.at(x0, 0, z),
        0.6,
      );
      m.quad(
        slab,
        "raw",
        f.at(x0, g, 0.02),
        f.at(x1, g, 0.02),
        f.at(x1, 0, 0.02),
        f.at(x0, 0, 0.02),
        0.6,
      );
      const p = 0.05;
      for (const x of [x0, x1 - p]) m.box("paint", C, f, x, 0, z - 0.02, p, head, 0.06, "k", 0.25);
      m.quad(
        "paint",
        "door",
        f.at(x0 + p, 0, z),
        f.at(x1 - p, 0, z),
        f.at(x1 - p, H, z),
        f.at(x0 + p, H, z),
        0.15,
      );
      if (house)
        for (const [u, v] of [
          [x0 + 0.17, mid - 0.05],
          [mid + 0.05, x1 - 0.17],
        ]) {
          panel(m, f, u, 0.18, v, 0.9, z + 0.02, "door");
          panel(m, f, u, 1.05, v, H - 0.14, z + 0.02, "door");
        }
      else {
        panel(m, f, x0 + 0.18, 0.18, x1 - 0.18, 0.78, z + 0.02, "door");
        sash(m, f, x0 + 0.13, 0.9, z + 0.045, W - 0.26, H - 1.0, 1, 1, 0.05, 0.05, 0.02, "door");
      }
      m.box("iron", "raw", f, x1 - 0.16, 1.0, z, 0.05, 0.05, 0.05, "k");
      m.box("paint", C, f, x0, H, z, W, 0.07, 0.05, "k", 0.15);
      sash(
        m,
        f,
        x0 + p,
        H + 0.07,
        z + 0.035,
        W - 2 * p,
        head - H - 0.07,
        modern ? 1 : 2,
        1,
        0.035,
        0.035,
        0.018,
        C,
      );
      on.step(mid, W);
    }
  }
  // Fascia with the name board, and cornice above.
  m.quad("paint", C, f.at(a, head, 0), f.at(b, head, 0), f.at(b, top, 0), f.at(a, top, 0), 0.12);
  m.box("paint", C, f, a + pil, head + 0.02, 0, w - 2 * pil, 0.05, 0.05, "klr", 0.15);
  const h = fascia - (modern ? 0.1 : 0.2) - 0.09,
    sw = w - 2 * pil - 0.06;
  on.sign({ at: f.at((a + b) / 2, head + 0.08 + h / 2, 0.045), right: f.x, out: f.z, w: sw, h });
  const pr: V2[] = modern
    ? [
        [0.0, 0],
        [0.09, 0.01],
        [0.1, 0.05],
        [0.0, 0.08],
      ]
    : [
        [0.04, 0],
        [0.06, 0.02],
        [0.06, 0.04],
        [0.15, 0.08],
        [0.2, 0.11],
        [0.21, 0.16],
        [0.0, 0.2],
      ];
  m.moulding("paint", C, f, a - 0.02, b + 0.02, top - (modern ? 0.08 : 0.19), pr, 0.15);
  return [{ s: (a + b) / 2, y: -1, w: w, h: top + 1 }];
}

/** Raised rectangular frame, for panels. */
function panel(
  m: Mesher,
  f: Frame,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z: number,
  c: "shop" | "door" = "shop",
) {
  const t = 0.035,
    d = 0.018;
  if (x1 - x0 < 0.1 || y1 - y0 < 0.1) return;
  m.box("paint", c, f, x0, y0, z - d, t, y1 - y0, d, "k", 0.35);
  m.box("paint", c, f, x1 - t, y0, z - d, t, y1 - y0, d, "k", 0.35);
  m.box("paint", c, f, x0 + t, y0, z - d, x1 - x0 - 2 * t, t, d, "klr", 0.4);
  m.box("paint", c, f, x0 + t, y1 - t, z - d, x1 - x0 - 2 * t, t, d, "klr", 0.3);
}
