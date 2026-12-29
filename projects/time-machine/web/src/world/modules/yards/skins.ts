import * as THREE from "three";

import { place } from "../../../engine/files";
import { share } from "../../../engine/globals";
import { pending, texture, type TextureSet } from "../../../engine/materials";
import { sendPicture } from "../../../engine/upload";
import { CAST, CONCRETE, PLAIN } from "./mesh";

const DIR = "models/yards/",
  LAYERS = 6;

/** The two packed pictures as texture arrays: colour, and relief with roughness. */
export function skins() {
  const make = (px: number, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(
      new Uint8Array(px * px * 4 * LAYERS).fill(px === 1 ? 128 : 0),
      px,
      px,
      LAYERS,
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
      c = new OffscreenCanvas(PX, PX * LAYERS).getContext("2d", { willReadFrequently: true })!;
    c.drawImage(im, 0, 0);
    im.close();
    const px = c.getImageData(0, 0, PX, PX * LAYERS).data,
      t = make(PX, srgb),
      to = t.image.data as Uint8Array,
      row = PX * 4;
    // Pictures are stored top row first; textures start at the bottom.
    for (let l = 0; l < LAYERS; l++)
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
    ]).catch((e) => console.warn("Yard surfaces", e)),
  );
  return out;
}
export type Skins = ReturnType<typeof skins>;

export const NOISE = /* glsl */ `
float hash12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float noise3( vec3 p ) {
	vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
	vec2 o = vec2( 0.0, 1.0 );
	vec4 a = vec4( hash12( i.xy + i.z * 37.0 ), hash12( i.xy + o.yx + i.z * 37.0 ), hash12( i.xy + o.xy + i.z * 37.0 ), hash12( i.xy + o.yy + i.z * 37.0 ) );
	vec4 b = vec4( hash12( i.xy + i.z * 37.0 + 37.0 ), hash12( i.xy + o.yx + i.z * 37.0 + 37.0 ), hash12( i.xy + o.xy + i.z * 37.0 + 37.0 ), hash12( i.xy + o.yy + i.z * 37.0 + 37.0 ) );
	vec4 c = mix( a, b, f.z ); vec2 d = mix( c.xz, c.yw, f.x ); return mix( d.x, d.y, f.y );
}
`;
/** Snow on what faces up, rain darkening the rest. `lie` and `big` as on the buildings, so everything whitens alike. */
export const WEATHER = /* glsl */ `
{
	vec3 up = transformNormalByInverseViewMatrix( normal, viewMatrix );
	float lie = smoothstep( 0.42, 0.78, up.y + 0.22 * ( big - 0.5 ) ) * uSnow;
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.80, 0.83, 0.88 ), lie );
	roughnessFactor = mix( roughnessFactor, 0.75, lie ); metalnessFactor *= 1.0 - lie;
	float soak = uWet * ( 1.0 - lie );
	diffuseColor.rgb *= 1.0 - 0.38 * soak * ( 1.0 - metalnessFactor );
	roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.45, soak );
}
`;
export const swap = (s: string, ...pairs: [string, string][]) =>
  pairs.reduce((t, [a, b]) => {
    if (!t.includes(a)) throw new Error(`Shader text not found: ${a}`);
    return t.replace(a, b);
  }, s);

