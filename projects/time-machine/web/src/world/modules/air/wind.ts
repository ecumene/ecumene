import * as THREE from "three";

import type { Engine } from "../../../engine/engine";
import type { Weather } from "../../../engine/weather";
import { get } from "../../../store";

/**
 * One wind for all that moves in it: rain, snow, smoke, washing, sails, birds. It blows the same way over the whole town, comes in gusts that
 * travel with it, and is weaker in the street than over the roofs. Call useWind(ctx.engine) once, then read `wind`, ask windAt(), or give a
 * shader WIND and WIND_GLSL, which answer the same.
 *
 * Environment Canada has it from the west in winter and west-south-west in summer. Fog rolls in over the South Side Hills, as R. B. McCrea saw it
 * in the 1860s (Lost Amid the Fogs, 1869, p. 199). That rain comes from the south-east and snow from the north-east is a guess from how weather
 * passes over this coast.
 */
const FROM: Record<
  Weather,
  {
    summer: [from: number, speed: number, gust: number];
    winter: [from: number, speed: number, gust: number];
  }
> = {
  fair: { summer: [247, 4.2, 0.4], winter: [270, 3.6, 0.4] },
  morning: { summer: [260, 1.5, 0.3], winter: [285, 1.2, 0.25] },
  evening: { summer: [240, 2.4, 0.3], winter: [275, 2, 0.3] },
  overcast: { summer: [205, 4, 0.4], winter: [55, 2.8, 0.35] },
  rain: { summer: [135, 7, 0.45], winter: [45, 7.5, 0.5] },
  fog: { summer: [165, 2.2, 0.3], winter: [150, 2, 0.3] },
};

/** `x`, `y`: metres a second east and north over the roofs, without gusts. `gust`: how far gusts go above and below that, 0 to 1. `t`: seconds on the wind's own clock, which also runs in still pictures. */
export const wind = { x: 4, y: 1.5, speed: 4.3, gust: 0.4, t: 500 };
/** The same for shaders: uWind is x and z of the wind in the scene, its speed and gustiness; uWindRun how far the air has travelled in x and z, and the clock. */
export const WIND = {
  uWind: { value: new THREE.Vector4() },
  uWindRun: { value: new THREE.Vector3() },
};

const STREET = 0.45,
  ROOFS = 14;
/** -1 to 1: lulls and gusts at a place, in patches some tens of metres across that drift with the air. */
const gustAt = (x: number, z: number) => {
  const { x: rx, y: rz, z: t } = WIND.uWindRun.value,
    a = x - rx,
    b = z - rz;
  return (
    0.5 * Math.sin(0.042 * a + 0.028 * b + 1.9 * Math.sin(0.019 * b - 0.013 * a + 0.11 * t)) +
    0.3 * Math.sin(0.11 * b - 0.07 * a + 1.3) +
    0.2 * Math.sin(0.26 * a + 0.21 * b + 0.8 * t)
  );
};
/** Wind at a place (metres east and north) and a height above the ground, in metres a second east and north. */
export function windAt(x: number, y: number, above: number): [number, number] {
  const g = gustAt(x, -y),
    h = Math.min(1, Math.max(0, above / ROOFS)),
    k = (STREET + (1 - STREET) * h * h * (3 - 2 * h)) * (1 + wind.gust * g),
    a = 0.6 * wind.gust * Math.sin(1.7 * g + 0.23 * wind.t),
    c = Math.cos(a),
    s = Math.sin(a);
  return [(wind.x * c - wind.y * s) * k, (wind.x * s + wind.y * c) * k];
}
export const WIND_GLSL = /* glsl */ `
uniform vec4 uWind; uniform vec3 uWindRun;
float gustAt( vec2 p ) { p -= uWindRun.xy; float t = uWindRun.z; return 0.5 * sin( 0.042 * p.x + 0.028 * p.y + 1.9 * sin( 0.019 * p.y - 0.013 * p.x + 0.11 * t ) ) + 0.3 * sin( 0.11 * p.y - 0.07 * p.x + 1.3 ) + 0.2 * sin( 0.26 * p.x + 0.21 * p.y + 0.8 * t ); }
// Wind in x and z of the scene at a place, so many metres above the ground.
vec2 windAt( vec2 p, float above ) { float g = gustAt( p ), a = - 0.6 * uWind.w * sin( 1.7 * g + 0.23 * uWindRun.z ); return mat2( cos( a ), sin( a ), - sin( a ), cos( a ) ) * uWind.xy * ( 1.0 + uWind.w * g ) * mix( ${STREET}, 1.0, smoothstep( 0.0, ${ROOFS}.0, above ) ); }
`;

let running = false;
/** Start the wind. Safe to call from every module that needs it. */
export function useWind(engine: Engine) {
  if (running) return;
  running = true;
  const blow = (dt: number) => {
    const { weather, winter } = get(),
      [from, speed, gust] = FROM[weather][winter ? "winter" : "summer"],
      a = (from * Math.PI) / 180,
      k = dt && !engine.still ? 1 - Math.exp(-dt / 1.6) : 1,
      run = WIND.uWindRun.value;
    wind.x += (-Math.sin(a) * speed - wind.x) * k;
    wind.y += (-Math.cos(a) * speed - wind.y) * k;
    wind.gust += (gust - wind.gust) * k;
    wind.speed = Math.hypot(wind.x, wind.y);
    wind.t += dt;
    run.set(run.x + wind.x * dt, run.y - wind.y * dt, wind.t);
    WIND.uWind.value.set(wind.x, -wind.y, wind.speed, wind.gust);
  };
  blow(0);
  engine.tick.push(blow);
}
