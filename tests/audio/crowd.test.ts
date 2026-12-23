/** The engine under a real crowd: 90 zombies, the minigun, and every blow heard. */
import { expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import { spawnDebugCrowd } from '../../src/app/debug';
import { AudioEngine } from '../../src/audio/audio-engine';
import { SoundSystem } from '../../src/audio/sound-director';
import { RUN } from '../../src/config/balance';
import { Run } from '../../src/sim/run';
import { KitingBot } from '../sim/kiting-bot';
import { fakeFactory } from './fake-audio';

it('plays every blow the survivor takes in a crowd', () => {
  const f = fakeFactory();
  const e = new AudioEngine(f.create);
  e.unlock();
  const ctx = f.made[0]!;
  let blows = 0;
  let heard = 0;
  const sys = new SoundSystem({
    play: (name, opts) => {
      const n0 = ctx.nodes.length;
      e.play(name, opts);
      if (name === 'hurt') {
        blows++;
        if (ctx.nodes.length > n0) heard++;
      }
      ctx.nodes.length = 0;
    },
    loop: (...a) => e.loop(...a),
  });
  const run = new Run({ seed: 5, aimMode: 'auto', spawning: false, crates: false });
  run.cheatGun('minigun');
  const bot = new KitingBot();
  for (let i = 0; i < 60 * 30; i++) {
    if (run.aliveCount() < 60) spawnDebugCrowd(run, 90 - run.aliveCount(), i + 1);
    run.player.hp = 1e6;
    run.step(RUN.fixedDt, bot.input(run));
    while (run.state === 'levelup') run.choose(0);
    ctx.currentTime += RUN.fixedDt;
    const frame = { run, dt: RUN.fixedDt, screen: 'playing' } as unknown as FrameContext;
    sys.onEvents(run.drainEvents(), frame);
    sys.frame(frame);
  }
  expect(blows).toBeGreaterThan(0);
  expect(heard).toBe(blows);
});
