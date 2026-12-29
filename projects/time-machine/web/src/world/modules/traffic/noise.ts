import * as THREE from "three";

import type { Sound } from "../../layer";
import type { Vehicle } from "./drive";

/** Farther off than this a vehicle is not heard. */
const REACH = 70;

/** What each vehicle under way sounds like: hooves at the horse, wheels or runners at the axle, a motor, a streetcar and the bell it rings as it sets off. */
export class Noises {
  private heard = new Map<Vehicle, Sound[]>();
  constructor(private readonly sounds: Set<Sound>) {}

  private make(v: Vehicle): Sound[] {
    const at = () => new THREE.Vector3(),
      { rig } = v.kind;
    if (rig === "tram")
      return [
        { kind: "tram", at: at(), level: 0 },
        { kind: "bell", at: at(), level: 0 },
      ];
    if (rig === "motor")
      return [{ kind: "motor", at: at(), level: 0, rate: v.kind.half > 1 ? 0.75 : 1 }];
    return [
      { kind: rig === "sled" ? "runners" : "wheels", at: at(), level: 0 },
      ...(v.beast ? [{ kind: "hooves" as const, at: at(), level: 0 }] : []),
    ];
  }
  /** Keep up with everything within earshot. */
  update(moving: readonly Vehicle[], stride: (v: Vehicle) => number) {
    for (const v of moving) {
      const near = v.far < REACH && v.here > 0.3;
      let list = this.heard.get(v);
      if (!near) {
        if (list) this.drop(v);
        continue;
      }
      if (!list) {
        list = this.make(v);
        this.heard.set(v, list);
        for (const s of list) this.sounds.add(s);
      }
      const e = v.base.elements,
        fast = Math.min(1, v.v / v.kind.speed);
      for (const s of list) {
        s.at.set(e[12], e[13] + 0.4, e[14]);
        if (s.kind === "hooves") {
          const b = v.beast!.at.elements;
          s.at.set(b[12], b[13], b[14]);
          s.rate = stride(v);
          s.level = v.v > 0.05 ? 0.55 + 0.3 * (v.dress.laden ?? 0.3) : 0;
        } else if (s.kind === "bell") s.level = v.rest > 0 && v.rest < 1.4 ? 0.7 : 0;
        else if (s.kind === "motor") s.level = 0.35 + 0.4 * fast;
        else if (s.kind === "tram") s.level = 0.25 + 0.6 * fast;
        else s.level = v.v > 0.05 ? 0.35 + 0.35 * (v.dress.laden ?? 0.3) : 0;
      }
    }
    for (const v of this.heard.keys()) if (!moving.includes(v)) this.drop(v);
  }
  private drop(v: Vehicle) {
    for (const s of this.heard.get(v)!) this.sounds.delete(s);
    this.heard.delete(v);
  }
}
