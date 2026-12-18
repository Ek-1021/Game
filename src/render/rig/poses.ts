/**
 * Procedural animation: pure functions from game state (gait phase, speed,
 * attack progress …) to a Pose. No keyframes and no per-instance memory,
 * so a crowd of hundreds poses in one pass. Smoothing of inputs (e.g. the
 * aim blend) is the caller's job.
 *
 * Conventions: Euler XYZ radians; +rx on a hanging limb swings it backward,
 * −rx forward; +rx on the torso leans it forward; +ry turns toward +X
 * (the character's left). One phase unit = one full gait cycle (two steps).
 */
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { M4A1_BUTT } from '../art/models/m4a1';
import { inGunHand, RIFLE_SUPPORT_OFFSET } from './gun-hold';
import { type Pose, resetPose, setPart, setRootOffset } from './rig';
import {
  SP,
  SPITTER_PARTS,
  SURVIVOR_FOREARM,
  SURVIVOR_JOINTS,
  SURVIVOR_PARTS,
  SURVIVOR_UPPER_ARM,
  SV,
  WALKER_PARTS,
  WK,
} from './skeletons';

const TAU = Math.PI * 2;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function smooth(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}
function easeOut(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) * (1 - x);
}
function pos2(v: number): number {
  return v > 0 ? v * v : 0;
}
function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

// ── two-bone IK ─────────────────────────────────────────────────────────────

const _d = new Vector3();
const _e = new Vector3();
const _u = new Vector3();
const _f = new Vector3();
const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const _basis = new Matrix4();

/**
 * Rotations for a two-bone chain whose bones hang along −Y at rest and
 * whose lower joint bends about its local X (forearm swings toward +Z).
 * `target` is the wrist relative to the shoulder in the parent's space;
 * the elbow goes toward `pole`. Unreachable targets stretch straight.
 */
export function solveTwoBone(
  target: Vector3,
  a: number,
  b: number,
  pole: Vector3,
  upper = new Quaternion(),
  lower = new Quaternion(),
): { upper: Quaternion; lower: Quaternion } {
  const dist = clamp(target.length(), Math.abs(a - b) + 1e-4, a + b - 1e-4);
  _d.copy(target).normalize();
  _e.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_e.lengthSq() < 1e-10) {
    // pole on the target line: pick any perpendicular
    _e.set(1, 0, 0).addScaledVector(_d, -_d.x);
    if (_e.lengthSq() < 1e-10) _e.set(0, 0, 1).addScaledVector(_d, -_d.z);
  }
  _e.normalize();
  const cosA = clamp((a * a + dist * dist - b * b) / (2 * a * dist), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  _u.copy(_d).multiplyScalar(cosA).addScaledVector(_e, sinA); // upper bone direction
  // forearm direction: from the elbow to the (clamped) target
  _f.copy(_d).multiplyScalar(dist).addScaledVector(_u, -a).normalize();
  _y.copy(_u).negate();
  _z.copy(_f).addScaledVector(_u, -_f.dot(_u));
  if (_z.lengthSq() < 1e-8) _z.copy(_e).negate();
  _z.normalize();
  _x.crossVectors(_y, _z);
  _basis.makeBasis(_x, _y, _z);
  upper.setFromRotationMatrix(_basis);
  const interior = Math.acos(clamp((a * a + b * b - dist * dist) / (2 * a * b), -1, 1));
  lower.setFromAxisAngle(_x.set(1, 0, 0), -(Math.PI - interior));
  return { upper, lower };
}

const _euler = new Euler();
function setPartQuat(pose: Pose, i: number, q: Quaternion, scale = 1): void {
  _euler.setFromQuaternion(q, 'XYZ');
  setPart(pose, i, _euler.x, _euler.y, _euler.z, scale);
}

// ── survivor ────────────────────────────────────────────────────────────────

