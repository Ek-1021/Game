import { describe, expect, it } from 'vitest';
import { AchievementStore } from '../../src/achievements/store';
import { AchievementSystem } from '../../src/app/achievement-system';
import type { Screen } from '../../src/app/app';
import { SaveSystem } from '../../src/app/save-system';
import { RUN, type ChallengeId } from '../../src/config/balance';
import { AUTOSAVE_SEC } from '../../src/save/slots';
import { totalKills } from '../../src/save/stats';
import { emptyInput } from '../../src/sim/input';
import { Run } from '../../src/sim/run';
import { memoryStorage } from '../achievements/memory-storage';

/** The page: the app's screens, its systems in their order, and frames of play. */
function page(storage = memoryStorage()) {
  const settings = { cheats: false };
  const achievements = new AchievementSystem(new AchievementStore(storage), () => settings.cheats);
  const app = {
    run: new Run({ seed: 1, aimMode: 'auto', spawning: false }),
    screen: 'menu' as Screen,
    play(run: Run, screen: 'playing' | 'paused') {
      app.run = run;
      go(screen);
    },
  };
  const saves = new SaveSystem(app, { storage, achievements, cheatsOn: () => settings.cheats, aimMode: () => 'auto' });
  const systems = [achievements, saves];
  function go(screen: Screen): void {
    if (app.screen === screen) return;
    app.screen = screen;
    for (const s of systems) s.onScreen(screen, app);
  }
  return {
    storage,
    settings,
    achievements,
    app,
    saves,
    go,
    start(seed = 1, challenge: ChallengeId | null = null): Run {
      app.play(new Run({ seed, aimMode: 'auto', spawning: false, challenge }), 'playing');
      return app.run;
    },
    /** Frames of a tenth of a second, as the app runs them. */
    frames(n: number, before: () => void = () => {}): void {
      for (let i = 0; i < n; i++) {
        before();
        const { run } = app;
        if (app.screen === 'playing') for (let k = 0; k < 6 && run.state === 'playing'; k++) run.step(RUN.fixedDt, emptyInput());
        const ctx = { run, dt: 0.1, screen: app.screen };
        const events = run.drainEvents();
        if (events.length > 0) for (const s of systems) s.onEvents(events, ctx);
        if (app.screen === 'playing' && (run.state === 'victory' || run.state === 'defeat')) go('result');
        for (const s of systems) s.frame({ run, dt: 0.1, screen: app.screen });
      }
    },
    kill(): void {
      const e = app.run.spawnEnemy('walker', app.run.player.x + 3, app.run.player.z);
      app.run.killEnemy(e, 1, 0);
    },
  };
}

describe('saving by itself', () => {
  it('leaves for the menu and goes on from there, on another visit too', () => {
    const g = page();
    g.start();
    g.frames(30);
    g.kill();
    g.frames(5);
    g.go('paused');
    g.go('menu');
    expect(g.saves.unfinished()).toMatchObject({ kills: 1, level: 1, character: 'soldier', weapon: 'pistol', challenge: null });

    const later = page(g.storage);
    expect(later.saves.unfinished()!.time).toBeCloseTo(3.5, 1);
    expect(later.saves.resume()).toBe(true);
    expect(later.app.screen).toBe('paused');
    expect(later.app.run.kills).toBe(1);
    expect(later.achievements.earned()).toEqual(['reportIn', 'firstKill']);
  });

  it('writes the run down every half minute, so a page that dies loses little', () => {
    const g = page();
    g.start();
    g.frames((AUTOSAVE_SEC + 5) * 10);
    const later = page(g.storage);
    expect(later.saves.unfinished()!.time).toBeCloseTo(AUTOSAVE_SEC, 0);
  });

  it('a run that ends takes its save with it', () => {
    const g = page();
    const run = g.start();
    g.frames(10);
    g.go('paused');
    expect(g.saves.unfinished()).not.toBeNull();
    g.go('playing');
    run.player.hp = 0;
    g.frames(2);
    expect(g.app.screen).toBe('result');
    expect(g.saves.unfinished()).toBeNull();
    expect(g.saves.totals().sums).toMatchObject({ runs: 1, deaths: 1, wins: 0 });
    g.go('menu');
    expect(g.saves.unfinished()).toBeNull();
  });

  it('a new run takes the place of the unfinished one at once', () => {
    const g = page();
    g.start();
    g.frames(50);
    g.go('paused');
    g.go('menu');
    g.start(2, 'marathon');
    expect(page(g.storage).saves.unfinished()).toMatchObject({ time: 0, challenge: 'marathon' });
    expect(g.saves.totals().sums.runs).toBe(2);
  });

  it('brings back no cheats: their setting is off at every visit, and the run still earns nothing', () => {
    const g = page();
    const run = g.start();
    g.settings.cheats = true;
    run.setGodMode(true);
    run.cheatStep('damage', 2 as 1);
    g.frames(3);
    g.go('paused');
    const later = page(g.storage);
    later.saves.resume();
    expect(later.app.run.invulnerable).toBe(false);
    expect(later.app.run.cheats.damagePct).toBe(0);
    expect(later.achievements.voided()).toBe('cheats');
  });
});

