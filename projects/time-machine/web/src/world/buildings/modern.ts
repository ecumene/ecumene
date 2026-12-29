import type { Building, Part, Tier, XY } from "../../data/types";
import { arena, type Kit } from "./arena";
import { spans } from "./bridges";
import { centre } from "./centre";
import type { Built, Dated, Site } from "./house";
import { majestic } from "./majestic";
import { cross, Frame, sub, unit, type Mesher, type Skin, type V2, type V3 } from "./mesher";
import type { Placements } from "./openings";
import { offset } from "./roof";
import { signals } from "./signals";

/**
 * Buildings put up since about 1950, made from the short description in Part.modern: floors in tiers from the ground up, each with one kind of front.
 * Outlines and heights come from today's map and the laser survey, the kind of front from photographs.
 */
const SKIN: Record<NonNullable<Tier["skin"]>, Skin> = {
  concrete: "panel",
  brick: "brickNew",
  panel: "paint",
  render: "render",
  metal: "metal",
  stone: "ashlar",
};
const scene = (x: number, y: number, h: number): V3 => [x, h, -y];
interface Side {
  i: number;
  a: XY;
  b: XY;
  L: number;
  f: Frame;
  g: (s: number) => number;
}

/** Buildings with a shape of their own. */
const MADE: Record<string, (k: Kit) => number> = { arena, centre, majestic };

