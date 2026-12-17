import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FX } from '../../../src/render/fx/fx-config';
import { Tracers } from '../../../src/render/fx/tracers';
import type { Bullet } from '../../../src/sim/entities';

const bullet = (o: Partial<Bullet>): Bullet => ({ x: 5, z: 0, prevX: 4, prevZ: 0, dirX: 1, dirZ: 0, traveled: 5, damage: 10, alive: true, ...o });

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
});
