import * as THREE from "three";

import { share } from "../../../engine/globals";
import type { Skins } from "./skins";

/** Colours that belong to a part and not to one vehicle; numbers are the paint slots of scripts/blender/vehicles/kit.py. Reflectances, linear. */
const FIXED: Record<number, [number, number, number]> = {
  8: [0.6, 0.4, 0.15],
  9: [0.016, 0.016, 0.017],
  10: [0.58, 0.51, 0.36],
  11: [0.085, 0.048, 0.028],
  12: [0.7, 0.69, 0.66],
  13: [0.035, 0.034, 0.034],
  14: [0.3, 0.028, 0.02],
  15: [0.23, 0.105, 0.036],
  16: [0.52, 0.52, 0.53],
  17: [0.42, 0.34, 0.19],
  18: [0.21, 0.21, 0.2],
  19: [0.05, 0.03, 0.02],
  20: [0.62, 0.62, 0.6],
  21: [0.24, 0.012, 0.01],
  22: [0.46, 0.39, 0.28],
  23: [0.5, 0.17, 0.015],
  24: [0.33, 0.262, 0.175],
  25: [0.27, 0.215, 0.115],
};
const SLOTS = 26,
  palette = Array.from(
    { length: SLOTS },
    (_, i) => new THREE.Vector3(...(FIXED[i] ?? [0.5, 0.5, 0.5])),
  );

/** Texels a vehicle's look takes: three paints with dirt, age and snow; then seed, share that is there, lamps and height of the part above the ground. */
export const LOOK = 4;

