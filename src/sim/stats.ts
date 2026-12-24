import {
  AIM_TURN,
  ATTACHMENT_IDS,
  ATTACHMENTS,
  CHEATS,
  EXPLOSIVE_BULLETS,
  MAX_UPGRADE_LEVEL,
  MILITARY_DRUM,
  NAPALM,
  NIGHT,
  NORMAL_RULES,
  PASSIVES,
  PIERCE,
  PLAYER,
  SPEEDLOADER,
  STARTING_GUN,
  SUPPLY_BOOST,
  WEAPON_IDS,
  WEAPON_LEVELS,
  WEAPONS,
  type AttachmentId,
  type BlastDef,
  type RunRules,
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
  /** Rounds in the weapon's magazine (the military drum's 100 for the rifle that has it, Z4). */
  magazine: number;
  /** How it reloads: the whole magazine at once, or shell by shell (the shotgun, Z1). */
  reload: 'magazine' | 'shells';
  /** Seconds a reload takes: the magazine's, or one shell's (only the Speedloader changes it, A1). */
  reloadSec: number;
  /** Metres a round flies. */
  range: number;
  /** Rounds that leave the muzzle in one shot (the shotgun's pellets). */
  pellets: number;
  /** Full width of the pellets' cone (radians; 0 for a single round). */
  spread: number;
  /** Metres one whole shot pushes a zombie back (shared among its pellets). */
  knockback: number;
  /** Radians a second the aim turns at towards a new target (Z2). */
  turnRate: number;
  bulletSpeed: number;
  /** Muzzle position relative to the player, along the aim direction. */
  muzzleForward: number;
  /** To the right of the aim line (m). */
  muzzleSide: number;
  /** Zombies a round passes through before it stops (X3): Piercing, for a high-calibre gun only. */
  pierce: number;
  /** Metres from which XP orbs are pulled in (Y2: Pickup Range). */
  pickupRadius: number;
  /** What one point of orb XP is worth (1 = as dropped; Y2: XP Gain, and the night's bonus, Y7). */
  xpGain: number;
  /** Health healed per second while no hit has landed for a while (Y2: Regeneration). */
  regen: number;
  /** Chance, 0..1, that a blow that can be dodged misses the survivor (beta 1.1, A2). */
  dodge: number;
  /** Chance, 0..1, that a round or pellet that strikes deals CRIT.multiplier times its damage (A3). */
  critChance: number;
  /** What leaves the muzzle (beta 1.2): rounds, a rocket, or flames. */
  projectile: 'round' | 'rocket' | 'flame';
  /** The rocket's burst (B3), its radius grown by the gun's levels; null for a gun that fires no rockets. */
  blast: BlastDef | null;
  /** The flames (B4): how a puff grows and how long a scorched zombie burns, losing `burnTick` every `burnTickSec`. */
  flame: FlameStats | null;
  /** Explosive Bullets (B1), in force for the sniper in the hands: the burst a kill sets off and its share of the blow. */
  explosive: { damageShare: number; blast: BlastDef } | null;
  /** The Napalm Rocket (B3), in force for the rocket launcher in the hands: how long a fire lasts and what it bites each tick. */
  napalm: { sec: number; tickSec: number; tickDamage: number } | null;
  /** Litres one shot burns, for a gun fed from a tank (the flamethrower, B4); 0 for a magazine gun. */
  fuelPerShot: number;
}

/** The flames of the gun in the hands (B4), with the burn's bite in damage. */
export interface FlameStats {
  radiusStart: number;
  radiusEnd: number;
  burnSec: number;
  burnTickSec: number;
  /** Damage each tick of the burn takes: FlameDef.burnTickShare of the burst's damage. */
  burnTick: number;
}

/** The levels a run starts with: the character's starting gun at level 1, nothing else. */
export function initialLevels(startingGun: WeaponId = STARTING_GUN): UpgradeLevels {
  return {
    pistol: 0,
    rifle: 0,
    shotgun: 0,
    sniper: 0,
    minigun: 0,
    rocket: 0,
    flamethrower: 0,
    hp: 0,
    move: 0,
    attackSpeed: 0,
    damage: 0,
    piercing: 0,
    pickup: 0,
    xpGain: 0,
    regen: 0,
    range: 0,
    crit: 0,
    dodge: 0,
    [startingGun]: 1,
  };
}

