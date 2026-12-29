import type { Building, Part, XY } from "../../data/types";
import { groundFront, type Opening, type SignSlot } from "./front";
import { FLARE, houseFront, middles, near, windowsAcross } from "./kinds";
import { cross, Frame, Mesher, mul, rng, sub, unit, type Rng, type V2, type V3 } from "./mesher";
import { modern } from "./modern";
import { Placements, type DoorSpec, type WindowSpec } from "./openings";
import { ORIEL, oriel } from "./oriel";
import { gables, porch, tower } from "./postoffice";
import { climb, offset, reach, roofFaces, roofHeight, wallTop, type Plane } from "./roof";
import { COVER, fronts, resolve, units, type Style } from "./style";

export interface Site {
  ground: (x: number, y: number, b: Building) => number;
  /** True when another building standing at the same time covers this point. */
  taken: (x: number, y: number, b: Building, part: Part) => boolean;
}
/** A line of the state texture: a building, or a part of it with its own paint or its own span of years. `unit` counts house numbers along the front. */
export interface Row {
  b: number;
  unit: number;
  from: number;
  to: number;
}
/** What later shopfronts add: signs and doors that are there only for some of the building's years. */
export interface Dated {
  from: number;
  to: number;
}
/** `signs` and `doors` are those of the year now shown; `all` holds every year's. */
export interface Built {
  sid: number;
  b: Building;
  floor: number;
  top: number;
  planes: { poly: XY[]; planes: Plane[] }[];
  smoke: V3[];
  signs: SignSlot[];
  doors: V3[];
  all: { signs: (SignSlot & Dated)[]; doors: ({ at: V3 } & Dated)[] };
}

type Hole = Opening;
const len = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const scene = (x: number, y: number, h: number): V3 => [x, h, -y];
const q = (v: number, k = 0.05) => Math.round(v / k) * k;

/** Edges of a part with everything needed to build on them. */
interface Edge {
  i: number;
  a: XY;
  b: XY;
  L: number;
  d: V2;
  n: V2;
  front: boolean;
  party: boolean;
  frame: Frame;
  /** This wall rises behind a lower shop or porch of the same house that stands on the street; the height of that. */ over?: number;
}

export class HouseBuilder {
  private index = new Map<string, number>();
  private sid = 0;
  constructor(
    readonly m: Mesher,
    readonly places: Placements,
    readonly site: Site,
    readonly rows: Row[],
  ) {}

  /** The state line for a unit of the building over a span of years. The first unit over the whole life is the building's own. */
  private row(b: Building, unit: number, from = b.from, to = b.to) {
    if (!unit && from <= b.from && to >= b.to) return this.sid;
    const k = `${this.sid}|${unit}|${from}|${to}`;
    let i = this.index.get(k);
    if (i === undefined) {
      i = this.rows.length;
      this.rows.push({ b: this.sid, unit, from, to });
      this.index.set(k, i);
    }
    return i;
  }

  build(b: Building, sid: number): Built {
    this.m.sid = this.sid = sid;
    const turn = rng(b.id + "uv");
    this.m.shift = [turn() * 9.7, Math.floor(turn() * 24) * 0.105];
    const out: Built = {
      sid,
      b,
      floor: 0,
      top: 0,
      planes: [],
      smoke: [],
      signs: [],
      doors: [],
      all: { signs: [], doors: [] },
    };
    const mains = b.parts.filter((p) => p.kind === "main");
    const order = [...b.parts].sort(
      (x, y) => (x.kind === "main" ? 0 : 1) - (y.kind === "main" ? 0 : 1),
    );
    let floor = NaN;
    for (const p of order) {
      if (p.modern) {
        const f = modern(this.m, this.places, this.site, b, p, out, (unit, from, to) =>
          this.row(b, unit, from, to),
        );
        if (Number.isNaN(floor)) out.floor = floor = f;
        continue;
      }
      if (b.id.startsWith("46-postoffice+1@"))
        return (tower({ m: this.m, places: this.places, site: this.site, b, out }), out);
      // Two houses of different heights drawn as one building have a look each.
      const whole = b.look,
        own = p.kind === "main" ? whole?.parts?.[mains.indexOf(p)] : undefined;
      if (own) b.look = { ...whole, ...own };
      const style = resolve(b, p, p.kind === "main" ? b.look : undefined, b.from),
        f = this.part(b, p, style, out, floor, mains[0]);
      b.look = whole;
      if (p.kind === "main" && Number.isNaN(floor)) {
        floor = f;
        out.floor = f;
      }
      const eave = style.heights.reduce((s, v) => s + v, 0);
      if (p === mains[0]) {
        const kit = { m: this.m, places: this.places, site: this.site, b, out };
        if (b.place === "46-postoffice") porch(kit, eave);
        else if (b.place === "46-water-356") gables(kit, eave);
      }
    }
    return out;
  }

  private edges(p: Part, floor: number): Edge[] {
    return p.poly.map((a, i) => {
      const b = p.poly[(i + 1) % p.poly.length],
        L = len(a, b),
        d: V2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
        n: V2 = [d[1], -d[0]];
      return {
        i,
        a,
        b,
        L,
        d,
        n,
        front: p.front.includes(i),
        party: p.party.includes(i),
        frame: new Frame(scene(a[0], a[1], floor), [d[0], 0, -d[1]], [0, 1, 0], [n[0], 0, -n[1]]),
      };
    });
  }

  private part(
    b: Building,
    p: Part,
    st: Style,
    out: Built,
    mainFloor: number,
    main?: Part,
  ): number {
    const { site } = this,
      r = rng(b.id + p.kind + p.poly[0].join());
    const at = (e: XY, f: XY, t: number): XY => [
      e[0] + (f[0] - e[0]) * t,
      e[1] + (f[1] - e[1]) * t,
    ];
    const along = (i: number) =>
      [0, 0.25, 0.5, 0.75, 1].map((t) =>
        site.ground(...at(p.poly[i], p.poly[(i + 1) % p.poly.length], t), b),
      );
    const all = p.poly.flatMap((_, i) => along(i)),
      fronts = p.front.length ? along(p.front[0]) : all;
    const cart = p.use === "stable" || p.use === "warehouse" || p.walls === "shed",
      middle = fronts[Math.floor(fronts.length / 2)];
    let floor =
      p.kind === "main"
        ? cart
          ? middle + 0.06
          : Math.max(...fronts) + st.step
        : p.kind === "out"
          ? all.reduce((s, v) => s + v, 0) / all.length + st.step
          : Math.max(...all) + 0.12;
    if (p.kind === "ext" && !Number.isNaN(mainFloor))
      floor = Math.min(Math.max(floor, mainFloor - 2.6), mainFloor + 2.6);
    const E = this.edges(p, floor);
    if (p.kind === "main")
      for (const e of E)
        if (e.party && e.L > 2) {
          const x = (e.a[0] + e.b[0]) / 2 + e.n[0] * 0.4,
            y = (e.a[1] + e.b[1]) / 2 + e.n[1] * 0.4,
            low = b.parts.find(
              (o) => o.kind === "ext" && o.storeys + 0.9 <= p.storeys && within(o.poly, x, y),
            );
          if (
            low?.front.some((i) => {
              const u = low.poly[i],
                v = low.poly[(i + 1) % low.poly.length],
                l = len(u, v) || 1;
              return ((v[1] - u[1]) * e.n[0] - (v[0] - u[0]) * e.n[1]) / l > 0.8;
            })
          )
            Object.assign(e, { over: low.storeys * 2.5 + 0.5, party: false });
        }
    const eave = st.heights.reduce((s, v) => s + v, 0);
    const planes = this.roofPlanes(p, st, E, floor + eave, main);
    this.walls(b, p, st, E, floor, planes, r, out);
    // Each later covering of the same roof is made separately and shown in its years.
    const laid = (p.covers ?? []).filter(([y]) => y > b.from && y < b.to),
      skins: [number, Style["cover"]][] = [
        [b.from, COVER[(p.covers ?? []).filter(([y]) => y <= b.from).at(-1)?.[1] ?? p.cover]],
        ...laid.map(([y, c]): [number, Style["cover"]] => [y, COVER[c]]),
      ];
    skins.forEach(([from, cover], i) => {
      this.m.sid = this.row(b, 0, from, skins[i + 1]?.[0] ?? b.to);
      this.roof(p, { ...st, cover }, E, planes, floor + eave, r);
    });
    this.m.sid = this.sid;
    if (p.kind !== "out" || st.chimneys) this.chimneys(p, st, E, planes, r, out);
    out.planes.push({ poly: p.poly, planes });
    const cx = p.poly.reduce((s, v) => s + v[0], 0) / p.poly.length,
      cy = p.poly.reduce((s, v) => s + v[1], 0) / p.poly.length;
    out.top = Math.max(out.top, roofHeight(planes, cx, cy));
    return floor;
  }

