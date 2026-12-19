/**
 * Pure mapping from a zombie's simulation state to its animation inputs:
 * attack stage and progress, death fall, and the root height used to rise
 * out of the ground (surge) and to sink a corpse before it is removed.
 * The view smooths headings with `approachAngle`.
 */
import { ENEMIES, SIM } from '../config/balance';
import type { Enemy } from '../sim/entities';

/** Seconds a zombie takes to fall after death (the rest of SIM.corpseSec it lies still). */
export const DEATH_FALL_SEC = 0.9;
/** The corpse sinks into the ground over the last this-many seconds of SIM.corpseSec. */
export const CORPSE_SINK_SEC = 0.4;
/** How deep (m, before scale) the corpse ends up when it is removed. */
const CORPSE_SINK_DEPTH = 0.5;
/** Depth (m, before scale) a surge zombie starts at. */
const EMERGE_DEPTH = 1.8;

export type AttackStage =
  | { attack: 'none'; attackT: 0 }
  | { attack: 'windup' | 'strike' | 'charge' | 'spit'; attackT: number };

const NONE: AttackStage = { attack: 'none', attackT: 0 };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Attack stage of the pose functions (walker, Runner, Tank and boss:
 * windup→strike; spitter: charge→spit). The Exploder has none: it bursts.
 */
export function attackStage(e: Enemy): AttackStage {
  const spitter = e.kind === 'spitter';
  if (e.state === 'windup') {
    return { attack: spitter ? 'charge' : 'windup', attackT: clamp01(e.stateTime / ENEMIES[e.kind].windup) };
  }
  if (e.state === 'recover') {
    const sec = spitter ? SIM.spitRecoverSec : e.kind === 'tank' ? SIM.tankRecoverSec : SIM.meleeRecoverSec;
    return { attack: spitter ? 'spit' : 'strike', attackT: clamp01(e.stateTime / sec) };
  }
  return NONE;
}

/**
 * How close an Exploder is to bursting, 0..1 (its belly pulses with it):
 * 0 at `range` metres beyond its trigger distance, 1 at the trigger.
 */
export function exploderFuse(e: Enemy, playerX: number, playerZ: number, range: number): number {
  const d = Math.hypot(playerX - e.x, playerZ - e.z) - ENEMIES.exploder.attackRange;
  return clamp01(1 - d / range);
}

/** Death fall progress 0..1. */
export function enemyDying(e: Enemy): number {
  if (e.alive) return 0;
  return clamp01(e.deathTime / DEATH_FALL_SEC);
}

const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/** Root height: below 0 while rising from the ground or sinking as a corpse. */
export function enemyRootY(e: Enemy): number {
  if (!e.alive) {
    const k = smooth((e.deathTime - (SIM.corpseSec - CORPSE_SINK_SEC)) / CORPSE_SINK_SEC);
    return k > 0 ? -CORPSE_SINK_DEPTH * e.scale * k : 0;
  }
  if (e.emerge > 0) {
    const k = clamp01(e.emerge / SIM.surgeEmergeSec);
    // Fast at first, easing into the surface.
    return -EMERGE_DEPTH * e.scale * k * k;
  }
  return 0;
}

/** Moves angle `a` toward `b` by fraction k along the shorter arc. */
export function approachAngle(a: number, b: number, k: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  let r = a + d * k;
  if (r > Math.PI) r -= Math.PI * 2;
  else if (r < -Math.PI) r += Math.PI * 2;
  return r;
}