/** No attachment taken. */
export function noAttachments(): Record<AttachmentId, boolean> {
  const out = {} as Record<AttachmentId, boolean>;
  for (const id of ATTACHMENT_IDS) out[id] = false;
  return out;
}

export const NO_ATTACHMENTS: Readonly<Record<AttachmentId, boolean>> = noAttachments();

/** The guns owned, in WEAPON_IDS order (one light and one heavy at most: Z3). */
export function ownedGuns(levels: UpgradeLevels): WeaponId[] {
  return WEAPON_IDS.filter((g) => levels[g] > 0);
}

/** The gun owned in a slot, if any (Z3). */
export function gunInSlot(levels: UpgradeLevels, slot: 'light' | 'heavy'): WeaponId | undefined {
  return WEAPON_IDS.find((g) => WEAPONS[g].slot === slot && levels[g] > 0);
}

/**
 * The gun a run falls back to: the heavy gun once owned, else the light one
 * (the starting pistol). Only the gun in the hands fires (U8).
 */
export function activeWeapon(levels: UpgradeLevels): WeaponId {
  return gunInSlot(levels, 'heavy') ?? gunInSlot(levels, 'light') ?? STARTING_GUN;
}

/** The highest level a gun reaches: 1 plus its level rows. */
export function gunMaxLevel(gun: WeaponId): number {
  return Math.min(MAX_UPGRADE_LEVEL, 1 + WEAPON_LEVELS[gun].length);
}

/**
 * True when an attachment is in force: taken, and its gun owned (Q2: it rests
 * while the gun is gone). One that fits no gun (Revive) is in force once taken;
 * whether a Revive is spent is the Run's to keep.
 */
export function attachmentActive(
  id: AttachmentId,
  levels: UpgradeLevels,
  attachments: Readonly<Record<AttachmentId, boolean>>,
): boolean {
  const gun = ATTACHMENTS[id].gun;
  return attachments[id] === true && (gun === null || levels[gun] > 0);
}

