import * as THREE from "three";

import type { Engine } from "../../../engine/engine";
import { share } from "../../../engine/globals";
import { MOVING } from "../../../engine/sun";
import { watch } from "../../../store";
import { DETAIL, type Level } from "./body";
import type { Dressed } from "./body.worker";

/** Room kept in the buffers for one outfit's vertices and triangles, by degree of detail. */
const ROOM = [
  [27000, 31000],
  ...DETAIL.map(([cloth, head]) => [(cloth + head) * 1.7, cloth + head * 2]),
];
/** Bones a row of the pose picture holds, times 3 texels each; and its rows. */
const ACROSS = 768,
  DOWN = 72;
const ROW = 5,
  HAIR = 4;
/** Places in a person's row of dyes: garments first, then these. */
export const HEAD = 14,
  TRESSES = 15,
  PIECES = 14;

const PARS = /* glsl */ `
attribute vec4 bone, weight, part;
uniform highp sampler2D uPose, uWho;
mat3x4 boneAt( float start, float b ) { int i = int( start ) + int( b ) * 3; ivec2 p = ivec2( i % ${ACROSS}, i / ${ACROSS} ); return mat3x4( texelFetch( uPose, p, 0 ), texelFetch( uPose, p + ivec2( 1, 0 ), 0 ), texelFetch( uPose, p + ivec2( 2, 0 ), 0 ) ); }
`;
/** Each person has a row in uWho: where they stand and how they are turned, and in the spare corners how much of them is there, where their pose starts and which pictures they wear. */
const STAND = /* glsl */ `
int who = int( getIndirectIndex( gl_DrawID ) );
vec4 c0 = texelFetch( uWho, ivec2( 0, who ), 0 ), c1 = texelFetch( uWho, ivec2( 1, who ), 0 ), c2 = texelFetch( uWho, ivec2( 2, who ), 0 ), c3 = texelFetch( uWho, ivec2( 3, who ), 0 );
mat4 batchingMatrix = mat4( vec4( c0.xyz, 0.0 ), vec4( c1.xyz, 0.0 ), vec4( c2.xyz, 0.0 ), vec4( c3.xyz, 1.0 ) );
mat3x4 skin = weight.x * boneAt( c1.w, bone.x );
if ( weight.y > 0.0 ) skin += weight.y * boneAt( c1.w, bone.y );
if ( weight.z > 0.0 ) skin += weight.z * boneAt( c1.w, bone.z );
if ( weight.w > 0.0 ) skin += weight.w * boneAt( c1.w, bone.w );
`;
const BEGIN = "vec3 transformed = vec4( position, 1.0 ) * skin;";

