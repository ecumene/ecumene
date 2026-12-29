import { Pass } from "postprocessing";
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const W = 24,
  H = 14;
/**
 * A light meter. It shrinks each picture to a few hundred spots, reads them back and says how much to open or close the exposure, so the eye
 * adapts when the viewer walks from a sunny street into a lane. The lower middle counts most and the sky hardly at all.
 */
export class Meter extends Pass {
  private small = new THREE.WebGLRenderTarget(W, H, {
    type: THREE.FloatType,
    depthBuffer: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  private quad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tex: { value: null } },
      depthTest: false,
      depthWrite: false,
      vertexShader:
        "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
      fragmentShader: /* glsl */ `uniform sampler2D tex; varying vec2 vUv;
void main() { vec4 s = vec4( 0.0 ); for ( int j = 0; j < 4; j ++ ) for ( int i = 0; i < 4; i ++ ) { vec3 c = texture2D( tex, vUv + ( vec2( float( i ), float( j ) ) - 1.5 ) / vec2( ${W * 4}.0, ${H * 4}.0 ) ).rgb; s.r += log2( max( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 ) ); } gl_FragColor = s / 16.0; }`,
    }),
  );
  private data = new Float32Array(W * H * 4);
  private busy = false;
  private count = 0;
  /** How bright the scene is, as a log2 luminance before exposure. */
  level: number | null = null;
  every = 6;
  constructor() {
    super("Meter");
    this.needsSwap = false;
  }
  override render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget) {
    if (this.busy || this.count++ % this.every) return;
    const was = renderer.getRenderTarget();
    (this.quad.material as THREE.ShaderMaterial).uniforms.tex.value = input.texture;
    renderer.setRenderTarget(this.small);
    this.quad.render(renderer);
    renderer.setRenderTarget(was);
    if (this.every === 1) {
      renderer.readRenderTargetPixels(this.small, 0, 0, W, H, this.data);
      this.sum();
      return;
    }
    this.busy = true;
    void renderer
      .readRenderTargetPixelsAsync(this.small, 0, 0, W, H, this.data)
      .then(
        () => this.sum(),
        () => {},
      )
      .finally(() => {
        this.busy = false;
      });
  }
  private sum() {
    let s = 0,
      n = 0;
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const y = j / (H - 1),
          x = Math.abs(i / (W - 1) - 0.5) * 2,
          w = (y < 0.62 ? 1 : 0.18) * (1 - 0.45 * x);
        s += this.data[(j * W + i) * 4] * w;
        n += w;
      }
    this.level = s / n;
  }
  override dispose() {
    this.small.dispose();
    this.quad.dispose();
  }
}
