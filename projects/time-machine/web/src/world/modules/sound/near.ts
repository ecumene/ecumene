import * as THREE from "three";

import { get } from "../../../store";
import type { Noise, Sound } from "../../layer";
import { Chain, Loop, type Desk } from "./desk";
import type { Place, Under } from "./place";

/** What other layers may mark but is not picked out here: music, and the water, which `Airs` sounds along the whole shore with its wind and ice. */
type Left = "music" | "sea";
/** Sounds this module adds itself also say which tool, and may be children, what is kept in the yards, birds on the roofs, a horse in its stable, or a motor boat. */
export type Kind =
  | Exclude<Noise, Left>
  | "boat"
  | "child"
  | "stable"
  | "hens"
  | "goat"
  | "robin"
  | "sparrow"
  | "pigeon";
export interface Heard extends Omit<Sound, "kind"> {
  kind: Kind | Left;
  tool?: string;
}

const some = (a: number, b: number) => a + Math.random() * (b - a);
const louder = (level: number) => 20 * Math.log10(Math.max(level, 1e-3));

/** One thing being heard. It follows its sound about, and what it plays it plays a little ahead of time. */
abstract class Voice {
  readonly chain: Chain;
  walls = 0;
  protected speed = 0;
  protected d = 0;
  protected bend = 1;
  protected next = 0;
  private at = new THREE.Vector3();
  private last: number;
  private from = 0;
  protected swing = 0;
  protected way = NaN;
  constructor(
    protected desk: Desk,
    protected place: Place,
    public sound: Heard,
    sharp: boolean,
  ) {
    this.chain = new Chain(desk, sharp);
    this.at.copy(sound.at);
    this.last = desk.now - 0.05;
    this.walls = place.walls(sound.at);
  }

  update() {
    const now = this.desk.now,
      dt = now - this.last;
    if (dt < 0.045) return;
    this.last = now;
    const p = this.sound.at,
      dx = p.x - this.at.x,
      dz = p.z - this.at.z,
      v = Math.hypot(dx, dz) / dt,
      k = 1 - Math.exp(-dt / 0.3),
      first = !this.d;
    if (v < 30) {
      this.speed += (v - this.speed) * k;
      if (v > 0.4) {
        const a = Math.atan2(dz, dx),
          turn = Math.atan2(Math.sin(a - this.way), Math.cos(a - this.way));
        if (turn === turn) this.swing += (Math.abs(turn) / dt - this.swing) * k;
        this.way = a;
      }
    }
    this.at.copy(p);
    const h = this.place.hear(p, this.walls);
    this.d = h.d;
    this.chain.set(h, first ? 0.03 : 0.06);
    // What comes nearer sounds a shade higher. Jumps, as when the viewer is carried elsewhere, do not count.
    const rate = first ? 0 : (h.d - this.from) / dt;
    this.from = h.d;
    this.bend += (1 - (Math.abs(rate) < 30 ? rate : 0) / 343 - this.bend) * k;
    this.live(now);
  }
  protected abstract live(now: number): void;
  protected get level() {
    return louder(this.sound.level);
  }
  protected get under(): Under {
    return this.place.under(this.sound.at.x, -this.sound.at.z, true);
  }
  protected loops: Loop[] = [];
  protected loop(name: string) {
    const l = new Loop(this.desk, name, this.chain.in);
    this.loops.push(l);
    return l;
  }
  protected hit(name: string, db: number, when = 0, rate = 1) {
    return this.desk.hit(this.chain.in, this.desk.bank.shot(name), db, when, rate);
  }
  close() {
    this.chain.close();
  }
  stop() {
    for (const l of this.loops) l.end();
  }
}

/** How much a road rings under iron: stone wholly, earth hardly. */
const RING: Record<Under, number> = {
  stone: 1,
  asphalt: 0.85,
  plank: 0.7,
  gravel: 0.5,
  dirt: 0.12,
  mud: 0.02,
  snow: 0,
};
/** Metres to a stride of the ponies one sees, walking and trotting, and the speed at which they begin to trot. */
const WALK = 1.36,
  TROT = 2.2,
  TROTS = 2.1;

