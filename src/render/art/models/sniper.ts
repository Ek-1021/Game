/**
 * The Sniper Rifle, low poly (beta 1.2, B1): a bolt-action chassis rifle in
 * the shape of Eren's reference picture (sand chassis, folding stock, grip
 * and scope; a long black barrel with a big muzzle brake; a box magazine).
 * Published figures used, for the Accuracy International AXMC with the 27 in
 * barrel and tactical brake: overall length 1250 mm with the stock out, a
 * 27 in (686 mm) barrel, a 10-round magazine (AXMC datasheet). Not published,
 * so drawn by eye from the picture: every height, the scope, the stock's
 * shape and where the grip and the magazine sit along the gun.
 *
 * Gun space: origin at the top-back of where the right hand grips (under the
 * chassis, where the web of the hand sits, as for the other guns), barrel
 * along +Z, up +Y, metres.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { bakeAO } from '../ao';
import { chamferBox, extrudeProfile, glow, merge, place, prism, type Pt2, shade } from '../geo';
import type { GunDetail } from './glock';

/** Height of the bore above the origin. */
const BORE_Y = 0.068;
const CHASSIS_REAR = -0.03;
const CHASSIS_FRONT = 0.495;
/** The barrel leaves the chassis here; 686 mm of it in all, the brake on its end. */
const BARREL_START = 0.322;
const BRAKE_LEN = 0.075;
/** 1250 mm overall, stock out: the butt pad's back is BUTT_Z. */
const BUTT_Z = -0.243;
const MUZZLE_Z = BUTT_Z + 1.25;
export const SNIPER_LENGTH = MUZZLE_Z - BUTT_Z;
export const SNIPER_MUZZLE: readonly [number, number, number] = [0, BORE_Y, MUZZLE_Z];
/** Centre of the butt pad: what sits in the shoulder. */
export const SNIPER_BUTT: readonly [number, number, number] = [0, -0.02, BUTT_Z];
/** Where the support hand holds the forend, on its axis. */
export const SNIPER_GRAB: readonly [number, number, number] = [0, 0.036, 0.33];

/** Side profiles are authored as (z forward, y up) and extruded across X. */
function side(points: Pt2[], width: number, bevel: number, color: number): BufferGeometry {
  return place(extrudeProfile(points, width, bevel, color), { rot: [0, -Math.PI / 2, 0] });
}

/** A round part along Z from z0 to z1, centred at height y. */
function tube(sides: number, r: number, z0: number, z1: number, color: number, y = BORE_Y): BufferGeometry {
  return place(prism(sides, r, r, z1 - z0, color), { pos: [0, y, (z0 + z1) / 2], rot: [Math.PI / 2, 0, 0] });
}

