// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AchievementId } from '../../src/achievements/definitions';
import { AchievementStore } from '../../src/achievements/store';
import type { AchievementSource } from '../../src/app/achievement-system';
import type { FrameContext, Screen } from '../../src/app/app';
import { stringsFor } from '../../src/config/strings';
import { GAME_VERSION } from '../../src/config/version';
import { StickTracker } from '../../src/input/stick-tracker';
import { CameraRig } from '../../src/render/camera-rig';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings/settings';
import type { UpgradeChoice } from '../../src/sim/upgrades';
import { initialLevels } from '../../src/sim/stats';
import { noCheats } from '../../src/sim/cheats';
import type { WeaponId } from '../../src/config/balance';
import { WorldMap } from '../../src/sim/world-map';
import { UiSystem, type UiHost, type UiRun } from '../../src/ui/ui-system';

const STR = stringsFor('en');

function fakeRun(): UiRun {
  return {
    state: 'playing',
    time: 125,
    kills: 9,
    player: { x: 0, z: 0, facing: 0, prevX: 0, prevZ: 0, hp: 90, maxHp: 100, levels: initialLevels(), weapon: 'pistol', rounds: { pistol: 17, rifle: 30, shotgun: 8, sniper: 5, minigun: 500, rocket: 1, flamethrower: 180 }, xp: { level: 2, xp: 1 }, ammo: 17, reloadLeft: 0, stats: { magazine: 17, reloadSec: 1.4 } },
    tally: { damageDealt: 0, damageTaken: 10, xpCollected: 5, shotsFired: 20, hits: 12, cratesOpened: 0, dodges: 0, crits: 0 },
    boosts: { damage: 0, attackSpeed: 0, xpGain: 0, freeze: 0 },
    offer: null,
    crate: null,
    campCrates: [],
    loot: [],
    map: new WorldMap(3),
    boss: null,
    cheats: noCheats(),
    invulnerable: false,
    pendingLevels: 0,
    rerollsLeft: 3,
    cheatStep: () => 0,
    cheatLevel: () => false,
    setGodMode: () => {},
    setInfiniteAmmo: () => {},
    cheatGun: () => false,
    canCheatAttachment: () => false,
    cheatAttachment: () => false,
    canCheatLoot: () => true,
    cheatLoot: () => true,
    cheatHeal: () => {},
    cheatEnemyStep: () => 0,
    cheatSpecialStep: () => 0,
    setGameSpeed: () => false,
    setExploderOneShot: () => {},
    setRunnerStealth: () => {},
    choices: [
      { kind: 'upgrade', id: 'damage', from: 0, to: 1 },
      { kind: 'upgrade', id: 'move', from: 0, to: 1 },
      { kind: 'heal' },
    ] as UpgradeChoice[],
  };
}

function fakeHost() {
  let value: Settings = { ...DEFAULT_SETTINGS };
  const listeners = new Set<(s: Readonly<Settings>) => void>();
  const calls: string[] = [];
  const host: Omit<UiHost, 'screen'> & { screen: Screen; calls: string[]; go(s: Screen): void; ui?: UiSystem } = {
    calls,
    screen: 'menu',
    run: fakeRun(),
    settings: {
      get: () => value,
      update(p: Partial<Settings>) {
        value = { ...value, ...p };
        for (const fn of listeners) fn(value);
      },
      subscribe(fn: (s: Readonly<Settings>) => void) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    },
    input: {
      device: 'keyboard',
      onDeviceChange: null,
      touch: { move: new StickTracker({ radius: 50, deadzone: 0.1 }), aim: new StickTracker({ radius: 50, deadzone: 0.1 }) },
    },
    newRun: () => calls.push('newRun'),
    retry: () => calls.push('retry'),
    answerOffer: (take: boolean) => {
      calls.push(`offer:${take}`);
      host.go('playing');
    },
    pause: () => {
      calls.push('pause');
      host.go('paused');
    },
    resume: () => {
      calls.push('resume');
      host.go('playing');
    },
    openMap: () => {
      calls.push('openMap');
      host.go('map');
    },
    closeMap: () => {
      calls.push('closeMap');
      host.go('playing');
    },
    toMenu: () => calls.push('toMenu'),
    chooseCard: (i: number) => calls.push(`choose${i}`),
    rerollCards: () => {
      calls.push('reroll');
      if (host.run.rerollsLeft <= 0) return false;
      host.run.rerollsLeft--;
      host.run.choices = [{ kind: 'upgrade', id: 'hp', from: 0, to: 1 }, ...host.run.choices.slice(1)];
      host.go('levelup');
      return true;
    },
    switchWeapon: (id: WeaponId) => {
      calls.push(`switch:${id}`);
      host.run.player.weapon = id;
      return true;
    },
    go(s: Screen) {
      host.screen = s;
      host.ui?.onScreen(s);
    },
  };
  return host;
}

