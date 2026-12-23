/**
 * The Minigun, low poly (beta 1.2, B2): a six-barrel rotary machine gun in
 * the shape of Eren's reference picture (black housing; six dark barrels in a
 * cluster held by clamps, a slotted flash hider round their ends; a carrying
 * handle and a sight frame on top; an olive ammunition box under it).
 * Published figures used, for the M134: 801.6 mm long, 558.8 mm barrels, six
 * of them (Wikipedia's M134 Minigun article, infobox). Not published, so
 * drawn by eye from the picture: the housing, the clamps, the hider, the box.
 *
 * Eren's picture shows a gun on a mount, with a spade handle on top at the
 * back. The soldier holds it in both hands in front of his chest, so it gets a
 * pistol grip and a front grip under it (the support hand closes round the
 * front grip as the right hand does round the pistol grip); the top handle
 * and the sight frame stay as in the picture.
 *
 * Gun space: origin at the top-back of the pistol grip, barrels along +Z,
 * up +Y, metres.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { bakeAO } from '../ao';
import { chamferBox, glow, merge, place, prism, shade } from '../geo';
import type { GunDetail } from './glock';

/** Axis of the barrel cluster above the origin. */
const AXIS_Y = 0.085;
const HOUSING_REAR = -0.125;
const HOUSING_FRONT = 0.12;
/** 801.6 mm overall. */
const MUZZLE_Z = HOUSING_REAR + 0.8016;
/** 558.8 mm barrels, ending at the muzzle. */
const BARREL_START = MUZZLE_Z - 0.5588;
/** Radius of the circle the six barrels stand on. */
const CLUSTER_R = 0.028;
export const MINIGUN_LENGTH = MUZZLE_Z - HOUSING_REAR;
export const MINIGUN_MUZZLE: readonly [number, number, number] = [0, AXIS_Y, MUZZLE_Z];
/** The back of the housing, which the soldier braces against his right side. */
export const MINIGUN_BUTT: readonly [number, number, number] = [0, AXIS_Y - 0.02, HOUSING_REAR];
/** The top-back of the front grip, where the support hand closes round it. */
export const MINIGUN_GRAB: readonly [number, number, number] = [0, AXIS_Y - 0.072, 0.27];

/** A round part along Z from z0 to z1, its axis at (x, y). */
function tube(sides: number, r: number, z0: number, z1: number, color: number, y = AXIS_Y, x = 0): BufferGeometry {
  return place(prism(sides, r, r, z1 - z0, color), { pos: [x, y, (z0 + z1) / 2], rot: [Math.PI / 2, 0, 0] });
}

