/**
 * How the zombies move: pure functions from game state (gait phase, speed,
 * attack progress …) to a Pose, for a model whose joints are where `frame`
 * says. No keyframes and no memory per body, so a crowd of hundreds poses in
 * one pass; every attack's timing comes from the simulation, so what is seen
 * is what hits.
 *
 * Conventions as in poses.ts: Euler XYZ radians; +rx on a hanging limb swings
 * it backward, −rx forward; +rx on the torso leans it forward; +ry turns
 * toward +X (the character's left). One phase unit = one full gait cycle; the
 * left heel lands at phase 0.
 */
import { SIM } from '../../config/balance';
import { type Frame, type Gait, reach, strideDrop, walkLegs } from './gait';
import { type Pose, resetPose, setPart, setRootOffset } from './rig';
import { EX, EXPLODER_PARTS, SP, SPITTER_PARTS, WALKER_PARTS, WK } from './skeletons';

const TAU = Math.PI * 2;
const RIGHT_LEG = { thigh: WK.thighR, shin: WK.shinR, foot: WK.footR };
const LEFT_LEG = { thigh: WK.thighL, shin: WK.shinL, foot: WK.footL };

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

/** Lowest with both feet down, highest over the standing leg. */
function bob(phase: number): number {
  return 0.62 + 0.38 * Math.cos(2 * TAU * phase);
}

// ── walker ──────────────────────────────────────────────────────────────────

const WALKER_GAIT: Gait = { stride: SIM.walkerStride, duty: 0.56, lift: 0.1, toeOff: 0.6, heel: 0.2 };