/** The one material nearly everything in the yards is drawn with: old wood, painted or not, rubble, concrete, cinders, iron. Seen from both sides, so that far off a board is one face. */
export function yardMaterial(wood: TextureSet, packed: Skins) {
  const m = new THREE.MeshStandardMaterial({
    map: texture(wood.color, true),
    normalMap: texture(wood.normal, false),
    roughnessMap: texture(wood.arm, false),
    roughness: 1,
    metalness: 1,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, packed, {
      uBare: { value: new THREE.Vector3(...(wood.mean ?? [0.24, 0.22, 0.19])) },
    });
    s.vertexShader = swap(
      s.vertexShader,
      [
        "#include <common>",
        "#include <common>\nattribute vec4 aCol, aMat; varying vec4 vCol; varying vec3 vMat, vWorld; flat varying int vSkin;",
      ],
      [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvCol = vec4( aCol.rgb * aCol.rgb, aCol.a ); vMat = aMat.xyz; vSkin = int( aMat.w * 255.0 + 0.5 ); vWorld = position;",
      ],
    );
    s.fragmentShader = swap(
      s.fragmentShader,
      [
        "#include <common>",
        `#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray uSkinA, uSkinB; uniform vec3 uBare; uniform float uSnow, uWet; varying vec4 vCol; varying vec3 vMat, vWorld; flat varying int vSkin;\n${NOISE}`,
      ],
      [
        "#include <map_fragment>",
        /* glsl */ `
	vec2 gx = dFdx( vMapUv ), gy = dFdy( vMapUv ); vec3 bump = vec3( 0.5, 0.5, 1.0 ), base = vCol.rgb; float big = noise3( vWorld * 0.55 ) * 0.6 + noise3( vWorld * 2.1 ) * 0.4, sheen = vMat.x, iron = vMat.y;
	if ( vSkin == 0 ) {
		vec3 detail = textureGrad( map, vMapUv, gx, gy ).rgb / uBare; bump = textureGrad( normalMap, vMapUv, gx, gy ).xyz; sheen *= textureGrad( roughnessMap, vMapUv, gx, gy ).g; iron = 0.0;
		// Weathered wood is streaked along its grain; the streaks blur out where they get too fine to see.
		vec3 along = vec3( vMapUv.x * 5.0, vMapUv.y * 170.0, vWorld.y * 0.01 ); float thin = clamp( 1.3 - 170.0 * max( length( gx ), length( gy ) ), 0.0, 1.0 );
		detail *= mix( 1.0, 0.62 + 0.76 * noise3( along ), 0.75 * thin ) * ( 0.8 + 0.4 * noise3( along * vec3( 0.6, 0.13, 1.0 ) + 9.0 ) );
		// Paint holds on longest where the weather does not reach; under it the wood is grey.
		float flake = noise3( vWorld * vec3( 9.0, 2.2, 9.0 ) ) * 0.34 + noise3( vWorld * vec3( 31.0, 5.0, 31.0 ) ) * 0.36 + noise3( vWorld * vec3( 97.0, 17.0, 97.0 ) ) * 0.3, left = vCol.a > 0.01 ? smoothstep( 0.0, 0.12, flake - 1.02 + vCol.a ) : 0.0;
		vec3 dry = vCol.a > 0.01 ? uBare * detail : base * detail;
		base = mix( dry, vCol.rgb * mix( vec3( 1.0 ), vec3( dot( detail, vec3( 0.3333 ) ) ), 0.45 ), left ); sheen = mix( sheen, 0.62, left );
		bump.xy = mix( bump.xy, vec2( 0.5 ), left * 0.45 );
	} else if ( vSkin != ${PLAIN} ) {
		vec3 q = vec3( vMapUv, float( ( vSkin == ${CAST} ? ${CONCRETE} : vSkin ) - 1 ) ); vec4 r = textureGrad( uSkinB, q, gx, gy );
		base *= textureGrad( uSkinA, q, gx, gy ).rgb * ( vSkin == ${CAST} ? vec3( 3.73, 3.82, 4.1 ) : vec3( 1.0 ) ); bump = vec3( r.xy, 1.0 ); sheen *= r.z; iron = 0.0;
	} else {
		float rust = vCol.a > 0.01 ? smoothstep( 0.03, 0.2, noise3( vWorld * 7.0 ) * 0.5 + noise3( vWorld * 31.0 ) * 0.3 + noise3( vWorld * 113.0 ) * 0.2 - 1.0 + vCol.a ) : 0.0;
		base = mix( base, vec3( 0.092, 0.045, 0.027 ) * ( 0.6 + 0.8 * noise3( vWorld * 55.0 ) ), rust ); sheen = mix( sheen, 0.92, rust ); iron *= 1.0 - rust;
	}
	diffuseColor.rgb = base * ( 0.84 + 0.3 * big );
	// Damp and green growth where it stands on the ground.
	float damp = clamp( vMat.z * ( 0.45 + 0.9 * noise3( vWorld * vec3( 6.0, 2.0, 6.0 ) ) ), 0.0, 1.0 );
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.40, 0.42, 0.33 ) + vec3( 0.003, 0.004, 0.001 ), damp );`,
      ],
      ["#include <roughnessmap_fragment>", "float roughnessFactor = clamp( sheen, 0.05, 1.0 );"],
      ["#include <metalnessmap_fragment>", "float metalnessFactor = iron;"],
      [
        "#include <normal_fragment_maps>",
        `vec3 mapN = bump * 2.0 - 1.0; mapN.xy *= vSkin == 0 ? 1.0 : 1.15; if ( vSkin != ${PLAIN} ) normal = normalize( tbn * mapN );\n${WEATHER}`,
      ],
    );
  };
  m.customProgramCacheKey = () => `yard:${CAST}`;
  return m;
}

/** Chain-link: two sets of slanting wires 5 cm apart. The share they cover of each pixel is worked out, so that from afar they fade to an even veil. */
export function wireMaterial() {
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.3, 0.305, 0.31),
    roughness: 0.5,
    metalness: 0.5,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  m.onBeforeCompile = (s) => {
    share(s);
    s.vertexShader = swap(
      s.vertexShader,
      ["#include <common>", "#include <common>\nvarying vec2 vWire;"],
      ["#include <begin_vertex>", "#include <begin_vertex>\nvWire = uv * 2.0;"],
    );
    s.fragmentShader = swap(
      s.fragmentShader,
      [
        "#include <common>",
        "#include <common>\nvarying vec2 vWire; vec2 wireUpTo( vec2 x ) { return floor( x ) * 0.06 + min( fract( x ), 0.06 ); }",
      ],
      [
        "#include <map_fragment>",
        /* glsl */ `
	vec2 q = vec2( vWire.x + vWire.y, vWire.x - vWire.y ) / 0.0707, w = max( fwidth( q ), 1e-4 ), on = ( wireUpTo( q + w * 0.5 ) - wireUpTo( q - w * 0.5 ) ) / w;
	diffuseColor.a = 1.0 - ( 1.0 - on.x ) * ( 1.0 - on.y );`,
      ],
    );
  };
  m.customProgramCacheKey = () => "yard-wire";
  return m;
}
