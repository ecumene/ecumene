import * as THREE from "three";

import type { XY } from "../../../data/types";
import type { Ctx, Mover } from "../../layer";
import type { Dress, Hand } from "./dress";
import type { Kind } from "./fleet";
import type { Beast, Herd } from "./herd";
import { local, Rig } from "./rig";
import type { Look, Spec, Stock } from "./stock";
import { Net, spot, Trail, type Lane } from "./track";

const hyp = Math.hypot,
  clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** From the middle of a horse to the point of its chest, which leads, and to its nose. */
const CHEST = 0.55;
export const NOSE = 1.5;
/** Metres looked ahead, and room left to people and to other vehicles. */
const AHEAD = 16,
  SHY = { person: 0.4, viewer: 0.55, animal: 0.3, vehicle: 0.12 };
/** Room kept where ways meet. Streetcars pass closer, on rails that never move. */
const ROOM = 0.25,
  RAILS = 0.03;
/** Height of the tips of a cart's shafts when the horse is in them. */
const SHAFT = 1.05;

/** The animals and people that go with vehicles. */
export interface Herds {
  horses: Herd;
  men: Herd;
}

let made = 0;
/** One vehicle with whatever draws it and whoever drives it, moving or standing. All its wheels rest on the ground wherever it is. */
export class Vehicle {
  readonly id = made++;
  readonly spec: Spec;
  readonly rig: Rig;
  readonly beast: Beast | null;
  readonly look: Look;
  readonly crew: { hand: Hand; b: Beast }[];
  readonly movers: { m: Mover; at: number; side: number }[];
  /** Middle, rear and front of the frame on the plan. The frame points from `back` to `front`. */
  back: XY = [0, 0];
  front: XY = [0, 0];
  yaw = 0;
  steer = 0;
  trail: Trail | null = null;
  s = 0;
  v = 0;
  rolled = [0, 0];
  /** How much of it shows, whether it should be there, and how long it has been held up. */
  here = 0;
  wanted = true;
  held = 0;
  rest = 0;
  /** Places along its way where it stops to let people on and off. */
  stops: number[] = [];
  /** Where its nose will be, metre by metre. */
  readonly way = new Float32Array(AHEAD * 2);
  far = 0;
  private jolt = Math.random() * 90;
  private level = -1;
  seen = true;
  readonly base = new THREE.Matrix4();
  readonly nose: number;
  readonly tail: number;
  private readonly lead: number;
  private readonly wheels: number;
  private readonly track: number;

  constructor(
    readonly ctx: Ctx,
    readonly kind: Kind,
    stock: Stock,
    private readonly herds: Herds,
    readonly dress: Dress,
    seed: number,
  ) {
    const spec = (this.spec = stock.models.get(kind.model)!.spec),
      { paint, dirt, age } = dress;
    this.look = { paint, dirt, age, snow: dress.snow ?? 1, seed, here: 0, lamps: dress.lamps ?? 0 };
    this.rig = new Rig(stock, spec, this.look, dress);
    this.beast =
      spec.horse !== undefined && dress.coat && !dress.loose
        ? herds.horses.add({
            paint: dress.coat,
            dirt: dirt * 0.5,
            age: dress.socks ?? 0.3,
            snow: 0.4,
            seed,
            here: 0,
            lamps: 0,
          })
        : null;
    this.crew = (dress.crew ?? []).map((hand, i) => ({
      hand,
      b: herds.men.add({
        paint: hand.paint,
        dirt: dirt * 0.4,
        age: 0.5,
        snow: 0.3,
        seed: seed + i,
        here: 0,
        lamps: 0,
      }),
    }));
    const ax = (spec.wheels ?? []).map((w) => w[1]),
      rear = ax.length ? Math.min(...ax) : 0;
    this.wheels = Math.max(...ax, rear) - rear;
    this.track = Math.max(0.4, ...(spec.wheels ?? []).map((w) => Math.abs(w[2]))) * 2;
    this.rear = rear;
    const horse = spec.horse ?? 0,
      back = spec.tail - (dress.over ?? 0);
    this.lead = this.beast ? horse + CHEST : (spec.fore ?? rear + this.wheels);
    this.nose = this.beast ? NOSE - CHEST : spec.tip - this.lead;
    this.tail = this.lead - back;
    const long = spec.tip - back,
      half = kind.half,
      n = Math.max(1, Math.round((this.beast ? long - 1.6 : long) / 1.7)),
      body = Array.from(
        { length: n },
        (_, i) =>
          back +
          half * 0.8 +
          ((this.beast ? Math.min(spec.tip, horse - 0.9) : spec.tip) - back - half * 1.6) *
            (n > 1 ? i / (n - 1) : 0.5),
      );
    this.movers = body.map((at) => ({ m: ctx.movers.add("vehicle", half * 0.95), at, side: 0 }));
    if (this.beast)
      this.movers.push(
        { m: ctx.movers.add("animal", 0.42), at: horse - 0.35, side: 0 },
        { m: ctx.movers.add("animal", 0.38), at: horse + 0.75, side: 0 },
      );
    for (const { hand } of this.crew)
      if (hand.clip === "walk")
        this.movers.push({ m: ctx.movers.add("person", 0.24), at: hand.at[0], side: hand.at[1] });
  }
  private readonly rear: number;

