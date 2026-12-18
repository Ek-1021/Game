/**
 * Where the guns sit in the survivor's hands, shared by the model (which
 * bakes the gun into the right hand) and the pose (which puts the left
 * hand on the gun). Points are relative to a wrist pivot, in the hand's own
 * frame (the frame of the authored rest pose).
 */
import type { Vec3 } from '../art/geo';
import { M4A1_GRAB } from '../art/models/m4a1';

/** Gun origin (top-back of the grip) from the right wrist: the fist forward. */
export const GUN_IN_HAND: Vec3 = [0, 0.012, 0.055];

/** Where the rifle's handguard axis runs through the left hand, from the left wrist. */
export const RIFLE_SUPPORT_GRIP: Vec3 = [0, 0.045, 0.075];

/** A gun point (gun space) in the right hand's frame. */
export function inGunHand(p: Vec3): Vec3 {
  return [GUN_IN_HAND[0] + p[0], GUN_IN_HAND[1] + p[1], GUN_IN_HAND[2] + p[2]];
}

/** From the right wrist to the left wrist when the left hand holds the handguard (hand frame). */
export const RIFLE_SUPPORT_OFFSET: Vec3 = [
  GUN_IN_HAND[0] + M4A1_GRAB[0] - RIFLE_SUPPORT_GRIP[0],
  GUN_IN_HAND[1] + M4A1_GRAB[1] - RIFLE_SUPPORT_GRIP[1],
  GUN_IN_HAND[2] + M4A1_GRAB[2] - RIFLE_SUPPORT_GRIP[2],
];
