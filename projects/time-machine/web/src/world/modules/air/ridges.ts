import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import type { XY } from "../../../data/types";
import { G, share } from "../../../engine/globals";
import { STATIC } from "../../../engine/sun";
import { get } from "../../../store";
import { rng } from "../../buildings/mesher";
import type { Ctx, Mover } from "../../layer";
import { resample, type Way } from "../../paths";
import { LIGHT } from "./light";

const MOST = 600,
  TREADS = 8;
/** Pieces are a metre long near the viewer and longer further off; beyond the last distance there are none. */
const NEAR = 13,
  MIDDLE = 32,
  FAR = 120;
/** The pieces next to the viewer are drawn finely, so that the lumps stand out of them: how many at most, and within how many metres. */
const FINE = 24,
  REACH = 6;
/** Loose blocks lie only on the banks close by. They shrink away between the two distances. */
const LUMPS = 85,
  CLOSE = 6,
  GONE = 9;

/** A bank of shovelled snow: a line with a height every metre. `n` points from the wall towards the road. */
interface Bank {
  pts: XY[];
  tall: number[];
  wide: number;
  n: XY[];
  /** A number of its own, so that no two banks look alike. */ start: number;
}

/** Metres and points across one piece of the lump texture. */
const CLOD = 2.4,
  N = 256;
