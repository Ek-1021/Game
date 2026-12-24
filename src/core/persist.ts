/**
 * Trying again for as long as it takes: for files the game fetches while the
 * connection may come and go (the recordings, the characters).
 */

/** Seconds before each new try for a file that did not come; after the last one only a reconnection helps. */
export const RETRY_SEC: readonly number[] = [2, 6, 20, 60, 180];

/** Notices when the connection comes back, for tries that wait for it. */
export class Reconnections {
  count = 0;
  private readonly waiting = new Set<() => void>();
  private readonly onOnline = () => {
    this.count++;
    for (const go of [...this.waiting]) go();
  };

  constructor(private readonly net: EventTarget) {
    net.addEventListener('online', this.onOnline);
  }

  /** Waits `sec` seconds (Infinity: for ever) or until the connection is back. */
  pause(sec: number): Promise<void> {
    return new Promise((done) => {
      const go = () => {
        clearTimeout(timer);
        this.waiting.delete(go);
        done();
      };
      const timer = Number.isFinite(sec) ? setTimeout(go, sec * 1000) : undefined;
      this.waiting.add(go);
    });
  }

  close(): void {
    this.net.removeEventListener('online', this.onOnline);
  }
}

/** Runs `job` until it succeeds: a few times at growing intervals, and anew after every reconnection. */
export async function persist<T>(job: () => Promise<T>, link: Reconnections, giveUp: (reason: unknown) => void): Promise<T> {
  let tries = 0;
  let warned = false;
  for (;;) {
    const seen = link.count;
    try {
      return await job();
    } catch (reason) {
      // A reconnection during the try or the wait makes the count start over.
      if (link.count !== seen) tries = 0;
      const wait = RETRY_SEC[tries++] ?? Infinity;
      if (wait === Infinity && !warned) {
        warned = true;
        giveUp(reason);
      }
      const before = link.count;
      await link.pause(wait);
      if (link.count !== before) tries = 0;
    }
  }
}
