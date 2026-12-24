import { type BufferGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { triCount } from '../../src/render/art/geo';
import { BUILDING_ART, buildBuilding, buildingHeights, floorTop } from '../../src/render/art/buildings';
import { LAYER } from '../../src/render/city/pictures';
import { CUTAWAY } from '../../src/render/city/cutaway';
import type { BuildingSpec } from '../../src/sim/city-layout';
import { kit } from './city-stuff';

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
        const { solid, marks } = buildBuilding(s, kit);
        for (const g of [solid, marks]) {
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

  it('rises to its tallest column, is marked by weather and people, and fits the triangle budget', () => {
    for (const [ruin, budget] of [
      [0, 9000],
      [0.6, 19000],
    ] as const) {
      const s = spec({ style: 'tower', floors: 10, w: 24, d: 24, ruin });
      const { solid, marks } = buildBuilding(s, kit);
      const grid = buildingHeights(s);
      expect(extent(solid).maxY).toBeGreaterThanOrEqual(floorTop(grid, Math.max(...grid.floors)));
      expect(triCount(marks)).toBeGreaterThan(20);
      expect(triCount(solid) + triCount(marks)).toBeLessThan(budget);
      for (const a of ['position', 'normal', 'tint', 'uv', 'surf']) expect(solid.getAttribute(a)).toBeDefined();
    }
  });

  it('sets windows back into the walls of the three sides the camera can see, and none in the north', () => {
    const s = spec({ ruin: 0, front: 2 });
    const { solid } = buildBuilding(s, kit);
    const pos = solid.getAttribute('position');
    const surf = solid.getAttribute('surf');
    const nrm = solid.getAttribute('normal');
    const seen = { south: 0, east: 0, west: 0, north: 0 };
    for (let i = 0; i < pos.count; i++) {
      if (surf.getX(i) !== LAYER.windows) continue;
      const [x, z] = [nrm.getX(i), nrm.getZ(i)];
      if (z > 0.9) {
        seen.south++;
        expect(pos.getZ(i)).toBeLessThan(s.d / 2);
      } else if (z < -0.9) seen.north++;
      else if (x > 0.9) seen.east++;
      else if (x < -0.9) seen.west++;
    }
    expect(seen.south).toBeGreaterThan(20);
    expect(seen.east).toBeGreaterThan(8);
    expect(seen.west).toBeGreaterThan(8);
    expect(seen.north).toBe(0);
  });

  it('puts furnished rooms behind the walls, marked as indoors, so a cut-open building is not hollow', () => {
    const s = spec({ ruin: 0 });
    const { solid } = buildBuilding(s, kit);
    const pos = solid.getAttribute('position');
    const surf = solid.getAttribute('surf');
    let indoors = 0;
    for (let i = 0; i < pos.count; i++) {
      if (!(surf.getY(i) & 128)) continue;
      // Lit as a room, but for the tops of its walls.
      if (surf.getZ(i) > 0) indoors++;
      else expect(pos.getY(i)).toBeCloseTo(BUILDING_ART.roomH);
      // Inside the shell, and low enough to see the street behind over it, shelves and all.
      expect(Math.abs(pos.getX(i))).toBeLessThanOrEqual(s.w / 2);
      expect(Math.abs(pos.getZ(i))).toBeLessThanOrEqual(s.d / 2);
      expect(pos.getY(i)).toBeLessThan(1.6);
    }
    expect(indoors).toBeGreaterThan(200);
  });

  it('is deterministic', () => {
    const a = buildBuilding(spec(), kit);
    const b = buildBuilding(spec(), kit);
    expect(Array.from(a.solid.getAttribute('position').array)).toEqual(Array.from(b.solid.getAttribute('position').array));
    expect(Array.from(a.marks.getAttribute('tint').array)).toEqual(Array.from(b.marks.getAttribute('tint').array));
  });

  it('closes itself where it is cut: wall tops just below the cut, inner faces above it to be seen while it opens', () => {
    const s = spec({ ruin: 0 });
    const { solid } = buildBuilding(s, kit);
    const [pos, nrm, surf] = [solid.getAttribute('position'), solid.getAttribute('normal'), solid.getAttribute('surf')];
    expect(BUILDING_ART.roomH).toBeLessThan(CUTAWAY.low);
    expect(BUILDING_ART.roomH).toBeGreaterThan(CUTAWAY.low - 0.05);
    // No window is cut through: the plan stands on whole sills.
    expect(CUTAWAY.low).toBeLessThan(BUILDING_ART.streetSill);
    let tops = 0;
    let inside = 0;
    for (let i = 0; i < pos.count; i++) {
      if (nrm.getY(i) > 0.99 && Math.abs(pos.getY(i) - BUILDING_ART.roomH) < 1e-5) tops++;
      if (!(surf.getY(i) & 128) && surf.getZ(i) > 0 && surf.getX(i) === LAYER.inner && Math.abs(nrm.getY(i)) < 0.1) {
        inside++;
        expect(pos.getX(i) * nrm.getX(i) + pos.getZ(i) * nrm.getZ(i)).toBeLessThan(0);
      }
    }
    expect(tops).toBeGreaterThanOrEqual(16);
    expect(inside).toBeGreaterThan(100);
  });

  it('keeps the wall tops behind the shop fronts the cut goes through, where they would stand out as a ledge', () => {
    const s = spec({ style: 'shop', ruin: 0 });
    const { solid } = buildBuilding(s, kit);
    const [pos, nrm] = [solid.getAttribute('position'), solid.getAttribute('normal')];
    const depths = new Set<number>();
    for (let i = 0; i < pos.count; i++) {
      if (nrm.getY(i) < 0.99 || Math.abs(pos.getY(i) - BUILDING_ART.roomH) > 1e-5) continue;
      const back = s.d / 2 - pos.getZ(i);
      if (s.front === 2 && back < BUILDING_ART.wall - 0.01) depths.add(Math.round(back * 100));
    }
    // At the face of the wall between the shops, set back with the glass in them.
    expect([...depths].sort((a, b) => a - b)).toEqual([0, Math.round(BUILDING_ART.frontRecess * 100)]);
  });

  it('covers its whole footprint with room floors and wall tops, clear of the ground, so an open building shows no hole in the world', () => {
    for (const style of ['shop', 'apartment', 'tower'] as const) {
      const one = { x: 0, z: 0, w: 12, d: 16, floors: style === 'shop' ? 2 : 6, style, ruin: 0.5, front: 2 as const, seed: 9 };
      const { solid } = buildBuilding(one, kit);
      const pos = solid.getAttribute('position');
      const nrm = solid.getAttribute('normal');
      const idx = solid.getIndex()!;
      let area = 0;
      const p = [new Vector3(), new Vector3(), new Vector3()] as const;
      for (let i = 0; i < idx.count; i += 3) {
        const at = [0, 1, 2].map((k) => idx.getX(i + k));
        if (at.some((v) => Math.abs(nrm.getY(v)) < 0.99 || (Math.abs(pos.getY(v) - BUILDING_ART.roomY) > 1e-5 && Math.abs(pos.getY(v) - BUILDING_ART.roomH) > 1e-5))) continue;
        p.forEach((v, k) => v.fromBufferAttribute(pos, at[k]!));
        area += p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).length() / 2;
      }
      // The rooms' floors and the tops of the walls between them.
      expect(area).toBeGreaterThan(one.w * one.d * 0.94);
    }
  });
});
