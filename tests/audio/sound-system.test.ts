import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import type { PlayOptions, SfxName } from '../../src/audio/sfx';
import { AudioEngine } from '../../src/audio/audio-engine';
import { SoundSystem } from '../../src/audio/sound-director';
import { SCAPE } from '../../src/audio/soundscape';
import { SURGE } from '../../src/config/balance';
import { fakeFactory } from './fake-audio';
import { Run } from '../../src/sim/run';

function setup(spawning = false) {
  const calls: { name: SfxName; opts: PlayOptions }[] = [];
  const sys = new SoundSystem({ play: (name, opts = {}) => void calls.push({ name, opts }), loop: () => undefined });
  const run = new Run({ seed: 2, aimMode: 'auto', spawning });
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

  it('has nobody moan in the ice of a freeze', () => {
    const { calls, sys, run, ctx } = setup();
    for (let i = 0; i < 30; i++) run.spawnEnemy('walker', run.player.x + 3 + (i % 5), run.player.z + Math.floor(i / 5));
    sys.frame(ctx());
    run.boosts.freeze = 8;
    for (let i = 0; i < 1200; i++) {
      run.time += 1 / 30;
      sys.frame(ctx());
    }
    expect(calls).toEqual([]);
  });

  it('holds the crowd\'s breath before a horde, its attacks included, but not the other warnings', () => {
    const { calls, sys, run, ctx } = setup(true);
    for (let i = 0; i < 30; i++) run.spawnEnemy('walker', run.player.x + 3 + (i % 5), run.player.z + Math.floor(i / 5));
    const moans = (from: number, to: number) => {
      calls.length = 0;
      for (run.time = from; run.time < to; run.time += 1 / 30) {
        // The events of a frame are voiced before the frame itself.
        sys.onEvents([{ type: 'walkerWindup', id: 1 }], ctx());
        sys.frame(ctx());
      }
      return calls.filter((c) => c.name === 'moan').length;
    };
    const start = SURGE.atSecond - SCAPE.hushSec;
    expect(moans(start - 10, start - 0.01)).toBeGreaterThan(7);
    // From its very first frame to its last.
    expect(moans(start + 0.001, SURGE.atSecond - 0.001)).toBe(0);
    run.time = SURGE.atSecond - 1;
    calls.length = 0;
    sys.onEvents(
      [
        { type: 'spitCharge', id: 2 },
        { type: 'runnerPounce', id: 3, x: 1, z: 0 },
        { type: 'tankWindup', id: 4, x: 1, z: 0, radius: 2, sec: 1 },
      ],
      ctx(),
    );
    expect(calls.map((c) => c.name)).toEqual(['spitCharge', 'runnerShriek', 'tankGrowl']);
    // The first events after it are heard again, though the last frame was still in the hush.
    sys.frame(ctx());
    run.time = SURGE.atSecond + 0.01;
    calls.length = 0;
    sys.onEvents([{ type: 'walkerWindup', id: 1 }], ctx());
    expect(calls.map((c) => c.name)).toEqual(['moan']);
  });

  it('lets all three voices of a horde through, though the crowd was moaning until then', () => {
    const f = fakeFactory();
    const e = new AudioEngine(f.create);
    e.unlock();
    const audio = f.made[0]!;
    // The longest recording (s).
    e.setSamples('moan', [audio.createBuffer(1, 1.5 * 8000, 8000) as unknown as AudioBuffer]);
    const sys = new SoundSystem(e);
    const { run, ctx } = setup();
    // The clock moved on by hand (?debug) skips the hush, so two moans still ring when the horde comes.
    for (const t of [10, 11.1]) {
      run.time = t;
      audio.currentTime = t;
      sys.onEvents([{ type: 'walkerWindup', id: 1 }], ctx());
    }
    run.time = SURGE.atSecond + 60;
    audio.currentTime = 11.2;
    const before = audio.started().length;
    sys.onEvents([{ type: 'surge', count: 5 }], ctx());
    expect(audio.started().length - before).toBe(3);
  });
});
