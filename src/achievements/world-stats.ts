/**
 * What share of the players has each achievement: the game's side of the small
 * counter in server/achievements/. The game works the same without it: every
 * failure is silent, nothing waits for an answer, and a share that is not known
 * is simply not shown (never a made-up number).
 *
 * The counter knows a player only by a random number made here on the first
 * contact. It lives under its own key, which resetting the achievements leaves
 * alone: whoever earns one again after a reset is not counted twice, and what
 * was earned once stays counted.
 */
import type { KeyValueStorage } from '../settings/settings';
import { ACHIEVEMENT_IDS, isAchievementId, type AchievementId } from './definitions';
import type { AchievementStore } from './store';

/**
 * Where the counter answers, without a slash at the end; with null nothing is
 * ever asked of anyone. This is the only place that names it
 * (server/achievements/README.md).
 */
export const COUNTER_URL: string | null = 'https://son-nobet-achievements.son-nobet.workers.dev';

/** The one host whose players are counted: not a copy, a preview or a developer's machine. */
export const LIVE_HOST = 'ek-1021.github.io';

/**
 * Shares are shown from this many players on. Under it one person moves every
 * number by more than ten points and "everybody" can mean the reader alone, so
 * the figure would say nothing true about players in general.
 */
export const MIN_PLAYERS = 10;

export const PLAYER_KEY = 'son-nobet.player.v1';

/** Known numbers older than this are asked for again. */
export const FRESH_MS = 60 * 60_000;
/** Waits after a failed try, one after another; the last one repeats. */
export const RETRY_MS: readonly number[] = [60_000, 5 * 60_000, 30 * 60_000, 6 * 60 * 60_000];
/** Achievements earned together go in one message. */
export const GATHER_MS = 4_000;
const TIMEOUT_MS = 10_000;

export interface WorldNumbers {
  players: number;
  counts: Readonly<Partial<Record<AchievementId, number>>>;
  /** When they were received (ms since 1970). */
  at: number;
}

interface Saved {
  player: string | null;
  /** The counter has confirmed this player. */
  registered: boolean;
  /** Ever earned here, resets or not; and those of them the counter has confirmed. */
  earned: readonly AchievementId[];
  sent: readonly AchievementId[];
  world: WorldNumbers | null;
}

const count = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);

/** Accepts anything; null when it is not the counter's answer. */
export function readNumbers(raw: unknown, at: number): WorldNumbers | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const players = count(r.players);
  if (players === null || !r.counts || typeof r.counts !== 'object') return null;
  const counts: Partial<Record<AchievementId, number>> = {};
  for (const id of ACHIEVEMENT_IDS) {
    const n = count((r.counts as Record<string, unknown>)[id]);
    if (n !== null) counts[id] = Math.min(n, players);
  }
  return { players, counts, at };
}

function sanitize(raw: unknown): Saved {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ids = (v: unknown): AchievementId[] => (Array.isArray(v) ? [...new Set(v.filter(isAchievementId))] : []);
  const w = (r.world && typeof r.world === 'object' ? r.world : {}) as Record<string, unknown>;
  const player = typeof r.player === 'string' && /^[0-9a-f]{32}$/.test(r.player) ? r.player : null;
  return {
    player,
    registered: player !== null && r.registered === true,
    earned: ids(r.earned),
    sent: player !== null ? ids(r.sent) : [],
    world: typeof w.at === 'number' && Number.isFinite(w.at) && w.at > 0 ? readNumbers(w, w.at) : null,
  };
}

