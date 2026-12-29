import * as THREE from "three";

import { get } from "../../../store";
import type { Ctx } from "../../layer";
import { useWind, windAt } from "../air/wind";
import { Chain, gain, Knob, Loop, type Desk } from "./desk";
import type { Place } from "./place";

const some = (a: number, b: number) => a + Math.random() * (b - a),
  clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** Telephones came to St. John's in 1885 and electric light the same year; before that the street had no wires to hum. */
const WIRES = 1885;

/** One voice of the wind: a band of the noise. */
interface Band {
  level: Knob;
  pitch: Knob;
}
/** The same recording twice, begun in different places, one for each ear: wide, and without a seam that both ears hear at once. */
class Wide {
  private pair: Loop[];
  constructor(desk: Desk, name: string, wide = 0.8) {
    this.pair = [-wide, wide].map((x) => {
      const p = desk.ac.createStereoPanner();
      p.pan.value = x;
      p.connect(desk.out);
      return new Loop(desk, name, p);
    });
  }
  set(db: number, tau: number) {
    this.pair.forEach((l, i) => l.set(db - 3, i ? 1.013 : 0.99, tau));
  }
}

/** What is in the air everywhere: wind, rain, the harbour, and the town at a distance. */
export class Airs {
  private body: Band;
  private rush: Band;
  private howl: Band[];
  private wires: Band[];
  private hum: GainNode;
  private road: Wide;
  private roof: Wide;
  private gutter: Loop;
  private town: Wide;
  private cars: Wide;
  private water: Chain;
  private lap: Loop;
  private slap: Loop;
  private spot = new THREE.Vector3();
  private due = 0;
  private creak = 0;
  private tap = 0;

  constructor(
    private desk: Desk,
    private place: Place,
    ctx: Ctx,
  ) {
    const { ac } = desk,
      wash = desk.wash(),
      side = (x: number) => {
        const p = ac.createStereoPanner();
        p.pan.value = x;
        p.connect(desk.out);
        return p;
      };
    const band = (type: BiquadFilterType, f: number, q: number, to: AudioNode = desk.out): Band => {
      const b = ac.createBiquadFilter(),
        g = ac.createGain();
      b.type = type;
      b.Q.value = q;
      wash.connect(b).connect(g).connect(to);
      return { level: new Knob(ac, g.gain, 0), pitch: new Knob(ac, b.frequency, f) };
    };
    useWind(ctx.engine);
    this.hum = ac.createGain();
    this.hum.connect(side(0.3));
    this.body = band("lowpass", 260, -3);
    this.rush = band("bandpass", 700, 0.6);
    this.howl = [band("bandpass", 380, 16, side(-0.6)), band("bandpass", 560, 20, side(0.7))];
    this.wires = [1, 2.02, 3.01].map((k) => band("bandpass", 200 * k, 40, this.hum));
    this.road = new Wide(desk, "road");
    this.roof = new Wide(desk, "roof", 0.95);
    this.gutter = new Loop(desk, "gutter", side(-0.35));
    this.town = new Wide(desk, "far");
    this.cars = new Wide(desk, "cars");
    this.water = new Chain(desk, true);
    this.lap = new Loop(desk, "lap", this.water.in);
    this.slap = new Loop(desk, "slap", side(0.2));
  }

  tick() {
    const now = this.desk.now;
    if (now < this.due) return;
    this.due = now + 0.1;
    this.blow();
    this.rain();
    this.harbour(now);
    this.far();
  }

  private blow() {
    const { ear, above, closed } = this.place,
      { year } = get(),
      [wx, wy] = windAt(ear.x, -ear.z, above),
      ground = ear.y - above;
    // Over the harbour front it is sheltered; the hill above New Gower Street takes the wind.
    const v = Math.hypot(wx, wy) * (1 + 0.45 * clamp((ground - 6) / 24)) * (1.2 - 0.35 * closed),
      at = (db: number, from: number) =>
        gain(Math.min(-24, db + 40 * Math.log10(Math.max(v, 0.3) / from)));
    this.body.level.set(at(-41, 3), 0.5);
    this.body.pitch.set(200 + 28 * v, 0.6);
    this.rush.level.set(at(-40, 3.4), 0.35);
    this.rush.pitch.set(360 + 95 * v, 0.4);
    this.howl.forEach((h, i) => {
      h.level.set(v > 2.6 ? at(-42, 5) : 0, 0.6);
      h.pitch.set((250 + 48 * v) * (i ? 1.47 : 1), 0.7);
    });
    // A wire sings at a fifth of the wind's speed over its own thickness, here about five millimetres.
    this.wires.forEach((w, i) => {
      w.level.set(year >= WIRES && v > 2 ? at(-40 - 5 * i, 5) : 0, 0.8);
      w.pitch.set(Math.max(70, 40 * v) * [1, 2.02, 3.01][i], 0.9);
    });
  }

