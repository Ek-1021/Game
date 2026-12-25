import { Box3, type BufferGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { triCount } from '../../src/render/art/geo';
import { LAMP_HEADS, PROP_TYPES, PROP_VARIANTS, propAlone, propSizeKind } from '../../src/render/art/props';
import type { PropType } from '../../src/sim/city-layout';
import { kit } from './city-stuff';

function bounds(g: BufferGeometry): Box3 {
  g.computeBoundingBox();
  return g.boundingBox!.clone();
}
const size = (b: Box3) => b.getSize(new Vector3());

/** Triangles a type may have where that is more than usual. */
const MOST: Partial<Record<PropType, number>> = { car: 1500, van: 1500, carBurnt: 1750, bench: 900, fountain: 1550, deadTree: 1400, dumpster: 1400, rubblePile: 1200, wallRuin: 1700, apc: 2500, patrol: 1600, armyTruck: 1250, tank: 3400, helicopter: 1850, sandbags: 1650 };

/** How deep (m) a type stands in the ground where that is more than a hair: what has sunk in or leans. */
const SUNK: Partial<Record<PropType, number>> = { dragonTooth: 0.11, gabion: 0.16 };

describe('prop contract', () => {
  for (const type of PROP_TYPES) {
    it(`${type}: every variant is a mesh within budget, standing on the ground`, () => {
      for (let v = 0; v < PROP_VARIANTS[type]; v++) {
        const sizeArg = propSizeKind(type) === 'size' ? (type === 'wallRuin' ? 7 : 2.4) : 1;
        const g = propAlone(kit, type, v, new Rng(5), sizeArg);
        for (const a of ['position', 'normal', 'tint', 'uv', 'surf']) expect(g.getAttribute(a), `${type}/${v} ${a}`).toBeDefined();
        const tris = triCount(g);
        expect(tris, `${type}/${v} triangles`).toBeGreaterThan(0);
        expect(tris, `${type}/${v} triangles`).toBeLessThanOrEqual(MOST[type] ?? 900);
        const b = bounds(g);
        expect(b.min.y, `${type}/${v} below ground`).toBeGreaterThanOrEqual(-(SUNK[type] ?? 0.03));
        const again = propAlone(kit, type, v, new Rng(5), sizeArg);
        expect(Array.from(again.getAttribute('position').array)).toEqual(Array.from(g.getAttribute('position').array));
      }
    });
  }
});

describe('prop footprints match the collision cells', () => {
  it('cars and vans run along Z within their lane footprint', () => {
    for (let v = 0; v < PROP_VARIANTS.car; v++) {
      const s = size(bounds(propAlone(kit, 'car', v, new Rng(1))));
      expect(s.z).toBeGreaterThan(3.9);
      expect(s.z).toBeLessThanOrEqual(4.35);
      expect(s.x).toBeLessThanOrEqual(1.95);
    }
    const van = size(bounds(propAlone(kit, 'van', 0, new Rng(1))));
    expect(van.z).toBeGreaterThan(4.3);
    expect(van.z).toBeLessThanOrEqual(4.85);
    expect(van.x).toBeLessThanOrEqual(2.05);
    const burnt = size(bounds(propAlone(kit, 'carBurnt', 0, new Rng(1))));
    expect(burnt.z).toBeLessThanOrEqual(4.35);
  });

  it('barriers run along Z; benches and dumpsters along X', () => {
    const barrier = size(bounds(propAlone(kit, 'barrier', 0, new Rng(1))));
    expect(barrier.z).toBeCloseTo(2.0, 1);
    expect(barrier.x).toBeLessThanOrEqual(0.72);
    const bench = size(bounds(propAlone(kit, 'bench', 0, new Rng(1))));
    expect(bench.x).toBeGreaterThan(1.6);
    expect(bench.x).toBeLessThanOrEqual(1.85);
    expect(bench.z).toBeLessThanOrEqual(0.75);
    for (let v = 0; v < PROP_VARIANTS.dumpster; v++) {
      const d = size(bounds(propAlone(kit, 'dumpster', v, new Rng(1))));
      expect(d.x).toBeLessThanOrEqual(1.85);
      expect(d.z).toBeLessThanOrEqual(1.15);
    }
  });

  it('a ruined wall spans its length along X; a rubble pile stays inside its square', () => {
    for (const len of [5, 8.3, 11]) {
      const s = size(bounds(propAlone(kit, 'wallRuin', 1, new Rng(2), len)));
      expect(Math.abs(s.x - len)).toBeLessThan(0.3);
      // (0.4 m thick, with a bank of dirt along its foot)
      expect(s.z).toBeLessThanOrEqual(0.95);
    }
    for (const side of [1.4, 2.5, 3.4]) {
      const s = size(bounds(propAlone(kit, 'rubblePile', 0, new Rng(2), side)));
      expect(Math.max(s.x, s.z)).toBeLessThanOrEqual(side * 1.1);
      expect(Math.max(s.x, s.z)).toBeGreaterThan(side * 0.7);
    }
  });

  it('the fountain fits its 3.2 m circle; lamp heads sit where the light is placed', () => {
    const f = bounds(propAlone(kit, 'fountain', 0, new Rng(1)));
    expect(Math.max(f.max.x, -f.min.x, f.max.z, -f.min.z)).toBeLessThanOrEqual(3.2);
    for (let v = 0; v < PROP_VARIANTS.streetlight; v++) {
      const b = bounds(propAlone(kit, 'streetlight', v, new Rng(1)));
      const head = LAMP_HEADS[v]!;
      expect(b.max.z, `lamp ${v} reach`).toBeGreaterThanOrEqual(head.z - 0.05);
      expect(b.max.z, `lamp ${v} reach`).toBeLessThanOrEqual(head.z + 0.4);
      expect(b.max.y).toBeGreaterThan(head.y);
    }
    expect(LAMP_HEADS[0]!.z).toBeCloseTo(1.6);
    expect(LAMP_HEADS[2]!.z).toBe(0);
  });
});
