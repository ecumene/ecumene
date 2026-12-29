import * as THREE from "three";

import type { XY } from "../../../data/types";
import { alarmCard, fountainCard, hydrantCard, PLATE, type Plate } from "./cards";
import { alarmBox, drum, fountain, hydrant, letterBox, meter, petrolPump, signPost } from "./iron";
import type { Lines, Pole } from "./lines";
import { ALARMS, HYDRANTS } from "./marks";
import { SURE, type RGB } from "./mesh";
import { BILLS, print, sizeOf } from "./paper";
import { arm, LATTICE, lattice, stick } from "./poles";
import { signal } from "./shopware";
import { onKerb, type Kerb, type Plan, type Side, type Wall } from "./site";

/** Public water fountains seen in photographs, with the years they are supposed to have stood. */
const FOUNTAINS: [x: number, y: number, from: number, to: number, seen: string][] = [
  [-141, -46.5, 1902, 1972, "11-03-303"],
  [-17, 137, 1902, 1966, "11-02-019"],
  [-6, -40, 1902, 1964, "11-03-382"],
  [-13, 38, 1902, 1964, "11-03-424"],
];

/** Hydrants where the insurance plans mark them, and the fountains. They come first: poles go round them. */
export function water(plan: Plan) {
  const { year } = plan,
    off = (x: number, y: number) => plan.free(x, y, 0.2, 0.95);
  for (const h of HYDRANTS) {
    if (year < h.from || year >= h.to) continue;
    const [mx, my] = h.at,
      k = plan.kerb(mx, my, 9, off);
    let x = mx,
      y = my,
      dx = 0,
      dy = -1;
    // The plans draw a circle some metres wide: the nearest kerb is the likely place, and on the wharves, where there is none, the mark itself.
    if (k) {
      ({ x, y } = k);
      dx = -k.k.nx;
      dy = -k.k.ny;
    } else if (!off(mx, my) || (year >= 1966 && plan.ctx.street(mx, my)[0])) continue;
    plan.drop(
      hydrant(h.ways, year >= 1935),
      x,
      y,
      dx,
      dy,
      year >= h.plans[0] && year <= h.plans[1] ? SURE.printed : SURE.likely,
      { r: 0.17, lie: 0 },
    );
    plan.tell(x, y, plan.floor(x, y), year >= 1935 ? 0.9 : 0.62, 0.16, hydrantCard(h, year));
  }
  for (const [mx, my, from, to, seen] of FOUNTAINS) {
    if (year < from || year >= to) continue;
    const k = plan.kerb(mx, my, 14, (x, y) => plan.free(x, y, 0.3, 1.2));
    if (k) {
      plan.drop(fountain(year >= 1945), k.x, k.y, -k.k.nx, -k.k.ny, SURE.photo, {
        r: 0.24,
        lie: 0,
      });
      plan.tell(k.x, k.y, plan.floor(k.x, k.y), 1.05, 0.24, fountainCard(seen));
    }
  }
}

const MAIN = /^((New Gower|Water|Duckworth|Gower) Street|Queen.s Road)$/;
/** Where the streetcars stopped after 1 July 1920, and where the buses are supposed to have stopped after them: Adelaide Street at New Gower and at Water Street, Lime Street, Bates' Street, Queen Street, Beck's Cove. */
const STOPS: XY[] = [
  [37, -16],
  [120, -57],
  [66, 40],
  [114, 158],
  [64, -180],
  [205, 74],
];

/** What the town put up on poles, walls and posts of its own. */
export class Fixtures {
  constructor(
    private plan: Plan,
    private lines: Lines,
  ) {}

  *build(): Generator<void> {
    this.alarms();
    this.lattice();
    yield;
    this.names();
    yield;
    this.plates();
    this.mouths();
    yield;
    this.meters();
    this.single();
    this.drums();
    yield;
    this.bills();
  }

