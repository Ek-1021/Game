import type { AttachmentId, EnemyKind, LootKind, SupplyBoost, WeaponId } from '../config/balance';

export type HurtSource = 'melee' | 'boss' | 'spit' | 'slam' | 'blast';

/** What set a burst off. */
export type BlastSource = 'rocket' | 'explosive' | 'powder';

/**
 * Everything the view and audio need to react to, produced during a step and
 * drained once per frame. Positions are world metres on the ground plane.
 */
export type RunEvent =
  /** Muzzle position, unit direction and gun of a shot; `hand` is 'left' for the second pistol (X7). */
  | { type: 'shot'; x: number; z: number; dirX: number; dirZ: number; weapon: WeaponId; hand: 'right' | 'left' }
  /**
   * enemyId is null when the bullet hit a wall or a car; damage is the round's
   * (dealt only to a zombie); `crit` when it rolled a critical hit (A3) and dealt
   * CRIT.multiplier times its damage (always false off a zombie).
   */
  | {
      type: 'bulletHit';
      x: number;
      z: number;
      dirX: number;
      dirZ: number;
      enemyId: number | null;
      killed: boolean;
      damage: number;
      crit: boolean;
    }
  /**
   * A round, or a puff of flame (beta 1.2), reached the end of its range or a
   * wall without hitting anything: it fades out here. A rocket bursts instead ('blast').
   */
  | { type: 'bulletExpired'; x: number; z: number; dirX: number; dirZ: number; kind: 'round' | 'flame' }
  /**
   * A burst at (x, z) of `radius` metres (beta 1.2): a rocket's (B3), a zombie a
   * sniper round with Explosive Bullets killed (B1), or one that died in the powder
   * keg challenge. `hits` zombies were caught.
   */
  | { type: 'blast'; x: number; z: number; radius: number; source: BlastSource; hits: number }
  /** The Napalm Rocket left fire of `radius` metres at (x, z) for `sec` seconds (B3). */
  | { type: 'fireStarted'; id: number; x: number; z: number; radius: number; sec: number }
  /** A burst of flame scorched a zombie and set it burning (B4); `crit` when the scorch was a critical hit. */
  | { type: 'scorched'; enemyId: number; x: number; z: number; damage: number; killed: boolean; crit: boolean }
  /** A burning zombie, or one in a napalm fire, lost `damage` to the flames (B3, B4). */
  | { type: 'burnTick'; enemyId: number; x: number; z: number; damage: number; killed: boolean }
  /** The magazine ran empty: an automatic reload of `sec` seconds begins (every shell's, for a gun loaded shell by shell). */
  | { type: 'reloadStart'; sec: number; weapon: WeaponId }
  /** The reload finished: the magazine is full again (or, by hand, the trigger cut a shell-by-shell loading short). */
  | { type: 'reloadEnd'; weapon: WeaponId }
  /** A gun loaded shell by shell (the shotgun, Z1) took one more shell; `ammo` is the count now. */
  | { type: 'shellLoaded'; ammo: number; hand: 'right' | 'left' }
  /** The second pistol ran empty and reloads for `sec` seconds (X7). */
  | { type: 'offhandReloadStart'; sec: number }
  | { type: 'offhandReloadEnd' }
  /** An attachment was taken (X7). */
  | { type: 'attachmentGained'; id: AttachmentId }
  /** A new gun replaced the one in the hands, with a full magazine. */
  | { type: 'weaponChange'; weapon: WeaponId }
  | { type: 'enemyDied'; id: number; kind: EnemyKind; x: number; z: number; dirX: number; dirZ: number }
  | { type: 'playerHurt'; amount: number; hp: number; fromX: number; fromZ: number; source: HurtSource }
  /** The survivor dodged a blow from (fromX, fromZ) (A2): no damage. */
  | { type: 'playerDodged'; fromX: number; fromZ: number; source: HurtSource }
  /** The Revive saved the survivor (A5): health is back to `hp`, untouchable for `sec` seconds. */
  | { type: 'revived'; hp: number; sec: number }
  | { type: 'walkerWindup'; id: number }
  /** A Runner at (x, z) springs at the survivor (X4). */
  | { type: 'runnerPounce'; id: number; x: number; z: number }
  /** A Tank raises its fists (X5); they will land at (x, z) whatever the survivor does. */
  /**
   * `radius`: metres the slam will reach around (x, z); `sec`: seconds until
   * the fists come down. Both are the Tank's own unless a cheat changes them (Y4).
   */
  | { type: 'tankWindup'; id: number; x: number; z: number; radius: number; sec: number }
  /** A Tank's fists hit the ground at (x, z), cracking it; `hit` when the survivor was caught. */
  | { type: 'tankSlam'; id: number; x: number; z: number; radius: number; hit: boolean }
  /** A Tank's heavy footstep. */
  | { type: 'tankStep'; x: number; z: number }
  /**
   * An Exploder burst at (x, z) (X6): `shot` when a round killed it, false when
   * it went off beside the survivor; `hitPlayer` when the blast caught them.
   */
  | { type: 'explosion'; id: number; x: number; z: number; shot: boolean; hitPlayer: boolean }
  /** A melee attack resolved (whoosh / ground slam), hit or miss. */
  | { type: 'enemySwing'; id: number; kind: EnemyKind; x: number; z: number; hit: boolean }
  | { type: 'spitCharge'; id: number }
  | { type: 'spitFired'; id: number; x: number; z: number }
  | { type: 'spitLanded'; x: number; z: number; hitPlayer: boolean }
  | { type: 'bossSpawned'; id: number; x: number; z: number }
  | { type: 'bossWindup'; id: number }
  | { type: 'bossStep'; x: number; z: number }
  | { type: 'xpCollected'; value: number; x: number; z: number; crit: boolean }
  | { type: 'levelUp'; level: number }
  /** The level-up cards were dealt again (X2); `left` rerolls remain this run. */
  | { type: 'reroll'; left: number }
  | { type: 'surge'; count: number }
  /** A supply crate dropped here. */
  | { type: 'crateDropped'; x: number; z: number }
  /** A round struck the crate at (x, z); `broken` when this blow broke it; `crit` when it was a critical hit (A3). */
  | { type: 'crateHit'; x: number; z: number; dirX: number; dirZ: number; damage: number; broken: boolean; crit: boolean }
  /** The crate broke at (x, z) and left loot of the kind rolled just now. */
  | { type: 'crateBroken'; x: number; z: number; kind: LootKind }
  /**
   * The survivor took loot. `amount`: health healed, levels gained, orbs the magnet
   * pulls, a boost's share, or the seconds a freeze lasts; `gun` the gun taken.
   */
  | { type: 'lootCollected'; kind: LootKind; amount: number; gun: WeaponId | null; x: number; z: number }
  /** A timed boost or the freeze ran out. */
  | { type: 'boostEnded'; kind: SupplyBoost }
  /** The gun race put the next gun into the hands: `step` of `of` (from 1). */
  | { type: 'raceGun'; weapon: WeaponId; step: number; of: number }
  | { type: 'victory' }
  | { type: 'defeat' };

export type RunEventType = RunEvent['type'];
