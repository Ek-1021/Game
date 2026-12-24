/**
 * A character model as the game keeps it (.snm, written by scripts/models):
 * one skinned mesh at two or three levels of detail, tied to the parts the pose
 * functions move (pelvis, torso, head, upper arm …) instead of the dozens of
 * bones it was authored with. The mesh stays in the pose it was modelled in;
 * each part's `bind` matrix takes it from there to the part's own rest frame
 * (a limb hanging along −Y from its joint), the frame every pose is given in.
 *
 * File: "SNM1", u32 length of the JSON header, the header, then the buffers
 * of each level, each on a 4-byte boundary (offsets from the first buffer).
 */
import { BufferAttribute, BufferGeometry, Matrix4 } from 'three';
import type { Vec3 } from '../art/geo';
import type { RigDef } from '../rig/rig';

interface FilePart {
  name: string;
  parent: number;
  pivot: Vec3;
  /** 3×4, row by row. */
  bind: number[];
}

interface FileLevel {
  vertices: number;
  indices: number;
  /** 32-bit indices (over 65,535 vertices). */
  wide: boolean;
  position: number;
  normal: number;
  uv: number;
  /** Not in a rigid model's file (a gun). */
  skinIndex?: number;
  skinWeight?: number;
  index: number;
}

interface FileHeader {
  format: number;
  parts: FilePart[];
  /** Bounds of the mesh as modelled (m): positions are stored as fractions of them. */
  min: Vec3;
  max: Vec3;
  lods: FileLevel[];
}

export interface SkinModel {
  /** The parts and their joints, as the pose functions and `composeRig` use them. */
  rig: RigDef;
  /** Per part: from the modelled pose (model space, m) to the part's rest frame. */
  bind: Matrix4[];
  /** Levels of detail, finest first. Attributes: position, normal, uv, bones, weights. */
  levels: BufferGeometry[];
}

const MAGIC = 0x314d4e53; // "SNM1", little endian

/** A rigid model in the same kind of file: one mesh, no parts. */
export function parseRigidModel(file: ArrayBuffer): BufferGeometry {
  return parseSkinModel(file).levels[0]!;
}

export function parseSkinModel(file: ArrayBuffer): SkinModel {
  const view = new DataView(file);
  if (file.byteLength < 8 || view.getUint32(0, true) !== MAGIC) throw new Error('not a skinned model file');
  const headLen = view.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 8, headLen))) as FileHeader;
  if (head.format !== 1) throw new Error(`skinned model format ${head.format} is not known`);
  const base = 8 + headLen;
  const rig: RigDef = { parts: head.parts.map((p) => ({ name: p.name, parent: p.parent, pivot: p.pivot })) };
  const bind = head.parts.map((p) => {
    const b = p.bind as [number, number, number, number, number, number, number, number, number, number, number, number];
    return new Matrix4().set(...b, 0, 0, 0, 1);
  });
  return { rig, bind, levels: head.lods.map((l) => readLevel(file, base, l, head.min, head.max)) };
}

function readLevel(file: ArrayBuffer, base: number, l: FileLevel, min: Vec3, max: Vec3): BufferGeometry {
  const n = l.vertices;
  const q = new Uint16Array(file, base + l.position, n * 4);
  const position = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      position[i * 3 + k] = min[k]! + (q[i * 4 + k]! / 65535) * (max[k]! - min[k]!);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(position, 3));
  geo.setAttribute('normal', new BufferAttribute(new Int8Array(file, base + l.normal, n * 4), 4, true));
  geo.setAttribute('uv', new BufferAttribute(new Uint16Array(file, base + l.uv, n * 2), 2, true));
  if (l.skinIndex !== undefined && l.skinWeight !== undefined) {
    geo.setAttribute('bones', new BufferAttribute(new Uint8Array(file, base + l.skinIndex, n * 4), 4));
    geo.setAttribute('weights', new BufferAttribute(new Uint8Array(file, base + l.skinWeight, n * 4), 4, true));
  }
  geo.setIndex(
    new BufferAttribute(
      l.wide ? new Uint32Array(file, base + l.index, l.indices) : new Uint16Array(file, base + l.index, l.indices),
      1,
    ),
  );
  return geo;
}

/** Bone matrices for a pose: `out[i]` = part matrix × bind, from the modelled mesh to where the parts are. */
export function skinMatrices(model: SkinModel, parts: readonly Matrix4[], out: Matrix4[]): void {
  for (let i = 0; i < parts.length; i++) out[i]!.multiplyMatrices(parts[i]!, model.bind[i]!);
}
