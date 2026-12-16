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
