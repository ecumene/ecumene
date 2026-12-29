import * as THREE from "three";

import { asked, keepAddress, visit } from "./address";
import { Engine } from "./engine/engine";
import { useLight } from "./engine/files";
import { G } from "./engine/globals";
import { pending } from "./engine/materials";
import { startLevel } from "./engine/quality";
import type { View } from "./engine/viewer";
import { get, set } from "./store";
import { Town } from "./world/town";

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
  const { year, house } = asked();
  if (year) set({ year });
  let forget = () => {};
  const ready = (async () => {
    if (level === "low") await useLight();
    await town.load();
    resize();
    await Promise.all(pending);
    look({ x: 0, y: 0, bearing: 0 });
    void town.viewer.go({ x: -8, y: -103, bearing: 29, pitch: 3 }, "walk", 0);
    const b = house && visit(town.world, house, get().year);
    if (b) {
      if (still) {
        set({ selected: b.id });
        town.face(b);
      } else town.hover(b, true, true);
    }
    if (!still) {
      engine.start();
      forget = keepAddress(town.world);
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