/** 128 random bits. */
function newPlayer(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface WorldDeps {
  /** The counter's address, or null for none (see counterFor). */
  url: string | null;
  storage: KeyValueStorage | null;
  fetch(url: string, init: RequestInit): Promise<Pick<Response, 'ok' | 'status' | 'json'>>;
  online(): boolean;
  now(): number;
}

/** The counter for this page: only the published game played by a person has one. */
export function counterFor(host: string, nav: { webdriver?: boolean }, url: string | null = COUNTER_URL): string | null {
  return host === LIVE_HOST && nav.webdriver !== true ? url : null;
}

export class WorldStats {
  private saved: Saved;
  /** False when nothing can be kept: a player who is new at every visit must not be counted at every visit. */
  private keeps = true;
  private failures = 0;
  private notBefore = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  /** Sent on this visit and not known to the counter. */
  private readonly refused = new Set<AchievementId>();
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribe: () => void;

  constructor(
    private readonly store: AchievementStore,
    private readonly deps: WorldDeps,
  ) {
    this.saved = sanitize(this.read());
    this.note();
    this.unsubscribe = store.subscribe(() => {
      if (this.note()) this.wake(GATHER_MS);
    });
  }

  /** Whether there is a counter to ask at all. */
  get active(): boolean {
    return this.deps.url !== null;
  }

  /** The share of players who have it, 0..1; null while it is not known or too few are counted. */
  share(id: AchievementId): number | null {
    const n = this.saved.world?.counts[id];
    return this.source === null || n === undefined ? null : n / this.source.players;
  }

  /** How many players the shares stand for, and when they were received; null when there are none to show. */
  get source(): { players: number; at: number } | null {
    const w = this.saved.world;
    return this.deps.url === null || !w || w.players < MIN_PLAYERS ? null : { players: w.players, at: w.at };
  }

  /** Called when newer numbers came. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Counts this player, sends what is new and asks for newer numbers, whichever is due. Returns at once. */
  refresh(): void {
    this.wake(0);
  }

  /** The connection is back: the waits after failures no longer matter. */
  reconnected(): void {
    this.failures = 0;
    this.notBefore = 0;
    this.wake(0);
  }

  dispose(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.unsubscribe();
    this.listeners.clear();
  }

  /** Adds what the player has earned to the record that outlives a reset; true if any of it was new. */
  private note(): boolean {
    const mine = Object.keys(this.store.get().unlocked).filter(isAchievementId);
    const fresh = mine.filter((id) => !this.saved.earned.includes(id));
    if (fresh.length === 0) return false;
    this.save({ earned: [...this.saved.earned, ...fresh] });
    return true;
  }

  /** Earned, and not known to the counter yet. */
  private unsent(): AchievementId[] {
    return this.saved.earned.filter((id) => !this.saved.sent.includes(id) && !this.refused.has(id));
  }

  private wake(ms: number): void {
    if (this.deps.url === null) return;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.talk();
    }, Math.max(ms, this.notBefore - this.deps.now()));
  }

  private async talk(): Promise<void> {
    const { url, now } = this.deps;
    if (url === null || this.busy || !this.deps.online()) return;
    const ids = this.unsent();
    const { world, registered } = this.saved;
    const news = this.keeps && (!registered || ids.length > 0);
    if (!news && world && now() - world.at < FRESH_MS) return;
    this.busy = true;
    try {
      // The number is kept before it is sent: a lost answer never makes one player two.
      const player = news ? this.identify() : null;
      const answer = readNumbers(await (player ? this.sync(url, player, ids) : this.ask(`${url}/v1/stats`, {})), now());
      if (!answer) throw new Error('not the counter');
      if (player) {
        // A counter older than the game does not know the newest achievements: those are offered again on a later visit.
        const taken = ids.filter((id) => answer.counts[id] !== undefined);
        for (const id of ids) if (!taken.includes(id)) this.refused.add(id);
        this.save({ registered: true, sent: [...new Set([...this.saved.sent, ...taken])] });
      }
      this.save({ world: answer });
      this.failures = 0;
      this.notBefore = 0;
      for (const fn of [...this.listeners]) fn();
      // Earned while the message was on its way.
      if (this.keeps && this.unsent().length > 0) this.wake(GATHER_MS);
    } catch {
      this.notBefore = now() + RETRY_MS[Math.min(this.failures++, RETRY_MS.length - 1)]!;
      this.wake(0);
    } finally {
      this.busy = false;
    }
  }

  /** This player's number, made and kept on the first contact; null when it cannot be kept. */
  private identify(): string | null {
    // Another tab may have made it meanwhile.
    const player = this.saved.player ?? sanitize(this.read()).player ?? newPlayer();
    this.save({ player });
    return this.keeps ? player : null;
  }

  private sync(url: string, player: string, ids: readonly AchievementId[]): Promise<unknown> {
    const body = JSON.stringify({ player, ids });
    return this.ask(`${url}/v1/sync`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  }

  private async ask(url: string, init: RequestInit): Promise<unknown> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
    try {
      const res = await this.deps.fetch(url, { ...init, signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!res.ok) throw new Error(`status ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  private read(): unknown {
    try {
      const text = this.deps.storage?.getItem(PLAYER_KEY);
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  }

  private save(patch: Partial<Saved>): void {
    this.saved = { ...this.saved, ...patch };
    try {
      if (!this.deps.storage) this.keeps = false;
      else this.deps.storage.setItem(PLAYER_KEY, JSON.stringify(this.saved));
    } catch {
      this.keeps = false;
    }
  }
}
