/**
 * Owns the AudioContext and plays sound effects by name.
 *
 * Browsers (iOS above all) only let a page make sound after a user gesture,
 * so no context exists until `unlock()` is called from one; until then every
 * `play` is silently ignored. Volume and mute chosen before the unlock are
 * kept and applied once the context exists. Each sound has a voice limit so a
 * crowd of a hundred zombies cannot flood the mixer.
 *
 * Signal path: voice → (pan) → master gain → compressor → speakers.
 */
import { Rng } from '../core/rng';
import { MAX_VOICES, MIX, makeNoise, type NoiseBank, type PlayOptions, RECIPES, type SfxName, type Voice } from './sfx';

/** All voices ringing at once, every sound together. */
const MAX_TOTAL_VOICES = 32;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: NoiseBank | null = null;
  private volume = 1;
  private muted = false;
  private readonly samples = new Map<SfxName, AudioBuffer>();
  /** End times of the voices of each sound. */
  private readonly voices = new Map<SfxName, number[]>();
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
      this.noise = makeNoise(ctx, this.rnd);
      // iOS opens its audio path only once something plays inside the gesture.
      const blip = ctx.createBufferSource();
      blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      blip.connect(this.master);
      blip.start(0);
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

  /** Plays `buffer` instead of the synthesised `name` from now on (null restores synthesis). */
  setSample(name: SfxName, buffer: AudioBuffer | null): void {
    if (buffer) this.samples.set(name, buffer);
    else this.samples.delete(name);
  }

  maxVoices(name: SfxName): number {
    return MAX_VOICES[name];
  }

  activeVoices(name: SfxName): number {
    const list = this.voices.get(name);
    if (!list || !this.ctx) return 0;
    const now = this.ctx.currentTime;
    let w = 0;
    for (const end of list) if (end > now) list[w++] = end;
    list.length = w;
    return w;
  }

  play(name: SfxName, opts: PlayOptions = {}): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noise || this.muted || this.volume <= 0) return;
    if (ctx.state !== 'running') return;
    if (this.activeVoices(name) >= MAX_VOICES[name]) return;
    let total = 0;
    for (const n of this.voices.keys()) total += this.activeVoices(n);
    if (total >= MAX_TOTAL_VOICES) return;

    const t = ctx.currentTime + 0.005;
    const level = MIX[name] * (opts.volume ?? 1);
    if (level <= 0) return;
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
    tail.connect(master);

    // Disconnect the voice once its last source has ended.
    let live = 0;
    const track = (src: AudioScheduledSourceNode) => {
      live++;
      src.onended = () => {
        if (--live === 0) {
          voiceIn.disconnect();
          if (tail !== voiceIn) tail.disconnect();
        }
      };
    };

    const rate = opts.pitch ?? 1;
    let length: number;
    const sample = this.samples.get(name);
    if (sample) {
      const s = ctx.createBufferSource();
      s.buffer = sample;
      s.playbackRate.setValueAtTime(rate, t);
      s.connect(voiceIn);
      s.start(t);
      track(s);
      length = sample.duration / Math.max(0.05, rate);
    } else {
      const v: Voice = { ctx, out: voiceIn, t, rate, noise: this.noise, rnd: this.rnd, track };
      length = RECIPES[name](v);
    }
    let list = this.voices.get(name);
    if (!list) {
      list = [];
      this.voices.set(name, list);
    }
    list.push(t + length);
  }

  private applyGain(): void {
    if (!this.master || !this.ctx) return;
    const g = this.muted ? 0 : this.volume;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setValueAtTime(g, this.ctx.currentTime);
  }
}