class Hooves extends Voice {
  private beat = 0;
  private snort = this.desk.now + some(6, 60);
  protected live(now: number) {
    const v = this.speed,
      trot = v > TROTS,
      { rate } = this.sound;
    if (now > this.snort) {
      this.snort = now + some(20, 80);
      this.hit("snort", -31 + this.level + some(-4, 0), now);
    }
    if (v < 0.25) {
      this.next = 0;
      return;
    }
    // A walking horse puts down four feet one after another, a trotting one two and two.
    const falls = rate && rate > 2 ? rate : (rate ?? v / (trot ? TROT : WALK)) * (trot ? 2 : 4),
      under = this.under,
      ring = RING[under];
    if (this.next < now) this.next = now + 0.02;
    for (
      ;
      this.next < now + 0.15;
      this.next +=
        (1 / falls) * (trot ? 1 : [1.06, 0.94, 1.08, 0.92][this.beat % 4]) * some(0.97, 1.03),
        this.beat++
    ) {
      const strike = (when: number, by: number) => {
        if (ring > 0.05)
          this.hit("hard", -26 + this.level + louder(Math.sqrt(ring)) + by, when, some(0.96, 1.04));
        if (ring < 0.95)
          this.hit(
            "soft",
            -29 + this.level + louder(Math.sqrt(1 - ring)) + by - (under === "snow" ? 7 : 0),
            when,
            some(0.94, 1.02),
          );
      };
      strike(this.next, some(-2.5, 0));
      if (trot) strike(this.next + some(0.01, 0.028), some(-5, -2));
    }
  }
}

class Wheels extends Voice {
  private iron = this.loop("iron");
  private earth = this.loop("earth");
  protected live() {
    const v = this.speed,
      ring = RING[this.under],
      db = v > 0.15 ? -28 + this.level + 18 * Math.log10(Math.min(v, 5) / 1.6) : -Infinity,
      rate = (0.8 + 0.12 * Math.min(v, 5)) * this.bend;
    this.iron.set(ring > 0.05 ? db + 10 * Math.log10(ring) : -Infinity, rate, 0.2);
    this.earth.set(ring < 0.95 ? db - 7 + 10 * Math.log10(1 - ring) : -Infinity, rate, 0.2);
  }
}

/** Sleigh runners, and the bells on the harness, which were worn so that people on foot would hear the sleigh coming. */
class Runners extends Voice {
  private snow = this.loop("runner");
  protected live(now: number) {
    const v = this.speed;
    this.snow.set(
      v > 0.15 ? -37 + this.level + 16 * Math.log10(Math.min(v, 6) / 2) : -Infinity,
      0.85 + 0.07 * v,
      0.2,
    );
    if (v < 0.4 || !get().winter) {
      this.next = 0;
      return;
    }
    if (this.next < now) this.next = now + 0.02;
    for (; this.next < now + 0.15; this.next += some(0.92, 1.08) / (1.3 + 0.28 * Math.min(v, 5)))
      this.hit("shake", -20 + this.level + some(-3, 0), this.next, some(0.97, 1.03));
  }
}

class Tram extends Voice {
  private hum = this.loop("hum");
  private roll = this.loop("roll");
  private stood = false;
  private squealed = 0;
  protected live(now: number) {
    const v = this.speed,
      go = Math.min(1, v / 7);
    this.hum.set(-36 + this.level + 6 * go, (0.72 + 0.6 * go) * this.bend, 0.25);
    this.roll.set(
      v > 0.2 ? -30 + this.level + 14 * Math.log10(0.15 + go) : -Infinity,
      (0.8 + 0.3 * go) * this.bend,
      0.25,
    );
    // Two strokes of the gong on starting, and now and then on the way.
    const start = this.stood && v > 0.4;
    if (v < 0.15) this.stood = true;
    else if (start) this.stood = false;
    if (!this.next) this.next = now + some(4, 14);
    if (start || (now > this.next && v > 1.5)) {
      const end = this.hit("gong", -25 + this.level, now + 0.05);
      if (start) this.hit("gong", -26 + this.level, now + 0.42);
      if (end) this.next = now + some(18, 45);
    }
    if (
      v > 0.8 &&
      this.swing > 0.09 &&
      now > this.squealed &&
      this.hit("squeal", -33 + this.level, now, some(0.92, 1.06))
    )
      this.squealed = now + some(1.6, 3.2);
  }
}

