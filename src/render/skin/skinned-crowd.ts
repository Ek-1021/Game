/**
 * Draws every body of one skinned model in one draw call (and one more in the
 * shadow pass): the bones of each body are a row of a small float texture.
 * Each frame: begin(), add() every visible body with its root matrix and
 * pose, end() to upload them. The soldier is a crowd of one.
 */
import {
  type BufferGeometry,
  DataTexture,
  DynamicDrawUsage,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type Material,
  Matrix4,
  Mesh,
  NearestFilter,
  RGBAFormat,
} from 'three';
import { composeRig, type Pose, type RigDef } from '../rig/rig';
import { BODY_ATTRIBUTE } from './skin-material';
import { type SkinModel, skinMatrices } from './skin-model';

/** What sets one body apart from the next (see BODY_ATTRIBUTE). */
export interface BodyLook {
  flash: number;
  shade?: number;
  heat?: number;
  frost?: number;
}

export interface CrowdMaterials {
  body: Material;
  shadow: Material;
}

function instanced(level: BufferGeometry, body: InstancedBufferAttribute): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  for (const [name, attr] of Object.entries(level.attributes)) g.setAttribute(name, attr);
  g.setIndex(level.index);
  g.setAttribute(BODY_ATTRIBUTE, body);
  g.instanceCount = 0;
  return g;
}

export class SkinnedCrowd {
  readonly mesh: Mesh<InstancedBufferGeometry, Material>;
  /** One row per body: three texels (a 3×4 matrix, row by row) for each part. */
  readonly bones: DataTexture;
  /** Each part's matrix of the body added last (what it carries is hung on them). */
  readonly parts: Matrix4[];
  count = 0;

  private readonly rows: Float32Array;
  private readonly body: InstancedBufferAttribute;
  private readonly levels: InstancedBufferGeometry[];
  private readonly skin: Matrix4[];

  constructor(
    readonly model: SkinModel,
    readonly maxInstances: number,
    name: string,
    materials: (bones: DataTexture) => CrowdMaterials,
  ) {
    const n = model.rig.parts.length;
    this.parts = model.rig.parts.map(() => new Matrix4());
    this.skin = model.rig.parts.map(() => new Matrix4());
    this.rows = new Float32Array(n * 12 * maxInstances);
    this.bones = new DataTexture(this.rows, n * 3, maxInstances, RGBAFormat, FloatType);
    this.bones.minFilter = NearestFilter;
    this.bones.magFilter = NearestFilter;
    this.bones.needsUpdate = true;
    this.body = new InstancedBufferAttribute(new Float32Array(maxInstances * 4), 4);
    this.body.setUsage(DynamicDrawUsage);
    this.levels = model.levels.map((l) => instanced(l, this.body));
    const m = materials(this.bones);
    this.mesh = new Mesh(this.levels[0]!, m.body);
    this.mesh.customDepthMaterial = m.shadow;
    this.mesh.name = `crowd:${name}`;
    // The bodies are placed by their bones, all over the view.
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  get rig(): RigDef {
    return this.model.rig;
  }

  setShadows(cast: boolean): void {
    this.mesh.castShadow = cast;
  }

  /** Draws the bodies at this level of detail (the coarsest there is, if there are fewer). */
  setLevel(level: number): void {
    const g = this.levels[Math.min(level, this.levels.length - 1)]!;
    g.instanceCount = this.mesh.geometry.instanceCount;
    this.mesh.geometry = g;
  }

  setMaterials(m: CrowdMaterials): void {
    this.mesh.material.dispose();
    this.mesh.customDepthMaterial?.dispose();
    this.mesh.material = m.body;
    this.mesh.customDepthMaterial = m.shadow;
  }

  begin(): void {
    this.count = 0;
  }

  /** Adds one posed body; false when the crowd is full (the body is skipped). */
  add(root: Matrix4, pose: Pose, look: BodyLook): boolean {
    if (this.count >= this.maxInstances) return false;
    const i = this.count++;
    composeRig(this.model.rig, root, pose, this.parts);
    skinMatrices(this.model, this.parts, this.skin);
    let o = i * this.skin.length * 12;
    const rows = this.rows;
    for (const m of this.skin) {
      const e = m.elements;
      for (let r = 0; r < 3; r++) {
        rows[o++] = e[r]!;
        rows[o++] = e[r + 4]!;
        rows[o++] = e[r + 8]!;
        rows[o++] = e[r + 12]!;
      }
    }
    this.body.setXYZW(i, look.flash, look.shade ?? 0, look.heat ?? 0, look.frost ?? 0);
    return true;
  }

  /** Uploads the bodies; hides the mesh when nothing was added. */
  end(): void {
    const n = this.count;
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    // The whole texture: three.js can only upload parts of it one row at a time.
    this.bones.needsUpdate = true;
    this.body.clearUpdateRanges();
    this.body.addUpdateRange(0, n * 4);
    this.body.needsUpdate = true;
  }

  dispose(): void {
    for (const g of this.levels) g.dispose();
    this.mesh.material.dispose();
    this.mesh.customDepthMaterial?.dispose();
    this.bones.dispose();
  }
}
