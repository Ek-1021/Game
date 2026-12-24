/**
 * The flamethrower's hose (beta 1.2, B4): from the pack on the soldier's
 * back, round his right hip and hanging free to the back of the wand, drawn
 * again every frame as he and the wand move; put away, it only joins the
 * pack to the wand clipped beside it. One instanced segment per piece of the
 * curve, so nothing is built while it moves.
 */
import { CylinderGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { PAL } from '../config/palette';
import type { HoseEnds } from './art/models/carry';
import { HOSE_RADIUS, HOSE_SEGMENTS, hosePath } from './art/models/hose';
import { withVision } from './art/vision';
import { SV } from './rig/skeletons';

/** How far the hose's free span, from the hip to the wand, hangs below the straight line at its middle (m). */
export const HOSE_SAG = 0.1;
/** The same while the wand is clipped to the pack. */
const STOWED_SAG = 0.06;
/** Each piece runs a little into the next, so the bends show no gaps. */
const OVERLAP = 1.12;

const UP = new Vector3(0, 1, 0);
const _a = new Vector3();
const _b = new Vector3();
const _d = new Vector3();
const _q = new Quaternion();
const _m = new Matrix4();
const _s = new Vector3();

export class HoseView {
  readonly mesh: InstancedMesh<CylinderGeometry, MeshStandardMaterial>;
  private readonly points: Vector3[] = [];
  private readonly route: Vector3[] = [];
  private readonly wand: Vector3[] = [];
  private ends: HoseEnds | null = null;

  constructor() {
    // A unit length of hose along +Y, centred on the origin; each segment stretches it.
    const unit = new CylinderGeometry(HOSE_RADIUS, HOSE_RADIUS, 1, 10, 1, true);
    const rubber = withVision(new MeshStandardMaterial({ color: PAL.flameHose, roughness: 0.6 }));
    this.mesh = new InstancedMesh(unit, rubber, HOSE_SEGMENTS);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = 'hose';
  }

  /** Joins the hose to these ends from now on; null takes it off him. */
  join(ends: HoseEnds | null): void {
    this.ends = ends;
    this.mesh.visible = ends !== null;
  }

  /** Lays the hose on the soldier as he stands: `parts` are the matrices of his parts, in the space the mesh is drawn in. */
  follow(parts: readonly Matrix4[]): void {
    const ends = this.ends;
    if (!ends) return;
    const torso = parts[SV.torso]!;
    const hand = parts[ends.wandInHand ? SV.handR : SV.torso]!;
    ends.route.forEach((p, i) => (this.route[i] ?? (this.route[i] = new Vector3())).set(...p).applyMatrix4(torso));
    this.route.length = ends.route.length;
    ends.wand.forEach((p, i) => (this.wand[i] ?? (this.wand[i] = new Vector3())).set(...p).applyMatrix4(hand));
    this.wand.length = ends.wand.length;
    this.update(this.route, this.wand, ends.wandInHand ? HOSE_SAG : STOWED_SAG);
  }

  /** Lays the hose through `route`, hanging free to `wand` and through it (the same space the mesh is drawn in). */
  update(route: readonly Vector3[], wand: readonly Vector3[], sag = HOSE_SAG): void {
    hosePath(route, wand, sag, this.points);
    for (let i = 0; i < HOSE_SEGMENTS; i++) {
      _a.copy(this.points[i]!);
      _b.copy(this.points[i + 1]!);
      _d.subVectors(_b, _a);
      const len = _d.length();
      _q.setFromUnitVectors(UP, len > 1e-6 ? _d.divideScalar(len) : UP);
      _m.compose(_a.add(_b).multiplyScalar(0.5), _q, _s.set(1, Math.max(len * OVERLAP, 1e-4), 1));
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
