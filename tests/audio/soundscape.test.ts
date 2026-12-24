import { describe, expect, it } from 'vitest';
import type { Screen } from '../../src/app/app';
import type { LoopName, PlayOptions, SfxName } from '../../src/audio/sfx';
import { hushed, nearestFire, SCAPE, secondsToThreat, Soundscape } from '../../src/audio/soundscape';
import { RUN, SURGE } from '../../src/config/balance';
import { Run } from '../../src/sim/run';

function setup(spawning = true) {
  const levels = new Map<LoopName, number>();
  const played: { name: SfxName; opts: PlayOptions }[] = [];
  const scape = new Soundscape({
    play: (name, opts = {}) => void played.push({ name, opts }),
    loop: (name, level) => void levels.set(name, level),
  });
  const run = new Run({ seed: 2, aimMode: 'auto', spawning, crates: false });
  return { levels, played, scape, run };
}

describe('secondsToThreat', () => {
  it('counts down to every horde, then to the Giant, then to nothing', () => {
    expect(secondsToThreat(0)).toBe(SURGE.atSecond);
    expect(secondsToThreat(SURGE.atSecond - 1)).toBe(1);
    expect(secondsToThreat(SURGE.atSecond)).toBe(60);
    expect(secondsToThreat(RUN.bossTimeSec - 2)).toBe(2);
    expect(secondsToThreat(RUN.bossTimeSec)).toBe(Infinity);
  });

  it('matches the moment the hordes really come', () => {
    const run = new Run({ seed: 3, aimMode: 'auto', crates: false });
    run.setGodMode(true);
    let before = secondsToThreat(0);
    for (let i = 0; i < 60 * 95; i++) {
      run.step(RUN.fixedDt, { move: { x: 0, z: 0 }, aim: null, fire: false });
      while (run.state === 'levelup') run.choose(0);
      const horde = run.drainEvents().some((e) => e.type === 'surge');
      if (horde) expect(before).toBeLessThan(0.05);
      before = secondsToThreat(run.time);
    }
  });
});

describe('Soundscape', () => {
  it('hushes the wind and the crowd before a horde and brings the wind back with it', () => {
    const { levels, scape, run } = setup();
    run.time = SURGE.atSecond - SCAPE.hushSec - 1;
    scape.update(run, 'playing', 1 / 60);
    expect(hushed(run)).toBe(false);
    const open = levels.get('wind')!;
    run.time = SURGE.atSecond - SCAPE.hushSec + 1;
    scape.update(run, 'playing', 1 / 60);
    expect(hushed(run)).toBe(true);
    expect(levels.get('wind')!).toBeLessThan(open * 0.3);
    run.time = SURGE.atSecond + 0.1;
    scape.update(run, 'playing', 1 / 60);
    expect(levels.get('wind')).toBe(open);
  });

  it('beats the heart only at low health, faster the lower it is, and not while paused', () => {
    const { played, scape, run } = setup(false);
    const beats = (share: number, screen: Screen = 'playing') => {
      scape.reset();
      played.length = 0;
      run.player.hp = run.player.maxHp * share;
      for (let i = 0; i < 60 * 20; i++) scape.update(run, screen, 1 / 60);
      return played.filter((p) => p.name === 'heartbeat').length;
    };
    expect(beats(1)).toBe(0);
    expect(beats(SCAPE.heartBelow)).toBe(0);
    const low = beats(SCAPE.heartBelow * 0.9);
    expect(low).toBeGreaterThan(10);
    expect(beats(0.03)).toBeGreaterThan(low * 1.3);
    expect(beats(0.03, 'paused')).toBe(0);
    expect(beats(0)).toBe(0);
  });

  it('holds the flame and the barrels between shots and lets go after the last', () => {
    for (const [gun, loop] of [['flamethrower', 'flame'], ['minigun', 'spin']] as const) {
      const { levels, scape, run } = setup(false);
      run.cheatGun(gun);
      run.time = 5;
      scape.shot(gun, run);
      scape.update(run, 'playing', 1 / 60);
      expect(levels.get(loop), gun).toBe(1);
      scape.update(run, 'paused', 1 / 60);
      expect(levels.get(loop), gun).toBe(0);
      run.time = 6;
      scape.update(run, 'playing', 1 / 60);
      expect(levels.get(loop), gun).toBe(0);
    }
  });

  it('never stutters while the trigger is held, however slow the gun has been made', () => {
    for (const [gun, loop] of [['flamethrower', 'flame'], ['minigun', 'spin']] as const) {
      for (const steps of [0, 1, 2, 3]) {
        const { levels, scape, run } = setup(false);
        run.cheatGun(gun);
        for (let i = 0; i < steps; i++) run.cheatStep('fireRate', -1);
        const { fireInterval } = run.player.stats;
        const heard: number[] = [];
        // Thirty frames a second, four shots, each seen on the frame after it.
        let next = 1;
        for (run.time = 1; run.time < 1 + 4 * fireInterval; run.time += 1 / 30) {
          if (run.time >= next) {
            scape.shot(gun, run);
            next += fireInterval;
          }
          scape.update(run, 'playing', 1 / 30);
          heard.push(levels.get(loop)!);
        }
        expect(heard.every((l) => l === 1), `${gun} at -${steps * 25}%`).toBe(true);
      }
    }
  });

  it('lets go of the flame at once when another gun is taken in hand', () => {
    const { levels, scape, run } = setup(false);
    run.cheatGun('flamethrower');
    scape.shot('flamethrower', run);
    run.cheatGun('minigun');
    scape.update(run, 'playing', 1 / 60);
    expect(levels.get('flame')).toBe(0);
  });

  it('crackles beside the burning barrel at the start and falls silent away from it', () => {
    const { levels, scape, run } = setup(false);
    run.player.x = 27.5;
    run.player.z = 24.2;
    expect(nearestFire(run)).toBeLessThan(2);
    scape.update(run, 'playing', 1);
    expect(levels.get('fire')!).toBeGreaterThan(0.7);
    scape.update(run, 'menu', 1);
    expect(levels.get('fire')).toBe(0);
  });

  it('plays the menu music in the menu and the boss music only while the Giant lives', () => {
    const { levels, scape, run } = setup(false);
    scape.update(run, 'menu', 1 / 60);
    expect([levels.get('musicMenu'), levels.get('musicBoss')]).toEqual([1, 0]);
    scape.update(run, 'playing', 1 / 60);
    expect([levels.get('musicMenu'), levels.get('musicBoss')]).toEqual([0, 0]);
    const boss = run.spawnEnemy('boss', run.player.x + 8, run.player.z);
    scape.update(run, 'playing', 1 / 60);
    expect(levels.get('musicBoss')).toBe(1);
    run.killEnemy(boss, 1, 0);
    scape.update(run, 'playing', 1 / 60);
    expect(levels.get('musicBoss')).toBe(0);
  });
});
