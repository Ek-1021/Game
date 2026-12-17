import { describe, expect, it } from 'vitest';
import { parseAt, spawnDebugCrowd, teleportDebug } from '../../src/app/debug';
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