  /** The front of the house, and the edge that faces away from it. */
  private axis(p: Part, E: Edge[], main?: Part) {
    let front = E.find((e) => e.over) ?? (p.front.length ? E[p.front[0]] : undefined);
    if (!front && p.kind === "ext" && main) {
      // An extension leans on the main house: its low side is the edge farthest from it.
      const c = main.poly.reduce<V2>(
        (s, v) => [s[0] + v[0] / main.poly.length, s[1] + v[1] / main.poly.length],
        [0, 0],
      );
      front = [...E]
        .filter((e) => e.L > 0.8)
        .sort(
          (u, v) =>
            ((v.a[0] + v.b[0]) / 2 - c[0]) * v.n[0] +
            ((v.a[1] + v.b[1]) / 2 - c[1]) * v.n[1] -
            (((u.a[0] + u.b[0]) / 2 - c[0]) * u.n[0] + ((u.a[1] + u.b[1]) / 2 - c[1]) * u.n[1]),
        )[0];
    }
    front ??= [...E].sort((u, v) => v.L - u.L)[0];
    const back = [...E].sort(
      (u, v) =>
        u.n[0] * front!.n[0] +
          u.n[1] * front!.n[1] -
          (v.n[0] * front!.n[0] + v.n[1] * front!.n[1]) || v.L - u.L,
    )[0];
    return { front, back };
  }

  private roofPlanes(p: Part, st: Style, E: Edge[], eave: number, main?: Part): Plane[] {
    const { front, back } = this.axis(p, E, main),
      k = Math.tan((st.pitch * Math.PI) / 180);
    const plane = (e: Edge, base: number, slope: number): Plane => ({
      at: e.a,
      into: [-e.n[0], -e.n[1]],
      base,
      slope,
    });
    // Depth of the footprint measured in from an edge, so an uneven footprint still gets an eave at one height.
    const depth = (e: Edge) =>
      Math.max(...p.poly.map((v) => -(v[0] - e.a[0]) * e.n[0] - (v[1] - e.a[1]) * e.n[1]));
    const far = (e: Edge): Plane => {
      const d = depth(e);
      return {
        at: [e.a[0] - e.n[0] * d, e.a[1] - e.n[1] * d],
        into: [e.n[0], e.n[1]],
        base: eave,
        slope: k,
      };
    };
    switch (st.roof) {
      case "flat":
        return [plane(front, eave, -k)];
      case "lean": {
        const d = depth(front);
        return [plane(front, eave, Math.min(k, 1.6 / Math.max(1, d)))];
      }
      case "gablefront": {
        const side = [...E].sort(
          (u, v) =>
            Math.abs(u.n[0] * front.n[0] + u.n[1] * front.n[1]) -
              Math.abs(v.n[0] * front.n[0] + v.n[1] * front.n[1]) || v.L - u.L,
        )[0];
        return [plane(side, eave, k), far(side)];
      }
      case "hip":
        return E.filter((e) => e.L > 1).map((e) => plane(e, eave, k));
      case "saltbox":
        return [plane(front, eave + 1.2, k), far(front)];
      case "gambrel":
        return [
          plane(front, eave, 2.4),
          { ...plane(front, eave + 1.9, 0.5) },
          { ...far(front), slope: 2.4 },
          { ...far(front), base: eave + 1.9, slope: 0.5 },
        ];
      case "mansard": {
        // Steep on the street fronts and at the back; the side walls run up to it as gables do.
        const steep = E.filter((e) => e.L > 1 && !e.party && (e.front || e.over || e === back)),
          run = st.rise / k,
          curve = FLARE.map(([d, h]): V2 => [d * run, h * st.rise]);
        return [
          ...(steep.length ? steep : [front]).map((e) => ({ ...plane(e, eave, k), curve })),
          plane(front, eave + st.rise, 0.02),
        ];
      }
      default:
        return back === front ? [plane(front, eave, k)] : [plane(front, eave, k), far(front)];
    }
  }

  private walls(
    b: Building,
    p: Part,
    st: Style,
    E: Edge[],
    floor: number,
    planes: Plane[],
    r: Rng,
    out: Built,
  ) {
    const main = p.kind === "main" ? E[p.front[0]] : undefined;
    for (const e of E) {
      if (e.L < 0.15) continue;
      const n = e === main ? units(b, p, e.L) : 1,
        cuts =
          (e === main && b.look?.split) || Array.from({ length: n - 1 }, (_, i) => (i + 1) / n),
        at = (t: number): XY => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
      for (let k = 0; k < n; k++) {
        const t0 = k ? cuts[k - 1] : 0,
          t1 = k + 1 < n ? cuts[k] : 1,
          one =
            n === 1
              ? e
              : {
                  ...e,
                  a: at(t0),
                  b: at(t1),
                  L: e.L * (t1 - t0),
                  frame: new Frame(e.frame.at(e.L * t0, 0), e.frame.x, e.frame.y, e.frame.z),
                };
        const style = k ? resolve(b, p, b.look, b.from, k) : st;
        this.m.sid = this.row(b, k);
        this.side(
          b,
          p,
          {
            ...style,
            heights: st.heights,
            siding: e.front || p.kind !== "main" ? style.siding : st.sides,
            sill: st.sill,
          },
          one,
          k,
          n,
          e === main,
          E,
          main,
          floor,
          planes,
          r,
          out,
        );
      }
      this.m.sid = this.sid;
    }
  }

