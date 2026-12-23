import {
  CHARACTER_IDS,
  DEFAULT_CHARACTER,
  DIFFICULTY_IDS,
  MAP_IDS,
  TIMES_OF_DAY,
  type CharacterId,
  type DifficultyId,
  type MapId,
  type TimeOfDay,
} from '../config/balance';
import { DEFAULT_LANG, isLang, type Lang } from '../config/strings';
import type { AimMode } from '../sim/input';

export type Quality = 'auto' | 'high' | 'low';

export interface Settings {
  aimMode: AimMode;
  /** Master volume 0..1. */
  volume: number;
  muted: boolean;
  quality: Quality;
  showFps: boolean;
  /** Extra info: the health bar under the survivor (with its number) and damage numbers over hit zombies. */
  extraInfo: boolean;
  /** Interface language; English unless the player picks another. */
  lang: Lang;
  /** Cheats (V3): with this on, the pause menu leads to the cheat panel; off, cheats cannot be reached at all. */
  cheats: boolean;
  /** The character last played, kept for the next run. */
  character: CharacterId;
  /** Y6: the map last played, and the options picked for it (kept for the next run). */
  map: MapId;
  difficulty: DifficultyId;
  timeOfDay: TimeOfDay;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  aimMode: 'auto',
  volume: 0.8,
  muted: false,
  quality: 'auto',
  showFps: false,
  extraInfo: true,
  lang: DEFAULT_LANG,
  cheats: false,
  character: DEFAULT_CHARACTER,
  map: 'demirkent',
  difficulty: 'normal',
  timeOfDay: 'day',
});

const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback;

/** The subset of Web Storage the store uses (localStorage in the browser). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'son-nobet.settings.v1';

/** Accepts anything and returns a valid Settings object. */
function sanitize(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const volume = typeof r.volume === 'number' && Number.isFinite(r.volume) ? Math.min(1, Math.max(0, r.volume)) : DEFAULT_SETTINGS.volume;
  return {
    aimMode: r.aimMode === 'auto' || r.aimMode === 'manual' ? r.aimMode : DEFAULT_SETTINGS.aimMode,
    volume,
    muted: typeof r.muted === 'boolean' ? r.muted : DEFAULT_SETTINGS.muted,
    quality: r.quality === 'auto' || r.quality === 'high' || r.quality === 'low' ? r.quality : DEFAULT_SETTINGS.quality,
    showFps: typeof r.showFps === 'boolean' ? r.showFps : DEFAULT_SETTINGS.showFps,
    extraInfo: typeof r.extraInfo === 'boolean' ? r.extraInfo : DEFAULT_SETTINGS.extraInfo,
    // A save from before languages existed has no `lang`: it opens in the default (English).
    lang: isLang(r.lang) ? r.lang : DEFAULT_LANG,
    // A save from before cheats existed has none: off.
    cheats: typeof r.cheats === 'boolean' ? r.cheats : DEFAULT_SETTINGS.cheats,
    // A save from before characters existed: the default one.
    character: oneOf(CHARACTER_IDS, r.character, DEFAULT_SETTINGS.character),
    // A save from before maps existed: the city, at Normal, by day (the game as it was).
    map: oneOf(MAP_IDS, r.map, DEFAULT_SETTINGS.map),
    difficulty: oneOf(DIFFICULTY_IDS, r.difficulty, DEFAULT_SETTINGS.difficulty),
    timeOfDay: oneOf(TIMES_OF_DAY, r.timeOfDay, DEFAULT_SETTINGS.timeOfDay),
  };
}

/**
 * Player settings kept in local storage. Survives private browsing (where
 * storage throws) by simply not persisting.
 */
export class SettingsStore {
  private value: Settings;
  private readonly listeners = new Set<(s: Readonly<Settings>) => void>();

  constructor(private readonly storage: KeyValueStorage | null) {
    let parsed: unknown = null;
    try {
      const text = storage?.getItem(KEY);
      if (text) parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    this.value = sanitize(parsed);
  }

  get(): Readonly<Settings> {
    return this.value;
  }

  update(patch: Partial<Settings>): void {
    this.value = sanitize({ ...this.value, ...patch });
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.value));
    } catch {
      // Storage full or denied: keep the in-memory value.
    }
    for (const fn of this.listeners) fn(this.value);
  }

  subscribe(fn: (s: Readonly<Settings>) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

/** localStorage if the browser allows it, else null. */
export function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}
