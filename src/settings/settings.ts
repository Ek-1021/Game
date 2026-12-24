import {
  CHARACTER_IDS,
  CRATE_DURATIONS,
  CRATE_RATES,
  DEFAULT_CHARACTER,
  DEFAULT_CRATE_SETTINGS,
  DIFFICULTY_IDS,
  LOOT_KINDS,
  LOOT_RARITIES,
  MAP_IDS,
  TIMES_OF_DAY,
  type CharacterId,
  type CrateSettings,
  type DifficultyId,
  type LootKind,
  type LootRarity,
  type MapId,
  type TimeOfDay,
} from '../config/balance';
import { DEFAULT_LANG, isLang, type Lang } from '../config/strings';
import type { AimMode } from '../sim/input';

/** The camera zoom on offer: 1 frames the survivor as the game is balanced for, more comes closer. */
export const ZOOM = { min: 0.7, max: 2, step: 0.05 } as const;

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
  /** Camera zoom: 1 as the game is framed, more is closer. */
  zoom: number;
  /** Interface language; English unless the player picks another. */
  lang: Lang;
  /**
   * Cheats (V3): with this on, the pause menu leads to the cheat panel; off, cheats cannot be reached at all.
   * Never kept: every visit starts with it off (Eren: "Cheats ayarı her zaman kapalı olsun").
   */
  cheats: boolean;
  /** The character last played, kept for the next run. */
  character: CharacterId;
  /** Y6: the map last played, and the options picked for it (kept for the next run). */
  map: MapId;
  difficulty: DifficultyId;
  timeOfDay: TimeOfDay;
  /** The supply crates of a custom run: how often, how long their loot lasts, how rare each is. */
  crates: CrateSettings;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  aimMode: 'auto',
  volume: 0.8,
  muted: false,
  quality: 'auto',
  showFps: false,
  extraInfo: true,
  zoom: 1,
  lang: DEFAULT_LANG,
  cheats: false,
  character: DEFAULT_CHARACTER,
  map: 'cinderfall',
  difficulty: 'normal',
  timeOfDay: 'day',
  crates: DEFAULT_CRATE_SETTINGS,
});

const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback;

const nearest = (list: readonly number[], v: unknown, fallback: number): number => (typeof v === 'number' && list.includes(v) ? v : fallback);

/** Accepts anything and returns valid crate settings, each part it does not know at its default. */
function sanitizeCrates(raw: unknown): CrateSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rarity = (r.rarity && typeof r.rarity === 'object' ? r.rarity : {}) as Record<string, unknown>;
  const D = DEFAULT_CRATE_SETTINGS;
  return {
    rate: nearest(CRATE_RATES, r.rate, D.rate),
    duration: nearest(CRATE_DURATIONS, r.duration, D.duration),
    rarity: Object.fromEntries(LOOT_KINDS.map((k) => [k, oneOf(LOOT_RARITIES, rarity[k], D.rarity[k])])) as Record<LootKind, LootRarity>,
  };
}

/** True when the crates are not the main game's: a custom run, which earns no achievements. */
export function customCrates(c: CrateSettings): boolean {
  const D = DEFAULT_CRATE_SETTINGS;
  return c.rate !== D.rate || c.duration !== D.duration || LOOT_KINDS.some((k) => c.rarity[k] !== D.rarity[k]);
}

/** The subset of Web Storage the store uses (localStorage in the browser). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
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
    zoom: typeof r.zoom === 'number' && Number.isFinite(r.zoom) ? Math.min(ZOOM.max, Math.max(ZOOM.min, r.zoom)) : DEFAULT_SETTINGS.zoom,
    // A save from before languages existed has no `lang`: it opens in the default (English).
    lang: isLang(r.lang) ? r.lang : DEFAULT_LANG,
    // Off unless switched on in this visit: the constructor drops what was saved.
    cheats: typeof r.cheats === 'boolean' ? r.cheats : DEFAULT_SETTINGS.cheats,
    // A save from before characters existed: the default one.
    character: oneOf(CHARACTER_IDS, r.character, DEFAULT_SETTINGS.character),
    // A save from before maps existed: the city, at Normal, by day (the game as it was).
    map: oneOf(MAP_IDS, r.map, DEFAULT_SETTINGS.map),
    difficulty: oneOf(DIFFICULTY_IDS, r.difficulty, DEFAULT_SETTINGS.difficulty),
    timeOfDay: oneOf(TIMES_OF_DAY, r.timeOfDay, DEFAULT_SETTINGS.timeOfDay),
    crates: sanitizeCrates(r.crates),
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
    this.value = { ...sanitize(parsed), cheats: false };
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
