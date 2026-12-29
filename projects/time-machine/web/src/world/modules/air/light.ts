import * as THREE from "three";

import type { Engine } from "../../../engine/engine";
import { G } from "../../../engine/globals";

/** Light for things too small or too thin to be lit as surfaces: the haze at the horizon, the sky as a whole, what street and walls throw back, the sun, and how wide a pixel is at one metre. */
export const LIGHT = {
  uHaze: { value: new THREE.Color() },
  uSky: { value: new THREE.Color() },
  uBounce: { value: new THREE.Color() },
  uSunLight: { value: new THREE.Color() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uPixel: { value: 0.001 },
};
export const LIGHT_GLSL = /* glsl */ `
uniform vec3 uHaze, uSky, uBounce, uSunLight, uSunDir; uniform float uPixel;
// What thin smoke, dust or breath sends to the eye per unit of what it hides: light from all round, half of it from below, with so much of the sky open;
// and as much sunlight as gets there, most of it thrown forward and the rest evenly. Where the sun does not get, the ground is darker too.
vec3 scatter( vec3 look, float forward, float open, float sunlit ) {
	float g = forward, beam = ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * dot( look, uSunDir ), 1.5 );
	// The more a thing throws light straight on, the more it shows of the bright sky low behind it.
	vec3 round_ = mix( uBounce * ( 0.45 + 0.55 * sunlit ), uSky, 0.5 * open ); round_ = mix( round_, uHaze, 0.35 * g * g * smoothstep( - 0.5, 0.2, look.y ) );
	return round_ + sunlit * uSunLight * mix( beam, 1.0, 0.3 ) / 12.566;
}
`;

/**
 * Settings for things that veil what is behind them. They blend without being marked transparent, and are drawn after the solid things by their
 * renderOrder: one transparent material in the scene makes the pass that darkens corners draw all such things twice more into pictures of its own,
 * which costs more than everything in this module together.
 */
export const VEIL = {
  premultipliedAlpha: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;

let sun: THREE.DirectionalLight | undefined;
const white = new THREE.Color(),
  size = new THREE.Vector2();
/** Read the light as the weather has set it. */
export function readLight({ scene, camera, renderer }: Engine) {
  if (scene.fog) LIGHT.uHaze.value.copy(scene.fog.color);
  if (scene.background instanceof THREE.DataTexture)
    LIGHT.uSky.value.fromArray(scene.background.userData.mean);
  // Snow throws light back without the colour of earth.
  const back = G.uBounce.value;
  LIGHT.uBounce.value
    .copy(back)
    .lerp(white.setScalar(Math.max(back.r, back.g, back.b)), G.uSnow.value);
  sun ??= scene.children.find(
    (c): c is THREE.DirectionalLight => c instanceof THREE.DirectionalLight,
  );
  if (sun) {
    LIGHT.uSunLight.value.copy(sun.color).multiplyScalar(sun.intensity);
    LIGHT.uSunDir.value.subVectors(sun.position, sun.target.position).normalize();
  }
  LIGHT.uPixel.value =
    (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) /
    renderer.getDrawingBufferSize(size).y;
}
