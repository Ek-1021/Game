/**
 * Every gameplay number lives here (spec §4). Tune by play-testing; keep the
 * shape stable so the simulation and tests read the same values.
 */

export type WeaponId = 'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'minigun' | 'rocket' | 'flamethrower';
/**
 * Every gun in the game, in the order lists show them (the stats screen, the
 * cheat panel): the four of beta 1.2 in the order Eren gave them.
 */
export const WEAPON_IDS: readonly WeaponId[] = ['pistol', 'rifle', 'shotgun', 'sniper', 'minigun', 'rocket', 'flamethrower'];
/**
 * The two inventory slots (beta 1.0, Z3): the survivor carries at most one
 * light gun and one heavy gun. Eren: "Aynı anda sadece 2 silaha sahip
 * olabileceğiz. Bir hafif silah, bir de ağır silah."
 */
export type GunSlot = 'light' | 'heavy';
export const GUN_SLOTS: readonly GunSlot[] = ['light', 'heavy'];
/** The gun every run starts with, in the light slot. */
export const STARTING_GUN: WeaponId = 'pistol';
export type UpgradeId =
  | WeaponId
  | 'hp'
  | 'move'
  | 'attackSpeed'
  | 'damage'
  | 'piercing'
  | 'pickup'
  | 'xpGain'
  | 'regen'
  | 'range'
  | 'crit'
  | 'dodge';
export type EnemyKind = 'walker' | 'spitter' | 'runner' | 'tank' | 'exploder' | 'boss';
/** Every kind of zombie, in the order they first come in a run (the cheat panel lists them so). */
export const ENEMY_KINDS: readonly EnemyKind[] = ['walker', 'spitter', 'runner', 'exploder', 'tank', 'boss'];

/**
 * Card order. A gun's level card is offered only while it is owned (its own
 * card brings it first, from NEW_GUN_UNLOCK); piercing only once a high-calibre
 * gun is owned (X3). The three passives of 0.9v (Y2) come next, then the three
 * of beta 1.1 (A2-A4).
 */
export const UPGRADE_IDS: readonly UpgradeId[] = [
  'pistol',
  'rifle',
  'shotgun',
  'sniper',
  'minigun',
  'rocket',
  'flamethrower',
  'damage',
  'attackSpeed',
  'hp',
  'move',
  'piercing',
  'pickup',
  'xpGain',
  'regen',
  'range',
  'crit',
  'dodge',
];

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
  /**
   * The survivor's own chance to dodge a blow (beta 1.1, A2), before any card.
   * Eren: "base dodge yüzdeliği bulunacak %5 veya %1". 5%: a dodge now and then
   * from the first minute, so the mechanic is seen before its card comes.
   */
  dodge: 0.05,
  /** The survivor's own chance of a critical hit (A3), before any card: 5%, as dodge, for the same reason. */
  critChance: 0.05,
} as const;

/**
 * Critical hits (beta 1.1, A3). Eren: "her bir ayrı hasar için zar atılsın ...
 * eğer tutarsa normalde vereceği hasarın 2 katını versin. Son hasarın 2 katından
 * bahsediyorum." Each round or pellet that strikes rolls on its own; a crit
 * doubles the damage it deals there, after every boost and the falloff.
 *
 * Crit orbs (Eren): a zombie killed by a critical hit drops one for certain, any
 * other kill drops one as often as the survivor's crit chance says. It stands in
 * for the zombie's plain orb and holds `orbXp` times its XP, before XP Gain. With
 * a chance c that is at least 2c − c² of the kills: about a tenth more XP from
 * the start, 80% more with the Critical Hit card full. Kills per second do not
 * raise the share, so the minigun gets no more out of it than the pistol, and a
 * level's price rises with every level.
 */
export const CRIT = { multiplier: 2, orbXp: 2 } as const;

/**
 * Dodging (A2): which blows can be dodged. Eren: "Tank'ın ve Exploder'ın verdiği
 * hasarlar kaçınılmaz olacak. Çünkü onlar alan hasarı ve patlama hasarı üzerine
 * kurulu." So the Tank's slam and an Exploder's blast always land; a zombie's
 * swing (the Giant's too) and spit can be dodged.
 */
export const DODGE = { unavoidable: ['slam', 'blast'] as readonly string[] } as const;

/** What sets one gun apart from another. */
export interface WeaponDef {
  /** The inventory slot it takes (Z3): one light gun and one heavy gun at most. */
  slot: GunSlot;
  /** Damage of one round; of one pellet for a gun that fires several (`pellets`). */
  damage: number;
  /** Shots per second at level 1 with no bonuses. */
  fireRate: number;
  bulletSpeed: number;
  /** Metres a round flies before it fades out. */
  range: number;
  /** Rounds in a magazine (shells in the tube for the shotgun). */
  magazine: number;
  /**
   * How it reloads, by itself once empty: the whole magazine at once, or one
   * shell after another (the shotgun, Z1).
   */
  reload: 'magazine' | 'shells';
  /** Seconds a reload takes: the whole magazine's, or one shell's (no upgrade changes it). */
  reloadSec: number;
  /** Rounds that leave the muzzle in one shot: 1, or a shotgun's pellets (Z1). */
  pellets: number;
  /** Full width of the cone the pellets spread over (degrees; 0 for a single round). */
  spreadDeg: number;
  /** Metres one shot pushes a (non-boss) zombie back: shared among the pellets that strike. */
  knockback: number;
  /**
   * How fast the gun turns from one aim to the next, as a share of AIM_TURN.baseRate
   * (Z2): 1 for the pistol, less for heavier guns. Eren: "Bu dönme hızı biraz silahın
   * büyüklüğü ve ağırlığı ile ilgili."
   */
  turnFactor: number;
  /**
   * How much the gun in the hands slows the soldier (B6), as a fraction of his move
   * speed: 0 for the pistol, more negative for heavier guns. One more percentage
   * in the move-speed sum (the user rule in stats.ts). Eren: "Aynı mantığı movement
   * speed için de uygulayacağız ... Tabanca yavaşlatmayan olsun. Diğer silahlar
   * tabancaya referans alınarak hareket hızını düşürecek."
   */
  carryMovePct: number;
  /** Muzzle position relative to the player, along the aim direction. */
  muzzleForward: number;
  /** Muzzle position relative to the player, to the right of the aim direction. */
  muzzleSide: number;
  /**
   * A high-calibre gun (X3): only its rounds pierce (the Piercing passive).
   * Eren decides it for each new gun ("yeni silahlar eklerken sorarsın").
   */
  highCaliber: boolean;
  /**
   * What leaves the muzzle (beta 1.2): rounds (one, or a shotgun's pellets), a
   * rocket that bursts where it strikes, or flames that scorch everything they
   * touch and set it burning.
   */
  projectile: 'round' | 'rocket' | 'flame';
  /**
   * Zombies its own rounds pass through at level 1, before any card: the
   * sniper's own piercing (B1), 0 for every other gun. See PIERCE.
   */
  pierce: number;
  /** A rocket's burst (B3); null for a gun that fires no rockets. */
  blast: BlastDef | null;
  /** A flamethrower's flames (B4); null for a gun that fires none. */
  flame: FlameDef | null;
  /**
   * Height its rounds, rocket or flames fly at (m above the ground): the muzzle
   * on the survivor rig's aim pose. SHOT_HEIGHT for every gun held at the
   * chest; the rocket leaves the tube on the soldier's shoulder (beta 1.2), higher.
   * Props lower than this are shot over. Aim lines are checked at SHOT_HEIGHT
   * for every gun, so a higher flight never meets a prop the check let through.
   */
  flightHeight: number;
  /**
   * Litres one shot burns, for a gun fed from a fuel tank (the flamethrower,
   * B4): its `magazine` counts the shots a full tank holds, and the screen
   * shows litres. 0 for a gun that fires rounds from a magazine.
   */
  fuelPerShot: number;
}

/**
 * A burst (the rocket's, B3; the Explosive Bullets', B1): every zombie within
 * `radius` metres of the burst takes damage, the full amount at its middle
 * and `edgeShare` of it at its edge, straight down in between, and is pushed
 * away from the middle by up to `knockback` metres. It never harms the soldier.
 */
export interface BlastDef {
  radius: number;
  edgeShare: number;
  knockback: number;
}

/**
 * Flames (B4): each shot sends a burst of flame puffs over the gun's cone
 * (`pellets` of them, `spreadDeg` wide). A puff grows from `radiusStart` at
 * the muzzle to `radiusEnd` at the end of the range and scorches every zombie
 * it touches, once a shot however many puffs reach it; walls stop it, zombies
 * do not. A zombie it scorches burns for `burnSec`, losing `burnTickShare` of
 * the shot's damage every `burnTickSec`. Burning does not stack (Eren: "Yakma
 * hasarı birikmeyecek ama düzenli tik boyunca hasar verecek"): a new scorch
 * starts the burn again from its full length, at the larger of the two
 * amounts.
 */
export interface FlameDef {
  radiusStart: number;
  radiusEnd: number;
  burnSec: number;
  burnTickSec: number;
  burnTickShare: number;
}

/** Bonuses one weapon level grants. */
export interface WeaponLevel {
  damagePct: number;
  attackSpeedPct: number;
  /** Pellets added to each shot (the shotgun's levels, beta 1.0 Q3). */
  pellets?: number;
  /** Share of the base range added (the shotgun's and the sniper's levels). */
  rangePct?: number;
  /** Zombies added to what the gun's own rounds pass through (the sniper's levels, B1). */
  pierce?: number;
  /** Share of the base burst radius added (the rocket launcher's levels, B3). */
  blastRadiusPct?: number;
}

