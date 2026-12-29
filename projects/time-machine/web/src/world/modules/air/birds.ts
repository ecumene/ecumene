import * as THREE from "three";

import { share } from "../../../engine/globals";
import { MOVING } from "../../../engine/sun";
import { get } from "../../../store";
import { rng } from "../../buildings/mesher";
import { roofHeight } from "../../buildings/roof";
import type { About, Ctx, Sound } from "../../layer";
import { eaves, type Cover, type Eave } from "./cover";
import { KINDS, LOOKS, plumage } from "./feathers";
import { wind } from "./wind";

const GULL = 0,
  PIGEON = 1,
  SPARROW = 2,
  V3 = THREE.Vector3;
/** House sparrows were let go at Brooklyn in 1851 and had reached all of Canada by the middle 1880s. When they came here is a guess from that. */
const SPARROWS = 1885;

const RIG = /* glsl */ `
uniform highp sampler2D uShape;
uniform vec4 uJoint[ 3 ], uHip[ 3 ], uNeck[ 3 ]; // wing joint in flight and half span; hip and wing joint when standing; neck when standing and in flight
attribute vec4 aSpot; // where it is, and its size
attribute vec4 aTurn; // heading, pitch, bank, which plumage
attribute vec4 aWing; // 0 folded to 1 spread, angle of the arm, extra angle of the hand, how far the hand is swept back
attribute vec4 aHead; // turn and nod of the head, how far it leans down, swing of the legs
mat2 spin( float a ) { float c = cos( a ), s = sin( a ); return mat2( c, s, - s, c ); }
void bird( out vec3 p, out vec3 n ) {
	int look = int( aTurn.w + 0.5 ), kind = look < 3 ? 0 : look < 5 ? 1 : 2, row = kind * 4;
	vec4 a = texelFetch( uShape, ivec2( gl_VertexID, row ), 0 ), an = texelFetch( uShape, ivec2( gl_VertexID, row + 1 ), 0 ), b = texelFetch( uShape, ivec2( gl_VertexID, row + 2 ), 0 ), bn = texelFetch( uShape, ivec2( gl_VertexID, row + 3 ), 0 );
	float air = aWing.x, part = a.w, w = an.w; vec4 joint = uJoint[ kind ], hip = uHip[ kind ], neck = uNeck[ kind ];
	p = mix( a.xyz, b.xyz, air ); n = mix( an.xyz, bn.xyz, air );
	if ( part > 1.5 && part < 3.5 ) {
		float side = part < 2.5 ? -1.0 : 1.0, open = smoothstep( 0.1, 1.0, air ); vec3 q = b.xyz - joint.xyz * vec3( 1, 1, side );
		float reach = abs( q.z ), elbow = joint.w * 0.4, arm = min( reach, elbow ), hand = reach - arm, fan = aWing.y + aWing.z * smoothstep( 0.3, 0.55, w );
		q.x -= hand * ( aWing.w + ( 1.0 - open ) * 1.6 ); q.y += sin( aWing.y ) * arm + sin( fan ) * hand; q.z = side * ( cos( aWing.y ) * arm + cos( fan ) * hand ) * mix( 0.12, 1.0, open ); q.x *= mix( 0.6, 1.0, open );
		p = mix( vec3( hip.zw, 0.0 ), joint.xyz, air ) * vec3( 1, 1, side ) + q * step( 0.03, air ); n = bn.xyz; n.yz = spin( side * ( w < 0.42 ? aWing.y : fan ) ) * n.yz * vec2( 1.0 ); n = normalize( vec3( n.x, abs( n.y ) < 1e-4 ? 1e-4 : n.y, n.z ) );
	} else if ( part > 0.5 && part < 1.5 ) {
		vec3 pivot = vec3( mix( neck.xy, neck.zw, air ), 0.0 ); p -= pivot;
		mat2 nod = spin( aHead.y * w ), turn = spin( - aHead.x * w ); p.xy = nod * p.xy; n.xy = nod * n.xy; p.xz = turn * p.xz; n.xz = turn * n.xz; p += pivot;
	} else if ( part > 4.5 ) { float s = ( part < 5.5 ? 1.0 : -1.0 ) * aHead.w * ( 1.0 - air ); p.xy = spin( s ) * ( p.xy - hip.xy ) + hip.xy; p.y += abs( s ) * hip.y * 0.1; }
	if ( part < 4.5 ) { mat2 lean = spin( - aHead.z ); p.xy = lean * ( p.xy - hip.xy ) + hip.xy; n.xy = lean * n.xy; }
	mat2 bank = spin( - aTurn.z ), pitch = spin( aTurn.y ), head = spin( - aTurn.x );
	p.zy = bank * p.zy; n.zy = bank * n.zy; p.xy = pitch * p.xy; n.xy = pitch * n.xy; p.xz = head * p.xz; n.xz = head * n.xz;
	p = p * aSpot.w + aSpot.xyz; n = normalize( n );
}
`;

