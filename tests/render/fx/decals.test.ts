import { Matrix4, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../../src/core/rng';
import { Decals } from '../../../src/render/fx/decals';
import { DECAL_ALPHA, DECAL_PLACE, SPLAT_PLACES } from '../../../src/render/fx/decals';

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

  it('shows the picture that was asked for, each at its own place on the page', () => {
    const all = Object.values(SPLAT_PLACES).flat();
    for (const [x, y, size] of all) {
      expect(Math.max(x, y) + size).toBeLessThanOrEqual(1);
      for (const [x2, y2, size2] of all) {
        if (x === x2 && y === y2) continue;
        expect(x + size <= x2 || x2 + size2 <= x || y + size <= y2 || y2 + size2 <= y).toBe(true);
      }
    }
    const d = new Decals(20, 'normal', new Rng(4), 'blood');
    const place = d.mesh.geometry.getAttribute(DECAL_PLACE);
    for (let k = 0; k < 12; k++) d.add(k, 0, 1, 0xff0000, 10, 1);
    d.add(0, 5, 1, 0xff0000, 10, 1, 'blast');
    d.update(0);
    const shown = Array.from({ length: 13 }, (_, k) => [place.getX(k), place.getY(k), place.getZ(k)]);
    for (const s of shown.slice(0, 12)) expect(SPLAT_PLACES.blood).toContainEqual(s);
    expect(new Set(shown.slice(0, 12).map(String)).size).toBeGreaterThan(2);
    expect(SPLAT_PLACES.blast).toContainEqual(shown[12]);
  });

  it('faces up and fills one square metre before it is scaled', () => {
    const g = new Decals(1, 'normal', new Rng(5)).mesh.geometry;
    const n = g.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeCloseTo(1, 6);
    g.computeBoundingBox();
    expect(g.boundingBox!.getSize(new Vector3()).toArray()).toEqual([1, 0, 1]);
  });

  it('lies face up, the warning ring too: a face turned down is never drawn', () => {
    for (const shape of ['blood', 'ring'] as const) {
      const normal = new Decals(2, 'additive', new Rng(1), shape).mesh.geometry.getAttribute('normal');
      for (let i = 0; i < normal.count; i++) expect(normal.getY(i)).toBeGreaterThan(0.99);
    }
  });

  it('reads the page it is given; the warning ring has none', () => {
    const page = new Texture();
    const shaders = (['crack', 'ring'] as const).map((shape) => {
      const d = new Decals(1, 'additive', new Rng(6), shape);
      d.equip(page);
      const s = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' };
      d.mesh.material.onBeforeCompile(s as never, undefined as never);
      return s;
    });
    expect(shaders[0]!.uniforms['uSplats']!.value).toBe(page);
    expect(shaders[0]!.fragmentShader).toContain('texture2D( uSplats');
    expect(shaders[1]!.fragmentShader).not.toContain('uSplats');
  });

  it('fades through a per-instance alpha in the shader', () => {
    const d = new Decals(2, 'additive', new Rng(3));
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' };
    d.mesh.material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain(`attribute float ${DECAL_ALPHA}`);
    expect(shader.fragmentShader).toContain('diffuseColor.a *= vDecalAlpha');
  });
});
