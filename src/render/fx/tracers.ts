/**
 * Bullet tracers: a thin glowing streak behind every pistol round, bright at
 * the head and fading to nothing at the tail. One additive InstancedMesh;
 * the unit streak runs along +Z from the tail (z = 0) to the head (z = 1)
 * and each instance is stretched to the drawn length. A round that runs out
 * of range leaves its streak at the end point, where the tail catches up
 * with the head while the streak dims out (instance colour: additive, so
 * darker is fainter).
 */
import {
  BufferGeometry,
  Color,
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
import { withDayGlow } from './day-glow';
import { FX } from './fx-config';

const FWD = new Vector3(0, 0, 1);
const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _d = new Vector3();
const _s = new Vector3();
const _c = new Color();

/** A streak left where a round ran out of range. */
interface Fading {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  age: number;
}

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
  /** Pool of fading streaks; a slot is free once its age reaches FX.tracer.fadeSec. */
  private readonly fading: Fading[];

  constructor(readonly max: number = FX.tracer.max) {
    const mat = new MeshBasicMaterial({
      color: PAL.tracer,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new InstancedMesh(streakGeometry(FX.tracer.width), withDayGlow(mat, { tint: PAL.shotDay }), max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, _c.setRGB(1, 1, 1));
    this.mesh.instanceColor?.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.name = 'tracers';
    this.fading = Array.from({ length: max }, () => ({ x: 0, z: 0, dirX: 1, dirZ: 0, age: Infinity }));
  }

  /** Leaves a fading streak ending at (x, z), where a round ran out of range. */
  fade(x: number, z: number, dirX: number, dirZ: number): void {
    let slot = this.fading[0] as Fading;
    for (const f of this.fading) {
      if (f.age >= FX.tracer.fadeSec) {
        slot = f;
        break;
      }
      if (f.age > slot.age) slot = f;
    }
    slot.x = x;
    slot.z = z;
    slot.dirX = dirX;
    slot.dirZ = dirZ;
    slot.age = 0;
  }

  update(dt: number): void {
    for (const f of this.fading) f.age += dt;
  }

  /** Lays one streak behind each live round at its interpolated position (a rocket or a flame is drawn elsewhere, beta 1.2). */
  sync(bullets: readonly Bullet[], alpha: number): void {
    let n = 0;
    const y = this.baseY + FX.gunHeight;
    for (const b of bullets) {
      if (!b.alive || b.kind !== 'round' || n >= this.max) continue;
      const hx = b.prevX + (b.x - b.prevX) * alpha;
      const hz = b.prevZ + (b.z - b.prevZ) * alpha;
      // Distance from the muzzle to the drawn head: the streak never reaches behind the gun.
      const step = Math.hypot(b.x - b.prevX, b.z - b.prevZ);
      const flown = b.traveled - step * (1 - alpha);
      const len = Math.min(FX.tracer.length, Math.max(0, flown));
      if (len <= 1e-3) continue;
      this.place(n++, hx, y, hz, b.dirX, b.dirZ, len, 1);
    }
    for (const f of this.fading) {
      if (f.age >= FX.tracer.fadeSec || n >= this.max) continue;
      const k = 1 - f.age / FX.tracer.fadeSec;
      this.place(n++, f.x, y, f.z, f.dirX, f.dirZ, FX.tracer.length * k, k);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** One streak of `len` ending at its head (hx, y, hz), at `bright` (0..1) brightness. */
  private place(i: number, hx: number, y: number, hz: number, dirX: number, dirZ: number, len: number, bright: number): void {
    _d.set(dirX, 0, dirZ).normalize();
    _q.setFromUnitVectors(FWD, _d);
    _p.set(hx - _d.x * len, y, hz - _d.z * len);
    _m.compose(_p, _q, _s.set(1, 1, len));
    this.mesh.setMatrixAt(i, _m);
    this.mesh.setColorAt(i, _c.setRGB(bright, bright, bright));
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
