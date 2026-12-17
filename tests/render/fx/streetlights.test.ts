import { describe, expect, it } from 'vitest';
import { QUALITY } from '../../../src/render/quality';
import { type LitSpot, StreetLights } from '../../../src/render/fx/streetlights';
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

  it('draws a cheap glow pool on the ground under every lit spot', () => {
    const sl = new StreetLights(new Scene(), QUALITY.low);
    sl.update(spots, 0, 0, 0);
    expect(sl.pools.count).toBe(spots.length);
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