const VERT_PARS = /* glsl */ `
attribute vec4 aSurf;
uniform highp sampler2D uLook;
uniform vec3 uFixed[ ${SLOTS} ];
flat varying vec2 vKind;
flat varying vec3 vTint, vOther, vThird;
flat varying vec4 vState, vSelf;
varying vec2 vWear, vMetre;
varying vec3 vBody;
vec4 look( int row, int k ) { return texelFetch( uLook, ivec2( k, row ), 0 ); }
`;
const vertMain = (row: string) => /* glsl */ `
{
	int row = ${row}, slot = int( aSurf.y + 0.5 );
	vec4 a = look( row, 0 ), b = look( row, 1 ), c = look( row, 2 );
	vKind = aSurf.xy; vWear = aSurf.zw / 255.0; vMetre = uv / 2048.0; vState = vec4( a.a, b.a, c.a, 0.0 ); vSelf = look( row, 3 );
	vTint = slot == 1 ? a.rgb : slot == 2 ? b.rgb : slot == 3 ? c.rgb : uFixed[ slot ];
	#ifdef HERD
		if ( slot > 3 && slot < 6 ) { vTint = slot == 4 ? a.rgb : b.rgb; vOther = b.rgb; vThird = c.rgb; }
	#endif
	vBody = position;
}
`;
const FRAG_PARS = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uSkin, uSkinN;
uniform vec4 uSkinInfo[ SKINS ];
uniform float uSnow, uWet, uNight, uLamp;
flat varying vec2 vKind;
flat varying vec3 vTint, vOther, vThird;
flat varying vec4 vState, vSelf;
varying vec2 vWear, vMetre;
varying vec3 vBody;
float hash12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float noise3( vec3 p ) {
	vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); vec2 o = vec2( 0.0, 1.0 );
	vec4 a = vec4( hash12( i.xy + i.z * 37.0 ), hash12( i.xy + o.yx + i.z * 37.0 ), hash12( i.xy + o.xy + i.z * 37.0 ), hash12( i.xy + o.yy + i.z * 37.0 ) );
	vec4 b = vec4( hash12( i.xy + i.z * 37.0 + 37.0 ), hash12( i.xy + o.yx + i.z * 37.0 + 37.0 ), hash12( i.xy + o.xy + i.z * 37.0 + 37.0 ), hash12( i.xy + o.yy + i.z * 37.0 + 37.0 ) );
	vec4 c = mix( a, b, f.z ); vec2 d = mix( c.xz, c.yw, f.x ); return mix( d.x, d.y, f.y );
}
const vec3 GREY = vec3( 0.2126, 0.7152, 0.0722 );
`;
/** What every part starts from: fading in and out, its surface, and two sizes of blotches. */
const FRAG_START = /* glsl */ `
if ( vSelf.y < 0.996 && hash12( gl_FragCoord.xy + 7.0 ) > vSelf.y ) discard;
int kind = int( vKind.x + 0.5 ), slot = int( vKind.y + 0.5 );
vec4 info = uSkinInfo[ kind ];
vec3 at = vec3( vMetre / info.w, float( kind ) );
vec4 skin = texture( uSkin, at ), bump = texture( uSkinN, at );
float rough = bump.b, metal = bump.a, big = noise3( vBody * 2.3 + vSelf.x ), fine = texture( uSkin, vec3( vec2( vBody.x + 0.9 * vBody.z, vBody.y ) * 1.3 + vSelf.x, 2.0 ) ).a, open = vWear.x, relief = 1.0; bool lamp = slot > 19 && slot < 24; if ( lamp ) relief = 0.0;
`;
/** Wood, paint, iron, leather: repainted, and worn through at edges and where things rub. */
const FRAG_MADE = /* glsl */ `
vec3 body = slot == 0 ? skin.rgb : vTint * mix( vec3( dot( skin.rgb, GREY ) / dot( info.rgb, GREY ) ), skin.rgb / info.rgb, 0.35 );
bool film = kind == 6 || kind == 7 || kind == 8;
{
	vec3 n = normalize( vNormal ); float bend = length( fwidth( n ) ) / max( length( fwidth( vBody ) ), 1e-5 );
	float age = clamp( vWear.y * vState.y * ( 0.55 + 0.9 * big ) + ( kind < 2 || kind == 6 ? 0.30 * vState.y * smoothstep( 40.0, 170.0, bend ) : 0.0 ), 0.0, 1.0 ), chip = smoothstep( 0.94 - age * age, 1.02 - age * age, skin.a );
	if ( kind == 1 ) { vec4 under = texture( uSkin, vec3( at.xy, 0.0 ) ); body = mix( body * ( 0.93 + 0.12 * big ), under.rgb * 0.62, chip ); rough = mix( rough, 0.9, chip ); }
	else if ( kind == 0 ) body *= 0.80 + 0.36 * big - 0.22 * chip;
	else if ( kind == 2 ) { chip = smoothstep( 0.75 - age, 0.98 - age, skin.a ); body = mix( body, vec3( 0.27, 0.26, 0.25 ), chip ); rough = mix( rough, 0.42, chip ); metal = chip * 0.85; }
	else if ( kind == 3 ) { body = mix( body, body * 1.9 + vec3( 0.012, 0.007, 0.004 ), chip * 0.8 ); rough = mix( rough, 0.75, chip ); }
	else if ( kind == 6 ) { body = mix( body, vec3( 0.105, 0.046, 0.022 ) * ( 0.7 + 0.6 * fine ), chip ); rough = mix( rough + 0.25 * age, 0.88, chip ); }
	else if ( kind == 8 ) { if ( slot == 0 ) body *= vec3( 0.95, 0.97, 1.0 ); body = mix( body, vec3( 0.12, 0.075, 0.045 ), chip * 0.8 ); rough = mix( rough, 0.75, chip ); metal *= 1.0 - 0.8 * chip; }
	else if ( kind == 7 ) body = mix( body, vec3( 0.075, 0.070, 0.062 ), 0.45 * chip );
}
`;
/** Horses and people: pictures as they come, garments dyed, and a coat laid on by where its picture says body, dark legs and white. */
const FRAG_HERD = /* glsl */ `
if ( slot == 5 && skin.a < 0.42 ) discard;
bool film = false;
if ( slot != 5 ) open *= skin.a;
if ( slot == 4 ) rough = mix( rough, 0.8, 0.45 );
vec3 body = slot == 0 || slot > 5 ? skin.rgb : slot == 4 ? mix( mix( vTint, vOther, skin.g ), vThird * ( vBody.y < 0.1 ? 0.4 : 1.0 ), skin.b * ( vBody.x > 0.95 ? vState.y : 1.0 ) ) * skin.r / info.r : vTint * dot( skin.rgb, GREY ) / dot( info.rgb, GREY );
`;
/** What wheels and hooves throw up: more the lower the part, in splashes when the road is wet and as dust when it is dry. */
const FRAG_MUCK = /* glsl */ `
{
	float h = vSelf.w < 0.0 ? 0.24 : vBody.y + vSelf.w, reach = 0.35 + 0.75 * vState.x, muck = vState.x * smoothstep( reach, reach * 0.12, h - 0.35 * ( big - 0.5 ) );
	muck = clamp( muck * ( film ? 0.45 + 0.9 * fine : 0.35 + 1.1 * smoothstep( 0.35, 0.75, fine * 0.55 + big * 0.45 ) ), 0.0, 0.92 );
	vec3 road = mix( vec3( 0.185, 0.160, 0.128 ), vec3( 0.066, 0.052, 0.038 ), max( uWet, uSnow * 0.5 ) );
	body = mix( body, road * ( 0.75 + 0.5 * fine ), muck ); rough = mix( rough, 0.92, muck ); metal *= 1.0 - muck;
	body *= mix( 1.0, 0.62 + 0.38 * open, 0.8 );
}
diffuseColor.rgb = body;
`;
const FRAG_NORMAL = /* glsl */ `
{
	vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 st0 = dFdx( vMetre ), st1 = dFdy( vMetre );
	vec3 q1p = cross( q1, normal ), q0p = cross( normal, q0 ), T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y; float det = max( dot( T, T ), dot( B, B ) ), k = det == 0.0 ? 0.0 : inversesqrt( det );
	vec2 s = ( bump.xy * 2.0 - 1.0 ) * relief;
	normal = normalize( T * ( s.x * k ) + B * ( s.y * k ) + normal * sqrt( max( 0.05, 1.0 - dot( s, s ) ) ) );
	vec3 up = transformNormalByInverseViewMatrix( normal, viewMatrix );
	float lie = smoothstep( 0.45, 0.80, up.y + 0.3 * ( big - 0.5 ) ) * uSnow * vState.z * smoothstep( 0.25, 0.6, open );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.80, 0.83, 0.88 ), lie ); rough = mix( rough, 0.75, lie ); metal *= 1.0 - lie;
	// Rain soaks wood, cloth and leather and lies as a film on paint and metal.
	float soak = uWet * ( 1.0 - lie ) * smoothstep( 0.1, 0.5, open ), thirst = film ? 0.06 : 0.40;
	diffuseColor.rgb *= 1.0 - thirst * soak; rough = mix( rough, max( 0.09, rough * 0.42 ), soak );
	roughnessFactor = clamp( rough, 0.05, 1.0 ); metalnessFactor = metal;
}
`;
/** Lamps burn after dusk on vehicles that are in use. */
const FRAG_LAMPS = /* glsl */ `
if ( lamp ) { float lit = smoothstep( 0.05, 0.45, uNight ) * vSelf.z; totalEmissiveRadiance += uLamp * lit * ( slot == 20 ? vec3( 2.6, 1.95, 1.15 ) : slot == 21 ? vec3( 0.75, 0.03, 0.015 ) : slot == 22 ? diffuseColor.rgb * vec3( 1.25, 0.85, 0.48 ) : vec3( 0.8, 0.32, 0.03 ) ); }
`;
const FRAG_OPEN = /* glsl */ `
// Houses stand round about, so a side mirrors less of the sky than a roof does.
reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= mix( open, 1.0, 0.25 ) * mix( 0.55, 1.0, smoothstep( -0.1, 0.8, transformNormalByInverseViewMatrix( normal, viewMatrix ).y ) );
#include <aomap_fragment>
`;

const swap = (src: string, from: string, to: string) => {
  if (!src.includes(from)) throw new Error(`Shader text not found: ${from}`);
  return src.replace(from, to);
};

/** Every opaque part of every vehicle, whatever it is made of, or a herd of horses or people. `row` is GLSL for the row of the look table; `more` changes the vertex shader further. */
export function vehicleMaterial(
  skins: Skins,
  look: THREE.IUniform,
  row: string,
  key: string,
  herd = false,
  more?: (s: THREE.WebGLProgramParametersWithUniforms) => void,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
      roughness: 1,
      metalness: 1,
      shadowSide: THREE.FrontSide,
    }),
    own = {
      uSkin: { value: skins.color },
      uSkinN: { value: skins.normal },
      uSkinInfo: { value: skins.info },
      uFixed: { value: palette },
      uLook: look,
    };
  m.defines = { ...m.defines, SKINS: skins.info.length, ...(herd ? { HERD: 1 } : {}) };
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, own);
    more?.(s);
    s.vertexShader = swap(
      swap(s.vertexShader, "#include <common>", `#include <common>\n${VERT_PARS}`),
      "#include <fog_vertex>",
      `#include <fog_vertex>\n${vertMain(row)}`,
    );
    let f = swap(s.fragmentShader, "#include <common>", `#include <common>\n${FRAG_PARS}`);
    f = swap(f, "#include <map_fragment>", FRAG_START + (herd ? FRAG_HERD : FRAG_MADE) + FRAG_MUCK);
    f = swap(f, "#include <normal_fragment_maps>", FRAG_NORMAL);
    f = swap(f, "#include <emissivemap_fragment>", FRAG_LAMPS);
    f = swap(f, "#include <aomap_fragment>", FRAG_OPEN);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `vehicle:${key}`;
  return m;
}