  /** Set down somewhere, facing `yaw`. The point given is the model's own origin. */
  stand(x: number, y: number, yaw: number) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    this.yaw = yaw;
    this.back = [x + c * this.rear, y + s * this.rear];
    this.front = [x + c * this.lead, y + s * this.lead];
    this.settle(0);
  }
  /** Put on a line, straightened out along it. */
  begin(t: Trail, s: number) {
    this.trail = t;
    this.s = s;
    this.front = t.at(s);
    this.back = t.at(s - (this.lead - this.rear));
    if (hyp(this.front[0] - this.back[0], this.front[1] - this.back[1]) < 0.3) {
      const d = t.along(s),
        L = this.lead - this.rear;
      this.back = [this.front[0] - d[0] * L, this.front[1] - d[1] * L];
    }
    this.yaw = Math.atan2(this.front[1] - this.back[1], this.front[0] - this.back[0]);
    this.settle(0);
  }

  /** Go forward a little; the rear is drawn after the front as a trailer is. */
  go(d: number) {
    this.s += d;
    const [x, y] = this.trail!.at(this.s),
      L = this.lead - this.rear,
      ox = this.back[0],
      oy = this.back[1];
    this.front = [x, y];
    const rx = x - ox,
      ry = y - oy,
      R = hyp(rx, ry) || 1;
    if (this.kind.rig === "tram") this.back = this.trail!.at(this.s - L);
    else this.back = [ox + rx * (1 - L / R), oy + ry * (1 - L / R)];
    const yaw = Math.atan2(y - this.back[1], x - this.back[0]),
      turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)),
      run = (this.back[0] - ox) * Math.cos(yaw) + (this.back[1] - oy) * Math.sin(yaw);
    this.yaw = yaw;
    this.rolled[0] += run - (turn * this.track) / 2;
    this.rolled[1] += run + (turn * this.track) / 2;
    const along = this.trail!.along(this.s + (this.wheels > 1 ? 0.6 : 0)),
      off = Math.atan2(along[1], along[0]) - yaw;
    this.steer = clamp(Math.atan2(Math.sin(off), Math.cos(off)), -0.7, 0.7);
  }

  /** Tell others where it is. */
  report(dt: number) {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      x = this.back[0] - c * this.rear,
      y = this.back[1] - s * this.rear;
    for (const { m, at, side } of this.movers) {
      const nx = x + c * at - s * side,
        ny = y + s * at + c * side;
      m.vx = dt > 0 && this.v > 0.02 ? (nx - m.x) / dt : 0;
      m.vy = dt > 0 && this.v > 0.02 ? (ny - m.y) / dt : 0;
      if (hyp(m.vx, m.vy) > 15) m.vx = m.vy = 0;
      m.x = nx;
      m.y = ny;
    }
  }
  private settle(dt: number) {
    this.report(dt);
    this.pose();
  }

  /** Lay the frame on the ground under its wheels and pose every part. */
  pose() {
    const { ctx, spec, kind, yaw, rear } = this,
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      x = this.back[0] - c * rear,
      y = this.back[1] - s * rear,
      h = (f: number, l: number) => ctx.floor(x + c * f - s * l, y + s * f + c * l),
      w = this.track / 2,
      rough = kind.rig === "motor" || kind.rig === "tram" ? 0.002 : 0.006,
      bump = (k: number) =>
        this.v > 0.05
          ? rough *
            (Math.sin(this.rolled[k & 1] * 2.3 + this.jolt + k) +
              Math.sin(this.rolled[k & 1] * 5.9 + k * 2.1))
          : 0;
    let pitch: number, roll: number, mid: number;
    if (this.wheels > 0.5 || kind.rig === "sled") {
      const f0 = kind.rig === "sled" ? spec.tail * 0.7 : rear,
        f1 = kind.rig === "sled" ? 0.8 : rear + this.wheels,
        q = kind.rig === "sled" ? 0.4 : w,
        a = h(f0, q) + bump(0),
        b = h(f0, -q) + bump(1),
        d = h(f1, q) + bump(2),
        e = h(f1, -q) + bump(3);
      pitch = Math.atan2((d + e - a - b) / 2, f1 - f0);
      roll = Math.atan2((a + d - b - e) / 2, q * 2);
      mid = (a + b) / 2 - f0 * Math.tan(pitch);
    } else {
      const a = h(0, w) + bump(0),
        b = h(0, -w) + bump(1),
        horse = spec.horse ?? 1.6;
      mid = (a + b) / 2;
      roll = Math.atan2(a - b, w * 2);
      pitch = Math.atan2(h(horse, 0) - mid, horse);
    }
    this.base
      .makeRotationFromEuler(
        E.set(roll + ((this.dress.lean ?? 0) * Math.PI) / 180, yaw, pitch, "YZX"),
      )
      .setPosition(x, mid, -y);
    // Without its horse a cart tips forward about the axle until the shafts lie on the ground.
    if (this.dress.loose) {
      const r = spec.radius!,
        drop = Math.atan2(SHAFT - r, spec.tip) + Math.asin(r / hyp(spec.tip, SHAFT - r));
      this.base
        .multiply(M.makeRotationZ(-drop).setPosition(0, r, 0))
        .multiply(M.makeTranslation(0, -r, 0));
    }
    this.rig.pose(this.base, this.rolled[0], this.rolled[1], this.steer);
    const b = this.beast;
    if (b) {
      const f = spec.horse!,
        u = f + 0.6,
        d = f - 0.62,
        hu = h(u, 0),
        hd = h(d, 0),
        turn = this.steer * 0.25,
        k = this.dress.tall ?? 1;
      b.at
        .makeRotationFromEuler(E.set(0, yaw + turn, Math.atan2(hu - hd, u - d) * 0.9, "YZX"))
        .scale(P.set(k, k, k))
        .setPosition(x + c * f, (hu + hd) / 2, -(y + s * f));
      b.reins = false;
    }
    for (const { hand, b: man } of this.crew) {
      const [f, l, u] = hand.at;
      if (hand.clip === "walk") {
        man.at.makeRotationY(yaw).setPosition(x + c * f - s * l, h(f, l), -(y + s * f + c * l));
        continue;
      }
      man.at.copy(this.base).multiply(local(f, l, u, hand.turn));
      // The reins run from the horse's shoulders to his hands.
      if (hand.reins && b) {
        const { rein } = this.herds.horses.spec,
          hold = this.herds.men.spec.hold![hand.clip];
        b.hand
          .set(...hold)
          .applyMatrix4(man.at)
          .applyMatrix4(M.copy(b.at).invert())
          .sub(P.set(...rein!));
        b.reins = true;
      }
    }
  }

  /** Steps in time with the ground it covers. */
  walk(dt: number) {
    const men = this.herds.men.spec.clips;
    for (const { hand, b: man } of this.crew) {
      const c = (man.clip = man.next = hand.clip === "walk" && this.v < 0.1 ? "stand" : hand.clip);
      man.phase += c === "walk" ? (this.v * dt) / (men.walk[2] * men.walk[3]) : dt / men[c][2];
    }
    const b = this.beast;
    if (!b) return;
    const clips = this.herds.horses.spec.clips,
      want = this.v < 0.1 ? "stand" : this.v < 2.1 ? "walk" : "trot",
      lead = clips[b.next];
    if (b.next !== want && b.blend <= 0) b.next = want;
    if (b.next !== b.clip) {
      b.blend += dt * 2.6;
      if (b.blend >= 1) {
        b.clip = b.next;
        b.blend = 0;
      }
    }
    b.phase +=
      lead[3] > 0 && this.v > 0.05 ? (this.v * dt) / (lead[2] * lead[3]) : dt / clips.stand[2];
  }

  detail() {
    const n = this.far < 13 ? 2 : this.far < 42 ? 1 : 0;
    if (n !== this.level) {
      this.level = n;
      this.rig.detail(n);
    }
  }
  show(on: boolean) {
    if (on === this.seen) return;
    this.seen = on;
    this.rig.show(on);
    if (this.beast) this.beast.on = on;
    for (const { b } of this.crew) b.on = on;
  }
  /** Come or go. Returns true while it is changing. */
  fade(dt: number) {
    const to = this.wanted ? 1 : 0;
    if (this.here === to) return false;
    this.here = clamp(this.here + Math.sign(to - this.here) * dt * 1.6, 0, 1);
    this.rig.here(this.here);
    if (this.beast) this.beast.look.here = this.here;
    for (const { b } of this.crew) b.look.here = this.here;
    return true;
  }
  free() {
    this.rig.free();
    if (this.beast) this.herds.horses.remove(this.beast);
    for (const { b } of this.crew) this.herds.men.remove(b);
    for (const { m } of this.movers) this.ctx.movers.remove(m);
  }
}
const E = new THREE.Euler(),
  M = new THREE.Matrix4(),
  P = new THREE.Vector3();