  /** One wall, or one unit's share of a front. */
  private side(
    b: Building,
    p: Part,
    st: Style,
    e: Edge,
    unit: number,
    units: number,
    first: boolean,
    E: Edge[],
    main: Edge | undefined,
    floor: number,
    planes: Plane[],
    r: Rng,
    out: Built,
  ) {
    const { m, site } = this,
      wood =
        st.siding.startsWith("clap") ||
        st.siding === "board" ||
        st.siding === "shingleWall" ||
        st.siding === "vinyl" ||
        st.siding === "asbestos";
    const shed = p.kind === "out" || p.walls === "shed",
      masonry = !wood,
      base = shed ? 0 : -0.04,
      fulls = st.heights.reduce((s, v) => s + v, 0),
      look = b.look?.units?.[unit] ?? (units === 1 ? b.look : undefined);
    const top = wallTop(e.a, e.b, planes).map((t) => ({ s: t.s, h: t.h - floor })),
      f = e.frame,
      g = (s: number) => site.ground(e.a[0] + e.d[0] * s, e.a[1] + e.d[1] * s, b) - floor;
    const hidden = (x: number, z: number, y: number) => {
      const own =
        p.kind === "main" && b.parts.find((o) => o.kind === "ext" && within(o.poly, x, z));
      return own ? y < own.storeys * 2.5 + 0.4 : site.taken(x, z, b, p);
    };
    const open = (s: number, y: number, w: number, h: number, reach = 0.7, head = 0.16) => {
      const x = e.a[0] + e.d[0] * s + e.n[0] * reach,
        z = e.a[1] + e.d[1] * s + e.n[1] * reach;
      return (
        s - w / 2 > 0.16 &&
        s + w / 2 < e.L - 0.16 &&
        g(s) < y - 0.15 &&
        !hidden(x, z, y) &&
        [s - w / 2 - 0.12, s + w / 2 + 0.12].every((t) => heightAt(top, t) > y + h + head)
      );
    };
    const upper: Hole[] = [],
      lower: Hole[] = [],
      lone = rng(b.place + "side" + e.i);
    const win = (
      holes: Hole[],
      s: number,
      y: number,
      w: number,
      h: number,
      sash: WindowSpec["sash"],
      reach?: number,
      head?: number,
    ) => {
      w = q(w);
      h = q(h);
      if (!open(s, y, w, h, reach, head)) return false;
      holes.push({ s, y, w, h });
      this.places.add(
        {
          kind: "window",
          w,
          h,
          sash,
          head: st.head,
          depth: masonry ? 0.14 : 0.07,
          casing: masonry ? 0.05 : e.front ? st.casing : 0.1,
        },
        f,
        s,
        y,
        0,
        m.sid,
      );
      return true;
    };
    const span = { from: b.from, to: b.to };
    const door = (
      holes: Hole[],
      s: number,
      w: number,
      h: number,
      y = 0.0,
      grand = false,
      when = span,
    ) => {
      w = q(w);
      h = q(h);
      const transom = grand ? 0.35 : h < 1.88 ? 0.16 : 0.26,
        side = grand ? 0.25 : 0;
      const spec: DoorSpec = {
        kind: "door",
        w,
        h,
        transom,
        side,
        head: grand
          ? "cornice"
          : st.head === "none"
            ? "plain"
            : st.head === "pediment"
              ? "cornice"
              : st.head,
        depth: masonry ? 0.2 : 0.12,
        panels: st.sash === "6/6" ? 6 : st.sash === "1/1" ? 5 : 4,
        glazed: st.sash === "1/1",
        casing: st.lane ? 0.12 : 0.16,
      };
      holes.push({ s, y: y + 0.002, w: w + side * 2, h: h + transom });
      this.places.add(spec, f, s, y, 0, m.sid);
      this.steps(f, s, w + side * 2 + 0.3, y, g, masonry);
      out.all.doors.push({ at: f.at(s, y, 0.4), ...when });
    };
    const blind = site.taken(
        e.a[0] + e.d[0] * e.L * 0.5 + e.n[0] * 0.5,
        e.a[1] + e.d[1] * e.L * 0.5 + e.n[1] * 0.5,
        b,
        p,
      ),
      own = m.sid;
    const windows = (n: number, w: number, k: number) =>
      (first || !b.look?.plainSides ? look?.upper?.[k] : undefined)?.map((t) => t * w) ??
      middles(n, r, masonry || st.roof === "flat").map((t) => t * w);
    // The gable end of a corner house is a side wall even though it stands on a street.
    const gabled =
      e !== main &&
      !!main &&
      st.roof === "gable" &&
      !shed &&
      Math.abs(e.n[0] * main.n[0] + e.n[1] * main.n[1]) < 0.7;
    if (e.over || (e.front && p.kind === "main" && !gabled)) {
      const y1 = st.heights[0],
        w = e.L,
        n = st.bays || windowsAcross(st.kind, st.shop, w),
        works = p.use === "stable" || p.use === "warehouse" || p.use === "factory" || shed,
        upstairs = () => {
          let y = y1;
          const last = st.heights.length - 1,
            high = st.bay === "single" ? 1 : last,
            side = unit % 2 ? 0.3 : 0.7,
            edge = ORIEL.wide / 2 + 0.3;
          const hung =
              first && st.bay !== "none" && last > 0 && !works && w > 3.4
                ? Math.min(
                    w - edge,
                    Math.max(
                      edge,
                      windows(n, w, 0).reduce(
                        (s, v) => (Math.abs(v - side * w) < Math.abs(s - side * w) ? v : s),
                        Infinity,
                      ),
                    ),
                  )
                : NaN,
            bay =
              !Number.isNaN(hung) &&
              !hidden(
                e.a[0] + e.d[0] * hung + e.n[0] * 0.75,
                e.a[1] + e.d[1] * hung + e.n[1] * 0.75,
                y1 + 0.5,
              ) &&
              g(hung) < y1 - 2;
          if (bay)
            oriel(m, this.places, f, {
              x: hung,
              y: y1,
              heights: st.heights.slice(1, 1 + high),
              sill: st.sill,
              win: st.win,
              sash: st.sash,
              skin: st.siding,
              sid: m.sid,
            });
          st.heights.slice(1).forEach((h, k) => {
            if (works && w > 5)
              this.bigDoor(f, w / 2, 1.3, Math.min(1.9, h - 0.6), upper, y + 0.05);
            const wh = Math.min(st.win[1], h - st.sill - (k + 1 === last ? st.below : 0.3));
            windows(n, w, k).forEach(
              (s) =>
                (works && w > 5 && Math.abs(s - w / 2) < 1.3) ||
                (bay && k < high && Math.abs(s - hung) < edge + st.win[0] / 2 - 0.1) ||
                win(upper, s, y + st.sill, st.win[0], wh, st.sash, 0.5, 0.03),
            );
            y += h;
          });
        };
      if (e.over) {
        upstairs();
        this.wall(f, e, st, p, top, upper, g, base, null, fulls);
        return;
      }
      if (st.shop && (first || e.L > 5) && w > 2.4) {
        // The shopfront of each period is made separately and shown in its years; the storeys above stay. Its cornice stops under the sills upstairs.
        const own1 = rng(b.place + "shop" + unit)(),
          under = y1 + (st.heights.length > 1 ? st.sill - 0.14 : -0.05),
          cut = Math.min(under, masonry ? 4.7 : 3.25),
          corner =
            !first && main
              ? (main.i + 1) % E.length === e.i
                ? -1
                : (e.i + 1) % E.length === main.i
                  ? 1
                  : 0
              : 0;
        for (const [from, to, make, guess] of fronts(b, unit, w, p.use === "S+D")) {
          const holes: Hole[] = [],
            when = { from, to },
            plain = w > 8 ? ["W", "D", "W"] : ["W", "D"],
            code = first
              ? guess
              : make === "old" || !corner
                ? `.${plain.join(".")}.`
                : corner < 0
                  ? `(S).${plain.join(".")}`
                  : `${plain.join(".")}.(S)`;
          const lid = Math.min(
            cut,
            masonry
              ? make === "old"
                ? y1 * 0.9
                : 3.8 + own1 * 0.9
              : make === "old"
                ? 2.4 + own1 * 0.25
                : 2.7 + own1 * 0.5,
          );
          m.sid = this.row(b, unit, from, to);
          const cutouts = groundFront(
            m,
            f,
            w,
            {
              code,
              make,
              year: from,
              top: lid,
              sill: make === "old" ? 0.6 + (lid - 2.2) * 0.25 : make === "plate" ? 0.55 : 0.42,
              boarded: b.place.length % 2 === 0,
              big: own1 < 0.5,
              ground: g,
            },
            {
              sign: (slot) =>
                out.all.signs.push({ ...slot, building: b.id, edge: e.i, unit, ...when }),
              step: (x, wide) => {
                this.steps(f, x, wide + 0.1, 0, g, !st.old || masonry);
                out.all.doors.push({ at: f.at(x, 0, 0.4), ...when });
              },
              window: (x) =>
                win(
                  holes,
                  x,
                  st.groundSill,
                  st.ground[0],
                  Math.min(st.ground[1], lid - st.groundSill - 0.25),
                  st.sash,
                  0.5,
                  0.03,
                ),
              door: (x) => door(holes, x, 0.74, Math.min(1.95, lid - 0.42), 0, false, when),
            },
          );
          if (make === "old")
            out.all.signs.push({
              building: b.id,
              edge: e.i,
              unit,
              at: f.at(w / 2, lid - 0.3, 0.06),
              right: f.x,
              out: f.z,
              w: w - 0.5,
              h: 0.24,
              blank: true,
              ...when,
            });
          this.wall(f, e, st, p, top, [...holes, ...cutouts], g, base, lid);
          if (cut - lid > 0.02) this.wall(f, e, st, p, top, [], g, lid, cut);
        }
        m.sid = own;
        upstairs();
        this.wall(f, e, st, p, top, upper, g, cut, null, fulls);
        return;
      }
      if (works) {
        this.bigDoor(f, w / 2, Math.min(2.4, w * 0.5), Math.min(2.25, y1 - 0.2), lower);
        for (const s of windows(n + 1, w, -1))
          if (Math.abs(s - w / 2) > 2)
            win(lower, s, 1.0, st.win[0], Math.min(st.win[1], 1.1), "3/3");
      } else {
        const code =
          (first || !b.look?.plainSides ? look?.front : undefined) ??
          (first && w > 1.4
            ? houseFront(rng(b.place + "plan" + unit), w, unit, units)
            : "W".repeat(Math.max(1, Math.round(w / 2.8))));
        lower.push(
          ...groundFront(
            m,
            f,
            w,
            {
              code,
              make: "old",
              year: b.from,
              top: Math.min(y1 - 0.05, 3.2),
              sill: 0.7,
              boarded: true,
              ground: g,
            },
            {
              sign: () => {},
              step: (x, wide) => {
                this.steps(f, x, wide + 0.1, 0, g, masonry);
                out.all.doors.push({ at: f.at(x, 0, 0.4), ...span });
              },
              window: (x) =>
                win(
                  lower,
                  x,
                  st.groundSill,
                  st.ground[0],
                  Math.min(st.ground[1], y1 - st.groundSill - 0.25),
                  st.sash,
                  0.5,
                  0.03,
                ),
              door: (x) =>
                door(lower, x, 0.74, Math.min(1.95, y1 - 0.4), 0, w > 9 && !st.old && !st.lane),
            },
          ),
        );
      }
      upstairs();
    } else if (!blind || e.L > 5) {
      // Walls between the front and the back are mostly blank, or have one small window a floor in one line; backs have fewer and smaller windows and a plank door.
      const turn = main && p.kind === "main" ? e.n[0] * main.n[0] + e.n[1] * main.n[1] : -1,
        gable = (st.roof === "gable" || st.roof === "gambrel") && !shed && top.length > 2,
        attic = (s: number, y: number) =>
          gable &&
          heightAt(top, s) - y > 1.5 &&
          win(
            lower,
            s,
            y + 0.45,
            0.55,
            Math.min(0.85, heightAt(top, s) - y - 0.75),
            st.rearSash,
            1.1,
            0.1,
          );
      let y = 0;
      if (Math.abs(turn) < 0.7 && !shed) {
        const luck = lone() * (e.front ? 0.5 : 1) * (b.from >= 1960 ? 0.4 : 1),
          s = (E[(main!.i + 1) % E.length].i === e.i ? 0.6 : 0.4) * e.L;
        if (luck < 0.35)
          for (const [k, h] of st.heights.entries()) {
            win(
              lower,
              s,
              y + st.sill + (k ? 0.08 : 0.25),
              0.58,
              Math.min(0.95, h - st.sill - 0.45),
              st.rearSash,
              1.1,
            );
            y += h;
          }
        else y = fulls;
        if (luck < 0.55) attic(luck < 0.35 ? s : e.L / 2, fulls);
      } else {
        const planned = b.from >= 1950 && e.L > 12,
          n = Math.max(1, Math.round(e.L / (planned ? 2.75 : 3))),
          small = planned ? 1 : 0.9;
        (p.kind === "out" ? st.heights.slice(0, 1) : st.heights).forEach((h, k) => {
          for (let i = 0; i < n; i++) {
            const s = (e.L * (i + 0.5)) / n + (planned ? 0 : (r() - 0.5) * 0.4);
            if (planned && k === 0 && i % 2 === 0) {
              door(lower, s, 0.82, Math.min(1.98, h - 0.35));
              continue;
            }
            if (!planned && r() < (shed ? 0.6 : 0.25)) continue;
            if (
              !planned &&
              k === 0 &&
              i === 0 &&
              (p.kind !== "main" || r() < 0.6) &&
              open(s, 0.16, 0.95, 1.95, 0.9)
            ) {
              door(lower, s, 0.74, Math.min(1.88, h - 0.35));
              continue;
            }
            win(
              lower,
              s,
              y + (shed ? 1.05 : k ? st.sill : st.groundSill),
              shed ? 0.55 : st.win[0] * small,
              shed ? 0.7 : Math.min(st.win[1] * small, h - (k ? st.sill : st.groundSill) - 0.3),
              shed ? "casement" : st.rearSash,
              1.1,
              0.03,
            );
          }
          y += h;
        });
        if (p.kind === "main") attic(e.L / 2, y);
      }
    }
    this.wall(f, e, st, p, top, [...lower, ...upper], g, base, null, fulls);
  }

