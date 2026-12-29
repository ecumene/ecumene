import * as THREE from "three";

/** A place to stand and look from. x east, y north; `eye` above the ground or `z` absolute; compass bearing, pitch and vertical field of view in degrees. */
export interface View {
  x: number;
  y: number;
  eye?: number;
  z?: number;
  bearing: number;
  pitch?: number;
  fov?: number;
  roll?: number;
}

export interface Solid {
  ground: (x: number, y: number) => number;
  /** Push a point of radius r out of walls. Returns the corrected point. */
  clear: (x: number, y: number, r: number) => [number, number];
  bounds: [number, number, number, number];
}

/** Something to go round: its middle (z above the sea), how far its farthest corner is from there, and half its height. */
export interface Hub {
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
}

const EYE = 1.62,
  RAD = Math.PI / 180,
  FOV = 64;
/** Going round a building: the lens, the least height over the ground, and how far down and up one can look at it. */
const ROUND = { fov: 42, over: 1.3, low: 2, high: -80, from: -23 };
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const turn = (a: number, b: number) => ((((b - a + 180) % 360) + 360) % 360) - 180;
const between = (lo: number, v: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Walking in the street, hovering round a building and looking down from the air, with one camera. */
export class Viewer {
  x = 0;
  y = 0;
  bearing = 0;
  pitch = 0;
  mode: "walk" | "orbit" | "air" = "walk";
  /** The building gone round. What is shown glides after it, so it may change at any time. */
  hub: Hub | null = null;
  /** Where the visitor wants to look at it from; `zoom` is 1 when it just fits in the free part of the window. */
  private aim = { bearing: 0, pitch: ROUND.from, zoom: 1 };
  private orb = { x: 0, y: 0, z: 0, bearing: 0, pitch: 0, far: 40 };
  /** On the way there: how the camera stood, first from the middle of the building and then by itself. */
  private coming: {
    orb: Viewer["orb"];
    from: Required<Pose>;
    t: number;
    s: number;
    high: number;
  } | null = null;
  /** Width and height of the part of the window that no panel covers. */
  room: () => [number, number] = () => [this.el.clientWidth, this.el.clientHeight];
  /** Air mode: the point looked at, distance to it. */
  private far = 160;
  private z = 0;
  private fov = FOV;
  private roll = 0;
  private vx = 0;
  private vy = 0;
  private keys = new Set<string>();
  private stride = 0;
  private lift = 0;
  private pointers = new Map<
    number,
    { x: number; y: number; x0: number; y0: number; t: number; moved: boolean; button: number }
  >();
  private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  private goal: { x: number; y: number } | null = null;
  private flight: {
    from: Required<Pose>;
    to: Required<Pose>;
    t: number;
    s: number;
    high: number;
    done: () => void;
  } | null = null;
  private pinch = 0;
  frozen = false;
  onClick: (x: number, y: number) => void = () => {};
  onHover: (x: number, y: number) => void = () => {};
  onStep: (fast: boolean) => void = () => {};
  onMove: () => void = () => {};
  private off: (() => void)[] = [];

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    readonly el: HTMLElement,
    readonly solid: Solid,
    readonly calm: boolean,
  ) {
    const on = <K extends keyof HTMLElementEventMap>(
      t: EventTarget,
      k: K,
      f: (e: HTMLElementEventMap[K]) => void,
      o?: AddEventListenerOptions,
    ) => {
      t.addEventListener(k, f as EventListener, o);
      this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(el, "pointerdown", (e) => this.down(e));
    on(el, "pointermove", (e) => this.move(e));
    on(el, "pointerup", (e) => this.up(e));
    on(el, "pointercancel", (e) => this.up(e));
    // Two fingers on a trackpad come as a wheel with the control key, in much smaller steps.
    on(
      el,
      "wheel",
      (e) => {
        e.preventDefault();
        const d = e.deltaY * (e.deltaMode ? 16 : e.ctrlKey ? 6 : 1);
        if (this.mode === "walk") this.fov = between(18, this.fov + d * 0.03, 80);
        else this.nearer(Math.exp(d * 0.0012));
      },
      { passive: false },
    );
    on(el, "contextmenu", (e) => e.preventDefault());
    on(window, "keydown", (e) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as HTMLElement).closest?.(
          "input, textarea, [role=slider], [role=radio], [contenteditable]",
        )
      )
        return;
      if (WALK.has(e.code)) {
        this.keys.add(e.code);
        this.goal = null;
        if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
      }
    });
    on(window, "keyup", (e) => this.keys.delete(e.code));
    on(window, "blur", () => this.keys.clear());
  }
  dispose() {
    this.off.forEach((f) => f());
  }

  /** Change the distance to what is looked at, from the air or going round it. */
  private nearer(k: number) {
    if (this.mode === "air") this.far = between(18, this.far * k, 420);
    else if (this.hub) {
      const fit = this.fit(this.hub);
      this.aim.zoom = between(
        (this.hub.r + 2.5) / fit,
        this.aim.zoom * k,
        Math.max(1, Math.min(420, fit * 3.2) / fit),
      );
    }
  }

  private down(e: PointerEvent) {
    this.el.setPointerCapture(e.pointerId);
    if (
      e.pointerType === "touch" &&
      this.mode === "walk" &&
      !this.stick &&
      e.clientX < this.el.clientWidth * 0.4 &&
      e.clientY > this.el.clientHeight * 0.45
    ) {
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
      this.goal = null;
    }
    this.pointers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      t: performance.now(),
      moved: false,
      button: e.button,
    });
  }
  private move(e: PointerEvent) {
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === "mouse") this.onHover(e.clientX, e.clientY);
      return;
    }
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > 6) p.moved = true;
    if (this.stick?.id === e.pointerId) {
      this.stick.dx = Math.max(-1, Math.min(1, (p.x - this.stick.x) / 60));
      this.stick.dy = Math.max(-1, Math.min(1, (p.y - this.stick.y) / 60));
      return;
    }
    if (this.frozen || !p.moved) return;
    const drag = [...this.pointers.values()].filter(
      (q) => q !== p && !(this.stick && this.pointers.get(this.stick.id) === q),
    );
    if (this.mode !== "walk" && drag.length) {
      const d = Math.hypot(p.x - drag[0].x, p.y - drag[0].y);
      if (this.pinch) this.nearer(this.pinch / d);
      this.pinch = d;
      if (this.mode === "air") this.bearing -= dx * 0.15;
      return;
    }
    // The near side of the building goes with the hand.
    if (this.mode === "orbit") {
      const k = 270 / this.el.clientHeight;
      this.aim.bearing += dx * k;
      this.aim.pitch = between(ROUND.high, this.aim.pitch - dy * k, ROUND.low);
      return;
    }
    if (this.mode === "walk") {
      const k = this.fov / this.el.clientHeight;
      this.bearing -= dx * k * 1.1;
      this.pitch = Math.max(-75, Math.min(75, this.pitch + dy * k * 1.1));
    } else if (p.button === 2 || e.shiftKey || e.ctrlKey) {
      this.bearing += dx * 0.25;
      this.pitch = Math.max(-88, Math.min(-12, this.pitch - dy * 0.2));
    } else {
      const k = (2 * this.far * Math.tan((this.fov * RAD) / 2)) / this.el.clientHeight,
        b = this.bearing * RAD,
        f = (dy * k) / Math.max(0.35, Math.sin(-this.pitch * RAD));
      this.x += -dx * k * Math.cos(b) + f * Math.sin(b);
      this.y += dx * k * Math.sin(b) + f * Math.cos(b);
      this.goal = null;
    }
    this.onMove();
  }
  private up(e: PointerEvent) {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    this.pinch = 0;
    if (this.stick?.id === e.pointerId) {
      const tap = p && !p.moved;
      this.stick = null;
      if (!tap) return;
    }
    if (p && !p.moved && performance.now() - p.t < 600 && e.type === "pointerup" && p.button === 0)
      this.onClick(e.clientX, e.clientY);
  }

  /** Still on the way to where `go` or `round` sent it. */
  get travelling() {
    return !!this.flight || !!this.coming;
  }
  /** Walk to a point on the ground, stopping at walls. */
  walkTo(x: number, y: number) {
    this.goal = { x, y };
  }

  view(): View {
    const c = this.camera;
    return {
      x: +c.position.x.toFixed(2),
      y: +(-c.position.z).toFixed(2),
      z: +c.position.y.toFixed(2),
      bearing: +(((this.bearing % 360) + 360) % 360).toFixed(1),
      pitch: +this.pitch.toFixed(1),
      fov: +this.fov.toFixed(1),
    };
  }

  private pose(): Required<Pose> {
    const c = this.camera;
    return {
      x: c.position.x,
      y: -c.position.z,
      z: c.position.y,
      bearing: this.bearing,
      pitch: this.pitch,
      fov: this.fov,
      roll: this.roll,
    };
  }

  /** Go to a view: in the street, or above it when mode is 'air'. */
  go(v: View, mode: "walk" | "air" = "walk", seconds = 1.6) {
    const z = v.z ?? this.solid.ground(v.x, v.y) + (v.eye ?? EYE),
      pitch = v.pitch ?? 0,
      to: Required<Pose> = {
        x: v.x,
        y: v.y,
        z,
        bearing: v.bearing,
        pitch,
        fov: v.fov ?? FOV,
        roll: v.roll ?? 0,
      };
    const from = this.pose(),
      gap = Math.hypot(to.x - from.x, to.y - from.y);
    this.goal = null;
    this.vx = this.vy = 0;
    this.coming = null;
    const land = () => {
      this.mode = mode;
      this.hub = null;
      Object.assign(this, { bearing: to.bearing, pitch: to.pitch, roll: to.roll });
      this.fov = to.fov;
      if (mode === "walk") {
        this.x = to.x;
        this.y = to.y;
        this.z = this.solid.ground(to.x, to.y);
        this.lift = z - this.z - EYE;
      } else {
        const s = Math.sin(-to.pitch * RAD),
          g = this.solid.ground(to.x, to.y);
        this.far = Math.max(18, (to.z - g) / Math.max(0.2, s));
        const f = this.far * Math.cos(-to.pitch * RAD),
          b = to.bearing * RAD;
        this.x = to.x + Math.sin(b) * f;
        this.y = to.y + Math.cos(b) * f;
        this.z = this.solid.ground(this.x, this.y);
      }
    };
    if (this.calm || seconds <= 0) {
      land();
      this.apply(to);
      return Promise.resolve();
    }
    return new Promise<void>((done) => {
      this.flight?.done();
      this.flight = {
        from,
        to,
        t: 0,
        s: Math.min(3.4, seconds + gap / 160),
        high:
          gap > 40 && mode === "walk" && from.z - this.solid.ground(from.x, from.y) < 30
            ? Math.min(45, gap * 0.22)
            : 0,
        done: () => {
          land();
          done();
        },
      };
    });
  }

  /** Fly to a building and hover round it, looking from this side of it. */
  round(hub: Hub, bearing: number, jump = false) {
    const from = this.pose(),
      dx = hub.x - from.x,
      dy = hub.y - from.y,
      d = Math.max(2, Math.hypot(dx, dy, hub.z - from.z)),
      side = Math.hypot(dx, dy) < 1 ? this.bearing : Math.atan2(dx, dy) / RAD;
    this.flight?.done();
    this.flight = null;
    this.goal = null;
    this.vx = this.vy = 0;
    this.keys.clear();
    this.hub = hub;
    this.mode = "orbit";
    this.aim = { bearing: side + turn(side, bearing), pitch: ROUND.from, zoom: 1 };
    this.orb = {
      x: hub.x,
      y: hub.y,
      z: hub.z,
      bearing: side,
      pitch: Math.asin(between(-1, (hub.z - from.z) / d, 1)) / RAD,
      far: d,
    };
    // From another street it goes over the roofs.
    this.coming = {
      orb: { ...this.orb },
      from,
      t: jump || this.calm ? 1 : 0,
      s: Math.min(2.8, 1.25 + d / 150),
      high: d > 60 ? Math.min(45, (d - 60) * 0.3) : 0,
    };
  }

  /** How far off a building just fits in the free part of the window. */
  private fit({ r, h }: Hub) {
    const [w, t] = this.room(),
      f = this.el.clientHeight / 2 / Math.tan((ROUND.fov * RAD) / 2),
      e = -ROUND.from * RAD;
    return (
      Math.max(
        (2 * r * f) / (0.74 * Math.max(200, w)),
        (2 * (h * Math.cos(e) + r * Math.sin(e)) * f) / (0.7 * Math.max(160, t)),
      ) +
      r / 2
    );
  }

  private hover(dt: number, hub: Hub, spin: number, rise: number, near: number) {
    const { aim, orb, coming: c } = this;
    let k = 1;
    aim.bearing -= spin * dt * 62;
    aim.pitch = between(ROUND.high, aim.pitch - rise * dt * 38, ROUND.low);
    if (near) this.nearer(Math.exp(-near * dt * 1.1));
    const far = between(hub.r + 2.5, this.fit(hub) * aim.zoom, 420),
      to = { x: hub.x, y: hub.y, z: hub.z, bearing: aim.bearing, pitch: aim.pitch, far };
    if (c) {
      c.t = Math.min(1, c.t + dt / c.s);
      k = ease(c.t);
      for (const q of ["bearing", "pitch"] as const) orb[q] = c.orb[q] + (to[q] - c.orb[q]) * k;
      orb.x = hub.x;
      orb.y = hub.y;
      orb.z = hub.z;
      orb.far = c.orb.far * (far / c.orb.far) ** k;
    } else {
      const a = this.calm ? 1 : 1 - Math.exp(-dt * 10);
      for (const q of ["x", "y", "z", "bearing", "pitch", "far"] as const)
        orb[q] += (to[q] - orb[q]) * a;
    }
    const b = orb.bearing * RAD,
      flat = orb.far * Math.cos(orb.pitch * RAD),
      x = orb.x - Math.sin(b) * flat,
      y = orb.y - Math.cos(b) * flat;
    // On a slope the ground can be higher than the camera would be: keep over it, and look at the building from there.
    const z = Math.max(
        orb.z - orb.far * Math.sin(orb.pitch * RAD) + (c ? Math.sin(Math.PI * k) * c.high : 0),
        this.solid.ground(x, y) + ROUND.over,
      ),
      look = {
        x,
        y,
        z,
        bearing: orb.bearing,
        pitch: Math.atan2(orb.z - z, Math.max(0.01, flat)) / RAD,
        fov: ROUND.fov,
        roll: 0,
      };
    // The eye finds the building first, and then keeps it in the middle.
    if (c && c.t < 1) {
      const w = ease(Math.min(1, c.t / 0.62));
      look.bearing = c.from.bearing + turn(c.from.bearing, look.bearing) * w;
      look.pitch = c.from.pitch + (look.pitch - c.from.pitch) * w;
      look.fov = c.from.fov + (ROUND.fov - c.from.fov) * k;
      look.roll = c.from.roll * (1 - w);
    } else this.coming = null;
    this.x = orb.x;
    this.y = orb.y;
    this.bearing = look.bearing;
    this.pitch = look.pitch;
    this.fov = look.fov;
    this.roll = 0;
    this.apply(look);
  }

  /** Rise above the street, or come back down to it. */
  toggle(mode: "walk" | "air") {
    if (mode === this.mode && !this.flight) return;
    if (mode === "air") {
      const b = this.bearing * RAD,
        d = 95;
      return this.go(
        {
          x: this.x - Math.sin(b) * d,
          y: this.y - Math.cos(b) * d,
          z: this.solid.ground(this.x, this.y) + 88,
          bearing: this.bearing,
          pitch: -42,
          fov: 50,
        },
        "air",
      );
    }
    const [x, y] = this.solid.clear(this.x, this.y, 0.6);
    return this.go({ x, y, bearing: this.bearing, pitch: 2 }, "walk");
  }

  private apply(p: Required<Pose>) {
    const c = this.camera;
    c.position.set(p.x, p.z, -p.y);
    c.rotation.set(p.pitch * RAD, -p.bearing * RAD, p.roll * RAD, "YXZ");
    if (Math.abs(c.fov - p.fov) > 0.01) {
      c.fov = p.fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  tick(dt: number) {
    const f = this.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.s);
      const k = ease(f.t),
        m = (a: number, b: number) => a + (b - a) * k,
        x = m(f.from.x, f.to.x),
        y = m(f.from.y, f.to.y);
      this.bearing = f.from.bearing + turn(f.from.bearing, f.to.bearing) * k;
      this.pitch = m(f.from.pitch, f.to.pitch);
      this.fov = m(f.from.fov, f.to.fov);
      this.roll = m(f.from.roll, f.to.roll);
      this.apply({
        x,
        y,
        z: Math.max(
          m(f.from.z, f.to.z) + Math.sin(Math.PI * k) * f.high,
          this.solid.ground(x, y) + 0.5,
        ),
        bearing: this.bearing,
        pitch: this.pitch,
        fov: this.fov,
        roll: this.roll,
      });
      this.onMove();
      if (f.t >= 1) {
        this.flight = null;
        f.done();
      }
      return;
    }
    if (this.frozen) return;
    const k = this.keys,
      on = (...c: string[]) => (c.some((v) => k.has(v)) ? 1 : 0),
      fast = on("ShiftLeft", "ShiftRight");
    let fwd = on("KeyW", "ArrowUp") - on("KeyS", "ArrowDown"),
      side = on("KeyD") - on("KeyA"),
      spin = on("ArrowRight", "KeyE") - on("ArrowLeft", "KeyQ");
    if (this.mode === "orbit" && this.hub)
      return this.hover(
        dt,
        this.hub,
        (side + spin) * (fast ? 2 : 1),
        on("ArrowUp") - on("ArrowDown"),
        on("KeyW") - on("KeyS"),
      );
    if (this.stick) {
      fwd = -this.stick.dy;
      side = this.stick.dx;
    }
    this.bearing += spin * dt * 75;
    const [x0, y0, x1, y1] = this.solid.bounds;
    if (this.mode === "air") {
      const v = this.far * 0.75 * dt,
        b = this.bearing * RAD;
      if (fwd || side) {
        this.x += (Math.sin(b) * fwd + Math.cos(b) * side) * v;
        this.y += (Math.cos(b) * fwd - Math.sin(b) * side) * v;
        this.onMove();
      }
      this.x = Math.max(x0, Math.min(x1, this.x));
      this.y = Math.max(y0, Math.min(y1, this.y));
      this.z += (this.solid.ground(this.x, this.y) - this.z) * Math.min(1, dt * 4);
      const p = -this.pitch * RAD,
        d = this.far * Math.cos(p);
      this.apply({
        x: this.x - Math.sin(this.bearing * RAD) * d,
        y: this.y - Math.cos(this.bearing * RAD) * d,
        z: this.z + this.far * Math.sin(p),
        bearing: this.bearing,
        pitch: this.pitch,
        fov: this.fov,
        roll: 0,
      });
      return;
    }
    const b = this.bearing * RAD,
      speed = fast ? 5.2 : 2.3;
    let wx = 0,
      wy = 0;
    if (fwd || side) {
      const n = Math.max(1, Math.hypot(fwd, side));
      wx = ((Math.sin(b) * fwd + Math.cos(b) * side) / n) * speed;
      wy = ((Math.cos(b) * fwd - Math.sin(b) * side) / n) * speed;
    } else if (this.goal) {
      const gx = this.goal.x - this.x,
        gy = this.goal.y - this.y,
        d = Math.hypot(gx, gy);
      if (d < 0.35) this.goal = null;
      else {
        const s = Math.min(speed * 1.7, d * 2.2 + 0.4);
        wx = (gx / d) * s;
        wy = (gy / d) * s;
      }
    }
    const a = Math.min(1, dt * 9);
    this.vx += (wx - this.vx) * a;
    this.vy += (wy - this.vy) * a;
    const v = Math.hypot(this.vx, this.vy);
    if (v > 0.02) {
      const nx = this.x + this.vx * dt,
        ny = this.y + this.vy * dt,
        [cx, cy] = this.solid.clear(nx, ny, 0.34),
        went = Math.hypot(cx - this.x, cy - this.y);
      if (this.goal && went < v * dt * 0.25) this.goal = null;
      this.x = Math.max(x0 + 1, Math.min(x1 - 1, cx));
      this.y = Math.max(y0 + 1, Math.min(y1 - 1, cy));
      const before = Math.floor(this.stride);
      this.stride += went / (fast ? 1.05 : 0.74);
      if (Math.floor(this.stride) !== before) this.onStep(!!fast);
      this.lift *= Math.max(0, 1 - dt * 3);
      this.roll *= Math.max(0, 1 - dt * 3);
      this.onMove();
    }
    const g = this.solid.ground(this.x, this.y),
      bob = this.calm ? 0 : Math.abs(Math.sin(this.stride * Math.PI)) * 0.028 * Math.min(1, v / 2);
    this.z += (g - this.z) * (Math.abs(g - this.z) > 3 ? 1 : Math.min(1, dt * 12));
    this.apply({
      x: this.x,
      y: this.y,
      z: this.z + EYE + this.lift + bob,
      bearing: this.bearing,
      pitch: this.pitch,
      fov: this.fov,
      roll: this.roll,
    });
  }
}
interface Pose {
  x: number;
  y: number;
  z: number;
  bearing: number;
  pitch: number;
  fov: number;
  roll: number;
}
const WALK = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyQ",
  "KeyE",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ShiftRight",
]);
