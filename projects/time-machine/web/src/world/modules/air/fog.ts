import * as THREE from "three";

import { G } from "../../../engine/globals";
import type { Weather } from "../../../engine/weather";
import { get } from "../../../store";
import { WIND } from "./wind";

/**
 * Fog that drifts. three's own fog is the same everywhere; this lets it come in banks that move with the wind, lie low, and leave mist on the
 * harbour of a clear morning. It adds to the fog text every material shares, so nothing more is drawn. With uBank at 0 the fog is as it was.
 *
 * uBank: how patchy (0 to 1), how much thinner it gets with height (per metre above the street), mist on the water (per metre), extra thickness.
 */
const BANK: Partial<Record<Weather, { summer: number[]; winter: number[] }>> = {
  fog: { summer: [0.85, 0.028, 0, 1.15], winter: [0.7, 0.02, 0, 1] },
  rain: { summer: [0.5, 0, 0, 1.1], winter: [0.6, 0, 0, 2.6] },
  overcast: { summer: [0, 0, 0, 1], winter: [0.5, 0, 0, 3] },
  morning: { summer: [0.6, 0, 0.012, 1], winter: [0.6, 0, 0.02, 1] },
};
const FOG = { uBank: { value: new THREE.Vector4(0, 0, 0, 1) } };

const PARS = /* glsl */ `
#ifdef USE_FOG
	varying vec3 vFogAt;
	uniform vec4 uBank; uniform vec3 uWindRun;
	float fogHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
	float fogPatch( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( fogHash( i ), fogHash( i + vec2( 1, 0 ) ), f.x ), mix( fogHash( i + vec2( 0, 1 ) ), fogHash( i + 1.0 ), f.x ), f.y ); }
	// Share of a line of sight below an edge, for air that thins out as exp( - height * k ) above it.
	float fogLow( float a, float b, float k ) { a = max( a, 0.0 ) * k; b = max( b, 0.0 ) * k; return abs( b - a ) < 0.01 ? exp( - a ) : ( exp( - a ) - exp( - b ) ) / ( b - a ); }
	float fogBanks( float density ) {
		vec3 way = vFogAt * mat3( viewMatrix ); float far = length( way ), hid = density * far;
		if ( uBank.w > 0.0 ) {
			float jit = 0.15 + 0.7 * fogHash( gl_FragCoord.xy ), m = 0.0;
			if ( uBank.x > 0.0 ) {
				for ( int i = 0; i < 4; i ++ ) { vec3 p = cameraPosition + way * min( 1.0, 160.0 / far ) * ( float( i ) + jit ) * 0.25; vec2 q = p.xz - uWindRun.xy * 0.8; m += fogPatch( q * 0.021 + p.y * 0.012 ) * 0.78 + fogPatch( q * 0.055 + p.y * 0.04 + 7.0 ) * 0.22; }
				m = m * 0.5 - 1.0;
			}
			hid *= uBank.w * max( 0.12, 1.0 + 1.9 * uBank.x * m ) * ( uBank.y > 0.0 ? fogLow( cameraPosition.y - 12.0, cameraPosition.y + way.y - 12.0, uBank.y ) : 1.0 );
			if ( uBank.z > 0.0 ) { vec2 q = cameraPosition.xz + way.xz - uWindRun.xy * 0.5; float mist = uBank.z * far * fogLow( cameraPosition.y - 0.6, cameraPosition.y + way.y - 0.6, 0.42 ) * ( 0.25 + 1.5 * fogPatch( q * 0.045 ) ); return 1.0 - exp( - hid * hid - mist ); }
		}
		return 1.0 - exp( - hid * hid );
	}
#endif
`;

const chunks = THREE.ShaderChunk as Record<string, string>;
const add = (name: string, from: string, to: string) => {
  if (!chunks[name].includes(from)) throw new Error(`Fog text not found in ${name}`);
  chunks[name] = chunks[name].replace(from, to);
};
let patched = false;
/** Must run before the first material is compiled. */
export function patchFog() {
  if (patched) return;
  patched = true;
  Object.assign(G, WIND, FOG);
  chunks.fog_pars_vertex += "\n#ifdef USE_FOG\n\tvarying vec3 vFogAt;\n#endif\n";
  add(
    "fog_vertex",
    "vFogDepth = - mvPosition.z;",
    "vFogDepth = - mvPosition.z; vFogAt = mvPosition.xyz;",
  );
  chunks.fog_pars_fragment += PARS;
  add(
    "fog_fragment",
    "1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth )",
    "fogBanks( fogDensity )",
  );
}
/** Ease towards the fog of the weather now shown. */
export function setFog(dt: number, now: boolean) {
  const { weather, winter } = get(),
    want = BANK[weather]?.[winter ? "winter" : "summer"] ?? [0, 0, 0, 1];
  FOG.uBank.value.lerp(
    new THREE.Vector4(...(want as [number, number, number, number])),
    now ? 1 : 1 - Math.exp(-dt / 1.2),
  );
}