  /** A wall from height lo up to hi, or up to the roof when hi is null, less its openings. Openings that start below the floor take out the whole wall there. */
  private wall(
    f: Frame,
    e: Edge,
    st: Style,
    p: Part,
    top: { s: number; h: number }[],
    holes: Hole[],
    g: (s: number) => number,
    lo: number,
    hi: number | null,
    fulls = 0,
  ) {
    const { m } = this,
      L = e.L,
      shed = p.kind === "out" || p.walls === "shed",
      foot = lo < 0.2,
      spans = holes.filter((h) => h.y < -0.5),
      real = holes.filter((h) => h.y >= -0.5);
    const grime = (v: V3) => {
      const h = v[1] - f.o[1] - g(0);
      return 0.12 + 0.75 * Math.exp(-Math.max(0, h) / 0.4);
    };
    const rect = (h: Hole): V3[] => [
      f.at(h.s - h.w / 2, h.y),
      f.at(h.s - h.w / 2, h.y + h.h),
      f.at(h.s + h.w / 2, h.y + h.h),
      f.at(h.s + h.w / 2, h.y),
    ];
    const parts: [number, number][] = [];
    {
      let x = 0;
      for (const h of [...spans].sort((u, v) => u.s - v.s)) {
        if (h.s - h.w / 2 - x > 0.02) parts.push([x, h.s - h.w / 2]);
        x = h.s + h.w / 2;
      }
      if (L - x > 0.02) parts.push([x, L]);
    }
    const wood = ["clapboard", "clapWorn", "clapBare", "shingleWall", "vinyl", "asbestos"].includes(
        st.siding,
      ),
      T = st.old ? 0.1 : 0.13;
    for (const [x0, x1] of parts) {
      const inside = real.filter(
          (h) => h.s > x0 && h.s < x1 && h.y + h.h > lo && (hi === null || h.y < hi),
        ),
        over =
          hi === null
            ? [
                { s: x0, h: heightAt(top, x0) },
                ...top.filter((t) => t.s > x0 + 0.01 && t.s < x1 - 0.01),
                { s: x1, h: heightAt(top, x1) },
              ]
                .reverse()
                .map((t) => f.at(t.s, Math.max(t.h, lo + 0.01)))
            : [f.at(x1, hi), f.at(x0, hi)];
      m.face(
        st.siding,
        ["ashlar", "concrete", "clapBare"].includes(st.siding) ||
          ((st.siding === "brick" || st.siding === "stone") && !e.front)
          ? "raw"
          : "wall",
        [f.at(x0, lo), f.at(x1, lo), ...over],
        f.z,
        f.at(0, 0),
        f.x,
        f.y,
        grime,
        inside.map(rect),
      );
      // Foundation down to the ground, following the slope of the street.
      const low = Math.min(...[0, 0.25, 0.5, 0.75, 1].map((t) => g(x0 + t * (x1 - x0))));
      if (foot && low < lo - 0.01) {
        const n = Math.max(1, Math.ceil((x1 - x0) / 1.5)),
          pts: V3[] = [],
          at = (i: number) => x0 + ((x1 - x0) * i) / n;
        for (let i = 0; i <= n; i++) pts.push(f.at(at(i), Math.min(lo - 0.01, g(at(i)) - 0.35)));
        m.face(
          shed ? st.siding : "stone",
          shed && st.siding !== "clapBare" ? "wall" : "raw",
          [...pts, f.at(x1, lo), f.at(x0, lo)],
          f.z,
          f.at(0, 0),
          f.x,
          f.y,
          (v) => 0.35 + 0.5 * Math.exp(-Math.max(0, v[1] - f.o[1] - g(0)) / 0.3),
        );
      }
      if (wood && !shed && foot)
        for (const [a, b] of gaps(
          x0,
          x1,
          T,
          inside.filter((h) => h.y < 0.2),
        ))
          m.box(
            "paint",
            "trim",
            f,
            a,
            st.old ? lo - 0.1 : lo - 0.02,
            0,
            b - a,
            st.old ? 0.24 : 0.2,
            0.03,
            "kb",
            0.5,
          );
    }
    if (wood && !shed) {
      // Corner boards; between two units of a row they cover the joint.
      const end = (x: number) => (hi === null ? heightAt(top, x) : hi) - lo,
        solid = (x: number) => parts.some(([a, b]) => x > a && x < b);
      if (solid(0.02))
        m.box("paint", "trim", f, 0, lo, 0, T, Math.max(0.05, end(0.02)), 0.028, "kbt", 0.1);
      if (solid(L - 0.02))
        m.box(
          "paint",
          "trim",
          f,
          L - T,
          lo,
          0,
          T,
          Math.max(0.05, end(L - 0.02)),
          0.028,
          "kbt",
          0.1,
        );
      if (hi === null && e.front && st.cornice !== "none") {
        const d = st.old ? 0.1 : 0.24;
        m.box("paint", "trim", f, T, fulls - d, 0, L - 2 * T, d, 0.03, "k", 0.18);
      }
    }
    if (st.siding === "brick" && e.front)
      for (const h of real) {
        m.box(
          "stone",
          "raw",
          f,
          h.s - h.w / 2 - 0.1,
          h.y + h.h,
          -0.02,
          h.w + 0.2,
          0.2,
          0.045,
          "k",
          0.15,
        );
        m.box(
          "stone",
          "raw",
          f,
          h.s - h.w / 2 - 0.08,
          h.y - 0.11,
          -0.02,
          h.w + 0.16,
          0.1,
          0.09,
          "k",
          0.2,
        );
      }
  }

