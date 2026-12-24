/**
 * Watches a run and earns the player's achievements from it. Fed once a frame
 * with the run and the events of that frame (src/app/achievement-system.ts);
 * knows nothing of screens, sounds or pictures.
 *
 * Which runs count (Eren: cheats and changed crate settings turn achievements
 * off). A run earns nothing from the moment
 * - the Cheats setting is on: at its start or switched on from its pause menu,
 *   whether or not a cheat is used. Switched on and off again in the main menu,
 *   before the run, it has touched no run and changes nothing;
 * - a cheat is in force, or god mode is;
 * - its crate settings are not the main game's (a challenge plays with the main
 *   game's crates whatever the player has set, so there it counts);
 * - a ?debug helper has had a hand in it (Run.assisted).
 * It stays that way to the run's end, also when the cause goes away. What the
 * run had earned before that stays (an achievement is never taken back); what
 * it had gathered for the counters and was not saved yet is dropped.
 *
 * Winning a challenge earns the challenge's own achievements, not the ones for
 * winning on a difficulty, by day or by night, or for how a run was won: its
 * rules are its own. Everything else counts in a challenge too.
 */
import {
  DIFFICULTY_IDS,
  REROLL,
  UPGRADE_IDS,
  WEAPON_IDS,
  type LootKind,
} from '../config/balance';
import { customCrates } from '../settings/settings';
import { anyCheat } from '../sim/cheats';
import type { RunEvent } from '../sim/events';
import type { Run } from '../sim/run';
import { gunMaxLevel } from '../sim/stats';
import { ACHIEVEMENTS, GOALS, isAchievementId, type AchievementId, type LifetimeCounter } from './definitions';
import { noGains, type AchievementStore, type Gains } from './store';

/** Why a run earns nothing. */
export type VoidReason = 'cheats' | 'crates' | 'debug';

/** What of a run's watching its save has to bring back (src/save/run-store.ts). */
export interface TrackerSave {
  earned: AchievementId[];
  reason: VoidReason | null;
  killTimes: number[];
  fireKills: number;
  byHand: boolean;
  /** Null when the run has had no blow yet. */
  lastHp: number | null;
  blownUp: boolean;
}

/** The first of each kind, and a win on each difficulty. */
const FIRST_KILL = new Map(ACHIEVEMENTS.flatMap((a) => (a.kind ? [[a.kind, a.id] as const] : [])));
const WIN = new Map(ACHIEVEMENTS.flatMap((a) => (a.difficulty ? [[a.difficulty, a.id] as const] : [])));

export class RunTracker {
  /** The run being watched; null between runs. */
  private run: Run | null = null;
  private earnedNow: AchievementId[] = [];
  private reason: VoidReason | null = null;
  private over = false;
  /** Gathered since the last save. */
  private gains: Gains = noGains();
  private seen = { kills: 0, crates: 0, x: 0, z: 0 };
  /** The times of the latest kills, for the rush. */
  private killTimes: number[] = [];
  private fireKills = 0;
  private byHand = true;
  /** Health left by the last blow, and whether an Exploder's blast took the last of it. */
  private lastHp = Infinity;
  private blownUp = false;
  /** The upgrade levels looked at last: a card replaces the whole table, so the same one brings nothing new. */
  private levels: Run['player']['levels'] | null = null;

  constructor(
    private readonly store: AchievementStore,
    private readonly onUnlock: (id: AchievementId) => void = () => {},
    private readonly now: () => number = Date.now,
  ) {}

  /** The run being watched, or watched last. */
  get watched(): Run | null {
    return this.run;
  }

  /** Earned in this run, oldest first. */
  get earned(): readonly AchievementId[] {
    return this.earnedNow;
  }

  /** Why this run earns nothing; null while it counts. */
  get voided(): VoidReason | null {
    return this.reason;
  }

  /** A run begins, or goes on from its save: what it had done by then is counted already. */
  begin(run: Run, cheatsOn: boolean, saved: TrackerSave | null = null): void {
    this.end();
    this.run = run;
    this.earnedNow = (saved?.earned ?? []).filter(isAchievementId);
    this.reason = saved?.reason ?? null;
    this.over = false;
    const p = run.player;
    this.seen = { kills: run.kills, crates: run.tally.cratesOpened, x: p.x, z: p.z };
    this.killTimes = [...(saved?.killTimes ?? [])];
    this.fireKills = saved?.fireKills ?? 0;
    this.byHand = saved?.byHand ?? true;
    this.lastHp = saved?.lastHp ?? Infinity;
    this.blownUp = saved?.blownUp ?? false;
    this.levels = null;
    if (!this.counts(run, cheatsOn)) return;
    this.earn('reportIn');
    this.finish();
  }

