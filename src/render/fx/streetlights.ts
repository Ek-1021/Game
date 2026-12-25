/**
 * Night lighting of the city: every lit street lamp and burning barrel gets
 * a soft warm pool on the city around it (worked out by the city's own
 * materials, see city/lamp-light.ts), and the ones nearest the survivor also get a real point
 * light from a fixed pool of `maxPointLights`. The pool never changes size
 * during a run (a light count change recompiles every shader); unused lights
 * sit at intensity 0. Fires flicker, lamps hold steady. By day neither shows on
 * the ground beside the sun (daylight.ts).
 */
import { Color, PointLight, type Scene } from 'three';
import { PAL } from '../../config/palette';
import { groundHeightAt } from '../art/ground';
import { LAMP_COUNT, LAMP_LIGHT, LAMPS } from '../city/lamp-light';
import { DAY, DAY_LAMPS } from '../daylight';
import type { QualityProfile } from '../quality';
import { FX } from './fx-config';

/** A light source in the world: lamp head or fire, `y` its height above the ground. */
export interface LitSpot {
  x: number;
  z: number;
  y: number;
  kind: 'street' | 'fire' | 'flood';
}

const lampColor = new Color(PAL.lampWarm);
const fireColor = new Color(PAL.fire);
const floodColor = new Color(PAL.floodLight);

/** Flicker of a fire in [−1, 1]: a few incommensurate sines, different per fire. */
function flicker(t: number, seed: number): number {
  return (Math.sin(t * 13.1 + seed) * 0.5 + Math.sin(t * 7.3 + seed * 2.1) * 0.3 + Math.sin(t * 23.7 + seed * 0.7) * 0.2);
}

export class StreetLights {
  lights: PointLight[] = [];
  private order: number[] = [];
  private dist: number[] = [];

  constructor(
    private readonly scene: Scene,
    quality: QualityProfile,
  ) {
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

  /** Lights the spots nearest (px, pz) and lays their glow on the city. */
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
    const burns = {
      street: 1 + (DAY_LAMPS.street - 1) * DAY.uDay.value,
      fire: 1 + (DAY_LAMPS.fire - 1) * DAY.uDay.value,
      flood: 1 + (DAY_LAMPS.street - 1) * DAY.uDay.value,
    };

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
        l.intensity = burns.fire * F.intensity * (1 + F.flicker * flicker(time, s.x * 0.37 + s.z * 0.61));
        l.position.set(s.x, gy + s.y, s.z);
      } else {
        const L = FX.lamps[s.kind];
        l.color.copy(s.kind === 'flood' ? floodColor : lampColor);
        l.distance = L.distance;
        l.decay = L.decay;
        l.intensity = burns[s.kind] * L.intensity;
        // Just under the lamp head so the light leaves the shade.
        l.position.set(s.x, gy + s.y - 0.35, s.z);
      }
    }

    for (let k = 0; k < LAMP_COUNT; k++) {
      const at = LAMPS.uLampAt.value[k]!;
      const idx = this.order[k];
      if (idx === undefined) {
        at.set(0, 0, 0, 0);
        continue;
      }
      const s = spots[idx]!;
      const fire = s.kind === 'fire';
      const P = FX.lamps[s.kind];
      const near = 1 - Math.min(1, Math.max(0, (Math.sqrt(this.dist[idx]!) - LAMP_LIGHT.fadeFrom) / (LAMP_LIGHT.fadeTo - LAMP_LIGHT.fadeFrom)));
      const shine = fire ? 1 + FX.lamps.fire.flicker * flicker(time, s.x * 0.37 + s.z * 0.61) : 1;
      at.set(s.x, s.z, 1 / P.pool, P.poolStrength * shine * near * burns[s.kind]);
      LAMPS.uLampColor.value[k]!.copy(fire ? fireColor : s.kind === 'flood' ? floodColor : lampColor);
    }
  }

  dispose(): void {
    for (const l of this.lights) {
      this.scene.remove(l);
      l.dispose();
    }
    for (const at of LAMPS.uLampAt.value) at.set(0, 0, 0, 0);
  }
}
