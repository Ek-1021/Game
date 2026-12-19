/**
 * The Tank (X5): a hulking zombie drawn 1.4 times over, all shoulders and
 * fists. Swollen dark hide, a huge barrel chest with a hump of muscle over
 * the back, a small head sunk low and forward between the shoulders. What
 * is left of canvas work overalls hangs off one iron-buckled strap. Thick
 * forearms end in fists like sledgehammers: it beats the ground with them.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { Rng } from '../../../core/rng';
import { type RigDef } from '../../rig/rig';
import { mirror, TANK_JOINTS as J } from '../../rig/skeletons';
import { ellipsoid, glow, hull, jitter, limb, mirrorX, taperBox, type Vec3 } from '../geo';
import { at, bakeRig, box, part } from './common';

function pelvis(): BufferGeometry[] {
  return [
    at(taperBox(0.42, 0.27, 0.38, 0.25, 0.2, 0.03, PAL.tankOveralls), 0, 0.86, 0),
    at(box(0.24, 0.09, 0.2, PAL.tankOveralls), 0, 0.78, 0),
    at(taperBox(0.43, 0.28, 0.42, 0.27, 0.035, 0, PAL.tankOverallsDark), 0, 0.96, 0), // waist seam
  ];
}

function torso(rng: Rng): BufferGeometry[] {
  return [
    // gut and barrel chest, widening hard to the shoulders
    jitter(at(taperBox(0.44, 0.3, 0.38, 0.27, 0.2, 0.04, PAL.tankSkin), 0, 1.06, 0.01), 0.008, rng),
    jitter(at(taperBox(0.66, 0.36, 0.44, 0.3, 0.34, 0.05, PAL.tankSkin), 0, 1.3, 0), 0.01, rng),
    // the hump of muscle over the back
    jitter(at(ellipsoid(0.24, 0.16, 0.14, 8, 5, PAL.tankSkinDark), 0, 1.43, -0.1), 0.01, rng),
    // pectorals
    at(taperBox(0.18, 0.05, 0.2, 0.06, 0.14, 0.02, PAL.tankSkinDark), -0.12, 1.33, 0.165),
    at(taperBox(0.18, 0.05, 0.2, 0.06, 0.14, 0.02, PAL.tankSkinDark), 0.12, 1.33, 0.165),
    // overall bib torn down to the waist, one strap still over the left shoulder
    at(taperBox(0.3, 0.05, 0.34, 0.05, 0.16, 0.01, PAL.tankOveralls), 0, 1.04, 0.15),
    at(box(0.07, 0.5, 0.02, PAL.tankOverallsDark), 0.13, 1.22, 0.17, [0.12, 0, -0.18]),
    at(box(0.07, 0.4, 0.02, PAL.tankOverallsDark), 0.16, 1.24, -0.16, [-0.15, 0, -0.15]),
    at(box(0.06, 0.05, 0.03, PAL.tankIron), 0.1, 1.07, 0.18), // buckle
    // old wounds and veins
    at(box(0.1, 0.06, 0.006, PAL.zombieBlood), -0.16, 1.2, 0.17),
    at(box(0.012, 0.16, 0.01, PAL.tankSkinDark), -0.24, 1.26, 0.13, [0, 0, 0.3]),
  ];
}

function head(rng: Rng): BufferGeometry[] {
  const eye = (x: number): BufferGeometry[] => [
    at(box(0.03, 0.02, 0.012, PAL.zombieMouth), x, 1.565, 0.19),
    glow(at(box(0.016, 0.01, 0.01, PAL.zombieEye), x, 1.565, 0.196), 0.9),
  ];
  return [
    limb([0, 1.42, 0.04], [0, 1.52, 0.1], 0.1, 0.085, 6, PAL.tankSkin), // bull neck
    // small skull for the body, heavy jaw jutting
    jitter(at(ellipsoid(0.085, 0.09, 0.09, 8, 5, PAL.tankSkin), 0, 1.57, 0.12), 0.006, rng),
    at(box(0.13, 0.03, 0.04, PAL.tankSkinDark), 0, 1.6, 0.19, [0.2, 0, 0]), // brow
    ...eye(-0.03),
    ...eye(0.03),
    at(taperBox(0.13, 0.08, 0.11, 0.07, 0.06, 0.01, PAL.tankSkin), 0, 1.5, 0.15), // jaw
    at(box(0.08, 0.016, 0.012, PAL.zombieTeeth), 0, 1.53, 0.19),
    at(box(0.06, 0.02, 0.01, PAL.zombieMouth), 0, 1.515, 0.192),
  ];
}

function upperArm(): BufferGeometry[] {
  const s = J.shoulderR;
  const e = J.elbowR;
  return [
    jitter(at(ellipsoid(0.12, 0.11, 0.12, 7, 4, PAL.tankSkin), ...s), 0.006, new Rng(31)),
    limb(s, [e[0], e[1] + 0.03, e[2]], 0.1, 0.085, 7, PAL.tankSkin),
    // the bulge of the biceps
    at(ellipsoid(0.06, 0.09, 0.06, 6, 4, PAL.tankSkinDark), s[0] + 0.01, s[1] - 0.16, 0.06),
  ];
}

/** Thick forearm and a fist like a sledgehammer, the knuckles scarred pale. */
function forearm(): BufferGeometry[] {
  const e = J.elbowR;
  const x = e[0] - 0.01;
  const fist: Vec3[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      fist.push([x + sx * 0.09, 0.61, 0.02 + sz * 0.1], [x + sx * 0.1, 0.5, 0.02 + sz * 0.11], [x + sx * 0.08, 0.42, 0.02 + sz * 0.09]);
    }
  }
  return [
    limb([e[0], e[1] + 0.02, e[2]], [x, 0.64, 0.02], 0.095, 0.08, 7, PAL.tankSkin),
    hull(fist, PAL.tankSkinDark),
    // knuckles
    at(box(0.15, 0.03, 0.05, PAL.zombieTeeth), x, 0.46, 0.11),
    at(box(0.04, 0.07, 0.05, PAL.tankSkinDark), x + 0.09, 0.54, 0.11), // thumb
  ];
}

