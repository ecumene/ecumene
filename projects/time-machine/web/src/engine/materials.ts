import * as THREE from "three";

import { place } from "./files";
import { G, share } from "./globals";

/** One texture set made by scripts/make_materials.py. `size` is how many metres one repeat covers; `mask` is white where paint is left. */
export interface TextureSet {
  size: number;
  color: string;
  normal: string;
  arm: string;
  mask?: string;
  mean?: [number, number, number];
}
type Manifest = Record<
  string,
  {
    tile_m: [number, number];
    maps: { color: string; normal: string; arm: string; mask?: string };
    mean?: [number, number, number];
  }
>;
export const textureSets = (m: Manifest): Record<string, TextureSet> =>
  Object.fromEntries(
    Object.entries(m).map(([k, v]) => [
      k,
      {
        size: v.tile_m[0],
        mean: v.mean,
        ...Object.fromEntries(Object.entries(v.maps).map(([n, f]) => [n, TEXTURES + f])),
      } as TextureSet,
    ]),
  );

const loader = new THREE.TextureLoader();
export const TEXTURES = "textures/";
let aniso = 8;
export const setAnisotropy = (n: number) => {
  aniso = n;
};
const cache = new Map<string, THREE.Texture>();
export const pending: Promise<unknown>[] = [];

