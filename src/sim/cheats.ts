/**
 * Cheats (V3): what the cheat panel in the pause menu changes. Pure state and
 * arithmetic; the Run applies it (Run.cheat* methods), the stats screen lists
 * it as a source of its own. Reachable only with the Cheats setting on; turning
 * the setting off takes every cheat out of force (Run.resetCheats).
 *
 * Every numeric cheat moves one step per press, either way, and may go below
 * zero; the value in play is floored in computeStats (CHEATS.min*).
 */
import { CHEATS, ENEMY_KINDS, type EnemyKind } from '../config/balance';
import type { CheatBonus } from './stats';

/**
 * The numeric cheats, each a +/− row of the panel (pickup, XP gain and regen for
 * the passives of 0.9v, Y3; turn speed for the aim turn rate of beta 1.0, Z2;
 * range, crit and dodge for the passives of beta 1.1, A2-A4).
 */
export type CheatStat =
  | 'damage'
  | 'fireRate'
  | 'turnSpeed'
  | 'range'
  | 'crit'
  | 'moveSpeed'
  | 'maxHp'
  | 'dodge'
  | 'pickup'
  | 'xpGain'
  | 'regen';

export const CHEAT_STATS: readonly CheatStat[] = [
  'damage',
  'fireRate',
  'turnSpeed',
  'range',
  'crit',
  'moveSpeed',
  'maxHp',
  'dodge',
  'pickup',
  'xpGain',
  'regen',
];

export interface CheatState {
  /** Shares of the base (0.5 = +50%), summed with the upgrades. */
  damagePct: number;
  attackSpeedPct: number;
  movePct: number;
  /** Flat max health. */
  maxHp: number;
  /** Shares of the base pickup radius and of orb XP. */
  pickupPct: number;
  xpGainPct: number;
  /** Flat health per second. */
  regen: number;
  /** beta 1.0 (Z2): a share of the gun's aim turn rate. */
  turnPct: number;
  /** beta 1.1 (A4): a share of the gun's base range. */
  rangePct: number;
  /** beta 1.1 (A2, A3): points (of 1) added to the dodge and crit chances. */
  dodge: number;
  critChance: number;
  /** The magazine never empties, so the gun never reloads. */
  infiniteAmmo: boolean;
  /** Y4: simulation speed, one of CHEATS.gameSpeeds (1 = as normal). */
  gameSpeed: number;
  /** Y4: shares added to how often crates drop, to the Tank's slam area and to the spit's speed. */
  crateRatePct: number;
  tankSlamPct: number;
  spitSpeedPct: number;
  /** Y4: each kind of zombie's health, damage, move speed and attack speed, as shares added. */
  enemies: Record<EnemyKind, EnemyCheat>;
  /** Y4: an Exploder's blast kills whatever the survivor's health (not through god mode). */
  exploderOneShot: boolean;
  /** Y4: a Runner on the run is all but invisible until it attacks. */
  runnerStealth: boolean;
}

/** The numeric cheats of one kind of zombie (Y4). */
export type EnemyCheatStat = 'hp' | 'damage' | 'speed' | 'attackSpeed';
export const ENEMY_CHEAT_STATS: readonly EnemyCheatStat[] = ['hp', 'damage', 'speed', 'attackSpeed'];

/** Shares added to one kind of zombie's values (0 = as it would be). */
export type EnemyCheat = Record<EnemyCheatStat, number>;

/**
 * The values each kind's cheat panel offers: all four, but the Exploder has
 * no attack to speed up (it bursts the moment it is close), so no attack speed.
 */
export function enemyCheatStats(kind: EnemyKind): readonly EnemyCheatStat[] {
  return kind === 'exploder' ? ENEMY_CHEAT_STATS.filter((s) => s !== 'attackSpeed') : ENEMY_CHEAT_STATS;
}