  /** One frame of the run: what happened in it and how the run stands now. */
  update(run: Run, events: readonly RunEvent[], cheatsOn: boolean): void {
    if (run !== this.run || this.over || !this.counts(run, cheatsOn)) return;
    this.count(run);
    this.readEvents(run, events);
    this.readState(run);
    const won = run.state === 'victory';
    if (won) this.readVictory(run);
    if (won || run.state === 'defeat') {
      if (!won) this.readDefeat(run);
      this.over = true;
    }
    this.finish();
    if (this.over) this.save();
  }

  /** What the run's save keeps of it. */
  toSave(): TrackerSave {
    const { earnedNow, reason, killTimes, fireKills, byHand, lastHp, blownUp } = this;
    return { earned: earnedNow, reason, killTimes, fireKills, byHand, lastHp: Number.isFinite(lastHp) ? lastHp : null, blownUp };
  }

  /** The run is left: whatever it gathered is kept. */
  end(): void {
    this.save();
    this.over = true;
  }

  /** Saves what was gathered since the last time. */
  save(): void {
    const { kills, crates, walked, loot, attachments, guns, challenges } = this.gains.lifetime;
    const lists = loot.length + attachments.length + guns.length + challenges.length;
    if (kills + crates + walked + lists === 0 && Object.keys(this.gains.unlocked).length === 0) return;
    const gains = this.gains;
    this.gains = noGains();
    this.store.add(gains);
  }

  /** Whether the run counts; the first reason why not holds to its end. */
  private counts(run: Run, cheatsOn: boolean): boolean {
    if (this.reason) return false;
    if (cheatsOn || run.invulnerable || anyCheat(run.cheats)) this.reason = 'cheats';
    // Before the cheats' own reason: the ?debug I key is god mode too.
    if (run.assisted && !cheatsOn) this.reason = 'debug';
    if (!this.reason && customCrates(run.crateSettings)) this.reason = 'crates';
    if (this.reason) this.gains = noGains();
    return this.reason === null;
  }

  private has(id: AchievementId): boolean {
    return this.store.get().unlocked[id] !== undefined || this.gains.unlocked[id] !== undefined;
  }

  private earn(id: AchievementId): void {
    if (this.has(id)) return;
    this.gains.unlocked[id] = this.now();
    this.earnedNow.push(id);
    this.onUnlock(id);
  }

  /** Adds what the run did since the last frame to the counters. */
  private count(run: Run): void {
    const { seen } = this;
    const l = this.gains.lifetime;
    const p = run.player;
    l.kills += run.kills - seen.kills;
    l.crates += run.tally.cratesOpened - seen.crates;
    l.walked += Math.hypot(p.x - seen.x, p.z - seen.z);
    this.seen = { kills: run.kills, crates: run.tally.cratesOpened, x: p.x, z: p.z };
  }

  private readEvents(run: Run, events: readonly RunEvent[]): void {
    /** Whether each blow of this frame killed: a burst's blows come right before it. */
    const blows: boolean[] = [];
    for (const e of events) {
      switch (e.type) {
        case 'enemyDied': {
          this.earn('firstKill');
          const first = FIRST_KILL.get(e.kind);
          if (first) this.earn(first);
          this.killTimes.push(run.time);
          break;
        }
        case 'bulletHit':
          if (e.enemyId !== null) blows.push(e.killed);
          break;
        case 'blast':
          if (e.source === 'rocket' && e.hits > 0 && blows.slice(-e.hits).filter(Boolean).length >= GOALS.rocketKills) this.earn('rocket');
          break;
        case 'scorched':
        case 'burnTick':
          if (e.killed && ++this.fireKills >= GOALS.fireKills) this.earn('fire');
          break;
        case 'playerHurt':
          this.lastHp = e.hp;
          this.blownUp = false;
          break;
        case 'revived':
          // Told of between the blow and the blast that dealt it.
          this.lastHp = e.hp;
          break;
        case 'explosion':
          // An Exploder's blow is told of right before its blast.
          if (e.hitPlayer) this.blownUp = this.lastHp <= 0;
          break;
        case 'attachmentGained':
          this.gains.lifetime.attachments = [...this.gains.lifetime.attachments, e.id];
          break;
        case 'lootCollected':
          this.readLoot(run, e.kind, e.amount);
          break;
        default:
          break;
      }
    }
    const { kills, sec } = GOALS.rush;
    while (this.killTimes.length > 0 && run.time - this.killTimes[0]! > sec) this.killTimes.shift();
    if (this.killTimes.length >= kills) this.earn('rush');
  }

