/**
 * Every gun's model and the points the survivor holds it by (beta 1.0, Z0):
 * one table, so the hands, the poses, the holster and the sling read the gun
 * from here instead of naming the pistol and the rifle. A pistol is held in
 * both hands in front; a long gun has its `butt` against the soldier (in the right
 * shoulder for a shouldered gun, on top of it for the rocket launcher, at his
 * right side for the minigun and the flamethrower's wand, beta 1.2) and the
 * left hand forward on it: under a handguard or pump, or round a front grip.
 */
import type { BufferGeometry } from 'three';
import type { WeaponId } from '../../../config/balance';
import type { Vec3 } from '../geo';
import { buildGlock, GLOCK_MUZZLE, type GunDetail } from './glock';
import { buildM4A1, M4A1_BUTT, M4A1_GRAB, M4A1_MUZZLE } from './m4a1';
import { buildShotgun, SHOTGUN_BUTT, SHOTGUN_GRAB, SHOTGUN_MUZZLE } from './shotgun';
import { buildSniper, SNIPER_BUTT, SNIPER_GRAB, SNIPER_MUZZLE } from './sniper';
import { buildMinigun, MINIGUN_BUTT, MINIGUN_GRAB, MINIGUN_MUZZLE } from './minigun';
import { buildRocket, ROCKET_BUTT, ROCKET_GRAB, ROCKET_MUZZLE } from './rocket';
import {
  buildFlamethrower,
  buildFlamethrowerPicture,
  FLAMETHROWER_BUTT,
  FLAMETHROWER_GRAB,
  FLAMETHROWER_MUZZLE,
} from './flamethrower';

/** How a gun is held: a pistol in front in both hands, or a long gun braced against the soldier. */
export type GunHold = 'pistol' | 'long';

/**
 * How the left hand holds a long gun: palm under a handguard or pump, or
 * closed round a front grip as the right hand is round the pistol grip.
 */
export type GunSupport = 'handguard' | 'grip';

/** What a gun carries that changes its look (the M4A1's military drum, Z4). */
export interface GunLookOptions {
  drum?: boolean;
}

export interface GunModelDef {
  hold: GunHold;
  build(detail: GunDetail, opts?: GunLookOptions): BufferGeometry;
  /** Gun space (origin at the top-back of the grip): the muzzle's centre. */
  muzzle: Vec3;
  /** The butt pad's centre, which sits in the shoulder (a long gun only). */
  butt: Vec3 | null;
  /**
   * Where the left hand holds it (a long gun only): on the handguard's or the
   * pump's axis, or the front grip's top-back (the right hand's origin on the
   * pistol grip, for the front grip).
   */
  grab: Vec3 | null;
  /** How the left hand holds it (a long gun only). */
  support: GunSupport | null;
  /** The gun's picture for cards and buttons, when it is more than the gun in the hands (the flamethrower's pack). */
  picture?: () => BufferGeometry;
}

export const GUN_MODELS: Readonly<Record<WeaponId, GunModelDef>> = {
  pistol: { hold: 'pistol', build: (d) => buildGlock(d), muzzle: [...GLOCK_MUZZLE], butt: null, grab: null, support: null },
  rifle: {
    hold: 'long',
    build: (d, o) => buildM4A1(d, { drum: o?.drum === true }),
    muzzle: [...M4A1_MUZZLE],
    butt: [...M4A1_BUTT],
    grab: [...M4A1_GRAB],
    support: 'handguard',
  },
  shotgun: {
    hold: 'long',
    build: (d) => buildShotgun(d),
    muzzle: [...SHOTGUN_MUZZLE],
    butt: [...SHOTGUN_BUTT],
    grab: [...SHOTGUN_GRAB],
    support: 'handguard',
  },
  sniper: {
    hold: 'long',
    build: (d) => buildSniper(d),
    muzzle: [...SNIPER_MUZZLE],
    butt: [...SNIPER_BUTT],
    grab: [...SNIPER_GRAB],
    support: 'handguard',
  },
  minigun: {
    hold: 'long',
    build: (d) => buildMinigun(d),
    muzzle: [...MINIGUN_MUZZLE],
    butt: [...MINIGUN_BUTT],
    grab: [...MINIGUN_GRAB],
    support: 'grip',
  },
  rocket: {
    hold: 'long',
    build: (d) => buildRocket(d),
    muzzle: [...ROCKET_MUZZLE],
    butt: [...ROCKET_BUTT],
    grab: [...ROCKET_GRAB],
    support: 'grip',
  },
  flamethrower: {
    hold: 'long',
    build: (d) => buildFlamethrower(d),
    muzzle: [...FLAMETHROWER_MUZZLE],
    butt: [...FLAMETHROWER_BUTT],
    grab: [...FLAMETHROWER_GRAB],
    support: 'grip',
    picture: buildFlamethrowerPicture,
  },
};

/** The gun's picture for cards and buttons: its own picture, or the gun as the soldier holds it, in detail. */
export function gunPicture(gun: WeaponId): BufferGeometry {
  const m = GUN_MODELS[gun];
  return m.picture ? m.picture() : m.build('hero');
}

/** True for a gun held shouldered, with the left hand forward on it. */
export function isLongGun(gun: WeaponId): boolean {
  return GUN_MODELS[gun].hold === 'long';
}
