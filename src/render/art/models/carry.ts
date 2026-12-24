/**
 * Where the soldier carries what is not in his hands: the pistol in the
 * holster on his thigh, a long gun slung across his back, the flamethrower's
 * wand clipped to its pack and the hose between them. All of it as matrices
 * and points in model space (the soldier standing at rest, m), so any gun's
 * model can be hung there.
 */
import { Matrix4, Vector3 } from 'three';
import type { WeaponId } from '../../../config/balance';
import { GUN_IN_HAND, inGunHand } from '../../rig/gun-hold';
import { modelPivot } from '../../rig/gait';
import type { RigDef } from '../../rig/rig';
import type { Vec3 } from '../geo';
import { GUN_MODELS } from './guns';
import { PACK_HOSE_OUTLET, HOSE_ROUTE, WAND_HOSE } from './hose';

/** The holster on the outside of the soldier's right thigh, as he is modelled (m, rad); the left one mirrors it. */
export const HOLSTER = {
  /** Where the pistol's grip stands out of its mouth. */
  mouth: [-0.223, 0.86, 0.012] as Vec3,
  /** Lean of its top away from the leg. */
  tilt: 0.09,
};

/** Gun space to model space for a holstered pistol: muzzle down, the grip out of the mouth and raked back. */
function holstered(side: 1 | -1): Matrix4 {
  const [x, y, z] = HOLSTER.mouth;
  // Gun +Z (barrel) turns to −Y, gun +Y (top of the slide) to +Z; then the holster's lean.
  const down = new Matrix4().makeRotationX(Math.PI / 2);
  const lean = new Matrix4().makeRotationZ(side * HOLSTER.tilt);
  return new Matrix4().makeTranslation(side * x, y, z).multiply(lean).multiply(down);
}
export const HOLSTERED = { R: holstered(1), L: holstered(-1) } as const;

/** Lean of a slung gun from upright, muzzle toward the left shoulder (rad). */
const SLING_ANGLE = 0.6;
/** Middle of a slung gun, behind the pack (model space, m). */
const SLING_CENTRE = new Vector3(0, 1.2, -0.3);
/**
 * The back of the soldier's pack (model space z, m), less a few millimetres:
 * no slung gun comes nearer the body than this, so a thick one (the rocket
 * launcher's tube, the minigun's grips) lies further back.
 */
const SLUNG_FACE_Z = -0.285;

/**
 * Gun space to model space for a long gun slung across the back (U8): barrel
 * up toward the left shoulder, butt down at the right hip, the gun's width
 * across the back so it lies flat on the pack, its middle behind the pack.
 * `leftDepth`: how far the gun stands out on the side that lies on him (m).
 */
export function slungMatrix(gun: WeaponId, leftDepth: number): Matrix4 {
  const m = GUN_MODELS[gun];
  const butt = m.butt ?? [0, 0, 0];
  const s = Math.sin(SLING_ANGLE);
  const c = Math.cos(SLING_ANGLE);
  const barrel = new Vector3(s, c, 0);
  const up = new Vector3(-c, s, 0);
  const across = new Vector3().crossVectors(up, barrel); // (0, 0, −1): right-handed
  const mid = (m.muzzle[2] + butt[2]) / 2;
  // Gun −X faces the body (gun X runs to model −Z): its face stays behind the pack.
  const centre = SLING_CENTRE.clone();
  centre.z = Math.min(centre.z, SLUNG_FACE_Z - leftDepth);
  const origin = centre.addScaledVector(barrel, -mid).addScaledVector(up, -m.muzzle[1] / 2);
  return new Matrix4().makeBasis(across, up, barrel).setPosition(origin);
}

/** The flamethrower's pack is modelled in the soldier's own space, where he wears it. */
export const FLAME_PACK_IN_TORSO: Matrix4 = new Matrix4();

/**
 * Gun space to model space for the flamethrower's wand clipped to the pack
 * (beta 1.2): the wand up (+Z to +Y), its top facing out to the right (+Y to
 * −X), its grips toward the pack, beside the right rail.
 */
export const STOWED_WAND: Matrix4 = new Matrix4()
  .makeBasis(new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 1, 0))
  .setPosition(-0.255, 0.9, -0.37);

/** The two ends of the hose, each in the frame of the part it goes with. */
export interface HoseEnds {
  /** From the pack's outlet round the hip, in the torso's frame. */
  route: Vec3[];
  /** Off the wand to its fitting: in the right hand's frame, or the torso's while the wand is put away. */
  wand: Vec3[];
  wandInHand: boolean;
}

export function hoseEnds(rig: RigDef, inHand: boolean): HoseEnds {
  const [x, y, z] = modelPivot(rig, 'torso');
  const inTorso = (p: Vec3): Vec3 => [p[0] - x, p[1] - y, p[2] - z];
  if (inHand) return { route: HOSE_ROUTE.map(inTorso), wand: WAND_HOSE.map((p) => inGunHand([...p])), wandInHand: true };
  const wand = WAND_HOSE.map((p): Vec3 => {
    const v = new Vector3(...p).applyMatrix4(STOWED_WAND);
    return inTorso([v.x, v.y, v.z]);
  });
  return { route: [inTorso(PACK_HOSE_OUTLET)], wand, wandInHand: false };
}

/** A gun's grip in the right hand, from the wrist (re-exported for whoever hangs a gun there). */
export { GUN_IN_HAND };
