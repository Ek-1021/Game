/**
 * Every gameplay number lives here (spec §4). Tune by play-testing; keep the
 * shape stable so the simulation and tests read the same values.
 */

export type UpgradeId = 'pistol' | 'hp' | 'move' | 'attackSpeed' | 'damage';
export type EnemyKind = 'walker' | 'spitter' | 'boss';

export const UPGRADE_IDS: readonly UpgradeId[] = ['pistol', 'damage', 'attackSpeed', 'hp', 'move'];

export const RUN = {
  /** Seconds until the boss appears. */
  bossTimeSec: 600,
  /** Fixed simulation step. */
  fixedDt: 1 / 60,
} as const;

export const PLAYER = {
  maxHp: 100,
  moveSpeed: 5.0,
  radius: 0.4,
  /** Orbs inside this radius are pulled toward the player. */
  pickupRadius: 2.2,
  /** Orbs inside this radius are collected. */
  collectRadius: 0.55,
  /** Invulnerability after taking damage. */
  iframesSec: 0.4,
} as const;

export const PISTOL = {
  damage: 10,
  /** Shots per second at level 1 with no bonuses. */
  fireRate: 1.6,
  bulletSpeed: 34,
  range: 18,
  bulletRadius: 0.15,
  /** Metres a hit pushes a (non-boss) zombie back. */
  knockback: 0.25,
  /** Muzzle position relative to the player, along the aim direction. */
  muzzleForward: 0.75,
} as const;

/** Bonuses gained when reaching levels 2..10 (index 0 = level 2). */
export const PISTOL_LEVELS: readonly { damagePct: number; attackSpeedPct: number }[] = [
  { damagePct: 0.15, attackSpeedPct: 0.08 },
  { damagePct: 0.15, attackSpeedPct: 0.08 },
  { damagePct: 0.2, attackSpeedPct: 0.1 },
  { damagePct: 0.2, attackSpeedPct: 0.1 },
  { damagePct: 0.25, attackSpeedPct: 0.12 },
  { damagePct: 0.25, attackSpeedPct: 0.12 },
  { damagePct: 0.3, attackSpeedPct: 0.14 },
  { damagePct: 0.3, attackSpeedPct: 0.14 },
  { damagePct: 0.4, attackSpeedPct: 0.16 },
];

export const PASSIVES = {
  /** Flat max-HP gained at each level 1..10 (index 0 = level 1). */
  hpPerLevel: [20, 20, 25, 25, 30, 30, 35, 35, 40, 40] as readonly number[],
  movePct: 0.05,
  attackSpeedPct: 0.08,
  damagePct: 0.1,
} as const;

export const MAX_UPGRADE_LEVEL = 10;

/** Relative chance of a card appearing in a level-up draw. */
export const UPGRADE_WEIGHTS: Readonly<Record<UpgradeId, number>> = {
  pistol: 30,
  damage: 22,
  attackSpeed: 18,
  hp: 16,
  move: 14,
};

/** The first-aid card restores this fraction of max HP. */
export const HEAL_FRACTION = 0.3;

export const XP_VALUE: Readonly<Record<EnemyKind, number>> = {
  walker: 1,
  spitter: 3,
  boss: 0,
};

/** XP needed to go from level L to L + 1 is base + perLevel * (L - 1). */
export const XP_CURVE = { base: 5, perLevel: 3 } as const;

export interface EnemyDef {
  hp: number;
  speed: number;
  /** Per-individual speed variation (fraction). */
  speedJitter: number;
  /** Collision radius in metres (already includes scale). */
  radius: number;
  /** Visual scale of the model. */
  scale: number;
  /** Distance (centre to centre) at which a melee attack starts. */
  attackRange: number;
  /** Distance at the end of the windup within which the hit lands. */
  hitReach: number;
  windup: number;
  damage: number;
  cooldown: number;
  /** 0 = full knockback, 1 = immune. */
  knockbackResist: number;
  scalesWithTime: boolean;
}

