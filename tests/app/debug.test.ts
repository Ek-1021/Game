import { describe, expect, it } from 'vitest';
import type { Screen } from '../../src/app/app';
import { bindDebugKeys, DEBUG_CRATE_DIST, DEBUG_SKIP_SEC, debugKey, parseAt, placeDebugCrate, spawnDebugCrowd, teleportDebug } from '../../src/app/debug';
import { CRATE_RADIUS } from '../../src/sim/crate-sim';
import { emptyInput } from '../../src/sim/input';
import { Run } from '../../src/sim/run';

describe('spawnDebugCrowd', () => {
  it('places N zombies on walkable ground around the survivor, mostly walkers', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    spawnDebugCrowd(run, 100);
    expect(run.enemies).toHaveLength(100);
    const walkers = run.enemies.filter((e) => e.kind === 'walker').length;
    expect(walkers).toBeGreaterThanOrEqual(70);
    expect(walkers).toBeLessThanOrEqual(90);
    for (const e of run.enemies) {
      expect(run.map.isWalkable(e.x, e.z)).toBe(true);
      expect(Math.hypot(e.x - run.player.x, e.z - run.player.z)).toBeGreaterThan(1.5);
    }
  });
});

describe('teleportDebug', () => {
  it('moves the survivor to the nearest open ground without an interpolation streak', () => {
    const run = new Run({ seed: 3, aimMode: 'auto', spawning: false });
    teleportDebug(run, 61.2, -18.7);
    const p = run.player;
    expect(run.map.isWalkable(p.x, p.z)).toBe(true);
    expect(Math.hypot(p.x - 61.2, p.z + 18.7)).toBeLessThan(12);
    expect(p.prevX).toBe(p.x);
    expect(p.prevZ).toBe(p.z);
  });
});

describe('parseAt', () => {
  it('reads "x,z" and rejects anything else', () => {
    expect(parseAt('12.5,-40')).toEqual({ x: 12.5, z: -40 });
    expect(parseAt(null)).toBeNull();
    expect(parseAt('12')).toBeNull();
    expect(parseAt('a,b')).toBeNull();
  });
});

describe('debug keys', () => {
  function target(screen: Screen = 'playing') {
    const run = new Run({ seed: 3, aimMode: 'auto' });
    return { screen, run };
  }

  it('G grants exactly the XP for the next level and opens the cards', () => {
    const t = target();
    t.run.player.xp.xp = 2;
    const level = t.run.player.xp.level;
    expect(debugKey('KeyG', t)).toBe(true);
    expect(t.run.player.xp.level).toBe(level + 1);
    expect(t.run.player.xp.xp).toBe(0);
    expect(t.run.state).toBe('levelup');
  });

  it('B calls the boss, T skips a minute, K kills every zombie, I toggles invulnerability', () => {
    const t = target();
    expect(debugKey('KeyT', t)).toBe(true);
    expect(t.run.time).toBe(DEBUG_SKIP_SEC);
    spawnDebugCrowd(t.run, 6);
    expect(debugKey('KeyK', t)).toBe(true);
    expect(t.run.enemies.filter((e) => e.alive)).toHaveLength(0);
    expect(debugKey('KeyI', t)).toBe(true);
    expect(t.run.invulnerable).toBe(true);
    expect(debugKey('KeyI', t)).toBe(true);
    expect(t.run.invulnerable).toBe(false);
    expect(debugKey('KeyB', t)).toBe(true);
    t.run.step(1 / 60, emptyInput());
    expect(t.run.boss?.alive).toBe(true);
  });

  it('C switches the collision outlines on and off', () => {
    let toggles = 0;
    const t = { ...target(), toggleColliders: () => toggles++ };
    expect(debugKey('KeyC', t)).toBe(true);
    expect(debugKey('KeyC', t)).toBe(true);
    expect(toggles).toBe(2);
    // Without an overlay to switch, C is not a debug key.
    expect(debugKey('KeyC', target())).toBe(false);
  });

  it('P drops a supply crate on open ground a few metres from the survivor', () => {
    const t = target();
    expect(debugKey('KeyP', t)).toBe(true);
    const c = t.run.crate;
    expect(c?.alive).toBe(true);
    if (!c) return;
    const p = t.run.player;
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    expect(d).toBeGreaterThan(DEBUG_CRATE_DIST - 1.5);
    expect(d).toBeLessThan(DEBUG_CRATE_DIST + 1.5);
    expect(t.run.map.blockedAt(c.x, c.z, CRATE_RADIUS)).toBe(false);
    // A second press replaces it: one crate at a time.
    expect(debugKey('KeyP', t)).toBe(true);
    expect(c.alive).toBe(false);
    expect(t.run.crate?.alive).toBe(true);
  });

  it('placeDebugCrate finds open ground next to a wall too', () => {
    const run = new Run({ seed: 3, aimMode: 'auto', spawning: false });
    teleportDebug(run, 60, 20);
    const c = placeDebugCrate(run);
    expect(c).not.toBeNull();
    if (!c) return;
    expect(run.map.blockedAt(c.x, c.z, CRATE_RADIUS)).toBe(false);
  });

  it('does nothing off the playing screen or for other keys', () => {
    const t = target('paused');
    expect(debugKey('KeyT', t)).toBe(false);
    expect(t.run.time).toBe(0);
    const p = target();
    expect(debugKey('KeyW', p)).toBe(false);
  });

  it('listens to key presses and ignores held repeats and shortcut chords', () => {
    const t = target();
    const events = new EventTarget();
    const stop = bindDebugKeys(events, () => t);
    const press = (init: Record<string, unknown>) => {
      const e = Object.assign(new Event('keydown'), { code: 'KeyT', repeat: false, ctrlKey: false, metaKey: false, altKey: false }, init);
      events.dispatchEvent(e);
    };
    press({});
    expect(t.run.time).toBe(DEBUG_SKIP_SEC);
    press({ repeat: true });
    press({ ctrlKey: true });
    press({ metaKey: true });
    expect(t.run.time).toBe(DEBUG_SKIP_SEC);
    stop();
    press({});
    expect(t.run.time).toBe(DEBUG_SKIP_SEC);
  });
});
