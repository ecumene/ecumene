/** A stretch of a recording: seconds into the buffer, and seconds long. */
export interface Cut {
  buffer: AudioBuffer;
  start: number;
  length: number;
}
interface Index {
  shots: Record<string, [number, number][]>;
  loops: Record<string, [number, number]>;
}

const BASE = "sounds/",
  TICK = 0.05,
  KEEP = 90;

/**
 * The recordings in public/sounds, listed in cuts.json. A file is fetched when something in it is first wanted and forgotten when nothing has
 * been for a while. They are decoded at 32 kHz, as they were made, which holds them in two thirds of the memory.
 */
export class Bank {
  private index: Record<string, Index> = {};
  private where = new Map<string, string>();
  private files = new Map<string, { buffer: AudioBuffer | null; shift: number; used: number }>();
  private last = new Map<string, number>();
  private clock = 0;

  constructor(private ac: BaseAudioContext) {
    void fetch(`${BASE}cuts.json`)
      .then((r) => r.json())
      .then((index: Record<string, Index>) => {
        this.index = index;
        for (const [file, { shots, loops }] of Object.entries(index))
          for (const name of [...Object.keys(shots), ...Object.keys(loops)])
            this.where.set(name, file);
      })
      .catch((e) => console.warn("No recordings", e));
  }

  private get(name: string) {
    const file = this.where.get(name);
    if (!file) return null;
    let f = this.files.get(file);
    if (!f) {
      this.files.set(file, (f = { buffer: null, shift: 0, used: 0 }));
      void this.load(file, f);
    }
    f.used = this.clock;
    return f.buffer ? { ...this.index[file], buffer: f.buffer, shift: f.shift } : null;
  }

  private async load(file: string, f: { buffer: AudioBuffer | null; shift: number }) {
    try {
      const data = await (await fetch(`${BASE}${file}.m4a`)).arrayBuffer();
      let by: BaseAudioContext = this.ac;
      try {
        by = new OfflineAudioContext(1, 1, 32000);
      } catch {
        /* some browsers take only the usual rates */
      }
      const buffer = await by.decodeAudioData(data),
        px = buffer.getChannelData(0),
        n = Math.floor(0.19 * buffer.sampleRate);
      // Decoders put different amounts of silence in front: find the click the file opens with.
      let top = 0;
      for (let i = 1; i < n; i++) if (Math.abs(px[i]) > Math.abs(px[top])) top = i;
      f.shift = top / buffer.sampleRate - TICK;
      f.buffer = buffer;
    } catch (e) {
      console.warn(`No ${file} sounds`, e);
    }
  }

  /** One of the takes of a stroke, step or call, never the same twice running. Null until it has been fetched. */
  shot(name: string): Cut | null {
    const f = this.get(name),
      list = f?.shots[name];
    if (!f || !list) return null;
    const n = list.length,
      i = n > 1 ? ((this.last.get(name) ?? -1) + 1 + Math.floor(Math.random() * (n - 1))) % n : 0;
    this.last.set(name, i);
    return { buffer: f.buffer, start: list[i][0] + f.shift, length: list[i][1] };
  }
  /** A particular take. */
  take(name: string, i: number): Cut | null {
    const f = this.get(name),
      s = f?.shots[name]?.[i];
    return f && s ? { buffer: f.buffer, start: s[0] + f.shift, length: s[1] } : null;
  }
  loop(name: string): Cut | null {
    const f = this.get(name),
      l = f?.loops[name];
    return f && l ? { buffer: f.buffer, start: l[0] + f.shift, length: l[1] - l[0] } : null;
  }

  tick(dt: number) {
    this.clock += dt;
    for (const [file, f] of this.files)
      if (f.buffer && this.clock - f.used > KEEP) this.files.delete(file);
  }
}