export interface SurvivorPoseInput {
  /** Gait cycles travelled (sim animPhase). */
  phase: number;
  /** Ground speed, m/s. */
  moveSpeed: number;
  /** Movement direction relative to facing (rad; + toward the character's left). */
  moveAngleRel: number;
  /** Aim yaw relative to facing (upper-body twist), rad. */
  aimAngleRel: number;
  /** 0 = low ready, 1 = aimed (smoothed by the caller). */
  aim: number;
  /** 1 right after a shot, decaying to 0. */
  recoil: number;
  /** The gun in the hands (pistol if omitted). */
  weapon?: 'pistol' | 'rifle';
}

const SV_COUNT = SURVIVOR_PARTS.length;
const J = SURVIVOR_JOINTS;
const SHOULDER_R = new Vector3(J.shoulderR[0] - J.torso[0], J.shoulderR[1] - J.torso[1], J.shoulderR[2] - J.torso[2]);
const SHOULDER_L = new Vector3(-SHOULDER_R.x, SHOULDER_R.y, SHOULDER_R.z);
const POLE_R = new Vector3(-1, -0.7, -0.25);
const POLE_L = new Vector3(1, -0.7, -0.25);
// Wrist targets in torso space (relative to the torso pivot).
const GUN_AIM = new Vector3(-0.035, 0.31, 0.43);
const SUP_AIM = new Vector3(0.03, 0.28, 0.39);
const GUN_LOW = new Vector3(-0.08, 0.06, 0.3);
const SUP_LOW = new Vector3(0.0, 0.04, 0.26);

const _t = new Vector3();
const _qu = new Quaternion();
const _ql = new Quaternion();
const _qd = new Quaternion();
const _qh = new Quaternion();

function armIK(
  pose: Pose,
  upperIdx: number,
  lowerIdx: number,
  handIdx: number,
  shoulder: Vector3,
  wrist: Vector3,
  pole: Vector3,
  hand: Quaternion,
): void {
  _t.copy(wrist).sub(shoulder);
  solveTwoBone(_t, SURVIVOR_UPPER_ARM, SURVIVOR_FOREARM, pole, _qu, _ql);
  setPartQuat(pose, upperIdx, _qu);
  setPartQuat(pose, lowerIdx, _ql);
  // hand keeps a torso-space orientation (gun level, or pitched down)
  _qh.copy(_qu).multiply(_ql).invert().multiply(hand);
  setPartQuat(pose, handIdx, _qh);
}

/** Hand orientation in torso space: yawed by `yaw`, then pitched down by `pitch`. */
function handTurn(out: Quaternion, yaw: number, pitch: number): Quaternion {
  _qd.setFromAxisAngle(_x.set(0, 1, 0), yaw);
  return out.setFromAxisAngle(_x.set(1, 0, 0), pitch).premultiply(_qd);
}

// ── rifle stance ────────────────────────────────────────────────────────────
// The torso turns right (blade) so the left shoulder leads and the left hand
// reaches the handguard; the rifle stays on the aim line because the hands
// turn back by the same angle. The butt sits in the right shoulder pocket.

const RIFLE_BLADE = 0.52;
const RIFLE_LOW_PITCH = 0.6;
/**
 * Right shoulder pocket (torso space, on the jacket front) aimed and at the
 * low ready: the butt stays in the shoulder and the muzzle dips, so the left
 * arm (0.54 m) still reaches the handguard. Searched numerically for the
 * deepest dip that keeps both hands on the gun at every aim in between.
 */
const POCKET_AIM = new Vector3(-0.1, 0.315, 0.11);
const POCKET_LOW = new Vector3(-0.1, 0.345, 0.11);
const BUTT_IN_HAND = new Vector3(...inGunHand(M4A1_BUTT));
const SUPPORT_OFFSET = new Vector3(...RIFLE_SUPPORT_OFFSET);
const POLE_L_RIFLE = new Vector3(0.6, -0.9, -0.1);

