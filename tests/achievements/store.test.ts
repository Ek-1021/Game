import { describe, expect, it, vi } from 'vitest';
import { ACHIEVEMENTS } from '../../src/achievements/definitions';
import { ACHIEVEMENTS_KEY, AchievementStore, noGains, progressOf, sanitizeAchievements, type Gains } from '../../src/achievements/store';
import { memoryStorage } from './memory-storage';

function gains(g: { unlocked?: Gains['unlocked']; lifetime?: Partial<Gains['lifetime']> }): Gains {
  const none = noGains();
  return { unlocked: g.unlocked ?? {}, lifetime: { ...none.lifetime, ...g.lifetime } };
}

describe('AchievementStore', () => {
  it('keeps what was earned, with its first date, and adds up the counters', () => {
    const storage = memoryStorage();
    const a = new AchievementStore(storage);
    a.add(gains({ unlocked: { firstKill: 100 }, lifetime: { kills: 3, walked: 2.5, loot: ['heal'], guns: ['pistol'] } }));
    a.add(gains({ unlocked: { firstKill: 900, crate: 900 }, lifetime: { kills: 4, crates: 1, loot: ['magnet', 'heal'] } }));
    const again = new AchievementStore(storage).get();
    expect(again.unlocked).toEqual({ firstKill: 100, crate: 900 });
    expect(again.lifetime).toMatchObject({ kills: 7, crates: 1, walked: 2.5, guns: ['pistol'] });
    expect([...again.lifetime.loot].sort()).toEqual(['heal', 'magnet']);
  });

  it('two tabs lose nothing of each other', () => {
    const storage = memoryStorage();
    const a = new AchievementStore(storage);
    const b = new AchievementStore(storage);
    a.add(gains({ unlocked: { firstKill: 1 }, lifetime: { kills: 5 } }));
    b.add(gains({ unlocked: { crate: 2 }, lifetime: { kills: 6 } }));
    expect(b.get()).toMatchObject({ unlocked: { firstKill: 1, crate: 2 }, lifetime: { kills: 11 } });
  });

  it('forgets everything on a reset', () => {
    const storage = memoryStorage();
    const s = new AchievementStore(storage);
    const seen = vi.fn();
    s.subscribe(seen);
    s.add(gains({ unlocked: { firstKill: 1 }, lifetime: { kills: 5, challenges: ['marathon'] } }));
    s.reset();
    expect(seen).toHaveBeenCalledTimes(2);
    expect(s.get()).toEqual(sanitizeAchievements(null));
    expect(new AchievementStore(storage).get()).toEqual(sanitizeAchievements(null));
  });

  it('works for as long as the page is open without storage, with a full one and with a blocked one', () => {
    const refuse = (): never => {
      throw new Error('blocked');
    };
    const full = { ...memoryStorage(), setItem: refuse };
    for (const storage of [null, full, { getItem: refuse, setItem: refuse, removeItem: refuse }]) {
      const s = new AchievementStore(storage);
      s.add(gains({ unlocked: { firstKill: 1 }, lifetime: { kills: 2 } }));
      s.add(gains({ lifetime: { kills: 2 } }));
      expect(s.get()).toMatchObject({ unlocked: { firstKill: 1 }, lifetime: { kills: 4 } });
      s.reset();
      expect(s.get().lifetime.kills).toBe(0);
    }
  });

  it('takes whatever is in the storage and keeps only what makes sense', () => {
    expect(sanitizeAchievements('x')).toEqual(sanitizeAchievements(undefined));
    const odd = sanitizeAchievements({
      unlocked: { firstKill: 5, crate: 'yes', nothing: 5, rush: -1, dodge: Infinity, statue: 1e300 },
      lifetime: { kills: 3.9, crates: -4, walked: NaN, loot: ['heal', 'heal', 'gold'], guns: 'pistol', challenges: [null, 'marathon'] },
    });
    expect(odd.unlocked).toEqual({ firstKill: 5 });
    expect(odd.lifetime).toEqual({ kills: 3, crates: 0, walked: 0, loot: ['heal'], attachments: [], guns: [], challenges: ['marathon'] });
    const storage = memoryStorage();
    storage.setItem(ACHIEVEMENTS_KEY, '{broken');
    expect(new AchievementStore(storage).get()).toEqual(sanitizeAchievements(null));
  });
});

describe('progressOf', () => {
  it('tells how far a counted one is, never past its goal, and nothing for the others', () => {
    const data = sanitizeAchievements({ unlocked: { firstKill: 1, all: 1 }, lifetime: { kills: 1e9, crates: 7, walked: 1234.5, guns: ['pistol'] } });
    const goal = ACHIEVEMENTS.find((a) => a.id === 'kills')!.counts!.goal;
    expect(progressOf('kills', data)).toEqual({ have: goal, goal });
    expect(progressOf('crates', data)!.have).toBe(7);
    expect(progressOf('longWalk', data)!.have).toBe(1234);
    expect(progressOf('allGuns', data)!.have).toBe(1);
    expect(progressOf('all', data)!.have).toBe(1);
    expect(progressOf('firstKill', data)).toBeNull();
  });
});
