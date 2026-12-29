import * as THREE from "three";

import { G } from "../../../engine/globals";
import { STATE } from "../../../engine/materials";
import type { Weather } from "../../../engine/weather";
import { get } from "../../../store";
import { rng } from "../../buildings/mesher";
import type { Ctx } from "../../layer";
import { LIGHT, LIGHT_GLSL, VEIL } from "./light";
import { WIND, WIND_GLSL, wind, windAt } from "./wind";

/** Soft puffs in the plume of one chimney, and chimneys at most. */
const PUFFS = 11,
  MOST = 900;

const VERT = /* glsl */ `
#include <common>
${LIGHT_GLSL}${WIND_GLSL}
attribute vec4 aFrom; attribute vec3 aOwn;
uniform float uVeil, uSnow; uniform sampler2D uState;
varying vec2 vAt; flat varying vec4 vInk, vPuff; flat varying vec3 vRun;
// Where the smoke that left the pot \`age\` seconds ago is now. It keeps the wind it met on leaving, so bends and puffs travel with it.
vec3 path( float age ) {
	vec2 w = windAt( aFrom.xz + uWind.xy * age, 11.0 ); float speed = max( length( w ), 0.5 ), carried = age - 0.7 * ( 1.0 - exp( - age / 0.7 ) );
	float left = ( uWindRun.z - age ) * 0.9 + aOwn.x * 60.0; vec2 roll = vec2( sin( left * 1.9 ) + 0.6 * sin( left * 4.3 ), cos( left * 1.4 ) + 0.6 * sin( left * 3.7 + 1.0 ) );
	return aFrom.xyz + vec3( w.x * carried, 0.7 * ( 1.0 - exp( - age * 1.5 ) ) + aOwn.y * 1.5 * pow( age, 0.6667 ) / pow( speed, 0.3333 ), w.y * carried ) + vec3( roll.x, 0.7 * roll.y, roll.y ) * 0.075 * pow( age, 0.8 );
}
float aged( float i ) { float u = clamp( i / ${PUFFS}.0, 0.0, 1.0 ); return 15.0 * u * u * ( 0.5 + 0.5 * min( aFrom.w, 1.0 ) ); }
float along( float age ) { return ( uWindRun.z - age ) * max( uWind.z, 1.4 ) * 0.55 + aOwn.x * 97.0; }
void main() {
	// The plume is a chain of puffs. Each reaches from the middle of the one before to the middle of the next, and is never shorter than it is wide, so a plume that comes straight at the eye is a round cloud.
	vec3 when = vec3( aged( position.z - 1.0 ), aged( position.z ), aged( position.z + 1.0 ) ); float age = when.y, wide = 0.13 + 0.2 * pow( age, 0.92 ) * ( 0.8 + 0.4 * aOwn.x );
	vec3 p = path( age ), back = path( when.x ) - p, on = path( when.z ) - p, eye = p - cameraPosition; float far = length( eye ); eye /= far; wide = max( wide, uPixel * far * 1.2 );
	vec3 way = on - back, lie = way - eye * dot( way, eye ); lie = normalize( lie + vec3( 0.0, 1e-4, 0.0 ) );
	vec2 reach = max( vec2( length( back - eye * dot( back, eye ) ), length( on - eye * dot( on, eye ) ) ), wide );
	// The same smoke is thicker to the eye where it is seen drawn together.
	float thick = aFrom.w * exp( - age / 7.5 ) / ( 1.0 + 1.35 * age ) * ( 1.0 - pow2( position.z / ${PUFFS}.0 ) ) * exp( - uVeil * uVeil * far * far ) * min( 2.5, ( length( back ) + length( on ) ) / ( reach.x + reach.y ) );
	// It goes when its house is seen through.
	thick *= clamp( 1.0 + texelFetch( uState, ivec2( 0, int( aOwn.z + 0.5 ) ), 0 ).g, 0.0, 1.0 );
	vAt = vec2( position.x, position.y > 0.0 ? reach.y : - reach.x ); vPuff = vec4( reach, age, wide ); vRun = vec3( along( when.x ), along( age ), along( when.z ) );
	// Smoke of house coal is dull and brownish, wood smoke bluer and paler. In the cold the water in it shows white.
	vec3 tint = mix( vec3( 0.58, 0.55, 0.515 ), vec3( 0.76, 0.80, 0.85 ), smoothstep( 0.55, 0.95, fract( aOwn.x * 7.7 ) ) );
	vInk = vec4( scatter( eye, 0.55, 1.0, 1.0 ) * mix( tint, vec3( 0.92 ), 0.45 * uSnow ), thick * 1.35 );
	gl_Position = thick > 0.002 ? projectionMatrix * viewMatrix * vec4( p + lie * vAt.y + normalize( cross( lie, eye ) ) * vAt.x * wide, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
}`;
const FRAG = /* glsl */ `
#include <common>
varying vec2 vAt; flat varying vec4 vInk, vPuff; flat varying vec3 vRun;
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + 1.0 ), f.x ), f.y ); }
void main() {
	// Neighbouring puffs fade into each other so that together they are even, and the curls run on from one to the next.
	bool ahead = vAt.y > 0.0; float part = abs( vAt.y ) / ( ahead ? vPuff.y : vPuff.x ), share = 0.5 + 0.5 * cos( PI * min( part, 1.0 ) );
	// Curls are fine near the pot and grow as the smoke spreads.
	vec2 p = vec2( vAt.x * vPuff.w, mix( vRun.y, ahead ? vRun.z : vRun.x, part ) ); float grown = smoothstep( 0.4, 5.0, vPuff.z );
	float n = mix( noise( p * vec2( 5.0, 3.2 ) ) * 0.6 + noise( p * vec2( 11.0, 8.0 ) + 5.0 ) * 0.4, noise( p * vec2( 1.7, 1.0 ) + 9.0 ) * 0.62 + noise( p * vec2( 4.1, 2.9 ) ) * 0.38, grown );
	float d = smoothstep( 0.0, 1.0, ( 1.0 - vAt.x * vAt.x ) * ( 0.3 + 1.35 * n ) - 0.12 ), a = 1.0 - exp( - vInk.a * share * d * ( 0.45 + 1.3 * n ) );
	gl_FragColor = vec4( vInk.rgb * a, a );
}`;

