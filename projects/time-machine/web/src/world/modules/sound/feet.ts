import * as THREE from "three";

import { get } from "../../../store";
import type { Ctx, Mover } from "../../layer";
import { Chain, type Desk } from "./desk";
import type { Place, Under } from "./place";

const some = (a: number, b: number) => a + Math.random() * (b - a);
/** Which recording a tread takes, how loud, and what is left of its brightness as a speed of playing. */
const TREAD: Record<Under, [name: string, db: number, rate: number]> = {
  stone: ["stone", -30, 1],
  asphalt: ["stone", -34, 0.9],
  plank: ["plank", -29, 1],
  gravel: ["gravel", -31, 1],
  dirt: ["dirt", -34, 0.94],
  mud: ["mud", -33, 1],
  snow: ["snow", -35, 1.08],
};
const HARD = new Set<Under>(["stone", "asphalt", "plank"]);
/** Shoes were "studded with nail-heads all around the sole" (Lowell, The New Priest in Conception Bay, 1858, vol. 1 p. 75), which grate on anything hard. When they gave way to leather, and leather to rubber, is a guess. */
const NAILS = 1930,
  RUBBER = 1965;
/** Metres from one foot to the other at so many metres a second: people lengthen their step and quicken it about equally. */
const step = (v: number) => 0.5 + 0.2 * v;

/** The viewer's own footsteps, and those of people close by. */
export class Feet {
  private me: Mover | undefined;
  private gone = 0.55;
  private going = false;
  private side = 1;
  private pans: StereoPannerNode[];
  private others = new Map<Mover, { gone: number; at: number }>();
  private spot = new THREE.Vector3();
  constructor(
    private desk: Desk,
    private place: Place,
    private ctx: Ctx,
  ) {
    this.pans = [-0.12, 0.12].map((x) => {
      const p = desk.ac.createStereoPanner(),
        s = desk.ac.createGain();
      p.pan.value = x;
      s.gain.value = 0.16;
      p.connect(desk.feet);
      p.connect(s).connect(desk.street);
      return p;
    });
  }

  tick(dt: number) {
    this.me ??= [...this.ctx.movers.all].find((m) => m.kind === "viewer");
    const m = this.me;
    if (!m) return;
    const v = Math.hypot(m.vx, m.vy);
    // On stopping, the other foot is brought up beside the first; on setting off, the first step comes soon.
    if (v < 0.25) {
      if (this.going && this.gone > 0.4) this.tread(m.x, m.y, -7);
      this.going = false;
      this.gone = 0.55;
    } else {
      this.going = true;
      if ((this.gone += (v * dt) / step(v)) >= 1) {
        this.gone %= 1;
        this.tread(m.x, m.y, v > 3.6 ? 4 : 0);
      }
    }
    this.passers(dt, m);
  }

  private tread(x: number, y: number, by: number) {
    this.fall(this.pans[(this.side ^= 1)], x, y, by, 1);
  }
  /** One foot coming down at a place, heard through `to`. Returns when it will be over. */
  private fall(to: AudioNode, x: number, y: number, by: number, pitch: number) {
    const { year } = get(),
      { bank } = this.desk,
      under = this.place.under(x, y),
      [name, db, rate] = TREAD[under],
      hard = HARD.has(under),
      soft = hard && year >= RUBBER ? 4 : 0,
      end = this.desk.hit(
        to,
        bank.shot(name),
        db - soft + by + some(-1.8, 1),
        0,
        rate * pitch * (soft ? 0.92 : 1) * some(0.95, 1.05),
      );
    if (hard && year < NAILS)
      this.desk.hit(to, bank.shot("gravel"), -43 + by + some(-4, 1), 0, pitch * some(1.15, 1.35));
    if (this.place.wet > 0.4 && under !== "mud" && under !== "snow")
      this.desk.hit(
        to,
        bank.shot("wet"),
        -48 + 12 * this.place.wet + by + some(-3, 1),
        0,
        some(0.95, 1.1),
      );
    return end;
  }

  /** Steps of the few people passing within some eight metres. */
  private passers(dt: number, me: Mover) {
    let n = 0;
    const seen = new Set<Mover>();
    for (const m of this.ctx.movers.all) {
      if (m.kind !== "person") continue;
      const d = Math.hypot(m.x - me.x, m.y - me.y),
        v = Math.hypot(m.vx, m.vy);
      if (d > 9 || v < 0.35 || v > 6 || ++n > 5) continue;
      seen.add(m);
      const o =
        this.others.get(m) ??
        this.others.set(m, { gone: Math.random(), at: Math.random() }).get(m)!;
      if ((o.gone += (v * dt) / step(v)) < 1) continue;
      o.gone %= 1;
      const c = new Chain(this.desk, false);
      c.set(this.place.hear(this.spot.set(m.x, this.ctx.floor(m.x, m.y), -m.y), 0), 0.001);
      c.close(this.fall(c.in, m.x, m.y, -9, 0.93 + 0.14 * o.at));
    }
    for (const m of this.others.keys()) if (!seen.has(m)) this.others.delete(m);
  }
}
