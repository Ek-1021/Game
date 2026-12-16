import { describe, expect, it } from 'vitest';
import { addXp, xpToNext } from '../../src/sim/leveling';

describe('leveling', () => {
  it('follows 5 + 3(L-1)', () => {
    expect(xpToNext(1)).toBe(5);
    expect(xpToNext(2)).toBe(8);
    expect(xpToNext(10)).toBe(32);
  });
  it('can gain several levels at once and keeps the remainder', () => {
    const s = { level: 1, xp: 0 };
    expect(addXp(s, 13)).toBe(2);
    expect(s).toEqual({ level: 3, xp: 0 });
    expect(addXp(s, 4)).toBe(0);
    expect(s).toEqual({ level: 3, xp: 4 });
    expect(addXp(s, 8)).toBe(1);
    expect(s).toEqual({ level: 4, xp: 1 });
  });
});
