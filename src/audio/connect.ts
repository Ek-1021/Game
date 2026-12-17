/**
 * Ties the audio engine to the page: a user gesture unlocks it, the volume
 * and mute settings follow the store, and the audio clock stops while the
 * tab is hidden.
 */
import type { Settings } from '../settings/settings';

/** The parts of the AudioEngine the page drives. */
export interface AudioControls {
  unlock(): void;
  setVolume(v: number): void;
  setMuted(m: boolean): void;
  suspend(): void;
  resume(): void;
}

export interface SettingsSource {
  get(): Readonly<Settings>;
  subscribe(fn: (s: Readonly<Settings>) => void): () => void;
}

/** Gestures that browsers accept as permission to start audio. */
const GESTURES = ['pointerdown', 'touchend', 'keydown'] as const;

/**
 * `gestures` receives the touches, clicks and keys (the window); `page` is the
 * document, read for `hidden`. Returns a function that removes every listener.
 */
export function connectAudio(
  engine: AudioControls,
  settings: SettingsSource,
  gestures: EventTarget,
  page: EventTarget & { readonly hidden: boolean },
): () => void {
  const apply = (s: Readonly<Settings>) => {
    engine.setVolume(s.volume);
    engine.setMuted(s.muted);
  };
  apply(settings.get());
  const unsubscribe = settings.subscribe(apply);

  // Every gesture unlocks: the context is made once and resumed each time,
  // so audio the browser stopped comes back on the next touch.
  const onGesture = () => engine.unlock();
  for (const type of GESTURES) gestures.addEventListener(type, onGesture, { capture: true, passive: true });

  const onVisibility = () => {
    if (page.hidden) engine.suspend();
    else engine.resume();
  };
  page.addEventListener('visibilitychange', onVisibility);

  return () => {
    unsubscribe();
    for (const type of GESTURES) gestures.removeEventListener(type, onGesture, { capture: true });
    page.removeEventListener('visibilitychange', onVisibility);
  };
}
