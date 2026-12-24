/**
 * Feeds the achievements from the game: tells the tracker when a run starts,
 * plays and is left, and saves before the page goes away. Added to the app
 * before the interface, so a run's end is counted before its result is shown.
 */
import { AchievementStore } from '../achievements/store';
import { RunTracker, type TrackerSave, type VoidReason } from '../achievements/tracker';
import type { AchievementId } from '../achievements/definitions';
import type { WorldStats } from '../achievements/world-stats';
import type { RunEvent } from '../sim/events';
import type { Run } from '../sim/run';
import type { App, AppSystem, FrameContext, Screen } from './app';

/** What the interface shows of the achievements (src/ui/). */
export interface AchievementSource {
  readonly store: Pick<AchievementStore, 'get' | 'reset' | 'subscribe'>;
  /** The world's shares; null where there is no counter. */
  readonly world: Pick<WorldStats, 'active' | 'share' | 'source' | 'subscribe' | 'refresh'> | null;
  /** Earned in the run being played or just over, oldest first. */
  earned(): readonly AchievementId[];
  /** Why that run earns nothing; null when it counts. */
  voided(): VoidReason | null;
  /** Calls `fn` the moment one is earned. */
  onUnlock(fn: (id: AchievementId) => void): () => void;
}

export class AchievementSystem implements AppSystem, AchievementSource {
  private readonly tracker: RunTracker;
  private readonly unlockListeners = new Set<(id: AchievementId) => void>();

  constructor(
    readonly store: AchievementStore,
    private readonly cheatsOn: () => boolean,
    readonly world: WorldStats | null = null,
  ) {
    this.tracker = new RunTracker(store, (id) => {
      for (const fn of this.unlockListeners) fn(id);
    });
  }

  earned(): readonly AchievementId[] {
    return this.tracker.earned;
  }

  voided(): VoidReason | null {
    // Asked from a menu, maybe in the very frame the setting changed: look before answering.
    if (this.tracker.watched) this.update(this.tracker.watched, []);
    return this.tracker.voided;
  }

  onUnlock(fn: (id: AchievementId) => void): () => void {
    this.unlockListeners.add(fn);
    return () => this.unlockListeners.delete(fn);
  }

  /** A run begins once it is played: the one the menu idles over never is. */
  onScreen(screen: Screen, app: Pick<App, 'run'>): void {
    if (screen === 'playing') this.watch(app.run);
    // The interface shows the result next: the run's end is counted by then, whatever the last frame told.
    if (screen === 'result') this.update(app.run, []);
    if (screen === 'menu') this.tracker.end();
  }

  onEvents(events: readonly RunEvent[], ctx: Pick<FrameContext, 'run' | 'screen'>): void {
    // One run may follow another without leaving play.
    if (ctx.screen === 'playing') this.watch(ctx.run);
    this.update(ctx.run, events);
  }

  frame(ctx: Pick<FrameContext, 'run'>): void {
    this.update(ctx.run, []);
  }

  /** Saves what the run has gathered: the page may be about to go away for good. */
  save(): void {
    this.tracker.save();
  }

  /** A saved run goes on: it is watched from where its save left off. */
  resume(run: Run, saved: TrackerSave): void {
    this.tracker.begin(run, this.cheatsOn(), saved);
  }

  /** What the run's save has to keep of the watching. */
  trackerSave(): TrackerSave {
    return this.tracker.toSave();
  }

  private watch(run: Run): void {
    if (this.tracker.watched !== run) this.tracker.begin(run, this.cheatsOn());
  }

  private update(run: Run, events: readonly RunEvent[]): void {
    this.tracker.update(run, events, this.cheatsOn());
  }
}
