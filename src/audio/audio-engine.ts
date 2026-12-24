/**
 * Owns the AudioContext and plays sound effects by name.
 *
 * Browsers (iOS above all) only let a page make sound after a user gesture,
 * so no context exists until `unlock()` is called from one; until then every
 * `play` is silently ignored. Volume and mute chosen before the unlock are
 * kept and applied once the context exists. Each sound has a voice limit so a
 * crowd of a hundred zombies cannot flood the mixer, and a sound that matters
 * more takes the place of one that matters less (PRIORITY).
 *
 * Signal path: voice → (pan) ─┬─ world ─┬─ master → compressor → speakers.
 *                      loops ─┘         │
 *              FRONT voices ────────────┘
 * `world` dips for a moment when the survivor is hurt, so the blow is heard.
 */
import { Rng } from '../core/rng';
import {
  FRONT,
  LAYERS,
  LOOP_MIX,
  type LoopName,
  type LoopSource,
  MAX_VOICES,
  MIX,
  makeNoise,
  makeSpin,
  type NoiseBank,
  type PlayOptions,
  PRIORITY,
  RECIPES,
  type SfxName,
  type Voice,
} from './sfx';

/** All voices ringing at once, every sound together. */
const MAX_TOTAL_VOICES = 32;

/** While the survivor is hurt the rest of the world drops to `level` for `hold` s and comes back over about `back` s. */
const DUCK = { level: 0.3, attack: 0.01, hold: 0.2, back: 0.4 } as const;

/** A voice cut short fades out this fast (s): quick, but without a click. */
const CUT = 0.02;

interface Ringing {
  start: number;
  end: number;
  gain: GainNode;
  sources: AudioScheduledSourceNode[];
}

interface Loop {
  level: number;
  rate: number;
  source: LoopSource | null;
  node: LoopNode | null;
}

interface LoopNode {
  src: AudioBufferSourceNode;
  gain: GainNode;
  /** When it began (s). */
  start: number;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: NoiseBank | null = null;
  private volume = 1;
  private muted = false;
  private world: GainNode | null = null;
  private readonly samples = new Map<SfxName, readonly AudioBuffer[]>();
  /** The recording each sound played last, so that the next one differs. */
  private readonly lastSample = new Map<SfxName, number>();
  private readonly loops = new Map<LoopName, Loop>();
  /** The voices of each sound, oldest first. */
  private readonly voices = new Map<SfxName, Ringing[]>();
  private readonly waiting: (() => void)[] = [];
  private readonly rng = new Rng(0x5f0d);
  private readonly rnd = () => this.rng.next();

