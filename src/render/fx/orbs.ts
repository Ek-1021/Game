/**
 * XP orbs: a small faceted light-green gem that spins and bobs half a metre
 * above the street, with a soft glow pool on the ground under it. Colours
 * and motion keep them apart from the spitter's acid (turquoise, arcing,
 * trailing glints) at a glance.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { PAL } from '../../config/palette';
import type { Orb } from '../../sim/entities';
import { groundHeightAt } from '../art/ground';
import { FX } from './fx-config';
import { radialTexture } from './shared';

const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _axis = new Vector3(0, 1, 0);
const GLOW_LIFT = 0.018;
/** Seconds a fresh orb takes to pop up to full size. */
const POP = 0.22;

/** Gem edge size for an orb carrying `value` XP: grows with the value, capped. */
export function orbSize(value: number): number {
  const grow = 1 + 0.38 * Math.log2(Math.max(1, value));
  return FX.orb.size * Math.min(FX.orb.maxGrow, grow);
}

export class OrbView {
  readonly gems: InstancedMesh<BufferGeometry, MeshLambertMaterial>;
  readonly glows: InstancedMesh<BufferGeometry, MeshBasicMaterial>;

  constructor(readonly max: number) {
    const gemGeo = new OctahedronGeometry(1, 0);
    gemGeo.scale(0.62, 1, 0.62);
    const gemMat = new MeshLambertMaterial({
      color: PAL.xpCore,
      emissive: new Color(PAL.xp),
      emissiveIntensity: 0.85,
      flatShading: true,
    });
    this.gems = new InstancedMesh(gemGeo, gemMat, max);
    this.gems.name = 'xpGems';

    const glowGeo = new PlaneGeometry(2, 2);
    glowGeo.rotateX(-Math.PI / 2);
    const glowMat = new MeshBasicMaterial({
      color: new Color(PAL.xp).multiplyScalar(FX.orb.glowStrength),
      alphaMap: radialTexture(2.2),
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.glows = new InstancedMesh(glowGeo, glowMat, max);
    this.glows.name = 'xpGlows';
    for (const m of [this.gems, this.glows]) {
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = 0;
    }
  }

  sync(orbs: readonly Orb[], alpha: number, time: number): void {
    let n = 0;
    for (const o of orbs) {
      if (!o.alive || n >= this.max) continue;
      const x = o.prevX + (o.x - o.prevX) * alpha;
      const z = o.prevZ + (o.z - o.prevZ) * alpha;
      const gy = groundHeightAt(x, z);
      const pop = Math.min(1, o.age / POP);
      const k = pop * pop * (3 - 2 * pop);
      const size = orbSize(o.value) * k;
      const phase = o.id * 1.7;
      const y = gy + FX.orb.height + Math.sin(time * FX.orb.bobRate + phase) * FX.orb.bob;
      _q.setFromAxisAngle(_axis, time * FX.orb.spin + phase);
      _m.compose(_p.set(x, y, z), _q, _s.set(size, size, size));
      this.gems.setMatrixAt(n, _m);
      const r = FX.orb.glowRadius * (size / FX.orb.size);
      _q.identity();
      _m.compose(_p.set(x, gy + GLOW_LIFT, z), _q, _s.set(r, 1, r));
      this.glows.setMatrixAt(n, _m);
      n++;
    }
    this.gems.count = n;
    this.glows.count = n;
    this.gems.instanceMatrix.needsUpdate = true;
    this.glows.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const m of [this.gems, this.glows]) {
      m.geometry.dispose();
      m.material.dispose();
      m.dispose();
    }
    this.glows.material.alphaMap?.dispose();
  }
}