  /** Worn stone slabs at shops and masonry houses. A wooden house whose floor stands high has a boarded landing with steps down along the wall, as in photographs 10279 and 10280. */
  private steps(
    f: Frame,
    s: number,
    w: number,
    y: number,
    g: (s: number) => number,
    slab: boolean,
  ) {
    const { m } = this,
      rise = y - g(s);
    if (rise < 0.1) return;
    if (slab || rise < 0.45) {
      const n = Math.min(12, Math.max(1, Math.ceil(rise / 0.2))),
        h = rise / n,
        t = 0.27;
      for (let i = 0; i < n; i++) {
        const d = 0.35 + (n - 1 - i) * t;
        m.box(
          slab ? "concrete" : "roofBoard",
          "raw",
          f,
          s - w / 2,
          g(s) - 0.15,
          0.0,
          w,
          h * (i + 1) + 0.15 - 0.02,
          d,
          "kb",
          0.4,
        );
      }
      return;
    }
    const W = Math.max(w, 1.1),
      D = 0.95,
      dir = g(s - W) > g(s + W) ? -1 : 1,
      x0 = s - W / 2,
      top = y - 0.03,
      low = Math.min(g(x0), g(x0 + W)) - 0.2,
      rail = 0.8,
      post = (x: number, z: number, from: number, h: number) =>
        m.box("roofBoard", "raw", f, x - 0.035, from, z - 0.035, 0.07, h, 0.07, "b", 0.3);
    m.box("roofBoard", "raw", f, x0, top - 0.045, 0, W, 0.045, D, "k", 0.3);
    m.box("board", "raw", f, x0 + 0.03, low, 0, W - 0.06, top - 0.045 - low, D - 0.04, "kbt", 0.5);
    let x = dir > 0 ? x0 + W : x0,
      h = top,
      n = 0;
    const from = [x, top];
    for (; n < 9; n++) {
      h -= 0.195;
      const a = dir > 0 ? x : x - 0.26,
        ground = Math.min(g(a), g(a + 0.26));
      if (h < g(x + dir * 0.13) + 0.06) break;
      m.box("roofBoard", "raw", f, a, h - 0.04, 0.04, 0.28, 0.04, D - 0.08, "", 0.35);
      m.box(
        "board",
        "raw",
        f,
        a,
        ground - 0.2,
        0.07,
        0.26,
        h - 0.04 - ground + 0.2,
        D - 0.14,
        "kbt",
        0.55,
      );
      x += dir * 0.26;
    }
    // Handrail round the landing and down the steps.
    const far = dir > 0 ? x0 + 0.05 : x0 + W - 0.05,
      near1 = dir > 0 ? x0 + W - 0.05 : x0 + 0.05,
      z = D - 0.06,
      foot = Math.max(h + 0.1, g(x));
    for (const px of [far, near1]) post(px, z, top, rail);
    m.box(
      "roofBoard",
      "raw",
      f,
      Math.min(far, near1),
      top + rail - 0.06,
      z - 0.03,
      Math.abs(far - near1),
      0.06,
      0.06,
      "",
      0.2,
    );
    m.box("roofBoard", "raw", f, far - 0.03, top + rail - 0.06, 0, 0.06, 0.06, z, "", 0.2);
    m.box(
      "roofBoard",
      "raw",
      f,
      Math.min(far, near1),
      top + rail * 0.45,
      z - 0.02,
      Math.abs(far - near1),
      0.07,
      0.03,
      "",
      0.2,
    );
    if (n > 1) {
      post(x - dir * 0.05, z, foot - 0.1, rail + 0.05);
      const a = (u: number, v: number, q1: number) => f.at(u, v, q1),
        X0 = from[0] - dir * 0.05,
        X1 = x - dir * 0.05,
        Y0 = top + rail,
        Y1 = foot + rail - 0.05;
      for (const q1 of [z + 0.03, z - 0.03]) {
        const c = [
          a(X0, Y0 - 0.07, q1),
          a(X1, Y1 - 0.07, q1),
          a(X1, Y1, q1),
          a(X0, Y0, q1),
        ] as const;
        if (q1 > z === dir > 0) m.quad("roofBoard", "raw", c[0], c[1], c[2], c[3], 0.2);
        else m.quad("roofBoard", "raw", c[1], c[0], c[3], c[2], 0.2);
      }
    }
  }

