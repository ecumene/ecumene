import * as THREE from "three";

import { asked, keepAddress, visit } from "./address";
import { TODAY } from "./data/known";
import { Engine } from "./engine/engine";
import { useLight } from "./engine/files";
import { G } from "./engine/globals";
import { pending } from "./engine/materials";
import { startLevel } from "./engine/quality";
import type { View } from "./engine/viewer";
import { get, set } from "./store";
import { HOME, Town } from "./world/town";

export type { View } from "./engine/viewer";

export interface App {
  town: Town;
  engine: Engine;
  ready: Promise<void>;
  stop: () => void;
}

export function start(canvas: HTMLCanvasElement): App {
  const q = new URLSearchParams(location.search),
    still = q.has("still");
  const { level, chosen } = startLevel(),
    engine = new Engine(canvas, still && !q.has("q") ? "high" : level, still),
    town = new Town(engine);
  engine.free = !chosen;
  engine.onQuality.push(() => town.sun?.size(engine.shadowSize));
  const look = (v: View) => {
    const c = engine.camera,
      z = v.z ?? town.ground.at(v.x, v.y) + (v.eye ?? 1.62),
      b = THREE.MathUtils.degToRad(v.bearing),
      p = THREE.MathUtils.degToRad(v.pitch ?? 0);
    c.position.set(v.x, z, -v.y);
    c.rotation.set(p, -b, THREE.MathUtils.degToRad(v.roll ?? 0), "YXZ");
    if (v.fov) {
      c.fov = v.fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  };
  const resize = () => engine.resize(window.innerWidth, window.innerHeight, still ? 1 : undefined);
  window.addEventListener("resize", resize);
  const { year, house, address } = asked();
  if (year) set({ year });
  let forget = () => {};
  const ready = (async () => {
    if (level === "low") await useLight();
    await town.load();
    resize();
    await Promise.all(pending);
    look({ x: 0, y: 0, bearing: 0 });
    void town.viewer.go(HOME, "walk", 0);
    const b = house && visit(town.world, house, get().year);
    if (b) {
      if (still) {
        set({ selected: b.id });
        town.face(b);
      } else town.hover(b, true, true);
    }
    // Without today's map there is no such place. Then the visit begins where every visit does, and the page says why. A link from an earlier year goes back to that year, with the card open.
    else if (address) {
      const city = await town.today.open().catch((e) => {
          console.warn("No map of today", e);
          return null;
        }),
        place = city?.from(address);
      if (place) {
        await town.show(place, true, true);
        if (year && year < TODAY && get().blank) set({ year });
      } else
        set({
          notice: city
            ? `Today’s map has no “${address.slice(0, 80)}” in St. John’s or Mount Pearl.`
            : `Today’s map could not be loaded, so “${address.slice(0, 80)}” cannot be shown. Load the page again to try once more.`,
        });
    }
    if (!still) {
      engine.start();
      forget = keepAddress(town.world, () => town.today.city);
    }
  })();
  // Used by tools/shot.mjs to take pictures from exact places.
  Object.assign(window, {
    tm: {
      ready,
      engine,
      town,
      set,
      look,
      THREE,
      G,
      shot: async (v: View, frames = 3, ticks = 22) => {
        await ready;
        await town.air?.set(get().weather, get().winter);
        await Promise.all(pending);
        look(v);
        for (let i = 0; i < ticks; i++) for (const f of engine.tick) f(0.05, 0);
        for (let i = 0; i < frames; i++) engine.render(0.016);
      },
    },
  });
  return {
    town,
    engine,
    ready,
    stop: () => {
      forget();
      window.removeEventListener("resize", resize);
      town.viewer?.dispose();
      engine.dispose();
    },
  };
}
