import { describe, expect, it, vi } from 'vitest';
import { keepOffline, registerOffline } from '../../src/app/offline';

describe('registerOffline', () => {
  it('registers sw.js under the base path, so its scope is the game folder only', async () => {
    const register = vi.fn(() => Promise.resolve({}));
    const ok = await registerOffline({ serviceWorker: { register } }, '/Game/');
    expect(ok).toBe(true);
    expect(register).toHaveBeenCalledWith('/Game/sw.js');
  });

  it('does nothing where service workers are unavailable (old browser, insecure page)', async () => {
    expect(await registerOffline({}, '/Game/')).toBe(false);
  });

  it('a failed registration warns and lets the game run on without offline support', async () => {
    const warn = vi.fn();
    const register = vi.fn(() => Promise.reject(new Error('blocked')));
    const ok = await registerOffline({ serviceWorker: { register } }, '/Game/', warn);
    expect(ok).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('keepOffline', () => {
  it('names the used files to the worker by their full address, once it is ready', async () => {
    const postMessage = vi.fn();
    await keepOffline({ serviceWorker: { ready: Promise.resolve({ active: { postMessage } }) } }, ['/Game/assets/a-1.webp'], 'https://x.test/Game/?debug');
    expect(postMessage).toHaveBeenCalledWith({ keep: ['https://x.test/Game/assets/a-1.webp'] });
  });

  it('does nothing where there is no worker', async () => {
    await expect(keepOffline({}, ['/a'], 'https://x.test/')).resolves.toBeUndefined();
  });
});