export interface SpitterDef extends EnemyDef {
  preferredMin: number;
  preferredMax: number;
  /** Starts a spit when the player is closer than this and visible. */
  fireRange: number;
  projectileSpeed: number;
  projectileRange: number;
  projectileRadius: number;
  /** Speed multiplier when backing away. */
  retreatFactor: number;
}

export const WALKER: EnemyDef = {
  hp: 20,
  speed: 2.4,
  speedJitter: 0.1,
  radius: 0.38,
  scale: 1,
  attackRange: 1.1,
  hitReach: 1.5,
  windup: 0.45,
  damage: 10,
  cooldown: 1.0,
  knockbackResist: 0,
  scalesWithTime: true,
};

export const SPITTER: SpitterDef = {
  hp: 16,
  speed: 2.0,
  speedJitter: 0.1,
  radius: 0.38,
  scale: 1,
  attackRange: 0,
  hitReach: 0,
  windup: 0.7,
  damage: 12,
  cooldown: 3.0,
  knockbackResist: 0,
  scalesWithTime: true,
  preferredMin: 7,
  preferredMax: 10,
  fireRange: 11,
  projectileSpeed: 10,
  projectileRange: 13,
  projectileRadius: 0.35,
  retreatFactor: 0.6,
};

export const BOSS: EnemyDef = {
  hp: 2200,
  speed: 1.9,
  speedJitter: 0,
  radius: 0.38 * 2.6,
  scale: 2.6,
  attackRange: 2.4,
  hitReach: 2.9,
  windup: 0.6,
  damage: 30,
  cooldown: 1.4,
  knockbackResist: 1,
  scalesWithTime: false,
};

export const ENEMIES: Readonly<Record<EnemyKind, EnemyDef>> = {
  walker: WALKER,
  spitter: SPITTER,
  boss: BOSS,
};

/** Enemies spawned at minute m get hp × (1 + hpPerMin·m), damage × (1 + dmgPerMin·m). */
export const SCALING = { hpPerMin: 0.18, dmgPerMin: 0.08 } as const;

export interface SpawnRow {
  targetAlive: number;
  perSec: number;
  spitterShare: number;
}

/** Index = elapsed whole minutes (0..9). */
export const SPAWN_TABLE: readonly SpawnRow[] = [
  { targetAlive: 6, perSec: 0.8, spitterShare: 0 },
  { targetAlive: 14, perSec: 1.2, spitterShare: 0.08 },
  { targetAlive: 22, perSec: 1.6, spitterShare: 0.12 },
  { targetAlive: 30, perSec: 1.9, spitterShare: 0.15 },
  { targetAlive: 38, perSec: 2.2, spitterShare: 0.18 },
  { targetAlive: 46, perSec: 2.5, spitterShare: 0.2 },
  { targetAlive: 54, perSec: 2.8, spitterShare: 0.22 },
  { targetAlive: 62, perSec: 3.1, spitterShare: 0.24 },
  { targetAlive: 70, perSec: 3.4, spitterShare: 0.25 },
  { targetAlive: 80, perSec: 3.8, spitterShare: 0.25 },
];

export const BOSS_PHASE_SPAWN: SpawnRow = { targetAlive: 30, perSec: 1.0, spitterShare: 0.15 };

/** A ring of zombies at second 30 of every minute: base + perMinute · minute. */
export const SURGE = { atSecond: 30, base: 12, perMinute: 2, ringRadius: 11 } as const;

export const SPAWN = {
  /** Spawn this far beyond the visible edge. */
  margin: 3,
  /** Zombies farther than relocateFactor × spawn distance are moved ahead of the player. */
  relocateFactor: 2.2,
  /** Hard cap on live enemies (performance). */
  maxAlive: 180,
} as const;

export const ORBS = {
  maxCount: 400,
  magnetAccel: 45,
  magnetMaxSpeed: 20,
} as const;

export const ENEMY_SEPARATION = {
  /** Push strength between overlapping zombies. */
  strength: 6,
} as const;
