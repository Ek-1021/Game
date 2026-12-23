/**
 * The Flamethrower, low poly (beta 1.2, B4), in the shape of Eren's reference
 * picture: an olive pack of three tanks on a tube frame (two tall fuel tanks
 * with yellow stencilled numbers, a shorter pressure tank between them), a
 * black hose, and a long wand with two grips, a collar and a cone nozzle.
 * Published figures used, for the M2 flamethrower: two fuel tanks of 2 US gal
 * (7.6 L) each and one nitrogen tank (Wikipedia's M2 flamethrower article,
 * infobox). Each tall tank here is drawn to hold about 7.6 L. Not published,
 * so drawn by eye from the picture: the wand's length, the grips, the collar
 * and the nozzle, the frame, the pressure tank's size.
 *
 * The game's tank holds 18 L (balance.ts, FLAMETHROWER): a number of the
 * game's, not the M2's.
 *
 * Gun space (the wand): origin at the top-back of the rear grip, the wand
 * along +Z, up +Y, metres. The pack is in the survivor's model space, on his
 * back behind his own pack (survivor faces +Z, his left is +X).
 */
import { type BufferGeometry, CatmullRomCurve3, Vector3 } from 'three';
import { PAL } from '../../../config/palette';
import { bakeAO } from '../ao';
import { chamferBox, limb, merge, place, prism, type Vec3 } from '../geo';
import type { GunDetail } from './glock';

/** The wand's axis above the origin. */
const WAND_Y = 0.032;
const WAND_REAR = -0.06;
const COLLAR_Z = 0.52;
const NOZZLE_Z = 0.675;
export const FLAMETHROWER_LENGTH = NOZZLE_Z - WAND_REAR;
export const FLAMETHROWER_MUZZLE: readonly [number, number, number] = [0, WAND_Y, NOZZLE_Z];
/** The back of the valve body, which the soldier keeps against his right side. */
export const FLAMETHROWER_BUTT: readonly [number, number, number] = [0, WAND_Y, WAND_REAR];
/** The top-back of the front grip, where the support hand closes round it. */
export const FLAMETHROWER_GRAB: readonly [number, number, number] = [0, 0, 0.405];
/** How far the hose's fitting stands out behind the valve body, on the wand's axis. */
const FITTING = 0.03;
/** Where the hose joins the wand: the end of the fitting behind the valve body. */
export const WAND_HOSE_INLET: readonly [number, number, number] = [0, WAND_Y, WAND_REAR - FITTING];
/**
 * The hose's way off the wand (gun space): from where it hangs, out to the
 * right of the wand, below and behind it, to the fitting. The hose drops
 * outside the right forearm: this point is the middle of a block of nearby
 * points from which no part of the hose passes through the arms, the body or
 * the legs in any pose the survivor takes with the flamethrower
 * (tests/render/new-guns.test.ts checks it).
 */
export const WAND_HOSE: readonly Vec3[] = [[-0.1, WAND_Y - 0.08, WAND_REAR - 0.1], WAND_HOSE_INLET];

/** A round part along Z from z0 to z1, radius r0 at z0 and r1 at z1, its axis at height y. */
function tube(sides: number, r0: number, r1: number, z0: number, z1: number, color: number, y = WAND_Y): BufferGeometry {
  return place(prism(sides, r1, r0, z1 - z0, color), { pos: [0, y, (z0 + z1) / 2], rot: [Math.PI / 2, 0, 0] });
}

/** A grip hanging under the wand with its top-back at `z`, raked back like a pistol grip. */
function grip(z: number, trigger: boolean): BufferGeometry[] {
  const g = [place(chamferBox(0.03, 0.1, 0.036, 0.006, PAL.flameOlive), { pos: [0, -0.046, z + 0.012], rot: [-0.22, 0, 0] })];
  if (trigger) {
    g.push(place(chamferBox(0.012, 0.006, 0.055, 0.0015, PAL.flameOliveDark), { pos: [0, -0.038, z + 0.058] }));
    g.push(place(chamferBox(0.005, 0.022, 0.006, 0.001, PAL.flameSteel), { pos: [0, -0.018, z + 0.045], rot: [0.25, 0, 0] }));
  }
  // the block that joins the grip to the wand
  g.push(place(chamferBox(0.028, 0.026, 0.05, 0.004, PAL.flameOliveDark), { pos: [0, WAND_Y - 0.02, z + 0.02] }));
  return g;
}

