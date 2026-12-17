import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../../src/core/rng';
import { Decals } from '../../../src/render/fx/decals';
import { DECAL_ALPHA } from '../../../src/render/fx/decals';

describe('Decals', () => {
  it('lays a stain on the ground that holds, then fades out and is gone', () => {
    const d = new Decals(8, 'normal', new Rng(1));
    d.add(2, 3, 1, 0xff0000, 10, 4);
    d.update(0);
    expect(d.mesh.count).toBe(1);
    const alpha = d.mesh.geometry.getAttribute(DECAL_ALPHA);
    expect(alpha.getX(0)).toBeCloseTo(1, 5);
    d.update(8);
    expect(alpha.getX(0)).toBeGreaterThan(0);
    expect(alpha.getX(0)).toBeLessThan(1);
    d.update(2.5);
    expect(d.mesh.count).toBe(0);
  });

  it('replaces the oldest stain when full', () => {
    const d = new Decals(2, 'normal', new Rng(2));
    d.add(0, 0, 1, 0xff0000, 10, 1);
    d.update(1);
    d.add(1, 0, 1, 0xff0000, 10, 1);
    d.add(2, 0, 1, 0xff0000, 10, 1);
    d.update(0);
    expect(d.mesh.count).toBe(2);
    const xs = [0, 1].map((i) => {
      const m = new Matrix4();
      d.mesh.getMatrixAt(i, m);
      return Math.round(new Vector3().setFromMatrixPosition(m).x);
    });
    expect(xs.sort()).toEqual([1, 2]);
  });

  it('fades through a per-instance alpha in the shader', () => {
    const d = new Decals(2, 'additive', new Rng(3));
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' };
    d.mesh.material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain(`attribute float ${DECAL_ALPHA}`);
    expect(shader.fragmentShader).toContain('diffuseColor.a *= vDecalAlpha');
  });
});
