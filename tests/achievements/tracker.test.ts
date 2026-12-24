import { beforeEach, describe, expect, it } from 'vitest';
import { ACHIEVEMENT_IDS, GOALS, type AchievementId } from '../../src/achievements/definitions';
import { AchievementStore, noLifetime } from '../../src/achievements/store';
import { RunTracker } from '../../src/achievements/tracker';
import {
  ATTACHMENT_IDS,
  CHALLENGE_IDS,
  DEFAULT_CRATE_SETTINGS,
  LOOT_KINDS,
  WEAPON_IDS,
  type EnemyKind,
  type LootKind,
} from '../../src/config/balance';
import type { RunEvent } from '../../src/sim/events';
import { emptyInput } from '../../src/sim/input';
import { Run, type RunOptions } from '../../src/sim/run';
import { gunMaxLevel } from '../../src/sim/stats';

const DT = 1 / 60;
let store: AchievementStore;
let told: AchievementId[];
let tracker: RunTracker;

beforeEach(() => {
  store = new AchievementStore(null);
  told = [];
  tracker = new RunTracker(store, (id) => told.push(id), () => 1_000);
});

function start(o: Partial<RunOptions> = {}, cheatsOn = false): Run {
  const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, ...o });
  tracker.begin(run, cheatsOn);
  return run;
}
const has = (id: AchievementId): boolean => store.get().unlocked[id] !== undefined;
const tell = (run: Run, ...events: RunEvent[]): void => tracker.update(run, events, false);

const died = (kind: EnemyKind): RunEvent => ({ type: 'enemyDied', id: 1, kind, x: 0, z: 0, dirX: 0, dirZ: 1 });
const struck = (killed: boolean): RunEvent => ({ type: 'bulletHit', x: 0, z: 0, dirX: 0, dirZ: 1, enemyId: 1, killed, damage: 1, crit: false });
const took = (kind: LootKind, amount = 1): RunEvent => ({ type: 'lootCollected', kind, amount, gun: null, x: 0, z: 0 });
const hurt = (hp: number): RunEvent => ({ type: 'playerHurt', amount: 10, hp, fromX: 0, fromZ: 0, source: 'blast' });
const burst = (hitPlayer: boolean): RunEvent => ({ type: 'explosion', id: 1, x: 0, z: 0, shot: false, hitPlayer });
const win = (run: Run): void => {
  run.state = 'victory';
  tell(run, { type: 'victory' });
};
const lose = (run: Run, ...events: RunEvent[]): void => {
  run.state = 'defeat';
  tell(run, ...events, { type: 'defeat' });
};

