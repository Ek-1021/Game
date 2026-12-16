import { describe, expect, it } from 'vitest';
import { Rng, hash2 } from '../../src/core/rng';

describe('Rng', () => {
  it('produces the same sequence for the same seed', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const sa = Array.from({ length: 100 }, () => a.next());
    const sb = Array.from({ length: 100 }, () => b.next());
    expect(sa).toEqual(sb);
    expect(sa.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it('int(a, b) is inclusive on both ends and never escapes the range', () => {
    const r = new Rng(7);
    const seen = new Set<number>();
    for (let i = 0; i < 10_000; i++) seen.add(r.int(1, 3));
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  it('weightedIndex follows the weights', () => {
    const r = new Rng(3);
    let zeros = 0;
    const n = 20_000;
    for (let i = 0; i < n; i++) if (r.weightedIndex([3, 1]) === 0) zeros++;
    expect(Math.abs(zeros / n - 0.75)).toBeLessThan(0.02);
  });

  it('fork gives an independent but deterministic stream', () => {
    const a = new Rng(5).fork(11);
    const b = new Rng(5).fork(11);
    const c = new Rng(5).fork(12);
    expect(a.next()).toBe(b.next());
    expect(new Rng(5).fork(11).next()).not.toBe(c.next());
  });
});

describe('hash2', () => {
  it('is deterministic and order sensitive', () => {
    expect(hash2(1, 2, 7)).toBe(hash2(1, 2, 7));
    expect(hash2(1, 2, 7)).not.toBe(hash2(2, 1, 7));
    expect(hash2(-3, 4, 7)).not.toBe(hash2(3, 4, 7));
  });
});
