import * as THREE from "three";

import { place } from "../../../engine/files";
import { G, share } from "../../../engine/globals";
import { pending, withHouse } from "../../../engine/materials";
import { sendPicture } from "../../../engine/upload";

const DIR = "models/furniture/";
/** Surfaces in the order scripts/blender/furniture/skins.py packs them, with the metres one picture covers along the grain and across it. */
export const SKINS = {
  wood: [1, 1],
  pole: [2, 0.9],
  paint: [1, 1],
  enamel: [0.5, 0.5],
  iron: [0.5, 0.5],
  zinc: [0.5, 0.5],
  canvas: [0.4, 0.4],
  rope: [0.2, 0.2],
  wicker: [0.24, 0.24],
  straw: [0.3, 0.3],
  leather: [0.4, 0.4],
  hair: [0.3, 0.3],
  heap: [0.5, 0.5],
  concrete: [1, 1],
} as const;
export type Skin = keyof typeof SKINS;
const ORDER = Object.keys(SKINS) as Skin[];
export const layer = (s: Skin) => ORDER.indexOf(s);
/** The building a corner belongs to, as Batch.stamp in mesh.ts writes it. */
export const OWN = "int( aFoot.z * 255.0 + 0.5 ) * 256 + int( aFoot.w * 255.0 + 0.5 ) - 1";

/** Uniforms of this module: how far the street lamps are lit, 1 when the evidence view is on, the height of the picture in pixels, and how bright a lamp must be to dazzle in this light. */
export const U = {
  uLit: { value: 0 },
  uShow: { value: 0 },
  uTall: { value: 1000 },
  uGlare: G.uLamp,
};

/** The two packed pictures as texture arrays. Even grey until they have come. */
function skins() {
  const n = ORDER.length,
    make = (px: number, srgb: boolean) => {
      const t = new THREE.DataArrayTexture(
        new Uint8Array(px * px * 4 * n).fill(srgb ? 188 : 128),
        px,
        px,
        n,
      );
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return sendPicture(t);
    };
  const out = { uSkinA: { value: make(1, true) }, uSkinB: { value: make(1, false) } };
  const load = async (file: string, u: { value: THREE.DataArrayTexture }, srgb: boolean) => {
    const im = await createImageBitmap(await (await fetch(place(DIR + file))).blob(), {
        colorSpaceConversion: "none",
        premultiplyAlpha: "none",
      }),
      PX = im.width,
      c = new OffscreenCanvas(PX, PX * n).getContext("2d", { willReadFrequently: true })!;
    c.drawImage(im, 0, 0);
    im.close();
    const px = c.getImageData(0, 0, PX, PX * n).data,
      t = make(PX, srgb),
      to = t.image.data as Uint8Array,
      row = PX * 4;
    // Pictures are stored top row first; textures start at the bottom.
    for (let l = 0; l < n; l++)
      for (let y = 0; y < PX; y++)
        to.set(
          px.subarray((l * PX + PX - 1 - y) * row, (l * PX + PX - y) * row),
          (l * PX + y) * row,
        );
    u.value.dispose();
    u.value = t;
  };
  pending.push(
    Promise.all([
      load("skin-color.webp", out.uSkinA, true),
      load("skin-relief.webp", out.uSkinB, false),
    ]).catch((e) => console.warn("Street furniture surfaces", e)),
  );
  return out;
}

