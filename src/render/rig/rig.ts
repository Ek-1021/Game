/**
 * Rigid-part rig: a character is a list of parts (pelvis, torso, head,
 * upper arm …), each a separate geometry hung from its parent at a pivot.
 * A pose is a flat Float32Array so hundreds of zombies can be posed per
 * frame with no allocation, and every part can be drawn as one instanced
 * mesh across the whole crowd.
 *
 * Pose layout: per part [rx, ry, rz, scale] (Euler XYZ, radians), then the
 * root offset [x, y, z] in root space (bob, crouch, falling to the ground).
 */
import { type BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Vec3 } from '../art/geo';

export interface PartDef {
  name: string;
  /** Index of the parent part; -1 for the root. Parents come first. */
  parent: number;
  /** Pivot relative to the parent's pivot (the root's is in model space). */
  pivot: Vec3;
  /** Geometry relative to this part's own pivot. */
  geometry: BufferGeometry;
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

export interface AuthoredPart {
  name: string;
  parent: string | null;
  /** Pivot in model space (the joint the part rotates about). */
  pivot: Vec3;
  /** Geometry in model space, rest pose. Moved into pivot space in place. */
  geometry: BufferGeometry;
}

/**
 * Author parts in model space (character standing on y = 0, facing +Z,
 * its right hand on −X) and get a rig whose rest pose reproduces them.
 */
export function defineRig(authored: AuthoredPart[]): RigDef {
  const index = new Map<string, number>();
  const parts: PartDef[] = authored.map((a, i) => {
    let parent = -1;
    if (a.parent !== null) {
      const p = index.get(a.parent);
      if (p === undefined) throw new Error(`part "${a.name}": parent "${a.parent}" must be defined before it`);
      parent = p;
    }
    index.set(a.name, i);
    const base: Vec3 = parent < 0 ? [0, 0, 0] : authored[parent]!.pivot;
    a.geometry.translate(-a.pivot[0], -a.pivot[1], -a.pivot[2]);
    return {
      name: a.name,
      parent,
      pivot: [a.pivot[0] - base[0], a.pivot[1] - base[1], a.pivot[2] - base[2]],
      geometry: a.geometry,
    };
  });
  return { parts };
}
