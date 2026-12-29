import * as THREE from "three";

/**
 * Uniforms shared by every lit material, and the changes this app makes to three's own shaders:
 *  - the sun has three shadow maps: the whole town (drawn once), the ground near the viewer (drawn when they move) and moving things (every frame)
 *  - light from the sky is reduced by how much sky each point can see between the buildings
 *  - snow and rain settle on every surface
 */
export const G = {
  uTime: { value: 0 },
  uSkyVol: { value: null as THREE.Texture | null },
  uSkyBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uSkyTop: { value: 20 },
  uGroundMap: { value: null as THREE.Texture | null },
  uSkyOn: { value: 0 },
  uBounce: { value: new THREE.Color(0.2, 0.18, 0.16) },
  uSnow: { value: 0 },
  uWet: { value: 0 },
  uGrey: { value: 0 },
  /** 1 / exposure: how bright something must be to look the same in any light. */
  uLamp: { value: 1 },
  /** 0 by day, 1 when lamps are lit indoors. */
  uNight: { value: 0 },
};

const replace = (src: string, from: string | RegExp, to: string) => {
  const out = src.replace(from, to);
  if (out === src) throw new Error(`Shader text not found: ${String(from).slice(0, 60)}`);
  return out;
};

const SUN = /* glsl */ `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
{
	DirectionalLight directionalLight = directionalLights[ 0 ];
	getDirectionalLightInfo( directionalLight, directLight );
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 2
	if ( receiveShadow && dot( normal, directLight.direction ) > 0.0 ) {
		DirectionalLightShadow s;
		vec2 e = min( vDirectionalShadowCoord[ 1 ].xy, 1.0 - vDirectionalShadowCoord[ 1 ].xy );
		float k = smoothstep( 0.0, 0.06, min( e.x, e.y ) ), town = 1.0, near = 1.0;
		if ( k < 1.0 ) { s = directionalLightShadows[ 0 ]; town = getShadow( directionalShadowMap[ 0 ], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[ 0 ] ); }
		if ( k > 0.0 ) { s = directionalLightShadows[ 1 ]; near = getShadow( directionalShadowMap[ 1 ], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[ 1 ] ); }
		s = directionalLightShadows[ 2 ];
		directLight.color *= mix( town, near, k ) * getShadow( directionalShadowMap[ 2 ], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[ 2 ] );
	}
	#endif
	RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
#endif
`;

const SKY_PARS = /* glsl */ `
#ifndef SKY_PARS
#define SKY_PARS
uniform highp sampler3D uSkyVol;
uniform sampler2D uGroundMap;
uniform vec4 uSkyBox;
uniform float uSkyTop, uSkyOn;
uniform vec3 uBounce;
vec3 worldPos() { return cameraPosition - vViewPosition * mat3( viewMatrix ); }
// Fraction of the sky's light that reaches a surface facing n, and the share of sky seen by the ground below it.
vec2 skyLight( vec3 p, vec3 n ) {
	p += n * 0.55;
	vec2 uv = ( p.xz - uSkyBox.xy ) * uSkyBox.zw;
	float edge = smoothstep( 0.0, 0.03, min( min( uv.x, 1.0 - uv.x ), min( uv.y, 1.0 - uv.y ) ) );
	if ( uSkyOn < 0.5 || edge <= 0.0 ) return vec2( 1.0 );
	float h = p.y - texture2D( uGroundMap, uv ).r;
	vec3 at = vec3( uv, sqrt( clamp( h / uSkyTop, 0.0, 1.0 ) ) );
	vec4 v = texture( uSkyVol, at );
	float open = max( 0.5 + 0.5 * n.y, 0.02 );
	float lit = clamp( v.a * 0.5 + dot( v.xyz, n ), 0.0, 1.0 ) / open;
	return mix( vec2( 1.0 ), vec2( clamp( lit, 0.0, 1.0 ), v.a ), edge );
}
#endif
`;

const SKY_APPLY = /* glsl */ `
#if defined( STANDARD ) && defined( USE_ENVMAP )
{
	vec3 wp = worldPos(), wn = transformNormalByInverseViewMatrix( normal, viewMatrix );
	vec2 sky = skyLight( wp, wn );
	float down = 0.5 - 0.5 * wn.y;
	reflectedLight.indirectDiffuse *= sky.x;
	reflectedLight.indirectDiffuse += material.diffuseColor * uBounce * ( 1.0 - sky.x ) * ( 0.35 + 0.65 * sky.y ) * ( 0.7 + 0.6 * down );
	vec3 r = transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, normal ), viewMatrix );
	float seen = skyLight( wp, r ).x;
	// Where houses stand in the way of the sky, a shiny surface reflects their lit fronts instead.
	float open = mix( smoothstep( 0.15, 0.85, seen ), 1.0, 0.06 );
	reflectedLight.indirectSpecular *= open;
	reflectedLight.indirectSpecular += ( 1.0 - open ) * uBounce * 1.5 * EnvironmentBRDF( normal, geometryViewDir, material.specularColorBlended, material.specularF90, material.roughness );
	// Light skimming over matt paint, board edges or earth is stopped by whatever stands beside it, which no map here is fine enough to show.
	reflectedLight.indirectSpecular *= mix( 1.0, 0.12 + 0.88 * smoothstep( 0.0, 0.6, saturate( dot( normal, geometryViewDir ) ) ), smoothstep( 0.12, 0.34, material.roughness ) * ( 1.0 - material.metalness ) );
}
#endif
`;

let patched = false;
export function patchShaders() {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  C.lights_fragment_begin = replace(
    C.lights_fragment_begin,
    /#if \( NUM_DIR_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end\s*#endif/,
    SUN,
  );
  C.lights_physical_pars_fragment = C.lights_physical_pars_fragment + SKY_PARS;
  C.aomap_fragment = C.aomap_fragment + SKY_APPLY;
  // Every standard material picks up the shared uniforms; materials with their own hook call share() themselves.
  THREE.MeshStandardMaterial.prototype.onBeforeCompile = share;
}

export function share(shader: { uniforms: Record<string, THREE.IUniform> }) {
  Object.assign(shader.uniforms, G);
}