describe('what a run earns', () => {
  it('the start, and the first of each kind of zombie', () => {
    const run = start();
    expect(told).toEqual(['reportIn']);
    tell(run, died('walker'));
    expect(told).toEqual(['reportIn', 'firstKill']);
    tell(run, died('spitter'), died('runner'), died('exploder'), died('tank'), died('boss'));
    for (const id of ['killSpitter', 'killRunner', 'killExploder', 'killTank', 'killGiant'] as const) expect(has(id)).toBe(true);
    tell(run, died('tank'));
    expect(told.filter((id) => id === 'killTank')).toHaveLength(1);
    expect(tracker.earned).toEqual(told);
    expect(store.get().unlocked.firstKill).toBe(1_000);
  });

  it('an Exploder that bursts by itself is nobody\u2019s kill', () => {
    const run = start();
    tell(run, burst(false));
    expect(has('killExploder')).toBe(false);
  });

  it('the minutes and the levels', () => {
    const run = start();
    const at = (sec: number): void => {
      run.time = sec;
      run.lastStepAt = sec;
      tell(run);
    };
    at(GOALS.halfTimeSec - 0.1);
    expect(has('halfTime')).toBe(false);
    at(GOALS.halfTimeSec);
    expect(has('halfTime')).toBe(true);
    expect(has('extraTime')).toBe(false);
    at(GOALS.extraTimeSec);
    expect(has('extraTime')).toBe(true);
    run.player.xp.level = GOALS.levels[1] - 1;
    tell(run);
    expect([has('level10'), has('level20')]).toEqual([true, false]);
    run.player.xp.level++;
    tell(run);
    expect(has('level20')).toBe(true);
  });

  it('a build: ten kinds, and a gun at its top', () => {
    const run = start();
    run.player.levels = { ...run.player.levels, damage: 1, attackSpeed: 1, hp: 1, move: 1, pickup: 1, xpGain: 1, regen: 1, crit: 1 };
    tell(run);
    expect(has('tenKinds')).toBe(false);
    run.player.levels = { ...run.player.levels, rifle: 1 };
    tell(run);
    expect(has('tenKinds')).toBe(true);
    run.player.levels = { ...run.player.levels, rifle: gunMaxLevel('rifle') - 1 };
    tell(run);
    expect(has('maxGun')).toBe(false);
    run.player.levels = { ...run.player.levels, rifle: gunMaxLevel('rifle') };
    tell(run);
    expect(has('maxGun')).toBe(true);
  });

  it('the crates: a gun, a freeze and a magnet that were worth it', () => {
    const run = start();
    for (let i = 0; i < GOALS.frozen - 1; i++) run.spawnEnemy('walker', 5 + (i % 10), 5 + Math.floor(i / 10));
    tell(run, took('freeze', 5), took('magnet', GOALS.pulled - 1));
    expect([has('freeze'), has('magnet'), has('crateGun')]).toEqual([false, false, false]);
    run.spawnEnemy('walker', 20, 20);
    tell(run, took('freeze', 5), took('magnet', GOALS.pulled), took('gun'));
    expect([has('freeze'), has('magnet'), has('crateGun')]).toEqual([true, true, true]);
  });

  it('a rush counts the kills of the last seconds only', () => {
    const run = start();
    const { kills, sec } = GOALS.rush;
    const some = (n: number): RunEvent[] => Array.from({ length: n }, () => died('walker'));
    run.time = 10;
    tell(run, ...some(kills - 1));
    run.time = 10 + sec + 0.1;
    tell(run, ...some(1));
    expect(has('rush')).toBe(false);
    run.time += sec - 0.2;
    tell(run, ...some(kills - 1));
    expect(has('rush')).toBe(true);
  });

  it('one rocket: the kills of its own burst, not the wounds and not the ones before it', () => {
    const run = start();
    const n = GOALS.rocketKills;
    const blast = (hits: number): RunEvent => ({ type: 'blast', x: 0, z: 0, radius: 3, source: 'rocket', hits });
    const hits = (kills: number, wounds: number): RunEvent[] => [
      ...Array.from({ length: kills }, () => struck(true)),
      ...Array.from({ length: wounds }, () => struck(false)),
    ];
    tell(run, ...hits(4, 0), ...hits(n - 1, 5), blast(n + 4));
    expect(has('rocket')).toBe(false);
    tell(run, ...hits(n, 2), blast(n + 2));
    expect(has('rocket')).toBe(true);
  });

  it('one round, fire and dodges', () => {
    const run = start();
    run.bestRound = GOALS.roundKills - 1;
    run.tally.dodges = GOALS.dodges - 1;
    const burnt: RunEvent = { type: 'burnTick', enemyId: 1, x: 0, z: 0, damage: 1, killed: true };
    tell(run, ...Array.from({ length: GOALS.fireKills - 1 }, () => burnt), { ...burnt, killed: false });
    expect([has('round'), has('dodge'), has('fire')]).toEqual([false, false, false]);
    run.bestRound++;
    run.tally.dodges++;
    tell(run, { type: 'scorched', enemyId: 1, x: 0, z: 0, damage: 1, killed: true, crit: false });
    expect([has('round'), has('dodge'), has('fire')]).toEqual([true, true, true]);
  });
});