/** Seconds a streetcar stands at a stop, and seconds a driver waits for someone in the way before he goes round them. */
const STOP = 8,
  PATIENCE = 3.5;

/** Everything that is under way: where each goes next, how fast, and what it stops for. */
export class Flow {
  readonly all: Vehicle[] = [];
  net!: Net;
  /** How far a lane is drawn in towards the middle of the road by what stands at the kerb, to the left of the way it runs. */
  aside: (l: Lane, u: number) => number = () => 0;
  private owner = new Map<Mover, Vehicle>();
  constructor(private readonly ctx: Ctx) {}

  add(v: Vehicle) {
    this.all.push(v);
    for (const { m } of v.movers) this.owner.set(m, v);
  }
  remove(v: Vehicle) {
    const i = this.all.indexOf(v);
    if (i >= 0) this.all.splice(i, 1);
    for (const { m } of v.movers) this.owner.delete(m);
    v.free();
  }

  /** Somewhere to start: anywhere on the way, or where a street comes in at the edge of the map. */
  place(kind: Kind, r: () => number, anywhere: boolean): Trail | null {
    const use = [...this.net.usable(kind.able)].filter((l) => (anywhere ? l.length > 24 : l.enter)),
      w = use.map((l) => l.busy * (anywhere ? l.length : 1));
    let t = r() * w.reduce((a, b) => a + b, 0);
    const lane = use.find((_, i) => (t -= w[i]) <= 0);
    if (!lane) return null;
    // Not past the last turning of a street that leads nowhere.
    const end = lane.leave
        ? lane.length - 11
        : Math.max(8, ...lane.turns.filter((k) => this.net.ok(k, kind.able)).map((k) => k.at - 5)),
      u = anywhere ? 7 + r() * (end - 7) : 0,
      trail = new Trail();
    trail.lane = lane;
    trail.u = Math.max(0, u - 7);
    trail.follow(lane, u + 2, this.aside);
    return trail;
  }

