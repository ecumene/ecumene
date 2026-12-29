import * as THREE from "three";

import { share } from "../../../engine/globals";
import { texture, type TextureSet } from "../../../engine/materials";
import { WIND } from "../air/wind";
import { farFog, NOISE } from "./glsl";
import { LEVEL } from "./kit";
import type { Mirror } from "./mirror";

const PARS = /* glsl */ `
uniform sampler2D uWave, uFine, uMirror; uniform highp sampler2D uMirrorDepth;
uniform vec4 uWake[ 2 ], uWakeOf[ 2 ];
uniform vec4 uWind; uniform float uTime, uSnow, uWet, uIce, uMirrorOn; uniform mat4 uMirrorAt; uniform vec2 uMirrorLens;
varying vec3 vAt;
${NOISE}
mat2 turn( float a ) { float c = cos( a ), s = sin( a ); return mat2( c, s, - s, c ); }
vec2 gSlope; float gFar, gFloe, gRun;
/** Slope of one set of ripples, running up or down the harbour with the wind. */
vec2 ripple( sampler2D t, vec2 p, float size, float a, float speed ) { mat2 m = turn( a ); return ( texture2D( t, m * p / size - vec2( 0.0, gRun * speed / size ) ).xy * 2.0 - 1.0 ) * m; }
/** The wake of a vessel under way: two trains of short waves spreading from the bow, and a smooth, foamy path behind the stern. Adds to the slope and returns the foam. */
float wake( vec2 p, float pix, vec4 at, vec4 of ) {
	vec2 d = p - at.xy, side = vec2( - at.w, at.z ); float back = of.x - dot( d, at.zw ), c = dot( d, side ), a = abs( c ); if ( of.z < 0.1 || back < - 1.0 || back > 260.0 || a > back * 0.4 + 14.0 ) return 0.0;
	// Waves that keep up with a ship are as long as her speed allows: two metres and a half behind a tug, eight behind a steamer.
	float k = min( 4.0, 14.7 / ( of.z * of.z ) ), arm = a - of.y * 0.7 - back * 0.31, broken = 0.55 + 0.9 * vnoise( vec2( back * 0.21, c * 0.33 ) );
	float crest = sin( ( back * 0.62 + a * 0.78 ) * k + 2.2 * vnoise( p * 0.13 ) ) * exp( - pow( arm / ( 1.2 + 0.05 * back ), 2.0 ) ) * exp( - back / 90.0 ) * broken * smoothstep( 2.6, 0.7, pix * k );
	gSlope += ( side * sign( c ) * 0.78 + at.zw * 0.62 ) * crest * 0.26 * min( 1.0, of.z / 3.0 );
	float aft = back - of.x * 2.0, path = smoothstep( of.y * 1.3 + aft * 0.035, of.y * 0.5, a ) * step( 0.0, aft ) * exp( - aft / 90.0 ); gSlope *= 1.0 - 0.75 * path;
	float churn = vnoise( vec2( back * 1.3 - uTime * 1.5, c * 2.1 ) ) * 0.6 + vnoise( vec2( back * 3.7 - uTime * 2.0, c * 5.0 ) ) * 0.4;
	return clamp( path * exp( - aft / 16.0 ) * smoothstep( 0.35, 0.75, churn ) + smoothstep( 0.9, 0.0, abs( a - of.y * 0.9 - back * 0.25 ) ) * exp( - max( back, 0.0 ) / 5.0 ) * smoothstep( 0.4, 0.7, churn ) * min( 1.0, of.z / 3.0 ), 0.0, 1.0 );
}
/** Drops of rain: a ring spreading from a random spot in each cell. */
vec2 drops( vec2 p ) {
	vec2 s = vec2( 0.0 );
	for ( int k = 0; k < 2; k ++ ) {
		vec2 q = p * ( k == 0 ? 2.3 : 3.1 ) + float( k ) * 7.7, i = floor( q ), f = fract( q ); float t = uTime * 1.3 + hash12( i ) * 9.0, life = fract( t ); vec2 c = 0.25 + 0.5 * hash22( i + floor( t ) ), d = f - c; float r = length( d );
		s += d / max( r, 1e-3 ) * sin( ( r - life * 0.5 ) * 60.0 ) * smoothstep( 0.07, 0.0, abs( r - life * 0.5 ) ) * ( 1.0 - life );
	}
	return s;
}
/** Broken ice: cells of pack drawn together, with lanes of dark water. Returns how much of the spot is ice, and shifts the normal at its edges. */
float pack( vec2 p, float cover, out vec2 rim, out float tone ) {
	p += vec2( sin( uTime * 0.05 ), cos( uTime * 0.043 ) ) * 0.25; vec2 warp = vec2( vnoise( p * 0.35 ), vnoise( p * 0.35 + 31.0 ) ) * 2.2; float ice = 0.0; rim = vec2( 0.0 ); tone = 0.0;
	for ( int k = 0; k < 2; k ++ ) {
		float size = k == 0 ? 9.0 : 2.6; vec2 q = ( p + warp * ( k == 0 ? 1.0 : 0.4 ) ) / size, i = floor( q ), f = fract( q ); float d1 = 9.0, d2 = 9.0; vec2 to = vec2( 0.0 ), who = i;
		for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) { vec2 g = vec2( x, y ), o = g + 0.15 + 0.7 * hash22( i + g ) - f; float d = dot( o, o ); if ( d < d1 ) { d2 = d1; d1 = d; to = o; who = i + g; } else d2 = min( d2, d ); }
		float edge = sqrt( d2 ) - sqrt( d1 ), here = step( hash12( who + float( k ) * 13.0 ), cover * ( k == 0 ? 0.75 : 1.0 ) * smoothstep( 0.25, 0.55, cloud( who * size * 0.02 + 3.0 ) + cover * 0.45 ) ), gap = ( 1.0 - cover ) * 0.22 + 0.035;
		float w = here * smoothstep( gap, gap + 0.05, edge ); if ( w > ice ) { ice = w; rim = - normalize( to + 1e-4 ) * ( 1.0 - smoothstep( gap + 0.04, gap + 0.22, edge ) ) * 0.5; tone = hash12( who * 1.7 ); }
	}
	return ice;
}
`;
const COLOUR = /* glsl */ `
{
	vec2 p = vec2( vAt.x, - vAt.z ), view = cameraPosition.xz * vec2( 1.0, - 1.0 ) - p; float away = length( view ), pix = max( length( dFdx( p ) ), length( dFdy( p ) ) );
	// Metres out from the north shore: smooth and littered between the piers, ruffled in the open.
	float out_ = ( p.x - 190.0 ) * 0.829 - p.y * 0.559 - 95.0, open_ = smoothstep( - 60.0, 160.0, out_ );
	float gust = cloud( p * vec2( 0.006, 0.0085 ) + uTime * vec2( 0.004, 0.0025 ) ), slick = smoothstep( 0.40, 0.62, cloud( turn( 0.6 ) * p * vec2( 0.0035, 0.018 ) + 40.0 ) );
	float blow = mix( 0.42, 1.0, open_ ) * mix( 0.55, 1.25, smoothstep( 0.25, 0.7, gust ) ) * mix( 0.5, 1.0, slick ) * clamp( 0.35 + 0.155 * uWind.z, 0.35, 1.5 ); gRun = uTime * ( uWind.x * 0.92 - uWind.y * 0.39 < 0.0 ? - 1.0 : 1.0 );
	gSlope = ripple( uWave, p, 11.0, 0.95, 1.1 ) * 0.62 + ripple( uWave, p + 31.0, 5.3, 1.45, 0.75 ) * 0.5 + ripple( uFine, p, 3.1, 0.55, 0.42 ) * 0.55 + ripple( uFine, p * 1.02 + 9.0, 1.7, 1.9, 0.3 ) * 0.35;
	gSlope += ripple( uWave, p, 47.0, 0.75, 2.2 ) * 0.22 * open_;
	gSlope *= blow;
	float foam = wake( p, pix, uWake[ 0 ], uWakeOf[ 0 ] ) + wake( p, pix, uWake[ 1 ], uWakeOf[ 1 ] );
	if ( uWet > 0.5 && away < 40.0 ) gSlope += drops( p ) * 0.10 * uWet * ( 1.0 - away / 40.0 );
	gFar = smoothstep( 0.01, 0.9, pix ) * blow; gFloe = 0.0;
	// Peat, silt and a century of slops: harbour water is dark and greenish, thickest by the wharves.
	diffuseColor.rgb = mix( vec3( 0.026, 0.031, 0.021 ), vec3( 0.008, 0.017, 0.019 ), open_ ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.46, 0.46 ), min( foam, 1.0 ) * 0.75 );
	if ( uIce * uSnow > 0.01 && p.x < 2600.0 ) {
		vec2 rim; float tone, ice = pack( p, uIce * uSnow, rim, tone ); gFloe = ice;
		float crust = vnoise( p * 2.7 ) * 0.5 + vnoise( p * 9.3 ) * 0.3 + vnoise( p * 31.0 ) * 0.2; vec3 snow = mix( vec3( 0.56, 0.61, 0.65 ), vec3( 0.80, 0.83, 0.87 ), tone ) * ( 0.80 + 0.28 * crust ); diffuseColor.rgb = mix( diffuseColor.rgb, snow, ice );
		gSlope = mix( gSlope * ( 1.0 - 0.7 * uIce ), rim + ( vec2( vnoise( p * 1.9 ), vnoise( p * 1.9 + 50.0 ) ) - 0.5 ) * 0.35 + ( vec2( vnoise( p * 14.0 ), vnoise( p * 14.0 + 20.0 ) ) - 0.5 ) * 0.30 * smoothstep( 0.12, 0.02, pix ), ice ); gFar *= 1.0 - ice;
	}
}
`;
const NORMAL = /* glsl */ `
{
	vec3 V = normalize( cameraPosition - vAt );
	// Far off, only the faces of the waves turned towards the eye are seen, so the water mirrors a higher and darker part of the sky.
	vec2 lean = V.xz / max( length( V.xz ), 1e-3 ) * 0.17 * gFar * ( 1.0 - V.y );
	normal = normalize( ( viewMatrix * vec4( normalize( vec3( gSlope.x + lean.x, 1.0, - gSlope.y + lean.y ) ), 0.0 ) ).xyz );
	roughnessFactor = mix( mix( 0.045, 0.24, gFar ), 0.8, gFloe );
}
`;

