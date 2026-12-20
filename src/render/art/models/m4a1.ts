/**
 * M4A1 Carbine, low poly (U3). Published figures used: 14.5 in (368 mm)
 * barrel, overall length 29.75 in (756 mm) with the 4-position stock
 * collapsed, 30-round magazine, flat-top upper with a removable carry
 * handle and a fixed A-frame front sight (Colt, FN America,
 * TM 9-1005-319-10). Not published, so drawn by eye: the receiver and
 * handguard heights, the stock shape, the magazine curve and the grip rake.
 * Colours follow Eren's reference: black receiver, barrel and handguard;
 * flat dark earth stock, grip and magazine.
 *
 * Gun space: origin at the top-back of the pistol grip, where the web of
 * the hand sits under the receiver (as for the Glock), barrel along +Z,
 * up +Y, metres.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { bakeAO } from '../ao';
import { chamferBox, extrudeProfile, merge, place, prism, type Pt2, shade } from '../geo';
import type { GunDetail } from './glock';

/** Height of the bore above the origin. */
const BORE_Y = 0.048;
/** Back of the butt pad, stock collapsed. */
const BUTT_Z = -0.244;
const MUZZLE_Z = 0.512;
/** Overall length with the stock collapsed: 756 mm. */
export const M4A1_LENGTH = MUZZLE_Z - BUTT_Z;
export const M4A1_MUZZLE: readonly [number, number, number] = [0, BORE_Y, MUZZLE_Z];
/** Centre of the butt pad: what sits in the shoulder. */
export const M4A1_BUTT: readonly [number, number, number] = [0, 0.016, BUTT_Z];
/** Where the support hand holds the handguard (on the bore axis). */
export const M4A1_GRAB: readonly [number, number, number] = [0, BORE_Y, 0.255];

const HANDGUARD_REAR = 0.205;
const HANDGUARD_FRONT = 0.37;
const FLASH_HIDER = 0.49;

/** Side profiles are authored as (z forward, y up) and extruded across X. */
function side(points: Pt2[], width: number, bevel: number, color: number, holes: Pt2[][] = []): BufferGeometry {
  return place(extrudeProfile(points, width, bevel, color, holes), { rot: [0, -Math.PI / 2, 0] });
}

/** A round part along the bore axis from z0 to z1. */
function tube(sides: number, r: number, z0: number, z1: number, color: number, y = BORE_Y): BufferGeometry {
  return place(prism(sides, r, r, z1 - z0, color), { pos: [0, y, (z0 + z1) / 2], rot: [Math.PI / 2, 0, 0] });
}

/** What the rifle carries: the military drum in place of the 30-round magazine (beta 1.0, Z4). */
export interface M4A1Options {
  drum?: boolean;
}

/**
 * The military drum (Z4) in the shape of Eren's reference picture (a Magpul
 * D-60 type): a short magazine neck out of the magazine well and a round drum
 * under it, its axis across the gun. Drawn by eye from the picture: about
 * 120 mm across and 70 mm thick, a smoked window on its side.
 */
function drum(detail: GunDetail, bevel: number): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const cy = -0.112;
  const cz = 0.14;
  // neck: the top of a magazine, straight down out of the well
  parts.push(
    side(
      [
        [0.089, -0.028],
        [0.152, -0.028],
        [0.154, -0.06],
        [0.092, -0.06],
      ],
      0.022,
      bevel,
      PAL.drumBlack,
    ),
  );
  // the drum: a faceted wheel across the gun, its rim lighter
  parts.push(place(prism(12, 0.06, 0.06, 0.07, PAL.drumBlack), { pos: [0, cy, cz], rot: [0, 0, Math.PI / 2] }));
  parts.push(place(prism(12, 0.061, 0.061, 0.012, PAL.drumEdge), { pos: [0.03, cy, cz], rot: [0, 0, Math.PI / 2] }));
  parts.push(place(prism(12, 0.061, 0.061, 0.012, PAL.drumEdge), { pos: [-0.03, cy, cz], rot: [0, 0, Math.PI / 2] }));
  if (detail === 'hero') {
    // the window and the winding key on the near side
    parts.push(shade(place(chamferBox(0.003, 0.05, 0.03, 0, PAL.drumEdge), { pos: [-0.037, cy - 0.01, cz + 0.02] }), 0.8));
    parts.push(place(prism(6, 0.012, 0.012, 0.008, PAL.drumEdge), { pos: [-0.04, cy, cz], rot: [0, 0, Math.PI / 2] }));
  }
  return parts;
}

