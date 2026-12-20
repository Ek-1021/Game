/**
 * The Combat Shotgun, low poly (beta 1.0, Z1): a pump-action 12 gauge in the
 * shape of Eren's reference picture (black; the pump under the barrel round
 * the magazine tube; a classic stock with no pistol grip). Published figures
 * used, for the Mossberg 590A1 with an 18.5 in barrel: 18.5 in (470 mm)
 * barrel, overall length 39.5 in (1003 mm), length of pull 13.75 in, 8-shot
 * tube (mossberg.com). Not published, so drawn by eye: the receiver and
 * stock heights, the pump's length and grooves, the drop of the stock.
 *
 * Gun space: origin at the top-back of where the right hand grips (the
 * wrist of the stock just behind the receiver, where the web of the hand
 * sits, as for the Glock and the M4A1), barrel along +Z, up +Y, metres.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { bakeAO } from '../ao';
import { chamferBox, extrudeProfile, merge, place, prism, type Pt2, shade } from '../geo';
import type { GunDetail } from './glock';

/** Height of the bore above the origin. */
const BORE_Y = 0.046;
/** Axis of the magazine tube under the barrel, and of the pump round it. */
const TUBE_Y = BORE_Y - 0.026;
const RECEIVER_REAR = -0.01;
const RECEIVER_FRONT = 0.2;
/** 470 mm barrel ahead of the receiver. */
const MUZZLE_Z = RECEIVER_FRONT + 0.47;
/** Back of the butt pad. */
const BUTT_Z = -0.333;
/** Overall length: 1003 mm. */
export const SHOTGUN_LENGTH = MUZZLE_Z - BUTT_Z;
export const SHOTGUN_MUZZLE: readonly [number, number, number] = [0, BORE_Y, MUZZLE_Z];
/** Centre of the butt pad: what sits in the shoulder (lower than the bore: the stock's drop). */
export const SHOTGUN_BUTT: readonly [number, number, number] = [0, -0.012, BUTT_Z];
const PUMP_REAR = 0.235;
const PUMP_FRONT = 0.415;
/** Where the support hand holds the pump (on the tube axis, at its middle). */
export const SHOTGUN_GRAB: readonly [number, number, number] = [0, TUBE_Y, (PUMP_REAR + PUMP_FRONT) / 2];

/** Side profiles are authored as (z forward, y up) and extruded across X. */
function side(points: Pt2[], width: number, bevel: number, color: number, holes: Pt2[][] = []): BufferGeometry {
  return place(extrudeProfile(points, width, bevel, color, holes), { rot: [0, -Math.PI / 2, 0] });
}

/** A round part along the bore axis from z0 to z1, at height y. */
function tube(sides: number, r: number, z0: number, z1: number, color: number, y = BORE_Y): BufferGeometry {
  return place(prism(sides, r, r, z1 - z0, color), { pos: [0, y, (z0 + z1) / 2], rot: [Math.PI / 2, 0, 0] });
}

