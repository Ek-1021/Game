/**
 * Part order and joint positions shared by the model builders (which hang
 * geometry on these joints) and the pose functions (which rotate them).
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
] as const;
export const SV = indexOf(SURVIVOR_PARTS);

export const SURVIVOR_JOINTS = {
  pelvis: [0, 0.95, 0] as Vec3,
  torso: [0, 1.02, 0] as Vec3,
  neck: [0, 1.5, 0] as Vec3,
  shoulderR: [-0.2, 1.42, 0] as Vec3,
  elbowR: [-0.205, 1.14, 0] as Vec3,
  wristR: [-0.205, 0.88, 0] as Vec3,
  hipR: [-0.095, 0.92, 0] as Vec3,
  kneeR: [-0.1, 0.5, 0.01] as Vec3,
  ankleR: [-0.1, 0.1, 0] as Vec3,
};
export const SURVIVOR_UPPER_ARM = 0.28;
export const SURVIVOR_FOREARM = 0.26;

// ── zombies (walker; spitter adds jaw + sac) ─────────────────────────────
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
] as const;
export const WK = indexOf(WALKER_PARTS);

export const WALKER_JOINTS = {
  pelvis: [0, 0.93, 0] as Vec3,
  torso: [0, 0.99, 0] as Vec3,
  neck: [0, 1.46, 0.01] as Vec3,
  shoulderR: [-0.205, 1.4, 0] as Vec3,
  elbowR: [-0.215, 1.1, 0] as Vec3,
  hipR: [-0.095, 0.9, 0] as Vec3,
  kneeR: [-0.1, 0.49, 0.01] as Vec3,
};

export const SPITTER_PARTS = [...WALKER_PARTS, 'jaw', 'sac'] as const;
export const SP = indexOf(SPITTER_PARTS);

export const SPITTER_JOINTS = {
  pelvis: [0, 0.97, 0] as Vec3,
  torso: [0, 1.03, 0] as Vec3,
  neck: [0, 1.47, 0.03] as Vec3,
  shoulderR: [-0.18, 1.42, 0] as Vec3,
  elbowR: [-0.19, 1.1, 0] as Vec3,
  hipR: [-0.085, 0.94, 0] as Vec3,
  kneeR: [-0.09, 0.51, 0.01] as Vec3,
  /** Hinge of the hanging lower jaw. */
  jaw: [0, 1.64, 0.05] as Vec3,
  /** Centre of the throat sac (it inflates about this point). */
  sac: [0, 1.43, 0.11] as Vec3,
};