/** The wand the soldier holds. */
export function buildFlamethrower(detail: GunDetail): BufferGeometry {
  const hero = detail === 'hero';
  const parts: BufferGeometry[] = [];
  // the valve body at the back, the wand, the collar and the cone nozzle
  parts.push(place(chamferBox(0.04, 0.05, 0.08, 0.006, PAL.flameOliveDark), { pos: [0, WAND_Y - 0.005, WAND_REAR + 0.04] }));
  parts.push(tube(8, 0.016, 0.016, WAND_REAR + 0.08, COLLAR_Z, PAL.flameOlive));
  parts.push(tube(10, 0.034, 0.034, COLLAR_Z, COLLAR_Z + 0.05, PAL.flameOlive));
  parts.push(tube(10, 0.03, 0.012, COLLAR_Z + 0.05, NOZZLE_Z, PAL.flameOlive));
  parts.push(...grip(0, true), ...grip(FLAMETHROWER_GRAB[2], true));
  // the hose's fitting out of the back of the valve body
  parts.push(tube(8, 0.014, 0.014, WAND_REAR - FITTING, WAND_REAR + 0.005, PAL.flameHose));
  if (hero) {
    // the igniter rod along the wand, its clamps, the nozzle's dark mouth
    parts.push(tube(6, 0.006, 0.006, 0.05, COLLAR_Z, PAL.flameSteel, WAND_Y + 0.024));
    for (const z of [0.12, 0.3]) parts.push(tube(8, 0.02, 0.02, z, z + 0.012, PAL.flameOliveDark));
    parts.push(tube(8, 0.008, 0.008, NOZZLE_Z - 0.0005, NOZZLE_Z + 0.0005, PAL.tire));
  }
  const geo = merge(parts);
  if (hero) bakeAO(geo, { samples: 32, distance: 0.02, strength: 0.6 });
  return geo;
}

// ── the pack (model space, on the survivor's back) ─────────────────────────

/** Radius and height of a tall fuel tank: about 7.6 L with its domed ends. */
const FUEL_R = 0.07;
const FUEL_H = 0.5;
/** Centre height and depth of the tanks behind the survivor's own pack. */
const TANK_Y = 1.2;
const TANK_Z = -0.39;
const TANK_X = 0.095;
/** Where the hose leaves the pack: low between the tanks, toward the right. */
export const PACK_HOSE_OUTLET: Vec3 = [-0.05, 0.93, TANK_Z + 0.03];

/**
 * The hose's way round the body while the wand is in the hands (model space,
 * m): from the pack's outlet along under the pack to the back of the right
 * hip, round the outside of the hip below the jacket's hem, and out in front
 * of it, from where it hangs free to the back of the wand. A straight hose
 * from the pack to the hands would run through the body. The points keep a
 * hand's width clear of the jacket (x ±0.2, back at z −0.12) and the pelvis
 * (x ±0.173), so the hose does not sink into him as he twists and runs.
 */
export const HOSE_ROUTE: readonly Vec3[] = [
  PACK_HOSE_OUTLET,
  [-0.17, 0.9, -0.3],
  [-0.255, 0.92, -0.12],
  [-0.265, 0.95, 0.08],
];

/** A tank standing upright: a cylinder with low domes at both ends. */
function tank(x: number, y: number, z: number, r: number, h: number, color: number): BufferGeometry[] {
  const dome = r * 0.45;
  return [
    place(prism(10, r, r, h - 2 * dome, color), { pos: [x, y, z] }),
    place(prism(10, r * 0.45, r, dome, color), { pos: [x, y + (h - dome) / 2, z] }),
    place(prism(10, r, r * 0.45, dome, color), { pos: [x, y - (h - dome) / 2, z] }),
  ];
}

/** The pack of three tanks on its frame, in model space. */
export function flamePack(detail: GunDetail = 'game'): BufferGeometry {
  const hero = detail === 'hero';
  const parts: BufferGeometry[] = [
    ...tank(-TANK_X, TANK_Y, TANK_Z, FUEL_R, FUEL_H, PAL.flameOlive),
    ...tank(TANK_X, TANK_Y, TANK_Z, FUEL_R, FUEL_H, PAL.flameOlive),
    ...tank(0, TANK_Y + 0.06, TANK_Z - 0.03, 0.058, 0.36, PAL.flameOlive),
  ];
  // the band that ties the three tanks, the valves on top, the pipe across the bottom
  parts.push(place(chamferBox(0.3, 0.025, 0.16, 0.006, PAL.flameOliveDark), { pos: [0, TANK_Y + 0.1, TANK_Z] }));
  for (const x of [-TANK_X, TANK_X]) {
    parts.push(place(prism(6, 0.012, 0.012, 0.04, PAL.flameSteel), { pos: [x, TANK_Y + FUEL_H / 2 + 0.015, TANK_Z] }));
  }
  parts.push(limb([-TANK_X - 0.02, 0.92, TANK_Z + 0.02], [TANK_X + 0.02, 0.92, TANK_Z + 0.02], 0.011, 0.011, 6, PAL.flameSteel));
  // the tube frame: two side rails, a bottom loop, joined to the pack's straps
  for (const s of [-1, 1]) {
    parts.push(limb([s * 0.19, 0.9, TANK_Z + 0.04], [s * 0.19, 1.42, TANK_Z + 0.04], 0.011, 0.011, 6, PAL.flameOliveDark));
    parts.push(limb([s * 0.19, 1.42, TANK_Z + 0.04], [s * 0.16, 1.42, -0.26], 0.011, 0.011, 6, PAL.flameOliveDark));
    parts.push(limb([s * 0.19, 0.9, TANK_Z + 0.04], [s * 0.16, 0.9, -0.26], 0.011, 0.011, 6, PAL.flameOliveDark));
  }
  parts.push(limb([-0.19, 0.9, TANK_Z + 0.04], [0.19, 0.9, TANK_Z + 0.04], 0.011, 0.011, 6, PAL.flameOliveDark));
  // the stencilled numbers: a yellow patch on each fuel tank, facing back
  for (const x of [-TANK_X, TANK_X]) {
    parts.push(place(chamferBox(0.05, 0.022, 0.004, 0, PAL.flameStencil), { pos: [x, TANK_Y + 0.13, TANK_Z - FUEL_R + 0.003] }));
  }
  if (hero) {
    for (const x of [-TANK_X, TANK_X]) parts.push(place(prism(6, 0.004, 0.004, 0.05, PAL.flameSteel), { pos: [x, TANK_Y + FUEL_H / 2 + 0.05, TANK_Z], rot: [0, 0, 0.4] }));
  }
  return merge(parts);
}

