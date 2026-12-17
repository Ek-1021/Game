import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import { RUN } from '../../src/config/balance';
import { GameView } from '../../src/render/game-view';
import { QUALITY } from '../../src/render/quality';
import { Run } from '../../src/sim/run';

function ctx(run: Run, alpha = 1, quality = QUALITY.high): FrameContext {
  return { run, alpha, dt: RUN.fixedDt, time: 0, screen: 'playing', quality } as unknown as FrameContext;
}

describe('GameView', () => {
  const scene = new Scene();
  const view = new GameView(scene, QUALITY.high);

  it('draws every zombie in its crowd, corpses included, and the boss on its own', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    run.spawnEnemy('walker', 3, 0);
    run.spawnEnemy('walker', -3, 0);
    const dead = run.spawnEnemy('walker', 0, 3);
    run.spawnEnemy('spitter', 5, 5);
    run.spawnEnemy('spitter', -5, 5);
    run.spawnEnemy('boss', 0, -6);
    run.killEnemy(dead, 0, 1);
    view.frame(ctx(run));
    expect(view.walkers.count).toBe(3);
    expect(view.spitters.count).toBe(2);
    expect(view.bosses.count).toBe(1);
    // one blob per zombie plus the survivor
    expect(view.blobs.mesh.count).toBe(7);
  });

  it('interpolates the survivor between simulation steps and forgets vanished zombies', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    run.spawnEnemy('walker', 3, 0);
    view.frame(ctx(run));
    expect(view.trackedEnemies()).toBe(1);
    run.player.prevX = 0;
    run.player.x = 1;
    run.enemies.length = 0;
    view.frame(ctx(run, 0.5));
    expect(view.survivor.position.x).toBeCloseTo(0.5);
    expect(view.trackedEnemies()).toBe(0);
  });

  it('kicks the survivor recoil on a shot and casts crowd shadows only on high quality', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    view.onEvents([{ type: 'shot', x: 0, z: 0, dirX: 0, dirZ: 1 }]);
    expect(view.recoil).toBe(1);
    view.onQuality(QUALITY.medium);
    expect(view.walkers.meshes.every((m) => !m.castShadow)).toBe(true);
    view.onQuality(QUALITY.high);
    expect(view.walkers.meshes.every((m) => m.castShadow)).toBe(true);
  });
});
