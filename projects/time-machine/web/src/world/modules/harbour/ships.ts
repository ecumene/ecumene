import * as THREE from "three";

import { bytes } from "../../../engine/files";
import { STATIC } from "../../../engine/sun";
import type { About, Ctx, Sound } from "../../layer";
import { slab } from "./gear";
import { BOATS, CONTAINER, KINDS, SAILING, WARTIME, type Kind } from "./kinds";
import { LEVEL, Lines, Maker, type Batch, type Kit } from "./kit";
import { BASE } from "./land";
import { MIRRORED } from "./mirror";
import { Steam } from "./steam";
import { DECK, dice, type Wharves } from "./wharves";

/** [first byte, vertices, indices, metres to one step], for the solid parts and the lines of one model at one level of detail. */
type Block = [number, number, number, number] | null;
type Models = Record<string, [Block, Block][]>;
interface Shape {
  solid: number[];
  lines: (number | null)[];
}
interface Ship {
  kind: Kind;
  x: number;
  y: number;
  turn: number;
  scale: number;
  half: [number, number];
  solid: number;
  lines: number;
  seed: number;
  detail: number;
  /** Metres from the pier it is tied to, and which side that is. */ tied: number;
  rope: number;
  plank: number;
  /** Smoke at the funnel, 0 for none. */ smoke: number;
}
type Lying = Omit<Ship, "solid" | "lines" | "rope" | "plank" | "detail" | "smoke">;
/** A vessel under way round a closed course. */
interface Course {
  ship: Ship;
  pts: THREE.Vector2[];
  at: number[];
  long: number;
  speed: number;
  s: number;
}

const NEAR = 105,
  MID = 430,
  MOST = 96,
  STAY = 4;
/** Clear water in the middle of the harbour where ships lay at anchor, and which way the tide and wind usually turn them. */
const STREAM: [number, number][] = [
  [420, -230],
  [560, -90],
  [500, 60],
  [700, 60],
  [660, 230],
  [860, 210],
  [840, 420],
  [1020, 380],
  [1080, 600],
  [330, -160],
];
const ROUND: [number, number][] = [
  [262, -190],
  [430, -120],
  [640, 40],
  [830, 230],
  [1010, 440],
  [1160, 660],
  [1070, 760],
  [900, 640],
  [720, 440],
  [560, 250],
  [420, 90],
  [330, -40],
];
const OUT: [number, number][] = [
  [3700, 380],
  [2500, 430],
  [1900, 500],
  [1500, 560],
  [1120, 500],
  [780, 250],
  [610, 90],
  [560, 170],
  [780, 420],
  [1100, 670],
  [1500, 650],
  [1900, 560],
  [2500, 475],
  [3700, 440],
];

/** Everything afloat: who lies where in which year, how it moves, and what is said about it. */
export class Ships {
  readonly solid: Batch;
  readonly lines: Batch;
  readonly steam: Steam;
  /** Course and speed of what is under way, for its wake: position, direction, and half its length, beam and speed. */
  readonly wake = [new THREE.Vector4(), new THREE.Vector4()];
  readonly wakeOf = [new THREE.Vector4(), new THREE.Vector4()];
  private shapes = new Map<string, Shape>();
  private fleet: Ship[] = [];
  private courses: Course[] = [];
  private free: number[] = [];
  private freeLines: number[] = [];
  private moorings: number;
  private plank: number;
  private wait = 0;
  private at = new THREE.Vector3(1e9, 0, 0);
  private winter = false;
  private year = 0;
  private shown = "";
  private puffing: Sound = { kind: "steam", at: new THREE.Vector3(), level: 0 };

