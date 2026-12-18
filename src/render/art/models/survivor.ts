/**
 * The survivor: a bearded man in a rolled-sleeve olive field jacket over a
 * grey tee, dark cargo trousers, fingerless gloves, brown boots, a pack
 * with a bedroll and a thigh holster. The gun in the hands is in the
 * aiming grip (fist forward), the only way hands are shown; once he owns
 * both guns the other one is put away (U8): the Glock in the holster, the
 * M4A1 slung across the back over the pack.
 * Built from the toolkit on the SURVIVOR skeleton.
 */
import { Matrix4, Vector3, type BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { Rng } from '../../../core/rng';
import type { WeaponId } from '../../../config/balance';
import { GUN_IN_HAND, inGunHand, RIFLE_SUPPORT_GRIP } from '../../rig/gun-hold';
import { type RigDef } from '../../rig/rig';
import { mirror, SURVIVOR_JOINTS as J } from '../../rig/skeletons';
import {
  chamferBox,
  ellipsoid,
  hull,
  jitter,
  limb,
  merge,
  mirrorX,
  place,
  taperBox,
  transform,
  type Vec3,
} from '../geo';
import { at, bakeRig, part } from './common';
import { buildGlock, GLOCK_MUZZLE } from './glock';
import { buildM4A1, M4A1_BUTT, M4A1_GRAB, M4A1_MUZZLE } from './m4a1';

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

// ── pieces (right side; the left is mirrored) ──────────────────────────────

function hairCap(rng: Rng): BufferGeometry {
  const c: Vec3 = [0, 1.67, 0.008];
  const r: Vec3 = [0.116, 0.134, 0.126];
  const pts: Vec3[] = [];
  const dirs = 12;
  for (let i = 0; i < dirs; i++) {
    const a = (i / dirs) * Math.PI * 2;
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    // hairline: high at the brow, over the ears at the sides, low at the nape
    const rimY = cz > 0 ? 1.705 + 0.015 * (1 - Math.abs(sx)) : 1.6 + 0.06 * Math.abs(sx);
    for (let k = 0; k <= 3; k++) {
      const y = rimY + ((c[1] + r[1] - 0.01 - rimY) * k) / 3;
      const t = (y - c[1]) / r[1];
      const ring = Math.sqrt(Math.max(0.02, 1 - t * t));
      pts.push([c[0] + sx * r[0] * ring, y, c[2] + cz * r[2] * ring]);
    }
  }
  pts.push([0, c[1] + r[1], c[2]]);
  // a forward-swept fringe and an untidy crown
  pts.push([0.02, 1.735, 0.122], [-0.035, 1.728, 0.118], [0.03, 1.81, 0.02], [-0.02, 1.805, -0.04]);
  return jitter(hull(pts, PAL.hair), 0.007, rng);
}

function beard(rng: Rng): BufferGeometry {
  const pts: Vec3[] = [[0, 1.543, 0.118], [0, 1.6, 0.131], [0, 1.56, 0.035]];
  for (const s of [-1, 1]) {
    pts.push(
      [s * 0.104, 1.678, -0.008], // sideburn
      [s * 0.102, 1.64, 0.035],
      [s * 0.088, 1.598, 0.072],
      [s * 0.045, 1.552, 0.108],
      [s * 0.052, 1.612, 0.124],
      [s * 0.077, 1.652, 0.097], // cheek line
      [s * 0.092, 1.598, -0.006],
      [s * 0.06, 1.57, 0.02],
    );
  }
  return jitter(hull(pts, PAL.beard), 0.004, rng);
}

function boot(x: number): BufferGeometry {
  const pts: Vec3[] = [];
  for (const s of [-1, 1]) {
    pts.push(
      [x + s * 0.047, 0.022, -0.072], // heel
      [x + s * 0.046, 0.115, -0.066],
      [x + s * 0.05, 0.022, 0.15], // ball
      [x + s * 0.043, 0.06, 0.17], // toe cap
      [x + s * 0.036, 0.022, 0.185],
      [x + s * 0.046, 0.108, 0.045], // instep
    );
  }
  return merge([
    hull(pts, PAL.boot),
    at(chamferBox(0.108, 0.026, 0.27, 0.006, PAL.bootSole), x, 0.013, 0.055),
    at(chamferBox(0.034, 0.012, 0.085, 0.003, PAL.bootSole), x, 0.104, 0.07, [0.33, 0, 0]), // laces
  ]);
}

/** The drop-leg holster on the outside of the right thigh, in model space (m, rad). */
export const HOLSTER = {
  centre: [-0.197, 0.74, 0.004] as Vec3,
  size: [0.046, 0.17, 0.076] as Vec3,
  /** Lean of its top away from the leg. */
  tilt: 0.07,
};

/**
 * The Glock in the holster (U8): muzzle down, the slide inside, the grip
 * standing out of the mouth and raked back, leaning with the holster.
 */
export function holsteredPistol(): BufferGeometry {
  const [x, y, z] = HOLSTER.centre;
  const top = y + HOLSTER.size[1] / 2;
  // Gun +Z (barrel) turns to −Y, gun +Y (top of the slide) to +Z; then the holster's lean about +Z.
  return place(buildGlock('game'), { pos: [x, top + 0.05, z - 0.014], rot: [Math.PI / 2, HOLSTER.tilt, 0] });
}

/** Lean of the slung rifle from upright, muzzle toward the left shoulder (rad). */
const SLING_ANGLE = 0.6;
/** Middle of the slung rifle, behind the pack (model space, m). */
const SLING_CENTRE = new Vector3(0, 1.2, -0.352);

/**
 * Gun space to model space for the M4A1 slung across the back (U8): barrel
 * up toward the left shoulder, butt down at the right hip, the gun's width
 * across the back so it lies flat on the pack.
 */
export const SLUNG_RIFLE: Matrix4 = (() => {
  const s = Math.sin(SLING_ANGLE);
  const c = Math.cos(SLING_ANGLE);
  const barrel = new Vector3(s, c, 0);
  const up = new Vector3(-c, s, 0);
  const across = new Vector3().crossVectors(up, barrel); // (0, 0, −1): right-handed
  const mid = (M4A1_MUZZLE[2] + M4A1_BUTT[2]) / 2;
  const origin = SLING_CENTRE.clone().addScaledVector(barrel, -mid).addScaledVector(up, -M4A1_MUZZLE[1] / 2);
  return new Matrix4().makeBasis(across, up, barrel).setPosition(origin);
})();

/** The M4A1 slung across the back, in model space. */
export function slungRifle(): BufferGeometry {
  return transform(buildM4A1('game'), SLUNG_RIFLE);
}

function thigh(side: 'R' | 'L'): BufferGeometry[] {
  const hip = J.hipR;
  const knee = J.kneeR;
  const pieces = [
    limb([hip[0], 0.95, 0], knee, 0.094, 0.068, 7, PAL.pants),
    // cargo pocket with flap on the outer thigh
    at(chamferBox(0.032, 0.12, 0.1, 0.008, PAL.pantsDark), -0.17, 0.7, 0.0, [0, 0, 0.08]),
    at(chamferBox(0.036, 0.026, 0.106, 0.006, PAL.pants), -0.174, 0.765, 0.0, [0, 0, 0.08]),
  ];
  if (side === 'R') {
    // drop-leg holster, strapped twice round the thigh
    const [hx, hy, hz] = HOLSTER.centre;
    const [hw, hh, hd] = HOLSTER.size;
    pieces.push(
      at(chamferBox(hw, hh, hd, 0.012, PAL.holster), hx, hy, hz, [0, 0, HOLSTER.tilt]),
      at(chamferBox(0.05, 0.05, 0.08, 0.01, PAL.strap), -0.192, 0.84, 0.004, [0, 0, HOLSTER.tilt]),
      limb([-0.098, 0.805, 0.002], [-0.098, 0.787, 0.002], 0.085, 0.084, 7, PAL.strap),
      limb([-0.099, 0.67, 0.004], [-0.099, 0.652, 0.004], 0.078, 0.077, 7, PAL.strap),
    );
  }
  return pieces;
}

function shin(): BufferGeometry[] {
  const k = J.kneeR;
  const x = J.ankleR[0];
  return [
    limb([k[0], 0.52, k[2]], [x, 0.21, 0], 0.068, 0.056, 7, PAL.pants),
    limb([x, 0.25, 0], [x, 0.19, 0.002], 0.061, 0.065, 7, PAL.pantsDark), // bloused over the boot
    limb([x, 0.2, 0.002], [x, 0.07, 0.006], 0.056, 0.059, 7, PAL.boot),
    boot(x),
  ];
}

function upperArm(): BufferGeometry[] {
  const s = J.shoulderR;
  const e = J.elbowR;
  return [
    at(ellipsoid(0.072, 0.066, 0.072, 7, 4, PAL.jacket), s[0], s[1], s[2]),
    limb(s, [e[0], e[1] + 0.02, e[2]], 0.062, 0.054, 7, PAL.jacket),
  ];
}

function forearm(): BufferGeometry[] {
  const e = J.elbowR;
  const w = J.wristR;
  return [
    // sleeve rolled up past the elbow: a fat fold and a thinner one
    limb([e[0], e[1] + 0.04, 0], [e[0], e[1] - 0.035, 0], 0.062, 0.061, 7, PAL.jacketLight),
    limb([e[0], e[1] - 0.03, 0], [e[0], e[1] - 0.058, 0], 0.064, 0.059, 7, PAL.jacket),
    limb([e[0], e[1] - 0.04, 0], [w[0], w[1] + 0.03, 0], 0.046, 0.036, 6, PAL.skin),
    limb([w[0], w[1] + 0.04, 0], [w[0], w[1] + 0.005, 0], 0.041, 0.04, 6, PAL.glove), // glove cuff
  ];
}

/** Gun hand in the firing grip, fist forward from the wrist. */
function gunHand(weapon: WeaponId): BufferGeometry[] {
  const w = J.wristR;
  const o = (d: Vec3): Vec3 => add(w, d);
  const model = weapon === 'rifle' ? buildM4A1('game') : buildGlock('game');
  const gun = place(model, { pos: o(GUN_IN_HAND) });
  return [
    at(chamferBox(0.054, 0.05, 0.06, 0.014, PAL.glove), ...o([0, -0.008, 0.026])), // heel of the hand
    at(chamferBox(0.06, 0.072, 0.088, 0.016, PAL.glove), ...o([0, -0.03, 0.08])), // fist round the grip
    at(chamferBox(0.056, 0.04, 0.018, 0.006, PAL.skin), ...o([0, -0.046, 0.122])), // bare fingertips
    limb(o([-0.022, -0.012, 0.118]), o([-0.008, -0.022, 0.148]), 0.0095, 0.0085, 5, PAL.skin), // trigger finger
    limb(o([0.026, -0.004, 0.072]), o([0.021, 0.002, 0.118]), 0.012, 0.01, 5, PAL.skin), // thumb
    gun,
  ];
}

/** Support hand: under the rifle's handguard, or cupping the gun hand from the left. */
function supportHand(weapon: WeaponId): BufferGeometry[] {
  const w = mirror(J.wristR);
  const o = (d: Vec3): Vec3 => add(w, d);
  if (weapon === 'rifle') {
    const [gx, gy, gz] = RIFLE_SUPPORT_GRIP;
    return [
      at(chamferBox(0.052, 0.05, 0.06, 0.014, PAL.glove), ...o([0, -0.012, 0.026])), // heel of the hand
      at(chamferBox(0.058, 0.03, 0.085, 0.01, PAL.glove), ...o([gx, gy - 0.039, gz])), // palm under the handguard
      at(chamferBox(0.018, 0.046, 0.074, 0.006, PAL.skin), ...o([gx - 0.031, gy - 0.004, gz])), // fingers up the far side
      // Thumb along the near side of the handguard, rising from a gloved base on the palm.
      at(chamferBox(0.02, 0.03, 0.042, 0.006, PAL.glove), ...o([gx + 0.026, gy - 0.026, gz - 0.012])),
      limb(o([gx + 0.032, gy - 0.012, gz - 0.02]), o([gx + 0.031, gy - 0.002, gz + 0.03]), 0.011, 0.009, 5, PAL.skin),
    ];
  }
  return [
    at(chamferBox(0.052, 0.05, 0.06, 0.014, PAL.glove), ...o([0, -0.012, 0.026])),
    at(chamferBox(0.058, 0.07, 0.08, 0.016, PAL.glove), ...o([-0.004, -0.03, 0.074])),
    at(chamferBox(0.052, 0.04, 0.018, 0.006, PAL.skin), ...o([-0.012, -0.048, 0.112])),
    limb(o([-0.028, -0.002, 0.07]), o([-0.04, 0.004, 0.11]), 0.012, 0.01, 5, PAL.skin), // thumb along the frame
  ];
}

function torso(): BufferGeometry[] {
  const pieces: BufferGeometry[] = [
    at(taperBox(0.33, 0.2, 0.29, 0.19, 0.5, 0.03, PAL.tee), 0, 1.21, 0),
    // jacket: back panel and two open front panels showing the tee
    at(taperBox(0.4, 0.13, 0.36, 0.13, 0.55, 0.025, PAL.jacket), 0, 1.195, -0.055),
    at(taperBox(0.168, 0.13, 0.15, 0.12, 0.55, 0.022, PAL.jacket), -0.117, 1.195, 0.05),
    at(taperBox(0.168, 0.13, 0.15, 0.12, 0.55, 0.022, PAL.jacket), 0.117, 1.195, 0.05),
    // collar
    at(chamferBox(0.2, 0.065, 0.04, 0.012, PAL.jacketLight), 0, 1.5, -0.075, [-0.35, 0, 0]),
    // pack: body, lid, front pocket, bedroll with straps
    at(chamferBox(0.3, 0.36, 0.14, 0.035, PAL.backpack), 0, 1.22, -0.195),
    at(chamferBox(0.31, 0.065, 0.16, 0.02, PAL.backpackDark), 0, 1.385, -0.19),
    at(chamferBox(0.22, 0.13, 0.05, 0.015, PAL.backpackDark), 0, 1.12, -0.285),
    limb([-0.18, 1.468, -0.19], [0.18, 1.468, -0.19], 0.056, 0.056, 8, PAL.bedroll),
    // sternum strap across the open jacket
    at(chamferBox(0.2, 0.018, 0.01, 0.004, PAL.strap), 0, 1.3, 0.122),
  ];
  for (const s of [-1, 1]) {
    pieces.push(
      // chest pocket + flap, hip pocket + flap
      at(chamferBox(0.085, 0.095, 0.02, 0.006, PAL.jacketDark), s * 0.105, 1.3, 0.118),
      at(chamferBox(0.092, 0.028, 0.026, 0.005, PAL.jacketLight), s * 0.105, 1.355, 0.12),
      at(chamferBox(0.11, 0.1, 0.02, 0.006, PAL.jacketDark), s * 0.12, 1.02, 0.114),
      at(chamferBox(0.116, 0.026, 0.026, 0.005, PAL.jacketLight), s * 0.12, 1.075, 0.116),
      // lapel and shoulder yoke
      at(chamferBox(0.05, 0.085, 0.02, 0.006, PAL.jacketLight), s * 0.06, 1.455, 0.108, [-0.25, 0, s * -0.35]),
      at(chamferBox(0.1, 0.026, 0.1, 0.008, PAL.jacketDark), s * 0.15, 1.472, 0, [0, 0, s * 0.22]),
      at(chamferBox(0.02, 0.06, 0.045, 0.005, PAL.bedroll), s * 0.1, 1.468, -0.19), // bedroll strap
      // pack straps: over the shoulder and down the front
      limb([s * 0.12, 1.43, -0.13], [s * 0.13, 1.488, -0.005], 0.019, 0.019, 4, PAL.strap, 0.4),
      limb([s * 0.13, 1.488, -0.005], [s * 0.122, 1.43, 0.118], 0.019, 0.019, 4, PAL.strap, 0.4),
      limb([s * 0.122, 1.43, 0.118], [s * 0.128, 1.15, 0.122], 0.019, 0.019, 4, PAL.strap, 0.4),
    );
  }
  return pieces;
}

function head(rng: Rng): BufferGeometry[] {
  const pieces: BufferGeometry[] = [
    limb([0, 1.46, 0], [0, 1.588, 0.012], 0.056, 0.052, 7, PAL.skin),
    at(ellipsoid(0.104, 0.122, 0.114, 8, 6, PAL.skin), 0, 1.67, 0.008),
    beard(rng),
    hairCap(rng),
    at(taperBox(0.022, 0.02, 0.032, 0.03, 0.05, 0.004, PAL.skin), 0, 1.655, 0.12, [0.25, 0, 0]), // nose
    at(chamferBox(0.04, 0.008, 0.006, 0.002, PAL.eye), 0, 1.607, 0.128), // mouth line in the beard
  ];
  for (const s of [-1, 1]) {
    pieces.push(
      at(chamferBox(0.022, 0.012, 0.01, 0.002, PAL.eye), s * 0.037, 1.685, 0.106),
      at(chamferBox(0.036, 0.011, 0.012, 0.003, PAL.hair), s * 0.038, 1.703, 0.109, [0, 0, s * -0.14]), // stern brow
      at(chamferBox(0.022, 0.05, 0.034, 0.008, PAL.skin), s * 0.106, 1.665, -0.004), // ear
    );
  }
  return pieces;
}

function pelvis(): BufferGeometry[] {
  return [
    at(taperBox(0.33, 0.21, 0.31, 0.2, 0.17, 0.03, PAL.pants), 0, 0.925, 0),
    at(chamferBox(0.2, 0.08, 0.16, 0.03, PAL.pants), 0, 0.86, 0), // crotch
    at(taperBox(0.346, 0.222, 0.34, 0.216, 0.045, 0.01, PAL.strap), 0, 0.985, 0), // belt
    at(chamferBox(0.05, 0.034, 0.012, 0.003, PAL.metalLight), 0, 0.985, 0.113), // buckle
  ];
}

/**
 * Gun points on the survivor, each relative to its hand's wrist pivot: the
 * muzzle, and for the rifle the butt, the handguard grab point (right hand)
 * and the left hand's grip on it.
 */
export function survivorGunPoints(weapon: WeaponId): {
  muzzle: Vec3;
  butt: Vec3 | null;
  grab: Vec3 | null;
  supportGrip: Vec3 | null;
} {
  if (weapon === 'rifle') {
    return { muzzle: inGunHand(M4A1_MUZZLE), butt: inGunHand(M4A1_BUTT), grab: inGunHand(M4A1_GRAB), supportGrip: RIFLE_SUPPORT_GRIP };
  }
  return { muzzle: inGunHand(GLOCK_MUZZLE), butt: null, grab: null, supportGrip: null };
}

/** A part's pivot in model space (its own pivot is relative to its parent's). */
function modelPivot(rig: RigDef, i: number): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let k = i; k >= 0; k = rig.parts[k]!.parent) {
    const p = rig.parts[k]!.pivot;
    x += p[0];
    y += p[1];
    z += p[2];
  }
  return [x, y, z];
}

