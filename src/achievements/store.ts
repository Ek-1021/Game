/**
 * The player's own achievements and what they have gathered over all their
 * runs, kept in local storage. Without storage (private browsing, a full disk)
 * everything works for as long as the page is open.
 */
import {
  ATTACHMENT_IDS,
  CHALLENGE_IDS,
  LOOT_KINDS,
  WEAPON_IDS,
  type AttachmentId,
  type ChallengeId,
  type LootKind,
  type WeaponId,
} from '../config/balance';
import { SlotFile, type SlotId } from '../save/slots';
import type { KeyValueStorage } from '../settings/settings';
import { achievement, isAchievementId, type AchievementId } from './definitions';

export const ACHIEVEMENTS_KEY = 'son-nobet.achievements.v1';

/** Gathered over every run that counts. */
export interface Lifetime {
  kills: number;
  crates: number;
  /** Metres on foot. */
  walked: number;
  /** Kinds of loot taken, attachments and guns held, challenges won: each once. */
  loot: readonly LootKind[];
  attachments: readonly AttachmentId[];
  guns: readonly WeaponId[];
  challenges: readonly ChallengeId[];
}

export interface AchievementData {
  /** When each was earned (ms since 1970). */
  unlocked: Readonly<Partial<Record<AchievementId, number>>>;
  lifetime: Readonly<Lifetime>;
}

/** What a stretch of play adds: numbers are added, lists joined, an earlier date kept. */
export interface Gains {
  unlocked: Partial<Record<AchievementId, number>>;
  lifetime: Lifetime;
}

export const noLifetime = (): Lifetime => ({ kills: 0, crates: 0, walked: 0, loot: [], attachments: [], guns: [], challenges: [] });
export const noGains = (): Gains => ({ unlocked: {}, lifetime: noLifetime() });

/** Both lists' entries, each once, in the game's own order. */
const join = <T>(order: readonly T[], a: readonly T[], b: readonly T[]): T[] => order.filter((x) => a.includes(x) || b.includes(x));

export function addLifetime(a: Lifetime, b: Lifetime): Lifetime {
  return {
    kills: a.kills + b.kills,
    crates: a.crates + b.crates,
    walked: a.walked + b.walked,
    loot: join(LOOT_KINDS, a.loot, b.loot),
    attachments: join(ATTACHMENT_IDS, a.attachments, b.attachments),
    guns: join(WEAPON_IDS, a.guns, b.guns),
    challenges: join(CHALLENGE_IDS, a.challenges, b.challenges),
  };
}

const amount = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1e12, Math.max(0, v)) : 0);
const known = <T>(order: readonly T[], v: unknown): T[] => (Array.isArray(v) ? order.filter((x) => v.includes(x)) : []);
/** The last day a Date can hold; beyond it a date cannot be written out. */
const MAX_DATE = 8.64e15;

/** Accepts anything and returns valid data; what it does not know is dropped. */
export function sanitizeAchievements(raw: unknown): AchievementData {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const u = (r.unlocked && typeof r.unlocked === 'object' ? r.unlocked : {}) as Record<string, unknown>;
  const l = (r.lifetime && typeof r.lifetime === 'object' ? r.lifetime : {}) as Record<string, unknown>;
  const unlocked: Partial<Record<AchievementId, number>> = {};
  for (const [id, at] of Object.entries(u)) {
    if (isAchievementId(id) && typeof at === 'number' && at > 0 && at <= MAX_DATE) unlocked[id] = at;
  }
  return {
    unlocked,
    lifetime: {
      kills: Math.floor(amount(l.kills)),
      crates: Math.floor(amount(l.crates)),
      walked: amount(l.walked),
      loot: known(LOOT_KINDS, l.loot),
      attachments: known(ATTACHMENT_IDS, l.attachments),
      guns: known(WEAPON_IDS, l.guns),
      challenges: known(CHALLENGE_IDS, l.challenges),
    },
  };
}

/** How far a counted achievement is (never past its goal); null for one that is not counted. */
export function progressOf(id: AchievementId, data: AchievementData): { have: number; goal: number } | null {
  const counts = achievement(id).counts;
  if (!counts) return null;
  const { counter, goal } = counts;
  const v = counter === 'achievements' ? Object.keys(data.unlocked).filter((k) => k !== id).length : data.lifetime[counter];
  return { have: Math.min(goal, typeof v === 'number' ? Math.floor(v) : v.length), goal };
}

/** The achievements of the save being played (src/save/slots.ts). */
export class AchievementStore {
  private value: AchievementData;
  private readonly file: SlotFile;
  private readonly listeners = new Set<() => void>();

  constructor(
    storage: KeyValueStorage | null,
    private slot: SlotId = 1,
  ) {
    this.file = new SlotFile(storage, ACHIEVEMENTS_KEY);
    this.value = this.peek(slot);
  }

  get(): AchievementData {
    return this.value;
  }

  /** What another save holds. */
  peek(slot: SlotId): AchievementData {
    return sanitizeAchievements(this.file.read(slot));
  }

  /** Goes on with another save. */
  open(slot: SlotId): void {
    this.slot = slot;
    this.changed(this.peek(slot));
  }

  /**
   * Adds what was gained and saves. The gains go onto what the storage holds
   * now, not onto this page's copy, so the game open in two tabs loses nothing.
   */
  add(gains: Gains): void {
    const base = this.peek(this.slot);
    const unlocked = { ...base.unlocked };
    for (const [id, at] of Object.entries(gains.unlocked) as [AchievementId, number][]) unlocked[id] ??= at;
    const value = { unlocked, lifetime: addLifetime(base.lifetime, gains.lifetime) };
    this.file.write(this.slot, value);
    this.changed(value);
  }

  /** Forgets the player's achievements and counters. The world's numbers are not the player's to clear (./world-stats.ts). */
  reset(): void {
    this.erase(this.slot);
  }

  /** Forgets those of any save. */
  erase(slot: SlotId): void {
    this.file.erase(slot);
    if (slot === this.slot) this.changed(sanitizeAchievements(null));
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(value: AchievementData): void {
    this.value = value;
    for (const fn of this.listeners) fn();
  }
}