/**
 * Ships, piers, houses and hills in the water. The mirror's depth tells how far beyond the surface a thing stands, so that a hull keeps its shape
 * where it meets the water while mastheads and hills are drawn out by the waves. The faces of waves too small to see spread the reflection up and down.
 */
const REFLECT = /* glsl */ `
vec3 open_sky = reflectedLight.indirectSpecular;
#include <aomap_fragment>
if ( uMirrorOn > 0.0 ) {
	vec3 V = cameraPosition - vAt; float far_ = length( V ); V /= far_; vec4 m = uMirrorAt * vec4( vAt, 1.0 );
	float beyond = far_ * max( 0.0, uMirrorLens.y / max( texture2D( uMirrorDepth, m.xy / m.w ).r + uMirrorLens.x, 1e-7 ) / m.w - 1.0 ); beyond = min( beyond, 2500.0 );
	vec2 to = V.xz / max( length( V.xz ), 1e-3 ), lean = vec2( gSlope.x, - gSlope.y ) * 0.75; float spread = 0.012 + 0.075 * gFar; vec4 seen = vec4( 0.0 );
	for ( int i = 0; i < 5; i ++ ) {
		vec3 R = reflect( - V, normalize( vec3( lean + to * spread * ( float( i ) - 1.6 ), 1.0 ).xzy ) ); R.y = abs( R.y ) + 0.002;
		vec4 q = uMirrorAt * vec4( vAt + R * beyond, 1.0 ); vec2 at = q.xy / q.w; at.x = clamp( at.x, 0.002, 0.998 ); seen += texture2D( uMirror, at ) * ( at.y > 1.0 || at.y < 0.0 ? 0.0 : 0.2 );
	}
	float f = 0.02 + 0.98 * pow( 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ), 5.0 );
	reflectedLight.indirectSpecular = mix( open_sky * ( 1.0 - seen.a ) + seen.rgb * f, reflectedLight.indirectSpecular, gFloe );
}
`;