const FRAG_PARS = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uColour, uBumps, uArm;
uniform float uWet, uShow;
varying vec2 vAt;
flat varying vec4 vLook;
flat varying vec3 vPlain, vDeep, vHair;
flat varying float vBasis;
varying float vOpen;
float hash12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
`;
const COLOUR = /* glsl */ `
if ( vLook.x < 0.996 && hash12( gl_FragCoord.xy + 7.0 ) > vLook.x ) discard;
vec3 at = vec3( vAt, vLook.y );
vec4 dyed = texture( uColour, at );
if ( vLook.z > 1.5 && dyed.a < 0.45 ) discard;
float lum = dot( dyed.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
diffuseColor.rgb = max( vPlain, 0.0 ) * lum + vDeep * dyed.rgb;
// Clothes in one piece: the brightest garment is given another colour, the rest is only tinted.
if ( vPlain.x < 0.0 ) { float hi = max( dyed.r, max( dyed.g, dyed.b ) ), lo = min( dyed.r, min( dyed.g, dyed.b ) ); diffuseColor.rgb = mix( diffuseColor.rgb, - vPlain * ( 0.25 + 0.75 * lum / 0.11 ), smoothstep( 0.60, 0.78, ( hi - lo ) / max( hi, 0.001 ) ) * smoothstep( 0.03, 0.07, hi ) ); }
// On a head, whatever is as dark as this is hair, brow or beard.
if ( vLook.z > 0.5 && vLook.z < 1.5 ) diffuseColor.rgb *= mix( vHair, vec3( 1.0 ), smoothstep( 0.022, 0.09, lum ) );
vec3 arm = vLook.z > 1.5 ? vec3( 1.0, 0.6, 0.0 ) : texture( uArm, at ).rgb;
float open = arm.r * vOpen;
if ( uShow > 0.5 ) diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ) ), vBasis < 0.5 ? vec3( 0.16, 0.42, 0.22 ) : vBasis < 1.5 ? vec3( 0.62, 0.46, 0.08 ) : vec3( 0.60, 0.16, 0.10 ), 0.72 );
`;
const BUMPS = /* glsl */ `
if ( vLook.z < 1.5 ) {
	// Same frame as three's own for a mesh without tangents.
	vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ), a = cross( q1, normal ), b = cross( normal, q0 ); vec2 s0 = dFdx( vAt ), s1 = dFdy( vAt );
	vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max( dot( T, T ), dot( B, B ) ), k = d == 0.0 ? 0.0 : inversesqrt( d ) * faceDirection;
	vec2 n = texture( uBumps, at ).rg * 2.0 - 1.0;
	normal = normalize( T * k * n.x - B * k * n.y + normal * sqrt( max( 0.05, 1.0 - dot( n, n ) ) ) );
}
// Rain soaks in from above: hats and shoulders first.
float soak = uWet * smoothstep( -0.3, 0.75, transformNormalByInverseViewMatrix( normal, viewMatrix ).y );
diffuseColor.rgb *= 1.0 - 0.42 * soak * step( vLook.z, 0.5 ); roughnessFactor *= 1.0 - 0.4 * soak;
`;
/** Wool, cotton and canvas throw back almost no light from their surface; with the shine of paint, black cloth would look grey. Dull leather keeps half of it, skin most. */
const MATT = /* glsl */ `
float matt = vLook.z > 0.5 ? 0.7 : mix( 0.55, 0.2 + 0.25 * soak, smoothstep( 0.6, 0.85, arm.g ) ); material.specularColor *= matt; material.specularColorBlended *= matt; material.specularF90 *= matt;
`;

const picture = (size: number, depth: number, format: THREE.PixelFormat, srgb: boolean) => {
  const t = new THREE.DataArrayTexture(null, size, size, depth);
  t.format = format;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.source.dataReady = false;
  t.needsUpdate = true;
  return t;
};
const table = (data: Float32Array<ArrayBuffer>, w: number, h: number) => {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
};

/**
 * Draws everybody with two calls: one for the picture and one for their shadows. All outfits share one buffer and one set of picture arrays;
 * each outfit has a slot there, in four degrees of detail, and a person's place, pose and dyes are read from small tables.
 */
export class Figures {
  readonly group = new THREE.Group();
  readonly size: number;
  private body: THREE.BatchedMesh;
  private shade: THREE.BatchedMesh;
  private who: Float32Array<ArrayBuffer>;
  private dyes: Float32Array<ArrayBuffer>;
  readonly pose = new Float32Array(ACROSS * DOWN * 4);
  private tables: { who: THREE.DataTexture; dyes: THREE.DataTexture; pose: THREE.DataTexture };
  private colour: THREE.DataArrayTexture;
  private bumps: THREE.DataArrayTexture;
  private arm: THREE.DataArrayTexture;
  private geometry: number[][] = [];
  private outline: number[][] = [];
  private hair: (number | null)[];
  private jobs: (() => void)[] = [];
  private used = 0;

  constructor(
    private engine: Engine,
    readonly people: number,
    readonly slots: number,
  ) {
    this.size = engine.quality === "high" ? 1024 : 512;
    this.hair = Array.from({ length: HAIR }, () => null);
    this.who = new Float32Array(people * ROW * 4);
    this.dyes = new Float32Array(people * 128);
    this.tables = {
      who: table(this.who, ROW, people),
      dyes: table(this.dyes, 32, people),
      pose: table(this.pose, ACROSS, DOWN),
    };
    const depth = slots * 2 + HAIR;
    this.colour = picture(this.size, depth, THREE.RGBAFormat, true);
    this.bumps = picture(this.size, slots * 2, THREE.RGFormat, false);
    this.arm = picture(this.size / 2, slots * 2, THREE.RGFormat, false);
    const show = { value: 0 };
    watch(
      (s) => s.evidence,
      (on) => {
        show.value = on ? 1 : 0;
      },
    );
    const tables = {
      uPose: { value: this.tables.pose },
      uWho: { value: this.tables.who },
      uDyes: { value: this.tables.dyes },
    };

    const cloth = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      roughness: 1,
      metalness: 0,
    });
    cloth.onBeforeCompile = (s) => {
      share(s);
      Object.assign(s.uniforms, tables, {
        uColour: { value: this.colour },
        uBumps: { value: this.bumps },
        uArm: { value: this.arm },
        uShow: show,
      });
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          `#include <common>${PARS}
uniform highp sampler2D uDyes; varying vec2 vAt; flat varying vec4 vLook; flat varying vec3 vPlain, vDeep, vHair; flat varying float vBasis; varying float vOpen;`,
        )
        .replace("#include <batching_vertex>", STAND)
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec4( normal, 0.0 ) * skin;")
        .replace(
          "#include <begin_vertex>",
          `${BEGIN}
	int dye = part.x > 0.5 ? ${HEAD - 1} + int( part.x + 0.5 ) : min( int( part.y + 0.5 ), ${PIECES - 1} );
	vPlain = texelFetch( uDyes, ivec2( dye * 2, who ), 0 ).rgb; vDeep = texelFetch( uDyes, ivec2( dye * 2 + 1, who ), 0 ).rgb; vHair = texelFetch( uDyes, ivec2( ${TRESSES * 2 + 1}, who ), 0 ).rgb;
	vAt = uv; vOpen = part.z / 255.0; vBasis = texelFetch( uWho, ivec2( 4, who ), 0 ).x; vLook = vec4( c0.w, part.x > 1.5 ? c3.w : c2.w + part.x, part.x, 0.0 );`,
        );
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>${FRAG_PARS}`)
        .replace("#include <map_fragment>", COLOUR)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = arm.g;")
        .replace("#include <normal_fragment_maps>", BUMPS)
        .replace(
          "#include <lights_physical_fragment>",
          `#include <lights_physical_fragment>${MATT}`,
        )
        .replace(
          "#include <aomap_fragment>",
          "reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open;\n#include <aomap_fragment>",
        );
    };
    const dark = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      side: THREE.DoubleSide,
    });
    dark.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, tables);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>${PARS}`)
        .replace("#include <batching_vertex>", STAND)
        .replace(
          "#include <begin_vertex>",
          `${BEGIN} if ( c0.w < 0.5 ) transformed = vec3( 0.0, - 1e4, 0.0 );`,
        );
    };

    const room = (from: number) =>
      ROOM.slice(from).reduce((a, [v, t]) => [a[0] + v * slots, a[1] + t * 3 * slots], [0, 0]);
    this.body = new THREE.BatchedMesh(people, ...(room(0) as [number, number]), cloth);
    this.shade = new THREE.BatchedMesh(people, ...(room(1) as [number, number]), cloth);
    this.shade.customDepthMaterial = dark;
    this.body.receiveShadow = this.shade.castShadow = true;
    this.shade.layers.set(MOVING);
    for (const m of [this.body, this.shade]) {
      m.frustumCulled = m.perObjectFrustumCulled = m.sortObjects = m.matrixAutoUpdate = false;
      this.group.add(m);
    }
    const empty: Level = {
      position: new Float32Array(9),
      normal: new Int8Array(12),
      uv: new Float32Array(6),
      bone: new Uint8Array(12),
      weight: new Uint8Array(12),
      part: new Uint8Array(12),
      index: new Uint32Array(3),
    };
    for (let s = 0; s < slots; s++) {
      this.geometry.push(ROOM.map(([v, t]) => this.body.addGeometry(mesh(empty, true), v, t * 3)));
      this.outline.push(
        ROOM.map(([v, t], k) => (k ? this.shade.addGeometry(mesh(empty, false), v, t * 3) : -1)),
      );
    }
    for (let i = 0; i < people; i++) {
      this.body.addInstance(this.geometry[0][0]);
      this.shade.addInstance(this.outline[0][1]);
      this.hide(i);
    }
  }

  /** Puts an outfit in a slot, a piece a frame so that nobody notices, or all at once for a still picture. Resolves when it can be worn. */
  put(slot: number, d: Dressed) {
    const { levels } = d.body,
      whole =
        levels[0].position.length / 3 <= ROOM[0][0] && levels[0].index.length <= ROOM[0][1] * 3,
      jobs = this.jobs;
    levels.forEach((l, k) => {
      if (k) jobs.push(() => this.shade.setGeometryAt(this.outline[slot][k], mesh(l, false)));
      jobs.push(() =>
        this.body.setGeometryAt(this.geometry[slot][k], mesh(k || whole ? l : levels[1], true)),
      );
    });
    this.hair = this.hair.map((h) => (h === slot ? null : h));
    const lock = d.pictures[2] ? this.hair.indexOf(null) : -1;
    if (lock >= 0) this.hair[lock] = slot;
    d.pictures.forEach((p, k) => {
      const at = k < 2 ? slot * 2 + k : lock < 0 ? -1 : this.slots * 2 + lock;
      if (!p || at < 0) return;
      jobs.push(() => this.fill(this.colour, p.colour, at, k > 0));
      if (p.bumps && k < 2) jobs.push(() => this.fill(this.bumps, p.bumps!, at, k > 0));
      if (p.arm && k < 2) jobs.push(() => this.fill(this.arm, p.arm!, at, k > 0));
    });
    return new Promise<void>((done) => {
      jobs.push(done);
      if (this.engine.still) this.work(true);
    });
  }
  private fill(to: THREE.DataArrayTexture, from: ImageBitmap, layer: number, last: boolean) {
    // Smaller sizes are made for the whole array at once, so only after an outfit's last picture.
    to.generateMipmaps = last;
    this.engine.renderer.copyTextureToTexture(
      new THREE.Texture(from),
      to,
      null,
      new THREE.Vector3(0, 0, layer),
    );
    from.close();
  }
  /** Does the next piece of waiting work. */
  work(all = false) {
    do this.jobs.shift()?.();
    while (all && this.jobs.length);
  }

  hide(i: number) {
    this.body.setVisibleAt(i, false);
    this.shade.setVisibleAt(i, false);
  }
  /** Forget last frame's poses. */
  begin() {
    this.used = 0;
  }
  /** A place in the pose table for so many bones, or -1 when it is full. */
  room(bones: number) {
    const at = this.used;
    if (at + bones * 12 > this.pose.length) return -1;
    this.used += bones * 12;
    return at;
  }
  /** Shows a person: `m` their place, `pose` from room(), the outfit's slot, and the degrees of detail for picture and shadow (-1 for none). */
  show(
    i: number,
    m: THREE.Matrix4,
    pose: number,
    slot: number,
    level: number,
    shadow: number,
    fade: number,
    basis: number,
  ) {
    const o = i * ROW * 4,
      w = this.who;
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 3; r++) w[o + c * 4 + r] = m.elements[c * 4 + r];
    w[o + 3] = fade;
    w[o + 7] = pose / 4;
    w[o + 11] = slot * 2;
    w[o + 15] = this.slots * 2 + Math.max(0, this.hair.indexOf(slot));
    w[o + 16] = basis;
    this.body.setVisibleAt(i, level >= 0);
    if (level >= 0) this.body.setGeometryIdAt(i, this.geometry[slot][level]);
    this.shade.setVisibleAt(i, shadow > 0);
    if (shadow > 0) this.shade.setGeometryIdAt(i, this.outline[slot][shadow]);
  }
  /** Sends the tables to the graphics card. */
  end() {
    this.tables.who.needsUpdate = this.tables.pose.needsUpdate = true;
  }

  /** Colours one part of a person: `mean` is what the picture has, `want` what it should be, both in linear light. A third of the picture's own shades is kept. */
  dye(i: number, place: number, mean: ArrayLike<number>, want: ArrayLike<number>) {
    const o = i * 128 + place * 8,
      lum = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
    for (let c = 0; c < 3; c++) {
      this.dyes[o + c] = (want[c] * 0.65) / Math.max(lum, 1e-3);
      this.dyes[o + 4 + c] = (want[c] * 0.35) / Math.max(mean[c], 1e-3);
    }
    this.tables.dyes.needsUpdate = true;
  }
  /** Gives the one bright garment of clothes that are all in one piece another colour. */
  swap(i: number, place: number, want: ArrayLike<number>) {
    const o = i * 128 + place * 8;
    for (let c = 0; c < 3; c++) {
      this.dyes[o + c] = -Math.max(want[c], 1e-3);
      this.dyes[o + 4 + c] = 1;
    }
    this.tables.dyes.needsUpdate = true;
  }
  /** Leaves a part as it is in the picture, but for a tint. */
  plain(i: number, place: number, tint: ArrayLike<number> = [1, 1, 1]) {
    const o = i * 128 + place * 8;
    for (let c = 0; c < 3; c++) {
      this.dyes[o + c] = 0;
      this.dyes[o + 4 + c] = tint[c];
    }
    this.tables.dyes.needsUpdate = true;
  }
}

function mesh(l: Level, whole: boolean) {
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(l.index, 1));
  g.setAttribute("position", new THREE.BufferAttribute(l.position, 3));
  g.setAttribute("bone", new THREE.BufferAttribute(l.bone, 4));
  g.setAttribute("weight", new THREE.BufferAttribute(l.weight, 4, true));
  if (whole) {
    g.setAttribute("normal", new THREE.BufferAttribute(l.normal, 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(l.uv, 2));
    g.setAttribute("part", new THREE.BufferAttribute(l.part, 4));
  }
  return g;
}
