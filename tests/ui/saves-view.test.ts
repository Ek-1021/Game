// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { AchievementStore, noLifetime } from '../../src/achievements/store';
import type { ChallengeId } from '../../src/config/balance';
import { stringsFor } from '../../src/config/strings';
import { DEFAULT_SETTINGS, SettingsStore } from '../../src/settings/settings';
import { Menus } from '../../src/ui/menus';
import { fakeSaves, RUN_INFO } from './fake-saves';

const EN = stringsFor('en');

function make() {
  const parent = document.createElement('div');
  document.body.append(parent);
  const saves = fakeSaves();
  const played: (ChallengeId | undefined)[] = [];
  const store = new AchievementStore(null);
  const menus = new Menus(parent, {
    actions: { play: (c) => void played.push(c), resume() {}, retry() {}, mainMenu() {} },
    settings: new SettingsStore(null),
    isTouch: () => false,
    achievements: { store, world: null, earned: () => [], voided: () => null, onUnlock: () => () => {} },
    saves,
  });
  const find = (sel: string) => menus.el.querySelector<HTMLElement>(sel)!;
  const labels = () => [...menus.el.querySelectorAll('nav.actions button')].map((b) => b.firstChild?.textContent);
  const press = (label: string) => [...menus.el.querySelectorAll('button')].find((b) => b.firstChild?.textContent === label)!.click();
  const title = () => menus.el.querySelector('h1, h2')?.textContent;
  return { menus, saves, played, store, find, labels, press, title };
}

beforeEach(() => void (document.body.innerHTML = ''));

describe('the main menu', () => {
  it('has four ways on, and a fifth only while a run waits', () => {
    const g = make();
    g.menus.showMain();
    expect(g.labels()).toEqual([EN.menu.play, EN.career.title, EN.menu.settings, EN.menu.wiki]);
    expect(g.find('.primary').textContent).toBe(EN.menu.play);
    g.saves.now.run = RUN_INFO;
    g.menus.showMain();
    expect(g.labels()).toEqual([EN.menu.continueRun, EN.menu.play, EN.career.title, EN.menu.settings, EN.menu.wiki]);
    expect(g.find('.primary').textContent).toBe(`${EN.menu.continueRun}07:32 · Level 9`);
    g.press(EN.menu.continueRun);
    expect(g.saves.told).toEqual(['resume']);
  });

  it('comes back without the run when it can no longer be read', () => {
    const g = make();
    g.saves.now.run = RUN_INFO;
    g.menus.showMain();
    g.saves.now.run = null;
    g.press(EN.menu.continueRun);
    expect(g.labels()[0]).toBe(EN.menu.play);
  });
});

describe('a new run while one waits', () => {
  it('asks first, from the map and from a challenge, and goes back to where it was asked', () => {
    const g = make();
    g.saves.now.run = RUN_INFO;
    g.menus.showMaps(() => {});
    g.find('.map-card button, button.map-card').click();
    expect(g.title()).toBe(EN.saves.replaceTitle);
    expect(g.menus.el.textContent).toContain('07:32 · Level 9');
    expect(g.played).toEqual([]);
    g.press(EN.saves.replaceNo);
    expect(g.title()).toBe(EN.maps.title);
    g.menus.showChallenge('marathon', () => {});
    g.press(EN.challenges.play);
    g.press(EN.saves.replaceYes);
    expect(g.played).toEqual(['marathon']);
  });

  it('starts at once when nothing waits', () => {
    const g = make();
    g.menus.showMaps(() => {});
    g.find('.map-card button, button.map-card').click();
    expect(g.played).toEqual([undefined]);
  });
});

