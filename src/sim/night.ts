/**
 * The night (Y7): the soldier sees a cone ahead, the rest is dark. What the
 * simulation needs of it: which points he can see (auto aim fires only at
 * those, the view draws only those zombies), the slow scan left and right
 * with auto aim when nothing is in sight, and the turn toward a hit from out
 * of sight. Eren: "Otomatikte ise mesela koni şeklindeki alanda zombi yoksa
 * sağa ve sola otomatik kendi aşırı hızlı olmayan, böyle ışınlanmayacak
 * şekilde yavaşça dönerek tarasın. Ve eğer arkasından falan herhangi bir
 * hasar aldığında direkt oraya dönsün, oraya ateş etsin."
 */
import { NIGHT } from '../config/balance';
import { angleDelta, headingOf } from '../core/vec2';
import type { InputState } from './input';
import type { Run } from './run';

/** Half the cone's width (radians). */
export const CONE_HALF = (NIGHT.coneDeg * Math.PI) / 360;
const SCAN_HALF = (NIGHT.scanHalfDeg * Math.PI) / 180;

/** Where the scan and the turn toward a hit stand (the survivor's, at night with auto aim). */
export interface NightLook {
  /** The heading the scan sweeps around: the way the soldier last walked. */
  base: number;
  /** The scan's offset from `base` (radians, within ±scanHalfDeg), and which way it moves. */
  offset: number;
  dir: 1 | -1;
  /** The heading of the last hit from out of sight, and seconds left turned toward it. */
  hurtHeading: number;
  hurtLeft: number;
}

export function newNightLook(facing: number): NightLook {
  return { base: facing, offset: 0, dir: 1, hurtHeading: facing, hurtLeft: 0 };
}

export function isNight(run: Run): boolean {
  return run.timeOfDay === 'night';
}

/**
 * True when the soldier can see the point: by day always; at night when it is
 * inside the cone ahead of him (the way his body faces) and within its
 * reach, or close enough to be felt wherever it is.
 */
export function canSee(run: Run, x: number, z: number): boolean {
  if (!isNight(run)) return true;
  return inSight(run.player.x, run.player.z, run.player.facing, x, z);
}

/**
 * The shape of the night's sight, shared by the simulation and the view (which
 * asks it with the drawn, in-between position and heading): the point is
 * within `senseRadius` of the eye, or within `coneRange` and `CONE_HALF` of
 * the heading `facing`.
 */
export function inSight(eyeX: number, eyeZ: number, facing: number, x: number, z: number): boolean {
  const dx = x - eyeX;
  const dz = z - eyeZ;
  const d2 = dx * dx + dz * dz;
  if (d2 <= NIGHT.senseRadius * NIGHT.senseRadius) return true;
  if (d2 > NIGHT.coneRange * NIGHT.coneRange) return false;
  return Math.abs(angleDelta(facing, headingOf(dx, dz))) <= CONE_HALF;
}

/** Turns `from` toward `to` by at most `step` radians. */
function turnToward(from: number, to: number, step: number): number {
  const d = angleDelta(from, to);
  return Math.abs(d) <= step ? to : from + Math.sign(d) * step;
}

/**
 * The body's heading at night with auto aim while the gun has nothing to aim
 * at (after the weapon's own step). Turned toward a recent hit from out of
 * sight first, fast; otherwise sweeping slowly round the way the soldier walks.
 * Never in a blink: the body turns at most NIGHT.hurtTurnRate a second.
 */
export function updateNightLook(run: Run, dt: number, input: InputState): void {
  if (!isNight(run) || run.aimMode !== 'auto') return;
  const p = run.player;
  const L = p.nightLook;
  const ml = Math.hypot(input.move.x, input.move.z);
  if (ml > 0.05) L.base = headingOf(input.move.x, input.move.z);
  if (L.hurtLeft > 0) L.hurtLeft = Math.max(0, L.hurtLeft - dt);
  if (p.aiming) {
    // Aiming at something seen: the scan picks up from here once it is gone.
    L.offset = Math.max(-SCAN_HALF, Math.min(SCAN_HALF, angleDelta(L.base, p.facing)));
    return;
  }
  if (L.hurtLeft > 0) {
    p.facing = turnToward(p.facing, L.hurtHeading, NIGHT.hurtTurnRate * dt);
    L.offset = Math.max(-SCAN_HALF, Math.min(SCAN_HALF, angleDelta(L.base, p.facing)));
    return;
  }
  L.offset += L.dir * NIGHT.scanRate * dt;
  if (L.offset > SCAN_HALF) {
    L.offset = SCAN_HALF;
    L.dir = -1;
  } else if (L.offset < -SCAN_HALF) {
    L.offset = -SCAN_HALF;
    L.dir = 1;
  }
  // Toward the sweep's heading: at the scan's own pace once on it, faster when the walk turns.
  p.facing = turnToward(p.facing, L.base + L.offset, NIGHT.hurtTurnRate * dt);
}

/**
 * A hit at night with auto aim from somewhere the soldier cannot see: he turns
 * toward where it came from, for NIGHT.hurtLookSec, and fires once it is in
 * sight (the auto aim does that).
 */
export function onHurtAtNight(run: Run, fromX: number, fromZ: number): void {
  if (!isNight(run) || run.aimMode !== 'auto' || canSee(run, fromX, fromZ)) return;
  const p = run.player;
  const dx = fromX - p.x;
  const dz = fromZ - p.z;
  if (dx * dx + dz * dz < 1e-8) return;
  p.nightLook.hurtHeading = headingOf(dx, dz);
  p.nightLook.hurtLeft = NIGHT.hurtLookSec;
}
