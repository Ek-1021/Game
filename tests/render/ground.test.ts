import { describe, expect, it } from 'vitest';
import { buildGround, groundHeightAt, SIDEWALK_Y } from '../../src/render/art/ground';
import { type BlockKind, generateChunk } from '../../src/sim/city-layout';

const SEED = 20261216;

/** First chunk of a block kind near the origin. */
function chunkOf(kind: BlockKind) {
  for (let r = 0; r < 12; r++) {
    for (let cx = -r; cx <= r; cx++) {
      for (let cz = -r; cz <= r; cz++) {
        const layout = generateChunk(cx, cz, SEED);
        if (layout.kind === kind) return layout;
      }
    }
  }
  throw new Error(`no ${kind} chunk`);
}

const onRoad = (l: number) => l < 4 || l > 36;

describe('groundHeightAt', () => {
  it('is 0 on asphalt and raised inside the curbs, in any chunk', () => {
    expect(groundHeightAt(2, 20)).toBe(0);
    expect(groundHeightAt(20, 38)).toBe(0);
    expect(groundHeightAt(5, 20)).toBe(SIDEWALK_Y);
    expect(groundHeightAt(20, 20)).toBe(SIDEWALK_Y);
    expect(groundHeightAt(-1, 20)).toBe(0);
    expect(groundHeightAt(-20, -20)).toBe(SIDEWALK_Y);
    expect(groundHeightAt(-37.5, -20)).toBe(0);
  });
});

describe('buildGround', () => {
  it('covers its chunk in chunk-local space, flat on the ground', () => {
    for (const [cx, cz] of [
      [0, 0],
      [3, -2],
      [-5, 7],
    ]) {
      const layout = generateChunk(cx!, cz!, SEED);
      const g = buildGround(layout);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        expect(p.getX(i)).toBeGreaterThanOrEqual(-0.1);
        expect(p.getX(i)).toBeLessThanOrEqual(40.1);
        expect(p.getZ(i)).toBeGreaterThanOrEqual(-0.1);
        expect(p.getZ(i)).toBeLessThanOrEqual(40.1);
        expect(p.getY(i)).toBeGreaterThanOrEqual(0);
        expect(p.getY(i)).toBeLessThanOrEqual(0.45);
      }
      for (const a of ['normal', 'color', 'glow']) expect(g.getAttribute(a)).toBeDefined();
    }
  });

  it('leaves no ground under building footprints', () => {
    let checked = 0;
    for (let cx = 1; cx < 8; cx++) {
      const layout = generateChunk(cx, 2, SEED);
      if (layout.buildings.length === 0) continue;
      const g = buildGround(layout);
      const p = g.getAttribute('position');
      for (const b of layout.buildings) {
        const lx = b.x - cx * 40;
        const lz = b.z - 2 * 40;
        for (let i = 0; i < p.count; i += 3) {
          const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
          const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
          const inside = Math.abs(x - lx) < b.w / 2 - 0.6 && Math.abs(z - lz) < b.d / 2 - 0.6;
          expect(inside).toBe(false);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('darkens the ground at the foot of tall things', () => {
    let cx = 1;
    while (generateChunk(cx, 2, SEED).buildings.length === 0) cx++;
    const layout = generateChunk(cx, 2, SEED);
    // Same chunk with nothing standing on it: the only difference is the occupancy.
    const bare = { ...layout, cells: new Uint8Array(layout.cells.length) };
    const lit = buildGround(bare).getAttribute('color');
    const g = buildGround(layout);
    const p = g.getAttribute('position');
    const c = g.getAttribute('color');
    expect(c.count).toBe(lit.count);
    let darker = 0;
    for (let i = 0; i < p.count; i++) {
      const x = Math.round(p.getX(i));
      const z = Math.round(p.getZ(i));
      if (x < 1 || z < 1 || x > 39 || z > 39) continue;
      const touchesTall = [layout.cells[(z - 1) * 40 + x - 1], layout.cells[(z - 1) * 40 + x], layout.cells[z * 40 + x - 1], layout.cells[z * 40 + x]].includes(2);
      if (!touchesTall) continue;
      const a = c.getX(i) + c.getY(i) + c.getZ(i);
      const b = lit.getX(i) + lit.getY(i) + lit.getZ(i);
      expect(a).toBeLessThanOrEqual(b + 1e-6);
      if (a < b * 0.92) darker++;
    }
    expect(darker).toBeGreaterThan(10);
  });

  it('keeps paved blocks flat and gives unpaved ground low relief (debris chips, weed tufts)', () => {
    for (const kind of ['plaza', 'buildings', 'parking'] as const) {
      const p = buildGround(chunkOf(kind)).getAttribute('position');
      for (let i = 0; i < p.count; i++) expect(p.getY(i)).toBeLessThanOrEqual(SIDEWALK_Y + 0.02);
    }
    const p = buildGround(chunkOf('rubble')).getAttribute('position');
    let raised = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > SIDEWALK_Y + 0.03) raised++;
    expect(raised).toBeGreaterThan(150);
  });

  it('gives each paving slab its own tone, so slab edges read on plazas and sidewalks', () => {
    const layout = chunkOf('plaza');
    const g = buildGround({ ...layout, cells: new Uint8Array(layout.cells.length) });
    const p = g.getAttribute('position');
    const c = g.getAttribute('color');
    const seen = new Map<string, number>();
    let plazaEdges = 0;
    let sidewalkEdges = 0;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i) - SIDEWALK_Y) > 1e-6) continue;
      const x = p.getX(i);
      const z = p.getZ(i);
      const key = `${x.toFixed(3)},${z.toFixed(3)}`;
      const lum = c.getX(i) + c.getY(i) + c.getZ(i);
      const other = seen.get(key);
      if (other === undefined) {
        seen.set(key, lum);
        continue;
      }
      if (Math.abs(other - lum) < 0.01 * Math.max(other, lum)) continue;
      if (x > 6 && x < 34 && z > 6 && z < 34) plazaEdges++;
      else sidewalkEdges++;
    }
    expect(plazaEdges).toBeGreaterThan(60);
    expect(sidewalkEdges).toBeGreaterThan(20);
  });

  it('wears the asphalt with repair patches and oil stains laid just above it', () => {
    for (const kind of ['buildings', 'park', 'rubble'] as const) {
      const g = buildGround(chunkOf(kind));
      const p = g.getAttribute('position');
      let worn = 0;
      for (let i = 0; i < p.count; i += 3) {
        const y = p.getY(i);
        if (y > 0.001 && y < 0.0055 && (onRoad(p.getX(i)) || onRoad(p.getZ(i)))) worn++;
      }
      expect(worn).toBeGreaterThan(12);
    }
  });

  it('keeps road-level marks on the asphalt and paving marks inside the curbs', () => {
    for (const kind of ['buildings', 'park', 'plaza', 'parking', 'rubble'] as const) {
      const p = buildGround(chunkOf(kind)).getAttribute('position');
      for (let i = 0; i < p.count; i += 3) {
        // Triangle centroid: curb faces straddle both levels, so test where each mark sits.
        const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
        const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
        const y = Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2));
        const road = onRoad(x) || onRoad(z);
        if (y > 0.0005 && y < 0.02) expect(road).toBe(true);
        if (y > SIDEWALK_Y + 0.0005) expect(road).toBe(false);
      }
    }
  });

  it('is deterministic', () => {
    const a = buildGround(generateChunk(2, 3, SEED));
    const b = buildGround(generateChunk(2, 3, SEED));
    expect(Array.from(a.getAttribute('color').array)).toEqual(Array.from(b.getAttribute('color').array));
  });
});