  private readLoot(run: Run, kind: LootKind, amount: number): void {
    const l = this.gains.lifetime;
    if (!l.loot.includes(kind)) l.loot = [...l.loot, kind];
    if (kind === 'gun') this.earn('crateGun');
    if (kind === 'freeze' && run.aliveCount() >= GOALS.frozen) this.earn('freeze');
    if (kind === 'magnet' && amount >= GOALS.pulled) this.earn('magnet');
  }

  private readState(run: Run): void {
    const p = run.player;
    if (run.time >= GOALS.halfTimeSec) this.earn('halfTime');
    if (run.time >= GOALS.extraTimeSec) this.earn('extraTime');
    if (p.xp.level >= GOALS.levels[0]) this.earn('level10');
    if (p.xp.level >= GOALS.levels[1]) this.earn('level20');
    if (run.tally.cratesOpened > 0) this.earn('crate');
    if (run.tally.dodges >= GOALS.dodges) this.earn('dodge');
    if (run.bestRound >= GOALS.roundKills) this.earn('round');
    if (run.time - run.lastStepAt >= GOALS.statueSec) this.earn('statue');
    if (run.loot.some((x) => x.kind === 'gun' && x.declined)) this.earn('declineGun');
    if (run.aimMode !== 'manual') this.byHand = false;
    if (p.levels !== this.levels) this.readBuild(run);
  }

  /** The guns and upgrades held now; looked at only when a card, a crate or a race changed them. */
  private readBuild(run: Run): void {
    const levels = run.player.levels;
    this.levels = levels;
    if (UPGRADE_IDS.filter((id) => levels[id] > 0).length >= GOALS.kinds) this.earn('tenKinds');
    const guns = WEAPON_IDS.filter((g) => levels[g] > 0);
    if (guns.some((g) => levels[g] >= gunMaxLevel(g))) this.earn('maxGun');
    const l = this.gains.lifetime;
    l.guns = WEAPON_IDS.filter((g) => l.guns.includes(g) || guns.includes(g));
  }

  private readVictory(run: Run): void {
    if (run.challenge) {
      this.earn(run.challenge);
      this.gains.lifetime.challenges = [run.challenge];
      return;
    }
    // A win counts for its difficulty and every easier one.
    for (const d of DIFFICULTY_IDS.slice(0, DIFFICULTY_IDS.indexOf(run.difficulty) + 1)) this.earn(WIN.get(d)!);
    this.earn(run.timeOfDay === 'night' ? 'winNight' : 'winDay');
    if (run.tally.damageTaken <= GOALS.untouchedHp) this.earn('untouched');
    if (run.rerollsLeft >= REROLL.perRun && !run.player.attachments.revive) this.earn('noHelp');
    if (this.byHand) this.earn('manual');
  }

  private readDefeat(run: Run): void {
    if (this.blownUp) this.earn('groupHug');
    const giant = run.boss;
    if (giant?.alive && giant.hp <= giant.maxHp * GOALS.soCloseShare) this.earn('soClose');
  }

  /** The counted ones, over the saved record and what this run adds to it; then the one for all the others. */
  private finish(): void {
    for (const { id, counts } of ACHIEVEMENTS) {
      if (counts && !this.has(id) && this.total(counts.counter) >= counts.goal) this.earn(id);
    }
    // An achievement is saved the moment it is earned.
    if (Object.keys(this.gains.unlocked).length > 0) this.save();
  }

  private total(counter: LifetimeCounter | 'achievements'): number {
    const saved = this.store.get();
    if (counter === 'achievements') return ACHIEVEMENTS.filter((a) => a.id !== 'all' && this.has(a.id)).length;
    const a = saved.lifetime[counter];
    const b = this.gains.lifetime[counter];
    if (typeof a === 'number' || typeof b === 'number') return Number(a) + Number(b);
    let n = a.length;
    for (const x of new Set<string>(b)) if (!(a as readonly string[]).includes(x)) n++;
    return n;
  }
}
