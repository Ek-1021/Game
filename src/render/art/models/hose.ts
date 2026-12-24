/** The flamethrower's hose: its way from the pack round the soldier to the wand, and the curve it is drawn along. */
import { CatmullRomCurve3, Vector3 } from 'three';
import type { Vec3 } from '../geo';

/** The wand's axis above the grip's top-back, and the back of its valve body (gun space, m). */
const WAND_Y = 0.032;
const WAND_REAR = -0.06;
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
 * (tests/render/gun-hold.test.ts checks it).
 */
export const WAND_HOSE: readonly Vec3[] = [[-0.1, WAND_Y - 0.08, WAND_REAR - 0.1], WAND_HOSE_INLET];

/** Where the hose leaves the pack: low between the tanks, toward the right (model space, m). */
export const PACK_HOSE_OUTLET: Vec3 = [-0.05, 0.93, -0.36];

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
  [-0.275, 0.92, -0.12],
  [-0.295, 0.955, 0.08],
];

/** Pieces it is drawn in, and its radius (m). */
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
