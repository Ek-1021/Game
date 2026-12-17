/**
 * Full-screen menus over the live city: main menu (with the story), how to
 * play, pause, settings and the result of a run. One screen shows at a time;
 * every button plays the menu sound first. Settings write to the store at
 * once and follow changes made elsewhere while open.
 */
import { formatTime, STR } from '../config/strings.tr';
import type { Quality, Settings } from '../settings/settings';
import type { AimMode } from '../sim/input';
import { clear, h } from './dom';

export interface MenuActions {
  play(): void;
  resume(): void;
  retry(): void;
  mainMenu(): void;
  /** Click feedback (the menu sound). */
  sound?(): void;
}

export interface MenuSettings {
  get(): Readonly<Settings>;
  update(patch: Partial<Settings>): void;
  subscribe(fn: (s: Readonly<Settings>) => void): () => void;
}

/** What the result screen reads from a finished run (a Run satisfies it). */
export interface ResultSource {
  state: string;
  time: number;
  kills: number;
  player: { xp: { level: number } };
}

export interface MenusDeps {
  actions: MenuActions;
  settings: MenuSettings;
  /** True when the player is on a touch screen (controls help, aim hint). */
  isTouch: () => boolean;
}

/** Live controls of the open settings screen. */
interface SettingsControls {
  sync(s: Readonly<Settings>): void;
}

export class Menus {
  readonly el: HTMLElement;
  private settingsView: SettingsControls | null = null;
  /** Back action of the open sub-screen (settings, how to play), for Escape. */
  private back: (() => void) | null = null;

  constructor(
    parent: HTMLElement,
    private readonly deps: MenusDeps,
  ) {
    this.el = h('div', { class: 'menus', 'data-ui': true });
    this.el.hidden = true;
    parent.append(this.el);
    deps.settings.subscribe((s) => this.settingsView?.sync(s));
  }

  showMain(): void {
    const a = this.deps.actions;
    this.open('menu-main', [
      h('div', { class: 'menu-panel' }, [
        h('h1', { class: 'title' }, STR.gameTitle),
        h('p', { class: 'tagline' }, STR.tagline),
        h('p', { class: 'story' }, STR.story),
        h('nav', { class: 'actions' }, [
          this.button(STR.menu.play, () => a.play(), 'primary'),
          this.button(STR.menu.howTo, () => this.showHowTo(() => this.showMain())),
          this.button(STR.menu.settings, () => this.showSettings(() => this.showMain())),
        ]),
      ]),
    ]);
  }

