import * as THREE from "three";

import { pending } from "../../../engine/materials";
import { MOVING } from "../../../engine/sun";
import { LOOK, vehicleMaterial } from "./material";
import { loadSkins, MODELS } from "./skins";
import { geometry, readGlb, type Look } from "./stock";

/** A gait or a way of standing: first row in the table of bone matrices, frames, seconds, and metres a second. */
type Clip = [number, number, number, number];
interface HerdSpec {
  bones: number;
  hand: number;
  /** Where the reins leave the collar of a horse, and where a person's hands are in each clip. */ rein?: [
    number,
    number,
    number,
  ];
  hold?: Record<string, [number, number, number]>;
  clips: Record<string, Clip>;
  moves: [number, number, number];
  size: [number, number, number];
  tail: number;
  tip: number;
}

const pars = (hand: number) => /* glsl */ `
uniform highp sampler2D uMoves;
attribute vec4 aJoint, aWeight, aPose;
attribute vec3 aHand;
attribute float aRow;
mat3x4 bones( float f ) {
	int y = int( f ); float k = f - float( y ); mat3x4 m = mat3x4( 0.0 );
	for ( int i = 0; i < 4; i ++ ) {
		float w = aWeight[ i ]; if ( w == 0.0 ) continue; int b = int( aJoint[ i ] + 0.5 );
		if ( b == ${hand} ) { m += w * mat3x4( 1.0, 0.0, 0.0, aHand.x, 0.0, 1.0, 0.0, aHand.y, 0.0, 0.0, 1.0, aHand.z ); continue; }
		for ( int r = 0; r < 3; r ++ ) m[ r ] += w * mix( texelFetch( uMoves, ivec2( b * 3 + r, y ), 0 ), texelFetch( uMoves, ivec2( b * 3 + r, y + 1 ), 0 ), k );
	}
	return m;
}
mat3x4 pose() { mat3x4 m = bones( aPose.x ); if ( aPose.z > 0.001 ) { mat3x4 n = bones( aPose.y ); for ( int r = 0; r < 3; r ++ ) m[ r ] = mix( m[ r ], n[ r ], aPose.z ); } return m; }
`;
const MOVE = /* glsl */ `#include <begin_vertex>
	transformed = vec4( position, 1.0 ) * posed;
	if ( aSurf.y > 18.5 && aSurf.y < 19.5 && aPose.w < 0.5 ) transformed = vec3( 0.0 );`;

/** One animal or walker in the scene. */
export interface Beast {
  at: THREE.Matrix4;
  clip: string;
  phase: number;
  /** The clip it is changing to, and how far it has got. */ next: string;
  blend: number;
  look: Look;
  hand: THREE.Vector3;
  reins: boolean;
  on: boolean;
  far: number;
}

/** A skinned model drawn many times, each in its own pose. Three levels of detail, one call for each that is in use. */
export class Herd {
  readonly group = new THREE.Group();
  readonly all: Beast[] = [];
  spec!: HerdSpec;
  private levels: {
    mesh: THREE.InstancedMesh;
    pose: THREE.InstancedBufferAttribute;
    hand: THREE.InstancedBufferAttribute;
    row: THREE.InstancedBufferAttribute;
  }[] = [];
  private readonly look: Float32Array;
  private readonly table: THREE.DataTexture;
  private frustum = new THREE.Frustum();
  private view = new THREE.Matrix4();
  private ball = new THREE.Sphere();

  constructor(
    readonly name: string,
    readonly max: number,
  ) {
    this.look = new Float32Array(max * LOOK * 4);
    this.table = new THREE.DataTexture(this.look, LOOK, max, THREE.RGBAFormat, THREE.FloatType);
  }

