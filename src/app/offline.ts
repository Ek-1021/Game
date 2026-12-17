/**
 * Offline play: registers the service worker the build writes to `<base>sw.js`
 * (build/offline.ts). Its scope is the game folder, so it never touches other
 * sites on the same host. Failure only costs offline play, never the game.
 */
export interface ServiceWorkerHost {
  serviceWorker?: { register(scriptUrl: string): Promise<unknown> };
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
