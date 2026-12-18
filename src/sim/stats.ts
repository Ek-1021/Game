import {
  CHEATS,
  CRATE,
  MAX_UPGRADE_LEVEL,
  PASSIVES,
  PLAYER,
  WEAPON_LEVELS,
  WEAPONS,
  type SupplyBoost,
  type UpgradeId,
  type WeaponId,
} from '../config/balance';

export type UpgradeLevels = Record<UpgradeId, number>;

export interface PlayerStats {
  /** The gun in the survivor's hands. */
  weapon: WeaponId;
  damage: number;
  /** Shots per second. */
  fireRate: number;
  /** Seconds between shots (1 / fireRate). */
  fireInterval: number;
  moveSpeed: number;
  maxHp: number;
  /** Sum of every damage percentage (weapon + passive). */
  damageBonus: number;
  /** Sum of every attack-speed percentage (weapon + passive). */
  attackSpeedBonus: number;
  /** Rounds in the weapon's magazine. */
  magazine: number;
  /** Seconds an automatic reload takes (no upgrade changes it). */
  reloadSec: number;
  /** Metres a round flies. */
  range: number;
  bulletSpeed: number;
  /** Muzzle position relative to the player, along the aim direction. */
  muzzleForward: number;
  /** To the right of the aim line (m). */
  muzzleSide: number;
  /** Zombies a round passes through before it stops (X3): Piercing, for a high-calibre gun only. */
  pierce: number;
}

export function initialLevels(): UpgradeLevels {
  return { pistol: 1, rifle: 0, hp: 0, move: 0, attackSpeed: 0, damage: 0, piercing: 0 };
}

/** The best gun owned: the rifle once taken, else the pistol. Only the gun in the hands fires (U8). */
export function activeWeapon(levels: UpgradeLevels): WeaponId {
  return levels.rifle > 0 ? 'rifle' : 'pistol';
}

/** User rule: percentages are summed first, then applied once to the base value. */
export function applyAdditivePct(base: number, pcts: readonly number[]): number {
  let sum = 0;
  for (const p of pcts) sum += p;
  return base * (1 + sum);
}

/** Upgrade levels outside 0..MAX_UPGRADE_LEVEL count as the nearest end. */
export function clampLevel(level: number): number {
  return Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(level)));
}

/** Total bonuses of a weapon at a level (level 1 = none). */
export function weaponBonus(weapon: WeaponId, level: number): { damagePct: number; attackSpeedPct: number } {
  let damagePct = 0;
  let attackSpeedPct = 0;
  const lv = clampLevel(level);
  const rows = WEAPON_LEVELS[weapon];
  for (let l = 2; l <= lv; l++) {
    const row = rows[l - 2];
    if (!row) continue;
    damagePct += row.damagePct;
    attackSpeedPct += row.attackSpeedPct;
  }
  return { damagePct, attackSpeedPct };
}

/** Total weapon bonuses for a pistol level (level 1 = none). */
export function pistolBonus(level: number): { damagePct: number; attackSpeedPct: number } {
  return weaponBonus('pistol', level);
}

/** Flat max HP granted by the hp passive at a level. */
export function hpBonus(level: number): number {
  let sum = 0;
  const lv = clampLevel(level);
  for (let i = 0; i < lv; i++) sum += PASSIVES.hpPerLevel[i] ?? 0;
  return sum;
}

/** Timed boosts from supply crates, as fractions of the base (0.5 = +50%). */
export interface SupplyBonus {
  damagePct: number;
  attackSpeedPct: number;
}

export const NO_SUPPLY: Readonly<SupplyBonus> = { damagePct: 0, attackSpeedPct: 0 };

/** The percentages of the boosts in force, from the seconds each has left. */
export function supplyBonus(boosts: Readonly<Record<SupplyBoost, number>>): SupplyBonus {
  return {
    damagePct: boosts.damage > 0 ? CRATE.boostPct : 0,
    attackSpeedPct: boosts.attackSpeed > 0 ? CRATE.boostPct : 0,
  };
}

/**
 * What the cheats add (V3): percentages of the base, summed with the upgrades
 * like any other boost, and flat max health. Amounts may be negative.
 */
export interface CheatBonus {
  damagePct: number;
  attackSpeedPct: number;
  movePct: number;
  maxHp: number;
}

export const NO_CHEAT: Readonly<CheatBonus> = { damagePct: 0, attackSpeedPct: 0, movePct: 0, maxHp: 0 };

/**
 * The player's values from the upgrade levels, any supply boost in force,
 * the gun in the hands (by default the best one owned; a gun not owned counts
 * as that one too) and any cheat in force.
 */
export function computeStats(
  levels: UpgradeLevels,
  supply: Readonly<SupplyBonus> = NO_SUPPLY,
  held: WeaponId = activeWeapon(levels),
  cheat: Readonly<CheatBonus> = NO_CHEAT,
): PlayerStats {
  const id = levels[held] > 0 ? held : activeWeapon(levels);
  const def = WEAPONS[id];
  const weapon = weaponBonus(id, levels[id]);
  // A supply boost is one more percentage in the same sum (the user rule above).
  // So is a cheat; a negative sum can pull a value down only to its floor (CHEATS).
  const damageBonus =
    weapon.damagePct + PASSIVES.damagePct * clampLevel(levels.damage) + supply.damagePct + cheat.damagePct;
  const attackSpeedBonus =
    weapon.attackSpeedPct +
    PASSIVES.attackSpeedPct * clampLevel(levels.attackSpeed) +
    supply.attackSpeedPct +
    cheat.attackSpeedPct;
  const damage = Math.max(CHEATS.minDamage, def.damage * (1 + damageBonus));
  const fireRate = Math.max(def.fireRate * CHEATS.minFireRateFactor, def.fireRate * (1 + attackSpeedBonus));
  return {
    weapon: id,
    damage,
    fireRate,
    fireInterval: 1 / fireRate,
    moveSpeed: Math.max(CHEATS.minMoveSpeed, PLAYER.moveSpeed * (1 + PASSIVES.movePct * clampLevel(levels.move) + cheat.movePct)),
    maxHp: Math.max(CHEATS.minMaxHp, PLAYER.maxHp + hpBonus(levels.hp) + cheat.maxHp),
    damageBonus,
    attackSpeedBonus,
    magazine: def.magazine,
    reloadSec: def.reloadSec,
    range: def.range,
    bulletSpeed: def.bulletSpeed,
    muzzleForward: def.muzzleForward,
    muzzleSide: def.muzzleSide,
    pierce: def.highCaliber ? PASSIVES.piercePerLevel * clampLevel(levels.piercing) : 0,
  };
}