interface Seat {
  x: number;
  y: number;
  h: number;
  turn: number;
  roof: boolean;
}
type Mode = "soar" | "stand" | "fly";
interface Bird {
  kind: number;
  look: number;
  size: number;
  x: number;
  y: number;
  h: number;
  turn: number;
  pitch: number;
  bank: number;
  mode: Mode;
  /** 0 with wings folded to 1 in flight; place in the wing beat, and how hard it beats. */
  air: number;
  beat: number;
  power: number;
  rest: number;
  /** On its feet: what it is doing and for how long, and where it belongs. */
  act: "look" | "walk" | "peck" | "call";
  left: number;
  look0: number;
  face: number;
  nod: number;
  lean: number;
  step: number;
  seat: Seat;
  /** On the wing: a line through the air to the next seat, or the circle it sails round. */
  way: THREE.CatmullRomCurve3 | null;
  long: number;
  along: number;
  pace: number;
  circle: number;
  scare: number;
  hidden: boolean;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Gulls wheeling over the harbour and roofs, or standing on a ridge; pigeons and, once they had come, sparrows feeding in the street, which fly up to the
 * roofs when somebody comes near and drop down again later. The gulls are those Aldrich and Nutt saw on this coast in 1937 to 1939.
 */
export class Birds {
  readonly mesh: THREE.Mesh;
  private birds: Bird[] = [];
  private r = rng("birds");
  private spot: THREE.InstancedBufferAttribute;
  private turn: THREE.InstancedBufferAttribute;
  private wing: THREE.InstancedBufferAttribute;
  private head: THREE.InstancedBufferAttribute;
  private cry: Sound = { kind: "gulls", at: new V3(), level: 0 };
  private eye = new V3();
  private ahead = 0;
  private start = true;
  private haven: Record<number, { eave: Eave; at: number }> = {};
  constructor(
    private ctx: Ctx,
    private cover: Cover,
  ) {
    const { r } = this,
      { geometry: g, shape, paint } = plumage(),
      looks = [0, 0, 0, 1, 2, 0, 0, 3, 3, 4, 3, 5, 6, 5, 6, 6],
      n = looks.length,
      list = () =>
        new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(
          THREE.DynamicDrawUsage,
        ) as THREE.InstancedBufferAttribute;
    looks.forEach((look, i) => {
      const { kind, size } = LOOKS[look];
      this.birds.push({
        kind,
        look,
        size: size * (0.96 + 0.08 * r()),
        x: 1e5,
        y: 1e5,
        h: 0,
        turn: r() * 6.28,
        pitch: 0,
        bank: 0,
        mode: kind === GULL && i < 5 ? "soar" : "stand",
        air: 0,
        beat: r() * 6.28,
        power: 0,
        rest: r() * 4,
        act: "look",
        left: r() * 2,
        look0: 0,
        face: 0,
        nod: 0,
        lean: 0,
        step: 0,
        seat: { x: 1e5, y: 1e5, h: 0, turn: 0, roof: false },
        way: null,
        long: 0,
        along: 0,
        pace: 0,
        circle: 11 + 15 * r(),
        scare: 0,
        hidden: false,
      });
    });
    g.setAttribute("aSpot", (this.spot = list()));
    g.setAttribute("aTurn", (this.turn = list()));
    g.setAttribute("aWing", (this.wing = list()));
    g.setAttribute("aHead", (this.head = list()));
    g.instanceCount = n;
    const rig = {
      uShape: { value: shape },
      uJoint: { value: KINDS.map((k) => new THREE.Vector4(...k.shoulder, k.span)) },
      uHip: { value: KINDS.map((k) => new THREE.Vector4(...k.hip, k.rings[4][1], k.rings[4][2])) },
      uNeck: {
        value: KINDS.map((k) => new THREE.Vector4(k.rings[4][1], k.rings[4][2], k.rings[4][0], 0)),
      },
    };
    const m = new THREE.MeshStandardMaterial({
      map: paint,
      roughness: 0.75,
      side: THREE.DoubleSide,
    });
    m.onBeforeCompile = (s) => {
      share(s);
      Object.assign(s.uniforms, rig);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\n${RIG}\nflat varying float vUnder;`)
        .replace(
          "#include <uv_vertex>",
          `vMapUv = vec2( uv.x, ( uv.y + floor( aTurn.w + 0.5 ) ) / ${LOOKS.length}.0 );`,
        )
        .replace(
          "#include <beginnormal_vertex>",
          "vec3 objectNormal, at; bird( at, objectNormal ); { float part = texelFetch( uShape, ivec2( gl_VertexID, 0 ), 0 ).w; vUnder = part > 1.5 && part < 3.5 ? 0.5 : 0.0; }",
        )
        .replace("#include <begin_vertex>", "vec3 transformed = at;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nflat varying float vUnder;")
        .replace(
          "#include <map_fragment>",
          "diffuseColor *= texture2D( map, vMapUv + vec2( gl_FrontFacing ? 0.0 : vUnder, 0.0 ) );",
        );
    };
    const depth = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      side: THREE.DoubleSide,
    });
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, rig);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\n${RIG}`)
        .replace("#include <begin_vertex>", "vec3 transformed, along; bird( transformed, along );");
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.customDepthMaterial = depth;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.layers.enable(MOVING);
  }

