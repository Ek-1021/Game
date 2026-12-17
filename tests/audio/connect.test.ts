import { describe, expect, it } from 'vitest';
import { connectAudio, type AudioControls } from '../../src/audio/connect';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings/settings';

class FakeEngine implements AudioControls {
  unlocks = 0;
  volume = -1;
  muted: boolean | null = null;
  suspends = 0;
  resumes = 0;
  unlock(): void {
    this.unlocks++;
  }
  setVolume(v: number): void {
    this.volume = v;
  }
  setMuted(m: boolean): void {
    this.muted = m;
  }
  suspend(): void {
    this.suspends++;
  }
  resume(): void {
    this.resumes++;
  }
}

function fakeSettings(initial: Partial<Settings> = {}) {
  let value: Settings = { ...DEFAULT_SETTINGS, ...initial };
  const listeners = new Set<(s: Readonly<Settings>) => void>();
  return {
    get: () => value,
    subscribe(fn: (s: Readonly<Settings>) => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    update(patch: Partial<Settings>) {
      value = { ...value, ...patch };
      for (const fn of listeners) fn(value);
    },
    get listenerCount() {
      return listeners.size;
    },
  };
}

function fakePage(): EventTarget & { hidden: boolean } {
  return Object.assign(new EventTarget(), { hidden: false });
}

describe('connectAudio', () => {
  it('applies the saved volume and mute at once and follows later changes', () => {
    const engine = new FakeEngine();
    const settings = fakeSettings({ volume: 0.3, muted: true });
    connectAudio(engine, settings, new EventTarget(), fakePage());
    expect(engine.volume).toBe(0.3);
    expect(engine.muted).toBe(true);
    settings.update({ volume: 0.9, muted: false });
    expect(engine.volume).toBe(0.9);
    expect(engine.muted).toBe(false);
  });

  it('unlocks on a touch, click or key, never before', () => {
    const engine = new FakeEngine();
    const target = new EventTarget();
    connectAudio(engine, fakeSettings(), target, fakePage());
    expect(engine.unlocks).toBe(0);
    target.dispatchEvent(new Event('pointerdown'));
    expect(engine.unlocks).toBe(1);
    target.dispatchEvent(new Event('keydown'));
    target.dispatchEvent(new Event('touchend'));
    // Later gestures resume a context the browser may have stopped.
    expect(engine.unlocks).toBe(3);
    target.dispatchEvent(new Event('mousemove'));
    expect(engine.unlocks).toBe(3);
  });

  it('stops the audio clock while the page is hidden', () => {
    const engine = new FakeEngine();
    const page = fakePage();
    connectAudio(engine, fakeSettings(), new EventTarget(), page);
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    expect(engine.suspends).toBe(1);
    expect(engine.resumes).toBe(0);
    page.hidden = false;
    page.dispatchEvent(new Event('visibilitychange'));
    expect(engine.resumes).toBe(1);
  });

  it('lets go of every listener when disconnected', () => {
    const engine = new FakeEngine();
    const target = new EventTarget();
    const page = fakePage();
    const settings = fakeSettings();
    const disconnect = connectAudio(engine, settings, target, page);
    disconnect();
    target.dispatchEvent(new Event('pointerdown'));
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    settings.update({ volume: 0.1 });
    expect(engine.unlocks).toBe(0);
    expect(engine.suspends).toBe(0);
    expect(engine.volume).toBe(DEFAULT_SETTINGS.volume);
    expect(settings.listenerCount).toBe(0);
  });
});