describe('the three saves', () => {
  it('show what is in each, and a tap goes on with one', () => {
    const g = make();
    const [first] = g.saves.infos;
    Object.assign(first!, { empty: false, achievements: 7, run: RUN_INFO });
    first!.totals.sums.playSec = 3 * 3600 + 20 * 60;
    g.menus.showMain();
    g.find('.slot-button').click();
    expect(g.title()).toBe(EN.saves.title);
    const card = g.find('[data-slot="1"]');
    expect(card.classList.contains('current')).toBe(true);
    expect(card.textContent).toContain('3 h 20 min played');
    expect(card.textContent).toContain('7 of 50');
    expect(card.textContent).toContain('07:32 · Level 9 · Night · Hard');
    expect(g.find('[data-slot="2"]').textContent).toBe(`${EN.saves.name(2)}${EN.saves.empty}`);
    g.find('[data-key="slot:2"]').click();
    expect(g.saves.told).toEqual(['select 2']);
    expect(g.find('.slot-button').textContent).toBe(EN.saves.name(2));
  });

  it('are erased only after a question', () => {
    const g = make();
    g.saves.infos[2]!.empty = false;
    g.menus.showSaves(() => {});
    expect(g.menus.el.querySelectorAll('.slot-erase')).toHaveLength(1);
    g.find('.slot-erase').click();
    expect(g.title()).toBe(EN.saves.eraseTitle(3));
    expect(document.activeElement?.textContent).toBe(EN.saves.eraseNo);
    expect(g.menus.escape()).toBe(true);
    expect(g.saves.told).toEqual([]);
    g.find('.slot-erase').click();
    g.press(EN.saves.eraseYes);
    expect(g.saves.told).toEqual(['erase 3']);
    expect(g.menus.el.querySelectorAll('.slot-erase')).toHaveLength(0);
  });
});

describe('the career', () => {
  it('holds the statistics of all runs beside the achievements, and each resets alone', () => {
    const g = make();
    g.store.add({ unlocked: { firstKill: 1 }, lifetime: noLifetime() });
    const t = g.saves.now.totals;
    Object.assign(t.sums, { playSec: 5400, runs: 4, wins: 1, shots: 200, hits: 150, walked: 12_340 });
    Object.assign(t.kills, { walker: 90, tank: 3 });
    t.gunSec.shotgun = 900;
    t.best.time = 700;
    g.menus.showMain();
    g.press(EN.career.title);
    expect(g.menus.el.querySelectorAll('.ach-row').length).toBeGreaterThan(0);
    g.press(EN.career.stats);
    const total = (key: string) => g.find(`[data-total="${key}"] dd`).textContent;
    expect(['playtime', 'runs', 'wins', 'bestTime', 'kills', 'kills:tank', 'accuracy', 'gun', 'walked'].map(total)).toEqual([
      '1 h 30 min', '4', '1', '11:40', '93', '3', '75%', EN.upgrades.shotgun.name, '12.3 km',
    ]);
    g.press(EN.career.reset);
    g.press(EN.career.resetNo);
    expect(g.saves.told).toEqual([]);
    g.press(EN.career.reset);
    g.press(EN.career.resetYes);
    expect(g.saves.told).toEqual(['reset']);
    // Back on the page it was asked from, with nothing left to reset.
    expect(g.menus.el.textContent).toContain(EN.career.none);
    expect(g.find('.ach-reset').hasAttribute('disabled')).toBe(true);
    expect(g.store.get().unlocked.firstKill).toBe(1);
  });
});

describe('the camera zoom', () => {
  it('writes the setting while the slider moves and lets the city be seen', () => {
    const g = make();
    g.menus.showSettings(() => {});
    const slider = g.find('[data-key="settings-zoom"]') as HTMLInputElement;
    expect(slider.value).toBe('100');
    expect(g.menus.peeking).toBe(false);
    slider.value = '135';
    slider.dispatchEvent(new Event('input'));
    expect(g.menus.peeking).toBe(true);
    expect(g.find('.zoom-row output').textContent).toBe('135%');
    g.menus.hide();
    expect(g.menus.peeking).toBe(false);
  });

  it('is kept, within its limits', () => {
    const s = new SettingsStore(null);
    expect(DEFAULT_SETTINGS.zoom).toBe(1);
    s.update({ zoom: 1.35 });
    expect(s.get().zoom).toBe(1.35);
    s.update({ zoom: 9 });
    expect(s.get().zoom).toBe(2);
    s.update({ zoom: 0 });
    expect(s.get().zoom).toBe(0.7);
    s.update({ zoom: Number.NaN });
    expect(s.get().zoom).toBe(1);
  });
});
