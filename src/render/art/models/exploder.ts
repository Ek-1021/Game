/**
 * The Exploder (X6): a zombie swollen to bursting. A taut, yellowed belly
 * (its own part, so it can pulse) covered in boils that glow orange-red
 * from the gas inside, a shirt split open around it, thin arms and legs
 * that look too small to carry it, the head sunk into a fat neck. The
 * boils are the warning: they pulse faster as it closes in.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { Rng } from '../../../core/rng';
import { type RigDef } from '../../rig/rig';
import { EXPLODER_JOINTS as J, mirror } from '../../rig/skeletons';
import { ellipsoid, glow, hull, jitter, limb, mirrorX, taperBox, type Vec3 } from '../geo';
import { at, bakeRig, box, part } from './common';

function pelvis(): BufferGeometry[] {
  return [
    at(taperBox(0.36, 0.26, 0.32, 0.23, 0.16, 0.02, PAL.zombiePants), 0, 0.85, 0),
    at(box(0.2, 0.08, 0.16, PAL.zombiePants), 0, 0.78, 0),
    at(taperBox(0.37, 0.27, 0.36, 0.26, 0.03, 0, PAL.zombiePantsDark), 0, 0.93, 0), // waistband cutting in
  ];
}

/** Chest and shoulders; the belly hangs in front as its own part. */
function torso(rng: Rng): BufferGeometry[] {
  return [
    jitter(at(taperBox(0.46, 0.3, 0.4, 0.3, 0.42, 0.05, PAL.exploderSkin), 0, 1.18, -0.02), 0.008, rng),
    // the shirt split open: what is left of it over the shoulders, torn flaps down the back
    at(taperBox(0.48, 0.32, 0.46, 0.3, 0.1, 0.02, PAL.zombieShirt), 0, 1.37, -0.03),
    at(taperBox(0.16, 0.016, 0.05, 0.012, 0.22, 0, PAL.zombieShirtDark), -0.12, 1.21, -0.185, [0, 0, 0.12]),
    at(taperBox(0.14, 0.016, 0.05, 0.012, 0.18, 0, PAL.zombieShirt), 0.1, 1.23, -0.185, [0, 0, -0.1]),
    // boils on the back too
    glow(at(ellipsoid(0.04, 0.035, 0.03, 6, 3, PAL.exploderBoil), 0.1, 1.24, -0.17), 0.85),
    glow(at(ellipsoid(0.03, 0.028, 0.025, 5, 3, PAL.exploderBoil), -0.08, 1.12, -0.17), 0.85),
  ];
}

/** The swollen belly with its glowing boils; it swells and shrinks about its centre. */
function belly(rng: Rng): BufferGeometry[] {
  const c: Vec3 = [J.belly[0], J.belly[1], J.belly[2]];
  const pieces: BufferGeometry[] = [
    jitter(at(ellipsoid(0.27, 0.25, 0.25, 9, 6, PAL.exploderSkin), ...c), 0.01, rng),
    // stretch marks
    at(box(0.012, 0.18, 0.01, PAL.exploderSkinDark), -0.12, c[1], c[2] + 0.21, [0, 0.5, 0.2]),
    at(box(0.012, 0.16, 0.01, PAL.exploderSkinDark), 0.14, c[1] + 0.02, c[2] + 0.2, [0, -0.5, -0.25]),
  ];
  // boils over the front: a bright core on a swollen rim
  const boils: [number, number, number][] = [
    [-0.1, 0.08, 0.05],
    [0.08, 0.12, 0.04],
    [0.15, -0.04, 0.045],
    [-0.04, -0.1, 0.055],
    [0.02, 0.0, 0.035],
    [-0.18, -0.06, 0.04],
    [0.09, -0.15, 0.035],
  ];
  for (const [x, y, r] of boils) {
    // on the surface of the ellipsoid, facing out
    const z = c[2] + 0.25 * Math.sqrt(Math.max(0, 1 - (x / 0.27) ** 2 - (y / 0.25) ** 2));
    pieces.push(glow(at(ellipsoid(r, r, r * 0.7, 6, 3, PAL.exploderBoil), x, c[1] + y, z), 0.85));
    pieces.push(glow(at(ellipsoid(r * 0.45, r * 0.45, r * 0.4, 5, 3, PAL.exploderBoilCore), x, c[1] + y, z + r * 0.45), 1));
  }
  return pieces;
}

