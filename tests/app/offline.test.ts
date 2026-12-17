import { describe, expect, it, vi } from 'vitest';
import { registerOffline } from '../../src/app/offline';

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