/** Window glass: a little dust, a little green, and the sky and street reflected at full strength. */
export function glassMaterial(look: THREE.IUniform, row: string): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    roughness: 0.06,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, { uFixed: { value: palette }, uLook: look });
    s.vertexShader = swap(
      swap(s.vertexShader, "#include <common>", `#include <common>\n${VERT_PARS}`),
      "#include <fog_vertex>",
      `#include <fog_vertex>\n${vertMain(row)}`,
    );
    let f = swap(
      s.fragmentShader,
      "#include <common>",
      `#include <common>\n${FRAG_PARS.replace("uniform vec4 uSkinInfo[ SKINS ];", "")}`,
    );
    f = swap(
      f,
      "#include <map_fragment>",
      /* glsl */ `
if ( vSelf.y < 0.996 && hash12( gl_FragCoord.xy + 7.0 ) > vSelf.y ) discard;
float dust = clamp( vState.x * ( 0.10 + 0.55 * smoothstep( 0.35, 0.9, noise3( vBody * 5.0 + vSelf.x ) ) ) * ( 1.0 - 0.7 * uWet ), 0.0, 0.7 ); diffuseColor.rgb = vec3( 0.20, 0.18, 0.15 ) * dust;`,
    );
    f = swap(
      f,
      "#include <roughnessmap_fragment>",
      "#include <roughnessmap_fragment>\nroughnessFactor = 0.05 + 0.35 * dust;",
    );
    f = swap(
      f,
      "#include <opaque_fragment>",
      /* glsl */ `
float glance = pow( 1.0 - abs( dot( normalize( vViewPosition ), normal ) ), 5.0 );
gl_FragColor = vec4( outgoingLight * ( 1.9 - 0.9 * glance ), clamp( 0.20 + dust + 0.75 * glance, 0.0, 0.96 ) );`,
    );
    f = swap(
      f,
      "#include <fog_fragment>",
      "#ifdef USE_FOG\n\tfloat fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );\n\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * gl_FragColor.a, fogFactor );\n#endif",
    );
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => "vehicle-glass";
  return m;
}
