/**
 * Night lighting of the city: every lit street lamp and burning barrel gets
 * a soft warm pool on the ground (one additive InstancedMesh, cheap enough
 * for all of them), and the ones nearest the survivor also get a real point
 * light from a fixed pool of `maxPointLights`. The pool never changes size
 * during a run (a light count change recompiles every shader); unused lights
 * sit at intensity 0. Fires flicker, lamps hold steady.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  PointLight,
  type Scene,
} from 'three';
import { PAL } from '../../config/palette';
import { groundHeightAt } from '../art/ground';
import type { QualityProfile } from '../quality';
import { FX } from './fx-config';
import { radialTexture } from './shared';

/** A light source in the world: lamp head or fire, `y` its height above the ground. */
export interface LitSpot {
  x: number;
  z: number;
  y: number;
  kind: 'street' | 'fire';
}

const POOL_LIFT = 0.016;
const _m = new Matrix4();
const _c = new Color();
const lampColor = new Color(PAL.lampWarm);
const fireColor = new Color(PAL.fire);

/** Flicker of a fire in [−1, 1]: a few incommensurate sines, different per fire. */
function flicker(t: number, seed: number): number {
  return (Math.sin(t * 13.1 + seed) * 0.5 + Math.sin(t * 7.3 + seed * 2.1) * 0.3 + Math.sin(t * 23.7 + seed * 0.7) * 0.2);
}

export class StreetLights {
  lights: PointLight[] = [];
  readonly pools: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  private order: number[] = [];
  private dist: number[] = [];

  constructor(
    private readonly scene: Scene,
    quality: QualityProfile,
  ) {
    const geo = new PlaneGeometry(2, 2);
    geo.rotateX(-Math.PI / 2);
    const mat = new MeshBasicMaterial({
      color: 0xffffff,
      alphaMap: radialTexture(1.4),
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: true,
      toneMapped: false,
    });
    this.pools = new InstancedMesh(geo, mat, FX.lamps.maxPools);
    this.pools.instanceMatrix.setUsage(DynamicDrawUsage);
    this.pools.instanceColor = new InstancedBufferAttribute(new Float32Array(FX.lamps.maxPools * 3), 3);
    this.pools.instanceColor.setUsage(DynamicDrawUsage);
    this.pools.frustumCulled = false;
    this.pools.count = 0;
    this.pools.name = 'lightPools';
    scene.add(this.pools);
    this.setQuality(quality);
  }

  /** Rebuilds the point-light pool for a new quality level. */
  setQuality(profile: QualityProfile): void {
    for (const l of this.lights) {
      this.scene.remove(l);
      l.dispose();
    }
    this.lights = [];
    for (let i = 0; i < profile.maxPointLights; i++) {
      const l = new PointLight(PAL.lampWarm, 0, FX.lamps.street.distance, FX.lamps.street.decay);
      l.name = `streetLight${i}`;
      this.lights.push(l);
      this.scene.add(l);
    }
  }

  /** Lights the spots nearest (px, pz) and lays a glow pool under every spot. */
  update(spots: readonly LitSpot[], px: number, pz: number, time: number): void {
    const n = spots.length;
    this.order.length = n;
    this.dist.length = n;
    for (let i = 0; i < n; i++) {
      const s = spots[i]!;
      this.order[i] = i;
      this.dist[i] = (s.x - px) ** 2 + (s.z - pz) ** 2;
    }
    this.order.sort((a, b) => this.dist[a]! - this.dist[b]!);

    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i]!;
      const idx = this.order[i];
      if (idx === undefined || i >= n) {
        l.intensity = 0;
        continue;
      }
      const s = spots[idx]!;
      const gy = groundHeightAt(s.x, s.z);
      if (s.kind === 'fire') {
        const F = FX.lamps.fire;
        l.color.copy(fireColor);
        l.distance = F.distance;
        l.decay = F.decay;
        l.intensity = F.intensity * (1 + F.flicker * flicker(time, s.x * 0.37 + s.z * 0.61));
        l.position.set(s.x, gy + s.y, s.z);
      } else {
        const L = FX.lamps.street;
        l.color.copy(lampColor);
        l.distance = L.distance;
        l.decay = L.decay;
        l.intensity = L.intensity;
        // Just under the lamp head so the light leaves the shade.
        l.position.set(s.x, gy + s.y - 0.35, s.z);
      }
    }

    let k = 0;
    for (let j = 0; j < n && k < FX.lamps.maxPools; j++) {
      const s = spots[this.order[j]!]!;
      const fire = s.kind === 'fire';
      const P = fire ? FX.lamps.fire : FX.lamps.street;
      let strength = P.poolStrength;
      if (fire) strength *= 1 + FX.lamps.fire.flicker * flicker(time, s.x * 0.37 + s.z * 0.61);
      const r = P.pool;
      _m.makeScale(r, 1, r).setPosition(s.x, groundHeightAt(s.x, s.z) + POOL_LIFT, s.z);
      this.pools.setMatrixAt(k, _m);
      _c.copy(fire ? fireColor : lampColor).multiplyScalar(strength);
      this.pools.setColorAt(k, _c);
      k++;
    }
    this.pools.count = k;
    this.pools.instanceMatrix.needsUpdate = true;
    if (this.pools.instanceColor) this.pools.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    for (const l of this.lights) {
      this.scene.remove(l);
      l.dispose();
    }
    this.scene.remove(this.pools);
    this.pools.geometry.dispose();
    this.pools.material.alphaMap?.dispose();
    this.pools.material.dispose();
    this.pools.dispose();
  }
}
