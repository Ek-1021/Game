/**
 * The numbers behind "x% of players": who has been counted, what each of them
 * has earned and the totals. A player is a random number made on their own
 * device; nothing else about them is known here.
 *
 * Each message reads and writes at most two rows, whatever it holds (a player's
 * and the totals'), and asking for the totals none at all, so the free plan's
 * daily rows outlast its daily requests.
 */

/** The storage a counter works on: a Durable Object's, or a plain SQLite database in the tests. */
export interface Storage {
  /** Runs one statement and returns its rows. */
  exec(query: string, ...values: (string | number)[]): Record<string, unknown>[];
  /** Runs `fn` as a whole or, when it throws, not at all. */
  atomically<T>(fn: () => T): T;
}

export interface Numbers {
  /** Players counted. */
  players: number;
  /** How many of them have each achievement; every one the counter knows has an entry. */
  counts: Record<string, number>;
}

/**
 * New players taken in a day (UTC). Far above what the game sees, and the most
 * that someone making players up can add in a day. Those turned away are not
 * lost: their game tries again later.
 */
export const NEW_PLAYERS_A_DAY = 2_000;

const DAY_MS = 86_400_000;

interface Totals extends Numbers {
  /** The day new players are being counted on, and how many came on it. */
  day: number;
  fresh: number;
}

export class Counter {
  private totals: Totals;

  constructor(
    private readonly storage: Storage,
    private readonly known: readonly string[],
  ) {
    // `day`: the day the player was first counted, so that a day of made-up players can be found again.
    storage.exec('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, day INTEGER NOT NULL, earned TEXT NOT NULL) WITHOUT ROWID');
    storage.exec('CREATE TABLE IF NOT EXISTS totals (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
    const row = storage.exec('SELECT data FROM totals WHERE id = 1')[0];
    this.totals = row ? (JSON.parse(String(row.data)) as Totals) : { players: 0, counts: {}, day: 0, fresh: 0 };
  }

  numbers(): Numbers {
    const { players, counts } = this.totals;
    return { players, counts: Object.fromEntries(this.known.map((id) => [id, counts[id] ?? 0])) };
  }

  /**
   * Counts the player, once, and what they earned, each once. Ids this counter
   * does not know are left out; the answer's `counts` tell the game which ones
   * it does know. Null when the day's new players are used up.
   */
  sync(player: string, ids: readonly string[], now: number): Numbers | null {
    const row = this.storage.exec('SELECT earned FROM players WHERE id = ?', player)[0];
    const had = row ? String(row.earned).split(' ').filter(Boolean) : [];
    const news = this.known.filter((id) => ids.includes(id) && !had.includes(id));
    if (row && news.length === 0) return this.numbers();

    const day = Math.floor(now / DAY_MS);
    const next: Totals = { ...this.totals, counts: { ...this.totals.counts } };
    if (!row) {
      if (next.day !== day) Object.assign(next, { day, fresh: 0 });
      if (next.fresh >= NEW_PLAYERS_A_DAY) return null;
      next.fresh++;
      next.players++;
    }
    for (const id of news) next.counts[id] = (next.counts[id] ?? 0) + 1;
    this.storage.atomically(() => {
      const earned = [...had, ...news].join(' ');
      if (row) this.storage.exec('UPDATE players SET earned = ? WHERE id = ?', earned, player);
      else this.storage.exec('INSERT INTO players (id, day, earned) VALUES (?, ?, ?)', player, day, earned);
      this.storage.exec('INSERT OR REPLACE INTO totals (id, data) VALUES (1, ?)', JSON.stringify(next));
    });
    this.totals = next;
    return this.numbers();
  }
}