/** Shovelfuls of snow lying on each other, seen from above: which way the surface faces, and in the fourth channel how high it is. Worked out a row at a time, so that nobody has to wait for it. */
function* clods(out: THREE.DataTexture): Generator<void, void> {
  const h = new Float32Array(N * N),
    r = rng("clods"),
    ease = (t: number) => t * t * (3 - 2 * t),
    lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const table = (n: number) => {
    const v = Float32Array.from({ length: n * n }, r);
    return (i: number, j: number) => v[((j + n) % n) * n + ((i + n) % n)];
  };
  /** Smooth noise with n hills across the picture. */
  const soft = (n: number) => {
    const v = table(n);
    return (x: number, y: number) => {
      const px = (x / N) * n,
        py = (y / N) * n,
        i = Math.floor(px),
        j = Math.floor(py),
        a = ease(px - i),
        b = ease(py - j);
      return lerp(lerp(v(i, j), v(i + 1, j), a), lerp(v(i, j + 1), v(i + 1, j + 1), a), b);
    };
  };
  const each = function* (f: (x: number, y: number) => number) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) h[y * N + x] += f(x, y);
      yield;
    }
  };
  for (const [n, share] of [
    [4, 0.4],
    [9, 0.22],
    [22, 0.07],
  ]) {
    const s = soft(n);
    yield* each((x, y) => share * s(x, y));
  }
  // Single clods of three sizes here and there on the soft heaps, broken and uneven.
  for (const [n, share, many] of [
    [7, 0.26, 0.4],
    [15, 0.17, 0.36],
    [36, 0.08, 0.3],
  ]) {
    const ox = table(n),
      oy = table(n),
      size = table(n),
      here = table(n),
      tilt = table(n),
      wx = soft(n * 3),
      wy = soft(n * 3);
    yield* each((x, y) => {
      const px = (x / N) * n + 0.55 * (wx(x, y) - 0.5),
        py = (y / N) * n + 0.55 * (wy(x, y) - 0.5),
        i = Math.floor(px),
        j = Math.floor(py);
      let top = 0;
      for (let b = j - 1; b <= j + 1; b++)
        for (let a = i - 1; a <= i + 1; a++) {
          if (here(a, b) > many) continue;
          const u = a + 0.15 + 0.7 * ox(a, b) - px,
            v = b + 0.15 + 0.7 * oy(a, b) - py,
            t = (tilt(a, b) - 0.5) * 1.4,
            w = 1.7 + 2 * size(a, b);
          top = Math.max(
            top,
            (0.45 + 0.55 * tilt(a, b)) *
              ease(Math.max(0, 1 - w * (u * u * (1 + t) + v * v * (1 - t) + 0.8 * t * u * v))) *
              (1 + 0.5 * (u * t - v * (1 - Math.abs(t)))),
          );
        }
      return share * top;
    });
  }
  const px = out.image.data as Uint8Array,
    at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)],
    n = new THREE.Vector3(),
    steep = 0.2 / ((2 * CLOD) / N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      n.set(
        (at(x - 1, y) - at(x + 1, y)) * steep,
        (at(x, y - 1) - at(x, y + 1)) * steep,
        1,
      ).normalize();
      px.set(
        [
          n.x * 127.5 + 127.5,
          n.y * 127.5 + 127.5,
          n.z * 127.5 + 127.5,
          Math.min(1, at(x, y)) * 255,
        ],
        (y * N + x) * 4,
      );
    }
    yield;
  }
  out.needsUpdate = true;
}
/** Flat snow, until the lumps are ready. */
function blank() {
  const t = new THREE.DataTexture(
    Uint8Array.from({ length: N * N * 4 }, (_, i) => (i % 4 === 2 ? 255 : 128)),
    N,
    N,
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** Go on with a piece of work for about a millisecond, or to its end. Returns what it came to, once it is done. */
function work<T>(job: Generator<void, T>, now: boolean): { value: T } | null {
  const t = performance.now();
  do {
    const s = job.next();
    if (s.done) return s;
  } while (now || performance.now() - t < 1.2);
  return null;
}

const HEAP = /* glsl */ `
attribute vec4 aLine, aHeap, aRun;
uniform sampler2D uGroundMap, uClods; uniform vec4 uSkyBox; uniform vec3 uTread[ ${TREADS} ]; uniform vec3 uFrom, uFine;
varying vec3 vHeap, vSnowAt, vFace;
float heapHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float heapNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( heapHash( i ), heapHash( i + vec2( 1, 0 ) ), f.x ), mix( heapHash( i + vec2( 0, 1 ) ), heapHash( i + 1.0 ), f.x ), f.y ); }
float land( vec2 p ) { return texture2D( uGroundMap, ( p - uSkyBox.xy ) * uSkyBox.zw ).r; }
// Where a point of the heap lies: u along the piece, v from the footway side (-1) to the road side (1).
vec3 heapAt( float u, float v, out float high ) {
	vec2 n = normalize( mix( vec2( cos( aHeap.z ), sin( aHeap.z ) ), vec2( cos( aHeap.w ), sin( aHeap.w ) ), u ) ), mid = mix( aLine.xy, aLine.zw, u ), run = mix( aRun.xy, aRun.zw, u );
	vec2 p = mid + n * v * ( 0.86 + 0.28 * heapNoise( vec2( run.x * 1.3, v * 0.6 ) ) ) * run.y;
	float x = v < -0.25 ? ( - 0.25 - v ) / 0.75 : ( v + 0.25 ) / 1.25;
	high = mix( aHeap.x, aHeap.y, u * u * ( 3.0 - 2.0 * u ) ) * pow( max( 0.0, 1.0 - x * x ), v < -0.25 ? 1.15 : 1.5 ) * ( 0.62 + 0.5 * heapNoise( p * 0.9 ) );
	for ( int i = 0; i < ${TREADS}; i ++ ) high *= mix( 0.12, 1.0, smoothstep( uTread[ i ].z, uTread[ i ].z + 0.8, distance( p, uTread[ i ].xy ) ) );
	high *= smoothstep( ${FAR}.0, ${FAR - 25}.0, distance( p, uFrom.xz ) );
	return vec3( p.x, land( p ) + high - 0.04 * smoothstep( 0.8, 1.0, abs( v ) ), p.y );
}
// The same with the shovelfuls it is made of standing out of it, square to its back so that two pieces meet without a crack. n: which way it faces there without them.
vec3 lumpy( float u, float v, float lod, out float high, out vec3 n ) {
	float spare; vec3 at = heapAt( u, v, high ), over = heapAt( u, v + 0.1, spare ) - heapAt( u, v - 0.1, spare ); n = normalize( cross( over, heapAt( u + 0.07, v, spare ) - at ) ); if ( n.y < 0.0 ) n = - n;
	vec3 off = normalize( vec3( - over.x * over.y, dot( over.xz, over.xz ) + 1e-6, - over.z * over.y ) ), w = pow( abs( off ), vec3( 6.0 ) ), q = at / ${CLOD};
	float lump = ( 0.25 + 0.75 * min( 1.0, high * 2.4 ) ) * 0.36 * ( dot( w, vec3( textureLod( uClods, q.zy, lod ).a, textureLod( uClods, q.xz, lod ).a, textureLod( uClods, q.xy, lod ).a ) ) / ( w.x + w.y + w.z ) - 0.42 );
	high += lump; return at + off * lump;
}
`;
/** What makes a mesh a bank or a block: its own attributes, where a corner of it lies and faces, the same for its shadow, and what is left out of the picture. */
interface Shape {
  name: string;
  pars: string;
  normal: string;
  place: string;
  hide: string;
}
const back = (name: string, lod: number, u: string, hide: string): Shape => ({
  name,
  hide,
  pars: "",
  normal: /* glsl */ `
float high; vec3 objectNormal, at = lumpy( ${u}, position.y, ${lod.toFixed(1)}, high, objectNormal ); vFace = objectNormal; vHeap = vec3( high, position.y, heapNoise( at.xz * 2.1 + 40.0 ) ); vSnowAt = at;
`,
  // Its shadow is cast from a little lower, or it would lie in spots on the bank itself.
  place:
    "float high; vec3 transformed = heapAt( position.x, position.y, high ) - vec3( 0.0, 0.1, 0.0 );",
});
/** The bank itself, and the fine mesh that takes the place of its pieces next to the viewer and reaches a little into those beside it, so that no gap shows between. */
const BACK = back(
    "bank",
    3,
    "position.x",
    "if ( distance( 0.5 * ( aLine.xy + aLine.zw ), uFine.xy ) < uFine.z - 0.01 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );",
  ),
  CLOSE_UP = back("close bank", 2, "position.x * 1.1 - 0.05", "");
/** A lump that lies on it, half sunk, or has rolled down to its foot: a ball with every corner pushed in or out by its own amount, flattened and turned. */
const LUMP_AT = /* glsl */ `
float high; vec3 lie, base = lumpy( aBit.x, aBit.y, 2.0, high, lie ), ball = position; float seed = aBit.w, big = aBit.z * smoothstep( ${GONE}.0, ${CLOSE}.0, distance( base.xz, uFrom.xz ) );
ball *= 0.6 + 0.45 * heapNoise( ball.xy * 1.9 + ball.z * 1.3 + seed * 90.0 ) + 0.24 * heapHash( vec2( dot( position, vec3( 7.1, 13.7, 3.3 ) ), seed ) ); ball *= vec3( 1.0, 0.5 + 0.35 * fract( seed * 3.7 ), 0.6 + 0.4 * fract( seed * 7.3 ) );
float a1 = seed * 41.0, a2 = 0.8 * sin( seed * 97.0 ); mat3 turn = mat3( cos( a1 ), 0.0, - sin( a1 ), 0.0, 1.0, 0.0, sin( a1 ), 0.0, cos( a1 ) ) * mat3( cos( a2 ), sin( a2 ), 0.0, - sin( a2 ), cos( a2 ), 0.0, 0.0, 0.0, 1.0 );
vec3 at = base + turn * ball * big + lie * big * mix( - 0.2, 0.25, smoothstep( 0.8, 1.05, aBit.y ) );
`;
const LOOSE: Shape = {
  name: "lumps",
  hide: "",
  pars: "attribute vec4 aBit;",
  normal: `${LUMP_AT} vec3 objectNormal = vFace = turn * normalize( position ); vHeap = vec3( high + 0.25, 0.6 * aBit.y, heapNoise( base.xz * 2.1 + 40.0 ) ); vSnowAt = at;`,
  place: `${LUMP_AT} vec3 transformed = at;`,
};

/** How crumbly the snow is at a point of the scene. */
const CRUMB = /* glsl */ `
varying vec3 vHeap, vSnowAt, vFace; uniform float uGrime; uniform sampler2D uClods;
float crumbHash( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
float crumb( vec3 p ) { vec3 i = floor( p ), f = fract( p ); vec2 o = vec2( 0, 1 ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( mix( crumbHash( i ), crumbHash( i + o.yxx ), f.x ), mix( crumbHash( i + o.xyx ), crumbHash( i + o.yyx ), f.x ), f.y ), mix( mix( crumbHash( i + o.xxy ), crumbHash( i + o.yxy ), f.x ), mix( crumbHash( i + o.xyy ), crumbHash( i + 1.0 ), f.x ), f.y ), f.z ); }
`;
/** Clean on top; the foot on the road side takes grit and dung thrown up by hooves and wheels, and later the sand spread for motors. */
const dirt = (grit: string) => /* glsl */ `
diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.60, 0.54, 0.47 ), vec3( 0.50, 0.42, 0.31 ), uGrime ), smoothstep( -0.1, 0.95, vHeap.y ) * smoothstep( mix( 0.42, 0.72, uGrime ), 0.05, vHeap.x ) * smoothstep( 0.2 - 0.3 * uGrime, 0.7, vHeap.z ) * ( 0.4 + 0.6 * smoothstep( 0.4, 0.7, ${grit} ) ) );
`;
/** The picture of shovelfuls laid on from three sides, so that no slope stretches it: how it bends the surface, and its height. */
const LAID = /* glsl */ `
vec4 laid( vec3 p, vec3 w ) {
	vec4 x = texture2D( uClods, p.zy ), y = texture2D( uClods, p.xz ), z = texture2D( uClods, p.xy );
	return vec4( 2.0 * ( w.x * vec3( 0.5, x.yx ) + w.y * vec3( y.x, 0.5, y.y ) + w.z * vec3( z.xy, 0.5 ) ) - 1.0, dot( w, vec3( x.a, y.a, z.a ) ) );
}
`;

/** Snow shovelled off the footways into banks along the street, as the photograph of about 1925 shows, with a gap worn at every door. */
export class Ridges {
  /** The bank, its pieces next to the viewer, and loose blocks. */
  readonly meshes: THREE.Mesh[];
  private piece = this.lists(3, MOST);
  private close = this.lists(3, FINE);
  private bit = this.lists(4, LUMPS);
  private own = {
    uClods: { value: blank() },
    uTread: { value: Array.from({ length: TREADS }, () => new THREE.Vector3(1e6, 1e6, 0)) },
    uFrom: { value: new THREE.Vector3() },
    uFine: { value: new THREE.Vector3(1e9, 0, 0) },
    uGrime: { value: 0 },
    uBounce: LIGHT.uBounce,
  };
  private lumps: Generator<void, void> | null = clods(this.own.uClods.value);
  private banks: Bank[] = [];
  private job: Generator<void, Bank[]> | null = null;
  private wait = 0;
  private due = true;
  private at = new THREE.Vector2(1e9, 0);
  /** How many pieces are a metre long. */ private short = 0;
  constructor(private ctx: Ctx) {
    const grid = (along: number, across: number[]): [number[], number[]] => {
      const pos: number[] = [],
        idx: number[] = [],
        W = across.length;
      for (let i = 0; i <= along; i++)
        for (let j = 0; j < W; j++) {
          pos.push(i / along, across[j], 0);
          if (i && j) {
            const k = i * W + j;
            idx.push(k - W - 1, k - 1, k, k - W - 1, k, k - W);
          }
        }
      return [pos, idx];
    };
    const block = mergeVertices(
      new THREE.IcosahedronGeometry(1, 1).deleteAttribute("uv").deleteAttribute("normal"),
    );
    this.meshes = [
      this.make(...grid(3, [-1, -0.62, -0.25, 0.15, 0.6, 1]), this.piece, BACK),
      this.make(
        ...grid(
          11,
          Array.from({ length: 17 }, (_, i) =>
            i < 7 ? -1 + (0.75 * i) / 7 : -0.25 + (1.25 * (i - 7)) / 9,
          ),
        ),
        this.close,
        CLOSE_UP,
      ),
      this.make(
        [...block.getAttribute("position").array],
        [...block.index!.array],
        this.bit,
        LOOSE,
      ),
    ];
    this.meshes[1].castShadow = false;
  }
  private lists(n: number, most: number) {
    return Array.from(
      { length: n },
      () =>
        new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(
          THREE.DynamicDrawUsage,
        ) as THREE.InstancedBufferAttribute,
    );
  }

  private make(pos: number[], idx: number[], per: THREE.InstancedBufferAttribute[], shape: Shape) {
    const g = new THREE.InstancedBufferGeometry(),
      own = this.own,
      loose = shape === LOOSE;
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute(
      "normal",
      new THREE.Float32BufferAttribute(
        pos.map(() => 0),
        3,
      ),
    );
    g.setIndex(idx);
    ["aLine", "aHeap", "aRun", "aBit"].forEach((n, i) => {
      if (per[i]) g.setAttribute(n, per[i]);
    });
    g.instanceCount = 0;
    const m = new THREE.MeshStandardMaterial({
      roughness: 1,
      metalness: 0,
      color: new THREE.Color(0.81, 0.825, 0.845),
    });
    m.onBeforeCompile = (s) => {
      share(s);
      Object.assign(s.uniforms, own);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\n${HEAP}\n${shape.pars}`)
        .replace("#include <beginnormal_vertex>", shape.normal)
        .replace("#include <begin_vertex>", "vec3 transformed = at;")
        .replace("#include <project_vertex>", `#include <project_vertex>\n${shape.hide}`);
      s.fragmentShader = s.fragmentShader.replace(
        "#include <common>",
        `#include <common>\n${CRUMB}${LAID}`,
      );
      if (loose)
        s.fragmentShader = s.fragmentShader
          .replace("#include <color_fragment>", dirt("crumb( vSnowAt * 60.0 )"))
          .replace(
            "#include <normal_fragment_begin>",
            /* glsl */ `#include <normal_fragment_begin>
	// Broken faces, crumbly all over; light comes through to the shaded side.
	vec3 q = vSnowAt * 26.0; float here = crumb( q ); vec2 e = vec2( 0.35, 0.0 ); vec3 rough = vec3( crumb( q + e.xyy ), crumb( q + e.yxy ), crumb( q + e.yyx ) ) - here;
	normal = normalize( mix( normal, normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ), 0.45 ) + mat3( viewMatrix ) * ( vec3( 0.0, 0.4, 0.0 ) - 2.2 * rough ) );`,
          );
      else
        s.fragmentShader = s.fragmentShader
          .replace(
            "#include <color_fragment>",
            /* glsl */ `
	// The shovelfuls, and the same picture turned and smaller for the crumbs they are made of.
	vec3 face = normalize( vFace ), w = pow( abs( face ), vec3( 8.0 ) ); w /= w.x + w.y + w.z; const mat3 TURN = mat3( 0.36, 0.48, - 0.8, - 0.8, 0.6, 0.0, 0.48, 0.64, 0.6 );
	vec3 tilt = TURN * face, w2 = pow( abs( tilt ), vec3( 8.0 ) ); vec4 lump = laid( vSnowAt / ${CLOD}, w ), fine = laid( TURN * vSnowAt * ${(4.7 / CLOD).toFixed(3)}, w2 / ( w2.x + w2.y + w2.z ) );
	diffuseColor.rgb *= mix( 0.8, 1.05, smoothstep( 0.12, 0.6, lump.a ) ) * mix( 0.92, 1.03, fine.a );
	${dirt("fine.a")}`,
          )
          .replace(
            "#include <normal_fragment_maps>",
            "normal = normalize( mat3( viewMatrix ) * ( face + 1.3 * lump.xyz + fine.xyz * TURN * 0.9 * smoothstep( 10.0, 2.0, length( vViewPosition ) ) ) );",
          )
          // It ends in crumbs, not in a line, and none is so small that the pass that darkens corners makes a black speck of the gap beside it. Last of all, because
          // what the shader works out from neighbouring pixels goes wrong after it.
          .replace(
            "#include <dithering_fragment>",
            /* glsl */ `#include <dithering_fragment>
	float foot = smoothstep( 0.6, 0.95, abs( vHeap.y ) ) * smoothstep( 22.0, 6.0, length( vViewPosition ) );
	if ( foot > 0.0 && vHeap.x + foot * ( 0.12 * crumb( vSnowAt * 8.0 ) + 0.05 * crumb( vSnowAt * 21.0 ) - 0.095 ) < 0.0 ) discard;`,
          );
    };
    m.customProgramCacheKey = () => `snow ${shape.name}`;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, own, { uGroundMap: G.uGroundMap, uSkyBox: G.uSkyBox });
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\n${HEAP}\n${shape.pars}`)
        .replace("#include <begin_vertex>", shape.place);
    };
    depth.customProgramCacheKey = () => `snow ${shape.name} shadow`;
    const mesh = new THREE.Mesh(g, m);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.layers.enable(STATIC);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    return mesh;
  }
  private fill(mesh: number, n: number, lists: THREE.InstancedBufferAttribute[]) {
    (this.meshes[mesh].geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    for (const a of lists) a.needsUpdate = true;
  }

  /** Streets or houses have changed, so the banks lie elsewhere. */
  reset() {
    this.due = true;
    this.wait = 0.25;
  }

  tick(dt: number, now: boolean) {
    const seen = G.uSnow.value > 0.3;
    for (const m of this.meshes) m.visible = seen;
    if (this.lumps && work(this.lumps, now && seen)) this.lumps = null;
    if (!seen) return;
    this.own.uGrime.value = THREE.MathUtils.clamp((get().year - 1925) / 35, 0, 1);
    // While the year is being dragged the old banks stay; the new ones are worked out a little each frame once it rests.
    if (this.due && (now || (this.wait -= dt) <= 0)) {
      this.due = false;
      this.job = this.lay(get().year);
    }
    const laid = this.job && work(this.job, now);
    if (laid) {
      this.banks = laid.value;
      this.job = null;
      this.at.x = 1e9;
    }
    const { camera } = this.ctx.engine,
      x = camera.position.x,
      y = -camera.position.z;
    if (Math.hypot(x - this.at.x, y - this.at.y) > 7) this.show(x, y);
    const { uFine } = this.own;
    if (Math.hypot(x - uFine.value.x, y + uFine.value.y) > 1) this.refine(x, y, uFine.value);
    this.tread(x, y);
  }

  /** The viewer, and whoever walks or drives near, press the snow down where they cross it. */
  private tread(x: number, y: number) {
    const near = this.ctx.movers
      .near(x, y, 30)
      .map((m): [Mover, number] => [m, Math.hypot(m.x - x, m.y - y)])
      .sort((a, b) => a[1] - b[1]);
    this.own.uTread.value.forEach((v, i) => {
      const m = near[i]?.[0];
      if (m) v.set(m.x, -m.y, m.r + 0.1);
      else v.set(1e6, 1e6, 0);
    });
    this.own.uFrom.value.copy(this.ctx.engine.camera.position);
  }

  private show(x: number, y: number) {
    this.at.set(x, y);
    this.own.uFine.value.x = 1e9;
    let n = 0,
      k = 0;
    const put = (b: Bank, i: number, j: number) => {
      if (n >= MOST || (b.tall[i] < 0.03 && b.tall[j] < 0.03)) return;
      // The piece runs whichever way keeps its top side up.
      if ((b.pts[j][0] - b.pts[i][0]) * b.n[i][1] - (b.pts[j][1] - b.pts[i][1]) * b.n[i][0] < 0)
        [i, j] = [j, i];
      const [p, q, a, c] = [b.pts[i], b.pts[j], b.n[i], b.n[j]],
        is = [
          [p[0], -p[1], q[0], -q[1]],
          [b.tall[i], b.tall[j], Math.atan2(-a[1], a[0]), Math.atan2(-c[1], c[0])],
          [b.start + i, b.wide / 2, b.start + j, b.wide / 2],
        ] as [number, number, number, number][];
      is.forEach((v, m) => this.piece[m].setXYZW(n, ...v));
      n++;
      if (Math.hypot(p[0] - x, p[1] - y) > GONE + 4) return;
      // Many small, few large, most down the road side and at its foot.
      const r = rng(`lump${b.start + i}`),
        many = Math.round(7 * Math.min(1, 0.3 + (b.tall[i] + b.tall[j]) * 0.6));
      for (let m = 0; m < many && k < LUMPS; m++, k++) {
        is.forEach((v, o) => this.bit[o].setXYZW(k, ...v));
        this.bit[3].setXYZW(k, r(), -0.6 + 1.85 * r() ** 0.6, 0.022 + 0.085 * r() ** 2.4, r());
      }
    };
    // Nearest first, so that if there are too many only the furthest are missing.
    for (const [from, to, long] of [
      [0, NEAR, 1],
      [NEAR, MIDDLE, 2],
      [MIDDLE, FAR, 8],
    ]) {
      for (const b of this.banks)
        for (let i = 0; i + 1 < b.pts.length; i += 8) {
          const end = Math.min(i + 8, b.pts.length - 1),
            mid = b.pts[(i + end) >> 1],
            d = Math.hypot(mid[0] - x, mid[1] - y);
          if (d < from || d >= to) continue;
          // A piece must not bridge a gap.
          const step = long > 2 && b.tall.slice(i, end + 1).some((h) => h < 0.03) ? 2 : long;
          for (let k = i; k < end; k += step) put(b, k, Math.min(k + step, end));
        }
      if (long === 1) this.short = n;
    }
    this.fill(0, n, this.piece);
    this.fill(2, k, this.bit);
    this.ctx.shadows();
  }
  /** Hand the pieces next to the viewer over to the fine mesh. */
  private refine(x: number, y: number, to: THREE.Vector3) {
    const [line] = this.piece,
      found: [far: number, i: number][] = [];
    for (let i = 0; i < this.short; i++) {
      const far = Math.hypot(
        (line.getX(i) + line.getZ(i)) / 2 - x,
        (line.getY(i) + line.getW(i)) / 2 + y,
      );
      if (far < REACH) found.push([far, i]);
    }
    found.sort((a, b) => a[0] - b[0]);
    const n = Math.min(FINE, found.length);
    for (let k = 0; k < n; k++)
      this.close.forEach((a, m) => a.copyAt(k, this.piece[m], found[k][1]));
    to.set(x, -y, found[n]?.[0] ?? REACH);
    this.fill(1, n, this.close);
  }

  /** Work out where the banks lie, a street side at a time: between where people walk and where they drive. */
  private *lay(year: number): Generator<void, Bank[]> {
    const { ctx } = this,
      { ways } = ctx.paths(),
      out: Bank[] = [],
      cells = new Map<number, XY[]>(),
      key = (x: number, y: number) => Math.floor(x / 4) * 4096 + Math.floor(y / 4);
    for (const w of ways)
      if (w.kind === "drive")
        for (const p of w.pts) {
          const k = key(...p);
          (cells.get(k) ?? cells.set(k, []).get(k)!).push(p);
        }
    const drive = (x: number, y: number) => {
      let best = 9;
      for (let i = -1; i < 2; i++)
        for (let j = -1; j < 2; j++)
          for (const p of cells.get(key(x + i * 4, y + j * 4)) ?? [])
            best = Math.min(best, Math.hypot(p[0] - x, p[1] - y));
      return best;
    };
    yield;
    for (const w of ways)
      if (w.kind === "walk")
        for (const side of w.side ? [w.side] : [1, -1]) {
          const b = this.bank(w, side as 1 | -1, year, drive);
          if (b) out.push(b);
          yield;
        }
    // A door is dug out, and the snow in front of it trodden low.
    const doors = ctx.built().flatMap((b) => b.doors.map((d): XY => [d[0], -d[2]]));
    for (const b of out) {
      const x0 = Math.min(...b.pts.map((p) => p[0])) - 4,
        x1 = Math.max(...b.pts.map((p) => p[0])) + 4,
        y0 = Math.min(...b.pts.map((p) => p[1])) - 4,
        y1 = Math.max(...b.pts.map((p) => p[1])) + 4;
      for (const [x, y] of doors) {
        if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        let best = 3.6,
          at = -1;
        b.pts.forEach((p, i) => {
          const d = Math.hypot(p[0] - x, p[1] - y);
          if (d < best) {
            best = d;
            at = i;
          }
        });
        if (at >= 0)
          for (const [k, low] of [
            [-2, 0.8],
            [-1, 0.42],
            [0, 0.2],
            [1, 0.42],
            [2, 0.8],
          ])
            if (b.tall[at + k] !== undefined) b.tall[at + k] *= low;
      }
      yield;
    }
    return out;
  }

  private bank(
    w: Way,
    side: 1 | -1,
    year: number,
    drive: (x: number, y: number) => number,
  ): Bank | null {
    const { ctx } = this,
      s = ctx.world.streets[w.street - 1],
      foot = s.footway.filter(([y]) => y <= year).pop(),
      walk = foot && foot[1] !== "none" ? foot[2] : 0,
      r = rng(`${s.id}${w.id}bank${side}`);
    const line = resample(w.pts, 1);
    if (line.length < 6) return null;
    const n = line.map((_, i): XY => {
      const a = line[Math.max(0, i - 2)],
        b = line[Math.min(line.length - 1, i + 2)],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(-(b[1] - a[1]) / L) * side, ((b[0] - a[0]) / L) * side];
    });
    // On a street: from just outside the walkers to a metre short of the wheels. In a lane walked down the middle: against the walls.
    const edge = walk ? walk * 0.55 : 0.75,
      road = w.room - 2 * walk,
      lane = w.side === 0,
      wheels = w.room / 2 - (road > 5.4 ? Math.min(road / 4, 2.1) : 0) - 1,
      wide = lane ? Math.min(0.9, w.room * 0.2) : Math.min(2.1, wheels - edge - 0.32);
    if (wide < 0.45) return null;
    const off = lane ? -(w.room / 2 - wide * 0.45) : 0.32 + wide / 2,
      inset = lane ? wide * 0.45 : edge + off,
      scale = 0.24 + 0.34 * wide * (0.75 + 0.5 * r()),
      phase = r() * 90;
    const pts = line.map(([x, y], i): XY => [x + n[i][0] * off, y + n[i][1] * off]),
      out = lane ? n.map(([x, y]): XY => [x, y]) : n;
    const tall = pts.map(([x, y], i) => {
      const [z, d] = ctx.street(x, y);
      if (
        z !== w.street ||
        Math.abs(d - inset) > (lane ? 0.8 : 1) ||
        drive(x, y) < wide / 2 + 0.55 ||
        ctx.taken(x, y, year)
      )
        return 0;
      const v = 0.5 + 0.5 * Math.sin(i * 0.21 + phase + 1.6 * Math.sin(i * 0.083 + phase * 2)),
        end = Math.min(1, Math.min(i, line.length - 1 - i) / 4);
      return scale * (0.65 + 0.55 * v) * end;
    });
    // Slope down to nothing on either side of a gap.
    const soft = tall.map((h, i) =>
      h ? h * Math.min(1, 0.35 + (0.65 * Math.min(tall[i - 1] ?? 0, tall[i + 1] ?? 0)) / h) : 0,
    );
    return soft.some((h) => h > 0.05)
      ? { pts, tall: soft, wide, n: out, start: Math.floor(r() * 900) }
      : null;
  }

  /** Metres along a ray to a bank of snow, if it meets one. */
  hit(o: THREE.Vector3, d: THREE.Vector3, far: number) {
    if (!this.meshes[0].visible) return null;
    for (let t = 0.6; t < Math.min(far, 45); t += 0.25) {
      const x = o.x + d.x * t,
        y = -(o.z + d.z * t),
        h = o.y + d.y * t - this.ctx.ground(x, y);
      if (h > 1.4) continue;
      if (h < 0) return null;
      for (const b of this.banks)
        for (let i = 0; i < b.pts.length; i++)
          if (
            b.tall[i] > h * 1.1 + 0.05 &&
            Math.abs(b.pts[i][0] - x) < 0.8 &&
            Math.abs(b.pts[i][1] - y) < 0.8
          )
            return t;
    }
    return null;
  }
}
