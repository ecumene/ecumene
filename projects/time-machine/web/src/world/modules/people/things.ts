import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { share } from "../../../engine/globals";
import { MOVING } from "../../../engine/sun";

/** What people carry: `water` is two pails kept off the legs by a wooden hoop, as water was fetched in Newfoundland; `bag` is a shop's own bag. */
export const THINGS = ["umbrella", "basket", "pail", "water", "parcel", "handbag", "bag"] as const;
export type Thing = (typeof THINGS)[number];

const TAU = Math.PI * 2;
/** Kept beside a surface's colour: smooth, plaited of cane, or tin. */
const SMOOTH = 1,
  CANE = 0.5,
  TIN = 0;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Paints a part. The colour is a shade of the thing's own, which each one is given when it is shown. */
function part(g: THREE.BufferGeometry, shade: number, finish = SMOOTH) {
  const c = new Float32Array(g.attributes.position.count * 4);
  for (let i = 0; i < c.length; i += 4) c.set([shade, shade, shade, finish], i);
  g.setAttribute("color", new THREE.BufferAttribute(c, 4));
  return g;
}
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 4) {
  const d = b.clone().sub(a),
    g = new THREE.CylinderGeometry(r, r, d.length(), sides, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), d.normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  return g.translate(m.x, m.y, m.z);
}
const bent = (points: THREE.Vector3[], r: number, n = 10, sides = 5) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), n, r, sides);
/** Something round, turned from its outline seen from the side. */
const round = (outline: [r: number, y: number][], sides = 18) =>
  new THREE.LatheGeometry(
    outline.map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  );

/** Eight ribs under black cotton. The hand is at 0, the point 0.8 m above it. */
function umbrella() {
  const R = 0.53,
    RIBS = 8,
    PART = 4,
    RINGS = 6,
    TOP = 0.74,
    DEEP = 0.21,
    rise = (t: number) => TOP - DEEP * t ** 1.8,
    cloth = new THREE.PlaneGeometry(1, 1, RIBS * PART, RINGS),
    p = cloth.attributes.position;
  // Between two ribs the cloth is stretched straight, and its edge is hollow.
  for (let j = 0, i = 0; j <= RINGS; j++)
    for (let k = 0; k <= RIBS * PART; k++, i++) {
      const t = j / RINGS,
        a = (k * TAU) / (RIBS * PART),
        off = ((k % PART) / PART) * (TAU / RIBS) - Math.PI / RIBS,
        flat =
          k % PART
            ? Math.cos(Math.PI / RIBS) / Math.cos(off) -
              0.05 * t * t * Math.sin(((k % PART) / PART) * Math.PI)
            : 1;
      p.setXYZ(
        i,
        Math.cos(a) * R * t * flat,
        rise(t) - (k % PART ? 0.012 * t : 0),
        Math.sin(a) * R * t * flat,
      );
    }
  cloth.computeVertexNormals();
  const parts = [
    part(cloth, 1),
    part(rod(v(0, -0.18, 0), v(0, TOP + 0.06, 0), 0.006, 5), 2),
    part(
      bent(
        [v(0, -0.12, 0), v(0, -0.2, 0), v(0, -0.245, 0.02), v(0, -0.25, 0.05), v(0, -0.21, 0.07)],
        0.011,
      ),
      3,
    ),
  ];
  for (let k = 0; k < RIBS; k++) {
    const a = (k * TAU) / RIBS,
      at = (t: number) => v(Math.cos(a) * R * t, rise(t) - 0.006, Math.sin(a) * R * t);
    parts.push(
      part(rod(v(0, TOP - 0.3, 0), at(0.5), 0.0025, 3), 3),
      part(rod(at(0.5), at(1), 0.003, 3), 3),
    );
  }
  return mergeGeometries(parts);
}
/** An oval basket on a bow, with a cloth over what is in it. */
function basket() {
  const body = round([
      [0, 0],
      [0.11, 0],
      [0.135, 0.06],
      [0.15, 0.15],
      [0.156, 0.158],
      [0.144, 0.158],
      [0.125, 0.06],
    ]),
    cover = round(
      [
        [0, 0.162],
        [0.08, 0.158],
        [0.143, 0.142],
      ],
      14,
    );
  for (const g of [body, cover]) g.scale(1.25, 1, 0.95);
  return mergeGeometries([
    part(body, 1, CANE),
    part(cover, 1.7),
    part(
      bent(
        [
          v(-0.18, 0.14, 0),
          v(-0.165, 0.27, 0),
          v(-0.08, 0.35, 0),
          v(0, 0.365, 0),
          v(0.08, 0.35, 0),
          v(0.165, 0.27, 0),
          v(0.18, 0.14, 0),
        ],
        0.009,
        16,
      ),
      0.9,
      CANE,
    ),
  ]).translate(0, -0.365, 0);
}
/** A tin pail with a wire bail. */
const pail = () =>
  mergeGeometries([
    part(
      round([
        [0, 0.012],
        [0.1, 0.012],
        [0.102, 0],
        [0.13, 0.215],
        [0.135, 0.22],
        [0.13, 0.224],
        [0.126, 0.215],
        [0.1, 0.02],
        [0, 0.02],
      ]),
      1,
      TIN,
    ),
    part(
      bent(
        [
          v(-0.13, 0.205, 0),
          v(-0.125, 0.29, 0),
          v(-0.07, 0.35, 0),
          v(0, 0.368, 0),
          v(0.07, 0.35, 0),
          v(0.125, 0.29, 0),
          v(0.13, 0.205, 0),
        ],
        0.0035,
        14,
        4,
      ),
      0.7,
      TIN,
    ),
  ]).translate(0, -0.368, 0);