/** Engines by the first year their like was common. The recordings are of a Model T, a Model A and a Hillman Minx of the time, and of a later car. */
const ENGINES: [number, name: string, db: number, idle: number, horn: string][] = [
  [1903, "t", -29, 0.95, "horn20"],
  [1928, "a", -30, 0.72, "horn40"],
  [1946, "minx", -32, 0.7, "horn40"],
  [1968, "late", -36, 0.62, "horn80"],
];
class Motor extends Voice {
  private kind = ENGINES.findLast(([y]) => y <= get().year) ?? ENGINES[0];
  private engine = this.loop(this.kind[1]);
  private tyre = this.loop("tyre");
  private spray = this.loop("road");
  protected live(now: number) {
    // The engine climbs through each gear and drops back at the next.
    const v = this.speed,
      gear = v < 3 ? v / 3 : v < 7 ? 0.45 + (v - 3) / 7.3 : 0.5 + Math.min(0.5, (v - 7) / 16),
      db = this.kind[2] + this.level,
      paved = RING[this.under] > 0.8;
    this.engine.set(db + 5 * gear, (this.kind[3] + 0.5 * gear) * this.bend, 0.18);
    this.tyre.set(
      v > 0.8 ? -33 + this.level + 17 * Math.log10(v / 6) + (paved ? 0 : 3) : -Infinity,
      this.bend,
      0.2,
    );
    this.spray.set(
      paved && v > 1 && this.place.wet > 0.6
        ? -31 + this.level + 20 * Math.log10(v / 7)
        : -Infinity,
      1.15,
      0.2,
    );
    // It hoots at the viewer standing in its road.
    const dx = this.place.ear.x - this.sound.at.x,
      dz = this.place.ear.z - this.sound.at.z,
      c = Math.cos(this.way),
      s = Math.sin(this.way),
      ahead = dx * c + dz * s;
    if (
      v > 1.2 &&
      ahead > 1.5 &&
      ahead < 3 + 2 * v &&
      Math.abs(dx * s - dz * c) < 1.1 &&
      now > Math.max(this.next, Motor.hooted)
    ) {
      this.next = now + 20;
      if (this.hit(this.kind[4], -19 + this.level, now, some(0.96, 1.04))) Motor.hooted = now + 9;
    }
  }
  private static hooted = 0;
}

/** People talking: two or three voices by turns. What they say has been taken to pieces and cannot be understood. */
class Talk extends Voice {
  private who = ["woman1", "woman2", "man1", "man2"].sort(() => Math.random() - 0.5).slice(0, 2);
  private turn = 0;
  private pitch = this.who.map(() => some(0.94, 1.07));
  protected live(now: number) {
    if (now < this.next - 0.1) return;
    const i = this.turn,
      end = this.hit(this.who[i], -30 + this.level + some(-3, 1), now + 0.05, this.pitch[i]);
    if (!end) {
      this.next = now + 0.5;
      return;
    }
    if (Math.random() < 0.62) this.turn = 1 - i;
    this.next = end + (Math.random() < 0.18 ? some(1.5, 5) : some(-0.05, 0.7));
  }
}

/** Calls of gulls, children and beasts: so many at a time with `rest` seconds between them, then a longer `gap`. */
const CALLS: {
  [kind in Kind]?: {
    names: string[];
    db: number;
    burst: number;
    rest?: [number, number];
    gap: [number, number];
  };
} = {
  gulls: { names: ["gull", "gull", "gull", "long"], db: -17, burst: 1, gap: [3, 13] },
  dog: { names: ["bark"], db: -14, burst: 4, gap: [9, 45] },
  child: { names: ["child"], db: -24, burst: 1, gap: [0.6, 5] },
  stable: { names: ["snort", "snort", "snort", "whinny"], db: -30, burst: 1, gap: [15, 70] },
  hens: { names: ["hen"], db: -31, burst: 2, gap: [1, 9] },
  goat: { names: ["goat"], db: -27, burst: 2, gap: [12, 70] },
  robin: { names: ["robin"], db: -19, burst: 9, rest: [0.4, 2.6], gap: [8, 40] },
  sparrow: { names: ["sparrow"], db: -27, burst: 5, rest: [0.2, 1.5], gap: [3, 25] },
  pigeon: { names: ["coo"], db: -34, burst: 3, rest: [0.5, 1.3], gap: [10, 60] },
};
class Calls extends Voice {
  private of = CALLS[this.sound.kind as Kind]!;
  private left = 0;
  private pitch = some(0.92, 1.08);
  private was = this.sound.level;
  protected live(now: number) {
    const { of } = this,
      { level, rate } = this.sound;
    if (!this.next) this.next = now + some(0, of.gap[0]);
    // One seen to throw back its head and call is heard at once.
    if (level > this.was + 0.2) this.next = now;
    this.was = level;
    if (now < this.next - 0.1) return;
    const end = this.hit(
      of.names[Math.floor(Math.random() * of.names.length)],
      of.db + this.level + some(-4, 0),
      this.next,
      this.pitch * some(0.98, 1.02),
    );
    if (!end) {
      this.next = now + 1;
      return;
    }
    if (!this.left) this.left = 1 + Math.floor(Math.random() * of.burst);
    this.next =
      end +
      (--this.left
        ? some(...(of.rest ?? [0.02, 0.5]))
        : rate
          ? some(0.5, 1.5) / rate
          : some(...of.gap));
  }
}

