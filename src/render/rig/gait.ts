/**
 * Walking and running on real legs: each foot follows a path over the ground
 * (planted and sliding back exactly as fast as the body moves on, then
 * swinging forward), and hip, knee and ankle are worked out from where the
 * foot has to be. So feet do not skate, soles lie flat while they carry the
 * weight, and heels lift before the toes leave.
 *
 * Everything is in the side plane of the body, in model space before the
 * root's turn and scale; angles as in poses.ts (+ swings a limb back, + on a
 * foot points the toes down).
 */
import type { Vec3 } from '../art/geo';
import { type Pose, type RigDef, setPart } from './rig';

/** Where a model's joints are at rest (model space, m), read from its rig; one side stands for both. */
export interface Frame {
  pelvis: Vec3;
  torso: Vec3;
  neck: Vec3;
  shoulder: Vec3;
  elbow: Vec3;
  wrist: Vec3;
  hip: Vec3;
  knee: Vec3;
  ankle: Vec3;
  thigh: number;
  shin: number;
  upperArm: number;
  forearm: number;
}

/** A part's joint in model space (its own pivot is relative to its parent's). */
export function modelPivot(rig: RigDef, name: string): Vec3 {
  let i = rig.parts.findIndex((p) => p.name === name);
  if (i < 0) throw new Error(`rig has no part "${name}"`);
  let [x, y, z] = [0, 0, 0];
  for (; i >= 0; i = rig.parts[i]!.parent) {
    const p = rig.parts[i]!.pivot;
    x += p[0];
    y += p[1];
    z += p[2];
  }
  return [x, y, z];
}

export function frameOf(rig: RigDef): Frame {
  const at = (n: string): Vec3 => modelPivot(rig, n);
  const f = {
    pelvis: at('pelvis'),
    torso: at('torso'),
    neck: at('head'),
    shoulder: at('upperArmR'),
    elbow: at('forearmR'),
    wrist: at('handR'),
    hip: at('thighR'),
    knee: at('shinR'),
    ankle: at('footR'),
  };
  return {
    ...f,
    thigh: f.hip[1] - f.knee[1],
    shin: f.knee[1] - f.ankle[1],
    upperArm: f.shoulder[1] - f.elbow[1],
    forearm: f.elbow[1] - f.wrist[1],
  };
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const smooth = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/**
 * Two-bone reach in the side plane: world angles (from straight down, +
 * swinging back) of the upper and lower bone that put the end at (dz, dy)
 * from the joint. `bendForward` puts the middle joint ahead (a knee);
 * otherwise behind (an elbow). Out of reach: straight.
 */
export function reach(dz: number, dy: number, l1: number, l2: number, bendForward: boolean): [number, number] {
  const d = clamp(Math.hypot(dz, dy), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const phi = Math.atan2(-dz, -dy);
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const b = Math.acos(clamp((l2 * l2 + d * d - l1 * l1) / (2 * l2 * d), -1, 1));
  return bendForward ? [phi - a, phi + b] : [phi + a, phi - b];
}

export interface Gait {
  /** Ground covered in one cycle (m, model space): the simulation's stride. */
  stride: number;
  /** Share of the cycle a foot is on the ground (over 0.5: walking, under: running). */
  duty: number;
  /** How high the ankle is carried over (m). */
  lift: number;
  /** How far the toes point down as they leave the ground, and up as the heel lands (rad). */
  toeOff: number;
  heel: number;
}

/** From the ankle: ahead to the ball of the foot, back to the heel (m). The foot tips about them. */
const BALL = 0.13;
const HEEL = 0.06;

export interface Step {
  /** The ankle, ahead of its place under the hip, and above its rest height. */
  z: number;
  y: number;
  /** The sole's tilt in the world (+ toes down). */
  pitch: number;
}

/** Where a foot is at `u` (0: the heel lands), `m` (0 standing … 1 full stride). */
export function stepAt(u: number, g: Gait, m: number, out: Step): Step {
  const f = u - Math.floor(u);
  const half = (g.stride * g.duty) / 2;
  let lift = 0;
  if (f < g.duty) {
    const k = f / g.duty;
    out.z = half - 2 * half * k;
    const land = k < 0.16 ? 1 - k / 0.16 : 0;
    const off = k > 0.62 ? smooth((k - 0.62) / 0.38) : 0;
    out.pitch = -g.heel * land + g.toeOff * off;
  } else {
    const k = (f - g.duty) / (1 - g.duty);
    out.z = -half + 2 * half * smooth(k);
    lift = g.lift * Math.sin(Math.PI * Math.pow(k, 0.85));
    out.pitch = g.toeOff * (1 - smooth(k * 1.5)) - g.heel * smooth((k - 0.45) / 0.55);
  }
  out.z *= m;
  out.pitch *= m;
  // The foot tips about its ball or its heel, so the ankle rises with it.
  out.y = lift * m + (out.pitch > 0 ? BALL : -HEEL) * Math.sin(out.pitch);
  if (out.pitch > 0) out.z += BALL * (1 - Math.cos(out.pitch));
  return out;
}

/** The parts of one leg in a pose. */
export interface LegParts {
  thigh: number;
  shin: number;
  foot: number;
}

/** World angles (as `reach`) of thigh and shin that put the foot where `step` says, `stance` ahead of its place under the hip. */
export function legReach(frame: Pick<Frame, 'thigh' | 'shin'>, step: Step, hipDrop: number, stance = 0): [number, number] {
  return reach(step.z + stance, -(frame.thigh + frame.shin) + hipDrop + step.y, frame.thigh, frame.shin, true);
}

const _step: Step = { z: 0, y: 0, pitch: 0 };

/**
 * One leg from its hip to a foot on the gait's path. `hipDrop`: how far the
 * hip is below its rest height; `pelvisX`: the pelvis's own pitch, taken off
 * the thigh's; `splay`: the thigh turned out to the side (+ is the
 * character's left), `stance`: ankle offset ahead of the hip.
 */
export function placeLeg(
  out: Pose,
  leg: LegParts,
  frame: Frame,
  step: Step,
  hipDrop: number,
  pelvisX: number,
  splay = 0,
  stance = 0,
): void {
  const [a, b] = legReach(frame, step, hipDrop, stance);
  setPart(out, leg.thigh, a - pelvisX, 0, splay);
  setPart(out, leg.shin, b - a, 0, 0);
  setPart(out, leg.foot, step.pitch - b, 0, -splay);
}

/** Both legs of a walk at `phase`, the right one half a cycle after the left. */
export function walkLegs(
  out: Pose,
  right: LegParts,
  left: LegParts,
  frame: Frame,
  phase: number,
  gait: Gait,
  m: number,
  hipDrop: number,
  pelvisX: number,
  splay = 0,
  /** The leg that drags: its share of the lift and of the toes' swing (1 = a sound leg). */
  drag: { right: number; left: number } = SOUND,
): void {
  stepAt(phase + 0.5, gait, m, _step);
  _step.y *= drag.right;
  placeLeg(out, right, frame, _step, hipDrop, pelvisX, -splay);
  stepAt(phase, gait, m, _step);
  _step.y *= drag.left;
  placeLeg(out, left, frame, _step, hipDrop, pelvisX, splay);
}
const SOUND = { right: 1, left: 1 };

/** How far the hips must come down for a planted foot to reach the ends of its step (m). */
export function strideDrop(frame: Frame, gait: Gait, m: number): number {
  const l = frame.thigh + frame.shin;
  const half = Math.min(((gait.stride * gait.duty) / 2) * m, l * 0.9);
  return l - Math.sqrt(l * l - half * half);
}
