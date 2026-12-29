import * as THREE from "three";

import type { Ctx, Layer, Sound } from "../../layer";
import { Gear } from "./gear";
import { Kit, LEVEL } from "./kit";
import { FarLand } from "./land";
import { Mirror } from "./mirror";
import { Ships } from "./ships";
import { FarTown } from "./town";
import { Water } from "./water";
import { Wharves } from "./wharves";

/** How far the town asks when a click meets no building, metres. */
const REACH = 400;

/** Everything beyond the houses towards the water and the horizon: the harbour, its wharves and ships, and the hills round it. */
class Harbour implements Layer {
  readonly group = new THREE.Group();
  private size = new THREE.Vector2();
  private lap: Sound = { kind: "sea", at: new THREE.Vector3(), level: 0 };
  private heard = new THREE.Vector3(1e9, 0, 0);

  constructor(
    private ctx: Ctx,
    private kit: Kit,
    private land: FarLand,
    private town: FarTown,
    private water: Water,
    private wharves: Wharves,
    private ships: Ships,
    private gear: Gear,
    private mirror: Mirror,
  ) {
    this.group.add(
      town.mesh,
      land.mesh,
      water.mesh,
      wharves.mesh,
      ships.solid,
      ships.lines,
      ships.steam.mesh,
      gear.mesh,
    );
    ctx.sounds.add(this.lap);
    // People and carts stand on the planks, not on the ground under them.
    const ground = ctx.ground;
    ctx.ground = (x, y) => wharves.floor(x, y) ?? ground(x, y);
    ctx.far = {
      lay: (l) => land.lay(l),
      beyond: (s) => land.beyond(s),
      outside: (on) => land.outside(on),
      covers: (x, y, year) => town.covers(x, y, year),
      outlines: (year) => town.outlines(year),
      plain: (on) => town.plain(on),
    };
  }

  setYear(year: number) {
    this.land.setYear(year);
    this.town.setYear(year);
    this.water.u.uIce.value = year < 1915 ? 0.8 : year < 1950 ? 0.5 : 0.22;
    const changed = [this.wharves.setYear(year), this.ships.setYear(year), this.gear.setYear(year)];
    if (changed.includes(true)) this.ctx.shadows();
  }
  setWinter(on: boolean) {
    const changed = [this.ships.setWinter(on), this.gear.setWinter(on)];
    if (changed.includes(true)) this.ctx.shadows();
  }

  tick(dt: number, t: number) {
    const { camera, renderer } = this.ctx.engine;
    renderer.getDrawingBufferSize(this.size);
    this.kit.pixel.value = 2 / (camera.projectionMatrix.elements[5] * this.size.y);
    this.wharves.detail(camera.position);
    this.ships.tick(dt, t, camera.position);
    if (this.gear.setSky()) this.ctx.shadows();
    this.gear.detail(camera.position);
    if (camera.position.distanceToSquared(this.heard) > 4) {
      this.heard.copy(camera.position);
      const [x, y, d] = this.wharves.edge(camera.position.x, -camera.position.z);
      this.lap.at.set(x, LEVEL, -y);
      this.lap.level = d < 95 ? 0.7 : 0;
    }
    this.mirror.draw();
  }
  /** Ships in the stream and steeples on the skyline are farther off than the town asks about; where nothing stands before them they answer from just within its reach. When it asks farther than that, there is a house at that distance. */
  pick(origin: THREE.Vector3, dir: THREE.Vector3, far: number) {
    const near = this.gear.pick(origin, dir, far),
      thing = this.ships.pick(origin, dir, near?.distance ?? far) ?? near;
    if (thing || far < REACH || this.lands(origin, dir)) return thing;
    const most = far > REACH ? far : 4000,
      ship = this.ships.pick(origin, dir, most),
      beyond = ship ?? this.town.pick(origin, dir, most);
    return beyond && { ...beyond, distance: far - 0.01 };
  }
  /** Whether a ray meets the ground or the wharves first. */
  private lands(o: THREE.Vector3, d: THREE.Vector3) {
    const ground = this.ctx.lie ?? this.ctx.ground;
    for (let t = 4; t < 340; t += 4)
      if (o.y + d.y * t < ground(o.x + d.x * t, -o.z - d.z * t)) return true;
    return false;
  }
  /** Walkers go round the goods and stay out of the water. */
  clear(x: number, y: number, r: number): [number, number] {
    const [a, b] = this.gear.clear(x, y, r);
    if (this.dry(a, b)) return [a, b];
    for (let far = 0.15; far < 60; far *= 1.35)
      for (let k = 0; k < 24; k++) {
        const t = (k * Math.PI) / 12,
          u = a + Math.cos(t) * far,
          v = b + Math.sin(t) * far;
        if (this.dry(u, v)) return [u, v];
      }
    return [a, b];
  }
  private dry(x: number, y: number) {
    return this.wharves.floor(x, y) !== null || this.ctx.heights.at(x, y) > 1.2;
  }
}

export default async function harbour(ctx: Ctx): Promise<Layer> {
  const kit = await Kit.load(),
    [land, town, wharves] = await Promise.all([
      FarLand.load(kit.under),
      FarTown.load(ctx.world),
      Wharves.load(ctx, kit),
    ]);
  const mirror = new Mirror(ctx.engine, kit.under),
    ships = await Ships.load(ctx, kit, wharves);
  return new Harbour(
    ctx,
    kit,
    land,
    town,
    new Water(ctx.sets["water-normal"], mirror, ships),
    wharves,
    ships,
    new Gear(ctx, kit, wharves),
    mirror,
  );
}
