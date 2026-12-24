/**
 * A character's skeleton: a list of parts (pelvis, torso, head, upper arm …),
 * each hung from its parent at a pivot; its skin follows them (skin/).
 * A pose is a flat Float32Array so hundreds of zombies can be posed per
 * frame with no allocation.
 *
 * Pose layout: per part [rx, ry, rz, scale] (Euler XYZ, radians), then the
 * root offset [x, y, z] in root space (bob, crouch, falling to the ground).
 */
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Vec3 } from '../art/geo';

export interface PartDef {
  name: string;
  /** Index of the parent part; -1 for the root. Parents come first. */
  parent: number;
  /** Pivot relative to the parent's pivot (the root's is in model space). */
  pivot: Vec3;
}

export interface RigDef {
  parts: PartDef[];
}

export type Pose = Float32Array;
export const POSE_STRIDE = 4;

export function createPose(rig: RigDef): Pose {
  const pose = new Float32Array(rig.parts.length * POSE_STRIDE + 3);
  resetPose(pose, rig.parts.length);
  return pose;
}

export function resetPose(pose: Pose, partCount: number): void {
  pose.fill(0);
  for (let i = 0; i < partCount; i++) pose[i * POSE_STRIDE + 3] = 1;
}

export function setPart(pose: Pose, i: number, rx: number, ry: number, rz: number, scale = 1): void {
  const o = i * POSE_STRIDE;
  pose[o] = rx;
  pose[o + 1] = ry;
  pose[o + 2] = rz;
  pose[o + 3] = scale;
}

export function setRootOffset(pose: Pose, partCount: number, x: number, y: number, z: number): void {
  const o = partCount * POSE_STRIDE;
  pose[o] = x;
  pose[o + 1] = y;
  pose[o + 2] = z;
}

export function partIndex(rig: RigDef, name: string): number {
  const i = rig.parts.findIndex((p) => p.name === name);
  if (i < 0) throw new Error(`rig has no part "${name}"`);
  return i;
}

const _euler = new Euler();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _local = new Matrix4();
const _offset = new Matrix4();

/** World matrices for every part: out[i] = root · offset · … · parent · local(i). */
export function composeRig(rig: RigDef, root: Matrix4, pose: Pose, out: Matrix4[]): void {
  const parts = rig.parts;
  const o = parts.length * POSE_STRIDE;
  _offset.makeTranslation(pose[o]!, pose[o + 1]!, pose[o + 2]!);
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    const k = i * POSE_STRIDE;
    _euler.set(pose[k]!, pose[k + 1]!, pose[k + 2]!, 'XYZ');
    _quat.setFromEuler(_euler);
    _pos.set(part.pivot[0], part.pivot[1], part.pivot[2]);
    const s = pose[k + 3]!;
    _scale.set(s, s, s);
    _local.compose(_pos, _quat, _scale);
    const target = out[i]!;
    if (part.parent < 0) target.multiplyMatrices(root, _offset).multiply(_local);
    else target.multiplyMatrices(out[part.parent]!, _local);
  }
}
