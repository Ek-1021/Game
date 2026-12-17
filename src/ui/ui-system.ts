/**
 * The interface as an app system: shows the right screen for the app state
 * (menu, play, pause, level-up, result), keeps the HUD and the joysticks
 * current each frame, maps Escape to pause/back, warns when the boss comes
 * and plays the menu and card sounds.
 */
import { Vector3 } from 'three';
import type { AppSystem, FrameContext, Screen } from '../app/app';
import { STR } from '../config/strings.tr';
import type { InputDevice } from '../input/input-manager';
import type { StickTracker } from '../input/stick-tracker';
import type { RunEvent } from '../sim/events';
import type { UpgradeChoice } from '../sim/upgrades';
import type { SfxPlayer } from '../audio/sound-director';
import { applyTheme, h } from './dom';
import { FpsView } from './fps-view';
import { Hud, type HudSource } from './hud';
import { JoystickView } from './joystick-view';
import { LevelUpView } from './levelup';
import { Menus, type MenuSettings, type ResultSource } from './menus';
import './styles.css';
import './fonts';

/** What the interface reads from a run (a Run satisfies it). */
export interface UiRun extends HudSource, ResultSource {
  state: string;
  choices: readonly UpgradeChoice[];
  player: HudSource['player'] & ResultSource['player'] & { x: number; z: number; prevX: number; prevZ: number };
}

/** What the interface needs from the app (the App satisfies it). */
export interface UiHost {
  readonly screen: Screen;
  readonly run: UiRun;
  readonly settings: MenuSettings;
  readonly input: {
    device: InputDevice;
    onDeviceChange: ((d: InputDevice) => void) | null;
    touch: { move: StickTracker; aim: StickTracker };
  };
  newRun(): void;
  pause(): void;
  resume(): void;
  toMenu(): void;
  chooseCard(i: number): void;
}

export interface UiDeps {
  sfx?: SfxPlayer;
  /** Picture of the gun for the pistol card (data URL), or null. */
  thumbnail?: () => string | null;
  /** True while the city around the survivor is still being built. */
  loading?: () => boolean;
  /** ?debug: the frame rate readout is always on. */
  debug?: boolean;
}

export class UiSystem implements AppSystem {
  readonly el: HTMLElement;
  readonly hud: Hud;
  readonly menus: Menus;
  readonly levelUp: LevelUpView;
  private readonly sticks: JoystickView;
  private readonly loadingEl: HTMLElement;
  private readonly fps: FpsView;
  private readonly feet = new Vector3();
  private loadingShown = false;

  constructor(
    root: HTMLElement,
    private readonly host: UiHost,
    private readonly deps: UiDeps = {},
  ) {
    this.el = h('div', { class: 'ui', 'data-device': host.input.device });
    applyTheme(this.el);
    root.append(this.el);
    host.input.onDeviceChange = (d) => this.el.setAttribute('data-device', d);

    const sound = () => deps.sfx?.play('menu');
    this.sticks = new JoystickView(this.el, host.input.touch);
    this.hud = new Hud(this.el, { onPause: () => host.pause() });
    this.hud.el.hidden = true;
    this.levelUp = new LevelUpView(this.el, deps.thumbnail ? { thumbnail: deps.thumbnail } : {});
    this.menus = new Menus(this.el, {
      actions: {
        play: () => host.newRun(),
        resume: () => host.resume(),
        retry: () => host.newRun(),
        mainMenu: () => host.toMenu(),
        sound,
      },
      settings: host.settings,
      isTouch: () => this.el.getAttribute('data-device') === 'touch',
    });
    this.loadingEl = h('div', { class: 'loading', role: 'status' }, [
      h('i', { 'aria-hidden': 'true' }),
      h('i', { 'aria-hidden': 'true' }),
      h('i', { 'aria-hidden': 'true' }),
      h('span', {}, STR.loading),
    ]);
    this.loadingEl.hidden = true;
    this.el.append(this.loadingEl);
    this.fps = new FpsView(this.el);

    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || e.repeat) return;
      this.escape();
    });
    // The app starts on its first screen without announcing it.
    this.onScreen(host.screen);
  }

  onScreen(screen: Screen): void {
    const run = this.host.run;
    this.el.setAttribute('data-screen', screen);
    this.hud.el.hidden = screen === 'menu' || screen === 'result';
    if (screen !== 'levelup') this.levelUp.hide();
    switch (screen) {
      case 'menu':
        this.menus.showMain();
        break;
      case 'playing':
        this.menus.hide();
        break;
      case 'paused':
        this.menus.showPause();
        break;
      case 'levelup':
        this.menus.hide();
        this.levelUp.show(run.choices, (i) => {
          this.deps.sfx?.play('cardPick');
          this.host.chooseCard(i);
        });
        break;
      case 'result':
        this.menus.showResult(run);
        break;
    }
  }

  onEvents(events: readonly RunEvent[], ctx: FrameContext): void {
    for (const ev of events) if (ev.type === 'bossSpawned') this.hud.warn(STR.boss.incoming, ctx.run.time);
  }

  frame(ctx: FrameContext): void {
    if (!this.hud.el.hidden) this.hud.update(this.host.run, () => this.projectFeet(ctx));
    this.sticks.update();
    this.fps.update(ctx.frameSec, this.deps.debug === true || this.host.settings.get().showFps);
    const loading = this.deps.loading?.() ?? false;
    if (loading !== this.loadingShown) {
      this.loadingShown = loading;
      this.loadingEl.hidden = !loading;
    }
  }

  private escape(): void {
    switch (this.host.screen) {
      case 'playing':
        this.host.pause();
        break;
      case 'paused':
        if (!this.menus.escape()) {
          this.deps.sfx?.play('menu');
          this.host.resume();
        }
        break;
      case 'menu':
        this.menus.escape();
        break;
      default:
        break;
    }
  }

  /** The survivor's feet in page pixels (interpolated like the view). */
  private projectFeet(ctx: FrameContext): { x: number; y: number } {
    const p = this.host.run.player;
    const a = ctx.alpha;
    this.feet.set(p.prevX + (p.x - p.prevX) * a, 0, p.prevZ + (p.z - p.prevZ) * a).project(ctx.camera.camera);
    const w = this.el.clientWidth;
    const hgt = this.el.clientHeight;
    return { x: ((this.feet.x + 1) / 2) * w, y: ((1 - this.feet.y) / 2) * hgt };
  }
}