  private paper(name: string, at: THREE.Matrix4, sure: number, round?: number) {
    this.plan.put("paper", print(name, round ? { round } : {}), at, sure);
  }
  /** A plate on a pole, or on a post of its own. */
  private plate(
    p: Pole,
    name: string,
    h: number,
    dx: number,
    dy: number,
    what: Plate,
    sure: number,
  ) {
    const at = this.lines.on(p, h, dx, dy, 0.012);
    this.paper(name, at, sure);
    const e = at.elements;
    this.plan.tell(e[12], -e[14], e[13] - 0.25, 0.5, 0.2, PLATE[what](this.plan.year));
  }
  private post(
    x: number,
    y: number,
    h: number,
    name: string,
    dx: number,
    dy: number,
    what: Plate,
    sure: number,
  ) {
    const { plan } = this,
      [, t] = sizeOf(name);
    plan.drop(signPost(h), x, y, dx, dy, sure, { r: 0.05, lie: 0 });
    const L = Math.hypot(dx, dy),
      g = plan.floor(x, y);
    this.paper(
      name,
      plan.pose(x + (dx / L) * 0.036, y + (dy / L) * 0.036, dx, dy, { h: g + h - t / 2 - 0.04 }),
      sure,
    );
    plan.tell(x, y, g, h, Math.max(0.12, t / 2), PLATE[what](plan.year));
  }

