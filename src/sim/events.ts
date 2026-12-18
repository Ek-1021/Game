import type { EnemyKind, WeaponId } from '../config/balance';

export type HurtSource = 'melee' | 'boss' | 'spit';

/**
 * Everything the view and audio need to react to, produced during a step and
 * drained once per frame. Positions are world metres on the ground plane.
 */
export type RunEvent =
  /** Muzzle position, unit direction and gun of a shot. */
  | { type: 'shot'; x: number; z: number; dirX: number; dirZ: number; weapon: WeaponId }
  /** enemyId is null when the bullet hit a wall or a car; damage is the round's (dealt only to a zombie). */
  | { type: 'bulletHit'; x: number; z: number; dirX: number; dirZ: number; enemyId: number | null; killed: boolean; damage: number }
  /** A round reached the end of its range without hitting anything: it fades out here. */
  | { type: 'bulletExpired'; x: number; z: number; dirX: number; dirZ: number }
  /** The magazine ran empty: an automatic reload of `sec` seconds begins. */
  | { type: 'reloadStart'; sec: number }
  /** The reload finished: the magazine is full again. */
  | { type: 'reloadEnd' }
  /** A new gun replaced the one in the hands, with a full magazine. */
  | { type: 'weaponChange'; weapon: WeaponId }
  | { type: 'enemyDied'; id: number; kind: EnemyKind; x: number; z: number; dirX: number; dirZ: number }
  | { type: 'playerHurt'; amount: number; hp: number; fromX: number; fromZ: number; source: HurtSource }
  | { type: 'walkerWindup'; id: number }
  /** A melee attack resolved (whoosh / ground slam), hit or miss. */
  | { type: 'enemySwing'; id: number; kind: EnemyKind; x: number; z: number; hit: boolean }
  | { type: 'spitCharge'; id: number }
  | { type: 'spitFired'; id: number; x: number; z: number }
  | { type: 'spitLanded'; x: number; z: number; hitPlayer: boolean }
  | { type: 'bossSpawned'; id: number; x: number; z: number }
  | { type: 'bossWindup'; id: number }
  | { type: 'bossStep'; x: number; z: number }
  | { type: 'xpCollected'; value: number; x: number; z: number }
  | { type: 'levelUp'; level: number }
  | { type: 'surge'; count: number }
  | { type: 'victory' }
  | { type: 'defeat' };

export type RunEventType = RunEvent['type'];
