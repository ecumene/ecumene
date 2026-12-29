import * as THREE from "three";

import type { XY } from "../../../data/types";
import { share } from "../../../engine/globals";
import { MOVING } from "../../../engine/sun";
import { rng, type Rng } from "../../buildings/mesher";
import type { Ctx, Mover, Sound } from "../../layer";
import {
  BODY,
  BONES,
  HEAD,
  LEG,
  NECK,
  SHAPES,
  SHIN,
  Skin,
  TAIL,
  type Beast,
  type Joints,
} from "./beasts";
import type { Thing } from "./props";
import { NOISE, swap, WEATHER } from "./skins";

/** An animal's place: where it belongs, how far it strays, and how high it sits when it is not on the ground. */
export interface Home {
  beast: Beast;
  x: number;
  y: number;
  reach: number;
  up?: number;
  turn?: number;
  seed: string;
}
interface Creature {
  home: Home;
  joints: Joints;
  x: number;
  y: number;
  turn: number;
  to: XY | null;
  state: "stand" | "walk" | "feed";
  left: number;
  clock: number;
  stride: number;
  look: number;
  head: number;
  nod: number;
  duck: number;
  mover: Mover;
  sound: Sound | null;
  r: Rng;
  shown: boolean;
  from: number;
  count: number;
}

/** `FAR` is how near the viewer must be, in metres, for one to be drawn. */
const MOST = 40,
  WIDE = BONES * 3,
  FAR = { hen: 42, goat: 80, dog: 65, cat: 45 },
  GAIT = { hen: [0.32, 0.17], goat: [0.42, 0.5], dog: [0.75, 0.42], cat: [0, 1] } as const,
  WIDTH = { hen: 0.17, goat: 0.4, dog: 0.35, cat: 0.18 };