  private bigDoor(ground: Frame, s: number, w: number, h: number, holes: Hole[], up = 0) {
    const { m } = this,
      f = up ? new Frame(ground.at(0, up), ground.x, ground.y, ground.z) : ground;
    holes.push({ s, y: up + 0.02, w, h });
    for (const k of [-1, 1])
      m.quad(
        "board",
        "door",
        f.at(s + (k < 0 ? -w / 2 : 0.006), 0.02, -0.06),
        f.at(s + (k < 0 ? -0.006 : w / 2), 0.02, -0.06),
        f.at(s + (k < 0 ? -0.006 : w / 2), h + 0.02, -0.06),
        f.at(s + (k < 0 ? -w / 2 : 0.006), h + 0.02, -0.06),
        0.3,
      );
    for (const y of [0.35, h - 0.35])
      m.box("iron", "raw", f, s - w / 2 + 0.05, y, -0.06, w - 0.1, 0.06, 0.012, "k", 0.3);
    m.box("paint", "trim", f, s - w / 2 - 0.12, 0, 0, 0.12, h + 0.02, 0.03, "kb", 0.3);
    m.box("paint", "trim", f, s + w / 2, 0, 0, 0.12, h + 0.02, 0.03, "kb", 0.3);
    m.box("paint", "trim", f, s - w / 2 - 0.12, h + 0.02, 0, w + 0.24, 0.14, 0.035, "k", 0.2);
  }