  private constructor(
    private ctx: Ctx,
    private kit: Kit,
    private wharves: Wharves,
    models: Models,
    raw: ArrayBuffer,
  ) {
    this.steam = new Steam(ctx.engine, kit.pixel);
    const solids: THREE.BufferGeometry[] = [],
      lines: THREE.BufferGeometry[] = [],
      names = Object.keys(models),
      where: [string, number, number, number | null][] = [];
    for (const n of names)
      models[n].forEach(([a, b], d) => {
        solids.push(open(raw, a!, false));
        if (b) lines.push(open(raw, b, true));
        where.push([n, d, solids.length - 1, b ? lines.length - 1 : null]);
      });
    // Bow and stern lines and springs, for a ship one metre from the wharf, two metres long and with its rail a metre above the wharf.
    const l = new Lines();
    for (const [a, b] of [
      [0.86, 1.02],
      [0.8, 0.62],
      [-0.86, -1.02],
      [-0.8, -0.62],
    ])
      l.hang([a, 1, 0], [b, 0.1, 1], 0.16, 0.045);
    lines.push(l.geometry());
    // A gangplank one metre long.
    const g = new Maker();
    g.use("timber", "bare", 0.9);
    g.beam([0, 0, 0], [1, 0, 0], 0.55, 0.05);
    for (let k = 1; k < 8; k++)
      g.beam([k / 8, 0.035, -0.25], [k / 8, 0.035, 0.25], 0.012, 0.03, { under: false });
    solids.push(g.geometry());
    const [solid, si] = kit.batch(solids, MOST * 2),
      [rope, li] = kit.batch(lines, MOST * 2, true);
    this.solid = solid;
    this.lines = rope;
    this.moorings = li[lines.length - 1];
    this.plank = si[solids.length - 1];
    for (const [n, d, a, b] of where) {
      if (!this.shapes.has(n)) this.shapes.set(n, { solid: [], lines: [] });
      const s = this.shapes.get(n)!;
      s.solid[d] = si[a];
      s.lines[d] = b === null ? null : li[b];
    }
    solid.castShadow = true;
    for (const m of [solid, rope]) m.layers.enable(MIRRORED);
    solid.layers.enable(STATIC);
    rope.renderOrder = 3;
    const spare = (b: Batch, n: number, id: number) =>
      Array.from({ length: n }, () => {
        const i = b.addInstance(id);
        b.setVisibleAt(i, false);
        b.setColorAt(i, new THREE.Vector4(0, 0, 1, 0));
        return i;
      });
    this.free = spare(solid, MOST * 2, si[0]);
    this.freeLines = spare(rope, MOST * 2, li[0]);
  }
  static async load(ctx: Ctx, kit: Kit, wharves: Wharves) {
    const [models, raw] = await Promise.all([
      fetch(`${BASE}ships.json`).then((r) => r.json()),
      bytes(`${BASE}ships.bin`),
    ]);
    return new Ships(ctx, kit, wharves, models, raw);
  }

  /** Returns whether anything lies differently. */
  setYear(year: number) {
    this.year = year;
    return this.muster();
  }
  setWinter(on: boolean) {
    this.winter = on;
    return this.year > 0 && this.muster();
  }