export function buildMinigun(detail: GunDetail): BufferGeometry {
  const hero = detail === 'hero';
  const parts: BufferGeometry[] = [];

  // housing: the long black box round the rotor and the motor, the feed chute on its side
  parts.push(place(chamferBox(0.09, 0.1, HOUSING_FRONT - HOUSING_REAR, 0.008, PAL.minigunBlack), {
    pos: [0, AXIS_Y + 0.01, (HOUSING_REAR + HOUSING_FRONT) / 2],
  }));
  parts.push(place(chamferBox(0.07, 0.06, 0.14, 0.006, PAL.minigunEdge), { pos: [0, AXIS_Y - 0.06, -0.02] }));
  // the rotor's front collar where the barrels start
  parts.push(tube(12, 0.052, HOUSING_FRONT, BARREL_START + 0.03, PAL.minigunBlack));
  // six barrels round the axis
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    parts.push(tube(6, 0.0085, BARREL_START, MUZZLE_Z - 0.01, PAL.minigunBarrel, AXIS_Y + Math.sin(a) * CLUSTER_R, Math.cos(a) * CLUSTER_R));
  }
  // clamps along the cluster: a wide one, two thin ones
  parts.push(tube(12, 0.045, 0.39, 0.425, PAL.minigunBlack));
  parts.push(tube(12, 0.042, 0.49, 0.5, PAL.minigunBlack));
  parts.push(tube(12, 0.042, 0.56, 0.57, PAL.minigunBlack));
  // the slotted flash hider round the ends
  parts.push(tube(12, 0.05, MUZZLE_Z - 0.09, MUZZLE_Z, PAL.minigunBlack));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    parts.push(
      shade(
        place(chamferBox(0.004, 0.022, 0.06, 0, PAL.minigunBarrel), {
          pos: [Math.cos(a) * 0.05, AXIS_Y + Math.sin(a) * 0.05, MUZZLE_Z - 0.045],
          rot: [0, 0, a],
        }),
        0.8,
      ),
    );
  }
  // carrying handle on top, the sight frame in front of it
  parts.push(place(chamferBox(0.016, 0.012, 0.16, 0.003, PAL.minigunBlack), { pos: [0, AXIS_Y + 0.12, -0.03] }));
  for (const z of [-0.1, 0.04]) parts.push(place(chamferBox(0.016, 0.06, 0.016, 0.003, PAL.minigunBlack), { pos: [0, AXIS_Y + 0.09, z] }));
  parts.push(place(chamferBox(0.06, 0.006, 0.012, 0.002, PAL.minigunBlack), { pos: [0, AXIS_Y + 0.17, 0.12] }));
  for (const x of [-0.027, 0.027]) parts.push(place(chamferBox(0.006, 0.07, 0.012, 0.002, PAL.minigunBlack), { pos: [x, AXIS_Y + 0.135, 0.12] }));
  parts.push(place(chamferBox(0.06, 0.012, 0.03, 0.003, PAL.minigunBlack), { pos: [0, AXIS_Y + 0.1, 0.12] }));
  // pistol grip under the back of the housing, the front grip under the collar
  parts.push(place(chamferBox(0.03, 0.11, 0.035, 0.006, PAL.minigunBlack), { pos: [0, -0.05, -0.01], rot: [-0.25, 0, 0] }));
  parts.push(place(chamferBox(0.03, 0.1, 0.034, 0.006, PAL.minigunBlack), { pos: [0, MINIGUN_GRAB[1] - 0.04, MINIGUN_GRAB[2] + 0.004], rot: [-0.12, 0, 0] }));
  parts.push(place(chamferBox(0.02, 0.03, 0.03, 0.004, PAL.minigunEdge), { pos: [0, AXIS_Y - 0.05, MINIGUN_GRAB[2]] }));
  // the olive ammunition box under the left side, with the belt chute up to the housing
  parts.push(place(prism(8, 0.06, 0.06, 0.15, PAL.minigunAmmo), { pos: [0.055, AXIS_Y - 0.13, -0.03], rot: [Math.PI / 2, 0, 0] }));
  parts.push(place(prism(8, 0.03, 0.03, 0.155, PAL.minigunAmmoDark), { pos: [0.055, AXIS_Y - 0.13, -0.03], rot: [Math.PI / 2, 0, 0] }));
  parts.push(place(chamferBox(0.03, 0.09, 0.04, 0.004, PAL.minigunBlack), { pos: [0.045, AXIS_Y - 0.07, 0.07], rot: [0.4, 0, 0] }));

  if (hero) {
    // the motor's cover bolts, the bores' dark ends, a strap loop
    for (const z of [-0.09, -0.03, 0.03, 0.09]) {
      parts.push(place(chamferBox(0.094, 0.008, 0.008, 0, PAL.minigunEdge), { pos: [0, AXIS_Y + 0.062, z] }));
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      parts.push(tube(6, 0.004, MUZZLE_Z - 0.0105, MUZZLE_Z - 0.0095, PAL.tire, AXIS_Y + Math.sin(a) * CLUSTER_R, Math.cos(a) * CLUSTER_R));
    }
    parts.push(glow(place(chamferBox(0.004, 0.004, 0.002, 0, PAL.minigunDot), { pos: [0, AXIS_Y + 0.135, 0.12] }), 0.9));
  }

  const geo = merge(parts);
  if (hero) bakeAO(geo, { samples: 32, distance: 0.02, strength: 0.6 });
  return geo;
}
