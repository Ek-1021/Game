/**
 * The walker: the ordinary zombie (and, scaled ×2.6, the boss). Gaunt, in
 * a torn work shirt and old trousers, one shoe lost and that trouser leg
 * ripped to the shin. Lumpy skull, heavy brow over small glowing eyes, no
 * nose, slack open jaw. Long thin arms ending in big hands (hands are part
 * of the forearm). Built cheap: the whole body is drawn for hundreds of
 * zombies at once, so small details use unbevelled boxes.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { Rng } from '../../../core/rng';
import { type RigDef } from '../../rig/rig';
import { mirror, WALKER_JOINTS as J } from '../../rig/skeletons';
import { ellipsoid, glow, hull, jitter, limb, mirrorX, taperBox, type Vec3 } from '../geo';
import { at, bakeRig, box, part } from './common';

/** A torn cloth flap hanging from (x, y, z): a wedge narrowing downward. */
function flap(x: number, y: number, z: number, w: number, h: number, color: number, tilt: number): BufferGeometry {
  return at(taperBox(w, 0.016, w * 0.25, 0.012, h, 0, color), x, y - h / 2, z, [0, 0, tilt]);
}

function pelvis(): BufferGeometry[] {
  return [
    at(taperBox(0.3, 0.19, 0.28, 0.18, 0.16, 0.02, PAL.zombiePants), 0, 0.92, 0),
    at(box(0.17, 0.07, 0.14, PAL.zombiePants), 0, 0.855, 0),
    at(taperBox(0.305, 0.195, 0.3, 0.19, 0.028, 0, PAL.zombiePantsDark), 0, 0.995, 0), // waistband
  ];
}

function torso(rng: Rng): BufferGeometry[] {
  const pieces: BufferGeometry[] = [
    // sunken belly showing under the shirt
    at(taperBox(0.27, 0.16, 0.24, 0.15, 0.2, 0, PAL.zombieSkin), 0, 1.06, 0.005),
    jitter(at(taperBox(0.37, 0.21, 0.31, 0.19, 0.36, 0.025, PAL.zombieShirt), 0, 1.27, 0), 0.006, rng),
    // a tear over the ribs
    at(box(0.1, 0.12, 0.02, PAL.zombieSkinDark), 0.075, 1.22, 0.094),
    at(box(0.085, 0.012, 0.012, PAL.zombieSkin), 0.075, 1.245, 0.104),
    at(box(0.08, 0.012, 0.012, PAL.zombieSkin), 0.075, 1.205, 0.104),
    // old stains
    at(box(0.07, 0.09, 0.006, PAL.zombieBlood), -0.07, 1.36, 0.104),
    at(box(0.12, 0.05, 0.006, PAL.zombieBlood), 0.03, 1.12, -0.096),
    // collar points
    at(box(0.06, 0.05, 0.016, PAL.zombieShirtDark), -0.055, 1.43, 0.085, [-0.3, 0, 0.5]),
    at(box(0.06, 0.05, 0.016, PAL.zombieShirtDark), 0.055, 1.43, 0.085, [-0.3, 0, -0.5]),
  ];
  // ragged hem
  const hem: [number, number][] = [
    [-0.14, 0.09],
    [-0.05, 0.1],
    [0.1, 0.09],
    [-0.11, -0.09],
    [0.02, -0.095],
    [0.13, -0.09],
  ];
  hem.forEach(([x, z], i) => {
    const color = i % 2 ? PAL.zombieShirtDark : PAL.zombieShirt;
    pieces.push(flap(x, 1.1, z, rng.range(0.05, 0.08), rng.range(0.06, 0.1), color, rng.range(-0.25, 0.25)));
  });
  return pieces;
}

function head(rng: Rng): BufferGeometry[] {
  const c: Vec3 = [0, 1.615, 0.035];
  const eye = (x: number): BufferGeometry[] => [
    at(box(0.036, 0.026, 0.012, PAL.zombieMouth), x, 1.625, 0.128), // sunken socket
    glow(at(box(0.018, 0.012, 0.01, PAL.zombieEye), x, 1.625, 0.134), 0.9),
  ];
  return [
    limb([0, 1.42, 0], [0, 1.55, 0.03], 0.047, 0.042, 6, PAL.zombieSkin),
    jitter(at(ellipsoid(0.098, 0.115, 0.106, 8, 5, PAL.zombieSkin), ...c), 0.008, rng),
    at(box(0.16, 0.03, 0.05, PAL.zombieSkinDark), 0, 1.65, 0.118, [0.15, 0, 0]), // brow
    ...eye(-0.036),
    ...eye(0.036),
    at(box(0.024, 0.03, 0.01, PAL.zombieMouth), 0, 1.592, 0.135), // no nose
    // slack open mouth: upper teeth, dark mouth, hanging jaw with lower teeth
    at(box(0.075, 0.042, 0.02, PAL.zombieMouth), 0, 1.545, 0.122),
    at(box(0.068, 0.013, 0.01, PAL.zombieTeeth), 0, 1.565, 0.131),
    at(taperBox(0.112, 0.1, 0.09, 0.08, 0.034, 0, PAL.zombieSkin), 0, 1.508, 0.08, [0.3, 0, 0]),
    at(box(0.056, 0.012, 0.01, PAL.zombieTeeth), 0, 1.527, 0.127, [0.3, 0, 0]),
    at(box(0.02, 0.046, 0.03, PAL.zombieSkinDark), 0.098, 1.615, 0.02), // the one ear left
    // a few tufts of hair
    jitter(at(box(0.06, 0.014, 0.05, PAL.hair), 0.02, 1.721, 0.0, [0, 0, -0.2]), 0.004, rng),
    jitter(at(box(0.05, 0.014, 0.05, PAL.hair), -0.04, 1.708, -0.04, [0.3, 0, 0.35]), 0.004, rng),
    jitter(at(box(0.07, 0.014, 0.045, PAL.hair), 0.01, 1.68, -0.072, [1.0, 0, 0]), 0.004, rng),
  ];
}

