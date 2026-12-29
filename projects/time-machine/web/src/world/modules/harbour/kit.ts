import * as THREE from "three";

import { place } from "../../../engine/files";
import { share } from "../../../engine/globals";
import { sendPicture, sendShape } from "../../../engine/upload";
import { farFog, NOISE } from "./glsl";
import { BASE } from "./land";

/** Height of the harbour, metres above present mean sea level: a little under half tide, and the sea stood some 0.2 m lower a century ago. */
export const LEVEL = -0.1;

/** Layers of the texture array, in the order scripts/blender/harbour/skins.py packs them. All run along u, in metres; staves and sailcloth along v. */
const SKINS = [
  "planks",
  "timber",
  "hull",
  "plates",
  "deck",
  "canvas",
  "iron",
  "rope",
  "crib",
  "fish",
  "lumps",
  "clapboard",
  "roof",
  "concrete",
  "stone",
  "painted",
  "barrel",
  "ribbed",
  "glass",
  "stack",
] as const;
export type Skin = (typeof SKINS)[number];
export const skin = (s: Skin) => SKINS.indexOf(s);
/** Colours a thing can be painted in. A bare layer is tinted by its paint, so 1 leaves it as it is. */
const PARTS = [
  "bare",
  "hull",
  "trim",
  "house",
  "deck",
  "funnel",
  "bottom",
  "spar",
  "sail",
] as const;
export type Part = (typeof PARTS)[number];
export const part = (p: Part) => PARTS.indexOf(p);
export type RGB = [number, number, number];
export type Scheme = Partial<Record<Part, RGB>>;
const SCHEMES = 128;

