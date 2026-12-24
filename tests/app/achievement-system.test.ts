import { describe, expect, it } from 'vitest';
import { AchievementStore } from '../../src/achievements/store';
import { AchievementSystem } from '../../src/app/achievement-system';
import type { Screen } from '../../src/app/app';
import type { RunEvent } from '../../src/sim/events';
import { Run } from '../../src/sim/run';

const newRun = (): Run => new Run({ seed: 1, aimMode: 'auto', spawning: false });
const kill: RunEvent = { type: 'enemyDied', id: 1, kind: 'walker', x: 0, z: 0, dirX: 0, dirZ: 1 };

function make() {
  const store = new AchievementStore(null);
  const settings = { cheats: false };
  const system = new AchievementSystem(store, () => settings.cheats);
  const app = { run: newRun(), screen: 'menu' as Screen };
  const go = (screen: Screen): void => {
    app.screen = screen;
    system.onScreen(screen, app);
  };
  const events = (...e: RunEvent[]): void => system.onEvents(e, app);
  return { store, settings, system, app, go, events };
}

describe('AchievementSystem', () => {
  it('the run the menu idles over earns nothing until it is played', () => {
    const g = make();
    g.go('menu');
    g.system.frame(g.app);
    expect(g.store.get().unlocked).toEqual({});
    const told: string[] = [];
    g.system.onUnlock((id) => told.push(id));
    g.go('playing');
    expect(told).toEqual(['reportIn']);
  });

  it('a pause does not start a run anew; the next run does', () => {
    const g = make();
    g.go('playing');
    g.events(kill);
    g.go('paused');
    g.go('playing');
    expect(g.system.earned()).toEqual(['reportIn', 'firstKill']);
    g.app.run = newRun();
    g.go('playing');
    expect(g.system.earned()).toEqual([]);
    g.app.run = newRun();
    g.app.run.kills = 0;
    g.events(kill);
    g.app.run.kills = 3;
    g.system.frame(g.app);
    g.system.save();
    expect(g.store.get().lifetime.kills).toBe(3);
  });

  it('the end is counted before the result is shown, whatever the last frame told', () => {
    const g = make();
    g.go('playing');
    g.app.run.state = 'victory';
    g.go('result');
    expect(g.system.earned()).toContain('winNormal');
  });

  it('leaving for the menu keeps what the run had gathered', () => {
    const g = make();
    g.go('playing');
    g.app.run.kills = 7;
    g.system.frame(g.app);
    expect(g.store.get().lifetime.kills).toBe(0);
    g.go('menu');
    expect(g.store.get().lifetime.kills).toBe(7);
  });

  it('Cheats switched on and off in the main menu touch no run; in the pause menu they end it for the achievements at once', () => {
    const g = make();
    g.settings.cheats = true;
    g.system.frame(g.app);
    g.settings.cheats = false;
    g.go('playing');
    expect(g.system.voided()).toBeNull();
    g.go('paused');
    g.settings.cheats = true;
    expect(g.system.voided()).toBe('cheats');
    g.settings.cheats = false;
    g.go('playing');
    g.events(kill);
    expect(g.system.voided()).toBe('cheats');
    expect(g.store.get().unlocked.firstKill).toBeUndefined();
  });

  it('Cheats switched on once the run is over take nothing from it', () => {
    const g = make();
    g.go('playing');
    g.app.run.state = 'defeat';
    g.go('result');
    g.settings.cheats = true;
    expect(g.system.voided()).toBeNull();
  });
});
