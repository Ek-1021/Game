/**
 * Bullet tracers: a thin glowing streak behind every pistol round, bright at
 * the head and fading to nothing at the tail. One additive InstancedMesh;
 * the unit streak runs along +Z from the tail (z = 0) to the head (z = 1)
 * and each instance is stretched to the drawn length.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { PAL } from '../../config/palette';
import type { Bullet } from '../../sim/entities';
import { FX } from './fx-config';

const FWD = new Vector3(0, 0, 1);
const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _d = new Vector3();
const _s = new Vector3();

/** Two crossed ribbons along +Z, `width` wide, dark (invisible when added) at the tail. */
function streakGeometry(width: number): BufferGeometry {
  const h = width / 2;
  const pos: number[] = [];
  const col: number[] = [];
  const quad = (ax: number, ay: number) => {
    // tail-left, tail-right, head-right, head-left
    const v = [
      [-ax, -ay, 0],
      [ax, ay, 0],
      [ax * 0.6, ay * 0.6, 1],
      [-ax * 0.6, -ay * 0.6, 1],
    ];
    const tail = [0, 0, 0];
    const head = [1, 1, 1];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...v[i]!);
      col.push(...(v[i]![2] === 0 ? tail : head));
    }
  };
  quad(h, 0);
  quad(0, h);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

export class Tracers {
  readonly mesh: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  /** Ground height under the shooter: tracers fly at gun height above it. */
  baseY = 0;

  constructor(readonly max: number = FX.tracer.max) {
    const mat = new MeshBasicMaterial({
      color: PAL.tracer,
      vertexColors: true,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new InstancedMesh(streakGeometry(FX.tracer.width), mat, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = 'tracers';
  }

  /** Lays one streak behind each live bullet at its interpolated position. */
  sync(bullets: readonly Bullet[], alpha: number): void {
    let n = 0;
    const y = this.baseY + FX.gunHeight;
    for (const b of bullets) {
      if (!b.alive || n >= this.max) continue;
      const hx = b.prevX + (b.x - b.prevX) * alpha;
      const hz = b.prevZ + (b.z - b.prevZ) * alpha;
      // Distance from the muzzle to the drawn head: the streak never reaches behind the gun.
      const step = Math.hypot(b.x - b.prevX, b.z - b.prevZ);
      const flown = b.traveled - step * (1 - alpha);
      const len = Math.min(FX.tracer.length, Math.max(0, flown));
      if (len <= 1e-3) continue;
      _d.set(b.dirX, 0, b.dirZ).normalize();
      _q.setFromUnitVectors(FWD, _d);
      _p.set(hx - _d.x * len, y, hz - _d.z * len);
      _m.compose(_p, _q, _s.set(1, 1, len));
      this.mesh.setMatrixAt(n++, _m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