export function modern(
  m: Mesher,
  places: Placements,
  site: Site,
  b: Building,
  p: Part,
  out: Built,
  row: Kit["row"],
): number {
  const M = p.modern!;
  if (M.bridges) spans({ m, site, b, p, out, row }, M.bridges);
  if (M.made) return MADE[M.made]({ m, site, b, p, out, row });
  const own = m.sid;
  if (M.unit) m.sid = row(M.unit, b.from, b.to);
  const along = (i: number) =>
    [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const u = p.poly[i],
        v = p.poly[(i + 1) % p.poly.length];
      return site.ground(u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, b);
    });
  const front =
    p.front[0] ??
    p.poly.reduce((k, _, i) => {
      const L = (j: number) =>
        Math.hypot(
          p.poly[(j + 1) % p.poly.length][0] - p.poly[j][0],
          p.poly[(j + 1) % p.poly.length][1] - p.poly[j][1],
        );
      return L(i) > L(k) ? i : k;
    }, 0);
  const ends = along(front),
    floor = M.floor ?? (Math.min(...ends) + Math.max(...ends)) / 2 + 0.1,
    wall = SKIN[M.skin ?? "concrete"];
  let y = floor,
    under: V2[] | null = null;
  const last = M.tiers.length - 1,
    parapet = M.parapet ?? 0.7;
  M.tiers.forEach((t, k) => {
    const poly = t.poly ?? p.poly,
      sides = around(poly, y, b, site),
      H = t.floors * t.h,
      skin = t.skin ? SKIN[t.skin] : wall,
      ch = skin === "ashlar" || skin === "metal" ? "raw" : t.second ? "shop" : "wall";
    // Where one tier stands out over another, its underside shows; where it stands back, the roof below it does.
    if (under && area(poly) > area(under) + 0.5) lid(m, poly, y, -1);
    else if (under && area(poly) < area(under) - 0.5) lid(m, under, y, 1, M.deck);
    for (const s of sides) {
      const isFront =
        Math.abs(s.f.z[0] - outward(p.poly, front)[0]) +
          Math.abs(s.f.z[2] + outward(p.poly, front)[1]) <
        0.2;
      for (let i = 0; i < t.floors; i++)
        storey(m, places, out, b, t, s, i * t.h, k === 0 && i === 0, isFront, skin, ch);
      if (k === 0 && !M.over) footing(m, s, wall, t);
      if (k === last && isFront && s.L > 3 && M.flags) {
        const keep = m.sid;
        m.sid = row(M.flags.unit, b.from, Math.min(b.to, M.flags.to ?? b.to));
        signals(m, s.f, s.L, M.flags.h - y, M.flags.size, M.flags.word);
        m.sid = keep;
      }
      if (
        k === 0 &&
        isFront &&
        s.L > 3 &&
        p === b.parts[0] &&
        (t.kind === "glazed" || p.use === "public")
      )
        names(out, b, M.tiers, s, poly.indexOf(s.a));
      if (k === last && parapet > 0)
        m.quad(
          skin,
          ch,
          s.f.at(0, H),
          s.f.at(s.L, H),
          s.f.at(s.L, H + parapet),
          s.f.at(0, H + parapet),
          0.12,
        );
    }
    if (t.back && t.kind === "arcade") columns(m, p.poly, y, t, wall, b, site);
    under = poly;
    y += H;
  });
  const top = under!;
  if (M.over) lid(m, M.tiers[0].poly ?? p.poly, floor, -1);
  if (M.cap) {
    // A pointed roof, one slope to each side.
    const c = top.reduce(
        (t, q) => [t[0] + q[0] / top.length, t[1] + q[1] / top.length],
        [0, 0],
      ) as V2,
      eaves = offset(
        top,
        top.map(() => 0.22),
      ),
      tip = scene(...c, y + M.cap);
    eaves.forEach((a, i) => {
      const e = eaves[(i + 1) % eaves.length],
        A = scene(...a, y - 0.05),
        B = scene(...e, y - 0.05),
        u = unit(sub(B, A)),
        n = unit(cross(u, sub(tip, A)));
      m.face(
        b.look?.roofColour ? "asphaltShingle" : "shingle",
        "roof",
        [A, B, tip],
        n,
        A,
        u,
        cross(n, u),
        () => 0.1,
      );
      m.quad(
        "paint",
        "trim",
        scene(...top[i], y - 0.3),
        scene(...top[(i + 1) % top.length], y - 0.3),
        B,
        A,
        0.25,
      );
    });
    out.top = Math.max(out.top, y + M.cap);
    m.sid = own;
    return floor;
  }
  lid(m, top, y, 1, M.deck);
  if (parapet > 0) {
    const inner = offset(
      top,
      top.map(() => -0.3),
    );
    top.forEach((a, i) => {
      const j = (i + 1) % top.length,
        u = scene(...a, y + parapet),
        v = scene(...top[j], y + parapet),
        w = scene(...inner[j], y + parapet),
        x = scene(...inner[i], y + parapet);
      m.quad("paint", "trim", u, v, w, x, 0.2);
      m.quad("panel", "wall", scene(...inner[j], y), scene(...inner[i], y), x, w, 0.35);
    });
  }
  let peak = y + parapet;
  if (M.plant) {
    // Lift motors and fans in a box set in from the edges.
    const h = M.plant[0],
      room = M.room ?? [];
    if (room.length > 2) {
      for (const s of around(room, y, b, site))
        m.quad("metal", "raw", s.f.at(0, 0), s.f.at(s.L, 0), s.f.at(s.L, h), s.f.at(0, h), 0.2);
      lid(m, room, y + h, 1);
      peak = y + h;
    }
  }
  out.planes.push({ poly: p.poly, planes: [{ at: p.poly[0], into: [0, 1], base: y, slope: 0 }] });
  out.top = Math.max(out.top, peak);
  m.sid = own;
  return floor;
}

const area = (p: V2[]) =>
  Math.abs(
    p.reduce((s, a, i) => {
      const b = p[(i + 1) % p.length];
      return s + a[0] * b[1] - b[0] * a[1];
    }, 0),
  ) / 2;
const outward = (poly: XY[], i: number): V2 => {
  const a = poly[i],
    b = poly[(i + 1) % poly.length],
    L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[1] - a[1]) / L, -(b[0] - a[0]) / L];
};
const around = (poly: V2[], y: number, b: Building, site: Site): Side[] =>
  poly.flatMap((a, i) => {
    const c = poly[(i + 1) % poly.length],
      L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (L < 0.05) return [];
    const d: V2 = [(c[0] - a[0]) / L, (c[1] - a[1]) / L],
      n: V2 = [d[1], -d[0]];
    return [
      {
        i,
        a,
        b: c,
        L,
        f: new Frame(scene(a[0], a[1], y), [d[0], 0, -d[1]], [0, 1, 0], [n[0], 0, -n[1]]),
        g: (s: number) =>
          site.ground(a[0] + d[0] * s + n[0] * 0.2, a[1] + d[1] * s + n[1] * 0.2, b) - y,
      },
    ];
  });
