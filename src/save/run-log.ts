/**
 * Writes a run into the statistics while it is played. Fed once a frame, it
 * gathers what is new since the last frame and hands it over whenever the run
 * itself is saved, so a run played on later, or left for good, is counted once.
 *
 * A run with cheats adds its playtime and nothing else from the moment they are
 * on, by the same rule that voids its achievements (src/achievements/tracker.ts);
 * changed crate settings are an ordinary run here.
 */
import { anyCheat } from '../sim/cheats';
import type { RunEvent } from '../sim/events';
import type { Run } from '../sim/run';
import { noTotals, type StatsStore, type Sum, type Totals } from './stats';

/** What of a run's log its save has to bring back. */
export interface RunLogSave {
  cheated: boolean;
}

/** The run's own running totals and the statistic each adds to. */
const COUNTERS: readonly (readonly [Sum, (run: Run) => number])[] = [
  ['damageDealt', (r) => r.tally.damageDealt],
  ['damageTaken', (r) => r.tally.damageTaken],
  ['xp', (r) => r.tally.xpCollected],
  ['shots', (r) => r.tally.shotsFired],
  ['hits', (r) => r.tally.hits],
  ['crits', (r) => r.tally.crits],
  ['dodges', (r) => r.tally.dodges],
  ['crates', (r) => r.tally.cratesOpened],
];

export class RunLog {
  private run: Run | null = null;
  private gains: Totals = noTotals();
  private counted: number[] = [];
  private at = { time: 0, x: 0, z: 0 };
  private cheated = false;
  private ended = false;

  constructor(private readonly store: Pick<StatsStore, 'add'>) {}

  get watched(): Run | null {
    return this.run;
  }

  /** A run begins, or goes on from its save: what it had done by then is counted already. */
  begin(run: Run, saved: RunLogSave | null = null): void {
    this.flush();
    this.run = run;
    this.ended = false;
    this.cheated = saved?.cheated ?? false;
    this.counted = COUNTERS.map(([, of]) => (saved ? of(run) : 0));
    this.at = { time: run.time, x: run.player.x, z: run.player.z };
    if (!saved) this.gains.sums.runs++;
  }

  /** One frame of `sec` real seconds: what happened in it and how the run stands now. */
  update(run: Run, events: readonly RunEvent[], sec: number, cheatsOn: boolean): void {
    if (run !== this.run || this.ended) return;
    const g = this.gains;
    const p = run.player;
    const played = run.time > this.at.time;
    if (played) g.sums.playSec += sec;
    this.cheated ||= cheatsOn || run.invulnerable || run.assisted || anyCheat(run.cheats);
    if (!this.cheated) {
      if (played) g.gunSec[p.weapon] += sec;
      g.sums.walked += Math.hypot(p.x - this.at.x, p.z - this.at.z);
      COUNTERS.forEach(([sum, of], i) => (g.sums[sum] += of(run) - this.counted[i]!));
      for (const e of events) if (e.type === 'enemyDied') g.kills[e.kind]++;
      g.best = {
        time: Math.max(g.best.time, run.time),
        kills: Math.max(g.best.kills, run.kills),
        level: Math.max(g.best.level, p.xp.level),
      };
    }
    this.counted = COUNTERS.map(([, of]) => of(run));
    this.at = { time: run.time, x: p.x, z: p.z };
    if (run.state === 'victory' || run.state === 'defeat') {
      this.ended = true;
      if (!this.cheated) g.sums[run.state === 'victory' ? 'wins' : 'deaths']++;
    }
  }

  /** The run is left: nothing it does from now on is watched. */
  leave(): void {
    this.flush();
    this.run = null;
  }

  save(): RunLogSave {
    return { cheated: this.cheated };
  }

  /** Hands over what was gathered since the last time. */
  flush(): void {
    const { gains } = this;
    if (gains.sums.runs + gains.sums.playSec + gains.sums.wins + gains.sums.deaths === 0) return;
    this.gains = noTotals();
    this.store.add(gains);
  }
}