  /** Roofs have come or gone: anything standing on one finds another. */
  reset() {
    for (const b of this.birds) if (b.seat.roof && b.mode !== "soar") b.x = 1e5;
  }

  tick(dt: number, now: boolean) {
    const { camera } = this.ctx.engine,
      { year, weather, winter } = get(),
      foul = weather === "rain",
      d = camera.getWorldDirection(new V3());
    this.eye.copy(camera.position);
    this.ahead = Math.atan2(-d.z, d.x);
    this.birds.forEach((b, i) => {
      b.hidden =
        b.kind === SPARROW
          ? year < SPARROWS || foul
          : foul && (b.kind === PIGEON ? i % 2 === 0 : b.mode === "soar" && i > 1);
      if (!b.hidden) {
        if (b.mode === "soar") this.sail(b, dt, i);
        else if (b.mode === "fly") this.fly(b, dt);
        else this.stand(b, dt, now || this.start, winter);
      }
    });
    this.start = false;
    this.write();
    this.sing();
  }

  private write() {
    this.birds.forEach((b, i) => {
      const s = Math.sin(b.beat),
        up = Math.cos(b.beat),
        k = b.power,
        small = b.kind !== GULL;
      // Down with the arm and hand stretched; up with the hand bent and drawn in.
      const arm = (small ? 0.1 : 0.09) + k * (small ? 0.75 : 0.5) * s,
        hand = -0.1 * (1 - k) + k * (small ? 0.55 : 0.5) * Math.sin(b.beat - 0.9),
        sweep = k * 0.35 * Math.max(0, up) + (1 - k) * (small ? 0.35 : 0.06);
      this.spot.setXYZW(i, b.x, b.h, -b.y, b.hidden ? 0 : b.size);
      this.turn.setXYZW(i, b.turn, b.pitch, b.bank, b.look);
      this.wing.setXYZW(i, b.air, arm, hand, sweep);
      this.head.setXYZW(i, b.face, b.nod, b.lean, b.step);
    });
    this.spot.needsUpdate =
      this.turn.needsUpdate =
      this.wing.needsUpdate =
      this.head.needsUpdate =
        true;
  }

  private sing() {
    const near = this.birds
        .filter((b) => b.kind === GULL && !b.hidden)
        .sort(
          (a, b) =>
            Math.hypot(a.x - this.eye.x, a.y + this.eye.z) -
            Math.hypot(b.x - this.eye.x, b.y + this.eye.z),
        )[0],
      { sounds } = this.ctx;
    if (!near) {
      sounds.delete(this.cry);
      return;
    }
    this.cry.at.set(near.x, near.h, -near.y);
    this.cry.level = near.act === "call" ? 0.8 : 0.45;
    sounds.add(this.cry);
  }

