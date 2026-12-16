import { describe, expect, it } from 'vitest';
import { SpatialHash } from '../../src/sim/spatial-hash';

describe('SpatialHash', () => {
  it('returns items within the radius and not the ones outside', () => {
    const h = new SpatialHash(2);
    h.insert(0, 0, 0);
    h.insert(1, 1.5, 0);
    h.insert(2, 3.2, 0);
    h.insert(3, -10, -10);
    const out = h.query(0, 0, 2, []).sort();
    expect(out).toEqual([0, 1]);
  });

  it('works across negative coordinates and after clear()', () => {
    const h = new SpatialHash(2);
    h.insert(5, -3.1, -0.1);
    expect(h.query(-3, 0, 0.5, [])).toEqual([5]);
    h.clear();
    expect(h.query(-3, 0, 0.5, [])).toEqual([]);
  });
});
