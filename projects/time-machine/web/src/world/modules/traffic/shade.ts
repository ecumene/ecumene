import * as THREE from "three";

import { share } from "../../../engine/globals";

/** Soft dark patches on the road under vehicles, where the sky does not reach. One quad each. */
export class Shade {
  readonly mesh: THREE.InstancedMesh;
  constructor(max: number) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      m = new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        color: 0,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
    m.onBeforeCompile = (s) => {
      share(s);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvAt = vec3( position.x, position.z, instanceColor.r ); vAt.z = instanceColor.r;",
        )
        .replace("#include <color_vertex>", "");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
        .replace(
          "#include <color_fragment>",
          "vec2 q = 1.0 - abs( vAt.xy ); diffuseColor.a = vAt.z * smoothstep( 0.0, 0.42, q.x ) * smoothstep( 0.0, 0.75, q.y );",
        );
    };
    this.mesh = new THREE.InstancedMesh(g, m, max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }
  begin() {
    this.mesh.count = 0;
  }
  /** A patch `long` by `wide` metres, its middle `f` ahead of the origin of `base`. */
  put(base: THREE.Matrix4, f: number, long: number, wide: number, dark: number) {
    const n = this.mesh.count;
    if (n >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(
      n,
      M.copy(base).multiply(S.makeScale(long / 2, 1, wide / 2).setPosition(f, 0.025, 0)),
    );
    this.mesh.instanceColor!.setXYZ(n, dark, 0, 0);
    this.mesh.count = n + 1;
  }
  end() {
    const n = this.mesh.count;
    this.mesh.visible = n > 0;
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor!]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
const M = new THREE.Matrix4(),
  S = new THREE.Matrix4();
