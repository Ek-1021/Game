import { describe, expect, it } from 'vitest';
import { type Collider, distanceTo } from '../../src/sim/colliders';
import { CHUNK_SIZE } from '../../src/sim/city-layout';
import { WorldMap } from '../../src/sim/world-map';
import { colliderOutline, collidersNear, OUTLINE_GROUND_Y } from '../../src/render/debug-colliders';

function shape(round: boolean, rotDeg: number, top: number): Collider {
  const a = (rotDeg * Math.PI) / 180;
  return { round, x: 3, z: -2, hx: 1.2, hz: 0.5, r: round ? 0.7 : Math.hypot(1.2, 0.5), cos: Math.cos(a), sin: Math.sin(a), top, stamp: 0 };
}

/** Sum of segment lengths lying at height y (segments are vertex pairs). */
function ringLength(pos: number[], y: number): number {
  let len = 0;
  for (let i = 0; i < pos.length; i += 6) {
    if (Math.abs((pos[i + 1] as number) - y) > 1e-9 || Math.abs((pos[i + 4] as number) - y) > 1e-9) continue;
    len += Math.hypot((pos[i + 3] as number) - (pos[i] as number), (pos[i + 5] as number) - (pos[i + 2] as number));
  }
  return len;
}

describe('collider outline (debug drawing)', () => {
  for (const c of [shape(false, 30, 1.4), shape(true, 0, 0.9)]) {
    it(`draws a ${c.round ? 'circle' : 'turned box'} on its own outline, at the ground and at its top`, () => {
      const pos: number[] = [];
      colliderOutline(c, pos);
      expect(pos.length % 6).toBe(0);
      expect(pos.length).toBeGreaterThan(0);
      for (let i = 0; i < pos.length; i += 3) {
        expect(Math.abs(distanceTo(c, pos[i] as number, pos[i + 2] as number))).toBeLessThan(1e-9);
        const y = pos[i + 1] as number;
        expect(Math.abs(y - OUTLINE_GROUND_Y) < 1e-9 || Math.abs(y - c.top) < 1e-9).toBe(true);
      }
      // Closed rings: a box's perimeter exactly, a circle's within the polygon's shortfall.
      const perimeter = c.round ? 2 * Math.PI * c.r : 4 * (c.hx + c.hz);
      for (const y of [OUTLINE_GROUND_Y, c.top]) {
        expect(ringLength(pos, y)).toBeLessThanOrEqual(perimeter + 1e-9);
        expect(ringLength(pos, y)).toBeGreaterThan(perimeter * 0.98);
      }
    });
  }
});

describe('colliders near a point', () => {
  it('lists each nearby collider once, and none farther than asked', () => {
    const map = new WorldMap(99);
    const x = 30;
    const z = -10;
    const r = 25;
    const found = collidersNear(map, x, z, r);
    expect(found.length).toBeGreaterThan(10);
    expect(new Set(found).size).toBe(found.length);
    for (const c of found) expect(Math.hypot(c.x - x, c.z - z) - c.r).toBeLessThanOrEqual(r);
    // Every collider of the chunks around that reaches the circle is listed.
    const want = new Set<Collider>();
    for (let cz = Math.floor((z - r) / CHUNK_SIZE); cz <= Math.floor((z + r) / CHUNK_SIZE); cz++) {
      for (let cx = Math.floor((x - r) / CHUNK_SIZE); cx <= Math.floor((x + r) / CHUNK_SIZE); cx++) {
        for (const c of map.chunk(cx, cz).colliders) if (Math.hypot(c.x - x, c.z - z) - c.r <= r) want.add(c);
      }
    }
    expect(new Set(found)).toEqual(want);
  });
});
