/**
 * Every gun's model and the points the survivor holds it by (beta 1.0, Z0):
 * one table, so the hands, the poses, the holster and the sling read the gun
 * from here instead of naming the pistol and the rifle. A pistol is held in
 * both hands in front; a long gun has its butt in the right shoulder and the
 * left hand on its handguard or pump.
 */
import type { BufferGeometry } from 'three';
import type { WeaponId } from '../../../config/balance';
import type { Vec3 } from '../geo';
import { buildGlock, GLOCK_MUZZLE, type GunDetail } from './glock';
import { buildM4A1, M4A1_BUTT, M4A1_GRAB, M4A1_MUZZLE } from './m4a1';
import { buildShotgun, SHOTGUN_BUTT, SHOTGUN_GRAB, SHOTGUN_MUZZLE } from './shotgun';

/** How a gun is held: a pistol in front in both hands, or a long gun shouldered. */
export type GunHold = 'pistol' | 'long';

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
  /** Where the left hand holds it, on the handguard's or the pump's axis (a long gun only). */
  grab: Vec3 | null;
}

export const GUN_MODELS: Readonly<Record<WeaponId, GunModelDef>> = {
  pistol: { hold: 'pistol', build: (d) => buildGlock(d), muzzle: [...GLOCK_MUZZLE], butt: null, grab: null },
  rifle: {
    hold: 'long',
    build: (d, o) => buildM4A1(d, { drum: o?.drum === true }),
    muzzle: [...M4A1_MUZZLE],
    butt: [...M4A1_BUTT],
    grab: [...M4A1_GRAB],
  },
  shotgun: {
    hold: 'long',
    build: (d) => buildShotgun(d),
    muzzle: [...SHOTGUN_MUZZLE],
    butt: [...SHOTGUN_BUTT],
    grab: [...SHOTGUN_GRAB],
  },
};

/** True for a gun held shouldered, with the left hand forward on it. */
export function isLongGun(gun: WeaponId): boolean {
  return GUN_MODELS[gun].hold === 'long';
}
