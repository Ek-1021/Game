import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE, generateChunk } from '../../../src/sim/city-layout';
import { QUALITY } from '../../../src/render/quality';
import { type LitSpot, StreetLights } from '../../../src/render/fx/streetlights';
import { LAMP_COUNT, LAMP_LIGHT, LAMPS } from '../../../src/render/city/lamp-light';
import { DAY } from '../../../src/render/daylight';
import { Scene } from 'three';

const spots: LitSpot[] = [
  { x: 0, z: 30, y: 5.8, kind: 'street' },
  { x: 0, z: 2, y: 5.8, kind: 'street' },
  { x: 5, z: 0, y: 1.3, kind: 'fire' },
  { x: 0, z: 9, y: 4.1, kind: 'street' },
  { x: 40, z: 0, y: 5.8, kind: 'street' },
];

describe('StreetLights', () => {
  it('keeps a fixed pool of real lights and gives them to the nearest lit spots', () => {
    const scene = new Scene();
    const sl = new StreetLights(scene, QUALITY.low);
    expect(sl.lights.length).toBe(QUALITY.low.maxPointLights);
    sl.update(spots, 0, 0, 0);
    const used = sl.lights.filter((l) => l.intensity > 0).map((l) => [l.position.x, l.position.z]);
    expect(used).toEqual(expect.arrayContaining([[0, 2], [5, 0]]));
    expect(used.length).toBe(2);
    sl.update([], 0, 0, 0);
    expect(sl.lights.every((l) => l.intensity === 0)).toBe(true);
  });

  it('hands the nearest lit spots to the city, nearest first, faded out with distance', () => {
    const sl = new StreetLights(new Scene(), QUALITY.low);
    sl.update(spots, 0, 0, 0);
    const at = LAMPS.uLampAt.value;
    expect(at).toHaveLength(LAMP_COUNT);
    expect([at[0]!.x, at[0]!.y]).toEqual([0, 2]);
    expect(at.slice(0, 3).every((l) => l.w > 0)).toBe(true);
    // 40 m off: beyond the fade, dark before it can pop in.
    expect(LAMP_LIGHT.fadeTo).toBeLessThan(40);
    expect(at[4]!.w).toBe(0);
    expect(at.slice(5).every((l) => l.w === 0)).toBe(true);
    sl.dispose();
    expect(at.every((l) => l.w === 0)).toBe(true);
  });

  it('puts them all out by day', () => {
    const sl = new StreetLights(new Scene(), QUALITY.low);
    DAY.uDay.value = 1;
    sl.update(spots, 0, 0, 0);
    DAY.uDay.value = 0;
    expect(sl.lights.every((l) => l.intensity === 0)).toBe(true);
    expect(LAMPS.uLampAt.value.every((l) => l.w === 0)).toBe(true);
    sl.dispose();
  });

  it('never needs more lamps than it has where it matters', () => {
    // The densest streets of the map: every spot that is not faded out must have a place in the list.
    let most = 0;
    for (let cx = -4; cx <= 4; cx++) {
      for (let cz = -4; cz <= 4; cz++) {
        const near = [];
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near.push(...generateChunk(cx + i, cz + j, 7).lights.filter((l) => l.on));
        for (const [x, z] of [[0, 0], [20, 2], [20, 20], [2, 20]] as const) {
          most = Math.max(most, near.filter((l) => Math.hypot(l.x - cx * CHUNK_SIZE - x, l.z - cz * CHUNK_SIZE - z) < LAMP_LIGHT.fadeFrom).length);
        }
      }
    }
    expect(most).toBeLessThanOrEqual(LAMP_COUNT);
  });

  it('lets fires flicker while street lamps hold steady', () => {
    const sl = new StreetLights(new Scene(), QUALITY.high);
    const fire = (t: number) => {
      sl.update([{ x: 0, z: 0, y: 1.3, kind: 'fire' }], 0, 0, t);
      return sl.lights[0]!.intensity;
    };
    const lamp = (t: number) => {
      sl.update([{ x: 0, z: 0, y: 5.8, kind: 'street' }], 0, 0, t);
      return sl.lights[0]!.intensity;
    };
    expect(new Set([0.1, 0.37, 0.71, 1.13].map(fire)).size).toBeGreaterThan(2);
    expect(lamp(0.1)).toBe(lamp(0.9));
  });

  it('rebuilds its pool when the quality changes', () => {
    const scene = new Scene();
    const sl = new StreetLights(scene, QUALITY.high);
    sl.setQuality(QUALITY.medium);
    expect(sl.lights.length).toBe(QUALITY.medium.maxPointLights);
    expect(scene.children.filter((c) => c.type === 'PointLight').length).toBe(QUALITY.medium.maxPointLights);
  });
});
