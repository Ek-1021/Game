import type { Quality } from '../settings/settings';

export type QualityLevel = 'high' | 'medium' | 'low';

export interface QualityProfile {
  level: QualityLevel;
  /** Upper bound for devicePixelRatio. */
  pixelRatioCap: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Lit street lamps / fires allowed at once as real lights. */
  maxPointLights: number;
  /** Multiplier for particle counts. */
  particleScale: number;
  /** Ambient-occlusion bake rays per vertex for building models. */
  aoSamples: number;
}

export const QUALITY: Readonly<Record<QualityLevel, QualityProfile>> = {
  high: { level: 'high', pixelRatioCap: 2, shadows: true, shadowMapSize: 2048, maxPointLights: 6, particleScale: 1, aoSamples: 24 },
  medium: { level: 'medium', pixelRatioCap: 1.5, shadows: true, shadowMapSize: 1024, maxPointLights: 4, particleScale: 0.75, aoSamples: 16 },
  low: { level: 'low', pixelRatioCap: 1, shadows: false, shadowMapSize: 512, maxPointLights: 2, particleScale: 0.5, aoSamples: 8 },
};

const ORDER: readonly QualityLevel[] = ['low', 'medium', 'high'];

export interface DeviceHints {
  coarsePointer: boolean;
  /** navigator.hardwareConcurrency, if known. */
  cores?: number;
  /** navigator.deviceMemory in GB, if known (Chromium only). */
  memoryGb?: number;
}

/** First quality level for a run; 'auto' guesses from the device and adapts later. */
export function initialQuality(setting: Quality, hints: DeviceHints): QualityLevel {
  if (setting !== 'auto') return setting;
  const weak = (hints.cores !== undefined && hints.cores <= 2) || (hints.memoryGb !== undefined && hints.memoryGb <= 2);
  if (weak) return 'low';
  return hints.coarsePointer ? 'medium' : 'high';
}

/** One level up (+1) or down (−1), clamped. */
export function stepQuality(level: QualityLevel, dir: 1 | -1): QualityLevel {
  const i = ORDER.indexOf(level) + dir;
  return ORDER[Math.max(0, Math.min(ORDER.length - 1, i))] as QualityLevel;
}

/** Reads the hints from the browser. */
export function browserHints(): DeviceHints {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    cores: nav.hardwareConcurrency,
    memoryGb: nav.deviceMemory,
  };
}

/**
 * Automatic quality (only with the 'auto' setting): when the frame rate stays
 * under `minFps` for `slowSec` unbroken seconds, the render resolution drops
 * one step; at the floor, the quality level drops instead. It never climbs
 * back during a session, so the picture does not pump up and down.
 */
export const AUTO_QUALITY = {
  minFps: 50,
  slowSec: 3,
  /** Each drop multiplies the resolution scale by this. */
  scaleStep: 0.85,
  minScale: 0.5,
  /** Length of one frame-rate measurement. */
  bucketSec: 0.5,
  /**
   * A frame longer than this is a pause (tab return, debugger), not a frame rate: it restarts the
   * measurement. Shorter long frames count, so a device stuck under 4 FPS is still measured and
   * rescued; a lone hitch cannot trigger a drop because the next smooth window clears the slow time.
   */
  maxFrameSec: 1,
  /**
   * Pauses come alone. After this many such frames, each within `pauseGapSec` of the one before, the next
   * ones are how fast the device really draws, and they are measured: without that, one stuck under 1 FPS
   * was never rescued. Quick frames between them do not count as smooth: a graphics card that cannot keep
   * up takes a few frames at once and then holds the page for seconds.
   */
  maxPauses: 3,
  pauseGapSec: 2,
} as const;

export type AutoQualityConfig = typeof AUTO_QUALITY;

/** Average frame rate over consecutive half-second windows. */
export class FpsMeter {
  /** Last reported rate (0 until the first window closes). */
  fps = 0;
  /** Length in seconds of the last closed window. */
  span = 0;
  private acc = 0;
  private frames = 0;
  /** Frames too long for a frame rate, close to each other. */
  private pauses = 0;
  /** Seconds since the last of them. */
  private sincePause = Infinity;

  constructor(private readonly cfg: Pick<AutoQualityConfig, 'bucketSec' | 'maxFrameSec' | 'maxPauses' | 'pauseGapSec'> = AUTO_QUALITY) {}

  /** Adds one frame of `dt` seconds; returns the window's rate when a window closes, else null. */
  sample(dt: number): number | null {
    const long = dt > this.cfg.maxFrameSec;
    if (long) {
      this.pauses = this.sincePause <= this.cfg.pauseGapSec ? this.pauses + 1 : 1;
      this.sincePause = 0;
    } else this.sincePause += dt;
    if (long && this.pauses <= this.cfg.maxPauses) {
      this.acc = 0;
      this.frames = 0;
      return null;
    }
    this.acc += dt;
    this.frames++;
    if (this.acc < this.cfg.bucketSec - 1e-9) return null;
    this.span = this.acc;
    this.fps = this.frames / this.acc;
    this.acc = 0;
    this.frames = 0;
    return this.fps;
  }
}

export type QualityAction = { kind: 'scale'; scale: number } | { kind: 'level'; level: QualityLevel };

/** Decides when the automatic quality steps down (see AUTO_QUALITY). */
export class QualityGovernor {
  scale = 1;
  private slow = 0;
  private readonly meter: FpsMeter;

  constructor(
    public level: QualityLevel,
    private readonly cfg: AutoQualityConfig = AUTO_QUALITY,
  ) {
    this.meter = new FpsMeter(cfg);
  }

  /** Feeds one frame; returns what to lower, if anything. */
  sample(dt: number): QualityAction | null {
    const fps = this.meter.sample(dt);
    if (fps === null) return null;
    if (fps >= this.cfg.minFps) {
      this.slow = 0;
      return null;
    }
    this.slow += this.meter.span;
    if (this.slow < this.cfg.slowSec - 1e-9) return null;
    this.slow = 0;
    if (this.scale > this.cfg.minScale + 1e-9) {
      this.scale = Math.max(this.cfg.minScale, this.scale * this.cfg.scaleStep);
      return { kind: 'scale', scale: this.scale };
    }
    if (this.level !== 'low') {
      this.level = stepQuality(this.level, -1);
      return { kind: 'level', level: this.level };
    }
    return null;
  }
}
