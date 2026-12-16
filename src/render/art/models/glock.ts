/**
 * GLOCK 17 Gen5, low poly. Proportions from the maker's published data
 * (glock.com, G17 Gen5): overall length 202 mm, slide length 186 mm,
 * slide width 25.5 mm, overall width 34 mm, height incl. magazine 139 mm,
 * barrel 114 mm. Not published, so drawn by eye: slide height (31 mm),
 * grip rake and the trigger-guard shape.
 * Gen5 read: no finger grooves, flared magwell, front + rear slide
 * serrations, squared trigger guard, beavertail tang.
 *
 * Gun space: origin at the top-back of the grip (under the slide, where the
 * web of the hand sits), barrel along +Z, up +Y, metres.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import { bakeAO } from '../ao';
import { chamferBox, extrudeProfile, glow, merge, place, prism, type Pt2, shade } from '../geo';

export type GunDetail = 'game' | 'hero';

const SLIDE_REAR = -0.004;
const SLIDE_FRONT = 0.182; // 186 mm slide
const SLIDE_TOP = 0.031;
const SLIDE_W = 0.0255;
const FRAME_W = 0.029;
const MAG_BOTTOM = -0.104; // slide top → mag base + sights ≈ 139 mm
export const GLOCK_MUZZLE: readonly [number, number, number] = [0, 0.017, SLIDE_FRONT];

/** Side profiles are authored as (z forward, y up) and extruded across X. */
function side(points: Pt2[], width: number, bevel: number, color: number, holes: Pt2[][] = []): BufferGeometry {
  return place(extrudeProfile(points, width, bevel, color, holes), { rot: [0, -Math.PI / 2, 0] });
}

const FRAME_OUTLINE: Pt2[] = [
  [SLIDE_REAR + 0.002, 0],
  [0.172, 0], // dust cover runs under the slide, stops short of the muzzle
  [0.172, -0.016],
  [0.128, -0.016],
  [0.126, -0.045], // squared trigger-guard front
  [0.119, -0.053],
  [0.077, -0.055],
  [0.07, -0.053],
  [0.064, -0.049],
  [0.044, -0.094], // front strap, raked back, no finger grooves
  [-0.028, -0.094], // flared magwell base
  [-0.005, -0.03], // back strap
  [-0.012, -0.012],
  [-0.02, -0.004], // beavertail tang
  [-0.012, 0],
];
const GUARD_HOLE: Pt2[] = [
  [0.12, -0.02],
  [0.119, -0.043],
  [0.113, -0.048],
  [0.083, -0.048],
  [0.077, -0.042],
  [0.077, -0.02],
];