  private rain() {
    const { weather, winter } = get(),
      on = weather === "rain" && !winter,
      { above, closed } = this.place,
      high = 14 * Math.log10(Math.max(1, above / 6)),
      db = (v: number) => (on ? v - high : -Infinity);
    this.road.set(db(-36), 2.5);
    this.roof.set(db(-42 + 8 * closed), 2.5);
    this.gutter.set(db(-46 + 6 * closed), 1, 2.5);
  }

  private harbour(now: number) {
    const { shore } = this.place,
      { year, winter } = get(),
      [wx, wy] = windAt(shore.x, shore.y, 3),
      v = Math.hypot(wx, wy);
    // In winter ice lay on it, the more the longer ago: McCrea came in about 1862 to a harbour "all frozen over" (Lost Amid the Fogs, 1869, p. 72).
    const ice = winter ? (year < 1915 ? -14 : year < 1950 ? -6 : -2) : 0;
    // Water laps along a whole shore, so it fades more slowly than one thing at one place would.
    const h = this.place.hear(this.spot.set(shore.x, 0, -shore.y), 0);
    this.water.set({ ...h, level: h.level * Math.sqrt(clamp(h.d / 4, 1, 12)) }, 0.3);
    this.lap.set(
      shore.d < 130 ? -37 + ice + 5 * Math.log10(Math.max(v, 0.5) / 2) : -Infinity,
      0.94,
      0.8,
    );
    this.slap.set(
      shore.d < 16 && this.place.above < 6 ? -38 + ice - 0.6 * shore.d : -Infinity,
      0.97,
      0.8,
    );
    if (shore.d > 60 || year > 1955) return;
    // Ships' timbers and fenders, and a halyard against a mast when the wind gets up.
    if (now > this.creak) {
      this.creak = now + some(5, 16) / clamp(v / 3, 0.5, 2);
      this.aboard(this.place.quay(50), "creak", some(-37, -31), 1.5, [now]);
    }
    if (now > this.tap) {
      this.tap = now + some(6, 20);
      if (v > 2) {
        let t = now;
        this.aboard(
          this.place.quay(60),
          "chisel",
          -44,
          11,
          Array.from({ length: Math.floor(some(3, 8)) }, () => (t += some(0.35, 0.9))),
        );
      }
    }
  }
  private aboard(p: [number, number] | null, name: string, db: number, up: number, when: number[]) {
    if (!p) return;
    const c = new Chain(this.desk, false),
      h = this.place.hear(this.spot.set(p[0], up, -p[1]), 0);
    c.set(h, 0.001);
    let end = 0;
    for (const t of when)
      end = Math.max(
        end,
        this.desk.hit(c.in, this.desk.bank.shot(name), db, t + 0.05, some(0.92, 1.06)),
      );
    c.close(end);
  }

  /** Carts, voices and doors from the rest of the town, too far off to tell apart ("the hum of human traffic and daily existence", McCrea, p. 73), and later the traffic that took their place. */
  private far() {
    const { year, weather, winter } = get(),
      still =
        (weather === "evening" ? -5 : weather === "morning" ? -3 : 0) +
        (winter ? -4 : 0) +
        (weather === "fog" ? -3 : 0),
      motor = clamp((year - 1922) / 38);
    this.town.set(
      motor < 1 ? -42 + still + 20 * Math.log10(Math.max(0.01, 1 - motor)) : -Infinity,
      2,
    );
    this.cars.set(motor > 0 ? -42 + still + 14 * Math.log10(motor) : -Infinity, 2);
  }
}
