import { describe, expect, it } from 'vitest';
import { BUILDING_OVERHANG, level } from '../../src/sim/colliders';
import { Cell, type BuildingSpec } from '../../src/sim/city-layout';
import { WorldMap } from '../../src/sim/world-map';

const SEED = 1234;

/** A building near the origin. */
function findBuilding(map: WorldMap): BuildingSpec {
  for (let cz = -1; cz <= 2; cz++) for (let cx = -1; cx <= 2; cx++) for (const b of map.chunk(cx, cz).buildings) return b;
  throw new Error('no building');
}

/** Finds a world cell of the requested type near the origin. */
function findCell(map: WorldMap, type: Cell): { x: number; z: number } {
  for (let z = -60; z < 100; z++) for (let x = -60; x < 100; x++) if (map.cell(x + 0.5, z + 0.5) === type) return { x, z };
  throw new Error('no such cell');
}

describe('WorldMap', () => {
  it('reads cells across chunk borders, including negative coordinates', () => {
    const map = new WorldMap(SEED);
    expect(map.cell(20.5, 20.5)).toBe(Cell.Walk);
    expect([Cell.Walk, Cell.Low, Cell.Tall]).toContain(map.cell(-0.5, -0.5));
    expect([Cell.Walk, Cell.Low, Cell.Tall]).toContain(map.cell(-81.2, 39.9));
  });

  it('stops a shot at the wall of a building, at any height below its roof', () => {
    const map = new WorldMap(SEED);
    const b = findBuilding(map);
    const face = b.x - b.w / 2 - BUILDING_OVERHANG;
    for (const h of [0, 1.34, 3]) {
      const f = map.shotBlockedAt(face - 2, b.z, face + 2, b.z, level(h));
      expect(f).toBeCloseTo(0.5, 6); // the face is halfway along the 4 m segment
    }
    expect(map.lineOfSight(face - 2, b.z, face + 2, b.z, 1.34)).toBe(false);
  });

  it('has clear line of sight across the open start plaza', () => {
    const map = new WorldMap(SEED);
    expect(map.lineOfSight(16, 20, 24, 20)).toBe(true);
  });

  it('pushes a circle out of a building it stands in', () => {
    const map = new WorldMap(SEED);
    const b = findBuilding(map);
    const p = { x: b.x + b.w / 2 - 0.3, z: b.z };
    expect(map.resolveCircle(p, 0.4)).toBe(true);
    expect(map.blockedAt(p.x, p.z, 0.4 - 1e-6)).toBe(false);
    expect(p.x).toBeCloseTo(b.x + b.w / 2 + BUILDING_OVERHANG + 0.4, 6);
  });

  it('leaves a circle in open space untouched', () => {
    const map = new WorldMap(SEED);
    const p = { x: 20, z: 20 };
    expect(map.resolveCircle(p, 0.4)).toBe(false);
    expect(p).toEqual({ x: 20, z: 20 });
  });

  it('finds a walkable spot near a blocked one', () => {
    const map = new WorldMap(SEED);
    const t = findCell(map, Cell.Tall);
    const w = map.findWalkableNear(t.x + 0.5, t.z + 0.5, 20);
    expect(w).not.toBeNull();
    expect(map.isWalkable(w!.x, w!.z)).toBe(true);
  });

  it('prunes far chunks but regenerates them identically', () => {
    const map = new WorldMap(SEED);
    const before = map.cell(500.5, 500.5);
    map.prune(0, 0, 2);
    expect(map.loadedChunkCount()).toBeLessThan(5);
    expect(map.cell(500.5, 500.5)).toBe(before);
  });
});
