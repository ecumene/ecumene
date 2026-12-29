import * as THREE from "three";

import type { City } from "../../data/today";
import { share } from "../../engine/globals";
import { STATIC } from "../../engine/sun";
import { farFog } from "../modules/harbour/glsl";
import { MIRRORED } from "../modules/harbour/mirror";

/** The five sides of a box that can be seen: the roof, then the walls. For each corner its place in the box, the way the side faces, and its place on the side, counted down from the eaves. */
const SIDES: [number[], number[][]][] = [
  [
    [0, 0, 1],
    [
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1],
    ],
  ],
  [
    [1, 0, 0],
    [
      [1, -1, 0],
      [1, 1, 0],
      [1, 1, 1],
      [1, -1, 1],
    ],
  ],
  [
    [0, 1, 0],
    [
      [1, 1, 0],
      [-1, 1, 0],
      [-1, 1, 1],
      [1, 1, 1],
    ],
  ],
  [
    [-1, 0, 0],
    [
      [-1, 1, 0],
      [-1, -1, 0],
      [-1, -1, 1],
      [-1, 1, 1],
    ],
  ],
  [
    [0, -1, 0],
    [
      [-1, -1, 0],
      [1, -1, 0],
      [1, -1, 1],
      [-1, -1, 1],
    ],
  ],
];

const VERT_PARS = /* glsl */ `
attribute vec4 aAt, aBox, aKind;
vec2 boxWay() { float t = aAt.w * 4.7936899e-5; return vec2( cos( t ), sin( t ) ); }
/** A corner of the box. Its walls go a little way into the ground. */
vec3 boxAt( vec3 q ) { vec2 u = boxWay(), p = aAt.xy * 0.02 + u * ( q.x * aBox.x * 0.01 ) + vec2( - u.y, u.x ) * ( q.y * aBox.y * 0.01 ); return vec3( p.x, aAt.z * 0.02 + ( q.z > 0.5 ? aBox.z : - aBox.w - 40.0 ) * 0.01, - p.y ); }
`;
const FACE = /* glsl */ `
varying vec2 vFace; flat varying vec4 vBox;
`;
const VERT = /* glsl */ `
vBox = vec4( normal.z > 0.5 ? aBox.xy * 0.02 : vec2( ( abs( normal.x ) > 0.5 ? aBox.y : aBox.x ) * 0.02, ( aBox.z + aBox.w + 40.0 ) * 0.01 ), normal.z, mod( floor( aKind.x / 8.0 ), 2.0 ) ); vFace = uv * vBox.xy;
vHouse = aKind.y + aKind.z * 256.0 + aKind.w * 65536.0;
`;
const PARS = /* glsl */ `
uniform float uWet, uOver, uChosen; varying vec2 vFace; flat varying vec4 vBox; flat varying float vHouse;
`;
/** A house on paper: blank walls and an inked edge, which thins out where the house is only a few pixels wide. Sheds are grey, as on the plans. */
const COLOUR = /* glsl */ `
{
	vec2 w = max( fwidth( vFace ), 1e-4 ), e = vBox.z > 0.5 ? min( vFace, vBox.xy - vFace ) : vec2( min( vFace.x, vBox.x - vFace.x ), vFace.y ), t = max( vec2( 0.055 ), 0.55 * w ), k = ( 1.0 - smoothstep( t - 0.5 * w, t + 0.5 * w, e ) ) * smoothstep( 4.0, 18.0, vBox.xy / w );
	vec3 paper = mix( vec3( 1.32, 1.18, 0.87 ), vec3( 0.72, 0.665, 0.54 ), vBox.w ); paper = abs( vHouse - uChosen ) < 0.5 ? vec3( 1.25, 0.86, 0.12 ) : abs( vHouse - uOver ) < 0.5 ? vec3( 1.3, 1.03, 0.42 ) : paper;
	diffuseColor.rgb = mix( paper * ( 1.0 - 0.2 * uWet ), vec3( 0.016, 0.012, 0.007 ), 0.9 * max( k.x, k.y ) );
	// Light thrown back by the paper round it, so that a wall in the shade is still white.
	totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.9, 0.72 ) * directionalLights[ 0 ].color * ( vBox.z > 0.5 ? 0.02 : 0.075 );
}
`;

/** Every house of today's map as a box of its size and height: one mesh for each square of a kilometre, drawn from the numbers in the file as they are. */
export class Boxes {
  readonly group = new THREE.Group();
  readonly u = { uOver: { value: -1 }, uChosen: { value: -1 } };