function head(rng: Rng): BufferGeometry[] {
  const eye = (x: number): BufferGeometry[] => [
    at(box(0.032, 0.022, 0.012, PAL.zombieMouth), x, 1.62, 0.15),
    glow(at(box(0.017, 0.011, 0.01, PAL.zombieEye), x, 1.62, 0.156), 0.9),
  ];
  return [
    limb([0, 1.42, 0.02], [0, 1.54, 0.06], 0.11, 0.09, 7, PAL.exploderSkin), // fat neck
    jitter(at(ellipsoid(0.1, 0.105, 0.1, 8, 5, PAL.exploderSkin), 0, 1.6, 0.06), 0.008, rng),
    ...eye(-0.035),
    ...eye(0.035),
    // a puffed face: swollen cheeks, a small round open mouth
    at(ellipsoid(0.035, 0.03, 0.03, 5, 3, PAL.exploderSkinDark), -0.06, 1.57, 0.13),
    at(ellipsoid(0.035, 0.03, 0.03, 5, 3, PAL.exploderSkinDark), 0.06, 1.57, 0.13),
    at(box(0.04, 0.035, 0.02, PAL.zombieMouth), 0, 1.55, 0.155),
    glow(at(ellipsoid(0.022, 0.02, 0.016, 5, 3, PAL.exploderBoil), 0.06, 1.67, 0.12), 0.85), // a boil on the brow
  ];
}

function upperArm(): BufferGeometry[] {
  const s = J.shoulderR;
  const e = J.elbowR;
  return [
    at(ellipsoid(0.06, 0.055, 0.06, 6, 4, PAL.zombieShirt), ...s),
    limb(s, [e[0], e[1] + 0.02, e[2]], 0.046, 0.04, 6, PAL.exploderSkin),
  ];
}

function forearm(): BufferGeometry[] {
  const e = J.elbowR;
  const w: Vec3 = [e[0] - 0.01, 0.86, 0.03];
  return [
    limb([e[0], e[1] + 0.02, e[2]], w, 0.04, 0.032, 6, PAL.exploderSkin),
    at(taperBox(0.03, 0.055, 0.04, 0.07, 0.08, 0, PAL.exploderSkinDark), w[0], 0.81, 0.035), // pudgy hand
    limb([w[0], 0.78, 0.04], [w[0] - 0.005, 0.73, 0.06], 0.012, 0.008, 4, PAL.exploderSkinDark),
  ];
}

function thigh(): BufferGeometry[] {
  return [limb([J.hipR[0], 0.88, 0], J.kneeR, 0.09, 0.065, 6, PAL.zombiePants)];
}

function shin(x: number): BufferGeometry[] {
  const k = J.kneeR;
  const shoe: Vec3[] = [];
  for (const s of [-1, 1]) {
    shoe.push([x + s * 0.05, 0, -0.07], [x + s * 0.048, 0.09, -0.06], [x + s * 0.05, 0, 0.14], [x + s * 0.04, 0.055, 0.15]);
  }
  shoe.push([x, 0.09, 0.04]);
  return [
    limb([x, 0.48, k[2]], [x, 0.12, 0.005], 0.066, 0.055, 6, PAL.zombiePants),
    hull(shoe, PAL.zombieShoe),
  ];
}

export function buildExploderRig(): RigDef {
  const rng = new Rng(6464);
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
      part('belly', 'torso', J.belly, belly(rng)),
    ],
    { samples: 16, distance: 0.09, strength: 0.75, groundY: 0 },
    [
      [arms, legs],
      [['forearmR', 'forearmL'], ['torso', 'belly']],
    ],
  );
}
