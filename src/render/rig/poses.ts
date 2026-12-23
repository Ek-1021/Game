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
import type { WeaponId } from '../../config/balance';
import { GUN_MODELS, isLongGun } from '../art/models/guns';
import { inGunHand, supportOffset } from './gun-hold';
import { type Pose, resetPose, setPart, setRootOffset } from './rig';
import {
  EX,
  EXPLODER_PARTS,
  RUNNER_JOINTS,
  SP,
  SPITTER_PARTS,
  SURVIVOR_FOREARM,
  SURVIVOR_JOINTS,
  SURVIVOR_PARTS,
  SURVIVOR_UPPER_ARM,
  SV,
  TANK_JOINTS,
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
  weapon?: WeaponId;
  /**
   * The second pistol in the left hand, while the dual pistols are out (X7).
   * Each arm then aims its own pistol: the right one along `aimAngleRel`
   * with `aim` and `recoil`, the left one along these; the upper body turns
   * halfway between them.
   */
  offhand?: { aimAngleRel: number; aim: number; recoil: number };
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

// ── dual pistols (X7) ───────────────────────────────────────────────────────
// No hand supports the other: each arm points its own Glock from its own
// shoulder, straight out and a little inward when aimed, at its side and
// pitched down at the low ready. An arm swings out further than it can cross
// the chest.

/** From the right shoulder to the right wrist, aimed straight ahead (torso space). */
const DUAL_REACH_R = new Vector3(0.025, -0.08, 0.5);
const DUAL_REACH_L = new Vector3(-DUAL_REACH_R.x, DUAL_REACH_R.y, DUAL_REACH_R.z);
/** Right wrist at the low ready, from the torso pivot. */
const DUAL_LOW_R = new Vector3(-0.15, 0.05, 0.27);
const DUAL_LOW_L = new Vector3(-DUAL_LOW_R.x, DUAL_LOW_R.y, DUAL_LOW_R.z);
/** How far an aimed arm turns from the chest's heading: outward, and across the chest (rad). */
export const DUAL_ARM_OUT = 1.0;
export const DUAL_ARM_IN = 0.45;

/**
 * One arm of the dual pistols: the wrist from its shoulder along `yaw` (rad,
 * + toward the survivor's left, from the chest's heading) when aimed, at its
 * side at the low ready, kicked up and back by `recoil`; the hand level with
 * the aim or pitched down.
 */
function dualArm(
  out: Pose,
  side: 'R' | 'L',
  yaw: number,
  aim: number,
  recoil: number,
  bob: number,
): void {
  const right = side === 'R';
  const turn = right ? clamp(yaw, -DUAL_ARM_OUT, DUAL_ARM_IN) : clamp(yaw, -DUAL_ARM_IN, DUAL_ARM_OUT);
  const a = clamp(aim, 0, 1);
  const reach = _sup.copy(right ? DUAL_REACH_R : DUAL_REACH_L).applyAxisAngle(_x.set(0, 1, 0), turn);
  const aimed = reach.add(right ? SHOULDER_R : SHOULDER_L);
  const wrist = _gun.lerpVectors(right ? DUAL_LOW_R : DUAL_LOW_L, aimed, a);
  wrist.y += bob + 0.022 * recoil;
  // Back along the arm's own heading.
  wrist.x -= Math.sin(turn * a) * 0.045 * recoil;
  wrist.z -= Math.cos(turn * a) * 0.045 * recoil;
  handTurn(_hand, turn * a, lerp(0.6, 0, a) - 0.45 * recoil);
  if (right) armIK(out, SV.upperArmR, SV.forearmR, SV.handR, SHOULDER_R, wrist, POLE_R, _hand);
  else armIK(out, SV.upperArmL, SV.forearmL, SV.handL, SHOULDER_L, wrist, POLE_L, _hand);
}

// ── long-gun stance (every gun but the pistol) ─────────────────────────────
// The torso turns right (blade) so the left shoulder leads and the left hand
// reaches the handguard, pump or front grip; the gun stays on the aim line
// because the hands turn back by the same angle. The gun's `butt` sits in its
// pocket: the right shoulder for a shouldered gun, on top of it for the
// rocket launcher, at the right side of the chest for the minigun and the
// flamethrower's wand (beta 1.2).

const POLE_L_RIFLE = new Vector3(0.6, -0.9, -0.1);

/** Every gun held as a long gun. */
export type LongGun = Exclude<WeaponId, 'pistol'>;

/** How far the torso turns, where a long gun's butt sits against the soldier, aimed and at the low ready, and how far its muzzle dips there. */
export interface LongGunStance {
  /** Torso turn to the right (rad): the longer the reach to the handguard or pump, the more the left shoulder leads. */
  blade: number;
  /** Right shoulder pocket (torso space, on the jacket front), aimed and at the low ready. */
  pocketAim: Vector3;
  pocketLow: Vector3;
  lowPitch: number;
}

/**
 * The stances of the guns of beta 1.2, searched as the rifle's and the
 * shotgun's were (tests/render/new-guns.test.ts holds them to it).
 */
const NEW_STANCES: Readonly<Record<'sniper' | 'minigun' | 'rocket' | 'flamethrower', LongGunStance>> = {
  // Shouldered as the rifle; the butt sits lower because the stock drops below the bore.
  sniper: { blade: 0.94, pocketAim: new Vector3(-0.1, 0.257, 0.11), pocketLow: new Vector3(-0.1, 0.3, 0.11), lowPitch: 0.6 },
  // The back of the housing at the right side of the chest; at the low ready it drops and dips.
  minigun: { blade: 0.76, pocketAim: new Vector3(-0.15, 0.325, 0.14), pocketLow: new Vector3(-0.15, 0.28, 0.14), lowPitch: 0.6 },
  // The tube on top of the right shoulder, at its front; it stays there at the low ready, the muzzle dipped.
  rocket: { blade: 0.4, pocketAim: new Vector3(-0.15, 0.5, 0.08), pocketLow: new Vector3(-0.15, 0.5, 0.08), lowPitch: 0.3 },
  // The wand held out in front of the right side, its valve body a hand's width from the chest.
  flamethrower: { blade: 0.98, pocketAim: new Vector3(-0.15, 0.345, 0.21), pocketLow: new Vector3(-0.15, 0.3, 0.21), lowPitch: 0.45 },
};

/**
 * Each long gun's stance. The butt stays in the shoulder and the muzzle dips
 * at the low ready, so the left arm (0.54 m) still reaches the handguard or
 * pump: each searched numerically for the deepest dip that keeps both hands
 * on the gun at every aim in between (tests/render/rifle.test.ts and
 * tests/render/shotgun.test.ts hold them to it).
 */
export const STANCES: Readonly<Record<LongGun, LongGunStance>> = {
  rifle: { blade: 0.52, pocketAim: new Vector3(-0.1, 0.315, 0.11), pocketLow: new Vector3(-0.1, 0.345, 0.11), lowPitch: 0.6 },
  // The pump sits 0.66 m in front of the butt (the handguard 0.5 m): the torso
  // turns farther so the left shoulder leads enough to reach it.
  shotgun: { blade: 0.96, pocketAim: new Vector3(-0.12, 0.29, 0.11), pocketLow: new Vector3(-0.12, 0.36, 0.11), lowPitch: 0.6 },
  ...NEW_STANCES,
};

/** A long gun's hand positions: the right wrist aimed and at the low ready, and the left wrist's offset from it. */
interface LongGunHold {
  gunAim: Vector3;
  gunLow: Vector3;
  lowPitch: number;
  support: Vector3;
}

function wristForPocket(butt: Vector3, pocket: Vector3, blade: number, pitch: number): Vector3 {
  const q = handTurn(new Quaternion(), blade, pitch);
  return pocket.clone().sub(butt.clone().applyQuaternion(q));
}

function longGunHold(gun: LongGun, st: LongGunStance = STANCES[gun]): LongGunHold {
  const m = GUN_MODELS[gun];
  const butt = new Vector3(...inGunHand(m.butt!));
  return {
    gunAim: wristForPocket(butt, st.pocketAim, st.blade, 0),
    gunLow: wristForPocket(butt, st.pocketLow, st.blade, st.lowPitch),
    lowPitch: st.lowPitch,
    support: new Vector3(...supportOffset(gun)!),
  };
}

const LONG_GUN_HOLDS = Object.fromEntries(
  (Object.keys(STANCES) as LongGun[]).map((g) => [g, longGunHold(g)]),
) as Readonly<Record<LongGun, LongGunHold>>;

/**
 * Where both wrists go for a long gun (torso space, relative to the torso
 * pivot), and the hands' turn: the right wrist on the grip with the butt in
 * its pocket, the left one on the handguard, pump or front grip. `stance`
 * defaults to the gun's own; given, it tries another (tests search with it).
 */
export function longGunWrists(
  gun: LongGun,
  aim: number,
  recoil: number,
  bob: number,
  stance?: LongGunStance,
  out = { gun: new Vector3(), sup: new Vector3(), hand: new Quaternion() },
): { gun: Vector3; sup: Vector3; hand: Quaternion } {
  const st = stance ?? STANCES[gun];
  const hold = stance ? longGunHold(gun, stance) : LONG_GUN_HOLDS[gun];
  out.gun.lerpVectors(hold.gunLow, hold.gunAim, aim);
  out.gun.y += bob + 0.012 * recoil;
  out.gun.z -= 0.03 * recoil;
  handTurn(out.hand, st.blade, lerp(hold.lowPitch, 0, aim) - 0.12 * recoil);
  out.sup.copy(hold.support).applyQuaternion(out.hand).add(out.gun);
  return out;
}

/** The survivor's shoulders, torso space (from the torso pivot), and his arm's reach (m). */
export const SURVIVOR_SHOULDERS = { right: SHOULDER_R, left: SHOULDER_L, reach: SURVIVOR_UPPER_ARM + SURVIVOR_FOREARM };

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

  // upper body faces the aim (halfway between two aims with the dual
  // pistols); counter the hip turn. A long gun blades it right.
  const weapon = input.weapon ?? 'pistol';
  const rifle = isLongGun(weapon);
  const off = rifle ? undefined : input.offhand;
  const blade = rifle ? STANCES[weapon as LongGun].blade : 0;
  const chest = off ? (input.aimAngleRel + off.aimAngleRel) / 2 : input.aimAngleRel;
  const kick = off ? Math.max(input.recoil, off.recoil) : input.recoil;
  setPart(
    out,
    SV.torso,
    0.1 * k + 0.02 * breath - 0.03 * kick,
    -hipYaw + chest - blade + 0.06 * k * s * calm,
    -0.03 * k * s * calm,
  );
  setPart(out, SV.head, -0.1 * k - 0.04 * aim + 0.015 * breath, 0.05 * Math.sin(t * 0.4) * (1 - aim) + 0.85 * blade, 0);

  // arms: both hands on the gun, aimed or low ready
  const bob = 0.012 * k * Math.sin(2 * phi) * calm;
  const r = input.recoil;
  if (off) {
    dualArm(out, 'R', input.aimAngleRel - chest, aim, r, bob);
    dualArm(out, 'L', off.aimAngleRel - chest, off.aim, off.recoil, bob);
    return;
  }
  if (rifle) {
    // Right hand on the grip; the left hand follows the handguard, pump or front grip wherever it points.
    const w = longGunWrists(weapon as LongGun, aim, r, bob, undefined, _wrists);
    armIK(out, SV.upperArmR, SV.forearmR, SV.handR, SHOULDER_R, w.gun, POLE_R, w.hand);
    armIK(out, SV.upperArmL, SV.forearmL, SV.handL, SHOULDER_L, w.sup, POLE_L_RIFLE, w.hand);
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
const _wrists = { gun: new Vector3(), sup: new Vector3(), hand: new Quaternion() };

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

// ── runner (X4) ─────────────────────────────────────────────────────────────

export interface RunnerPoseInput {
  /** Gallop cycles (bounds) travelled. */
  phase: number;
  /** 0 crouched still … 1 at full gallop (smoothed speed factor). */
  moving: number;
  /** 'windup': it gathers itself; 'strike': it springs and rakes with both claws, then lands on all fours. */
  attack: 'none' | 'windup' | 'strike';
  attackT: number;
  /** Death progress 0..1 (it rolls onto its side). */
  dying: number;
  seed: number;
}

/** How far the Runner's body tips forward over its hips on all fours (rad). */
export const RUNNER_PITCH = 1.05;
const RN_COUNT = WALKER_PARTS.length;
const RJ = RUNNER_JOINTS;
/** Bone lengths (m, model space): hip to knee, knee to sole; shoulder to elbow, elbow to knuckles. */
const RN_THIGH = RJ.hipR[1] - RJ.kneeR[1];
const RN_SHIN = RJ.kneeR[1] - 0.02;
const RN_UPPER = RJ.shoulderR[1] - RJ.elbowR[1];
const RN_FORE = RJ.elbowR[1] - 0.56;
/**
 * The gallop, per limb: phase offset in the cycle, share of the cycle the
 * paw is on the ground, and how far it sweeps back while it is (m). The
 * front pair lands together a moment apart, then the hind pair half a cycle
 * later; between them all four are off the ground.
 */
const RN_GAIT = {
  front: { r: 0, l: 0.08, duty: 0.28, sweep: 0.55, lift: 0.18, ahead: 0.06, sole: 0 },
  /** The hind feet are rigid with the shin: aiming a little above the ground keeps the toes out of it. */
  hind: { r: 0.5, l: 0.57, duty: 0.32, sweep: 0.7, lift: 0.2, ahead: 0.1, sole: 0.06 },
} as const;

/**
 * Where a paw is relative to its hip or shoulder, along the body (z, +ahead)
 * and its height above the ground: on the ground it slides back at a steady
 * pace, off it it arcs forward to land again.
 */
function pawPath(
  u: number,
  g: { duty: number; sweep: number; lift: number; ahead: number; sole: number },
  m: number,
): [number, number] {
  const f = u - Math.floor(u);
  if (f < g.duty) return [g.ahead + g.sweep * (0.5 - f / g.duty) * m, g.sole];
  const v = (f - g.duty) / (1 - g.duty);
  return [g.ahead + g.sweep * (v - 0.5) * m, g.sole + g.lift * Math.sin(Math.PI * v) * m];
}

/**
 * Two-bone reach in the body's side plane: world angles (from straight
 * down, + swinging back) of the upper and lower bone that put the end at
 * (dz, dy) from the joint. `bendForward` puts the middle joint ahead (a
 * knee); otherwise behind (the Runner's elbows). Out of reach: straight.
 */
function reach(dz: number, dy: number, l1: number, l2: number, bendForward: boolean): [number, number] {
  const d = clamp(Math.hypot(dz, dy), 1e-4, l1 + l2 - 1e-4);
  const phi = Math.atan2(-dz, -dy);
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const b = Math.acos(clamp((l2 * l2 + d * d - l1 * l1) / (2 * l2 * d), -1, 1));
  return bendForward ? [phi - a, phi + b] : [phi + a, phi - b];
}

/**
 * On all fours: hips pitched forward, back nearly level, head up looking
 * ahead, the long arms as front legs and the legs folded under it as hind
 * legs. Every paw is placed on the ground by reach (two-bone IK) along a
 * bounding gallop (RN_GAIT), the back flexing with it. Standing still it
 * crouches on all four paws, breathing hard and twitching.
 */
export function poseRunner(out: Pose, t: number, input: RunnerPoseInput): void {
  resetPose(out, RN_COUNT);
  const phi = TAU * input.phase;
  const m = clamp(input.moving, 0, 1);
  const flip = input.seed < 0.5 ? 1 : -1;
  const pant = Math.sin(t * 9 + input.seed * 7);
  const twitch = Math.sin(t * 3.1 + input.seed * 13);

  // the back flexes with the bound: arched as the hind legs reach under, stretched as the front legs reach out
  const flex = Math.sin(phi + 0.6);
  let P = RUNNER_PITCH + 0.1 * flex * m;
  let torsoX = 0.45 - 0.12 * flex * m + 0.015 * pant;
  let rootY = -0.26 + 0.04 * Math.cos(2 * phi - 1.2) * m + 0.01 * pant;
  let rootZ = 0.04;
  let headX = 0.3 + 0.06 * Math.sin(2 * phi + 0.6) * m; // added to −(P + torsoX): the head looks ahead
  const headZ = 0.12 * twitch * (1 - m) + 0.06 * flip;

  // the gallop's paw targets (relative to hip/shoulder along the body, height above the ground)
  const F = RN_GAIT.front;
  const H = RN_GAIT.hind;
  let pawR = pawPath(input.phase + F.r, F, m);
  let pawL = pawPath(input.phase + F.l, F, m);
  let footR = pawPath(input.phase + H.r, H, m);
  let footL = pawPath(input.phase + H.l, H, m);
  /** Extra lift for the whole body (the spring) and the claws' rake (rad, + forward). */
  let spring = 0;
  let rake = 0;

  if (input.attack === 'windup') {
    // it gathers: haunches down, head low, all four paws planted under it
    const k = easeOut(input.attackT);
    rootY = lerp(rootY, -0.32, k);
    torsoX = lerp(torsoX, 0.28, k);
    headX = lerp(headX, 0.5, k);
    pawR = [lerp(pawR[0], F.ahead, k), lerp(pawR[1], 0, k)];
    pawL = [lerp(pawL[0], F.ahead, k), lerp(pawL[1], 0, k)];
    footR = [lerp(footR[0], H.ahead + 0.12, k), lerp(footR[1], H.sole, k)];
    footL = [lerp(footL[0], H.ahead + 0.12, k), lerp(footL[1], H.sole, k)];
  } else if (input.attack === 'strike') {
    // the spring: the body rears up off its hind legs, both claws rake forward and down, then it lands
    const land = smooth((input.attackT - 0.4) / 0.6);
    const rise = Math.sin(Math.min(1, input.attackT * 2.2) * Math.PI) * (1 - land);
    spring = 0.28 * rise;
    rootZ = lerp(0.04 + 0.22 * rise, rootZ, land);
    P = lerp(P - 0.55 * rise, P, land);
    rake = lerp(lerp(1.4, -0.5, easeOut(input.attackT * 3)), 0, land);
    headX = lerp(0.6, headX, land);
  }
  rootY += spring;

  // body points in the side plane (model space, before the root's turn and scale)
  const pelvisY = RJ.pelvis[1] + rootY;
  const cosP = Math.cos(P);
  const hipDy = RJ.hipR[1] - RJ.pelvis[1];
  const hipY = pelvisY + hipDy * cosP;
  const torsoDy = RJ.torso[1] - RJ.pelvis[1];
  const tilt = P + torsoX;
  const shY = pelvisY + torsoDy * cosP + (RJ.shoulderR[1] - RJ.torso[1]) * Math.cos(tilt);

  // hind legs: knees ahead; world angles less the pelvis's pitch give the thigh's own
  const leg = (foot: [number, number]): [number, number] => {
    const [a, b] = reach(foot[0], foot[1] - hipY, RN_THIGH, RN_SHIN, true);
    return [a - P, b - a];
  };
  // front legs: elbows behind; world angles less the torso's tilt give the upper arm's own
  const arm = (paw: [number, number]): [number, number] => {
    const [a, b] = reach(paw[0], paw[1] - shY, RN_UPPER, RN_FORE, false);
    return [a - tilt, b - a];
  };
  const [thighR, shinR] = leg(footR);
  const [thighL, shinL] = leg(footL);
  let [armR, foreR] = arm(pawR);
  let [armL, foreL] = arm(pawL);
  if (rake !== 0) {
    // reared up, the arms leave the ground: they reach out and rake down instead
    const k = smooth(Math.abs(rake) / 0.4);
    armR = lerp(armR, -tilt - 0.9 - rake * 0.6, k);
    armL = lerp(armL, -tilt - 0.85 - rake * 0.55, k);
    foreR = lerp(foreR, -0.5, k);
    foreL = lerp(foreL, -0.55, k);
  }

  setRootOffset(out, RN_COUNT, 0, rootY, rootZ);
  setPart(out, WK.pelvis, P, 0.05 * Math.sin(phi) * m, 0.04 * Math.sin(phi) * m);
  setPart(out, WK.torso, torsoX, -0.08 * Math.sin(phi) * m, 0.03 * flip);
  setPart(out, WK.head, -tilt + headX, 0.1 * flip * (1 - m), headZ);
  setPart(out, WK.upperArmR, armR, 0, -0.06);
  setPart(out, WK.upperArmL, armL, 0, 0.06);
  setPart(out, WK.forearmR, foreR, 0, 0);
  setPart(out, WK.forearmL, foreL, 0, 0);
  setPart(out, WK.thighR, thighR, 0, 0.1);
  setPart(out, WK.thighL, thighL, 0, -0.1);
  setPart(out, WK.shinR, shinR, 0, 0);
  setPart(out, WK.shinL, shinL, 0, 0);

  if (input.dying > 0) {
    // it collapses and rolls onto its side, limbs curling
    const k = smooth(input.dying / 0.7);
    const side = input.seed < 0.5 ? 1 : -1;
    out[RN_COUNT * 4 + 1] = lerp(rootY, -0.58, k);
    out[WK.pelvis * 4 + 2] = lerp(out[WK.pelvis * 4 + 2]!, side * 1.45, k);
    out[WK.head * 4 + 2] = lerp(out[WK.head * 4 + 2]!, side * 0.5, k);
    for (const i of [WK.upperArmR, WK.upperArmL]) out[i * 4] = lerp(out[i * 4]!, -tilt - 0.6, k);
    for (const i of [WK.forearmR, WK.forearmL]) out[i * 4] = lerp(out[i * 4]!, -1.1, k);
    for (const i of [WK.thighR, WK.thighL]) out[i * 4] = lerp(out[i * 4]!, -P - 1.1, k);
    for (const i of [WK.shinR, WK.shinL]) out[i * 4] = lerp(out[i * 4]!, 1.6, k);
  }
}

// ── tank (X5) ───────────────────────────────────────────────────────────────

export interface TankPoseInput {
  phase: number;
  moving: number;
  /** 'windup': both fists rise overhead; 'strike': they beat the ground in front, then it hauls itself up. */
  attack: 'none' | 'windup' | 'strike';
  attackT: number;
  dying: number;
  seed: number;
}

const TK_COUNT = WALKER_PARTS.length;
const TJ = TANK_JOINTS;
/** Bone lengths (m, model space): shoulder to elbow, elbow to the bottom of the fist; hip to knee, knee to sole. */
const TK_UPPER = TJ.shoulderR[1] - TJ.elbowR[1];
const TK_FORE = TJ.elbowR[1] - 0.42;
const TK_THIGH = TJ.hipR[1] - TJ.kneeR[1];
const TK_SHIN = TJ.kneeR[1];
/** The slam, before scale: where the fists land (z ahead of the Tank) and how deep the body goes. */
export const TANK_SLAM_POSE = {
  /** = TANK_SLAM.forward / TANK.scale: the fists land where the simulation's blast is centred. */
  reach: 1.1 / 1.4,
  bend: 1.12,
  crouch: -0.22,
} as const;
const TK_PELVIS_X = 0.04;

/**
 * Heavy and slow: a wide-legged, rolling gait, the whole body swaying over
 * each planted foot, arms hanging off the huge shoulders. Its attack is the
 * two-fisted slam: the fists go up behind its head, then come down together
 * onto the ground in front of it (TANK_SLAM_POSE.reach, placed there by
 * two-bone IK), the body folding over them and the knees giving with the
 * feet planted, before it straightens.
 */
export function poseTank(out: Pose, t: number, input: TankPoseInput): void {
  resetPose(out, TK_COUNT);
  const phi = TAU * input.phase;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const m = clamp(input.moving, 0, 1);
  const breathe = Math.sin(t * 1.6 + input.seed * 5);

  // rolling gait: the weight swings side to side over each foot
  let rootY = -0.025 * m * c * c + 0.006 * breathe;
  let torsoX = 0.32 + 0.03 * breathe + 0.04 * Math.sin(2 * phi) * m;
  let headX = -0.3;
  let thighR = -0.42 * s * m;
  let thighL = 0.42 * s * m;
  let shinR = 0.1 + 0.6 * pos2(c) * m;
  let shinL = 0.1 + 0.6 * pos2(-c) * m;

  // arms hang wide off the shoulders and swing heavily
  let armR = 0.3 * Math.sin(phi + Math.PI) * m + 0.04 * breathe - 0.15;
  let armL = 0.3 * s * m + 0.04 * breathe - 0.15;
  let foreR = -0.25;
  let foreL = -0.25;
  let spreadR = -0.28;
  let spreadL = 0.28;

  if (input.attack === 'windup') {
    // both fists rise behind the head; the body rears back, trembling as it tops out
    const k = easeOut(input.attackT);
    const shake = Math.sin(t * 38) * 0.025 * smooth((input.attackT - 0.6) / 0.4);
    armR = lerp(armR, -2.85, k) + shake;
    armL = lerp(armL, -2.85, k) - shake;
    foreR = lerp(foreR, -1.25, k);
    foreL = lerp(foreL, -1.25, k);
    spreadR = lerp(spreadR, -0.12, k);
    spreadL = lerp(spreadL, 0.12, k);
    torsoX = lerp(torsoX, -0.22, k);
    headX = lerp(headX, -0.05, k);
    rootY = lerp(rootY, 0.02, k);
  } else if (input.attack === 'strike') {
    // the fists come down together in the first fifth, stay in the cracked ground, then it straightens
    const S = TANK_SLAM_POSE;
    const hit = easeOut(input.attackT * 5);
    const rise = smooth((input.attackT - 0.55) / 0.45);
    const crouch = lerp(lerp(0.02, S.crouch, hit), rootY, rise);
    const bend = lerp(lerp(-0.22, S.bend, hit), torsoX, rise);
    // where the shoulders are with the body folded (side plane, model space)
    const pelvisY = TJ.pelvis[1] + crouch;
    const tilt = TK_PELVIS_X + bend;
    const shY = pelvisY + (TJ.torso[1] - TJ.pelvis[1]) * Math.cos(TK_PELVIS_X) + (TJ.shoulderR[1] - TJ.torso[1]) * Math.cos(tilt);
    const shZ = (TJ.torso[1] - TJ.pelvis[1]) * Math.sin(TK_PELVIS_X) + (TJ.shoulderR[1] - TJ.torso[1]) * Math.sin(tilt);
    const [ua, fa] = reach(S.reach - shZ, 0.02 - shY, TK_UPPER, TK_FORE, false);
    const slamArm = ua - tilt;
    const slamFore = fa - ua;
    armR = lerp(lerp(-2.85, slamArm, hit), armR, rise);
    armL = lerp(lerp(-2.85, slamArm, hit), armL, rise);
    foreR = lerp(lerp(-1.25, slamFore, hit), foreR, rise);
    foreL = lerp(lerp(-1.25, slamFore, hit), foreL, rise);
    spreadR = lerp(lerp(-0.12, -0.04, hit), spreadR, rise);
    spreadL = lerp(lerp(0.12, 0.04, hit), spreadL, rise);
    headX = lerp(lerp(-0.05, -0.85, hit), headX, rise);
    // the knees give with the feet planted where they stand
    const hipY = pelvisY + (TJ.hipR[1] - TJ.pelvis[1]) * Math.cos(TK_PELVIS_X);
    const [ta, sa] = reach(0.02, 0.06 - hipY, TK_THIGH, TK_SHIN, true);
    const g = smooth(Math.max(0, -crouch) / 0.05);
    thighR = lerp(thighR, ta - TK_PELVIS_X, g);
    thighL = lerp(thighL, ta - TK_PELVIS_X, g);
    shinR = lerp(shinR, sa - ta, g);
    shinL = lerp(shinL, sa - ta, g);
    rootY = crouch;
    torsoX = bend;
  }

  setRootOffset(out, TK_COUNT, 0, rootY, 0);
  setPart(out, WK.pelvis, TK_PELVIS_X, 0.1 * s * m, 0.1 * s * m);
  setPart(out, WK.torso, torsoX, -0.12 * s * m, -0.08 * s * m);
  setPart(out, WK.head, headX + 0.04 * Math.sin(2 * phi + 1) * m, 0, 0.05 * breathe);
  setPart(out, WK.upperArmR, armR, 0, spreadR);
  setPart(out, WK.upperArmL, armL, 0, spreadL);
  setPart(out, WK.forearmR, foreR, 0, 0);
  setPart(out, WK.forearmL, foreL, 0, 0);
  setPart(out, WK.thighR, thighR, 0, 0.08);
  setPart(out, WK.thighL, thighL, 0, -0.08);
  setPart(out, WK.shinR, shinR, 0, 0);
  setPart(out, WK.shinL, shinL, 0, 0);

  if (input.dying > 0) applyFall(out, TK_COUNT, input.dying, -1, input.seed, WK);
}

// ── exploder (X6) ───────────────────────────────────────────────────────────

export interface ExploderPoseInput {
  phase: number;
  moving: number;
  /** 0 far from the survivor … 1 about to burst: the belly pulses faster and harder. */
  fuse: number;
  dying: number;
  seed: number;
}

const EX_COUNT = EXPLODER_PARTS.length;

/**
 * A rolling waddle: legs swung wide around the belly, the body rocking side
 * to side over each foot, thin arms held out from the sides. The belly
 * swells and shrinks like a heartbeat, faster and harder as the fuse rises.
 */
export function poseExploder(out: Pose, t: number, input: ExploderPoseInput): void {
  resetPose(out, EX_COUNT);
  const phi = TAU * input.phase;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const m = clamp(input.moving, 0, 1);
  const fuse = clamp(input.fuse, 0, 1);
  const idle = Math.sin(t * 1.4 + input.seed * 8);

  // heartbeat: a sharp swell and a slow ease back, quickening with the fuse
  const rate = lerp(1.2, 5.5, fuse);
  const beat = (t * rate + input.seed) % 1;
  const swell = Math.exp(-beat * 6) * lerp(0.05, 0.13, fuse);

  setRootOffset(out, EX_COUNT, 0, -0.025 * m * c * c, 0);
  setPart(out, EX.pelvis, 0.02, 0.06 * s * m, 0.14 * s * m);
  setPart(out, EX.torso, -0.06 + 0.02 * idle, -0.05 * s * m, -0.1 * s * m);
  setPart(out, EX.head, 0.1 + 0.05 * Math.sin(2 * phi) * m, 0.15 * Math.sin(t * 0.7 + input.seed * 3), 0.12 * idle);
  setPart(out, EX.belly, 0, 0, 0, 1 + swell);

  // legs splayed around the belly (−rz swings the right leg out to its side), feet brought back under
  setPart(out, EX.thighR, -0.35 * s * m, 0, -0.14);
  setPart(out, EX.thighL, 0.35 * s * m, 0, 0.14);
  setPart(out, EX.shinR, 0.1 + 0.5 * pos2(c) * m, 0, 0.11);
  setPart(out, EX.shinL, 0.1 + 0.5 * pos2(-c) * m, 0, -0.11);

  setPart(out, EX.upperArmR, -0.2 + 0.22 * Math.sin(phi + Math.PI) * m, 0, -0.5);
  setPart(out, EX.upperArmL, -0.2 + 0.22 * s * m, 0, 0.5);
  setPart(out, EX.forearmR, -0.45, 0, 0.15);
  setPart(out, EX.forearmL, -0.45, 0, -0.15);

  if (input.dying > 0) applyFall(out, EX_COUNT, input.dying, -1, input.seed, EX);
}
