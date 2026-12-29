import * as THREE from "three";

import { place } from "../../engine/files";
import { G, share } from "../../engine/globals";
import { sendPicture } from "../../engine/upload";
import { MAP, MAP_PARS } from "../today/roads";

/**
 * The ground material. One picture of the plan (see scripts/ground_plan.py) says how far each point is from the street line and from the
 * nearest wall, and which street or yard it is in. A small table, rewritten when the year changes, says what each street is paved with.
 * From those the shader lays the surface, the wheel ruts, the gutter, puddles, weeds at the walls and trodden snow.
 */
export const LAYERS = [
  "road-dirt",
  "road-mud",
  "macadam",
  "cobble-gutter",
  "granite-setts",
  "asphalt-old",
  "asphalt-new",
  "concrete-walk",
  "plank-walk",
  "kerb-stone",
  "yard-earth",
  "grass-rough",
  "wharf-planks",
  "snow",
  "snow-packed-road",
] as const;
export type LayerName = (typeof LAYERS)[number];
export const layer = (n: LayerName) => LAYERS.indexOf(n);
/** Laid in a pattern, so they are not turned or shifted to hide repeats. */
const PATTERNED: LayerName[] = [
  "granite-setts",
  "concrete-walk",
  "plank-walk",
  "wharf-planks",
  "kerb-stone",
];
/** Used until the packed textures are there: linear colour and roughness. */
const PLAIN: Record<LayerName, [number, number, number, number]> = {
  "road-dirt": [0.17, 0.135, 0.1, 0.95],
  "road-mud": [0.085, 0.064, 0.046, 0.7],
  macadam: [0.2, 0.185, 0.165, 0.92],
  "cobble-gutter": [0.16, 0.15, 0.14, 0.8],
  "granite-setts": [0.19, 0.185, 0.18, 0.75],
  "asphalt-old": [0.09, 0.09, 0.092, 0.88],
  "asphalt-new": [0.045, 0.045, 0.048, 0.85],
  "concrete-walk": [0.36, 0.345, 0.32, 0.88],
  "plank-walk": [0.22, 0.18, 0.135, 0.85],
  "kerb-stone": [0.24, 0.235, 0.225, 0.8],
  "yard-earth": [0.115, 0.095, 0.072, 0.96],
  "grass-rough": [0.09, 0.115, 0.045, 0.95],
  "wharf-planks": [0.19, 0.165, 0.135, 0.85],
  snow: [0.82, 0.85, 0.9, 0.7],
  "snow-packed-road": [0.62, 0.62, 0.62, 0.65],
};

/** One row of the table. */
export interface Paving {
  main: LayerName;
  /** Under the wheels, and along the edge. */
  rut: LayerName;
  edge: LayerName;
  walk: LayerName;
  kerb: LayerName;
  /** 0..1 depth of ruts, share of standing water, muck and dung. */
  ruts: number;
  wet: number;
  muck: number;
  half: number;
  /** Direction the street runs, radians from east, for setts and planks. */
  angle: number;
  /** Width of the raised walk, 0 for none, and of the gutter. */
  walkWidth: number;
  gutter: number;
  /** Walk raised behind a kerb. Otherwise it is a path level with the road. */
  raised: boolean;
  /** Rough stone drain down the middle of a lane, 0..1. */
  drain: number;
}

const COLS = 4,
  ROWS = 256;
