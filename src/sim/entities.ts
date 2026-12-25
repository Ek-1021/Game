import type { AttachmentId, BlastDef, EnemyKind, LootKind, WeaponId } from '../config/balance';
import type { Collider } from './colliders';
import type { XpState } from './leveling';
import type { NightLook } from './night';
import type { FlameStats, PlayerStats, UpgradeLevels } from './stats';

/**
 * Plain data records the simulation mutates and the view reads. prevX/prevZ
 * hold the position at the start of the last step so the renderer can
 * interpolate between fixed steps.
 */

export interface Player {
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  /** Current velocity (m/s), used for animation and spawn placement. */
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  /** Seconds of invulnerability left after a hit. */
  iframes: number;
  /** Seconds until regeneration (Y2) heals again after the last hit. */
  regenWait: number;
  /** Seconds left of the untouchable spell a Revive gives (A5); 0 otherwise. */
  reviveShield: number;
  /** True once the Revive has saved the survivor: it never comes again this run (A5). */
  reviveUsed: boolean;
  /** Body heading (radians, 0 = +Z). */
  facing: number;
  /** Last direction the pistol pointed (unit). */
  aimX: number;
  aimZ: number;
  /** True while the pistol has something to shoot at (or the trigger is held). */
  aiming: boolean;
  /** Seconds until the pistol can fire again. */
  fireCooldown: number;
  /** Rounds left in the magazine of the gun in the hands. */
  ammo: number;
  /** Seconds of reload left (0 = not reloading). The weapon does not fire meanwhile. */
  reloadLeft: number;
  /** The gun in the hands (U8). A gun is owned when its upgrade level is above 0. */
  weapon: WeaponId;
  /**
   * Rounds left in each gun's magazine while it is put away (U8). The one in
   * the hands counts in `ammo`; its entry here is stale until it is put away.
   */
  rounds: Record<WeaponId, number>;
  /** Attachments taken (X7): each once, for good. */
  attachments: Record<AttachmentId, boolean>;
  /**
   * The second pistol in the left hand (the dual pistols, X7): its own
   * magazine, reload, fire timing and aim. It fires only while the pistol is
   * in the hands; with the rifle out it keeps its rounds, and a reload cut
   * short starts again when the pistols come back.
   */
  offhand: OffhandGun;
  /** Walk cycle phase in strides. */
  animPhase: number;
  /** The night's scan and turn toward a hit (Y7); unused by day. */
  nightLook: NightLook;
  levels: UpgradeLevels;
  stats: PlayerStats;
  xp: XpState;
}

export interface OffhandGun {
  ammo: number;
  reloadLeft: number;
  fireCooldown: number;
  /** Last direction it pointed (unit), and whether it has something to shoot at. */
  aimX: number;
  aimZ: number;
  aiming: boolean;
}

export type EnemyState = 'chase' | 'windup' | 'recover' | 'dying';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  hp: number;
  maxHp: number;
  speed: number;
  /** Damage this zombie deals (scaled at spawn time). */
  damage: number;
  /**
   * How fast its attacks come, 1 as defined (set at spawn time). Its windup,
   * recovery and cooldown run this many times as fast; the cheats' factor
   * for its kind joins it while they last (Y4).
   */
  attackRate: number;
  radius: number;
  scale: number;
  state: EnemyState;
  stateTime: number;
  /** Seconds until the next attack may start. */
  cooldown: number;
  /** Heading (radians, 0 = +Z). */
  facing: number;
  /** 1 on hit, fades to 0. */
  flash: number;
  /** Walk cycle phase in strides. */
  animPhase: number;
  /** Seconds since death (dying only). */
  deathTime: number;
  alive: boolean;
  /** Seconds since spawn. */
  age: number;
  /** Seconds left rising out of the ground (surge zombies); inactive meanwhile. */
  emerge: number;
  /** Knockback velocity, decays to zero. */
  knockX: number;
  knockZ: number;
  /** Direction of the killing blow, for the fall animation. */
  deathDirX: number;
  deathDirZ: number;
  /** Distance walked since the last heavy footstep (the Giant's and the Tank's). */
  strideAcc: number;
  /**
   * Where an attack is aimed, fixed when it starts: the point a Tank's fists
   * land on (X5), which stays put however the survivor moves meanwhile.
   */
  aimX: number;
  aimZ: number;
  /** An Exploder that burst (X6): it leaves no body to fall. */
  burst: boolean;
  /**
   * Seconds it goes on burning, set alight by the flamethrower (B4): it loses
   * `burnTick` health every `burnEvery` seconds, the next bite `burnWait`
   * seconds away. 0 when it is not burning.
   */
  burnLeft: number;
  burnWait: number;
  burnTick: number;
  burnEvery: number;
}