const lid = (m: Mesher, poly: V2[], y: number, up: 1 | -1, bare = false) => {
  const ring = poly.map(([a, b]) => scene(a, b, y));
  m.face(
    up > 0 && !bare ? "tar" : "panel",
    up > 0 && !bare ? "raw" : "wall",
    up > 0 ? ring : ring.reverse(),
    [0, up, 0],
    ring[0],
    [1, 0, 0],
    [0, 0, -1],
    () => (up > 0 ? 0.1 : 0.4),
  );
};

/** Wall from the lowest floor down into the sloping ground. */
function footing(m: Mesher, s: Side, skin: Skin, t: Tier) {
  const n = Math.max(1, Math.ceil(s.L / 2)),
    at = (i: number) => (s.L * i) / n,
    low = Array.from({ length: n + 1 }, (_, i) => Math.min(-0.01, s.g(at(i)) - 0.4));
  void t;
  m.face(
    skin,
    "wall",
    [...low.map((h, i) => s.f.at(at(i), h)), s.f.at(s.L, 0), s.f.at(0, 0)],
    s.f.z,
    s.f.at(0, 0),
    s.f.x,
    s.f.y,
    (v) => 0.15 + 0.5 * Math.exp(-Math.max(0, v[1] - s.f.o[1] - s.g(0)) / 0.5),
  );
}

/** A deep porch with a pair of glass doors at the back. Returns the hole to leave in the wall. */
function entrance(
  m: Mesher,
  out: Built,
  b: Building,
  s: Side,
  y: number,
  x0: number,
  x1: number,
  top: number,
  skin: Skin,
  ch: "wall" | "shop" | "raw",
): V3[] {
  const { f } = s,
    D = 1.1,
    a = y + Math.max(0, s.g((x0 + x1) / 2)) + 0.03,
    c = y + top,
    mid = (x0 + x1) / 2,
    H = 2.3;
  m.quad(skin, ch, f.at(x0, a, 0), f.at(x1, a, 0), f.at(x1, a, -D), f.at(x0, a, -D), 0.3);
  m.quad(skin, ch, f.at(x0, c, -D), f.at(x1, c, -D), f.at(x1, c, 0), f.at(x0, c, 0), 0.4);
  m.quad(skin, ch, f.at(x0, a, 0), f.at(x0, a, -D), f.at(x0, c, -D), f.at(x0, c, 0), 0.3);
  m.quad(skin, ch, f.at(x1, a, -D), f.at(x1, a, 0), f.at(x1, c, 0), f.at(x1, c, -D), 0.3);
  m.glass(
    f.at(x0, a, -D),
    f.at(x1, a, -D),
    f.at(x1, c, -D),
    f.at(x0, c, -D),
    2,
    1,
    3,
    undefined,
    "accent",
  );
  m.box("paint", "sash", f, x0, a + H, -D, x1 - x0, 0.09, 0.08, "k", 0.05);
  for (const x of [x0, mid - 0.04, x1 - 0.08])
    m.box("paint", "sash", f, x, a, -D, 0.08, H, 0.08, "k", 0.05);
  out.all.doors.push({ at: f.at(mid, 0, 0.5), from: b.from, to: b.to } as { at: V3 } & Dated);
  return [f.at(x0, a), f.at(x0, c), f.at(x1, c), f.at(x1, a)];
}

/** A thin upright slab that stands well out at the pavement and slopes back to the wall at its top. */
function fin(m: Mesher, s: Side, y: number, x: number, top: number) {
  const { f } = s,
    a = y + s.g(x) - 0.05,
    c = y + top,
    W = 0.17,
    low = 0.85,
    high = 0.12,
    p = (u: number, v: number, z: number) => f.at(x + u, v, z);
  m.quad("panel", "trim", p(0, a, low), p(W, a, low), p(W, c, high), p(0, c, high), 0.1);
  m.quad("panel", "trim", p(0, a, 0), p(0, a, low), p(0, c, high), p(0, c, 0), 0.2);
  m.quad("panel", "trim", p(W, a, low), p(W, a, 0), p(W, c, 0), p(W, c, high), 0.2);
  m.quad("panel", "trim", p(0, c, high), p(W, c, high), p(W, c, 0), p(0, c, 0), 0.1);
}

