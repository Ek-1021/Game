/**
 * The Cheats setting as a gate (V3): turning it off takes every cheat of the
 * run in play out of force; nothing else touches the run.
 */
import { describe, expect, it } from 'vitest';
import { gateCheats } from '../../src/app/cheat-gate';
import { SettingsStore } from '../../src/settings/settings';

function setup(cheats: boolean) {
  const settings = new SettingsStore(null);
  settings.update({ cheats });
  let resets = 0;
  const run = { resetCheats: () => resets++ };
  const stop = gateCheats(settings, () => run);
  return { settings, resets: () => resets, stop };
}

describe('gateCheats', () => {
  it('resets the cheats when the setting turns off', () => {
    const g = setup(true);
    g.settings.update({ cheats: false });
    expect(g.resets()).toBe(1);
  });

  it('leaves the run alone for any other change, and when the setting turns on', () => {
    const g = setup(false);
    g.settings.update({ volume: 0.3 });
    g.settings.update({ cheats: true });
    g.settings.update({ muted: true });
    expect(g.resets()).toBe(0);
    g.settings.update({ cheats: false });
    g.settings.update({ volume: 0.5 });
    expect(g.resets()).toBe(1);
  });

  it('stops listening when told to', () => {
    const g = setup(true);
    g.stop();
    g.settings.update({ cheats: false });
    expect(g.resets()).toBe(0);
  });

  it('reaches the run in play at the time of the change (a new run replaces the old one)', () => {
    const settings = new SettingsStore(null);
    settings.update({ cheats: true });
    const hits: string[] = [];
    let current = { resetCheats: () => hits.push('first') };
    gateCheats(settings, () => current);
    current = { resetCheats: () => hits.push('second') };
    settings.update({ cheats: false });
    expect(hits).toEqual(['second']);
  });
});
