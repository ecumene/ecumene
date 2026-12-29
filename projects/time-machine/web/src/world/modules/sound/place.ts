import * as THREE from "three";

import type { Footway, Surface } from "../../../data/types";
import { G } from "../../../engine/globals";
import { get } from "../../../store";
import type { Ctx } from "../../layer";

export type Under = "stone" | "asphalt" | "plank" | "gravel" | "dirt" | "mud" | "snow";
const ROAD: Record<Surface, Under> = {
  mud: "dirt",
  gravel: "gravel",
  macadam: "gravel",
  cobble: "stone",
  sett: "stone",
  concrete: "stone",
  asphalt: "asphalt",
  plank: "plank",
};
const WALK: Record<Footway, Under> = {
  none: "dirt",
  earth: "dirt",
  plank: "plank",
  flag: "stone",
  concrete: "stone",
  asphalt: "asphalt",
  gravel: "gravel",
};
const RAYS = 12,
  FAR = 28,
  PACE = 2;
const since = <T extends [number, ...unknown[]]>(list: T[], year: number) =>
  list.findLast(([y]) => y <= year) ?? list[0];

/** What is round the viewer: walls, water, and the ground under foot or wheel. */
export class Place {
  /** 0 in the open, about 0.7 in a street, 1 in a narrow lane: how much the houses throw back. */
  closed = 0.5;
  /** Nearest water: where, and metres away. */
  readonly shore = { x: 0, y: 0, d: 1e6 };
  readonly ear = new THREE.Vector3();
  /** Metres above the ground. */
  above = 1.6;
  /** 0 dry to 1 raining. */
  get wet() {
    return G.uWet.value;
  }
  private turn = new THREE.Quaternion();
  private rel = new THREE.Vector3();
  private rays = new Float32Array(RAYS).fill(FAR / 2);
  private ray = 0;
  private edge: [number, number][] = [];
  private era = -1;

  constructor(private ctx: Ctx) {}

  tick() {
    const { camera } = this.ctx.engine,
      i = (this.ray = (this.ray + 1) % RAYS),
      a = (i / RAYS) * 2 * Math.PI,
      { year } = get();
    this.ear.copy(camera.position);
    this.turn.copy(camera.quaternion).invert();
    const x = this.ear.x,
      y = -this.ear.z;
    this.above = this.ear.y - this.ctx.ground(x, y);
    let d = PACE;
    if (this.above < 9)
      while (d < FAR && !this.ctx.taken(x + Math.cos(a) * d, y + Math.sin(a) * d, year)) d += PACE;
    else d = FAR;
    this.rays[i] = d;
    this.closed = Math.min(1, (1.45 * this.rays.reduce((s, r) => s + 1 - r / FAR, 0)) / RAYS);
    if (i % 6 === 0) this.coast(x, y, year);
  }

  /** The edge of the water, from the height grid: the harbour was filled in twice during the 1960s. */
  private coast(x: number, y: number, year: number) {
    const { grid, node } = this.ctx.heights,
      era = grid.eras?.findLastIndex(([y]) => y <= year) ?? 0;
    if (era !== this.era) {
      this.era = era;
      this.edge = [];
      for (let j = 1; j < grid.ny - 1; j += 2)
        for (let i = 1; i < grid.nx - 1; i++)
          if (
            node(i, j) < -2 &&
            (node(i - 1, j) > -2 ||
              node(i + 1, j) > -2 ||
              node(i, j + 1) > -2 ||
              node(i, j - 1) > -2)
          )
            this.edge.push([grid.x0 + i * grid.step, grid.y0 + j * grid.step]);
    }
    let best = 1e6;
    for (const [a, b] of this.edge) {
      const d = Math.hypot(a - x, b - y);
      if (d < best) {
        best = d;
        this.shore.x = a;
        this.shore.y = b;
      }
    }
    this.shore.d = best;
  }
  /** A point along the water's edge within reach, for things that creak there. */
  quay(reach: number): [number, number] | null {
    const near = this.edge.filter(([a, b]) => Math.hypot(a - this.ear.x, b + this.ear.z) < reach);
    return near[Math.floor(Math.random() * near.length)] ?? null;
  }

  /** On the wharves, which lie level at the height of the plans or, where the harbour is built, above the ground they cover. */
  private wharf(x: number, y: number) {
    const { ground, heights } = this.ctx,
      h = ground(x, y);
    return (
      Math.abs(h - heights.at(x, y)) > 0.01 || Math.abs(h - (heights.grid.deck ?? 1.55)) < 0.15
    );
  }
  /** What a foot treads on, or with `road` a wheel. */
  under(x: number, y: number, road = false): Under {
    const { year, winter } = get();
    if (winter) return "snow";
    const [n, d] = this.ctx.street(x, y),
      s = n ? this.ctx.world.streets[n - 1] : undefined;
    let on: Under;
    if (s) {
      const [, foot, wide] = since(s.footway, year),
        walk = !road && foot !== "none" && d > -0.1 && d < wide;
      on = walk ? WALK[foot] : ROAD[since(s.surface, year)[1]];
    } else
      on = this.wharf(x, y) ? (year < 1964 ? "plank" : "stone") : year < 1966 ? "dirt" : "asphalt";
    return on === "dirt" && this.wet > 0.6 ? "mud" : on;
  }

  /** Metres of house on the straight line from a point to the viewer. What is high up is heard over the roofs, and out of the building it stands in through its door. */
  walls(p: THREE.Vector3) {
    const { year } = get(),
      ax = this.ear.x,
      ay = -this.ear.z,
      dx = p.x - ax,
      dy = -p.z - ay,
      L = Math.hypot(dx, dy),
      n = Math.min(120, Math.ceil(L / 1.4));
    if (this.above > 6 || p.y - this.ctx.ground(p.x, -p.z) > 6) return 0;
    const house = (i: number) => this.ctx.taken(ax + (dx * i) / n, ay + (dy * i) / n, year);
    let i = n,
      m = 0;
    if (house(i)) {
      m = 1.5;
      while (i > 0 && house(i)) i--;
    }
    for (; i > 0; i--) if (house(i)) m += L / n;
    return m;
  }

  /** How something at a point is heard: level against four metres off, the tone air and walls leave it, its share of echo, and its direction in the viewer's head. */
  hear(p: THREE.Vector3, walls: number) {
    const v = this.rel.copy(p).sub(this.ear),
      d = v.length(),
      snow = G.uSnow.value,
      k = walls / (walls + 3);
    v.applyQuaternion(this.turn).divideScalar(Math.hypot(d, 1.2));
    let level = (4 / Math.max(d, 2.2)) * 10 ** ((-(0.012 + 0.04 * snow) * d) / 20),
      tone = (14000 * (1 - 0.45 * snow)) / (1 + d / 90);
    if (walls > 0) {
      level *= 10 ** (-(4 + 9 * k) / 20);
      tone = Math.min(tone, 3200 - 1900 * k);
    }
    return {
      level,
      tone,
      wet: this.closed * (1 - 0.7 * snow) * Math.min(1.4, 0.3 + d / 28),
      x: v.x,
      y: v.y,
      z: v.z,
      d,
    };
  }
}