/** A chance kept within 0..1. */
function chance(p: number): number {
  return Math.max(0, Math.min(1, p));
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

export interface WeaponBonus {
  damagePct: number;
  attackSpeedPct: number;
  /** Pellets added to each shot. */
  pellets: number;
  /** Share of the base range added. */
  rangePct: number;
  /** Zombies added to what the gun's own rounds pass through (the sniper, B1). */
  pierce: number;
  /** Share of the base burst radius added (the rocket launcher, B3). */
  blastRadiusPct: number;
}

/** Total bonuses of a weapon at a level (level 1 = none). */
export function weaponBonus(weapon: WeaponId, level: number): WeaponBonus {
  const out: WeaponBonus = { damagePct: 0, attackSpeedPct: 0, pellets: 0, rangePct: 0, pierce: 0, blastRadiusPct: 0 };
  const lv = clampLevel(level);
  const rows = WEAPON_LEVELS[weapon];
  for (let l = 2; l <= lv; l++) {
    const row = rows[l - 2];
    if (!row) continue;
    out.damagePct += row.damagePct;
    out.attackSpeedPct += row.attackSpeedPct;
    out.pellets += row.pellets ?? 0;
    out.rangePct += row.rangePct ?? 0;
    out.pierce += row.pierce ?? 0;
    out.blastRadiusPct += row.blastRadiusPct ?? 0;
  }
  return out;
}

/**
 * Zombies a gun's rounds pass through (X3, B1), and what is left over past
 * PIERCE.max. Only a high-calibre gun pierces: the Piercing card's level, plus
 * the gun's own piercing (the sniper's: 1 at level 1, one more each level).
 * At most PIERCE.max; each zombie past it is `overflow`, which the sniper
 * turns into damage (PIERCE.overflowDamagePct each).
 */
export function pierceOf(gun: WeaponId, levels: UpgradeLevels): { pierce: number; own: number; card: number; overflow: number } {
  const def = WEAPONS[gun];
  if (!def.highCaliber) return { pierce: 0, own: 0, card: 0, overflow: 0 };
  const own = def.pierce > 0 && levels[gun] > 0 ? def.pierce + weaponBonus(gun, levels[gun]).pierce : 0;
  const card = PASSIVES.piercePerLevel * clampLevel(levels.piercing);
  const total = own + card;
  return { pierce: Math.min(PIERCE.max, total), own, card, overflow: Math.max(0, total - PIERCE.max) };
}

/** Total weapon bonuses for a pistol level (level 1 = none). */
export function pistolBonus(level: number): WeaponBonus {
  return weaponBonus('pistol', level);
}

/** Flat max HP granted by the hp passive at a level. */
export function hpBonus(level: number): number {
  let sum = 0;
  const lv = clampLevel(level);
  for (let i = 0; i < lv; i++) sum += PASSIVES.hpPerLevel[i] ?? 0;
  return sum;
}

/** Health per second the regen passive heals at a level (0 at level 0). */
export function regenAt(level: number): number {
  const lv = clampLevel(level);
  return lv > 0 ? (PASSIVES.regenPerLevel[lv - 1] ?? 0) : 0;
}

/** Timed boosts from supply crates, as fractions of the base (0.5 = +50%). */
export interface SupplyBonus {
  damagePct: number;
  attackSpeedPct: number;
  xpGainPct: number;
}

export const NO_SUPPLY: Readonly<SupplyBonus> = { damagePct: 0, attackSpeedPct: 0, xpGainPct: 0 };

/** The percentages of the boosts in force, from the seconds each has left. */
export function supplyBonus(boosts: Readonly<Record<SupplyBoost, number>>): SupplyBonus {
  const share = (k: SupplyBoost): number => (boosts[k] > 0 ? SUPPLY_BOOST[k].pct : 0);
  return { damagePct: share('damage'), attackSpeedPct: share('attackSpeed'), xpGainPct: share('xpGain') };
}

/** What a run's rules make of the base values: the survivor's health and every gun's damage, before any percentage. */
export type BaseRules = Pick<RunRules, 'maxHp' | 'damage'>;

/**
 * What the cheats add (V3): percentages of the base, summed with the upgrades
 * like any other boost, and flat max health. Amounts may be negative.
 */
export interface CheatBonus {
  damagePct: number;
  attackSpeedPct: number;
  movePct: number;
  maxHp: number;
  /** Y3: shares of the base pickup radius and of orb XP, and flat health per second. */
  pickupPct: number;
  xpGainPct: number;
  regen: number;
  /** beta 1.0 (Z2): a share of the gun's aim turn rate. */
  turnPct: number;
  /** beta 1.1 (A2-A4): a share of the gun's base range, and points (of 1) of dodge and crit chance. */
  rangePct: number;
  dodge: number;
  critChance: number;
}

export const NO_CHEAT: Readonly<CheatBonus> = {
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
};

/**
 * The player's values from the upgrade levels, any supply boost in force,
 * the gun in the hands (by default the best one owned; a gun not owned counts
 * as that one too), any cheat in force, and the run's rules (a challenge's own
 * health and damage, before any percentage).
 */
export function computeStats(
  levels: UpgradeLevels,
  supply: Readonly<SupplyBonus> = NO_SUPPLY,
  held: WeaponId = activeWeapon(levels),
  cheat: Readonly<CheatBonus> = NO_CHEAT,
  night = false,
  attachments: Readonly<Record<AttachmentId, boolean>> = NO_ATTACHMENTS,
  rules: Readonly<BaseRules> = NORMAL_RULES,
): PlayerStats {
  const id = levels[held] > 0 ? held : activeWeapon(levels);
  const def = WEAPONS[id];
  const weapon = weaponBonus(id, levels[id]);
  const pierce = pierceOf(id, levels);
  // A supply boost is one more percentage in the same sum (the user rule above).
  // So is a cheat; a negative sum can pull a value down only to its floor (CHEATS).
  // So is the sniper's piercing past its limit (B1).
  const damageBonus =
    weapon.damagePct +
    PASSIVES.damagePct * clampLevel(levels.damage) +
    supply.damagePct +
    cheat.damagePct +
    pierce.overflow * PIERCE.overflowDamagePct;
  const attackSpeedBonus =
    weapon.attackSpeedPct +
    PASSIVES.attackSpeedPct * clampLevel(levels.attackSpeed) +
    supply.attackSpeedPct +
    cheat.attackSpeedPct;
  const damage = Math.max(CHEATS.minDamage, def.damage * rules.damage * (1 + damageBonus));
  const fireRate = Math.max(def.fireRate * CHEATS.minFireRateFactor, def.fireRate * (1 + attackSpeedBonus));
  return {
    weapon: id,
    damage,
    fireRate,
    fireInterval: 1 / fireRate,
    // The gun's weight is one more percentage in the same sum (B6).
    moveSpeed: Math.max(
      CHEATS.minMoveSpeed,
      PLAYER.moveSpeed * (1 + PASSIVES.movePct * clampLevel(levels.move) + def.carryMovePct + cheat.movePct),
    ),
    maxHp: Math.max(CHEATS.minMaxHp, rules.maxHp + hpBonus(levels.hp) + cheat.maxHp),
    damageBonus,
    attackSpeedBonus,
    magazine:
      id === 'rifle' && attachmentActive('militaryDrum', levels, attachments) ? MILITARY_DRUM.magazine : def.magazine,
    reload: def.reload,
    reloadSec: def.reloadSec * (1 - speedloaderCut(id, levels, attachments)),
    // The gun's own range levels and the Range card are one sum (the user rule above).
    range: Math.max(
      def.range * CHEATS.minRangeFactor,
      def.range * (1 + weapon.rangePct + PASSIVES.rangePct * clampLevel(levels.range) + cheat.rangePct),
    ),
    pellets: def.pellets + weapon.pellets,
    spread: (def.spreadDeg * Math.PI) / 180,
    knockback: def.knockback,
    turnRate: AIM_TURN.baseRate * def.turnFactor * Math.max(CHEATS.minTurnFactor, 1 + cheat.turnPct),
    bulletSpeed: def.bulletSpeed,
    muzzleForward: def.muzzleForward,
    muzzleSide: def.muzzleSide,
    pierce: pierce.pierce,
    pickupRadius: Math.max(
      CHEATS.minPickupRadius,
      PLAYER.pickupRadius * (1 + PASSIVES.pickupPct * clampLevel(levels.pickup) + cheat.pickupPct),
    ),
    // The night's bonus (Y7) is one more share in the same sum.
    xpGain: Math.max(
      CHEATS.minXpGain,
      1 + PASSIVES.xpGainPct * clampLevel(levels.xpGain) + supply.xpGainPct + cheat.xpGainPct + (night ? NIGHT.xpBonusPct : 0),
    ),
    regen: Math.max(CHEATS.minRegen, regenAt(levels.regen) + cheat.regen),
    dodge: chance(PLAYER.dodge + PASSIVES.dodgePct * clampLevel(levels.dodge) + cheat.dodge),
    critChance: chance(PLAYER.critChance + PASSIVES.critPct * clampLevel(levels.crit) + cheat.critChance),
    projectile: def.projectile,
    blast: def.blast ? { ...def.blast, radius: def.blast.radius * (1 + weapon.blastRadiusPct) } : null,
    flame: def.flame
      ? {
          radiusStart: def.flame.radiusStart,
          radiusEnd: def.flame.radiusEnd,
          burnSec: def.flame.burnSec,
          burnTickSec: def.flame.burnTickSec,
          burnTick: damage * def.flame.burnTickShare,
        }
      : null,
    explosive: attachmentFor('explosiveBullets', id, levels, attachments)
      ? { damageShare: EXPLOSIVE_BULLETS.damageShare, blast: { ...EXPLOSIVE_BULLETS.blast } }
      : null,
    napalm: attachmentFor('napalm', id, levels, attachments)
      ? { sec: NAPALM.sec, tickSec: NAPALM.tickSec, tickDamage: damage * NAPALM.tickShare }
      : null,
    fuelPerShot: def.fuelPerShot,
  };
}

/** True when an attachment for `gun` is in force and that gun is the one in the hands. */
function attachmentFor(
  id: AttachmentId,
  gun: WeaponId,
  levels: UpgradeLevels,
  attachments: Readonly<Record<AttachmentId, boolean>>,
): boolean {
  return ATTACHMENTS[id].gun === gun && attachmentActive(id, levels, attachments);
}

/** The share the Speedloader takes off each shell's loading time (A1): only for the shotgun that has it. */
export function speedloaderCut(
  gun: WeaponId,
  levels: UpgradeLevels,
  attachments: Readonly<Record<AttachmentId, boolean>>,
): number {
  return gun === 'shotgun' && attachmentActive('speedloader', levels, attachments) ? SPEEDLOADER.reloadCut : 0;
}
