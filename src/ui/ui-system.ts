/**
 * The interface as an app system: shows the right screen for the app state
 * (menu, play, pause, level-up, result), keeps the HUD and the joysticks
 * current each frame, maps Escape to pause/back, warns when the boss comes
 * and when a supply crate drops, says what loot gave, marks the crate and
 * plays the menu and card sounds. Pops damage numbers over hit zombies and
 * the hit crate and, with the extra info setting off, hides them and the health bar. Keeps the page, the canvas label and
 * every view in the chosen language.
 */
import { Vector3 } from 'three';
import type { AchievementSource } from '../app/achievement-system';
import type { AppSystem, FrameContext, Screen } from '../app/app';
import type { SaveSource } from '../app/save-system';
import { stringsFor, type Lang, type Strings } from '../config/strings';
import type { InputDevice } from '../input/input-manager';
import type { StickTracker } from '../input/stick-tracker';
import type { RunEvent } from '../sim/events';
import { swapPreview, type UpgradeChoice } from '../sim/upgrades';
import { cheatBonus } from '../sim/cheats';
import { gunInSlot, supplyBonus } from '../sim/stats';
import type { SfxPlayer } from '../audio/sound-director';
import { WEAPONS, type ChallengeId, type CharacterId, type WeaponId } from '../config/balance';
import { GAME_VERSION } from '../config/version';
import { CityMapView, type CityMapSource } from './city-map';
import { AchievementNotice } from './achievements-view';
import { DamageNumbers } from './damage-numbers';
import { applyTheme, h } from './dom';
import { FpsView } from './fps-view';
import { Hud, type HudSource } from './hud';
import { JoystickView } from './joystick-view';
import { LevelUpView } from './levelup';
import { OfferView } from './offer';
import { Menus, type CheatSource, type MenuSettings, type ResultSource } from './menus';
import './styles.css';
import './fonts';

/** What the interface reads from a run (a Run satisfies it). */
export interface UiRun extends HudSource, ResultSource, CheatSource, Omit<CityMapSource, 'player'> {
  state: string;
  boosts: ResultSource['boosts'];
  crate: CityMapSource['crate'];
  /** A crate's gun waiting for a yes or a no (Run.offer). */
  offer: { take: WeaponId; drop: WeaponId } | null;
  choices: readonly UpgradeChoice[];
  /** Rerolls of the cards left this run (X2). */
  rerollsLeft: number;
  player: HudSource['player'] & ResultSource['player'] & CityMapSource['player'] & { x: number; z: number; prevX: number; prevZ: number };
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
  /** Starts a run: a challenge's, or the main game's. */
  newRun(seed?: number, challenge?: ChallengeId | null): void;
  /** The run just played again from the start; a challenge stays that challenge. */
  retry(): void;
  pause(): void;
  resume(): void;
  /** Unfolds the city's map over the run, and folds it again. */
  openMap(): void;
  closeMap(): void;
  toMenu(): void;
  chooseCard(i: number): void;
  /** Takes a crate's gun for the one it would replace, or leaves it. */
  answerOffer(take: boolean): void;
  /** Deals the level-up cards again (X2); false when nothing changed. */
  rerollCards(): boolean;
  /** Takes out another gun in play (U8); false when nothing changed. */
  switchWeapon(id: WeaponId): boolean;
}

export interface UiDeps {
  sfx?: SfxPlayer;
  /** The achievements: their screen, the notice in play and what a run earned. */
  achievements?: AchievementSource;
  /** The three saves and what is in them. */
  saves?: SaveSource;
  /** Picture of a gun for its card (data URL), or null. */
  thumbnail?: (gun: WeaponId) => string | null;
  /** Picture of a character for the character screen (data URL), or null. */
  portrait?: (character: CharacterId) => string | null;
  /** What play is waiting for: the characters' files (with the share that has come, 0..1), the city around the survivor, or nothing. */
  loading?: () => { characters: number } | 'city' | null;
  /** ?debug: the frame rate readout is always on. */
  debug?: boolean;
  /** The game canvas, labelled for screen readers in the chosen language. */
  canvas?: HTMLElement;
}

/** Keys that take out the gun in one slot (U8-2; beta 1.0, Z3): 1 the light gun, 2 the heavy one. Q swaps. */
const SLOT_KEYS: Readonly<Record<string, 'light' | 'heavy'>> = {
  Digit1: 'light',
  Numpad1: 'light',
  Digit2: 'heavy',
  Numpad2: 'heavy',
};

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName ?? ''));
}

