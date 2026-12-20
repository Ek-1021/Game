import { Color, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FX } from '../../../src/render/fx/fx-config';
import { Tracers } from '../../../src/render/fx/tracers';
import type { Bullet } from '../../../src/sim/entities';

const bullet = (o: Partial<Bullet>): Bullet => ({ x: 5, z: 0, prevX: 4, prevZ: 0, dirX: 1, dirZ: 0, traveled: 5, damage: 10, speed: 34, range: 9, alive: true, pierce: 0, hits: [], knockback: 0.25, critChance: 0, shot: { struck: false }, ...o });

describe('Tracers', () => {
  it('draws one streak per live bullet, ending at its interpolated head at gun height', () => {
    const t = new Tracers(8);
    t.sync([bullet({}), bullet({ alive: false })], 0.5);
    expect(t.mesh.count).toBe(1);
    const m = new Matrix4();
    t.mesh.getMatrixAt(0, m);
    // The unit streak runs along +Z from the tail (0) to the head (1).
    const head = new Vector3(0, 0, 1).applyMatrix4(m);
    const tail = new Vector3(0, 0, 0).applyMatrix4(m);
    expect(head.x).toBeCloseTo(4.5, 5);
    expect(head.y).toBeCloseTo(FX.gunHeight, 5);
    expect(head.x - tail.x).toBeCloseTo(FX.tracer.length, 5);
  });

  it('never reaches back past the muzzle', () => {
    const t = new Tracers(8);
    t.sync([bullet({ x: 0.5, prevX: 0.2, traveled: 0.5 })], 1);
    const m = new Matrix4();
    t.mesh.getMatrixAt(0, m);
    const tail = new Vector3(0, 0, 0).applyMatrix4(m);
    expect(tail.x).toBeCloseTo(0, 5);
  });

  it('lets a round that ran out of range fade at its end point: the tail catches up and the streak dims', () => {
    const t = new Tracers(8);
    t.fade(9, 0, 1, 0);
    const m = new Matrix4();
    const c = new Color();
    const lengthAndBrightness = (): [number, number] => {
      t.mesh.getMatrixAt(0, m);
      t.mesh.getColorAt(0, c);
      const head = new Vector3(0, 0, 1).applyMatrix4(m);
      const tail = new Vector3(0, 0, 0).applyMatrix4(m);
      expect(head.x).toBeCloseTo(9, 5);
      return [head.x - tail.x, c.r];
    };
    t.sync([], 1);
    expect(t.mesh.count).toBe(1);
    const [len0, lit0] = lengthAndBrightness();
    expect(len0).toBeCloseTo(FX.tracer.length, 5);
    expect(lit0).toBeCloseTo(1, 5);
    t.update(FX.tracer.fadeSec / 2);
    t.sync([], 1);
    const [len1, lit1] = lengthAndBrightness();
    expect(len1).toBeLessThan(len0);
    expect(len1).toBeGreaterThan(0);
    expect(lit1).toBeLessThan(1);
    expect(lit1).toBeGreaterThan(0);
    t.update(FX.tracer.fadeSec);
    t.sync([], 1);
    expect(t.mesh.count).toBe(0);
  });

  it('draws live rounds at full brightness next to fading ones', () => {
    const t = new Tracers(8);
    t.fade(9, 0, 1, 0);
    t.update(FX.tracer.fadeSec / 2);
    t.sync([bullet({})], 1);
    expect(t.mesh.count).toBe(2);
    const c = new Color();
    t.mesh.getColorAt(0, c);
    expect(c.r).toBeCloseTo(1, 5);
  });
});
