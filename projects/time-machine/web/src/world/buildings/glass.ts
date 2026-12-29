import * as THREE from "three";

import { texture, type TextureSet } from "../../engine/materials";

/**
 * Old window glass and what is behind it. Each window looks into a dim room of its own; dwellings have lace, half-drawn blinds or nothing,
 * shops have goods on show. Every pane is set a little crooked, so reflections break from pane to pane as they do in old sashes.
 * Which house has which curtains is invented; that windows here had lace and roller blinds is not (photographs 2714 and 2717).
 */
export function glassShader(glass: TextureSet | undefined, lace: TextureSet | undefined) {
  const maps = {
    uGlassN: { value: glass ? texture(glass.normal, false) : null },
    uLace: { value: lace ? texture(lace.color, true) : null },
  };
  return (s: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, maps);
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec4 aPane; attribute float aSeed; varying vec4 vPane; varying float vPaneSeed; varying vec3 vPaneN; varying vec2 vCell;",
      )
      .replace(
        "#include <fog_vertex>",
        /* glsl */ `#include <fog_vertex>
	vPane = aPane; vCell = uv; vPaneSeed = aSeed; vPaneN = normalize( mat3( modelMatrix ) * objectNormal );
	#ifdef USE_INSTANCING
		vPane.z = aPane.z >= 0.0 ? floor( aPane.z / 100.0 + 0.001 ) * 100.0 + mod( aPane.z, 100.0 ) * length( instanceMatrix[ 0 ].xyz ) : aPane.z; vPane.w *= length( instanceMatrix[ 1 ].xyz );
		vPaneN = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * objectNormal );
	#endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "void main() {",
        /* glsl */ `
uniform sampler2D uLace, uGlassN; uniform float uNight;
varying vec4 vPane; varying float vPaneSeed; varying vec3 vPaneN; varying vec2 vCell;
vec3 goods( vec2 q, float w, float seed, out float on ) {
	float id = floor( q.x / w ), x = ( fract( q.x / w ) - 0.5 ) * w, h = hash12( vec2( id, seed ) ), k = hash12( vec2( id + 9.0, seed ) ), c = hash12( vec2( id + 31.0, seed ) );
	float tall = 0.09 + 0.34 * h * h, half_ = w * ( 0.30 + 0.17 * k ), round_ = step( 0.45, k );
	float neck = round_ * smoothstep( tall * 0.72, tall, q.y ) * 0.55;
	on = step( 0.0, q.y ) * step( q.y, tall ) * step( abs( x ), half_ * ( 1.0 - neck ) ) * step( 0.12, h );
	vec3 col = c < 0.22 ? vec3( 0.34, 0.27, 0.16 ) : c < 0.42 ? vec3( 0.30, 0.09, 0.06 ) : c < 0.58 ? vec3( 0.10, 0.17, 0.13 ) : c < 0.76 ? vec3( 0.42, 0.40, 0.33 ) : c < 0.9 ? vec3( 0.12, 0.13, 0.19 ) : vec3( 0.40, 0.29, 0.09 );
	float turn = x / half_; col *= mix( 0.85 + 0.15 * step( 0.0, turn ), sqrt( max( 0.0, 1.0 - turn * turn ) ) * 0.8 + 0.25, round_ );
	float band = step( 0.28, q.y / tall ) * step( q.y / tall, 0.62 ) * step( 0.35, c ); return mix( col, vec3( 0.46, 0.43, 0.34 ) * ( 0.7 + 0.3 * k ), band * 0.8 );
}
// What stands in the window by trade, see STOCK in data/shops.ts. q is metres from the sill, top the height of the pane, far 1 for the row behind.
float box2( vec2 p, vec2 b, float r ) { vec2 d = abs( p ) - b + r; return length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 ) - r; }
vec3 cloth( float h ) { return h < 0.2 ? vec3( 0.05, 0.055, 0.08 ) : h < 0.4 ? vec3( 0.17, 0.13, 0.085 ) : h < 0.55 ? vec3( 0.33, 0.30, 0.24 ) : h < 0.7 ? vec3( 0.23, 0.05, 0.045 ) : h < 0.85 ? vec3( 0.08, 0.12, 0.09 ) : vec3( 0.20, 0.24, 0.30 ); }
vec3 stock( float T, vec2 q, float top, float far, float seed, out float on ) {
	on = 0.0; vec3 c = vec3( 0.0 );
	if ( T < 0.5 ) return goods( q, mix( 0.26, 0.33, far ), seed, on );
	if ( T < 1.5 ) {
		if ( far > 0.5 ) { float w = 0.46, id = floor( q.x / w ), h = hash12( vec2( id, seed ) ), x = fract( q.x / w ) - 0.5; on = step( abs( x ), 0.40 ) * step( mix( 0.25, 0.75, hash12( vec2( id + 5.0, seed ) ) ) * top, q.y ) * step( 0.3, h ); return cloth( hash12( vec2( id + 2.0, seed ) ) ) * ( 0.72 + 0.38 * sin( x * 34.0 + 2.0 * h ) ); }
		float w = 0.40, id = floor( q.x / w ), x = ( fract( q.x / w ) - 0.5 ) * w, h = hash12( vec2( id, seed ) );
		if ( h > 0.70 ) { float hat = min( length( vec2( x, max( q.y - 0.30, 0.0 ) * 0.85 ) ) - 0.085, box2( vec2( x, q.y - 0.295 ), vec2( 0.15, 0.008 ), 0.006 ) ), post = box2( vec2( x, q.y - 0.14 ), vec2( 0.008, 0.15 ), 0.004 ); on = step( min( hat, post ), 0.0 ); return hat < 0.0 ? cloth( h * 7.0 - 4.9 ) * ( 0.8 + 2.0 * max( 0.0, 0.1 - abs( x + 0.03 ) ) ) : vec3( 0.2, 0.13, 0.07 ); }
		float n = floor( q.y / 0.055 ), high = floor( 2.0 + 5.0 * h ); on = step( abs( x ), 0.17 - 0.012 * hash12( vec2( id * 9.0 + n, seed ) ) ) * step( n, high ) * step( 0.0, q.y ); return cloth( hash12( vec2( id * 7.0 + n, seed + 1.0 ) ) ) * ( 0.55 + 0.75 * sin( 3.1416 * fract( q.y / 0.055 ) ) );
	}
	if ( T < 2.5 ) {
		float tier = 0.40, row = floor( q.y / tier ), y = q.y - row * tier - 0.02, w = 0.17, id = floor( q.x / w ), x = ( fract( q.x / w ) - 0.5 ) * w, h = hash12( vec2( id + row * 13.0, seed ) ), tall = mix( 0.12, 0.27, step( 0.45, h ) );
		if ( row > 1.5 ) return c; if ( y < 0.0 ) { on = step( row, 1.5 ) * step( 0.5, row ); return vec3( 0.13, 0.09, 0.05 ); }
		float boot = min( box2( vec2( x + 0.022, y - tall * 0.5 ), vec2( 0.034, tall * 0.5 ), 0.012 ), box2( vec2( x + 0.002, y - 0.026 ), vec2( 0.066, 0.026 ), 0.022 ) ); on = step( boot, 0.0 ) * step( 0.1, h ); return ( h > 0.72 ? vec3( 0.16, 0.075, 0.035 ) : vec3( 0.03, 0.028, 0.027 ) ) * ( 1.0 + 5.0 * smoothstep( 0.02, 0.0, abs( x + 0.032 ) ) * step( h, 0.9 ) );
	}
	if ( T < 3.5 ) {
		if ( far > 0.5 ) return c; float rail = top * 0.52, h = hash12( vec2( seed, 3.0 ) ); on = step( q.y, rail + 0.012 ); if ( q.y > rail - 0.008 ) return vec3( 0.42, 0.29, 0.10 );
		vec3 dye = h < 0.4 ? vec3( 0.42, 0.39, 0.32 ) : h < 0.65 ? vec3( 0.25, 0.055, 0.045 ) : h < 0.85 ? vec3( 0.07, 0.13, 0.09 ) : vec3( 0.36, 0.30, 0.17 ); return dye * ( 0.74 + 0.30 * sin( q.x * 70.0 + 1.7 * sin( q.x * 11.0 + seed ) ) );
	}
	if ( T < 4.5 ) {
		if ( far > 0.5 ) { float w = 0.21, id = floor( q.x / w ), x = ( fract( q.x / w ) - 0.5 ) * w, h = hash12( vec2( id, seed ) ), tall = 0.27 + 0.06 * h; on = step( box2( vec2( x, q.y - tall * 0.5 - 0.06 ), vec2( 0.075, tall * 0.5 ), 0.03 ), 0.0 ); if ( q.y > tall + 0.015 ) return vec3( 0.05, 0.045, 0.04 ); float bit = hash12( floor( q * 46.0 ) + id ); vec3 sweet = h < 0.3 ? vec3( 0.40, 0.06, 0.05 ) : h < 0.55 ? vec3( 0.42, 0.33, 0.10 ) : h < 0.8 ? vec3( 0.45, 0.42, 0.36 ) : vec3( 0.12, 0.22, 0.10 ); return sweet * ( 0.5 + 0.7 * bit ) * ( 0.55 + 0.45 * sqrt( max( 0.0, 1.0 - pow( x / 0.075, 2.0 ) ) ) ); }
		float w = 0.27, row = floor( q.y / 0.115 ), shift = mod( row, 2.0 ) * 0.5, id = floor( q.x / w + shift ), x = ( fract( q.x / w + shift ) - 0.5 ) * w, y = q.y - row * 0.115, h = hash12( vec2( id + row * 5.0, seed ) ); if ( row > 1.5 ) return c; float loaf = box2( vec2( x, y - 0.052 ), vec2( 0.118, 0.052 ), 0.05 ); on = step( loaf, 0.0 ) * step( 0.12 + 0.35 * row, h ); return mix( vec3( 0.30, 0.15, 0.05 ), vec3( 0.44, 0.28, 0.12 ), smoothstep( 0.02, 0.09, y ) * h );
	}
	if ( T < 5.5 ) {
		if ( far > 0.5 ) { float w = 0.62, id = floor( q.x / w ), x = ( fract( q.x / w ) - 0.5 ) * w, y = q.y - 0.12, wide = 0.15 * sqrt( max( 0.0, 1.0 - pow( ( y - 0.17 ) / 0.19, 2.0 ) ) ); wide = max( wide, 0.028 * step( 0.30, y ) * step( y, 0.46 ) ); wide = max( wide, 0.06 * step( 0.0, y ) * step( y, 0.03 ) ); on = step( abs( x ), wide ); float k = mod( id + floor( seed ), 3.0 ); vec3 dye = k < 0.5 ? vec3( 0.55, 0.03, 0.03 ) : k < 1.5 ? vec3( 0.03, 0.32, 0.10 ) : vec3( 0.04, 0.10, 0.42 ); return y > 0.30 ? vec3( 0.22, 0.24, 0.24 ) : dye * ( 0.6 + 1.1 * smoothstep( 0.09, 0.0, length( vec2( x + 0.05, y - 0.22 ) ) ) ); }
		return goods( q * vec2( 1.0, 1.7 ), 0.12, seed + 3.0, on ) * vec3( 0.8, 0.9, 1.0 );
	}
	if ( T < 6.5 ) {
		float w = mix( 0.30, 0.36, far ), id = floor( q.x / w ), x = ( fract( q.x / w ) - 0.5 ) * w, h = hash12( vec2( id, seed ) ); vec2 p = far > 0.5 ? vec2( x, q.y - top * 0.68 - 0.12 * h ) : vec2( x, q.y - 0.10 );
		float d = h < 0.35 ? length( p ) - 0.10 : h < 0.7 ? box2( p, vec2( 0.085, 0.10 ), 0.02 ) : min( length( p * vec2( 1.0, 1.25 ) ) - 0.09, box2( p - vec2( 0.11, 0.03 ), vec2( 0.05, 0.012 ), 0.008 ) ); if ( far > 0.5 ) d = min( d, max( abs( p.x ) - 0.004, - p.y ) );
		on = step( d, 0.0 ) * step( 0.08, h ); vec3 metal = h > 0.55 ? vec3( 0.24, 0.24, 0.23 ) : h > 0.4 ? vec3( 0.32, 0.15, 0.06 ) : vec3( 0.06, 0.06, 0.062 ); return metal * ( 0.55 + 1.4 * smoothstep( 0.05, 0.0, abs( p.x + 0.035 ) ) );
	}
	if ( far > 0.5 ) { float w = 0.34, id = floor( q.x / w ), x = ( fract( q.x / w ) - 0.5 ) * w, h = hash12( vec2( id, seed ) ), len_ = mix( 0.35, 0.8, h ), y = ( top - q.y ) / len_; float wide = 0.11 * sin( 3.1416 * clamp( 0.12 + 0.8 * y, 0.0, 1.0 ) ); on = step( abs( x ), wide ) * step( y, 1.0 ) * step( 0.15, h ); return mix( vec3( 0.42, 0.33, 0.26 ), vec3( 0.36, 0.07, 0.055 ), smoothstep( - 0.03, 0.05, x + 0.05 * sin( q.y * 14.0 + h * 9.0 ) ) ); }
	{ float w = 0.24, id = floor( q.x / w ), x = ( fract( q.x / w ) - 0.5 ) * w, h = hash12( vec2( id, seed ) ); if ( q.y < 0.03 ) { on = step( 0.0, q.y ); return vec3( 0.45, 0.46, 0.45 ); } on = step( length( vec2( x, ( q.y - 0.055 ) * 2.2 ) ), 0.085 ) * step( 0.25, h ); return mix( vec3( 0.33, 0.06, 0.05 ), vec3( 0.42, 0.31, 0.25 ), step( 0.6, fract( h * 7.0 ) ) ); }
}
void main() {`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
{
	float kind = floor( vPane.z / 100.0 + 0.001 ); vec2 size = vec2( vPane.z - kind * 100.0, vPane.w ), P = vPane.xy * size;
	vec3 N = normalize( vPaneN ), R = normalize( cross( vec3( 0.0, 1.0, 0.0 ), N ) ), V = normalize( cameraPosition - vWorld );
	vec2 go = - vec2( dot( V, R ), V.y ) / max( dot( V, N ), 0.10 ); go = clamp( go, - 6.0, 6.0 );
	float trade = floor( vState.a / 100.0 + 0.001 ), house = vState.a - trade * 100.0, ha = hash12( vec2( house * 1.37 + 3.1, 7.7 ) ), wb = hash12( vec2( vPaneSeed, house ) ), wc = hash12( vec2( vPaneSeed + 17.3, house * 1.7 ) );
	// The room: where this line of sight meets a wall, floor or ceiling, lit only by its window.
	vec3 lo = vec3( - 1.1, - 0.85, 0.0 ), hi = vec3( size.x + 1.3, size.y + 0.6, kind == 1.0 ? 4.6 : kind == 3.0 ? 7.5 : 3.2 );
	float tx = abs( go.x ) < 1e-3 ? 1e3 : ( ( go.x > 0.0 ? hi.x : lo.x ) - P.x ) / go.x, ty = abs( go.y ) < 1e-3 ? 1e3 : ( ( go.y > 0.0 ? hi.y : lo.y ) - P.y ) / go.y, t = min( min( tx, ty ), hi.z );
	vec3 paper = ha < 0.35 ? vec3( 0.34, 0.27, 0.18 ) : ha < 0.7 ? vec3( 0.22, 0.27, 0.22 ) : vec3( 0.30, 0.18, 0.15 );
	if ( ty <= t ) paper = go.y > 0.0 ? vec3( 0.42, 0.40, 0.35 ) : vec3( 0.16, 0.11, 0.07 );
	vec3 inside = paper * 0.16 / ( 1.0 + 0.6 * t * t ) + 0.0025, lampOn = inside * 9.0; float glow = 1.0;
	if ( kind == 1.0 ) {
		// Shop: shelves on the back wall, and in the window whatever the shopkeeper of that year dealt in.
		vec2 q = P + go * 1.5; float shelf = mod( q.y + 0.2, 0.42 ), on = 0.0; vec3 g = goods( vec2( q.x + floor( ( q.y + 0.2 ) / 0.42 ) * 3.7, shelf - 0.03 ), 0.17, vPaneSeed + 5.0 + floor( ( q.y + 0.2 ) / 0.42 ), on );
		float shelves = step( q.y, 1.9 ) * ( trade == 3.0 || trade == 7.0 ? 0.0 : 1.0 ); inside = mix( inside, vec3( 0.05, 0.035, 0.022 ), step( shelf, 0.03 ) * shelves * 0.8 ); inside = mix( inside, g * 0.16, on * shelves );
		for ( int k = 1; k >= 0; k -- ) { float z = 0.22 + 0.34 * float( k ); q = P + go * z; g = stock( trade, q - vec2( 0.0, 0.01 + 0.10 * float( k ) ), size.y, float( k ), ( trade == 3.0 ? house : vPaneSeed ) + float( k ) * 13.0, on ); inside = mix( inside, g * ( k == 0 ? 0.62 : 0.42 ), on ); if ( q.y < 0.01 + 0.10 * float( k ) ) inside = vec3( 0.13, 0.10, 0.07 ) * ( k == 0 ? 0.7 : 0.45 ); }
		lampOn = inside * 5.0;
	} else if ( kind == 3.0 ) {
		// Offices: hung ceilings with rows of tube lights, and blinds let down bay by bay.
		float bay = floor( vCell.x ), room = floor( bay / 4.0 ), hb = hash12( vec2( bay, vPaneSeed ) ), hc = hash12( vec2( bay + 11.0, vPaneSeed + 3.0 ) ), lit = step( 0.38, hash12( vec2( room + 5.0, vPaneSeed + 7.0 ) ) ); vec2 q = P + go * t;
		inside = ( ty <= t ? ( go.y > 0.0 ? vec3( 0.50 ) : vec3( 0.14, 0.13, 0.13 ) ) : vec3( 0.42, 0.40, 0.36 ) ) * ( 0.045 + 0.13 * lit ) / ( 1.0 + 0.05 * t * t );
		float tube = go.y > 0.0 && ty <= t ? step( abs( fract( q.x / 2.4 ) - 0.5 ), 0.25 ) * step( abs( fract( t / 1.8 ) - 0.5 ), 0.09 ) : 0.0; inside += tube * lit * 0.75;
		q = P + go * 0.06; float drop = hb < 0.45 ? 0.0 : hb < 0.75 ? 0.15 + 0.5 * hc : 1.0, blind = step( 1.0 - q.y / size.y, drop ); inside = mix( inside, vec3( 0.44, 0.43, 0.40 ) * ( 0.9 + 0.1 * hc ), blind * 0.85 );
		lampOn = inside * ( 1.0 + 2.5 * lit ); glow = lit * step( 0.35, hash12( vec2( room, vPaneSeed + 23.0 ) ) );
	} else {
		vec2 q = P + go * 0.075, u = q / size; float net = ha < 0.74 ? step( wb, 0.88 ) : step( wb, 0.35 ), side = abs( u.x - 0.5 ) * 2.0;
		float gap = wc < 0.42 ? - 0.1 : mix( 0.66, 0.05, smoothstep( 0.15, 1.0, u.y ) ), fold = 0.80 + 0.20 * sin( q.x * 58.0 + 2.2 * sin( q.y * 2.3 + wb * 6.0 ) + wb * 20.0 ); vec4 lace = texture2D( uLace, q / 0.6 );
		float cover = net * smoothstep( gap - 0.02, gap + 0.04, side ) * ( 0.62 + 0.38 * lace.a ); vec3 cloth = vec3( 0.47, 0.45, 0.40 ) * lace.rgb * fold;
		inside = mix( inside, cloth, cover ); lampOn = mix( lampOn, vec3( 0.55, 0.50, 0.40 ), cover );
		q = P + go * 0.045; float drop = wc > 0.30 ? 0.10 + 0.55 * wb * wb : 0.0, y = 1.0 - q.y / size.y, blind = step( y, drop ); vec3 roller = ha < 0.45 ? vec3( 0.46, 0.41, 0.30 ) : ha < 0.75 ? vec3( 0.42, 0.40, 0.35 ) : vec3( 0.09, 0.16, 0.10 );
		roller *= 1.0 - 0.35 * smoothstep( drop - 0.035, drop - 0.02, y ); inside = mix( inside, roller, blind ); lampOn = mix( lampOn, roller * 1.5, blind );
		glow = step( wb, 0.62 );
	}
	// Glass takes a little of the light each way, and the frame shades what is behind it.
	diffuseColor.rgb = inside * 0.82 * ( kind == 3.0 ? vTint.rgb : vec3( 0.95, 1.0, 0.97 ) );
	totalEmissiveRadiance += uNight * uLamp * glow * lampOn * vec3( 1.0, 0.60, 0.26 ) * 0.55;
	vec2 tilt = ( vec2( hash12( floor( vCell ) + vPaneSeed ), hash12( floor( vCell ) + vPaneSeed + 41.0 ) ) - 0.5 ) * 0.045 + ( texture2D( uGlassN, P * 0.9 + vPaneSeed ).xy * 2.0 - 1.0 ) * 0.09;
	normal = normalize( normal + ( viewMatrix * vec4( R * tilt.x + vec3( 0.0, tilt.y, 0.0 ), 0.0 ) ).xyz );
}`,
      );
  };
}