function wristForPocket(pocket: Vector3, pitch: number): Vector3 {
  const q = handTurn(new Quaternion(), RIFLE_BLADE, pitch);
  return pocket.clone().sub(BUTT_IN_HAND.clone().applyQuaternion(q));
}
const RIFLE_GUN_AIM = wristForPocket(POCKET_AIM, 0);
const RIFLE_GUN_LOW = wristForPocket(POCKET_LOW, RIFLE_LOW_PITCH);

export function poseSurvivor(out: Pose, t: number, input: SurvivorPoseInput): void {
  resetPose(out, SV_COUNT);
  const k = clamp(input.moveSpeed / 5, 0, 1.4);
  const moving = smooth(input.moveSpeed / 1.2);
  let rel = wrapAngle(input.moveAngleRel);
  let dir = 1;
  if (Math.abs(rel) > 1.9) {
    dir = -1; // backpedal: legs run the cycle in reverse
    rel = wrapAngle(rel - Math.PI);
  }
  const hipYaw = clamp(rel, -1.05, 1.05) * moving;
  const phi = TAU * input.phase * dir;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const aim = clamp(input.aim, 0, 1);
  const calm = 1 - 0.6 * aim; // aimed upper body damps the run sway
  const breath = Math.sin(t * 1.7) * (1 - moving);

  // lower body
  setRootOffset(out, SV_COUNT, 0, -0.05 * k * c * c - 0.025 * aim, 0);
  setPart(out, SV.pelvis, 0.05 * k, hipYaw, 0.04 * k * s);
  const swing = 0.62 * k;
  setPart(out, SV.thighR, -swing * s - 0.08 * k, 0, 0.02);
  setPart(out, SV.thighL, swing * s - 0.08 * k, 0, -0.02);
  setPart(out, SV.shinR, k * (0.15 + 1.2 * pos2(c)) + 0.05 * aim, 0, 0);
  setPart(out, SV.shinL, k * (0.15 + 1.2 * pos2(-c)) + 0.05 * aim, 0, 0);

  // upper body faces the aim; counter the hip turn. A rifle blades it right.
  const rifle = input.weapon === 'rifle';
  const blade = rifle ? RIFLE_BLADE : 0;
  setPart(
    out,
    SV.torso,
    0.1 * k + 0.02 * breath - 0.03 * input.recoil,
    -hipYaw + input.aimAngleRel - blade + 0.06 * k * s * calm,
    -0.03 * k * s * calm,
  );
  setPart(out, SV.head, -0.1 * k - 0.04 * aim + 0.015 * breath, 0.05 * Math.sin(t * 0.4) * (1 - aim) + 0.85 * blade, 0);

  // arms: both hands on the gun, aimed or low ready
  const bob = 0.012 * k * Math.sin(2 * phi) * calm;
  const r = input.recoil;
  if (rifle) {
    // Right hand on the grip; the left hand follows the handguard wherever it points.
    const gun = _gun.lerpVectors(RIFLE_GUN_LOW, RIFLE_GUN_AIM, aim);
    gun.y += bob + 0.012 * r;
    gun.z -= 0.03 * r;
    const pitch = lerp(RIFLE_LOW_PITCH, 0, aim) - 0.12 * r;
    handTurn(_hand, blade, pitch);
    const sup = _sup.copy(SUPPORT_OFFSET).applyQuaternion(_hand).add(gun);
    armIK(out, SV.upperArmR, SV.forearmR, SV.handR, SHOULDER_R, gun, POLE_R, _hand);
    armIK(out, SV.upperArmL, SV.forearmL, SV.handL, SHOULDER_L, sup, POLE_L_RIFLE, _hand);
    return;
  }
  const gun = _gun.lerpVectors(GUN_LOW, GUN_AIM, aim);
  gun.y += bob + 0.022 * r;
  gun.z -= 0.045 * r;
  const sup = _sup.lerpVectors(SUP_LOW, SUP_AIM, aim);
  sup.y += bob + 0.018 * r;
  sup.z -= 0.04 * r;
  const pitch = lerp(0.6, 0, aim) - 0.45 * r;
  handTurn(_hand, 0, pitch);
  armIK(out, SV.upperArmR, SV.forearmR, SV.handR, SHOULDER_R, gun, POLE_R, _hand);
  armIK(out, SV.upperArmL, SV.forearmL, SV.handL, SHOULDER_L, sup, POLE_L, _hand);
}
const _gun = new Vector3();
const _sup = new Vector3();
const _hand = new Quaternion();