describe('a win', () => {
  it('counts for its difficulty and every easier one, and for day or night', () => {
    win(start({ difficulty: 'hard', timeOfDay: 'night' }));
    expect(['winEasy', 'winNormal', 'winHard', 'winNightmare'].map((id) => has(id as AchievementId))).toEqual([true, true, true, false]);
    expect([has('winDay'), has('winNight')]).toEqual([false, true]);
    win(start({ difficulty: 'nightmare' }));
    expect([has('winNightmare'), has('winDay')]).toEqual([true, true]);
  });

  it('almost unhurt, without help, aiming by hand', () => {
    const spoiled = start();
    spoiled.tally.damageTaken = GOALS.untouchedHp + 1;
    spoiled.rerollsLeft--;
    win(spoiled);
    expect([has('untouched'), has('noHelp'), has('manual')]).toEqual([false, false, false]);

    const revive = start({ aimMode: 'manual' });
    revive.player.attachments = { ...revive.player.attachments, revive: true };
    revive.aimMode = 'auto';
    tell(revive);
    revive.aimMode = 'manual';
    win(revive);
    expect([has('noHelp'), has('manual')]).toEqual([false, false]);

    const clean = start({ aimMode: 'manual' });
    clean.tally.damageTaken = GOALS.untouchedHp;
    win(clean);
    expect([has('untouched'), has('noHelp'), has('manual')]).toEqual([true, true, true]);
  });

  it('of a challenge earns the challenge, not the regular wins; all of them earn one more', () => {
    for (const challenge of CHALLENGE_IDS) {
      expect(has('allChallenges')).toBe(false);
      win(start({ challenge }));
      expect(has(challenge)).toBe(true);
    }
    expect(has('allChallenges')).toBe(true);
    expect(store.get().lifetime.challenges).toEqual([...CHALLENGE_IDS]);
    for (const id of ['winEasy', 'winDay', 'winNight', 'untouched', 'noHelp', 'manual'] as const) expect(has(id)).toBe(false);
  });

  it('a lost challenge earns nothing for it', () => {
    lose(start({ challenge: 'marathon' }));
    expect(has('marathon')).toBe(false);
  });
});

describe('the secrets', () => {
  it('an Exploder\u2019s blast that takes the last of the health', () => {
    lose(start(), hurt(20), burst(true), hurt(0));
    expect(has('groupHug')).toBe(false);
    lose(start(), hurt(0), burst(true));
    expect(has('groupHug')).toBe(true);
  });

  it('not when a Revive saved the survivor from it', () => {
    const run = start();
    tell(run, hurt(0), { type: 'revived', hp: 50, sec: 3 }, burst(true));
    lose(run, { ...hurt(0), source: 'melee' } as RunEvent);
    expect(has('groupHug')).toBe(false);
  });

  it('standing still, shoved or not, until a step of one\u2019s own', () => {
    const run = start();
    run.time = GOALS.statueSec - 1;
    run.lastStepAt = 5;
    run.player.x += 3;
    tell(run);
    run.time = GOALS.statueSec + 4.9;
    tell(run);
    expect(has('statue')).toBe(false);
    run.time = GOALS.statueSec + 5;
    tell(run);
    expect(has('statue')).toBe(true);
  });

  it('losing with the Giant almost down', () => {
    const lost = (share: number): void => {
      const run = start();
      const giant = run.spawnEnemy('boss', 10, 10);
      run.boss = giant;
      giant.hp = giant.maxHp * share;
      lose(run);
    };
    lost(GOALS.soCloseShare + 0.01);
    expect(has('soClose')).toBe(false);
    lost(GOALS.soCloseShare);
    expect(has('soClose')).toBe(true);
  });
});

describe('over many runs', () => {
  it('kills, crates and metres add up, each counted once', () => {
    const run = start();
    run.kills = 10;
    run.tally.cratesOpened = 2;
    run.player.x += 3;
    run.player.z += 4;
    tell(run);
    tell(run);
    tracker.end();
    expect(store.get().lifetime).toMatchObject({ kills: 10, crates: 2, walked: 5 });
    start().kills = 5;
    tell(tracker.watched!);
    tracker.save();
    tracker.end();
    expect(store.get().lifetime.kills).toBe(15);
  });

  it('a counted one is earned the moment it is full, over what was saved before', () => {
    store.add({ unlocked: {}, lifetime: { ...noLifetime(), kills: GOALS.kills - 2, crates: GOALS.crates - 1, walked: GOALS.walkedM } });
    const run = start();
    expect(has('longWalk')).toBe(true);
    run.kills = 1;
    tell(run);
    expect(has('kills')).toBe(false);
    run.kills = 2;
    run.tally.cratesOpened = 1;
    tell(run);
    expect([has('kills'), has('crates')]).toEqual([true, true]);
  });

  it('each gun, attachment and kind of loot once', () => {
    for (const gun of WEAPON_IDS) {
      const run = start();
      run.player.levels = { ...run.player.levels, [gun]: 1 };
      tell(run);
    }
    expect(has('allGuns')).toBe(true);
    tell(start(), ...ATTACHMENT_IDS.slice(1).map((id): RunEvent => ({ type: 'attachmentGained', id })), ...LOOT_KINDS.slice(1).map((k) => took(k)));
    tracker.end();
    expect([has('allAttachments'), has('allLoot')]).toEqual([false, false]);
    tell(start(), { type: 'attachmentGained', id: ATTACHMENT_IDS[0]! }, took(LOOT_KINDS[0]!));
    expect([has('allAttachments'), has('allLoot')]).toEqual([true, true]);
  });

  it('the last one comes with all the others', () => {
    const others = ACHIEVEMENT_IDS.filter((id) => id !== 'all' && id !== 'firstKill');
    store.add({ unlocked: Object.fromEntries(others.map((id) => [id, 1])), lifetime: noLifetime() });
    const run = start();
    expect(has('all')).toBe(false);
    tell(run, died('walker'));
    expect(told).toEqual(['firstKill', 'all']);
  });

  it('after a reset everything can be earned again', () => {
    tell(start(), died('walker'));
    tracker.end();
    store.reset();
    tell(start(), died('walker'));
    expect(told).toEqual(['reportIn', 'firstKill', 'reportIn', 'firstKill']);
  });
});