/**
 * Share of chimneys with a fire under them. Coal and wood until about 1950 ("the smoke-hung city", R. B. McCrea, Lost Amid the Fogs, 1869, p. 207), then
 * oil, which a plumber at 37 New Gower Street sold by 1948, and electricity; a few stoves stay. How fast it changed is a guess.
 */
const FIRES: [year: number, share: number][] = [
  [1850, 1],
  [1948, 1],
  [1958, 0.72],
  [1967, 0.34],
  [1977, 0.12],
  [1990, 0.07],
  [2000, 0.06],
];
const TIME: Record<Weather, number> = {
  morning: 1,
  evening: 0.85,
  fair: 0.5,
  overcast: 0.6,
  rain: 0.65,
  fog: 0.65,
};
const share = (year: number) => {
  const i = Math.max(
      1,
      FIRES.findIndex(([y]) => y >= year),
    ),
    [a, p] = FIRES[i - 1],
    [b, q] = FIRES[i];
  return p + ((q - p) * (year - a)) / (b - a);
};

/** Smoke from every chimney with a fire: one mesh of puffs that turn to the eye and follow the wind. */
export class Smoke {
  readonly mesh: THREE.Mesh;
  private from = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  /** A number of its own, how fast it rises, and the line of its house in the state texture. */
  private own = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private veil = { value: 0 };
  /** In the order in which their fires go out, so that those with smoke come first and the rest need not be drawn. */
  private flues: { luck: number; draw: number; now: number }[] = [];
  private easing = true;
  constructor(private ctx: Ctx) {
    const g = new THREE.InstancedBufferGeometry(),
      pos: number[] = [],
      idx: number[] = [];
    for (let i = 0; i < PUFFS; i++) {
      pos.push(-1, 0, i, 1, 0, i, -1, 1, i, 1, 1, i);
      const k = i * 4;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.setAttribute("aFrom", this.from.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aOwn", this.own);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { ...LIGHT, ...WIND, uVeil: this.veil, uSnow: G.uSnow, uState: STATE },
        ...VEIL,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 5;
  }

  /** The chimneys standing now. */
  reset() {
    const was = new Map(
      this.flues.map((f, i) => [`${this.from.getX(i)},${this.from.getZ(i)}`, f.now]),
    );
    const all = this.ctx
      .built()
      .flatMap((b) =>
        b.smoke.map((p, k) => {
          const r = rng(`${b.b.id}smoke${k}`);
          return {
            p,
            sid: b.sid,
            seed: r(),
            luck: r(),
            draw: 0.45 + 0.55 * r() * r() + 0.15 * r(),
            rise: 0.55 + 0.6 * r(),
          };
        }),
      )
      .sort((a, b) => a.luck - b.luck)
      .slice(0, MOST);
    this.flues = all.map(({ p, sid, seed, luck, draw, rise }, i) => {
      this.from.setXYZW(i, p[0], p[1], p[2], 0);
      this.own.setXYZ(i, seed, rise, sid);
      return { luck, draw, now: was.get(`${Math.fround(p[0])},${Math.fround(p[2])}`) ?? 0 };
    });
    this.own.needsUpdate = true;
    this.easing = true;
  }
  /** The hour, the season or the year changed: other fires are lit. */
  stir() {
    this.easing = true;
  }

  tick(dt: number, now: boolean) {
    this.veil.value = (this.ctx.engine.scene.fog as THREE.FogExp2 | null)?.density ?? 0;
    if (!this.easing) return;
    const { year, weather, winter } = get(),
      lit = share(year) * (winter ? 0.94 : TIME[weather]),
      thick = (winter ? 1.25 : 0.8) * (year < 1948 ? 1 : 0.8),
      k = now ? 1 : Math.min(1, dt * 1.4);
    let n = 0;
    this.easing = false;
    this.flues.forEach((f, i) => {
      const want = f.luck < lit ? f.draw * thick : 0;
      if (Math.abs(want - f.now) < 0.004) f.now = want;
      else {
        f.now += (want - f.now) * k;
        this.easing = this.easing || f.now !== want;
      }
      this.from.setW(i, f.now);
      if (f.now) n = i + 1;
    });
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    this.from.needsUpdate = true;
  }

  /** Metres along a ray to the smoke of a chimney, if it goes through some that can be seen. Follows path() in the shader. */
  hit(o: THREE.Vector3, d: THREE.Vector3, far: number) {
    const p = new THREE.Vector3();
    let best = far;
    this.flues.forEach((f, i) => {
      const x = this.from.getX(i),
        h = this.from.getY(i),
        z = this.from.getZ(i),
        along = p.set(x, h, z).sub(o).dot(d);
      if (f.now < 0.1 || p.addScaledVector(d, -along).length() > 14) return;
      for (let k = 1; k <= 24; k++) {
        const age = 4 * (k / 24) ** 1.5,
          [e, n] = windAt(x + wind.x * age, wind.y * age - z, 11),
          way = age - 0.7 * (1 - Math.exp(-age / 0.7));
        p.set(
          x + e * way,
          h +
            0.7 * (1 - Math.exp(-1.5 * age)) +
            (this.own.getY(i) * 1.5 * age ** 0.6667) / Math.max(Math.hypot(e, n), 0.5) ** 0.3333,
          z - n * way,
        ).sub(o);
        const t = p.dot(d);
        if (t > 0 && t < best && p.addScaledVector(d, -t).length() < 0.13 + 0.16 * age) best = t;
      }
    });
    return best < far ? best : null;
  }
}
