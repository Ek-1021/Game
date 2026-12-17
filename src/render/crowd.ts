/**
 * Draws a whole crowd of one rig (all walkers, all spitters) with one
 * InstancedMesh per rig part: 11 parts → 11 draw calls for any number of
 * zombies. Each frame: begin(), add() every visible body with its root
 * matrix, pose and hit flash, end() to upload only the used ranges.
 */
import {
  BufferGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
} from 'three';
import { FLASH_ATTRIBUTE } from './art/material';
import { composeRig, type Pose, type RigDef } from './rig/rig';

export { FLASH_ATTRIBUTE };

export class CrowdRenderer {
  /** One instanced mesh per rig part, in rig order. */
  readonly meshes: InstancedMesh[];
  /** Parent of the meshes; add it to the scene. */
  readonly group = new Group();
  /** Instances added since begin(). */
  count = 0;

  private readonly flashes: InstancedBufferAttribute[];
  private readonly mats: Matrix4[];

  constructor(
    readonly rig: RigDef,
    readonly maxInstances: number,
    material: Material,
  ) {
    this.mats = rig.parts.map(() => new Matrix4());
    this.flashes = [];
    this.meshes = rig.parts.map((part) => {
      // A fresh geometry that shares the part's vertex data, plus the
      // per-instance flash attribute (geometries are not shared between rigs).
      const geo = new BufferGeometry();
      for (const [name, attr] of Object.entries(part.geometry.attributes)) geo.setAttribute(name, attr);
      if (part.geometry.index) geo.setIndex(part.geometry.index);
      const flash = new InstancedBufferAttribute(new Float32Array(maxInstances), 1);
      flash.setUsage(DynamicDrawUsage);
      geo.setAttribute(FLASH_ATTRIBUTE, flash);
      this.flashes.push(flash);

      const mesh = new InstancedMesh(geo, material, maxInstances);
      mesh.name = `crowd:${part.name}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      // Instances spread over the whole view; per-mesh culling would need a
      // bounding sphere recomputed every frame for no gain.
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      this.group.add(mesh);
      return mesh;
    });
  }

  setShadows(cast: boolean): void {
    for (const m of this.meshes) m.castShadow = cast;
  }

  begin(): void {
    this.count = 0;
  }

  /** Adds one posed body; false when the crowd is full (the body is skipped). */
  add(root: Matrix4, pose: Pose, flash: number): boolean {
    if (this.count >= this.maxInstances) return false;
    const i = this.count++;
    composeRig(this.rig, root, pose, this.mats);
    for (let p = 0; p < this.meshes.length; p++) {
      this.meshes[p]!.setMatrixAt(i, this.mats[p]!);
      this.flashes[p]!.setX(i, flash);
    }
    return true;
  }

  /** Uploads the used ranges; hides the meshes when nothing was added. */
  end(): void {
    const n = this.count;
    for (let p = 0; p < this.meshes.length; p++) {
      const mesh = this.meshes[p]!;
      mesh.count = n;
      mesh.visible = n > 0;
      if (n === 0) continue;
      const m = mesh.instanceMatrix;
      m.clearUpdateRanges();
      m.addUpdateRange(0, n * 16);
      m.needsUpdate = true;
      const f = this.flashes[p]!;
      f.clearUpdateRanges();
      f.addUpdateRange(0, n);
      f.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.dispose();
    }
  }
}