// ── walker (also the boss) ──────────────────────────────────────────────────

export interface WalkerPoseInput {
  /** Gait cycles travelled. */
  phase: number;
  /** 0 standing … 1 walking (smoothed speed factor). */
  moving: number;
  /** Attack stage: arms rise ('windup'), then slam down and settle ('strike'). */
  attack: 'none' | 'windup' | 'strike';
  /** Progress 0..1 through the attack stage. */
  attackT: number;
  /** Death progress 0..1 (falls backward). */
  dying: number;
  /** Per-instance variety 0..1: reaching arm, limp side, head tilt. */
  seed: number;
}

const WK_COUNT = WALKER_PARTS.length;

export function poseWalker(out: Pose, t: number, input: WalkerPoseInput): void {
  resetPose(out, WK_COUNT);
  const phi = TAU * input.phase;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const m = clamp(input.moving, 0, 1);
  const flip = input.seed < 0.5 ? 1 : -1; // which arm reaches, which leg limps
  const tilt = 0.18 + 0.22 * ((input.seed * 7.13) % 1);
  const idle = Math.sin(t * 1.3 + input.seed * 9);

  // shamble
  const hunch = 0.4 + 0.05 * Math.sin(2 * phi) * m + 0.02 * idle;
  setRootOffset(out, WK_COUNT, 0, -0.035 * m * c * c, 0);
  setPart(out, WK.pelvis, 0.05, 0.08 * s * m, 0.09 * s * m);
  setPart(out, WK.torso, hunch, -0.1 * s * m, -0.07 * s * m + 0.05 * flip);
  setPart(out, WK.head, -0.22 + 0.07 * Math.sin(2 * phi + 1) * m, 0.12 * flip, tilt * flip + 0.06 * idle);

  const strong = 0.48 * m;
  const weak = 0.3 * m;
  const swR = flip > 0 ? strong : weak;
  const swL = flip > 0 ? weak : strong;
  setPart(out, WK.thighR, -swR * s, 0, 0.03);
  setPart(out, WK.thighL, swL * s, 0, -0.03);
  setPart(out, WK.shinR, 0.12 + (flip > 0 ? 0.7 : 0.35) * pos2(c) * m + (flip > 0 ? 0 : 0.2), 0, 0);
  setPart(out, WK.shinL, 0.12 + (flip > 0 ? 0.35 : 0.7) * pos2(-c) * m + (flip > 0 ? 0.2 : 0), 0, 0);

  // one arm reaches for the player, the other hangs and swings
  const reachRx = -1.55 + 0.09 * s * m + 0.04 * idle;
  const limpRx = 0.28 * Math.sin(phi + Math.PI) * m + 0.05 * idle;
  let armR = flip > 0 ? reachRx : limpRx;
  let armL = flip > 0 ? limpRx : reachRx;
  let foreR = flip > 0 ? -0.3 : -0.18;
  let foreL = flip > 0 ? -0.18 : -0.3;
  let torsoX = 0;

  // attack: arms rise overhead (windup), then slam down (swing)
  if (input.attack === 'windup') {
    const w = easeOut(input.attackT);
    armR = lerp(armR, -2.55, w);
    armL = lerp(armL, -2.45, w);
    foreR = lerp(foreR, -0.7, w);
    foreL = lerp(foreL, -0.7, w);
    torsoX = -0.3 * w;
  } else if (input.attack === 'strike') {
    const hit = easeOut(input.attackT * 3.2); // fast slam in the first third
    const settle = smooth((input.attackT - 0.35) / 0.65);
    armR = lerp(lerp(-2.55, -0.55, hit), armR, settle);
    armL = lerp(lerp(-2.45, -0.45, hit), armL, settle);
    foreR = lerp(lerp(-0.7, -0.1, hit), foreR, settle);
    foreL = lerp(lerp(-0.7, -0.1, hit), foreL, settle);
    torsoX = lerp(lerp(-0.3, 0.3, hit), 0, settle);
  }
  out[WK.torso * 4] = out[WK.torso * 4]! + torsoX;
  setPart(out, WK.upperArmR, armR, 0, -0.1);
  setPart(out, WK.upperArmL, armL, 0, 0.1);
  setPart(out, WK.forearmR, foreR, 0, 0);
  setPart(out, WK.forearmL, foreL, 0, 0);

  if (input.dying > 0) applyFall(out, WK_COUNT, input.dying, -1, input.seed, WK);
}