export function buildShotgun(detail: GunDetail): BufferGeometry {
  const hero = detail === 'hero';
  const bevel = hero ? 0.003 : 0.002;
  const parts: BufferGeometry[] = [];

  // receiver: a long steel box, a little narrower at the top, the loading port under it
  parts.push(
    side(
      [
        [RECEIVER_REAR, -0.014],
        [RECEIVER_FRONT, -0.014],
        [RECEIVER_FRONT, BORE_Y + 0.016],
        [RECEIVER_REAR + 0.02, BORE_Y + 0.016],
        [RECEIVER_REAR, BORE_Y + 0.004],
      ],
      0.032,
      bevel,
      PAL.shotgunSteel,
    ),
  );
  // trigger guard (a bar under the receiver, open behind) and the trigger
  parts.push(place(chamferBox(0.012, 0.006, 0.07, 0.0015, PAL.shotgunPolymer), { pos: [0, -0.046, 0.06] }));
  parts.push(place(chamferBox(0.012, 0.034, 0.006, 0.0015, PAL.shotgunPolymer), { pos: [0, -0.03, 0.094] }));
  parts.push(place(chamferBox(0.005, 0.022, 0.006, 0.001, PAL.shotgunSteel), { pos: [0, -0.026, 0.052], rot: [0.25, 0, 0] }));
  // classic stock: the wrist the hand grips behind the receiver, then the comb and the butt with its drop
  parts.push(
    side(
      [
        [RECEIVER_REAR + 0.004, BORE_Y + 0.002],
        [RECEIVER_REAR + 0.004, -0.014],
        [-0.075, -0.044],
        [BUTT_Z + 0.012, -0.082],
        [BUTT_Z + 0.012, 0.05],
        [-0.13, 0.03],
        [-0.04, 0.03],
      ],
      0.036,
      bevel,
      PAL.shotgunPolymer,
    ),
  );
  // rubber recoil pad
  parts.push(place(chamferBox(0.04, 0.134, 0.016, 0.004, PAL.shotgunPolymerDark), { pos: [0, -0.016, BUTT_Z + 0.008] }));
  // barrel, front bead, magazine tube and the clamp that ties them at the front
  parts.push(tube(8, 0.0115, RECEIVER_FRONT, MUZZLE_Z, PAL.shotgunSteel));
  parts.push(place(chamferBox(0.004, 0.005, 0.004, 0, PAL.shotgunBead), { pos: [0, BORE_Y + 0.013, MUZZLE_Z - 0.012] }));
  parts.push(tube(8, 0.0115, RECEIVER_FRONT, MUZZLE_Z - 0.03, PAL.shotgunSteel, TUBE_Y));
  parts.push(
    place(chamferBox(0.026, 0.052, 0.02, 0.003, PAL.shotgunSteel), { pos: [0, (BORE_Y + TUBE_Y) / 2, MUZZLE_Z - 0.06] }),
  );
  // the pump round the tube, ribbed: black polymer, the grooves darker
  parts.push(tube(8, 0.0235, PUMP_REAR, PUMP_FRONT, PAL.shotgunPolymer, TUBE_Y - 0.002));
  const grooves = hero ? 6 : 3;
  for (let i = 0; i < grooves; i++) {
    const z = PUMP_REAR + 0.03 + ((PUMP_FRONT - PUMP_REAR - 0.06) * i) / Math.max(1, grooves - 1);
    parts.push(shade(tube(8, 0.024, z - 0.003, z + 0.003, PAL.shotgunPolymerDark, TUBE_Y - 0.002), 0.9));
  }

  if (hero) {
    // ejection port, safety on the tang, slide release, sling swivels, bore
    parts.push(place(chamferBox(0.0016, 0.022, 0.056, 0, PAL.shotgunPolymerDark), { pos: [-0.0165, BORE_Y - 0.004, 0.11] }));
    parts.push(place(chamferBox(0.008, 0.005, 0.012, 0.001, PAL.shotgunBead), { pos: [0, BORE_Y + 0.019, 0.01] }));
    parts.push(place(chamferBox(0.003, 0.008, 0.01, 0.001, PAL.shotgunSteel), { pos: [0.0175, -0.006, 0.12] }));
    parts.push(place(chamferBox(0.006, 0.01, 0.014, 0.001, PAL.shotgunSteel), { pos: [0, TUBE_Y - 0.016, MUZZLE_Z - 0.06] }));
    parts.push(place(chamferBox(0.006, 0.01, 0.014, 0.001, PAL.shotgunSteel), { pos: [0, -0.078, BUTT_Z + 0.07] }));
    parts.push(tube(8, 0.0091, MUZZLE_Z - 0.002, MUZZLE_Z + 0.0005, PAL.tire));
  }

  const geo = merge(parts);
  if (hero) bakeAO(geo, { samples: 32, distance: 0.02, strength: 0.6 });
  return geo;
}
