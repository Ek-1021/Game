/**
 * The spitter: taller and thinner than the walker, in a filthy hoodie with
 * the hood down. Long pale skull, a lower jaw that hangs open on its own
 * part (it gapes wide before a spit), and a swollen glowing turquoise sac
 * on the throat (its own part, so it can inflate) — the warning the player
 * learns to read. Acid has dribbled down the hoodie front.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { Rng } from '../../../core/rng';
import { type RigDef } from '../../rig/rig';
import { mirror, SPITTER_JOINTS as J } from '../../rig/skeletons';
import { ellipsoid, glow, hull, jitter, limb, mirrorX, paint, taperBox, type Vec3 } from '../geo';
import { at, bakeRig, box, part } from './common';

const ACID_DRIP = 0.35;

function pelvis(): BufferGeometry[] {
  return [
    at(taperBox(0.26, 0.17, 0.25, 0.16, 0.15, 0.02, PAL.zombiePants), 0, 0.955, 0),
    at(box(0.15, 0.07, 0.13, PAL.zombiePants), 0, 0.89, 0),
  ];
}

function torso(rng: Rng): BufferGeometry[] {
  return [
    jitter(at(taperBox(0.32, 0.19, 0.27, 0.17, 0.44, 0.025, PAL.spitterHood), 0, 1.22, 0), 0.005, rng),
    at(taperBox(0.278, 0.178, 0.272, 0.174, 0.04, 0, PAL.spitterHoodDark), 0, 1.0, 0), // hem band
    at(box(0.17, 0.085, 0.016, PAL.spitterHoodDark), 0, 1.1, 0.088), // front pocket
    // hood down behind the neck
    jitter(at(ellipsoid(0.12, 0.075, 0.085, 6, 4, PAL.spitterHoodDark), 0, 1.46, -0.075), 0.008, rng),
    // drawstrings
    at(box(0.008, 0.1, 0.008, PAL.zombieShirt), -0.045, 1.37, 0.1),
    at(box(0.008, 0.08, 0.008, PAL.zombieShirt), 0.05, 1.38, 0.1),
    // acid dribbled down the front
    glow(at(box(0.022, 0.16, 0.006, PAL.spitterVein), 0.015, 1.27, 0.098), ACID_DRIP),
    glow(at(box(0.016, 0.09, 0.006, PAL.spitterVein), -0.03, 1.3, 0.098), ACID_DRIP),
  ];
}

function head(rng: Rng): BufferGeometry[] {
  const eye = (x: number): BufferGeometry[] => [
    at(box(0.034, 0.026, 0.012, PAL.zombieMouth), x, 1.752, 0.114),
    glow(at(box(0.018, 0.012, 0.01, PAL.zombieEye), x, 1.752, 0.12), 0.9),
  ];
  return [
    limb([0, 1.44, 0.01], [0, 1.6, 0.04], 0.04, 0.037, 6, PAL.zombieSkinLight), // long thin neck
    jitter(at(ellipsoid(0.088, 0.13, 0.1, 8, 5, PAL.zombieSkinLight), 0, 1.74, 0.03), 0.006, rng),
    at(box(0.13, 0.02, 0.03, PAL.zombieSkin), 0, 1.778, 0.11), // brow
    ...eye(-0.034),
    ...eye(0.034),
    at(box(0.02, 0.026, 0.01, PAL.zombieMouth), 0, 1.716, 0.123), // nose slits
    at(box(0.075, 0.03, 0.02, PAL.zombieMouth), 0, 1.672, 0.104), // roof of the mouth
    at(box(0.07, 0.016, 0.012, PAL.zombieTeeth), 0, 1.668, 0.112), // upper teeth
  ];
}

/** Long lower jaw, closed at rest (the pose hangs it open). */
function jaw(): BufferGeometry[] {
  const pts: Vec3[] = [];
  for (const s of [-1, 1]) {
    pts.push([s * 0.035, 1.656, 0.112], [s * 0.066, 1.656, 0.025], [s * 0.03, 1.56, 0.115], [s * 0.05, 1.6, 0.015]);
  }
  pts.push([0, 1.55, 0.12]);
  const bone = hull(pts, PAL.zombieSkinLight);
  paint(bone, (_, n) => n.y > 0.6, PAL.zombieMouth); // inside of the mouth
  return [
    bone,
    glow(at(box(0.05, 0.008, 0.06, PAL.spitterSac), 0, 1.658, 0.07), 0.9), // acid pooled in the mouth
    at(box(0.058, 0.014, 0.01, PAL.zombieTeeth), 0, 1.663, 0.108),
    glow(limb([0, 1.565, 0.118], [0, 1.47, 0.124], 0.006, 0.004, 4, PAL.spitterSac), 0.8), // drool
  ];
}

