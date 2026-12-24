import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../src/audio/audio-engine';
import { LOOP_MIX, MIX, SFX_NAMES } from '../../src/audio/sfx';
import { type FakeAudioContext, type FakeNode, type FakeParam, type FakeSource, fakeFactory } from './fake-audio';

/** An unlocked engine and its context. */
function open() {
  const f = fakeFactory();
  const e = new AudioEngine(f.create);
  e.unlock();
  return { e, ctx: f.made[0]! };
}

const buffer = (ctx: FakeAudioContext, sec = 1) => ctx.createBuffer(1, sec * 8000, 8000) as unknown as AudioBuffer;
const gainOf = (n: FakeNode) => (n as unknown as { gain: FakeParam }).gain;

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
    const { e, ctx } = open();
    const buf = buffer(ctx);
    e.setSamples('pistol', [buf]);
    const s0 = ctx.started().length;
    e.play('pistol', { pitch: 1.5 });
    const fresh = ctx.started().slice(s0);
    expect(fresh.length).toBe(1);
    expect(fresh[0]!.buffer).toBe(buf);
    expect(fresh[0]!.playbackRate.value).toBeCloseTo(1.5, 5);
    e.setSamples('pistol', []);
    e.play('pistol');
    expect(ctx.started().slice(s0 + 1).some((s) => s.buffer === buf)).toBe(false);
  });

  it('plays every recording of a sound and never one twice in a row', () => {
    const { e, ctx } = open();
    const takes = [1, 2, 3].map(() => buffer(ctx));
    e.setSamples('moan', takes);
    const played: unknown[] = [];
    for (let i = 0; i < 60; i++) {
      const s0 = ctx.started().length;
      e.play('moan');
      played.push(ctx.started()[s0]!.buffer);
      ctx.currentTime += 3;
    }
    expect(new Set(played)).toEqual(new Set(takes));
    for (let i = 1; i < played.length; i++) expect(played[i]).not.toBe(played[i - 1]);
  });

  it('always plays the hurt sound, in place of something that matters less, when every voice is taken', () => {
    const { e } = open();
    const total = () => SFX_NAMES.reduce((n, name) => n + e.activeVoices(name), 0);
    const crowd = ['hit', 'death', 'moan', 'xp', 'crit', 'ricochet', 'woodHit', 'acidSizzle', 'pistol', 'rifle', 'minigun', 'shotgun'] as const;
    for (const name of crowd) for (let i = 0; i < 10; i++) e.play(name);
    const full = total();
    e.play('xp');
    expect(total()).toBe(full);
    const guns = e.activeVoices('pistol') + e.activeVoices('rifle');
    e.play('hurt');
    expect(e.activeVoices('hurt')).toBe(1);
    expect(total()).toBe(full);
    // The room came from the crowd, not from the guns.
    expect(e.activeVoices('pistol') + e.activeVoices('rifle')).toBe(guns);
    // Blow after blow: the newest is always heard.
    for (let i = 0; i < 5; i++) e.play('hurt');
    expect(e.activeVoices('hurt')).toBe(e.maxVoices('hurt'));
  });

  it('lowers the world, but not the blow itself, for a moment when the survivor is hurt', () => {
    const { e, ctx } = open();
    e.play('pistol');
    const master = e.output() as unknown as FakeNode;
    const world = ctx.nodes.find((n) => n.kind === 'gain' && n !== master && n.outputs.includes(master))!;
    const before = ctx.nodes.length;
    e.play('hurt');
    const dips = gainOf(world).events.filter((ev) => ev.type === 'target');
    expect(dips[0]!.value).toBeLessThan(0.5);
    expect(dips.at(-1)!.value).toBe(1);
    expect(dips.at(-1)!.time).toBeLessThan(0.5);
    const voice = ctx.nodes[before]!;
    expect(voice.outputs).toContain(master);
    expect(gainOf(voice).value).toBeCloseTo(MIX.hurt, 5);
  });

  it('starts a loop once, moves its level, and stops it at 0', () => {
    const { e, ctx } = open();
    const buf = buffer(ctx, 2);
    // Asked for before its recording has arrived: starts when it does.
    e.loop('wind', 0.5);
    const s0 = ctx.started().length;
    e.setLoop('wind', { buffer: buf, start: 0.2, end: 1.7 });
    for (let i = 0; i < 10; i++) e.loop('wind', 0.5);
    const src = ctx.started().slice(s0) as (FakeSource & { loopStart: number; loopEnd: number })[];
    expect(src.length).toBe(1);
    expect([src[0]!.loop, src[0]!.loopStart, src[0]!.loopEnd]).toEqual([true, 0.2, 1.7]);
    expect(ctx.reaches(src[0]!)).toBe(true);
    const gain = gainOf(src[0]!.outputs[0]!);
    expect(gain.events.at(-1)!.value).toBeCloseTo(0.5 * LOOP_MIX.wind, 5);
    e.loop('wind', 1);
    expect(gain.events.at(-1)!.value).toBeCloseTo(LOOP_MIX.wind, 5);
    expect(src[0]!.stopped).toBe(false);
    e.loop('wind', 0);
    expect(src[0]!.stopped).toBe(true);
    e.loop('wind', 1);
    expect(ctx.started().length).toBe(s0 + 2);
  });

  it('keeps a loop silent at its start when it is moved again before the audio clock runs', () => {
    const { e, ctx } = open();
    e.setLoop('wind', { buffer: buffer(ctx, 2), start: 0, end: 2 });
    ctx.currentTime = 3;
    const s0 = ctx.started().length;
    e.loop('wind', 0.5, 3, 1);
    // The clock stands still (a page just unlocked), the game goes on.
    e.loop('wind', 0.2, 3, 0.5);
    e.loop('wind', 0.1, 3, 0.4);
    const src = ctx.started()[s0]!;
    const gain = gainOf(src.outputs[0]!);
    expect(gain.at(3)).toBe(0);
    for (let t = 3; t < 12; t += 0.1) expect(gain.at(t)).toBeLessThanOrEqual(0.1 * LOOP_MIX.wind + 1e-9);
    expect(gain.at(60)).toBeCloseTo(0.1 * LOOP_MIX.wind, 5);
    expect(src.playbackRate.at(3)).toBeCloseTo(0.4, 5);
    // Later moves go on from wherever the fade is.
    const mid = gain.at(4);
    ctx.currentTime = 4;
    e.loop('wind', 1, 3, 0.4);
    e.loop('wind', 0.8, 3, 0.4);
    expect(gain.at(4)).toBeCloseTo(mid, 9);
  });

  it('cuts a voice that has not begun yet without letting it swell', () => {
    const { e, ctx } = open();
    e.setSamples('hurt', [buffer(ctx)]);
    const n0 = ctx.nodes.length;
    // One more than fits, all at the same moment: the oldest is cut before its first sample.
    for (let i = 0; i <= e.maxVoices('hurt'); i++) e.play('hurt', { volume: 0.1 });
    const gain = gainOf(ctx.nodes[n0]!);
    for (let t = 0; t < 0.1; t += 0.001) expect(gain.at(t)).toBeLessThanOrEqual(0.1 * MIX.hurt + 1e-9);
    expect(gain.at(0.1)).toBeLessThan(0.001);
  });

  it('fades a voice that is already heard when it is cut', () => {
    const { e, ctx } = open();
    e.setSamples('hurt', [buffer(ctx)]);
    const n0 = ctx.nodes.length;
    e.play('hurt');
    ctx.currentTime = 0.5;
    for (let i = 0; i < e.maxVoices('hurt'); i++) e.play('hurt');
    const gain = gainOf(ctx.nodes[n0]!);
    expect(gain.at(0.5)).toBeCloseTo(MIX.hurt, 5);
    expect(gain.at(0.6)).toBeLessThan(0.001);
  });

  it('decodes a file only once the first touch has opened the audio', async () => {
    const f = fakeFactory();
    const e = new AudioEngine(f.create);
    let done = false;
    const job = e.decode(new ArrayBuffer(16)).then((b) => {
      done = true;
      return b;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    e.unlock();
    expect((await job).duration).toBeGreaterThan(0);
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
