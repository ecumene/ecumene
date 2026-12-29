import type { Bank, Cut } from "./bank";

/** Every recording is at -20 dB, so a loudness can be asked for outright. */
export const gain = (db: number) => (db > -80 ? 10 ** ((db + 20) / 20) : 0);

/** A level, pitch or place that glides. It is left alone while it holds still, since every change is a message to the audio thread. */
export class Knob {
  private last: number;
  constructor(
    private ac: BaseAudioContext,
    private param: AudioParam,
    start: number,
  ) {
    param.value = this.last = start;
  }
  set(v: number, tau = 0.06) {
    if (Math.abs(v - this.last) <= 0.006 * Math.abs(this.last) + 1e-5) return;
    this.last = v;
    this.param.setTargetAtTime(v, this.ac.currentTime, tau);
  }
}

/** The way from one sound to the ears: how loud, how dull, from where, and how much of it the houses throw back. */
export class Chain {
  readonly in: GainNode;
  private level: Knob;
  private tone: Knob;
  private wet: Knob;
  private at: Knob[];
  private pan: PannerNode;
  private send: GainNode;
  /** When it may be taken apart, once it has been closed. */
  until = Infinity;

  constructor(
    private desk: Desk,
    sharp: boolean,
    hills = false,
  ) {
    const { ac } = desk,
      dull = ac.createBiquadFilter();
    this.in = ac.createGain();
    this.pan = ac.createPanner();
    this.send = ac.createGain();
    dull.type = "lowpass";
    dull.Q.value = -3;
    this.pan.panningModel = sharp ? "HRTF" : "equalpower";
    this.pan.distanceModel = "linear";
    this.pan.rolloffFactor = 0;
    this.level = new Knob(ac, this.in.gain, 0);
    this.tone = new Knob(ac, dull.frequency, 12000);
    this.wet = new Knob(ac, this.send.gain, 0);
    this.at = [this.pan.positionX, this.pan.positionY, this.pan.positionZ].map(
      (p, i) => new Knob(ac, p, i === 2 ? -1 : 0),
    );
    this.in.connect(dull);
    dull.connect(this.pan).connect(desk.out);
    dull.connect(this.send).connect(hills ? desk.hills : desk.street);
    desk.chains.add(this);
  }
  /** `x`, `y`, `z`: right, up and back from the viewer's face. */
  set(
    w: { level: number; tone: number; wet: number; x: number; y: number; z: number },
    tau = 0.05,
  ) {
    this.level.set(w.level, tau);
    this.tone.set(w.tone, tau);
    this.wet.set(w.wet, tau * 3);
    this.at[0].set(w.x, tau);
    this.at[1].set(w.y, tau);
    this.at[2].set(w.z, tau);
  }
  /** Let it die away, now or once what was started has ended. */
  close(at = 0) {
    const now = this.desk.ac.currentTime;
    if (at <= now) this.level.set(0, 0.12);
    this.until = Math.max(now, at) + 1;
  }
  drop() {
    this.in.disconnect();
    this.pan.disconnect();
    this.send.disconnect();
    this.desk.chains.delete(this);
  }
}

/** A loop that begins when its recording has come, anywhere in its round, and fades rather than stops. */
export class Loop {
  private out: GainNode;
  private level: Knob;
  private speed: Knob | null = null;
  private src: AudioBufferSourceNode | null = null;
  private quiet = 0;
  constructor(
    private desk: Desk,
    private name: string,
    to: AudioNode,
  ) {
    this.out = desk.ac.createGain();
    this.level = new Knob(desk.ac, this.out.gain, 0);
    this.out.connect(to);
  }
  /** Loudness in dB (-Infinity for none) and speed. */
  set(db: number, rate = 1, tau = 0.15) {
    const { ac, bank } = this.desk,
      g = gain(db);
    if (g && !this.src) {
      const c = bank.loop(this.name);
      if (!c) return;
      const s = (this.src = ac.createBufferSource());
      s.buffer = c.buffer;
      s.loop = true;
      s.loopStart = c.start;
      s.loopEnd = c.start + c.length;
      this.speed = new Knob(ac, s.playbackRate, rate);
      s.connect(this.out);
      s.start(ac.currentTime, c.start + Math.random() * c.length * 0.98);
    }
    this.level.set(g, tau);
    this.speed?.set(rate, tau);
    if (g) this.quiet = 0;
    else if (this.src) {
      if (!this.quiet) this.quiet = ac.currentTime + tau * 8;
      else if (ac.currentTime > this.quiet) this.end();
    }
  }
  end() {
    this.src?.stop();
    this.src?.disconnect();
    this.src = null;
    this.quiet = 0;
  }
}