describe('the statistics of every run', () => {
  it('count a run once, however often it is saved, left and played on', () => {
    const g = page();
    g.start();
    g.frames(20);
    g.kill();
    g.frames(10);
    g.go('paused');
    g.go('menu');
    const later = page(g.storage);
    later.saves.resume();
    later.go('playing');
    later.kill();
    later.frames(20);
    const t = later.saves.totals();
    expect(t.sums.runs).toBe(1);
    expect(totalKills(t)).toBe(2);
    expect(t.sums.playSec).toBeCloseTo(5, 1);
    expect(t.gunSec.pistol).toBeCloseTo(5, 1);
    expect(t.best).toMatchObject({ kills: 2, level: 1 });
    expect(t.best.time).toBeCloseTo(5, 1);
  });

  it('do not count a stretch twice when the page dies after the last save', () => {
    const g = page();
    g.start();
    g.frames(20);
    g.go('paused');
    g.go('playing');
    g.kill();
    // No screen change, no save: the page is gone.
    g.app.run.drainEvents();
    const later = page(g.storage);
    later.saves.resume();
    later.go('playing');
    later.kill();
    later.frames(1);
    expect(totalKills(later.saves.totals())).toBe(1);
  });

  it('take only the playtime of a run with cheats', () => {
    const g = page();
    g.start();
    g.settings.cheats = true;
    g.frames(10);
    g.kill();
    g.frames(10);
    const t = g.saves.totals();
    expect(t.sums.playSec).toBeCloseTo(2, 1);
    expect(t.sums.runs).toBe(1);
    expect(totalKills(t)).toBe(0);
    expect(t.best.time).toBe(0);
  });

  it('start over without touching the achievements', () => {
    const g = page();
    g.start();
    g.frames(10);
    g.go('paused');
    g.go('menu');
    g.saves.resetTotals();
    expect(g.saves.totals().sums.playSec).toBe(0);
    expect(g.achievements.store.get().unlocked.reportIn).toBeDefined();
    expect(g.saves.unfinished()).not.toBeNull();
  });
});

describe('the three saves', () => {
  it('each have a run, achievements and statistics of their own', () => {
    const g = page();
    g.start();
    g.kill();
    g.frames(10);
    g.go('paused');
    g.go('menu');
    g.saves.select(2);
    // The page goes away from the menu: the first save's run must not end up in the second.
    g.saves.save();
    expect(g.saves.unfinished()).toBeNull();
    expect(g.saves.totals().sums.runs).toBe(0);
    expect(g.achievements.store.get().unlocked).toEqual({});
    expect(g.saves.slots().map((s) => [s.empty, s.achievements, s.run !== null])).toEqual([
      [false, 2, true],
      [true, 0, false],
      [true, 0, false],
    ]);
    expect(page(g.storage).saves.slot).toBe(2);
  });

  it('are emptied one at a time, also the one being played', () => {
    const g = page();
    g.start();
    g.frames(10);
    g.go('paused');
    g.go('menu');
    g.saves.select(2);
    g.start(3);
    g.frames(10);
    g.go('paused');
    g.go('menu');
    g.saves.erase(2);
    g.saves.save();
    expect(g.saves.slots().map((s) => s.empty)).toEqual([false, true, true]);
    expect(g.achievements.store.get().unlocked).toEqual({});
    g.saves.erase(1);
    expect(g.saves.slots().every((s) => s.empty)).toBe(true);
  });
});