  /** Decide the next stretch of a vehicle's way. False when it has reached the edge of the map. */
  private extend(v: Vehicle, r: () => number) {
    const t = v.trail!,
      lane = t.lane;
    if (!lane) return false;
    const net = this.net,
      use = net.usable(v.kind.able),
      can = lane.turns.filter((k) => k.at > t.u + 1 && net.ok(k, v.kind.able) && use.has(k.to)),
      last = lane.length - 18,
      here = lane.busy;
    for (const k of can) {
      if (k.at > last && !lane.leave) break;
      const b = k.to.busy * (k.round ? 0.02 : 1);
      if (r() < (0.45 * b) / (b + here)) {
        t.follow(lane, k.at, this.aside);
        t.take(k);
        return true;
      }
    }
    if (lane.leave) {
      if (t.u >= lane.length - 0.1) return false;
      t.follow(lane, lane.length, this.aside);
      return true;
    }
    const end = can.filter((k) => k.at > last),
      from = end.length ? end : can.slice(-1);
    if (!from.length) return false;
    const w = from.map((k) => k.to.busy * (k.r > 14 ? 3 : k.round ? 0.02 : 1));
    let q = r() * w.reduce((a, b) => a + b, 0);
    const k = from.find((_, i) => (q -= w[i]) <= 0) ?? from[0];
    t.follow(lane, k.at, this.aside);
    t.take(k);
    return true;
  }