  /** Sail in wide circles, beating the wings now and then, and lean into the turn. */
  private sail(b: Bird, dt: number, i: number) {
    const { r } = this,
      ex = this.eye.x,
      ey = -this.eye.z,
      t = wind.t,
      high = 20 + 5 * i + 5 * Math.sin(t * 0.05 + i * 2);
    // Some keep to the harbour, the others go over the roofs near the viewer.
    const over = i % 2 === 0,
      cx = over
        ? ex + 30 * Math.cos(t * 0.023 + i * 2) + 22 * Math.cos(this.ahead)
        : Math.min(255, Math.max(150, ex + 70)) + 18 * Math.sin(t * 0.03 + i),
      cy = over
        ? ey + 30 * Math.sin(t * 0.019 + i * 3) + 22 * Math.sin(this.ahead)
        : ey * 0.6 - 20 + 24 * Math.cos(t * 0.027 + i);
    if (Math.hypot(b.x - cx, b.y - cy) > 160) {
      const a = r() * 6.28;
      b.x = cx + Math.cos(a) * 26;
      b.y = cy + Math.sin(a) * 26;
      b.h = this.ctx.ground(b.x, b.y) + high;
      b.turn = a + 1.7;
      b.air = 1;
    }
    const v = 9.5,
      dx = cx - b.x,
      dy = cy - b.y,
      far = Math.hypot(dx, dy),
      out = Math.max(0, (far - b.circle * 1.5) / 25),
      way = i % 3 ? 1 : -1,
      want =
        way * (v / b.circle) * (1 + 0.35 * Math.sin(t * 0.31 + i * 5)) * (1 - Math.min(1, out)) +
        Math.min(1, out) * 1.1 * wrap(Math.atan2(dy, dx) - b.turn),
      rate = Math.max(-0.95, Math.min(0.95, want));
    b.turn = wrap(b.turn + rate * dt);
    b.bank += (Math.atan((v * rate) / 9.8) * -1 - b.bank) * Math.min(1, dt * 2.5);
    b.x += (Math.cos(b.turn) * v + wind.x * 0.55) * dt;
    b.y += (Math.sin(b.turn) * v + wind.y * 0.55) * dt;
    const climb = Math.max(
      -1.6,
      Math.min(1.6, (Math.max(this.ctx.ground(b.x, b.y), 2) + high - b.h) * 0.25),
    );
    b.h += climb * dt;
    b.pitch += (climb * 0.09 - b.pitch) * Math.min(1, dt * 2);
    b.rest -= dt;
    if (b.rest < -(1.6 + (i % 3))) b.rest = 2.5 + 5 * r();
    b.power += ((b.rest < 0 || climb > 0.7 ? 0.85 : 0) - b.power) * Math.min(1, dt * 4);
    b.beat += dt * 2 * Math.PI * 2.7;
    b.air = Math.min(1, b.air + dt * 4);
    b.face = 0.25 * Math.sin(t * 0.7 + i * 3);
    b.nod = -0.12;
    b.lean = b.step = 0;
    if (r() < dt * 0.012) {
      const seat = this.ridge(12, 60);
      if (seat) this.go(b, seat);
    }
  }

