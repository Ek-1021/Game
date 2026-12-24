import { describe, expect, it } from 'vitest';
import { Flames } from '../../../src/render/fx/flames';
import { FX } from '../../../src/render/fx/fx-config';

const at = (f: Flames, i: number) => {
  const a = f.mesh.geometry.getAttribute('at');
  return { x: a.getX(i), y: a.getY(i), z: a.getZ(i), seed: a.getW(i) };
};

describe('Flames', () => {
  it('burns in the barrels within reach, from the mouth of each', () => {
    const f = new Flames(4);
    f.update([{ x: 3, z: 0 }, { x: FX.barrel.reach + 1, z: 0 }, { x: 0, z: -8 }], 0, 0, 2);
    expect(f.count).toBe(2);
    expect(f.mesh.visible).toBe(true);
    expect([at(f, 0).x, at(f, 1).z]).toEqual([3, -8]);
    expect(at(f, 0).y).toBeGreaterThanOrEqual(FX.barrel.mouth - 1e-6);
    // No two fires flicker alike.
    expect(at(f, 0).seed).not.toBeCloseTo(at(f, 1).seed, 3);
    expect(f.mesh.material.uniforms.uTime!.value).toBe(2);
    f.dispose();
  });

  it('is not drawn where nothing burns, and never holds more fires than it has room for', () => {
    const f = new Flames(2);
    f.update([], 0, 0, 0);
    expect(f.mesh.visible).toBe(false);
    f.update([{ x: 1, z: 0 }, { x: 2, z: 0 }, { x: 3, z: 0 }], 0, 0, 0);
    expect(f.count).toBe(2);
  });
});
