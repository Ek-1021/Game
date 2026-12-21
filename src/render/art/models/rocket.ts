/**
 * The Rocket Launcher, low poly (beta 1.2, B3): a shoulder-fired recoilless
 * launcher in the shape of Eren's reference picture (a long tan tube, a wide
 * venturi at the back, a black ring at the muzzle with a yellow band behind
 * it, a sight on the left, two grips under it, a folded bipod). Published
 * figures used, for the Carl-Gustaf M4: 84 mm calibre and under 1 m long
 * (saab.com); Wikipedia's article gives 950 mm, uncited, and that is the
 * length drawn. Not published, so drawn by eye from the picture: the tube's
 * outer size, the venturi, the grips, the sight and where they sit.
 *
 * Gun space: origin at the top-back of the rear (trigger) grip, the tube
 * along +Z, up +Y, metres.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { bakeAO } from '../ao';
import { chamferBox, glow, merge, place, prism, shade } from '../geo';
import type { GunDetail } from './glock';

/** The tube's axis above the origin. */
const AXIS_Y = 0.12;
/** Outer radius of the tube round its 84 mm bore. */
const TUBE_R = 0.052;
const MUZZLE_Z = 0.61;
/** 950 mm overall: the back of the venturi. */
const REAR_Z = MUZZLE_Z - 0.95;
const VENTURI_START = REAR_Z + 0.09;
export const ROCKET_LENGTH = MUZZLE_Z - REAR_Z;
export const ROCKET_MUZZLE: readonly [number, number, number] = [0, AXIS_Y, MUZZLE_Z];
/** The underside of the tube on the shoulder pad: what rests on the right shoulder. */
export const ROCKET_BUTT: readonly [number, number, number] = [0, AXIS_Y - TUBE_R - 0.012, -0.24];
/** The top-back of the front grip, where the support hand closes round it. */
export const ROCKET_GRAB: readonly [number, number, number] = [0, 0, 0.26];
/** The bore's radius, for the rocket leaving it (84 mm calibre). */
export const ROCKET_BORE_R = 0.042;

/** A round part along Z from z0 to z1, radius r0 at z0 and r1 at z1. */
function tube(sides: number, r0: number, r1: number, z0: number, z1: number, color: number, y = AXIS_Y): BufferGeometry {
  return place(prism(sides, r1, r0, z1 - z0, color), { pos: [0, y, (z0 + z1) / 2], rot: [Math.PI / 2, 0, 0] });
}

/** A grip hanging under the tube with its top-back at `z` (y = 0), raked back like a pistol grip. */
function grip(z: number, trigger: boolean): BufferGeometry[] {
  const g = [place(chamferBox(0.03, 0.105, 0.036, 0.006, PAL.rocketBlack), { pos: [0, -0.05, z + 0.012], rot: [-0.22, 0, 0] })];
  if (trigger) {
    g.push(place(chamferBox(0.012, 0.006, 0.06, 0.0015, PAL.rocketTanDark), { pos: [0, -0.04, z + 0.06] }));
    g.push(place(chamferBox(0.005, 0.022, 0.006, 0.001, PAL.rocketBlack), { pos: [0, -0.02, z + 0.045], rot: [0.25, 0, 0] }));
  }
  return g;
}