/** Two staved pails, iron-bound, and the hoop between them. The middle is between the two hands. */
function water() {
  const out: THREE.BufferGeometry[] = [
    part(
      new THREE.TorusGeometry(0.41, 0.009, 5, 40).rotateX(Math.PI / 2).translate(0, -0.05, 0.03),
      1.2,
    ),
  ];
  for (const s of [-1, 1]) {
    const x = s * 0.37;
    out.push(
      part(
        round(
          [
            [0, 0.01],
            [0.115, 0.01],
            [0.115, 0],
            [0.142, 0.25],
            [0.13, 0.25],
            [0.128, 0.2],
          ],
          16,
        ).translate(x, -0.42, 0.03),
        1,
      ),
      part(
        round(
          [
            [0, 0.205],
            [0.13, 0.205],
          ],
          16,
        ).translate(x, -0.42, 0.03),
        0.35,
      ),
      part(
        bent(
          [
            v(-0.135, 0.235, 0),
            v(-0.11, 0.35, 0),
            v(0, 0.42, 0),
            v(0.11, 0.35, 0),
            v(0.135, 0.235, 0),
          ],
          0.004,
          12,
          4,
        )
          .rotateY(Math.PI / 2)
          .translate(x, -0.42, 0.03),
        0.4,
      ),
    );
    for (const y of [0.06, 0.19])
      out.push(
        part(
          round(
            [
              [0.1175 + y * 0.108, y - 0.012],
              [0.1195 + y * 0.108, y + 0.012],
            ],
            16,
          ).translate(x, -0.42, 0.03),
          0.4,
        ),
      );
  }
  return mergeGeometries(out);
}
/** Something from a shop in brown paper, on its string. */
const parcel = () =>
  mergeGeometries([
    part(new THREE.BoxGeometry(0.3, 0.2, 0.11).translate(0, -0.2, 0), 1),
    part(new THREE.BoxGeometry(0.303, 0.004, 0.113).translate(0, -0.2, 0), 1.6),
    part(new THREE.BoxGeometry(0.004, 0.203, 0.113).translate(0, -0.2, 0), 1.6),
    part(bent([v(-0.04, -0.1, 0), v(0, 0, 0), v(0.04, -0.1, 0)], 0.002, 6, 3), 1.6),
  ]);
function handbag() {
  const b = new THREE.BoxGeometry(0.26, 0.17, 0.09, 1, 2, 1),
    p = b.attributes.position;
  for (let i = 0; i < p.count; i++)
    if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * 0.82, p.getY(i), p.getZ(i) * 0.35);
  b.computeVertexNormals();
  return mergeGeometries([
    part(b.translate(0, -0.22, 0), 1),
    part(
      bent(
        [v(-0.08, -0.14, 0), v(-0.07, -0.04, 0), v(0, 0, 0), v(0.07, -0.04, 0), v(0.08, -0.14, 0)],
        0.006,
        10,
        4,
      ),
      0.9,
    ),
  ]);
}
function bag() {
  const b = new THREE.BoxGeometry(0.3, 0.34, 0.12, 2, 3, 1),
    p = b.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 0.34 + 0.5;
    p.setXYZ(i, p.getX(i) * (1 - 0.22 * y * y), p.getY(i), p.getZ(i) * (1.1 - 0.75 * y * y));
  }
  b.computeVertexNormals();
  return mergeGeometries([
    part(b.translate(0, -0.27, 0), 1),
    ...[-0.02, 0.02].map((z) =>
      part(bent([v(-0.07, -0.11, z), v(0, 0, 0), v(0.07, -0.11, z)], 0.006, 8, 3), 0.95),
    ),
  ]);
}

const MAKE: Record<Thing, () => THREE.BufferGeometry> = {
  umbrella,
  basket,
  pail,
  water,
  parcel,
  handbag,
  bag,
};
/** Colours from the year they begin in. */
const COLOURS: Record<Thing, [from: number, colours: string[]][]> = {
  umbrella: [
    [0, ["#19191b"]],
    [1960, ["#19191b", "#1b2032", "#19191b", "#4d2226"]],
  ],
  basket: [[0, ["#8a6d45", "#9b7c50", "#7a6142"]]],
  pail: [[0, ["#8f9294", "#7d8082"]]],
  water: [[0, ["#7c6a52", "#6d5d49"]]],
  parcel: [[0, ["#96774f", "#a5855a"]]],
  handbag: [
    [0, ["#1d1b1b", "#3a2a20"]],
    [1947, ["#1d1b1b", "#cfc8b8", "#3a2a20", "#1d1b1b"]],
    [1972, ["#3b2a1e", "#1d1b1b", "#5a4330"]],
  ],
  bag: [
    [0, ["#a5855a"]],
    [1970, ["#dcdcd6", "#dcdcd6", "#cfc8a8", "#aab6c8"]],
  ],
};