/** One floor of one side. Bays whose windows would be under the ground are walled up. */
function storey(
  m: Mesher,
  places: Placements,
  out: Built,
  b: Building,
  t: Tier,
  s: Side,
  y: number,
  ground: boolean,
  front: boolean,
  skin: Skin,
  ch: "wall" | "shop" | "raw",
) {
  const { f, L } = s,
    h = t.h,
    kind = L < 1.6 ? "blank" : t.kind,
    pier =
      t.pier !== undefined
        ? Math.min(t.pier, L * 0.3)
        : kind === "curtain" || kind === "glazed" || kind === "arcade"
          ? 0.12
          : Math.min(0.5, L * 0.06),
    n = Math.max(1, Math.round((L - 2 * pier) / (t.bay ?? (kind === "punched" ? 3.2 : 1.6)))),
    w = (L - 2 * pier) / n;
  if (t.clad?.includes(s.i)) {
    m.quad("vinyl", "shop", f.at(0, y), f.at(L, y), f.at(L, y + h), f.at(0, y + h), 0.1);
    return;
  }
  const sill =
      t.sill ??
      {
        ribbon: 1.0,
        curtain: 0.0,
        punched: 0.95,
        fins: 0.5,
        blank: 0,
        glazed: 0.12,
        arcade: 0.12,
        decks: 1.05,
      }[kind],
    head = Math.min(
      h - 0.12,
      t.head ??
        {
          ribbon: 2.5,
          curtain: h,
          punched: 2.45,
          fins: h - 0.35,
          blank: 0,
          glazed: h - 0.55,
          arcade: h - 0.4,
          decks: h - 0.55,
        }[kind],
    );
  const wallFace = (x0: number, x1: number, y0: number, y1: number, z = 0) => {
    if (x1 - x0 > 0.01 && y1 - y0 > 0.01)
      m.quad(
        skin,
        ch,
        f.at(x0, y + y0, z),
        f.at(x1, y + y0, z),
        f.at(x1, y + y1, z),
        f.at(x0, y + y1, z),
        0.1,
      );
  };
  if (kind === "blank") {
    wallFace(0, L, 0, h);
    return;
  }
  const free = Array.from({ length: n }, (_, i) =>
      [0.1, 0.5, 0.9].every((k) => s.g(pier + w * (i + k)) < y + sill + 0.1),
    ),
    runs: [number, number][] = [];
  free.forEach((ok, i) => {
    if (ok) {
      const r = runs.at(-1);
      if (r && r[1] === i) r[1] = i + 1;
      else runs.push([i, i + 1]);
    }
  });
  if (kind === "punched") {
    const open = w * (t.open ?? 0.55),
      ww = Math.max(0.5, Math.min(w - 0.3, open)),
      holes: V3[][] = [],
      way = ground && t.entry?.[0] === s.i ? t.entry[1] : -1;
    if (ground) for (const [e, k] of t.solid ?? []) if (e === s.i) free[k < 0 ? n + k : k] = false;
    if (way >= 0) {
      free[way] = false;
      holes.push(
        entrance(
          m,
          out,
          b,
          s,
          y,
          pier + w * way + 0.25,
          pier + w * (way + 1) - 0.15,
          head + 0.8,
          skin,
          ch,
        ),
      );
      for (let k = way; k <= n; k++) fin(m, s, y, Math.min(L - 0.2, pier + w * k), head + 0.8);
    }
    free.forEach((ok, i) => {
      if (!ok) return;
      const x = pier + w * (i + 0.5);
      holes.push([
        f.at(x - ww / 2, y + sill),
        f.at(x - ww / 2, y + head),
        f.at(x + ww / 2, y + head),
        f.at(x + ww / 2, y + sill),
      ]);
      places.add(
        {
          kind: "window",
          w: ww,
          h: head - sill,
          sash: ww > 1.7 ? "offices" : "office",
          head: "none",
          depth: 0.16,
          casing: 0.05,
        },
        f,
        x,
        y + sill,
        0,
        m.sid,
      );
    });
    m.face(
      skin,
      ch,
      [f.at(0, y), f.at(L, y), f.at(L, y + h), f.at(0, y + h)],
      f.z,
      f.at(0, y),
      f.x,
      f.y,
      () => 0.1,
      holes,
    );
    // Panels of another colour between the windows of one floor and the next make upright stripes.
    if (t.strip)
      free.forEach((ok, i) => {
        if (ok && (t.strip !== "middle" || n < 5 || (i > 0 && i < n - 1)))
          for (const [a, b] of [
            [0, sill],
            [head, h],
          ])
            m.quad(
              "panel",
              "trim",
              f.at(pier + w * (i + 0.5) - ww / 2, y + a, 0.015),
              f.at(pier + w * (i + 0.5) + ww / 2, y + a, 0.015),
              f.at(pier + w * (i + 0.5) + ww / 2, y + b, 0.015),
              f.at(pier + w * (i + 0.5) - ww / 2, y + b, 0.015),
              0.1,
            );
      });
    return;
  }
  const deep =
    kind === "curtain"
      ? 0.03
      : kind === "fins"
        ? 0.35
        : kind === "decks"
          ? 0.6
          : kind === "glazed" || kind === "arcade"
            ? 0.2
            : 0.16;
  // Solid wall wherever there is no run of glass.
  let x = 0;
  for (const [i, j] of runs) {
    const x0 = pier + w * i,
      x1 = pier + w * j;
    wallFace(x, x0, 0, h);
    wallFace(x0, x1, 0, sill);
    wallFace(x0, x1, head, h);
    x = x1;
  }
  wallFace(x, L, 0, h);
  for (const [i, j] of runs) {
    const x0 = pier + w * i,
      x1 = pier + w * j,
      a = y + sill,
      c = y + head,
      side = (z: number, u: number, v: number) =>
        m.quad(skin, ch, f.at(z, u, 0), f.at(z, u, -deep), f.at(z, v, -deep), f.at(z, v, 0), 0.15);
    if (kind !== "curtain") {
      m.quad(
        skin,
        ch,
        f.at(x0, a, 0),
        f.at(x1, a, 0),
        f.at(x1, a, -deep),
        f.at(x0, a, -deep),
        0.25,
      );
      m.quad(
        skin,
        ch,
        f.at(x0, c, -deep),
        f.at(x1, c, -deep),
        f.at(x1, c, 0),
        f.at(x0, c, 0),
        0.35,
      );
      side(x0, a, c);
      m.quad(
        skin,
        ch,
        f.at(x1, a, -deep),
        f.at(x1, a, 0),
        f.at(x1, c, 0),
        f.at(x1, c, -deep),
        0.15,
      );
    }
    if (kind === "decks") {
      m.quad(
        "dark",
        "raw",
        f.at(x0, a, -deep),
        f.at(x1, a, -deep),
        f.at(x1, c, -deep),
        f.at(x0, c, -deep),
      );
      for (let k = i; k <= j; k += 3)
        m.box(skin, ch, f, pier + w * k - 0.2, a, -deep, 0.4, c - a, deep - 0.05, "ktb", 0.2);
      continue;
    }
    const doorAt =
      ground && front && (kind === "glazed" || kind === "arcade") && i === runs[0][0]
        ? i + Math.floor((j - i) / 2)
        : -1;
    m.glass(
      f.at(x0, a, -deep),
      f.at(x1, a, -deep),
      f.at(x1, c, -deep),
      f.at(x0, c, -deep),
      j - i,
      1,
      ground && (kind === "glazed" || kind === "arcade") && b.parts[0].use.startsWith("S") ? 1 : 3,
      undefined,
      "accent",
    );
    if (kind === "curtain") {
      m.quad(
        "paint",
        "shop",
        f.at(x0, y, 0),
        f.at(x1, y, 0),
        f.at(x1, y + 0.85, 0),
        f.at(x0, y + 0.85, 0),
        0.08,
      );
      m.quad(
        "paint",
        "shop",
        f.at(x0, c - 0.3, 0),
        f.at(x1, c - 0.3, 0),
        f.at(x1, c, 0),
        f.at(x0, c, 0),
        0.08,
      );
      m.box("paint", "sash", f, x0, y + 0.85, -0.03, x1 - x0, 0.06, 0.07, "klr");
    }
    for (let k = i; k <= j; k++) {
      const xm = pier + w * k;
      if (kind === "fins")
        m.box(skin, ch, f, xm - 0.14, y, -deep, 0.28, h, deep + 0.3, "ktb", 0.12);
      else
        m.box(
          "paint",
          "sash",
          f,
          xm - 0.03,
          kind === "curtain" ? y : a,
          -deep,
          0.06,
          kind === "curtain" ? h : c - a,
          kind === "curtain" ? 0.1 : 0.07,
          "ktb",
          0.05,
        );
    }
    if (kind !== "curtain") {
      m.box("paint", "sash", f, x0, a, -deep, x1 - x0, 0.06, 0.06, "klr");
      m.box("paint", "sash", f, x0, c - 0.06, -deep, x1 - x0, 0.06, 0.06, "klr");
    }
    if (doorAt >= 0) {
      const xd = pier + w * (doorAt + 0.5),
        W = Math.min(1.9, w - 0.1),
        H = Math.min(2.2, c - a);
      m.box("paint", "sash", f, xd - W / 2 - 0.08, y + 0.02, -deep, W + 0.16, H, 0.09, "k", 0.05);
      for (const q of [-1, 1])
        m.glass(
          f.at(xd + (q < 0 ? -W / 2 : 0.04), y + 0.12, -deep + 0.1),
          f.at(xd + (q < 0 ? -0.04 : W / 2), y + 0.12, -deep + 0.1),
          f.at(xd + (q < 0 ? -0.04 : W / 2), y + H - 0.08, -deep + 0.1),
          f.at(xd + (q < 0 ? -W / 2 : 0.04), y + H - 0.08, -deep + 0.1),
          1,
          1,
          3,
          undefined,
          "accent",
        );
      out.all.doors.push({ at: f.at(xd, 0, 0.5), from: b.from, to: b.to } as { at: V3 } & Dated);
    }
  }
}

