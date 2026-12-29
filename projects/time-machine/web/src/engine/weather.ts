import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

import type { Engine } from "./engine";
import { place } from "./files";
import { G } from "./globals";
import { mean } from "./sky";
import { sunAt, type Sun } from "./sun";
import { halves, sendPicture } from "./upload";

export type Weather = "fair" | "morning" | "evening" | "overcast" | "rain" | "fog";
/** `day` and `hour` (by the sun) turn the picture so its sun stands where the sun stood over St. John's. `bright` is exposure before the eye adapts, 1 for a middle grey. `fog` is how much a metre of air hides. */
interface Kind {
  label: string;
  file: string;
  day: number;
  hour: number;
  bright: number;
  fog: number;
  wet: number;
}
export const KINDS: Record<Weather, Kind> = {
  fair: {
    label: "Fair afternoon",
    file: "broken-cloud",
    day: 172,
    hour: 14.9,
    bright: 1.25,
    fog: 0.0005,
    wet: 0,
  },
  morning: {
    label: "Clear morning",
    file: "clear-morning",
    day: 120,
    hour: 7.1,
    bright: 1.15,
    fog: 0.0008,
    wet: 0.1,
  },
  evening: {
    label: "Evening",
    file: "low-sun",
    day: 172,
    hour: 18.9,
    bright: 0.8,
    fog: 0.0009,
    wet: 0,
  },
  overcast: {
    label: "Overcast",
    file: "overcast-bright",
    day: 172,
    hour: 13,
    bright: 1.15,
    fog: 0.0012,
    wet: 0.12,
  },
  rain: {
    label: "Rain",
    file: "overcast-fog",
    day: 172,
    hour: 13,
    bright: 0.85,
    fog: 0.004,
    wet: 1,
  },
  fog: {
    label: "Fog",
    file: "overcast-fog",
    day: 172,
    hour: 13,
    bright: 1.05,
    fog: 0.02,
    wet: 0.45,
  },
};
/** In winter the sun stays low, so fair days use the low-sun picture. */
const WINTER: Partial<Record<Weather, Partial<Kind>>> = {
  fair: { file: "clear-morning", day: 38, hour: 14.3, bright: 1.0 },
  morning: { file: "low-sun", day: 38, hour: 7.9, bright: 0.95 },
  evening: { day: 38, hour: 16.1 },
};

interface Picture {
  file: string;
  sun: { dir: number[]; elevation_deg: number; bearing_deg: number; irradiance: number[] } | null;
  sky_irradiance: number[];
}
interface Loaded {
  picture: Picture;
  background: THREE.DataTexture;
  environment: THREE.WebGLRenderTarget;
  horizon: THREE.Color;
}

const RAD = Math.PI / 180,
  SKY = "sky/";

/** Photographed skies: background, soft light, reflections, sun, haze and exposure, all from one measured picture so they agree. */
export class Air {
  private pictures: Record<string, Picture> = {};
  private loaded = new Map<string, Promise<Loaded>>();
  private want = "";
  /** How much a metre of air hides in this weather, and the share of that let through now: from far off, a house someone goes round would be lost in the fog. */
  haze = 0;
  thin = 1;
  constructor(
    private engine: Engine,
    private sun: Sun,
  ) {}
  async open() {
    this.pictures = await fetch(`${SKY}manifest.json`).then((r) => r.json());
    return this;
  }