  private stand(b: Bird, dt: number, now: boolean, winter: boolean) {
    const { r } = this,
      ex = this.eye.x,
      ey = -this.eye.z,
      far = Math.hypot(b.x - ex, b.y - ey),
      out = b.seat.roof ? 75 : 40;
    // Left behind: turn up again near the viewer, out of sight if the picture is moving.
    if (far > out) {
      const seat = this.find(b, winter);
      if (!seat) {
        b.hidden = true;
        return;
      }
      if (now || far > 120 || !this.seen(seat)) {
        Object.assign(b, {
          x: seat.x,
          y: seat.y,
          h: seat.h,
          turn: seat.turn,
          seat,
          air: 0,
          power: 0,
          pitch: 0,
          bank: 0,
          act: "look",
          left: r() * 2,
          way: null,
        });
      } else if (far > out * 1.5) {
        b.hidden = true;
        return;
      }
    }
    if (this.alarm(b, far, dt)) return;
    b.air = Math.max(0, b.air - dt * 5);
    b.power = 0;
    b.bank *= 1 - Math.min(1, dt * 8);
    b.pitch *= 1 - Math.min(1, dt * 6);
    b.left -= dt;
    if (b.left < 0) {
      const a = r(),
        street = !b.seat.roof;
      b.act =
        b.kind === GULL
          ? a < 0.12
            ? "call"
            : a < 0.2
              ? "walk"
              : "look"
          : !street
            ? "look"
            : a < 0.42
              ? "peck"
              : a < 0.82
                ? "walk"
                : "look";
      b.left = { look: 1 + 2.5 * r(), walk: 0.7 + 1.8 * r(), peck: 1 + 2 * r(), call: 2.2 }[b.act];
      b.look0 = (r() - 0.5) * 1.7;
      if (b.act === "walk" && street) {
        const home = Math.hypot(b.x - b.seat.x, b.y - b.seat.y);
        b.seat.turn =
          home > 1.6 ? Math.atan2(b.seat.y - b.y, b.seat.x - b.x) : b.turn + (r() - 0.5) * 2.2;
      }
      // Pigeons and sparrows on a roof come down again when the street is quiet.
      if (!street && b.kind !== GULL && far > 7 && a > 0.72) {
        const seat = this.street(b.kind, winter);
        if (seat) {
          this.go(b, seat);
          return;
        }
      }
      if (b.kind === GULL && a > 0.985) {
        b.mode = "soar";
        b.rest = -1;
        b.power = 1;
        b.air = 0.4;
        return;
      }
    }
    const ease = Math.min(1, dt * 9);
    b.beat += dt * 9;
    b.face += ((b.act === "look" ? b.look0 : 0) - b.face) * ease;
    b.nod += ((b.act === "call" ? 0.7 + 0.12 * Math.sin(b.beat * 2.2) : 0) - b.nod) * ease;
    const down =
      b.act === "peck" && Math.sin(b.beat * (b.kind === SPARROW ? 1.5 : 0.9) + b.size * 90) > -0.1;
    b.lean +=
      ((down
        ? b.kind === GULL
          ? 0.9
          : b.kind === PIGEON
            ? 1.1
            : 0.95
        : b.act === "call"
          ? -0.1
          : 0) -
        b.lean) *
      Math.min(1, dt * 16);
    if (b.act === "peck") b.nod = -0.35 * b.lean;
    b.step *= 1 - ease;
    if (b.seat.roof) b.turn = wrap(b.turn + wrap(b.seat.turn - b.turn) * Math.min(1, dt * 2.5));
    if (b.act === "walk" && !b.seat.roof) {
      b.turn = wrap(b.turn + wrap(b.seat.turn - b.turn) * Math.min(1, dt * 6));
      const v = b.kind === SPARROW ? 0.5 : 0.36,
        x = b.x + Math.cos(b.turn) * v * dt,
        y = b.y + Math.sin(b.turn) * v * dt;
      if (this.open(x, y, winter)) {
        b.x = x;
        b.y = y;
      } else b.left = 0;
      // Pigeons walk with a jerk of the head; sparrows hop.
      if (b.kind === SPARROW)
        b.h = this.ctx.floor(b.x, b.y) + 0.022 * Math.abs(Math.sin(b.beat * 1.5));
      else {
        b.step = 0.5 * Math.sin(b.beat * 1.35);
        b.nod = 0.22 * Math.sin(b.beat * 2.7);
      }
    }
    if (!b.seat.roof && !(b.act === "walk" && b.kind === SPARROW)) b.h = this.ctx.floor(b.x, b.y);
  }