  private roof(p: Part, st: Style, E: Edge[], planes: Plane[], eave: number, r: Rng) {
    const { m } = this,
      flat = st.roof === "flat",
      over = flat ? 0.02 : p.kind === "out" || st.old ? 0.12 : 0.2;
    // Only eaves and open gables overhang; walls shared with a neighbour stay flush.
    const by = E.map((e) => {
      if (e.party || e.L < 0.6) return 0;
      if (st.roof === "mansard") return e.front ? 0.0 : 0.0;
      const slopes = planes.some(
        (pl) => Math.abs(pl.into[0] + e.n[0]) < 0.12 && Math.abs(pl.into[1] + e.n[1]) < 0.12,
      );
      return slopes ? over : st.old ? 0.05 : Math.min(over, 0.1);
    });
    const poly = offset(p.poly as V2[], by),
      faces = roofFaces(poly, planes),
      T = flat ? 0.0 : 0.05;
    for (const { plane, pts, slope } of faces) {
      const pl = planes[plane],
        n = unit([-slope * pl.into[0], 1, slope * pl.into[1]]),
        up = unit([pl.into[0], slope, -pl.into[1]]),
        across = cross(up, n);
      const top = pts.map(([x, y]) => scene(x, y, roofHeight([pl], x, y) + T)),
        steep = !!pl.curve || pl.slope > 1.5,
        skin =
          steep || Math.abs(pl.slope) > 0.12
            ? st.cover === "tar" && steep
              ? "shingle"
              : st.cover
            : st.cover === "shingle"
              ? "tar"
              : st.cover;
      const org = scene(pl.at[0], pl.at[1], pl.base);
      m.face(skin, "roof", top, n, org, across, up, () => 0.15 + 0.2 * r());
    }
    // Fascia and soffit along every overhanging edge.
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length],
        e = E[i];
      if (e.party || e.L < 0.3) return;
      const tops = wallTop(a, b, planes),
        L = len(a, b),
        h = flat ? 0.0 : st.old ? 0.12 : 0.17;
      if (h)
        for (let k = 0; k + 1 < tops.length; k++) {
          const [u, v] = [tops[k], tops[k + 1]],
            p0 = at2(a, b, u.s / L),
            p1 = at2(a, b, v.s / L),
            hang = (x: V2, y: number) => scene(x[0], x[1], y);
          m.quad(
            "paint",
            "trim",
            hang(p0, u.h + T - h),
            hang(p1, v.h + T - h),
            hang(p1, v.h + T),
            hang(p0, u.h + T),
            0.2,
          );
          if (by[i] > 0.05) {
            const w0 = at2(e.a, e.b, u.s / L),
              w1 = at2(e.a, e.b, v.s / L);
            m.quad(
              "paint",
              "trim",
              hang(w0, u.h - h + 0.05),
              hang(w1, v.h - h + 0.05),
              hang(p1, v.h + T - h),
              hang(p0, u.h + T - h),
              0.35,
            );
          }
        }
    });
    for (const e of E)
      if ((e.front || e.over) && p.kind === "main" && st.cornice !== "none")
        this.cornice(e, st, eave - e.frame.o[1], r);
    if (flat) for (const e of E) if (!e.front && !e.party) this.coping(e, planes);
    if (st.dormers)
      for (const e of E)
        if (
          e.front ||
          e.over ||
          (st.roof === "gable" &&
            !e.party &&
            planes.length > 1 &&
            planes[1].into[0] * e.n[0] + planes[1].into[1] * e.n[1] < -0.95)
        )
          this.dormerRow(e, st, planes, eave, r);
  }

  private coping(e: Edge, planes: Plane[]) {
    const f = e.frame,
      a = roofHeight(planes, ...e.a) - f.o[1],
      b = roofHeight(planes, ...e.b) - f.o[1],
      up = [
        f.at(0, a - 0.1, 0.05),
        f.at(e.L, b - 0.1, 0.05),
        f.at(e.L, b + 0.06, 0.05),
        f.at(0, a + 0.06, 0.05),
      ] as const;
    this.m.quad("paint", "trim", ...up, 0.3);
    this.m.quad(
      "paint",
      "trim",
      f.at(0, a + 0.06, 0.05),
      f.at(e.L, b + 0.06, 0.05),
      f.at(e.L, b + 0.06, -0.1),
      f.at(0, a + 0.06, -0.1),
      0.3,
    );
  }

  private cornice(e: Edge, st: Style, y: number, _r: Rng) {
    const { m } = this,
      f = e.frame,
      big = st.roof === "flat",
      x0 = -0.02,
      x1 = e.L + 0.02;
    if (big) {
      m.moulding(
        "paint",
        "trim",
        f,
        x0,
        x1,
        y - 0.44,
        [
          [0.03, 0],
          [0.05, 0.02],
          [0.05, 0.16],
          [0.24, 0.2],
          [0.26, 0.26],
          [0.33, 0.31],
          [0.36, 0.38],
          [0.36, 0.44],
          [0.0, 0.47],
        ],
        0.12,
      );
      m.quad(
        "tar",
        "raw",
        f.at(0, y + 0.02, 0.02),
        f.at(e.L, y + 0.02, 0.02),
        f.at(e.L, y + 0.01, -0.25),
        f.at(0, y + 0.01, -0.25),
      );
    } else if (st.roof === "mansard")
      m.moulding(
        "paint",
        "trim",
        f,
        x0,
        x1,
        y - 0.25,
        [
          [0.03, 0],
          [0.05, 0.02],
          [0.05, 0.1],
          [0.2, 0.14],
          [0.26, 0.2],
          [0.27, 0.27],
          [0.0, 0.3],
        ],
        0.12,
      );
    else return;
    if (st.cornice === "plain") return;
    const w = st.cornice === "dentil" ? 0.06 : 0.085,
      gap = st.cornice === "dentil" ? 0.16 : e.L / Math.max(2, Math.round(e.L / 0.62)),
      h = st.cornice === "dentil" ? 0.09 : 0.3,
      d = big ? 0.2 : 0.17,
      yt = big ? y - 0.25 : y - 0.12;
    for (let x = gap * 0.5; x < e.L; x += gap) {
      if (st.cornice === "dentil") {
        m.box("paint", "trim", f, x - w / 2, yt - h, 0.04, w, h, 0.09, "k", 0.1);
        continue;
      }
      // Scroll bracket as a stepped profile.
      const pr: V2[] = [
        [0.035, -h],
        [0.07, -h + 0.01],
        [0.085, -h * 0.72],
        [0.1, -h * 0.5],
        [d * 0.8, -h * 0.3],
        [d, -h * 0.12],
        [d, 0],
      ];
      m.moulding("paint", "trim", f, x - w / 2, x + w / 2, yt, pr, 0.1);
    }
  }

  private dormerRow(e: Edge, st: Style, planes: Plane[], eave: number, _r: Rng) {
    const n = st.dormers > 0 ? st.dormers : Math.max(1, Math.round(e.L / 2.9)),
      pl = planes.find(
        (x) => Math.abs(x.into[0] + e.n[0]) < 0.1 && Math.abs(x.into[1] + e.n[1]) < 0.1,
      );
    if (!pl || pl.slope < 0.5) return;
    for (let i = 0; i < n; i++) this.dormer(e, st, (e.L * (i + 0.5)) / n, pl, planes, eave);
  }

  private dormer(e: Edge, st: Style, s: number, pl: Plane, planes: Plane[], eave: number) {
    const { m } = this,
      steep = !!pl.curve || pl.slope > 1.5,
      f = e.frame,
      base = eave - f.o[1],
      depth = steep
        ? 0
        : roofHeight(
            planes,
            (e.a[0] + e.b[0]) / 2 - e.n[0] * this.ridge(e, planes),
            (e.a[1] + e.b[1]) / 2 - e.n[1] * this.ridge(e, planes),
          ) - eave;
    // Measured on photographs: openings about 0.62 m wide; on a gable the sill is a quarter of the way up the slope and the peak two thirds, on a mansard the sill stands just above the eaves.
    const wide = st.dormer === "wide",
      w = wide ? 2.2 : 0.62,
      h = q(steep ? 1.18 : Math.min(1.0, Math.max(0.6, depth * 0.3))),
      side = 0.18,
      W = w + side * 2,
      y0 = base + (steep ? 0.32 : depth * 0.28),
      y1 = y0 + h + 0.12,
      inset = Math.max(0.06, reach(pl, y0 - 0.1 - base));
    if (!steep && (depth < 1.5 || y1 > base + depth - 0.1)) return;
    const z = -inset,
      x0 = s - W / 2,
      x1 = s + W / 2,
      back = (y: number) => -Math.max(inset + 0.05, reach(pl, y - base)),
      cheek =
        st.masonry && st.cover === "slate" ? "slate" : st.cover === "tar" ? "shingle" : st.cover;
    const face = new Frame(f.at(0, 0, z), f.x, f.y, f.z),
      foot = base + climb(pl, inset);
    // Front of the dormer around the window.
    m.box("paint", "trim", f, x0, foot - 0.12, z - 0.06, W, y0 - foot + 0.12, 0.06, "kb", 0.2);
    m.box("paint", "trim", f, x0, y0, z - 0.06, side, h + 0.12, 0.06, "kb", 0.12);
    m.box("paint", "trim", f, x1 - side, y0, z - 0.06, side, h + 0.12, 0.06, "kb", 0.12);
    m.box("paint", "trim", f, x0 + side, y0 + h, z - 0.06, w, 0.12, 0.06, "klr", 0.12);
    for (const k of wide ? [-1, 0, 1] : [0])
      this.places.add(
        {
          kind: "window",
          w: wide ? 0.68 : w,
          h,
          sash: st.sash === "9/9" ? "6/6" : st.sash,
          head: "none",
          depth: 0.06,
          casing: 0.1,
        },
        face,
        s + k * 0.76,
        y0,
        0,
        m.sid,
      );
    // Cheeks run back into the roof.
    const deep = back(y1);
    m.face(
      cheek,
      "roof",
      [f.at(x0, y1, deep), f.at(x0, foot - 0.1, deep), f.at(x0, foot - 0.1, z), f.at(x0, y1, z)],
      mul(f.x, -1),
      f.at(x0, 0, 0),
      f.z,
      f.y,
      () => 0.2,
    );
    m.face(
      cheek,
      "roof",
      [f.at(x1, foot - 0.1, z), f.at(x1, foot - 0.1, deep), f.at(x1, y1, deep), f.at(x1, y1, z)],
      f.x,
      f.at(x1, 0, 0),
      mul(f.z, -1),
      f.y,
      () => 0.2,
    );
    const o = 0.12,
      zf = z + 0.14;
    if (st.dormer === "shed") {
      const yb = y1 + 0.28,
        zb = back(yb);
      this.slab(
        f,
        [
          [x0 - o, y1, zf],
          [x1 + o, y1, zf],
          [x1 + o, yb, zb - 0.1],
          [x0 - o, yb, zb - 0.1],
        ],
        cheek,
      );
      m.box("paint", "trim", f, x0 - o, y1 - 0.1, zf - 0.03, W + 2 * o, 0.12, 0.03, "k", 0.15);
      for (const x of [x0, x1])
        m.quad(
          "paint",
          "trim",
          f.at(x, y1, z),
          f.at(x, y1, back(y1)),
          f.at(x, yb, zb),
          f.at(x, y1 + 0.02, z),
          0.2,
        );
      return;
    }
    if (st.dormer === "arched") {
      // A low barrel hood with a moulded edge.
      const N = 6,
        R = 0.27,
        zb = back(y1 + R) - 0.05,
        arc = Array.from({ length: N + 1 }, (_, i): V2 => {
          const t = Math.PI * (1 - i / N);
          return [s + Math.cos(t) * (W / 2 + 0.07), y1 - 0.02 + Math.sin(t) * R];
        });
      for (let i = 0; i < N; i++) {
        const [a, b] = [arc[i], arc[i + 1]];
        this.slab(
          f,
          [
            [a[0], a[1], zf],
            [b[0], b[1], zf],
            [b[0], b[1], zb],
            [a[0], a[1], zb],
          ],
          cheek,
          true,
        );
        m.quad(
          "paint",
          "trim",
          f.at(a[0], a[1] - 0.09, zf + 0.012),
          f.at(b[0], b[1] - 0.09, zf + 0.012),
          f.at(b[0], b[1] + 0.015, zf + 0.012),
          f.at(a[0], a[1] + 0.015, zf + 0.012),
          0.1,
        );
      }
      m.face(
        "paint",
        "trim",
        [...arc].reverse().map(([x, y]) => f.at(x, y, z)),
        f.z,
        f.at(s, y1, z),
        f.x,
        f.y,
        () => 0.1,
      );
      m.box("paint", "trim", f, x0 - 0.05, y1 - 0.08, z, W + 0.1, 0.08, 0.05, "k", 0.15);
      return;
    }
    const rise = wide ? 0.95 : st.dormer === "hip" ? 0.34 : 0.38,
      yr = y1 + rise,
      zr = back(yr) - 0.05,
      ze = back(y1) - 0.05;
    const ridge = st.dormer === "hip" ? zf - 0.5 : zf;
    this.slab(
      f,
      [
        [x0 - o, y1 - 0.08, zf],
        [s, yr, ridge],
        [s, yr, zr],
        [x0 - o, y1 - 0.08, ze],
      ],
      cheek,
      true,
    );
    this.slab(
      f,
      [
        [s, yr, ridge],
        [x1 + o, y1 - 0.08, zf],
        [x1 + o, y1 - 0.08, ze],
        [s, yr, zr],
      ],
      cheek,
      true,
    );
    if (st.dormer === "hip")
      this.slab(
        f,
        [
          [x0 - o, y1 - 0.08, zf],
          [x1 + o, y1 - 0.08, zf],
          [s, yr, ridge],
        ],
        cheek,
      );
    else {
      m.face(
        "paint",
        "trim",
        [f.at(x0, y1, z), f.at(x1, y1, z), f.at(s, yr - 0.02, z)],
        f.z,
        f.at(s, y1, z),
        f.x,
        f.y,
        () => 0.1,
      );
      for (const k of [-1, 1]) {
        const xe = k < 0 ? x0 - o : x1 + o,
          a = f.at(xe, y1 - 0.2, zf + 0.012),
          b = f.at(s, yr - 0.12, zf + 0.012),
          c = f.at(s, yr + 0.02, zf + 0.012),
          d = f.at(xe, y1 - 0.08, zf + 0.012);
        if (k < 0) m.quad("paint", "trim", a, b, c, d, 0.1);
        else m.quad("paint", "trim", b, a, d, c, 0.1);
      }
    }
    m.box("paint", "trim", f, x0 - 0.05, y1 - 0.09, z, W + 0.1, 0.09, 0.05, "k", 0.15);
  }

  /** Distance from an eave to the ridge behind it. */
  private ridge(e: Edge, planes: Plane[]) {
    let best = 0,
      high = -Infinity;
    for (let d = 0.25; d < 9; d += 0.25) {
      const h = roofHeight(
        planes,
        (e.a[0] + e.b[0]) / 2 - e.n[0] * d,
        (e.a[1] + e.b[1]) / 2 - e.n[1] * d,
      );
      if (h > high + 1e-6) {
        high = h;
        best = d;
      }
    }
    return best;
  }

  private slab(f: Frame, pts: [number, number, number][], skin: Style["cover"], both = false) {
    const v = pts.map(([x, y, z]) => f.at(x, y, z)),
      n = unit(cross(sub(v[1], v[0]), sub(v[v.length - 1], v[0]))),
      up = n[1] >= 0,
      N = up ? n : mul(n, -1),
      ring = up ? v : [...v].reverse();
    const across = Math.abs(N[1]) > 0.999 ? f.x : unit(cross([0, 1, 0], N)),
      slope = cross(N, across);
    this.m.face(skin, "roof", ring, N, v[0], across, slope, () => 0.2);
    if (both)
      this.m.face("paint", "trim", [...ring].reverse(), mul(N, -1), v[0], across, slope, () => 0.4);
  }

  private chimneys(p: Part, st: Style, E: Edge[], planes: Plane[], r: Rng, out: Built) {
    if (!st.chimneys && !st.stacks) return;
    const { m } = this,
      { front, back } = this.axis(p, E, undefined),
      flat = st.roof === "flat" || st.roof === "mansard" || st.roof === "lean";
    const D = Math.max(
        1,
        Math.max(
          ...p.poly.map(
            (v) => -(v[0] - front.a[0]) * front.n[0] - (v[1] - front.a[1]) * front.n[1],
          ),
        ),
      ),
      side = r() < 0.5;
    // One stack on each party wall or gable end, on the ridge. The old gabled houses had low, broad ones with a flat cap and no pots (photographs 2714 and 2717).
    const seen = st.stacks,
      broad = st.old && !st.rough,
      count = seen ? seen.length : st.chimneys > 0 ? st.chimneys : front.L > 5.5 ? 2 : 1,
      stone = st.rough,
      own = rng(p.kind + front.L.toFixed(2) + front.a.join());
    for (let i = 0; i < count; i++) {
      const w = seen
          ? seen[i][1]
          : broad
            ? near(own, [0.55, 0.8, 1.4])
            : st.masonry
              ? near(own, [0.9, 1.3, 2.0])
              : stone
                ? near(own, [0.7, 0.9, 1.1])
                : near(own, [0.45, 0.6, 0.8]),
        d =
          broad || seen
            ? Math.min(0.95, 0.1 + w * 0.85)
            : st.masonry
              ? 0.75
              : stone
                ? 0.92
                : near(own, [0.5, 0.7, 0.95]),
        left = w / 2 + 0.03,
        right = front.L - w / 2 - 0.03,
        s = seen
          ? Math.min(right, Math.max(left, seen[i][0] * front.L))
          : count === 1
            ? side
              ? left
              : right
            : left + ((right - left) * i) / (count - 1),
        t = flat ? D * (0.45 + own() * 0.2) : D * 0.5;
      // A skewed end wall can leave the spot outside the house: move it towards the middle until it stands inside.
      const spot = (q: number): XY => [
        front.a[0] + front.d[0] * q - front.n[0] * t,
        front.a[1] + front.d[1] * q - front.n[1] * t,
      ];
      let q = s;
      while (Math.abs(q - front.L / 2) > 0.15 && !insideAll(p.poly, ...spot(q), w * 0.45))
        q += Math.sign(front.L / 2 - q) * 0.1;
      const [cx, cy] = spot(q);
      if (!insideAll(p.poly, cx, cy, 0.02)) continue;
      const y = roofHeight(planes, cx, cy),
        ridge = Math.max(
          ...p.poly.map(([x, z]) => roofHeight(planes, (x + cx) / 2, (z + cy) / 2)),
          y,
        ),
        top =
          ridge +
          (seen
            ? seen[i][2]
            : broad
              ? near(own, [0.25, 0.4, 0.7])
              : st.masonry
                ? near(own, [0.7, 1.3, 1.8])
                : near(own, [0.4, 0.8, 1.5])),
        skin = stone ? "stone" : "brick",
        f = new Frame(scene(cx, cy, 0), front.frame.x, front.frame.y, front.frame.z);
      m.box(skin, "raw", f, -w / 2, y - 0.8, -d / 2, w, top - y + 0.8, d, "b", 0.25);
      if (!stone) {
        m.box(
          "brick",
          "raw",
          f,
          -w / 2 - 0.035,
          top - 0.2,
          -d / 2 - 0.035,
          w + 0.07,
          0.08,
          d + 0.07,
          "",
          0.35,
        );
        m.box(
          "brick",
          "raw",
          f,
          -w / 2 - 0.06,
          top - 0.12,
          -d / 2 - 0.06,
          w + 0.12,
          0.13,
          d + 0.12,
          "",
          0.5,
        );
      }
      const pots = broad || seen ? 0 : st.masonry ? 3 : own() < 0.5 ? 0 : own() < 0.6 ? 1 : 2;
      for (let k = 0; k < pots; k++) {
        const x = pots === 1 ? 0 : (k / (pots - 1) - 0.5) * (w - 0.35);
        m.box("brick", "raw", f, x - 0.1, top, -0.1, 0.2, 0.3 + own() * 0.12, 0.2, "b", 0.55);
      }
      out.smoke.push(scene(cx, cy, top + 0.4));
    }
    void back;
    void r;
  }
}

