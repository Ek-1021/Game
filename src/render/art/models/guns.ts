/**
 * The points the soldier holds every gun by (beta 1.0, Z0): one table, so the
 * hands, the poses, the holster and the sling read the gun from here instead
 * of naming the pistol and the rifle. A pistol is held in both hands in
 * front; a long gun has its `butt` against the soldier (in the right shoulder
 * for a shouldered gun, on top of it for the rocket launcher, at his right
 * side for the minigun and the flamethrower's wand, beta 1.2) and the left
 * hand forward on it: under a handguard or pump, or round a front grip.
 *
 * The models themselves are files (scripts/models/guns.py makes them to
 * these points); `GunRack` loads them.
 */
import type { WeaponId } from '../../../config/balance';
import type { Vec3 } from '../geo';

/** How a gun is held: a pistol in front in both hands, or a long gun braced against the soldier. */
export type GunHold = 'pistol' | 'long';

/**
 * How the left hand holds a long gun: palm under a handguard or pump, or
 * closed round a front grip as the right hand is round the pistol grip.
 */
export type GunSupport = 'handguard' | 'grip';

/** A gun as it is drawn: the M4A1 with its military drum is a look of its own (Z4). */
export type GunLook = WeaponId | 'rifleDrum';

export function gunLook(gun: WeaponId, drum: boolean): GunLook {
  return gun === 'rifle' && drum ? 'rifleDrum' : gun;
}

export interface GunModelDef {
  hold: GunHold;
  /** Gun space (origin at the top-back of the grip, +Z to the muzzle, +Y up, m): the muzzle's centre. */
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
}

export const GUN_MODELS: Readonly<Record<WeaponId, GunModelDef>> = {
  pistol: { hold: 'pistol', muzzle: [0, 0.017, 0.182], butt: null, grab: null, support: null },
  rifle: { hold: 'long', muzzle: [0, 0.048, 0.512], butt: [0, 0.016, -0.244], grab: [0, 0.048, 0.255], support: 'handguard' },
  shotgun: { hold: 'long', muzzle: [0, 0.046, 0.67], butt: [0, -0.012, -0.333], grab: [0, 0.02, 0.325], support: 'handguard' },
  sniper: { hold: 'long', muzzle: [0, 0.068, 1.007], butt: [0, -0.02, -0.243], grab: [0, 0.036, 0.33], support: 'handguard' },
  minigun: { hold: 'long', muzzle: [0, 0.085, 0.6766], butt: [0, 0.065, -0.125], grab: [0, 0.013, 0.27], support: 'grip' },
  rocket: { hold: 'long', muzzle: [0, 0.12, 0.61], butt: [0, 0.056, -0.24], grab: [0, 0.044, 0.262], support: 'grip' },
  flamethrower: { hold: 'long', muzzle: [0, 0.032, 0.675], butt: [0, 0.032, -0.06], grab: [0, 0.002, 0.405], support: 'grip' },
};

/** True for a gun held shouldered, with the left hand forward on it. */
export function isLongGun(gun: WeaponId): boolean {
  return GUN_MODELS[gun].hold === 'long';
}