export function buildGlock(detail: GunDetail): BufferGeometry {
  const parts: BufferGeometry[] = [];

  // slide: flat top, chamfered long edges, bevelled nose
  parts.push(
    side(
      [
        [SLIDE_REAR, 0],
        [SLIDE_FRONT, 0],
        [SLIDE_FRONT, 0.021],
        [SLIDE_FRONT - 0.007, SLIDE_TOP],
        [SLIDE_REAR, SLIDE_TOP],
      ],
      SLIDE_W,
      detail === 'hero' ? 0.003 : 0.002,
      PAL.gunSlide,
    ),
  );
  // polymer frame with the trigger-guard opening
  // no bevel: an inset bevel ring folds on the thin wall behind the guard
  parts.push(side(FRAME_OUTLINE, FRAME_W, 0, PAL.gunFrame, [GUARD_HOLE]));
  // magazine base plate
  parts.push(place(chamferBox(0.031, 0.01, 0.076, 0.002, PAL.gunSlide), { pos: [0, MAG_BOTTOM + 0.005, 0.008] }));
  // trigger blade
  parts.push(place(chamferBox(0.006, 0.022, 0.005, 0.001, PAL.gunFrame), { pos: [0, -0.031, 0.096], rot: [0.25, 0, 0] }));
  // sights: rear notch block and front post
  parts.push(place(chamferBox(0.017, 0.006, 0.008, 0.001, PAL.gunFrame), { pos: [0, SLIDE_TOP + 0.003, 0.004] }));
  parts.push(place(chamferBox(0.0045, 0.006, 0.006, 0.0008, PAL.gunFrame), { pos: [0, SLIDE_TOP + 0.003, SLIDE_FRONT - 0.011] }));

  if (detail === 'hero') {
    // white sight outlines
    for (const x of [-0.0055, 0.0055]) {
      parts.push(glow(place(chamferBox(0.003, 0.0025, 0.0012, 0, PAL.gunSight), { pos: [x, SLIDE_TOP + 0.0045, 0.0083] }), 0.25));
    }
    parts.push(glow(place(chamferBox(0.0025, 0.0025, 0.0012, 0, PAL.gunSight), { pos: [0, SLIDE_TOP + 0.0045, SLIDE_FRONT - 0.0145] }), 0.25));
    // rear and front serrations (Gen5), both sides
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        parts.push(
          place(chamferBox(0.0012, 0.018, 0.0016, 0, PAL.gunFrame), {
            pos: [sx * (SLIDE_W / 2 + 0.0002), 0.016, 0.004 + i * 0.0038],
            rot: [0.12, 0, 0],
          }),
        );
      }
      for (let i = 0; i < 6; i++) {
        parts.push(
          place(chamferBox(0.0012, 0.015, 0.0016, 0, PAL.gunFrame), {
            pos: [sx * (SLIDE_W / 2 + 0.0002), 0.016, 0.148 + i * 0.0038],
            rot: [0.12, 0, 0],
          }),
        );
      }
      // accessory-rail groove along the dust cover
      parts.push(place(chamferBox(0.0012, 0.0025, 0.04, 0, PAL.metalDark), { pos: [sx * (FRAME_W / 2 + 0.0002), -0.009, 0.15] }));
      // takedown lever
      parts.push(place(chamferBox(0.002, 0.004, 0.009, 0.0005, PAL.gunSlideEdge), { pos: [sx * (FRAME_W / 2 + 0.0008), -0.004, 0.108] }));
    }
    // textured grip panels (both sides at once), raked with the grip
    parts.push(
      shade(
        side(
          [
            [0.002, -0.034],
            [0.054, -0.05],
            [0.038, -0.088],
            [-0.022, -0.088],
          ],
          FRAME_W + 0.0012,
          0,
          PAL.gunFrame,
        ),
        1.25,
      ),
    );
    // ejection port (right side / top) with the barrel hood showing through
    parts.push(place(chamferBox(0.016, 0.0012, 0.038, 0, PAL.gunFrame), { pos: [-0.0045, SLIDE_TOP + 0.0003, 0.089] }));
    parts.push(place(chamferBox(0.011, 0.0016, 0.034, 0, PAL.gunSlideEdge), { pos: [-0.0025, SLIDE_TOP + 0.0006, 0.089] }));
    // slide stop lever (left) and magazine catch (left, behind the guard)
    parts.push(place(chamferBox(0.002, 0.0045, 0.016, 0.0005, PAL.gunSlideEdge), { pos: [FRAME_W / 2 + 0.001, -0.001, 0.078] }));
    parts.push(place(chamferBox(0.0025, 0.009, 0.007, 0.0008, PAL.gunFrame), { pos: [FRAME_W / 2 + 0.0008, -0.028, 0.068] }));
    // muzzle: barrel crown and bore
    parts.push(place(prism(10, 0.0062, 0.0062, 0.002, PAL.gunSlideEdge), { pos: [0, 0.017, SLIDE_FRONT + 0.0004], rot: [Math.PI / 2, 0, 0] }));
    parts.push(place(prism(10, 0.0045, 0.0045, 0.002, PAL.tire), { pos: [0, 0.017, SLIDE_FRONT + 0.0012], rot: [Math.PI / 2, 0, 0] }));
  } else {
    parts.push(place(prism(6, 0.005, 0.005, 0.002, PAL.tire), { pos: [0, 0.017, SLIDE_FRONT + 0.0006], rot: [Math.PI / 2, 0, 0] }));
  }

  const geo = merge(parts);
  if (detail === 'hero') bakeAO(geo, { samples: 32, distance: 0.012, strength: 0.7 });
  return geo;
}