const within = (poly: XY[], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [u, v] = poly[i],
      [s, t] = poly[j];
    if (v > y !== t > y && x < ((s - u) * (y - v)) / (t - v) + u) c = !c;
  }
  return c;
};
const at2 = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const heightAt = (top: { s: number; h: number }[], s: number) => {
  for (let i = 0; i + 1 < top.length; i++)
    if (s <= top[i + 1].s) {
      const k = top[i + 1].s - top[i].s || 1;
      return top[i].h + ((top[i + 1].h - top[i].h) * Math.max(0, s - top[i].s)) / k;
    }
  return top[top.length - 1].h;
};
/** Stretches of a wall from a to b, less end boards and openings. */
const gaps = (a: number, b: number, w: number, holes: Hole[]): [number, number][] => {
  const out: [number, number][] = [];
  let x = a + w;
  for (const h of [...holes].sort((u, v) => u.s - v.s)) {
    out.push([x, h.s - h.w / 2 - 0.11]);
    x = h.s + h.w / 2 + 0.11;
  }
  out.push([x, b - w]);
  return out.filter(([u, v]) => v - u > 0.05);
};
const insideAll = (poly: XY[], x: number, y: number, by: number) =>
  poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length],
      L = len(a, b) || 1;
    return ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / L > by;
  });
