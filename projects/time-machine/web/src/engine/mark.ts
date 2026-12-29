import * as THREE from "three";

import { G } from "./globals";
import { STATE } from "./materials";

/**
 * The shape of the chosen building, white on black in a small picture of its own. The last step of the picture (see film.ts) draws a line round it. Nothing hides it there, so the line
 * also runs where another house stands in the way. The meshes are those of its block, drawn a second time; the state of each building says which of them is the chosen one. What is under the ground, such as the foot of a wall, does not count.
 */
export class Mark {
  readonly target: THREE.WebGLRenderTarget;
  /** Part of the picture the building is in: left, bottom, right, top, from 0 to 1. */
  readonly box = new THREE.Vector4(0, 0, 1, 1);
  private scene = new THREE.Scene();
  private around = new THREE.Box3();
  private at = new THREE.Vector3();
  private clear = new THREE.Color();
  private material = new THREE.ShaderMaterial({
    uniforms: { uState: STATE, uGroundMap: G.uGroundMap, uSkyBox: G.uSkyBox },
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
uniform sampler2D uState;
attribute float aSid;
varying vec3 vAt;
void main() {
	vAt = position;
	vec4 s = texelFetch( uState, ivec2( 0, int( aSid + 0.5 ) ), 0 );
	gl_Position = s.g > 0.95 && s.r > 0.5 ? projectionMatrix * modelViewMatrix * vec4( position, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uGroundMap;
uniform vec4 uSkyBox;
varying vec3 vAt;
void main() { if ( vAt.y < texture2D( uGroundMap, ( vAt.xz - uSkyBox.xy ) * uSkyBox.zw ).r ) discard; gl_FragColor = vec4( 1.0 ); }`,
  });
  /** For a shape that is a building by itself, with its foot on the ground. */
  private plain = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  constructor(samples: number) {
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      format: THREE.RedFormat,
      depthBuffer: false,
      samples,
    });
  }

  private walls: THREE.BufferGeometry | null = null;
  /** Whether a building is chosen. When it no longer is, its shape stays until the line and the dimness have faded (see Engine.render), and then this is called. */
  wanted = false;
  gone = () => {};
  /** Choose the meshes to look in, the space the building takes up, and its walls without openings, or the line would also run round the inside of every doorway. None to stop. */
  show(meshes: THREE.Mesh[] = [], around?: THREE.Box3, walls: THREE.BufferGeometry | null = null) {
    this.wanted = meshes.length > 0;
    if (!this.wanted) return;
    this.scene.clear();
    this.walls?.dispose();
    this.walls = walls;
    if (around) this.around.copy(around);
    for (const geometry of [...meshes.map((m) => m.geometry), ...(walls ? [walls] : [])]) {
      const m = new THREE.Mesh(geometry, this.material);
      m.frustumCulled = m.matrixAutoUpdate = false;
      this.scene.add(m);
    }
  }
  /** Draw the line round one shape that stands by itself. */
  outline(g: THREE.BufferGeometry) {
    this.wanted = true;
    this.scene.clear();
    this.walls?.dispose();
    this.walls = g;
    if (!g.boundingBox) g.computeBoundingBox();
    this.around.copy(g.boundingBox!);
    const m = new THREE.Mesh(g, this.plain);
    m.frustumCulled = m.matrixAutoUpdate = false;
    this.scene.add(m);
  }
  get on() {
    return this.scene.children.length > 0;
  }
  drop() {
    this.scene.clear();
    this.walls?.dispose();
    this.walls = null;
    this.gone();
  }

  draw(r: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
    this.bound(camera);
    const was = r.getRenderTarget(),
      alpha = r.getClearAlpha();
    r.getClearColor(this.clear);
    r.setRenderTarget(this.target);
    r.setClearColor(0, 0);
    r.clear(true, false, false);
    r.render(this.scene, camera);
    r.setRenderTarget(was);
    r.setClearColor(this.clear, alpha);
  }

  private bound(camera: THREE.PerspectiveCamera) {
    const { min, max } = this.around,
      p = this.at;
    let l = 1,
      b = 1,
      r = 0,
      t = 0;
    camera.updateMatrixWorld();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(
        camera.matrixWorldInverse,
      );
      if (p.z > -camera.near) return void this.box.set(0, 0, 1, 1);
      p.applyMatrix4(camera.projectionMatrix);
      l = Math.min(l, p.x / 2 + 0.5);
      r = Math.max(r, p.x / 2 + 0.5);
      b = Math.min(b, p.y / 2 + 0.5);
      t = Math.max(t, p.y / 2 + 0.5);
    }
    this.box.set(l, b, r, t);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.plain.dispose();
    this.walls?.dispose();
  }
}
