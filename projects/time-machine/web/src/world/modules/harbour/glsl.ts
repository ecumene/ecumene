import { ShaderChunk } from "three";

/** Noise for the harbour's shaders: value noise and a three-octave cloud of it, both 0 to 1. */
export const NOISE = /* glsl */ `
float hash12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec2 hash22( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
float vnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash12( i ), hash12( i + vec2( 1, 0 ) ), f.x ), mix( hash12( i + vec2( 0, 1 ) ), hash12( i + 1.0 ), f.x ), f.y ); }
float cloud( vec2 p ) { return vnoise( p ) * 0.5 + vnoise( p * 2.17 + 9.1 ) * 0.3 + vnoise( p * 4.9 + 3.7 ) * 0.2; }
/** How much of a stripe of half width h, repeated every p, lies within w of x: a grid that never shimmers. */
float strip( float x, float p, float h, float w ) { vec2 e = x + vec2( 0.5, - 0.5 ) * w, k = floor( e / p ) * 2.0 * h + clamp( mod( e, p ) - 0.5 * p + h, 0.0, 2.0 * h ); return ( k.x - k.y ) / w; }
`;

/**
 * scene.fog thickens with the square of distance, which suits a street but hides hills that every photograph shows: a slide taken from Signal Hill in 1954,
 * under a grey sky, has the woods eight kilometres off dark and sharp (Memorial University, ich_avalon 6365). Past 400 metres the haze of a dry day grows
 * slowly and evenly; rain and fog go on at the rate they have there.
 * Read when a material is compiled, because the air module adds drifting banks to the same text.
 */
export const farFog = () => {
  const text = ShaderChunk.fog_fragment,
    exp2 = "#ifdef FOG_EXP2";
  if (!text.includes(exp2) || !text.includes("fogDensity")) throw new Error("Fog text not found");
  return text.replaceAll("fogDensity", "dens_").replace(
    exp2,
    `${exp2}
\tfloat beyond_ = max( 0.0, vFogDepth - 400.0 ), dens_ = beyond_ > 0.0 ? sqrt( fogDensity * fogDensity * 160000.0 + beyond_ * mix( fogDensity * 0.12, fogDensity * fogDensity * 400.0, smoothstep( 0.0015, 0.0035, fogDensity ) ) ) / vFogDepth : fogDensity;`,
  );
};
