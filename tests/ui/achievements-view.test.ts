// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { ACHIEVEMENT_GROUPS, ACHIEVEMENTS, type AchievementId } from '../../src/achievements/definitions';
import { AchievementStore, noLifetime } from '../../src/achievements/store';
import type { VoidReason } from '../../src/achievements/tracker';
import type { AchievementSource } from '../../src/app/achievement-system';
import { CHALLENGE_IDS } from '../../src/config/balance';
import { LANGS, stringsFor } from '../../src/config/strings';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings/settings';
import { noCheats } from '../../src/sim/cheats';
import { achievementHow } from '../../src/ui/achievement-text';
import { AchievementNotice } from '../../src/ui/achievements-view';
import { badge, challengeEmblem, lockedBadge } from '../../src/ui/badges';
import { MOTIFS } from '../../src/ui/badge-motifs';
import { Menus, type CheatSource, type ResultSource } from '../../src/ui/menus';

const EN = stringsFor('en');
const TR = stringsFor('tr');
const DAY = Date.UTC(2026, 11, 20, 12);

/** A source with a real store behind it; the rest is set by the test. */
function source(world: AchievementSource['world'] = null) {
  const store = new AchievementStore(null);
  const state = { earned: [] as AchievementId[], voided: null as VoidReason | null };
  const s: AchievementSource = { store, world, earned: () => state.earned, voided: () => state.voided, onUnlock: () => () => {} };
  const earn = (...ids: AchievementId[]): void => store.add({ unlocked: Object.fromEntries(ids.map((id) => [id, DAY])), lifetime: noLifetime() });
  return Object.assign(s, { state, earn });
}

function fakeWorld(shares: Partial<Record<AchievementId, number>> | null) {
  const listeners = new Set<() => void>();
  const w = {
    active: true,
    asked: 0,
    shares,
    share: (id: AchievementId) => w.shares?.[id] ?? null,
    get source() {
      return w.shares ? { players: 1234, at: DAY } : null;
    },
    subscribe: (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn)),
    refresh: () => void w.asked++,
    tell: () => listeners.forEach((fn) => fn()),
  };
  return w;
}

function menusWith(achievements: AchievementSource | undefined, patch: Partial<Settings> = {}) {
  let value: Settings = { ...DEFAULT_SETTINGS, ...patch };
  const listeners = new Set<(s: Readonly<Settings>) => void>();
  const parent = document.createElement('div');
  document.body.append(parent);
  const settings = {
    get: () => value,
    update: (p: Partial<Settings>) => {
      value = { ...value, ...p };
      for (const fn of listeners) fn(value);
    },
    subscribe: (fn: (s: Readonly<Settings>) => void) => (listeners.add(fn), () => listeners.delete(fn)),
  };
  const actions = { play() {}, resume() {}, retry() {}, mainMenu() {} };
  const menus = new Menus(parent, { actions, settings, isTouch: () => false, ...(achievements ? { achievements } : {}) });
  const press = (label: string): void => {
    const b = [...menus.el.querySelectorAll('button')].find((x) => x.textContent === label);
    if (!b) throw new Error(`no button "${label}"`);
    b.click();
  };
  const row = (id: AchievementId): HTMLElement => menus.el.querySelector<HTMLElement>(`[data-achievement="${id}"]`)!;
  return { menus, settings, press, row, title: () => menus.el.querySelector('h1, h2')?.textContent };
}

const RUN = { state: 'victory', time: 700, kills: 10, player: { xp: { level: 9 } }, cheats: noCheats() } as unknown as ResultSource & CheatSource;

beforeEach(() => void (document.body.innerHTML = ''));

