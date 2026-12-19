/**
 * The Runner (X4): a starved, sinewy zombie that runs on all fours like an
 * animal. Bare-chested, ribs and a ridge of bleached spine showing through
 * the skin, jeans torn off at the knee, barefoot. A long low skull with a
 * jaw split wide, small glowing eyes, no hair. Arms longer than a man's,
 * ending in hooked claws: they are its front legs. Modelled standing (the
 * rig's rest pose); poseRunner drops it onto all fours.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { Rng } from '../../../core/rng';
import { type RigDef } from '../../rig/rig';
import { mirror, RUNNER_JOINTS as J } from '../../rig/skeletons';
import { ellipsoid, glow, hull, jitter, limb, mirrorX, taperBox, type Vec3 } from '../geo';
import { at, bakeRig, box, part } from './common';

function pelvis(): BufferGeometry[] {
  return [
    at(taperBox(0.26, 0.17, 0.24, 0.16, 0.15, 0.02, PAL.runnerJeans), 0, 0.89, 0),
    at(box(0.15, 0.07, 0.13, PAL.runnerJeans), 0, 0.825, 0),
    at(taperBox(0.265, 0.175, 0.26, 0.17, 0.026, 0, PAL.runnerJeansDark), 0, 0.96, 0), // waistband
  ];
}

function torso(rng: Rng): BufferGeometry[] {
  const pieces: BufferGeometry[] = [
    // narrow waist up to a bony chest
    jitter(at(taperBox(0.31, 0.19, 0.22, 0.14, 0.44, 0.03, PAL.runnerSkin), 0, 1.17, 0), 0.006, rng),
    at(taperBox(0.2, 0.11, 0.17, 0.1, 0.14, 0, PAL.runnerSkinDark), 0, 1.03, 0.02), // sunken belly
  ];
  // ribs: three bars a side across the chest
  for (let i = 0; i < 3; i++) {
    const y = 1.18 + i * 0.055;
    for (const x of [-0.075, 0.075]) pieces.push(at(box(0.085, 0.014, 0.014, PAL.runnerSkinDark), x, y, 0.094, [0, 0, x < 0 ? 0.25 : -0.25]));
  }
  // the spine stands out down the back as a row of bleached knobs
  for (let i = 0; i < 6; i++) {
    const y = 1.02 + i * 0.065;
    const s = 0.03 + 0.008 * Math.sin(i * 1.7);
    pieces.push(at(taperBox(0.012, 0.012, s, s, 0.05, 0, PAL.runnerBone), 0, y, -0.1 - s * 0.4, [-0.5, 0, 0]));
  }
  // shoulder blades jutting
  pieces.push(at(box(0.08, 0.1, 0.03, PAL.runnerSkinDark), -0.09, 1.3, -0.085, [0.2, 0.3, 0]));
  pieces.push(at(box(0.08, 0.1, 0.03, PAL.runnerSkinDark), 0.09, 1.3, -0.085, [0.2, -0.3, 0]));
  // old wounds
  pieces.push(at(box(0.06, 0.08, 0.006, PAL.zombieBlood), 0.06, 1.08, 0.084));
  return pieces;
}

function head(rng: Rng): BufferGeometry[] {
  const eye = (x: number): BufferGeometry[] => [
    at(box(0.032, 0.022, 0.012, PAL.zombieMouth), x, 1.6, 0.13),
    glow(at(box(0.017, 0.011, 0.01, PAL.zombieEye), x, 1.6, 0.136), 0.9),
  ];
  return [
    limb([0, 1.39, 0.01], [0, 1.5, 0.04], 0.04, 0.036, 6, PAL.runnerSkin), // sinewy neck
    // long low skull, stretched forward like a muzzle
    jitter(at(ellipsoid(0.085, 0.095, 0.125, 8, 5, PAL.runnerSkin), 0, 1.59, 0.04), 0.007, rng),
    at(box(0.14, 0.024, 0.05, PAL.runnerSkinDark), 0, 1.625, 0.125, [0.25, 0, 0]), // brow ridge
    ...eye(-0.033),
    ...eye(0.033),
    // a jaw split wide: dark gullet, upper and lower rows of teeth
    at(box(0.08, 0.07, 0.04, PAL.zombieMouth), 0, 1.525, 0.13),
    at(box(0.074, 0.014, 0.012, PAL.zombieTeeth), 0, 1.555, 0.152),
    at(taperBox(0.1, 0.09, 0.08, 0.07, 0.03, 0, PAL.runnerSkin), 0, 1.475, 0.1, [0.45, 0, 0]),
    at(box(0.066, 0.012, 0.012, PAL.zombieTeeth), 0, 1.495, 0.145, [0.45, 0, 0]),
    // fangs
    at(box(0.01, 0.03, 0.01, PAL.zombieTeeth), -0.03, 1.54, 0.155),
    at(box(0.01, 0.03, 0.01, PAL.zombieTeeth), 0.03, 1.54, 0.155),
  ];
}

function upperArm(): BufferGeometry[] {
  const s = J.shoulderR;
  const e = J.elbowR;
  return [
    at(ellipsoid(0.05, 0.048, 0.05, 6, 4, PAL.runnerSkin), ...s),
    limb(s, [e[0], e[1] + 0.02, e[2]], 0.042, 0.034, 6, PAL.runnerSkin),
    limb([s[0] - 0.01, s[1] - 0.06, 0.03], [e[0], e[1] + 0.06, 0.02], 0.022, 0.012, 4, PAL.runnerSkinDark), // sinew
  ];
}

/** Long forearm and a hooked, clawed hand: the front foot when it runs. */
function forearm(): BufferGeometry[] {
  const e = J.elbowR;
  const x = -0.2;
  const pieces = [
    limb([e[0], e[1] + 0.02, 0], [x, 0.69, 0.01], 0.034, 0.026, 6, PAL.runnerSkin),
    // knuckly palm
    at(taperBox(0.05, 0.04, 0.06, 0.07, 0.08, 0, PAL.runnerSkinDark), x, 0.64, 0.02),
  ];
  for (const z of [-0.01, 0.015, 0.04]) {
    pieces.push(limb([x, 0.6, z], [x - 0.004, 0.55, z + 0.02], 0.011, 0.008, 4, PAL.runnerSkinDark));
    pieces.push(limb([x - 0.004, 0.555, z + 0.018], [x - 0.006, 0.515, z + 0.045], 0.007, 0.002, 4, PAL.runnerBone)); // claw
  }
  pieces.push(limb([x + 0.025, 0.63, 0.05], [x + 0.03, 0.58, 0.075], 0.009, 0.002, 4, PAL.runnerBone)); // thumb claw
  return pieces;
}

