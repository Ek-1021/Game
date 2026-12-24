/**
 * Saving, without the player having to think of it: the run in play is written
 * down the moment it stops (a pause, the cards, the page going away), when an
 * achievement is earned and every AUTOSAVE_SEC in between; the statistics go
 * with it, so the two always tell of the same moment. A run that ends takes its
 * save with it. Also the three saves themselves: which one is played, what is
 * in each, and erasing one.
 *
 * Added to the app after the achievements and before the interface, so the
 * menus read what is already written.
 */
import type { RunEvent } from '../sim/events';
import { Run } from '../sim/run';
import type { AimMode } from '../sim/input';
import { RunLog } from '../save/run-log';
import { infoOf, RunStore, RUN_KEY, type RunInfo } from '../save/run-store';
import { readSlot, SlotFile, SLOTS, writeSlot, type SlotId } from '../save/slots';
import { StatsStore, STATS_KEY, type Totals } from '../save/stats';
import type { KeyValueStorage } from '../settings/settings';
import type { AchievementSystem } from './achievement-system';
import type { App, AppSystem, FrameContext, Screen } from './app';

/** Real seconds of play between two saves of the run. */
export const AUTOSAVE_SEC = 30;

/** One of the three saves, as the menus show it. */
export interface SlotInfo {
  slot: SlotId;
  /** Nothing was ever done in it. */
  empty: boolean;
  totals: Totals;
  achievements: number;
  /** The run left unfinished in it. */
  run: RunInfo | null;
}

/** What the interface needs of the saves (src/ui/). */
export interface SaveSource {
  readonly slot: SlotId;
  slots(): SlotInfo[];
  /** Goes on with another save; only from the menu. */
  select(slot: SlotId): void;
  /** Empties a save: achievements, statistics and its unfinished run. */
  erase(slot: SlotId): void;
  /** The run left unfinished in the save being played. */
  unfinished(): RunInfo | null;
  /** Plays it on, from the pause menu; false when it cannot be read any more. */
  resume(): boolean;
  /** The save's statistics up to now, the run in play included. */
  totals(): Totals;
  resetTotals(): void;
}

export interface SaveDeps {
  storage: KeyValueStorage | null;
  achievements: AchievementSystem;
  cheatsOn: () => boolean;
  aimMode: () => AimMode;
}

export class SaveSystem implements AppSystem, SaveSource {
  private current: SlotId;
  private readonly runs: RunStore;
  private readonly stats: StatsStore;
  private readonly log: RunLog;
  private wait = AUTOSAVE_SEC;
  /** The run is to be written down at the end of this frame. */
  private due = false;

  constructor(
    private readonly app: Pick<App, 'run' | 'screen' | 'play'>,
    private readonly deps: SaveDeps,
  ) {
    const { storage, achievements } = deps;
    this.current = readSlot(storage);
    this.runs = new RunStore(new SlotFile(storage, RUN_KEY));
    this.stats = new StatsStore(new SlotFile(storage, STATS_KEY), this.current);
    this.log = new RunLog(this.stats);
    achievements.store.open(this.current);
    achievements.onUnlock(() => (this.due = true));
  }

  get slot(): SlotId {
    return this.current;
  }

  slots(): SlotInfo[] {
    return SLOTS.map((slot) => {
      const totals = this.stats.get(slot);
      const achievements = Object.keys(this.deps.achievements.store.peek(slot).unlocked).length;
      const saved = this.runs.read(slot);
      const run = saved && infoOf(saved.run);
      return { slot, totals, achievements, run, empty: totals.sums.runs === 0 && achievements === 0 && !run };
    });
  }

  select(slot: SlotId): void {
    if (slot === this.current) return;
    this.current = slot;
    writeSlot(this.deps.storage, slot);
    this.stats.open(slot);
    this.deps.achievements.store.open(slot);
  }

  erase(slot: SlotId): void {
    this.runs.erase(slot);
    this.stats.erase(slot);
    this.deps.achievements.store.erase(slot);
  }

  unfinished(): RunInfo | null {
    const saved = this.runs.read(this.current);
    return saved && infoOf(saved.run);
  }

  resume(): boolean {
    const saved = this.runs.read(this.current);
    if (!saved) return false;
    const run = Run.load(saved.run, { aimMode: this.deps.aimMode() });
    // Cheats are out of reach while their setting is off, and it is off at every visit.
    if (!this.deps.cheatsOn()) run.resetCheats();
    this.log.begin(run, saved.log);
    this.deps.achievements.resume(run, saved.tracker);
    this.wait = AUTOSAVE_SEC;
    // Paused, so the player finds their bearings before anything moves.
    this.app.play(run, 'paused');
    return true;
  }

  totals(): Totals {
    this.log.flush();
    return this.stats.get();
  }

  resetTotals(): void {
    this.log.flush();
    this.stats.erase(this.current);
  }

  onScreen(screen: Screen): void {
    if (screen === 'menu') {
      this.save();
      // The menu idles over the run; it must not find its way back into a save switched or emptied there.
      this.log.leave();
      return;
    }
    const { run } = this.app;
    if (run !== this.log.watched) {
      // A new run takes the place of the unfinished one at once.
      this.log.begin(run);
      this.save();
      return;
    }
    if (screen === 'result') this.log.update(run, [], 0, this.deps.cheatsOn());
    // Play stands still on every other screen: the time to write.
    if (screen !== 'playing') this.save();
  }

  onEvents(events: readonly RunEvent[], ctx: Pick<FrameContext, 'run' | 'dt'>): void {
    this.log.update(ctx.run, events, ctx.dt, this.deps.cheatsOn());
  }

  frame(ctx: Pick<FrameContext, 'run' | 'dt' | 'screen'>): void {
    // A frame with events was counted with them: no time has gone by since.
    this.log.update(ctx.run, [], ctx.dt, this.deps.cheatsOn());
    if (ctx.screen !== 'playing') return;
    this.wait -= ctx.dt;
    if (this.wait <= 0 || this.due) this.save();
  }

  /** Writes the run in play down, with the statistics and the achievements up to the same moment. */
  save(): void {
    this.due = false;
    this.wait = AUTOSAVE_SEC;
    const run = this.log.watched;
    const { achievements } = this.deps;
    this.log.flush();
    achievements.save();
    if (run && run === this.app.run) this.runs.write(this.current, run, this.log.save(), achievements.trackerSave());
  }
}