  /** Fire-alarm boxes on the pole nearest to the mark on the plan. */
  private alarms() {
    const { plan, lines } = this,
      { year } = plan;
    for (const a of ALARMS) {
      if (year < a.from || year >= a.to) continue;
      const p = lines.near(...a.at, 11, (q) => q.kind !== "steel");
      let at: THREE.Matrix4, dx: number, dy: number;
      if (p) {
        [dx, dy] = [-p.k.nx, -p.k.ny];
        at = lines.on(p, 1.5, dx, dy, 0.02);
      } else {
        const k = plan.kerb(...a.at, 10, (x, y) => plan.free(x, y, 0.2, 1));
        if (!k) continue;
        [dx, dy] = [-k.k.nx, -k.k.ny];
        plan.drop(
          stick({ h: 3.4, r0: 0.1, r1: 0.085, top: "slant", tint: [0.15, 0.13, 0.108], crook: 1 }),
          k.x,
          k.y,
          dx,
          dy,
          SURE.likely,
          { r: 0.12, lie: 0 },
        );
        at = plan.pose(k.x + dx * 0.12, k.y + dy * 0.12, dx, dy, { rise: 1.5 });
      }
      plan.put("small", alarmBox(), at, SURE.printed);
      const step = (y: number, z: number) =>
        at.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, z));
      this.paper("alarm", step(0.03, 0.166), SURE.printed);
      this.paper(`no ${a.no}`, step(-0.105, 0.166), SURE.printed);
      const e = at.elements;
      plan.tell(
        e[12] + dx * 0.08,
        -e[14] + dy * 0.08,
        e[13] - 0.25,
        0.55,
        0.17,
        alarmCard(a, year),
      );
    }
  }

  /** The laced steel pole of the 1940s at Adelaide Street, wired to its wooden neighbours. */
  private lattice() {
    const { plan, lines } = this;
    if (plan.year < 1936 || plan.year >= 1962) return;
    const at = plan.kerb(
      45,
      -14,
      12,
      (x, y) => plan.free(x, y, 0.3, 1.4) && !lines.near(x, y, 2.5),
      /^New Gower/,
    );
    if (!at) return;
    const { x, y, k } = at,
      pose = plan.pose(x, y, k.dx, k.dy),
      card = PLATE.lattice(plan.year);
    plan.put("tall", lattice(), pose, SURE.photo, { foot: plan.floor(x, y) });
    plan.hold(x, y, 0.3);
    plan.tell(x, y, plan.floor(x, y), LATTICE, 0.2, card);
    const wires = [0.3, 1.05].flatMap((d) => {
      const a = arm(1.7, 4, "white", { r: 0.08, brace: "vee", tint: [0.4, 0.39, 0.35] }),
        m = pose.clone().multiply(new THREE.Matrix4().makeTranslation(0, LATTICE - d, 0));
      plan.put("tall", a.shape, m, SURE.photo);
      return a.pins.map((p) => new THREE.Vector3(...p).applyMatrix4(m));
    });
    for (const p of lines.poles
      .filter(
        (q) =>
          q.street === "new-gower" && q.kind === "electric" && Math.hypot(q.x - x, q.y - y) < 36,
      )
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
      .slice(0, 2)) {
      const L = Math.hypot(p.x - x, p.y - y);
      (p.pins.at(-1) ?? []).forEach((q, i) => {
        const w = wires[i];
        if (w) plan.wire([w.x, w.y, w.z], q, L * 0.014, 0.0045, SURE.likely);
      });
    }
  }

  /** A name board on either face of a corner house, above the shop or between the storeys. */
  private names() {
    const { plan } = this;
    if (plan.year < 1890) return;
    const by = new Map<Wall["b"], Wall[]>(),
      put = new Map<string, XY[]>();
    for (const w of plan.walls) (by.get(w.b) ?? by.set(w.b, []).get(w.b)!).push(w);
    const hang = (w: Wall, s: number) => {
      const name = plan.ctx.world.streets[w.side.street - 1].name;
      if (!name || name.startsWith("Passage")) return;
      const [wide] = sizeOf(`name ${name}`),
        q = s > w.L / 2 ? s - wide / 2 - 0.2 : s + wide / 2 + 0.2,
        x = w.x + w.dx * q,
        y = w.y + w.dy * q;
      if (wide + 0.4 > w.L || (put.get(name) ?? []).some(([a, b]) => Math.hypot(a - x, b - y) < 24))
        return;
      const shop = w.shops.find((v) => q > v.s0 - wide / 2 && q < v.s1 + wide / 2),
        h = shop ? (shop.slot.blank ? shop.slot.at[1] + 0.52 : shop.head + 1.04) : w.b.floor + 2.78,
        sure = SURE.guess;
      (put.get(name) ?? put.set(name, []).get(name)!).push([x, y]);
      this.paper(
        `name ${name}`,
        plan.pose(x + w.nx * 0.04, y + w.ny * 0.04, w.nx, w.ny, { h }),
        sure,
      );
      plan.tell(x + w.nx * 0.04, y + w.ny * 0.04, h - 0.12, 0.24, 0.03, PLATE.name(plan.year), [
        w.dx,
        w.dy,
        wide / 2,
      ]);
    };
    for (const walls of by.values())
      for (const a of walls)
        for (const b of walls)
          if (
            a !== b &&
            a.side.street !== b.side.street &&
            Math.hypot(a.x + a.dx * a.L - b.x, a.y + a.dy * a.L - b.y) < 0.2
          ) {
            hang(a, a.L);
            hang(b, 0);
          }
  }

  /** Plates on poles: where to wait for the streetcar or the bus, and where not to leave a motor. */
  private plates() {
    const { plan, lines } = this,
      { year } = plan,
      stops = new Set<Pole>(),
      wood = (p: Pole) => p.kind !== "steel";
    if (year >= 1920 && year < 1949)
      for (const [x, y] of STOPS) {
        const p = lines.near(x, y, 24, wood);
        if (p) this.plate(p, "carstop", 2.5, -p.k.nx, -p.k.ny, "carstop", SURE.printed);
      }
    if (year >= 1949)
      for (const [x, y] of STOPS) {
        const p = lines.near(x + 14, y + 20, 26, wood);
        if (p && !stops.has(p)) {
          stops.add(p);
          this.plate(p, "busstop", 2.4, -p.k.nx, -p.k.ny, "busstop", SURE.guess);
        }
      }
    if (year >= 1948)
      lines.poles
        .filter((p) => wood(p) && MAIN.test(p.side.name))
        .forEach((p, i) => {
          if (i % 2 || stops.has(p)) return;
          const name = year >= 1972 ? "nopark" : i % 4 ? "hour" : "noparking";
          this.plate(p, name, 2.15, -p.k.nx, -p.k.ny, "noparking", SURE.likely);
        });
    // Signals low on the poles at the crossing by the post office.
    if (year >= 1958)
      for (const [x, y] of year < 1975
        ? [[62, -182]]
        : [
            [66, -178],
            [40, -14],
            [-26, -118],
          ])
        lines.poles
          .filter((p) => Math.hypot(p.x - x, p.y - y) < 21)
          .slice(0, 3)
          .forEach((p, i) => {
            const lit = i % 2 ? 2 : 0,
              sure = year < 1975 ? SURE.photo : SURE.guess,
              at = lines.on(p, 3.3, i % 2 ? p.k.dx : -p.k.dx, i % 2 ? p.k.dy : -p.k.dy);
            plan.put("small", signal(lit), at, sure);
            const e = at.elements;
            plan.tell(e[12], -e[14], e[13] - 0.5, 1, 0.3, PLATE.signal(year));
          });
  }

  /** Stop signs where a side street meets a main one, on the driver's side; from 1975 with the street's name over them. */
  private mouths() {
    const { plan } = this,
      {
        year,
        ctx: { world },
      } = plan;
    if (year < 1958) return;
    const main = world.streets.filter((s) => MAIN.test(s.name) && year >= s.from && year < s.to),
      near = (p: XY) =>
        main.some((m) =>
          m.centre.some((c, i) => {
            const d = m.centre[i + 1];
            if (!d) return false;
            const L = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1,
              t = Math.max(
                0,
                Math.min(L, ((p[0] - c[0]) * (d[0] - c[0]) + (p[1] - c[1]) * (d[1] - c[1])) / L),
              );
            return (
              Math.hypot(
                c[0] + ((d[0] - c[0]) * t) / L - p[0],
                c[1] + ((d[1] - c[1]) * t) / L - p[1],
              ) < 15
            );
          }),
        );
    for (const s of plan.sides) {
      const street = world.streets[s.street - 1];
      if (MAIN.test(s.name) || !s.name || s.name.startsWith("Passage")) continue;
      const end = s.side > 0,
        pts = end ? [...s.pts].reverse() : s.pts;
      if (!pts.length || !near(street.centre[end ? street.centre.length - 1 : 0])) continue;
      const k = pts.slice(0, 22).find((v) => !v.mouth && plan.free(...onKerb(s, v), 0.12, 0.9));
      if (!k) continue;
      const [x, y] = onKerb(s, k),
        d = end ? -1 : 1;
      this.post(x, y, 2.5, "stop", k.dx * d, k.dy * d, "stop", SURE.guess);
      if (year >= 1975)
        for (const w of [1, -1])
          this.paper(
            `name ${street.name}`,
            plan.pose(x + k.nx * w * 0.034, y + k.ny * w * 0.034, k.nx * w, k.ny * w, {
              rise: 2.62,
            }),
            SURE.guess,
          );
    }
  }

  /** A post at the head of every parking place: single meters along the main streets, double ones between two places in George Street. */
  private meters() {
    const { plan } = this,
      { year } = plan,
      RUN = year < 1975 ? /^(New Gower|Water|George) Street$/ : /^(Duckworth|Water|George) Street$/;
    if (year < 1956) return;
    for (const s of plan.sides) {
      if (!RUN.test(s.name)) continue;
      const two = s.name.startsWith("George");
      let next = 4;
      for (const k of s.pts) {
        if (k.s < next || k.mouth) continue;
        const [x, y] = onKerb(s, k, 0.02);
        if (!plan.free(x, y, 0.12, 0.9) || !plan.ctx.taken(k.x + k.nx * 2, k.y + k.ny * 2, year))
          continue;
        plan.drop(
          meter(two ? 2 : 1),
          x,
          y,
          -k.nx,
          -k.ny,
          s.name.startsWith("New Gower") ? SURE.photo : SURE.likely,
          { r: 0.07, lie: 0 },
        );
        plan.tell(x, y, plan.floor(x, y), 1.4, 0.13, PLATE.meter(year));
        next = k.s + (two ? 12.6 : 6.4);
      }
    }
  }

  /** One of a kind: the petrol pump, and a letter box. */
  private single() {
    const { plan } = this,
      { year } = plan,
      spot = (
        at: XY,
        reach: number,
        r: number,
        street: RegExp,
      ): { x: number; y: number; k: Kerb; side: Side } | null =>
        plan.kerb(...at, reach, (x, y) => plan.free(x, y, r, 1.6), street);
    if (year >= 1923 && year < 1951) {
      const p = spot([-9, -91], 16, 0.42, /^New Gower/);
      if (p) {
        plan.drop(petrolPump(), p.x, p.y, -p.k.nx, -p.k.ny, SURE.guess, { r: 0.42, lie: 0 });
        plan.tell(p.x, p.y, plan.floor(p.x, p.y), 2.3, 0.3, PLATE.pump(year));
      }
    }
    if (year >= 1950)
      for (const [at, street] of [
        [[74, -165], /^Water/],
        [[74, 44], /^(Duckworth|New Gower)/],
      ] as [XY, RegExp][]) {
        const p = spot(at, 22, 0.35, street);
        if (p) {
          plan.drop(letterBox(), p.x, p.y, p.k.nx, p.k.ny, SURE.guess, { r: 0.33, lie: 0 });
          plan.tell(p.x, p.y, plan.floor(p.x, p.y), 1.2, 0.33, PLATE.letters(year));
        }
      }
  }

  /** The oil drums that stood in a row along the open side of Codner's Lane. */
  private drums() {
    const { plan } = this,
      { year } = plan,
      r = plan.random("drums");
    if (year < 1946 || year >= 1964) return;
    for (const q of [1, -1] as const) {
      const s = plan.side("codners-lane", q),
        row =
          s?.pts.findIndex((_, i) => {
            const five = s.pts.slice(i, i + 5);
            return (
              five.length === 5 &&
              five.every(
                (k) =>
                  !k.mouth &&
                  plan.free(...onKerb(s, k), 0.34, 1.3) &&
                  !plan.ctx.taken(k.x + k.nx * 2, k.y + k.ny * 2, year),
              )
            );
          }) ?? -1;
      if (!s || row < 0) continue;
      const k = s.pts[row],
        [x, y] = onKerb(s, k, -0.15),
        at = (d: number): XY => [x + k.dx * d, y + k.dy * d];
      for (let i = 0; i < 6; i++)
        plan.drop(
          drum(DRUMS[Math.floor(r() * DRUMS.length)]),
          ...at(i * 0.7 + r() * 0.06),
          k.dx,
          k.dy,
          SURE.likely,
          { r: 0.31, spin: r() * 6, tip: [(r() - 0.5) * 0.06, (r() - 0.5) * 0.06] },
        );
      const [mx, my] = at(1.75);
      plan.tell(mx, my, plan.floor(mx, my), 1, 0.3, PLATE.drums(year), [k.dx, k.dy, 2.1]);
      return;
    }
  }

  /** Bills pasted round poles, and on the blind sides of corner houses. */
  private bills() {
    const { plan, lines } = this,
      { year } = plan,
      can = BILLS.filter((b) => year >= b.from && year < b.to),
      slim = can.filter((b) => b.w < 0.47),
      bare = by1923(year),
      r = plan.random(`bills ${Math.floor(year / 2)}`);
    if (!slim.length) return;
    for (const p of lines.poles) {
      if (p.kind === "steel" || r() > bare) continue;
      const n = 1 + Math.floor(r() * 2.4),
        turn = (r() - 0.5) * 1.6,
        a = Math.atan2(-p.k.ny, -p.k.nx) + turn;
      for (let i = 0, h = 1.5 + r() * 0.35; i < n; i++, h -= 0.36 + r() * 0.3) {
        const b = slim[Math.floor(r() * slim.length)],
          t = a + (r() - 0.5) * 1.1,
          round = p.r * 0.985 + 0.004 + i * 0.001;
        if (h < 0.75) break;
        const at = lines.on(p, h, Math.cos(t), Math.sin(t), round - p.r);
        this.paper(b.name, at, SURE.guess, round);
      }
      plan.tell(p.x, p.y, p.ground + 0.7, 1.5, p.r + 0.06, PLATE.bill(year));
    }
    for (const w of plan.walls) {
      if (w.first || w.L < 5 || w.shops.length || r() > bare * 0.8) continue;
      let s = 0.24;
      const h = 1.75 + r() * 0.3;
      for (let i = 0; i < 2; i++) {
        const b = can[Math.floor(r() * can.length)];
        if (s + b.w > 0.98) break;
        const q = s + b.w / 2,
          x = w.x + w.dx * q + w.nx * 0.022,
          y = w.y + w.dy * q + w.ny * 0.022;
        if (w.doors.some((d) => Math.abs(d - q) < 0.9)) break;
        this.paper(
          b.name,
          plan.pose(x, y, w.nx, w.ny, { rise: h - i * 0.1, tip: [0, (r() - 0.5) * 0.05] }),
          SURE.guess,
        );
        plan.tell(x, y, plan.floor(x, y) + 1.2, 1, 0.03, PLATE.bill(year), [w.dx, w.dy, b.w / 2]);
        s += b.w + 0.03;
      }
    }
  }
}
const DRUMS: RGB[] = [
  [0.045, 0.04, 0.036],
  [0.085, 0.045, 0.028],
  [0.04, 0.055, 0.075],
];
/** Share of poles with bills on them: fewer once the Council forbade it in 1923. */
const by1923 = (year: number) => (year < 1923 ? 0.42 : year < 1966 ? 0.24 : 0.3);
