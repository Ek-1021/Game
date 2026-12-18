// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { stringsFor } from '../../src/config/strings';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings/settings';
import { Menus, type MenuActions } from '../../src/ui/menus';

const STR = stringsFor('en');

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

    menus.showPause();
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

  it('pauses with resume, settings and main menu', () => {
    menus.showPause();
    expect(buttons(menus.el).map((b) => b.textContent)).toEqual([STR.menu.resume, STR.menu.settings, STR.menu.mainMenu]);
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
    menus.showResult({ state: 'victory', time: 642, kills: 812, player: { xp: { level: 23 } } });
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.result.victory);
    expect(menus.el.textContent).toContain(STR.result.victorySub);
    const stats = [...menus.el.querySelectorAll('.stats dd')].map((d) => d.textContent);
    expect(stats).toEqual(['10:42', '812', '23']);
    expect(menus.el.querySelector('.screen')?.classList.contains('victory')).toBe(true);
    byText(menus.el, STR.menu.retry).click();
    expect(calls).toEqual(['sound', 'retry']);
  });

  it('reports a lost run and offers the main menu', () => {
    menus.showResult({ state: 'defeat', time: 75, kills: 40, player: { xp: { level: 3 } } });
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.result.defeat);
    expect(menus.el.textContent).toContain(STR.result.defeatSub);
    byText(menus.el, STR.menu.mainMenu).click();
    expect(calls).toEqual(['sound', 'mainMenu']);
  });

  it('takes Escape as the back button in sub-screens only', () => {
    menus.showPause();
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
      menus.showPause();
      settings.update({ lang: 'tr' });
      expect(menus.el.querySelector('h2')?.textContent).toBe(TR.menu.paused);
      expect(buttons(menus.el).map((b) => b.textContent)).toContain(TR.menu.resume);
    });

    it('shows the result screen in the chosen language', () => {
      settings.update({ lang: 'tr' });
      menus.showResult({ state: 'defeat', time: 61, kills: 3, player: { xp: { level: 2 } } });
      expect(menus.el.textContent).toContain(TR.result.defeat);
      expect(menus.el.textContent).toContain(TR.result.kills);
    });
  });
});

