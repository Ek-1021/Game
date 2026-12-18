/**
 * Every gameplay number lives here (spec §4). Tune by play-testing; keep the
 * shape stable so the simulation and tests read the same values.
 */

export type WeaponId = 'pistol' | 'rifle';
export type UpgradeId = WeaponId | 'hp' | 'move' | 'attackSpeed' | 'damage';
export type EnemyKind = 'walker' | 'spitter' | 'boss';

/** Card order. The rifle is offered only once it has replaced the pistol (see RIFLE_UNLOCK). */
export const UPGRADE_IDS: readonly UpgradeId[] = ['pistol', 'rifle', 'damage', 'attackSpeed', 'hp', 'move'];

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

/** What sets one gun apart from another. */
export interface WeaponDef {
  damage: number;
  /** Shots per second at level 1 with no bonuses. */
  fireRate: number;
  bulletSpeed: number;
  /** Metres a round flies before it fades out. */
  range: number;
  /** Rounds in a magazine. */
  magazine: number;
  /** Seconds an automatic reload takes (no upgrade changes it). */
  reloadSec: number;
  /** Muzzle position relative to the player, along the aim direction. */
  muzzleForward: number;
  /** Muzzle position relative to the player, to the right of the aim direction. */
  muzzleSide: number;
}

/** Bonuses one weapon level grants. */
export interface WeaponLevel {
  damagePct: number;
  attackSpeedPct: number;
}

export const PISTOL = {
  damage: 10,
  /** Shots per second at level 1 with no bonuses. */
  fireRate: 1.6,
  bulletSpeed: 34,
  /**
   * Metres a round flies before it fades out. The pistol is the short-range
   * starter: weapons added later reach farther. 9 m keeps the round's end
   * inside every screen shape (CAMERA.viewRadius is 10 m at the ground).
   */
  range: 9,
  /**
   * Rounds in a magazine: the in-game pistol is a Glock 17, whose standard
   * magazine holds 17 (us.glock.com). Eren asked for a realistic count (U5).
   */
  magazine: 17,
  /**
   * Seconds an automatic reload takes once the magazine is empty. Fixed:
   * attack speed upgrades do not shorten it. A little quicker than the rifle's.
   */
  reloadSec: 1.4,
  bulletRadius: 0.15,
  /** Metres a hit pushes a (non-boss) zombie back. */
  knockback: 0.25,
  /** Muzzle position relative to the player, along the aim direction. */
  muzzleForward: 0.75,
  /** Held in both hands in front of the chest: the muzzle is on the centre line. */
  muzzleSide: 0,
  /**
   * Height bullets fly at (m above the ground): the muzzle on the survivor
   * rig's aim pose. Props lower than this are shot over.
   */
  shotHeight: 1.34,
} as const;

