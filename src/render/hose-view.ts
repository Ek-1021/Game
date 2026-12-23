/**
 * The flamethrower's hose while the wand is in the soldier's hands (beta 1.2, B4):
 * from the pack on his back, round his right hip and hanging free to the back
 * of the wand, drawn again every frame as he and the wand move. One instanced
 * segment per piece of the curve, so nothing is built while it moves. Put
 * away, the hose is part of the torso (render/art/models/survivor.ts).
 */
import { DynamicDrawUsage, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { PAL } from '../config/palette';
import { prism } from './art/geo';
import { createFlatMaterial } from './art/material';
import { HOSE_RADIUS, HOSE_SEGMENTS, hosePath } from './art/models/flamethrower';
import { hoseEnds } from './art/models/survivor';
import type { RigDef } from './rig/rig';
import type { RigView } from './rig/rig-view';
import { SURVIVOR_PARTS } from './rig/skeletons';

const TORSO = SURVIVOR_PARTS.indexOf('torso');
const HAND_R = SURVIVOR_PARTS.indexOf('handR');

/** How far the hose's free span, from the hip to the wand, hangs below the straight line at its middle (m). */
export const HOSE_SAG = 0.1;

const UP = new Vector3(0, 1, 0);
const _a = new Vector3();
const _b = new Vector3();
const _d = new Vector3();
const _q = new Quaternion();
const _m = new Matrix4();
const _s = new Vector3();

export class HoseView {
  readonly mesh: InstancedMesh;
  private readonly points: Vector3[] = [];
  private readonly route: Vector3[] = [];
  private readonly wand: Vector3[] = [];
  private readonly ends = new WeakMap<RigDef, ReturnType<typeof hoseEnds>>();

  constructor(castShadow = true) {
    // A unit length of hose along +Y, centred on the origin; each segment stretches it.
    const unit = prism(6, HOSE_RADIUS, HOSE_RADIUS, 1, PAL.flameHose);
    this.mesh = new InstancedMesh(unit, createFlatMaterial(), HOSE_SEGMENTS);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = castShadow;
    this.mesh.visible = false;
    this.mesh.name = 'hose';
  }

  /**
   * Lays the hose on `survivor` as he stands after `apply` (the mesh must be
   * his child): from the pack on his back, round his hip, to the wand in his
   * right hand.
   */
  follow(survivor: RigView): void {
    const ends = this.endsOf(survivor);
    const torso = survivor.meshes[TORSO]!.matrix;
    ends.route.forEach((p, i) => (this.route[i] ?? (this.route[i] = new Vector3())).set(...p).applyMatrix4(torso));
    this.route.length = ends.route.length;
    const hand = survivor.meshes[HAND_R]!.matrix;
    ends.wand.forEach((p, i) => (this.wand[i] ?? (this.wand[i] = new Vector3())).set(...p).applyMatrix4(hand));
    this.wand.length = ends.wand.length;
    this.update(this.route, this.wand);
  }

  /** The hose's ends on `survivor`'s rig, worked out once per rig (his looks are built up front). */
  private endsOf(survivor: RigView): ReturnType<typeof hoseEnds> {
    let ends = this.ends.get(survivor.rig);
    if (!ends) this.ends.set(survivor.rig, (ends = hoseEnds(survivor.rig)));
    return ends;
  }

  /** Lays the hose through `route`, hanging free to `wand` and through it (the same space the mesh is drawn in). */
  update(route: readonly Vector3[], wand: readonly Vector3[]): void {
    hosePath(route, wand, HOSE_SAG, this.points);
    for (let i = 0; i < HOSE_SEGMENTS; i++) {
      _a.copy(this.points[i]!);
      _b.copy(this.points[i + 1]!);
      _d.subVectors(_b, _a);
      const len = _d.length();
      _q.setFromUnitVectors(UP, len > 1e-6 ? _d.divideScalar(len) : UP);
      _m.compose(_a.add(_b).multiplyScalar(0.5), _q, _s.set(1, Math.max(len, 1e-4), 1));
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as { dispose(): void }).dispose();
    this.mesh.dispose();
  }
}