  showHowTo(back: () => void): void {
    const lines = this.deps.isTouch() ? STR.howTo.touch : STR.howTo.desktop;
    this.open('menu-howto', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, STR.howTo.title),
        h('ul', { class: 'howto' }, lines.map((t) => h('li', {}, t))),
        h('nav', { class: 'actions' }, [this.button(STR.menu.back, back, 'primary')]),
      ]),
    ]);
    this.back = back;
  }

  showPause(): void {
    const a = this.deps.actions;
    this.open('menu-pause', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, STR.menu.paused),
        h('nav', { class: 'actions' }, [
          this.button(STR.menu.resume, () => a.resume(), 'primary'),
          this.button(STR.menu.settings, () => this.showSettings(() => this.showPause())),
          this.button(STR.menu.mainMenu, () => a.mainMenu()),
        ]),
      ]),
    ]);
  }

  showSettings(back: () => void): void {
    const S = STR.settings;
    const store = this.deps.settings;
    const set = (patch: Partial<Settings>) => {
      this.deps.actions.sound?.();
      store.update(patch);
    };

    const aim = radioGroup<AimMode>(S.aimMode, [
      ['auto', S.aimAuto],
      ['manual', S.aimManual],
    ], (v) => set({ aimMode: v }));
    const hint = h('p', { class: 'hint' });
    const volume = h('input', { type: 'range', min: 0, max: 100, step: 5, 'aria-label': S.volume, class: 'slider' });
    const readout = h('output', { class: 'slider-value', 'aria-hidden': 'true' });
    volume.addEventListener('input', () => store.update({ volume: Number(volume.value) / 100 }));
    volume.addEventListener('change', () => this.deps.actions.sound?.());
    // Beside the slider a bare "Kapalı" would read as "sound off": this switch names itself.
    const mute = toggle(S.mute, () => set({ muted: !store.get().muted }), true);
    const quality = radioGroup<Quality>(S.quality, [
      ['auto', S.qualityAuto],
      ['high', S.qualityHigh],
      ['low', S.qualityLow],
    ], (v) => set({ quality: v }));
    const fps = toggle(S.showFps, () => set({ showFps: !store.get().showFps }));

    const row = (label: string, ...controls: (Node | string)[]) =>
      h('div', { class: 'row' }, [h('span', { class: 'row-label' }, label), h('div', { class: 'row-controls' }, controls)]);

    this.open('menu-settings', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, S.title),
        h('div', { class: 'settings' }, [
          row(S.aimMode, aim.el),
          hint,
          row(S.volume, volume, readout, mute.el),
          row(S.quality, quality.el),
          row(S.showFps, fps.el),
        ]),
        h('nav', { class: 'actions' }, [this.button(STR.menu.back, back, 'primary')]),
      ]),
    ]);

    const view: SettingsControls = {
      sync: (s) => {
        aim.set(s.aimMode);
        hint.textContent =
          s.aimMode === 'auto' ? S.aimAutoHint : this.deps.isTouch() ? S.aimManualHintTouch : S.aimManualHintDesktop;
        const v = String(Math.round(s.volume * 100));
        if (volume.value !== v) volume.value = v;
        readout.textContent = v;
        mute.set(s.muted);
        quality.set(s.quality);
        fps.set(s.showFps);
      },
    };
    this.settingsView = view;
    this.back = back;
    view.sync(store.get());
  }

  showResult(run: ResultSource): void {
    const won = run.state === 'victory';
    const a = this.deps.actions;
    const R = STR.result;
    this.open(`menu-result ${won ? 'victory' : 'defeat'}`, [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading result-title' }, won ? R.victory : R.defeat),
        h('p', { class: 'tagline' }, won ? R.victorySub : R.defeatSub),
        h('dl', { class: 'stats' }, [
          h('div', {}, [h('dt', {}, R.time), h('dd', {}, formatTime(run.time))]),
          h('div', {}, [h('dt', {}, R.kills), h('dd', {}, String(run.kills))]),
          h('div', {}, [h('dt', {}, R.level), h('dd', {}, String(run.player.xp.level))]),
        ]),
        h('nav', { class: 'actions' }, [
          this.button(STR.menu.retry, () => a.retry(), 'primary'),
          this.button(STR.menu.mainMenu, () => a.mainMenu()),
        ]),
      ]),
    ]);
  }

  /** Escape: goes back from a sub-screen and returns true; false elsewhere. */
  escape(): boolean {
    const back = this.back;
    if (!back || this.el.hidden) return false;
    this.deps.actions.sound?.();
    back();
    return true;
  }

  hide(): void {
    this.el.hidden = true;
    this.settingsView = null;
    this.back = null;
    clear(this.el);
  }

  /** Replaces the open screen with `content` and focuses its first button. */
  private open(kind: string, content: (Node | string)[]): void {
    this.settingsView = null;
    this.back = null;
    clear(this.el);
    this.el.append(h('section', { class: `screen ${kind}` }, content));
    this.el.hidden = false;
    this.el.querySelector<HTMLButtonElement>('nav.actions button, button')?.focus({ preventScroll: true });
  }

  private button(label: string, fn: () => void, variant = ''): HTMLButtonElement {
    const b = h('button', { class: `btn cut${variant ? ` ${variant}` : ''}`, type: 'button' }, label);
    b.addEventListener('click', () => {
      this.deps.actions.sound?.();
      fn();
    });
    return b;
  }
}

/** A row of mutually exclusive buttons (ARIA radio group). */
function radioGroup<T extends string>(
  label: string,
  options: readonly (readonly [T, string])[],
  onPick: (v: T) => void,
): { el: HTMLElement; set(v: T): void } {
  const buttons = options.map(([value, text]) => {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', class: 'seg-option' }, text);
    b.addEventListener('click', () => onPick(value));
    return [value, b] as const;
  });
  const el = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, buttons.map(([, b]) => b));
  return {
    el,
    set(v: T) {
      for (const [value, b] of buttons) b.setAttribute('aria-checked', String(value === v));
    },
  };
}

/** An on/off switch showing Açık/Kapalı, or its own name when `named`. */
function toggle(label: string, onFlip: () => void, named = false): { el: HTMLElement; set(on: boolean): void } {
  const text = h('span', { class: 'switch-text' }, named ? label : '');
  const el = h('button', { type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-label': label, class: 'switch' }, [
    h('i', { class: 'switch-knob', 'aria-hidden': 'true' }),
    text,
  ]);
  el.addEventListener('click', () => onFlip());
  return {
    el,
    set(on: boolean) {
      el.setAttribute('aria-checked', String(on));
      if (!named) text.textContent = on ? STR.settings.on : STR.settings.off;
    },
  };
}
