import { N8AOPostPass } from "n8ao";
import { EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset } from "postprocessing";
import * as THREE from "three";

import { Film } from "./film";
import { G, patchShaders } from "./globals";
import { Mark } from "./mark";
import { setAnisotropy } from "./materials";
import { Meter } from "./meter";
import { LEVELS, type Quality } from "./quality";

export type { Quality } from "./quality";
const LEVEL = {
  low: { dpr: 1, msaa: 0, shadow: 1024, ao: "Performance" },
  medium: { dpr: 1.25, msaa: 2, shadow: 4096, ao: "Low" },
  high: { dpr: 1.75, msaa: 4, shadow: 4096, ao: "Medium" },
} as const;

/** No panel covers any of the picture. */
export const OPEN = { top: 0, right: 0, bottom: 0, left: 0 };

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.08, 9000);
  readonly film = new Film();
  readonly mark: Mark;
  private meter = new Meter();
  /** Exposure for a middle grey in the open, set by the weather. The meter may move up to about a stop from it. */
  exposure = 1;
  private composer: EffectComposer;
  private ao: N8AOPostPass;
  private frame = 0;
  private last = 0;
  /** Seconds a frame takes, on average; seconds to wait before the resolution may change again; and how things stood before it was last lowered. */
  private slow = 0.02;
  private rest = 5;
  private tried: { slow: number; scale: number } | null = null;
  private scale = 1;
  /** Called every frame with the time step in seconds. */
  readonly tick: ((dt: number, t: number) => void)[] = [];
  quality: Quality;
  /** Pixels at the edges of the window that a panel covers; the picture is centred in what is left. */
  cover = OPEN;
  /** How far the town round the chosen building is dimmed, from 0 to 1. */
  dim = 0;
  /** Where the middle of the lens points, in pixels from the middle of the window. Old view cameras could slide the lens so the horizon was not in the middle. */
  lens: [number, number] = [0, 0];
  private shift: [number, number] = [0, 0];
  /** Nobody is drawn nearer the lens than this many metres. For the old photographs, so that no passer-by blocks the view. */
  clear = 0;

  private print: EffectPass;
  private smooth: EffectPass;
  /** Told when the level is lowered because frames were slow. */
  readonly onQuality: ((q: Quality) => void)[] = [];
  /** False when the address asked for a level. */
  free = true;

  constructor(
    readonly canvas: HTMLCanvasElement,
    quality: Quality = "high",
    readonly still = false,
  ) {
    patchShaders();
    this.quality = quality;
    const r = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
      reversedDepthBuffer: true,
      preserveDrawingBuffer: still,
    }));
    // Safari draws through Metal, which takes a triangle's flat values from its first corner. Asked for the last, as WebGL does unless told, it makes a new list of corners for every draw: gigabytes.
    r.getContext().getExtension("WEBGL_provoking_vertex")?.provokingVertexWEBGL(0x8e4d);
    // What was only on the graphics card is lost with it (see upload.ts), so start afresh; the address keeps the year and the house. Not over and over, if it goes wrong at once.
    canvas.addEventListener("webglcontextrestored", () => {
      const now = Date.now();
      let last = 0;
      try {
        last = Number(sessionStorage.getItem("restart"));
        sessionStorage.setItem("restart", `${now}`);
      } catch {
        last = now - performance.now();
      }
      if (now - last > 20000) location.reload();
    });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NoToneMapping;
    r.info.autoReset = false;
    setAnisotropy(Math.min(16, r.capabilities.getMaxAnisotropy()));
    const L = LEVEL[quality];
    this.film.mark = this.mark = new Mark(L.msaa);
    this.composer = new EffectComposer(r, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: L.msaa,
    });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.ao = new N8AOPostPass(this.scene, this.camera, 1, 1);
    Object.assign(this.ao.configuration, {
      aoRadius: 1.6,
      distanceFalloff: 0.8,
      intensity: 2.6,
      gammaCorrection: false,
      halfRes: quality !== "high",
      depthAwareUpsampling: true,
    });
    this.ao.setQualityMode(L.ao);
    this.composer.addPass(this.ao);
    if (still) this.meter.every = 1;
    this.composer.addPass(this.meter);
    this.composer.addPass((this.print = new EffectPass(this.camera, this.film)));
    this.composer.addPass(
      (this.smooth = new EffectPass(this.camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM }))),
    );
    this.smoothing(!L.msaa);
  }

  /** Edges are smoothed by a last pass where there is no multisampling. Whichever pass comes last draws on the screen. */
  private smoothing(on: boolean) {
    this.smooth.enabled = this.smooth.renderToScreen = on;
    this.print.renderToScreen = !on;
  }

  setQuality(q: Quality) {
    if (q === this.quality) return;
    const L = LEVEL[(this.quality = q)];
    this.composer.multisampling = Math.min(L.msaa, this.renderer.capabilities.maxSamples);
    this.ao.configuration.halfRes = q !== "high";
    this.ao.setQualityMode(L.ao);
    this.smoothing(!L.msaa);
    this.mark.target.samples = L.msaa;
    this.mark.target.dispose();
    this.scale = 1;
    this.slow = 0.02;
    this.rest = 5;
    this.tried = null;
    this.resize(this.canvas.clientWidth, this.canvas.clientHeight);
    for (const f of this.onQuality) f(q);
  }

  get shadowSize() {
    return Math.min(LEVEL[this.quality].shadow, this.renderer.capabilities.maxTextureSize);
  }

  resize(w: number, h: number, dpr = Math.min(window.devicePixelRatio, LEVEL[this.quality].dpr)) {
    this.renderer.setPixelRatio(dpr * this.scale);
    this.composer.setSize(w, h, false);
    this.mark.target.setSize(Math.floor(w * dpr * this.scale), Math.floor(h * dpr * this.scale));
    this.camera.aspect = w / h;
    if (this.shift[0] || this.shift[1]) this.camera.setViewOffset(w, h, ...this.shift, w, h);
    this.camera.updateProjectionMatrix();
  }

  render(dt = 0) {
    this.renderer.info.reset();
    if (this.mark.on) this.mark.draw(this.renderer, this.camera);
    const to = this.mark.on ? this.dim : 0,
      a = this.still ? 1 : 1 - Math.exp(-dt * 5);
    this.film.dim += (to - this.film.dim) * a;
    this.film.thick = this.renderer.getPixelRatio();
    this.composer.render(dt);
    this.expose(dt);
  }

  /** Width and height of the part of the window that no panel covers. */
  get room(): [number, number] {
    const { top, right, bottom, left } = this.cover;
    return [this.canvas.clientWidth - left - right, this.canvas.clientHeight - top - bottom];
  }

  /** Let the eye adapt: towards a mean of about 0.2, within limits, faster when it gets brighter. */
  private expose(dt: number) {
    if (this.meter.level === null) {
      this.film.exposure = this.exposure;
      return;
    }
    const want =
        this.exposure *
        Math.min(2.6, Math.max(0.7, 0.205 / (2 ** this.meter.level * this.exposure))),
      now = this.film.exposure;
    this.film.exposure = this.still
      ? want
      : now * (want / now) ** Math.min(1, dt * (want < now ? 2.6 : 1.3));
    G.uLamp.value = 1 / this.film.exposure;
  }

  start() {
    const loop = (ms: number) => {
      this.frame = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (ms - this.last) / 1000 || 0.016);
      this.last = ms;
      G.uTime.value += dt;
      // First of all, because a change of size wipes the picture: done after the drawing, it would show an empty frame.
      this.adapt(dt);
      for (const f of this.tick) f(dt, G.uTime.value);
      this.slide(dt);
      this.render(dt);
    };
    this.frame = requestAnimationFrame(loop);
  }
  stop() {
    cancelAnimationFrame(this.frame);
  }

  private slide(dt: number) {
    const c = this.cover,
      want = [(c.right - c.left) / 2 - this.lens[0], (c.bottom - c.top) / 2 - this.lens[1]],
      s = this.shift,
      off = Math.hypot(want[0] - s[0], want[1] - s[1]);
    if (!off) return;
    if (off < 0.4) {
      s[0] = want[0];
      s[1] = want[1];
    } else for (const i of [0, 1]) s[i] += (want[i] - s[i]) * Math.min(1, dt * 5);
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (s[0] || s[1]) this.camera.setViewOffset(w, h, s[0], s[1], w, h);
    else this.camera.clearViewOffset();
  }

  /**
   * Lower the resolution when frames are slow, and raise it again when there is room. Where no lower level is left, a step down that did not help is taken back and left for a minute:
   * then it is not the number of pixels that holds things up. A phone that saves power, say, shows 30 pictures a second whatever is in them.
   */
  private adapt(dt: number) {
    if (this.still || document.hidden) return;
    this.slow = this.slow * 0.97 + dt * 0.03;
    if ((this.rest -= dt) > 0) return;
    const { slow, tried, scale } = this,
      lower = this.free && this.quality !== "low";
    const to = (s: number, rest: number) => {
      this.rest = rest;
      if (s !== scale) {
        this.scale = s;
        this.resize(this.canvas.clientWidth, this.canvas.clientHeight);
      }
    };
    this.tried = null;
    if (tried && !lower && slow > tried.slow * 0.9) return to(tried.scale, 60);
    if (slow > 0.03) {
      if (lower && scale <= 0.6) return this.setQuality(LEVELS[LEVELS.indexOf(this.quality) - 1]);
      if (scale > 0.55) {
        this.tried = { slow, scale };
        to(Math.max(0.55, scale * 0.85), 3);
      }
    } else if (slow < 0.0175 && scale < 1) to(Math.min(1, scale * 1.06), 3);
  }

  dispose() {
    this.stop();
    this.mark.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