  /** Choose the ships of a year. A ship keeps its berth for some years, so that moving the year by one changes only a few. */
  private muster() {
    const y = this.year,
      fleet: Lying[] = [],
      berths = this.wharves.plan.berths.filter((b) => y >= b[5] && y < b[6]),
      late = y >= this.wharves.fill;
    const add = (
      kind: Kind,
      x: number,
      z: number,
      turn: number,
      scale: number,
      seed: number,
      tied: number,
    ) => {
      const s = {
        kind,
        x,
        y: z,
        turn,
        scale,
        half: [(kind.size[0] * scale) / 2, (kind.size[1] * scale) / 2] as [number, number],
        seed,
        tied,
      };
      if (fleet.some((o) => touch(s, o))) return false;
      fleet.push(s);
      return true;
    };
    const choose = (
      list: Kind[],
      r: () => number,
      L: number,
      B: number,
      stream: boolean,
    ): [Kind, number] | null => {
      const fit = list.filter(
          (k) =>
            y >= k.from &&
            y < k.to &&
            (stream ? k.where !== "pier" : k.where !== "stream") &&
            k.size[0] * (1 - (k.vary ?? 0)) <= L &&
            k.size[1] * (1 - (k.vary ?? 0)) <= B &&
            !(this.winter && k.model === "schooner_dry"),
        ),
        share = fit.map((k) => k.share(y) * Math.min(1, (k.size[0] / L) * 1.3)),
        all = share.reduce((a, b) => a + b, 0);
      let t = r() * all;
      for (let i = 0; i < fit.length; i++)
        if ((t -= share[i]) <= 0) {
          const k = fit[i],
            v = k.vary ?? 0;
          return [k, Math.min(1 + v * (r() * 1.7 - 1), (L + 1) / k.size[0], (B + 0.2) / k.size[1])];
        }
      return null;
    };
    if (y >= CONTAINER.from && (y * 7) % 4 < 3) add(CONTAINER, 292, -392, 39, 1, 0.3, 0);
    for (const [x, z, turn, L, B] of berths) {
      const spot = Math.abs(x * 13.7 + z * 7.1) % 97,
        r = dice(spot + Math.floor((y + spot) / STAY) * 31),
        near = Math.hypot(x - 230, z + 90) < 230;
      if (
        r() >
        (late ? 0.62 : y >= 1941 && y < 1946 ? 0.85 : near ? 0.7 : 0.55) *
          (this.winter && y < 1950 ? 0.8 : 1)
      )
        continue;
      const got = choose(KINDS, r, L, B, false);
      if (!got) continue;
      const [k, scale] = got,
        a = (turn * Math.PI) / 180,
        flip = r() < 0.4,
        side = this.side(x, z, a, B),
        off = (B - k.size[1] * scale) / 2,
        slide = (L - k.size[0] * scale) * (r() - 0.5) * 0.5;
      // Up against the wharf, whichever side that is.
      add(
        k,
        x - Math.sin(a) * off * side + Math.cos(a) * slide,
        z + Math.cos(a) * off * side + Math.sin(a) * slide,
        a + (flip ? Math.PI : 0),
        scale,
        r(),
        flip ? -side : side,
      );
    }
    STREAM.forEach(([x, z], i) => {
      const r = dice(i * 17 + Math.floor((y + i) / STAY) * 13);
      if (r() > (y < 1915 ? 0.62 : y < 1946 ? 0.55 : y < 1975 ? 0.35 : 0.1)) return;
      const got = choose(KINDS, r, 110, 16, true);
      if (got) add(got[0], x + r() * 40 - 20, z + r() * 40 - 20, 3.75 + r() * 0.5, got[1], r(), 0);
    });
    // Small boats lie in the corners of the slips, a painter's length off.
    for (const f of this.wharves.plan.faces)
      if (f.near && y >= f.f && y < f.t)
        for (let i = 0; i + 1 < f.line.length; i++) {
          const [ax, ay] = f.line[i],
            [bx, by] = f.line[i + 1],
            L = Math.hypot(bx - ax, by - ay);
          if (L < 7) continue;
          const r = dice(ax * 1.7 + by + Math.floor((y + i) / STAY) * 5);
          if (r() > 0.42 || fleet.length > MOST - 8) continue;
          const got = choose(BOATS, r, 12, 4, false);
          if (!got) continue;
          const [k, scale] = got,
            t = 0.5 + (r() - 0.5) * 0.6,
            a = Math.atan2(by - ay, bx - ax),
            q = this.side((ax + bx) / 2, (ay + by) / 2, a, -2),
            o = -q * ((k.size[1] * scale) / 2 + 0.55 + r() * 0.5);
          add(
            k,
            ax + (bx - ax) * t - Math.sin(a) * o,
            ay + (by - ay) * t + Math.cos(a) * o,
            a + (r() < 0.5 ? Math.PI : 0) + (r() - 0.5) * 0.24,
            scale,
            r(),
            0,
          );
        }
    const war = y >= 1940 && y < 1946,
      key = `${war}${smoke(KINDS[0], y)}${fleet.map((s) => `${s.kind.model}${s.x.toFixed(1)},${s.y.toFixed(1)},${s.seed}`)}`;
    if (key === this.shown) return false;
    this.shown = key;
    this.show(fleet);
    this.sail(y);
    return true;
  }
  /** 1 when the wharf is on the left of a line in direction a, -1 when it is on the right. */
  private side(x: number, y: number, a: number, B: number) {
    const d = B / 2 + 1.6,
      on = (q: number) =>
        this.wharves.floor(x - Math.sin(a) * d * q, y + Math.cos(a) * d * q) !== null ||
        this.wharves.stands(x - Math.sin(a) * d * q, y + Math.cos(a) * d * q, this.year);
    return on(1) ? 1 : on(-1) ? -1 : 1;
  }