/** Facets round the hose, and points along it. */
const HOSE_SIDES = 6;
export const HOSE_SEGMENTS = 18;
export const HOSE_RADIUS = 0.011;

/** The most points a hose's curve is drawn through: a route of four, the sag and the wand's two. */
const MAX_KNOTS = 8;
const pool = Array.from({ length: MAX_KNOTS }, () => new Vector3());
const curve = new CatmullRomCurve3([], false, 'centripetal');
const knots: Vector3[] = curve.points;
const chord = new Float64Array(MAX_KNOTS);

/**
 * Points along the hose (model space): through `route` (from the pack, round
 * the body), then hanging free from the route's last point to the first of
 * `wand`, `sag` metres below the straight line at the middle of that free
 * span, then through the rest of `wand` to its last, the fitting. A smooth
 * curve through them, the points spread evenly along its length, so the short
 * turn round the hip is drawn as finely as the long hanging span. Writes
 * `out` (`HOSE_SEGMENTS` + 1 points) and returns it; nothing is allocated
 * once `out` is full, as the hose is laid again every frame.
 */
export function hosePath(route: readonly Vector3[], wand: readonly Vector3[], sag: number, out: Vector3[]): Vector3[] {
  if (route.length < 1 || wand.length < 1 || route.length + wand.length + 1 > MAX_KNOTS) {
    throw new Error(`a hose runs through at most ${MAX_KNOTS - 1} points, at least one at each end`);
  }
  knots.length = 0;
  for (const p of route) knots.push(pool[knots.length]!.copy(p));
  const middle = pool[knots.length]!.lerpVectors(route[route.length - 1]!, wand[0]!, 0.5);
  middle.y -= sag;
  knots.push(middle);
  for (const p of wand) knots.push(pool[knots.length]!.copy(p));
  const n = knots.length;
  // Distance along the knots, to spread the points by length rather than by knot.
  chord[0] = 0;
  for (let k = 1; k < n; k++) chord[k] = chord[k - 1]! + knots[k]!.distanceTo(knots[k - 1]!);
  const total = chord[n - 1]!;
  let k = 1;
  for (let i = 0; i <= HOSE_SEGMENTS; i++) {
    const s = (total * i) / HOSE_SEGMENTS;
    while (k < n - 1 && chord[k]! < s) k++;
    const span = chord[k]! - chord[k - 1]!;
    const u = span > 1e-9 ? (s - chord[k - 1]!) / span : 0;
    curve.getPoint((k - 1 + u) / (n - 1), out[i] ?? (out[i] = new Vector3()));
  }
  return out;
}

/** The hose as one geometry along `points` (model space), black. */
export function hoseGeometry(points: readonly Vector3[]): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i]!;
    const q = points[i + 1]!;
    parts.push(limb([p.x, p.y, p.z], [q.x, q.y, q.z], HOSE_RADIUS, HOSE_RADIUS, HOSE_SIDES, PAL.flameHose));
  }
  return merge(parts);
}

/** The pack, the hose and the wand together, as in Eren's picture: for the card and button pictures. */
export function buildFlamethrowerPicture(): BufferGeometry {
  const pack = flamePack('hero').translate(0, -1.2, 0.39);
  // The wand beside the pack, its rear grip low at the pack's right front.
  const wand = place(buildFlamethrower('hero'), { pos: [-0.1, -0.26, 0.05] });
  const at = new Vector3(-0.1, -0.26, 0.05);
  const wandEnd = WAND_HOSE.map((p) => new Vector3(...p).add(at));
  const outlet = new Vector3(...PACK_HOSE_OUTLET).add(new Vector3(0, -1.2, 0.39));
  const hose = hoseGeometry(hosePath([outlet], wandEnd, 0.12, []));
  const geo = merge([pack, wand, hose]);
  bakeAO(geo, { samples: 24, distance: 0.03, strength: 0.6 });
  return geo;
}