  /** After a change of year: put a vehicle on the nearest lane of the new streets, if there is one. */
  refit(v: Vehicle) {
    const t = v.trail!,
      d = t.along(v.s),
      near = this.net.near(v.front[0], v.front[1], d[0], d[1], v.kind.able);
    if (!near) return false;
    const fresh = new Trail();
    for (let s = Math.max(t.start, v.s - 9); s < v.s; s += 0.8) {
      const p = t.at(s);
      fresh.add(p[0], p[1]);
    }
    fresh.add(v.front[0], v.front[1]);
    v.s = fresh.end;
    fresh.lane = near.lane;
    fresh.u = Math.min(near.lane.length, near.u + 5);
    if (fresh.u >= near.lane.length - 1) return false;
    const p = spot(near.lane, fresh.u),
      k = this.aside(near.lane, fresh.u);
    fresh.add(p.x - p.dy * k, p.y + p.dx * k);
    v.trail = fresh;
    return true;
  }

  /** Metres that are clear ahead of the nose, up to `look`. */
  private clear(v: Vehicle, look: number): number {
    const t = v.trail!,
      list: Mover[] = [],
      [x, y] = v.front,
      half = v.beast ? 0.5 : v.kind.half;
    for (const m of this.ctx.movers.all)
      if (Math.abs(m.x - x) + Math.abs(m.y - y) < look * 1.5 + 6 && this.owner.get(m) !== v)
        list.push(m);
    if (list.length)
      for (let d = 0; d < look; d += 0.6) {
        const p = t.at(v.s + v.nose + d),
          soon = Math.min(2.5, d / Math.max(1, v.v)),
          wide = d < 0.1 ? half : v.kind.half * 0.95;
        for (const m of list)
          if (hyp(m.x + m.vx * soon - p[0], m.y + m.vy * soon - p[1]) < m.r + wide + SHY[m.kind])
            return Math.min(d, this.yield(v, d));
      }
    return this.yield(v, look);
  }
  /** Someone stands in the way and does not move: go round them on the side with more room, if the road is wide enough and nothing else is there. */
  private round(v: Vehicle) {
    const t = v.trail!,
      still = [...this.ctx.movers.all].filter(
        (m) =>
          (m.kind === "person" || m.kind === "viewer") &&
          hyp(m.vx, m.vy) < 0.2 &&
          hyp(m.x - v.front[0], m.y - v.front[1]) < v.nose + 7,
      ),
      half = v.kind.half;
    let at = 0,
      side = 0,
      wide = 0;
    for (let d = 0.6; d < 6 && !at; d += 0.3) {
      const p = t.at(v.s + v.nose + d),
        a = t.along(v.s + v.nose + d);
      for (const m of still)
        if (hyp(m.x - p[0], m.y - p[1]) < m.r + half + SHY[m.kind]) {
          at = v.s + v.nose + d + 0.8;
          side = (m.y - p[1]) * a[0] - (m.x - p[0]) * a[1];
          wide = m.r + half + SHY[m.kind] + 0.2;
          break;
        }
    }
    if (!at) return false;
    const hold = 0.8 + (v.nose + v.tail) * 0.45;
    for (const off of [side + wide, side - wide].sort((a, b) => Math.abs(a) - Math.abs(b))) {
      let ok = Math.abs(off) < 3.2;
      for (let s = at - hold; s < at + hold && ok; s += 0.7) {
        const p = t.at(s),
          a = t.along(s),
          x = p[0] - a[1] * off,
          y = p[1] + a[0] * off;
        ok =
          [-half, half].every((w) => this.net.free(x - a[1] * w, y + a[0] * w, 0.3)) &&
          !this.ctx.movers.near(x, y, half + 0.3).some((m) => this.owner.get(m) !== v);
      }
      if (ok) {
        t.swerve(at + (hold - 1.6) / 2, off, hold, Math.max(3.2, at - hold - v.s));
        return true;
      }
    }
    return false;
  }
  /** Where paths cross or run together, whoever is nearer goes first and the other waits short of the place. */
  private yield(v: Vehicle, look: number) {
    for (const o of this.all) {
      if (o === v || Math.abs(o.front[0] - v.front[0]) + Math.abs(o.front[1] - v.front[1]) > 34)
        continue;
      const need =
        (v.kind.half +
          o.kind.half +
          (v.kind.rig === "tram" || o.kind.rig === "tram" ? RAILS : ROOM)) **
        2;
      let mine = -1,
        theirs = -1;
      for (let i = 0; i < AHEAD && mine < 0; i++)
        for (let j = 0; j < AHEAD; j++)
          if (
            (v.way[i * 2] - o.way[j * 2]) ** 2 + (v.way[i * 2 + 1] - o.way[j * 2 + 1]) ** 2 <
            need
          ) {
            mine = i;
            break;
          }
      if (mine < 0 || mine - 1 >= look) continue;
      for (let j = 0; j < AHEAD && theirs < 0; j++)
        for (let i = 0; i < AHEAD; i++)
          if (
            (v.way[i * 2] - o.way[j * 2]) ** 2 + (v.way[i * 2 + 1] - o.way[j * 2 + 1]) ** 2 <
            need
          ) {
            theirs = j;
            break;
          }
      const tv = mine / Math.max(v.v, 1),
        to = theirs / Math.max(o.v, 1);
      if (tv > to + 0.05 || (Math.abs(tv - to) <= 0.05 && v.id > o.id))
        look = Math.max(0, mine - 1);
    }
    return look;
  }