  private show(list: Lying[]) {
    for (const s of [...this.fleet, ...this.courses.map((c) => c.ship)]) {
      for (const i of [s.solid, s.plank])
        if (i >= 0) {
          this.solid.setVisibleAt(i, false);
          this.free.push(i);
        }
      for (const l of [s.lines, s.rope])
        if (l >= 0) {
          this.lines.setVisibleAt(l, false);
          this.freeLines.push(l);
        }
    }
    this.courses = [];
    this.fleet = list.slice(0, MOST - 3).map((s) => this.launch(s));
    this.at.set(1e9, 0, 0);
  }
  private launch(s: Lying): Ship {
    const war =
        this.year >= 1940 &&
        this.year < 1946 &&
        (s.kind.model === "tramp" || s.kind.model === "liner"),
      paint = this.kit.scheme(
        war ? WARTIME : s.kind.paint[Math.floor(s.seed * 7919) % s.kind.paint.length],
      ),
      solid = this.free.pop()!,
      lines = this.freeLines.pop()!,
      look = new THREE.Vector4(paint, s.seed, 1, 0),
      ship: Ship = {
        ...s,
        solid,
        lines,
        rope: -1,
        plank: -1,
        detail: -1,
        smoke:
          s.kind.funnel && (s.seed * 53) % 1 < 0.42
            ? smoke(s.kind, this.year) * (0.35 + 0.5 * ((s.seed * 29) % 1))
            : 0,
      };
    this.solid.setColorAt(solid, look);
    this.lines.setColorAt(lines, look);
    this.solid.setVisibleAt(solid, true);
    this.place(ship, 0);
    if (s.tied && s.kind.size[0] > 12) {
      const id = (ship.rope = this.freeLines.pop()!),
        c = Math.cos(s.turn),
        n = Math.sin(s.turn),
        rail = LEVEL + s.kind.rail * s.scale,
        edge = s.half[1] + 0.35,
        to = (along: number, out: number, up: number) =>
          new THREE.Vector3(
            s.x + c * along - n * out * s.tied,
            up,
            -(s.y + n * along + c * out * s.tied),
          );
      const m = new THREE.Matrix4()
        .makeRotationY(s.turn)
        .multiply(
          new THREE.Matrix4().makeScale(s.half[0], Math.max(0.3, rail - DECK), -s.tied * 1.75),
        );
      m.setPosition(to(0, s.half[1] - 0.35, DECK));
      this.lines.setGeometryIdAt(id, this.moorings);
      this.lines.setMatrixAt(id, m);
      this.lines.setColorAt(id, new THREE.Vector4(0, s.seed, 0, 0));
      this.lines.setVisibleAt(id, true);
      // Where the rail is not too high, a plank leads from it to the wharf.
      const x = (s.seed - 0.5) * s.half[0] * 0.5,
        a = to(x, edge + 1.7, DECK + 0.03),
        b = to(x, s.half[1] - 0.45, rail + 0.06);
      if (rail < 3.8 && this.wharves.floor(a.x, -a.z) !== null) {
        const p = (ship.plank = this.free.pop()!),
          run = b.clone().sub(a),
          long = run.length(),
          u = run.divideScalar(long),
          w = new THREE.Vector3(c, 0, -n),
          up = w.clone().cross(u);
        if (up.y < 0) {
          up.negate();
          w.negate();
        }
        this.solid.setGeometryIdAt(p, this.plank);
        this.solid.setMatrixAt(
          p,
          new THREE.Matrix4().makeBasis(u.multiplyScalar(long), up, w).setPosition(a),
        );
        this.solid.setColorAt(p, new THREE.Vector4(0, s.seed, 0, 0));
        this.solid.setVisibleAt(p, true);
      }
    }
    return ship;
  }

  private m = new THREE.Matrix4();
  private e = new THREE.Euler(0, 0, 0, "YXZ");
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private k = new THREE.Vector3();
  /** Set a ship in its place, rocking a little: small boats most, steamers hardly at all. */
  private place(s: Ship, t: number) {
    const L = s.half[0] * 2,
      w = Math.min(1, 6 / L),
      a = s.seed * 40;
    this.e.set(
      (0.004 + 0.034 * w) * Math.sin(t * (0.5 + 1.1 * w) + a),
      s.turn,
      (0.0015 + 0.013 * w) * Math.sin(t * (0.4 + 0.9 * w) + a * 1.7),
    );
    this.p.set(s.x, LEVEL + (0.01 + 0.04 * w) * Math.sin(t * (0.6 + 0.9 * w) + a * 2.3), -s.y);
    this.m.compose(this.p, this.q.setFromEuler(this.e), this.k.setScalar(s.scale));
    this.solid.setMatrixAt(s.solid, this.m);
    this.lines.setMatrixAt(s.lines, this.m);
  }

