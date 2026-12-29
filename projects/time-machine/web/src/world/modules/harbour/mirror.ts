import * as THREE from "three";

import type { Engine } from "../../../engine/engine";
import { LEVEL } from "./kit";

/** What stands on this layer is seen in the water. */
export const MIRRORED = 5;

/** The picture of the harbour that the water reflects: drawn at half size from an eye as far below the surface as the viewer is above it. */
export class Mirror {
  readonly u = {
    uMirror: { value: null as THREE.Texture | null },
    uMirrorDepth: { value: null as THREE.Texture | null },
    uMirrorAt: { value: new THREE.Matrix4() },
    uMirrorLens: { value: new THREE.Vector2(0, 1) },
    uMirrorOn: { value: 0 },
  };
  private eye = new THREE.PerspectiveCamera();
  private target: THREE.WebGLRenderTarget | null = null;
  private size = new THREE.Vector2();
  private clear = new THREE.Color();

  constructor(
    private engine: Engine,
    private under: { value: number },
  ) {
    this.eye.layers.set(MIRRORED);
  }

  draw() {
    const { renderer: r, scene, camera } = this.engine,
      e = this.eye,
      c = camera.matrixWorld.elements;
    if (camera.position.y <= LEVEL + 0.02) {
      this.u.uMirrorOn.value = 0;
      return;
    }
    r.getDrawingBufferSize(this.size);
    const w = Math.max(1, Math.round(this.size.x / 2)),
      h = Math.max(1, Math.round(this.size.y / 2));
    if (!this.target) {
      // Lights only reach what shares a layer with the eye.
      scene.traverse((o) => {
        if (o instanceof THREE.Light) o.layers.enable(MIRRORED);
      });
      this.target = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType),
      });
      this.u.uMirror.value = this.target.texture;
      this.u.uMirrorDepth.value = this.target.depthTexture;
    } else if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    // The columns of the camera's matrix are its right, up and backward axes. Turned over in the water they make a left-handed set, so the picture is taken flipped and the texture matrix puts it right.
    e.matrixAutoUpdate = e.matrixWorldAutoUpdate = false;
    e.matrixWorld.set(
      -c[0],
      c[4],
      c[8],
      c[12],
      c[1],
      -c[5],
      -c[9],
      2 * LEVEL - c[13],
      -c[2],
      c[6],
      c[10],
      c[14],
      0,
      0,
      0,
      1,
    );
    e.matrixWorldInverse.copy(e.matrixWorld).invert();
    e.fov = camera.fov;
    e.aspect = camera.aspect;
    e.near = camera.near;
    e.far = camera.far;
    e.view = camera.view ? { ...camera.view, offsetX: -camera.view.offsetX } : null;
    e.updateProjectionMatrix();
    this.u.uMirrorAt.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(e.projectionMatrix)
      .multiply(e.matrixWorldInverse);
    this.u.uMirrorLens.value.set(e.projectionMatrix.elements[10], e.projectionMatrix.elements[14]);
    const was = {
      target: r.getRenderTarget(),
      background: scene.background,
      shadows: r.shadowMap.autoUpdate,
      alpha: r.getClearAlpha(),
    };
    r.getClearColor(this.clear);
    scene.background = null;
    r.shadowMap.autoUpdate = false;
    scene.matrixWorldAutoUpdate = false;
    this.under.value = 1;
    r.setRenderTarget(this.target);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, e);
    r.setRenderTarget(was.target);
    r.setClearColor(this.clear, was.alpha);
    scene.background = was.background;
    r.shadowMap.autoUpdate = was.shadows;
    scene.matrixWorldAutoUpdate = true;
    this.under.value = 0;
    this.u.uMirrorOn.value = 1;
  }
  off() {
    this.u.uMirrorOn.value = 0;
  }
}