export const NOISE = /* glsl */ `
float hash12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float noise3( vec3 p ) {
	vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); vec2 o = vec2( 0.0, 1.0 );
	vec4 a = vec4( hash12( i.xy + i.z * 37.0 ), hash12( i.xy + o.yx + i.z * 37.0 ), hash12( i.xy + o.xy + i.z * 37.0 ), hash12( i.xy + o.yy + i.z * 37.0 ) );
	vec4 b = vec4( hash12( i.xy + i.z * 37.0 + 37.0 ), hash12( i.xy + o.yx + i.z * 37.0 + 37.0 ), hash12( i.xy + o.xy + i.z * 37.0 + 37.0 ), hash12( i.xy + o.yy + i.z * 37.0 + 37.0 ) );
	vec4 c = mix( a, b, f.z ); vec2 d = mix( c.xz, c.yw, f.x ); return mix( d.x, d.y, f.y );
}
`;
/** Snow on what faces up, rain darkening the rest; `big` as on the buildings, so everything whitens alike. */
export const WEATHER = /* glsl */ `
{
	vec3 up = transformNormalByInverseViewMatrix( normal, viewMatrix );
	float lie = smoothstep( 0.42, 0.78, up.y + 0.22 * ( big - 0.5 ) ) * uSnow;
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.80, 0.83, 0.88 ), lie ); roughnessFactor = mix( roughnessFactor, 0.75, lie ); metalnessFactor *= 1.0 - lie;
	float soak = uWet * ( 1.0 - lie ); diffuseColor.rgb *= 1.0 - 0.38 * soak * thirst * ( 1.0 - metalnessFactor ); roughnessFactor = mix( roughnessFactor, max( 0.08, roughnessFactor * 0.45 ), soak );
}
`;
/** The colours the evidence view gives to printed or photographed, likely, and guessed. */
export const SHOWN = /* glsl */ `
if ( uShow > 0.5 ) { vec3 e = sure < 0.25 ? vec3( 0.16, 0.42, 0.22 ) : sure < 0.75 ? vec3( 0.62, 0.46, 0.08 ) : vec3( 0.60, 0.16, 0.10 ); diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ) ), e, 0.72 ); }
`;
export const swap = (s: string, ...pairs: [string, string][]) =>
  pairs.reduce((t, [a, b]) => {
    if (!t.includes(a)) throw new Error(`Shader text not found: ${a}`);
    return t.replace(a, b);
  }, s);

/**
 * One material for everything opaque, whatever it is made of, so that a whole street of small things is one draw. Vertices carry the mean colour
 * (as a square root, for the dark end) with how much it glows; the surface, how open it lies, gloss and age; how near the ground it is and how well it is known.
 */