/**
 * `rig` (the survivor holding `weapon`) with `stowed` put away (U8): the
 * pistol in the thigh holster, the rifle on the back. The gun keeps its own
 * shading and is merged into that one part, so nothing is baked again and
 * every other part is shared with `rig`. The gun in the hands is never put
 * away; with nothing to put away `rig` itself comes back.
 */
export function stowGun(rig: RigDef, weapon: WeaponId, stowed: WeaponId | null): RigDef {
  if (stowed === null || stowed === weapon) return rig;
  const name = stowed === 'pistol' ? 'thighR' : 'torso';
  const i = rig.parts.findIndex((p) => p.name === name);
  const [px, py, pz] = modelPivot(rig, i);
  const gun = (stowed === 'pistol' ? holsteredPistol() : slungRifle()).translate(-px, -py, -pz);
  const parts = rig.parts.map((p, k) => (k === i ? { ...p, geometry: merge([p.geometry, gun]) } : p));
  return { parts };
}

/**
 * The survivor holding `weapon`, with `stowed` put away if he owns it too
 * (U8, see `stowGun`). Every pivot is the same; only the hands, and with a
 * gun put away the right thigh or the torso, differ.
 */
export function buildSurvivorRig(weapon: WeaponId = 'pistol', stowed: WeaponId | null = null): RigDef {
  return stowGun(bakeSurvivor(weapon), weapon, stowed);
}

