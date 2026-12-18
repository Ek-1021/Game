/**
 * A single posed character drawn as one Mesh per rig part (the survivor,
 * the lab). Crowds do not use this: they draw each part as an InstancedMesh
 * (render/crowd) from the same RigDef and composeRig output.
 */
import { Group, type Material, Matrix4, Mesh } from 'three';
import { composeRig, type Pose, type RigDef } from './rig';

const IDENTITY = new Matrix4();

export class RigView extends Group {
  readonly meshes: Mesh[];
  private readonly mats: Matrix4[];
  private current: RigDef;

  constructor(
    rig: RigDef,
    material: Material,
    castShadow = true,
  ) {
    super();
    this.current = rig;
    this.mats = rig.parts.map(() => new Matrix4());
    this.meshes = rig.parts.map((p) => {
      const m = new Mesh(p.geometry, material);
      m.name = p.name;
      m.matrixAutoUpdate = false;
      m.castShadow = castShadow;
      this.add(m);
      return m;
    });
  }

  get rig(): RigDef {
    return this.current;
  }

  /**
   * Draw another build of the same skeleton (same parts and pivots), such as
   * the survivor holding the rifle instead of the pistol. The geometries are
   * shared with `rig`, not copied.
   */
  useRig(rig: RigDef): void {
    if (rig === this.current) return;
    if (rig.parts.length !== this.meshes.length) throw new Error('RigView.useRig: a different skeleton');
    this.current = rig;
    rig.parts.forEach((p, i) => {
      this.meshes[i]!.geometry = p.geometry;
    });
  }

  /** Place every part for `pose` (relative to this group). */
  apply(pose: Pose): void {
    composeRig(this.current, IDENTITY, pose, this.mats);
    for (let i = 0; i < this.meshes.length; i++) {
      const m = this.meshes[i]!;
      m.matrix.copy(this.mats[i]!);
      m.matrixWorldNeedsUpdate = true;
    }
  }
}