export function buildRocket(detail: GunDetail): BufferGeometry {
  const hero = detail === 'hero';
  const sides = hero ? 14 : 10;
  const parts: BufferGeometry[] = [];

  // the tube, the black muzzle ring (eight-sided) and the yellow band behind it
  parts.push(tube(sides, TUBE_R, TUBE_R, VENTURI_START, MUZZLE_Z - 0.06, PAL.rocketTan));
  parts.push(tube(8, 0.064, 0.064, MUZZLE_Z - 0.06, MUZZLE_Z, PAL.rocketBlack));
  parts.push(tube(sides, TUBE_R + 0.0012, TUBE_R + 0.0012, MUZZLE_Z - 0.2, MUZZLE_Z - 0.15, PAL.rocketBand));
  // the venturi: a wide bell at the back, open
  parts.push(tube(sides, TUBE_R, 0.07, VENTURI_START, REAR_Z + 0.01, PAL.rocketTanDark));
  parts.push(tube(sides, 0.071, 0.071, REAR_Z + 0.01, REAR_Z, PAL.rocketTan));
  parts.push(shade(tube(sides, 0.056, 0.056, REAR_Z + 0.0005, REAR_Z - 0.0005, PAL.rocketBlack), 0.6));
  // clamps round the tube
  for (const z of [VENTURI_START + 0.01, 0.18]) parts.push(tube(sides, TUBE_R + 0.005, TUBE_R + 0.005, z, z + 0.02, PAL.rocketTanDark));
  // the bracket under the tube that carries both grips, the shoulder pad behind it
  parts.push(place(chamferBox(0.04, 0.04, 0.36, 0.006, PAL.rocketTan), { pos: [0, 0.035, 0.11] }));
  parts.push(...grip(0, true), ...grip(ROCKET_GRAB[2], false));
  parts.push(place(chamferBox(0.07, 0.024, 0.1, 0.008, PAL.rocketBlack), { pos: [0, ROCKET_BUTT[1] + 0.006, ROCKET_BUTT[2]] }));
  // the sight on the left, the front sight post on top
  parts.push(place(chamferBox(0.03, 0.05, 0.12, 0.005, PAL.rocketTanDark), { pos: [0.072, AXIS_Y + 0.02, 0.06] }));
  parts.push(place(chamferBox(0.024, 0.024, 0.04, 0.004, PAL.rocketBlack), { pos: [0.072, AXIS_Y + 0.03, -0.015] }));
  parts.push(place(chamferBox(0.014, 0.04, 0.014, 0.003, PAL.rocketTanDark), { pos: [0, AXIS_Y + TUBE_R + 0.018, MUZZLE_Z - 0.26] }));
  // the bipod folded along the tube
  for (const x of [-0.022, 0.022]) {
    parts.push(place(chamferBox(0.008, 0.008, 0.22, 0.002, PAL.rocketTanDark), { pos: [x, AXIS_Y - TUBE_R - 0.008, 0.38] }));
  }

  if (hero) {
    // the sight's lens, the latch at the venturi, the trigger guard's bolt, a sling stud
    parts.push(glow(place(chamferBox(0.022, 0.022, 0.002, 0, PAL.sniperLens), { pos: [0.072, AXIS_Y + 0.03, -0.036] }), 0.3));
    parts.push(place(chamferBox(0.03, 0.016, 0.03, 0.003, PAL.rocketBlack), { pos: [0, AXIS_Y + TUBE_R + 0.006, VENTURI_START + 0.04] }));
    parts.push(place(chamferBox(0.008, 0.012, 0.016, 0.001, PAL.rocketTanDark), { pos: [0, AXIS_Y - TUBE_R - 0.006, 0.2] }));
    parts.push(shade(tube(8, ROCKET_BORE_R, ROCKET_BORE_R, MUZZLE_Z - 0.0005, MUZZLE_Z + 0.0005, PAL.rocketBlack), 0.5));
  }

  const geo = merge(parts);
  if (hero) bakeAO(geo, { samples: 32, distance: 0.03, strength: 0.6 });
  return geo;
}

/**
 * The rocket in flight (B3): an olive body behind a pointed nose, fins at
 * the back, along +Z with its nose at the origin; `glow` on the motor's end.
 */
export function buildRocketShell(): BufferGeometry {
  const parts: BufferGeometry[] = [
    place(prism(8, 0.0, ROCKET_BORE_R * 0.95, 0.09, PAL.rocketShell), { pos: [0, 0, -0.045], rot: [Math.PI / 2, 0, 0] }),
    place(prism(8, ROCKET_BORE_R * 0.95, ROCKET_BORE_R * 0.95, 0.22, PAL.rocketShell), { pos: [0, 0, -0.2], rot: [Math.PI / 2, 0, 0] }),
    place(prism(8, ROCKET_BORE_R * 0.95, ROCKET_BORE_R * 0.95, 0.03, PAL.rocketBand), { pos: [0, 0, -0.12], rot: [Math.PI / 2, 0, 0] }),
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    parts.push(place(chamferBox(0.004, 0.05, 0.06, 0, PAL.rocketShell), { pos: [Math.cos(a) * 0.05, Math.sin(a) * 0.05, -0.29], rot: [0, 0, a + Math.PI / 2] }));
  }
  parts.push(glow(place(prism(8, ROCKET_BORE_R * 0.7, ROCKET_BORE_R * 0.7, 0.01, PAL.blastFire), { pos: [0, 0, -0.316], rot: [Math.PI / 2, 0, 0] }), 1));
  return merge(parts);
}
