/**
 * Where the guns sit in the survivor's hands, shared by the model (which
 * bakes the gun into the right hand) and the pose (which puts the left
 * hand on the gun). Points are relative to a wrist pivot, in the hand's own
 * frame (the frame of the authored rest pose).
 */
import type { WeaponId } from '../../config/balance';
import type { Vec3 } from '../art/geo';
import { GUN_MODELS } from '../art/models/guns';

/** Gun origin (top-back of the grip) from the right wrist: the fist forward. */
export const GUN_IN_HAND: Vec3 = [0, 0.012, 0.055];

/**
 * Where a long gun's handguard or pump axis runs through the left hand, from
 * the left wrist: the same hold for the M4A1's handguard, the shotgun's pump
 * and the sniper's forend.
 */
export const LONG_GUN_SUPPORT_GRIP: Vec3 = [0, 0.045, 0.075];

/**
 * Where the top-back of a front grip sits in the left hand, from the left
 * wrist (beta 1.2): the right hand's hold on a pistol grip, mirrored (the
 * minigun's, the rocket launcher's and the flamethrower's front grips).
 */
export const FRONT_GRIP_IN_HAND: Vec3 = [-GUN_IN_HAND[0], GUN_IN_HAND[1], GUN_IN_HAND[2]];

/** Where the left hand's grip point sits from the left wrist, for a long gun's support. */
export function supportGripInHand(gun: WeaponId): Vec3 | null {
  const support = GUN_MODELS[gun].support;
  if (support === null) return null;
  return support === 'grip' ? FRONT_GRIP_IN_HAND : LONG_GUN_SUPPORT_GRIP;
}

/** A gun point (gun space) in the right hand's frame. */
export function inGunHand(p: Vec3): Vec3 {
  return [GUN_IN_HAND[0] + p[0], GUN_IN_HAND[1] + p[1], GUN_IN_HAND[2] + p[2]];
}

/**
 * From the right wrist to the left wrist when the left hand holds a long gun
 * (hand frame); null for a pistol.
 */
export function supportOffset(gun: WeaponId): Vec3 | null {
  const grab = GUN_MODELS[gun].grab;
  const grip = supportGripInHand(gun);
  if (!grab || !grip) return null;
  return [GUN_IN_HAND[0] + grab[0] - grip[0], GUN_IN_HAND[1] + grab[1] - grip[1], GUN_IN_HAND[2] + grab[2] - grip[2]];
}
