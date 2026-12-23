import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import type { PlayOptions, SfxName } from '../../src/audio/sfx';
import { SoundSystem } from '../../src/audio/sound-director';
import { Run } from '../../src/sim/run';

function setup() {
  const calls: { name: SfxName; opts: PlayOptions }[] = [];
  const sys = new SoundSystem({ play: (name, opts = {}) => void calls.push({ name, opts }), loop: () => undefined });
  const run = new Run({ seed: 2, aimMode: 'auto', spawning: false });
  let screen = 'playing';
  const ctx = () => ({ run, alpha: 1, dt: 1 / 60, time: run.time, screen, quality: {} }) as unknown as FrameContext;
  return { calls, sys, run, ctx, setScreen: (s: string) => (screen = s) };
}

describe('SoundSystem', () => {
  it('voices run events relative to the survivor', () => {
    const { calls, sys, run, ctx } = setup();
    run.player.x = 50;
    sys.onEvents([{ type: 'spitFired', id: 1, x: 40, z: 0 }], ctx());
    expect(calls[0]!.name).toBe('spitFire');
    expect(calls[0]!.opts.pan!).toBeLessThan(0);
  });

  it('lets a nearby crowd moan now and then, and stays quiet while paused', () => {
    const { calls, sys, run, ctx, setScreen } = setup();
    for (let i = 0; i < 30; i++) run.spawnEnemy('walker', run.player.x + 3 + (i % 5), run.player.z + Math.floor(i / 5));
    sys.frame(ctx());
    // 40 s of play: at most one moan a second.
    for (let i = 0; i < 1200; i++) {
      run.time += 1 / 30;
      sys.frame(ctx());
    }
    const moans = calls.filter((c) => c.name === 'moan').length;
    expect(moans).toBeGreaterThan(3);
    expect(moans).toBeLessThanOrEqual(41);
    setScreen('paused');
    calls.length = 0;
    for (let i = 0; i < 1200; i++) {
      run.time += 1 / 30;
      sys.frame(ctx());
    }
    expect(calls.length).toBe(0);
  });
});