const VERT_PARS = /* glsl */ `
attribute vec4 aSkin;
varying vec2 vMetres; varying vec3 vSpot, vOwn; varying float vShade; flat varying vec3 vPart; flat varying vec4 vThing;
#ifdef ROPE
attribute vec4 aRun; uniform float uPixel; varying float vFade; varying float vRound;
#endif
`;
/** Lines are strips turned to face the eye, never thinner than a pixel but fainter instead, so rigging does not break up in the distance. */
const VERT_ROPE = /* glsl */ `
vec4 mvPosition = modelViewMatrix * batchingMatrix * vec4( transformed, 1.0 );
{
	vec3 run = normalize( ( modelViewMatrix * batchingMatrix * vec4( aRun.xyz, 0.0 ) ).xyz ), across = normalize( cross( run, mvPosition.xyz ) );
	float thick = aSkin.w * 0.25, pixel = - mvPosition.z * uPixel, wide = max( thick, 0.6 * pixel ); vFade = thick / wide; vRound = aRun.w;
	mvPosition.xyz += across * aRun.w * ( wide + 0.4 * pixel ); vNormal = across * aRun.w * 0.8 + normalize( - mvPosition.xyz ) * 0.6;
}
gl_Position = projectionMatrix * mvPosition;
`;
const VERT = /* glsl */ `
vMetres = uv; vShade = aSkin.z; vPart = vec3( floor( aSkin.x * 255.0 + 0.5 ), floor( aSkin.y * 255.0 + 0.5 ), aSkin.w );
vOwn = transformed; vSpot = ( modelMatrix * batchingMatrix * vec4( transformed, 1.0 ) ).xyz;
`;
const PARS = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uSkin, uSkinRelief; uniform sampler2D uPaint; uniform vec4 uTile[ ${SKINS.length} ]; uniform vec3 uMean[ ${SKINS.length} ];
uniform float uSnow, uWet, uNight, uLamp, uUnder;
varying vec2 vMetres; varying vec3 vSpot, vOwn; varying float vShade; flat varying vec3 vPart; flat varying vec4 vThing;
#ifdef ROPE
varying float vFade; varying float vRound;
#endif
${NOISE}
float solid( vec3 p ) { float k = floor( p.y ); return mix( vnoise( p.xz + k * 17.3 ), vnoise( p.xz + ( k + 1.0 ) * 17.3 ), smoothstep( 0.0, 1.0, fract( p.y ) ) ); }
vec3 gBump; float gRough, gCanvas, gGlow, gSoak, gLie;
`;
/** vThing: paint scheme, seed, 1 for things afloat, spare. vPart: layer, paint, spare. */
const COLOUR = /* glsl */ `
{
	if ( uUnder > 0.5 && vSpot.y < ${LEVEL.toFixed(2)} ) discard;
	int k = int( vPart.x + 0.5 ); vec4 tile = uTile[ k ]; vec3 at = vec3( vMetres / tile.xy, vPart.x ), tex = texture( uSkin, at ).rgb, rel = texture( uSkinRelief, at ).rgb, paint = texelFetch( uPaint, ivec2( int( vPart.y + 0.5 ), int( vThing.x + 0.5 ) ), 0 ).rgb;
	float up = vSpot.y - ( ${LEVEL.toFixed(2)} ), big = solid( vOwn * vec3( 0.55, 0.9, 0.55 ) + vThing.y * 31.0 ), fine = solid( vOwn * vec3( 5.0, 1.1, 5.0 ) + vThing.y * 7.0 );
	vec3 col = tile.z > 0.5 ? paint * tex / uMean[ k ] : tex * paint;
	gBump = vec3( rel.rg * 2.0 - 1.0, 1.0 ); gRough = rel.b; gCanvas = k == ${skin("canvas")} ? 1.0 : 0.0; gGlow = 0.0;
	col *= 0.84 + 0.32 * big;
	if ( k == ${skin("hull")} || k == ${skin("plates")} || k == ${skin("ribbed")} ) {
		// Rust and dirt run down the sides from the scuppers; salt and weed gather above the water.
		float run = smoothstep( 0.58, 0.86, vnoise( vec2( vMetres.x * 1.7 + vThing.y * 90.0, vMetres.y * 0.09 ) ) ) * smoothstep( 0.2, 0.75, fine ); vec3 stain = k == ${skin("hull")} ? vec3( 0.075, 0.062, 0.045 ) : vec3( 0.16, 0.070, 0.030 );
		col = mix( col, stain, run * ( k == ${skin("hull")} ? 0.35 : 0.12 + 0.45 * fract( vThing.y * 17.3 ) ) );
		if ( vThing.z > 0.5 ) col = mix( col, vec3( 0.070, 0.074, 0.060 ), smoothstep( 0.55, 0.02, up + 0.25 * fine ) * 0.6 );
	}
	if ( vThing.z < 0.5 && k == ${skin("planks")} ) {
		// Wharf decks are black with trodden fish, oil and coal, and bleached where nothing is ever put down.
		vec2 q = vSpot.xz; float dirt = cloud( q * 0.13 ), spill = smoothstep( 0.52, 0.74, cloud( q * 0.42 + 17.0 ) );
		col *= mix( 1.12, 0.50, smoothstep( 0.30, 0.68, dirt ) ); col = mix( col, vec3( 0.040, 0.033, 0.024 ), spill * 0.55 ); gRough *= 1.0 - 0.45 * spill;
	}
	if ( k == ${skin("glass")} ) { col = vec3( 0.03 ); gRough = 0.08; gGlow = step( hash12( floor( vOwn.xz * 0.7 ) + vThing.y * 53.0 ), 0.45 ) * uNight; }
	// Between the tides everything is wet, and what stays put grows weed.
	float splash = vThing.z > 0.5 ? 0.16 : 0.62; gSoak = 1.0 - smoothstep( splash * 0.55, splash, up + 0.30 * ( fine - 0.5 ) * splash * 2.0 );
	if ( vThing.z < 0.5 ) col = mix( col, mix( vec3( 0.022, 0.026, 0.011 ), vec3( 0.040, 0.034, 0.016 ), fine ), ( 1.0 - smoothstep( 0.16, 0.42, up + 0.22 * ( big - 0.5 ) ) ) * 0.9 );
	col *= 1.0 - 0.45 * gSoak;
	diffuseColor.rgb = col;
	#ifdef ROPE
		diffuseColor.a = vFade * ( 1.0 - smoothstep( 0.72, 1.0, abs( vRound ) ) ); if ( diffuseColor.a < 0.01 ) discard;
	#endif
}
`;
const NORMAL = /* glsl */ `
#ifndef ROPE
{
	vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ), a = cross( q1, normal ), b = cross( normal, q0 ); vec2 s0 = dFdx( vMetres ), s1 = dFdy( vMetres );
	vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max( dot( T, T ), dot( B, B ) ), k = d == 0.0 ? 0.0 : faceDirection * inversesqrt( d );
	normal = normalize( T * ( gBump.x * k ) + B * ( gBump.y * k ) + normal * sqrt( max( 0.05, 1.0 - dot( gBump.xy, gBump.xy ) ) ) );
}
#endif
{
	vec3 top = transformNormalByInverseViewMatrix( normal, viewMatrix ); float clump = solid( vOwn * 1.9 );
	gLie = uSnow * smoothstep( 0.45, 0.8, top.y + 0.35 * ( clump - 0.5 ) ) * smoothstep( 0.30, 0.55, vShade ) * ( 1.0 - gSoak );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.80, 0.83, 0.88 ), gLie );
	float rain = uWet * ( 1.0 - gLie ) * smoothstep( 0.2, 0.6, vShade ); diffuseColor.rgb *= 1.0 - 0.38 * rain * ( 1.0 - gCanvas * 0.6 );
	roughnessFactor = mix( mix( gRough, gRough * 0.45, max( rain, gSoak ) ), 0.75, gLie );
}
`;
/** `vShade` is how much of the sky a point sees past the thing's own parts. Sails let some of the light on their far side through. */
const SHADE = /* glsl */ `
#include <aomap_fragment>
float open_ = mix( vShade, 1.0, gCanvas * 0.45 ); reflectedLight.indirectDiffuse *= open_; reflectedLight.indirectSpecular *= open_; reflectedLight.directDiffuse *= mix( 1.0, open_, 0.35 );
#if NUM_DIR_LIGHTS > 0
if ( gCanvas > 0.5 ) reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[ 0 ].color * max( 0.0, - dot( normal, directionalLights[ 0 ].direction ) ) * 0.38 * RECIPROCAL_PI;
#endif
`;

export type Batch = THREE.BatchedMesh;

/** Everything wooden, iron, painted or of canvas in the harbour is drawn with these two materials. */
export class Kit {
  readonly solid: THREE.MeshStandardMaterial;
  readonly rope: THREE.MeshStandardMaterial;
  /** Size of a pixel one metre away; set every frame. */
  readonly pixel = { value: 0.001 };
  /** 1 while the mirror is drawn, to cut off what is under water. */
  readonly under = { value: 0 };
  private paints = new Float32Array(SCHEMES * PARTS.length * 4).fill(1);
  private paint = new THREE.DataTexture(
    this.paints,
    PARTS.length,
    SCHEMES,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  private rows = new Map<string, number>();

  private constructor(colour: THREE.Texture, relief: THREE.Texture, info: Info) {
    this.paint.needsUpdate = true;
    this.scheme({});
    const u = {
      uSkin: { value: colour },
      uSkinRelief: { value: relief },
      uPaint: { value: this.paint },
      uTile: { value: info.layers.map((l) => new THREE.Vector4(l.tile[0], l.tile[1], l.paint, 0)) },
      uMean: { value: info.layers.map((l) => new THREE.Vector3(...l.mean)) },
      uPixel: this.pixel,
      uUnder: this.under,
    };
    const make = (rope: boolean) => {
      // Ropes blend without being marked transparent: one transparent thing in the scene makes the pass that darkens corners draw such things twice more.
      const m = new THREE.MeshStandardMaterial({
        side: THREE.DoubleSide,
        shadowSide: THREE.DoubleSide,
        depthWrite: !rope,
        ...(rope
          ? {
              blending: THREE.CustomBlending,
              blendSrc: THREE.SrcAlphaFactor,
              blendDst: THREE.OneMinusSrcAlphaFactor,
              blendSrcAlpha: THREE.OneFactor,
              blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
            }
          : {}),
      });
      if (rope) m.defines = { ...m.defines, ROPE: 1 };
      m.onBeforeCompile = (s) => {
        share(s);
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader
          .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
          .replace(
            "#include <color_vertex>",
            "vThing = getBatchingColor( getIndirectIndex( gl_DrawID ) );",
          )
          .replace("#include <fog_vertex>", `#include <fog_vertex>\n${VERT}`);
        if (rope) s.vertexShader = s.vertexShader.replace("#include <project_vertex>", VERT_ROPE);
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", `#include <common>\n${PARS}`)
          .replace("#include <color_fragment>", COLOUR)
          .replace("#include <normal_fragment_maps>", NORMAL)
          .replace("#include <aomap_fragment>", SHADE)
          .replace(
            "#include <emissivemap_fragment>",
            "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3( 1.0, 0.56, 0.20 ) * gGlow * 0.30 * uLamp;",
          )
          .replace("#include <fog_fragment>", farFog());
      };
      m.customProgramCacheKey = () => `harbour-kit:${rope}`;
      return m;
    };
    this.solid = make(false);
    this.rope = make(true);
  }

  static async load() {
    const info: Info = await (await fetch(`${BASE}skins.json`)).json();
    if (info.layers.some((l, i) => l.name !== SKINS[i]))
      throw new Error("skins.json and kit.ts name different layers");
    const [colour, relief] = await Promise.all([
      strip("skin-colour.webp", true),
      strip("skin-relief.webp", false),
    ]);
    return new Kit(colour, relief, info);
  }

  /** The number of a set of colours (linear reflectance). */
  scheme(s: Scheme): number {
    const key = JSON.stringify(s),
      old = this.rows.get(key);
    if (old !== undefined) return old;
    const row = this.rows.size;
    if (row >= SCHEMES) throw new Error("Too many paint schemes");
    this.rows.set(key, row);
    for (const [k, c] of Object.entries(s))
      this.paints.set(c, (row * PARTS.length + part(k as Part)) * 4);
    this.paint.needsUpdate = true;
    return row;
  }

  /** One mesh that holds all these shapes; instances are added as wanted. Returns it with the number of each shape. */
  batch(shapes: THREE.BufferGeometry[], instances: number, rope = false): [Batch, number[]] {
    const sum = (f: (g: THREE.BufferGeometry) => number) =>
        Math.max(
          3,
          shapes.reduce((s, g) => s + f(g), 0),
        ),
      b = new THREE.BatchedMesh(
        Math.max(1, instances),
        sum((g) => g.attributes.position.count),
        sum((g) => g.index!.count),
        rope ? this.rope : this.solid,
      );
    const ids = shapes.map((g) => {
      g.computeBoundingSphere();
      const id = b.addGeometry(g);
      g.dispose();
      return id;
    });
    sendShape(b.geometry);
    b.sortObjects = false;
    b.receiveShadow = !rope;
    return [b, ids];
  }
}
interface Info {
  size: number;
  layers: { name: string; tile: [number, number]; paint: 0 | 1; mean: RGB }[];
}