/** The harbour and the sea outside: one flat sheet, all its waves in the shader. */
export class Water {
  readonly mesh: THREE.Mesh;
  readonly u = { uIce: { value: 0 } };
  constructor(
    set: TextureSet & { normal_fine?: string },
    mirror: Mirror,
    wakes: { wake: THREE.Vector4[]; wakeOf: THREE.Vector4[] },
  ) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.05 }),
      wave = {
        uWave: { value: texture(set.normal, false) },
        uFine: { value: texture(set.normal_fine ?? set.normal, false) },
        uWake: { value: wakes.wake },
        uWakeOf: { value: wakes.wakeOf },
      };
    m.onBeforeCompile = (s) => {
      share(s);
      Object.assign(s.uniforms, wave, this.u, mirror.u, { uWind: WIND.uWind });
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
        .replace(
          "#include <fog_vertex>",
          "#include <fog_vertex>\nvAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz;",
        );
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\n${PARS}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${COLOUR}`)
        .replace("#include <normal_fragment_maps>", NORMAL)
        // Water reflects a fiftieth of the light that falls straight on it, half as much as the paint and stone three.js has in mind.
        .replace(
          "#include <lights_physical_fragment>",
          "#include <lights_physical_fragment>\nmaterial.specularColor *= mix( 0.5, 1.0, gFloe ); material.specularColorBlended *= mix( 0.5, 1.0, gFloe );",
        )
        .replace("#include <aomap_fragment>", REFLECT)
        .replace("#include <fog_fragment>", farFog());
    };
    const g = new THREE.PlaneGeometry(9800, 9000).rotateX(-Math.PI / 2).translate(4400, LEVEL, 0);
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
  }
}
