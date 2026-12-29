import * as THREE from "three";

import { G } from "../../../engine/globals";
import { get, watch } from "../../../store";
import type { Ctx, Layer } from "../../layer";
import { Airs } from "./air";
import { Bank } from "./bank";
import { Desk } from "./desk";
import { Feet } from "./feet";
import { Hours } from "./hours";
import { Near, type Heard } from "./near";
import { Place } from "./place";
import { Works } from "./works";

/** Everything that exists only once the viewer has asked for sound. */
interface Playing {
  ac: AudioContext;
  bank: Bank;
  desk: Desk;
  place: Place;
  near: Near;
  airs: Airs;
  feet: Feet;
  hours: Hours;
  works: Works;
}
const VOLUME = 1.5;

/** The sound of the street. Silent, and costing nothing, until the viewer turns it on; what is heard follows the year, the season, the weather and the place. */
class Street implements Layer {
  readonly group = new THREE.Group();
  private p: Playing | null = null;
  private engines = 0;
  private others = new Set<string>();

  constructor(readonly ctx: Ctx) {
    // This runs inside the click on the sound button, which is when browsers allow sound to begin.
    watch(
      (s) => s.sound,
      (on) => (on ? this.on() : this.off()),
    );
    document.addEventListener("visibilitychange", () => {
      if (!get().sound || !this.p) return;
      if (document.hidden) void this.p.ac.suspend();
      else void this.p.ac.resume();
    });
  }

  private open(): Playing {
    // Nothing here has to be on the instant, and a longer buffer rides over a slow frame.
    const ac = new AudioContext({ latencyHint: "balanced" }),
      bank = new Bank(ac),
      desk = new Desk(ac, bank),
      place = new Place(this.ctx);
    return {
      ac,
      bank,
      desk,
      place,
      near: new Near(desk, place),
      airs: new Airs(desk, place, this.ctx),
      feet: new Feet(desk, place, this.ctx),
      hours: new Hours(desk, place),
      works: new Works(this.ctx),
    };
  }
  private on() {
    const { ac, desk } = (this.p ??= this.open()),
      wake = () => {
        if (get().sound) void ac.resume();
        for (const e of ["pointerdown", "keydown"]) removeEventListener(e, wake);
      };
    void ac.resume();
    if (ac.state !== "running")
      for (const e of ["pointerdown", "keydown"]) addEventListener(e, wake);
    desk.volume(VOLUME, 0.5);
  }
  private off() {
    const p = this.p;
    if (!p) return;
    p.desk.volume(0, 0.12);
    setTimeout(() => {
      if (!get().sound) void p.ac.suspend();
    }, 700);
  }

  setYear(year: number) {
    const kind = [1928, 1946, 1968].filter((y) => year >= y).length;
    if (kind !== this.engines) {
      this.engines = kind;
      this.p?.near.clear("motor");
    }
  }

  tick(dt: number, t: number) {
    const p = this.p;
    if (!p || !get().sound) return;
    const { sounds } = this.ctx,
      { others } = this;
    p.bank.tick(dt);
    p.place.tick();
    p.feet.tick(dt);
    p.hours.tick(dt);
    p.near.tick(() => {
      others.clear();
      for (const s of sounds) others.add(s.kind);
      return (function* (): Generator<Heard> {
        yield* sounds;
        yield* p.works.now(others, t);
      })();
    });
    p.airs.tick();
    p.desk.dull((get().weather === "fog" ? 7500 : 16000) * (1 - 0.6 * G.uSnow.value));
    p.desk.tick();
  }
}

export default (ctx: Ctx): Layer => new Street(ctx);