/** A strip of square pictures as a texture array. */
async function strip(file: string, srgb: boolean) {
  const im = await createImageBitmap(await (await fetch(place(BASE + file))).blob(), {
      colorSpaceConversion: "none",
      premultiplyAlpha: "none",
      imageOrientation: "flipY",
    }),
    size = im.width,
    c = new OffscreenCanvas(size, im.height).getContext("2d", { willReadFrequently: true })!,
    n = im.height / size;
  c.drawImage(im, 0, 0);
  im.close();
  const px = new Uint8Array(size * size * 4 * n);
  for (let k = 0; k < n; k++)
    px.set(c.getImageData(0, (n - 1 - k) * size, size, size).data, k * size * size * 4);
  const t = new THREE.DataArrayTexture(px, size, size, n);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return sendPicture(t);
}

type P = readonly [number, number, number];
const sub = (a: P, b: P): RGB => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a: P, b: P): RGB => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  unit = (a: P): RGB => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  go = (a: P, d: P, k: number): RGB => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k],
  dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Builds a mesh out of timbers, drums and faces. Points are in scene axes: x east, y up, z south. */
export class Maker {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private info: number[] = [];
  private idx: number[] = [];
  layer = 0;
  paint = 0;
  shade = 1;
  get triangles() {
    return this.idx.length / 3;
  }
  use(s: Skin, p: Part = "bare", shade = 1) {
    this.layer = skin(s);
    this.paint = part(p);
    this.shade = shade;
    return this;
  }

