import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_GROUPS, ACHIEVEMENT_IDS, ACHIEVEMENTS, achievement, isAchievementId } from '../../src/achievements/definitions';
import { ATTACHMENT_IDS, CHALLENGE_IDS, DIFFICULTY_IDS, ENEMY_KINDS, LOOT_KINDS, WEAPON_IDS } from '../../src/config/balance';

const goal = (id: Parameters<typeof achievement>[0]) => achievement(id).counts?.goal;

describe('the list of achievements', () => {
  it('names each once, in a group, with an id that fits the counter', () => {
    expect(new Set(ACHIEVEMENT_IDS).size).toBe(ACHIEVEMENT_IDS.length);
    for (const a of ACHIEVEMENTS) {
      expect(a.id).toMatch(/^\w{1,32}$/);
      expect(ACHIEVEMENT_GROUPS).toContain(a.group);
      expect(achievement(a.id)).toBe(a);
    }
    for (const g of ACHIEVEMENT_GROUPS) expect(ACHIEVEMENTS.some((a) => a.group === g)).toBe(true);
  });

  it('has one for each challenge and each difficulty, and one for each kind of zombie (the first is a Walker)', () => {
    const all = (field: 'challenge' | 'difficulty' | 'kind') => ACHIEVEMENTS.map((a) => a[field]).filter(Boolean).sort();
    expect(all('challenge')).toEqual([...CHALLENGE_IDS].sort());
    expect(all('difficulty')).toEqual([...DIFFICULTY_IDS].sort());
    expect(['walker', ...all('kind')].sort()).toEqual([...ENEMY_KINDS].sort());
  });

  it('asks for exactly as many as there are', () => {
    expect(goal('allChallenges')).toBe(CHALLENGE_IDS.length);
    expect(goal('allLoot')).toBe(LOOT_KINDS.length);
    expect(goal('allGuns')).toBe(WEAPON_IDS.length);
    expect(goal('allAttachments')).toBe(ATTACHMENT_IDS.length);
    expect(goal('all')).toBe(ACHIEVEMENTS.length - 1);
  });

  it('knows its own ids and nothing an object has by nature', () => {
    expect(isAchievementId('firstKill')).toBe(true);
    for (const v of ['toString', '__proto__', 'firstkill', '', 3, null]) expect(isAchievementId(v)).toBe(false);
  });

  /** An id is what the players' saves and the world counter remember: a missing one here means one was renamed or dropped. */
  it('keeps every id ever published', () => {
    const published = (
      'reportIn halfTime extraTime winEasy winNormal winHard winNightmare winDay winNight longWalk all firstKill killSpitter ' +
      'killRunner killExploder killTank killGiant kills level10 level20 maxGun tenKinds allGuns allAttachments crate crateGun ' +
      'freeze magnet allLoot crates rush rocket round fire dodge manual noHelp untouched oldFaithful gunRace marathon powderKeg ' +
      'bloodDebt giantsNight glassCannon allChallenges groupHug declineGun statue soClose'
    ).split(' ');
    for (const id of published) expect(ACHIEVEMENT_IDS).toContain(id);
  });
});