/** Loudness in dB at which the ear is left alone, how far it goes along with what is louder or quieter, and the most it sharpens or shuts. */
const REST = -36,
  YIELD = 0.4,
  SHARP = 5,
  SHUT = -7;

/** The mixing desk: everything meets here, is dulled by snow and fog, echoes between the houses and off the hills, and is kept from ever being loud. */
export class Desk {
  readonly out: GainNode;
  readonly feet: GainNode;
  readonly street: GainNode;
  readonly hills: GainNode;
  readonly noise: AudioBuffer;
  readonly chains = new Set<Chain>();
  private veil: Knob;
  private master: Knob;
  private fit: Knob;
  private meter: AnalyserNode;
  private wave = new Float32Array(2048);
  private loud = REST;
  private due = 0;

  constructor(
    readonly ac: AudioContext,
    readonly bank: Bank,
  ) {
    const master = ac.createGain(),
      fit = ac.createGain(),
      veil = ac.createBiquadFilter(),
      soft = ac.createWaveShaper(),
      echo = ac.createConvolver();
    this.out = ac.createGain();
    this.feet = ac.createGain();
    this.street = ac.createGain();
    this.hills = ac.createGain();
    veil.type = "lowpass";
    veil.Q.value = -3;
    this.veil = new Knob(ac, veil.frequency, 16000);
    this.master = new Knob(ac, master.gain, 0);
    this.fit = new Knob(ac, fit.gain, 1);
    this.meter = ac.createAnalyser();
    this.meter.fftSize = this.wave.length;
    // Straight up to 0.6, then bending over, so that a gun and a tram together cannot crack.
    soft.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = (i / 1024 - 1) * 2,
        a = Math.abs(x);
      return Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.36 * Math.tanh((a - 0.6) / 0.36));
    });
    const half = ac.createGain();
    half.gain.value = 0.5;
    echo.buffer = this.canyon();
    this.street.connect(echo).connect(this.out);
    this.out.connect(veil).connect(fit);
    veil.connect(this.meter);
    this.feet.connect(fit);
    fit.connect(master).connect(half).connect(soft).connect(ac.destination);
    // The South Side Hills and Signal Hill answer after one to three seconds, duller each time: a ship's gun of 1859 had echoes that "rolled among the hills, and rattled along
    // the rocky galleries of the mountains" (Noble, After Icebergs with a Painter, 1861, p. 32).
    for (const [secs, db, top, side] of [
      [0.7, -13, 1300, 0.3],
      [1.9, -15, 900, 0.6],
      [3.1, -20, 650, -0.4],
    ]) {
      const d = ac.createDelay(4),
        f = ac.createBiquadFilter(),
        g = ac.createGain(),
        p = ac.createStereoPanner();
      d.delayTime.value = secs;
      f.type = "lowpass";
      f.frequency.value = top;
      g.gain.value = 10 ** (db / 20);
      p.pan.value = side;
      this.hills.connect(d).connect(f).connect(g).connect(p);
      p.connect(this.out);
      p.connect(this.street);
    }
    this.noise = this.hiss();
  }
  get now() {
    return this.ac.currentTime;
  }

  /** What a clap would leave behind between two rows of wooden houses some twelve metres apart: a few slaps back and forth, then a quick blur. */
  private canyon() {
    const { sampleRate: r } = this.ac,
      n = Math.floor(0.9 * r),
      b = this.ac.createBuffer(2, n, r);
    for (let c = 0; c < 2; c++) {
      const y = b.getChannelData(c);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / r,
          k = Math.exp(-t * 5);
        low += (Math.random() * 2 - 1 - low) * k;
        y[i] = t < 0.012 ? 0 : low * Math.exp(-t / 0.13) * Math.min(1, (t - 0.012) / 0.03) * 0.5;
      }
      [0.019, 0.034, 0.041, 0.063, 0.078, 0.112, 0.149].forEach((t, i) => {
        const at = Math.floor((t + (c ? 0.0023 : 0) * (i % 3)) * r),
          a = 0.8 * Math.exp(-t / 0.06) * (i % 2 ? 1 : 0.8);
        for (let k = 0; k < 24; k++) y[at + k] += a * Math.exp(-k / 7) * (i % 2 === c ? 1 : 0.6);
      });
    }
    return b;
  }
  /** Six seconds of noise at -20 dB, different in each ear and falling three decibels an octave, from which the wind is made. */
  private hiss() {
    const { sampleRate: r } = this.ac,
      n = 6 * r,
      m = Math.floor(0.25 * r),
      b = this.ac.createBuffer(2, n, r);
    for (let c = 0; c < 2; c++) {
      const y = new Float32Array(n + m);
      let p = 0,
        q = 0,
        s = 0;
      for (let i = 0; i < n + m; i++) {
        const w = Math.random() * 2 - 1;
        p = 0.99765 * p + w * 0.099046;
        q = 0.963 * q + w * 0.2965164;
        s = 0.57 * s + w * 1.0526913;
        y[i] = p + q + s + w * 0.1848;
      }
      let e = 0;
      for (let i = 0; i < n; i += 7) e += y[i] * y[i];
      const k = 0.1 / Math.sqrt((e * 7) / n);
      for (let i = 0; i < n + m; i++) y[i] *= k;
      const out = b.getChannelData(c);
      out.set(y.subarray(m, m + n));
      for (let i = 0; i < m; i++) {
        const a = (((i + 0.5) / m) * Math.PI) / 2;
        out[n - m + i] = y[n + i] * Math.cos(a) + y[i] * Math.sin(a);
      }
    }
    return b;
  }
  /** The noise, going round. */
  wash() {
    const s = this.ac.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.start(0, Math.random() * 5);
    return s;
  }

  /** Play one cut into a node. Returns when it will be over. */
  hit(to: AudioNode, cut: Cut | null, db: number, when = 0, rate = 1) {
    if (!cut || db < -78) return 0;
    const s = this.ac.createBufferSource(),
      g = this.ac.createGain(),
      t = Math.max(this.now, when);
    s.buffer = cut.buffer;
    s.playbackRate.value = rate;
    g.gain.value = gain(db);
    s.connect(g).connect(to);
    s.start(t, cut.start, cut.length);
    return t + cut.length / rate;
  }

  /** Hertz above which snow or fog lets little through. */
  dull(top: number) {
    this.veil.set(top, 1.2);
  }
  volume(v: number, tau: number) {
    this.master.set(v, tau);
  }
  tick() {
    for (const c of this.chains) if (this.now > c.until) c.drop();
    // The ear gets used to a busy street and sharpens in a quiet one, as the eye does with light.
    if (this.now < this.due) return;
    this.due = this.now + 0.1;
    this.meter.getFloatTimeDomainData(this.wave);
    let e = 0;
    for (const v of this.wave) e += v * v;
    const l = 10 * Math.log10(e / this.wave.length + 1e-6);
    this.loud += (l - this.loud) * (l > this.loud ? 0.08 : 0.025);
    this.fit.set(10 ** (Math.min(SHARP, Math.max(SHUT, YIELD * (REST - this.loud))) / 20), 0.4);
  }
}