export function buildSniper(detail: GunDetail): BufferGeometry {
  const hero = detail === 'hero';
  const bevel = hero ? 0.003 : 0.002;
  const parts: BufferGeometry[] = [];

  // chassis: the long sand body round the action and the forend, a rail on top
  parts.push(
    side(
      [
        [CHASSIS_REAR, -0.004],
        [0.06, -0.004],
        [0.06, 0.0],
        [CHASSIS_FRONT, 0.0],
        [CHASSIS_FRONT, 0.074],
        [CHASSIS_REAR + 0.03, 0.098],
        [CHASSIS_REAR, 0.09],
      ],
      0.05,
      bevel,
      PAL.sniperSand,
    ),
  );
  parts.push(place(chamferBox(0.026, 0.01, CHASSIS_FRONT - 0.02, 0.002, PAL.sniperSandDark), { pos: [0, 0.103, (CHASSIS_FRONT + 0.02) / 2] }));
  // the bolt handle on the right, black
  parts.push(place(chamferBox(0.05, 0.008, 0.012, 0.002, PAL.sniperBlack), { pos: [-0.034, 0.07, 0.02], rot: [0, 0, -0.35] }));
  // pistol grip, raked back, and the trigger guard
  parts.push(
    side(
      [
        [-0.01, 0.0],
        [0.045, 0.0],
        [0.025, -0.11],
        [-0.03, -0.11],
      ],
      0.032,
      bevel,
      PAL.sniperSand,
    ),
  );
  parts.push(place(chamferBox(0.012, 0.006, 0.07, 0.0015, PAL.sniperBlack), { pos: [0, -0.036, 0.09] }));
  parts.push(place(chamferBox(0.004, 0.022, 0.006, 0.001, PAL.sniperBlack), { pos: [0, -0.016, 0.07], rot: [0.25, 0, 0] }));
  // box magazine ahead of the guard, its floor plate black
  parts.push(place(chamferBox(0.034, 0.08, 0.1, 0.003, PAL.sniperSandDark), { pos: [0, -0.04, 0.16] }));
  parts.push(place(chamferBox(0.036, 0.01, 0.104, 0.002, PAL.sniperBlack), { pos: [0, -0.083, 0.16] }));
  // folding stock: the skeleton arm, the cheek piece and the black butt pad
  parts.push(
    side(
      [
        [CHASSIS_REAR + 0.002, 0.085],
        [CHASSIS_REAR + 0.002, 0.0],
        [-0.12, -0.03],
        [BUTT_Z + 0.016, -0.075],
        [BUTT_Z + 0.016, 0.03],
        [-0.12, 0.03],
        [-0.09, 0.075],
      ],
      0.038,
      bevel,
      PAL.sniperSand,
    ),
  );
  parts.push(place(chamferBox(0.04, 0.03, 0.15, 0.004, PAL.sniperSandDark), { pos: [0, 0.1, -0.16] }));
  parts.push(place(chamferBox(0.044, 0.135, 0.016, 0.004, PAL.sniperBlack), { pos: [0, -0.02, BUTT_Z + 0.008] }));
  // barrel, black, from the chassis to the brake; the brake big and squared
  parts.push(tube(8, 0.012, BARREL_START, MUZZLE_Z - BRAKE_LEN, PAL.sniperBlack));
  parts.push(place(chamferBox(0.034, 0.034, BRAKE_LEN, 0.004, PAL.sniperBlack), { pos: [0, BORE_Y, MUZZLE_Z - BRAKE_LEN / 2] }));
  // scope: tube, turrets, a wide objective bell and rings on the rail
  const scopeY = 0.165;
  parts.push(tube(8, 0.018, -0.07, 0.25, PAL.sniperSand, scopeY));
  parts.push(place(prism(8, 0.034, 0.018, 0.08, PAL.sniperSand), { pos: [0, scopeY, 0.29], rot: [Math.PI / 2, 0, 0] }));
  parts.push(tube(8, 0.022, -0.11, -0.07, PAL.sniperSandDark, scopeY));
  parts.push(place(chamferBox(0.03, 0.03, 0.03, 0.004, PAL.sniperSand), { pos: [0, scopeY + 0.025, 0.08] }));
  parts.push(place(chamferBox(0.03, 0.026, 0.026, 0.004, PAL.sniperSand), { pos: [-0.026, scopeY, 0.08] }));
  for (const z of [0.0, 0.17]) {
    parts.push(place(chamferBox(0.03, 0.05, 0.022, 0.003, PAL.sniperSandDark), { pos: [0, 0.13, z] }));
  }
  // the lens catches the light
  parts.push(glow(tube(8, 0.03, 0.329, 0.331, PAL.sniperLens, scopeY), 0.35));

  if (hero) {
    // rail slots, forend vents, sling stud, the bore
    for (let i = 0; i < 8; i++) {
      parts.push(shade(place(chamferBox(0.028, 0.004, 0.006, 0, PAL.sniperSandDark), { pos: [0, 0.109, 0.02 + i * 0.055] }), 0.85));
    }
    for (let i = 0; i < 3; i++) {
      parts.push(place(chamferBox(0.052, 0.012, 0.04, 0.002, PAL.sniperSandDark), { pos: [0, 0.035, 0.28 + i * 0.07] }));
    }
    parts.push(place(chamferBox(0.008, 0.012, 0.016, 0.001, PAL.sniperBlack), { pos: [0, -0.006, 0.44] }));
    parts.push(tube(8, 0.0055, MUZZLE_Z - 0.002, MUZZLE_Z + 0.0005, PAL.tire));
  }

  const geo = merge(parts);
  if (hero) bakeAO(geo, { samples: 32, distance: 0.02, strength: 0.6 });
  return geo;
}
