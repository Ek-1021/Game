import { RUN, type ChallengeId, type WeaponId } from '../config/balance';
import { InputManager } from '../input/input-manager';
import { CameraRig } from '../render/camera-rig';
import {
  browserHints,
  initialQuality,
  QUALITY,
  QualityGovernor,
  type QualityLevel,
  type QualityProfile,
} from '../render/quality';
import { GameRenderer } from '../render/renderer';
import { SceneSetup } from '../render/scene-setup';
import { dawnOf, dayStrength, nightStrength } from '../render/night-view';
import { browserStorage, SettingsStore } from '../settings/settings';
import type { RunEvent } from '../sim/events';
import { Run } from '../sim/run';
import { FixedStepLoop } from './loop';
import { gateCheats } from './cheat-gate';

/** 'offer': a crate's gun asks for a yes or a no (Run.offer). 'map': the city's map lies over the game, which stands still. */
export type Screen = 'menu' | 'playing' | 'paused' | 'levelup' | 'offer' | 'map' | 'result';

/** Everything a view needs to draw one frame. */
export interface FrameContext {
  run: Run;
  /** Blend between the previous and current simulation step (0..1). */
  alpha: number;
  /** Real seconds since the last frame (clamped to 0.1 s for animation). */
  dt: number;
  /** Real seconds since the last frame, unclamped (frame rate readout). */
  frameSec: number;
  /** Real seconds since the app started. */
  time: number;
  screen: Screen;
  camera: CameraRig;
  setup: SceneSetup;
  renderer: GameRenderer;
  quality: QualityProfile;
}

/** A part of the game that reacts to runs, events and frames (views, audio, HUD). */
export interface AppSystem {
  onRunStart?(run: Run, app: App): void;
  onEvents?(events: readonly RunEvent[], ctx: FrameContext): void;
  frame?(ctx: FrameContext): void;
  onScreen?(screen: Screen, app: App): void;
  onQuality?(profile: QualityProfile): void;
  onResize?(ctx: FrameContext): void;
  /** True while play has to wait for it (the characters are still loading). */
  holds?(): boolean;
  /** True while it hides the city behind something opaque. */
  covers?(): boolean;
}

const MENU_DRIFT_RADIUS = 3.5;
/** Seconds between two pictures of a city nobody sees. */
const COVERED_DRAW_SEC = 1;

/**
 * Owns the main loop and the screen state machine:
 * menu → playing ⇄ paused, playing ⇄ levelup, playing ⇄ offer,
 * playing ⇄ map, playing → result → menu/playing.
 * The simulation steps at a fixed 60 Hz; views interpolate between steps.
 */
export class App {
  readonly settings: SettingsStore;
  readonly renderer: GameRenderer;
  readonly setup: SceneSetup;
  readonly cameraRig: CameraRig;
  readonly input: InputManager;
  readonly loop = new FixedStepLoop(RUN.fixedDt);
  run: Run;
  screen: Screen = 'menu';
  quality: QualityProfile;

  private readonly systems: AppSystem[] = [];
  private readonly screenListeners = new Set<(s: Screen) => void>();
  private last = 0;
  private clock = 0;
  /** Seconds since the city was last drawn behind a menu that hides it. */
  private unseen = 0;
  /** The camera zoom in force. */
  private zoom = 1;
  private raf = 0;
  private seedCounter: number;
  private ctx: FrameContext;
  /** Automatic quality while the setting is 'auto'; null for an explicit choice. */
  private governor: QualityGovernor | null;