  private load(name: string) {
    let p = this.loaded.get(name);
    if (!p)
      this.loaded.set(
        name,
        (p = (async () => {
          const picture = this.pictures[name],
            raw = await new HDRLoader()
              .setDataType(THREE.FloatType)
              .loadAsync(place(SKY + picture.file)),
            { width: w, height: h } = raw.image as { width: number; height: number },
            px = raw.image.data as Float32Array,
            soft = px.slice();
          // The sun is a lamp of its own here, so take it out of the picture that gives the soft light, or it would count twice.
          const s = picture.sun?.dir,
            horizon = [0, 0, 0];
          let n = 0;
          for (let j = 0; j < h; j++) {
            const up = (0.5 - (j + 0.5) / h) * Math.PI,
              c = Math.cos(up),
              y = Math.sin(up);
            for (let i = 0; i < w; i++) {
              const k = (j * w + i) * 4,
                a = ((i + 0.5) / w - 0.5) * 2 * Math.PI;
              if (s) {
                const d = c * Math.cos(a) * s[0] + y * s[1] + c * Math.sin(a) * s[2];
                if (d > 0.9986) {
                  const top = 12;
                  for (let q = 0; q < 3; q++) soft[k + q] = Math.min(soft[k + q], top);
                }
              }
              if (up > 0.5 * RAD && up < 5 * RAD) {
                for (let q = 0; q < 3; q++) horizon[q] += Math.min(soft[k + q], 8);
                n++;
              }
              // The picture's own blue is deeper than a North Atlantic sky; pale it a little.
              const grey = 0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2];
              for (let q = 0; q < 3; q++)
                px[k + q] = Math.min(400, grey + (px[k + q] - grey) * 0.78);
            }
          }
          const lamp = new THREE.DataTexture(
            halves(soft),
            w,
            h,
            THREE.RGBAFormat,
            THREE.HalfFloatType,
          );
          raw.image.data = halves(px);
          raw.type = THREE.HalfFloatType;
          raw.userData.mean = mean(px, w, h);
          sendPicture(raw);
          for (const t of [raw, lamp]) {
            t.mapping = THREE.EquirectangularReflectionMapping;
            t.minFilter = t.magFilter = THREE.LinearFilter;
            t.flipY = raw.flipY;
            t.needsUpdate = true;
          }
          const pmrem = new THREE.PMREMGenerator(this.engine.renderer),
            environment = pmrem.fromEquirectangular(lamp);
          pmrem.dispose();
          lamp.dispose();
          return {
            picture,
            background: raw,
            environment,
            horizon: new THREE.Color(...(horizon.map((v) => v / n) as [number, number, number])),
          };
        })()),
      );
    return p;
  }

  /** Change the weather. Resolves when it is in place. */
  async set(weather: Weather, winter: boolean) {
    const k: Kind = { ...KINDS[weather], ...(winter ? WINTER[weather] : {}) },
      key = weather + winter;
    this.want = key;
    const { picture, background, environment, horizon } = await this.load(k.file);
    if (this.want !== key) return;
    const { scene } = this.engine,
      at = sunAt(k.day, k.hour),
      bearing = Math.atan2(at.x, -at.z) / RAD,
      turn = ((picture.sun?.bearing_deg ?? 0) - bearing) * RAD,
      el = (picture.sun?.elevation_deg ?? 50) * RAD,
      dir = new THREE.Vector3(
        Math.sin(bearing * RAD) * Math.cos(el),
        Math.sin(el),
        -Math.cos(bearing * RAD) * Math.cos(el),
      );
    scene.background = background;
    scene.environment = environment.texture;
    scene.backgroundRotation.set(0, turn, 0);
    scene.environmentRotation.set(0, turn, 0);
    const beam = new THREE.Color(
        ...((picture.sun?.irradiance ?? [0, 0, 0]) as [number, number, number]),
      ),
      sky = new THREE.Color(...(picture.sky_irradiance as [number, number, number])),
      top = Math.max(beam.r, beam.g, beam.b, 1e-6);
    this.sun.set(dir, beam.clone().multiplyScalar(1 / top), picture.sun ? top : 0);
    const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b,
      all = lum(sky) + lum(beam) * Math.sin(el);
    // The eye is already used to the new light, or it would flash or go dark until the meter catches up.
    const was = this.engine.exposure;
    this.engine.exposure = (k.bright * Math.PI) / all;
    this.engine.film.exposure *= this.engine.exposure / was;
    // Light that has bounced off the street and the houses opposite.
    G.uBounce.value
      .copy(sky)
      .multiplyScalar(0.6)
      .add(beam.clone().multiplyScalar(Math.sin(el) * 0.55))
      .multiply(new THREE.Color(0.36, 0.32, 0.265))
      .multiplyScalar(1 / Math.PI);
    G.uWet.value = winter ? k.wet * 0.3 : k.wet;
    G.uNight.value =
      weather === "evening" ? 0.55 : weather === "fog" || weather === "rain" ? 0.12 : 0;
    this.haze = k.fog;
    scene.fog = new THREE.FogExp2(horizon, k.fog * this.thin);
    // A sky takes tens of megabytes, so the others go.
    for (const [file, sky] of this.loaded)
      if (file !== k.file) {
        this.loaded.delete(file);
        void sky.then(
          (s) => {
            s.background.dispose();
            s.environment.dispose();
          },
          () => {},
        );
      }
  }
}
