import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

import { G } from "./globals";
import { halves } from "./upload";

/**
 * How much sky each point of the town can see. For every cell of a 1 m grid, at ten heights above the ground, it looks in 24
 * directions across a height map of ground and roofs and stores the visible sky as a colour: rgb = mean direction, a = share.
 * Narrow lanes come out darker than open streets, and a wall is lit from the side the light really comes from.
 */
const SLICES = 10;
const TOP = 20;

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const LOOK = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uRoofs, uFloor;
uniform vec2 uSize;
uniform float uHeight;
void main() {
	float y = texture2D( uFloor, vUv ).r + uHeight;
	if ( texture2D( uRoofs, vUv ).r > y + 0.3 ) { gl_FragColor = vec4( 0.0, 0.0, 0.0, -1.0 ); return; }
	vec4 sum = vec4( 0.0 );
	for ( int k = 0; k < 24; k ++ ) {
		float az = ( float( k ) + 0.5 ) * 6.2831853 / 24.0;
		vec2 dir = vec2( cos( az ), sin( az ) );
		float best = 0.0, d = 0.9;
		for ( int j = 0; j < 17; j ++ ) {
			vec2 q = vUv + dir * d / uSize;
			if ( q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ) break;
			best = max( best, ( texture2D( uRoofs, q ).r - y ) / d );
			d *= 1.32;
		}
		float th = atan( best ), s = sin( th ), c = cos( th );
		float flatways = 0.7853982 - 0.5 * th - 0.5 * s * c;
		sum += vec4( dir.x * flatways, 0.5 * c * c, dir.y * flatways, 1.0 - s );
	}
	gl_FragColor = sum / 24.0;
}`;

// Cells inside a building take the average of the open cells beside them, so walls do not pick up darkness from indoors.
const FILL = /* glsl */ `
precision highp float;
precision highp sampler3D;
varying vec2 vUv;
uniform sampler3D uVol;
uniform vec2 uSize;
uniform float uSlice;
void main() {
	vec4 v = texture( uVol, vec3( vUv, uSlice ) );
	if ( v.a < 0.0 ) {
		vec4 s = vec4( 0.0 ); float n = 0.0;
		for ( int j = -2; j <= 2; j ++ ) for ( int i = -2; i <= 2; i ++ ) {
			vec4 q = texture( uVol, vec3( vUv + vec2( float( i ), float( j ) ) / uSize, uSlice ) );
			if ( q.a >= 0.0 ) { float w = 1.0 / float( 1 + i * i + j * j ); s += q * w; n += w; }
		}
		v = n > 0.0 ? s / n : vec4( 0.0, 0.2, 0.0, 0.4 );
	}
	gl_FragColor = v;
}`;

export class SkyVisibility {
  readonly nx: number;
  readonly nz: number;
  readonly roofs: Float32Array;
  private floor: Float32Array;
  private roofTex: THREE.DataTexture;
  private floorTex: THREE.DataTexture;
  private raw: THREE.WebGL3DRenderTarget;
  private vol: THREE.WebGL3DRenderTarget;
  private look: THREE.ShaderMaterial;
  private fill: THREE.ShaderMaterial;
  private quad = new FullScreenQuad();
  private step = -1;

  /** box: x0, z0, x1, z1 in scene metres. height(x, z) gives the ground. */
  constructor(
    private renderer: THREE.WebGLRenderer,
    readonly box: [number, number, number, number],
    private height: (x: number, z: number) => number,
    readonly cell = 1,
  ) {
    const [x0, z0, x1, z1] = box;
    this.nx = Math.round((x1 - x0) / cell);
    this.nz = Math.round((z1 - z0) / cell);
    this.floor = new Float32Array(this.nx * this.nz);
    this.roofs = this.floor.slice();
    const tex = () => {
      const t = new THREE.DataTexture(
        new Uint16Array(this.nx * this.nz),
        this.nx,
        this.nz,
        THREE.RedFormat,
        THREE.HalfFloatType,
      );
      t.minFilter = t.magFilter = THREE.LinearFilter;
      return t;
    };
    const floorTex = (this.floorTex = tex());
    this.roofTex = tex();
    const target = () => {
      const t = new THREE.WebGL3DRenderTarget(this.nx, this.nz, SLICES, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
      });
      t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
      return t;
    };
    this.raw = target();
    this.vol = target();
    this.raw.texture.minFilter = this.raw.texture.magFilter = THREE.NearestFilter;
    const uSize = { value: new THREE.Vector2(x1 - x0, z1 - z0) };
    this.look = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: LOOK,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uRoofs: { value: this.roofTex },
        uFloor: { value: floorTex },
        uSize,
        uHeight: { value: 0 },
      },
    });
    this.fill = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FILL,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uVol: { value: this.raw.texture },
        uSize: { value: new THREE.Vector2(this.nx, this.nz) },
        uSlice: { value: 0 },
      },
    });
    G.uSkyVol.value = this.vol.texture;
    G.uGroundMap.value = floorTex;
    G.uSkyBox.value.set(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0));
    G.uSkyTop.value = TOP;
    this.level();
  }

  /** Read the ground again, after it has been reshaped. */
  level() {
    const [x0, z0] = this.box,
      c = this.cell;
    for (let j = 0; j < this.nz; j++)
      for (let i = 0; i < this.nx; i++)
        this.floor[j * this.nx + i] = this.height(x0 + (i + 0.5) * c, z0 + (j + 0.5) * c);
    this.send(this.floor, this.floorTex);
    this.reset();
  }

  /** Start again with the ground only. Then raise() each building and call bake(). */
  reset() {
    this.roofs.set(this.floor);
  }

  /** Raise every cell inside a polygon (scene x, z) to top(x, z). */
  raise(poly: [number, number][], top: (x: number, z: number) => number) {
    const [x0, z0] = this.box,
      c = this.cell;
    let lo = Infinity,
      hi = -Infinity;
    for (const [, z] of poly) {
      lo = Math.min(lo, z);
      hi = Math.max(hi, z);
    }
    for (
      let j = Math.max(0, Math.ceil((lo - z0) / c - 0.5));
      j < Math.min(this.nz, (hi - z0) / c - 0.5);
      j++
    ) {
      const z = z0 + (j + 0.5) * c,
        xs: number[] = [];
      for (let i = 0; i < poly.length; i++) {
        const [ax, az] = poly[i],
          [bx, bz] = poly[(i + 1) % poly.length];
        if (az > z !== bz > z) xs.push(ax + ((z - az) / (bz - az)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (
          let i = Math.max(0, Math.ceil((xs[k] - x0) / c - 0.5));
          i < Math.min(this.nx, (xs[k + 1] - x0) / c - 0.5);
          i++
        ) {
          const n = j * this.nx + i;
          this.roofs[n] = Math.max(this.roofs[n], top(x0 + (i + 0.5) * c, z));
        }
    }
  }

  private send(from: Float32Array, to: THREE.DataTexture) {
    halves(from, to.image.data as Uint16Array<ArrayBuffer>);
    to.needsUpdate = true;
  }

  bake(now = false) {
    this.send(this.roofs, this.roofTex);
    this.step = 0;
    if (now) while (this.step >= 0) this.tick();
  }

  /** One slice per frame, so a change of year never stalls the picture. */
  tick() {
    if (this.step < 0) return;
    const r = this.renderer,
      old = r.getRenderTarget(),
      auto = r.autoClear;
    r.autoClear = false;
    const s = this.step % SLICES,
      first = this.step < SLICES;
    if (first) {
      this.look.uniforms.uHeight.value = TOP * ((s + 0.5) / SLICES) ** 2;
      this.quad.material = this.look;
      r.setRenderTarget(this.raw, s);
    } else {
      this.fill.uniforms.uSlice.value = (s + 0.5) / SLICES;
      this.quad.material = this.fill;
      r.setRenderTarget(this.vol, s);
    }
    this.quad.render(r);
    r.setRenderTarget(old);
    r.autoClear = auto;
    this.step = this.step + 1 >= SLICES * 2 ? -1 : this.step + 1;
    // The first of the two volumes is only for the work itself. It is made anew the next time.
    if (this.step < 0) {
      G.uSkyOn.value = 1;
      this.raw.dispose();
    }
  }
}