function thigh(): BufferGeometry[] {
  return [limb([J.hipR[0], 0.91, 0], J.kneeR, 0.072, 0.054, 6, PAL.runnerJeans)];
}

/** Jeans torn off at the knee, a bare shin and a long bare foot. */
function shin(rng: Rng, x: number): BufferGeometry[] {
  const k = J.kneeR;
  const foot: Vec3[] = [];
  for (const s of [-1, 1]) {
    foot.push([x + s * 0.034, 0, -0.05], [x + s * 0.03, 0.07, -0.04], [x + s * 0.04, 0, 0.15], [x + s * 0.028, 0.03, 0.165]);
  }
  foot.push([x, 0.075, 0.03]);
  return [
    limb([x, 0.5, k[2]], [x, 0.4, 0.008], 0.058, 0.056, 6, PAL.runnerJeans),
    at(taperBox(0.04, 0.016, 0.016, 0.012, 0.07, 0, PAL.runnerJeansDark), x + 0.03, 0.375, 0.03, [0, 0, 0.2]), // torn edge
    at(taperBox(0.04, 0.016, 0.016, 0.012, 0.06, 0, PAL.runnerJeansDark), x - 0.03, 0.38, -0.03, [0, 0, -0.15]),
    limb([x, 0.42, 0.006], [x, 0.07, 0], 0.036, 0.028, 5, PAL.runnerSkin),
    jitter(hull(foot, PAL.runnerSkinDark), 0.004, rng),
  ];
}

export function buildRunnerRig(): RigDef {
  const rng = new Rng(5151);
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
      part('shinR', 'thighR', J.kneeR, shin(rng, J.kneeR[0])),
      part('thighL', 'pelvis', mirror(J.hipR), mirrorAll(thigh())),
      part('shinL', 'thighL', mirror(J.kneeR), shin(rng, -J.kneeR[0])),
    ],
    { samples: 16, distance: 0.08, strength: 0.75, groundY: 0 },
    [
      [arms, legs],
      [['forearmR', 'forearmL'], ['torso']],
    ],
  );
}