  constructor(city: City) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }),
      at = (s: { vertexShader: string }) =>
        (s.vertexShader = s.vertexShader
          .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
          .replace("#include <begin_vertex>", "vec3 transformed = boxAt( position );"));
    m.onBeforeCompile = (s) => {
      share(s);
      Object.assign(s.uniforms, this.u);
      at(s);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\n${FACE}flat varying float vHouse;`)
        .replace(
          "#include <beginnormal_vertex>",
          "vec2 way = boxWay(), out_ = way * normal.x + vec2( - way.y, way.x ) * normal.y; vec3 objectNormal = vec3( out_.x, normal.z, - out_.y );",
        )
        .replace("#include <fog_vertex>", `#include <fog_vertex>\n${VERT}`);
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\n${PARS}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${COLOUR}`)
        .replace("#include <fog_fragment>", farFog());
    };
    m.customProgramCacheKey = () => "today-boxes";
    depth.onBeforeCompile = at;
    depth.customProgramCacheKey = () => "today-boxes-depth";
    const base = new THREE.BufferGeometry(),
      corner = SIDES.flatMap(([, p]) => p.flat()),
      face = SIDES.flatMap(([n, p]) => p.flatMap(() => n)),
      on = SIDES.flatMap(([n]) => (n[2] ? [0, 0, 1, 0, 1, 1, 0, 1] : [0, 1, 1, 1, 1, 0, 0, 0]));
    base.setAttribute(
      "position",
      new THREE.BufferAttribute(
        new Int8Array(corner.flatMap((v, i) => (i % 3 === 2 ? [v, 0] : [v]))),
        4,
      ),
    );
    base.setAttribute(
      "normal",
      new THREE.BufferAttribute(
        new Int8Array(face.flatMap((v, i) => (i % 3 === 2 ? [v, 0] : [v]))),
        4,
      ),
    );
    base.setAttribute(
      "uv",
      new THREE.BufferAttribute(new Uint8Array(on.flatMap((v, i) => (i % 2 ? [v, 0, 0] : [v]))), 4),
    );
    base.setIndex(SIDES.flatMap((_, k) => [0, 1, 2, 0, 2, 3].map((i) => k * 4 + i)));
    const n = city.marks.length,
      q = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Uint16Array(city.packed, i * n * 2, n));
    let house = 0;
    for (const c of city.cells) {
      const where = new Uint16Array((c.to - c.from) * 4),
        size = new Uint16Array(where.length),
        kind = new Uint8Array(where.length);
      let k = 0;
      for (let i = c.from; i < c.to; i++) {
        if (city.marks[i] & 4) house = i;
        if (city.hidden[i]) continue;
        where.set([q[0][i], q[1][i], q[2][i], q[5][i]], k);
        size.set([q[3][i], q[4][i], q[6][i], q[7][i]], k);
        kind.set([city.marks[i], house & 255, (house >> 8) & 255, house >> 16], k);
        k += 4;
      }
      if (!k) continue;
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      g.attributes = { ...base.attributes };
      g.instanceCount = k / 4;
      for (const [name, a] of [
        ["aAt", where],
        ["aBox", size],
        ["aKind", kind],
      ] as const) {
        const b = new THREE.InstancedBufferAttribute(a.slice(0, k), 4);
        b.onUpload(function (this: THREE.BufferAttribute) {
          this.array = new (a.constructor as Uint8ArrayConstructor)(0);
        });
        g.setAttribute(name, b);
      }
      // The mesh stands at the corner of its square, a hundred and some metres out, where the numbers in the file count from.
      const mesh = new THREE.Mesh(g, m),
        [x0, y0, z0, x1, y1, z1] = c.box;
      mesh.position.set(c.x - 128, -20, -(c.y - 128));
      g.boundingSphere = new THREE.Sphere(
        new THREE.Vector3((x0 + x1) / 2, (z0 + z1) / 2, -(y0 + y1) / 2).sub(mesh.position),
        Math.hypot(x1 - x0, y1 - y0, z1 - z0 + 1) / 2,
      );
      mesh.customDepthMaterial = depth;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.layers.enable(STATIC);
      if (Math.hypot(c.x + 512, c.y + 512) < 1900) mesh.layers.enable(MIRRORED);
      mesh.updateMatrixWorld();
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    }
  }
}