export const PISTOL = {
  slot: 'light',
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
  reload: 'magazine',
  reloadSec: 1.4,
  pellets: 1,
  spreadDeg: 0,
  bulletRadius: 0.15,
  /** Metres a hit pushes a (non-boss) zombie back. */
  knockback: 0.25,
  /** The lightest gun turns fastest: the base rate itself, no penalty (Eren: "Tabanca için hiçbir cezası olmayacak"). */
  turnFactor: 1,
  carryMovePct: 0,
  /** Muzzle position relative to the player, along the aim direction. */
  muzzleForward: 0.75,
  /** Held in both hands in front of the chest: the muzzle is on the centre line. */
  muzzleSide: 0,
  /** Piercing does nothing for the pistol (X3, Eren: "tabancada çalışmayacak"). */
  highCaliber: false,
  projectile: 'round',
  pierce: 0,
  blast: null,
  flame: null,
  fuelPerShot: 0,
  /**
   * Height aim lines are checked at (m above the ground), for every gun: the
   * muzzle of a gun held at the chest on the survivor rig's aim pose.
   */
  shotHeight: 1.34,
  flightHeight: 1.34,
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
  slot: 'heavy',
  damage: 14,
  fireRate: 2.6,
  bulletSpeed: 44,
  /**
   * Past the edge of the screen on its narrow side (CAMERA.viewRadius is
   * 10 m): the rifle can hit zombies just before they come into view.
   */
  range: 12,
  magazine: 30,
  reload: 'magazine',
  reloadSec: 1.6,
  pellets: 1,
  spreadDeg: 0,
  knockback: 0.25,
  /** The slowest to turn (Eren: "Tüfekte bu birazcık azalacak"): 0.6 of the base, 180° in about 0.44 s. */
  turnFactor: 0.6,
  carryMovePct: -0.06,
  /**
   * The muzzle of the shouldered rifle on the survivor rig (measured by
   * tests/render/rifle.test.ts): farther forward than the pistol's and to
   * the right of the centre line, as the butt sits in the right shoulder.
   */
  muzzleForward: 0.8,
  muzzleSide: 0.14,
  /** Its rounds pierce with the Piercing passive (X3). */
  highCaliber: true,
  projectile: 'round',
  pierce: 0,
  blast: null,
  flame: null,
  fuelPerShot: 0,
  flightHeight: PISTOL.shotHeight,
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

/**
 * The Combat Shotgun (beta 1.0, Z1): a pump-action 12 gauge, heavy, very rare.
 * Eren: fewer rounds than the pistol ("mesela 8 gibi"), slower to fire than the
 * pistol and the rifle, a cone of pellets, a short reach, and a long reload one
 * shell at a time. Real-world grounding: a standard 2¾" 12-gauge 00 buckshot
 * shell holds 9 pellets (Remington's and Federal's 9-pellet 00 loads); the
 * Mossberg 590 is sold with an 8-shot tube. A real buckshot pattern opens
 * only about an inch per yard (Shooting Illustrated, "Buckshot Basics"), some
 * 1.6° in all, which on this screen would look like one round: the game's
 * cone is opened to 14° so the spread reads as a cone, as Eren asked
 * ("koni şeklinde saçma olarak yayılacak").
 */
export const SHOTGUN = {
  slot: 'heavy',
  /** One pellet's damage: 54 for a shot that lands all nine. */
  damage: 6,
  /** Pump-action: one shot a second, slower than the pistol (1.6) and the rifle (2.6). */
  fireRate: 1,
  bulletSpeed: 40,
  /** Short: inside the pistol's 9 m and the rifle's 12 m. */
  range: 6.5,
  magazine: 8,
  reload: 'shells',
  /** Each shell; eight take 4 s, against the pistol's 1.4 s and the rifle's 1.6 s magazines. */
  reloadSec: 0.5,
  pellets: 9,
  spreadDeg: 14,
  /** A whole shot pushes three times as hard as a pistol round. */
  knockback: 0.75,
  /** Between the two (Eren: "pompalıda tüfeğe göre biraz daha hızlı dönsün ama tabancadan yavaş"): 180° in about 0.35 s. */
  turnFactor: 0.75,
  carryMovePct: -0.03,
  /** Shouldered like the rifle, a longer gun held more bladed: where the posed model's muzzle is (tests/render/shotgun.test.ts). */
  muzzleForward: 0.97,
  muzzleSide: 0.16,
  /**
   * Its pellets pierce with the Piercing card, each on its own (beta 1.1, A1).
   * Eren first ruled it out ("piercing geliştirmesi bu silahla uyumlu olmayacak"),
   * then changed his mind: "Başta olmasın demiştim ama fikir değiştirdim, artık olsun."
   */
  highCaliber: true,
  projectile: 'round',
  pierce: 0,
  blast: null,
  flame: null,
  fuelPerShot: 0,
  flightHeight: PISTOL.shotHeight,
} as const;

/**
 * The shotgun's level bonuses (levels 2..10), unlike the other guns' (Eren,
 * Q3): "her levelde artacağı özellikler: hasar, saçma sayısı, menzili. Not:
 * maksimumda bile menzili çok artmasın. Çok minik bir güçlendirme. Ama hasar
 * artış eğrisi çok yüksek olsun. Klasik pompalı mantığı." So no fire rate.
 * - Damage: each step bigger than the last, +440% in all (×5.4 at level 10,
 *   against the pistol's ×3.2 and the rifle's ×4.3).
 * - Pellets: one more at levels 3, 5, 7, 9 and 10, 14 in all.
 * - Range: +1% a level, +9% in all (6.5 m to about 7.1 m).
 * At level 10 a full hit deals about as much a second, reloads counted, as
 * the rifle at level 10 (both about 300), but only up close.
 */
export const SHOTGUN_LEVELS: readonly WeaponLevel[] = [
  { damagePct: 0.2, attackSpeedPct: 0, pellets: 0, rangePct: 0.01 },
  { damagePct: 0.25, attackSpeedPct: 0, pellets: 1, rangePct: 0.01 },
  { damagePct: 0.3, attackSpeedPct: 0, pellets: 0, rangePct: 0.01 },
  { damagePct: 0.35, attackSpeedPct: 0, pellets: 1, rangePct: 0.01 },
  { damagePct: 0.4, attackSpeedPct: 0, pellets: 0, rangePct: 0.01 },
  { damagePct: 0.5, attackSpeedPct: 0, pellets: 1, rangePct: 0.01 },
  { damagePct: 0.6, attackSpeedPct: 0, pellets: 0, rangePct: 0.01 },
  { damagePct: 0.75, attackSpeedPct: 0, pellets: 1, rangePct: 0.01 },
  { damagePct: 1.05, attackSpeedPct: 0, pellets: 1, rangePct: 0.01 },
];

/**
 * The guns of beta 1.2, placed by the orders Eren gave, which hold at every
 * level 1–10 between guns at the same level (tests/sim/gun-order.test.ts):
 * - fire rate: minigun > M4A1 > flamethrower > Glock 17 > shotgun > sniper > rocket launcher;
 * - range: sniper > rocket launcher > M4A1 > minigun > Glock 17 > shotgun > flamethrower;
 * - magazine (shots a fill holds): minigun > flamethrower > M4A1 (even with its 100-round
 *   drum) > Glock 17 > shotgun > sniper > rocket launcher;
 * - turn speed: Glock 17 > shotgun > M4A1 > sniper > rocket launcher > flamethrower > minigun,
 *   and the weight on the soldier's move speed in the same order (B6, Eren: "en çok düşüren silah
 *   ise minigun olsun");
 * - one round's damage: the sniper's the highest, the rocket's a little under it.
 * Every gun is heavy: the light slot keeps only the pistol.
 */

/**
 * The Sniper Rifle (B1, epic). Eren: "Single bullet'ta en yüksek hasarı veren
 * silah bu olsun. Ve baya yüksek hasar verecek. Menzili en fazla olan silah da
 * bu olacak. Magazine kapasitesi 5 yada 10 arasında kaldım. Saldırı hızı ise
 * en yavaşı." 5 rounds: the shotgun holds 8 and must hold more (his magazine
 * order). 20 m reaches the zombies as they come round the edge of the screen
 * (they appear SPAWN.margin beyond it).
 */
export const SNIPER = {
  slot: 'heavy',
  damage: 58,
  /** One shot every two seconds: under the shotgun's one a second, over the rocket launcher's. */
  fireRate: 0.5,
  bulletSpeed: 70,
  range: 20,
  magazine: 5,
  reload: 'magazine',
  reloadSec: 2.4,
  pellets: 1,
  spreadDeg: 0,
  knockback: 0.6,
  turnFactor: 0.5,
  carryMovePct: -0.09,
  /** The muzzle of the shouldered sniper on the survivor rig (tests/render/new-guns.test.ts). */
  muzzleForward: 1.24,
  muzzleSide: 0.15,
  /** Its rounds pierce, with the card and with its own piercing (Eren: "Delme hasarı roket atar ve alev makinesi hariç diğer kartlarda işlensin"). */
  highCaliber: true,
  projectile: 'round',
  /** Eren: "kendi base piercing +1'i var. Ve her yükseltmede bu deliciliği artıyor." */
  pierce: 1,
  blast: null,
  flame: null,
  fuelPerShot: 0,
  flightHeight: PISTOL.shotHeight,
} as const;

/**
 * The sniper's levels (2..10). Eren: "Ana büyük oranda artan şey hasarı. Onun
 * yanında her seviyede artı bir şekilde piercing, küçük küçük dozlarda da range
 * ve attack speed." Damage +400% in all (×5), one zombie more to pass through
 * each level (10 at level 10), +2% fire rate and +1% range a level.
 */
export const SNIPER_LEVELS: readonly WeaponLevel[] = [
  { damagePct: 0.25, attackSpeedPct: 0.02, rangePct: 0.01, pierce: 1 },
  { damagePct: 0.3, attackSpeedPct: 0.02, rangePct: 0.01, pierce: 1 },
  { damagePct: 0.35, attackSpeedPct: 0.02, rangePct: 0.01, pierce: 1 },
  { damagePct: 0.4, attackSpeedPct: 0.02, rangePct: 0.01, pierce: 1 },
  { damagePct: 0.45, attackSpeedPct: 0.02, rangePct: 0.01, pierce: 1 },
  { damagePct: 0.5, attackSpeedPct: 0.02, rangePct: 0.01, pierce: 1 },
  { damagePct: 0.5, attackSpeedPct: 0.02, rangePct: 0.01, pierce: 1 },
  { damagePct: 0.55, attackSpeedPct: 0.02, rangePct: 0.01, pierce: 1 },
  { damagePct: 0.7, attackSpeedPct: 0.02, rangePct: 0.01, pierce: 1 },
];

/**
 * The Minigun (B2, legendary). Eren: "muazzam seviyede ateş hızı, magazine
 * kapasitesi (500 belki ama emin değilim) ama hasarı küçük, aşşırı hantal ve
 * reload süresi en uzun olan. Dönüşü de çok yavaş." 7 a round, under the
 * pistol's 10, at eleven rounds a second; its 500 rounds last 45 s of firing,
 * then the longest reload. Heavy to carry and the slowest to turn (B6).
 * Measured with the kiting bot given the gun at the start (24 seeds, 620 s;
 * docs/handover/tasks-2026-12-21b.md, B-16): at 5 a round it killed a median
 * of 179 zombies against the rifle's 268, held back by the slow turn and the
 * weight Eren asked for; at 7 it kills 265, the rifle's level, both legendary.
 */
export const MINIGUN = {
  slot: 'heavy',
  damage: 7,
  fireRate: 11,
  bulletSpeed: 40,
  /** Between the M4A1's 12 m and the pistol's 9 m (Eren's range order). */
  range: 10.5,
  magazine: 500,
  reload: 'magazine',
  reloadSec: 6,
  pellets: 1,
  spreadDeg: 0,
  knockback: 0.12,
  turnFactor: 0.3,
  carryMovePct: -0.18,
  /** Held in both hands at the right side of the chest, the barrels out front (tests/render/new-guns.test.ts). */
  muzzleForward: 0.8,
  muzzleSide: 0.21,
  highCaliber: true,
  projectile: 'round',
  pierce: 0,
  blast: null,
  flame: null,
  fuelPerShot: 0,
  flightHeight: PISTOL.shotHeight,
} as const;

/** The minigun's levels (2..10): damage +300% in all (×4) and +5% fire rate a level (+45%). */
export const MINIGUN_LEVELS: readonly WeaponLevel[] = [
  { damagePct: 0.2, attackSpeedPct: 0.05 },
  { damagePct: 0.25, attackSpeedPct: 0.05 },
  { damagePct: 0.3, attackSpeedPct: 0.05 },
  { damagePct: 0.3, attackSpeedPct: 0.05 },
  { damagePct: 0.35, attackSpeedPct: 0.05 },
  { damagePct: 0.35, attackSpeedPct: 0.05 },
  { damagePct: 0.4, attackSpeedPct: 0.05 },
  { damagePct: 0.4, attackSpeedPct: 0.05 },
  { damagePct: 0.45, attackSpeedPct: 0.05 },
];

/**
 * The Rocket Launcher (B3, legendary). Eren: "Magazin kapasitesi 1. Reload
 * süresi ortalama. Hasarı ise Sniper'dan biraz düşük ama alan hasarı veriyor."
 * The rocket bursts on the first zombie it strikes (Eren: "Roket ilk çarptığı
 * zombide patlıyor"), on a wall, on the crate, or at the end of its range;
 * every zombie in the burst takes the damage, less towards its edge. Its own
 * damage is 50/58 of the sniper's at every level (both levels add the same).
 * 2.5 s to reload sits in the middle of the other guns' reloads.
 */
export const ROCKET = {
  slot: 'heavy',
  damage: 50,
  /** The slowest: a rocket every 2.8 s; with one rocket in the tube the reload counts too. */
  fireRate: 0.36,
  /** Slow enough to see it fly. */
  bulletSpeed: 16,
  range: 15,
  magazine: 1,
  reload: 'magazine',
  reloadSec: 2.5,
  pellets: 1,
  spreadDeg: 0,
  /** The burst pushes, not the rocket. */
  knockback: 0,
  turnFactor: 0.42,
  carryMovePct: -0.12,
  /** On the right shoulder, the tube out in front (tests/render/new-guns.test.ts). */
  muzzleForward: 0.87,
  muzzleSide: 0.17,
  /** The card does not reach it (Eren: "roket atar ve alev makinesi hariç", it strikes an area anyway). */
  highCaliber: false,
  projectile: 'rocket',
  pierce: 0,
  /**
   * 3 m at level 1, 4.8 m at level 10; half the damage at the edge. Measured
   * with the kiting bot given the gun at the start (48 seeds, 620 s; B-16): a
   * 2.5 m burst killed a mean of 193 zombies against the rifle's 243, 3 m kills
   * 226, 3.5 m 239; 3 m keeps the tenth level's burst within 5 m.
   */
  blast: { radius: 3, edgeShare: 0.5, knockback: 1.2 },
  flame: null,
  fuelPerShot: 0,
  /** The tube rests on the soldier's right shoulder: the rocket leaves it higher than a round (tests/render/new-guns.test.ts). */
  flightHeight: 1.56,
} as const;

/**
 * The rocket launcher's levels (2..10). Eren: "Her yükseltmesinde de hasarı ve
 * patlama alanı büyüyor. Menzil, saldırı hızı falan hiçbir şey değişmesin o
 * ikisi dışında." The sniper's damage steps (so it stays a little under the
 * sniper at every level) and the burst's radius +60% in all.
 */
export const ROCKET_LEVELS: readonly WeaponLevel[] = [
  { damagePct: 0.25, attackSpeedPct: 0, blastRadiusPct: 0.05 },
  { damagePct: 0.3, attackSpeedPct: 0, blastRadiusPct: 0.05 },
  { damagePct: 0.35, attackSpeedPct: 0, blastRadiusPct: 0.06 },
  { damagePct: 0.4, attackSpeedPct: 0, blastRadiusPct: 0.06 },
  { damagePct: 0.45, attackSpeedPct: 0, blastRadiusPct: 0.07 },
  { damagePct: 0.5, attackSpeedPct: 0, blastRadiusPct: 0.07 },
  { damagePct: 0.5, attackSpeedPct: 0, blastRadiusPct: 0.08 },
  { damagePct: 0.55, attackSpeedPct: 0, blastRadiusPct: 0.08 },
  { damagePct: 0.7, attackSpeedPct: 0, blastRadiusPct: 0.08 },
];

/**
 * The Flamethrower (B4, epic). Eren: "base olarak kendisi alev atacak mermi
 * yerine. Alevler alan hasar vuracak ve yakacak ... Magazine sayısı olmayacak
 * ama tank litre birimi olacak." Two bursts of flame a second over a 28° cone,
 * 4.5 m out: each scorches every zombie it reaches for 7 and sets it burning
 * (FLAMETHROWER.flame). The 18-litre tank feeds 180 bursts, more than the
 * M4A1's drum holds rounds (Eren's magazine order); refilling it takes 3 s.
 */
export const FLAMETHROWER = {
  slot: 'heavy',
  /** A burst's damage to each zombie it reaches. */
  damage: 7,
  fireRate: 2,
  /** How fast a puff of flame flies out. */
  bulletSpeed: 9,
  /** The shortest reach (Eren's range order). */
  range: 4.5,
  /** Bursts a full tank feeds: 18 litres at fuelPerShot each. */
  magazine: 180,
  reload: 'magazine',
  reloadSec: 3,
  /** Puffs of flame in a burst, spread over the cone. */
  pellets: 5,
  spreadDeg: 28,
  knockback: 0,
  turnFactor: 0.36,
  carryMovePct: -0.15,
  /** The wand held out in front of the right side in both hands, the nozzle out front (tests/render/new-guns.test.ts). */
  muzzleForward: 0.73,
  muzzleSide: 0.26,
  /** Flames are not rounds: the card does not reach it (Eren). */
  highCaliber: false,
  projectile: 'flame',
  pierce: 0,
  blast: null,
  /** A burn of 3 s, a fifth of the burst's damage every half second: 120% of it in all. */
  flame: { radiusStart: 0.25, radiusEnd: 0.9, burnSec: 3, burnTickSec: 0.5, burnTickShare: 0.2 },
  fuelPerShot: 0.1,
  flightHeight: PISTOL.shotHeight,
} as const;

/**
 * The flamethrower's levels (2..10): damage +250% in all, and the fire rate
 * 1.25 times the pistol's steps (the rifle's are 1.5 times), so it stays
 * between the two at every level (Eren's fire-rate order).
 */
export const FLAMETHROWER_LEVELS: readonly WeaponLevel[] = [
  { damagePct: 0.15, attackSpeedPct: 0.1 },
  { damagePct: 0.2, attackSpeedPct: 0.1 },
  { damagePct: 0.25, attackSpeedPct: 0.125 },
  { damagePct: 0.25, attackSpeedPct: 0.125 },
  { damagePct: 0.3, attackSpeedPct: 0.15 },
  { damagePct: 0.3, attackSpeedPct: 0.15 },
  { damagePct: 0.3, attackSpeedPct: 0.175 },
  { damagePct: 0.35, attackSpeedPct: 0.175 },
  { damagePct: 0.4, attackSpeedPct: 0.2 },
];

/**
 * Piercing's limit (B1, Eren's answer of 2026-12-21): a round passes through
 * at most `max` zombies; for the sniper, whose own piercing and the card's add
 * up, every zombie beyond that adds `overflowDamagePct` to its damage instead
 * (Eren: "Artı 10 piercing'den sonrası her eklenen piercing'de %10'luk hasar
 * artışına neden olsun. Piercing yerine"), in the same sum as every damage
 * percentage.
 */
export const PIERCE = { max: 10, overflowDamagePct: 0.1 } as const;

/**
 * Damage falls off as a round flies (beta 1.0, Z7), for every gun's
 * rounds and every pellet but the rocket. Eren: "Mermiler mesafe aldıkça çok minik ama çok minik ... hasarları
 * düşsün. Yani maksimum menzildeyken maksimum %20'lik falan bir azalma olsun."
 * Straight down from the muzzle to −15% at the end of the range: kept under
 * his rough 20% because he stressed "çok minik" three times; half-way out a
 * round still deals 92.5%. The rocket loses nothing on its way (Eren:
 * "Roketatarın menzil ile birlikte hasar düşmesi olmasın kaldır onu"); only
 * its burst is weaker towards the edge (BlastDef.edgeShare).
 */
export const DAMAGE_FALLOFF = { atMaxRange: 0.15 } as const;

export const WEAPONS: Readonly<Record<WeaponId, WeaponDef>> = {
  pistol: PISTOL,
  rifle: RIFLE,
  shotgun: SHOTGUN,
  sniper: SNIPER,
  minigun: MINIGUN,
  rocket: ROCKET,
  flamethrower: FLAMETHROWER,
};
export const WEAPON_LEVELS: Readonly<Record<WeaponId, readonly WeaponLevel[]>> = {
  pistol: PISTOL_LEVELS,
  rifle: RIFLE_LEVELS,
  shotgun: SHOTGUN_LEVELS,
  sniper: SNIPER_LEVELS,
  minigun: MINIGUN_LEVELS,
  rocket: ROCKET_LEVELS,
  flamethrower: FLAMETHROWER_LEVELS,
};

/**
 * How fast a gun turns its aim onto a new target (Z2): radians a second at a
 * turnFactor of 1 (the pistol). Eren: "Bu döndürme hızı belli bir referans
 * değerde olacak." 12 rad/s turns the pistol round 180° in about a quarter of
 * a second. A shot leaves only once the aim is on the target (see
 * `aimTolerance`), so a heavy gun fires a moment later at a new target.
 */
export const AIM_TURN = {
  baseRate: 12,
  /** Fired when the aim is within this much of the line to the target, beside the target's own width (radians). */
  minTolerance: 0.03,
  /**
   * Aiming by hand there is no target to measure: the gun fires once it is
   * within this of the stick's direction (radians, about 6°).
   */
  manualTolerance: 0.1,
} as const;

/**
 * A new gun's card joins the level-up draw from this player level on. How
 * often it comes is its rarity's (NEW_WEAPON_RARITY), less while the slot it
 * would take is full (INVENTORY.fullSlotWeight).
 */
export const NEW_GUN_UNLOCK = { minPlayerLevel: 5 } as const;

/**
 * Level a new gun starts at, from its card or the cheat panel (W1): each gun
 * levels up on its own, so the M4A1 starts here however far the pistol got.
 */
export const NEW_GUN_LEVEL = 1;

export const PASSIVES = {
  /** Flat max-HP gained at each level 1..10 (index 0 = level 1). */
  hpPerLevel: [20, 20, 25, 25, 30, 30, 35, 35, 40, 40] as readonly number[],
  movePct: 0.05,
  attackSpeedPct: 0.08,
  damagePct: 0.1,
  /** Zombies a high-calibre round passes through per Piercing level (X3; Eren: level 1 = 1 … level 10 = 10). */
  piercePerLevel: 1,
  /**
   * Pickup Range (Y2): the radius XP orbs are pulled in from grows by this
   * share per level (2.2 m, 4.84 m at level 10). Crate loot is not pulled.
   */
  pickupPct: 0.12,
  /** XP Gain (Y2): each orb gives this share more XP per level (+60% at level 10). */
  xpGainPct: 0.06,
  /**
   * Regeneration (Y2): health per second at each level 1..10 (index 0 =
   * level 1). Eren: weak early, decent late, never overpowered: 6 health a
   * minute at level 1, 120 at level 10.
   */
  regenPerLevel: [0.1, 0.2, 0.3, 0.45, 0.6, 0.8, 1.0, 1.3, 1.6, 2.0] as readonly number[],
  /** Regeneration stops for this long after a hit, so it never outheals a zombie in melee. */
  regenPauseSec: 3,
  /**
   * Range (beta 1.1, A4): every gun's range grows by this share of its base per
   * level, +30% at level 10, summed with the shotgun's own range levels. Eren:
   * "çok abartma ... Bir anda combat shotgun sniper'a dönmesin ... %40, %50 belki.
   * Emin değilim". At +30% the shotgun reaches about 9.2 m at level 10, the
   * pistol's base reach and still its shortest gun; +40% would take it to 9.9 m,
   * past the pistol's, and the rifle's rounds to 16.8 m, far off the screen.
   */
  rangePct: 0.03,
  /**
   * Critical hit chance per level (A3): +5 points, 55% in all at level 10. A crit
   * doubles the damage after every percentage is summed, so unlike the Damage
   * card it does not thin out as the other boosts pile up: rare, a rank above
   * Damage (uncommon), as Eren first thought ("Rare olarak düşünüyorum").
   */
  critPct: 0.05,
  /**
   * Dodge chance per level (A2): +4 points, 45% in all at level 10. Very rare, as
   * Eren asked. Still under Brotato's 60% cap: the Tank's slam and the blasts
   * always land, so a survivor is never untouchable.
   */
  dodgePct: 0.04,
} as const;

export const MAX_UPGRADE_LEVEL = 10;

/** Card rarities, most common first (U7). */
export const RARITIES = ['common', 'uncommon', 'rare', 'veryRare', 'epic', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

/**
 * Relative chance of a card of each rarity in a level-up draw: a card's
 * weight comes from its rarity alone. Very rare holds the shotgun (Z1) and
 * Dodge (A2); epic Piercing (X3) and the Speedloader (A1); legendary the rifle,
 * the Dual Pistols (X7), the Military Drum (Z4) and Revive (A5).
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
  /** The shotgun's level card, like the rifle's (dealt only once its levels exist: SHOTGUN_LEVELS). */
  shotgun: 'uncommon',
  /** Eren: "Bunu epic nadirlikte pasif upgrade olarak sayabiliriz" (X3). */
  piercing: 'epic',
  /** Eren (Y2): "pickup range common, XP upgrade uncommon, regeneration'ı rare yapabilirsin". */
  pickup: 'common',
  xpGain: 'uncommon',
  regen: 'rare',
  /** Eren (A4): "Bunun nadirliğini de rare olarak düşünüyorum." */
  range: 'rare',
  /** Eren (A3): "Rare olarak düşünüyorum ama pek emin değilim." Kept rare (PASSIVES.critPct). */
  crit: 'rare',
  /** Eren (A2): "Very rare nadirliğinde olacak". */
  dodge: 'veryRare',
  /** The level cards of the beta 1.2 guns, like the rifle's and the shotgun's (dealt only while the gun is owned). */
  sniper: 'uncommon',
  minigun: 'uncommon',
  rocket: 'uncommon',
  flamethrower: 'uncommon',
};

/**
 * The rarity of the card that brings a new gun (ruling U7-1); the starting gun
 * has none. The shotgun is very rare (Eren, Z1); of beta 1.2, the sniper and
 * the flamethrower are epic, the minigun and the rocket launcher legendary
 * (Eren).
 */
export const NEW_WEAPON_RARITY: Readonly<Record<WeaponId, Rarity | null>> = {
  pistol: null,
  rifle: 'legendary',
  shotgun: 'veryRare',
  sniper: 'epic',
  minigun: 'legendary',
  rocket: 'legendary',
  flamethrower: 'epic',
};

/** Rerolls of the level-up cards a run starts with (X2): each deals three new cards. */
export const REROLL = { perRun: 3 } as const;

/**
 * Attachments (X7): unlike upgrades they have no levels; each is taken once,
 * for one gun. Eren: "Eklentilerin belli bir level progressing'i yok.
 * Eklentiler sadece bir defa alınabilir."
 */
export type AttachmentId = 'dualPistols' | 'militaryDrum' | 'speedloader' | 'revive' | 'explosiveBullets' | 'napalm';
export const ATTACHMENT_IDS: readonly AttachmentId[] = [
  'dualPistols',
  'militaryDrum',
  'speedloader',
  'revive',
  'explosiveBullets',
  'napalm',
];

export interface AttachmentDef {
  /**
   * The gun it fits: its card is dealt only while that gun is owned (Y1), and it
   * rests while the gun is gone (Q2). Null for one that fits the survivor, not a
   * gun (Revive, A5).
   */
  gun: WeaponId | null;
  rarity: Rarity;
  /** Dealt from this survivor level on (ruling X-7). */
  minPlayerLevel: number;
}

export const ATTACHMENTS: Readonly<Record<AttachmentId, AttachmentDef>> = {
  /** A second Glock in the left hand, with its own magazine, reload and target. */
  dualPistols: { gun: 'pistol', rarity: 'legendary', minPlayerLevel: 5 },
  /** The M4A1's drum magazine (beta 1.0, Z4): 100 rounds; dealt once the rifle is owned, like Dual Pistols from level 5. */
  militaryDrum: { gun: 'rifle', rarity: 'legendary', minPlayerLevel: 5 },
  /**
   * The shotgun's Speedloader (beta 1.1, A1). Eren: "epik nadirliğinde bir pompalı
   * eklentisi. İsim olarak biraz sana bırakıyorum ama reloader gibi bir şey olabilir."
   * Dealt once the shotgun is owned, from level 5, as the other gun attachments.
   */
  speedloader: { gun: 'shotgun', rarity: 'epic', minPlayerLevel: 5 },
  /**
   * Revive (A5): a second life, used once. Eren: "Sadece bir kere alınabiliyor.
   * Bir kere alındıktan sonra tekrar çıkmasın. Ve kullanıldıktan sonra da zaten
   * tekrar çıkmasın." From level 5, as the other legendary attachments.
   */
  revive: { gun: null, rarity: 'legendary', minPlayerLevel: 5 },
  /**
   * The sniper's Explosive Bullets (B1). Eren: "Legendary eklenti olarak ...
   * Explosive Bullets gibi bir ad olabilir ... Sniper Rifle'ın mermisini
   * öldürdüğü her zombi küçük bir alana patlıyor." From level 5, as the others.
   */
  explosiveBullets: { gun: 'sniper', rarity: 'legendary', minPlayerLevel: 5 },
  /**
   * The rocket launcher's Napalm Rocket (B3). Eren: "efsanevi bir eklentisi olsun
   * ... Güçlendirmenin adı napalm bomb gibi veya napalm rocket olabilir."
   */
  napalm: { gun: 'rocket', rarity: 'legendary', minPlayerLevel: 5 },
};

/**
 * Explosive Bullets (B1). Eren: "Sniper Rifle'ın mermisini öldürdüğü her zombi
 * küçük bir alana patlıyor. Ve patladığında etrafındaki zombilere de hasar
 * veriyor. Merminin delip arkasındaki zombileri de öldürdüğünde aynı şekilde
 * onlar da patlıyor. Yani mermi öldürdüğünü patlatıyor. Patlama alanı ve
 * hasarını sana bıraktım." A zombie a sniper round kills bursts: 2 m around it,
 * half the blow that killed it, a quarter of it at the edge. Only a round's
 * kill bursts: a zombie the burst kills does not burst in turn (no chains).
 */
export const EXPLOSIVE_BULLETS = { damageShare: 0.5, blast: { radius: 2, edgeShare: 0.5, knockback: 0.6 } } as const;

/**
 * The Napalm Rocket (B3). Eren: "Roket patladığında ... patlama alanı
 * içerisinde alev partikülleri çıksın ve birkaç saniye kalsın bu. Kaldığı süre
 * boyunca zombiler oradan geçerken belli aralıklarla hasar alsın." The burst
 * leaves fire over its whole area for 4 s; every half second each zombie in it
 * loses a tenth of the rocket's damage (80% of it over the 4 s for one that
 * stays). Two fires that overlap each burn.
 */
export const NAPALM = { sec: 4, tickSec: 0.5, tickShare: 0.1 } as const;

/**
 * The Speedloader (A1): each shell goes into the shotgun this share faster.
 * Eren: "%50 bile olabilir veya %100 ... aşırı güçlü olmasın". A cut of 100%
 * would load the tube at once; half keeps loading a thing to time: 0.25 s a
 * shell, 2 s for all eight (the rifle's magazine takes 1.6 s).
 */
export const SPEEDLOADER = { reloadCut: 0.5 } as const;

/**
 * Revive (A5). Eren: "Canı sıfıra inip öldüğünde 50 can yenileyip birkaç
 * saniyeliğine ölümsüz oluyor. Sonra tekrardan her şey normale dönüyor." The 50
 * is his; never more than max health (a cheat can push that under 50).
 * "Birkaç saniye": 3 s, long enough to break out of a ring of zombies.
 */
export const REVIVE = { hp: 50, shieldSec: 3 } as const;

/**
 * The military drum (Z4). Eren: "İşlevi magazine kapasitesini 30'dan 100'e
 * çıkarıyor. Bu kadar. Reload süresi 30'daki ile aynı." 100 rounds is the
 * capacity of the drums sold for the AR-15/M4 (e.g. the Beta C-Mag).
 */
export const MILITARY_DRUM = { magazine: 100 } as const;

/**
 * The two-slot inventory (Z3). A new gun's card still comes while the slot it
 * would take is full, only less often (Eren: "oranı azalacak envanteri
 * doldurduğumuzda. Ama hiç olmayacak"): its rarity's weight times this.
 */
export const INVENTORY = { fullSlotWeight: 0.5 } as const;

/** The dual pistols: each gun fires this far to its side of the survivor's centre line (m). */
export const DUAL_PISTOLS = { muzzleSide: 0.2 } as const;

/** The first-aid card restores this fraction of max HP. */
export const HEAL_FRACTION = 0.3;

export const XP_VALUE: Readonly<Record<EnemyKind, number>> = {
  walker: 1,
  spitter: 3,
  runner: 2,
  tank: 15,
  /** Only when shot dead: one that bursts on its own leaves nothing (ruling X-6). */
  exploder: 2,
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
  /** Health and damage follow the difficulty curve (W4); the Tank and the Giant stay as defined. */
  scalesWithTime: boolean;
  /** Speed follows the curve too (when scalesWithTime); the Runner is at its top already (ruling X-5). */
  speedScales: boolean;
  /** A round stops in it even with piercing left (X3): the Tank's hide and the Giant's bulk. */
  stopsRounds: boolean;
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
  speedScales: true,
  stopsRounds: false,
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
  speedScales: true,
  stopsRounds: false,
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
  /** Y5: raised with the Tank's growth, so the Giant stays the strongest at every moment (2200 / 30 before). */
  hp: 2600,
  speed: 1.9,
  speedJitter: 0,
  radius: 0.38 * 2.6,
  scale: 2.6,
  attackRange: 2.4,
  hitReach: 2.9,
  windup: 0.6,
  damage: 34,
  cooldown: 1.4,
  knockbackResist: 1,
  scalesWithTime: false,
  speedScales: false,
  stopsRounds: true,
};

/**
 * The Runner (X4): little health and damage, but it gallops on all fours
 * faster than the survivor can ever run (7.5 m/s with move speed at level 10;
 * the slowest Runner does 8.5 × 0.96 = 8.16, so it closes in even then), and
 * strikes fast, springing at the survivor as it strikes. Eren: "hiçbir türlü
 * oyuncu normal şartlarda movement upgrade'i olsa bile outrun edemesin".
 */
export const RUNNER: EnemyDef = {
  hp: 12,
  speed: 8.5,
  speedJitter: 0.04,
  radius: 0.34,
  scale: 1,
  attackRange: 1.0,
  hitReach: 1.4,
  windup: 0.16,
  damage: 6,
  cooldown: 0.5,
  knockbackResist: 0,
  scalesWithTime: true,
  speedScales: false,
  stopsRounds: false,
};

/**
 * The Tank (X5): the slowest walk and attack, health and damage second only
 * to the Giant. Rounds stop in it and nothing pushes it. Its attack is a
 * ground slam (TANK_SLAM) that goes on even when the survivor steps away:
 * hitReach is unused. Y5 (Eren: "Tankın da güçlenmesini istiyorum o zaman
 * progression'e göre"): its health and damage grow with the curve like the
 * others' (not its speed: it stays the slowest), from a lower base, so the
 * Tank that comes at 5:00 is about as strong as before (2.45 × 400 = 980
 * health, 1.4 × 12 = 16.8 damage) and the one at 10:00 has 1900 and 25.8,
 * still under the Giant's 2600 and 34. The curve stops at 10:00, so no Tank
 * ever passes the Giant.
 */
export const TANK: EnemyDef = {
  hp: 400,
  speed: 1.5,
  speedJitter: 0,
  radius: 0.38 * 1.4,
  scale: 1.4,
  attackRange: 2.4,
  hitReach: 0,
  windup: 1.0,
  damage: 12,
  cooldown: 2.6,
  knockbackResist: 1,
  scalesWithTime: true,
  speedScales: false,
  stopsRounds: true,
};

/** The Tank's two-fisted ground slam. */
export const TANK_SLAM = {
  /** The fists land this far in front of the Tank, along the heading it had when it raised them. */
  forward: 1.1,
  /** Everything within this of the landing point is hit. */
  radius: 3.2,
  /** Seconds the crack stays on the ground before it fades. */
  crackSec: 2.5,
  /** Tanks alive at once at most. */
  maxAlive: 2,
} as const;

/**
 * The Exploder (X6): a bloated zombie with no melee. It bursts the moment the
 * survivor comes within attackRange, and when shot dead. The blast hurts only
 * the survivor (Eren: "Patlama hasarı diğer zombilere zarar vermesin").
 */
export const EXPLODER: EnemyDef = {
  hp: 24,
  speed: 2.2,
  speedJitter: 0.1,
  radius: 0.42,
  scale: 1,
  attackRange: 1.6,
  hitReach: 0,
  windup: 0,
  damage: 34,
  cooldown: 0,
  knockbackResist: 0.3,
  scalesWithTime: true,
  speedScales: true,
  stopsRounds: false,
};

/** The Exploder's blast. */
export const EXPLODER_BLAST = {
  /** The survivor within this of the Exploder is hit. */
  radius: 2.8,
  /**
   * A blast never takes more than this share of the survivor's max health,
   * so one blast from full health never kills (Eren: "tek atmasın"), however
   * late in the run.
   */
  maxShareOfMaxHp: 0.8,
} as const;

export const ENEMIES: Readonly<Record<EnemyKind, EnemyDef>> = {
  walker: WALKER,
  spitter: SPITTER,
  runner: RUNNER,
  tank: TANK,
  exploder: EXPLODER,
  boss: BOSS,
};

/**
 * The difficulty curve (W4), one row for the start of each minute 0..10; the
 * game moves smoothly from one row to the next through the minute (sim/
 * difficulty.ts), so nothing jumps at a minute mark. Eren: harder every minute
 * in more ways as time goes on, "direkt zorlaşmasın, keskin bir geçiş
 * olmasın", until the boss at 10:00. Each way joins in turn, as in his example:
 * - minute 0–1: zombie health rises;
 * - minute 1–2: their numbers too (more alive at once, faster arrivals, the
 *   minute's surge, the first spitters);
 * - minute 2–3: their speed too;
 * - minute 3–4 on: their damage too, and the first Runners (X4); from there
 *   everything keeps rising, Exploders joining in minute 4–5 and Tanks in
 *   minute 5–6.
 * Multipliers apply to zombies that scale with time (not the boss) when they
 * appear. Row 10 is where the curve ends at 10:00 (zombies after that, and
 * the end point of the last minute's slope).
 */
export interface DifficultyRow {
  /** × base health. */
  hpMul: number;
  /** × base damage. */
  damageMul: number;
  /** × base speed. */
  speedMul: number;
  /** Zombies kept alive at once (the trickle tops up to this). */
  targetAlive: number;
  /** Trickle spawns per second while below targetAlive. */
  perSec: number;
  /** Share of spawns that are spitters. */
  spitterShare: number;
  /** Share of spawns that are Runners (X4). */
  runnerShare: number;
  /** Share of spawns that are Exploders (X6). */
  exploderShare: number;
  /** Share of spawns that are Tanks (X5), while fewer than TANK_SLAM.maxAlive live; the rest are walkers. */
  tankShare: number;
  /** Zombies in the ring at second 30 of the minute. */
  surge: number;
}

/** Index = elapsed minutes (0..10); see DifficultyRow. */
export const DIFFICULTY: readonly DifficultyRow[] = [
  { hpMul: 1.0, damageMul: 1.0, speedMul: 1.0, targetAlive: 6, perSec: 0.8, spitterShare: 0, runnerShare: 0, exploderShare: 0, tankShare: 0, surge: 12 },
  { hpMul: 1.25, damageMul: 1.0, speedMul: 1.0, targetAlive: 6, perSec: 0.8, spitterShare: 0, runnerShare: 0, exploderShare: 0, tankShare: 0, surge: 12 },
  { hpMul: 1.5, damageMul: 1.0, speedMul: 1.0, targetAlive: 16, perSec: 1.4, spitterShare: 0.08, runnerShare: 0, exploderShare: 0, tankShare: 0, surge: 16 },
  { hpMul: 1.8, damageMul: 1.0, speedMul: 1.05, targetAlive: 26, perSec: 1.9, spitterShare: 0.12, runnerShare: 0, exploderShare: 0, tankShare: 0, surge: 20 },
  { hpMul: 2.1, damageMul: 1.25, speedMul: 1.1, targetAlive: 36, perSec: 2.3, spitterShare: 0.15, runnerShare: 0.06, exploderShare: 0, tankShare: 0, surge: 24 },
  { hpMul: 2.45, damageMul: 1.4, speedMul: 1.14, targetAlive: 46, perSec: 2.7, spitterShare: 0.18, runnerShare: 0.08, exploderShare: 0.05, tankShare: 0, surge: 28 },
  { hpMul: 2.85, damageMul: 1.55, speedMul: 1.18, targetAlive: 56, perSec: 3.1, spitterShare: 0.2, runnerShare: 0.1, exploderShare: 0.06, tankShare: 0.012, surge: 32 },
  { hpMul: 3.3, damageMul: 1.7, speedMul: 1.22, targetAlive: 66, perSec: 3.5, spitterShare: 0.22, runnerShare: 0.11, exploderShare: 0.07, tankShare: 0.014, surge: 36 },
  { hpMul: 3.75, damageMul: 1.85, speedMul: 1.26, targetAlive: 78, perSec: 3.9, spitterShare: 0.24, runnerShare: 0.12, exploderShare: 0.08, tankShare: 0.016, surge: 40 },
  { hpMul: 4.25, damageMul: 2.0, speedMul: 1.3, targetAlive: 90, perSec: 4.4, spitterShare: 0.25, runnerShare: 0.13, exploderShare: 0.09, tankShare: 0.018, surge: 44 },
  { hpMul: 4.75, damageMul: 2.15, speedMul: 1.34, targetAlive: 100, perSec: 4.8, spitterShare: 0.25, runnerShare: 0.14, exploderShare: 0.1, tankShare: 0.02, surge: 48 },
];

/**
 * The run's difficulty, picked on the map's options screen (Y6). Unlike the
 * curve above it does not change over time: it is in force from the start
 * to the end. Eren: "oyunun süresiyle artan o zorluktan bağımsız olarak ta
 * başlangıçtan beri arttırılmış zorluklar". Health, damage and attack speed
 * apply to every zombie, the Tank and the Giant too, so their order holds;
 * move speed only to those whose speed follows the curve (the Runner, the
 * Tank and the Giant keep theirs: whether one can be outrun stays as it is);
 * `count` scales how many are kept alive, how fast they come and the waves.
 */
export type DifficultyId = 'easy' | 'normal' | 'hard' | 'nightmare';
export const DIFFICULTY_IDS: readonly DifficultyId[] = ['easy', 'normal', 'hard', 'nightmare'];

export interface DifficultyMode {
  hp: number;
  damage: number;
  attackSpeed: number;
  speed: number;
  count: number;
}

export const DIFFICULTY_MODES: Readonly<Record<DifficultyId, DifficultyMode>> = {
  easy: { hp: 0.75, damage: 0.7, attackSpeed: 0.9, speed: 0.92, count: 0.85 },
  normal: { hp: 1, damage: 1, attackSpeed: 1, speed: 1, count: 1 },
  hard: { hp: 1.35, damage: 1.3, attackSpeed: 1.15, speed: 1.08, count: 1.2 },
  nightmare: { hp: 1.8, damage: 1.7, attackSpeed: 1.3, speed: 1.15, count: 1.45 },
};

/** Day or night (Y6/Y7), picked on the map's options screen. By day everything is in view. */
export type TimeOfDay = 'day' | 'night';
export const TIMES_OF_DAY: readonly TimeOfDay[] = ['day', 'night'];

/**
 * The night (Y7). Eren: "belli bir yüzdelik XP bonus alacak her orb için ...
 * karakterin bir koni şeklinde görüş alanı çiz ... arkasını veya yanlarını
 * tam göremesin." The soldier sees a cone ahead; outside it the city is dark and
 * zombies cannot be seen (one that comes within `senseRadius` is felt and
 * shows). With auto aim the gun only fires at what is seen; with no zombie in
 * the cone the soldier slowly scans left and right, and turns at once (but not in
 * a blink) toward whatever hit him from out of sight.
 */
export const NIGHT = {
  /** Each orb gives this share more XP (summed with XP Gain). */
  xpBonusPct: 0.3,
  /** Full width of the cone of sight (degrees), and how far it reaches (m). */
  coneDeg: 100,
  coneRange: 16,
  /** A zombie this close is seen wherever it stands (m). */
  senseRadius: 2.5,
  /** The scan with auto aim: radians a second, and how far either side of the walking direction (degrees). */
  scanRate: 1.1,
  scanHalfDeg: 60,
  /** Radians a second the soldier turns toward a hit from out of sight. */
  hurtTurnRate: 7,
  /** Seconds the turn toward a hit holds before the scan takes over again. */
  hurtLookSec: 2,
} as const;

/** The maps to play on (Y6). One city for now; each run builds its streets anew from the same rules. */
export type MapId = 'cinderfall';
export const MAP_IDS: readonly MapId[] = ['cinderfall'];

/**
 * The characters to play as, picked before the map. Eren: "Brotato gibi farklı
 * yeteneklerde character seçim ekranı ve starting gun ... Her karakterin farklı
 * weapon seti olsun."
 */
export type CharacterId = 'soldier';
export const CHARACTER_IDS: readonly CharacterId[] = ['soldier'];
/** Who is played when nothing else is said. */
export const DEFAULT_CHARACTER: CharacterId = 'soldier';

export interface CharacterDef {
  /** The gun a run starts with, at level 1. */
  startingGun: WeaponId;
  /** Every gun this character can be dealt a card for, the starting gun included. */
  weapons: readonly WeaponId[];
}

/**
 * The soldier is the survivor the game always had, under that name: the pistol
 * first, a card for every gun, and PLAYER's own values.
 */
export const CHARACTERS: Readonly<Record<CharacterId, CharacterDef>> = {
  soldier: { startingGun: STARTING_GUN, weapons: WEAPON_IDS },
};

/** What the trickle spawns now: how many to keep alive, how fast, and the share of each kind (walkers make up the rest). */
export type SpawnRow = Pick<DifficultyRow, 'targetAlive' | 'perSec' | 'spitterShare' | 'runnerShare' | 'exploderShare' | 'tankShare'>;

/** While the Giant lives no Tank comes: the Giant is the heavy one then. */
export const BOSS_PHASE_SPAWN: SpawnRow = {
  targetAlive: 30,
  perSec: 1.0,
  spitterShare: 0.15,
  runnerShare: 0.1,
  exploderShare: 0.08,
  tankShare: 0,
};

/** A ring of zombies at second 30 of every minute (how many: DIFFICULTY's surge). */
export const SURGE = {
  atSecond: 30,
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

/**
 * What a broken supply crate gives (U2). The kind is rolled only when it breaks.
 * Eren: "Level atlama, can yenileme, hasar, saldırı hızı artışı, herhangi bir
 * silah ... Freeze ... XP gain bonusu ve ... Magnet". Listed most common first.
 */
export type LootKind = 'heal' | 'damage' | 'attackSpeed' | 'xpGain' | 'magnet' | 'freeze' | 'levelUp' | 'gun';
export const LOOT_KINDS: readonly LootKind[] = ['heal', 'damage', 'attackSpeed', 'xpGain', 'magnet', 'freeze', 'levelUp', 'gun'];
/** The loot kinds that last a while: three boosts, and the freeze. */
export type SupplyBoost = 'damage' | 'attackSpeed' | 'xpGain' | 'freeze';
export const SUPPLY_BOOSTS: readonly SupplyBoost[] = ['damage', 'attackSpeed', 'xpGain', 'freeze'];

/** A loot's rarity in the player's own crate settings: one of the card rarities, or never. */
export type LootRarity = Rarity | 'never';
export const LOOT_RARITIES: readonly LootRarity[] = ['never', 'legendary', 'epic', 'veryRare', 'rare', 'uncommon', 'common'];

/**
 * How rare each loot is, on the cards' own scale (RARITY_WEIGHT). A ten-minute
 * run opens about six crates, so a common loot comes once or twice a run, the
 * magnet and the freeze in about every second run each, a level-up in one of
 * three and a gun in one of four or five: worth a cheer, never a plan.
 */
export const LOOT_RARITY: Readonly<Record<LootKind, Rarity>> = {
  heal: 'common',
  damage: 'uncommon',
  attackSpeed: 'uncommon',
  xpGain: 'uncommon',
  magnet: 'rare',
  freeze: 'rare',
  levelUp: 'veryRare',
  gun: 'epic',
};

/** Where a run may begin (sim/start-point.ts). */
export const START = {
  /** The army's camp is at least this many blocks away: near enough to walk to, too far to be a gift. */
  fromCamp: 2,
  /** Nothing stands this close to the survivor as a run begins (m). */
  room: 2,
} as const;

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
  /** The army camp's crates take three times the rounds: their loot is known and good, and the shots draw a crowd. */
  campHp: 120,
  /** A crate never drops this close to one that stands (m): farther than any flame reaches. */
  apart: 10,
  /** Half length and half width of the crate's footprint, and its height (m): the model's. */
  halfLength: 0.6,
  halfWidth: 0.4,
  height: 0.7,
  /** The survivor takes loot within this distance (m). */
  pickupRadius: 0.9,
  /** A gun left lying asks again once the survivor has been this far from it (m). */
  askAgainRadius: 1.6,
  /** Share of max health a heal gives back. */
  healFraction: 0.4,
} as const;

/**
 * The loot that lasts: `pct` is the share of the base it adds (summed with the
 * upgrades), `sec` how long; the same one again restarts it. The freeze adds
 * nothing: while it lasts the zombies stand frozen and the clock runs on
 * (Eren: "oyundaki zombiler donacak. Süre devam edecek"). Eight seconds clears
 * a ring of zombies or gives a Tank or the Giant a good beating, about half as
 * long as a boost; the freeze of Vampire Survivors holds 10 s of a 30-minute run.
 */
export const SUPPLY_BOOST: Readonly<Record<SupplyBoost, { pct: number; sec: number }>> = {
  damage: { pct: 0.5, sec: 15 },
  attackSpeed: { pct: 0.5, sec: 15 },
  xpGain: { pct: 1, sec: 20 },
  freeze: { pct: 0, sec: 8 },
};

/**
 * The magnet. Eren: "Map'teki her orbu kendisine çeken sorunsuzca ... Köşelere,
 * kenarlara takılmayacak. Hepsi içinden geçecek. Sadece magnet alırsak böyle
 * davranacak." Every orb out when it is taken flies straight to the survivor,
 * through everything: faster than a pulled orb, so one from the far side of the
 * city is there within about ten seconds.
 */
export const MAGNET = { accel: 60, maxSpeed: 34 } as const;

/**
 * The player's own crate settings on the map's options (Eren: "Oraya sandık
 * ayarlarını da ekleyelim. İşte sıklığı, nadirlikleri"): how often crates
 * drop, how long what they give lasts, and each loot's rarity. Changed from
 * these defaults, a run earns no achievements.
 */
export interface CrateSettings {
  /** How many times as often crates drop; 0 for none. One of CRATE_RATES. */
  rate: number;
  /** How many times as long a boost or a freeze lasts. One of CRATE_DURATIONS. */
  duration: number;
  rarity: Readonly<Record<LootKind, LootRarity>>;
}
export const CRATE_RATES: readonly number[] = [0, 0.5, 1, 1.5, 2, 3, 5, 10];
export const CRATE_DURATIONS: readonly number[] = [0.5, 1, 1.5, 2, 3];
export const DEFAULT_CRATE_SETTINGS: Readonly<CrateSettings> = { rate: 1, duration: 1, rarity: LOOT_RARITY };

/**
 * Challenge runs: the game under rules of its own, picked inside PLAY. Eren:
 * "Özel kural ve şartları olan ana oyunumuzun özel kuralları olan hali ...
 * Böyle ikonik olsun ... Klasik işte şu silahla oyna değil." He picked these
 * seven from the pool; the rules are the ones he read there.
 */
export type ChallengeId = 'gunRace' | 'powderKeg' | 'bloodDebt' | 'glassCannon' | 'oldFaithful' | 'marathon' | 'giantsNight';
export const CHALLENGE_IDS: readonly ChallengeId[] = [
  'oldFaithful',
  'gunRace',
  'marathon',
  'powderKeg',
  'bloodDebt',
  'giantsNight',
  'glassCannon',
];

/** How hard each challenge is, in skulls on its card, by how long the test bots last in it beside the main game. */
export const MAX_DANGER = 3;
export const CHALLENGE_DANGER: Readonly<Record<ChallengeId, number>> = {
  oldFaithful: 1,
  gunRace: 2,
  marathon: 3,
  powderKeg: 2,
  bloodDebt: 2,
  giantsNight: 2,
  glassCannon: 3,
};

/** One coming of the Giant: when, and with what share of its health. */
export interface GiantVisit {
  atSec: number;
  hp: number;
}

/** What a run may change of the game. NORMAL_RULES changes nothing. */
export interface RunRules {
  /** Who is played, and where; null leaves them to the player. */
  character: CharacterId | null;
  map: MapId | null;
  /** The run's difficulty and time of day; null leaves them to the player. */
  difficulty: DifficultyId | null;
  timeOfDay: TimeOfDay | null;
  /** The gun in the hands at the start; null for the character's own. */
  startingGun: WeaponId | null;
  /** Whether a card or a crate may bring a new gun. */
  newGuns: boolean;
  /** Cards, attachments and loot that never come, and whether the first-aid card may. */
  noCards: readonly UpgradeId[];
  noAttachments: readonly AttachmentId[];
  noLoot: readonly LootKind[];
  firstAid: boolean;
  /** The survivor's health before any card, and what every gun's base damage is multiplied by. */
  maxHp: number;
  damage: number;
  /** Any blow that lands takes all the health there is. */
  oneHit: boolean;
  /** The guns in order and the kills each asks for before the next one comes; the last asks for none. */
  race: { guns: readonly WeaponId[]; kills: readonly number[] } | null;
  /** What a zombie does as it dies: a blast that hurts the zombies and the survivor near it. */
  powder: PowderDef | null;
  /** Health that runs out by itself, and what a kill gives back. */
  debt: DebtDef | null;
  /** The only kind that comes, on a curve of its own. */
  horde: HordeDef | null;
  /** The Giant's comings; beating the last one wins. */
  giants: readonly GiantVisit[];
}

/** A horde of one kind: each pair is the value at 0:00 and at 10:00, moving evenly between them. */
export interface HordeDef {
  kind: EnemyKind;
  /** How many are kept alive at once. */
  alive: readonly [number, number];
  /** Arrivals a second while fewer are alive. */
  perSec: readonly [number, number];
  /** The ring at second 30 of every minute; none when both are 0. */
  surge: readonly [number, number];
}

export interface PowderDef {
  blast: BlastDef;
  /** The blast's damage to zombies at its middle, as a share of the dead zombie's full health. */
  share: number;
  /** What it takes from a survivor within its radius, with nothing solid between. */
  playerDamage: number;
  /** Seconds between a death and its blast: a chain runs through a crowd instead of going off at once. */
  fuseSec: number;
}

export interface DebtDef {
  /** Health lost a second at the start, and how much more each minute. */
  perSec: number;
  perSecPerMin: number;
  /** Health a kill gives back. */
  heal: Readonly<Record<EnemyKind, number>>;
}

export const NORMAL_RULES: RunRules = {
  character: null,
  map: null,
  difficulty: null,
  timeOfDay: null,
  startingGun: null,
  newGuns: true,
  noCards: [],
  noAttachments: [],
  noLoot: [],
  firstAid: true,
  maxHp: PLAYER.maxHp,
  damage: 1,
  oneHit: false,
  race: null,
  powder: null,
  debt: null,
  horde: null,
  giants: [{ atSec: RUN.bossTimeSec, hp: 1 }],
};

/**
 * A challenge comes complete: character, map, difficulty and time of day are its
 * own (Eren: "sen zaten karakter ya da harita seçmediğin için direkt zaten
 * hazır bir kurallar, sınırlar içerisinde oynuyorsun").
 */
const challenge = (rules: Partial<RunRules>): RunRules => ({
  ...NORMAL_RULES,
  character: DEFAULT_CHARACTER,
  map: MAP_IDS[0]!,
  difficulty: 'normal',
  timeOfDay: 'day',
  ...rules,
});

export const CHALLENGES: Readonly<Record<ChallengeId, RunRules>> = {
  /** "Baştan sona tek bir Glock. Yeni silah, çift tabanca ve sandıktan silah yok." */
  oldFaithful: challenge({ newGuns: false, noAttachments: ['dualPistols'], noLoot: ['gun'] }),
  /**
   * "Glock'la başlarsın. Belli sayıda zombi öldürünce elindeki silah
   * kendiliğinden bir sonrakine geçer; 7 silahın hepsini sırayla kullanırsın.
   * Silah kartı çıkmaz. Son silahla Dev'i yenen kazanır." The next gun takes
   * over the level of the one it replaces, so a gun's card is never wasted; an
   * attachment fits one gun only, so none comes but Revive; the Giant waits for
   * the last gun.
   */
  gunRace: challenge({
    newGuns: false,
    noAttachments: ['dualPistols', 'militaryDrum', 'speedloader', 'explosiveBullets', 'napalm'],
    noLoot: ['gun'],
    race: { guns: WEAPON_IDS, kills: [25, 35, 45, 60, 75, 90] },
  }),
  /** "Yürüyen zombi yok: gelenlerin hepsi Koşucu. Sayıları normalden az ama hiçbirinden yürüyerek kaçamazsın." */
  marathon: challenge({ horde: { kind: 'runner', alive: [1.5, 16], perSec: [0.15, 0.9], surge: [1, 8] } }),
  /**
   * "Ölen her zombi patlar. Patlama hem yanındaki zombilere hem sana zarar verir.
   * Zincirleme patlamalar kurarsın." A dead walker takes the fresh one right
   * beside it along, so a tight crowd goes up whole.
   */
  powderKeg: challenge({
    powder: { blast: { radius: 2.2, edgeShare: 0.5, knockback: 0.8 }, share: 1.3, playerDamage: 10, fuseSec: 0.14 },
  }),
  /**
   * "Canın durmadan azalır. Can yalnızca zombi öldürünce geri gelir. İlk yardım,
   * can yenileme ve sandıktan can çıkmaz. Kaçıp saklanan ölür."
   */
  bloodDebt: challenge({
    noCards: ['regen'],
    noLoot: ['heal'],
    firstAid: false,
    debt: { perSec: 1, perSecPerMin: 0.3, heal: { walker: 3, spitter: 4, runner: 3, exploder: 4, tank: 25, boss: 0 } },
  }),
  /**
   * "Roketatarla başlarsın ve yalnızca onu kullanırsın. Normal zombi gelmez;
   * sadece Tanklar ve belli aralıklarla Dev gelir." Both are slow enough to
   * walk away from, so it is played on Hard and by night, where they are seen late.
   */
  giantsNight: challenge({
    difficulty: 'hard',
    timeOfDay: 'night',
    startingGun: 'rocket',
    newGuns: false,
    noLoot: ['gun'],
    horde: { kind: 'tank', alive: [6, 40], perSec: [0.45, 1.6], surge: [0, 0] },
    giants: [
      { atSec: 150, hp: 0.3 },
      { atSec: 300, hp: 0.5 },
      { atSec: 450, hp: 0.75 },
      { atSec: RUN.bossTimeSec, hp: 1 },
    ],
  }),
  /** "Canın 1: ilk darbede ölürsün. Karşılığında hasarın 3 katı. Can kartları ve ikinci şans (Revive) çıkmaz." */
  glassCannon: challenge({
    maxHp: 1,
    damage: 3,
    oneHit: true,
    noCards: ['hp', 'regen'],
    noAttachments: ['revive'],
    noLoot: ['heal'],
    firstAid: false,
  }),
};

/** The XP a Giant leaves when it is not the run's last one (giantsNight). */
export const GIANT_VISIT_XP = 40;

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
  /** beta 1.0 (Z2): one step of the aim turn speed cheat (a share of the gun's turn rate). */
  turnStepPct: 0.25,
  /** One step of the max health cheat (flat). */
  hpStep: 25,
  /** beta 1.1 (A2-A4): one step of the dodge and crit chance cheats (points of 100%) and of the range cheat (a share of the base). */
  dodgeStep: 0.05,
  critStep: 0.05,
  rangeStepPct: 0.25,
  /** The dodge and crit cheats stay within ± this (a chance is 0..1, so ±1 always reaches both ends). */
  maxChance: 1,
  /** Y3: one step of the pickup range and XP gain cheats (shares of the base), and of the regeneration cheat (health per second). */
  pickupStepPct: 0.25,
  xpGainStepPct: 0.25,
  regenStep: 0.5,
  /** The regeneration cheat stays within ± this (health per second). */
  maxRegenFlat: 50,
  /** Y4: the game speed choices (simulation steps per real second, × 60). */
  gameSpeeds: [1, 1.5, 2, 3] as readonly number[],
  /**
   * Y4: one step of a zombie's health, damage, move speed or attack speed
   * (a share of what it would have). Up to +1000%; down only as far as the
   * value's floor, so no press is ever wasted: health and attack speed stop
   * at −75% (×0.25, three steps: a zombie must still die and still strike),
   * damage and speed at −100% (×0: harmless, or standing still).
   */
  enemyStepPct: 0.25,
  enemyMaxPct: 10,
  enemyMinPct: { hp: -0.75, damage: -1, speed: -1, attackSpeed: -0.75 },
  /**
   * Y4: one step of the crate frequency, the Tank's slam area and the spit's
   * speed (shares of the base), each between ×0.25 and ×4.
   */
  specialStepPct: 0.25,
  specialMinPct: -0.75,
  specialMaxPct: 3,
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
  /** Share of the gun's turn rate the rate never drops under (a gun that never turns could never fire again). */
  minTurnFactor: 0.1,
  /** Y2/Y3: an orb is still collected by touch at radius 0; XP and healing never turn negative. */
  minPickupRadius: 0,
  minXpGain: 0,
  minRegen: 0,
  /** A gun's range never drops under this share of its base (a gun that reaches nothing could never fire). */
  minRangeFactor: 0.1,
} as const;

