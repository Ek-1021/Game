import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE, Cell, generateChunk, localIndex } from '../../src/sim/city-layout';
import { bounds, distanceTo, propColliders } from '../../src/sim/colliders';

const SEED = 1234;

describe('generateChunk', () => {
  it('is deterministic for the same seed and coordinates', () => {
    const a = generateChunk(3, -2, SEED);
    const b = generateChunk(3, -2, SEED);
    expect(Array.from(a.cells)).toEqual(Array.from(b.cells));
    expect(a.props).toEqual(b.props);
    expect(a.buildings).toEqual(b.buildings);
    expect(a.kind).toBe(b.kind);
  });

  it('differs between chunks', () => {
    const sig = (cx: number, cz: number) => {
      const c = generateChunk(cx, cz, SEED);
      return `${c.kind}:${c.props.length}:${c.buildings.length}:${Array.from(c.cells).join('')}`;
    };
    const set = new Set([sig(1, 0), sig(2, 0), sig(0, 1), sig(5, 5), sig(-3, 2)]);
    expect(set.size).toBeGreaterThan(3);
  });

  it('makes the start chunk an open plaza with a free centre', () => {
    const c = generateChunk(0, 0, SEED);
    expect(c.kind).toBe('plaza');
    for (let z = 15; z < 25; z++) {
      for (let x = 15; x < 25; x++) expect(c.cells[localIndex(x, z)]).toBe(Cell.Walk);
    }
  });

  it('keeps asphalt bands free of building cells', () => {
    for (let cx = -3; cx <= 3; cx++) {
      for (let cz = -3; cz <= 3; cz++) {
        const c = generateChunk(cx, cz, SEED);
        for (const b of c.buildings) {
          const lx0 = b.x - b.w / 2 - cx * CHUNK_SIZE;
          const lz0 = b.z - b.d / 2 - cz * CHUNK_SIZE;
          expect(lx0).toBeGreaterThanOrEqual(6);
          expect(lz0).toBeGreaterThanOrEqual(6);
          expect(lx0 + b.w).toBeLessThanOrEqual(34);
          expect(lz0 + b.d).toBeLessThanOrEqual(34);
        }
      }
    }
  });

  it('marks building footprints as Tall', () => {
    let checked = 0;
    for (let cx = -4; cx <= 4 && checked < 5; cx++) {
      for (let cz = -4; cz <= 4 && checked < 5; cz++) {
        const c = generateChunk(cx, cz, SEED);
        for (const b of c.buildings) {
          const lx = Math.floor(b.x - cx * CHUNK_SIZE);
          const lz = Math.floor(b.z - cz * CHUNK_SIZE);
          expect(c.cells[localIndex(lx, lz)]).toBe(Cell.Tall);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('produces every block kind somewhere in a 9×9 area', () => {
    const kinds = new Set<string>();
    for (let cx = -4; cx <= 4; cx++) for (let cz = -4; cz <= 4; cz++) kinds.add(generateChunk(cx, cz, SEED).kind);
    expect([...kinds].sort()).toEqual(['buildings', 'camp', 'park', 'parking', 'plaza', 'rubble']);
  });

  it('records each rubble pile footprint size in its scale so the model can match it', () => {
    let piles = 0;
    for (let cz = -4; cz <= 4; cz++) {
      for (let cx = -4; cx <= 4; cx++) {
        for (const p of generateChunk(cx, cz, SEED).props) {
          if (p.type !== 'rubblePile') continue;
          piles++;
          expect(p.scale).toBeGreaterThanOrEqual(1.4);
          expect(p.scale).toBeLessThanOrEqual(3.4);
        }
      }
    }
    expect(piles).toBeGreaterThan(10);
  });

  it('uses lamp variant 2 (post top) where the light sits on the pole, arm lamps elsewhere', () => {
    for (let cz = -3; cz <= 3; cz++) {
      for (let cx = -3; cx <= 3; cx++) {
        const c = generateChunk(cx, cz, SEED);
        for (const p of c.props) {
          if (p.type !== 'streetlight') continue;
          const onPole = c.lights.some((l) => l.kind === 'street' && Math.hypot(l.x - p.x, l.z - p.z) < 0.01);
          expect(p.variant === 2).toBe(onPole);
        }
      }
    }
  });
});

describe('chunk colliders', () => {
  it('keep every collider inside its own chunk, so the map finds it from that chunk', () => {
    let total = 0;
    for (let cz = -4; cz <= 4; cz++) {
      for (let cx = -4; cx <= 4; cx++) {
        const c = generateChunk(cx, cz, 99);
        const x0 = cx * CHUNK_SIZE;
        const z0 = cz * CHUNK_SIZE;
        for (const col of c.colliders) {
          const [ax, az, bx, bz] = bounds(col);
          expect(ax, `chunk ${cx},${cz}`).toBeGreaterThanOrEqual(x0 - 1e-9);
          expect(az, `chunk ${cx},${cz}`).toBeGreaterThanOrEqual(z0 - 1e-9);
          expect(bx, `chunk ${cx},${cz}`).toBeLessThanOrEqual(x0 + CHUNK_SIZE + 1e-9);
          expect(bz, `chunk ${cx},${cz}`).toBeLessThanOrEqual(z0 + CHUNK_SIZE + 1e-9);
        }
        // The props the renderer draws sit where their colliders are.
        const fresh = c.props.flatMap((p) => propColliders(p));
        expect(fresh.length + c.buildings.length).toBe(c.colliders.length);
        for (const [i, f] of fresh.entries()) {
          const col = c.colliders[i]!;
          expect(f.x).toBeCloseTo(col.x, 9);
          expect(f.z).toBeCloseTo(col.z, 9);
        }
        total += c.colliders.length;
      }
    }
    expect(total).toBeGreaterThan(500);
  });

  it('lists each collider in every cell it touches and blocks those cells for walkers', () => {
    const c = generateChunk(1, 0, 7);
    for (const [ci, col] of c.colliders.entries()) {
      const [ax, az, bx, bz] = bounds(col);
      for (let lz = Math.max(0, Math.floor(az - c.cz * CHUNK_SIZE)); lz <= Math.min(CHUNK_SIZE - 1, Math.floor(bz - c.cz * CHUNK_SIZE)); lz++) {
        for (let lx = Math.max(0, Math.floor(ax - c.cx * CHUNK_SIZE)); lx <= Math.min(CHUNK_SIZE - 1, Math.floor(bx - c.cx * CHUNK_SIZE)); lx++) {
          const wx = c.cx * CHUNK_SIZE + lx + 0.5;
          const wz = c.cz * CHUNK_SIZE + lz + 0.5;
          if (distanceTo(col, wx, wz) > 0) continue; // only cells whose centre it covers, which it surely touches
          const i = localIndex(lx, lz);
          const listed = Array.from(c.cellItems.subarray(c.cellStart[i]!, c.cellStart[i + 1]!));
          expect(listed).toContain(ci);
          expect(c.blocked[i]).toBe(1);
        }
      }
    }
  });
});
