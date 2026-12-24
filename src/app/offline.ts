/**
 * Offline play: registers the service worker the build writes to `<base>sw.js`
 * (build/offline.ts). Its scope is the game folder, so it never touches other
 * sites on the same host. Failure only costs offline play, never the game.
 */
export interface ServiceWorkerHost {
  serviceWorker?: { register(scriptUrl: string): Promise<unknown> };
}

export interface ServiceWorkerReady {
  serviceWorker?: { ready: Promise<{ active: { postMessage(message: unknown): void } | null }> };
}

/** Tells the service worker which files the game has used that it does not keep by itself (the pictures for high graphics). */
export async function keepOffline(nav: ServiceWorkerReady, urls: readonly string[], page: string): Promise<void> {
  if (!nav.serviceWorker) return;
  const { active } = await nav.serviceWorker.ready;
  active?.postMessage({ keep: urls.map((u) => new URL(u, page).href) });
}

export async function registerOffline(
  nav: ServiceWorkerHost,
  baseUrl: string,
  warn: (...args: unknown[]) => void = console.warn,
): Promise<boolean> {
  if (!nav.serviceWorker) return false;
  try {
    await nav.serviceWorker.register(`${baseUrl}sw.js`);
    return true;
  } catch (e) {
    warn('Offline play is unavailable:', e);
    return false;
  }
}
