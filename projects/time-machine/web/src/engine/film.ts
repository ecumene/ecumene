import { Effect } from "postprocessing";
import * as THREE from "three";

import type { Mark } from "./mark";

/**
 * The last step of the picture: exposure, the AgX film curve, a little contrast and colour, soft corners and grain.
 * `plate` turns it into a glass-plate photograph: sensitive to blue but hardly to red, warm print tones, softer lens. Skies go white and red
 * paint goes dark, as in the old photographs of the town, which makes the two comparable.
 * The chosen building gets a line round it, yellow with an edge of ink like the buttons, and the town behind it can be dimmed.
 */
export class Film extends Effect {
  constructor() {
    super(
      "Film",
      /* glsl */ `
uniform float exposure, plate, grain, seed, marked, thick, dim;
uniform sampler2D shape;
uniform vec4 within;
const mat3 TO2020 = mat3( 0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956 );
const mat3 FROM2020 = mat3( 1.6605, - 0.1246, - 0.0182, - 0.5876, 1.1329, - 0.1006, - 0.0728, - 0.0083, 1.1187 );
const mat3 INSET = mat3( 0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859 );
const mat3 OUTSET = mat3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826, - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294, - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 );
vec3 agx( vec3 c ) {
	c = INSET * ( TO2020 * c );
	c = clamp( ( log2( max( c, vec3( 1e-6 ) ) ) + 12.47393 ) / 16.5, 0.0, 1.0 );
	vec3 x2 = c * c, x4 = x2 * x2;
	c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
	float y = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = pow( max( c, vec3( 0.0 ) ), vec3( 1.16 ) );
	c = mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, 1.16 );
	return clamp( FROM2020 * pow( max( OUTSET * c, vec3( 0.0 ) ), vec3( 2.2 ) ), 0.0, 1.0 );
}
float rnd( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
// How much of the chosen building lies within r pixels.
float reach( vec2 uv, float r ) {
	float m = 0.0;
	for ( int k = 0; k < 12; k ++ ) { float a = float( k ) * 0.5236; m = max( m, texture2D( shape, uv + r * vec2( cos( a ), sin( a ) ) / resolution ).r ); }
	return m;
}
void mainImage( const in vec4 i, const in vec2 uv, out vec4 o ) {
	vec3 c = max( i.rgb, vec3( 0.0 ) ) * exposure;
	if ( plate > 0.0 ) {
		float y = dot( c, vec3( 0.06, 0.30, 0.64 ) );
		c = mix( c, vec3( y * 1.7 ), plate );
	}
	c = agx( c );
	float d = distance( uv, vec2( 0.5 ) );
	c *= 1.0 - ( 0.22 + 0.25 * plate ) * smoothstep( 0.42, 0.95, d );
	float g = ( rnd( uv * resolution + seed ) + rnd( uv * resolution * 0.5 + seed + 11.0 ) - 1.0 );
	c += g * grain * ( 0.25 + c ) * ( 1.0 + 1.6 * plate );
	if ( plate > 0.0 ) {
		float y = pow( clamp( c.g, 0.0, 1.0 ), 0.95 );
		c = mix( c, mix( vec3( 0.014, 0.011, 0.009 ), vec3( 0.93, 0.88, 0.79 ), y ), plate );
	}
	if ( marked > 0.0 ) {
		float in_ = texture2D( shape, uv ).r, r = 4.0 * thick; vec2 pad = r / resolution;
		c = mix( c, mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, 0.68 ) * 0.74, dim * ( 1.0 - in_ ) );
		if ( in_ < 1.0 && all( greaterThan( uv, within.xy - pad ) ) && all( lessThan( uv, within.zw + pad ) ) ) {
			float line = max( reach( uv, 1.3 * thick ), reach( uv, 2.6 * thick ) ), edge = max( line, reach( uv, r ) );
			c = mix( c, vec3( 0.013, 0.010, 0.007 ), edge * ( 1.0 - in_ ) * 0.85 * marked );
			c = mix( c, vec3( 0.847, 0.578, 0.074 ), line * ( 1.0 - in_ ) * marked );
		}
	}
	o = vec4( max( c, vec3( 0.0 ) ), 1.0 );
}`,
      {
        uniforms: new Map([
          ["exposure", new THREE.Uniform(1)],
          ["plate", new THREE.Uniform(0)],
          ["grain", new THREE.Uniform(0.02)],
          ["seed", new THREE.Uniform(0)],
          ["marked", new THREE.Uniform(0)],
          ["thick", new THREE.Uniform(1)],
          ["dim", new THREE.Uniform(0)],
          ["shape", new THREE.Uniform(null)],
          ["within", new THREE.Uniform(null)],
        ] as [string, THREE.Uniform][]),
      },
    );
  }
  set mark(m: Mark) {
    this.u("shape").value = m.target.texture;
    this.u("within").value = m.box;
  }
  /** Pixels of the picture to one of the page, for the width of the line. */
  set thick(v: number) {
    this.u("thick").value = v;
  }
  /** How much of the line shows, and of the dimness of the rest, from 0 to 1. Without a line there is no dimness either. */
  set line(v: number) {
    this.u("marked").value = v;
  }
  get line() {
    return this.u("marked").value;
  }
  set dim(v: number) {
    this.u("dim").value = v;
  }
  get dim() {
    return this.u("dim").value;
  }
  private u(k: string) {
    return this.uniforms.get(k)!;
  }
  set exposure(v: number) {
    this.u("exposure").value = v;
  }
  get exposure() {
    return this.u("exposure").value;
  }
  set plate(v: number) {
    this.u("plate").value = v;
  }
  get plate() {
    return this.u("plate").value;
  }
  set grain(v: number) {
    this.u("grain").value = v;
  }
  override update() {
    this.u("seed").value = (this.u("seed").value + 17.13) % 911;
  }
}
