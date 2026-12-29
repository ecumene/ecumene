import * as THREE from "three";

import { share } from "../../../engine/globals";
import type { V3 } from "../../buildings/mesher";
import type { RGB } from "./mesh";
import { SHOWN, swap, U } from "./skin";

/** Point of a wire hung from a to b with its middle `sag` metres below the straight line. */
export const along = (a: V3, b: V3, sag: number, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t),
  a[2] + (b[2] - a[2]) * t,
];

/** Overhead wires as ribbons that face the viewer and never get thinner than a pixel: what they gain in width they lose in darkness, so a far wire is a faint line and not a row of dots. */
export class Wires {
  private p: number[] = [];
  private d: number[] = [];
  private h: number[] = [];
  private i: number[] = [];
  get triangles() {
    return this.i.length / 3;
  }
  hang(a: V3, b: V3, sag: number, r: number, sure: number) {
    const n = Math.max(3, Math.min(9, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 5))),
      from = this.p.length / 3;
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        p = along(a, b, sag, t),
        e = [b[0] - a[0], b[1] - a[1] - 4 * sag * (1 - 2 * t), b[2] - a[2]],
        L = Math.hypot(...e) || 1;
      for (const q of [1, -1]) {
        this.p.push(...p);
        this.d.push(e[0] / L, e[1] / L, e[2] / L, sure);
        this.h.push(q * r);
      }
      if (j) {
        const k = from + j * 2;
        this.i.push(k - 2, k - 1, k + 1, k - 2, k + 1, k);
      }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, v, n] of [
      ["position", this.p, 3],
      ["aRun", this.d, 4],
      ["aHalf", this.h, 1],
    ] as const)
      g.setAttribute(name, new THREE.Float32BufferAttribute(v, n));
    g.setIndex(this.i);
    return g;
  }
}

export function wireMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0x1d1a17,
    roughness: 0.9,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, U);
    s.vertexShader = swap(
      s.vertexShader,
      [
        "#include <common>",
        "#include <common>\nattribute vec4 aRun; attribute float aHalf; uniform float uTall; varying float vShare, vSure;",
      ],
      [
        "#include <beginnormal_vertex>",
        "vec3 objectNormal = normalize( vec3( 0.0, 1.0, 0.0 ) + 0.6 * normalize( cameraPosition - position ) );",
      ],
      [
        "#include <project_vertex>",
        /* glsl */ `
	vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
	vec3 run = ( modelViewMatrix * vec4( aRun.xyz, 0.0 ) ).xyz, across = normalize( cross( run, mvPosition.xyz ) );
	float pixel = - mvPosition.z * 2.0 / ( projectionMatrix[ 1 ][ 1 ] * uTall ), wide = max( abs( aHalf ), 0.62 * pixel );
	mvPosition.xyz += across * wide * sign( aHalf ); vShare = pow( min( 1.0, abs( aHalf ) / wide ), 0.72 ); vSure = aRun.w;
	gl_Position = projectionMatrix * mvPosition;`,
      ],
    );
    s.fragmentShader = swap(
      s.fragmentShader,
      [
        "#include <common>",
        "#include <common>\nuniform float uSnow, uShow; varying float vShare, vSure;",
      ],
      [
        "#include <color_fragment>",
        `float sure = vSure; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.44, 0.47 ), uSnow * 0.3 );\n${SHOWN}\ndiffuseColor.a = vShare;`,
      ],
    );
  };
  m.customProgramCacheKey = () => "furniture-wire";
  return m;
}

/** The glow round a burning lamp: colour, and how wide it is in metres. */
export interface Glow {
  at: V3;
  hue: RGB;
  wide: number;
}
export function glows(list: Glow[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      list.flatMap((l) => l.at),
      3,
    ),
  );
  g.setAttribute(
    "aHue",
    new THREE.Float32BufferAttribute(
      list.flatMap((l) => [...l.hue, l.wide]),
      4,
    ),
  );
  return g;
}
export const uMist = { value: 0.001 };
export function glowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uMist },
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */ `
attribute vec4 aHue; uniform float uTall, uLit, uMist; varying vec3 vHue;
void main() {
	vec4 p = modelViewMatrix * vec4( position, 1.0 ); float far = length( p.xyz ), thick = clamp( uMist * 40.0, 0.0, 1.0 ); p.xyz *= 1.0 - 0.3 / max( far, 0.6 );
	gl_Position = projectionMatrix * p; gl_PointSize = min( 420.0, aHue.a * ( 1.0 + 1.6 * thick ) * projectionMatrix[ 1 ][ 1 ] * uTall * 0.5 / max( 0.3, - p.z ) );
	vHue = aHue.rgb * uLit * exp( - pow( uMist * far, 2.0 ) ) * ( 0.6 + 0.5 * thick );
}`,
    fragmentShader: /* glsl */ `
uniform float uGlare; varying vec3 vHue;
void main() { float r = length( gl_PointCoord - 0.5 ) * 2.0, g = max( 0.0, 1.0 - r ); gl_FragColor = vec4( vHue * uGlare * ( 0.42 * pow( g, 4.0 ) + 0.09 * g * g ), 1.0 ); }`,
  });
}