  /** Fly up if the viewer, a horse or a cart comes too near; the rest of the flock goes with it. */
  private alarm(b: Bird, far: number, dt: number) {
    if (b.scare > 0) {
      if ((b.scare -= dt) <= 0) {
        this.flee(b);
        return true;
      }
      return false;
    }
    const near = b.kind === SPARROW ? 4.6 : b.kind === PIGEON ? 3.4 : 7;
    let danger = far < near && Math.abs(this.eye.y - b.h) < 6;
    if (!danger && !b.seat.roof)
      for (const m of this.ctx.movers.near(b.x, b.y, 1.9))
        if (
          m.kind !== "viewer" &&
          Math.hypot(m.vx, m.vy) > 0.3 &&
          (m.kind !== "person" || Math.hypot(m.x - b.x, m.y - b.y) < 1.2)
        )
          danger = true;
    if (!danger) return false;
    for (const o of this.birds)
      if (
        o !== b &&
        o.kind === b.kind &&
        o.mode === "stand" &&
        !o.hidden &&
        o.kind !== GULL &&
        Math.hypot(o.x - b.x, o.y - b.y) < 5
      ) {
        o.scare = 0.05 + this.r() * 0.3;
        o.act = "look";
        o.left = 1;
      }
    return this.flee(b);
  }
  private flee(b: Bird) {
    if (b.kind === GULL) {
      b.mode = "soar";
      b.air = 0.4;
      b.power = 1;
      b.rest = -2;
      return true;
    }
    const seat = this.perch(b.kind) ?? this.street(b.kind, get().winter, 14);
    b.scare = 0;
    b.left = 0;
    if (!seat) return false;
    this.go(b, seat);
    return true;
  }

  private find(b: Bird, winter: boolean) {
    if (b.kind === GULL) return this.ridge(14, 55);
    if (get().weather === "rain") return this.perch(b.kind);
    // Keep the flock together.
    const mate = this.birds.find(
      (o) =>
        o !== b &&
        o.kind === b.kind &&
        !o.hidden &&
        o.mode === "stand" &&
        !o.seat.roof &&
        Math.hypot(o.x - this.eye.x, o.y + this.eye.z) < 30,
    );
    if (mate)
      for (let i = 0; i < 12; i++) {
        const x = mate.x + (this.r() - 0.5) * 3,
          y = mate.y + (this.r() - 0.5) * 3;
        if (this.free(x, y, winter) && !this.birds.some((o) => Math.hypot(o.x - x, o.y - y) < 0.3))
          return { x, y, h: this.ctx.floor(x, y), turn: this.r() * 6.28, roof: false };
      }
    return this.street(b.kind, winter);
  }
  /** Open street at its side; in winter further in, clear of the banks of snow. */
  private open(x: number, y: number, winter: boolean) {
    const [z, d] = this.ctx.street(x, y);
    return (
      z > 0 && d > (winter ? 4 : 0.4) && d < (winter ? 6.5 : 4) && !this.ctx.taken(x, y, get().year)
    );
  }
  private free(x: number, y: number, winter: boolean) {
    return this.open(x, y, winter) && !this.ctx.movers.near(x, y, 1.6).length;
  }

