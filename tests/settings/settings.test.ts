import { describe, expect, it } from 'vitest';
import { DEFAULT_CRATE_SETTINGS } from '../../src/config/balance';
import { customCrates, DEFAULT_SETTINGS, SettingsStore, type KeyValueStorage } from '../../src/settings/settings';

function memory(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? (data[k] as string) : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe('SettingsStore', () => {
  it('starts from the defaults on empty storage', () => {
    const s = new SettingsStore(memory());
    expect(s.get()).toEqual({
      aimMode: 'auto',
      volume: 0.8,
      muted: false,
      quality: 'auto',
      showFps: false,
      extraInfo: true,
      zoom: 1,
      lang: 'en',
      cheats: false,
      character: 'soldier',
      map: 'cinderfall',
      difficulty: 'normal',
      timeOfDay: 'day',
      crates: DEFAULT_CRATE_SETTINGS,
    });
    expect(DEFAULT_SETTINGS.aimMode).toBe('auto');
  });

  it('persists updates', () => {
    const store = memory();
    new SettingsStore(store).update({ aimMode: 'manual', muted: true, extraInfo: false });
    const again = new SettingsStore(store);
    expect(again.get().aimMode).toBe('manual');
    expect(again.get().muted).toBe(true);
    expect(again.get().extraInfo).toBe(false);
  });

  it('falls back to defaults on broken JSON', () => {
    const s = new SettingsStore(memory({ 'son-nobet.settings.v1': '{not json' }));
    expect(s.get()).toEqual(DEFAULT_SETTINGS);
  });

  it('clamps and validates values', () => {
    const s = new SettingsStore(memory({ 'son-nobet.settings.v1': JSON.stringify({ volume: 5, aimMode: 'laser', quality: 'ultra', showFps: 'yes', extraInfo: 'no' }) }));
    expect(s.get().volume).toBe(1);
    expect(s.get().extraInfo).toBe(true);
    expect(s.get().aimMode).toBe('auto');
    expect(s.get().quality).toBe('auto');
    expect(s.get().showFps).toBe(false);
    s.update({ volume: -2 });
    expect(s.get().volume).toBe(0);
  });

  it('notifies subscribers until they unsubscribe', () => {
    const s = new SettingsStore(memory());
    const seen: string[] = [];
    const off = s.subscribe((v) => seen.push(v.aimMode));
    s.update({ aimMode: 'manual' });
    off();
    s.update({ aimMode: 'auto' });
    expect(seen).toEqual(['manual']);
  });

  it('keeps working when storage throws (private mode)', () => {
    const s = new SettingsStore({
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    });
    s.update({ muted: true });
    expect(s.get().muted).toBe(true);
  });

  it('starts in English and keeps a chosen language', () => {
    const store = memory();
    expect(new SettingsStore(store).get().lang).toBe('en');
    new SettingsStore(store).update({ lang: 'tr' });
    expect(new SettingsStore(store).get().lang).toBe('tr');
  });

  it('reads an older save without a language, or with an unknown one, as English', () => {
    const old = memory({ 'son-nobet.settings.v1': JSON.stringify({ aimMode: 'manual', volume: 0.5, muted: false, quality: 'low', showFps: true }) });
    expect(new SettingsStore(old).get()).toMatchObject({ aimMode: 'manual', lang: 'en' });
    const odd = memory({ 'son-nobet.settings.v1': JSON.stringify({ lang: 'de' }) });
    expect(new SettingsStore(odd).get().lang).toBe('en');
  });

  it('keeps the map’s options for the next run, and reads an older or broken save as the city, Normal, by day (Y6)', () => {
    const store = memory();
    new SettingsStore(store).update({ difficulty: 'nightmare', timeOfDay: 'night' });
    expect(new SettingsStore(store).get()).toMatchObject({ map: 'cinderfall', difficulty: 'nightmare', timeOfDay: 'night' });
    const old = memory({ 'son-nobet.settings.v1': JSON.stringify({ aimMode: 'manual' }) });
    expect(new SettingsStore(old).get()).toMatchObject({ map: 'cinderfall', difficulty: 'normal', timeOfDay: 'day' });
    const odd = memory({ 'son-nobet.settings.v1': JSON.stringify({ map: 'moon', difficulty: 'insane', timeOfDay: 7 }) });
    expect(new SettingsStore(odd).get()).toMatchObject({ map: 'cinderfall', difficulty: 'normal', timeOfDay: 'day' });
  });

  it('reads a save with the map’s first name in it as the same map, and keeps the rest of the save', () => {
    const saved = memory({ 'son-nobet.settings.v1': JSON.stringify({ map: 'demirkent', difficulty: 'hard', timeOfDay: 'night', lang: 'tr', volume: 0.3 }) });
    expect(new SettingsStore(saved).get()).toMatchObject({ map: 'cinderfall', difficulty: 'hard', timeOfDay: 'night', lang: 'tr', volume: 0.3 });
  });

  it('starts every visit with cheats off, whatever was picked in the last one', () => {
    const store = memory();
    const visit = new SettingsStore(store);
    expect(visit.get().cheats).toBe(false);
    visit.update({ cheats: true });
    visit.update({ volume: 0.5 });
    expect(visit.get().cheats).toBe(true);
    expect(new SettingsStore(store).get()).toMatchObject({ cheats: false, volume: 0.5 });
  });

  it('keeps a custom run’s crate settings, each part it does not know at its default', () => {
    const store = memory();
    const crates = { ...DEFAULT_CRATE_SETTINGS, rate: 3, rarity: { ...DEFAULT_CRATE_SETTINGS.rarity, gun: 'common' } } as const;
    new SettingsStore(store).update({ crates });
    expect(new SettingsStore(store).get().crates).toEqual(crates);
    expect(customCrates(crates)).toBe(true);
    expect(customCrates(DEFAULT_CRATE_SETTINGS)).toBe(false);
    const odd = memory({ 'son-nobet.settings.v1': JSON.stringify({ crates: { rate: 7.7, duration: 'long', rarity: { gun: 'never', heal: 'mythic' } } }) });
    expect(new SettingsStore(odd).get().crates).toEqual({ ...DEFAULT_CRATE_SETTINGS, rarity: { ...DEFAULT_CRATE_SETTINGS.rarity, gun: 'never' } });
  });

  it('reads an older save without the cheats setting, or a broken one, as cheats off', () => {
    const old = memory({ 'son-nobet.settings.v1': JSON.stringify({ aimMode: 'manual', lang: 'tr' }) });
    expect(new SettingsStore(old).get()).toMatchObject({ aimMode: 'manual', lang: 'tr', cheats: false });
    const odd = memory({ 'son-nobet.settings.v1': JSON.stringify({ cheats: 'yes' }) });
    expect(new SettingsStore(odd).get().cheats).toBe(false);
  });
});