/** Room for the names of the shops: a board over the glass, or big letters on a blank wall above it. */
function names(out: Built, b: Building, tiers: Tier[], s: Side, edge: number) {
  const t = tiers[0],
    big = tiers[1]?.kind === "blank",
    n = big ? 1 : Math.max(1, Math.min(3, Math.round(s.L / 9))),
    w = s.L / n;
  for (let k = 0; k < n; k++)
    out.all.signs.push({
      building: b.id,
      edge,
      unit: k,
      at: s.f.at(w * (k + 0.5), big ? t.h + 2.3 : t.kind === "glazed" ? t.h - 0.04 : 3.4, 0.1),
      right: s.f.x,
      out: s.f.z,
      w: Math.min(w - 0.6, big ? 13 : 8),
      h: big ? 1.35 : 0.64,
      from: b.from,
      to: b.to,
    });
}

/** Free-standing posts under an upper floor that stands out. */
function columns(m: Mesher, poly: XY[], y: number, t: Tier, skin: Skin, b: Building, site: Site) {
  for (const s of around(poly, y, b, site)) {
    const n = Math.max(1, Math.round(s.L / Math.max(3, t.bay ? t.bay * 3 : 5)));
    for (let i = 0; i < n; i++) {
      const x = (s.L * i) / n + 0.05;
      m.box(
        skin,
        "wall",
        s.f,
        x,
        Math.min(0, s.g(x)) - 0.3,
        -0.5,
        0.45,
        t.h * t.floors - Math.min(0, s.g(x)) + 0.3,
        0.45,
        "tb",
        0.2,
      );
    }
  }
}