  private put(p: P, n: P, u: number, v: number, shade = this.shade) {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), 0);
    this.uv.push(u, v);
    this.info.push(this.layer, this.paint, Math.round(Math.max(0, Math.min(1, shade)) * 255), 0);
    return this.pos.length / 3 - 1;
  }
  /** Flat face through points in order, anticlockwise from its front. `along` is the way its boards run. */
  face(pts: P[], along: P, o: { u0?: number; v0?: number; shades?: number[]; normal?: P } = {}) {
    const n = o.normal ?? unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))),
      u = unit(along),
      v = cross(n, u),
      k = pts.map((p, i) =>
        this.put(
          p,
          n,
          dot(p, u) + (o.u0 ?? 0),
          dot(p, v) + (o.v0 ?? 0),
          (o.shades?.[i] ?? 1) * this.shade,
        ),
      );
    for (let i = 2; i < k.length; i++) this.idx.push(k[0], k[i - 1], k[i]);
  }
  /** A squared timber from a to b, `wide` across and `tall` along `up`. Ends are closed unless told otherwise. */
  beam(
    a: P,
    b: P,
    wide: number,
    tall: number,
    o: { up?: P; ends?: boolean; under?: boolean } = {},
  ) {
    const d = unit(sub(b, a)),
      side = unit(cross(d, o.up ?? [0, 1, 0])),
      up = cross(side, d),
      L = Math.hypot(...sub(b, a)),
      s = (a[0] * 7.3 + a[2] * 3.1 + a[1] * 5.7) % 2,
      w = wide / 2,
      h = tall / 2;
    const quad = (n: P, t: P, half: number, off: number, v: number) => {
      const p = (e: P, q: number) => go(go(e, n, off), t, q * half),
        k = [
          this.put(p(a, -1), n, s, v),
          this.put(p(b, -1), n, s + L, v),
          this.put(p(b, 1), n, s + L, v + 2 * half),
          this.put(p(a, 1), n, s, v + 2 * half),
        ];
      this.idx.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    };
    const neg = (q: P): RGB => [-q[0], -q[1], -q[2]];
    quad(up, neg(side), w, h, s);
    quad(side, up, h, w, s + 0.3);
    quad(neg(side), neg(up), h, w, s + 0.6);
    if (o.under !== false) quad(neg(up), side, w, h, s + 0.9);
    if (o.ends !== false)
      for (const [e, n] of [
        [a, neg(d)],
        [b, d],
      ] as const) {
        const c = [
          [-w, -h],
          [w, -h],
          [w, h],
          [-w, h],
        ].map(([x, y]) => go(go(e, side, x), up, y));
        if (n === d) c.reverse();
        this.face(c.reverse(), side, { normal: n });
      }
  }
  /** A round timber, pipe or drum from a to b; its radius changes evenly. `cap` closes the far end, `foot` the near one. */
  pole(
    a: P,
    b: P,
    r0: number,
    r1 = r0,
    sides = 7,
    o: { cap?: boolean; foot?: boolean; upright?: boolean } = {},
  ) {
    const d = unit(sub(b, a)),
      x = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
      y = cross(d, x),
      L = Math.hypot(...sub(b, a)),
      s = (a[0] * 5.3 + a[2] * 2.9) % 2,
      first = this.pos.length / 3,
      round = 2 * Math.PI * Math.max(r0, r1);
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * 2 * Math.PI,
        n = go([x[0] * Math.cos(t), x[1] * Math.cos(t), x[2] * Math.cos(t)], y, Math.sin(t)),
        w = (i / sides) * round;
      if (o.upright) {
        this.put(go(a, n, r0), n, w, 0);
        this.put(go(b, n, r1), n, w, L);
      } else {
        this.put(go(a, n, r0), n, s, w);
        this.put(go(b, n, r1), n, s + L, w);
      }
    }
    for (let i = 0; i < sides; i++) {
      const k = first + i * 2;
      this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
    for (const [on, e, r, q] of [
      [o.cap, b, r1, 1],
      [o.foot, a, r0, -1],
    ] as const)
      if (on) {
        const c: RGB[] = [];
        for (let i = 0; i < sides; i++) {
          const t = (i / sides) * 2 * Math.PI * q;
          c.push(go(go(e, x, Math.cos(t) * r), y, Math.sin(t) * r));
        }
        this.face(c, x, { normal: [d[0] * q, d[1] * q, d[2] * q] });
      }
  }
  /** A turned shape standing at `at`: radius and height from bottom to top. */
  turned(
    at: P,
    profile: [number, number][],
    sides: number,
    o: {
      cap?: boolean;
      /** Stretch of the texture's height that the shape covers, for barrels. */ v?: number;
    } = {},
  ) {
    const first = this.pos.length / 3,
      m = profile.length,
      wide = Math.max(...profile.map((p) => p[0])),
      tall = Math.max(...profile.map((p) => p[1])) - profile[0][1];
    for (let j = 0; j < m; j++) {
      const [r, h] = profile[j],
        a = profile[Math.max(0, j - 1)],
        b = profile[Math.min(m - 1, j + 1)],
        q = unit([b[1] - a[1], a[0] - b[0], 0]);
      for (let i = 0; i <= sides; i++) {
        const t = (i / sides) * 2 * Math.PI,
          c = Math.cos(t),
          s = Math.sin(t);
        this.put(
          [at[0] + c * r, at[1] + h, at[2] - s * r],
          [c * q[0], q[1], -s * q[0]],
          (i / sides) * 2 * Math.PI * wide,
          o.v ? ((h - profile[0][1]) / tall) * o.v : h,
        );
      }
    }
    for (let j = 0; j + 1 < m; j++)
      for (let i = 0; i < sides; i++) {
        const k = first + j * (sides + 1) + i;
        this.idx.push(k, k + 1, k + sides + 2, k, k + sides + 2, k + sides + 1);
      }
    if (o.cap !== false) {
      const [r, h] = profile[m - 1],
        c: RGB[] = [];
      for (let i = 0; i < sides; i++) {
        const t = (i / sides) * 2 * Math.PI;
        c.push([at[0] + Math.cos(t) * r, at[1] + h, at[2] - Math.sin(t) * r]);
      }
      this.face(c, [1, 0, 0], { normal: [0, 1, 0] });
    }
  }
  /** A grid of points as a smooth surface; `at(i, j)` for 0..m and 0..n. */
  sheet(
    m: number,
    n: number,
    at: (i: number, j: number) => P,
    along: (i: number, j: number) => [number, number],
    shade: (i: number, j: number) => number = () => 1,
  ) {
    const first = this.pos.length / 3;
    for (let i = 0; i <= m; i++)
      for (let j = 0; j <= n; j++) {
        const a = at(Math.max(0, i - 1), j),
          b = at(Math.min(m, i + 1), j),
          c = at(i, Math.max(0, j - 1)),
          d = at(i, Math.min(n, j + 1)),
          [u, v] = along(i, j);
        this.put(at(i, j), unit(cross(sub(b, a), sub(d, c))), u, v, shade(i, j) * this.shade);
      }
    for (let i = 0; i < m; i++)
      for (let j = 0; j < n; j++) {
        const k = first + i * (n + 1) + j;
        this.idx.push(k, k + n + 1, k + n + 2, k, k + n + 2, k + 1);
      }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(this.nor), 4, true));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("aSkin", new THREE.BufferAttribute(new Uint8Array(this.info), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1));
    return g;
  }
}