/** Throat sac: glowing, veined, swelling about its joint. */
function sac(): BufferGeometry[] {
  const c: Vec3 = [J.sac[0], J.sac[1], J.sac[2] + 0.03];
  const vein = (a: Vec3, b: Vec3): BufferGeometry => glow(limb(a, b, 0.007, 0.006, 4, PAL.spitterVein), 0.4);
  return [
    glow(at(ellipsoid(0.11, 0.095, 0.09, 8, 6, PAL.spitterSac), ...c), 0.9),
    vein([-0.05, 1.48, 0.2], [-0.025, 1.38, 0.218]),
    vein([0.04, 1.49, 0.2], [0.066, 1.4, 0.2]),
    vein([0.0, 1.505, 0.19], [0.014, 1.44, 0.226]),
    glow(at(ellipsoid(0.02, 0.02, 0.018, 5, 3, PAL.spitterSac), 0.07, 1.45, 0.2), 1),
    glow(at(ellipsoid(0.016, 0.016, 0.015, 5, 3, PAL.spitterSac), -0.075, 1.415, 0.19), 1),
  ];
}

function upperArm(): BufferGeometry[] {
  const s = J.shoulderR;
  const e = J.elbowR;
  return [
    at(ellipsoid(0.056, 0.05, 0.056, 6, 4, PAL.spitterHood), ...s),
    limb(s, [e[0], e[1] + 0.02, e[2]], 0.05, 0.044, 6, PAL.spitterHood),
  ];
}

function forearm(): BufferGeometry[] {
  const e = J.elbowR;
  const x = -0.195;
  const pieces = [
    limb([e[0], e[1] + 0.03, 0], [x, 0.9, 0], 0.046, 0.042, 6, PAL.spitterHood),
    limb([x, 0.925, 0], [x, 0.885, 0], 0.045, 0.044, 6, PAL.spitterHoodDark), // cuff
    limb([x, 0.9, 0], [x - 0.002, 0.84, 0.002], 0.025, 0.022, 5, PAL.zombieSkinLight),
    at(taperBox(0.024, 0.05, 0.028, 0.06, 0.07, 0, PAL.zombieSkinLight), x - 0.002, 0.805, 0.01),
  ];
  for (const z of [-0.008, 0.012, 0.032]) {
    pieces.push(limb([x - 0.002, 0.772, z], [x - 0.004, 0.69, z + 0.014], 0.008, 0.005, 4, PAL.zombieSkin));
  }
  return pieces;
}

function thigh(): BufferGeometry[] {
  return [limb([J.hipR[0], 0.98, 0], J.kneeR, 0.072, 0.052, 6, PAL.zombiePants)];
}

function shin(): BufferGeometry[] {
  const k = J.kneeR;
  const x = k[0];
  const pts: Vec3[] = [];
  for (const s of [-1, 1]) {
    pts.push([x + s * 0.04, 0.02, -0.06], [x + s * 0.038, 0.085, -0.05], [x + s * 0.042, 0.02, 0.14], [x + s * 0.03, 0.06, 0.15]);
    pts.push([x + s * 0.036, 0.08, 0.04]);
  }
  return [
    limb([x, 0.53, k[2]], [x, 0.12, 0], 0.052, 0.044, 6, PAL.zombiePants),
    limb([x, 0.15, 0], [x, 0.1, 0.002], 0.048, 0.05, 6, PAL.zombiePantsDark),
    hull(pts, PAL.zombieShoe),
    at(box(0.086, 0.02, 0.23, PAL.zombieShirtDark), x, 0.01, 0.045), // worn sneaker sole
  ];
}

export function buildSpitterRig(): RigDef {
  const rng = new Rng(4747);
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
      part('shinR', 'thighR', J.kneeR, shin()),
      part('thighL', 'pelvis', mirror(J.hipR), mirrorAll(thigh())),
      part('shinL', 'thighL', mirror(J.kneeR), mirrorAll(shin())),
      part('jaw', 'head', J.jaw, jaw()),
      part('sac', 'torso', J.sac, sac()),
    ],
    { samples: 16, distance: 0.08, strength: 0.75, groundY: 0 },
    [
      [arms, legs],
      [['forearmR', 'forearmL'], ['torso']],
    ],
  );
}