/** Everything carried, drawn with one call and one for the shadows. A person has two places here: what hangs from a hand, and an umbrella. */
export class Things {
  readonly mesh: THREE.BatchedMesh;
  private kinds: Map<Thing, number>;
  private worn: string[];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = v(0, 1, 0);
  private axis = v(0, 1, 0);
  private at = v(0, 0, 0);
  private size = v(1, 1, 1);
  private turn = new THREE.Matrix4();

  constructor(private people: number) {
    const all = THINGS.map((t) => [t, MAKE[t]()] as const),
      cloth = new THREE.MeshStandardMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        roughness: 0.85,
      });
    cloth.onBeforeCompile = (s) => {
      share(s);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vWeave;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWeave = uv;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vWeave;")
        .replace(
          "#include <color_fragment>",
          `diffuseColor.rgb *= vColor.rgb;
	float cane = step( 0.25, vColor.a ) * step( vColor.a, 0.75 ), tin = step( vColor.a, 0.25 );
	if ( cane > 0.5 ) { vec2 w = vWeave * vec2( 34.0, 13.0 ); w.x += 0.5 * mod( floor( w.y ), 2.0 ); diffuseColor.rgb *= 0.35 + 0.8 * abs( sin( w.x * 3.14159 ) ) * ( 0.45 + 0.55 * abs( sin( w.y * 3.14159 ) ) ); }`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.42, tin );",
        )
        .replace(
          "#include <metalnessmap_fragment>",
          "#include <metalnessmap_fragment>\nmetalnessFactor = 0.7 * tin;",
        );
    };
    const count = all.reduce(
      ([a, b], [, g]) => [a + g.attributes.position.count, b + g.index!.count],
      [0, 0],
    );
    this.mesh = new THREE.BatchedMesh(people * 2, count[0], count[1], cloth);
    this.kinds = new Map(all.map(([t, g]) => [t, this.mesh.addGeometry(g)]));
    this.worn = Array.from({ length: people * 2 }, () => "");
    for (let i = 0; i < people * 2; i++) {
      this.mesh.addInstance(0);
      this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
      this.mesh.setVisibleAt(i, false);
    }
    const { mesh } = this;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.layers.enable(MOVING);
    mesh.frustumCulled =
      mesh.perObjectFrustumCulled =
      mesh.sortObjects =
      mesh.matrixAutoUpdate =
        false;
  }

  hide(i: number) {
    this.mesh.setVisibleAt(i, false);
    this.mesh.setVisibleAt(this.people + i, false);
  }
  /**
   * Hangs a thing from a hand, or puts an umbrella up in it. `stand` is where its bearer stands, `hand` where the hand is in the bearer's own measure, `face` the way they look,
   * `open` how far it is out, and `swing` how far what hangs swings ahead. `luck` chooses its colour.
   */
  show(
    i: number,
    what: Thing,
    stand: THREE.Matrix4,
    hand: ArrayLike<number>,
    face: number,
    open: number,
    swing: number,
    luck: number,
    year: number,
  ) {
    const brolly = what === "umbrella",
      k = brolly ? this.people + i : i,
      { mesh } = this;
    mesh.setVisibleAt(k, true);
    const of = COLOURS[what].filter(([from]) => year >= from).at(-1)![1],
      colour = of[Math.floor(luck * of.length)],
      look = `${what} ${colour} ${luck}`;
    if (this.worn[k] !== look) {
      this.worn[k] = look;
      mesh.setGeometryIdAt(k, this.kinds.get(what)!);
      mesh.setColorAt(k, new THREE.Color(colour).multiplyScalar(0.85 + 0.3 * ((luck * 7) % 1)));
    }
    // The shaft leans so that the umbrella is over its bearer's head; everything else hangs down.
    if (brolly) this.axis.set(0.02 - hand[0], 0.8, 0.07 - hand[2]).normalize();
    else this.axis.set(0, Math.cos(swing), -Math.sin(swing));
    const cos = Math.cos(face),
      sin = Math.sin(face);
    this.turn.set(-sin, 0, cos, 0, 0, 1, 0, 0, -cos, 0, -sin, 0, 0, 0, 0, 1);
    this.at.set(hand[0], hand[1], hand[2]).applyMatrix4(stand);
    this.m.makeRotationFromQuaternion(this.q.setFromUnitVectors(this.up, this.axis));
    if (brolly) this.m.scale(this.size.set(Math.max(0.1, open), 1, Math.max(0.1, open)));
    this.m.premultiply(this.turn).setPosition(this.at);
    mesh.setMatrixAt(k, this.m);
  }
}
