/**
 * Small CPU particle system drawn as one InstancedMesh: sparks and glints
 * (additive, unlit, stretched along their motion) or solid bits such as
 * blood droplets and grit (normal blending, lit, faceted). Particles live in
 * a fixed ring: when it is full the oldest are reused, so a burst never
 * allocates and never grows past `max`.
 */
import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NormalBlending,
  Quaternion,
  Vector3,
} from 'three';
import { Rng } from '../../core/rng';
import { withVision } from '../art/vision';
import { withDayGlow } from './day-glow';

export type ParticleBlending = 'additive' | 'normal';

export interface EmitOptions {
  x: number;
  y: number;
  z: number;
  /** Particles at quality scale 1 (the system's `scale` multiplies it). */
  count: number;
  /** Initial speed range (m/s). */
  speed: readonly [number, number];
  /** Main direction (normalised here); default straight up. */
  dir?: readonly [number, number, number];
  /** Half-angle of the emission cone around `dir` (rad); default π = every direction. */
  spread?: number;
  /** Lifetime range (s). */
  life: readonly [number, number];
  /** Size range (m). */
  size: readonly [number, number];
  color: number | Color;
  /** Colour at the end of life (default: the start colour). */
  colorEnd?: number | Color;
  /** Downward acceleration (m/s²). */
  gravity?: number;
  /** Velocity lost per second (exponential). */
  drag?: number;
  /** Seconds of motion the streak spans (sparks); 0 = no stretch. */
  stretch?: number;
  /** Height the particle cannot fall below (it settles there). */
  floor?: number;
  /** Shrink to nothing over the lifetime (default true). */
  shrink?: boolean;
}

const UP = new Vector3(0, 1, 0);
const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _v = new Vector3();
const _a = new Vector3();
const _b = new Vector3();
const _c = new Color();
const _ce = new Color();

