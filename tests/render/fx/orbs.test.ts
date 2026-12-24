import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FX } from '../../../src/render/fx/fx-config';
import { OrbView, orbSize } from '../../../src/render/fx/orbs';
import type { Orb } from '../../../src/sim/entities';

const orb = (o: Partial<Orb>): Orb => ({ id: 1, x: 2, z: 3, prevX: 2, prevZ: 3, value: 1, vx: 0, vz: 0, magnet: false, vacuum: false, alive: true, age: 1, ...o });

describe('OrbView', () => {
  it('draws a gem and a ground glow per live orb, bobbing above the ground', () => {
    const v = new OrbView(16);
    const heights: number[] = [];
    for (let t = 0; t < 2; t += 0.05) {
      v.sync([orb({}), orb({ id: 2, alive: false })], 1, t);
      expect(v.gems.count).toBe(1);
      expect(v.glows.count).toBe(1);
      const m = new Matrix4();
      v.gems.getMatrixAt(0, m);
      heights.push(new Vector3().setFromMatrixPosition(m).y);
    }
    const lo = Math.min(...heights);
    const hi = Math.max(...heights);
    expect(hi - lo).toBeGreaterThan(FX.orb.bob);
    expect(lo).toBeGreaterThan(FX.orb.height - FX.orb.bob - 0.01);
  });

  it('grows with the XP it carries, within limits', () => {
    expect(orbSize(3)).toBeGreaterThan(orbSize(1));
    expect(orbSize(1000)).toBeLessThanOrEqual(FX.orb.size * FX.orb.maxGrow + 1e-9);
  });
});