export function texture(url: string, srgb: boolean): THREE.Texture {
  const hit = cache.get(url);
  if (hit) return hit;
  let done!: () => void;
  pending.push(
    new Promise<void>((r) => {
      done = r;
    }),
  );
  const t = loader.load(
    place(url),
    () => done(),
    undefined,
    () => {
      console.warn("Missing texture", url);
      done();
    },
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  cache.set(url, t);
  return t;
}

/**
 * Per-building state, read by every building shader. One row per building:
 *   0: r = how much of it is there (0..1), g = highlight (1 for the chosen building; below zero for one that is seen through, as far as the number says), b = evidence class, a = random seed
 *   1..7: colours for wall, trim, door, roof, sash, shopfront, accent; the alpha of the wall says how much paint is left on it,
 *         that of the roof how much of its colour shows over the covering's own
 */
export const CHANNELS = ["wall", "trim", "door", "roof", "sash", "shop", "accent"] as const;
export type Channel = (typeof CHANNELS)[number] | "raw";
export const channel = (c: Channel) => (c === "raw" ? 0 : CHANNELS.indexOf(c) + 1);
const W = CHANNELS.length + 1;

export class BuildingState {
  readonly data: Float32Array;
  readonly tex: THREE.DataTexture;
  constructor(readonly count: number) {
    this.data = new Float32Array(W * 4 * count);
    this.tex = new THREE.DataTexture(this.data, W, count, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    STATE.value = this.tex;
  }
  set(row: number, col: number, v: ArrayLike<number>, at = 0) {
    this.data.set(v as number[], (row * W + col) * 4 + at);
    this.tex.needsUpdate = true;
  }
  here(row: number, v: number) {
    this.data[row * W * 4] = v;
    this.tex.needsUpdate = true;
  }
  glow(row: number, v: number) {
    this.data[row * W * 4 + 1] = v;
    this.tex.needsUpdate = true;
  }
}
export const STATE: THREE.IUniform<THREE.Texture | null> = { value: null };
const EVIDENCE = { value: 0 };
export const showEvidence = (on: boolean) => {
  EVIDENCE.value = on ? 1 : 0;
};

const VERT_PARS = /* glsl */ `
uniform sampler2D uState;
attribute float aSid;
attribute float aChan;
attribute float aGrime;
varying vec4 vTint;
varying vec3 vWorld;
varying vec4 vState;
varying float vGrime;
flat varying float vChan;
`;
const VERT_MAIN = /* glsl */ `
{
	int row = int( aSid + 0.5 );
	vState = texelFetch( uState, ivec2( 0, row ), 0 );
	vChan = aChan;
	vTint = aChan < 0.5 ? vec4( 1.0 ) : texelFetch( uState, ivec2( int( aChan + 0.5 ), row ), 0 );
	vGrime = aGrime;
	#ifdef USE_INSTANCING
		vWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
	#else
		vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
	#endif
	if ( vState.r < 0.004 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}
`;
const FRAG_PARS = /* glsl */ `
uniform float uTime, uSnow, uWet, uEvidence, uLamp;
uniform vec3 uMean;
uniform float uTinted, uWear;
#ifdef PAINT_MASK
uniform sampler2D uPaint;
#endif
varying vec4 vTint;
varying vec3 vWorld;
varying vec4 vState;
varying float vGrime;
flat varying float vChan;
// An even pattern of 16 steps, from 0 to 15/16.
float screen2( vec2 a ) { a = floor( a ); return fract( a.x / 2.0 + a.y * a.y * 0.75 ); }
float screen4( vec2 a ) { return screen2( 0.5 * a ) * 0.25 + screen2( a ); }
// hash12: David Hoskins, "Hash without Sine", 2014, MIT licence. Used in the other shaders too.
float hash12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float noise3( vec3 p ) {
	vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
	vec2 o = vec2( 0.0, 1.0 );
	vec4 a = vec4( hash12( i.xy + i.z * 37.0 ), hash12( i.xy + o.yx + i.z * 37.0 ), hash12( i.xy + o.xy + i.z * 37.0 ), hash12( i.xy + o.yy + i.z * 37.0 ) );
	vec4 b = vec4( hash12( i.xy + i.z * 37.0 + 37.0 ), hash12( i.xy + o.yx + i.z * 37.0 + 37.0 ), hash12( i.xy + o.xy + i.z * 37.0 + 37.0 ), hash12( i.xy + o.yy + i.z * 37.0 + 37.0 ) );
	vec4 c = mix( a, b, f.z ); vec2 d = mix( c.xz, c.yw, f.x ); return mix( d.x, d.y, f.y );
}
`;
const FRAG_COLOUR = /* glsl */ `
if ( vState.r < 0.996 && hash12( gl_FragCoord.xy + 7.0 ) > vState.r ) discard;
if ( vState.g < 0.0 && screen4( gl_FragCoord.xy ) < - vState.g ) discard;
float big = noise3( vWorld * 0.55 ) * 0.6 + noise3( vWorld * 2.1 ) * 0.4;
float fine = noise3( vWorld * vec3( 9.0, 1.4, 9.0 ) );
#ifdef USE_MAP
	vec3 raw = diffuseColor.rgb, detail = raw / uMean;
	float painted = vChan < 0.5 ? 0.0 : abs( vChan - 4.0 ) < 0.5 || uTinted < 0.0 ? abs( uTinted ) * vTint.a : uTinted;
	#ifdef PAINT_MASK
		// Paint goes first where rain and boots reach it; elsewhere it mostly holds. Bare board weathers to a dull grey-brown, darker than most paint.
		painted *= smoothstep( 0.3, 0.7, texture2D( uPaint, vMapUv ).r + 0.62 * smoothstep( 0.30, 0.62, big - 0.35 * vGrime ) + ( vChan < 1.5 ? 1.3 * ( vTint.a - 0.8 ) : 0.0 ) );
		raw *= vec3( 0.50, 0.44, 0.38 );
		detail = min( detail, vec3( 1.35 ) );
	#endif
	diffuseColor.rgb = mix( raw, vTint.rgb * mix( vec3( dot( detail, vec3( 0.3333 ) ) ), detail, 0.35 ), painted );
#else
	diffuseColor.rgb *= vTint.rgb;
#endif
diffuseColor.rgb *= 0.86 + 0.26 * big;
// Rain-washed dirt: heaviest near the ground and under sills, in vertical streaks.
float dirt = clamp( vGrime * ( 0.55 + 0.9 * fine ) + 0.10 * ( big - 0.35 ), 0.0, 1.0 );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.40, 0.36, 0.31 ) + vec3( 0.012, 0.010, 0.008 ), dirt * uWear );
`;
const FRAG_SNOW = /* glsl */ `
{
	vec3 up = transformNormalByInverseViewMatrix( normal, viewMatrix );
	float lie = smoothstep( 0.42, 0.78, up.y + 0.22 * ( big - 0.5 ) ) * uSnow;
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.80, 0.83, 0.88 ), lie );
	roughnessFactor = mix( roughnessFactor, 0.75, lie );
	float soak = uWet * ( 1.0 - lie );
	diffuseColor.rgb *= 1.0 - 0.38 * soak;
	roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.45, soak );
}
`;
const FRAG_GLOW = /* glsl */ `
// The chosen building has a line round it and keeps its own colours; the one under the pointer shines.
totalEmissiveRadiance += ( vState.g > 0.95 ? 0.12 : max( vState.g, 0.0 ) ) * uLamp * vec3( 0.95, 0.60, 0.18 ) * ( 0.035 + 0.16 * pow( 1.0 - abs( dot( normalize( vViewPosition ), normal ) ), 2.5 ) );
if ( uEvidence > 0.5 ) {
	vec3 e = vState.b < 0.5 ? vec3( 0.16, 0.42, 0.22 ) : vState.b < 1.5 ? vec3( 0.62, 0.46, 0.08 ) : vec3( 0.60, 0.16, 0.10 );
	diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ) ), e, 0.72 );
}
`;

export interface SurfaceOptions {
  /** 0 keeps the texture's own colour, 1 repaints it with the building's colour for that part. Below zero it is painted only as far as that colour's fourth number says: brick may be bare or painted. */
  tinted?: number;
  wear?: number;
  roughness?: number;
  metalness?: number;
  normalScale?: number;
  side?: THREE.Side;
  extra?: (s: THREE.WebGLProgramParametersWithUniforms) => void;
  key?: string;
}

/** A PBR material for building parts. Geometry needs aSid, aChan and aGrime; uv is in repeats of the texture. */
export function surface(
  set: TextureSet | null,
  o: SurfaceOptions = {},
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    roughness: o.roughness ?? 1,
    metalness: o.metalness ?? 0,
    side: o.side ?? THREE.FrontSide,
    shadowSide: THREE.DoubleSide,
  });
  if (set) {
    m.map = texture(set.color, true);
    m.normalMap = texture(set.normal, false);
    m.normalScale.setScalar(o.normalScale ?? 1);
    m.roughnessMap = m.aoMap = m.metalnessMap = texture(set.arm, false);
    m.metalness = o.metalness ?? 1;
  }
  const mean = set?.mean ?? [0.5, 0.5, 0.5],
    paint = set?.mask ? { value: texture(set.mask, false) } : null;
  if (paint) m.defines = { ...m.defines, PAINT_MASK: 1 };
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, {
      uState: STATE,
      uEvidence: EVIDENCE,
      uMean: { value: new THREE.Vector3(...mean) },
      uTinted: { value: o.tinted ?? 1 },
      uWear: { value: o.wear ?? 1 },
      ...(paint ? { uPaint: paint } : {}),
    });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
      .replace("#include <fog_vertex>", `#include <fog_vertex>\n${VERT_MAIN}`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAG_PARS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${FRAG_COLOUR}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${FRAG_SNOW}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${FRAG_GLOW}`);
    o.extra?.(s);
  };
  m.customProgramCacheKey = () => `surface:${o.key ?? ""}:${paint ? 1 : 0}`;
  return m;
}

/** For what is fixed to a building but is not part of its shape, such as a sign or an awning: it goes when the building is seen through. `row` gives the building's line in the state texture, or less than nothing for none. */
export function withHouse(s: THREE.WebGLProgramParametersWithUniforms, row: string) {
  s.uniforms.uState = STATE;
  s.vertexShader = s.vertexShader
    .replace("#include <common>", "#include <common>\nuniform sampler2D uState;")
    .replace(
      "#include <fog_vertex>",
      `#include <fog_vertex>\n{ int own = ${row}; if ( own >= 0 && texelFetch( uState, ivec2( 0, own ), 0 ).g < -0.5 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
    );
}

/** Shadow pass for building meshes: hides buildings that are not standing in this year. */
export function surfaceDepth(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uState: STATE });
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform sampler2D uState;\nattribute float aSid;",
      )
      .replace(
        "#include <clipping_planes_vertex>",
        "#include <clipping_planes_vertex>\nif ( texelFetch( uState, ivec2( 0, int( aSid + 0.5 ) ), 0 ).r < 0.5 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );",
      );
  };
  m.customProgramCacheKey = () => "surface-depth";
  return m;
}
export { G };
