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

  constructor(
    readonly rig: RigDef,
    material: Material,
    castShadow = true,
  ) {
    super();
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

  /** Place every part for `pose` (relative to this group). */
  apply(pose: Pose): void {
    composeRig(this.rig, IDENTITY, pose, this.mats);
    for (let i = 0; i < this.meshes.length; i++) {
      const m = this.meshes[i]!;
      m.matrix.copy(this.mats[i]!);
      m.matrixWorldNeedsUpdate = true;
    }
  }
}