function upperArm(): BufferGeometry[] {
  const s = J.shoulderR;
  const e = J.elbowR;
  return [
    at(ellipsoid(0.062, 0.058, 0.062, 6, 4, PAL.zombieShirt), ...s),
    limb(s, [-0.208, 1.27, 0], 0.06, 0.056, 6, PAL.zombieShirt), // torn short sleeve
    flap(-0.24, 1.275, 0.02, 0.035, 0.05, PAL.zombieShirtDark, 0.2),
    limb([-0.208, 1.3, 0], [e[0], e[1] + 0.02, e[2]], 0.041, 0.035, 5, PAL.zombieSkin),
  ];
}

function forearm(): BufferGeometry[] {
  const e = J.elbowR;
  const w: Vec3 = [-0.222, 0.835, 0.005];
  const pieces = [
    limb([e[0], e[1] + 0.025, 0], w, 0.037, 0.028, 5, PAL.zombieSkin),
    // big flat hand, long fingers, hanging
    at(taperBox(0.03, 0.06, 0.034, 0.075, 0.085, 0, PAL.zombieSkin), -0.222, 0.79, 0.012),
    limb([-0.214, 0.8, 0.045], [-0.208, 0.745, 0.072], 0.011, 0.008, 4, PAL.zombieSkinDark), // thumb
  ];
  for (const z of [-0.012, 0.012, 0.036]) {
    pieces.push(limb([-0.222, 0.752, z], [-0.226, 0.672, z + 0.018], 0.011, 0.007, 4, PAL.zombieSkinDark));
  }
  return pieces;
}

function thigh(stained: boolean): BufferGeometry[] {
  const pieces = [limb([J.hipR[0], 0.94, 0], J.kneeR, 0.086, 0.062, 6, PAL.zombiePants)];
  if (stained) pieces.push(at(box(0.05, 0.12, 0.012, PAL.zombieBlood), -0.12, 0.66, 0.068, [0.05, 0, 0.1]));
  return pieces;
}

function shoe(x: number): BufferGeometry {
  const pts: Vec3[] = [];
  for (const s of [-1, 1]) {
    pts.push([x + s * 0.045, 0, -0.065], [x + s * 0.044, 0.09, -0.055], [x + s * 0.047, 0, 0.14], [x + s * 0.035, 0.055, 0.15]);
    pts.push([x + s * 0.042, 0.085, 0.04]);
  }
  return hull(pts, PAL.zombieShoe);
}

/** Right shin: trouser leg down to an old shoe. */
function shinShod(): BufferGeometry[] {
  const k = J.kneeR;
  return [
    limb([k[0], 0.51, k[2]], [-0.1, 0.12, 0], 0.062, 0.052, 6, PAL.zombiePants),
    limb([-0.1, 0.16, 0], [-0.1, 0.1, 0.002], 0.055, 0.057, 6, PAL.zombiePantsDark),
    shoe(-0.1),
  ];
}

/** Left shin (model space +X): trouser leg torn off at mid-shin, bare foot. */
function shinBare(rng: Rng): BufferGeometry[] {
  const x = -J.kneeR[0];
  const foot: Vec3[] = [];
  for (const s of [-1, 1]) {
    foot.push([x + s * 0.035, 0, -0.04], [x + s * 0.03, 0.07, -0.03], [x + s * 0.042, 0, 0.12], [x + s * 0.03, 0.03, 0.135]);
  }
  foot.push([x, 0.075, 0.03]);
  return [
    limb([x, 0.51, J.kneeR[2]], [x, 0.33, 0.005], 0.062, 0.058, 6, PAL.zombiePants),
    flap(x - 0.045, 0.335, 0.02, 0.05, 0.07, PAL.zombiePantsDark, 0.15),
    flap(x + 0.03, 0.335, 0.04, 0.045, 0.09, PAL.zombiePants, -0.2),
    flap(x + 0.01, 0.335, -0.045, 0.05, 0.06, PAL.zombiePantsDark, 0.1),
    limb([x, 0.35, 0.005], [x, 0.07, 0], 0.04, 0.032, 5, PAL.zombieSkin),
    jitter(hull(foot, PAL.zombieSkinDark), 0.004, rng),
  ];
}

export function buildWalkerRig(): RigDef {
  const rng = new Rng(2323);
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
      part('thighR', 'pelvis', J.hipR, thigh(true)),
      part('shinR', 'thighR', J.kneeR, shinShod()),
      part('thighL', 'pelvis', mirror(J.hipR), mirrorAll(thigh(false))),
      part('shinL', 'thighL', mirror(J.kneeR), shinBare(rng)),
    ],
    { samples: 16, distance: 0.08, strength: 0.75, groundY: 0 },
    [
      [arms, legs],
      [['forearmR', 'forearmL'], ['torso']],
    ],
  );
}
