// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { stringsFor } from '../../src/config/strings';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings/settings';
import { Menus, type MenuActions, type ResultSource, type StatsSource } from '../../src/ui/menus';

const STR = stringsFor('en');

/** A run nine levels in: Glock 4, two damage passives, one attack speed, three health. */
const RUN: StatsSource = {
  time: 192,
  kills: 54,
  player: { levels: { pistol: 4, rifle: 0, damage: 2, attackSpeed: 1, hp: 3, move: 0 }, weapon: 'pistol', xp: { level: 9 } },
  tally: { damageDealt: 1234.4, damageTaken: 60, xpCollected: 130, shotsFired: 300, hits: 210, cratesOpened: 2 },
  boosts: { damage: 0, attackSpeed: 0 },
};

function result(state: string, time: number, kills: number, level: number): ResultSource {
  return { ...RUN, state, time, kills, player: { ...RUN.player, xp: { level } } };
}

/** [row kind, label, value] of every line in one value block of the stats screen. */
function statRows(el: Element, stat: string): string[][] {
  const block = el.querySelector(`[data-stat="${stat}"]`);
  if (!block) throw new Error(`no block for ${stat}`);
  return [...block.querySelectorAll<HTMLElement>('.stat-row')].map((r) => [
    r.dataset.row ?? '',
    r.querySelector('dt')?.textContent ?? '',
    r.querySelector('dd')?.textContent ?? '',
  ]);
}