/** Builds rigging, rails and hawsers for the rope material. Thickness in metres, up to 0.5. */
export class Lines {
  private pos: number[] = [];
  private run: number[] = [];
  private uv: number[] = [];
  private info: number[] = [];
  private idx: number[] = [];
  line(pts: P[], thick: number, p: Part = "bare", s: Skin = "rope") {
    const first = this.pos.length / 3;
    let at = 0;
    pts.forEach((q, i) => {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(pts.length - 1, i + 1)],
        d = unit(sub(b, a));
      if (i) at += Math.hypot(...sub(q, pts[i - 1]));
      for (const e of [-127, 127]) {
        this.pos.push(q[0], q[1], q[2]);
        this.run.push(Math.round(d[0] * 127), Math.round(d[1] * 127), Math.round(d[2] * 127), e);
        this.uv.push(at, 0);
        this.info.push(
          skin(s),
          part(p),
          255,
          Math.max(1, Math.min(255, Math.round((thick / 2 / 0.25) * 255))),
        );
      }
    });
    for (let i = 0; i + 1 < pts.length; i++) {
      const k = first + i * 2;
      this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
  }
  /** A rope hanging between two points, `sag` metres low in the middle. */
  hang(a: P, b: P, sag: number, thick: number, p: Part = "bare") {
    const n = sag > 0.02 ? 6 : 1;
    this.line(
      Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n;
        return [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
          a[2] + (b[2] - a[2]) * t,
        ];
      }),
      thick,
      p,
    );
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute(
      "normal",
      new THREE.BufferAttribute(new Int8Array((this.pos.length / 3) * 4), 4, true),
    );
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("aSkin", new THREE.BufferAttribute(new Uint8Array(this.info), 4, true));
    g.setAttribute("aRun", new THREE.BufferAttribute(new Int8Array(this.run), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1));
    return g;
  }
}
