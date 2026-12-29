import * as THREE from "three";

import type { Engine } from "../../../engine/engine";
import { useWind, WIND, WIND_GLSL } from "../air/wind";

const PUFFS = 22,
  MOST = 14,
  LAST = 46;

const VERT = /* glsl */ `
#include <common>
${WIND_GLSL}
attribute vec4 aFrom, aGo;
uniform float uVeil, uPixel; uniform vec3 uHaze, uSunLight, uSunDir;
varying vec2 vAt; flat varying vec4 vInk, vPuff; flat varying vec3 vRun;
// Where the smoke that left the funnel \`age\` seconds ago is now: the ship has gone on and the wind has carried it off, rising while it is hot.
vec3 path( float age ) {
	vec2 w = windAt( aFrom.xz + uWind.xy * age, aFrom.y ), was = aFrom.xz - aGo.xy * age; float speed = max( length( w ), 0.7 ), carried = age - 0.9 * ( 1.0 - exp( - age / 0.9 ) );
	float left = ( uWindRun.z - age ) * 0.55 + aGo.z * 60.0; vec2 roll = vec2( sin( left * 1.9 ) + 0.6 * sin( left * 4.3 ), cos( left * 1.4 ) + 0.6 * sin( left * 3.7 + 1.0 ) );
	return vec3( was.x + w.x * carried, aFrom.y + 1.6 * ( 1.0 - exp( - age * 1.3 ) ) + 2.7 * pow( age, 0.6667 ) / pow( speed, 0.3333 ), was.y + w.y * carried ) + vec3( roll.x, 0.7 * roll.y, roll.y ) * 0.17 * pow( age, 0.85 );
}
float aged( float i ) { float u = clamp( i / ${PUFFS}.0, 0.0, 1.0 ); return ${LAST}.0 * u * u; }
float along( float age ) { return ( uWindRun.z - age ) * max( uWind.z, 1.4 ) * 0.4 + aGo.z * 97.0; }
void main() {
	// A chain of puffs, each reaching from the middle of the one before to the middle of the next.
	vec3 when = vec3( aged( position.z - 1.0 ), aged( position.z ), aged( position.z + 1.0 ) ); float age = when.y, wide = 0.55 + 0.44 * pow( age, 0.88 );
	vec3 p = path( age ), back = path( when.x ) - p, on = path( when.z ) - p, eye = p - cameraPosition; float far = length( eye ); eye /= far; wide = max( wide, uPixel * far * 1.2 );
	vec3 way = on - back, lie = way - eye * dot( way, eye ); lie = normalize( lie + vec3( 0.0, 1e-4, 0.0 ) );
	vec2 reach = max( vec2( length( back - eye * dot( back, eye ) ), length( on - eye * dot( on, eye ) ) ), wide );
	float thick = aFrom.w * exp( - age / 17.0 ) / ( 1.0 + 0.32 * age ) * ( 1.0 - pow2( position.z / ${PUFFS}.0 ) ) * exp( - uVeil * uVeil * far * far ) * min( 2.5, ( length( back ) + length( on ) ) / ( reach.x + reach.y ) );
	vAt = vec2( position.x, position.y > 0.0 ? reach.y : - reach.x ); vPuff = vec4( reach, age, wide ); vRun = vec3( along( when.x ), along( age ), along( when.z ) );
	// Light from all round, and sunlight thrown mostly forward.
	vec3 light = uHaze + uSunLight * 0.0597 / pow( 1.25 - dot( eye, uSunDir ), 1.5 );
	// Black as it leaves the funnel, brown and grey as it thins.
	vInk = vec4( light * mix( mix( vec3( 0.34, 0.33, 0.32 ), vec3( 0.075, 0.070, 0.066 ), aGo.w ), vec3( 0.40, 0.38, 0.355 ), smoothstep( 0.0, 18.0, age ) ), thick * 3.4 );
	gl_Position = thick > 0.002 ? projectionMatrix * viewMatrix * vec4( p + lie * vAt.y + normalize( cross( lie, eye ) ) * vAt.x * wide, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
}`;
const FRAG = /* glsl */ `
#include <common>
varying vec2 vAt; flat varying vec4 vInk, vPuff; flat varying vec3 vRun;
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + 1.0 ), f.x ), f.y ); }
void main() {
	bool ahead = vAt.y > 0.0; float part = abs( vAt.y ) / ( ahead ? vPuff.y : vPuff.x ), share = 0.5 + 0.5 * cos( PI * min( part, 1.0 ) );
	// Billows are small at the funnel and grow as the smoke spreads.
	vec2 p = vec2( vAt.x * vPuff.w, mix( vRun.y, ahead ? vRun.z : vRun.x, part ) ); float grown = smoothstep( 0.5, 12.0, vPuff.z );
	float n = mix( noise( p * vec2( 1.9, 1.3 ) ) * 0.6 + noise( p * vec2( 4.7, 3.4 ) + 5.0 ) * 0.4, noise( p * vec2( 0.55, 0.34 ) + 9.0 ) * 0.6 + noise( p * vec2( 1.5, 1.0 ) ) * 0.4, grown );
	float d = smoothstep( 0.0, 1.0, ( 1.0 - vAt.x * vAt.x ) * ( 0.25 + 1.45 * n ) - 0.12 ), a = 1.0 - exp( - vInk.a * share * d * ( 0.4 + 1.4 * n ) );
	gl_FragColor = vec4( vInk.rgb * a, a );
}`;

