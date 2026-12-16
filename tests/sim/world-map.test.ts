import { describe, expect, it } from 'vitest';
import { Cell } from '../../src/sim/city-layout';
import { WorldMap } from '../../src/sim/world-map';

const SEED = 1234;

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

  it('blocks line of sight through Tall cells but not through Low cells', () => {
    const map = new WorldMap(SEED);
    const t = findCell(map, Cell.Tall);
    // a horizontal line straight through the tall cell
    expect(map.lineOfSight(t.x - 0.01 + 0.5 - 0.6, t.z + 0.5, t.x + 0.5 + 0.6, t.z + 0.5)).toBe(false);
    const l = findCell(map, Cell.Low);
    const leftOk = map.cell(l.x - 0.5, l.z + 0.5) !== Cell.Tall;
    const rightOk = map.cell(l.x + 1.5, l.z + 0.5) !== Cell.Tall;
    if (leftOk && rightOk) expect(map.lineOfSight(l.x - 0.4, l.z + 0.5, l.x + 1.4, l.z + 0.5)).toBe(true);
  });

  it('reports where a shot first enters a Tall cell', () => {
    const map = new WorldMap(SEED);
    const t = findCell(map, Cell.Tall);
    // Start 2 m west of the tall cell's west face, inside open or low ground.
    const ax = t.x - 2;
    const az = t.z + 0.5;
    const clearRun = [1, 2].every((k) => map.cell(t.x - k + 0.5, az) !== Cell.Tall);
    if (clearRun) {
      const f = map.shotBlockedAt(ax, az, t.x + 2, az);
      expect(f).toBeCloseTo(0.5, 6); // the face at x = t.x is halfway along the 4 m segment
    }
    expect(map.shotBlockedAt(16, 20, 24, 20)).toBe(Infinity);
  });

  it('has clear line of sight across the open start plaza', () => {
    const map = new WorldMap(SEED);
    expect(map.lineOfSight(16, 20, 24, 20)).toBe(true);
  });

  it('pushes a circle out of a blocked cell', () => {
    const map = new WorldMap(SEED);
    const t = findCell(map, Cell.Tall);
    const p = { x: t.x + 0.5, z: t.z + 0.5 };
    for (let i = 0; i < 8; i++) map.resolveCircle(p, 0.4);
    expect(map.isWalkable(p.x, p.z)).toBe(true);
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