describe('a run that earns nothing', () => {
  const nothing = (run: Run): void => {
    const before = store.get();
    run.kills += 50;
    run.time = GOALS.halfTimeSec;
    tell(run, died('tank'), took('gun'));
    win(run);
    tracker.end();
    expect(store.get()).toEqual(before);
    expect(tracker.earned).toEqual([]);
  };

  it('with the Cheats setting on at its start', () => {
    const run = start({}, true);
    expect(tracker.voided).toBe('cheats');
    nothing(run);
  });

  it('with the crates changed, but not in a challenge, which has its own', () => {
    const crateSettings = { ...DEFAULT_CRATE_SETTINGS, rarity: { ...DEFAULT_CRATE_SETTINGS.rarity, gun: 'legendary' as const } };
    nothing(start({ crateSettings }));
    expect(tracker.voided).toBe('crates');
    start({ crateSettings, challenge: 'marathon' });
    expect(tracker.voided).toBeNull();
    expect(has('reportIn')).toBe(true);
  });

  it('from the moment Cheats goes on, for good; what came before stays, what was still being counted does not', () => {
    const run = start();
    tell(run, died('walker'));
    run.kills = 30;
    tell(run);
    tracker.update(run, [died('tank')], true);
    expect(tracker.voided).toBe('cheats');
    run.kills = 40;
    tell(run, died('spitter'));
    win(run);
    expect(tracker.earned).toEqual(['reportIn', 'firstKill']);
    expect([has('killTank'), has('killSpitter'), has('winEasy')]).toEqual([false, false, false]);
    expect(store.get().lifetime.kills).toBe(0);
    start();
    expect(tracker.voided).toBeNull();
  });

  it('with a cheat in force or a ?debug helper used', () => {
    const cheated = start();
    cheated.cheats.runnerStealth = true;
    tell(cheated, died('tank'));
    expect(tracker.voided).toBe('cheats');
    const god = start();
    god.setGodMode(true);
    tell(god, died('tank'));
    expect(tracker.voided).toBe('cheats');
    for (const use of [(r: Run) => r.debugGrantXp(5), (r: Run) => r.debugSkipTo(60), (r: Run) => r.debugSpawnBoss(), (r: Run) => r.debugKillAll()]) {
      const run = start();
      use(run);
      tell(run, died('tank'));
      expect(tracker.voided).toBe('debug');
    }
    expect(has('killTank')).toBe(false);
  });
});

describe('fed by a real run', () => {
  it('sees the first kill of a run left to itself, and only steps count as walking', () => {
    const run = start({ spawning: true, difficulty: 'easy' });
    for (let i = 0; i < 60 * 12 && run.state === 'playing'; i++) {
      run.step(DT, emptyInput());
      tell(run, ...run.drainEvents());
    }
    expect(has('firstKill')).toBe(true);
    expect(run.lastStepAt).toBe(0);
    const before = run.player.x;
    run.step(DT, { ...emptyInput(), move: { x: 1, z: 0 } });
    expect(run.player.x).not.toBe(before);
    expect(run.lastStepAt).toBeGreaterThan(5);
  });
});