  /** One or two vessels under way: a tug or motor boat about the harbour, and a ship coming in or going out through the Narrows. */
  private sail(y: number) {
    const go = (
      model: string,
      pts: [number, number][],
      speed: number,
      start: number,
      seed: number,
    ) => {
      const kind = [...KINDS, ...BOATS, SAILING].find((k) => k.model === model)!,
        curve = new THREE.CatmullRomCurve3(
          pts.map(([a, b]) => new THREE.Vector3(a, b, 0)),
          true,
          "centripetal",
        )
          .getSpacedPoints(160)
          .map((p) => new THREE.Vector2(p.x, p.y)),
        at = [0];
      for (let i = 1; i < curve.length; i++) at.push(at[i - 1] + curve[i].distanceTo(curve[i - 1]));
      const ship = this.launch({
          kind,
          x: curve[0].x,
          y: curve[0].y,
          turn: 0,
          scale: 1,
          half: [kind.size[0] / 2, kind.size[1] / 2],
          seed,
          tied: 0,
        }),
        c: Course = {
          ship,
          pts: curve,
          at,
          long: at[at.length - 1],
          speed,
          s: start * at[at.length - 1],
        };
      if (kind.funnel) ship.smoke = smoke(kind, y);
      this.courses.push(c);
      this.steer(c, 0, 0);
    };
    go(
      y < 1862 ? "schooner_sail" : y < 1985 ? "tug" : "motorboat",
      ROUND,
      y < 1862 ? 1.6 : 2.4,
      (((y * 0.37) % 1) + 1) % 1,
      0.21,
    );
    go(
      y < 1946 && y % 3
        ? "schooner_sail"
        : y < 1877
          ? "schooner_sail"
          : y < 1969
            ? "coastal"
            : y < 1979
              ? "trawler"
              : "supply",
      OUT,
      y < 1946 && y % 3 ? 2.2 : 3.6,
      0.32 + ((y * 0.23) % 1) * 0.3,
      0.63,
    );
  }
  private steer(c: Course, dt: number, t: number) {
    c.s = (c.s + c.speed * dt) % c.long;
    let i = 1;
    while (i < c.at.length - 1 && c.at[i] < c.s) i++;
    const a = c.pts[i - 1],
      b = c.pts[i],
      n = c.pts[(i + 1) % c.pts.length],
      f = (c.s - c.at[i - 1]) / (c.at[i] - c.at[i - 1]),
      h0 = Math.atan2(b.y - a.y, b.x - a.x);
    let h1 = Math.atan2(n.y - b.y, n.x - b.x);
    while (h1 - h0 > Math.PI) h1 -= 2 * Math.PI;
    while (h1 - h0 < -Math.PI) h1 += 2 * Math.PI;
    const s = c.ship;
    s.x = a.x + (b.x - a.x) * f;
    s.y = a.y + (b.y - a.y) * f;
    s.turn = h0 + (h1 - h0) * f;
    this.place(s, t);
  }

  tick(dt: number, t: number, eye: THREE.Vector3) {
    this.courses.forEach((c, i) => {
      this.steer(c, dt, t);
      const s = c.ship;
      this.wake[i].set(s.x, s.y, Math.cos(s.turn), Math.sin(s.turn));
      this.wakeOf[i].set(s.half[0], s.half[1], c.speed, 0);
    });
    this.steam.begin();
    this.fleet.forEach((s) => this.puff(s, 0));
    this.courses.forEach((c) => this.puff(c.ship, c.speed));
    const tug = this.courses[0]?.ship;
    if (tug) {
      const steam = tug.kind.model === "tug";
      this.puffing.at.set(tug.x, 4, -tug.y);
      this.puffing.level = steam ? 0.5 : 0;
      if (steam) this.ctx.sounds.add(this.puffing);
      else this.ctx.sounds.delete(this.puffing);
    }
    this.wait -= dt;
    const look = this.wait <= 0 || eye.distanceToSquared(this.at) > 9;
    if (look) {
      this.wait = 0.4;
      this.at.copy(eye);
    }
    for (const s of [...this.fleet, ...this.courses.map((c) => c.ship)]) {
      const d = Math.hypot(s.x - eye.x, s.y + eye.z, eye.y) - s.half[0];
      if (d < 160) this.place(s, t);
      if (!look) continue;
      const k = d < NEAR ? 0 : d < MID ? 1 : 2;
      if (k === s.detail) continue;
      s.detail = k;
      const g = this.shapes.get(s.kind.model)!,
        l = g.lines[k];
      this.solid.setGeometryIdAt(s.solid, g.solid[k]);
      if (l !== null) this.lines.setGeometryIdAt(s.lines, l);
      this.lines.setVisibleAt(s.lines, l !== null);
      if (s.rope >= 0) this.lines.setVisibleAt(s.rope, k < 2);
    }
  }