/** Work with a hammer comes in bouts: so many strokes, then the piece is turned or put back in the fire. */
const TOOLS: Record<
  string,
  { db: number; rate: number; bout: [number, number]; rest: [number, number] }
> = {
  anvil: { db: -9, rate: 1.55, bout: [5, 16], rest: [4, 22] },
  cask: { db: -13, rate: 2.1, bout: [6, 24], rest: [2, 12] },
  chisel: { db: -18, rate: 2.5, bout: [8, 40], rest: [2, 9] },
};
class Strokes extends Voice {
  private name = this.sound.tool ?? "chisel";
  private of = TOOLS[this.name];
  private left = 0;
  protected live(now: number) {
    const { of } = this;
    if (!this.next) {
      this.next = now + some(0, 4);
      this.left = Math.floor(some(...of.bout));
    }
    if (this.next < now) this.next = now + 0.02;
    for (; this.next < now + 0.15;) {
      this.hit(
        this.name,
        of.db + this.level + (this.left % 3 ? some(-3, 0) : some(-7, -4)),
        this.next,
        some(0.98, 1.02),
      );
      this.next += some(0.94, 1.06) / (this.sound.rate ?? of.rate);
      if (--this.left <= 0) {
        this.next += some(...of.rest);
        this.left = Math.floor(some(...of.bout));
      }
    }
  }
}

/** A bell on something that moves is on a harness in winter and on a tram otherwise; one that keeps still is a ship's. */
class Bell extends Voice {
  protected live(now: number) {
    const sleigh = get().winter && this.speed > 0.3,
      rate = this.sound.rate ?? (sleigh ? 2 : 0.05);
    if (this.next < now) this.next = this.next ? now + 0.02 : now + some(0, 1 / rate);
    for (; this.next < now + 0.15; this.next += some(0.93, 1.07) / rate) {
      if (sleigh) this.hit("shake", -20 + this.level + some(-3, 0), this.next, some(0.97, 1.03));
      else this.hit(this.speed > 0.3 ? "gong" : "ship", -27 + this.level, this.next);
    }
  }
}

/** Engines on the water, loud in themselves and always far off: the puffing of a tug, and the single cylinder of a motor boat. Strokes a second are those recorded, then those usual. */
const AFLOAT: { [kind in Kind]?: { loop: string; db: number; strokes: [number, number] } } = {
  steam: { loop: "steam", db: -8, strokes: [4.4, 4.4] },
  boat: { loop: "putt", db: -5, strokes: [4.9, 6.2] },
};
class Afloat extends Voice {
  private of = AFLOAT[this.sound.kind as Kind]!;
  private run = this.loop(this.of.loop);
  protected live() {
    const [as, usual] = this.of.strokes;
    this.run.set(this.of.db + this.level, (this.sound.rate ?? usual) / as);
  }
}

/** How many of a kind are played at once, and from how far. */
const KINDS: Record<
  Kind,
  { most: number; reach: number; make: new (d: Desk, p: Place, s: Heard, sharp: boolean) => Voice }
> = {
  hooves: { most: 5, reach: 110, make: Hooves },
  wheels: { most: 4, reach: 120, make: Wheels },
  runners: { most: 3, reach: 110, make: Runners },
  tram: { most: 2, reach: 170, make: Tram },
  motor: { most: 5, reach: 150, make: Motor },
  voices: { most: 4, reach: 40, make: Talk },
  child: { most: 2, reach: 90, make: Calls },
  gulls: { most: 3, reach: 220, make: Calls },
  dog: { most: 2, reach: 160, make: Calls },
  stable: { most: 2, reach: 30, make: Calls },
  hens: { most: 3, reach: 35, make: Calls },
  goat: { most: 1, reach: 90, make: Calls },
  robin: { most: 2, reach: 140, make: Calls },
  sparrow: { most: 2, reach: 50, make: Calls },
  pigeon: { most: 1, reach: 35, make: Calls },
  hammer: { most: 3, reach: 120, make: Strokes },
  bell: { most: 3, reach: 100, make: Bell },
  steam: { most: 2, reach: 420, make: Afloat },
  boat: { most: 1, reach: 520, make: Afloat },
};

