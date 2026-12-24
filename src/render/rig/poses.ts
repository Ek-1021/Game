/**
 * How the soldier moves: a pure function from game state (gait phase, speed,
 * aim …) to a Pose, no keyframes. Smoothing of inputs (e.g. the aim blend)
 * is the caller's job. The zombies' are in zombie-poses.ts.
 *
 * Conventions: Euler XYZ radians; +rx on a hanging limb swings it backward,
 * −rx forward; +rx on the torso leans it forward; +ry turns toward +X
 * (the character's left). One phase unit = one full gait cycle (two steps).
 */
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { SIM, type WeaponId } from '../../config/balance';
import { GUN_MODELS, isLongGun } from '../art/models/guns';
import { type Gait, legReach, type Step, stepAt } from './gait';
import { inGunHand, LEFT_GRIP_TURN, supportOffset } from './gun-hold';
import { type Pose, resetPose, setPart, setRootOffset } from './rig';
import {
  SURVIVOR_FOREARM,
  SURVIVOR_JOINTS,
  SURVIVOR_PARTS,
  SURVIVOR_UPPER_ARM,
  SV,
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

const GRIP_TURN = new Quaternion(...LEFT_GRIP_TURN);
const _ql2 = new Quaternion();
/** The left hand closed round an upright grip: `hand` as the right hand's, turned from palm up to palm inward. */
function gripTurn(hand: Quaternion): Quaternion {
  return _ql2.copy(hand).multiply(GRIP_TURN);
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
  else armIK(out, SV.upperArmL, SV.forearmL, SV.handL, SHOULDER_L, wrist, POLE_L, gripTurn(_hand));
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

/** Running: each foot is on the ground a third of the cycle and swings high behind him. */
const RUN_GAIT: Gait = { stride: SIM.playerStride, duty: 0.36, lift: 0.26, toeOff: 0.85, heel: 0.16 };
/** How far the running legs lean in toward the middle line (rad). */
const RUN_GAIT_NARROW = -0.05;
/** Standing: the left foot this far ahead and the right behind (m), legs apart and toes out (rad). */
const STAND = { ahead: 0.1, apart: 0.07, toeOut: 0.12 } as const;
/** The most the chest turns from the hips (rad). */
const WAIST_TWIST = 0.6;
const LEGS = { thigh: J.hipR[1] - J.kneeR[1], shin: J.kneeR[1] - J.ankleR[1] };
const _step: Step = { z: 0, y: 0, pitch: 0 };
const _qp = new Quaternion();
const _legYaw = new Quaternion();
const _thigh = new Quaternion();
const _shin = new Quaternion();
const _foot = new Quaternion();
const _ql3 = new Quaternion();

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
  /** Where the legs run to, from the way he faces (rad). */
  const legYaw = rel * moving;
  const cycle = input.phase * dir;
  const phi = TAU * cycle;
  const s = Math.sin(phi);
  const aim = clamp(input.aim, 0, 1);
  const calm = 1 - 0.6 * aim; // aimed upper body damps the run sway
  const breath = Math.sin(t * 1.7) * (1 - moving);

  // Which way the upper body faces: the aim (halfway between two aims with
  // the dual pistols), bladed right behind a long gun.
  const weapon = input.weapon ?? 'pistol';
  const rifle = isLongGun(weapon);
  const off = rifle ? undefined : input.offhand;
  const blade = rifle ? STANCES[weapon as LongGun].blade : 0;
  const chest = off ? (input.aimAngleRel + off.aimAngleRel) / 2 : input.aimAngleRel;
  const kick = off ? Math.max(input.recoil, off.recoil) : input.recoil;

  // lower body: the hips turn between the legs and the chest, so the waist never wrings
  const chestYaw = chest - blade;
  const hipYaw = clamp(lerp(chestYaw * 0.7, legYaw * 0.55 + chestYaw * 0.45, moving), chestYaw - WAIST_TWIST, chestYaw + WAIST_TWIST);
  const drop = lerp(0.028 + 0.012 * aim - 0.004 * breath, 0.06 + 0.03 * Math.cos(2 * (phi - TAU * RUN_GAIT.duty * 0.5)), moving);
  const lean = 0.07 * k * dir;
  setRootOffset(out, SV_COUNT, 0.012 * s * moving, -drop, 0);
  _euler.set(lean, hipYaw, 0.035 * k * s, 'XYZ');
  _qp.setFromEuler(_euler);
  setPartQuat(out, SV.pelvis, _qp);
  _qp.invert();
  for (const right of [true, false]) {
    const side = right ? -1 : 1;
    stepAt(cycle + (right ? 0.5 : 0), RUN_GAIT, moving, _step);
    if (dir < 0) _step.pitch *= 0.4; // stepping back on the toes
    // Standing, the feet are a shoulder's width apart, the left one ahead; running, they land near the middle line.
    const [a, b] = legReach(LEGS, _step, drop, side * STAND.ahead * (1 - moving));
    const out3 = side * lerp(STAND.apart, RUN_GAIT_NARROW, moving);
    const yaw = legYaw + (1 - moving) * (hipYaw * 0.6 + side * STAND.toeOut);
    const thigh = right ? SV.thighR : SV.thighL;
    _legYaw.setFromAxisAngle(_x.set(0, 1, 0), yaw);
    _thigh.setFromEuler(_euler.set(a, 0, out3, 'XYZ')).premultiply(_legYaw);
    setPartQuat(out, thigh, _ql3.multiplyQuaternions(_qp, _thigh));
    setPart(out, right ? SV.shinR : SV.shinL, b - a, 0, 0);
    // the sole keeps its own tilt to the ground whatever the leg does
    _shin.setFromAxisAngle(_x.set(1, 0, 0), b - a).premultiply(_thigh).invert();
    _foot.setFromAxisAngle(_x.set(1, 0, 0), _step.pitch).premultiply(_legYaw);
    setPartQuat(out, right ? SV.footR : SV.footL, _ql3.multiplyQuaternions(_shin, _foot));
  }

  setPart(
    out,
    SV.torso,
    0.1 * k - lean + 0.02 * breath - 0.03 * kick,
    chestYaw - hipYaw + 0.06 * k * s * calm,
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
    const left = GUN_MODELS[weapon].support === 'grip' ? gripTurn(w.hand) : w.hand;
    armIK(out, SV.upperArmL, SV.forearmL, SV.handL, SHOULDER_L, w.sup, POLE_L_RIFLE, left);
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
  armIK(out, SV.upperArmL, SV.forearmL, SV.handL, SHOULDER_L, sup, POLE_L, gripTurn(_hand));
}
const _gun = new Vector3();
const _sup = new Vector3();
const _hand = new Quaternion();
const _wrists = { gun: new Vector3(), sup: new Vector3(), hand: new Quaternion() };