/**
 * Knees buckle, then the body tips over the pelvis onto the ground.
 * direction −1 = backward (onto the back), +1 = forward (face down).
 */
function applyFall(
  out: Pose,
  count: number,
  dying: number,
  direction: 1 | -1,
  seed: number,
  idx: { pelvis: number; torso: number; head: number; upperArmR: number; upperArmL: number; shinR: number; shinL: number; thighR: number; thighL: number; forearmR: number; forearmL: number },
): void {
  const buckle = smooth(dying / 0.3);
  const fall = Math.pow(clamp((dying - 0.12) / 0.6, 0, 1), 1.7); // accelerating topple
  const land = smooth((dying - 0.72) / 0.28);
  const side = seed < 0.5 ? 1 : -1;
  const o = count * 4;
  // pelvis pivot (~0.95 m) ends ~0.13 m above the ground with the body flat
  out[o + 1] = -0.12 * buckle * (1 - fall) - 0.8 * fall;
  out[o + 2] = direction * 0.25 * fall;
  out[idx.pelvis * 4] = lerp(out[idx.pelvis * 4]!, direction * 1.5, fall);
  out[idx.pelvis * 4 + 2] = out[idx.pelvis * 4 + 2]! + side * 0.25 * fall;
  out[idx.torso * 4] = lerp(out[idx.torso * 4]!, direction > 0 ? 0.1 : -0.15, fall);
  out[idx.head * 4] = lerp(out[idx.head * 4]!, direction > 0 ? 0.2 : -0.3, fall);
  out[idx.head * 4 + 2] = lerp(out[idx.head * 4 + 2]!, side * 0.6, land);
  // arms flop outward as the body lands
  out[idx.upperArmR * 4] = lerp(out[idx.upperArmR * 4]!, direction * -0.6, fall);
  out[idx.upperArmL * 4] = lerp(out[idx.upperArmL * 4]!, direction * -0.9, fall);
  out[idx.upperArmR * 4 + 2] = lerp(out[idx.upperArmR * 4 + 2]!, -1.1, land);
  out[idx.upperArmL * 4 + 2] = lerp(out[idx.upperArmL * 4 + 2]!, 0.9, land);
  out[idx.forearmR * 4] = lerp(out[idx.forearmR * 4]!, -0.4, land);
  out[idx.forearmL * 4] = lerp(out[idx.forearmL * 4]!, -0.2, land);
  // knees give way first, legs end up loosely bent
  out[idx.thighR * 4] = -0.5 * buckle * (1 - fall) - 0.25 * fall;
  out[idx.thighL * 4] = -0.35 * buckle * (1 - fall) - 0.05 * fall;
  out[idx.shinR * 4] = 0.9 * buckle * (1 - fall) + 0.5 * fall;
  out[idx.shinL * 4] = 0.7 * buckle * (1 - fall) + 0.2 * fall;
}

// ── spitter ─────────────────────────────────────────────────────────────────

