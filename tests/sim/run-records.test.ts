/** What a run keeps of itself for the achievements: the best round, the last step and whether it was helped along. */
import { describe, expect, it } from 'vitest';
import { placeDebugCrate, spawnDebugCrowd, teleportDebug } from '../../src/app/debug';
import { emptyInput } from '../../src/sim/input';
import { PLAYER_START } from '../../src/sim/city-layout';
import { Run } from '../../src/sim/run';
import { updateBullets } from '../../src/sim/weapon-sim';
import { round } from './round';

const DT = 1 / 60;
const newRun = (): Run => new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });

/** A round east from the survivor through `n` Walkers in a row, strong enough to kill each. */
function shoot(run: Run, n: number, pierce: number): void {
  const { x, z } = run.player;
  for (const e of run.enemies) e.alive = false;
  run.enemies.length = 0;
  for (let i = 0; i < n; i++) run.spawnEnemy('walker', x + 1.5 + i, z);
  run.hash.clear();
  run.enemies.forEach((e, i) => run.hash.insert(i, e.x, e.z));
  run.bullets.push(round({ x, z, prevX: x, prevZ: z, damage: 1e6, range: 30, pierce }));
  for (let i = 0; i < 120 && run.bullets.length > 0; i++) updateBullets(run, DT);
}

describe('bestRound', () => {
  it('is the most zombies one round killed on its way', () => {
    const run = newRun();
    expect(run.bestRound).toBe(0);
    shoot(run, 5, 2);
    expect(run.bestRound).toBe(3);
    shoot(run, 5, 0);
    expect(run.bestRound).toBe(3);
    shoot(run, 5, 9);
    expect(run.bestRound).toBe(5);
  });
});

describe('lastStepAt', () => {
  it('moves with the survivor\u2019s own steps, not with a shove', () => {
    const run = newRun();
    for (let i = 0; i < 60; i++) run.step(DT, { ...emptyInput(), move: { x: 0, z: 1 } });
    const at = run.lastStepAt;
    expect(at).toBeGreaterThan(0.9);
    run.player.x += 0.5;
    for (let i = 0; i < 60; i++) run.step(DT, emptyInput());
    expect(run.lastStepAt).toBe(at);
  });
});

describe('assisted', () => {
  it('stays false in play and turns true with any debug helper', () => {
    const played = newRun();
    for (let i = 0; i < 30; i++) played.step(DT, emptyInput());
    expect(played.assisted).toBe(false);
    const helpers: ((r: Run) => unknown)[] = [
      (r) => r.debugGrantXp(1),
      (r) => r.debugSkipTo(60),
      (r) => r.debugSpawnBoss(),
      (r) => r.debugKillAll(),
      (r) => spawnDebugCrowd(r, 1),
      (r) => teleportDebug(r, 5, 5),
      (r) => placeDebugCrate(r),
    ];
    for (const help of helpers) {
      const run = newRun();
      help(run);
      expect(run.assisted).toBe(true);
    }
  });
});
