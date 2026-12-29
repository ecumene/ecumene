import type * as THREE from "three";

import type { Basis, Cite, World, XY } from "../data/types";
import type { Engine } from "../engine/engine";
import type { TextureSet } from "../engine/materials";
import type { Built } from "./buildings/house";
import type { Heights } from "./ground/heights";
import type { FarLand } from "./modules/harbour/land";
import type { Paths } from "./paths";

/** What every part of the scene is given. Positions x, y are metres east and north; in three.js a point is (x, height, -y). */
export interface Ctx {
  engine: Engine;
  world: World;
  /** Height of the ground, and of the ground or footway a foot would stand on this year. */
  ground: (x: number, y: number) => number;
  floor: (x: number, y: number) => number;
  /** Height of the ground outside the detailed square as well, once today's map is there. */
  lie?: (x: number, y: number) => number;
  heights: Heights;
  /** Street number (its place in world.streets, from 1; 0 for none) and metres in from the street line. */
  street: (x: number, y: number) => [number, number];
  /** Walking and driving lines for the year now shown. Ask again after each setYear. */
  paths: () => Paths;
  /** Doors, chimney tops and sign boards of the buildings standing now. */
  built: () => Built[];
  /** True when a building standing in that year covers the point. */
  taken: (x: number, y: number, year: number) => boolean;
  /** PBR texture sets by name, from public/textures/manifest.json. */
  sets: Record<string, TextureSet>;
  /** People, animals and vehicles in the street, and the viewer. Each layer keeps its own up to date every frame, so all go round one another. */
  movers: Movers;
  /** Things that can be heard. Layers add and remove them and keep `at` current; the sound module plays the nearest. */
  sounds: Set<Sound>;
  /** Call after changing anything on the STATIC shadow layer, to have its shadows drawn again. */
  shadows: () => void;
  /** The land and the houses outside the detailed square, once the harbour is there. */
  far?: Far;
}

export interface Far extends Pick<FarLand, "lay" | "beyond" | "outside"> {
  /** The landmark that stands at a point in a year. */
  covers: (x: number, y: number, year: number) => Great | null;
  /** Outlines of the landmarks that stand in a year. */
  outlines: (year: number) => XY[][];
  /** Show the plain houses that stand in for the rest of the town, or leave them out. */
  plain: (on: boolean) => void;
}

/** A disc on the ground: where it is, how wide, and how fast it goes, in metres and metres a second. */
export interface Mover {
  kind: "person" | "animal" | "vehicle" | "viewer";
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
}
export class Movers {
  readonly all = new Set<Mover>();
  add(kind: Mover["kind"], r: number): Mover {
    const m = { kind, x: 1e6, y: 1e6, r, vx: 0, vy: 0 };
    this.all.add(m);
    return m;
  }
  remove(m: Mover) {
    this.all.delete(m);
  }
  /** Everything whose edge is within `reach` metres of a point. */
  near(x: number, y: number, reach: number, not?: Mover) {
    const out: Mover[] = [];
    for (const m of this.all)
      if (m !== not && Math.hypot(m.x - x, m.y - y) < reach + m.r) out.push(m);
    return out;
  }
}

export type Noise =
  | "hooves"
  | "wheels"
  | "runners"
  | "tram"
  | "motor"
  | "voices"
  | "gulls"
  | "sea"
  | "dog"
  | "hammer"
  | "bell"
  | "steam"
  | "music";
/** `level` 0 to 1; `rate` is steps or strokes a second where that makes sense; `at` is a point in the scene. */
export interface Sound {
  kind: Noise;
  at: THREE.Vector3;
  level: number;
  rate?: number;
}

/** One part of the scene: ground, street furniture, people, traffic. It owns its group and shows the right things for the year. */
export interface Layer {
  readonly group: THREE.Group;
  setYear(year: number): void;
  tick?(dt: number, t: number): void;
  setWinter?(on: boolean): void;
  /** What a click along this ray meets first within `far` metres: a person, a cart, a ship. */
  pick?(origin: THREE.Vector3, dir: THREE.Vector3, far: number): About | null;
  /** Push a walker of radius r out of whatever this layer puts in the way. */
  clear?(x: number, y: number, r: number): [number, number];
}

/** What the viewer is told on clicking something that is not a building. Figures in the street stand for people of the time and are never named. */
export interface About {
  title: string;
  text: string;
  cites?: Cite[];
  basis: Basis;
  /** In place of the usual words for the basis. */ how?: string;
  /** Metres along the ray. */ distance: number;
}
/** A landmark, with the first year it stood and the first it no longer did. */
export interface Great extends About {
  span: [number, number];
}