export interface Bullet {
  /**
   * What it is (beta 1.2): a round (or a pellet), a rocket that bursts where it
   * strikes (B3), or a puff of flame that scorches every zombie it touches (B4).
   */
  kind: 'round' | 'rocket' | 'flame';
  /** The gun that fired it. */
  weapon: WeaponId;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  dirX: number;
  dirZ: number;
  traveled: number;
  damage: number;
  /** Metres per second: each gun fires its rounds at its own speed. */
  speed: number;
  /** Metres the round flies before it fades out. */
  range: number;
  alive: boolean;
  /** Zombies it may still pass through (X3: Piercing); 0 = it stops in the next one. */
  pierce: number;
  /** Ids of the zombies it has hit, so a pierced zombie is never hit twice. */
  hits: number[];
  /** Zombies it has killed on its way (none yet when left out); see Run.bestRound. */
  kills?: number;
  /** Metres it pushes a (non-boss) zombie back: the shot's knockback shared among its pellets. */
  knockback: number;
  /** Chance, 0..1, that each blow it strikes is a critical hit (A3): the survivor's when it was fired. */
  critChance: number;
  /**
   * The shot it belongs to, shared by every pellet of one shotgun shot (Z1), so
   * accuracy counts shots that struck, not pellets: it stays within 100%.
   */
  shot: ShotRecord;
  /** A rocket's burst (B3); null for anything else. */
  blast: BlastDef | null;
  /** The fire a rocket's burst leaves with the Napalm Rocket (B3); null without it. */
  napalm: { sec: number; tickSec: number; tickDamage: number } | null;
  /** A puff of flame (B4): how it grows and the burn it sets; null for anything else. */
  flame: FlameStats | null;
  /** Explosive Bullets (B1): the burst a zombie this round kills sets off; null without them. */
  explosive: { damageShare: number; blast: BlastDef } | null;
}

/** One pull of the trigger: struck once any of its rounds hit a zombie. */
export interface ShotRecord {
  struck: boolean;
  /**
   * The zombies a burst of flame has scorched (B4): each is scorched once a
   * burst, however many of its puffs reach it. Empty for other shots.
   */
  scorched: number[];
  /** True once a burst of flame has scorched the crate. */
  scorchedCrate: boolean;
}

/**
 * A fire on the ground (B3: the Napalm Rocket): every `tickSec` it bites each
 * zombie standing in it for `tickDamage`, until `left` runs out.
 */
export interface FireZone {
  id: number;
  x: number;
  z: number;
  radius: number;
  /** Seconds it goes on burning, and how long it burns in all. */
  left: number;
  sec: number;
  /** Seconds until the next bite. */
  wait: number;
  tickSec: number;
  tickDamage: number;
  alive: boolean;
}

export class Spit {
  prevX: number;
  prevZ: number;
  traveled = 0;
  alive = true;
  /** True once the survivor dodged it (A2): it flies on past and can hit them no more. */
  dodged = false;

  constructor(
    public x: number,
    public z: number,
    readonly dirX: number,
    readonly dirZ: number,
    /** Ground distance the spit flies before it lands. */
    readonly maxDist: number,
    readonly speed: number,
    readonly damage: number,
    readonly radius: number,
  ) {
    this.prevX = x;
    this.prevZ = z;
  }

  /** 0 at the mouth, 1 on landing; the view turns this into an arc. */
  progress(): number {
    return this.maxDist > 0 ? Math.min(1, this.traveled / this.maxDist) : 1;
  }
}

export interface Orb {
  id: number;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  value: number;
  vx: number;
  vz: number;
  /** Once true the orb flies to the player and never lets go. */
  magnet: boolean;
  /** A crate's magnet took it (MAGNET): it flies straight to the player through everything. */
  vacuum: boolean;
  /** A crit orb (CRIT.orbXp): its value is doubled already. Not there in runs saved before beta 1.8. */
  crit?: boolean;
  alive: boolean;
  age: number;
}

/** A dead zombie about to go off (the powder keg challenge). */
export interface Charge {
  x: number;
  z: number;
  /** Seconds until it goes off. */
  wait: number;
  /** Its damage to zombies at the middle of the blast. */
  damage: number;
}

/** A military supply crate. What it gives is not stored: it is rolled when it breaks. */
export interface Crate {
  id: number;
  x: number;
  z: number;
  /** Rotation about Y (radians), as the model turns. */
  rot: number;
  hp: number;
  maxHp: number;
  /** 1 on hit, fades to 0. */
  flash: number;
  /** Seconds since it dropped. */
  age: number;
  alive: boolean;
  /** What is in it for certain (the camp's crates); null: rolled when it breaks. */
  loot: LootKind | null;
  /** The crate's box, against bodies, rounds, spit and orbs. */
  readonly collider: Collider;
}

/** What a broken crate left on the ground, taken by walking over it. */
export interface Loot {
  id: number;
  kind: LootKind;
  /** The gun it is, for a 'gun'; null for anything else. */
  gun: WeaponId | null;
  /** True once the survivor was asked about it and left it: it asks again only after they have been away. */
  declined: boolean;
  x: number;
  z: number;
  /** Seconds since it appeared. */
  age: number;
  alive: boolean;
}