  /** A place to feed at the side of a street in front of the viewer. */
  private street(kind: number, winter: boolean, least = 6.5): Seat | null {
    for (let i = 0; i < 40; i++) {
      const a = this.ahead + (this.r() - 0.5) * (i < 24 ? 1.1 : 5),
        d = least + this.r() * (kind === SPARROW ? 6 : 9),
        x = this.eye.x + Math.cos(a) * d,
        y = -this.eye.z + Math.sin(a) * d;
      if (this.free(x, y, winter))
        return { x, y, h: this.ctx.floor(x, y), turn: this.r() * 6.28, roof: false };
    }
    return null;
  }
  /** The top of a gable roof, facing the wind. */
  private ridge(least: number, most: number): Seat | null {
    const ex = this.eye.x,
      ey = -this.eye.z,
      list = this.ctx.built().filter((v) => {
        const [x, y] = v.b.parts[0].poly[0],
          d = Math.hypot(x - ex, y - ey);
        return d > least && d < most && Math.cos(Math.atan2(y - ey, x - ex) - this.ahead) > 0.2;
      });
    for (let i = 0; i < 8 && list.length; i++) {
      const v = list[Math.floor(this.r() * list.length)],
        q = v.planes[0],
        cx = q.poly.reduce((s, p) => s + p[0], 0) / q.poly.length,
        cy = q.poly.reduce((s, p) => s + p[1], 0) / q.poly.length,
        [ux, uy] = q.planes[0].into,
        t = (this.r() - 0.5) * 3;
      if (q.planes.length !== 2) continue;
      let best = -1e9,
        x = 0,
        y = 0;
      for (let s = -5; s <= 5; s += 0.1) {
        const px = cx + ux * s - uy * t,
          py = cy + uy * s + ux * t,
          h = roofHeight(q.planes, px, py);
        if (h > best) {
          best = h;
          x = px;
          y = py;
        }
      }
      if (
        !this.ctx.taken(x, y, get().year) ||
        this.birds.some((o) => Math.hypot(o.x - x, o.y - y) < 1.5)
      )
        continue;
      return {
        x,
        y,
        h: best + 0.06,
        turn: Math.atan2(-wind.y, -wind.x) + (this.r() - 0.5) * 0.8,
        roof: true,
      };
    }
    return null;
  }
  /** A place at the edge of a roof, out of reach. A flock that flies up together settles on one roof. */
  private perch(kind: number): Seat | null {
    const ex = this.eye.x,
      ey = -this.eye.z,
      had = this.haven[kind],
      back = kind === SPARROW ? 0.1 : 0.22,
      { r } = this;
    const open = (e: Eave) => {
      const x = (e.a[0] + e.b[0]) / 2,
        y = (e.a[1] + e.b[1]) / 2,
        d = Math.hypot(x - ex, y - ey);
      return (
        d > 6 && d < 34 && e.part !== "out" && this.cover.top(x + e.n[0], y + e.n[1]) < e.h - 1.5
      );
    };
    const list =
        had && wind.t - had.at < 3
          ? [had.eave]
          : this.ctx.built().flatMap((v) => eaves(v).filter(open)),
      seats: Seat[] = [];
    for (let i = 0; i < 12 && list.length && !seats.length; i++) {
      const e = list[Math.floor(r() * list.length)],
        t = 0.1 + 0.8 * r(),
        at = (d: number): [number, number] => [
          e.a[0] + (e.b[0] - e.a[0]) * t - e.n[0] * d,
          e.a[1] + (e.b[1] - e.a[1]) * t - e.n[1] * d,
        ],
        [x, y] = at(back),
        rise = this.cover.top(...at(back + 0.25)) - e.h;
      // Not under a higher roof, and not on top of another bird.
      if (
        rise < 0.7 &&
        !this.birds.some(
          (o) => Math.hypot(o.seat.x - x, o.seat.y - y) < (kind === SPARROW ? 0.18 : 0.35),
        )
      ) {
        this.haven[kind] = { eave: e, at: had && had.eave === e ? had.at : wind.t };
        seats.push({
          x,
          y,
          h: e.h + Math.max(0, rise) * (back / (back + 0.25)),
          turn: Math.atan2(e.n[1], e.n[0]) + (r() - 0.5) * 0.7,
          roof: true,
        });
      }
    }
    return seats[0] ?? this.ridge(8, 40);
  }
  private seen(s: Seat) {
    return Math.cos(Math.atan2(s.y + this.eye.z, s.x - this.eye.x) - this.ahead) > 0.35;
  }

  /** Lay a line through the air to a seat, clear of the roofs between, and set off. */
  private go(b: Bird, seat: Seat) {
    const dx = seat.x - b.x,
      dy = seat.y - b.y,
      L = Math.hypot(dx, dy) || 1,
      n = Math.max(4, Math.ceil(L / 3)),
      bow = (this.r() - 0.5) * 0.35 * L,
      over = b.kind === GULL ? 2.2 : 1.1,
      pts: THREE.Vector3[] = [new V3(b.x, b.h, -b.y)];
    for (let i = 1; i < n; i++) {
      const t = i / n,
        s = Math.sin(Math.PI * t),
        x = b.x + dx * t - (dy / L) * bow * s,
        y = b.y + dy * t + (dx / L) * bow * s;
      pts.push(
        new V3(
          x,
          Math.max(
            b.h + (seat.h - b.h) * t + (b.kind === GULL ? 0.5 : 1.4) * s,
            this.cover.top(x, y) + over * Math.min(1, 3 * Math.min(t, 1 - t) + 0.35),
          ),
          -y,
        ),
      );
    }
    pts.push(new V3(seat.x, seat.h, -seat.y));
    b.way = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    b.way.arcLengthDivisions = 60;
    b.long = b.way.getLength();
    b.along = 0;
    b.pace = b.mode === "soar" ? 9 : 2.2;
    b.seat = seat;
    b.mode = "fly";
    b.act = "look";
    b.left = 1;
    b.face = b.lean = b.step = 0;
  }