/** Shambling after the soldier: hunched, one leg dragging, one arm reaching for him, the head lolling. */
export function poseWalker(out: Pose, t: number, input: WalkerPoseInput, frame: Frame): void {
  resetPose(out, WK_COUNT);
  const phi = TAU * input.phase;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const m = clamp(input.moving, 0, 1);
  const flip = input.seed < 0.5 ? 1 : -1; // which arm reaches, which leg drags
  const own = (input.seed * 7.13) % 1;
  const idle = Math.sin(t * 1.3 + input.seed * 9);
  const lurch = Math.sin(phi * 2 + 1);

  const drop = strideDrop(frame, WALKER_GAIT, m) * 0.8 * bob(input.phase) + 0.02;
  const pelvisX = 0.05;
  setRootOffset(out, WK_COUNT, 0.025 * s * m, -drop, 0);
  setPart(out, WK.pelvis, pelvisX, -0.1 * c * m, 0.07 * s * m);
  walkLegs(out, RIGHT_LEG, LEFT_LEG, frame, input.phase, WALKER_GAIT, m, drop, pelvisX, 0.04, {
    right: flip > 0 ? 1 : 0.45,
    left: flip > 0 ? 0.45 : 1,
  });
  const hunch = 0.34 + 0.12 * own + 0.05 * lurch * m + 0.02 * idle;
  let torsoX = 0;

  // one arm reaches for the player, the other hangs and swings
  const reachRx = -1.42 - 0.25 * own + 0.1 * s * m + 0.04 * idle;
  const limpRx = 0.05 + 0.3 * c * m * flip + 0.05 * idle;
  let armR = flip > 0 ? reachRx : -limpRx;
  let armL = flip > 0 ? limpRx : reachRx;
  let foreR = flip > 0 ? -0.38 : -0.22;
  let foreL = flip > 0 ? -0.22 : -0.38;
  let handR = flip > 0 ? 0.35 + 0.1 * idle : -0.1;
  let handL = flip > 0 ? -0.1 : 0.35 + 0.1 * idle;

  // attack: arms rise overhead (windup), then slam down (swing)
  if (input.attack === 'windup') {
    const w = easeOut(input.attackT);
    armR = lerp(armR, -2.6, w);
    armL = lerp(armL, -2.45, w);
    foreR = lerp(foreR, -0.75, w);
    foreL = lerp(foreL, -0.75, w);
    handR = handL = lerp(0.1, 0.45, w);
    torsoX = -0.38 * w;
  } else if (input.attack === 'strike') {
    const hit = easeOut(input.attackT * 3.2); // fast slam in the first third
    const settle = smooth((input.attackT - 0.35) / 0.65);
    armR = lerp(lerp(-2.6, -0.6, hit), armR, settle);
    armL = lerp(lerp(-2.45, -0.5, hit), armL, settle);
    foreR = lerp(lerp(-0.75, -0.12, hit), foreR, settle);
    foreL = lerp(lerp(-0.75, -0.12, hit), foreL, settle);
    handR = lerp(lerp(0.45, -0.25, hit), handR, settle);
    handL = lerp(lerp(0.45, -0.25, hit), handL, settle);
    torsoX = lerp(lerp(-0.38, 0.34, hit), 0, settle);
  }
  setPart(out, WK.torso, hunch + torsoX, 0.16 * c * m, -0.08 * s * m + 0.06 * flip);
  setPart(out, WK.head, -0.24 - torsoX * 0.5 + 0.08 * lurch * m, 0.12 * flip, (0.14 + 0.2 * own) * flip + 0.06 * idle);
  setPart(out, WK.upperArmR, armR, 0, -0.12);
  setPart(out, WK.upperArmL, armL, 0, 0.12);
  setPart(out, WK.forearmR, foreR, 0, 0);
  setPart(out, WK.forearmL, foreL, 0, 0);
  setPart(out, WK.handR, handR, 0, 0);
  setPart(out, WK.handL, handL, 0, 0);

  if (input.dying > 0) applyFall(out, WK_COUNT, input.dying, -1, input.seed, WK, frame);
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
  idx: Readonly<Record<(typeof WALKER_PARTS)[number], number>>,
  frame: Frame,
  /** How high the hips lie above the ground at the end (m): half the body's depth. */
  rest = 0.14,
): void {
  const buckle = smooth(dying / 0.3);
  const fall = Math.pow(clamp((dying - 0.12) / 0.6, 0, 1), 1.7); // accelerating topple
  const land = smooth((dying - 0.72) / 0.28);
  const side = seed < 0.5 ? 1 : -1;
  const o = count * 4;
  const rx = (i: number, to: number, k: number): void => {
    out[i * 4] = lerp(out[i * 4]!, to, k);
  };
  const rz = (i: number, to: number, k: number): void => {
    out[i * 4 + 2] = lerp(out[i * 4 + 2]!, to, k);
  };
  out[o + 1] = lerp(out[o + 1]! - 0.12 * buckle, rest - frame.pelvis[1], fall);
  out[o + 2] = direction * 0.25 * fall;
  rx(idx.pelvis, direction * 1.5, fall);
  out[idx.pelvis * 4 + 2] = out[idx.pelvis * 4 + 2]! + side * 0.2 * fall;
  rx(idx.torso, direction > 0 ? 0.1 : -0.08, fall);
  rx(idx.head, direction > 0 ? -0.35 : 0.1, fall);
  rz(idx.head, side * 0.6, land);
  // arms flop outward as the body lands
  rx(idx.upperArmR, direction * 0.15, fall);
  rx(idx.upperArmL, direction * 0.05, fall);
  rz(idx.upperArmR, -1.25, land);
  rz(idx.upperArmL, 0.95, land);
  rx(idx.forearmR, -0.25, land);
  rx(idx.forearmL, -0.12, land);
  rx(idx.handR, 0.1, land);
  rx(idx.handL, 0.2, land);
  // knees give way first, legs end up loosely bent
  rx(idx.thighR, direction < 0 ? -0.32 : 0.02, Math.max(buckle * 0.6, fall));
  rx(idx.thighL, direction < 0 ? -0.06 : 0.05, Math.max(buckle * 0.5, fall));
  out[idx.shinR * 4] = lerp(lerp(out[idx.shinR * 4]!, 0.9, buckle), direction < 0 ? 0.55 : 0.12, fall);
  out[idx.shinL * 4] = lerp(lerp(out[idx.shinL * 4]!, 0.7, buckle), direction < 0 ? 0.16 : 0.25, fall);
  rx(idx.footR, 0.45, fall);
  rx(idx.footL, 0.5, fall);
  rz(idx.thighR, -0.16, land);
  rz(idx.thighL, 0.12, land);
}