  /** One step for everything under way. `r` decides where each goes. */
  tick(dt: number, r: () => number) {
    for (const v of this.all) {
      const t = v.trail!;
      while (t.end < v.s + 38) if (!this.extend(v, r)) break;
      for (let i = 0; i < AHEAD; i++) {
        const p = t.at(v.s + v.nose + i);
        v.way[i * 2] = p[0];
        v.way[i * 2 + 1] = p[1];
      }
    }
    for (const v of this.all) {
      const t = v.trail!;
      const left = t.end - v.s;
      if (left < 1.2 || (v.held > 45 && (!v.seen || v.far > 60))) v.wanted = false;
      const horse = !!v.beast,
        [x, y] = v.front,
        a = t.along(v.s),
        rise = (this.ctx.ground(x + a[0] * 3, y + a[1] * 3) - this.ctx.ground(x, y)) / 3,
        load = v.dress.laden ?? 0.4;
      let want = v.kind.speed * (v.dress.pace ?? 1);
      if (horse) {
        if (Math.abs(rise) > 0.05) want = Math.min(want, 1.3);
        want /= 1 + Math.max(0, rise) * 5 * load + Math.max(0, -rise) * 2;
      }
      const slow = (v.v * v.v) / 2.4 + 2.5,
        r1 = t.bend(v.s, v.s + slow);
      want = Math.min(want, Math.max(horse ? 1 : 1.6, Math.sqrt((horse ? 0.55 : 1.7) * r1)));
      if (v.rest > 0) {
        v.rest -= dt;
        want = 0;
      }
      const brake = horse ? 1.1 : v.kind.rig === "tram" ? 1.3 : 2.4;
      if (v.stops.length) {
        const to = v.stops[0] - v.s;
        if (to < 0.3) {
          v.stops.shift();
          if (to > -2 && v.v < 1.5) v.rest = STOP;
        } else want = Math.min(want, Math.max(0.25, Math.sqrt(2 * brake * 0.7 * to)));
      }
      const look = Math.min(26, (v.v * v.v) / (2 * brake) + v.v * 1.2 + 3),
        gap = this.clear(v, look);
      if (gap < look)
        want = Math.min(want, gap < 0.9 ? 0 : Math.sqrt(2 * brake * 0.7 * (gap - 0.9)));
      v.v += clamp(want - v.v, -(gap < 1 ? 3.5 : brake) * dt, (horse ? 0.5 : 1.3) * dt);
      if (v.v < 0.02) v.v = 0;
      v.held = v.v < 0.05 && v.rest <= 0 ? v.held + dt : 0;
      if (v.held > PATIENCE && v.held % 2 < dt && v.kind.rig !== "tram") this.round(v);
      if (v.v > 0) v.go(v.v * dt);
      v.walk(dt);
      v.report(dt);
      t.drop(v.s - 14);
    }
  }
}