export class UiSystem implements AppSystem {
  readonly el: HTMLElement;
  readonly hud: Hud;
  readonly damage: DamageNumbers;
  readonly menus: Menus;
  readonly levelUp: LevelUpView;
  readonly offer: OfferView;
  readonly cityMap: CityMapView;
  private readonly notice: AchievementNotice;
  private readonly forgetNotice: (() => void) | undefined;
  private readonly sticks: JoystickView;
  private readonly loadingEl: HTMLElement;
  private readonly fps: FpsView;
  private readonly point = new Vector3();
  private loadingShown = '';
  private readonly loadingText: HTMLElement;
  private lang: Lang;
  /** Removes the window listeners (`dispose`). */
  private readonly listening = new AbortController();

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
    const text = () => this.t;
    this.lang = host.settings.get().lang;
    this.sticks = new JoystickView(this.el, host.input.touch);
    // Under the HUD: numbers never cover the clock or the pause button.
    this.damage = new DamageNumbers(this.el);
    this.hud = new Hud(this.el, {
      onPause: () => host.pause(),
      onMap: () => this.toggleMap(),
      onSwitchWeapon: (id) => void host.switchWeapon(id),
      text,
      ...(deps.thumbnail ? { thumbnail: deps.thumbnail } : {}),
    });
    this.hud.el.hidden = true;
    this.notice = new AchievementNotice(this.el, text, () => deps.sfx?.play('badge'));
    this.forgetNotice = deps.achievements?.onUnlock((id) => this.notice.push(id));
    // The swap question compares the two guns as they would be in the hands now (Z3).
    const swapStats = (take: WeaponId, drop: WeaponId) => {
      const run = host.run;
      return swapPreview(
        run.player.levels,
        take,
        drop,
        supplyBonus(run.boosts),
        cheatBonus(run.cheats),
        run.timeOfDay === 'night',
        run.player.attachments,
        run.rules,
      );
    };
    this.levelUp = new LevelUpView(this.el, deps.thumbnail ? { thumbnail: deps.thumbnail, text, swapStats } : { text, swapStats });
    this.offer = new OfferView(this.el, { text, swapStats });
    this.cityMap = new CityMapView(this.el, { text, onClose: () => this.toggleMap() });
    this.menus = new Menus(this.el, {
      actions: {
        play: (challenge) => host.newRun(undefined, challenge ?? null),
        resume: () => host.resume(),
        retry: () => host.retry(),
        mainMenu: () => host.toMenu(),
        sound,
      },
      settings: host.settings,
      isTouch: () => this.el.getAttribute('data-device') === 'touch',
      ...(deps.thumbnail ? { thumbnail: deps.thumbnail } : {}),
      ...(deps.portrait ? { portrait: deps.portrait } : {}),
      ...(deps.achievements ? { achievements: deps.achievements } : {}),
      ...(deps.saves ? { saves: deps.saves } : {}),
    });
    this.loadingText = h('span', {});
    this.loadingEl = h('div', { class: 'loading', role: 'status' }, [
      h('i', { 'aria-hidden': 'true' }),
      h('i', { 'aria-hidden': 'true' }),
      h('i', { 'aria-hidden': 'true' }),
      this.loadingText,
    ]);
    this.loadingEl.hidden = true;
    this.el.append(this.loadingEl);
    this.fps = new FpsView(this.el, text);
    // The version, small in the corner of every screen (X1); it takes no taps.
    this.el.append(h('div', { class: 'version' }, GAME_VERSION));
    this.applyLang();
    host.settings.subscribe((st) => {
      if (st.lang === this.lang) return;
      this.lang = st.lang;
      this.applyLang();
      this.hud.relabel();
      this.levelUp.relabel();
      this.offer.relabel();
      this.cityMap.relabel();
    });