/** Long diamond along +Y (unit length): a spark or glint. */
function streakGeometry(): BufferGeometry {
  const t = 0.5;
  const w = 0.5;
  const tip = [0, t, 0];
  const bot = [0, -t, 0];
  const ring = [
    [w, 0, 0],
    [0, 0, w],
    [-w, 0, 0],
    [0, 0, -w],
  ];
  const pos: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % 4]!;
    pos.push(...tip, ...b, ...a, ...bot, ...a, ...b);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export class ParticleSystem {
  readonly mesh: InstancedMesh;
  /** Quality multiplier for emitted counts. */
  scale = 1;

  private readonly rng: Rng;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly col: Float32Array;
  private readonly colEnd: Float32Array;
  /** age, life, size, gravity, drag, stretch, floor, shrink */
  private readonly prm: Float32Array;
  private readonly live: Uint8Array;
  private next = 0;
  private liveCount = 0;

  constructor(
    readonly max: number,
    blending: ParticleBlending,
    rng: Rng = new Rng(0x7a11),
  ) {
    this.rng = rng;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.colEnd = new Float32Array(max * 3);
    this.prm = new Float32Array(max * 8);
    this.live = new Uint8Array(max);
    const additive = blending === 'additive';
    const geo = additive ? streakGeometry() : new IcosahedronGeometry(0.5, 0);
    const mat: Material = additive
      ? withDayGlow(new MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false }))
      : withVision(new MeshLambertMaterial({ flatShading: true, blending: NormalBlending }));
    this.mesh = new InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = `particles:${blending}`;
  }

  get alive(): number {
    return this.liveCount;
  }

  emit(o: EmitOptions): number {
    const n = o.count <= 0 ? 0 : Math.max(1, Math.round(o.count * this.scale));
    const r = this.rng;
    const [dx, dy, dz] = o.dir ?? [0, 1, 0];
    const dir = _a.set(dx, dy, dz).normalize();
    // Basis around the cone axis.
    const side = _b.set(1, 0, 0);
    if (Math.abs(dir.x) > 0.9) side.set(0, 0, 1);
    const u = side.cross(dir).normalize();
    const w = new Vector3().crossVectors(dir, u);
    const cosMax = Math.cos(o.spread ?? Math.PI);
    const c0 = typeof o.color === 'number' ? _c.setHex(o.color) : _c.copy(o.color);
    const c1 = o.colorEnd === undefined ? _ce.copy(c0) : typeof o.colorEnd === 'number' ? _ce.setHex(o.colorEnd) : _ce.copy(o.colorEnd);
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      if (!this.live[i]) this.liveCount++;
      this.live[i] = 1;
      const cosT = 1 - r.next() * (1 - cosMax);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = r.next() * Math.PI * 2;
      const sp = r.range(o.speed[0], o.speed[1]);
      _v.copy(dir).multiplyScalar(cosT).addScaledVector(u, sinT * Math.cos(phi)).addScaledVector(w, sinT * Math.sin(phi));
      this.pos.set([o.x, o.y, o.z], i * 3);
      this.vel.set([_v.x * sp, _v.y * sp, _v.z * sp], i * 3);
      this.col.set([c0.r, c0.g, c0.b], i * 3);
      this.colEnd.set([c1.r, c1.g, c1.b], i * 3);
      const p = i * 8;
      this.prm[p] = 0;
      this.prm[p + 1] = Math.max(1e-3, r.range(o.life[0], o.life[1]));
      this.prm[p + 2] = r.range(o.size[0], o.size[1]);
      this.prm[p + 3] = o.gravity ?? 0;
      this.prm[p + 4] = o.drag ?? 0;
      this.prm[p + 5] = o.stretch ?? 0;
      this.prm[p + 6] = o.floor ?? -1e9;
      this.prm[p + 7] = o.shrink === false ? 0 : 1;
    }
    return n;
  }

  update(dt: number): void {
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      if (!this.live[i]) continue;
      const p = i * 8;
      const age = this.prm[p]! + dt;
      const life = this.prm[p + 1]!;
      if (age >= life) {
        this.live[i] = 0;
        this.liveCount--;
        continue;
      }
      this.prm[p] = age;
      const j = i * 3;
      let vx = this.vel[j]!;
      let vy = this.vel[j + 1]! - this.prm[p + 3]! * dt;
      let vz = this.vel[j + 2]!;
      const drag = this.prm[p + 4]!;
      if (drag > 0) {
        const k = Math.exp(-drag * dt);
        vx *= k;
        vy *= k;
        vz *= k;
      }
      let x = this.pos[j]! + vx * dt;
      let y = this.pos[j + 1]! + vy * dt;
      let z = this.pos[j + 2]! + vz * dt;
      const floor = this.prm[p + 6]!;
      if (y < floor) {
        // Landed: stop falling and skid to a halt.
        y = floor;
        vy = 0;
        vx *= 0.5;
        vz *= 0.5;
      }
      this.pos[j] = x;
      this.pos[j + 1] = y;
      this.pos[j + 2] = z;
      this.vel[j] = vx;
      this.vel[j + 1] = vy;
      this.vel[j + 2] = vz;

      const t = age / life;
      const size = this.prm[p + 2]! * (this.prm[p + 7]! > 0 ? 1 - t : 1);
      const speed = Math.hypot(vx, vy, vz);
      const len = size + this.prm[p + 5]! * speed;
      if (speed > 1e-3) _q.setFromUnitVectors(UP, _v.set(vx / speed, vy / speed, vz / speed));
      else _q.identity();
      _m.compose(_p.set(x, y, z), _q, _s.set(size, len, size));
      this.mesh.setMatrixAt(n, _m);
      _c.setRGB(
        this.col[j]! + (this.colEnd[j]! - this.col[j]!) * t,
        this.col[j + 1]! + (this.colEnd[j + 1]! - this.col[j + 1]!) * t,
        this.col[j + 2]! + (this.colEnd[j + 2]! - this.col[j + 2]!) * t,
      );
      this.mesh.setColorAt(n, _c);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.live.fill(0);
    this.liveCount = 0;
    this.next = 0;
    this.mesh.count = 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as Material).dispose();
    this.mesh.dispose();
  }
}