function thigh(): BufferGeometry[] {
  return [limb([J.hipR[0], 0.9, 0], J.kneeR, 0.13, 0.1, 7, PAL.tankOveralls)];
}

function shin(x: number): BufferGeometry[] {
  const k = J.kneeR;
  const foot: Vec3[] = [];
  for (const s of [-1, 1]) {
    foot.push([x + s * 0.08, 0, -0.09], [x + s * 0.075, 0.11, -0.08], [x + s * 0.085, 0, 0.18], [x + s * 0.06, 0.06, 0.2]);
  }
  foot.push([x, 0.12, 0.05]);
  return [
    limb([x, 0.5, k[2]], [x, 0.16, 0.01], 0.1, 0.085, 7, PAL.tankOveralls),
    limb([x, 0.2, 0.01], [x, 0.12, 0.01], 0.09, 0.095, 7, PAL.tankOverallsDark), // ragged cuff
    hull(foot, PAL.tankSkinDark), // bare, splayed feet
  ];
}

export function buildTankRig(): RigDef {
  const rng = new Rng(9090);
  const mirrorAll = (gs: BufferGeometry[]): BufferGeometry[] => gs.map((g) => mirrorX(g));
  const arms = ['upperArmR', 'forearmR', 'upperArmL', 'forearmL'];
  const legs = ['pelvis', 'thighR', 'shinR', 'thighL', 'shinL'];
  return bakeRig(
    [
      part('pelvis', null, J.pelvis, pelvis()),
      part('torso', 'pelvis', J.torso, torso(rng)),
      part('head', 'torso', J.neck, head(rng)),
      part('upperArmR', 'torso', J.shoulderR, upperArm()),
      part('forearmR', 'upperArmR', J.elbowR, forearm()),
      part('upperArmL', 'torso', mirror(J.shoulderR), mirrorAll(upperArm())),
      part('forearmL', 'upperArmL', mirror(J.elbowR), mirrorAll(forearm())),
      part('thighR', 'pelvis', J.hipR, thigh()),
      part('shinR', 'thighR', J.kneeR, shin(J.kneeR[0])),
      part('thighL', 'pelvis', mirror(J.hipR), mirrorAll(thigh())),
      part('shinL', 'thighL', mirror(J.kneeR), shin(-J.kneeR[0])),
    ],
    { samples: 16, distance: 0.1, strength: 0.75, groundY: 0 },
    [
      [arms, legs],
      [['forearmR', 'forearmL'], ['torso']],
    ],
  );
}