  constructor(private readonly createContext: () => AudioContext) {}

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  /** Call from a user gesture: creates the context once, resumes it every time. */
  unlock(): void {
    if (!this.ctx) {
      let ctx: AudioContext;
      try {
        ctx = this.createContext();
      } catch {
        return; // No Web Audio: the game stays silent.
      }
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, 0);
      comp.knee.setValueAtTime(12, 0);
      comp.ratio.setValueAtTime(4, 0);
      comp.attack.setValueAtTime(0.004, 0);
      comp.release.setValueAtTime(0.18, 0);
      comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.connect(comp);
      this.applyGain();
      this.world = ctx.createGain();
      this.world.connect(this.master);
      this.noise = makeNoise(ctx, this.rnd);
      this.setLoop('spin', makeSpin(ctx, this.rnd));
      // iOS opens its audio path only once something plays inside the gesture.
      const blip = ctx.createBufferSource();
      blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      blip.connect(this.master);
      blip.start(0);
      for (const go of this.waiting.splice(0)) go();
    }
    this.ctx.resume().catch(() => undefined);
  }

  /** Master volume 0..1. */
  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.applyGain();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.applyGain();
  }

  /** The master gain node (null before the unlock). */
  output(): GainNode | null {
    return this.master;
  }

  /** Page hidden: stop the audio clock. */
  suspend(): void {
    this.ctx?.suspend().catch(() => undefined);
  }

  /** Page visible again. */
  resume(): void {
    this.ctx?.resume().catch(() => undefined);
  }

  /** Turns the bytes of a sound file into a buffer; waits for the unlock, as there is no decoder before it. */
  async decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
    if (!this.ctx) await new Promise<void>((go) => this.waiting.push(go));
    return this.ctx!.decodeAudioData(bytes);
  }

  /** Plays one of `buffers` instead of the synthesised `name` from now on (none restores synthesis). */
  setSamples(name: SfxName, buffers: readonly AudioBuffer[]): void {
    if (buffers.length > 0) this.samples.set(name, buffers);
    else this.samples.delete(name);
  }

  /** Gives a loop its recording; one already asked for starts now. */
  setLoop(name: LoopName, source: LoopSource): void {
    const l = this.loopOf(name);
    l.source = source;
    if (l.level > 0) this.startLoop(name, l, 1);
  }

  /**
   * Moves a loop to `level` (0..1 of its own mix level, 0 stops it) over about
   * `fade` seconds, at `rate` times its pitch. Cheap to call every frame.
   */
  loop(name: LoopName, level: number, fade = 0.5, rate = 1): void {
    const l = this.loopOf(name);
    if (l.level === level && l.rate === rate) return;
    l.level = level;
    l.rate = rate;
    const ctx = this.ctx;
    if (!ctx) return;
    if (!l.node) {
      if (level > 0) this.startLoop(name, l, fade);
      return;
    }
    const t = ctx.currentTime;
    this.steer(name, l, l.node, t, fade);
    if (level <= 0) {
      l.node.src.stop(t + fade * 2);
      l.node = null;
    }
  }

  maxVoices(name: SfxName): number {
    return MAX_VOICES[name];
  }

  activeVoices(name: SfxName): number {
    const list = this.voices.get(name);
    if (!list || !this.ctx) return 0;
    const now = this.ctx.currentTime;
    let w = 0;
    for (const v of list) if (v.end > now) list[w++] = v;
    list.length = w;
    return w;
  }

  play(name: SfxName, opts: PlayOptions = {}): void {
    const ctx = this.ctx;
    const master = this.master;
    const world = this.world;
    if (!ctx || !master || !world || !this.noise || this.muted || this.volume <= 0) return;
    if (ctx.state !== 'running') return;
    const level = MIX[name] * (opts.volume ?? 1);
    if (level <= 0) return;
    const front = PRIORITY[name] >= FRONT;
    if (this.activeVoices(name) >= MAX_VOICES[name]) {
      if (!front) return;
      this.cut(name);
    }
    if (!this.makeRoom(PRIORITY[name])) return;

    const t = ctx.currentTime + 0.005 + (opts.delay ?? 0);
    const voiceIn = ctx.createGain();
    voiceIn.gain.setValueAtTime(level, t);
    let tail: AudioNode = voiceIn;
    const pan = opts.pan ?? 0;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t);
      voiceIn.connect(p);
      tail = p;
    }
    tail.connect(front ? master : world);

    // Disconnect the voice once its last source has ended.
    const sources: AudioScheduledSourceNode[] = [];
    let live = 0;
    const track = (src: AudioScheduledSourceNode) => {
      live++;
      sources.push(src);
      src.onended = () => {
        if (--live === 0) {
          voiceIn.disconnect();
          if (tail !== voiceIn) tail.disconnect();
        }
      };
    };

    const rate = opts.pitch ?? 1;
    const v: Voice = { ctx, out: voiceIn, t, rate, noise: this.noise, rnd: this.rnd, track };
    let length: number;
    const sample = this.pickSample(name);
    if (sample) {
      const s = ctx.createBufferSource();
      s.buffer = sample;
      s.playbackRate.setValueAtTime(rate, t);
      s.connect(voiceIn);
      s.start(t);
      track(s);
      length = Math.max(sample.duration / Math.max(0.05, rate), LAYERS[name]?.(v) ?? 0);
    } else {
      length = RECIPES[name](v);
    }
    let list = this.voices.get(name);
    if (!list) {
      list = [];
      this.voices.set(name, list);
    }
    list.push({ start: t, end: t + length, gain: voiceIn, sources });
    if (name === 'hurt') this.duck(t);
  }

  /** One of the recordings of `name`, never the same twice in a row; null when it has none. */
  private pickSample(name: SfxName): AudioBuffer | null {
    const all = this.samples.get(name);
    if (!all) return null;
    const last = this.lastSample.get(name);
    let i = Math.floor(this.rnd() * (last === undefined ? all.length : Math.max(1, all.length - 1)));
    if (last !== undefined && all.length > 1 && i >= last) i++;
    i = Math.min(i, all.length - 1);
    this.lastSample.set(name, i);
    return all[i]!;
  }

  /** True when a voice of `priority` may start; cuts the oldest of the least important voices if it must. */
  private makeRoom(priority: number): boolean {
    let total = 0;
    let victim: SfxName | null = null;
    for (const [name, list] of this.voices) {
      const n = this.activeVoices(name);
      total += n;
      if (n === 0 || PRIORITY[name] >= priority) continue;
      const lower = victim === null ? -1 : PRIORITY[name] - PRIORITY[victim];
      if (lower < 0 || (lower === 0 && list[0]!.start < this.voices.get(victim!)![0]!.start)) victim = name;
    }
    if (total < MAX_TOTAL_VOICES) return true;
    if (victim === null) return false;
    this.cut(victim);
    return true;
  }

  /** Fades the oldest voice of `name` out at once. */
  private cut(name: SfxName): void {
    const v = this.voices.get(name)?.shift();
    if (!v || !this.ctx) return;
    const t = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    // Cut before it began, it has no level left to fade from (the cancel took it): it stays silent.
    if (v.start >= t) v.gain.gain.setValueAtTime(0, t);
    else v.gain.gain.setTargetAtTime(0, t, CUT / 3);
    for (const s of v.sources) s.stop(t + CUT * 2);
  }

  private duck(t: number): void {
    const g = this.world!.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(DUCK.level, t, DUCK.attack);
    g.setTargetAtTime(1, t + DUCK.hold, DUCK.back / 3);
  }

  private loopOf(name: LoopName): Loop {
    let l = this.loops.get(name);
    if (!l) {
      l = { level: 0, rate: 1, source: null, node: null };
      this.loops.set(name, l);
    }
    return l;
  }

  /** Fades a playing loop from wherever it is, mid-fade included, to its level and rate. */
  private steer(name: LoopName, l: Loop, { src, gain, start }: LoopNode, t: number, fade: number): void {
    gain.gain.cancelScheduledValues(t);
    src.playbackRate.cancelScheduledValues(t);
    if (t <= start) {
      // Not a moment of it has been heard (the clock may stand still): the cancel
      // took its beginning too, and without one the gain would start from 1.
      gain.gain.setValueAtTime(0, t);
      src.playbackRate.setValueAtTime(l.rate, t);
    }
    gain.gain.setTargetAtTime(l.level * LOOP_MIX[name], t, fade / 3);
    src.playbackRate.setTargetAtTime(l.rate, t, fade / 3);
  }

  private startLoop(name: LoopName, l: Loop, fade: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.world || !l.source || l.node) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = l.source.buffer;
    src.loop = true;
    src.loopStart = l.source.start;
    src.loopEnd = l.source.end;
    const gain = ctx.createGain();
    src.connect(gain);
    gain.connect(this.world);
    src.onended = () => gain.disconnect();
    // Music starts at its beginning, everything else anywhere.
    src.start(t, name.startsWith('music') ? (l.source.from ?? l.source.start) : l.source.start + this.rnd() * (l.source.end - l.source.start));
    l.node = { src, gain, start: t };
    this.steer(name, l, l.node, t, fade);
  }

  private applyGain(): void {
    if (!this.master || !this.ctx) return;
    const g = this.muted ? 0 : this.volume;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setValueAtTime(g, this.ctx.currentTime);
  }
}