  constructor(
    readonly root: HTMLElement,
    opts: { seed?: number } = {},
  ) {
    this.settings = new SettingsStore(browserStorage());
    this.quality = QUALITY[initialQuality(this.settings.get().quality, browserHints())];
    this.renderer = new GameRenderer(root, this.quality);
    this.governor = this.settings.get().quality === 'auto' ? new QualityGovernor(this.quality.level) : null;
    this.setup = new SceneSetup(this.quality);
    this.cameraRig = new CameraRig();
    this.seedCounter = opts.seed ?? (Date.now() >>> 0);
    this.run = new Run({ seed: this.seedCounter, aimMode: this.settings.get().aimMode });
    this.input = new InputManager(root, {
      aimMode: () => this.settings.get().aimMode,
      yaw: () => this.cameraRig.yaw,
      groundAt: (cx, cy) => this.aimPointAtClient(cx, cy),
      playerPos: () => this.run.player,
    });
    this.ctx = this.makeContext(0);

    this.settings.subscribe((s) => {
      if (s.zoom !== this.zoom) this.resize();
      this.run.setAimMode(s.aimMode);
      this.input.reset();
      const level: QualityLevel = s.quality === 'auto' ? this.quality.level : s.quality;
      if (level !== this.quality.level) this.setQuality(QUALITY[level]);
      // Automatic quality only under 'auto'; an explicit choice gets full resolution.
      if (s.quality !== 'auto') {
        this.governor = null;
        this.renderer.setResolutionScale(1);
      } else if (!this.governor) {
        this.governor = new QualityGovernor(this.quality.level);
      }
    });

    gateCheats(this.settings, () => this.run);

    const onResize = () => this.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.autoPause();
    });
    window.addEventListener('pagehide', () => this.autoPause());
    this.renderer.onContextChange = (lost) => {
      if (lost) this.autoPause();
    };
    this.resize();
    this.cameraRig.snap(this.run.player.x, this.run.player.z);
  }

  addSystem(system: AppSystem): void {
    this.systems.push(system);
    system.onRunStart?.(this.run, this);
    system.onQuality?.(this.quality);
    system.onResize?.(this.ctx);
  }

  onScreenChange(fn: (s: Screen) => void): () => void {
    this.screenListeners.add(fn);
    return () => this.screenListeners.delete(fn);
  }

  start(): void {
    this.last = performance.now();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
  }

  /** Starts a fresh run, a challenge's or the main game's with the map's options, and switches to play. */
  newRun(seed?: number, challenge: ChallengeId | null = null): void {
    this.seedCounter = seed ?? (this.seedCounter * 1664525 + 1013904223) >>> 0;
    // The map's options picked before the run (Y6) hold for all of it.
    const s = this.settings.get();
    this.play(
      new Run({
        seed: this.seedCounter,
        aimMode: s.aimMode,
        character: s.character,
        difficulty: s.difficulty,
        timeOfDay: s.timeOfDay,
        crateSettings: s.crates,
        challenge,
      }),
      'playing',
    );
  }

  /** Puts a run on the screen: a new one to be played, a saved one paused where it was left. */
  play(run: Run, screen: 'playing' | 'paused'): void {
    this.run = run;
    this.run.setView(this.cameraRig.playView);
    this.loop.reset();
    this.input.reset();
    this.setup.setDawn(0);
    this.cameraRig.snap(this.run.player.x, this.run.player.z);
    for (const s of this.systems) s.onRunStart?.(this.run, this);
    this.setScreen(screen);
  }

  /** The same run again from the start, on a new city: a challenge stays that challenge. */
  retry(): void {
    this.newRun(undefined, this.run.challenge);
  }

  pause(): void {
    if (this.screen === 'playing') this.setScreen('paused');
  }

  resume(): void {
    if (this.screen !== 'paused') return;
    this.loop.reset();
    this.input.reset();
    const { state } = this.run;
    this.setScreen(state === 'levelup' || state === 'offer' ? state : 'playing');
  }

  /** Unfolds the city's map in play; play stands still until it is folded again. */
  openMap(): void {
    if (this.screen !== 'playing') return;
    this.input.reset();
    this.setScreen('map');
  }

  closeMap(): void {
    if (this.screen !== 'map') return;
    this.loop.reset();
    this.input.reset();
    this.setScreen('playing');
  }

  toMenu(): void {
    this.input.reset();
    this.setScreen('menu');
  }

  /** Takes out another gun in play (U8); false when nothing changed. */
  switchWeapon(id: WeaponId): boolean {
    if (this.screen !== 'playing') return false;
    return this.run.switchWeapon(id);
  }

  /** Deals the level-up cards again (X2); listeners rebuild the cards. False when nothing changed. */
  rerollCards(): boolean {
    if (this.screen !== 'levelup' || !this.run.reroll()) return false;
    for (const fn of this.screenListeners) fn(this.screen);
    for (const s of this.systems) s.onScreen?.(this.screen, this);
    return true;
  }

  /** Answers a crate's gun; back to play, or to the cards of a level gained in the same step. */
  answerOffer(take: boolean): void {
    if (this.screen !== 'offer') return;
    this.run.answerOffer(take);
    this.loop.reset();
    this.input.reset();
    this.setScreen(this.run.state === 'levelup' ? 'levelup' : 'playing');
  }

  /** Picks a level-up card; returns to play when no rounds are left. */
  chooseCard(i: number): void {
    if (this.screen !== 'levelup') return;
    this.run.choose(i);
    if (this.run.state === 'playing') {
      this.loop.reset();
      this.input.reset();
      this.setScreen('playing');
    } else {
      // Another round: tell listeners so the cards are rebuilt.
      for (const fn of this.screenListeners) fn(this.screen);
      for (const s of this.systems) s.onScreen?.(this.screen, this);
    }
  }

  setQuality(profile: QualityProfile): void {
    this.quality = profile;
    this.renderer.setQuality(profile);
    this.setup.applyQuality(profile);
    for (const s of this.systems) s.onQuality?.(profile);
  }

  setScreen(screen: Screen): void {
    if (this.screen === screen) return;
    this.screen = screen;
    for (const fn of this.screenListeners) fn(screen);
    for (const s of this.systems) s.onScreen?.(screen, this);
  }

  /** One rendered frame: step the simulation, hand events to systems, draw. */
  frame(now: number): void {
    const rawDt = Math.max(0, (now - this.last) / 1000);
    const dt = Math.min(0.1, rawDt);
    this.last = now;
    this.adaptQuality(rawDt);
    this.clock += dt;
    const run = this.run;

    if (this.screen === 'playing' && !this.systems.some((s) => s.holds?.())) {
      // The game speed cheat (Y4) runs more fixed steps per frame, never longer ones.
      const steps = this.loop.advance(dt, run.cheats.gameSpeed);
      const input = this.input.read();
      for (let i = 0; i < steps && run.state === 'playing'; i++) run.step(RUN.fixedDt, input);
    } else if (this.screen === 'result') {
      // Let corpses and orbs settle behind the result panel.
      run.step(dt, this.input.read());
    }

    const ctx = this.makeContext(dt, rawDt);
    const events = run.drainEvents();
    if (events.length > 0) for (const s of this.systems) s.onEvents?.(events, ctx);

    if (this.screen === 'playing') {
      if (run.state === 'levelup' || run.state === 'offer') this.setScreen(run.state);
      else if (run.state === 'victory' || run.state === 'defeat') this.setScreen('result');
    }
    this.setup.setDawn(dawnOf(run));
    this.setup.setNight(nightStrength(run, this.screen));
    this.setup.setDay(dayStrength(run, this.screen));

    // Camera: follow the interpolated survivor; drift gently on the menu.
    const p = run.player;
    const a = ctx.alpha;
    let fx = p.prevX + (p.x - p.prevX) * a;
    let fz = p.prevZ + (p.z - p.prevZ) * a;
    if (this.screen === 'menu') {
      fx += Math.sin(this.clock * 0.11) * MENU_DRIFT_RADIUS;
      fz += Math.cos(this.clock * 0.08) * MENU_DRIFT_RADIUS * 0.6;
    }
    this.cameraRig.update(fx, fz, dt);
    this.setup.follow(fx, fz);

    for (const s of this.systems) s.frame?.(ctx);
    // A menu that fills the screen hides the city: drawn now and then only, which keeps it ready and the phone cool.
    this.unseen = this.systems.some((s) => s.covers?.()) ? this.unseen + dt : COVERED_DRAW_SEC;
    if (this.unseen < COVERED_DRAW_SEC) return;
    this.unseen = 0;
    this.renderer.render(this.setup.scene, this.cameraRig.camera);
  }

  /** Automatic quality: lower the resolution, then the level, while frames stay slow. */
  private adaptQuality(rawDt: number): void {
    const act = this.governor?.sample(rawDt);
    if (!act) return;
    if (act.kind === 'scale') this.renderer.setResolutionScale(act.scale);
    else this.setQuality(QUALITY[act.level]);
  }

  private makeContext(dt: number, frameSec = dt): FrameContext {
    const ctx: FrameContext = {
      run: this.run,
      alpha: this.screen === 'playing' ? this.loop.alpha : 1,
      dt,
      frameSec,
      time: this.clock,
      screen: this.screen,
      camera: this.cameraRig,
      setup: this.setup,
      renderer: this.renderer,
      quality: this.quality,
    };
    this.ctx = ctx;
    return ctx;
  }

  private resize(): void {
    const aspect = this.renderer.resize();
    this.zoom = this.settings.get().zoom;
    this.cameraRig.resize(aspect, this.zoom);
    this.setup.frame(this.cameraRig.view, this.cameraRig.distance);
    this.run.setView(this.cameraRig.playView);
    this.input.resize();
    const ctx = this.makeContext(0);
    for (const s of this.systems) s.onResize?.(ctx);
  }

  private autoPause(): void {
    this.input.reset();
    if (this.screen === 'playing' || this.screen === 'levelup' || this.screen === 'offer' || this.screen === 'map') this.setScreen('paused');
  }

  private aimPointAtClient(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    return this.cameraRig.aimPointAtNdc(nx, ny);
  }
}
