import { describe, expect, it } from 'vitest';
import { spawnDebugCrowd } from '../../src/app/debug';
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
