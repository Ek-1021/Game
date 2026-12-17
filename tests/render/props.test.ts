import { Box3, type BufferGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { triCount } from '../../src/render/art/geo';
import { buildProp, LAMP_HEADS, PROP_LAYER, PROP_TYPES, PROP_VARIANTS, propSizeKind } from '../../src/render/art/props';

function bounds(g: BufferGeometry): Box3 {
  g.computeBoundingBox();
  return g.boundingBox!.clone();
}
const size = (b: Box3) => b.getSize(new Vector3());

describe('buildProp contract', () => {
  for (const type of PROP_TYPES) {
    it(`${type}: every variant is a toolkit mesh within budget, standing on the ground`, () => {
      for (let v = 0; v < PROP_VARIANTS[type]; v++) {
        const sizeArg = propSizeKind(type) === 'size' ? (type === 'wallRuin' ? 7 : 2.4) : 1;
        const g = buildProp(type, v, new Rng(5), sizeArg);
        for (const a of ['position', 'normal', 'color', 'glow']) expect(g.getAttribute(a), `${type}/${v} ${a}`).toBeDefined();
        const tris = triCount(g);
        expect(tris, `${type}/${v} triangles`).toBeGreaterThan(0);
        expect(tris, `${type}/${v} triangles`).toBeLessThanOrEqual(type === 'fountain' ? 1400 : 900);
        const b = bounds(g);
        expect(b.min.y, `${type}/${v} below ground`).toBeGreaterThanOrEqual(-0.03);
        if (PROP_LAYER[type] !== 'solid') expect(b.max.y, `${type}/${v} decal height`).toBeLessThanOrEqual(0.04);
        const again = buildProp(type, v, new Rng(5), sizeArg);
        expect(Array.from(again.getAttribute('position').array)).toEqual(Array.from(g.getAttribute('position').array));
      }
    });
  }
});

describe('prop footprints match the collision cells', () => {
  it('cars and vans run along Z within their lane footprint', () => {
    for (let v = 0; v < PROP_VARIANTS.car; v++) {
      const s = size(bounds(buildProp('car', v, new Rng(1))));
      expect(s.z).toBeGreaterThan(3.9);
      expect(s.z).toBeLessThanOrEqual(4.35);
      expect(s.x).toBeLessThanOrEqual(1.95);
    }
    const van = size(bounds(buildProp('van', 0, new Rng(1))));
    expect(van.z).toBeGreaterThan(4.3);
    expect(van.z).toBeLessThanOrEqual(4.85);
    expect(van.x).toBeLessThanOrEqual(2.05);
    const burnt = size(bounds(buildProp('carBurnt', 0, new Rng(1))));
    expect(burnt.z).toBeLessThanOrEqual(4.35);
  });

  it('barriers run along Z; benches and dumpsters along X', () => {
    const barrier = size(bounds(buildProp('barrier', 0, new Rng(1))));
    expect(barrier.z).toBeCloseTo(2.0, 1);
    expect(barrier.x).toBeLessThanOrEqual(0.72);
    const bench = size(bounds(buildProp('bench', 0, new Rng(1))));
    expect(bench.x).toBeGreaterThan(1.6);
    expect(bench.x).toBeLessThanOrEqual(1.85);
    expect(bench.z).toBeLessThanOrEqual(0.75);
    for (let v = 0; v < PROP_VARIANTS.dumpster; v++) {
      const d = size(bounds(buildProp('dumpster', v, new Rng(1))));
      expect(d.x).toBeLessThanOrEqual(1.85);
      expect(d.z).toBeLessThanOrEqual(1.15);
    }
  });

  it('a ruined wall spans its length along X; a rubble pile stays inside its square', () => {
    for (const len of [5, 8.3, 11]) {
      const s = size(bounds(buildProp('wallRuin', 1, new Rng(2), len)));
      expect(Math.abs(s.x - len)).toBeLessThan(0.3);
      expect(s.z).toBeLessThanOrEqual(0.75);
    }
    for (const side of [1.4, 2.5, 3.4]) {
      const s = size(bounds(buildProp('rubblePile', 0, new Rng(2), side)));
      expect(Math.max(s.x, s.z)).toBeLessThanOrEqual(side * 1.1);
      expect(Math.max(s.x, s.z)).toBeGreaterThan(side * 0.7);
    }
  });

  it('the fountain fits its 3.2 m circle; lamp heads sit where the light is placed', () => {
    const f = bounds(buildProp('fountain', 0, new Rng(1)));
    expect(Math.max(f.max.x, -f.min.x, f.max.z, -f.min.z)).toBeLessThanOrEqual(3.2);
    for (let v = 0; v < PROP_VARIANTS.streetlight; v++) {
      const b = bounds(buildProp('streetlight', v, new Rng(1)));
      const head = LAMP_HEADS[v]!;
      expect(b.max.z, `lamp ${v} reach`).toBeGreaterThanOrEqual(head.z - 0.05);
      expect(b.max.z, `lamp ${v} reach`).toBeLessThanOrEqual(head.z + 0.4);
      expect(b.max.y).toBeGreaterThan(head.y);
    }
    expect(LAMP_HEADS[0]!.z).toBeCloseTo(1.6);
    expect(LAMP_HEADS[2]!.z).toBe(0);
  });
});
