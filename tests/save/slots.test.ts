import { describe, expect, it } from 'vitest';
import { readSlot, SlotFile, slotKey, SLOTS, writeSlot } from '../../src/save/slots';
import { addTotals, favouriteGun, noTotals, sanitizeTotals, StatsStore, STATS_KEY, totalKills } from '../../src/save/stats';
import { memoryStorage } from '../achievements/memory-storage';

describe('the three saves', () => {
  it('keep the first one where the game kept everything before there were three', () => {
    expect(SLOTS.map((s) => slotKey('k', s))).toEqual(['k', 'k.2', 'k.3']);
  });

  it('remember which one was played last, and start with the first', () => {
    const storage = memoryStorage();
    expect(readSlot(storage)).toBe(1);
    writeSlot(storage, 3);
    expect(readSlot(storage)).toBe(3);
    storage.setItem('son-nobet.slot.v1', '9');
    expect(readSlot(storage)).toBe(1);
    expect(readSlot(null)).toBe(1);
  });

  it('never see each other’s files', () => {
    const f = new SlotFile(memoryStorage(), 'k');
    f.write(1, { a: 1 });
    f.write(2, { a: 2 });
    expect([f.read(1), f.read(2), f.read(3)]).toEqual([{ a: 1 }, { a: 2 }, null]);
    f.erase(1);
    expect([f.read(1), f.read(2)]).toEqual([null, { a: 2 }]);
  });

  it('go on in memory when the storage is full, with what it still held', () => {
    const storage = memoryStorage();
    const f = new SlotFile(storage, 'k');
    f.write(1, { a: 1 });
    f.write(2, { a: 2 });
    storage.setItem = () => {
      throw new Error('full');
    };
    const value = { a: 3 };
    f.write(2, value);
    value.a = 9;
    expect([f.read(1), f.read(2)]).toEqual([{ a: 1 }, { a: 3 }]);
    f.erase(2);
    expect(f.read(2)).toBeNull();
  });
});

describe('the statistics', () => {
  it('add up, and keep the best of one run', () => {
    const a = noTotals();
    const b = noTotals();
    Object.assign(a.sums, { runs: 1, damageDealt: 10 });
    Object.assign(b.sums, { runs: 2, damageDealt: 5 });
    a.kills.walker = 3;
    b.kills.tank = 4;
    a.best.time = 100;
    b.best.time = 90;
    b.best.level = 7;
    const t = addTotals(a, b);
    expect(t.sums).toMatchObject({ runs: 3, damageDealt: 15 });
    expect(totalKills(t)).toBe(7);
    expect(t.best).toEqual({ time: 100, kills: 0, level: 7 });
  });

  it('name the gun held longest, and none before there is one', () => {
    const t = noTotals();
    expect(favouriteGun(t)).toBeNull();
    t.gunSec.pistol = 5;
    t.gunSec.shotgun = 9;
    expect(favouriteGun(t)).toBe('shotgun');
  });

  it('take whatever is in the storage and keep only what makes sense', () => {
    expect(sanitizeTotals('x')).toEqual(noTotals());
    const odd = sanitizeTotals({ sums: { runs: 4, wins: -1, xp: 'many', gold: 5 }, kills: { walker: NaN, tank: 2 }, best: null });
    expect(odd.sums).toEqual({ ...noTotals().sums, runs: 4 });
    expect(odd.kills).toEqual({ ...noTotals().kills, tank: 2 });
    const storage = memoryStorage();
    storage.setItem(STATS_KEY, '{broken');
    expect(new StatsStore(new SlotFile(storage, STATS_KEY), 1).get()).toEqual(noTotals());
  });
});