describe('the texts', () => {
  it('say in both languages what each asks for; its name gives nothing of it away', () => {
    for (const lang of LANGS) {
      const t = stringsFor(lang);
      const names = new Set<string>();
      for (const a of ACHIEVEMENTS) {
        const how = achievementHow(t, a.id);
        expect(how).toMatch(/[.]$/);
        expect(how).not.toMatch(/undefined|NaN|\[object|=>/);
        for (const v of a.values ?? []) expect(how).toContain((v < 1 ? v * 100 : v).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US'));
        names.add(t.achievements.names[a.id]);
        expect(t.achievements.names[a.id]).not.toMatch(/\d/);
      }
      expect(names.size).toBe(ACHIEVEMENTS.length);
    }
  });

  it('name zombies, difficulties and challenges as the rest of the game does', () => {
    expect(achievementHow(TR, 'killTank')).toContain(TR.cheats.zombieNames.tank);
    expect(achievementHow(EN, 'winHard')).toContain(EN.maps.difficulties.hard);
    expect(achievementHow(EN, 'marathon')).toContain(EN.challenges.names.marathon);
  });
});

describe('the badges', () => {
  it('draw a picture of its own for every achievement, and give none away before it is earned', () => {
    const files = ACHIEVEMENTS.map((a) => badge(a.id).src);
    expect(new Set(files).size).toBe(ACHIEVEMENTS.length);
    for (const src of files) {
      const svg = decodeURIComponent(src.slice('data:image/svg+xml,'.length));
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      expect(doc.documentElement.tagName.toLowerCase()).toBe('svg');
      expect(svg).not.toMatch(/undefined|NaN|<text|<image/);
    }
    // One plate a shape, and a question mark's for the secret ones.
    const plates = new Set(ACHIEVEMENTS.map((a) => lockedBadge(a.id).src));
    expect(plates.size).toBeLessThanOrEqual(8);
    for (const src of plates) expect(files).not.toContain(src);
    expect(Object.keys(MOTIFS).sort()).toEqual(ACHIEVEMENTS.map((a) => a.id).sort());
  });

  it('show a challenge\u2019s emblem in full, earned or not', () => {
    for (const id of CHALLENGE_IDS) expect(challengeEmblem(id).src).toBe(badge(id).src);
  });
});

describe('the achievements screen', () => {
  it('is a way from the main menu only where there are achievements; Back and Escape return', () => {
    const none = menusWith(undefined);
    none.menus.showMain();
    expect(none.menus.el.textContent).not.toContain(EN.achievements.title);
    const m = menusWith(source());
    m.menus.showMain();
    m.press(EN.achievements.title);
    expect(m.title()).toBe(EN.achievements.title);
    expect(document.activeElement?.textContent).toBe(EN.menu.back);
    m.press(EN.menu.back);
    expect(m.title()).toBe(EN.gameTitle);
    m.press(EN.achievements.title);
    expect(m.menus.escape()).toBe(true);
    expect(m.title()).toBe(EN.gameTitle);
  });

  it('lists every one in its group: earned with badge and date, the rest with a bare plate, secrets kept', () => {
    const s = source();
    s.earn('firstKill', 'groupHug');
    const m = menusWith(s);
    m.menus.showAchievements(() => {});
    expect(m.menus.el.querySelectorAll('.ach-row')).toHaveLength(ACHIEVEMENTS.length);
    expect([...m.menus.el.querySelectorAll<HTMLElement>('.ach-group')].map((g) => g.dataset.group)).toEqual([...ACHIEVEMENT_GROUPS]);
    expect(m.menus.el.querySelector('.ach-total')?.textContent).toContain(EN.achievements.total(2, ACHIEVEMENTS.length));

    const earned = m.row('firstKill');
    expect(earned.classList.contains('earned')).toBe(true);
    expect(earned.querySelector('img')!.src).toBe(badge('firstKill').src);
    expect(earned.textContent).toContain(EN.achievements.earnedOn(DAY));

    const locked = m.row('killTank');
    expect(locked.querySelector('img')!.src).toBe(lockedBadge('killTank').src);
    expect(locked.textContent).toContain(EN.achievements.names.killTank);
    expect(locked.textContent).toContain(achievementHow(EN, 'killTank'));

    const secret = m.row('statue');
    expect(secret.innerHTML).not.toContain(EN.achievements.names.statue);
    expect(secret.innerHTML).not.toContain(achievementHow(EN, 'statue'));
    expect(secret.textContent).toContain(EN.achievements.secret);
    expect(m.row('groupHug').textContent).toContain(EN.achievements.names.groupHug);
  });

  it('shows how far a counted one is, and kilometres for the long walk', () => {
    const s = source();
    (s.store as AchievementStore).add({ unlocked: {}, lifetime: { ...noLifetime(), crates: 12, walked: 15_340 } });
    const m = menusWith(s);
    m.menus.showAchievements(() => {});
    expect(m.row('crates').querySelector('.ach-progress')?.textContent).toBe('12 of 50');
    expect(m.row('longWalk').querySelector('.ach-progress')?.textContent).toBe('15.3 of 42 km');
    expect(m.row('crates').querySelector<HTMLElement>('.ach-bar-fill')!.style.transform).toBe('scaleX(0.2400)');
    expect(m.row('crate').querySelector('.ach-bar')).toBeNull();
  });

  it('says what share of the players has each only when that is known, and catches up when it comes', () => {
    const without = menusWith(source());
    without.menus.showAchievements(() => {});
    expect([...without.menus.el.querySelectorAll<HTMLElement>('[data-share], [data-share-source]')].every((e) => e.hidden && !e.textContent)).toBe(true);

    const world = fakeWorld(null);
    const m = menusWith(source(world));
    m.menus.showAchievements(() => {});
    expect(world.asked).toBe(1);
    const share = (id: AchievementId) => m.row(id).querySelector<HTMLElement>('[data-share]')!;
    expect(share('firstKill').hidden).toBe(true);
    world.shares = { firstKill: 0.834, killTank: 0.004, all: 0 };
    world.tell();
    expect([share('firstKill').hidden, share('firstKill').textContent]).toEqual([false, EN.achievements.share(0.834)]);
    expect(share('firstKill').textContent).toContain('83%');
    expect(share('killTank').textContent).toContain('1%');
    expect(share('all').textContent).toBe(EN.achievements.share(0));
    expect(share('crate').hidden).toBe(true);
    expect(m.menus.el.querySelector('[data-share-source]')?.textContent).toContain('1,234');
  });

  it('is redrawn in the language chosen', () => {
    const m = menusWith(source());
    m.menus.showAchievements(() => {});
    m.settings.update({ lang: 'tr' });
    expect(m.title()).toBe(TR.achievements.title);
    expect(m.row('killTank').textContent).toContain(TR.achievements.names.killTank);
  });
});

describe('starting over', () => {
  it('asks first, says what is lost and what stays, and keeps everything unless told', () => {
    const s = source(fakeWorld(null));
    s.earn('firstKill', 'crate');
    const m = menusWith(s);
    m.menus.showAchievements(() => {});
    m.press(EN.achievements.reset);
    expect(m.menus.el.textContent).toContain(EN.achievements.resetQuestion(2));
    expect(m.menus.el.textContent).toContain(EN.achievements.resetWorld);
    expect(document.activeElement?.textContent).toBe(EN.achievements.resetNo);
    m.press(EN.achievements.resetNo);
    expect(m.row('firstKill').classList.contains('earned')).toBe(true);
    m.press(EN.achievements.reset);
    expect(m.menus.escape()).toBe(true);
    expect(Object.keys(s.store.get().unlocked)).toHaveLength(2);
    m.press(EN.achievements.reset);
    m.press(EN.achievements.resetYes);
    expect(s.store.get().unlocked).toEqual({});
    expect(m.title()).toBe(EN.achievements.title);
    expect(m.menus.el.querySelectorAll('.ach-row.earned')).toHaveLength(0);
  });

  it('is not offered with nothing to lose, and does not speak of percentages nobody sees', () => {
    const s = source();
    const m = menusWith(s);
    m.menus.showAchievements(() => {});
    const reset = [...m.menus.el.querySelectorAll('button')].find((b) => b.textContent === EN.achievements.reset)!;
    expect(reset.disabled).toBe(true);
    s.earn('crate');
    m.menus.showAchievements(() => {});
    m.press(EN.achievements.reset);
    expect(m.menus.el.textContent).not.toContain(EN.achievements.resetWorld);
  });
});

describe('the other screens', () => {
  it('the result shows what the run earned', () => {
    const s = source();
    const m = menusWith(s);
    m.menus.showResult(RUN);
    expect(m.menus.el.querySelector('.ach-run')).toBeNull();
    s.state.earned = ['firstKill', 'winEasy'];
    m.menus.showResult(RUN);
    expect([...m.menus.el.querySelectorAll('.ach-run li')].map((e) => e.textContent)).toEqual([EN.achievements.names.firstKill, EN.achievements.names.winEasy]);
    // The way on still comes first for the keyboard.
    expect(document.activeElement?.textContent).toBe(EN.menu.retry);
  });

  it('the pause menu and the result say why a run earns nothing', () => {
    const s = source();
    const m = menusWith(s);
    m.menus.showPause(RUN);
    expect(m.menus.el.querySelector('.ach-void')).toBeNull();
    for (const why of ['cheats', 'crates', 'debug'] as const) {
      s.state.voided = why;
      m.menus.showPause(RUN);
      expect(m.menus.el.querySelector('.ach-void')?.textContent).toBe(EN.achievements.voided[why]);
      m.menus.showResult(RUN);
      expect(m.menus.el.querySelector('.ach-void')?.textContent).toBe(EN.achievements.voided[why]);
    }
  });

  it('the settings warn under the Cheats row, in both languages', () => {
    for (const lang of LANGS) {
      const m = menusWith(source(), { lang });
      m.menus.showSettings(() => {});
      const rows = [...m.menus.el.querySelectorAll('.settings > *')];
      expect(rows.at(-1)?.textContent).toBe(stringsFor(lang).achievements.cheatsWarning);
    }
  });
});

describe('the notice in play', () => {
  let shown: number;
  let notice: AchievementNotice;
  beforeEach(() => {
    shown = 0;
    notice = new AchievementNotice(document.body, () => EN, () => shown++);
  });
  const play = (sec: number, playing = true): void => {
    for (let i = 0; i < sec * 20; i++) notice.update(0.05, playing);
  };
  const name = (): string | null | undefined => (notice.el.classList.contains('show') ? notice.el.querySelector('.ach-name')?.textContent : null);

  it('shows one at a time, each with its sound, in the order they were earned', () => {
    notice.push('firstKill');
    notice.push('crate');
    play(0.1);
    expect([name(), shown]).toEqual([EN.achievements.names.firstKill, 1]);
    play(1.5);
    expect(name()).toBe(EN.achievements.names.firstKill);
    play(1.6);
    expect([name(), shown]).toEqual([EN.achievements.names.crate, 2]);
    play(4);
    expect([name(), shown]).toEqual([null, 2]);
  });

  it('waits while the run is held, out of sight, and goes on after', () => {
    notice.push('firstKill');
    play(10, false);
    expect(shown).toBe(0);
    play(1);
    play(10, false);
    expect(notice.el.classList.contains('held')).toBe(true);
    play(0.1);
    expect([notice.el.classList.contains('held'), name()]).toEqual([false, EN.achievements.names.firstKill]);
  });

  it('holds nothing over to the next run', () => {
    notice.push('firstKill');
    notice.push('crate');
    play(0.1);
    notice.clear();
    play(5);
    expect([name(), shown]).toEqual([null, 1]);
  });
});