export interface SpitterPoseInput {
  phase: number;
  moving: number;
  /** 'charge': head back, jaw wide, sac swells; 'spit': head snaps forward, sac empties. */
  attack: 'none' | 'charge' | 'spit';
  /** Progress 0..1 through the attack stage. */
  attackT: number;
  dying: number;
  seed: number;
}

const SP_COUNT = SPITTER_PARTS.length;

export function poseSpitter(out: Pose, t: number, input: SpitterPoseInput): void {
  resetPose(out, SP_COUNT);
  const phi = TAU * input.phase;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const m = clamp(input.moving, 0, 1);
  const idle = Math.sin(t * 2.1 + input.seed * 11);
  const pulse = Math.sin(t * 5 + input.seed * 4);

  // skittish, upright, shoulders drawn up
  setRootOffset(out, SP_COUNT, 0, -0.03 * m * c * c, 0);
  setPart(out, SP.pelvis, 0.03, 0.06 * s * m, 0.06 * s * m);
  let torsoX = 0.18 + 0.03 * idle;
  let headX = -0.05 + 0.04 * Math.sin(2 * phi) * m;
  let headZ = 0.1 * Math.sin(t * 0.9 + input.seed * 5);
  let jaw = 0.32 + 0.06 * idle;
  let sac = 1 + 0.05 * pulse;
  let armSpread = 0;

  setPart(out, SP.thighR, -0.4 * s * m, 0, 0.05);
  setPart(out, SP.thighL, 0.4 * s * m, 0, -0.05);
  setPart(out, SP.shinR, 0.15 + 0.8 * pos2(c) * m, 0, 0);
  setPart(out, SP.shinL, 0.15 + 0.8 * pos2(-c) * m, 0, 0);
  let armR = 0.22 * Math.sin(phi + Math.PI) * m + 0.05 * idle;
  let armL = 0.22 * s * m - 0.05 * idle;

  if (input.attack === 'charge') {
    const k = easeOut(input.attackT);
    const shiver = Math.sin(t * 40) * 0.03 * k;
    torsoX = lerp(torsoX, -0.15, k);
    headX = lerp(headX, -0.75, k) + shiver;
    jaw = lerp(jaw, 0.95, k);
    sac = 1 + 0.5 * k + Math.abs(shiver) * 2;
    armSpread = 0.45 * k;
    armR = lerp(armR, 0.35, k);
    armL = lerp(armL, 0.35, k);
  } else if (input.attack === 'spit') {
    const snap = easeOut(input.attackT * 4);
    const settle = smooth((input.attackT - 0.3) / 0.7);
    const release = smooth(input.attackT / 0.5);
    torsoX = lerp(lerp(-0.15, 0.45, snap), torsoX, settle);
    headX = lerp(lerp(-0.75, 0.45, snap), headX, settle);
    jaw = lerp(lerp(0.95, 1.1, snap), jaw, settle);
    sac = lerp(lerp(1.5, 0.8, snap), sac, settle);
    armSpread = lerp(0.45, 0, release);
    armR = lerp(0.35, armR, release);
    armL = lerp(0.35, armL, release);
  }
  setPart(out, SP.torso, torsoX, -0.08 * s * m, -0.05 * s * m);
  setPart(out, SP.head, headX, 0, headZ);
  setPart(out, SP.jaw, jaw, 0, 0);
  setPart(out, SP.sac, 0, 0, 0, sac);
  setPart(out, SP.upperArmR, armR, 0, -0.08 - armSpread);
  setPart(out, SP.upperArmL, armL, 0, 0.08 + armSpread);
  setPart(out, SP.forearmR, -0.25, 0, 0);
  setPart(out, SP.forearmL, -0.25, 0, 0);

  if (input.dying > 0) {
    applyFall(out, SP_COUNT, input.dying, 1, input.seed, SP);
    out[SP.sac * 4 + 3] = lerp(sac, 0.55, smooth(input.dying / 0.5)); // sac bursts
  }
}
