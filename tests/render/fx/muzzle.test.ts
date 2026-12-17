import { describe, expect, it } from 'vitest';
import { FX } from '../../../src/render/fx/fx-config';
import { MuzzleFlash } from '../../../src/render/fx/muzzle';

describe('MuzzleFlash', () => {
  it('flashes and lights up at the muzzle for a moment, then goes dark', () => {
    const m = new MuzzleFlash();
    expect(m.flash.visible).toBe(false);
    expect(m.light.intensity).toBe(0);
    m.spawn(3, 4, 0, -1);
    m.update(0);
    expect(m.flash.visible).toBe(true);
    expect(m.flash.position.toArray()).toEqual([3, FX.gunHeight, 4]);
    expect(m.light.intensity).toBeGreaterThan(0);
    m.update(FX.muzzle.life * 0.5);
    const mid = m.light.intensity;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(FX.muzzle.light.intensity);
    m.update(FX.muzzle.life);
    expect(m.flash.visible).toBe(false);
    expect(m.light.intensity).toBe(0);
  });

  it('shows on the first frame after the shot even when that frame is long', () => {
    const m = new MuzzleFlash();
    m.spawn(0, 0, 1, 0);
    m.update(0.1);
    expect(m.flash.visible).toBe(true);
    expect(m.light.intensity).toBeGreaterThan(0);
    m.update(0.1);
    expect(m.flash.visible).toBe(false);
  });

  it('points the flash along the shot', () => {
    const m = new MuzzleFlash();
    m.spawn(0, 0, 1, 0);
    m.update(0);
    // Local +Z of the flash maps onto the shot direction.
    const z = m.flash.getWorldDirection(m.flash.position.clone());
    expect(z.x).toBeCloseTo(1, 5);
  });
});
