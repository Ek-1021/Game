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

  it('leaves crit orbs to a view of their own, larger and in another colour', () => {
    const [plain, crit] = [new OrbView(16), new OrbView(16, 'crit')];
    const orbs = [orb({ value: 2 }), orb({ id: 2, value: 2, crit: true }), orb({ id: 3, value: 2, crit: true })];
    const size = (v: OrbView) => {
      v.sync(orbs, 1, 0);
      const m = new Matrix4();
      v.gems.getMatrixAt(0, m);
      return new Vector3().setFromMatrixScale(m).y;
    };
    expect(size(crit)).toBeGreaterThan(size(plain) * 1.1);
    expect([plain.gems.count, crit.gems.count]).toEqual([1, 2]);
    expect(crit.gems.material.emissive.getHex()).not.toBe(plain.gems.material.emissive.getHex());
  });

  it('puts a streak behind every orb the magnet has hold of, and behind no other', () => {
    const v = new OrbView(400);
    v.sync([orb({}), orb({ id: 2, magnet: true, vx: 5 })], 1, 0);
    expect(v.streaks.visible).toBe(false);
    const racing = Array.from({ length: 300 }, (_, i) => orb({ id: 10 + i, x: i % 20, z: 4, prevX: i % 20, prevZ: 4, vacuum: true, vx: 0, vz: 20 }));
    v.sync([orb({}), ...racing], 1, 0);
    // Hundreds of them are one more draw call, not one each.
    expect(v.streaks.visible).toBe(true);
    expect(v.streaks.count).toBe(300);
    expect(v.gems.count).toBe(301);
    // It flies toward +z, so the streak trails off toward −z, with its head on the orb.
    const m = new Matrix4();
    v.streaks.getMatrixAt(0, m);
    const head = new Vector3(0, 0, 0).applyMatrix4(m);
    const tail = new Vector3(0, 0, -1).applyMatrix4(m);
    expect(head.x).toBeCloseTo(0, 5);
    expect(head.z).toBeCloseTo(4, 5);
    expect(tail.x).toBeCloseTo(0, 5);
    expect(tail.z).toBeLessThan(4 - 1);
    v.sync([orb({})], 1, 0);
    expect(v.streaks.visible).toBe(false);
  });

  it('draws the streak longer the faster the orb, within limits', () => {
    const v = new OrbView(4);
    const length = (vx: number) => {
      v.sync([orb({ vacuum: true, vx })], 1, 0);
      const m = new Matrix4();
      v.streaks.getMatrixAt(0, m);
      return new Vector3().setFromMatrixScale(m).z;
    };
    expect(length(20)).toBeGreaterThan(length(6));
    expect(length(500)).toBeCloseTo(FX.magnet.streak.length[1], 5);
  });
});
