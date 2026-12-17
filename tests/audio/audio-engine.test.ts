import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../src/audio/audio-engine';
import { SFX_NAMES } from '../../src/audio/sfx';
import { type FakeParam, fakeFactory } from './fake-audio';

describe('AudioEngine', () => {
  it('ignores play requests before the first touch and makes no context', () => {
    const f = fakeFactory();
    const e = new AudioEngine(f.create);
    expect(() => e.play('pistol')).not.toThrow();
    expect(f.made.length).toBe(0);
    expect(e.unlocked).toBe(false);
  });

  it('opens one context however often it is unlocked, and resumes it', () => {
    const f = fakeFactory();
    const e = new AudioEngine(f.create);
    e.unlock();
    e.unlock();
    expect(f.made.length).toBe(1);
    expect(f.made[0]!.resumes).toBeGreaterThanOrEqual(1);
    expect(e.unlocked).toBe(true);
  });

  it('keeps the mute and volume chosen before the unlock', () => {
    const f = fakeFactory();
    const e = new AudioEngine(f.create);
    e.setVolume(0.5);
    e.setMuted(true);
    e.unlock();
    const ctx = f.made[0]!;
    expect(e.output()).not.toBeNull();
    const before = ctx.started().length;
    e.play('pistol');
    // Muted: nothing new starts.
    expect(ctx.started().length).toBe(before);
    e.setMuted(false);
    expect((e.output() as unknown as { gain: FakeParam }).gain.value).toBeCloseTo(0.5, 5);
    e.play('pistol');
    expect(ctx.started().length).toBeGreaterThan(before);
  });

  it('builds a playable sound for every effect, all routed to the speakers', () => {
    const f = fakeFactory();
    const e = new AudioEngine(f.create);
    e.unlock();
    const ctx = f.made[0]!;
    for (const name of SFX_NAMES) {
      const n0 = ctx.nodes.length;
      const s0 = ctx.started().length;
      expect(() => e.play(name, { pitch: 1.3, pan: -0.5, volume: 0.7 }), name).not.toThrow();
      const fresh = ctx.started().slice(s0);
      expect(fresh.length, name).toBeGreaterThan(0);
      for (const src of fresh) expect(ctx.reaches(src), `${name} reaches destination`).toBe(true);
      expect(ctx.nodes.length).toBeGreaterThan(n0);
      ctx.currentTime += 10;
    }
  });

  it('caps how many copies of one sound play at once', () => {
    const f = fakeFactory();
    const e = new AudioEngine(f.create);
    e.unlock();
    for (let i = 0; i < 100; i++) e.play('hit');
    expect(e.activeVoices('hit')).toBeLessThanOrEqual(e.maxVoices('hit'));
    expect(e.activeVoices('hit')).toBeGreaterThan(0);
    f.made[0]!.currentTime += 5;
    expect(e.activeVoices('hit')).toBe(0);
  });

  it('plays a recording in place of the synthesised sound when one is given', () => {
    const f = fakeFactory();
    const e = new AudioEngine(f.create);
    e.unlock();
    const ctx = f.made[0]!;
    const buf = ctx.createBuffer(1, 800, 8000) as unknown as AudioBuffer;
    e.setSample('pistol', buf);
    const s0 = ctx.started().length;
    e.play('pistol', { pitch: 1.5 });
    const fresh = ctx.started().slice(s0);
    expect(fresh.length).toBe(1);
    expect(fresh[0]!.buffer).toBe(buf);
    expect(fresh[0]!.playbackRate.value).toBeCloseTo(1.5, 5);
  });

  it('suspends and resumes with the page', () => {
    const f = fakeFactory();
    const e = new AudioEngine(f.create);
    e.suspend();
    e.unlock();
    e.suspend();
    expect(f.made[0]!.suspends).toBe(1);
    e.resume();
    expect(f.made[0]!.state).toBe('running');
  });
});