function bakeSurvivor(weapon: WeaponId): RigDef {
  const rightThigh = thigh('R');
  const body = torso();
  const rng = new Rng(1717);
  const mirrorAll = (gs: BufferGeometry[]): BufferGeometry[] => gs.map((g) => mirrorX(g));
  const arms = ['upperArmR', 'forearmR', 'handR', 'upperArmL', 'forearmL', 'handL'];
  const lowerArms = ['forearmR', 'handR', 'forearmL', 'handL'];
  const legs = ['pelvis', 'thighR', 'shinR', 'thighL', 'shinL'];
  return bakeRig(
    [
      part('pelvis', null, J.pelvis, pelvis()),
      part('torso', 'pelvis', J.torso, body),
      part('head', 'torso', J.neck, head(rng)),
      part('upperArmR', 'torso', J.shoulderR, upperArm()),
      part('forearmR', 'upperArmR', J.elbowR, forearm()),
      part('handR', 'forearmR', J.wristR, gunHand(weapon)),
      part('upperArmL', 'torso', mirror(J.shoulderR), mirrorAll(upperArm())),
      part('forearmL', 'upperArmL', mirror(J.elbowR), mirrorAll(forearm())),
      part('handL', 'forearmL', mirror(J.wristR), supportHand(weapon)),
      part('thighR', 'pelvis', J.hipR, rightThigh),
      part('shinR', 'thighR', J.kneeR, shin()),
      part('thighL', 'pelvis', mirror(J.hipR), mirrorAll(thigh('L'))),
      part('shinL', 'thighL', mirror(J.kneeR), mirrorAll(shin())),
    ],
    { samples: 24, distance: 0.09, strength: 0.75, groundY: 0 },
    [
      [arms, legs],
      [lowerArms, ['torso']],
    ],
  );
}