function fakeSettings(initial: Partial<Settings> = {}) {
  let value: Settings = { ...DEFAULT_SETTINGS, ...initial };
  const listeners = new Set<(s: Readonly<Settings>) => void>();
  return {
    get: () => value,
    update(patch: Partial<Settings>) {
      value = { ...value, ...patch };
      for (const fn of listeners) fn(value);
    },
    subscribe(fn: (s: Readonly<Settings>) => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

const buttons = (el: Element) => [...el.querySelectorAll<HTMLButtonElement>('button')];
const byText = (el: Element, text: string) => {
  const b = buttons(el).find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error(`no button "${text}" in: ${buttons(el).map((x) => x.textContent).join(' | ')}`);
  return b;
};

describe('Menus', () => {
  let parent: HTMLElement;
  let calls: string[];
  let settings: ReturnType<typeof fakeSettings>;
  let touch: boolean;
  let menus: Menus;

  beforeEach(() => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.append(parent);
    calls = [];
    settings = fakeSettings();
    touch = false;
    const actions: MenuActions = {
      play: () => calls.push('play'),
      resume: () => calls.push('resume'),
      retry: () => calls.push('retry'),
      mainMenu: () => calls.push('mainMenu'),
      sound: () => calls.push('sound'),
    };
    menus = new Menus(parent, { actions, settings, isTouch: () => touch });
  });

  it('opens on the title, the story and the start button', () => {
    menus.showMain();
    expect(menus.el.hidden).toBe(false);
    expect(menus.el.querySelector('h1')?.textContent).toBe(STR.gameTitle);
    expect(menus.el.textContent).toContain(STR.tagline);
    expect(menus.el.textContent).toContain(STR.story);
    const actions = [...menus.el.querySelectorAll('nav.actions button')].map((b) => b.textContent);
    expect(actions).toEqual([STR.menu.play, STR.menu.howTo, STR.menu.settings]);
    byText(menus.el, STR.menu.play).click();
    expect(calls).toEqual(['sound', 'play']);
    expect(document.activeElement).toBe(byText(menus.el, STR.menu.play));
  });

  it('goes to the settings and back to where it came from', () => {
    menus.showMain();
    byText(menus.el, STR.menu.settings).click();
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.settings.title);
    byText(menus.el, STR.menu.back).click();
    expect(menus.el.querySelector('h1')?.textContent).toBe(STR.gameTitle);

    menus.showPause(RUN);
    byText(menus.el, STR.menu.settings).click();
    byText(menus.el, STR.menu.back).click();
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.menu.paused);
  });

  it('explains the controls for the device in hand', () => {
    menus.showMain();
    byText(menus.el, STR.menu.howTo).click();
    expect(menus.el.textContent).toContain(STR.howTo.desktop[0]);
    byText(menus.el, STR.menu.back).click();
    touch = true;
    byText(menus.el, STR.menu.howTo).click();
    expect(menus.el.textContent).toContain(STR.howTo.touch[0]);
    expect(menus.el.textContent).not.toContain(STR.howTo.desktop[0]);
  });

  it('pauses with resume, stats, settings and main menu', () => {
    menus.showPause(RUN);
    expect(buttons(menus.el).map((b) => b.textContent)).toEqual([
      STR.menu.resume,
      STR.menu.stats,
      STR.menu.settings,
      STR.menu.mainMenu,
    ]);
    byText(menus.el, STR.menu.resume).click();
    byText(menus.el, STR.menu.mainMenu).click();
    expect(calls).toEqual(['sound', 'resume', 'sound', 'mainMenu']);
  });

  it('changes every setting from its control and shows the current choice', () => {
    menus.showSettings(() => calls.push('back'));
    const radio = (label: string) =>
      [...menus.el.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((b) => b.textContent === label)!;
    expect(radio(STR.settings.aimAuto).getAttribute('aria-checked')).toBe('true');
    expect(menus.el.textContent).toContain(STR.settings.aimAutoHint);
    radio(STR.settings.aimManual).click();
    expect(settings.get().aimMode).toBe('manual');
    expect(radio(STR.settings.aimManual).getAttribute('aria-checked')).toBe('true');
    expect(radio(STR.settings.aimAuto).getAttribute('aria-checked')).toBe('false');
    expect(menus.el.textContent).toContain(STR.settings.aimManualHintDesktop);

    const volume = menus.el.querySelector<HTMLInputElement>('input[type="range"]')!;
    volume.value = '35';
    volume.dispatchEvent(new Event('input'));
    expect(settings.get().volume).toBeCloseTo(0.35, 5);

    const sw = (label: string) => menus.el.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${label}"]`)!;
    sw(STR.settings.mute).click();
    expect(settings.get().muted).toBe(true);
    expect(sw(STR.settings.mute).getAttribute('aria-checked')).toBe('true');
    sw(STR.settings.showFps).click();
    expect(settings.get().showFps).toBe(true);
    expect(menus.el.textContent).toContain(STR.settings.extraInfo);
    expect(menus.el.textContent).toContain(STR.settings.extraInfoHint);
    expect(sw(STR.settings.extraInfo).getAttribute('aria-checked')).toBe('true');
    sw(STR.settings.extraInfo).click();
    expect(settings.get().extraInfo).toBe(false);
    expect(sw(STR.settings.extraInfo).getAttribute('aria-checked')).toBe('false');

    radio(STR.settings.qualityLow).click();
    expect(settings.get().quality).toBe('low');

    byText(menus.el, STR.menu.back).click();
    expect(calls).toContain('back');
  });

  it('names the mute switch and reads the volume out', () => {
    menus.showSettings(() => undefined);
    const mute = menus.el.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${STR.settings.mute}"]`)!;
    // the switch beside the slider says what it does, never a bare "off"
    expect(mute.textContent).toBe(STR.settings.mute);
    mute.click();
    expect(mute.textContent).toBe(STR.settings.mute);
    const readout = menus.el.querySelector('output.slider-value')!;
    expect(readout.textContent).toBe('80');
    settings.update({ volume: 0.35 });
    expect(readout.textContent).toBe('35');
    const fps = menus.el.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${STR.settings.showFps}"]`)!;
    expect(fps.textContent).toBe(STR.settings.off);
  });

  it('follows settings changed elsewhere while open', () => {
    menus.showSettings(() => undefined);
    settings.update({ volume: 0.2, aimMode: 'manual' });
    expect(menus.el.querySelector<HTMLInputElement>('input[type="range"]')!.value).toBe('20');
    const manual = [...menus.el.querySelectorAll('[role="radio"]')].find((b) => b.textContent === STR.settings.aimManual)!;
    expect(manual.getAttribute('aria-checked')).toBe('true');
  });

  it('reports a won run with its time, kills and level', () => {
    menus.showResult(result('victory', 642, 812, 23));
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.result.victory);
    expect(menus.el.textContent).toContain(STR.result.victorySub);
    const stats = [...menus.el.querySelectorAll('.stats dd')].map((d) => d.textContent);
    expect(stats).toEqual(['10:42', '812', '23']);
    expect(menus.el.querySelector('.screen')?.classList.contains('victory')).toBe(true);
    byText(menus.el, STR.menu.retry).click();
    expect(calls).toEqual(['sound', 'retry']);
  });

  it('reports a lost run and offers the main menu', () => {
    menus.showResult(result('defeat', 75, 40, 3));
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.result.defeat);
    expect(menus.el.textContent).toContain(STR.result.defeatSub);
    byText(menus.el, STR.menu.mainMenu).click();
    expect(calls).toEqual(['sound', 'mainMenu']);
  });

  it('takes Escape as the back button in sub-screens only', () => {
    menus.showPause(RUN);
    expect(menus.escape()).toBe(false);
    byText(menus.el, STR.menu.settings).click();
    expect(menus.escape()).toBe(true);
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.menu.paused);
    menus.showMain();
    byText(menus.el, STR.menu.howTo).click();
    expect(menus.escape()).toBe(true);
    expect(menus.el.querySelector('h1')?.textContent).toBe(STR.gameTitle);
    expect(menus.escape()).toBe(false);
  });

  describe('stats', () => {
    const S = STR.stats;

    it('opens from the pause and goes back to it', () => {
      menus.showPause(RUN);
      byText(menus.el, STR.menu.stats).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(S.title);
      expect(document.activeElement).toBe(byText(menus.el, STR.menu.back));
      byText(menus.el, STR.menu.back).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.menu.paused);
      expect(calls).toEqual(['sound', 'sound']);
    });

    it('takes Escape back to the pause', () => {
      menus.showPause(RUN);
      byText(menus.el, STR.menu.stats).click();
      expect(menus.escape()).toBe(true);
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.menu.paused);
    });

    it('shows damage as its base, the boost and the value in play (the Glock 4 example)', () => {
      menus.showStats({ ...RUN, player: { ...RUN.player, levels: { ...RUN.player.levels, damage: 0 } } }, () => {});
      expect(menus.el.querySelector('[data-stat="damage"] .stat-name')?.textContent).toBe(S.names.damage);
      expect(statRows(menus.el, 'damage')).toEqual([
        ['base', 'Base', '10'],
        ['source', 'Glock 17 LV 4', '+50%'],
        ['total', 'Total boost', '+50%'],
        ['current', 'Current', '15'],
      ]);
    });

    it('splits a boost by where it comes from and adds it up', () => {
      menus.showStats(RUN, () => {});
      expect(statRows(menus.el, 'damage')).toEqual([
        ['base', 'Base', '10'],
        ['source', 'Glock 17 LV 4', '+50%'],
        ['source', 'Damage LV 2', '+20%'],
        ['total', 'Total boost', '+70%'],
        ['current', 'Current', '17'],
      ]);
      // 1.6 shots a second, +26% from the Glock, +8% from one attack speed pick.
      expect(statRows(menus.el, 'fireRate')).toEqual([
        ['base', 'Base', '1.6/s'],
        ['source', 'Glock 17 LV 4', '+26%'],
        ['source', 'Attack Speed LV 1', '+8%'],
        ['total', 'Total boost', '+34%'],
        ['current', 'Current', '2.14/s'],
      ]);
      // Health adds points, not a percentage: 20 + 20 + 25.
      expect(statRows(menus.el, 'maxHp')).toEqual([
        ['base', 'Base', '100'],
        ['source', 'Health LV 3', '+65'],
        ['total', 'Total boost', '+65'],
        ['current', 'Current', '165'],
      ]);
    });

    it('says when nothing raises a value', () => {
      menus.showStats(RUN, () => {});
      expect(statRows(menus.el, 'moveSpeed')).toEqual([
        ['base', 'Base', '5 m/s'],
        ['none', 'Boost', 'none'],
        ['current', 'Current', '5 m/s'],
      ]);
      expect(statRows(menus.el, 'range')).toEqual([
        ['base', 'Base', '9 m'],
        ['none', 'Boost', 'none'],
        ['current', 'Current', '9 m'],
      ]);
      // The magazine and the reload: no upgrade changes them.
      expect(statRows(menus.el, 'magazine')).toEqual([
        ['base', 'Base', '17 rounds'],
        ['none', 'Boost', 'none'],
        ['current', 'Current', '17 rounds'],
      ]);
      expect(statRows(menus.el, 'reloadTime')).toEqual([
        ['base', 'Base', '1.4 s'],
        ['none', 'Boost', 'none'],
        ['current', 'Current', '1.4 s'],
      ]);
      expect(menus.el.querySelectorAll('[data-stat]').length).toBe(8);
    });

    it('lists every upgrade with its level and what it has added, untaken ones marked', () => {
      menus.showStats(RUN, () => {});
      const items = [...menus.el.querySelectorAll<HTMLElement>('.upgrade')];
      expect(items.map((li) => li.dataset.upgrade)).toEqual(['pistol', 'damage', 'attackSpeed', 'hp', 'move']);
      const text = (li: Element, cls: string) => li.querySelector(`.${cls}`)?.textContent;
      const pistol = items[0]!;
      expect(text(pistol, 'upgrade-name')).toBe('Glock 17');
      expect(text(pistol, 'upgrade-kind')).toBe('Pistol');
      expect(text(pistol, 'upgrade-level')).toBe('LV 4/10');
      expect(text(pistol, 'upgrade-effect')).toBe('Damage +50%, Fire rate +26%');
      expect(text(items[3]!, 'upgrade-effect')).toBe('Max health +65');
      const move = items[4]!;
      expect(move.classList.contains('not-taken')).toBe(true);
      expect(text(move, 'upgrade-level')).toBe('LV 0/10');
      expect(text(move, 'upgrade-effect')).toBe(S.notTaken);
      expect(pistol.classList.contains('not-taken')).toBe(false);
    });

    it('names the gun in the hands at the top of the run', () => {
      menus.showStats(RUN, () => {});
      expect(menus.el.querySelector('[data-tally="weapon"] dt')?.textContent).toBe(S.weapon);
      expect(menus.el.querySelector('[data-tally="weapon"] dd')?.textContent).toBe('Glock 17');
    });

    describe('with the M4A1 Carbine in the hands', () => {
      const RIFLE_RUN: StatsSource = { ...RUN, player: { ...RUN.player, weapon: 'rifle', levels: { ...RUN.player.levels, rifle: 4 } } };
      const PISTOL_BACK_OUT: StatsSource = { ...RIFLE_RUN, player: { ...RIFLE_RUN.player, weapon: 'pistol' } };

      it('names the rifle as the weapon', () => {
        menus.showStats(RIFLE_RUN, () => {});
        expect(menus.el.querySelector('[data-tally="weapon"] dd')?.textContent).toBe('M4A1 Carbine');
      });

      it('starts damage from the rifle base and credits the rifle level', () => {
        menus.showStats(RIFLE_RUN, () => {});
        // 14 damage, +75% from rifle level 4 (22.5 + 22.5 + 30), +20% from two damage picks.
        expect(statRows(menus.el, 'damage')).toEqual([
          ['base', 'Base', '14'],
          ['source', 'M4A1 Carbine LV 4', '+75%'],
          ['source', 'Damage LV 2', '+20%'],
          ['total', 'Total boost', '+95%'],
          ['current', 'Current', '27.3'],
        ]);
        expect(statRows(menus.el, 'range')[0]).toEqual(['base', 'Base', '12 m']);
        expect(statRows(menus.el, 'magazine')[0]).toEqual(['base', 'Base', '30 rounds']);
        expect(statRows(menus.el, 'reloadTime')[0]).toEqual(['base', 'Base', '1.6 s']);
      });

      it('lists the rifle in the hands after the pistol on the belt', () => {
        menus.showStats(RIFLE_RUN, () => {});
        const items = [...menus.el.querySelectorAll<HTMLElement>('.upgrade')];
        expect(items.map((li) => li.dataset.upgrade)).toEqual(['pistol', 'rifle', 'damage', 'attackSpeed', 'hp', 'move']);
        const pistol = items[0]!;
        expect(pistol.classList.contains('stowed')).toBe(true);
        expect(pistol.querySelector('.upgrade-slot')?.textContent).toBe('On the belt');
        expect(pistol.querySelector('.upgrade-level')?.textContent).toBe('LV 4/10');
        expect(pistol.querySelector('.upgrade-effect')?.textContent).toBe('Damage +50%, Fire rate +26%');
        const rifle = items[1]!;
        expect(rifle.classList.contains('stowed')).toBe(false);
        expect(rifle.querySelector('.upgrade-slot')?.textContent).toBe('In the hands');
        expect(rifle.querySelector('.upgrade-name')?.textContent).toBe('M4A1 Carbine');
        expect(rifle.querySelector('.upgrade-kind')?.textContent).toBe('Rifle');
        expect(rifle.querySelector('.upgrade-effect')?.textContent).toBe('Damage +75%, Fire rate +39%');
        expect(items[2]!.querySelector('.upgrade-slot')).toBeNull();
      });

      it('with the pistol taken back out, counts the pistol and shows the rifle on the back', () => {
        menus.showStats(PISTOL_BACK_OUT, () => {});
        expect(menus.el.querySelector('[data-tally="weapon"] dd')?.textContent).toBe('Glock 17');
        expect(statRows(menus.el, 'damage')[0]).toEqual(['base', 'Base', '10']);
        expect(statRows(menus.el, 'magazine')[0]).toEqual(['base', 'Base', '17 rounds']);
        const rifle = menus.el.querySelector<HTMLElement>('[data-upgrade="rifle"]')!;
        expect(rifle.classList.contains('stowed')).toBe(true);
        expect(rifle.querySelector('.upgrade-slot')?.textContent).toBe('On the back');
      });

      it('names the places in Turkish too', () => {
        settings.update({ lang: 'tr' });
        menus.showStats(RIFLE_RUN, () => {});
        expect(menus.el.querySelector('[data-upgrade="pistol"] .upgrade-slot')?.textContent).toBe('Belde');
        expect(menus.el.querySelector('[data-upgrade="rifle"] .upgrade-slot')?.textContent).toBe('Elde');
        menus.showStats(PISTOL_BACK_OUT, () => {});
        expect(menus.el.querySelector('[data-upgrade="rifle"] .upgrade-slot')?.textContent).toBe('Sırtta');
      });
    });

    it('notes that the starting Glock has added nothing yet', () => {
      menus.showStats({ ...RUN, player: { ...RUN.player, levels: { pistol: 1, rifle: 0, damage: 0, attackSpeed: 0, hp: 0, move: 0 } } }, () => {});
      const pistol = menus.el.querySelector('[data-upgrade="pistol"]')!;
      expect(pistol.classList.contains('not-taken')).toBe(false);
      expect(pistol.querySelector('.upgrade-effect')?.textContent).toBe(S.noBoostYet);
    });

    it('sums up the run so far', () => {
      menus.showStats(RUN, () => {});
      const tally = Object.fromEntries(
        [...menus.el.querySelectorAll<HTMLElement>('[data-tally]')].map((d) => [
          d.dataset.tally,
          [d.querySelector('dt')?.textContent, d.querySelector('dd')?.textContent],
        ]),
      );
      expect(tally).toEqual({
        weapon: [S.weapon, 'Glock 17'],
        time: [S.time, '03:12'],
        kills: [S.kills, '54'],
        level: [S.level, '9'],
        xpCollected: [S.xpCollected, '130'],
        damageDealt: [S.damageDealt, '1,234'],
        damageTaken: [S.damageTaken, '60'],
        shotsFired: [S.shotsFired, '300'],
        hits: [S.hits, '210'],
        accuracy: [S.accuracy, '70%'],
        cratesOpened: [S.cratesOpened, '2'],
      });
    });

    it('lists a supply boost in force with the seconds it has left', () => {
      menus.showStats({ ...RUN, boosts: { damage: 11.4, attackSpeed: 0 } }, () => {});
      expect(statRows(menus.el, 'damage')).toEqual([
        ['base', 'Base', '10'],
        ['source', 'Glock 17 LV 4', '+50%'],
        ['source', 'Damage LV 2', '+20%'],
        ['source', 'Supply boost 12 s', '+50%'],
        ['total', 'Total boost', '+120%'],
        ['current', 'Current', '22'],
      ]);
      expect(statRows(menus.el, 'fireRate').some(([, label]) => label?.startsWith('Supply'))).toBe(false);
    });

    it('shows no accuracy before the first shot', () => {
      menus.showStats({ ...RUN, tally: { ...RUN.tally, shotsFired: 0, hits: 0 } }, () => {});
      expect(menus.el.querySelector('[data-tally="accuracy"] dd')?.textContent).toBe('0%');
    });

    it('opens from the result screen and goes back to it', () => {
      menus.showResult(result('defeat', 75, 40, 3));
      expect(buttons(menus.el).map((b) => b.textContent)).toEqual([STR.menu.retry, STR.menu.stats, STR.menu.mainMenu]);
      byText(menus.el, STR.menu.stats).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(S.title);
      expect(menus.escape()).toBe(true);
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.result.defeat);
    });

    it('reads in Turkish, with Turkish numbers', () => {
      const TR = stringsFor('tr');
      settings.update({ lang: 'tr' });
      menus.showPause(RUN);
      byText(menus.el, TR.menu.stats).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(TR.stats.title);
      expect(menus.el.querySelector('[data-stat="damage"] .stat-name')?.textContent).toBe('Hasar');
      expect(statRows(menus.el, 'damage')).toEqual([
        ['base', 'Temel', '10'],
        ['source', 'Glock 17 SV 4', '+%50'],
        ['source', 'Hasar SV 2', '+%20'],
        ['total', 'Toplam artış', '+%70'],
        ['current', 'Şu an', '17'],
      ]);
      expect(statRows(menus.el, 'fireRate').at(-1)).toEqual(['current', 'Şu an', '2,14/sn']);
      expect(menus.el.querySelector('[data-tally="damageDealt"] dd')?.textContent).toBe('1.234');
      expect(menus.el.querySelector('[data-tally="accuracy"] dd')?.textContent).toBe('%70');
    });

    it('redraws in the new language while open and stays on the stats', () => {
      menus.showPause(RUN);
      byText(menus.el, STR.menu.stats).click();
      settings.update({ lang: 'tr' });
      expect(menus.el.querySelector('h2')?.textContent).toBe(stringsFor('tr').stats.title);
      byText(menus.el, stringsFor('tr').menu.back).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(stringsFor('tr').menu.paused);
    });
  });

  it('hides away', () => {
    menus.showMain();
    menus.hide();
    expect(menus.el.hidden).toBe(true);
  });

  describe('language', () => {
    const TR = stringsFor('tr');
    const radios = (group: Element | null) => [...(group?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])];

    it('offers English and Türkçe in the settings, English chosen by default', () => {
      menus.showSettings(() => menus.showMain());
      const group = menus.el.querySelector(`[role="radiogroup"][aria-label="${STR.settings.language}"]`);
      expect(radios(group).map((b) => b.textContent)).toEqual(['English', 'Türkçe']);
      expect(radios(group).map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    });

    it('redraws the open settings in Turkish at once and keeps the focus on the choice', () => {
      menus.showSettings(() => menus.showMain());
      byText(menus.el, 'Türkçe').click();
      expect(settings.get().lang).toBe('tr');
      expect(menus.el.querySelector('h2')?.textContent).toBe(TR.settings.title);
      expect(document.activeElement?.textContent).toBe('Türkçe');
      byText(menus.el, TR.menu.back).click();
      expect(buttons(menus.el).map((b) => b.textContent)).toContain(TR.menu.play);
    });

    it('switches language from the main menu without opening the settings', () => {
      menus.showMain();
      const sw = menus.el.querySelector(`.lang-switch[role="radiogroup"][aria-label="${STR.settings.language}"]`);
      expect(radios(sw).map((b) => b.textContent)).toEqual(['EN', 'TR']);
      radios(sw)[1]!.click();
      expect(settings.get().lang).toBe('tr');
      expect(menus.el.querySelector('p.tagline')?.textContent).toBe(TR.tagline);
      expect(buttons(menus.el).map((b) => b.textContent)).toContain(TR.menu.play);
      expect(document.activeElement?.textContent).toBe('TR');
    });

    it('follows a language change made elsewhere while a screen is open', () => {
      menus.showPause(RUN);
      settings.update({ lang: 'tr' });
      expect(menus.el.querySelector('h2')?.textContent).toBe(TR.menu.paused);
      expect(buttons(menus.el).map((b) => b.textContent)).toContain(TR.menu.resume);
    });

    it('shows the result screen in the chosen language', () => {
      settings.update({ lang: 'tr' });
      menus.showResult(result('defeat', 61, 3, 2));
      expect(menus.el.textContent).toContain(TR.result.defeat);
      expect(menus.el.textContent).toContain(TR.result.kills);
    });
  });
});

