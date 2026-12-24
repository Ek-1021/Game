/**
 * Part order shared by the models (scripts/models writes their parts in it)
 * and the pose functions (which turn them), and the soldier's joints, which
 * the guns' holds are worked out from.
 * Model space: standing on y = 0, facing +Z, the character's right on −X.
 * Left-side joints are the right-side ones mirrored in x.
 */
import type { Vec3 } from '../art/geo';

function indexOf<const T extends readonly string[]>(names: T): { readonly [K in T[number]]: number } {
  const out: Record<string, number> = {};
  names.forEach((n, i) => (out[n] = i));
  return out as { readonly [K in T[number]]: number };
}

export function mirror(v: Vec3): Vec3 {
  return [-v[0], v[1], v[2]];
}

// ── survivor ──────────────────────────────────────────────────────────────
export const SURVIVOR_PARTS = [
  'pelvis',
  'torso',
  'head',
  'upperArmR',
  'forearmR',
  'handR',
  'upperArmL',
  'forearmL',
  'handL',
  'thighR',
  'shinR',
  'thighL',
  'shinL',
  'footR',
  'footL',
] as const;
export const SV = indexOf(SURVIVOR_PARTS);

export const SURVIVOR_JOINTS = {
  pelvis: [0, 1.004, 0.012] as Vec3,
  torso: [0, 1.02, 0] as Vec3,
  neck: [0, 1.5, 0] as Vec3,
  shoulderR: [-0.2, 1.42, 0] as Vec3,
  elbowR: [-0.2, 1.14, 0] as Vec3,
  wristR: [-0.2, 0.88, 0] as Vec3,
  hipR: [-0.11, 0.959, -0.004] as Vec3,
  kneeR: [-0.11, 0.523, -0.004] as Vec3,
  ankleR: [-0.11, 0.081, -0.004] as Vec3,
};
export const SURVIVOR_UPPER_ARM = 0.28;
export const SURVIVOR_FOREARM = 0.26;

// ── zombies: walkers, Runner, Tank and boss; the Spitter adds a jaw and a sac ──
export const WALKER_PARTS = [
  'pelvis',
  'torso',
  'head',
  'upperArmR',
  'forearmR',
  'upperArmL',
  'forearmL',
  'thighR',
  'shinR',
  'thighL',
  'shinL',
  'handR',
  'handL',
  'footR',
  'footL',
] as const;
export const WK = indexOf(WALKER_PARTS);

export const SPITTER_PARTS = [...WALKER_PARTS, 'jaw', 'sac'] as const;
export const SP = indexOf(SPITTER_PARTS);

// ── exploder (X6): a swollen belly that pulses ───────────────────────────
export const EXPLODER_PARTS = [...WALKER_PARTS, 'belly'] as const;
export const EX = indexOf(EXPLODER_PARTS);
