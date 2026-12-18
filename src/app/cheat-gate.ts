/**
 * The Cheats setting as a gate (V3): while it is off, no cheat can be in
 * force. Turning it off takes every cheat of the run in play out of force
 * (Run.resetCheats); turning it on changes nothing until the player opens
 * the cheat panel. Other setting changes leave the run alone, so the ?debug
 * I key's god mode is not undone by, say, a volume change.
 */
import type { Settings } from '../settings/settings';

export interface CheatGateSettings {
  get(): Readonly<Settings>;
  subscribe(fn: (s: Readonly<Settings>) => void): () => void;
}

/** Listens for the Cheats setting turning off; returns an unsubscribe function. */
export function gateCheats(settings: CheatGateSettings, run: () => { resetCheats(): void }): () => void {
  let allowed = settings.get().cheats;
  return settings.subscribe((s) => {
    if (allowed && !s.cheats) run().resetCheats();
    allowed = s.cheats;
  });
}
