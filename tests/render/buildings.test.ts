import { type BufferGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { triCount } from '../../src/render/art/geo';
import { BUILDING_ART, buildBuilding, buildingHeights, floorTop } from '../../src/render/art/buildings';
import type { BuildingSpec } from '../../src/sim/city-layout';

const spec = (over: Partial<BuildingSpec> = {}): BuildingSpec => ({
  x: 100,
  z: -40,
  w: 18,
  d: 12,
  floors: 5,
  style: 'apartment',
  ruin: 0.5,
  front: 2,
  seed: 1234,
  ...over,
});

function extent(g: BufferGeometry, below = Infinity) {
  const p = g.getAttribute('position');
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > below) continue;
    minX = Math.min(minX, p.getX(i));
    maxX = Math.max(maxX, p.getX(i));
    minZ = Math.min(minZ, p.getZ(i));
    maxZ = Math.max(maxZ, p.getZ(i));
    minY = Math.min(minY, p.getY(i));
    maxY = Math.max(maxY, p.getY(i));
  }
  return { minX, maxX, minZ, maxZ, minY, maxY };
}

describe('buildingHeights', () => {
  it('an intact building keeps every column at full height', () => {
    const g = buildingHeights(spec({ ruin: 0 }));
    expect(g.nx * g.nz).toBe(g.floors.length);
    expect(g.floors.every((f) => f === 5)).toBe(true);
  });

  it('ruin knocks floors off one corner but never below one floor', () => {
    for (let seed = 0; seed < 40; seed++) {
      const g = buildingHeights(spec({ ruin: 1, floors: 10, style: 'tower', w: 24, d: 24, seed }));
      expect(Math.min(...g.floors)).toBeGreaterThanOrEqual(1);
      expect(Math.max(...g.floors)).toBeLessThanOrEqual(10);
      expect(Math.min(...g.floors)).toBeLessThan(Math.max(...g.floors));
    }
  });

  it('is deterministic per seed and splits the footprint into roughly 4 m columns', () => {
    const a = buildingHeights(spec({ seed: 77 }));
    const b = buildingHeights(spec({ seed: 77 }));
    expect(Array.from(a.floors)).toEqual(Array.from(b.floors));
    expect(a.nx).toBe(Math.round(18 / BUILDING_ART.cell));
    expect(a.nz).toBe(Math.round(12 / BUILDING_ART.cell));
    expect(a.cw * a.nx).toBeCloseTo(18);
  });

  it('shops get a tall ground floor', () => {
    const shop = buildingHeights(spec({ style: 'shop', floors: 2 }));
    expect(floorTop(shop, 1)).toBeCloseTo(BUILDING_ART.shopGroundH);
    expect(floorTop(shop, 2)).toBeCloseTo(BUILDING_ART.shopGroundH + BUILDING_ART.floorH);
    expect(floorTop(shop, 0)).toBe(0);
  });
});

describe('buildBuilding', () => {
  it('stays on its footprint at walking height and close to it above', () => {
    for (const style of ['shop', 'apartment', 'tower'] as const) {
      for (const front of [0, 1, 2, 3] as const) {
        const s = spec({ style, front, floors: style === 'shop' ? 2 : style === 'tower' ? 9 : 5, seed: 900 + front });
        const { solid, glass } = buildBuilding(s);
        for (const g of [solid, glass]) {
          const low = extent(g, 2.4);
          expect(low.minX, `${style}/${front} low x`).toBeGreaterThanOrEqual(-s.w / 2 - 0.3);
          expect(low.maxX, `${style}/${front} low x`).toBeLessThanOrEqual(s.w / 2 + 0.3);
          expect(low.minZ, `${style}/${front} low z`).toBeGreaterThanOrEqual(-s.d / 2 - 0.3);
          expect(low.maxZ, `${style}/${front} low z`).toBeLessThanOrEqual(s.d / 2 + 0.3);
          const all = extent(g);
          expect(all.minX).toBeGreaterThanOrEqual(-s.w / 2 - 1.4);
          expect(all.maxX).toBeLessThanOrEqual(s.w / 2 + 1.4);
          expect(all.minZ).toBeGreaterThanOrEqual(-s.d / 2 - 1.4);
          expect(all.maxZ).toBeLessThanOrEqual(s.d / 2 + 1.4);
          expect(all.minY).toBeGreaterThanOrEqual(-0.01);
        }
      }
    }
  });

  it('rises to its tallest column, has glass, and fits the triangle budget', () => {
    const s = spec({ style: 'tower', floors: 10, w: 24, d: 24, ruin: 0 });
    const grid = buildingHeights(s);
    const { solid, glass } = buildBuilding(s);
    expect(extent(solid).maxY).toBeGreaterThanOrEqual(floorTop(grid, 10));
    expect(triCount(glass)).toBeGreaterThan(20);
    expect(triCount(solid) + triCount(glass)).toBeLessThan(9000);
    for (const a of ['position', 'normal', 'color', 'glow']) expect(solid.getAttribute(a)).toBeDefined();
  });

  it('is deterministic', () => {
    const a = buildBuilding(spec());
    const b = buildBuilding(spec());
    expect(Array.from(a.solid.getAttribute('position').array)).toEqual(Array.from(b.solid.getAttribute('position').array));
    expect(Array.from(a.glass.getAttribute('color').array)).toEqual(Array.from(b.glass.getAttribute('color').array));
  });

  it('closes the footprint with a downward floor, so a cut-open building shows a solid section', () => {
    for (const style of ['shop', 'apartment', 'tower'] as const) {
      const spec = { x: 0, z: 0, w: 12, d: 16, floors: style === 'shop' ? 2 : 6, style, ruin: 0.5, front: 2 as const, seed: 9 };
      const { solid } = buildBuilding(spec);
      const pos = solid.getAttribute('position');
      const nrm = solid.getAttribute('normal');
      let area = 0;
      const a = new Vector3();
      const b = new Vector3();
      const c = new Vector3();
      for (let i = 0; i < pos.count; i += 3) {
        if (nrm.getY(i) > -0.99) continue;
        a.fromBufferAttribute(pos, i);
        if (a.y > 0.1) continue;
        b.fromBufferAttribute(pos, i + 1);
        c.fromBufferAttribute(pos, i + 2);
        area += b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
      }
      expect(area).toBeGreaterThan(spec.w * spec.d * 0.95);
      expect(area).toBeLessThan(spec.w * spec.d * 1.05);
    }
  });
});