  private puff(s: Ship, speed: number) {
    if (!s.smoke) return;
    const [along, high] = s.kind.funnel!,
      c = Math.cos(s.turn),
      n = Math.sin(s.turn);
    this.steam.add(
      s.x + c * along * s.scale,
      LEVEL + high * s.scale,
      -(s.y + n * along * s.scale),
      c * speed,
      -n * speed,
      s.smoke,
      this.year < 1952 ? 1 : 0,
      s.seed,
    );
  }

  /** The first ship along a ray. */
  pick(origin: THREE.Vector3, dir: THREE.Vector3, far: number): About | null {
    let best: Ship | null = null,
      near = far;
    for (const s of [...this.fleet, ...this.courses.map((c) => c.ship)]) {
      // In the ship's own axes it is a box as high as its deckhouses, with a thin one for the masts.
      const c = Math.cos(s.turn),
        n = Math.sin(s.turn),
        ox = origin.x - s.x,
        oy = -origin.z - s.y,
        dy = -dir.z,
        o = [ox * c + oy * n, origin.y - LEVEL, -ox * n + oy * c],
        d = [dir.x * c + dy * n, dir.y, -dir.x * n + dy * c],
        high = Math.min(9, 1.2 + s.half[0] * 0.13),
        small = s.half[0] < 6;
      for (const [hx, h, hz] of small
        ? [[s.half[0], 1.1, s.half[1] + 0.2]]
        : [
            [s.half[0], high, s.half[1]],
            [s.half[0] * 0.55, s.half[0] * 0.95, 0.7],
          ]) {
        const t = slab(o, d, [-hx, -0.2, -hz], [hx, h, hz]);
        if (t !== null && t < near) {
          near = t;
          best = s;
        }
      }
    }
    if (!best) return null;
    const k = best.kind;
    return {
      title: k.title,
      text: typeof k.text === "string" ? k.text : k.text(this.year),
      cites: k.cites,
      basis: k.basis,
      distance: near,
    };
  }
}

/** How thickly a ship under way smokes: coal until about 1950, then oil and diesel. */
const smoke = (k: Kind, year: number) =>
  k.model === "corvette" || k.model === "destroyer"
    ? 0.35
    : year < 1948
      ? 1
      : year < 1962
        ? 0.4
        : 0.1;

/** Whether two hulls, as rectangles, come within a metre of each other. */
function touch(
  a: { x: number; y: number; turn: number; half: [number, number] },
  b: { x: number; y: number; turn: number; half: [number, number] },
) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    u = [a.turn, a.turn + Math.PI / 2, b.turn, b.turn + Math.PI / 2];
  return u.every((t) => {
    const c = Math.cos(t),
      s = Math.sin(t),
      reach = (o: typeof a) =>
        Math.abs(Math.cos(o.turn) * c + Math.sin(o.turn) * s) * o.half[0] +
        Math.abs(-Math.sin(o.turn) * c + Math.cos(o.turn) * s) * o.half[1];
    return Math.abs(dx * c + dy * s) < reach(a) + reach(b) + 0.9;
  });
}

/** One mesh out of ships.bin: see pack() in scripts/blender/harbour/shape.py. */
function open(
  raw: ArrayBuffer,
  [at, n, count, step]: [number, number, number, number],
  line: boolean,
) {
  const g = new THREE.BufferGeometry(),
    q = new Int16Array(raw, at, n * 4),
    p = new Float32Array(n * 3),
    t = new Int16Array(raw, at + n * 12, n * 2),
    uv = new Float32Array(n * 2),
    turn = new Int8Array(raw.slice(at + n * 8, at + n * 12));
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = q[i * 4 + k] * step;
  for (let i = 0; i < n * 2; i++) uv[i] = t[i] / 128;
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(line ? new Int8Array(n * 4) : turn, 4, true));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute(
    "aSkin",
    new THREE.BufferAttribute(new Uint8Array(raw.slice(at + n * 16, at + n * 20)), 4, true),
  );
  if (line) g.setAttribute("aRun", new THREE.BufferAttribute(turn, 4, true));
  g.setIndex(
    new THREE.BufferAttribute(new Uint32Array(new Uint16Array(raw, at + n * 20, count)), 1),
  );
  return g;
}
