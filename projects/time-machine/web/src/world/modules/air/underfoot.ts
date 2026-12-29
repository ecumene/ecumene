import * as THREE from "three";

import { get } from "../../../store";
import { layer } from "../../ground/paving";

/**
 * What weather and traffic do to the ground: rings in the puddles while it rains, and in snow the lines of sleigh runners, later of tyres, with the
 * snow between them churned by hooves as in the photograph of about 1925, and a trodden path along the footway. The ground's own shader knows
 * where its puddles and roads are, so this is added to its text and nothing more is drawn.
 */
const PARS = /* glsl */ `
uniform float uRain;
uniform vec4 uTracks; // half the width of one track, how far apart the pair is, how far the road is worn bare, how churned the snow is
// Rings spreading where drops hit standing water: how they tilt its surface. Two sets of squares, one ring at a time in each.
vec2 ripples( vec2 p, float t ) {
	vec2 sum = vec2( 0.0 );
	for ( int k = 0; k < 2; k ++ ) {
		vec2 q = p * ( k == 0 ? 6.0 : 4.3 ) + float( k ) * 17.3, i = floor( q ); float h = hash12( i + float( k ) * 41.0 ), n = t * ( 1.5 + h ) + h * 9.0, age = fract( n ), turn_ = floor( n );
		vec2 d = q - i - 0.5 - 0.34 * ( vec2( hash12( i + turn_ * 3.1 ), hash12( i + 7.0 + turn_ * 5.7 ) ) - 0.5 ); float r = length( d ), w = ( r - 0.03 - 0.3 * age ) * 26.0;
		sum += d / max( r, 0.01 ) * cos( w ) * exp( - w * w * 0.16 ) * ( 1.0 - age ) * ( 1.0 - age ) * step( 0.25, hash12( i + turn_ ) );
	}
	return sum;
}
// Snow on a road, half_ wide from its middle to the house line; d is how far in from that line, walk how wide the footway is.
void tracks( inout Lay w, Lay road, vec2 p, float d, float half_, float walk, float angle ) {
	float clear_ = half_ - walk, mid_ = half_ - d - ( clear_ > 2.7 ? min( clear_ * 0.5, 2.1 ) : 0.0 );
	vec2 up = vec2( line( p + vec2( 0.4, 0.0 ) ) - line( p - vec2( 0.4, 0.0 ) ), line( p + vec2( 0.0, 0.4 ) ) - line( p - vec2( 0.0, 0.4 ) ) ) / 0.8;
	Lay m = lay( ${layer("road-mud")}.0, p * 1.15 + 3.0, angle ), f = lay( ${layer("road-mud")}.0, p * 2.9 + 11.0, angle + 0.8 ); m.n = m.n * 0.62 + f.n * 0.5; m.h = m.h * 0.6 + f.h * 0.4;
	float churn = uTracks.w * smoothstep( 1.9, 0.5, abs( mid_ ) + 0.7 * vnoise( p * 0.8 ) ) * smoothstep( walk, walk + 0.9, d );
	w.n = mix( w.n, m.n * 1.7, 0.85 * churn ); w.c = mix( w.c, vec3( 0.72, 0.74, 0.77 ), 0.3 * uTracks.w ) * mix( 1.0, 0.64 + 0.62 * m.h, churn );
	for ( int i = 0; i < 2; i ++ ) {
		// Two that passed, each wandering its own way.
		float t = mid_ + ( vnoise( p * 0.055 + float( i ) * 23.0 ) - 0.5 ) * ( i == 0 ? 0.9 : 2.2 ) + ( vnoise( p * 0.21 + float( i ) * 9.0 ) - 0.5 ) * 0.22, off = abs( t ) - uTracks.y * 0.5, deep = exp( - off * off / ( uTracks.x * uTracks.x ) ) * ( i == 0 ? 1.0 : 0.55 ) * smoothstep( walk, walk + 0.6, d );
		w.n = mix( w.n, vec2( 0.0 ), 0.8 * deep ); gSlope += up * sign( t ) * deep * off / uTracks.x * 0.9 * uSnow;
		w.c = mix( w.c, road.c, uTracks.z * deep ); w.c *= 1.0 - 0.24 * deep; w.rough = mix( w.rough, 0.42, deep * 0.7 );
	}
	// Ploughed and salted, the road is dark and wet, with brown slush in long streaks between the wheels and along the sides.
	float bare = uTracks.z * uTracks.z * smoothstep( walk + 0.8, walk + 2.8, d + 1.2 * ( vnoise( p * 0.6 + 31.0 ) - 0.5 ) );
	if ( bare > 0.01 ) {
		vec2 run = turn( - angle ) * p; float slush = smoothstep( 0.42, 0.72, 0.62 * vnoise( run * vec2( 1.1, 0.09 ) ) + 0.38 * vnoise( run * vec2( 3.1, 0.7 ) + 9.0 ) );
		w.c = mix( w.c, mix( road.c * 0.6, vec3( 0.40, 0.35, 0.28 ) * ( 0.7 + 0.5 * m.h ), slush ), bare ); w.n = mix( w.n, mix( road.n * 0.6, m.n, slush ), bare ); w.rough = mix( w.rough, mix( 0.2, 0.62, slush ), bare );
	}
}
// Along a footway people tread the snow flat, one behind the other.
void trodden( inout Lay w, vec2 p, float d, float walk, float angle ) {
	float path = smoothstep( 0.62, 0.3, abs( d - walk * 0.5 + ( cloud( p * 0.23 + 60.0 ) - 0.5 ) * 0.6 ) ); if ( path < 0.01 ) return;
	Lay m = lay( ${layer("road-mud")}.0, p * 2.1 + 9.0, angle ); w.n = mix( w.n, m.n * 0.8, path ); w.c *= mix( 1.0, 0.66 + 0.4 * m.h, path );
}
`;