/** What makes a noise only by moving. Wagons and cars left at the kerb are passed over, and a horse that stands gives way to those that walk. */
const MOVING = new Set<Kind>(["hooves", "wheels", "runners", "tram", "motor"]),
  STANDS = 5;

/** Chooses the nearest few of each kind out of all that can be heard, and lets them come and go without a click. */
export class Near {
  private voices: Voice[] = [];
  private going: Voice[] = [];
  private turn = 0;
  private due = 0;
  private track = new WeakMap<Heard, { x: number; z: number; moved: number }>();
  constructor(
    private desk: Desk,
    private place: Place,
  ) {}

  /** `sounds` are asked for only when it is time to choose again. */
  tick(sounds: () => Iterable<Heard>) {
    const now = this.desk.now;
    if (now >= this.due) {
      this.due = now + 0.25;
      this.choose(sounds());
    }
    // One ray a frame, and each voice about twenty times a second.
    const v = this.voices[(this.turn = (this.turn + 1) % Math.max(1, this.voices.length))];
    if (v) v.walls = this.place.walls(v.sound.at);
    for (const v of this.voices) v.update();
    this.going = this.going.filter((v) => {
      if (now < v.chain.until) return true;
      v.stop();
      return false;
    });
  }

  /** Seconds since something last moved, looked at four times a second. */
  private still(s: Heard) {
    const { now } = this.desk,
      { x, z } = s.at;
    let t = this.track.get(s);
    if (!t) this.track.set(s, (t = { x, z, moved: -Infinity }));
    const d = Math.hypot(x - t.x, z - t.z);
    if (d > 0.08 && d < 12) t.moved = now;
    t.x = x;
    t.z = z;
    return now - t.moved;
  }

  private choose(sounds: Iterable<Heard>) {
    const by = new Map<Kind, { s: Heard; far: number }[]>(),
      { ear } = this.place,
      held = new Map(this.voices.map((v) => [v.sound, v]));
    for (const s of sounds) {
      if (s.kind === "music" || s.kind === "sea" || s.level <= 0) continue;
      const d = s.at.distanceTo(ear),
        still = MOVING.has(s.kind) ? this.still(s) : 0;
      if (d > KINDS[s.kind].reach || (still === Infinity && s.kind !== "hooves")) continue;
      // One already playing counts as a little nearer, or two at the same distance would keep changing places.
      (by.get(s.kind) ?? by.set(s.kind, []).get(s.kind)!).push({
        s,
        far: (d / s.level) * (held.has(s) ? 0.8 : 1) * (still > STANDS ? 3 : 1),
      });
    }
    const keep = new Set<Voice>(),
      fresh: Heard[] = [];
    for (const [kind, list] of by)
      for (const { s } of list.sort((a, b) => a.far - b.far).slice(0, KINDS[kind].most)) {
        const v = held.get(s);
        if (v) keep.add(v);
        else fresh.push(s);
      }
    // Some layers make their sounds anew each time; the voice goes on with whatever now stands in the same place. What passes close by is always placed as ears place it, the rest only while they are few: it costs more.
    for (const s of fresh) {
      const v = this.voices.find(
        (v) => !keep.has(v) && v.sound.kind === s.kind && v.sound.at.distanceTo(s.at) < 2,
      );
      if (v) {
        v.sound = s;
        keep.add(v);
      } else {
        const kind = s.kind as Kind,
          n = new KINDS[kind].make(
            this.desk,
            this.place,
            s,
            MOVING.has(kind) || kind === "voices" || this.voices.length < 8,
          );
        this.voices.push(n);
        keep.add(n);
      }
    }
    this.voices = this.voices.filter((v) => {
      if (keep.has(v)) return true;
      v.close();
      this.going.push(v);
      return false;
    });
  }
  /** Lets go of everything, as when another year's engines are wanted. */
  clear(kind: Kind) {
    for (const v of this.voices)
      if (v.sound.kind === kind) {
        v.close();
        this.going.push(v);
      }
    this.voices = this.voices.filter((v) => v.sound.kind !== kind);
  }
}