export function skinMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
      roughness: 1,
      metalness: 1,
      shadowSide: THREE.DoubleSide,
    }),
    own = { ...skins(), ...U };
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, own);
    s.vertexShader = swap(
      s.vertexShader,
      [
        "#include <common>",
        "#include <common>\nattribute vec4 aTint, aMore, aFoot; varying vec4 vTint; varying vec3 vMore, vWorld; varying vec2 vSkinUv, vFoot; flat varying int vSkin;",
      ],
      [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvTint = vec4( aTint.rgb * aTint.rgb, aTint.a ); vMore = aMore.yzw; vSkin = int( aMore.x * 255.0 + 0.5 ); vSkinUv = uv; vFoot = aFoot.xy; vWorld = position;",
      ],
    );
    withHouse(s, OWN);
    s.fragmentShader = swap(
      s.fragmentShader,
      [
        "#include <common>",
        `#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray uSkinA, uSkinB; uniform float uSnow, uWet, uLamp, uLit, uShow; varying vec4 vTint; varying vec3 vMore, vWorld; varying vec2 vSkinUv, vFoot; flat varying int vSkin;\n${NOISE}`,
      ],
      [
        "#include <map_fragment>",
        /* glsl */ `
	vec3 at = vec3( vSkinUv, float( vSkin ) ), detail = texture( uSkinA, at ).rgb * 2.0, relief = texture( uSkinB, at ).xyz;
	float big = noise3( vWorld * 0.55 ) * 0.6 + noise3( vWorld * 2.1 ) * 0.4, fine = noise3( vWorld * vec3( 23.0, 9.0, 23.0 ) ), age = vMore.z, sure = vFoot.y, metal = vSkin == ${layer("zinc")} ? 0.9 : 0.0, sheen = relief.z * ( 1.0 - vMore.y ), thirst = 1.0;
	diffuseColor.rgb = vTint.rgb * mix( vec3( dot( detail, vec3( 0.3333 ) ) ), detail, vSkin == ${layer("iron")} ? age : 0.6 );
	if ( vSkin == ${layer("paint")} || vSkin == ${layer("enamel")} ) {
		// Paint comes off in flakes: grey wood under it, or rust.
		float flake = fine * 0.6 + noise3( vWorld * 61.0 ) * 0.4, chip = smoothstep( 0.0, 0.07, flake - 1.0 + age * 0.68 );
		vec3 under = vSkin == ${layer("paint")} ? vec3( 0.23, 0.21, 0.18 ) * texture( uSkinA, vec3( vSkinUv, 0.0 ) ).rgb * 2.0 : vec3( 0.125, 0.048, 0.021 ) * ( 0.55 + 0.9 * noise3( vWorld * 90.0 ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, under, chip ); sheen = mix( sheen, 0.9, chip ); thirst = 0.25 + 0.75 * chip;
	}
	if ( metal > 0.0 ) { float dull = smoothstep( 0.35, 0.75, big * 0.6 + fine * 0.4 ) * age; diffuseColor.rgb *= 1.0 - 0.45 * dull; sheen = mix( sheen, 0.8, dull ); metal *= 1.0 - 0.6 * dull; }
	diffuseColor.rgb *= ( 0.86 + 0.26 * big ) * mix( 1.0, vMore.x, 0.5 );
	// Mud and damp from the street.
	float mud = clamp( vFoot.x * ( 0.35 + 1.1 * smoothstep( 0.3, 0.8, fine * 0.5 + big * 0.5 ) ), 0.0, 0.85 );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.105, 0.088, 0.068 ) * ( 0.7 + 0.6 * fine ), mud ); sheen = mix( sheen, 0.95, mud ); metal *= 1.0 - mud;`,
      ],
      ["#include <roughnessmap_fragment>", "float roughnessFactor = clamp( sheen, 0.06, 1.0 );"],
      ["#include <metalnessmap_fragment>", "float metalnessFactor = metal;"],
      [
        "#include <normal_fragment_maps>",
        /* glsl */ `
{
	vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 st0 = dFdx( vSkinUv ), st1 = dFdy( vSkinUv );
	vec3 q1p = cross( q1, normal ), q0p = cross( normal, q0 ), T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y; float det = max( dot( T, T ), dot( B, B ) ), k = det == 0.0 ? 0.0 : inversesqrt( det );
	vec2 tilt = relief.xy * 2.0 - 1.0; normal = normalize( T * ( tilt.x * k ) + B * ( tilt.y * k ) + normal * sqrt( max( 0.05, 1.0 - dot( tilt, tilt ) ) ) );
}
${WEATHER}${SHOWN}`,
      ],
      [
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vTint.a * uLit * uLamp * 7.0 * vTint.rgb * ( vTint.a > 0.75 ? vec3( 1.0, 0.74, 0.40 ) : vec3( 2.4, 2.6, 3.0 ) );",
      ],
      [
        "#include <aomap_fragment>",
        "reflectedLight.indirectDiffuse *= vMore.x; reflectedLight.indirectSpecular *= vMore.x;\n#include <aomap_fragment>",
      ],
    );
  };
  m.customProgramCacheKey = () => "furniture";
  return m;
}

/** Clean lamp glass: the sky and street in it, and the light behind it at night. */
export function glassMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0x9fb0a6,
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    opacity: 0.22,
  });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, U);
    s.fragmentShader = swap(
      s.fragmentShader,
      ["#include <common>", "#include <common>\nuniform float uLamp, uLit;"],
      [
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uLit * uLamp * vec3( 1.5, 0.95, 0.42 );",
      ],
      [
        "#include <opaque_fragment>",
        "float glance = pow( 1.0 - abs( dot( normalize( vViewPosition ), normal ) ), 4.0 ); diffuseColor.a = clamp( 0.16 + 0.6 * glance + 0.3 * uLit, 0.0, 0.92 );\n#include <opaque_fragment>",
      ],
    );
  };
  m.customProgramCacheKey = () => "furniture-glass";
  return m;
}