/** Smoke from the funnels of ships with steam up: one mesh, a chain of soft puffs for each ship, carried by the wind the whole scene shares. */
export class Steam {
  readonly mesh: THREE.Mesh;
  private from = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(
    THREE.DynamicDrawUsage,
  );
  private go = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(
    THREE.DynamicDrawUsage,
  );
  private u = {
    uVeil: { value: 0 },
    uPixel: { value: 0.001 },
    uHaze: { value: new THREE.Color() },
    uSunLight: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  };
  private sun: THREE.DirectionalLight | undefined;
  private g = new THREE.InstancedBufferGeometry();
  constructor(
    private engine: Engine,
    pixel: { value: number },
  ) {
    this.u.uPixel = pixel;
    const pos: number[] = [],
      idx: number[] = [];
    for (let i = 0; i < PUFFS; i++) {
      pos.push(-1, 0, i, 1, 0, i, -1, 1, i, 1, 1, i);
      const k = i * 4;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    this.g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    this.g.setIndex(idx);
    this.g.setAttribute("aFrom", this.from);
    this.g.setAttribute("aGo", this.go);
    this.g.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      this.g,
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { ...this.u, ...WIND },
        side: THREE.DoubleSide,
        // Blended without being marked transparent, as the ropes are and for the same reason.
        premultipliedAlpha: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 5;
    useWind(engine);
  }
  /** Start the list of funnels anew; add() each, every frame. */
  begin() {
    const { scene } = this.engine,
      u = this.u;
    this.g.instanceCount = 0;
    if (scene.fog instanceof THREE.FogExp2) {
      u.uVeil.value = scene.fog.density;
      u.uHaze.value.copy(scene.fog.color);
    }
    this.sun ??= scene.children.find(
      (c): c is THREE.DirectionalLight => c instanceof THREE.DirectionalLight,
    );
    if (this.sun) {
      u.uSunLight.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
      u.uSunDir.value.subVectors(this.sun.position, this.sun.target.position).normalize();
    }
  }
  /** Smoke from a point, metres in the scene, on a ship going at `vx`, `vz`. `black`: 1 for soft coal, 0 for oil. */
  add(
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    thick: number,
    black: number,
    seed: number,
  ) {
    const i = this.g.instanceCount;
    if (i >= MOST) return;
    this.from.setXYZW(i, x, y, z, thick);
    this.go.setXYZW(i, vx, vz, seed, black);
    this.g.instanceCount = i + 1;
    this.from.needsUpdate = this.go.needsUpdate = true;
  }
}
