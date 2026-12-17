/**
 * Soft round contact shadows under every character: one instanced quad per
 * caster, a radial alpha texture built in code (no DOM, no file). They
 * ground the crowd on every quality level, including 'low' where the moon
 * casts no shadow map.
 */
import { DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry } from 'three';
import { PAL } from '../../config/palette';
import { radialTexture } from './shared';

/** Height above the ground (clears the base ground and road decals). */
const LIFT = 0.012;
export class BlobShadows {
  readonly mesh: InstancedMesh;
  private count = 0;
  private readonly m = new Matrix4();

  constructor(
    readonly max: number,
    opacity = 0.55,
  ) {
    const geo = new PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new MeshBasicMaterial({
      color: PAL.blobShadow,
      alphaMap: radialTexture(),
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      fog: true,
    });
    this.mesh = new InstancedMesh(geo, mat, max);
    this.mesh.name = 'blobShadows';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  begin(): void {
    this.count = 0;
  }

  /** One disc of `radius` metres centred under (x, z), on ground of height `groundY`. */
  add(x: number, z: number, radius: number, groundY = 0): void {
    if (this.count >= this.max) return;
    const d = radius * 2;
    this.m.makeScale(d, 1, d).setPosition(x, groundY + LIFT, z);
    this.mesh.setMatrixAt(this.count++, this.m);
  }

  end(): void {
    const n = this.count;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    const im = this.mesh.instanceMatrix;
    im.clearUpdateRanges();
    im.addUpdateRange(0, n * 16);
    im.needsUpdate = true;
  }
}