export class PavingTable {
  readonly data = new Float32Array(COLS * ROWS * 4);
  readonly tex: THREE.DataTexture;
  constructor() {
    this.tex = new THREE.DataTexture(this.data, COLS, ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
  }
  set(row: number, p: Paving) {
    this.data.set(
      [
        layer(p.main),
        layer(p.rut),
        layer(p.edge),
        layer(p.walk),
        p.half,
        p.ruts,
        p.angle,
        p.walkWidth,
        p.wet,
        p.muck,
        p.gutter,
        layer(p.kerb),
        p.raised ? 1 : 0,
        p.drain,
        0,
        0,
      ],
      row * COLS * 4,
    );
    this.tex.needsUpdate = true;
  }
}

/** Colour and roughness in one texture array, normal, height and shade in another. */
export function pavingArrays(base: string, size = 1024) {
  const n = LAYERS.length,
    make = (px: number, srgb: boolean) => {
      const t = new THREE.DataArrayTexture(new Uint8Array(px * px * 4 * n), px, px, n);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 8;
      return t;
    };
  const a = make(4, true),
    b = make(4, false),
    c = new THREE.Color();
  LAYERS.forEach((l, i) => {
    const p = PLAIN[l];
    c.setRGB(p[0], p[1], p[2]).convertLinearToSRGB();
    for (let k = 0; k < 16; k++) {
      (a.image.data as Uint8Array).set(
        [c.r * 255, c.g * 255, c.b * 255, p[3] * 255],
        (i * 16 + k) * 4,
      );
      (b.image.data as Uint8Array).set([128, 128, 128, 255], (i * 16 + k) * 4);
    }
  });
  a.needsUpdate = b.needsUpdate = true;
  const tile = { value: LAYERS.map(() => new THREE.Vector4(2.5, 2.5, 0, 0)) },
    A = { value: a as THREE.Texture },
    B = { value: b as THREE.Texture };
  LAYERS.forEach((l, i) => {
    tile.value[i].z = PATTERNED.includes(l) ? 0 : 1;
  });
  const pixels = async (url: string) => {
    const r = await fetch(place(url));
    if (!r.ok || !r.headers.get("content-type")?.startsWith("image")) throw new Error(`No ${url}`);
    const im = await createImageBitmap(await r.blob(), {
        colorSpaceConversion: "none",
        premultiplyAlpha: "none",
      }),
      k = Math.min(1, size / im.width),
      c2 = new OffscreenCanvas(im.width * k, im.height * k).getContext("2d", {
        willReadFrequently: true,
      })!;
    c2.drawImage(im, 0, 0, c2.canvas.width, c2.canvas.height);
    im.close();
    return c2.getImageData(0, 0, c2.canvas.width, c2.canvas.height);
  };
  const ready = (async () => {
    const info: { layers: { name: string; tile: [number, number] }[] } = await fetch(
      `${base}ground.json`,
    ).then((r) => {
      if (!r.ok || !r.headers.get("content-type")?.includes("json"))
        throw new Error("No packed ground textures");
      return r.json();
    });
    const [col, rel, sur] = await Promise.all(
        ["color", "relief", "surface"].map((f) => pixels(`${base}ground-${f}.webp`)),
      ),
      px = col.width,
      big = make(px, true),
      rough = make(px, false),
      da = big.image.data as Uint8Array,
      db = rough.image.data as Uint8Array;
    LAYERS.forEach((l, i) => {
      const at = Math.max(
          0,
          info.layers.findIndex((v) => v.name === l),
        ),
        from = at * px * px * 4,
        to = i * px * px * 4;
      tile.value[i].x = info.layers[at].tile[0];
      tile.value[i].y = info.layers[at].tile[1];
      // Pictures are stored top row first; textures start at the bottom.
      for (let y = 0; y < px; y++)
        for (
          let x = 0, s = from + (px - 1 - y) * px * 4, d = to + y * px * 4;
          x < px;
          x++, s += 4, d += 4
        ) {
          da[d] = col.data[s];
          da[d + 1] = col.data[s + 1];
          da[d + 2] = col.data[s + 2];
          da[d + 3] = sur.data[s + 1];
          db[d] = rel.data[s];
          db[d + 1] = rel.data[s + 1];
          db[d + 2] = rel.data[s + 2];
          db[d + 3] = sur.data[s];
        }
    });
    sendPicture(big).needsUpdate = sendPicture(rough).needsUpdate = true;
    A.value = big;
    B.value = rough;
    a.dispose();
    b.dispose();
  })().catch((e) => console.warn(String(e)));
  return { A, B, tile, ready };
}

const VERT = /* glsl */ `
attribute float aZone;
uniform highp sampler2D uTable;
varying vec3 vWorld;
varying vec2 vAlong;
flat varying float vZone;
`;
/** Footways are built for every street. Those not raised in this year sink out of sight and the ground shader draws the path instead. */
const VERT_RAISE = /* glsl */ `
if ( aZone > - 0.5 ) transformed.y -= 0.7 * ( 1.0 - texelFetch( uTable, ivec2( 3, int( mod( aZone, 1000.0 ) + 0.5 ) ), 0 ).x );
`;
const VERT_MAIN = /* glsl */ `
vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vZone = aZone;
vAlong = uv;
`;

const PARS = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uGA, uGB;
uniform vec4 uTile[ ${LAYERS.length} ];
uniform highp sampler2D uTable;
uniform sampler2D uPlan;
uniform vec4 uPlanBox;
uniform float uTime, uSnow, uWet;
varying vec3 vWorld;
varying vec2 vAlong;
flat varying float vZone;
float hash12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float vnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash12( i ), hash12( i + vec2( 1, 0 ) ), f.x ), mix( hash12( i + vec2( 0, 1 ) ), hash12( i + 1.0 ), f.x ), f.y ); }
float cloud( vec2 p ) { return vnoise( p ) * 0.5 + vnoise( p * 2.17 + 9.1 ) * 0.3 + vnoise( p * 4.9 + 3.7 ) * 0.2; }
${MAP_PARS}
struct Lay { vec3 c; float rough; vec2 n; float h; float ao; };
mat2 turn( float a ) { float c = cos( a ), s = sin( a ); return mat2( c, s, - s, c ); }
Lay lay( float id, vec2 p, float angle ) {
	int k = int( id + 0.5 );
	vec4 t = uTile[ k ];
	mat2 m = turn( - angle );
	vec2 q = ( m * p ) / t.xy, gx = dFdx( q ), gy = dFdy( q );
	vec4 a = textureGrad( uGA, vec3( q, id ), gx, gy ), b = textureGrad( uGB, vec3( q, id ), gx, gy );
	vec2 n = ( b.xy * 2.0 - 1.0 ) * m;
	if ( t.z > 0.5 ) {
		// A second copy, turned and shifted, takes over in patches so the eye finds no repeat.
		mat2 m2 = turn( 3.14159 ) * m;
		float w = smoothstep( 0.42, 0.58, cloud( p * 0.31 + id * 7.3 ) + ( b.z - 0.5 ) * 0.25 );
		if ( w > 0.01 ) {
			vec2 q2 = ( m2 * p ) / ( t.xy * 1.13 ) + 0.37;
			vec4 a2 = textureGrad( uGA, vec3( q2, id ), m2 * dFdx( p ) / t.xy, m2 * dFdy( p ) / t.xy ), b2 = textureGrad( uGB, vec3( q2, id ), m2 * dFdx( p ) / t.xy, m2 * dFdy( p ) / t.xy );
			a = mix( a, a2, w ); b = mix( b, b2, w ); n = mix( n, ( b2.xy * 2.0 - 1.0 ) * m2, w );
		}
	}
	return Lay( a.rgb, a.a, n, b.z, b.w );
}
Lay over( Lay a, Lay b, float w ) {
	// The higher of the two shows first, so stones stand out of the mud.
	float k = smoothstep( 0.0, 1.0, clamp( w * 1.6 - 0.3 + ( b.h - a.h ) * 0.9 * ( 1.0 - abs( w * 2.0 - 1.0 ) ), 0.0, 1.0 ) );
	return Lay( mix( a.c, b.c, k ), mix( a.rough, b.rough, k ), mix( a.n, b.n, k ), mix( a.h, b.h, k ), mix( a.ao, b.ao, k ) );
}
vec4 row( float z, int col ) { return texelFetch( uTable, ivec2( col, int( z + 0.5 ) ), 0 ); }
vec3 plan( vec2 p ) { return texture2D( uPlan, ( p - uPlanBox.xy ) * uPlanBox.zw ).rgb; }
float line( vec2 p ) { return ( plan( p ).r * 255.0 - 128.0 ) / 8.0; }
float zoneAt( vec2 p ) { vec2 s = vec2( textureSize( uPlan, 0 ) ); return texelFetch( uPlan, ivec2( clamp( ( p - uPlanBox.xy ) * uPlanBox.zw, 0.0, 0.9999 ) * s ), 0 ).b * 255.0; }
vec2 gSlope; float gPuddle, gShade, gDull;
// Asphalt. Most of it is sound and bleached grey, some stretches are old and cracked, and here and there a strip was cut open for a pipe and filled again, darker.
Lay tar( vec2 p, float angle, float seed, float n1 ) {
	float worn = smoothstep( 0.50, 0.72, cloud( p * 0.047 + seed * 3.1 ) );
	Lay s = lay( float( ${LAYERS.indexOf("asphalt-new")} ), p, angle ); s.c = s.c * 1.2 + vec3( 0.036, 0.0355, 0.0345 ) * ( 0.7 + 0.6 * n1 ) + 0.018 * ( vnoise( p * 41.0 ) - 0.5 );
	if ( worn > 0.01 ) s = over( s, lay( float( ${LAYERS.indexOf("asphalt-old")} ), p, angle ), worn * 0.78 );
	vec2 q = turn( - angle ) * p, cell = vec2( 6.7, 14.3 ), id = floor( q / cell ), f = q - ( id + 0.5 ) * cell; float h = hash12( id * 1.7 + seed ), g = hash12( id + 19.3 );
	if ( h > 0.58 ) {
		vec2 size = g > 0.55 ? vec2( 0.42, 6.4 ) : vec2( 0.8 + 1.5 * g, 1.2 + 2.6 * g ), b = abs( f - ( vec2( g, h ) - 0.5 ) * 1.2 ) - size;
		float e = max( b.x, b.y ) + ( vnoise( p * 3.1 ) - 0.5 ) * 0.10;
		s.c = mix( s.c, vec3( 0.050, 0.0495, 0.049 ) * ( 0.8 + 0.4 * n1 ), 0.72 * ( 1.0 - smoothstep( - 0.03, 0.03, e ) ) ); s.c *= 1.0 - 0.4 * exp( - e * e / 0.0011 );
	}
	return s;
}
`;

const COLOUR = /* glsl */ `
{
	vec2 p = vec2( vWorld.x, - vWorld.z );
	gSlope = vec2( 0.0 ); gPuddle = 0.0; gShade = 1.0; gDull = 0.0;
	float n1 = cloud( p * 0.42 ), n2 = cloud( p * 1.7 + 31.0 ), grit = vnoise( p * 23.0 );
	vec3 here = plan( p );
	float d = ( here.r * 255.0 - 128.0 ) / 8.0, wall = here.g * 255.0 / 32.0;
	bool made = vZone > -0.5;
	float zone = made ? mod( vZone, 1000.0 ) : zoneAt( p + ( vec2( n2, grit ) - 0.5 ) * 0.5 );
	// Outside what the plans cover, today's map has the roads. Past the rim of the plan its picture repeats the last row, so there the ground counts as grass.
	float open = 0.0, edge = - 16.0, wide = 1.0; vec2 rim = ( p - uPlanBox.xy ) * uPlanBox.zw;
	if ( uToday > 0.5 && ! made ) { bool off = min( min( rim.x, rim.y ), min( 1.0 - rim.x, 1.0 - rim.y ) ) < 0.004; if ( off ) { zone = 253.0; d = - 16.0; wall = 8.0; } edge = roadEdge( p ); wide = max( fwidth( edge ), 0.03 ); open = off || ( zone > 252.5 && zone < 253.5 ) || zone > 254.5 ? smoothstep( - 2.0, - 3.5, d ) : 0.0; }
	vec4 A = row( zone, 0 ), B = row( zone, 1 ), C = row( zone, 2 ), D = row( zone, 3 );
	Lay s;
	if ( made && vZone >= 1000.0 ) { s = lay( C.w, vAlong, 0.0 ); s.c *= 0.85 + 0.3 * hash12( vec2( floor( vAlong.x * 0.9 ), zone ) ); }
	else if ( made ) {
		s = lay( A.w, p, B.z );
		s.c *= 0.86 + 0.28 * n1;
		// Mud carried up from the road, and the dark edge along the walls.
		float tread = C.y * ( 0.35 * smoothstep( 0.45, 0.8, n2 ) + 0.5 * smoothstep( B.w - 0.5, B.w, d ) );
		s.c = mix( s.c, vec3( 0.10, 0.078, 0.058 ), 0.55 * tread );
		s.c *= 0.72 + 0.28 * smoothstep( 0.0, 0.35, wall );
	} else if ( zone > 0.5 && zone < 200.0 ) {
		float half_ = B.x, ground = B.w, e = d - ground; bool tarred = abs( A.x - ${LAYERS.indexOf("asphalt-old")}.0 ) < 0.5;
		if ( tarred ) { s = tar( p, B.z, zone, n1 ); s.c *= 1.0 - 0.14 * exp( - pow( ( abs( half_ - d ) - 2.1 ) / 0.45, 2.0 ) ) * step( 3.4, half_ ) * ( 0.4 + 0.6 * n2 ); } else s = lay( A.x, p, B.z );
		s.c *= 0.82 + 0.36 * n1;
		// Wheels: one pair of ruts on each side of a street, one pair in the middle of a lane.
		float wob = ( cloud( p * 0.11 + 5.0 ) - 0.5 ) * 0.7, r1, r2;
		if ( half_ > 3.4 ) { r1 = e - 1.05 + wob; r2 = e - 2.45 + wob; } else { r1 = half_ - d - 0.72 + wob * 0.4; r2 = 9.0; }
		float g1 = exp( - r1 * r1 / 0.030 ), g2 = exp( - r2 * r2 / 0.030 ), rut = max( g1, g2 );
		float broken = smoothstep( 0.25, 0.6, cloud( p * 0.21 + 77.0 ) );
		// Dry earth keeps pale and hard with a few damp hollows; rain turns the wheel tracks to mud.
		float churn = B.y * mix( 0.30, 1.0, uWet ) * smoothstep( - 0.2, 0.4, e ) * ( rut * ( 0.45 + 0.55 * broken ) + 0.45 * smoothstep( 0.52, 0.78, n2 ) );
		if ( churn > 0.01 ) s = over( s, lay( A.y, p, B.z ), clamp( churn, 0.0, 1.0 ) );
		vec2 up = vec2( line( p + vec2( 0.4, 0.0 ) ) - line( p - vec2( 0.4, 0.0 ) ), line( p + vec2( 0.0, 0.4 ) ) - line( p - vec2( 0.0, 0.4 ) ) ) / 0.8;
		gSlope += up * B.y * 0.05 * ( g1 * r1 + g2 * r2 * step( r2, 8.0 ) ) / 0.030 * ( half_ > 3.4 ? 1.0 : -1.0 ) * ( 0.5 + 0.5 * broken );
		s.c *= 1.0 + 0.10 * B.y * ( 1.0 - uWet ) * rut * broken;
		if ( ground > 0.0 && D.x < 0.5 ) { Lay w = lay( A.w, p + 2.7, B.z ); w.c *= 0.98 + 0.14 * n1; s = over( s, w, 1.0 - smoothstep( - 0.25, 0.10, e + ( n2 - 0.5 ) * 0.5 ) ); }
		if ( D.y > 0.0 ) {
			// Rain finds its way down the middle of the lane, between stones.
			float mid_ = half_ - d + ( cloud( p * 0.35 + 3.0 ) - 0.5 ) * 1.2, bed = exp( - mid_ * mid_ / 0.10 ) * D.y, trickle = exp( - mid_ * mid_ / 0.016 ) * D.y;
			Lay w = lay( float( ${LAYERS.indexOf("cobble-gutter")} ), p * 0.8, B.z + 0.7 ); w.c *= 0.55 + 0.5 * n2;
			s = over( s, w, clamp( bed * 0.75 + 0.3 * smoothstep( 0.55, 0.8, cloud( p * 0.9 + 21.0 ) ) * D.y, 0.0, 1.0 ) );
			s.c *= 1.0 - 0.5 * trickle; s.rough = mix( s.rough, 0.3, trickle * 0.7 );
		}
		// Gutter beside the kerb or the house fronts.
		if ( C.z > 0.0 ) { float gut = ( 1.0 - smoothstep( C.z * 0.75, C.z, e + ( n2 - 0.5 ) * 0.12 ) ) * ( D.x > 0.5 || ground <= 0.0 ? 1.0 : smoothstep( - 0.08, 0.1, e ) ); if ( gut > 0.01 && ! ( tarred && abs( A.z - A.x ) < 0.5 ) ) s = over( s, lay( A.z, p, B.z ), gut ); s.c *= 1.0 - 0.18 * gut * ( 1.0 - smoothstep( 0.0, 0.25, abs( e - C.z * 0.45 ) ) ); }
		// Dung, straw and grit where the horses go, between the ruts.
		float path = exp( - pow( ( half_ > 3.4 ? e - 1.75 + wob : half_ - d ) / 0.5, 2.0 ) );
		float muck = C.y * smoothstep( 0.60, 0.82, cloud( p * 2.3 + 11.0 ) + 0.16 * path );
		s.c = mix( s.c, mix( vec3( 0.075, 0.052, 0.028 ), vec3( 0.21, 0.165, 0.085 ), grit ), 0.7 * muck ); s.rough = mix( s.rough, 0.95, muck );
		float low = 0.5 * rut * B.y + 0.22 * ( 1.0 - smoothstep( 0.0, 0.6, e ) ) - 0.55 * ( s.h - 0.5 ) + 0.5 * n1 - 0.25;
		gPuddle = smoothstep( 0.30, 0.36, low * 0.8 + 0.55 * ( C.x * mix( 0.1, 1.0, uWet ) + uWet * 0.6 ) - 0.32 ) * step( 0.02, C.x + uWet );
		s.c *= 0.8 + 0.2 * smoothstep( 0.0, 0.5, wall );
	} else if ( zone > 249.5 && zone < 252.5 || zone > 253.5 && zone < 254.5 ) {
		// Quays and paved lots.
		if ( abs( A.x - ${LAYERS.indexOf("asphalt-old")}.0 ) < 0.5 ) s = tar( p, 0.524, zone, n1 ); else s = lay( A.x, p, B.z ); s.c *= 0.75 + 0.45 * n1; if ( zone > 253.0 ) s.c *= 0.62; if ( zone > 251.5 && zone < 252.5 ) s.c = mix( s.c, s.c * vec3( 0.62, 0.61, 0.60 ), 0.6 * smoothstep( 0.55, 0.8, n2 ) );
	} else {
		// Yards: trodden earth, cinders by the doors, grass where nobody walks.
		s = lay( A.x, p, 0.0 );
		s.c *= 0.78 + 0.42 * n1;
		float green = ( zone > 252.5 && zone < 253.5 ? 1.35 : zone > 200.0 ? 0.85 : 0.10 ) + 0.9 * ( n1 - 0.45 ) + 0.30 * smoothstep( 1.0, 4.0, wall ) - 0.35 * smoothstep( 0.5, 0.75, n2 );
		green = max( green, 0.55 * ( 1.0 - smoothstep( 0.05, 0.32, wall + ( grit - 0.5 ) * 0.2 ) ) * step( 0.45, n2 ) ) * A.w;
		if ( green > 0.02 ) s = over( s, lay( A.z, p, 0.7 ), clamp( green, 0.0, 1.0 ) );
		s.c *= 0.72 + 0.28 * smoothstep( 0.0, 0.6, wall );
		gPuddle = smoothstep( 0.62, 0.68, n1 * 0.7 + 0.6 * uWet - 0.25 - 0.3 * ( s.h - 0.5 ) + C.x * 0.3 );
	}
	if ( ! made && ( zone < 0.5 || zone > 249.5 ) && zone != 251.0 ) {
		float lean = 1.0 - normalize( ( vec4( vNormal, 0.0 ) * viewMatrix ).xyz ).y, bank = smoothstep( 0.035, 0.085, lean + ( n2 - 0.5 ) * 0.03 ) * ( zone > 249.5 ? 1.0 : 0.0 );
		if ( bank > 0.01 ) {
			// Beds of dark slate, broken in thin sheets along the slope, with yellowed grass wherever it can hold.
			vec2 q = vec2( ( vWorld.x - vWorld.z ) * 0.34, vWorld.y * 1.9 + ( n1 - 0.5 ) * 0.9 );
			Lay w = lay( float( ${LAYERS.indexOf("macadam")} ), q * 1.3, 0.35 ); float bed = vnoise( q * vec2( 1.7, 5.3 ) ); w.c = mix( vec3( 0.075, 0.068, 0.066 ), vec3( 0.20, 0.165, 0.135 ), bed ) * ( 0.55 + 0.9 * w.h );
			Lay g = lay( A.z, p, 0.7 ); g.c = g.c * vec3( 1.06, 0.96, 0.76 );
			w = over( w, g, clamp( 1.15 - 2.6 * smoothstep( 0.10, 0.45, lean ) + 1.3 * ( n1 - 0.5 ) + 0.5 * ( n2 - 0.5 ), 0.0, 1.0 ) );
			s = over( s, w, bank );
		}
	}
	if ( open > 0.0 ) {
		float way = open * smoothstep( - wide, wide, edge ); if ( way > 0.0 ) { Lay w = tar( p, 0.524, 7.0, n1 ); s = Lay( mix( s.c, w.c, way ), mix( s.rough, w.rough, way ), mix( s.n, w.n, way ), mix( s.h, w.h, way ), mix( s.ao, w.ao, way ) ); gPuddle *= 1.0 - way; }
	}
	// Grass and tar swallow the light that skims them towards the sun.
	if ( ! made && ( zone > 250.5 || ( zone < 249.5 && abs( A.x - ${LAYERS.indexOf("asphalt-old")}.0 ) < 0.5 ) ) ) gDull = ( 1.0 - uWet ) * ( 1.0 - uSnow );
	float damp = clamp( uWet + C.x * 0.6 * smoothstep( 0.35, 0.65, n1 ), 0.0, 1.0 );
	s.c *= 1.0 - 0.42 * damp; s.rough = mix( s.rough, s.rough * 0.55, damp );
	if ( uSnow > 0.0 ) {
		bool road = ! made && zone > 0.5 && zone < 200.0;
		Lay w = lay( float( ${LAYERS.indexOf("snow")} ), p, 0.0 );
		if ( road ) { float worn = smoothstep( B.w + 0.2, B.w + 1.1, d + ( n2 - 0.5 ) ) ; w = over( w, lay( float( ${LAYERS.indexOf("snow-packed-road")} ), p, B.z ), worn ); w.c = mix( w.c, s.c * 0.8 + 0.12, worn * 0.35 * smoothstep( 0.45, 0.8, n2 ) ); }
		else if ( made ) { w.c = mix( w.c, vec3( 0.52, 0.51, 0.50 ), 0.5 * n2 ); }
		else w.c = mix( w.c, vec3( 0.55, 0.53, 0.50 ), 0.35 * ( 1.0 - smoothstep( 0.0, 1.4, wall ) ) );
		float k = uSnow * ( made && vZone >= 1000.0 ? 0.5 : 1.0 ) * smoothstep( 0.02, 0.2, 0.95 - 0.35 * ( s.h - 0.5 ) - 0.25 * n2 );
		s = Lay( mix( s.c, w.c, k ), mix( s.rough, w.rough, k ), mix( s.n, w.n, k ), w.h, mix( s.ao, w.ao, k ) );
		gPuddle *= 1.0 - k;
	}
	s.c = mix( s.c, s.c * 0.42, gPuddle );
	gShade = mix( s.ao, 1.0, gPuddle );
	gSlope += s.n * ( 1.0 - gPuddle ) * 1.05;
	gSlope *= 1.0 - gPuddle;
	if ( uSheet.w > 0.0 && open > 0.0 ) { vec4 plan = planSheet( p, edge, n2 ); plan.a *= open; s.c = mix( s.c, plan.rgb, plan.a ); gSlope *= 1.0 - plan.a; gShade = mix( gShade, 1.0, plan.a ); s.rough = mix( s.rough, 0.9, plan.a ); gPuddle *= 1.0 - plan.a; }
	diffuseColor.rgb = s.c;
	diffuseColor.a = mix( s.rough, 0.06, gPuddle );
}
`;

const NORMAL = /* glsl */ `
{
	vec3 w = transformNormalByInverseViewMatrix( normal, viewMatrix );
	#ifndef GROUND_SIDE
	if ( w.y > 0.35 ) {
	#endif
		vec3 east = normalize( vec3( 1.0, 0.0, 0.0 ) - w * w.x ), north = normalize( cross( w, east ) );
		w = normalize( w + east * gSlope.x + north * gSlope.y );
		normal = normalize( ( viewMatrix * vec4( w, 0.0 ) ).xyz );
	#ifndef GROUND_SIDE
	}
	#endif
}
`;

export type GroundUniforms = ReturnType<typeof pavingArrays> & {
  plan: { value: THREE.Texture | null };
  box: { value: THREE.Vector4 };
  table: { value: THREE.Texture };
};

export function groundMaterial(u: GroundUniforms) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(
      s.uniforms,
      { uGA: u.A, uGB: u.B, uTile: u.tile, uPlan: u.plan, uPlanBox: u.box, uTable: u.table },
      MAP,
    );
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT_RAISE}`)
      .replace("#include <fog_vertex>", `#include <fog_vertex>\n${VERT_MAIN}`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${PARS}`)
      .replace("#include <color_fragment>", COLOUR)
      .replace(
        "#include <roughnessmap_fragment>",
        "float roughnessFactor = diffuseColor.a; diffuseColor.a = 1.0;",
      )
      .replace("#include <normal_fragment_maps>", NORMAL)
      .replace(
        "#include <lights_physical_fragment>",
        "#include <lights_physical_fragment>\nmaterial.specularF90 = mix( 1.0, 0.16, gDull ); material.specularColor *= 1.0 - 0.6 * gDull;",
      )
      .replace(
        "#include <aomap_fragment>",
        "#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gShade; reflectedLight.directDiffuse *= mix( 1.0, gShade, 0.45 );",
      );
  };
  m.customProgramCacheKey = () => "ground";
  return m;
}
export { G };