  private fly(b: Bird, dt: number) {
    const top = b.kind === GULL ? 9.5 : b.kind === PIGEON ? 11.5 : 9,
      left = b.long - b.along,
      way = b.way!;
    b.pace += Math.max(-14 * dt, Math.min(9 * dt, Math.min(top, 1.5 + 1.9 * left) - b.pace));
    b.along += b.pace * dt;
    if (b.along >= b.long) {
      Object.assign(b, {
        x: b.seat.x,
        y: b.seat.y,
        h: b.seat.h,
        mode: "stand",
        way: null,
        air: 0.5,
        act: "look",
        left: 1 + 2 * this.r(),
        nod: 0,
      });
      return;
    }
    const u = b.along / b.long,
      p = way.getPointAt(u),
      d = way.getTangentAt(u),
      start = Math.min(1, b.along / 1.2),
      end = Math.min(1, left / 1.4),
      turn = Math.atan2(-d.z, d.x),
      rate = wrap(turn - b.turn) / Math.max(dt, 1e-3);
    // Sparrows fly in bounds: a burst of beats, then a dip with closed wings.
    const dip = b.kind === SPARROW && start === 1 && end === 1 ? Math.sin(b.along * 1.7) : 0,
      stood = KINDS[b.kind].hip[1];
    b.x = p.x;
    b.y = -p.z;
    b.h = p.y + stood * Math.min(1, b.air) * Math.min(start, end) + 0.18 * dip;
    b.turn = wrap(b.turn + wrap(turn - b.turn) * Math.min(1, dt * 12));
    b.bank +=
      (Math.max(-0.9, Math.min(0.9, -Math.atan((b.pace * rate) / 9.8))) - b.bank) *
      Math.min(1, dt * 5);
    b.pitch +=
      (Math.asin(d.y) * 0.55 + (1 - start) * 0.5 + (1 - end) * 0.75 - b.pitch) *
      Math.min(1, dt * 9);
    b.nod = -b.pitch * 0.6;
    b.air = Math.min(1, b.air + dt * 7) * (dip < -0.35 ? 0.75 : 1);
    const work = dip < -0.35 ? 0 : d.y < -0.25 && end === 1 && b.kind !== SPARROW ? 0.15 : 1;
    b.power += (work - b.power) * Math.min(1, dt * 12);
    b.beat +=
      dt * 2 * Math.PI * (b.kind === GULL ? 3 : b.kind === PIGEON ? (start < 1 ? 9 : 6.2) : 13);
  }

  /** The bird a ray passes closest to, if close enough. */
  pick(o: THREE.Vector3, d: THREE.Vector3, far: number): About | null {
    let best = far,
      hit: Bird | null = null;
    const p = new V3();
    for (const b of this.birds) {
      if (b.hidden) continue;
      const s = b.kind === GULL ? 0.42 : b.kind === PIGEON ? 0.2 : 0.12;
      p.set(b.x, b.h + s * 0.4, -b.y).sub(o);
      const t = p.dot(d);
      if (t > 0 && t < best && p.addScaledVector(d, -t).length() < Math.max(s, t * 0.012)) {
        best = t;
        hit = b;
      }
    }
    if (!hit) return null;
    const cites = [
      { id: "aldrich-nutt-1939", page: hit.kind === SPARROW ? 36 : hit.look === 2 ? 22 : 23 },
    ];
    if (hit.kind === GULL)
      return {
        title:
          hit.look === 2
            ? "Great black-backed gull"
            : hit.look === 1
              ? "Young herring gull"
              : "Herring gull",
        text:
          hit.look === 2
            ? "Called saddleback in Newfoundland. Naturalists who came here in July and September of 1937 to 1939 saw only a few among the other gulls."
            : "Called sea gull in Newfoundland. Naturalists who came here in July and September of 1937 to 1939 found it common along this coast, with a few always about Brigus harbour. That it wheeled over these roofs in other years is likely, not recorded.",
        cites,
        basis: "likely",
        distance: best,
      };
    if (hit.kind === SPARROW)
      return {
        title: "House sparrow",
        text: "Naturalists who came here in July and September of 1937 to 1939 found these common on the docks at St. John’s. They are not native: people brought them to America from Europe. When they reached this street is not known; about 1885 is a guess.",
        cites,
        basis: "likely",
        distance: best,
      };
    return {
      title: "Pigeon",
      text: "Street pigeons are shown because most port towns had them. No record of them in this street has been found.",
      basis: "guess",
      distance: best,
    };
  }
}
