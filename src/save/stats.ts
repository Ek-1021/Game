/**
 * The statistics of a save: everything done in all of its runs together, and
 * its best. Filled by the run log (./run-log.ts) a stretch of play at a time.
 */
import { ENEMY_KINDS, WEAPON_IDS, type EnemyKind, type WeaponId } from '../config/balance';
import type { SlotFile, SlotId } from './slots';

export const STATS_KEY = 'son-nobet.stats.v1';

/** The plain numbers that add up from run to run. */
export const SUMS = [
  'playSec',
  'runs',
  'wins',
  'deaths',
  'walked',
  'damageDealt',
  'damageTaken',
  'xp',
  'shots',
  'hits',
  'crits',
  'dodges',
  'crates',
] as const;
export type Sum = (typeof SUMS)[number];
/** The best of one run. */
export const BESTS = ['time', 'kills', 'level'] as const;
export type Best = (typeof BESTS)[number];

export interface Totals {
  sums: Record<Sum, number>;
  kills: Record<EnemyKind, number>;
  /** Seconds each gun was in the hands. */
  gunSec: Record<WeaponId, number>;
  best: Record<Best, number>;
}

const zeros = <K extends string>(keys: readonly K[]): Record<K, number> => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

export const noTotals = (): Totals => ({ sums: zeros(SUMS), kills: zeros(ENEMY_KINDS), gunSec: zeros(WEAPON_IDS), best: zeros(BESTS) });

export function addTotals(a: Totals, b: Totals): Totals {
  const sum = <K extends string>(keys: readonly K[], x: Record<K, number>, y: Record<K, number>) =>
    Object.fromEntries(keys.map((k) => [k, x[k] + y[k]])) as Record<K, number>;
  return {
    sums: sum(SUMS, a.sums, b.sums),
    kills: sum(ENEMY_KINDS, a.kills, b.kills),
    gunSec: sum(WEAPON_IDS, a.gunSec, b.gunSec),
    best: Object.fromEntries(BESTS.map((k) => [k, Math.max(a.best[k], b.best[k])])) as Record<Best, number>,
  };
}

/** Accepts anything and returns valid totals; what it does not know is dropped. */
export function sanitizeTotals(raw: unknown): Totals {
  const part = <K extends string>(keys: readonly K[], v: unknown): Record<K, number> => {
    const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    return Object.fromEntries(
      keys.map((k) => {
        const n = r[k];
        return [k, typeof n === 'number' && Number.isFinite(n) ? Math.min(1e15, Math.max(0, n)) : 0];
      }),
    ) as Record<K, number>;
  };
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { sums: part(SUMS, r.sums), kills: part(ENEMY_KINDS, r.kills), gunSec: part(WEAPON_IDS, r.gunSec), best: part(BESTS, r.best) };
}

export const totalKills = (t: Totals): number => ENEMY_KINDS.reduce((n, k) => n + t.kills[k], 0);

/** The gun held longest; null before any was. */
export function favouriteGun(t: Totals): WeaponId | null {
  const gun = WEAPON_IDS.reduce((a, b) => (t.gunSec[b] > t.gunSec[a] ? b : a));
  return t.gunSec[gun] > 0 ? gun : null;
}

export class StatsStore {
  constructor(
    private readonly file: SlotFile,
    private slot: SlotId,
  ) {}

  open(slot: SlotId): void {
    this.slot = slot;
  }

  get(slot: SlotId = this.slot): Totals {
    return sanitizeTotals(this.file.read(slot));
  }

  add(gains: Totals): void {
    this.file.write(this.slot, addTotals(this.get(), gains));
  }

  erase(slot: SlotId): void {
    this.file.erase(slot);
  }
}