describe('UiSystem', () => {
  let root: HTMLElement;
  let host: ReturnType<typeof fakeHost>;
  let ui: UiSystem;
  /** Every interface a test builds, taken down after it so no keyboard listener outlives its test. */
  const built: UiSystem[] = [];
  const make = (...args: ConstructorParameters<typeof UiSystem>): UiSystem => {
    const made = new UiSystem(...args);
    built.push(made);
    return made;
  };
  afterEach(() => {
    for (const u of built.splice(0)) u.dispose();
  });
  let sounds: string[];
  let loading: { characters: number } | 'city' | null;

  beforeEach(() => {
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.append(root);
    host = fakeHost();
    sounds = [];
    loading = null;
    ui = make(root, host, { sfx: { play: (n) => void sounds.push(n) }, loading: () => loading });
    host.ui = ui;
  });

  const ctx = (screen: Screen): FrameContext =>
    ({ run: host.run, alpha: 1, dt: 1 / 60, frameSec: 1 / 60, time: 0, screen, camera: new CameraRig() }) as unknown as FrameContext;
  const visible = (sel: string) => {
    const el = root.querySelector<HTMLElement>(sel);
    return !!el && !el.hidden;
  };

  it('opens on the main menu and starts a run from it, with the menu sound', () => {
    ui.onScreen('menu');
    expect(visible('.menus')).toBe(true);
    expect(visible('.hud')).toBe(false);
    [...root.querySelectorAll<HTMLButtonElement>('.menus button')].find((b) => b.textContent === STR.menu.play)!.click();
    root.querySelector<HTMLButtonElement>('[data-mode="main"]')!.click();
    expect(host.calls).toEqual([]);
    // The standard run, its characters, then the maps (Y6): a tap on the map starts the run.
    root.querySelector<HTMLButtonElement>('.menu-characters .btn.primary')!.click();
    root.querySelector<HTMLButtonElement>('.map-card')!.click();
    expect(host.calls).toEqual(['newRun']);
    expect(sounds).toEqual(['menu', 'menu', 'menu', 'menu']);
  });

  it('shows the game version in the corner on every screen (X1)', () => {
    for (const screen of ['menu', 'playing', 'paused', 'levelup', 'result'] as const) {
      ui.onScreen(screen);
      const v = root.querySelector<HTMLElement>('.version');
      expect(v?.textContent).toBe(GAME_VERSION);
      expect(v?.hidden).toBe(false);
    }
    expect(GAME_VERSION).toBe('beta 1.7');
  });

  it('tells of an achievement in play, once the run is on screen, and lets go of it when taken down', () => {
    const listeners = new Set<(id: AchievementId) => void>();
    const achievements: AchievementSource = {
      store: new AchievementStore(null),
      world: null,
      earned: () => [],
      voided: () => null,
      onUnlock: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    };
    const own = document.createElement('div');
    const told: string[] = [];
    const u = make(own, host, { sfx: { play: (n) => void told.push(n) }, achievements });
    u.onScreen('playing');
    for (const fn of listeners) fn('firstKill');
    u.frame(ctx('paused'));
    expect(own.querySelector('.ach-notice.show')).toBeNull();
    u.frame(ctx('playing'));
    expect(own.querySelector('.ach-notice.show')?.textContent).toContain(STR.achievements.names.firstKill);
    expect(told).toEqual(['badge']);
    u.onScreen('result');
    expect(own.querySelector('.ach-notice.show')).toBeNull();
    u.dispose();
    expect(listeners.size).toBe(0);
  });

  it('shows the HUD in play and keeps it current every frame', () => {
    host.go('playing');
    expect(visible('.menus')).toBe(false);
    expect(visible('.hud')).toBe(true);
    ui.frame(ctx('playing'));
    expect(root.querySelector('.hud .time')?.textContent).toBe('02:05');
  });

  it('pops a damage number where a round hits a zombie, not where it hits a wall', () => {
    host.go('playing');
    const c = ctx('playing');
    ui.onEvents([{ type: 'bulletHit', x: 1, z: 1, dirX: 1, dirZ: 0, enemyId: 4, killed: false, damage: 11.5, crit: false }], c);
    ui.onEvents([{ type: 'bulletHit', x: 2, z: 1, dirX: 1, dirZ: 0, enemyId: null, killed: false, damage: 10, crit: false }], c);
    ui.frame(c);
    const nums = [...root.querySelectorAll<HTMLElement>('.dmg')].filter((e) => !e.hidden);
    expect(nums.map((e) => e.textContent)).toEqual(['12']);
  });

  it('adds up the pellets that strike one zombie in a frame into one number, each zombie its own (beta 1.0)', () => {
    host.go('playing');
    const c = ctx('playing');
    const pellet = (enemyId: number, damage: number, killed = false) =>
      ({ type: 'bulletHit', x: enemyId, z: 1, dirX: 1, dirZ: 0, enemyId, killed, damage, crit: false }) as const;
    ui.onEvents([pellet(4, 6), pellet(4, 6), pellet(7, 6), pellet(4, 6, true)], c);
    ui.frame(c);
    const nums = [...root.querySelectorAll<HTMLElement>('.dmg')].filter((e) => !e.hidden);
    expect(nums.map((e) => e.textContent).sort()).toEqual(['18', '6']);
    expect(nums.filter((e) => e.classList.contains('kill')).map((e) => e.textContent)).toEqual(['18']);
  });

  it('draws a critical hit\u2019s number in its own style, also when one of a shot\u2019s pellets crit (beta 1.1, A3)', () => {
    host.go('playing');
    const c = ctx('playing');
    const pellet = (enemyId: number, damage: number, crit: boolean) =>
      ({ type: 'bulletHit', x: enemyId, z: 1, dirX: 1, dirZ: 0, enemyId, killed: false, damage, crit }) as const;
    ui.onEvents([pellet(4, 6, false), pellet(4, 12, true), pellet(7, 6, false)], c);
    ui.frame(c);
    const nums = [...root.querySelectorAll<HTMLElement>('.dmg')].filter((e) => !e.hidden);
    expect(nums.filter((e) => e.classList.contains('crit')).map((e) => e.textContent)).toEqual(['18']);
    expect(nums.filter((e) => !e.classList.contains('crit')).map((e) => e.textContent)).toEqual(['6']);
  });

  it('pops numbers for flame and fire too, adding a scorch and a burn tick on one zombie in a frame (beta 1.2)', () => {
    host.go('playing');
    const c = ctx('playing');
    ui.onEvents(
      [
        { type: 'scorched', enemyId: 4, x: 1, z: 1, damage: 9, killed: false, crit: true },
        { type: 'burnTick', enemyId: 4, x: 1, z: 1, damage: 2, killed: false },
        { type: 'burnTick', enemyId: 7, x: 3, z: 1, damage: 2, killed: true },
      ],
      c,
    );
    ui.frame(c);
    const nums = [...root.querySelectorAll<HTMLElement>('.dmg')].filter((e) => !e.hidden);
    expect(nums.filter((e) => e.classList.contains('crit')).map((e) => e.textContent)).toEqual(['11']);
    expect(nums.filter((e) => e.classList.contains('kill')).map((e) => e.textContent)).toEqual(['2']);
    host.settings.update({ extraInfo: false });
    ui.onEvents([{ type: 'burnTick', enemyId: 9, x: 5, z: 1, damage: 2, killed: false }], c);
    ui.frame(c);
    expect([...root.querySelectorAll<HTMLElement>('.dmg')].filter((e) => !e.hidden)).toHaveLength(0);
  });

  it('a dodge rises over the survivor as a word, with the numbers (A2)', () => {
    host.go('playing');
    const c = ctx('playing');
    ui.onEvents([{ type: 'playerDodged', fromX: 1, fromZ: 0, source: 'melee' }], c);
    ui.frame(c);
    const words = [...root.querySelectorAll<HTMLElement>('.dmg.word')].filter((e) => !e.hidden);
    expect(words.map((e) => e.textContent)).toEqual([STR.hud.dodged]);
    host.settings.update({ extraInfo: false });
    ui.onEvents([{ type: 'playerDodged', fromX: 1, fromZ: 0, source: 'spit' }], c);
    ui.frame(c);
    expect([...root.querySelectorAll<HTMLElement>('.dmg')].filter((e) => !e.hidden)).toHaveLength(0);
  });

  it('the Revive bringing the survivor back is a green banner, whatever the setting (A5)', () => {
    host.go('playing');
    host.settings.update({ extraInfo: false });
    ui.onEvents([{ type: 'revived', hp: 50, sec: 3 }], ctx('playing'));
    const banner = root.querySelector<HTMLElement>('.banner')!;
    expect(banner.textContent).toBe(STR.hud.revived);
    expect(banner.dataset.tone).toBe('revive');
    expect(visible('.banner')).toBe(true);
  });

  it('with extra info off: no health bar and no damage numbers', () => {
    host.go('playing');
    const c = ctx('playing');
    ui.onEvents([{ type: 'bulletHit', x: 1, z: 1, dirX: 1, dirZ: 0, enemyId: 4, killed: false, damage: 10, crit: false }], c);
    ui.frame(c);
    host.settings.update({ extraInfo: false });
    ui.frame(c);
    const shownDmg = () => [...root.querySelectorAll<HTMLElement>('.dmg')].filter((e) => !e.hidden).length;
    expect(shownDmg()).toBe(0);
    expect(visible('.hpbar')).toBe(false);
    ui.onEvents([{ type: 'bulletHit', x: 1, z: 1, dirX: 1, dirZ: 0, enemyId: 4, killed: true, damage: 10, crit: false }], c);
    ui.frame(c);
    expect(shownDmg()).toBe(0);
    host.settings.update({ extraInfo: true });
    ui.frame(c);
    expect(visible('.hpbar')).toBe(true);
  });

  it('deals the run’s cards on a level-up and passes the pick on with its sound', () => {
    host.go('levelup');
    const cards = root.querySelectorAll<HTMLButtonElement>('.levelup button.card');
    expect(cards.length).toBe(3);
    expect(cards[0]!.textContent).toContain(STR.upgrades.damage.name);
    // Past the arming delay.
    const t = performance.now;
    performance.now = () => t.call(performance) + 1000;
    cards[1]!.click();
    performance.now = t;
    expect(host.calls).toEqual(['choose1']);
    expect(sounds).toEqual(['cardPick']);
    host.go('playing');
    expect(visible('.levelup')).toBe(false);
  });

  it('offers a reroll under the cards: a press deals new ones, with its sound, and counts down (X2)', () => {
    host.go('levelup');
    const btn = () => root.querySelector<HTMLButtonElement>('.levelup button.reroll')!;
    expect(btn().hidden).toBe(false);
    expect(btn().querySelector('.reroll-count')?.textContent).toBe('3');
    expect(btn().getAttribute('aria-label')).toBe(STR.levelUp.rerollLabel(3));
    expect(btn().querySelector('svg.icon-reroll')).not.toBeNull();
    // Too soon after the cards appear: nothing (the arming delay).
    btn().click();
    expect(host.calls).toEqual([]);
    const t = performance.now;
    performance.now = () => t.call(performance) + 1000;
    btn().click();
    performance.now = t;
    expect(host.calls).toEqual(['reroll']);
    expect(sounds).toEqual(['reroll']);
    expect(root.querySelector('.levelup button.card')!.textContent).toContain(STR.upgrades.hp.name);
    expect(btn().querySelector('.reroll-count')?.textContent).toBe('2');
    // Leave the cards: their key listener stays on the window for the rest of the file.
    host.go('playing');
  });

  it('turns the reroll off once none are left, and R presses it on a keyboard (X2)', () => {
    host.run.rerollsLeft = 1;
    host.go('levelup');
    const t = performance.now;
    performance.now = () => t.call(performance) + 1000;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r' }));
    expect(host.calls).toEqual(['reroll']);
    const btn = root.querySelector<HTMLButtonElement>('.levelup button.reroll')!;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-label')).toBe(STR.levelUp.rerollLabel(0));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r' }));
    btn.click();
    performance.now = t;
    expect(host.calls).toEqual(['reroll']);
    host.go('playing');
  });

  it('backs out of the stats with Escape, on the pause and on the result screen', () => {
    const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
    host.go('paused');
    [...root.querySelectorAll<HTMLButtonElement>('.menus button')].find((b) => b.textContent === STR.menu.stats)!.click();
    expect(root.querySelector('.menus h2')?.textContent).toBe(STR.stats.title);
    esc();
    expect(root.querySelector('.menus h2')?.textContent).toBe(STR.menu.paused);
    expect(host.calls).not.toContain('resume');

    host.run.state = 'defeat';
    host.go('result');
    [...root.querySelectorAll<HTMLButtonElement>('.menus button')].find((b) => b.textContent === STR.menu.stats)!.click();
    expect(root.querySelector('.menus h2')?.textContent).toBe(STR.stats.title);
    expect(root.querySelector('[data-tally="accuracy"] dd')?.textContent).toBe('60%');
    esc();
    expect(root.querySelector('.menus h2')?.textContent).toBe(STR.result.defeat);
    // Escape on the result screen itself goes nowhere.
    esc();
    expect(root.querySelector('.menus h2')?.textContent).toBe(STR.result.defeat);
  });

  describe('the map of the city', () => {
    const key = (code: string, init: KeyboardEventInit = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { code, ...init }));

    it('opens in play with M or its button, and closes with M, Escape, its button or a tap beside it', () => {
      host.go('playing');
      const closers = [
        () => key('KeyM'),
        () => key('Escape'),
        () => root.querySelector<HTMLElement>('.city-map-close')!.click(),
        () => root.querySelector<HTMLElement>('.city-map')!.click(),
      ];
      for (const [i, close] of closers.entries()) {
        if (i % 2 === 0) key('KeyM');
        else root.querySelector<HTMLElement>('.map-btn')!.click();
        expect(host.screen).toBe('map');
        expect(visible('.city-map')).toBe(true);
        close();
        expect(host.screen).toBe('playing');
        expect(visible('.city-map')).toBe(false);
      }
      expect(sounds.filter((n) => n === 'menu')).toHaveLength(8);
    });

    it('stays shut for a held key, a browser shortcut, and on every other screen', () => {
      host.go('playing');
      key('KeyM', { repeat: true });
      key('KeyM', { ctrlKey: true });
      key('KeyM', { metaKey: true });
      expect(host.screen).toBe('playing');
      for (const s of ['menu', 'paused', 'levelup'] as const) {
        host.go(s);
        key('KeyM');
        expect(host.screen).toBe(s);
      }
      expect(host.calls).not.toContain('openMap');
    });

    it('is not closed by a tap on the sheet', () => {
      host.go('playing');
      key('KeyM');
      root.querySelector<HTMLElement>('.city-map-canvas')!.click();
      expect(host.screen).toBe('map');
    });
  });

  it('pauses and resumes with Escape, and backs out of the settings first', () => {
    host.go('playing');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
    expect(host.calls).toEqual(['pause']);
    expect(root.querySelector('.menus h2')?.textContent).toBe(STR.menu.paused);
    [...root.querySelectorAll<HTMLButtonElement>('.menus button')].find((b) => b.textContent === STR.menu.settings)!.click();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
    expect(root.querySelector('.menus h2')?.textContent).toBe(STR.menu.paused);
    expect(host.calls).toEqual(['pause']);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
    expect(host.calls).toEqual(['pause', 'resume']);
    expect(visible('.menus')).toBe(false);
  });

  it('pauses from the HUD button', () => {
    host.go('playing');
    root.querySelector<HTMLButtonElement>('.pause-btn')!.click();
    expect(host.calls).toEqual(['pause']);
  });

  it('shows the frame rate when the setting asks for it, or always in debug', () => {
    host.go('playing');
    const frames = (n: number, dt: number) => {
      for (let i = 0; i < n; i++) ui.frame({ ...ctx('playing'), dt, frameSec: dt } as FrameContext);
    };
    frames(40, 1 / 50);
    expect(visible('.fps')).toBe(false);
    host.settings.update({ showFps: true });
    frames(40, 1 / 50);
    expect(visible('.fps')).toBe(true);
    expect(root.querySelector('.fps')!.textContent).toBe(`50 ${STR.debug.fps}`);
    host.settings.update({ showFps: false });
    frames(1, 1 / 50);
    expect(visible('.fps')).toBe(false);

    const dbgRoot = document.createElement('div');
    document.body.append(dbgRoot);
    const dbg = make(dbgRoot, host, { debug: true });
    // a struggling device: animation dt is clamped to 0.1 s, the readout must still tell the truth
    for (let i = 0; i < 8; i++) dbg.frame({ ...ctx('playing'), dt: 0.1, frameSec: 1 / 8 } as FrameContext);
    const el = dbgRoot.querySelector<HTMLElement>('.fps')!;
    expect(el.hidden).toBe(false);
    expect(el.textContent).toBe(`8 ${STR.debug.fps}`);
  });

  it('marks the open screen on its root for the stylesheet', () => {
    const ui = root.querySelector('.ui')!;
    expect(ui.getAttribute('data-screen')).toBe('menu');
    host.go('playing');
    expect(ui.getAttribute('data-screen')).toBe('playing');
    host.go('paused');
    expect(ui.getAttribute('data-screen')).toBe('paused');
  });

  it('shows the result of a finished run and offers another', () => {
    host.run.state = 'defeat';
    host.go('result');
    expect(root.querySelector('.menus h2')?.textContent).toBe(STR.result.defeat);
    expect(visible('.hud')).toBe(false);
    [...root.querySelectorAll<HTMLButtonElement>('.menus button')].find((b) => b.textContent === STR.menu.retry)!.click();
    expect(host.calls).toEqual(['retry']);
  });

  it('warns when the boss arrives', () => {
    host.go('playing');
    ui.onEvents([{ type: 'bossSpawned', id: 1, x: 0, z: 0 }], ctx('playing'));
    expect(root.querySelector('.banner')?.textContent).toBe(STR.boss.incoming);
    expect(visible('.banner')).toBe(true);
  });

  it('follows the input device and shows the city loading state', () => {
    expect(root.querySelector('.ui')?.getAttribute('data-device')).toBe('keyboard');
    host.input.onDeviceChange?.('touch');
    expect(root.querySelector('.ui')?.getAttribute('data-device')).toBe('touch');
    loading = 'city';
    ui.frame(ctx('menu'));
    expect(visible('.loading')).toBe(true);
    expect(root.querySelector('.loading')?.textContent).toContain(STR.loading);
    loading = { characters: 0.42 };
    ui.frame(ctx('menu'));
    expect(root.querySelector('.loading')?.textContent).toContain(STR.loadingCharacters(42));
    loading = null;
    ui.frame(ctx('menu'));
    expect(visible('.loading')).toBe(false);
  });

  it('puts the page in the chosen language and relabels the interface when it changes', () => {
    const canvas = document.createElement('canvas');
    root.prepend(canvas);
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.append(root);
    root.append(canvas);
    host = fakeHost();
    ui = make(root, host, { canvas, loading: () => 'city' });
    host.ui = ui;
    expect(document.documentElement.lang).toBe('en');
    expect(canvas.getAttribute('aria-label')).toBe(STR.a11y.gameCanvas);

    const TR = stringsFor('tr');
    host.settings.update({ lang: 'tr' });
    expect(document.documentElement.lang).toBe('tr');
    expect(canvas.getAttribute('aria-label')).toBe(TR.a11y.gameCanvas);
    expect([...root.querySelectorAll('.menus button')].map((b) => b.textContent)).toContain(TR.menu.play);
    ui.frame(ctx('menu'));
    expect(root.querySelector('.loading')?.textContent).toContain(TR.loading);
    expect(root.querySelector('.hud .pause-btn')?.getAttribute('aria-label')).toBe(TR.hud.pause);
  });

  it('announces a supply drop in the supply tone, in the language in use', () => {
    host.go('playing');
    ui.onEvents([{ type: 'crateDropped', x: 10, z: 5 }], ctx('playing'));
    const banner = root.querySelector<HTMLElement>('.banner')!;
    expect(banner.textContent).toBe(STR.supply.dropped);
    expect(banner.dataset.tone).toBe('supply');
    host.settings.update({ lang: 'tr' });
    expect(banner.textContent).toBe(stringsFor('tr').supply.dropped);
    ui.onEvents([{ type: 'bossSpawned', id: 1, x: 0, z: 0 }], ctx('playing'));
    expect(banner.dataset.tone).toBe('danger');
  });

  it('pops a damage number where a round hits the crate, only with extra info on', () => {
    host.go('playing');
    const c = ctx('playing');
    const hit = { type: 'crateHit', x: 3, z: 1, dirX: 1, dirZ: 0, damage: 14, broken: false, crit: false } as const;
    ui.onEvents([hit], c);
    ui.frame(c);
    const shown = () => [...root.querySelectorAll<HTMLElement>('.dmg')].filter((e) => !e.hidden).map((e) => e.textContent);
    expect(shown()).toEqual(['14']);
    host.settings.update({ extraInfo: false });
    ui.onEvents([hit], c);
    ui.frame(c);
    expect(shown()).toEqual([]);
  });

  it('says what the loot gave over the survivor', () => {
    host.go('playing');
    const c = ctx('playing');
    ui.onEvents([{ type: 'lootCollected', kind: 'heal', gun: null, amount: 38.2, x: 0, z: 0 }], c);
    ui.frame(c);
    expect(visible('.loot-toast')).toBe(true);
    expect(root.querySelector('.loot-toast')?.textContent).toBe(STR.supply.got.heal(38.2));
  });

  it('marks the supply crate while it stands', () => {
    host.go('playing');
    const c = ctx('playing');
    ui.frame(c);
    expect(visible('.crate-marker')).toBe(false);
    host.run.crate = { x: 6, z: 8, alive: true };
    ui.frame(c);
    expect(visible('.crate-marker')).toBe(true);
    expect(root.querySelector('.crate-dist')?.textContent).toBe(STR.supply.distance(10));
  });

  it('warns about the boss in the language in use', () => {
    host.settings.update({ lang: 'tr' });
    host.go('playing');
    ui.onEvents([{ type: 'bossSpawned', id: 1, x: 0, z: 0 }], ctx('playing'));
    expect(root.querySelector('.banner')?.textContent).toBe(stringsFor('tr').boss.incoming);
  });

  describe('weapon keys (U8-2)', () => {
    const key = (code: string, init: KeyboardEventInit = {}, target: EventTarget = window) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init }));
    const armRifle = (held: WeaponId) => {
      host.run.player.levels = { ...initialLevels(), rifle: 3 };
      host.run.player.weapon = held;
    };

    it('Q takes out the other gun; 1 the pistol, 2 the rifle', () => {
      armRifle('rifle');
      host.go('playing');
      key('KeyQ');
      key('KeyQ');
      key('Digit1');
      key('Digit2');
      key('Digit2');
      key('Numpad1');
      key('Numpad2');
      // The second 2 finds the rifle already in the hands.
      expect(host.calls).toEqual(['switch:pistol', 'switch:rifle', 'switch:pistol', 'switch:rifle', 'switch:pistol', 'switch:rifle']);
    });

    it('2 and Q take out the shotgun when it holds the heavy slot (beta 1.0: 1 the light gun, 2 the heavy one)', () => {
      host.run.player.levels = { ...initialLevels(), rifle: 0, shotgun: 2 };
      host.run.player.weapon = 'pistol';
      host.go('playing');
      key('Digit2');
      key('KeyQ');
      key('KeyQ');
      key('Digit1');
      expect(host.calls).toEqual(['switch:shotgun', 'switch:pistol', 'switch:shotgun', 'switch:pistol']);
    });

    it('stop once the interface is disposed', () => {
      armRifle('rifle');
      host.go('playing');
      ui.dispose();
      key('KeyQ');
      key('Escape');
      expect(host.calls).toEqual([]);
      expect(root.contains(ui.el)).toBe(false);
    });

    it('does nothing with one gun, outside play, held down, with a modifier or in a text field', () => {
      host.go('playing');
      key('KeyQ');
      armRifle('rifle');
      key('KeyQ', { repeat: true });
      key('Digit1', { ctrlKey: true });
      key('Digit1', { altKey: true });
      key('Digit1', { metaKey: true });
      const field = document.createElement('input');
      document.body.append(field);
      key('Digit1', {}, field);
      host.go('paused');
      host.calls.length = 0;
      key('KeyQ');
      host.go('menu');
      key('Digit1');
      expect(host.calls).toEqual([]);
    });

    it('a 1 that picks a level-up card does not also take out the pistol', async () => {
      armRifle('rifle');
      host.chooseCard = (i: number) => {
        host.calls.push(`choose${i}`);
        host.go('playing');
      };
      host.go('levelup');
      // The cards ignore keys for a moment after they appear.
      await new Promise((r) => setTimeout(r, 350));
      key('Digit1');
      expect(host.calls).toEqual(['choose0']);
    });

    it('a weapon button in the HUD takes out its gun', () => {
      armRifle('rifle');
      host.go('playing');
      ui.frame(ctx('playing'));
      root.querySelector<HTMLButtonElement>('.weapon-btn[data-weapon="pistol"]')!.click();
      expect(host.calls).toEqual(['switch:pistol']);
    });
  });
});