    const { signal } = this.listening;
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.code !== 'Escape' || e.repeat) return;
        this.escape();
      },
      { signal },
    );
    window.addEventListener('keydown', (e) => this.weaponKey(e), { signal });
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target)) return;
        this.toggleMap();
      },
      { signal },
    );
    // The app starts on its first screen without announcing it.
    this.onScreen(host.screen);
  }

  private get t(): Strings {
    return stringsFor(this.host.settings.get().lang);
  }

  /** The page language, the canvas label and the loading text (menus redraw themselves). */
  private applyLang(): void {
    const t = this.t;
    document.documentElement.lang = this.host.settings.get().lang;
    this.deps.canvas?.setAttribute('aria-label', t.a11y.gameCanvas);
  }

  /** The menu's own picture hides the city, but for a look at the camera zoom. */
  covers(): boolean {
    return this.host.screen === 'menu' && !this.menus.peeking;
  }

  onScreen(screen: Screen): void {
    const run = this.host.run;
    this.el.setAttribute('data-screen', screen);
    this.hud.el.hidden = screen === 'menu' || screen === 'result';
    if (this.hud.el.hidden) {
      this.damage.clear();
      this.notice.clear();
    }
    if (screen !== 'levelup') this.levelUp.hide();
    if (screen !== 'offer') this.offer.hide();
    if (screen !== 'map') this.cityMap.hide();
    switch (screen) {
      case 'menu':
        this.menus.showMain();
        break;
      case 'playing': {
        this.menus.hide();
        // A challenge opens with its name.
        const { challenge } = run;
        if (challenge && run.time === 0) this.hud.warn(() => this.t.challenges.names[challenge], 0, 'challenge');
        break;
      }
      case 'paused':
        this.menus.showPause(run);
        break;
      case 'levelup':
        this.menus.hide();
        this.showCards();
        break;
      case 'offer':
        this.menus.hide();
        if (run.offer) {
          this.offer.show(run.offer.take, run.offer.drop, (take) => {
            this.deps.sfx?.play(take ? 'cardPick' : 'menu');
            this.host.answerOffer(take);
          });
        }
        break;
      case 'map':
        this.menus.hide();
        this.cityMap.show(run);
        break;
      case 'result':
        this.menus.showResult(run);
        break;
    }
  }

  /** The run's cards, with the reroll under them (X2). A reroll that changed nothing shows them again. */
  private showCards(): void {
    const run = this.host.run;
    this.levelUp.show(
      run.choices,
      (i) => {
        this.deps.sfx?.play('cardPick');
        this.host.chooseCard(i);
      },
      {
        left: run.rerollsLeft,
        onReroll: () => {
          // The host redraws the cards through onScreen when the deal changed.
          if (this.host.rerollCards()) this.deps.sfx?.play('reroll');
          else this.showCards();
        },
      },
      run.player.weapon,
    );
  }

  onEvents(events: readonly RunEvent[], ctx: FrameContext): void {
    const extra = this.host.settings.get().extraInfo;
    // One number per zombie per frame: a shotgun's pellets that strike it
    // together show as one total, where it was last struck (beta 1.0).
    // A merged number is a critical hit's when any of its pellets was (beta 1.1, A3).
    // Flame and fire are damage too (beta 1.2): a scorch and a burn's ticks
    // add into the same number, a burn tick never a critical one.
    const struck = new Map<number, { x: number; z: number; damage: number; killed: boolean; crit: boolean }>();
    const strike = (id: number, x: number, z: number, damage: number, killed: boolean, crit: boolean): void => {
      const hit = struck.get(id);
      if (hit) {
        hit.x = x;
        hit.z = z;
        hit.damage += damage;
        hit.killed ||= killed;
        hit.crit ||= crit;
      } else struck.set(id, { x, z, damage, killed, crit });
    };
    for (const ev of events) {
      if (ev.type === 'bossSpawned') this.hud.warn(() => this.t.boss.incoming, ctx.run.time);
      else if (ev.type === 'bulletHit' && ev.enemyId !== null && extra) strike(ev.enemyId, ev.x, ev.z, ev.damage, ev.killed, ev.crit);
      else if (ev.type === 'scorched' && extra) strike(ev.enemyId, ev.x, ev.z, ev.damage, ev.killed, ev.crit);
      else if (ev.type === 'burnTick' && extra) strike(ev.enemyId, ev.x, ev.z, ev.damage, ev.killed, false);
      else if (ev.type === 'crateHit' && extra) this.damage.spawn(ev.x, ev.z, ev.damage, ev.broken, ctx.run.time, ev.crit);
      // A dodge (A2) rises over the survivor like a number, with the numbers.
      else if (ev.type === 'playerDodged' && extra) {
        const p = ctx.run.player;
        this.damage.spawnWord(p.x, p.z, this.t.hud.dodged, ctx.run.time);
      }
      // The Revive (A5) is news whatever the setting: a banner, as the Giant's coming is.
      else if (ev.type === 'revived') this.hud.warn(() => this.t.hud.revived, ctx.run.time, 'revive');
      else if (ev.type === 'raceGun') {
        const { weapon, step, of } = ev;
        this.hud.toast(() => this.t.challenges.raceGun(this.t.upgrades[weapon].name, step, of), ctx.run.time);
      } else if (ev.type === 'crateDropped') this.hud.warn(() => this.t.supply.dropped, ctx.run.time, 'supply');
      else if (ev.type === 'lootCollected') {
        const { kind, amount, gun } = ev;
        this.hud.toast(
          () => (kind !== 'gun' ? this.t.supply.got[kind](amount) : gun ? this.t.supply.gotGun(this.t.upgrades[gun].name) : ''),
          ctx.run.time,
        );
      }
    }
    for (const hit of struck.values()) this.damage.spawn(hit.x, hit.z, hit.damage, hit.killed, ctx.run.time, hit.crit);
  }

  /** The models have loaded and pictures can be drawn: every open screen gets the ones it is missing. */
  picturesReady(): void {
    this.menus.picturesReady();
    this.hud.picturesReady();
  }

  frame(ctx: FrameContext): void {
    const extra = this.host.settings.get().extraInfo;
    this.hud.showHealth(extra);
    if (!extra) this.damage.clear();
    if (!this.hud.el.hidden) {
      this.hud.update(
        this.host.run,
        () => this.project(ctx, this.feetX(ctx), 0, this.feetZ(ctx)),
        (x, y, z) => this.project(ctx, x, y, z),
      );
      if (extra) this.damage.update(this.host.run.time, (x, y, z) => this.project(ctx, x, y, z));
    }
    this.notice.update(ctx.dt, ctx.screen === 'playing');
    this.sticks.update();
    this.fps.update(ctx.frameSec, this.deps.debug === true || this.host.settings.get().showFps);
    const loading = this.deps.loading?.() ?? null;
    const t = this.t;
    const line = loading === null ? '' : loading === 'city' ? t.loading : t.loadingCharacters(Math.floor(loading.characters * 100));
    if (line !== this.loadingShown) {
      this.loadingShown = line;
      this.loadingText.textContent = line;
      this.loadingEl.hidden = line === '';
    }
  }

  /**
   * Q takes out the other gun, 1 the pistol and 2 the rifle (ruling U8-2), in
   * play only. A key the level-up cards already took (a 1 that picked a card)
   * is left alone, and so are held-down keys, shortcuts and typing.
   */
  private weaponKey(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (this.host.screen !== 'playing' || isTyping(e.target)) return;
    const p = this.host.run.player;
    const slot = SLOT_KEYS[e.code] ?? (e.code === 'KeyQ' ? (WEAPONS[p.weapon].slot === 'light' ? 'heavy' : 'light') : null);
    const id = slot ? gunInSlot(p.levels, slot) : undefined;
    if (!id || id === p.weapon) return;
    e.preventDefault();
    this.host.switchWeapon(id);
  }

  /** Stops listening to the keyboard and takes the interface out of the page. */
  dispose(): void {
    this.forgetNotice?.();
    this.listening.abort();
    this.levelUp.dispose();
    this.cityMap.dispose();
    this.el.remove();
  }

  /** Unfolds the map in play, folds it when it is open; nothing on any other screen. */
  private toggleMap(): void {
    const { screen } = this.host;
    if (screen !== 'playing' && screen !== 'map') return;
    this.deps.sfx?.play('menu');
    if (screen === 'map') this.host.closeMap();
    else this.host.openMap();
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
      case 'offer':
        this.offer.answer(false);
        break;
      case 'map':
        this.toggleMap();
        break;
      case 'menu':
      case 'result':
        // Backs out of a sub-screen (settings, stats); nothing on the screen itself.
        this.menus.escape();
        break;
      default:
        break;
    }
  }

  /** The survivor's feet, interpolated like the view. */
  private feetX(ctx: FrameContext): number {
    const p = this.host.run.player;
    return p.prevX + (p.x - p.prevX) * ctx.alpha;
  }

  private feetZ(ctx: FrameContext): number {
    const p = this.host.run.player;
    return p.prevZ + (p.z - p.prevZ) * ctx.alpha;
  }

  /** A world point in page pixels. */
  private project(ctx: FrameContext, x: number, y: number, z: number): { x: number; y: number } {
    this.point.set(x, y, z).project(ctx.camera.camera);
    const w = this.el.clientWidth;
    const hgt = this.el.clientHeight;
    return { x: ((this.point.x + 1) / 2) * w, y: ((1 - this.point.y) / 2) * hgt };
  }
}