/** Hens, a goat, dogs and cats. All are one mesh: a table holds where every bone of every animal is, and only those near the viewer are worked out. */
export class Animals {
  readonly mesh: THREE.Mesh;
  all: Creature[] = [];
  private list: number[] = [];
  private data = new Float32Array(MOST * WIDE * 4);
  private table = new THREE.DataTexture(this.data, WIDE, MOST, THREE.RGBAFormat, THREE.FloatType);
  constructor(
    private ctx: Ctx,
    private ground: (x: number, y: number) => number,
  ) {
    const u = { uBones: { value: this.table } };
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), hide(u));
    this.mesh.customDepthMaterial = shade(u);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.layers.enable(MOVING);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** May an animal walk here? Set with every new layout. */
  private pass: (x: number, y: number) => boolean = () => false;
  put(homes: Home[], pass: (x: number, y: number) => boolean) {
    for (const c of this.all) {
      this.ctx.movers.remove(c.mover);
      if (c.sound) this.ctx.sounds.delete(c.sound);
    }
    this.pass = pass;
    const skin = new Skin(),
      who: number[] = [];
    homes = homes.slice(0, MOST);
    this.all = homes.map((home, i) => {
      const r = rng(home.seed),
        before = skin.p.length / 3,
        from = skin.i.length,
        joints = SHAPES[home.beast](skin, r);
      for (let k = before; k < skin.p.length / 3; k++) who.push(i);
      const mover = this.ctx.movers.add("animal", WIDTH[home.beast]),
        sound: Sound | null =
          home.beast === "dog" && r() < 0.6
            ? {
                kind: "dog",
                at: new THREE.Vector3(home.x, this.ground(home.x, home.y) + 0.5, -home.y),
                level: 0.35,
                rate: 0.05,
              }
            : null;
      if (sound) this.ctx.sounds.add(sound);
      return {
        home,
        joints,
        x: home.x,
        y: home.y,
        turn: home.turn ?? r() * 6.28,
        to: null,
        state: "stand",
        left: r() * 4,
        clock: r() * 50,
        stride: r(),
        look: 0,
        head: 0,
        nod: 0,
        duck: 0,
        mover,
        sound,
        r,
        shown: false,
        from,
        count: skin.i.length - from,
      };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(skin.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(skin.n, 3));
    g.setAttribute("aFur", new THREE.Float32BufferAttribute(skin.c, 3));
    g.setAttribute("aBone", new THREE.Float32BufferAttribute(skin.b, 3));
    g.setAttribute("aWho", new THREE.Float32BufferAttribute(who, 1));
    g.setIndex(skin.i);
    g.setDrawRange(0, 0);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.mesh.visible = false;
    this.list = skin.i;
    this.data.fill(0);
    for (const [i, c] of this.all.entries()) {
      this.pose(c, i);
      this.report(c, 0, 0);
    }
    this.table.needsUpdate = true;
  }

  /** Where they are now, for a click. */
  things(): Thing[] {
    return this.all.map(({ home, x, y }) => ({
      kind: home.beast === "hen" ? "hens" : home.beast,
      x,
      y,
      r: WIDTH[home.beast] + 0.12,
      low: home.up ?? this.ground(x, y),
      tall: { hen: 0.42, goat: 1, dog: 0.75, cat: 0.4 }[home.beast],
      solid: false,
    }));
  }

  tick(dt: number, x: number, y: number) {
    let moved = false,
      changed = false;
    for (const [i, c] of this.all.entries()) {
      const d = Math.hypot(c.x - x, c.y - y),
        near = d < FAR[c.home.beast];
      if (near !== c.shown) {
        c.shown = near;
        changed = true;
      }
      if (near) {
        this.live(c, dt, x, y, d);
        this.pose(c, i);
        moved = true;
      }
    }
    if (moved) this.table.needsUpdate = true;
    if (changed) this.show();
  }
  /** Put only the animals that are near into the list of triangles. */
  private show() {
    const g = this.mesh.geometry,
      index = g.index;
    if (!index) return;
    let n = 0;
    for (const c of this.all)
      if (c.shown) for (let k = 0; k < c.count; k++) index.setX(n++, this.list[c.from + k]);
    index.needsUpdate = true;
    g.setDrawRange(0, n);
    this.mesh.visible = n > 0;
  }

  /** What it does next: stand and look about, feed, walk a few steps within its bounds, or run from whoever comes close. */
  private live(c: Creature, dt: number, vx: number, vy: number, d: number) {
    const { home, r } = c,
      [pace, step] = GAIT[home.beast],
      shy = home.beast === "hen" ? 1.5 : home.beast === "goat" ? 1.1 : 0;
    c.clock += dt;
    c.left -= dt;
    let vel = 0;
    if (home.beast !== "cat" && shy && d < shy && c.state !== "walk") {
      const a = Math.atan2(c.y - vy, c.x - vx) + (r() - 0.5) * 0.8;
      this.aim(c, [c.x + Math.cos(a) * 1.4, c.y + Math.sin(a) * 1.4]);
    }
    if (c.left <= 0) {
      const q = r();
      if (home.beast === "cat" || q < 0.35) {
        c.state = "stand";
        c.left = 1.5 + r() * 5;
        c.look = (r() - 0.5) * 1.5;
      } else if (q < (home.beast === "dog" ? 0.5 : 0.8)) {
        c.state = "feed";
        c.left = 2 + r() * 6;
        c.look = (r() - 0.5) * 0.5;
      } else {
        const a = r() * 6.28,
          k = Math.sqrt(r()) * home.reach;
        this.aim(c, [home.x + Math.cos(a) * k, home.y + Math.sin(a) * k]);
      }
    }
    if (c.state === "walk" && c.to) {
      const want = Math.atan2(c.to[1] - c.y, c.to[0] - c.x),
        off = Math.atan2(Math.sin(want - c.turn), Math.cos(want - c.turn)),
        left = Math.hypot(c.to[0] - c.x, c.to[1] - c.y),
        fast = d < shy ? 2.6 : 1;
      c.turn += Math.max(-1, Math.min(1, off * 4)) * dt * 3 * fast;
      vel = pace * fast * Math.max(0, Math.cos(off)) * Math.min(1, left * 4 + 0.2);
      const nx = c.x + Math.cos(c.turn) * vel * dt,
        ny = c.y + Math.sin(c.turn) * vel * dt,
        ahead = WIDTH[home.beast] + 0.12;
      if (
        left < 0.06 ||
        !this.pass(nx + Math.cos(c.turn) * ahead, ny + Math.sin(c.turn) * ahead) ||
        this.ctx.movers
          .near(nx, ny, WIDTH[home.beast] * 0.7, c.mover)
          .some(
            (m) =>
              m.kind !== "viewer" &&
              Math.hypot(m.x - nx, m.y - ny) < Math.hypot(m.x - c.x, m.y - c.y),
          )
      ) {
        c.state = "stand";
        c.to = null;
        c.left = 0.6 + r() * 3;
        vel = 0;
      } else {
        c.x = nx;
        c.y = ny;
        c.stride += (vel * dt) / step;
      }
    }
    const ease = (from: number, to: number, k: number) =>
        from + (to - from) * (1 - Math.exp(-dt * k)),
      hen = home.beast === "hen";
    // A dog watches whoever comes; the others look where they please, a hen in jerks.
    const toward = Math.atan2(vy - c.y, vx - c.x) - c.turn,
      seen = Math.atan2(Math.sin(toward), Math.cos(toward));
    c.head = ease(
      c.head,
      home.beast === "dog" && d < 9 && Math.abs(seen) < 1.5
        ? seen * 0.75
        : c.state === "walk"
          ? 0
          : c.look,
      hen ? 14 : 4,
    );
    c.duck = ease(c.duck, c.state === "feed" ? 1 : 0, hen ? 7 : 3);
    c.nod = vel;
    this.report(c, Math.cos(c.turn) * vel, Math.sin(c.turn) * vel);
  }
  private aim(c: Creature, to: XY) {
    const L = Math.hypot(to[0] - c.x, to[1] - c.y);
    for (let s = 0.1; s < L; s += 0.12)
      if (!this.pass(c.x + ((to[0] - c.x) * s) / L, c.y + ((to[1] - c.y) * s) / L)) {
        to = [c.x + ((to[0] - c.x) * (s - 0.35)) / L, c.y + ((to[1] - c.y) * (s - 0.35)) / L];
        if (s < 0.6) {
          c.state = "stand";
          c.left = 0.5;
          return;
        }
        break;
      }
    c.to = to;
    c.state = "walk";
    c.left = 9;
  }
  private report(c: Creature, vx: number, vy: number) {
    const m = c.mover;
    m.x = c.x;
    m.y = c.y;
    m.vx = vx;
    m.vy = vy;
    c.sound?.at.set(c.x, this.ground(c.x, c.y) + 0.5, -c.y);
  }

  private m = new THREE.Matrix4();
  private q = new THREE.Matrix4();
  private bones = Array.from({ length: BONES }, () => new THREE.Matrix4());
  /** Turn a bone about its joint, on top of its parent. `pitch` tips it forward, `yaw` turns it to its left. */
  private bend(c: Creature, bone: number, parent: number, pitch: number, yaw = 0) {
    const j = c.joints[bone],
      out = this.bones[bone].copy(this.bones[parent]);
    if (!j) return;
    this.m.makeTranslation(j[0], j[1], j[2]);
    out.multiply(this.m);
    if (yaw) out.multiply(this.q.makeRotationY(yaw));
    if (pitch) out.multiply(this.q.makeRotationZ(-pitch));
    out.multiply(this.m.makeTranslation(-j[0], -j[1], -j[2]));
  }
  private pose(c: Creature, row: number) {
    const { beast, up = 0 } = c.home,
      e = beast === "hen" ? 0.1 : 0.25,
      g = (x: number, y: number) => this.ground(x, y),
      co = Math.cos(c.turn),
      si = Math.sin(c.turn),
      rise = up ? 0 : (g(c.x + co * e, c.y + si * e) - g(c.x - co * e, c.y - si * e)) / (2 * e),
      roll = up ? 0 : (g(c.x + si * e, c.y - co * e) - g(c.x - si * e, c.y + co * e)) / (2 * e),
      going = Math.min(1, c.nod / (GAIT[beast][0] || 1)),
      breath = Math.sin(c.clock * 1.7) * 0.002;
    const X = new THREE.Vector3(co, rise, -si).normalize(),
      Z = new THREE.Vector3(si, roll * 0.6, co).normalize(),
      Y = new THREE.Vector3().crossVectors(Z, X).normalize();
    Z.crossVectors(X, Y);
    const bob = beast === "hen" ? 0 : Math.abs(Math.sin(c.stride * Math.PI * 2)) * 0.012 * going;
    this.bones[BODY]
      .makeBasis(X, Y, Z)
      .setPosition(c.x, up || g(c.x, c.y) + bob + breath - (beast === "hen" ? 0.002 : 0.012), -c.y);
    const t = c.clock,
      peck =
        c.duck *
        (beast === "hen"
          ? 0.82 + 0.18 * Math.max(0, Math.sin(t * 5.3) * Math.sin(t * 0.9 + 1))
          : 1);
    if (beast === "hen") {
      const jerk = going * (((c.stride * 2) % 1) - 0.5) * 0.55;
      this.bend(c, NECK, BODY, peck * 1.75 - 0.05 + jerk * 0.5, c.head * 0.3);
      this.bend(c, HEAD, NECK, -peck * 0.55 - jerk * 0.4, c.head * 0.8);
    } else if (beast === "goat") {
      this.bend(c, NECK, BODY, peck * 1.5 + Math.sin(t * 0.6) * 0.03, c.head * 0.4);
      this.bend(
        c,
        HEAD,
        NECK,
        -peck * 0.55 + 0.04 * Math.sin(t * 6) * (0.4 + c.duck),
        c.head * 0.5,
      );
      this.bend(c, TAIL, BODY, 0, Math.sin(t * 9) * 0.5 * Math.max(0, Math.sin(t * 0.7)));
    } else if (beast === "dog") {
      this.bend(c, NECK, BODY, peck * 1.1 + Math.sin(t * 0.8) * 0.02, c.head * 0.5);
      this.bend(c, HEAD, NECK, -peck * 0.3, c.head * 0.5);
      this.bend(
        c,
        TAIL,
        BODY,
        0.15,
        Math.sin(t * 8.5) * (0.15 + 0.4 * Math.max(0, Math.sin(t * 0.37))),
      );
    } else {
      this.bend(c, NECK, BODY, 0.03 * Math.sin(t * 0.7), c.head * 0.35);
      this.bend(c, HEAD, NECK, 0.05 * Math.sin(t * 0.43), c.head * 0.6);
      this.bend(c, TAIL, BODY, 0, 0.25 * Math.max(0, Math.sin(t * 1.3)) * Math.sin(t * 3.1));
    }
    // Legs go in a walk: hind right, fore right, hind left, fore left.
    if (beast !== "cat")
      for (const [k, phase] of beast === "hen"
        ? [
            [0, 0],
            [1, 0.5],
          ]
        : [
            [0, 0.25],
            [1, 0.75],
            [2, 0],
            [3, 0.5],
          ]) {
        const p = (c.stride + phase) % 1,
          swing = p < 0.62 ? 0.5 - p / 0.62 : -0.5 + (p - 0.62) / 0.38,
          lift = p < 0.62 ? 0 : Math.sin(((p - 0.62) / 0.38) * Math.PI),
          wide = beast === "hen" ? 0.95 : 0.62;
        this.bend(
          c,
          LEG + k,
          BODY,
          -swing * wide * going - lift * 0.25 * going * (k > 1 ? -0.3 : 1),
        );
        this.bend(c, SHIN + k, LEG + k, lift * going * (k > 1 ? 0.9 : 1.1));
      }
    for (let b = 0; b < BONES; b++) {
      const m = this.bones[c.joints[b] || b === BODY ? b : BODY].elements,
        o = (row * WIDE + b * 3) * 4;
      for (let k = 0; k < 3; k++) {
        this.data[o + k * 4] = m[k];
        this.data[o + k * 4 + 1] = m[4 + k];
        this.data[o + k * 4 + 2] = m[8 + k];
        this.data[o + k * 4 + 3] = m[12 + k];
      }
    }
  }
}

const MOVE = /* glsl */ `
attribute vec3 aFur, aBone; attribute float aWho; uniform highp sampler2D uBones;
mat4 bone( float b ) { ivec2 at = ivec2( int( b + 0.5 ) * 3, int( aWho + 0.5 ) ); return transpose( mat4( texelFetch( uBones, at, 0 ), texelFetch( uBones, at + ivec2( 1, 0 ), 0 ), texelFetch( uBones, at + ivec2( 2, 0 ), 0 ), vec4( 0.0, 0.0, 0.0, 1.0 ) ) ); }
`,
  HUNG = "mat4 hung = bone( aBone.x ) * ( 1.0 - aBone.z ) + bone( aBone.y ) * aBone.z;";

function hide(u: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(
      s.vertexShader,
      ["#include <common>", `#include <common>\n${MOVE}\nvarying vec3 vFur, vWorld, vRest;`],
      ["#include <beginnormal_vertex>", `${HUNG}\nvec3 objectNormal = mat3( hung ) * normal;`],
      [
        "#include <begin_vertex>",
        "vec3 transformed = ( hung * vec4( position, 1.0 ) ).xyz; vFur = aFur; vWorld = transformed; vRest = position + aWho * 3.7;",
      ],
    );
    // Hair or feathers: streaks along the body that catch the light, and lighter and darker locks.
    s.fragmentShader = swap(
      s.fragmentShader,
      [
        "#include <common>",
        `#include <common>\nuniform float uSnow, uWet; varying vec3 vFur, vWorld, vRest;\n${NOISE}`,
      ],
      [
        "#include <map_fragment>",
        "float lock = noise3( vRest * vec3( 38.0, 70.0, 95.0 ) ) * 0.6 + noise3( vRest * vec3( 90.0, 210.0, 260.0 ) ) * 0.4, big = noise3( vRest * 9.0 ); diffuseColor.rgb = vFur * ( 0.62 + 0.55 * lock + 0.25 * big );",
      ],
      ["#include <roughnessmap_fragment>", "float roughnessFactor = mix( 0.95, 0.6, lock );"],
      [
        "#include <normal_fragment_maps>",
        `{ vec3 up2 = transformNormalByInverseViewMatrix( normal, viewMatrix ); up2 = normalize( up2 + ( vec3( noise3( vRest * vec3( 60.0, 130.0, 130.0 ) ), noise3( vRest * vec3( 60.0, 130.0, 130.0 ) + 5.0 ), noise3( vRest * vec3( 60.0, 130.0, 130.0 ) + 9.0 ) ) - 0.5 ) * 0.5 ); normal = normalize( ( viewMatrix * vec4( up2, 0.0 ) ).xyz ); }\n${WEATHER.replace("* uSnow;", "* uSnow * 0.35;")}`,
      ],
    );
  };
  m.customProgramCacheKey = () => "yard-hide";
  return m;
}
function shade(u: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(
      s.vertexShader,
      ["#include <common>", `#include <common>\n${MOVE}`],
      [
        "#include <begin_vertex>",
        `${HUNG}\nvec3 transformed = ( hung * vec4( position, 1.0 ) ).xyz;`,
      ],
    );
  };
  return m;
}