export function buildM4A1(detail: GunDetail, opts: M4A1Options = {}): BufferGeometry {
  const hero = detail === 'hero';
  const bevel = hero ? 0.003 : 0.002;
  const parts: BufferGeometry[] = [];

  // lower receiver with the magazine well
  parts.push(
    side(
      [
        [-0.035, 0],
        [0.087, 0],
        [0.089, -0.028],
        [0.152, -0.028],
        [0.158, 0],
        [0.168, 0],
        [0.168, 0.03],
        [-0.035, 0.03],
      ],
      0.024,
      bevel,
      PAL.rifleBlack,
    ),
  );
  // flat-top upper receiver
  parts.push(
    side(
      [
        [-0.035, 0.03],
        [HANDGUARD_REAR, 0.03],
        [HANDGUARD_REAR, 0.066],
        [-0.028, 0.066],
        [-0.035, 0.058],
      ],
      0.022,
      bevel,
      PAL.rifleBlack,
    ),
  );
  // carry handle with the rear sight housing, window between its legs
  parts.push(
    side(
      [
        [-0.024, 0.066],
        [0.128, 0.066],
        [0.128, 0.094],
        [-0.006, 0.094],
        [-0.012, 0.11],
        [-0.024, 0.11],
      ],
      0.017,
      bevel * 0.6,
      PAL.rifleBlack,
      [
        [
          [0.008, 0.07],
          [0.108, 0.07],
          [0.108, 0.084],
          [0.008, 0.084],
        ],
      ],
    ),
  );
  // buffer tube the stock slides on
  parts.push(tube(8, 0.0145, -0.2, -0.035, PAL.rifleBlack, 0.045));
  // collapsible stock: flat top along the tube, belly sloping to the butt
  parts.push(
    side(
      [
        [-0.118, 0.066],
        [-0.118, 0.028],
        [BUTT_Z + 0.012, -0.04],
        [BUTT_Z + 0.012, 0.066],
      ],
      0.04,
      bevel,
      PAL.rifleFde,
    ),
  );
  // rubber butt pad
  parts.push(place(chamferBox(0.042, 0.112, 0.012, 0.003, PAL.rifleFdeDark), { pos: [0, 0.013, BUTT_Z + 0.006] }));
  // raked pistol grip
  parts.push(
    side(
      [
        [-0.006, 0.0],
        [0.034, 0.0],
        [0.014, -0.092],
        [-0.03, -0.088],
      ],
      0.028,
      bevel,
      PAL.rifleFde,
    ),
  );
  // trigger guard bar and trigger
  parts.push(place(chamferBox(0.012, 0.006, 0.058, 0.0015, PAL.rifleBlack), { pos: [0, -0.029, 0.06] }));
  parts.push(place(chamferBox(0.005, 0.02, 0.006, 0.001, PAL.rifleBlack), { pos: [0, -0.012, 0.055], rot: [0.25, 0, 0] }));
  // curved 30-round magazine, base plate darker; or the military drum in its place (Z4)
  if (opts.drum) parts.push(...drum(detail, bevel));
  else parts.push(
    side(
      [
        [0.089, -0.028],
        [0.152, -0.028],
        [0.158, -0.08],
        [0.172, -0.13],
        [0.19, -0.172],
        [0.124, -0.178],
        [0.106, -0.135],
        [0.094, -0.085],
      ],
      0.022,
      bevel,
      PAL.rifleFde,
    ),
  );
  if (!opts.drum) {
    parts.push(place(chamferBox(0.026, 0.009, 0.07, 0.002, PAL.rifleFdeDark), { pos: [0, -0.18, 0.157], rot: [-0.08, 0, 0] }));
  }
  // handguard, delta ring, front sight base (A-frame), barrel, flash hider
  parts.push(tube(8, 0.024, HANDGUARD_REAR + 0.008, HANDGUARD_FRONT, PAL.rifleBlack));
  parts.push(tube(8, 0.027, HANDGUARD_REAR, HANDGUARD_REAR + 0.01, PAL.rifleBlack));
  parts.push(
    side(
      [
        [HANDGUARD_FRONT, BORE_Y - 0.014],
        [HANDGUARD_FRONT + 0.026, BORE_Y - 0.014],
        [HANDGUARD_FRONT + 0.02, BORE_Y + 0.062],
        [HANDGUARD_FRONT + 0.01, BORE_Y + 0.062],
      ],
      0.013,
      0.001,
      PAL.rifleBlack,
    ),
  );
  parts.push(tube(6, 0.0085, HANDGUARD_FRONT, FLASH_HIDER, PAL.rifleBlack));
  parts.push(tube(6, 0.0115, FLASH_HIDER, MUZZLE_Z, PAL.gunSlideEdge));

  if (hero) {
    // charging handle, forward assist, ejection port cover, magazine release
    parts.push(place(chamferBox(0.03, 0.008, 0.018, 0.002, PAL.rifleBlack), { pos: [0, 0.07, -0.03] }));
    parts.push(tube(6, 0.008, 0.04, 0.062, PAL.gunSlideEdge, 0.052));
    parts.push(place(chamferBox(0.0016, 0.016, 0.07, 0, PAL.gunSlide), { pos: [-0.0115, 0.048, 0.078] }));
    parts.push(place(chamferBox(0.0025, 0.008, 0.008, 0.001, PAL.gunSlideEdge), { pos: [-0.0128, 0.012, 0.095] }));
    // handguard grooves: darker bands around the tube
    for (let i = 0; i < 4; i++) {
      parts.push(shade(tube(8, 0.0245, 0.235 + i * 0.033, 0.24 + i * 0.033, PAL.rifleBlack), 0.7));
    }
    // front sight post and the rear peep, sling swivel under the front sight
    parts.push(place(chamferBox(0.003, 0.014, 0.003, 0, PAL.rifleBlack), { pos: [0, BORE_Y + 0.068, HANDGUARD_FRONT + 0.015] }));
    parts.push(place(chamferBox(0.012, 0.01, 0.006, 0.002, PAL.rifleBlack), { pos: [0, 0.1, -0.016] }));
    parts.push(place(chamferBox(0.004, 0.016, 0.012, 0.001, PAL.gunSlideEdge), { pos: [0, BORE_Y - 0.024, HANDGUARD_FRONT + 0.013] }));
    // magazine ribs (none on the drum), stock latch, bore
    if (!opts.drum) {
      parts.push(shade(place(chamferBox(0.0232, 0.05, 0.004, 0, PAL.rifleFde), { pos: [0, -0.1, 0.165], rot: [-0.3, 0, 0] }), 0.85));
    }
    parts.push(place(chamferBox(0.008, 0.012, 0.03, 0.002, PAL.rifleFdeDark), { pos: [0, 0.012, -0.15] }));
    parts.push(tube(6, 0.0055, MUZZLE_Z - 0.002, MUZZLE_Z + 0.0005, PAL.tire));
  }

  const geo = merge(parts);
  if (hero) bakeAO(geo, { samples: 32, distance: 0.02, strength: 0.6 });
  return geo;
}