/** Bonuses gained when reaching levels 2..10 (index 0 = level 2). */
export const PISTOL_LEVELS: readonly WeaponLevel[] = [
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

/**
 * The M4A1 Carbine (U3), Eren's second weapon. Golden rule: better than the
 * pistol in every way at every level (tests/sim/weapons.test.ts), only its
 * reload is a little slower. The standard M4A1 magazine holds 30 rounds
 * (Colt, FN America, TM 9-1005-319-10). Bullet height, radius and knockback
 * are the pistol's (PISTOL.shotHeight etc.): the rifle is held at the same
 * height on the survivor rig.
 */
export const RIFLE = {
  damage: 14,
  fireRate: 2.6,
  bulletSpeed: 44,
  /**
   * Past the edge of the screen on its narrow side (CAMERA.viewRadius is
   * 10 m): the rifle can hit zombies just before they come into view.
   */
  range: 12,
  magazine: 30,
  reloadSec: 1.6,
  /**
   * The muzzle of the shouldered rifle on the survivor rig (measured by
   * tests/render/rifle.test.ts): farther forward than the pistol's and to
   * the right of the centre line, as the butt sits in the right shoulder.
   */
  muzzleForward: 0.8,
  muzzleSide: 0.14,
} as const;

/** 1.5 times the pistol's percentage at each level (Eren: "%10 ise tüfekte %15"). */
export const RIFLE_LEVELS: readonly WeaponLevel[] = [
  { damagePct: 0.225, attackSpeedPct: 0.12 },
  { damagePct: 0.225, attackSpeedPct: 0.12 },
  { damagePct: 0.3, attackSpeedPct: 0.15 },
  { damagePct: 0.3, attackSpeedPct: 0.15 },
  { damagePct: 0.375, attackSpeedPct: 0.18 },
  { damagePct: 0.375, attackSpeedPct: 0.18 },
  { damagePct: 0.45, attackSpeedPct: 0.21 },
  { damagePct: 0.45, attackSpeedPct: 0.21 },
  { damagePct: 0.6, attackSpeedPct: 0.24 },
];

export const WEAPONS: Readonly<Record<WeaponId, WeaponDef>> = { pistol: PISTOL, rifle: RIFLE };
export const WEAPON_LEVELS: Readonly<Record<WeaponId, readonly WeaponLevel[]>> = {
  pistol: PISTOL_LEVELS,
  rifle: RIFLE_LEVELS,
};

/**
 * The "new weapon" card joins the level-up draw from this player level on,
 * while the pistol is still in the hands. How often it comes is its rarity's
 * (NEW_WEAPON_RARITY).
 */
export const RIFLE_UNLOCK = { minPlayerLevel: 5 } as const;

export const PASSIVES = {
  /** Flat max-HP gained at each level 1..10 (index 0 = level 1). */
  hpPerLevel: [20, 20, 25, 25, 30, 30, 35, 35, 40, 40] as readonly number[],
  movePct: 0.05,
  attackSpeedPct: 0.08,
  damagePct: 0.1,
} as const;

export const MAX_UPGRADE_LEVEL = 10;

/** Card rarities, most common first (U7). */
export const RARITIES = ['common', 'uncommon', 'rare', 'veryRare', 'epic', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

/**
 * Relative chance of a card of each rarity in a level-up draw: a card's
 * weight comes from its rarity alone. Very rare and epic hold no card yet
 * (ruling U7-2): they wait for the weapons and upgrades still to come.
 */
export const RARITY_WEIGHT: Readonly<Record<Rarity, number>> = {
  common: 30,
  uncommon: 22,
  rare: 16,
  veryRare: 10,
  epic: 6,
  legendary: 3,
};

/** The rarity of each upgrade card (ruling U7-1). First aid, the filler, counts as common. */
export const CARD_RARITY: Readonly<Record<UpgradeId, Rarity>> = {
  pistol: 'common',
  rifle: 'uncommon',
  damage: 'uncommon',
  attackSpeed: 'rare',
  hp: 'rare',
  move: 'rare',
};

/** The rarity of the card that brings a new gun the first time (ruling U7-1). */
export const NEW_WEAPON_RARITY: Readonly<Record<'rifle', Rarity>> = { rifle: 'legendary' };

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
  /** Height the spit leaves the mouth (m); it lands on the ground. */
  mouthHeight: number;
  /** Extra height at the top of its arc (m). Props under the arc are spat over. */
  arc: number;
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
  preferredMin: 5.5,
  preferredMax: 7,
  /** Spits from this close: 1.5 m inside the pistol's reach, so the survivor can answer first. */
  fireRange: 7.5,
  projectileSpeed: 10,
  projectileRange: 9.5,
  projectileRadius: 0.35,
  retreatFactor: 0.6,
  mouthHeight: 1.45,
  arc: 1.4,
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
export const SURGE = {
  atSecond: 30,
  base: 12,
  perMinute: 2,
  ringRadius: 11,
  /** A zombie whose ring spot is inside a block slides along the ring in steps this big (rad), this many each way. */
  slideStepRad: Math.PI / 24,
  slideSteps: 8,
} as const;

/** Visible ground around the player, in metres (x right, z down-screen). */
export interface ViewBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const SPAWN = {
  /** Spawn this far beyond the visible edge. */
  margin: 3,
  /** Zombies farther than relocateFactor × spawn distance are moved ahead of the player. */
  relocateFactor: 2.2,
  /** Hard cap on live enemies (performance). */
  maxAlive: 180,
  /** Chance a spawn is placed in the direction the player is walking. */
  aheadChance: 0.6,
  /** Half-angle (radians) of the "ahead" spawn cone. */
  aheadSpread: 1.2,
  /** Used until the renderer reports the real visible area. */
  defaultView: { minX: -15, maxX: 15, minZ: -14, maxZ: 10 } as ViewBox,
} as const;

export const ORBS = {
  maxCount: 400,
  magnetAccel: 45,
  magnetMaxSpeed: 20,
  /** A pulled orb's sideways speed (across its way on) dies out at this rate (per second), so it never circles. */
  magnetTurn: 10,
  /** Initial pop speed when an orb drops. */
  popSpeed: 1.6,
  /** Exponential slow-down of the pop (per second). */
  friction: 6,
  /** Collision radius against the city (m): about the gem's half width. */
  radius: 0.12,
  /** Share of the speed into a wall a loose orb keeps when it bounces off. */
  bounce: 0.5,
} as const;

/** What a broken supply crate gives (U2). The kind is rolled only when it breaks. */
export type LootKind = 'heal' | 'xp' | 'damage' | 'attackSpeed';
export const LOOT_KINDS: readonly LootKind[] = ['heal', 'xp', 'damage', 'attackSpeed'];
/** The loot kinds that are a timed boost. */
export type SupplyBoost = 'damage' | 'attackSpeed';
export const SUPPLY_BOOSTS: readonly SupplyBoost[] = ['damage', 'attackSpeed'];

/** Military supply crates (U2): one at a time, broken by rounds, loot taken by walking over it. */
export const CRATE = {
  /** The first crate drops at a random time in this window (s). */
  firstMinSec: 60,
  firstMaxSec: 90,
  /** The next one drops this long after the last one broke (s). */
  nextMinSec: 60,
  nextMaxSec: 90,
  /** When no spot was found, try again after this long (s). */
  retrySec: 1,
  /** Distance from the survivor a crate drops at (m). */
  minDist: 15,
  maxDist: 25,
  /** Free ground kept around the crate's box when it drops (m). */
  clearance: 0.6,
  hp: 40,
  /** Half length and half width of the crate's footprint, and its height (m): the model's. */
  halfLength: 0.6,
  halfWidth: 0.4,
  height: 0.7,
  /** The survivor takes loot within this distance (m). */
  pickupRadius: 0.9,
  /** Share of max health a heal gives back. */
  healFraction: 0.4,
  /** A damage or fire rate boost adds this share of the base (summed with the upgrades). */
  boostPct: 0.5,
  /** Seconds a boost lasts; the same boost again restarts it. */
  boostSec: 15,
} as const;

/**
 * Cheats (V3): reachable only with the Cheats setting on, from the pause menu.
 * Each press of + or − moves a value one step; a value may go below zero
 * (Eren: "fazla bastığımızda eksiye bile gitsin"), and the value in play
 * never goes below its floor.
 */
export const CHEATS = {
  /** One step of the damage cheat: a share of the base, summed with the upgrades. */
  damageStepPct: 0.5,
  /** One step of the fire rate cheat. */
  attackSpeedStepPct: 0.25,
  /** One step of the move speed cheat. */
  moveStepPct: 0.25,
  /** One step of the max health cheat (flat). */
  hpStep: 25,
  /** A percentage cheat stays within ± this (10 = ±1000%). */
  maxPct: 10,
  /** The max health cheat stays within ± this. */
  maxHpFlat: 1000,
  /** The values in play never go below these. */
  minDamage: 0,
  minMoveSpeed: 0,
  /** Share of the gun's base fire rate the rate never drops under (a gun that never fires would hang its cooldown). */
  minFireRateFactor: 0.1,
  minMaxHp: 1,
} as const;

/** Timings and steering constants for the simulation (not spec values). */
export const SIM = {
  /** How long a dead zombie stays for its fall animation. */
  corpseSec: 1.4,
  /** Pause after a melee swing before chasing again. */
  meleeRecoverSec: 0.35,
  /** Pause after a spit before moving again. */
  spitRecoverSec: 0.4,
  /** A new spitter waits this long before its first spit. */
  spitterFirstDelay: 0.5,
  /** A spit flies this far past the point it was aimed at (capped by range). */
  spitOvershoot: 2,
  /** Spit leaves the mouth this far in front of the spitter. */
  spitMouthForward: 0.4,
  /** Inside this distance with line of sight, zombies steer straight at the player. */
  directChaseRange: 5,
  /** Flow field refresh interval while the player changes cell. */
  flowIntervalSec: 0.15,
  /** Flow field window radius in cells. */
  flowRadiusCells: 40,
  relocateIntervalSec: 0.5,
  pruneIntervalSec: 5,
  /** Chunks kept around the player in the collision map. */
  pruneKeepChunks: 3,
  /** Surge zombies rise from the ground for this long before acting. */
  surgeEmergeSec: 0.7,
  /** Distance the boss walks per animation cycle (= walkerStride × BOSS.scale, so its
   *  feet keep pace with the ground); a footstep (camera shake) every half cycle. */
  bossStride: 3.4,
  /** Distance a zombie walks per animation cycle. */
  walkerStride: 1.3,
  /** Distance the survivor runs per animation cycle. */
  playerStride: 2.6,
  /** Hit flash fade rate (per second). */
  hitFlashDecay: 7,
  /** Knockback velocity decay (per second); total push = knockback distance. */
  knockbackRate: 10,
  /** Fraction of zombie–zombie overlap resolved per step. */
  overlapResolve: 0.5,
  /** The boss collides with the map as if this thin, so it fits city streets. */
  bossMapRadius: 0.6,
  /** Nearest candidates tested for line of sight when auto-aiming. */
  targetLosChecks: 6,
  /** Cell size of the enemy spatial hash. */
  hashCell: 2,
  /** Spawn tries per zombie before giving up for this step. */
  spawnAttempts: 12,
} as const;
