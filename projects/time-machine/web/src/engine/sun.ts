import * as THREE from "three";

/** Layers: everything is drawn from layer 0; shadow cameras only look at the layer they need. */
export const STATIC = 1;
export const MOVING = 2;

const LAT = 47.5615 * (Math.PI / 180);

/** Sun direction over St. John's for a day of the year and a solar hour. Returns a unit vector in scene axes (x east, y up, z south). */
export function sunAt(day: number, hour: number): THREE.Vector3 {
  const dec = -0.4093 * Math.cos((2 * Math.PI * (day + 10)) / 365),
    h = ((hour - 12) * Math.PI) / 12;
  const up = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(h);
  const east = -Math.cos(dec) * Math.sin(h);
  const north = Math.cos(LAT) * Math.sin(dec) - Math.sin(LAT) * Math.cos(dec) * Math.cos(h);
  return new THREE.Vector3(east, up, -north).normalize();
}

/** For each shadow map: how fine it is at most, and how far off a surface one then looks for its shadow, in metres. A coarser map is looked at from further off, or surfaces shade themselves in stripes. */
const FINE = [
  [4096, 0.12],
  [4096, 0.025],
  [2048, 0.03],
] as const;

/** One sun, three shadow maps. See globals.ts for how the shader combines them. */
export class Sun {
  readonly lights: THREE.DirectionalLight[] = [];
  readonly dir = new THREE.Vector3(0.4, 0.7, 0.4).normalize();
  private nearAt = new THREE.Vector3(1e9, 0, 0);
  private span: number;

  constructor(
    private scene: THREE.Scene,
    private centre: THREE.Vector3,
    radius: number,
    size: number,
  ) {
    this.span = 34;
    const make = (half: number, layer: number) => {
      const l = new THREE.DirectionalLight(0xffffff, 0),
        c = l.shadow.camera;
      l.castShadow = true;
      l.shadow.autoUpdate = false;
      l.shadow.bias = -0.0002;
      c.left = c.bottom = -half;
      c.right = c.top = half;
      c.near = 1;
      c.far = 700;
      c.layers.set(layer);
      scene.add(l, l.target);
      this.lights.push(l);
      return l;
    };
    make(radius, STATIC).shadow.radius = 1.4;
    make(this.span, STATIC).shadow.radius = 2.2;
    make(this.span, MOVING).shadow.radius = 1.6;
    this.size(size);
  }

  set(dir: THREE.Vector3, colour: THREE.Color, power: number) {
    this.dir.copy(dir);
    this.lights[0].color.copy(colour);
    this.lights[0].intensity = power;
    this.place(this.lights[0], this.centre);
    this.nearAt.set(1e9, 0, 0);
    this.refresh();
  }

  /** Change how fine the shadows are. */
  size(n: number) {
    this.lights.forEach(({ shadow }, i) => {
      const [most, off] = FINE[i],
        res = Math.min(most, n);
      shadow.mapSize.setScalar(res);
      shadow.normalBias = (off * most) / res;
      shadow.map?.dispose();
      shadow.map = null;
    });
    this.nearAt.set(1e9, 0, 0);
    this.refresh();
  }

  private home: THREE.Vector3 | null = null;
  /** Lay the wide shadow map over another part of the city, or over the town again. */
  over(at: THREE.Vector3 | null) {
    if (!at && !this.home) return;
    const to = at ?? this.home!;
    if (to.distanceTo(this.centre) < 1) return;
    this.home ??= this.centre;
    this.centre = to.clone();
    if (!at) this.home = null;
    this.place(this.lights[0], this.centre);
    this.lights[0].shadow.needsUpdate = true;
  }

  /** Redraw the fixed shadows, after a change of year or sun. */
  refresh() {
    this.lights[0].shadow.needsUpdate = this.lights[1].shadow.needsUpdate = true;
  }

  private place(l: THREE.DirectionalLight, at: THREE.Vector3) {
    // Snap to whole texels so shadow edges do not crawl as the viewer walks.
    const c = l.shadow.camera,
      t = (c.right - c.left) / l.shadow.mapSize.x,
      m = new THREE.Matrix4().lookAt(this.dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)),
      p = at.clone().applyMatrix4(m.clone().invert());
    p.x = Math.round(p.x / t) * t;
    p.y = Math.round(p.y / t) * t;
    p.applyMatrix4(m);
    l.target.position.copy(p);
    l.position.copy(p).addScaledVector(this.dir, 350);
    l.updateMatrixWorld();
    l.target.updateMatrixWorld();
  }

  /** Keep the fine shadows before the viewer, or round what they look at. */
  follow(cam: THREE.Camera, round?: THREE.Vector3) {
    const ahead = new THREE.Vector3();
    cam.getWorldDirection(ahead);
    ahead.y = 0;
    const at =
      round?.clone() ?? cam.position.clone().addScaledVector(ahead.normalize(), this.span * 0.55);
    if (at.distanceTo(this.nearAt) > 5) {
      this.nearAt.copy(at);
      this.place(this.lights[1], at);
      this.lights[1].shadow.needsUpdate = true;
    }
    // Once a frame is enough; left to itself it is drawn again for each of the passes that darken corners.
    this.place(this.lights[2], at);
    this.lights[2].shadow.needsUpdate = true;
  }

  dispose() {
    this.lights.forEach((l) => {
      this.scene.remove(l, l.target);
      l.dispose();
    });
  }
}