/** The cheats of the Game group that move by steps (Y4). */
export type SpecialCheat = 'crateRate' | 'tankSlam' | 'spitSpeed';
const SPECIAL_FIELD: Readonly<Record<SpecialCheat, 'crateRatePct' | 'tankSlamPct' | 'spitSpeedPct'>> = {
  crateRate: 'crateRatePct',
  tankSlam: 'tankSlamPct',
  spitSpeed: 'spitSpeedPct',
};

function noEnemyCheats(): Record<EnemyKind, EnemyCheat> {
  return Object.fromEntries(ENEMY_KINDS.map((k) => [k, { hp: 0, damage: 0, speed: 0, attackSpeed: 0 }])) as Record<EnemyKind, EnemyCheat>;
}

export function noCheats(): CheatState {
  return {
    damagePct: 0,
    attackSpeedPct: 0,
    movePct: 0,
    maxHp: 0,
    pickupPct: 0,
    xpGainPct: 0,
    regen: 0,
    turnPct: 0,
    rangePct: 0,
    dodge: 0,
    critChance: 0,
    infiniteAmmo: false,
    gameSpeed: 1,
    crateRatePct: 0,
    tankSlamPct: 0,
    spitSpeedPct: 0,
    enemies: noEnemyCheats(),
    exploderOneShot: false,
    runnerStealth: false,
  };
}

/**
 * Moves `value` by `steps` whole steps within [min, max] and returns the new
 * value. Steps are counted in whole multiples so repeated presses never drift
 * (0.25 × 3 − 0.25 × 3 is exactly 0).
 */
function stepWithin(value: number, steps: number, step: number, min: number, max: number): number {
  const count = Math.round(value / step) + Math.trunc(steps);
  const lo = Math.ceil(min / step - 1e-9);
  const hi = Math.floor(max / step + 1e-9);
  const next = Math.max(lo, Math.min(hi, count)) * step;
  return Object.is(next, -0) ? 0 : next;
}

type NumericField =
  | 'damagePct'
  | 'attackSpeedPct'
  | 'turnPct'
  | 'rangePct'
  | 'critChance'
  | 'movePct'
  | 'maxHp'
  | 'dodge'
  | 'pickupPct'
  | 'xpGainPct'
  | 'regen';

/** The field of CheatState a numeric cheat moves, its step and its limit. */
const STAT_FIELD: Readonly<Record<CheatStat, { field: NumericField; step: number; limit: number }>> = {
  damage: { field: 'damagePct', step: CHEATS.damageStepPct, limit: CHEATS.maxPct },
  fireRate: { field: 'attackSpeedPct', step: CHEATS.attackSpeedStepPct, limit: CHEATS.maxPct },
  turnSpeed: { field: 'turnPct', step: CHEATS.turnStepPct, limit: CHEATS.maxPct },
  range: { field: 'rangePct', step: CHEATS.rangeStepPct, limit: CHEATS.maxPct },
  crit: { field: 'critChance', step: CHEATS.critStep, limit: CHEATS.maxChance },
  dodge: { field: 'dodge', step: CHEATS.dodgeStep, limit: CHEATS.maxChance },
  moveSpeed: { field: 'movePct', step: CHEATS.moveStepPct, limit: CHEATS.maxPct },
  maxHp: { field: 'maxHp', step: CHEATS.hpStep, limit: CHEATS.maxHpFlat },
  pickup: { field: 'pickupPct', step: CHEATS.pickupStepPct, limit: CHEATS.maxPct },
  xpGain: { field: 'xpGainPct', step: CHEATS.xpGainStepPct, limit: CHEATS.maxPct },
  regen: { field: 'regen', step: CHEATS.regenStep, limit: CHEATS.maxRegenFlat },
};

/** The amount a numeric cheat adds now (a share of the base, or flat units for maxHp and regen). */
export function cheatAmount(c: Readonly<CheatState>, stat: CheatStat): number {
  return c[STAT_FIELD[stat].field];
}

/**
 * True when the numeric cheat is shown as a percentage: a share of the base, or
 * points of a chance (crit and dodge, A2/A3).
 */
export function isPctCheat(stat: CheatStat): boolean {
  return stat !== 'maxHp' && stat !== 'regen';
}