// ── boss ────────────────────────────────────────────────────────────────────

/** The boss is drawn BOSS.scale times larger; its stride in the simulation grows with it. */
const BOSS_GAIT: Gait = { stride: SIM.walkerStride, duty: 0.6, lift: 0.12, toeOff: 0.5, heel: 0.26 };

/** A slow, heavy stalk: chest out, the clawed arms held wide and low, the whole body rolling over each step. */
export function poseBoss(out: Pose, t: number, input: WalkerPoseInput, frame: Frame): void {
  resetPose(out, WK_COUNT);
  const phi = TAU * input.phase;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const m = clamp(input.moving, 0, 1);
  const breathe = Math.sin(t * 1.5);
  const drop = strideDrop(frame, BOSS_GAIT, m) * 0.75 * bob(input.phase) + 0.03;
  const pelvisX = 0.08;
  setRootOffset(out, WK_COUNT, 0.03 * s * m, -drop, 0);
  setPart(out, WK.pelvis, pelvisX, -0.12 * c * m, 0.08 * s * m);
  walkLegs(out, RIGHT_LEG, LEFT_LEG, frame, input.phase, BOSS_GAIT, m, drop, pelvisX, 0.08);

  let torsoX = 0.2 + 0.03 * breathe;
  let headX = -0.2 + 0.05 * Math.sin(2 * phi) * m;
  let armR = -0.32 - 0.26 * c * m + 0.03 * breathe;
  let armL = -0.32 + 0.26 * c * m + 0.03 * breathe;
  let fore = -0.62;
  let hand = 0.1 + 0.06 * Math.sin(t * 2.3);
  let spread = 0.42;

  if (input.attack === 'windup') {
    const w = easeOut(input.attackT);
    const shake = Math.sin(t * 34) * 0.02 * smooth((input.attackT - 0.5) / 0.5);
    armR = lerp(armR, -2.7, w) + shake;
    armL = lerp(armL, -2.6, w) - shake;
    fore = lerp(fore, -0.6, w);
    hand = lerp(hand, 0.5, w);
    spread = lerp(spread, 0.3, w);
    torsoX = lerp(torsoX, -0.34, w);
    headX = lerp(headX, 0.12, w);
  } else if (input.attack === 'strike') {
    const hit = easeOut(input.attackT * 3.4);
    const settle = smooth((input.attackT - 0.4) / 0.6);
    armR = lerp(lerp(-2.7, -0.75, hit), armR, settle);
    armL = lerp(lerp(-2.6, -0.65, hit), armL, settle);
    fore = lerp(lerp(-0.6, -0.1, hit), fore, settle);
    hand = lerp(lerp(0.5, -0.35, hit), hand, settle);
    spread = lerp(lerp(0.3, 0.08, hit), spread, settle);
    torsoX = lerp(lerp(-0.34, 0.62, hit), torsoX, settle);
    headX = lerp(lerp(0.12, -0.5, hit), headX, settle);
  }
  setPart(out, WK.torso, torsoX, 0.18 * c * m, -0.08 * s * m);
  setPart(out, WK.head, headX, 0.1 * Math.sin(t * 0.8) * (1 - m), 0.05 * breathe);
  setPart(out, WK.upperArmR, armR, 0, -spread);
  setPart(out, WK.upperArmL, armL, 0, spread);
  setPart(out, WK.forearmR, fore, 0, 0.1);
  setPart(out, WK.forearmL, fore, 0, -0.1);
  setPart(out, WK.handR, hand, 0, 0);
  setPart(out, WK.handL, hand, 0, 0);

  if (input.dying > 0) applyFall(out, WK_COUNT, input.dying, -1, input.seed, WK, frame, 0.17);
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
const SPITTER_GAIT: Gait = { stride: SIM.walkerStride, duty: 0.54, lift: 0.12, toeOff: 0.6, heel: 0.12 };

/** Skittish, shoulders drawn up, the long arms bent before it; it rears its head to spit. */
export function poseSpitter(out: Pose, t: number, input: SpitterPoseInput, frame: Frame): void {
  resetPose(out, SP_COUNT);
  const phi = TAU * input.phase;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const m = clamp(input.moving, 0, 1);
  const idle = Math.sin(t * 2.1 + input.seed * 11);
  const pulse = Math.sin(t * 5 + input.seed * 4);

  const drop = strideDrop(frame, SPITTER_GAIT, m) * bob(input.phase) + 0.05;
  const pelvisX = 0.1;
  setRootOffset(out, SP_COUNT, 0.02 * s * m, -drop, 0);
  setPart(out, SP.pelvis, pelvisX, -0.09 * c * m, 0.05 * s * m);
  walkLegs(out, RIGHT_LEG, LEFT_LEG, frame, input.phase, SPITTER_GAIT, m, drop, pelvisX, 0.07);

  let torsoX = 0.26 + 0.03 * idle;
  let headX = -0.22 + 0.05 * Math.sin(2 * phi) * m;
  const headZ = 0.12 * Math.sin(t * 0.9 + input.seed * 5);
  let jaw = 0.12 + 0.06 * idle;
  let sac = 1 + 0.03 * pulse;
  let spread = 0.2;
  let armR = -0.55 - 0.24 * c * m + 0.05 * idle;
  let armL = -0.55 + 0.24 * c * m - 0.05 * idle;
  let fore = -0.95;
  let hand = 0.5 + 0.1 * idle;

  if (input.attack === 'charge') {
    const k = easeOut(input.attackT);
    const shiver = Math.sin(t * 40) * 0.03 * k;
    torsoX = lerp(torsoX, -0.18, k);
    headX = lerp(headX, -0.6, k) + shiver;
    jaw = lerp(jaw, 0.55, k);
    sac = 1 + 0.16 * k + Math.abs(shiver);
    spread = lerp(spread, 0.75, k);
    armR = lerp(armR, 0.3, k);
    armL = lerp(armL, 0.3, k);
    fore = lerp(fore, -0.7, k);
    hand = lerp(hand, -0.3, k);
  } else if (input.attack === 'spit') {
    const snap = easeOut(input.attackT * 4);
    const settle = smooth((input.attackT - 0.3) / 0.7);
    const release = smooth(input.attackT / 0.5);
    torsoX = lerp(lerp(-0.18, 0.55, snap), torsoX, settle);
    headX = lerp(lerp(-0.6, 0.2, snap), headX, settle);
    jaw = lerp(lerp(0.55, 0.7, snap), jaw, settle);
    sac = lerp(lerp(1.16, 0.93, snap), sac, settle);
    spread = lerp(0.75, spread, release);
    armR = lerp(0.3, armR, release);
    armL = lerp(0.3, armL, release);
    fore = lerp(-0.7, fore, release);
    hand = lerp(-0.3, hand, release);
  }
  setPart(out, SP.torso, torsoX, 0.13 * c * m, -0.05 * s * m);
  setPart(out, SP.head, headX, 0, headZ);
  setPart(out, SP.jaw, jaw, 0, 0);
  setPart(out, SP.sac, 0, 0, 0, sac);
  setPart(out, SP.upperArmR, armR, 0, -spread);
  setPart(out, SP.upperArmL, armL, 0, spread);
  setPart(out, SP.forearmR, fore, 0, 0);
  setPart(out, SP.forearmL, fore, 0, 0);
  setPart(out, SP.handR, hand, 0, 0);
  setPart(out, SP.handL, hand, 0, 0);

  if (input.dying > 0) {
    applyFall(out, SP_COUNT, input.dying, 1, input.seed, SP, frame, 0.15);
    out[SP.sac * 4 + 3] = lerp(sac, 0.85, smooth(input.dying / 0.5)); // the sac empties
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

/** How far the Runner's hips tip forward on all fours (rad); its back carries on from there to nearly level. */
export const RUNNER_PITCH = 1.05;
const RN_COUNT = WALKER_PARTS.length;
/** Height of the wrist over a palm planted on the ground, and of the ankle over a foot standing on its toes (m). */
const PALM = 0.07;
const TOES = 0.17;
/**
 * The gallop, per limb: phase offset in the cycle, share of the cycle the
 * paw is on the ground, and how far it sweeps back while it is (m). The
 * front pair lands together a moment apart, then the hind pair half a cycle
 * later; between them all four are off the ground.
 */
const RN_GAIT = {
  front: { r: 0, l: 0.08, duty: 0.28, sweep: 0.62, lift: 0.2, ahead: 0.1, sole: PALM },
  hind: { r: 0.5, l: 0.57, duty: 0.32, sweep: 0.72, lift: 0.2, ahead: 0.16, sole: TOES },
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
 * On all fours: hips pitched forward, back nearly level, head up looking
 * ahead, the long arms as front legs and the legs folded under it as hind
 * legs. Every paw is placed on the ground by reach (two-bone IK) along a
 * bounding gallop (RN_GAIT), the back flexing with it: palms flat, heels up.
 * Standing still it crouches on all four paws, breathing hard and twitching.
 */
export function poseRunner(out: Pose, t: number, input: RunnerPoseInput, frame: Frame): void {
  resetPose(out, RN_COUNT);
  const phi = TAU * input.phase;
  const m = clamp(input.moving, 0, 1);
  const flip = input.seed < 0.5 ? 1 : -1;
  const pant = Math.sin(t * 9 + input.seed * 7);
  const twitch = Math.sin(t * 3.1 + input.seed * 13);

  // the back flexes with the bound: arched as the hind legs reach under, stretched as the front legs reach out
  const flex = Math.sin(phi + 0.6);
  let P = RUNNER_PITCH + 0.12 * flex * m;
  let torsoX = 0.4 - 0.16 * flex * m + 0.015 * pant;
  let rootY = -0.26 + 0.05 * Math.cos(2 * phi - 1.2) * m + 0.01 * pant;
  let rootZ = 0.04;
  let headX = 0.3 + 0.08 * Math.sin(2 * phi + 0.6) * m; // added to −(P + torsoX): the head looks ahead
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
    rootY = lerp(rootY, -0.34, k);
    torsoX = lerp(torsoX, 0.26, k);
    headX = lerp(headX, 0.5, k);
    pawR = [lerp(pawR[0], F.ahead, k), lerp(pawR[1], F.sole, k)];
    pawL = [lerp(pawL[0], F.ahead, k), lerp(pawL[1], F.sole, k)];
    footR = [lerp(footR[0], H.ahead + 0.1, k), lerp(footR[1], H.sole, k)];
    footL = [lerp(footL[0], H.ahead + 0.1, k), lerp(footL[1], H.sole, k)];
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
  const pelvisY = frame.pelvis[1] + rootY;
  const hipY = pelvisY + (frame.hip[1] - frame.pelvis[1]) * Math.cos(P) - (frame.hip[2] - frame.pelvis[2]) * Math.sin(P);
  const tilt = P + torsoX;
  const shY =
    pelvisY +
    (frame.torso[1] - frame.pelvis[1]) * Math.cos(P) +
    (frame.shoulder[1] - frame.torso[1]) * Math.cos(tilt) -
    (frame.shoulder[2] - frame.torso[2]) * Math.sin(tilt);

  // hind legs: knees ahead, standing on the toes; front legs: elbows behind, palms on the ground
  const legs: [typeof RIGHT_LEG, [number, number], number][] = [
    [RIGHT_LEG, footR, 0.1],
    [LEFT_LEG, footL, -0.1],
  ];
  for (const [leg, foot, splay] of legs) {
    const [a, b] = reach(foot[0], foot[1] - hipY, frame.thigh, frame.shin, true);
    const heelUp = 0.75 + 1.6 * Math.max(0, foot[1] - H.sole);
    setPart(out, leg.thigh, a - P, 0, splay);
    setPart(out, leg.shin, b - a, 0, 0);
    setPart(out, leg.foot, heelUp - b, 0, 0);
  }
  const arms: [number, number, number, [number, number], number][] = [
    [WK.upperArmR, WK.forearmR, WK.handR, pawR, -0.9],
    [WK.upperArmL, WK.forearmL, WK.handL, pawL, -0.85],
  ];
  for (const [upper, fore, hand, paw, high] of arms) {
    const [a, b] = reach(paw[0], paw[1] - shY, frame.upperArm, frame.forearm, false);
    let u = a - tilt;
    let f = b - a;
    // The palm lies on the ground, its fingers ahead; in the air it hangs from the wrist.
    const air = clamp((paw[1] - F.sole) / 0.12, 0, 1);
    let h = lerp(-1.25 - b, 0.35, air);
    if (rake !== 0) {
      // reared up, the arms leave the ground: they reach out and rake down instead
      const k = smooth(Math.abs(rake) / 0.4);
      u = lerp(u, -tilt + high - rake * 0.6, k);
      f = lerp(f, -0.5, k);
      h = lerp(h, 0.3 - rake * 0.4, k);
    }
    setPart(out, upper, u, 0, upper === WK.upperArmR ? -0.06 : 0.06);
    setPart(out, fore, f, 0, 0);
    setPart(out, hand, h, 0, 0);
  }

  setRootOffset(out, RN_COUNT, 0, rootY, rootZ);
  setPart(out, WK.pelvis, P, 0.05 * Math.sin(phi) * m, 0.04 * Math.sin(phi) * m);
  setPart(out, WK.torso, torsoX, -0.08 * Math.sin(phi) * m, 0.03 * flip);
  setPart(out, WK.head, -tilt + headX, 0.1 * flip * (1 - m), headZ);

  if (input.dying > 0) {
    // it collapses and rolls onto its side, limbs curling
    const k = smooth(input.dying / 0.7);
    const side = input.seed < 0.5 ? 1 : -1;
    const to = (i: number, rx: number): void => {
      out[i * 4] = lerp(out[i * 4]!, rx, k);
    };
    out[RN_COUNT * 4 + 1] = lerp(rootY, 0.17 - frame.pelvis[1], k);
    out[WK.pelvis * 4 + 2] = lerp(out[WK.pelvis * 4 + 2]!, side * 1.45, k);
    out[WK.head * 4 + 2] = lerp(out[WK.head * 4 + 2]!, side * 0.4, k);
    for (const i of [WK.upperArmR, WK.upperArmL]) to(i, -tilt - 0.6);
    for (const i of [WK.forearmR, WK.forearmL]) to(i, -1.1);
    for (const i of [WK.handR, WK.handL]) to(i, 0.5);
    for (const i of [WK.thighR, WK.thighL]) to(i, -P - 1.1);
    for (const i of [WK.shinR, WK.shinL]) to(i, 1.6);
    for (const i of [WK.footR, WK.footL]) to(i, 0.4);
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
/** From the wrist to the bottom of a clenched fist (m). */
export const TANK_FIST = 0.13;
/** The slam, before scale: where the fists land (z ahead of the Tank) and how deep the body goes. */
export const TANK_SLAM_POSE = {
  /** = TANK_SLAM.forward / TANK.scale: the fists land where the simulation's blast is centred. */
  reach: 1.1 / 1.4,
  bend: 1.25,
  crouch: -0.3,
} as const;
const TK_PELVIS_X = 0.04;
/** Its stride in the simulation is the walker's × its scale. */
const TANK_GAIT: Gait = { stride: SIM.walkerStride, duty: 0.62, lift: 0.09, toeOff: 0.4, heel: 0.2 };

/**
 * Heavy and slow: a wide-legged, rolling gait, the whole body swaying over
 * each planted foot, arms hanging off the huge shoulders. Its attack is the
 * two-fisted slam: the fists go up behind its head, then come down together
 * onto the ground in front of it (TANK_SLAM_POSE.reach, placed there by
 * two-bone IK), the body folding over them and the knees giving with the
 * feet planted, before it straightens.
 */
export function poseTank(out: Pose, t: number, input: TankPoseInput, frame: Frame): void {
  resetPose(out, TK_COUNT);
  const phi = TAU * input.phase;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const m = clamp(input.moving, 0, 1);
  const breathe = Math.sin(t * 1.6 + input.seed * 5);

  // rolling gait: the weight swings side to side over each foot
  let drop = strideDrop(frame, TANK_GAIT, m) * 0.6 * bob(input.phase) + 0.02 - 0.006 * breathe;
  let torsoX = 0.26 + 0.03 * breathe + 0.04 * Math.sin(2 * phi) * m;
  let headX = -0.5;
  // arms hang wide off the shoulders and swing heavily
  let armR = -0.3 * c * m + 0.04 * breathe - 0.3;
  let armL = 0.3 * c * m + 0.04 * breathe - 0.3;
  let foreR = -0.45;
  let foreL = -0.45;
  let spreadR = -0.34;
  let spreadL = 0.34;
  let hand = 0;
  /** Share of the step the feet still take (0: both stand where they are). */
  let step = m;

  if (input.attack === 'windup') {
    // both fists rise behind the head; the body rears back, trembling as it tops out
    const k = easeOut(input.attackT);
    const shake = Math.sin(t * 38) * 0.025 * smooth((input.attackT - 0.6) / 0.4);
    armR = lerp(armR, -2.8, k) + shake;
    armL = lerp(armL, -2.8, k) - shake;
    foreR = lerp(foreR, -1.2, k);
    foreL = lerp(foreL, -1.2, k);
    spreadR = lerp(spreadR, -0.2, k);
    spreadL = lerp(spreadL, 0.2, k);
    torsoX = lerp(torsoX, -0.26, k);
    headX = lerp(headX, 0.05, k);
    drop = lerp(drop, 0, k);
    step = lerp(m, 0, k);
  } else if (input.attack === 'strike') {
    // the fists come down together in the first fifth, stay in the cracked ground, then it straightens
    const S = TANK_SLAM_POSE;
    const hit = easeOut(input.attackT * 5);
    const rise = smooth((input.attackT - 0.55) / 0.45);
    const crouch = lerp(lerp(0, -S.crouch, hit), drop, rise);
    const bend = lerp(lerp(-0.26, S.bend, hit), torsoX, rise);
    // where the shoulders are with the body folded (side plane, model space)
    const pelvisY = frame.pelvis[1] - crouch;
    const tilt = TK_PELVIS_X + bend;
    const up = frame.torso[1] - frame.pelvis[1];
    const on = frame.torso[2] - frame.pelvis[2];
    const shUp = frame.shoulder[1] - frame.torso[1];
    const shOn = frame.shoulder[2] - frame.torso[2];
    const shY =
      pelvisY + up * Math.cos(TK_PELVIS_X) - on * Math.sin(TK_PELVIS_X) + shUp * Math.cos(tilt) - shOn * Math.sin(tilt);
    const shZ =
      frame.pelvis[2] + up * Math.sin(TK_PELVIS_X) + on * Math.cos(TK_PELVIS_X) + shUp * Math.sin(tilt) + shOn * Math.cos(tilt);
    const [ua, fa] = reach(S.reach - shZ, 0.02 - shY, frame.upperArm, frame.forearm + TANK_FIST, false);
    const slamArm = ua - tilt;
    const slamFore = fa - ua;
    armR = lerp(lerp(-2.8, slamArm, hit), armR, rise);
    armL = lerp(lerp(-2.8, slamArm, hit), armL, rise);
    foreR = lerp(lerp(-1.2, slamFore, hit), foreR, rise);
    foreL = lerp(lerp(-1.2, slamFore, hit), foreL, rise);
    spreadR = lerp(lerp(-0.2, 0, hit), spreadR, rise);
    spreadL = lerp(lerp(0.2, 0, hit), spreadL, rise);
    headX = lerp(lerp(0.05, -0.75, hit), headX, rise);
    drop = crouch;
    torsoX = bend;
    step = lerp(0, m, rise);
  }
  if (input.attack !== 'none') hand = 0;

  setRootOffset(out, TK_COUNT, 0.03 * s * step, -drop, 0);
  setPart(out, WK.pelvis, TK_PELVIS_X, -0.1 * c * step, 0.08 * s * step);
  walkLegs(out, RIGHT_LEG, LEFT_LEG, frame, input.phase, TANK_GAIT, step, drop, TK_PELVIS_X, 0.1);
  setPart(out, WK.torso, torsoX, 0.13 * c * step, -0.09 * s * step);
  setPart(out, WK.head, headX + 0.04 * Math.sin(2 * phi + 1) * m, 0, 0.05 * breathe);
  setPart(out, WK.upperArmR, armR, 0, spreadR);
  setPart(out, WK.upperArmL, armL, 0, spreadL);
  setPart(out, WK.forearmR, foreR, 0, 0);
  setPart(out, WK.forearmL, foreL, 0, 0);
  setPart(out, WK.handR, hand, 0, 0);
  setPart(out, WK.handL, hand, 0, 0);

  if (input.dying > 0) applyFall(out, TK_COUNT, input.dying, -1, input.seed, WK, frame, 0.24);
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
const EXPLODER_GAIT: Gait = { stride: SIM.exploderStride, duty: 0.6, lift: 0.08, toeOff: 0.35, heel: 0.15 };

/** The heartbeat in an Exploder's belly at time `t`, 0..1: a sharp swell and a slow ease back, quickening with the fuse. */
export function exploderBeat(t: number, fuse: number, seed: number): number {
  const beat = (t * lerp(1.2, 5.5, clamp(fuse, 0, 1)) + seed) % 1;
  return Math.exp(-beat * 6);
}

/**
 * A rolling waddle: legs swung wide around the belly, the body rocking side
 * to side over each foot, thin arms held out from the sides. The belly
 * swells and shrinks like a heartbeat, faster and harder as the fuse rises.
 */
export function poseExploder(out: Pose, t: number, input: ExploderPoseInput, frame: Frame): void {
  resetPose(out, EX_COUNT);
  const phi = TAU * input.phase;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const m = clamp(input.moving, 0, 1);
  const fuse = clamp(input.fuse, 0, 1);
  const idle = Math.sin(t * 1.4 + input.seed * 8);
  const swell = exploderBeat(t, fuse, input.seed) * lerp(0.03, 0.11, fuse);

  const drop = strideDrop(frame, EXPLODER_GAIT, m) * bob(input.phase) + 0.02;
  const pelvisX = -0.03;
  setRootOffset(out, EX_COUNT, 0.045 * s * m, -drop, 0);
  setPart(out, EX.pelvis, pelvisX, -0.08 * c * m, 0.06 * s * m);
  walkLegs(out, RIGHT_LEG, LEFT_LEG, frame, input.phase, EXPLODER_GAIT, m, drop, pelvisX, 0.1);
  setPart(out, EX.torso, -0.05 + 0.02 * idle, 0.1 * c * m, -0.16 * s * m);
  setPart(out, EX.head, 0.12 + 0.05 * Math.sin(2 * phi) * m, 0.15 * Math.sin(t * 0.7 + input.seed * 3), 0.12 * idle);
  setPart(out, EX.belly, 0, 0, 0, 1 + swell);

  setPart(out, EX.upperArmR, -0.25 - 0.2 * c * m - 0.35 * fuse, 0, -0.62);
  setPart(out, EX.upperArmL, -0.25 + 0.2 * c * m - 0.35 * fuse, 0, 0.62);
  setPart(out, EX.forearmR, -0.5, 0, 0.18);
  setPart(out, EX.forearmL, -0.5, 0, -0.18);
  setPart(out, EX.handR, 0.25 + 0.1 * idle, 0, 0);
  setPart(out, EX.handL, 0.25 - 0.1 * idle, 0, 0);

  if (input.dying > 0) applyFall(out, EX_COUNT, input.dying, -1, input.seed, EX, frame, 0.3);
}