/**
 * Holding a cheat's + or − button (Y3): a tap is one step; held, the first
 * step comes after `delaySec`, then one every 1/`rate` s, and after
 * `fastAfterSec` from the press every 1/`fastRate` s. Eren: "Ne çok hızlı
 * olsun ne de çok yavaş olsun." From level 1 a held + reaches level 10 in
 * about 1.4 s and level 50 in about 4 s. The time is counted frame by frame,
 * each frame for no more than `frameCapSec`, so that a page that stands still
 * during a light tap does not take it for a hold.
 */
export const HOLD_REPEAT = { delaySec: 0.4, rate: 8, fastAfterSec: 1.5, fastRate: 16, frameCapSec: 0.1 } as const;

/**
 * The playable city (W3): a square of chunks around the plaza of chunk (0, 0), held by
 * invisible walls. The city goes on beyond them to look at, but nothing walks
 * or appears there. Radius 4 gives 9 × 9 chunks of 40 m, 360 m a side (about
 * 70 s straight across at the survivor's speed): room for streets, parks,
 * parking lots, plazas with fountains and ruins, each kind many times over.
 */
export const MAP = { chunkRadius: 4 } as const;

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
  /**
   * The Runner steers straight at the survivor from farther: the path field's
   * coarse turns would cost it the edge in speed it is built on (X4).
   */
  runnerDirectChaseRange: 12,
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
  /** Distance a Runner gallops per bound (one cycle of all four limbs). */
  runnerStride: 2.4,
  /** Distance a Tank walks per animation cycle (= walkerStride × TANK.scale); a heavy footstep every half cycle. */
  tankStride: 1.82,
  /** Distance an Exploder waddles per animation cycle. */
  exploderStride: 1.1,
  /** Pause after a Tank's slam while it hauls its fists out of the ground. */
  tankRecoverSec: 0.7,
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