  /** Fetch the model and its pictures. */
  async load(aniso: number) {
    const work = readGlb(`${MODELS}${this.name}.glb`),
      pictures = loadSkins(this.name, aniso);
    pending.push(work.catch(() => {}));
    const { extras, meshes, numbers } = await work,
      skins = await pictures,
      spec = (this.spec = extras as unknown as HerdSpec),
      [table, rows, wide] = spec.moves,
      moves = new THREE.DataTexture(
        numbers(table) as Float32Array<ArrayBuffer>,
        wide / 4,
        rows,
        THREE.RGBAFormat,
        THREE.FloatType,
      );
    moves.needsUpdate = true;
    const more = (s: THREE.WebGLProgramParametersWithUniforms) => {
      s.uniforms.uMoves = { value: moves };
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\n${pars(spec.hand)}`)
        .replace(
          "#include <beginnormal_vertex>",
          "#include <beginnormal_vertex>\n\tmat3x4 posed = pose(); objectNormal = vec4( objectNormal, 0.0 ) * posed;",
        )
        .replace("#include <begin_vertex>", MOVE);
    };
    const material = vehicleMaterial(
        skins,
        { value: this.table },
        "int( aRow + 0.5 )",
        `herd-${this.name}`,
        true,
        more,
      ),
      depth = new THREE.MeshDepthMaterial();
    depth.onBeforeCompile = (s) => {
      s.uniforms.uMoves = { value: moves };
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          `#include <common>\nattribute vec4 aSurf;\n${pars(spec.hand)}`,
        )
        .replace(
          "#include <begin_vertex>",
          MOVE.replace("transformed = vec4", "mat3x4 posed = pose(); transformed = vec4"),
        );
    };
    depth.customProgramCacheKey = () => `herd-depth-${this.name}`;
    this.levels = [0, 1, 2].map((d) => {
      const a = [...meshes].find(([k]) => k.endsWith(`.${d}`))![1],
        g = geometry(a),
        make = (n: number) => {
          const t = new THREE.InstancedBufferAttribute(new Float32Array(this.max * n), n);
          t.setUsage(THREE.DynamicDrawUsage);
          return t;
        },
        pose = make(4),
        hand = make(3),
        row = make(1);
      g.setAttribute("aJoint", new THREE.BufferAttribute(a.JOINTS_0, 4));
      g.setAttribute("aWeight", new THREE.BufferAttribute(a.WEIGHTS_0, 4, true));
      g.setAttribute("aPose", pose);
      g.setAttribute("aHand", hand);
      g.setAttribute("aRow", row);
      const mesh = new THREE.InstancedMesh(g, material, this.max);
      mesh.count = 0;
      mesh.visible = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.layers.enable(MOVING);
      mesh.customDepthMaterial = depth;
      this.group.add(mesh);
      return { mesh, pose, hand, row };
    });
    return this;
  }

  /** Whether there is no room for `n` more. One added all the same is not seen. */
  full(n: number) {
    return this.all.length + n > this.max;
  }
  add(look: Look): Beast {
    const b: Beast = {
      at: new THREE.Matrix4(),
      clip: "stand",
      phase: Math.random(),
      next: "stand",
      blend: 0,
      look,
      hand: new THREE.Vector3(),
      reins: false,
      on: true,
      far: 0,
    };
    if (this.full(1)) return b;
    this.all.push(b);
    this.paint();
    return b;
  }
  remove(b: Beast) {
    const i = this.all.indexOf(b);
    if (i >= 0) {
      this.all.splice(i, 1);
      this.paint();
    }
  }
  /** Write the look of every one again, after any has changed. */
  paint() {
    this.all.forEach((b, i) => {
      const l = b.look,
        k = i * LOOK * 4,
        t = this.look;
      t.set(l.paint[0], k);
      t[k + 3] = l.dirt;
      t.set(l.paint[1], k + 4);
      t[k + 7] = l.age;
      t.set(l.paint[2], k + 8);
      t[k + 11] = l.snow;
      t[k + 12] = l.seed;
      t[k + 13] = l.here;
      t[k + 14] = l.lamps;
      t[k + 15] = 0;
    });
    this.table.needsUpdate = true;
  }

  /** Sort all of them into levels of detail and hand them to the graphics card. Anything well behind the camera and out of its shadow range is left out. */
  draw(camera: THREE.Camera, near: number, middle: number) {
    if (!this.levels.length) return;
    this.frustum.setFromProjectionMatrix(
      this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
      camera.reversedDepth,
    );
    const n = [0, 0, 0],
      { clips } = this.spec;
    this.all.forEach((b, i) => {
      if (!b.on) return;
      const e = b.at.elements;
      b.far = Math.hypot(
        e[12] - camera.position.x,
        e[13] - camera.position.y,
        e[14] - camera.position.z,
      );
      this.ball.center.set(e[12], e[13] + 1, e[14]);
      this.ball.radius = 1.6;
      if (b.far > 24 && !this.frustum.intersectsSphere(this.ball)) return;
      const l = b.far < near ? 2 : b.far < middle ? 1 : 0,
        L = this.levels[l],
        k = n[l]++,
        a = clips[b.clip],
        c = clips[b.next];
      L.mesh.instanceMatrix.array.set(e, k * 16);
      L.pose.setXYZW(
        k,
        a[0] + (b.phase % 1) * a[1],
        c[0] + (b.phase % 1) * c[1],
        b.clip === b.next ? 0 : b.blend,
        b.reins ? 1 : 0,
      );
      L.hand.setXYZ(k, b.hand.x, b.hand.y, b.hand.z);
      L.row.setX(k, i);
    });
    this.levels.forEach((L, l) => {
      L.mesh.count = n[l];
      L.mesh.visible = n[l] > 0;
      if (n[l])
        for (const a of [L.mesh.instanceMatrix, L.pose, L.hand, L.row]) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, n[l] * a.itemSize);
          a.needsUpdate = true;
        }
    });
  }
}