/**
 * Moves a numeric cheat `steps` steps (negative = down) within its limit and
 * returns how much it actually moved. Steps are counted in whole multiples so
 * repeated presses never drift (0.25 × 3 − 0.25 × 3 is exactly 0).
 */
export function stepCheat(c: CheatState, stat: CheatStat, steps: number): number {
  const { field, step, limit } = STAT_FIELD[stat];
  const before = c[field];
  c[field] = stepWithin(before, steps, step, -limit, limit);
  return c[field] - before;
}

/** How far one kind of zombie's cheat may go: [lowest, highest] share added. */
export function enemyCheatRange(stat: EnemyCheatStat): readonly [number, number] {
  return [CHEATS.enemyMinPct[stat], CHEATS.enemyMaxPct];
}

/** Moves one kind of zombie's cheat `steps` steps; returns how much it moved. */
export function stepEnemyCheat(c: CheatState, kind: EnemyKind, stat: EnemyCheatStat, steps: number): number {
  const before = c.enemies[kind][stat];
  const [min, max] = enemyCheatRange(stat);
  c.enemies[kind][stat] = stepWithin(before, steps, CHEATS.enemyStepPct, min, max);
  return c.enemies[kind][stat] - before;
}

/** What one kind of zombie's value is multiplied by now (1 = untouched; never below 0). */
export function enemyFactor(c: Readonly<CheatState>, kind: EnemyKind, stat: EnemyCheatStat): number {
  return Math.max(0, 1 + c.enemies[kind][stat]);
}

/** The share a step cheat of the Game group adds now. */
export function specialAmount(c: Readonly<CheatState>, cheat: SpecialCheat): number {
  return c[SPECIAL_FIELD[cheat]];
}

/** How far a step cheat of the Game group may go: [lowest, highest] share added. */
export function specialRange(): readonly [number, number] {
  return [CHEATS.specialMinPct, CHEATS.specialMaxPct];
}

/** Moves a step cheat of the Game group `steps` steps; returns how much it moved. */
export function stepSpecial(c: CheatState, cheat: SpecialCheat, steps: number): number {
  const field = SPECIAL_FIELD[cheat];
  const before = c[field];
  c[field] = stepWithin(before, steps, CHEATS.specialStepPct, CHEATS.specialMinPct, CHEATS.specialMaxPct);
  return c[field] - before;
}

/** What the step cheat multiplies its value by now (crates dropping, the slam's radius, the spit's speed). */
export function specialFactor(c: Readonly<CheatState>, cheat: SpecialCheat): number {
  return 1 + specialAmount(c, cheat);
}

/** What the cheats in force add to the player's values. */
export function cheatBonus(c: Readonly<CheatState>): CheatBonus {
  return {
    damagePct: c.damagePct,
    attackSpeedPct: c.attackSpeedPct,
    movePct: c.movePct,
    maxHp: c.maxHp,
    pickupPct: c.pickupPct,
    xpGainPct: c.xpGainPct,
    regen: c.regen,
    turnPct: c.turnPct,
    rangePct: c.rangePct,
    dodge: c.dodge,
    critChance: c.critChance,
  };
}

/** True when any cheat is in force (god mode is the Run's `invulnerable`). */
export function anyCheat(c: Readonly<CheatState>): boolean {
  return (
    CHEAT_STATS.some((stat) => cheatAmount(c, stat) !== 0) ||
    c.infiniteAmmo ||
    c.gameSpeed !== 1 ||
    c.crateRatePct !== 0 ||
    c.tankSlamPct !== 0 ||
    c.spitSpeedPct !== 0 ||
    c.exploderOneShot ||
    c.runnerStealth ||
    ENEMY_KINDS.some((k) => ENEMY_CHEAT_STATS.some((s) => c.enemies[k][s] !== 0))
  );
}

/** How far a numeric cheat may go either way (a share of the base, or flat units). */
export function cheatLimit(stat: CheatStat): number {
  const { step, limit } = STAT_FIELD[stat];
  return Math.floor(limit / step + 1e-9) * step;
}
