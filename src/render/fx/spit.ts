/**
 * Spitter acid in flight: a wobbling turquoise glob that leaves the mouth,
 * arcs over and drops onto the street where the simulation lands it, with a
 * trail of turquoise glints behind it. The sim only moves the spit across
 * the ground; its height is pure presentation (spitHeight).
 */
import {
  BufferGeometry,
  Color,
  MeshBasicMaterial,
  PlaneGeometry,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { PAL } from '../../config/palette';
import type { Spit } from '../../sim/entities';
import { groundHeightAt } from '../art/ground';
import { FX } from './fx-config';
import type { ParticleSystem } from './particles';
import { radialTexture } from './shared';

const UP = new Vector3(0, 1, 0);
const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _v = new Vector3();

/** Height of a spit at flight progress `p` (0 mouth → 1 landing) over ground at `groundY`. */
export function spitHeight(p: number, groundY: number): number {
  const mouth = FX.spit.mouthHeight;
  return mouth + (groundY - mouth) * p + 4 * FX.spit.arc * p * (1 - p);
}

export class SpitView {
  readonly globs: InstancedMesh<BufferGeometry, MeshLambertMaterial>;
  /** Dark spot under each glob: shows where it is over the street and how high. */
  readonly shadows: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  /** Ground distance each spit has already shed trail glints for. */
  private readonly shed = new WeakMap<Spit, number>();

  constructor(
    readonly max: number,
    private readonly trail: ParticleSystem,
  ) {
    const mat = new MeshLambertMaterial({
      color: PAL.acid,
      emissive: new Color(PAL.acid),
      emissiveIntensity: 0.75,
      flatShading: true,
    });
    // Rounder than the XP gem's sharp octahedron: goo, not crystal.
    this.globs = new InstancedMesh(new IcosahedronGeometry(0.5, 1), mat, max);
    this.globs.name = 'spitGlobs';
    const shadowGeo = new PlaneGeometry(2, 2);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new MeshBasicMaterial({
      color: PAL.blobShadow,
      alphaMap: radialTexture(1.2),
      transparent: true,
      opacity: FX.spit.shadowOpacity,
      depthWrite: false,
    });
    this.shadows = new InstancedMesh(shadowGeo, shadowMat, max);
    this.shadows.name = 'spitShadows';
    for (const m of [this.globs, this.shadows]) {
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = 0;
    }
  }

  sync(spits: readonly Spit[], alpha: number, time: number): void {
    let n = 0;
    const S = FX.spit;
    for (const s of spits) {
      if (!s.alive || n >= this.max) continue;
      const step = Math.hypot(s.x - s.prevX, s.z - s.prevZ);
      const flown = Math.max(0, s.traveled - step * (1 - alpha));
      const p = s.maxDist > 0 ? Math.min(1, flown / s.maxDist) : 1;
      const x = s.prevX + (s.x - s.prevX) * alpha;
      const z = s.prevZ + (s.z - s.prevZ) * alpha;
      const gy = groundHeightAt(x, z);
      const y = spitHeight(p, gy);

      // Velocity along the arc: ground speed plus the slope of the parabola.
      const dydp = gy - S.mouthHeight + 4 * S.arc * (1 - 2 * p);
      const vy = s.maxDist > 0 ? (dydp / s.maxDist) * s.speed : 0;
      _v.set(s.dirX * s.speed, vy, s.dirZ * s.speed);
      const speed = _v.length();
      _q.setFromUnitVectors(UP, _v.divideScalar(Math.max(1e-6, speed)));
      const wobble = 1 + 0.12 * Math.sin(time * 23 + s.maxDist * 7);
      const r = S.size * wobble;
      _m.compose(_p.set(x, y, z), _q, _s.set(r, r * 1.6, r));
      this.globs.setMatrixAt(n, _m);
      // The shadow tightens as the glob comes down.
      const sr = S.shadow * (1.25 - 0.5 * Math.min(1, (y - gy) / (S.mouthHeight + S.arc)));
      _q.identity();
      _m.compose(_p.set(x, gy + 0.014, z), _q, _s.set(sr, 1, sr));
      this.shadows.setMatrixAt(n, _m);
      n++;

      // Glints shed along the ground path, so a paused game sheds nothing.
      const last = this.shed.get(s) ?? flown - S.trailSpacing;
      const count = Math.floor((flown - last) / S.trailSpacing);
      if (count > 0) {
        this.shed.set(s, last + count * S.trailSpacing);
        this.trail.emit({
          x,
          y,
          z,
          count,
          speed: [0.2, 0.9],
          life: [0.3, 0.55],
          size: [0.08, 0.14],
          color: PAL.acid,
          colorEnd: PAL.acidDeep,
          gravity: 3,
          drag: 2,
        });
      } else if (!this.shed.has(s)) {
        this.shed.set(s, last);
      }
    }
    this.globs.count = n;
    this.shadows.count = n;
    this.globs.instanceMatrix.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.shadows.material.alphaMap?.dispose();
    for (const m of [this.globs, this.shadows]) {
      m.geometry.dispose();
      m.material.dispose();
      m.dispose();
    }
  }
}
