/**
 * Cheats (V3): what the cheat panel in the pause menu changes. Pure state and
 * arithmetic; the Run applies it (Run.cheat* methods), the stats screen lists
 * it as a source of its own. Reachable only with the Cheats setting on; turning
 * the setting off takes every cheat out of force (Run.resetCheats).
 *
 * Every numeric cheat moves one step per press, either way, and may go below
 * zero; the value in play is floored in computeStats (CHEATS.min*).
 */
import { CHEATS } from '../config/balance';
import type { CheatBonus } from './stats';

/** The numeric cheats, each a +/− row of the panel. */
export type CheatStat = 'damage' | 'fireRate' | 'moveSpeed' | 'maxHp';

export const CHEAT_STATS: readonly CheatStat[] = ['damage', 'fireRate', 'moveSpeed', 'maxHp'];

export interface CheatState {
  /** Shares of the base (0.5 = +50%), summed with the upgrades. */
  damagePct: number;
  attackSpeedPct: number;
  movePct: number;
  /** Flat max health. */
  maxHp: number;
  /** The magazine never empties, so the gun never reloads. */
  infiniteAmmo: boolean;
}

export function noCheats(): CheatState {
  return { damagePct: 0, attackSpeedPct: 0, movePct: 0, maxHp: 0, infiniteAmmo: false };
}

/** The field of CheatState a numeric cheat moves, its step and its limit. */
const STAT_FIELD: Readonly<Record<CheatStat, { field: 'damagePct' | 'attackSpeedPct' | 'movePct' | 'maxHp'; step: number; limit: number }>> = {
  damage: { field: 'damagePct', step: CHEATS.damageStepPct, limit: CHEATS.maxPct },
  fireRate: { field: 'attackSpeedPct', step: CHEATS.attackSpeedStepPct, limit: CHEATS.maxPct },
  moveSpeed: { field: 'movePct', step: CHEATS.moveStepPct, limit: CHEATS.maxPct },
  maxHp: { field: 'maxHp', step: CHEATS.hpStep, limit: CHEATS.maxHpFlat },
};

/** The amount a numeric cheat adds now (a share of the base, or flat health for maxHp). */
export function cheatAmount(c: Readonly<CheatState>, stat: CheatStat): number {
  return c[STAT_FIELD[stat].field];
}

/** True when the numeric cheat is a share of the base (shown as a percentage). */
export function isPctCheat(stat: CheatStat): boolean {
  return stat !== 'maxHp';
}

/**
 * Moves a numeric cheat `steps` steps (negative = down) within its limit and
 * returns how much it actually moved. Steps are counted in whole multiples so
 * repeated presses never drift (0.25 × 3 − 0.25 × 3 is exactly 0).
 */
export function stepCheat(c: CheatState, stat: CheatStat, steps: number): number {
  const { field, step, limit } = STAT_FIELD[stat];
  const before = c[field];
  const count = Math.round(before / step) + Math.trunc(steps);
  const maxCount = Math.floor(limit / step + 1e-9);
  const next = Math.max(-maxCount, Math.min(maxCount, count)) * step;
  c[field] = Object.is(next, -0) ? 0 : next;
  return c[field] - before;
}

/** What the cheats in force add to the player's values. */
export function cheatBonus(c: Readonly<CheatState>): CheatBonus {
  return { damagePct: c.damagePct, attackSpeedPct: c.attackSpeedPct, movePct: c.movePct, maxHp: c.maxHp };
}

/** True when any cheat is in force (god mode is the Run's `invulnerable`). */
export function anyCheat(c: Readonly<CheatState>): boolean {
  return c.damagePct !== 0 || c.attackSpeedPct !== 0 || c.movePct !== 0 || c.maxHp !== 0 || c.infiniteAmmo;
}

/** How far a numeric cheat may go either way (a share of the base, or flat health). */
export function cheatLimit(stat: CheatStat): number {
  const { step, limit } = STAT_FIELD[stat];
  return Math.floor(limit / step + 1e-9) * step;
}
