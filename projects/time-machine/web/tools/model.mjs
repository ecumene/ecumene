#!/usr/bin/env node
/** Stand models in the street and take their picture: node tools/model.mjs OUT.jpg models/people/a.glb,models/people/b.glb [--clip walk] [--time 0.4] [--near 3] [--fov 40] [--weather fair] [--gap 0.9] [--turn 25] */
import { writeFile } from "node:fs/promises";

import { chromium } from "playwright-core";
const args = process.argv.slice(2),
  opt = (k, d) => {
    const i = args.indexOf(`--${k}`);
    return i < 0 ? d : args.splice(i, 2)[1];
  };
const o = {
  clip: opt("clip", ""),
  time: +opt("time", 0.4),
  near: +opt("near", 3),
  fov: +opt("fov", 40),
  weather: opt("weather", "fair"),
  gap: +opt("gap", 0.9),
  turn: +opt("turn", 25),
  eye: +opt("eye", 1.35),
  url: opt("url", "http://localhost:5190"),
};
const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  }),
  p = await b.newPage({ viewport: { width: 1500, height: 1000 } });
p.on("pageerror", (e) => console.log(e.stack));
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 300));
});
await p.goto(`${o.url}/?still&mods=none&year=1914`);
await p.waitForFunction(() => window.tm);
await p.evaluate(() => window.tm.ready);
const r = await p.evaluate(
  async ([files, o]) => {
    const { THREE, engine, town } = window.tm,
      { GLTFLoader } = await import("/node_modules/three/examples/jsm/loaders/GLTFLoader.js"),
      { MeshoptDecoder } =
        await import("/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js");
    const at = [33, -24],
      face = 200,
      info = [],
      L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
      rad = Math.PI / 180;
    window.tm.set({ weather: o.weather });
    for (const [i, f] of files.entries()) {
      const g = await L.loadAsync(f),
        m = g.scene,
        off = (i - (files.length - 1) / 2) * o.gap,
        x = at[0] + Math.cos(face * rad) * off,
        y = at[1] - Math.sin(face * rad) * off;
      m.position.set(x, town.land.floor(x, y), -y);
      m.rotation.y = -(face - 180 + 180 + o.turn) * rad + Math.PI;
      let tris = 0;
      m.traverse((q) => {
        if (q.isMesh) {
          q.castShadow = q.receiveShadow = true;
          q.layers.enable(2);
          q.frustumCulled = false;
          tris += (q.geometry.index?.count ?? q.geometry.attributes.position.count) / 3;
        }
      });
      engine.scene.add(m);
      const c = g.animations.find((a) => a.name === o.clip) ?? g.animations[0];
      if (c) {
        const mix = new THREE.AnimationMixer(m);
        mix.clipAction(c).play();
        mix.setTime(o.time);
      }
      const box = new THREE.Box3().setFromObject(m);
      info.push({
        f,
        tris,
        clips: g.animations.map((a) => `${a.name} ${a.duration.toFixed(2)}s`),
        size: box
          .getSize(new THREE.Vector3())
          .toArray()
          .map((v) => +v.toFixed(2)),
      });
    }
    const b = face * rad;
    await window.tm.shot(
      {
        x: at[0] + Math.sin(b) * o.near,
        y: at[1] + Math.cos(b) * o.near,
        bearing: face + 180,
        eye: o.eye,
        pitch: -4,
        fov: o.fov,
      },
      4,
    );
    return { png: document.getElementById("scene").toDataURL("image/jpeg", 0.93), info };
  },
  [args[1].split(","), o],
);
await writeFile(args[0], Buffer.from(r.png.split(",")[1], "base64"));
console.log(JSON.stringify(r.info, null, 1));
await b.close();