const rain = { value: 0 },
  lines = { value: new THREE.Vector4(0.05, 1, 0, 1) };
/** Sleighs until about 1930, motor traffic after 1945, and roads ploughed and salted to the bare surface under the wheels by the 1960s: the years are a guess. */
const TRACKS: [year: number, half: number, apart: number, bare: number, churn: number][] = [
  [1850, 0.05, 1, 0, 1],
  [1928, 0.05, 1, 0, 1],
  [1945, 0.12, 1.45, 0.35, 0.7],
  [1965, 0.17, 1.5, 0.85, 0.35],
  [2000, 0.2, 1.5, 0.95, 0.25],
];

export class Underfoot {
  private done = false;
  constructor(private scene: THREE.Scene) {}

  setYear(year: number) {
    const i = Math.max(
        1,
        TRACKS.findIndex(([y]) => y >= year),
      ),
      a = TRACKS[i - 1],
      b = TRACKS[i],
      k = (year - a[0]) / (b[0] - a[0]),
      at = (n: number) => a[n] + (b[n] - a[n]) * k;
    lines.value.set(at(1), at(2), at(3), at(4));
  }

  tick(dt: number, now: boolean) {
    if (!this.done) {
      this.done = true;
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (m instanceof THREE.MeshStandardMaterial && m.customProgramCacheKey() === "ground")
          this.add(m);
      });
    }
    const { weather, winter } = get();
    rain.value +=
      ((weather === "rain" && !winter ? 1 : 0) - rain.value) * (now ? 1 : 1 - Math.exp(-dt / 0.9));
  }

  private add(m: THREE.MeshStandardMaterial) {
    const before = m.onBeforeCompile.bind(m),
      changes: [from: string, to: string][] = [
        ["#include <fog_pars_fragment>", `#include <fog_pars_fragment>\n${PARS}`],
        [
          "float k = uSnow * (",
          "if ( road ) tracks( w, s, p, d, B.x, B.w, B.z ); else if ( made && vZone < 1000.0 ) trodden( w, p, d, B.w, B.z );\n\t\tfloat k = uSnow * (",
        ],
        // Water does not stand on a hill: there it is left only in the ruts and hollows it runs down.
        [
          "float damp = clamp(",
          "float level = ( normalize( vNormal ) * mat3( viewMatrix ) ).y; gPuddle *= 1.0 - 0.85 * smoothstep( 0.05, 0.13, sqrt( max( 0.0, 1.0 - level * level ) ) );\n\tfloat damp = clamp(",
        ],
        // Far off the rings are smaller than a pixel and only dull the mirror.
        [
          "gSlope *= 1.0 - gPuddle;",
          "gSlope *= 1.0 - gPuddle; float fine = uRain * gPuddle * smoothstep( 0.05, 0.012, length( fwidth( p ) ) ); if ( fine > 0.01 ) gSlope += 0.3 * fine * ripples( p, uWindRun.z );",
        ],
        ["mix( s.rough, 0.06, gPuddle )", "mix( s.rough, 0.06 + 0.14 * uRain, gPuddle )"],
      ];
    m.onBeforeCompile = (s, renderer) => {
      before(s, renderer);
      s.uniforms.uRain = rain;
      s.uniforms.uTracks = lines;
      for (const [from, to] of changes) {
        if (!s.fragmentShader.includes(from))
          console.warn(`The ground shader has changed: "${from}" not found`);
        s.fragmentShader = s.fragmentShader.replace(from, to);
      }
    };
    m.customProgramCacheKey = () => "ground:weather";
    m.needsUpdate = true;
  }
}
