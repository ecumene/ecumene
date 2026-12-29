import * as THREE from "three";

import { G } from "../../../engine/globals";
import { get } from "../../../store";
import type { About, Ctx, Layer } from "../../layer";
import { Birds } from "./birds";
import { Cover } from "./cover";
import { Fall } from "./fall";
import { patchFog, setFog } from "./fog";
import { Icicles } from "./icicles";
import { readLight } from "./light";
import { Puffs } from "./puffs";
import { Ridges } from "./ridges";
import { Smoke } from "./smoke";
import { Underfoot } from "./underfoot";
import { useWind } from "./wind";

type Note = Omit<About, "distance">;
const STREET = { id: "photo-mun-2715" };
const smoke = (year: number): Note =>
  year < 1950
    ? {
        title: "Chimney smoke",
        text: "Houses burned coal and wood to cook and keep warm. R. B. McCrea, who looked down from Signal Hill in the 1860s, wrote of “the smoke-hung city”. Which chimneys smoked at this hour is a guess.",
        cites: [{ id: "mccrea-1869", page: 207 }],
        basis: "likely",
      }
    : {
        title: "Chimney smoke",
        text: "Oil and electricity took the place of coal in these years. In 1948 a plumber at 37 New Gower Street advertised “Oil Burners a Specialty”. How many chimneys still smoked is a guess.",
        cites: [{ id: "dir-1948", page: 33 }],
        basis: "likely",
      };
const snow = (year: number): Note =>
  year < 1950
    ? {
        title: "Shovelled snow",
        text: "A photograph of about 1925 shows this street with the snow thrown up in long banks between footway and road, low at the doors. In 1921 the Council told people on Water Street to pile it at the outer edge of the footway and then cart it to the harbour. How high it lay here is a guess.",
        cites: [STREET, { id: "news-evening-telegram-19210122", page: 4 }],
        basis: "likely",
      }
    : {
        title: "Ploughed snow",
        text: "A colour photograph of the 1970s shows New Gower Street with the snow ploughed into banks, brown at the foot, beside a bare wet road. How high it lay in other winters is a guess.",
        cites: [{ id: "photo-city-02-01-047" }],
        basis: "likely",
      };
const ICE: Note = {
  title: "Icicles",
  text: "A photograph of the 1910s shows them in close rows at eaves and shop cornices in Water Street, and one of about 1925 shows some at a low eave in this street. At which eaves they hung in other winters is a guess.",
  cites: [{ id: "photo-city-01-13-002" }, STREET],
  basis: "likely",
};

/** What fills the air: rain, snow, fog, smoke, dust and birds, and what lies about after snow. */
class Air implements Layer {
  readonly group = new THREE.Group();
  private cover: Cover;
  private fall: Fall;
  private underfoot: Underfoot;
  private smoke: Smoke;
  private ridges: Ridges;
  private icicles: Icicles;
  private puffs: Puffs;
  private birds: Birds;
  constructor(private ctx: Ctx) {
    useWind(ctx.engine);
    patchFog();
    this.cover = new Cover(ctx);
    this.fall = new Fall(ctx, this.cover);
    this.underfoot = new Underfoot(ctx.engine.scene);
    this.smoke = new Smoke(ctx);
    this.ridges = new Ridges(ctx);
    this.icicles = new Icicles(ctx);
    this.puffs = new Puffs(ctx, this.cover);
    this.birds = new Birds(ctx, this.cover);
    this.group.add(
      this.birds.mesh,
      ...this.ridges.meshes,
      this.icicles.mesh,
      this.smoke.mesh,
      this.puffs.mesh,
      this.fall.mesh,
    );
  }

  setYear(year: number) {
    this.underfoot.setYear(year);
    this.cover.reset();
    this.fall.reset();
    this.smoke.reset();
    this.ridges.reset();
    this.icicles.reset();
    this.birds.reset();
  }
  setWinter() {
    this.smoke.stir();
  }

  private weather = "";
  tick(dt: number) {
    const { engine } = this.ctx,
      { still, camera } = engine,
      { weather, winter } = get();
    if (weather !== this.weather) {
      this.weather = weather;
      this.smoke.stir();
    }
    G.uSnow.value += ((winter ? 1 : 0) - G.uSnow.value) * (still ? 1 : 1 - Math.exp(-dt / 0.6));
    readLight(engine);
    setFog(dt, still);
    this.cover.follow(camera.position.x, -camera.position.z, still);
    this.fall.tick(dt, still);
    this.underfoot.tick(dt, still);
    this.smoke.tick(dt, still);
    this.ridges.tick(dt, still);
    this.icicles.tick(dt, still);
    this.puffs.tick();
    this.birds.tick(dt, still);
  }

  pick(origin: THREE.Vector3, dir: THREE.Vector3, far: number): About | null {
    const { year } = get(),
      as = (note: Note, distance: number | null) =>
        distance === null ? null : { ...note, distance };
    const met = [
      this.birds.pick(origin, dir, far),
      as(ICE, this.icicles.hit(origin, dir, far)),
      as(snow(year), this.ridges.hit(origin, dir, far)),
      as(smoke(year), this.smoke.hit(origin, dir, far)),
    ];
    return met.reduce((a, b) => (!a || (b && b.distance < a.distance) ? b : a), null);
  }
}

export default function make(ctx: Ctx): Layer {
  return new Air(ctx);
}
