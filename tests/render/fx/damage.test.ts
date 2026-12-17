import { describe, expect, it } from 'vitest';
import { DamageVignette } from '../../../src/render/fx/damage';
import { FX } from '../../../src/render/fx/fx-config';

describe('DamageVignette', () => {
  it('flares red on a hit in proportion to the damage and fades', () => {
    const v = new DamageVignette();
    v.hit(10, 100);
    const small = v.value;
    v.update(10, 1, 1);
    v.hit(40, 100);
    expect(v.value).toBeGreaterThan(small);
    expect(v.value).toBeLessThanOrEqual(FX.vignette.max);
    v.update(10, 1, 1);
    expect(v.value).toBe(0);
  });

  it('keeps a faint pulse while health is low', () => {
    const v = new DamageVignette();
    const seen = new Set<number>();
    for (let t = 0; t < 2; t += 0.1) {
      v.update(0.1, FX.vignette.lowHp * 0.5, t);
      seen.add(Math.round(v.value * 1000));
    }
    expect(Math.max(...seen)).toBeGreaterThan(0);
    expect(seen.size).toBeGreaterThan(2);
  });
});
